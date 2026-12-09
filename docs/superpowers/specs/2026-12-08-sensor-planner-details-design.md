# Sensor planner: a way back, sensor and base station details, explanations

Date: 2026-12-08. Follows `2026-12-08-sensor-planner-design.md` (built and pushed the same day).

## Why

Gregor tested the live planner as a caretaker would and found:

1. There is no visible way out of planning mode.
2. Clicking a sensor should show what a planner needs: name, battery, signal, caretaker and anything else useful.
3. The radio sliders aren't self-explanatory. He wants small ⓘ buttons with a short explanation on hover.
4. The base station should be clickable too, showing where it is, who operates it, and so on.

## Decisions (Gregor)

- **Caretaker, site name and operator are typed in the planner.** They are saved with the plan, on this device only, and are never shown to residents (option A; the alternative was display-only demo text).
- **Details show in the planner panel**, not in a card floating on the map. On phones, clicking a sensor or the base station opens the sheet at that block. (The floating card was rejected: text fields in a small card that follows the map are cramped, and it covers the spot being planned.)

## What gets built

### A way back

- **Bug:** `#plan-bar` (with "Exit planner") sits at `top:16px` and the place header (`.site-tabs`) covers it. Position the bar below the header, using the same top inset the map already uses (`viewInset().t`). Re-place it on resize.
- **Panel button:** add "‹ Back to the map" at the top of the planner panel, beside the "Sensor plan" heading. It does what "Exit planner" does.

### Sensor details (the selected-sensor block grows)

The heading is the name and street with the id, as now. Then label/value rows:

| Row | Installed, unmoved | Moved in this plan | New (planned) |
|---|---|---|---|
| Status | status + "N cm now" | status + "N cm now (simulated here)" | "Planned, not installed" + "N cm here (simulated)" |
| Mount | "Gate post" / "Post" | same | "Not installed" |
| Battery | from the simulated API (`battery_v`: Good / Low / Replace soon · V) | same (same device) | — |
| Signal (estimate) | from distance to the planned base station against the reach: ≤ 50 % Strong, ≤ 80 % Fair, ≤ 100 % Weak, beyond "No link". With mesh: "via N hops". | same | same |
| Location | near street + coordinates | the street it now sits on + coordinates | same |
| Ground | m above sea level | same | same |
| Peak in this weather | as now | same | same |
| Links (mesh on) | links to other sensors | same | same |

The signal is an estimate from the plan, not a measured reading, and its label says so.

Below the rows is a **Caretaker** text field (label "Caretaker", helper text "Saved on this device only."). It saves as you type (debounced) and on blur. Remove sensor stays below the field.

### Base station details

- **Selecting it:** a tap on the base station (no drag) selects it. The "Move base station" button also selects it; arrow keys still move it.
- **Rows:**
  - "LoRaWAN gateway"
  - Location: nearest street + coordinates
  - Sensors in reach: N directly, plus K by relay when mesh is on, of M
  - Farthest direct link: X m, naming the sensor
  - Reach setting
- **Fields:** "Site name" and "Operator" text fields, saved like Caretaker.
- **Only one thing is selected at a time:** selecting the base station deselects a sensor, and the other way round.

### Explanations (ⓘ)

There is a small ⓘ button after each of these:
- "Reach to base station"
- "Sensors relay for each other (mesh)"
- "Reach between sensors"

The text shows on hover and on keyboard focus. A tap toggles it on touch screens. Escape closes it.

Each button's accessible name is "About <label>", and the tip text is linked with `aria-describedby`. It reuses the page's existing tooltip style (`.ic-wrap` / `.ic-tip`). The button is 48 × 48 px as a hit target, with a visually small glyph.

Copy (assumptions stated plainly):
- **Reach to base station:** "How far a sensor's radio can send to the base station. In a city, LoRaWAN often reaches 1 to 3 km, less between tall buildings. Sensors beyond this get a dashed ring."
- **Mesh:** "Sensors pass messages along to each other, so a sensor too far from the base station can still get through by way of a nearer one. Plain LoRaWAN doesn't do this; some sensor networks do."
- **Reach between sensors:** "How far one sensor's radio reaches another. Usually shorter than the reach to the base station: sensors sit low on gate posts with small antennas."

### Saved plan

The plan JSON (still `v:1`) gains:
- `caretakers: {id: name}`
- `baseInfo: {name, operator}`

`parsePlan` keeps them only as strings, trimmed and cut to 80 characters. It keeps caretakers only for sensors still in the plan, and defaults to empty. An older plan without these fields loads as before. Reset clears them.

## Non-goals

- No real battery, signal or caretaker data. The data files have none. Battery stays the existing simulated value, and signal is an estimate.
- Nothing typed here reaches the public answer, the sensor card or any server.
- No contact details (phone, address) for caretakers. A name is enough to plan with, and it keeps personal data to a minimum.

## Left to the builder

Exact debounce, the row order within the spec above, and how the ⓘ glyph is drawn (text "i" in a circle, in the project SVG style).
