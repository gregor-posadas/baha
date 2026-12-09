# Sensor Planner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A password-gated planning mode on each place page's map where a caretaker moves, adds and removes sensors and the base station, and sees readings, the flood, LoRaWAN/mesh links and reachability update live.

**Architecture:** The pure logic (distances, links, hops, street snap, coordinate conversion, sensor model, saved-plan parsing) lives in a new `shared/planner.js`, unit-tested under Deno and inlined into the page by `build_html.py` like `shared/flood.js`. The page part lives in `template.html` as one "Sensor planner" block: it swaps `HOUSEHOLD` for a planned copy while planning, reuses the map's pointer handling, `drawMap()` and `computeFlood()`, and restores the published sensors on exit.

**Tech Stack:** Plain JS/CSS in `template.html`, `build_html.py`, Deno (`deno test`) for unit tests, Playwright suites (`test_*.js`, run with `./test_pages.sh` where Node is installed).

**Spec:** `docs/superpowers/specs/2026-12-08-sensor-planner-design.md`

## Global Constraints

- Edit `template.html` and `shared/*.js`, then `python build_html.py`. Never edit `bahawatch_dashboard.html`.
- No new libraries, no React.
- Tap targets ≥ 48 × 48 px; 3 px focus ring (the page's existing rule); no emoji as icons; status by shape and colour; motion off under `prefers-reduced-motion`.
- Copy is plain and Utilitarian; never "secure" or "admin". English only.
- At most 40 sensors per place (`srcIdx` is an `Int8Array`).
- `gRef` frozen at the published value while planning.
- Ranges: base station 2,000 m default (200–5,000, step 100); between sensors 300 m default (100–1,000, step 50). Mesh off by default.
- Street snap limit 100 m; the marker stays where dropped, only `cx`,`cy` snap.
- Saved plan key `bw-plan-<site>`; unlock key `sessionStorage` `bw-plan-unlocked` = "1".
- Node is not installed on Gregor's PC. Unit tests run with `deno test --allow-read shared/planner.test.js`. The Playwright suite `test_planner.js` is written in the repo's style and run where Node exists; on this PC each page task is verified in the preview pane (`bahawatch-preview`, port 8765) by running the same checks with the browser tools.
- Before Task 1: commit the finished Lite mode on its own (`template.html`, `bahawatch_dashboard.html`, `docs/HANDOFF.md`, the design and this plan), so the planner's commits hold only planner work. Commits stay local; nothing is pushed until Gregor says so.
- After every page change: `python build_html.py`, then the syntax check from `docs/HANDOFF.md` (`deno eval` over the built page's scripts; expect `0 bad`).

## Review Focus

1. A saved plan from an older data build (unknown sensor ids, out-of-range positions, bad JSON) must be ignored or trimmed, never crash; the planner opens from the published layout. → Task 1 (`parsePlan`) and Task 3.
2. Leaving the place while planning (another site in the menu, Home, browser back) must restore the published sensors for whatever page opens next. → Task 3.
3. A pinch or two-finger gesture that starts on a sensor zooms; it never moves the sensor. → Task 4.
4. Removing every sensor leaves a working map: no flood, "0 sensors", no errors; adding one brings the flood back. → Task 4.
5. Changing the weather or scrubbing the timeline while planning updates the planned sensors' readings, and none of it reaches the public answer after exit. → Task 3 and Task 5.

---

### Task 1: Planner logic module

**Files:**
- Create: `shared/planner.js`
- Create: `shared/planner.test.js`
- Modify: `build_html.py` (strip and inline `shared/planner.js` at `/*__PLANNER_JS__*/`, asserted like the others)
- Modify: `template.html` (add `/*__PLANNER_JS__*/` on its own line right after `/*__FLOOD_JS__*/`)

**Interfaces:**
- Produces (all exported, pure, no DOM):
  - `PLAN = { MAX_SENSORS: 40, SNAP_M: 100, BASE_M: {def: 2000, min: 200, max: 5000, step: 100}, MESH_M: {def: 300, min: 100, max: 1000, step: 50} }`
  - `distM(lat1, lon1, lat2, lon2) -> number` (haversine, metres, R = 6371008.8)
  - `mapToLonLat(bbox, W, H, x, y) -> {lon, lat}` and `lonLatToMap(bbox, W, H, lon, lat) -> {x, y}` (linear in the bbox, y down from north, as the site data is)
  - `snapToStreet(mask, GW, GH, gx, gy, maxCells) -> {cx, cy} | null` (nearest cell with `mask[i]===1` by Euclidean cell distance within `maxCells`; ties: lowest `i`)
  - `sensorModel({x, y, cx, cy, W, H, GW, GH, elev, noah5, noah25, noah100, nb, gRef}) -> {gElev, sus, noahCls}` (`gElev = elev[cy*GW+cx]`; NOAH from the marker cell `gx=min(floor(x/W*GW),GW-1)` with the 3×3-by-`nb` max as `noah3x3` does; `sus = min(2.6, max(0.15, 0.35 + 0.5*(gRef-gElev)/4 + 0.45*(h5*0.5+h25*0.3+h100*0.2)))`)
  - `network(sensors, base, {mesh, baseM, meshM}) -> {baseLinks: number[], links: [number, number][], hops: (number|null)[], connected: number}` (sensors are `{lat, lon}`; `baseLinks` lists sensor indexes within `baseM` of `base`; with `mesh` false `links` is `[]` and `hops[i]` is 1 or null; with `mesh` true `links` are index pairs `i<j` within `meshM` and `hops` come from a breadth-first search from the base, 1 for a direct link)
  - `parsePlan(text, publishedIds, bbox) -> plan | null` (plan: `{v: 1, sensors: [{id, x, y, lon, lat, fresh?}], removed: string[], base: {lon, lat} | null, mesh: boolean, baseM: number, meshM: number}`; returns null for bad JSON or `v !== 1`; drops sensors outside the bbox and unknown non-fresh ids; clamps ranges into `PLAN` limits; keeps at most `MAX_SENSORS`)

- [ ] **Step 1: Write the failing tests** in `shared/planner.test.js` (`node:test` + `node:assert/strict`, as `verdict.test.js`):
  - `distM(14.63, 121.05, 14.63, 121.06)` ≈ 1077.6 m (±1).
  - `mapToLonLat` then `lonLatToMap` returns the same `x, y` (±1e-6) for Teachers Village's bbox `[121.047, 14.63, 121.0755, 14.6545]`, `W=1200`, `H=1059`; `(0,0)` maps to `{lon: 121.047, lat: 14.6545}`.
  - `snapToStreet`: 5×5 mask with one street cell at (4,2): from (0,2) with `maxCells 5` gives `{cx:4, cy:2}`; with `maxCells 3` gives `null`; from (4,2) gives itself.
  - `sensorModel` on a 4×4 grid returns `gElev` from `elev[cy*GW+cx]`, `sus` clamped at 0.15 and 2.6 at the extremes, and NOAH read from the marker cell, not `cx,cy`.
  - `network` with the base at (14.63, 121.05) and four sensors due east of it at 150, 400, 650 and 1,200 m (place them with `distM`-consistent longitudes), `baseM 200`, `meshM 300`: mesh off → `baseLinks [0]`, `links []`, `hops [1,null,null,null]`, `connected 1`; mesh on → `links [[0,1],[1,2]]`, `hops [1,2,3,null]`, `connected 3`.
  - `network` with zero sensors → `{baseLinks: [], links: [], hops: [], connected: 0}`; with `base` null → every hop null.
  - `parsePlan`: bad JSON → null; `{"v":2}` → null; a sensor outside the bbox dropped; an unknown non-fresh id dropped; `baseM: 99999` clamped to 5000; 45 sensors trimmed to 40.

- [ ] **Step 2: Run** `deno test --allow-read shared/planner.test.js`. Expected: FAIL (module not found).

- [ ] **Step 3: Implement** the exports above in `shared/planner.js` (header comment: what it is, that `build_html.py` inlines it). Add the inline in `build_html.py` and the placeholder in `template.html`.

- [ ] **Step 4: Run** `deno test --allow-read shared/planner.test.js` → all pass; `deno test --allow-read shared/` → the older suites still pass; `python build_html.py` writes the page; the syntax check prints `0 bad`.

- [ ] **Step 5: Commit** `shared/planner.js shared/planner.test.js build_html.py template.html bahawatch_dashboard.html` — "Sensor planner: logic module (links, hops, snap, model, saved plans)".

### Task 2: Entry button and team password

**Files:**
- Modify: `template.html` — markup in `#p-bar .p-tools` (after `#p-details`), a panel form, CSS in the "Sensor planner" CSS block, JS in a new `/* ---------- sensor planner ---------- */` block after the pan/zoom interaction code.
- Create: `test_planner.js` (Playwright, style of `test_zoomout.js`; grows in each task)

**Interfaces:**
- Consumes: nothing from Task 1 yet.
- Produces: `PLAN_PW_SHA256` (hex string constant); `planUnlocked() -> boolean`; `planAsk()` shows the form; `planEnter()` (Task 3 fills it in; here it only sets `document.body.dataset.plan = "1"`).

- [ ] **Step 1: Write the checks** in `test_planner.js` for `#tv` at 375 and 1280 px:
  - A `button#p-plan` reading "Plan sensors" exists, ≥ 48 px tall, visible in the ☰ menu at 375 px.
  - Clicking it shows `form#plan-pw` with a visible label "Team password", a password input, "Open planner" and "Cancel"; focus moves to the input.
  - A wrong word shows "That password didn't match. Ask your team lead for it." in a `role="alert"` line; `body.dataset.plan` stays unset.
  - The right word (read from `BW_PLAN_WORD` env, default the placeholder below) sets `body.dataset.plan === "1"` and `sessionStorage['bw-plan-unlocked'] === "1"`; pressing "Plan sensors" again after exit skips the form.
  - "Cancel" and Escape close the form and return focus to `#p-plan`.
  - The built page contains no copy of the word (search `bahawatch_dashboard.html` for it).

- [ ] **Step 2: Verify** in the preview that the checks fail (no `#p-plan`).

- [ ] **Step 3: Implement.** Hash with `crypto.subtle.digest("SHA-256", new TextEncoder().encode(word.trim()))`, compare hex to `PLAN_PW_SHA256`. Placeholder word until Gregor chooses one: `tanod` (the constant holds only its hash; a comment gives the one-line Python command to make a new hash and says the gate is not security). The form sits at the top of the panel (`#p-panel-in`), not in a modal. Validation only on submit.

- [ ] **Step 4: Verify** the Step 1 checks pass in the preview at 375 and 1280 px; build; syntax check `0 bad`.

- [ ] **Step 5: Commit** — "Sensor planner: Plan sensors button and team password".

### Task 3: Planning mode, its state and saving

**Files:**
- Modify: `template.html` (sensor planner block; `initSite`/route change hook; CSS)
- Modify: `test_planner.js`

**Interfaces:**
- Consumes: `parsePlan`, `mapToLonLat`, `sensorModel`, `PLAN` (Task 1); `planEnter` stub (Task 2).
- Produces: `PLANNER = {on: false, site: null, published: null, sensors: [], removed: [], base: null, mesh: false, baseM: 2000, meshM: 300, sel: null}`; `planEnter()`; `planExit()`; `planSave()`; `planApply()` (rebuilds `HOUSEHOLD` from `PLANNER.sensors`, renumbers `idx` 0…n-1, recomputes each moved sensor with `sensorModel` and the frozen `gRef`, then `computeFlood` at the current time and `drawMap()`); `planBaseDefault() -> {lon, lat}` (`SITE_CFG.campus` when present, else the bbox centre).

- [ ] **Step 1: Write the checks:**
  - Entering: `PLANNER.on`, a bar "Planning mode — only you see this" with "Exit planner"; `#p-area`, `#p-answer` and the street list are hidden; the map, the weather row and timeline remain; in 3D (`V3D.on`) entering turns 3D off and hides `#v3d-btn`.
  - Exiting restores: `HOUSEHOLD` ids and `x,y` equal the published ones, the answer and street list show again, `#v3d-btn` shows again where it did before.
  - Switching to `#pup` while planning on `#tv` exits the planner first; `#pup` opens with its published 8 sensors (Review Focus 2).
  - A plan saved in `localStorage['bw-plan-tv']` restores on the next entry; a corrupt value (`"{"`) is ignored and the planner opens from the published layout with no page error (Review Focus 1).
  - With planning on, changing the weather to Typhoon changes the planned sensors' depths; after exit the answer matches what it was before entering at the same time and scenario (Review Focus 5).

- [ ] **Step 2: Verify** the checks fail in the preview.

- [ ] **Step 3: Implement.** Keep the published array (`PLANNER.published = HOUSEHOLD`) and work on fresh objects; never mutate the published ones. Hook the route change where `initSite` is called so a site change while `PLANNER.on` calls `planExit()` first. Hide public parts with one `body[data-plan="1"]` CSS rule set, not per-element JS.

- [ ] **Step 4: Verify** in the preview; build; syntax check.

- [ ] **Step 5: Commit** — "Sensor planner: planning mode, restore on exit, saved plans".

### Task 4: Moving, adding and removing sensors

**Files:**
- Modify: `template.html` (the `ovCv` pointer handlers and the planner block)
- Modify: `test_planner.js`

**Interfaces:**
- Consumes: `PLANNER`, `planApply`, `planSave` (Task 3); `snapToStreet`, `mapToLonLat`, `PLAN` (Task 1).
- Produces: `planHit(clientX, clientY) -> {kind: "sensor", i} | {kind: "base"} | null` (same hit radius as the existing tap test: `20/view.sc*Math.min(view.sc,1.4)` in map units); `planMove(i, x, y) -> boolean` (false and no change when no street within 100 m or outside the box); `planAdd(x, y) -> boolean`; `planRemove(i)`; `planSelect(i | null)`.

- [ ] **Step 1: Write the checks:**
  - Dragging a sensor 60 px on the map moves only that sensor (`ZOOM.cx`, `ZOOM.cy` unchanged); dragging empty map pans as before and moves no sensor.
  - A two-pointer gesture starting on a sensor zooms and leaves the sensor where it was (Review Focus 3).
  - Picking a sensor up and dropping it where it was leaves its `depth` at the current time unchanged (±0.001 m).
  - A drop more than 100 m from any street puts the sensor back and shows "Sensors go near a street. Drop it closer to one."
  - "Add sensor" then a tap adds "New sensor 1"; the 41st add is refused with "A plan can hold up to 40 sensors."
  - Removing a published sensor asks "Remove BW-H01 (Maginhawa Street) from this plan? Reset brings it back." with "Remove" and "Keep"; "Keep" changes nothing.
  - Removing all sensors: no page error, `HOUSEHOLD.length === 0`, no wet cell in `depth`; adding one brings the flood back (Review Focus 4). (Task 5 adds the "0 sensors" summary check.)
  - Keyboard: Tab to a sensor via the panel list, arrows move it one cell (Shift: five), it snaps on key release; Escape deselects.
  - Outside planning mode, tapping a sensor still opens its card exactly as before (`sCardOpen`).

- [ ] **Step 2: Verify** they fail.

- [ ] **Step 3: Implement.** In `pointerdown`, when `PLANNER.on` and a single pointer and `planHit` finds something, start a planner drag and skip the pan; a second pointer cancels the planner drag (restore the start position) and hands over to the pinch code. In `endPtr`, while planning, a tap selects (no sensor card). Keep the confirmation inline in the panel (surfaces skill: a single named destructive action, inline, not a modal).

- [ ] **Step 4: Verify**; build; syntax check.

- [ ] **Step 5: Commit** — "Sensor planner: drag, add, remove and keyboard moves".

### Task 5: Base station, links and the planner panel

**Files:**
- Modify: `template.html` (planner panel markup, drawing in `drawMap()` after the sensors, CSS)
- Modify: `test_planner.js`

**Interfaces:**
- Consumes: `network`, `distM`, `PLAN` (Task 1); `PLANNER`, `planHit`, `planSave` (Tasks 3–4).
- Produces: `planNet() -> network result` (cached until the plan changes); `drawPlan(ctx)` called from `drawMap()` only when `PLANNER.on`; `planPanel()` renders the panel.

- [ ] **Step 1: Write the checks:**
  - The base station is drawn at `SITE_CFG.campus` on `#pup`, and at the bbox centre on `#tv` with the note "Drag the base station to where it will be installed."; dragging it moves it without snapping.
  - With every sensor removed the summary reads "0 sensors".
  - Summary text on `#pup` from the published layout matches `network()` run in the test on the same data, worded "8 sensors · N reach the base station · M have no link" (singular "1 has no link").
  - Sliders: "Reach to base station" (2,000 m; 200–5,000; step 100) and, only with the mesh switch on, "Reach between sensors" (300 m; 100–1,000; step 50); both show the line "Assumed ranges. Replace them with the radio's tested range."; each is a labelled `input type="range"` with its value in text.
  - Mesh switch "Sensors relay for each other (mesh)" is a checkbox, off by default; turning it on adds sensor-to-sensor lines and hop counts.
  - An unconnected sensor is drawn as a hollow dashed ring and listed under "No link to base station".
  - Selected sensor block: name and street, ground height, peak depth in the chosen scenario, distance to the base station, and with mesh on its links and hops.
  - "Reset to proposed spots" asks "Replace your plan with the 8 proposed spots?"; confirming clears `bw-plan-<site>` and restores the published layout and default ranges.
  - Layout passes at 375 px (no page-level sideways scroll; panel controls ≥ 48 px) and 1280 px.

- [ ] **Step 2: Verify** they fail.

- [ ] **Step 3: Implement.** Draw lines under the markers: base links 3 px, sensor links 1.5 px, in the theme's ink at reduced opacity; the base station as a small tower shape (project SVG style path on the canvas) with a "Base station" label using the existing halo label style.

- [ ] **Step 4: Verify**; build; syntax check.

- [ ] **Step 5: Commit** — "Sensor planner: base station, LoRaWAN and mesh links, planner panel".

### Task 6: Finish

**Files:**
- Modify: `template.html` (Accessibility page line if needed), `docs/HANDOFF.md` (new item 16), `test_planner.js` (header comment with how to run)

- [ ] **Step 1:** Lite mode check in the preview: with `bw-lite=1`, the planner opens, drags, links and saves on the plain map; no MapLibre request.
- [ ] **Step 2:** Run the `ux-audit` skill on the planner at 375 and 1280 px; fix hard-rule fails.
- [ ] **Step 3:** HANDOFF item 16: what was built, the placeholder password and how to change it, the assumed ranges, that `test_planner.js` has not run under Playwright on this PC.
- [ ] **Step 4:** `deno test --allow-read shared/`; build; syntax check; commit — "Sensor planner: Lite check, handoff note".
