# Redesign handoff (2026-12-02)

State of the December 2026 redesign, written so a new Claude Code session can pick it up without the earlier conversation.
Read `.ux-profile.md` first. It holds the design rules this work follows.

## Build, preview, test

- The site is one generated page. Edit `template.html`, then run `python3 build_html.py` to write `bahawatch_dashboard.html`. Never edit the generated file.
- Preview and tests use `BW_TEST_BASEMAP=offline node tools/test_server.js` (http://127.0.0.1:8765/bahawatch_dashboard.html). Add `?real` handling as in `test_flood_look.js` to see the real map tiles.
- Without Node, the same server runs under Deno: `deno run --unstable-detect-cjs --allow-net=127.0.0.1 --allow-read --allow-env tools/test_server.js` (also saved as `bahawatch-preview` in `.claude/launch.json`). The Playwright tests still need Node.
- Run everything with `./test_pages.sh`, or name files, for example `./test_pages.sh test_home.js test_a11y.js`.
- Bump the cache name in `sw.js` (`bahawatch-vN`) with every visible change, or returning visitors keep the old page.
- Live site: GitHub Pages from `main`, at gregor-posadas.github.io/baha/bahawatch_dashboard.html.

## What is built

- **Skin:** Inter, cool off-white ground, soft cards, pill controls. The block starts at the comment "December 2026 redesign" in `template.html`. Later blocks are appended in order and override earlier ones.
- **Homepage:** a landing page with three doors (Gregor, 2026-12-03: "still feels text heavy"), each a page of its own inside `#home` (`homeEnter()`, `HOME_PAGES`; every block names its pages in `data-hm`):
  - `#home`: the "Babaha ba?" hero with the flooding map, then three door cards (`.hm-doors`): For communities, "Check your street"; For institutions, "Run flood sensors with us"; Learn about BahaWatch, "How it works". On phones the doors come straight after the headline and the hero map follows them.
  - `#home/communities`: the place cards (PhilDev campuses, Teachers Village, San Joaquin, Try reporting, UC Berkeley, How it works).
  - `#home/institutions`: Why BahaWatch, collaborators and the call to partner, the timeline, contact. `#home/contact` opens this page at Contact.
  - `#home/how`: Three parts, the five stops ("Step by step"), the team.
  - Each page has a "‹ Home" link, an eyebrow and its own h1 (`.hm-ph`, a div: a global rule hides `<header>` in the map view). The page headings take focus on navigation.
  - Team photos are the originals.
  - The headline's three lines rise and settle one after another, twice, when the page opens (`hmWave()`).
  - The hero map floods on a loop: it zooms into 43 Mayaman (BW-H07), the water spreads around it, it zooms back out at the storm's peak, fades and restarts. Sensors on it change shape and ping as they read water. The water is data in `shared/home/hero-flood.png`, made by `tools/build_hero_flood.mjs` with the page's own flood model; rerun it if `data/tv.json`, the scenario or `hero-map.jpg` changes. The card quotes BW-H07's peak (80 cm); keep it in step with the script's printout.
  - The hero labels are glass (Gregor's request), and the hero JPG is the grey-basemap capture warmed with a CSS filter. Retake it from the current basemap when convenient.
  - Card 3 ("The answer") shows a crop of the same map with the peak flood, drawn by the hero script into `#hm-ans-flood`.
  - How it works: light illustration tiles, a hairline with a running blue signal, numbered dots that ring as it passes, smoother loops. The sensor is drawn from Gregor's photo (thin black stake with a blue cap, tall white pipe with a wider top coupling, end cap and nozzle, two black straps) in the stops, card 1 and the side-view figure.
  - Collaborator logos lift and grow on hover.
  - The Spread and Answer tiles and the side view / plan figure are drawn in the map's own palette (paper land, pale outlined buildings, white streets with a casing, flood blue, slate lines). The side view's water and level line used to fade out over each 9 s loop; their keyframes now hold full opacity until the loop's end.
  - "Listen" is a 36 px pill with an invisible band that keeps the 48 px tap target. The communities door's "Open the flood maps" pill pings like a sensor five times after the page opens, and again when the door is hovered or focused.
- **Navigation:** Home, a place picker (`.st-toggle`, which names the current place; its menu fades and rises in, items staggered), Try reporting, Flood history, About, Accessibility. On the map bar the logo and name are one pill link home (`.p-brand`) and the Home tab is hidden. Route changes cross-fade with the View Transitions API (`goSoft()`; skipped under reduced motion and automation).
- **Simple map view (`body[data-view="public"]`, not Try mode):** the map fills the window. A glass top bar (`.p-bar`), a glass answer panel (`.p-panel`, left on desktop, a bottom sheet under 900 px) and glass map buttons float on it. Glass tokens: `--glass`, `--glass-thin`, `--glass-blur`, `--glass-edge`, `--g64/72/80`.
  - Panel order: search (`#p-search`), verdict card (`#p-area`, with `#p-area-word`), demo chip, depth figure, walking / motorcycle / car rows (`#p-pass`), street list toggle (`#p-list-t`).
  - Opened on request: Map layers with the legend (`#p-layers`), Simulated weather (`#sim-btn` opens `#p-ctrl`), Monitored streets.
  - Under automation (`navigator.webdriver`) the weather bar and street list start open, so the older tests still find them.
  - `viewInset()` reports how much of each edge the floating chrome covers. `fitSensors()` uses it to centre the sensors in the free area.
- **Basemap:** `mapGrey()` (name is historical) recolours the MapLibre style: warm paper land, pale blue water, outlined buildings, pale yellow main roads, with a dark set. Saturated blue is for flood water only.
- **Sensors:** grow on hover, ping ring plus one small bump per ping while they measure water (`drawOverlayCanvas` in 2D, `.v3d-mk` CSS in 3D). The 3D markers are SVG copies of the 2D ones (`V3D_SHAPE`), outlines included.
- **Sensor card (`#s-card`, `sCardOpen()` / `sCardFill()` / `sCardPlace()`):** clicking a sensor on the map, flat or 3D, opens a glass card beside it: ID, water now, location and coordinates, ground height, caretaker, mount, battery, signal, last reading. Clicking the sensor again, the ×, the empty map or Escape closes it. Battery and signal come from `SyntheticSensorAPI` and are labelled simulated. Caretakers are not named: a household unit says "Household at <address>", a campus unit "<campus> campus team".
- **3D view:** `v3dSet()`. Tilts the same MapLibre map, extrudes buildings at one assumed height (8 m) and draws the water as one smooth WebGL surface (`v3dWaterLayer()`, a custom layer): the flood model's shoreline field sampled bicubically, with small waves, a pale shoreline and depth colour. Labelled sensor markers, a compass and turn buttons. Going back to 2D eases the camera flat onto the flat map's view (300 ms), fades the flat map in (200 ms), then removes the 3D layers (`v3dTeardown()`). The ground itself is still flat: relief would need DEM tiles.
- **Disclosures:** every `<details>` opens with its rows dropping in and closes with them lifting out (150 ms) before it folds (`details.bw-closing`, a document click handler). A second click during the close keeps it open.
- **Other details:** the Map layers panel closes with its ×, Escape or the button, with an exit animation; the demo notice under the answer is a footnote; the locate button is a crosshair with hover scale and "Where are you?" is a glass sheet that animates out when skipped; national pins scale on hover without shifting when pressed; every `<details>` reveals its contents with a short rise; the walking, motorcycle and sedan icons were redrawn.
- **Theme:** light by default (Gregor, 2026-12-03: it reads better). Only a theme the reader picks with the button is remembered (`bw-theme-choice`); the old `bw-theme` key, which also stored the system's choice, is ignored. Tests that need dark set that key with `addInitScript`.
- **Term notes (`.tt`):** `tipPlace()` measures where the fixed note really sits and corrects for it, and re-places it every frame while open, because a transformed ancestor (the How it works cards lift on hover) makes that card, not the window, the note's frame.
- **Depth figure:** flat line drawings (adult and child with short side-parted haircuts, Honda Click 125 size scooter, Toyota Vios size sedan), one moving wave, feet-and-inch labels.
  - In the simple map view the panel shows the two people only, with the ruler moved beside them (`figMode()`, class `fig-compact`), so the labels read at about 14 px. "Compare with a motorcycle and car" or a click on the figure moves the same live SVG into a glass panel beside the map (`#fig-big`, `figOpen()` / `figClose()`); on phones it sits under the bar and scrolls sideways. Escape, × or a click outside closes it and focus returns. The placeholder text "Shown beside the map" and the button label are English only.

## Open items

1. **A tab for the real interface (Gregor's item 13).** Undecided. There are no live sensors and `API_BASE` is not configured, so there is no true data to show. Two honest options were offered: an empty live tab ("No sensors reporting yet"), or a clean preview that hides demo chrome but keeps one "Simulated" tag. Do not present simulated data without a label.
2. **Depth figure enlarging (item 9).** Done 2026-12-02: compact people-only figure in the panel, full figure in a panel beside the map.
3. **Transitions between pages.** Done 2026-12-02: route changes cross-fade (`goSoft()`). Browsers without View Transitions still cut.
4. **3D water.** Done 2026-12-02: a smooth shader surface replaced the prisms, with no new library. Real terrain relief under it is still open (needs DEM tiles).
5. **Building heights.** One assumed 8 m for the Philippine sites. UC Berkeley now uses the OpenFreeMap world basemap on its site map too (it used to keep its own drawn base), so its 3D view extrudes OpenStreetMap's buildings with their mapped `render_height`. This makes Berkeley's map depend on tiles.openfreemap.org; without them it falls back to the drawn base. The offline test server only swaps the Philippine style, so check `test_berkeley*` and any test that opens `#berkeley` before merging. Google Open Buildings 2.5D Temporal covers the Philippines (CC BY 4.0) but needs Earth Engine to export.
6. **Translations.** New strings are English only: search placeholder and results, "Map layers" and its switches, "Monitored streets" toggle, the pass rows, "Places", the new homepage text, the 3D button labels, the sensor card.
7. **Details (expert) view** keeps its old layout and its own drawn basemap. Only the skin changed there.
8. **Not checked:** animations in motion (only still screenshots were reviewed), the 3D controls and the search list with a screen reader, real phones.
9. **Mockup gaps on the map view:** no Streets / Sensors / History tabs in the panel, the timeline is still the line chart, the car row says "Sedan".
10. **Map label glyphs** are still built for Atkinson Hyperlegible. Rebuild them for Inter.
11. **Open questions for the team:** whether the MMDA "tire 26 in" mark should sit above a real 60 cm sedan tyre, and whether the motorcycle thresholds (15 cm and 30 cm) hold for a scooter. Noam could check a real Click.
12. **Animated icons.** Done 2026-12-02: menu, search, theme, locate, layers, play, listen and copy use useanimations' static SVGs with the motion rebuilt in CSS (`ua()`, "useAnimations icons" CSS block). Earlier note: Gregor asked for icons from useanimations.com (MIT, Lottie with static SVGs). It has no walking, motorcycle or car icon, so those three were redrawn by hand. Whether to adopt its other icons (menu, search, theme, locate, layers, play, listen, copy) is open; the profile allows Project SVG icons only, so the likely route is their static SVGs with the motion rebuilt in CSS, not the Lottie player.

13. **Map look.** Done 2026-12-02 and made the default (`mapLook()` after `mapGrey()`, which now carries the look's colours). Quieter buildings, main roads wider than side streets with larger, darker names, stronger named creeks, barangay names, and civic places (schools, hospitals, halls, police, fire) as grey dots from zoom 16. The PhilDev national map (`NATGL`) gets the same colours, road widths and civic places through `mapStyleOn()`; barangay and creek names stay on the place maps. A soft FABDEM relief was tried and dropped at Gregor's call: it distracted. The civic places come from OpenFreeMap's POI layer (`bw-omt` source), so the Philippine maps now fetch tiles.openfreemap.org at zoom 16 and above; they are skipped under `navigator.webdriver`. Self-host them later if that dependency matters. Barangay boundaries would need the polygons from `tools/extract_barangays.py` in the site tiles.

14. **Elevated roads (2026-12-03).** Flyovers, bridges, skyways and the LRT/MRT stand above the water, but the flood canvas covered them, and the campus model treated bridges and flyovers as ground streets: it lowered them into the terrain as water paths, could call them not passable, and BW-MAPUA-06 is pinned to the Binondo-Intramuros Bridge.
    - Now (page): `drawBridges()` draws elevated ways above the 2D flood in the road colours on a soft shadow. They come from the site file's `bridges` when it has them, else from OpenFreeMap's road tiles (`brunnel=bridge`, loaded by the invisible `bw-look-bridge` layer; skipped under automation). The 3D view does not draw them above its water yet.
    - Pipeline: `pipeline/osm_extract.py` keeps `bridge`, `layer` and `railway`, and takes expressways and rail only where elevated. `build_data.py` lists elevated ways in `bridges` and keeps them out of the street mask, the carve, the street names and the units' streets.
    - Rebuilt on Gregor's Windows PC (2026-12-03) for the 24 campuses whose cuts are there (venv `~/bw-venv`, cuts linked in as `inputs/campuses`; the old extracts are kept beside them as `osm.before-bridges.geojson`). Every file now has `bridges` (1 to 141 ways). A reused unit whose street's nearest part is now elevated takes the nearest ground street's name (house, id and position unchanged): BW-MAPUA-06 Binondo-Intramuros Bridge → Riverside Drive, BW-JRU-03 Lubiran St → San Roque St, BW-PLP-06 Pasig Boulevard → A. Flores St, BW-XU-03 J. V. Seriña St → Mayor Hermenegildo J. Avanceña St.
    - Windows: `build_data.py` now reads the OSM file as UTF-8 (the cp1252 default garbled ñ); run the tools with `PYTHONUTF8=1` to be safe. `tools/build_places.py` keeps a site's places when its `barangays.geojson` is not on the machine (cdm).
    - Open: Teachers Village (its NOAH shapefiles, `inputs/noah/`), San Joaquin (`inputs/campuses/sjq/outline.geojson`), CDM (no cut on the PC) and UC Berkeley (footbridge sensors, on purpose) were not rebuilt and have no `bridges` yet; the page draws theirs from OpenFreeMap. Rebuilding Teachers Village also means rerunning `tools/build_hero_flood.mjs` and checking the hero card's 80 cm.

15. **Lite mode (2026-12-08).** For slow or costly mobile data (feedback relayed by Gregor). A "Lite" button beside every theme button; `localStorage` `bw-lite` holds the choice ("1"/"0"); with none, a head script turns Lite on when `navigator.connection.saveData` is set or the connection is 2G, and sets `data-lite` on `<html>` before anything loads. Switching reloads the page.
    - In Lite: `bwMapLib()` rejects, so every map uses its plain drawing (no MapLibre, no tiles); system fonts (`--font`, `--mono`, `CANVAS_FONT`, and SVG `font-family` attributes); no hero map, place previews, team photos, eyebrow logo or hero flood data; partner logos become their names; Flood history photos stay off until "Show the photos".
    - For everyone: the hero map, logo and place previews now load lazily; the Inter preload moved into the head script (skipped in Lite).
    - Measured on the test server at 375 px: homepage 1105 KB → 212 KB; PUP 389 KB in Lite. Live PUP in normal mode (before this change) was about 3.6 MB before map tiles for the view.
    - Open: the style lists all 29 campus tile archives, so every map reads each archive's header (about 450 KB on GitHub Pages; the local test server has no Range support and sends whole files, about 59 MB). Inter Italic (379 KB) downloads for one italic word on the homepage. The hero flood animation in normal mode was checked in code only (the preview pane was hidden).

## Tests

- Failing before the redesign and still failing: `test_about` (one FAQ link check at 375 px), `test_noaccount`, `test_recent`, `test_report`, `test_try` (favicon request).
- Not run for the 2026-12-02 changes: Node is not installed on this machine. Run `./test_pages.sh` before merging; `test_home` checks the sensor drawings and How it works classes, which were kept.
- New and left in: `test_flood_look` "no water drawn on dry ground" finds 8 of 133,844 pixels. The larger map opens above zoom 14.5, where water is drawn between buildings (`FOOT.open`). The same count appears on the old layout at that zoom.
- `test_home`, `test_words` and `test_newtab` were rewritten for the three homepage pages on 2026-12-03 and have not been run.
- Tests edited to follow the new look: `test_raise` (rewritten), `test_home`, `test_header`, `test_tabs`, `test_about`, `test_campus`, `test_try`, `test_answer`, `test_zoomout`, `test_zoomout_fallback`, `test_a11y`.

## Related

- Mockups (design canvas): https://claude.ai/artifact/WUHZr5f2VNHXweVhJQvkMw
- The original site is the `bahawatch` repo. Branch `redesign-2026-12` there holds an early copy of this work. Its `main` is untouched.
