# Sensor planner details Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a visible way out of planning mode, sensor and base station details with typed caretaker, site name and operator, and ⓘ explanations for the radio controls.

**Architecture:** Pure logic (saved-plan fields, the signal estimate) goes in `shared/planner.js` with Deno tests. Page work goes in `template.html`'s planner block (the `PLANNER` state, `planPanel` / `planPanelSel`, pointer hooks, CSS block "Sensor planner"). The built page comes from `python build_html.py`.

**Tech Stack:** Plain JS/CSS in one HTML template; Deno for unit tests; `test_planner.js` (Playwright, not runnable on this PC) for page checks, which are also run by hand in the preview.

**Spec:** `docs/superpowers/specs/2026-12-08-sensor-planner-details-design.md`

## Global Constraints

- Never edit `bahawatch_dashboard.html`. Edit `template.html` / `shared/*.js`, then run `python build_html.py`.
- Unit tests: `deno test --no-check --allow-read shared/`.
- Syntax check every build with the project's `deno eval` script check (0 bad).
- Copy is in sentence case, verb-first for buttons, and never blames the reader. Every tap target is at least 48 × 48 px, with a 3 px brand focus ring. There is no sideways scroll at 375 px.
- Typed names stay on this device: `localStorage` `bw-plan-<site>` only. They never reach the public answer, `#s-card` or any request.
- Names are trimmed and cut to 80 characters.
- Work on a branch (`planner-details`). No push without Gregor's yes; bump `sw.js` (v18 → v19) when he says push.

## Review Focus

1. **Typing and the clock:** while typing in Caretaker with the clock playing, `planTick()` rebuilds the detail rows every emit. The field must keep its value, caret and focus. It sits outside the rebuilt rows. → Task 3.
2. **One selection at a time:** selecting the base station, then dragging or adding a sensor, leaves exactly one thing selected. The block shown matches the highlighted marker. → Task 3.
3. **Names when the plan changes:** a caretaker for a sensor that is removed is dropped on save. Reset clears all names. A name survives reopening the planner. → Tasks 1 and 3.
4. **Long names at 375 px:** an 80-character name with no spaces doesn't widen the panel. → Task 3.
5. **Explanations on touch:** a tap opens one, a second tap or a tap elsewhere closes it, Escape closes it, and it never runs off-screen at 375 px. → Task 4.

---

### Task 1: Saved names and the signal estimate (logic)

**Files:** Modify `shared/planner.js`, `shared/planner.test.js`.

**Interfaces:**
- Produces:
  - `parsePlan(...)` result gains `caretakers: {[id]: string}` (only ids in the returned `sensors`; non-empty trimmed strings ≤ 80 chars) and `baseInfo: {name: string, operator: string}` (default `""`).
  - `signalEstimate(dM: number, reachM: number) -> "Strong"|"Fair"|"Weak"|"No link"`: ≤ 0.5·reach Strong, ≤ 0.8 Fair, ≤ 1.0 Weak, else No link.
  - `cleanName(v: any) -> string`: a string trimmed and cut to 80 characters; anything else gives `""`.

- [ ] **Step 1: Write the failing tests:**
  - `parsePlan keeps caretakers for sensors in the plan only, trimmed and cut to 80`: input `caretakers:{"BW-H01":"  Aling Nena  ","BW-OLD":"x","BW-N01":"a".repeat(120)}` with sensors `BW-H01`, `BW-N01` → `{"BW-H01":"Aling Nena","BW-N01":"a".repeat(80)}`. A non-string value is dropped.
  - `parsePlan reads baseInfo and defaults it`: `{name:" PUP Main ", operator:5}` → `{name:"PUP Main", operator:""}`; missing → `{name:"",operator:""}`; an old plan without these fields still parses.
  - `signalEstimate bands`: (900, 2000) Strong; (1000, 2000) Strong; (1500, 2000) Fair; (2000, 2000) Weak; (2001, 2000) No link.
- [ ] **Step 2: Run them.** `deno test --no-check --allow-read shared/` → the three fail.
- [ ] **Step 3: Implement** in `shared/planner.js`.
- [ ] **Step 4: Run them.** All pass.
- [ ] **Step 5: Commit** "Sensor planner: saved names and signal estimate".

### Task 2: A way back

**Files:** Modify `template.html`, `test_planner.js`.

**Interfaces:**
- Consumes: `planExit()`, `viewInset()`.
- Produces: `#plan-back` button; `planBarPlace()` sets `#plan-bar`'s `top` to `viewInset().t` (px) and runs on `planEnter` and `resize`.

- [ ] **Step 1: Write the checks** (`test_planner.js` `details2(b,w)` for 375 and 1280):
  - `document.elementFromPoint` at the centre of `#plan-exit` is `#plan-exit`.
  - `#plan-back` reads "‹ Back to the map", sits in `#plan-panel` before `#plan-h`'s following content, is ≥ 48 px tall, and clicking it leaves planning (`PLANNER.on===false`, focus on `#p-plan` or `#p-menu`).
- [ ] **Step 2: Verify RED** in the preview (the exit button is covered by `.site-tabs`; there is no `#plan-back`).
- [ ] **Step 3: Implement.** The panel heading row is a flex row: `h2#plan-h` and `#plan-back` (`.plan-btn`).
- [ ] **Step 4: Verify GREEN** at 375 and 1280; build; syntax check.
- [ ] **Step 5: Commit** "Sensor planner: a visible way back".

