# Sensor planner — design

Date: 2026-12-08. Status: draft for Gregor's approval. A builder check was run; its questions are answered in place.

## Intent and why

Noam suggested an editor where people place simulated sensors on the map, strategy-game style, see the mesh-network
links between them, and see a base station at the local university that the sensors report to. Gregor framed who it is
for: once BahaWatch is deployed, each place has an assigned **caretaker** for its sensors, and this is their planning
tool. Today the site is a demonstration, so the planner is also a way to show the idea; it must still read as a tool a
caretaker would use, not a game.

The caretaker opens their place (for example Teachers Village), presses a button, enters a password, and the page's
own map switches into **planning mode**. There they move, add and remove sensors and the base station, and see what
each layout gives them: each sensor's simulated reading, which sensors can hear each other over LoRa, and whether every
sensor can reach the base station.

## Goals

- A "Plan sensors" entry on every place page that has sensors (the 26 campuses, Teachers Village, San Joaquin, UC
  Berkeley), behind one shared password.
- Planning mode on the place page's existing flat map (the 2D canvas, with or without the MapLibre basemap under it),
  with the panel beside or below the map turned into the planner panel. Entering the planner switches a 3D view back to
  flat and hides the 3D button until the planner closes (builder's question; my call: 3D would double the work).
- Drag a sensor to move it; add a sensor; remove a sensor; drag the base station.
- Each sensor's simulated reading follows it: ground height, flood susceptibility and its depth in the chosen weather
  scenario are recomputed for the new spot with the page's existing model.
- The flood drawn on the map follows the planned sensors (the page's flood is a fill seeded from the sensors, see
  below), so the caretaker sees which streets a layout watches and which it leaves out.
- LoRa links drawn between sensors in range, and between sensors and the base station; sensors with no path to the
  base station are marked.
- The plan is kept on the caretaker's device and reopens where they left it; "Reset to proposed spots" returns to the
  published layout.
- Works in Lite mode (the plain 2D map) and at 375 px and 1280 px.

## Non-goals

- Real security. The password only keeps casual visitors out (see Constraints).
- Sharing or publishing plans, or changing what residents see. Leaving planning mode restores the published sensors.
  (A later step could export a plan as a file to send to the team.)
- Radio modelling beyond straight-line distance: no building, terrain or antenna-height effects.
- The Details (expert) view, the national PhilDev map and the "Try reporting" page.
- Translations: the new strings are English only for now, like the other recent additions (HANDOFF item 6).

## Anti-goals (failure even if it technically works)

- Planning mode breaks or slows the public map. Residents see the "Plan sensors" button (Gregor: "I should just be able
  to click a button"), but nothing else changes for them. The pan/zoom bug of 2026-12-03 came from the shared map code; dragging
  a sensor must never be confused with panning the map, and residents who never open the planner must see no change.
- The password is presented as protection. Copy must not say "secure" or "admin".
- The link ranges are presented as measured facts. They are assumptions until the team has the radio's real specs.
- A planned layout leaks into the public view (the answer, the street list, the "Babaha ba?" headline).

## Constraints

- Static site on GitHub Pages; no server. Everything happens in the page.
- Edit `template.html`, then run `python build_html.py`. Never edit `bahawatch_dashboard.html`.
- No new libraries, no React. Plain JS and CSS in the existing style.
- `.ux-profile.md`: 48 px tap targets, 3 px focus ring, no emoji as icons, status by shape and colour, plain
  Utilitarian voice, motion off under `prefers-reduced-motion`.
- The flood fill keeps the source sensor per cell in an `Int8Array` (`srcIdx`), so at most 127 sensors. Cap planning at
  40 sensors per place.
- The sensor model's reference height `gRef` is the median of the published sensors' ground heights. Freeze it at the
  published value while planning, or moving sensors would change every other sensor's reading.

## How the page works today (what the planner builds on)

- `data/<site>.json` → `sensors[]`: `id`, `street`, `hn`/`bld`, `x`,`y` (map units, `W`×`H`), `cx`,`cy` (model grid
  cell, `GW`×`GH`), `lon`,`lat`, `g` (ground height, m).
- `initSite()` builds `HOUSEHOLD[]` from those: `sus` from NOAH hazard around the cell and how low the spot is against
  `gRef`; `expos` a fixed per-sensor factor; `hhDepth(s,t)` gives the simulated depth.
- `computeFlood()` → `fillFlood(..., HOUSEHOLD, FS)` spreads water from the sensors over the terrain, so the drawn flood
  depends on where the sensors are.
- `drawMap()` draws flood, bridges and sensors on `mapCv`; the overlay canvas `ovCv` takes pointer input for pan and
  pinch (`ptrs`, `dragMoved`). `SITEGL` keeps the MapLibre map in step via `applyView()`.
- Campus sites carry the university's location in `site.campus` (`lat`, `lon`). Teachers Village, San Joaquin and UC
  Berkeley have none.

## Approaches

1. **Planning mode on the place page's own map (picked by Gregor).** The button turns the map residents already use
   into the planner; the side panel becomes the planner panel. The flood and readings work as they do now, and it works
   in Lite mode. Cost: it touches the busiest code on the page (the map's pointer handling), so dragging must be kept
   apart from panning and tested.
2. A separate planner page (`#tv/plan`) with its own simple map. Safe for the public page, but repeats the map drawing,
   looks plainer, and two maps must be kept in step.
3. Inside the Details (expert) view. Close to expert users, but that view has not been redesigned, so the planner would
   start in the old look.

## Design (as decided)

### Entry and password

- A "Plan sensors" button in the place page's tools, next to "Details" (inside the ☰ menu on phones).
- Pressing it opens a small inline password form in the panel (label "Team password", a "Open planner" button, and
  "Cancel"). Wrong word: "That password didn't match. Ask your team lead for it." Validation on submit only.
- One shared word for all places, set by Gregor. The page stores only its SHA-256 hash and compares the hash of what was
  typed, so the word itself is not in the source. This is still not security; it is stated as such in this doc and in a
  code comment.
- Once unlocked, the page remembers it for the browser session (`sessionStorage`), so reopening the planner skips the
  form.

### Planning mode

- A clear "Planning mode — only you see this" bar across the top of the map, with "Exit planner".
- The public answer, headline and street list are hidden while planning; the map, scenario control and timeline stay.
- The planner works on a copy of the sensors. Exit restores the published `HOUSEHOLD` and redraws.

### Sensors

- Press and drag a sensor marker to move it. A press that starts on a marker moves the sensor; a press anywhere else
  pans the map as today. Pinch still zooms.
- The published data keeps two positions per sensor, and the planner does the same (my call): the **marker** (`x`,`y`)
  is the gate or house and stays exactly where it is dropped; the **model cell** (`cx`,`cy`) snaps to the nearest street
  cell (`STREETMASK`) within 100 m, since the flood fill starts from a street. (Published markers sit 3–95 m from their
  street cell.) Dropped farther than 100 m from any street, the sensor goes back to where it was, with the message
  "Sensors go near a street. Drop it closer to one." Picking a sensor up and dropping it in place leaves its reading
  unchanged.
- "Add sensor": the next tap on the map places a new sensor (snapped the same way), named "New sensor 1", "New
  sensor 2", …
- Selecting a sensor (tap, or Tab to it) shows it in the panel with "Remove sensor". Removing a published sensor
  asks: "Remove BW-H01 (Maginhawa St) from this plan? Reset brings it back." with "Remove" and "Keep".
- Keyboard: arrow keys move the selected sensor one model cell (Shift: five cells), then it snaps when keys are
  released. Escape deselects.
- After each move, recompute for that sensor as `initSite()` does: `x`,`y` and `lon`,`lat` from the drop point;
  `cx`,`cy` from the snap; `gElev` from the model terrain `elev` at `cx`,`cy` (published `g` equals it exactly); the NOAH
  part of `sus` from the marker's cell, as today, with the frozen `gRef`; keep its `expos`. Then rerun the flood fill and redraw.

### Base station

- Drawn as a distinct shape (a tower or triangle, project SVG style), labelled "Base station".
- Starts at `site.campus` (the university) for campus sites. Where a place has none, it starts at the map centre with
  the panel note "Drag the base station to where it will be installed."
- Draggable like a sensor, but it does not snap to streets.

### LoRa links

Decided by Gregor (2026-12-08): LoRaWAN by default, with a mesh switch. The site already describes the units as LoRaWAN
(About page, `SyntheticSensorAPI` `transport`, the sensor card's "dBm (LoRaWAN)"); Noam's idea is a mesh. The team is to
confirm which the hardware does.

- **LoRaWAN (default):** each sensor talks straight to the base station. One range, "Reach to base station", as a slider
  with its value: default 2,000 m (200–5,000 m, steps of 100 m), assuming a rooftop gateway in a city. Each sensor in
  range gets a line to the base station.
- **Mesh switch:** "Sensors relay for each other (mesh)", off by default. When on, a second slider, "Reach between
  sensors": default 300 m (100–1,000 m, steps of 50 m); sensor-to-sensor lines are drawn (thinner than base-station
  lines), and a sensor counts as connected if it reaches the base station directly or through other sensors. Hops by
  breadth-first search.
- Both sliders carry the line "Assumed ranges. Replace them with the radio's tested range."
- Distance is straight-line (haversine on `lat`,`lon`).
- A sensor with no path to the base station is drawn as a hollow ring with a dashed outline and listed in the panel as
  "No link to base station".
- Note for testers: published campus sensors are at least 300 m apart (`build_data.py`), so with mesh on at 300 m few
  or no sensor links appear on most campuses. That is the honest result of the assumption, not a bug.

### Panel

- Summary: "8 sensors · 7 reach the base station · 1 has no link".
- Selected sensor: name and street, ground height, its peak depth in the chosen scenario, distance to the base station,
  and (mesh on) its number of links and hops to the base station.
- Buttons: "Add sensor", "Reset to proposed spots" (asks first: "Replace your plan with the 8 proposed spots?"), "Exit
  planner".

### Saving

- The plan saves itself on every change to `localStorage` key `bw-plan-<site>`: sensor positions (and which published
  sensors were removed), new sensors, base station position, the mesh switch and the ranges.
- Reopening the planner on the same device restores it. Reset clears it.

## Left to the builder

- Exact line weights, colours and the base station's shape, within the profile.
- Where the planner's state lives in the code and how the pointer handling is split between pan and sensor drag.
- Tests: at least planner unlock, drag-versus-pan, snap, link and hop counts, save and restore, and that exiting
  restores the published sensors and answer. Follow the existing `test_*.js` style.
- Updating `docs/HANDOFF.md` and the Accessibility page if the planner needs a line there.

## Open (Gregor or the team)

- The shared password itself.
- The LoRa radio's real range, to replace the assumed defaults, and whether the hardware relays (mesh) or not.
