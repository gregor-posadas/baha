import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLAN, distM, mapToLonLat, lonLatToMap, snapToStreet, sensorModel, network, parsePlan, signalEstimate, cleanName, packetAt, packetTravel, packetPhase, packetShare, packetNoLink } from './planner.js';

const near = (a, b, eps, m) => assert.ok(Math.abs(a - b) <= eps, `${m}: ${a} vs ${b}`);
const TV = { bbox: [121.047, 14.63, 121.0755, 14.6545], W: 1200, H: 1059 };

test('constants match the spec', () => {
  assert.deepEqual(PLAN, { MAX_SENSORS: 40, SNAP_M: 100, BASE_M: { def: 2000, min: 200, max: 5000, step: 100 },
    MESH_M: { def: 300, min: 100, max: 1000, step: 50 } });
});

test('distM: 0.01 deg of longitude at 14.63 N is about 1075.9 m', () => {
  near(distM(14.63, 121.05, 14.63, 121.06), 1075.9, 0.5, 'distance');   // 111195 m × 0.01 × cos 14.63°
});

test('map and lon/lat convert both ways; the map origin is the north-west corner', () => {
  const ll = mapToLonLat(TV.bbox, TV.W, TV.H, 0, 0);
  near(ll.lon, 121.047, 1e-9, 'lon'); near(ll.lat, 14.6545, 1e-9, 'lat');
  for (const [x, y] of [[616.9, 758.7], [0, 1059], [1200, 0]]) {
    const a = mapToLonLat(TV.bbox, TV.W, TV.H, x, y), b = lonLatToMap(TV.bbox, TV.W, TV.H, a.lon, a.lat);
    near(b.x, x, 1e-6, 'x'); near(b.y, y, 1e-6, 'y');
  }
});

test('snapToStreet finds the nearest street cell within the limit', () => {
  const m = new Uint8Array(25); m[2 * 5 + 4] = 1;
  assert.deepEqual(snapToStreet(m, 5, 5, 0, 2, 5), { cx: 4, cy: 2 });
  assert.equal(snapToStreet(m, 5, 5, 0, 2, 3), null);
  assert.deepEqual(snapToStreet(m, 5, 5, 4, 2, 0), { cx: 4, cy: 2 });
});

test('snapToStreet: equal distances resolve to the lowest cell index', () => {
  const m = new Uint8Array(9); m[1] = 1; m[3] = 1;          // (1,0) and (0,1), both 1 cell from (1,1)... and (0,0) is not street
  assert.deepEqual(snapToStreet(m, 3, 3, 0, 0, 2), { cx: 1, cy: 0 });
});

test('sensorModel: ground from the model cell, NOAH from the marker cell, sus clamped', () => {
  const GW = 4, GH = 4, elev = new Float32Array(16).fill(50); elev[2 * 4 + 3] = 42;   // model cell (3,2)
  const z = () => new Uint8Array(16), n5 = z(); n5[0] = 3;                            // hazard only at marker cell (0,0)
  const base = { W: 400, H: 400, GW, GH, elev, noah5: n5, noah25: z(), noah100: z(), nb: 0 };
  const a = sensorModel({ ...base, x: 10, y: 10, cx: 3, cy: 2, gRef: 50 });
  assert.equal(a.gElev, 42); assert.equal(a.noahCls, 3);
  near(a.sus, Math.min(2.6, 0.35 + 0.5 * (50 - 42) / 4 + 0.45 * 3 * 0.5), 1e-9, 'sus');
  const b = sensorModel({ ...base, x: 350, y: 350, cx: 3, cy: 2, gRef: 50 });       // marker cell (3,3): no hazard
  assert.equal(b.noahCls, 0);
  assert.equal(sensorModel({ ...base, x: 350, y: 350, cx: 3, cy: 2, gRef: 0 }).sus, 0.15);
  assert.equal(sensorModel({ ...base, x: 10, y: 10, cx: 3, cy: 2, gRef: 100 }).sus, 2.6);
});

// the base at (14.63, 121.05); sensors due east at 150, 400, 650 and 1,200 m
const BASE = { lat: 14.63, lon: 121.05 };
const east = (m) => ({ lat: 14.63, lon: 121.05 + m / distM(14.63, 121.05, 14.63, 121.06) * 0.01 });
const ROW = [150, 400, 650, 1200].map(east);

test('network, LoRaWAN only: a sensor is linked when it reaches the base directly', () => {
  assert.deepEqual(network(ROW, BASE, { mesh: false, baseM: 200, meshM: 300 }),
    { baseLinks: [0], links: [], hops: [1, null, null, null], next: [-1, null, null, null], connected: 1 });
});