### Task 3: Sensor and base station details

**Files:** Modify `template.html`, `test_planner.js`.

**Interfaces:**
- Consumes: `signalEstimate`, `cleanName`, `parsePlan` fields (Task 1); `planNet()`, `planStreetAt()`, `planPeak()`, `SyntheticSensorAPI.latest`, `STATUS_LABEL`.
- Produces:
  - `PLANNER.caretakers`, `PLANNER.baseInfo` (loaded in `planEnter`, saved in `planSave`, cleared in `planReset`).
  - `PLANNER.selBase: boolean`.
  - `planSelectBase()`, which clears `PLANNER.sel`. `planSelect(i)` clears `selBase`.
  - Markup:
    - `#plan-sel` holds `#plan-sel-dl` (rows; rebuilt by `planPanelSel`) and, outside it, `#plan-care` (`input type=text`, label "Caretaker", helper "Saved on this device only.", `maxlength=80`, `autocomplete=off`).
    - `#plan-base` (hidden unless `selBase`) with `#plan-base-h` "Base station", `#plan-base-dl` rows, and `#plan-site` ("Site name") and `#plan-op` ("Operator") fields with the same helper.

- [ ] **Step 1: Write the checks** (`details3(b)`, 1280 and one at 375):
  - **Installed sensor:** the rows include "Status", "Mount", "Battery" (`/^(Good|Low|Replace soon) · \d\.\d\d V$/`), "Signal (estimate)" (matching `signalEstimate` for its distance and the reach, plus "· N m to the base station"), "Location", "Ground" and "Peak in this weather".
  - **New sensor:** Status starts "Planned, not installed", there is no Battery row, and Mount is "Not installed".
  - **Moved sensor:** Status contains "(simulated here)" and there is a Battery row.
  - **Typing:** typing "Aling Nena" into Caretaker, then `step(0,true)` five times, keeps the value and the focus on the field. After reload and reopening the planner, the name is back.
  - **Removed or reset:** after removing that sensor and reopening, the plan has no caretaker for it. Reset clears every name.
  - **Base station:** a tap on it (pointerdown and pointerup with no move) shows `#plan-base`, hides `#plan-sel`, and sets `PLANNER.sel===null`. The rows include "LoRaWAN gateway", "Location", "Sensors in reach" and "Farthest direct link". Typed Site name and Operator survive a reload. "Move base station" selects it too.
  - **Switching:** selecting a sensor after the base station hides `#plan-base`.
  - **Long name at 375 px:** an 80-character name with no spaces leaves `scrollWidth <= innerWidth`, and the panel stays at its width.
  - **Phone:** tapping a sensor with the sheet closed opens the sheet (`bwSetSheet(true)`).
- [ ] **Step 2: Verify RED** in the preview.
- [ ] **Step 3: Implement.**
  - Fields save on `input`, debounced 300 ms, and on `blur` through `planSave()`.
  - `planPanelSel` rebuilds only `#plan-sel-dl` and sets `#plan-care`'s value only when the selected id changes (Review Focus 1).
  - The base station's highlight on the map: when `selBase`, draw the mast with `P.select` ink.
- [ ] **Step 4: Verify GREEN**; build; syntax check.
- [ ] **Step 5: Commit** "Sensor planner: sensor and base station details".

### Task 4: Explanations (ⓘ)

**Files:** Modify `template.html`, `test_planner.js`.

**Interfaces:** Produces `.plan-info` buttons (`aria-label="About <label>"`, `aria-expanded`, `aria-describedby` → `.plan-tip` with `role="tooltip"`), one after each of: "Reach to base station", "Sensors relay for each other (mesh)" and "Reach between sensors".

- [ ] **Step 1: Write the checks** (`details4(b,w)`):
  - Three buttons with those names, each ≥ 48 × 48 px.
  - The tip text equals the spec's copy exactly.
  - Hover or focus shows the tip; a click toggles `aria-expanded`.
  - Escape closes the tip and keeps focus on its button.
  - A click elsewhere closes it.
  - At 375 px, an open tip's rect lies inside the viewport.
  - Tapping ⓘ doesn't toggle the mesh checkbox (the button sits outside its `<label>`).
- [ ] **Step 2: Verify RED.**
- [ ] **Step 3: Implement.**
  - The tip wraps text, has a max-width of `min(320px, 100% of the panel)` and sits below its row. It uses the page's tooltip look (ink background, panel-colour text) rather than `.ic-tip`'s one-line, left-anchored position.
  - Show it on `:hover` / `:focus-visible` of the button (inside `(hover:hover)` for hover) or when `aria-expanded="true"`.
- [ ] **Step 4: Verify GREEN**; build; syntax check.
- [ ] **Step 5: Commit** "Sensor planner: explanations for the radio controls".

### Task 5: Finish

**Files:** Modify `docs/HANDOFF.md` (item 16), `template.html` (audit fixes only).

- [ ] **Step 1:** Run `ux-audit` on the planner at 375 and 1280 px (light and dark); fix any hard-rule fails.
- [ ] **Step 2:** Update HANDOFF item 16: the back button, the details, the typed names stored on the device, and that signal is an estimate.
- [ ] **Step 3:** Run the unit tests; build; syntax check; commit "Sensor planner details: audit, handoff".
- [ ] **Step 4:** Final whole-branch review (fresh reviewer, most capable model); one fix pass; then finish the branch.
