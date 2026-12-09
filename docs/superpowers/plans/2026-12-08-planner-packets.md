# Planner packets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In planning mode, show each sensor reading as a dot travelling to the base station (hop by hop when relaying), with a ring at the mast when it arrives.

**Architecture:**
- **Route and timing logic:** pure functions in `shared/planner.js`, tested with Deno.
  - `network()` also returns each sensor's next hop.
  - `packetAt()` says where a sensor's dot is at a moment in its window.
  - `packetTravel()` says how much of the window a trip takes at the current speed.
- **Drawing:** `drawPlan` in `template.html` draws from `tMin`. The overlay already redraws every frame, so no new loop is needed.

**Tech Stack:** Plain JS in `template.html` (built by `python build_html.py`); Deno unit tests; `test_planner.js` (Playwright, not runnable on this PC) mirrored by hand in the preview.

**Spec:** `docs/superpowers/specs/2026-12-08-planner-packets-design.md`

## Global Constraints

- Never edit `bahawatch_dashboard.html`. Run `python build_html.py`, then the project's syntax check (0 bad).
- Unit tests: `deno test --no-check --allow-read shared/`.
- With `reducedMotion` on, no dots and no rings: the planner draws exactly what it does today.
- Planning mode only. The public map is unchanged.
- Dots: 3.5 px radius, `P.markerInk` fill, 1.5 px `P.labelHalo` outline, drawn in the under-markers pass. Arrival ring: mast ink, 0.5 opacity at the start, fading to 0.
- Work on branch `planner-packets`. No push without Gregor's yes; bump `sw.js` v20 → v21 when he says push.

## Review Focus

1. **Playback speed (60 / 240 / 720).** At 720×, the planner's default on the public view, a window lasts 0.83 s. Dots must stay readable, not strobe, at every speed. → Task 1 `packetTravel` tests; Task 2 preview check at each speed.
2. **The window boundary.** A sensor whose phase is near the end of the window sends across the boundary, and its dot must not jump or vanish there. → Task 1 wrap test.
3. **The network changes mid-trip.** Moving the base station, removing a sensor or changing a range while dots fly must not throw, and the dots must follow the new routes. → Task 2 check (`planBaseTo`, `planRemove` and slider changes, then 30 frames, no errors).
4. **Nothing is connected** (reach slider at its minimum). Only no-link dots appear, and the mast shows no rings. → Task 2 check.
5. **Leaving the planner.** After exit, no dots are drawn on the public map. → Task 2 check.

---

### Task 1: Routes and packet timing (logic)

**Files:** Modify `shared/planner.js`, `shared/planner.test.js`.

**Interfaces:**
- **Produces `network(...).next: (number|null)[]`:**
  - `-1` means the sensor sends straight to the base station.
  - `j` means it relays through sensor `j`, the neighbour that first reached it in the search, so `hops[j] === hops[i] - 1`.
  - `null` means it has no link.
- **Produces `packetAt(t, phase, legsM, travel)`:**
  - Returns `{leg, f}` while the dot is in flight: the leg index, and how far along that leg it is (0–1).
  - Returns `{ring: k}` for `k` in 0–1 during the arrival ring, which lasts `travel/4` after the trip.
  - Returns `null` otherwise.
  - `t` and `phase` are in 0–1. The dot leaves at `phase` and runs for `travel` of the window. Elapsed time is `(t - phase + 1) % 1`.
  - Legs are walked at an equal pace per metre.
- **Produces `packetTravel(speed)`:** the share of the window the longest route takes. It is `clamp(0.9 * speed / 600, 0.35, 0.8)`, so a trip lasts about 0.9 s of real time at normal speed, with limits at slow and fast speeds.
- **Produces `packetPhase(id)`:** a value in 0–1 from an FNV-1a hash of the id. It is stable, and sensors with different ids get different phases.

