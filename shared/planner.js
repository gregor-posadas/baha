// The sensor planner's arithmetic (spec docs/superpowers/specs/2026-12-08-sensor-planner-design.md). Pure: no DOM,
// no clock. Inlined into the page by build_html.py (which strips `export `); tested by planner.test.js under Deno.
export const PLAN = {
  MAX_SENSORS: 40,                                   // the flood fill keeps the source sensor in an Int8Array
  SNAP_M: 100,                                       // a sensor's model cell snaps to a street within this distance
  BASE_M: { def: 2000, min: 200, max: 5000, step: 100 },   // assumed LoRaWAN reach to a rooftop base station
  MESH_M: { def: 300, min: 100, max: 1000, step: 50 },     // assumed reach between sensors at street height
};

// Great-circle distance in metres.
export function distM(lat1, lon1, lat2, lon2) {
  const R = 6371008.8, r = Math.PI / 180, dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

// Map units (W×H, y down from the north edge) and lon/lat, linear in the site's bbox [west, south, east, north].
export function mapToLonLat(bbox, W, H, x, y) {
  return { lon: bbox[0] + (x / W) * (bbox[2] - bbox[0]), lat: bbox[3] - (y / H) * (bbox[3] - bbox[1]) };
}
export function lonLatToMap(bbox, W, H, lon, lat) {
  return { x: ((lon - bbox[0]) / (bbox[2] - bbox[0])) * W, y: ((bbox[3] - lat) / (bbox[3] - bbox[1])) * H };
}

// The nearest street cell (mask value 1) to (gx, gy) within maxCells, by straight-line cell distance; ties go to the
// lowest cell index. null when there is none.
export function snapToStreet(mask, GW, GH, gx, gy, maxCells) {
  let best = null, bd = Infinity, bi = Infinity;
  const r = Math.floor(maxCells);
  for (let y = Math.max(0, gy - r); y <= Math.min(GH - 1, gy + r); y++)
    for (let x = Math.max(0, gx - r); x <= Math.min(GW - 1, gx + r); x++) {
      const i = y * GW + x;
      if (mask[i] !== 1) continue;
      const d = Math.hypot(x - gx, y - gy);
      if (d > maxCells) continue;
      if (d < bd || (d === bd && i < bi)) { bd = d; bi = i; best = { cx: x, cy: y }; }
    }
  return best;
}

// A sensor's model inputs at a new spot, as the page's initSite() builds them: ground height from the model cell
// (cx, cy); the NOAH hazard from the marker's own cell, its highest class within nb cells; gRef frozen by the caller.
export function sensorModel({ x, y, cx, cy, W, H, GW, GH, elev, noah5, noah25, noah100, nb, gRef }) {
  const gx = Math.min(Math.floor((x / W) * GW), GW - 1), gy = Math.min(Math.floor((y / H) * GH), GH - 1);
  const around = (g) => {
    let m = 0;
    for (let dy = -nb; dy <= nb; dy++) for (let dx = -nb; dx <= nb; dx++) {
      const X = gx + dx, Y = gy + dy;
      if (X >= 0 && Y >= 0 && X < GW && Y < GH) m = Math.max(m, g[Y * GW + X]);
    }
    return m;
  };
  const h5 = around(noah5), h25 = around(noah25), h100 = around(noah100), gElev = elev[cy * GW + cx];
  const sus = Math.min(2.6, Math.max(0.15, 0.35 + 0.5 * (gRef - gElev) / 4 + 0.45 * (h5 * 0.5 + h25 * 0.3 + h100 * 0.2)));
  return { gElev, sus, noahCls: Math.max(h5, h25, h100) };
}

// Who can talk to whom. LoRaWAN: each sensor needs its own link to the base station (hops 1 or null). Mesh: sensors
// within meshM relay for each other; hops by breadth-first search from the base. Distances are straight-line.
export function network(sensors, base, { mesh, baseM, meshM }) {
  const n = sensors.length, hops = new Array(n).fill(null), next = new Array(n).fill(null), baseLinks = [], links = [];
  if (base) for (let i = 0; i < n; i++) if (distM(base.lat, base.lon, sensors[i].lat, sensors[i].lon) <= baseM) baseLinks.push(i);
  if (mesh)
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++)
      if (distM(sensors[i].lat, sensors[i].lon, sensors[j].lat, sensors[j].lon) <= meshM) links.push([i, j]);
  const q = [];
  for (const i of baseLinks) { hops[i] = 1; next[i] = -1; q.push(i); }
  if (mesh) {
    const adj = Array.from({ length: n }, () => []);
    for (const [i, j] of links) { adj[i].push(j); adj[j].push(i); }
    while (q.length) { const i = q.shift(); for (const j of adj[i]) if (hops[j] === null) { hops[j] = hops[i] + 1; next[j] = i; q.push(j); } }
  }
  return { baseLinks, links, hops, next, connected: hops.filter((h) => h !== null).length };
}

// A name typed in the planner (caretaker, site name, operator): trimmed, at most 80 characters; anything else is "".
export function cleanName(v) { return typeof v === 'string' ? v.trim().slice(0, 80) : ''; }