test('network, mesh: sensors relay; hops counted from the base', () => {
  assert.deepEqual(network(ROW, BASE, { mesh: true, baseM: 200, meshM: 300 }),
    { baseLinks: [0], links: [[0, 1], [1, 2]], hops: [1, 2, 3, null], next: [-1, 0, 1, null], connected: 3 });
});

test('network: no sensors, or no base station', () => {
  assert.deepEqual(network([], BASE, { mesh: true, baseM: 2000, meshM: 300 }), { baseLinks: [], links: [], hops: [], next: [], connected: 0 });
  const r = network(ROW, null, { mesh: true, baseM: 2000, meshM: 300 });
  assert.deepEqual(r.hops, [null, null, null, null]); assert.equal(r.connected, 0); assert.deepEqual(r.baseLinks, []);
});

const IDS = ['BW-H01', 'BW-H02'];
const inBox = { id: 'BW-H01', x: 600, y: 500, lon: 121.06, lat: 14.64 };
const plan = (o) => JSON.stringify({ v: 1, sensors: [inBox], removed: [], base: null, mesh: false, baseM: 2000, meshM: 300, ...o });

test('parsePlan rejects bad JSON and other versions', () => {
  assert.equal(parsePlan('{', IDS, TV.bbox), null);
  assert.equal(parsePlan('{"v":2}', IDS, TV.bbox), null);
  assert.equal(parsePlan('null', IDS, TV.bbox), null);
});

test('parsePlan drops sensors outside the box and unknown published ids; keeps new ones', () => {
  const p = parsePlan(plan({ sensors: [inBox, { ...inBox, id: 'BW-H01', lon: 120 }, { ...inBox, id: 'BW-OLD' },
    { ...inBox, id: 'BW-N01', fresh: true }] }), IDS, TV.bbox);
  assert.deepEqual(p.sensors.map((s) => s.id), ['BW-H01', 'BW-N01']);
});

test('parsePlan clamps ranges and keeps at most 40 sensors', () => {
  const many = Array.from({ length: 45 }, (_, i) => ({ ...inBox, id: 'BW-N' + String(i + 1).padStart(2, '0'), fresh: true }));
  const p = parsePlan(plan({ sensors: many, baseM: 99999, meshM: 1 }), IDS, TV.bbox);
  assert.equal(p.sensors.length, 40); assert.equal(p.baseM, 5000); assert.equal(p.meshM, 100);
});

test('parsePlan keeps a base station inside the box and the removed list of known ids only', () => {
  const p = parsePlan(plan({ base: { lon: 121.05, lat: 14.64 }, removed: ['BW-H02', 'BW-XX'], mesh: true }), IDS, TV.bbox);
  assert.deepEqual(p.base, { lon: 121.05, lat: 14.64 }); assert.deepEqual(p.removed, ['BW-H02']); assert.equal(p.mesh, true);
  assert.equal(parsePlan(plan({ base: { lon: 0, lat: 0 } }), IDS, TV.bbox).base, null);
});

test('parsePlan drops new sensors whose id is not BW-N<number>', () => {
  const p = parsePlan(plan({ sensors: [{ ...inBox, id: 'BW-N07', fresh: true }, { ...inBox, id: 'x', fresh: true },
    { ...inBox, id: 'BW-Nab', fresh: true }] }), IDS, TV.bbox);
  assert.deepEqual(p.sensors.map((s) => s.id), ['BW-N07']);
});

test('parsePlan, given the map size, places sensors from lon/lat and ignores saved x/y', () => {
  const W = 1000, H = 800, m = lonLatToMap(TV.bbox, W, H, inBox.lon, inBox.lat);
  const p = parsePlan(plan({ sensors: [{ ...inBox, x: -50, y: 99999 }] }), IDS, TV.bbox, { W, H });
  assert.equal(p.sensors.length, 1);
  assert.ok(Math.abs(p.sensors[0].x - m.x) < 1e-9 && Math.abs(p.sensors[0].y - m.y) < 1e-9);
});

test('parsePlan keeps caretakers for sensors in the plan only, trimmed and cut to 80', () => {
  const p = parsePlan(plan({ sensors: [inBox, { ...inBox, id: 'BW-N01', fresh: true }],
    caretakers: { 'BW-H01': '  Aling Nena  ', 'BW-OLD': 'x', 'BW-N01': 'a'.repeat(120), 'BW-H02': 7 } }), IDS, TV.bbox);
  assert.deepEqual(p.caretakers, { 'BW-H01': 'Aling Nena', 'BW-N01': 'a'.repeat(80) });
});

