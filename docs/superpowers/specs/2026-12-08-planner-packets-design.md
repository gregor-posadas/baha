# Sensor planner: packets on the map (design)

**Date:** 2026-12-08 · **Asked by:** Gregor · **Size:** small change

## Why

In planning mode, the lines show which sensor reaches the base station, but they don't move. Gregor wants the relationship to read at a glance, the way a game shows units talking: you should see data leave a sensor and arrive at the base station.

## What it does

- **One dot is one reading.** Each time a sensor reports (every 10 simulated minutes, about every 2.5 s at normal speed), a small dot leaves it and travels along its line to the base station. When the dot arrives, a ring spreads from the mast and fades.
- **Staggered.** Each sensor sends at its own fixed point within the 10-minute window, taken from its id. The map reads as traffic, not a metronome. A sensor keeps its timing when it is moved.
- **Relaying on.** The dot hops sensor to sensor along the real route, then on to the base station. On every hop it moves at the same pace per metre, so a long relay chain visibly takes longer.
- **No link.** The dot sets out toward the base station and fades before reaching the dashed ring. It shows the sensor trying and failing to get through.
- **Follows the clock.** Positions come from the simulation time. Pausing freezes the dots where they are, and scrubbing moves them. Nothing animates on its own.
- **Reduce motion.** With "reduce motion" on, no dots and no rings are drawn: the planner looks as it does today.
- **Look.**
  - Dots: a 3.5 px dot in the marker ink with a 1.5 px halo in the label-halo colour, so they show on light, dark and satellite maps.
  - Arrival ring: the mast's ink, 0.5 opacity, fading over a quarter of the trip time.
  - Dots are drawn under the markers, so they appear to come out of the sensor.
- **Planning mode only.** The public map is unchanged.

## Approaches considered

- **A. Packets along the lines (chosen by Gregor).** Shows direction, timing and the relay route, and fits the "one dot, one reading" story.
- **B. Radio ripples from each sensor.** Reads as "radio" but shows neither direction nor route.
- **C. Dashes flowing along the lines.** The simplest, but it shows a constant flow, not individual readings.

## How

- **`network()` in `shared/planner.js`** also returns `next`. For each sensor it holds `-1` (sends straight to the base station), the index of the neighbour it relays through (the first nearer neighbour the search finds), or `null` (no link). Deno tests cover all three cases.
- **A new pure helper, `packetAt(t, phase, legsM, travel)`, in `planner.js`.** Given the time within the window (0–1), the sensor's phase, its route's leg lengths and the share of the window a trip takes, it returns the dot's position: the leg number and how far along that leg (0–1). It returns `null` when no dot is out. Deno tests cover the stagger, the leg split and the wrap-around at the window's end.
- **`drawPlan` in `template.html`** draws the dots in its under-markers pass and the arrival rings in its over-markers pass. It uses `tMin` and the `reducedMotion` flag. The overlay already redraws every frame, so no new loop is needed.
- **Timing.** A trip takes 35 % of the 10-minute window for the longest route on the map, and shorter routes take proportionally less. At normal speed the longest trip is under a second.

## Not doing

- Real radio timing, airtime, collisions or lost packets.
- Animation outside planning mode.
- Sound.

## Left to the builder

- The exact hash used for each sensor's phase.
- Easing within a hop (none or a gentle ease-out).

## Amended after review (2026-12-08)

At real distances, two numbers above defeated the aim of seeing data leave and arrive:
- **Short routes blinked.** With pace even per metre and the ring a quarter of the trip, a sensor 100–200 m from the mast showed for about 0.1 s, with a one-frame ring. Now no trip is shorter than 0.3 s of real time, the ring lasts 0.25 s, and the longest trip takes at most 70 % of the window.
- **No-link dots were hidden.** The marker covers 12.5 px and the dashed ring sits at 17 px, so the dot faded out under its own marker. Now it is drawn over the markers, goes from the marker's edge (13 px) out past the dashed ring to 32 px, fading over the second half, and lasts at least 0.3 s.