- [ ] **Step 1: Write the failing tests** in `shared/planner.test.js`:
  - `network next: direct, relayed, none`: three sensors in a row, with the base by the first and mesh on, give `next` `[-1, 0, 1]`. With mesh off, they give `[-1, null, null]`.
  - `packetAt walks the legs at an even pace`:
    - `packetAt(0.15, 0.1, [100, 300], 0.4)` gives `{leg:0, f:0.5}`, because elapsed is 0.05 and the dot is 50 m along a 400 m trip.
    - `packetAt(0.4, 0.1, [100, 300], 0.4)` gives `{leg:1, f:2/3}`.
  - `packetAt rings after arrival, then nothing`:
    - `packetAt(0.55, 0.1, [100], 0.4)` gives `{ring:0.5}`.
    - `packetAt(0.7, 0.1, [100], 0.4)` gives `null`.
  - `packetAt wraps across the window`: `packetAt(0.05, 0.9, [100], 0.4)` gives `{leg:0, f:0.375}`.
  - `packetTravel limits`:
    - `packetTravel(60)` gives 0.35.
    - `packetTravel(240)` gives 0.36.
    - `packetTravel(720)` gives 0.8.
  - `packetPhase is stable and spread`:
    - It returns the same value twice for `"BW-H01"`.
    - All 40 values for `BW-H01`…`BW-H40` lie in 0–1, and at least 30 are distinct to 2 decimal places.
- [ ] **Step 2: Run them.** They fail because the new exports are missing.
- [ ] **Step 3: Implement** in `shared/planner.js`. `next` is filled inside the existing search: `next[j] = i` when `hops[j]` is set from `i`.
- [ ] **Step 4: Run them.** All pass.
- [ ] **Step 5: Commit** "Sensor planner: packet routes and timing".

### Task 2: Draw the packets

**Files:** Modify `template.html` (`drawPlan`), `test_planner.js`.

**Interfaces:** Consumes `network().next`, `packetAt`, `packetTravel`, `packetPhase` (Task 1), `tMin`, `speed`, `reducedMotion`, `HOUSEHOLD`, `PLANNER.base`.

- [ ] **Step 1: Write the checks** (`packets(b)` in `test_planner.js`, 1280 px, run by hand in the preview):
  - **Dots draw.** In planning mode, playing at 720×, over 60 frames the overlay draws at least one dot (count it in `mapDrawn.planPackets`) and at least one mast ring (`mapDrawn.planRings`).
  - **Paused means frozen.** Two draws at the same `tMin` give the same count and positions (`window.__planPackets` holds the last frame's `[x,y]` list).
  - **No link.** With the reach at 200 m and mesh off, there are no rings, and any dots come only from sensors with `next===null`.
  - **Reduce motion.** With `reducedMotion` forced on (a context with `reducedMotion:'reduce'`), both counts stay at 0.
  - **The network changes mid-trip.** `planBaseTo`, then `planRemove(0,true)`, then a reach slider change, then 30 `step(16)` calls: no page errors.
  - **After exit.** No packets are drawn.
- [ ] **Step 2: Verify RED** in the preview (no counters).
- [ ] **Step 3: Implement** in `drawPlan`:
  - **Under-markers pass (`over === false`):**
    - For each sensor, build its route from `next` (sensor, then its relays, then the base station) as screen points, and the legs in metres (`distM`).
    - `travel = packetTravel(speed) * routeM / maxRouteM`.
    - `t = (tMin / 10) % 1`.
    - Draw the dot at the lerped point.
  - **No link:** the dot moves 17 px toward the base station over `0.15` of the window, with alpha `1 - f`.
  - **Over-markers pass:** draw a ring at the mast for each `{ring:k}`, with radius `12 + 14k` and alpha `0.5(1 - k)`.
  - **Skip everything** when `reducedMotion` is on.
- [ ] **Step 4: Verify GREEN.**
  - Run the checks, and watch it at 60, 240 and 720× (screenshots).
  - Build; run the syntax check.
- [ ] **Step 5: Commit** "Sensor planner: packets on the map".

### Task 3: Finish

- [ ] **Step 1:** Run the UX audit on the motion: tokens, reduced motion, and that it reads as an activity loop rather than decoration. Fix any hard-rule fails.
- [ ] **Step 2:** In HANDOFF item 16, add one line about the packets and that they follow the clock.
- [ ] **Step 3:** Run the unit tests; build; commit.
- [ ] **Step 4:** Final whole-branch review on the most capable model, one fix pass, then finish the branch.