// The planner's signal estimate from distance against the reach setting (not a measured reading).
export function signalEstimate(dM, reachM) {
  return dM <= 0.5 * reachM ? 'Strong' : dM <= 0.8 * reachM ? 'Fair' : dM <= reachM ? 'Weak' : 'No link';
}

// A saved plan, checked against today's data: null for anything unreadable; sensors outside the box, unknown
// published ids, new ids not shaped BW-N<number> and duplicates dropped; ranges clamped; at most MAX_SENSORS. With the
// map size, x/y come from lon/lat (lon/lat is the record: a data rebuild can change the map's size or box).
export function parsePlan(text, publishedIds, bbox, size) {
  let p;
  try { p = JSON.parse(text); } catch (e) { return null; }
  if (!p || typeof p !== 'object' || p.v !== 1) return null;
  const known = new Set(publishedIds), seen = new Set();
  const inBox = (o) => o && Number.isFinite(o.lon) && Number.isFinite(o.lat) &&
    o.lon >= bbox[0] && o.lon <= bbox[2] && o.lat >= bbox[1] && o.lat <= bbox[3];
  const clamp = (v, r) => (Number.isFinite(v) ? Math.min(r.max, Math.max(r.min, v)) : r.def);
  const sensors = [];
  for (const s of Array.isArray(p.sensors) ? p.sensors : []) {
    if (sensors.length >= PLAN.MAX_SENSORS) break;
    if (!s || typeof s.id !== 'string' || seen.has(s.id) || !inBox(s) || !Number.isFinite(s.x) || !Number.isFinite(s.y)) continue;
    if (s.fresh ? !/^BW-N\d+$/.test(s.id) : !known.has(s.id)) continue;
    seen.add(s.id);
    const { x, y } = size ? lonLatToMap(bbox, size.W, size.H, s.lon, s.lat) : s;
    sensors.push(s.fresh ? { id: s.id, x, y, lon: s.lon, lat: s.lat, fresh: true } : { id: s.id, x, y, lon: s.lon, lat: s.lat });
  }
  return {
    v: 1, sensors,
    removed: (Array.isArray(p.removed) ? p.removed : []).filter((id) => known.has(id)),
    base: inBox(p.base) ? { lon: p.base.lon, lat: p.base.lat } : null,
    mesh: p.mesh === true, baseM: clamp(p.baseM, PLAN.BASE_M), meshM: clamp(p.meshM, PLAN.MESH_M),
    caretakers: Object.fromEntries(sensors.map((s) => [s.id, cleanName(p.caretakers && p.caretakers[s.id])]).filter(([, v]) => v)),
    baseInfo: { name: cleanName(p.baseInfo && p.baseInfo.name), operator: cleanName(p.baseInfo && p.baseInfo.operator) },
  };
}

// Packets on the planner map: one dot per reading. A sensor sends once per window (10 simulated minutes) at its own
// phase; the dot walks the route's legs at an even pace per metre for `travel` of the window, then the base station
// shows a ring for `ring` of the window (default travel/4). t and phase are 0-1 within the window.
export function packetAt(t, phase, legsM, travel, ring = travel / 4) {
  const e = (t - phase + 1) % 1;
  if (e >= travel) { const k = (e - travel) / ring; return k < 1 ? { ring: k } : null; }
  const total = legsM.reduce((a, b) => a + b, 0);
  let d = e / travel * total;
  for (let leg = 0; leg < legsM.length; leg++) { if (d < legsM[leg] || leg === legsM.length - 1) return { leg, f: legsM[leg] ? Math.min(d / legsM[leg], 1) : 1 }; d -= legsM[leg]; }
  return null;
}
// The share of the window the longest route takes: about 0.9 s of real time (speed is simulated minutes per real minute,
// so a window lasts 600/speed s), at least 35 % at slow speeds, at most 70 % at fast ones (the ring needs the rest).
export function packetTravel(speed) { return Math.min(0.7, Math.max(0.35, 0.9 * speed / 600)); }
// One route's shares of the window. Pace is even per metre, but no trip is shorter than 0.3 s of real time and the
// ring lasts 0.25 s, so a sensor next to the mast is still seen to send (the window lasts 600/speed s).
export function packetShare(routeM, maxM, speed) {
  const sec = speed / 600, long = packetTravel(speed);
  return { travel: Math.max(maxM ? long * routeM / maxM : long, 0.3 * sec), ring: 0.25 * sec };
}
// A sensor with no link: its dot sets out for 0.3 s of real time or 15 % of the window, whichever is longer.
// Returns { f } (0-1 along its short path) or null.
export function packetNoLink(t, phase, speed) {
  const share = Math.max(0.15, 0.3 * speed / 600), e = (t - phase + 1) % 1;
  return e < share ? { f: e / share } : null;
}
// Each sensor's fixed send time within the window, from its id (FNV-1a, then a murmur3 finaliser so similar ids spread).
export function packetPhase(id) {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0; h ^= h >>> 16;   // mix: ids differ only at the end
  return (h >>> 0) / 4294967296;
}