test('parsePlan reads baseInfo and defaults it', () => {
  assert.deepEqual(parsePlan(plan({ baseInfo: { name: ' PUP Main ', operator: 5 } }), IDS, TV.bbox).baseInfo, { name: 'PUP Main', operator: '' });
  const old = parsePlan(plan({}), IDS, TV.bbox);
  assert.deepEqual(old.baseInfo, { name: '', operator: '' });
  assert.deepEqual(old.caretakers, {});
});

test('signalEstimate bands', () => {
  assert.equal(signalEstimate(900, 2000), 'Strong');
  assert.equal(signalEstimate(1000, 2000), 'Strong');
  assert.equal(signalEstimate(1500, 2000), 'Fair');
  assert.equal(signalEstimate(2000, 2000), 'Weak');
  assert.equal(signalEstimate(2001, 2000), 'No link');
});

test('cleanName trims, cuts to 80 and refuses non-strings', () => {
  assert.equal(cleanName('  x  '), 'x');
  assert.equal(cleanName('b'.repeat(90)).length, 80);
  assert.equal(cleanName(null), '');
  assert.equal(cleanName({}), '');
});

test('network next: direct, relayed, none', () => {
  const three = ROW.slice(0, 3);
  assert.deepEqual(network(three, BASE, { mesh: true, baseM: 200, meshM: 300 }).next, [-1, 0, 1]);
  assert.deepEqual(network(three, BASE, { mesh: false, baseM: 200, meshM: 300 }).next, [-1, null, null]);
});

const sameAs = (a, b) => { for (const k of Object.keys(b)) assert.ok(Math.abs(a[k] - b[k]) < 1e-9, `${k}: ${a[k]} vs ${b[k]}`); assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort()); };
test('packetAt walks the legs at an even pace', () => {
  sameAs(packetAt(0.15, 0.1, [100, 300], 0.4), { leg: 0, f: 0.5 });
  sameAs(packetAt(0.4, 0.1, [100, 300], 0.4), { leg: 1, f: 2 / 3 });
});

test('packetAt rings after arrival, then nothing', () => {
  sameAs(packetAt(0.55, 0.1, [100], 0.4), { ring: 0.5 });
  assert.equal(packetAt(0.7, 0.1, [100], 0.4), null);
});

test('packetAt wraps across the window', () => {
  sameAs(packetAt(0.05, 0.9, [100], 0.4), { leg: 0, f: 0.375 });
});

test('packetTravel limits', () => {
  assert.equal(packetTravel(60), 0.35);
  assert.ok(Math.abs(packetTravel(240) - 0.36) < 1e-9);
  assert.equal(packetTravel(720), 0.7);   // leaves room for the arrival ring inside the window
});

test('packetPhase is stable and spread', () => {
  assert.equal(packetPhase('BW-H01'), packetPhase('BW-H01'));
  const ps = Array.from({ length: 40 }, (_, k) => packetPhase('BW-H' + String(k + 1).padStart(2, '0')));
  assert.ok(ps.every((p) => p >= 0 && p < 1));
  assert.ok(new Set(ps.map((p) => p.toFixed(2))).size >= 30);
});

test('packetAt takes the ring length when given', () => {
  sameAs(packetAt(0.45, 0.1, [100], 0.3, 0.2), { ring: 0.25 });
});

test('packetShare: short routes still take 0.3 s; the ring lasts 0.25 s', () => {
  // a window lasts 600/speed s; at 720× that is 0.83 s
  const s720 = packetShare(109, 1268, 720);
  assert.ok(Math.abs(s720.travel - 0.36) < 1e-9 && Math.abs(s720.ring - 0.3) < 1e-9, JSON.stringify(s720));
  const long720 = packetShare(1268, 1268, 720);
  assert.ok(Math.abs(long720.travel - 0.7) < 1e-9 && long720.travel + long720.ring <= 1 + 1e-9, JSON.stringify(long720));
  const s60 = packetShare(109, 1268, 60);   // a window lasts 10 s
  assert.ok(Math.abs(s60.travel - Math.max(0.35 * 109 / 1268, 0.03)) < 1e-9 && Math.abs(s60.ring - 0.025) < 1e-9, JSON.stringify(s60));
  assert.deepEqual(packetShare(0, 0, 240), { travel: Math.max(packetTravel(240), 0.12), ring: 0.1 });   // no routes yet: the longest share
});

test('packetNoLink: sets out for 0.3 s or 15 % of the window, whichever is longer', () => {
  assert.equal(packetNoLink(0.5, 0.9, 720), null);
  const q = packetNoLink(0.18, 0, 720);   // share 0.36 at 720×
  assert.ok(Math.abs(q.f - 0.5) < 1e-9, JSON.stringify(q));
  assert.ok(Math.abs(packetNoLink(0.075, 0, 60).f - 0.5) < 1e-9);   // share 0.15 at 60×
  assert.equal(packetNoLink(0.2, 0, 60), null);
});
