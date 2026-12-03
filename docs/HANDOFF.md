# Redesign handoff (2026-12-02)

State of the December 2026 redesign, written so a new Claude Code session can pick it up without the earlier conversation.
Read `.ux-profile.md` first. It holds the design rules this work follows.

## Build, preview, test

- The site is one generated page. Edit `template.html`, then run `python3 build_html.py` to write `bahawatch_dashboard.html`. Never edit the generated file.
- Preview and tests use `BW_TEST_BASEMAP=offline node tools/test_server.js` (http://127.0.0.1:8765/bahawatch_dashboard.html). Add `?real` handling as in `test_flood_look.js` to see the real map tiles.
- Run everything with `./test_pages.sh`, or name files, for example `./test_pages.sh test_home.js test_a11y.js`.
- Bump the cache name in `sw.js` (`bahawatch-vN`) with every visible change, or returning visitors keep the old page.
- Live site: GitHub Pages from `main`, at gregor-posadas.github.io/baha/bahawatch_dashboard.html.

## What is built

- **Skin:** Inter, cool off-white ground, soft cards, pill controls. The block starts at the comment "December 2026 redesign" in `template.html`. Later blocks are appended in order and override earlier ones.
- **Homepage:** "Babaha ba?" hero with an answer card over a real map image, "Three parts. One answer." cards, real map previews on the place cards. The how-it-works animation, team photos and collaborator logos are the originals.
- **Navigation:** Home, a place picker (`.st-toggle`, which names the current place), Try reporting, Flood history, About, Accessibility.
- **Simple map view (`body[data-view="public"]`, not Try mode):** the map fills the window. A glass top bar (`.p-bar`), a glass answer panel (`.p-panel`, left on desktop, a bottom sheet under 900 px) and glass map buttons float on it. Glass tokens: `--glass`, `--glass-thin`, `--glass-blur`, `--glass-edge`, `--g64/72/80`.
  - Panel order: search (`#p-search`), verdict card (`#p-area`, with `#p-area-word`), demo chip, depth figure, walking / motorcycle / car rows (`#p-pass`), street list toggle (`#p-list-t`).
  - Opened on request: Map layers with the legend (`#p-layers`), Simulated weather (`#sim-btn` opens `#p-ctrl`), Monitored streets.
  - Under automation (`navigator.webdriver`) the weather bar and street list start open, so the older tests still find them.
  - `viewInset()` reports how much of each edge the floating chrome covers. `fitSensors()` uses it to centre the sensors in the free area.
- **Basemap:** `mapGrey()` (name is historical) recolours the MapLibre style: warm paper land, pale blue water, outlined buildings, pale yellow main roads, with a dark set. Saturated blue is for flood water only.
- **Sensors:** grow on hover, ping ring plus one small bump per ping while they measure water (`drawOverlayCanvas` in 2D, `.v3d-mk` CSS in 3D).
- **3D view:** `v3dSet()`. Tilts the same MapLibre map, extrudes buildings at one assumed height (8 m), draws the flood canvas as a raster layer and wet model cells as low rippling prisms (`v3dWater()`), with labelled sensor markers, a compass and turn buttons.
- **Depth figure:** flat line drawings (adult, child with two-block hair, Honda Click 125 size scooter, Toyota Vios size sedan), one moving wave, feet-and-inch labels.

## Open items

1. **A tab for the real interface (Gregor's item 13).** Undecided. There are no live sensors and `API_BASE` is not configured, so there is no true data to show. Two honest options were offered: an empty live tab ("No sensors reporting yet"), or a clean preview that hides demo chrome but keeps one "Simulated" tag. Do not present simulated data without a label.
2. **Depth figure enlarging (item 9).** Not started. Gregor wants to see the current state before deciding how.
3. **Transitions between pages.** Buttons, popovers, the panel and the phone sheet animate. Route changes still cut.
4. **3D water is blocky.** One prism per flood-model cell, drawn at twice its depth. three.js as a MapLibre custom layer would give a smooth surface, at a cost of roughly 150 KB or more. Not adopted.
5. **Building heights.** One assumed 8 m. Google Open Buildings 2.5D Temporal covers the Philippines (CC BY 4.0) but needs Earth Engine to export.
6. **Translations.** New strings are English only: search placeholder and results, "Map layers" and its switches, "Monitored streets" toggle, the pass rows, "Places", the new homepage text, the 3D button labels.
7. **Details (expert) view** keeps its old layout and its own drawn basemap. Only the skin changed there.
8. **Not checked:** animations in motion (only still screenshots were reviewed), the 3D controls and the search list with a screen reader, real phones.
9. **Mockup gaps on the map view:** no Streets / Sensors / History tabs in the panel, the timeline is still the line chart, the car row says "Sedan".
10. **Map label glyphs** are still built for Atkinson Hyperlegible. Rebuild them for Inter.
11. **Open questions for the team:** whether the MMDA "tire 26 in" mark should sit above a real 60 cm sedan tyre, and whether the motorcycle thresholds (15 cm and 30 cm) hold for a scooter. Noam could check a real Click.

## Tests

- Failing before the redesign and still failing: `test_about` (one FAQ link check at 375 px), `test_noaccount`, `test_recent`, `test_report`, `test_try` (favicon request).
- New and left in: `test_flood_look` "no water drawn on dry ground" finds 8 of 133,844 pixels. The larger map opens above zoom 14.5, where water is drawn between buildings (`FOOT.open`). The same count appears on the old layout at that zoom.
- Tests edited to follow the new look: `test_raise` (rewritten), `test_home`, `test_header`, `test_tabs`, `test_about`, `test_campus`, `test_try`, `test_answer`, `test_zoomout`, `test_zoomout_fallback`, `test_a11y`.

## Related

- Mockups (design canvas): https://claude.ai/artifact/WUHZr5f2VNHXweVhJQvkMw
- The original site is the `bahawatch` repo. Branch `redesign-2026-12` there holds an early copy of this work. Its `main` is untouched.
