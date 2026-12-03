// Builds shared/home/hero-flood.png: the flood on the homepage's hero map, as data for a small animation.
//   node tools/build_hero_flood.mjs        (or: deno run --allow-read --allow-write tools/build_hero_flood.mjs)
// It runs the page's own flood model (shared/flood.js) for Teachers Village through the rising half of the simulated
// typhoon, the same sensors, terrain and arithmetic as initSite() / hhDepth() / computeFlood() in template.html, and
// writes one RGB image laid over shared/home/hero-map.jpg at half its size:
//   R  when the water first reaches the pixel, 1..255 across the run (0 = stays dry)
//   G  how much of the pixel is wet at the end, 0..255 (soft edge)
//   B  depth at the end, in centimetres
// The page fades each pixel in as the clock passes its R value (heroFlood() in template.html). Rebuild this file if
// data/tv.json, the scenario or the hero image changes.
import fs from "node:fs";
import zlib from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fillFlood, scratch, shoreField, bilerp, fineElev } from "../shared/flood.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const D = JSON.parse(fs.readFileSync(path.join(ROOT, "data/tv.json"), "utf8"));
const { W, H, GW, GH } = D, N = GW * GH;
const b64 = s => new Uint8Array(Buffer.from(s, "base64"));
const unrle = s => { const b = b64(s), g = new Uint8Array(N); let o = 0; for (let i = 0; i < b.length; i += 2) { g.fill(b[i + 1], o, o + b[i]); o += b[i]; } return g; };
function noahGrid(d, s, gw, gh) {
  const ew = d.noah_ef ? d.EW : gw, eh = d.noah_ef ? d.EH : gh, b = b64(s), c = new Uint8Array(ew * eh); let o = 0;
  for (let i = 0; i < b.length; i += 2) { c.fill(b[i + 1], o, o + b[i]); o += b[i]; }
  if (!d.noah_ef) return c; const g = new Uint8Array(gw * gh);
  for (let y = 0; y < gh; y++) { const r = Math.floor(y * eh / gh) * ew; for (let x = 0; x < gw; x++) g[y * gw + x] = c[r + Math.floor(x * ew / gw)]; } return g;
}
const mulberry32 = a => function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// ---- the model, as initSite() sets it up
const street = unrle(D.street);
const elevBytes = b64(D.elev), elev = fineElev(new Int16Array(elevBytes.buffer, elevBytes.byteOffset, elevBytes.length / 2), D.EW, D.EH, GW, GH, street, D.carve, D.carve_win || 3);
const cellM = (D.bbox[2] - D.bbox[0]) * 111320 * Math.cos((D.bbox[1] + D.bbox[3]) / 2 * Math.PI / 180) / GW, NB = Math.max(1, Math.round(15 / cellM));
const NOAH = {}; for (const k of ["5", "25", "100"]) NOAH[k] = D.noah && D.noah[k] ? noahGrid(D, D.noah[k], GW, GH) : new Uint8Array(N);
const noah3x3 = (grid, gx, gy) => { let m = 0; for (let dy = -NB; dy <= NB; dy++) for (let dx = -NB; dx <= NB; dx++) { const x = gx + dx, y = gy + dy; if (x < 0 || y < 0 || x >= GW || y >= GH) continue; m = Math.max(m, grid[y * GW + x]); } return m; };
const gs = D.sensors.map(s => s.g).sort((a, b) => a - b), gRef = D.site.g_ref != null ? D.site.g_ref : gs[Math.floor(gs.length / 2)];
const HH = D.sensors.map((s, k) => {
  const gx = Math.min((s.x / W * GW) | 0, GW - 1), gy = Math.min((s.y / H * GH) | 0, GH - 1);
  const h5 = noah3x3(NOAH["5"], gx, gy), h25 = noah3x3(NOAH["25"], gx, gy), h100 = noah3x3(NOAH["100"], gx, gy);
  const sus = Math.min(2.6, Math.max(0.15, 0.35 + 0.5 * (gRef - s.g) / 4 + 0.45 * (h5 * 0.5 + h25 * 0.3 + h100 * 0.2)));
  return { id: s.id, idx: k, cx: s.cx, cy: s.cy, x: s.x, y: s.y, gElev: s.g, gRef, sus, expos: 0.92 + mulberry32(500 + k)() * 0.2, depth: 0 };
});
const sea = D.sea ? unrle(D.sea) : null, block = D.block ? unrle(D.block) : sea;
const G = { elev, block, sea, GW, GH, cellM }, FS = scratch(N);

// ---- the simulated typhoon, as pulse() / hhDepth()
const SC = D.site.scen.typhoon;
const gp = u => { if (u <= 0) return 0; const a = 2.2; return Math.pow(u, a) * Math.exp(a * (1 - u)); };
const pulse = (t, lag) => gp((t - SC.start - lag) / SC.dur) + 0.34 * gp((t - SC.start - lag - 270) / 220);
const hhDepth = (s, t) => Math.min(0.9, Math.max(0, (SC.P * pulse(t, 10 + (s.gRef - s.gElev) * 4) * s.sus - 0.02) * s.expos));
const wetCells = t => { for (const s of HH) s.depth = hhDepth(s, t); fillFlood(G, HH, FS); let n = 0; for (let i = 0; i < N; i++) if (FS.depth[i] > 0.03) n++; return n; };

// the run: from the last dry minute to the minute the most ground is under water (the storm's peak). The card on the
// hero quotes the reading at 43 Mayaman (BW-H07, the sensor its loop zooms into) at that minute, printed below:
// keep the two in step.
let t0 = SC.start, t1 = SC.start, most = 0;
for (let t = SC.start; t <= SC.start + 900; t += 5) { const n = wetCells(t); if (n === 0 && most === 0) t0 = t; if (n > most) { most = n; t1 = t; } }
const FRAMES = 48, fields = [];
for (let k = 0; k < FRAMES; k++) { wetCells(t0 + (t1 - t0) * k / (FRAMES - 1)); fields.push(shoreField(G, FS.depth, false)); }
console.log(`typhoon minutes ${t0}..${t1}; ${most} wet cells of ${N} at the end`);
for (const s of HH) console.log(`  ${s.id} ${(hhDepth(s, t1) * 100).toFixed(0)} cm`);

// ---- where the hero image sits on the model's map: one scale and an offset, fitted to the eight sensor markers
// (their centres measured in hero-map.jpg, 1100 x 900)
const MARK = { "BW-H05": [380, 206.2], "BW-H06": [505.2, 341.5], "BW-H02": [561.1, 411.4], "BW-H08": [410.6, 807.5],
  "BW-H07": [231, 247], "BW-H03": [411, 479], "BW-H04": [354, 594.5], "BW-H01": [599, 723] };
const P = HH.filter(s => MARK[s.id]).map(s => ({ m: [s.x, s.y], i: MARK[s.id], id: s.id })), n = P.length;
const mean = f => P.reduce((a, p) => a + f(p), 0) / n, mx = mean(p => p.m[0]), my = mean(p => p.m[1]), ix = mean(p => p.i[0]), iy = mean(p => p.i[1]);
const S = P.reduce((a, p) => a + (p.m[0] - mx) * (p.i[0] - ix) + (p.m[1] - my) * (p.i[1] - iy), 0) / P.reduce((a, p) => a + (p.m[0] - mx) ** 2 + (p.m[1] - my) ** 2, 0);
const BX = ix - S * mx, BY = iy - S * my;
console.log(`image = ${S.toFixed(4)} x model + (${BX.toFixed(1)}, ${BY.toFixed(1)}); worst marker off by ${Math.max(...P.map(p => Math.hypot(S * p.m[0] + BX - p.i[0], S * p.m[1] + BY - p.i[1]))).toFixed(1)} px`);

// ---- the image
const IW = 1100, IH = 900, OW = IW / 2, OH = IH / 2, rgb = Buffer.alloc(OW * OH * 3);
const at = (F, px, py) => bilerp(F, GW, GH, ((px - BX) / S) / W * GW - 0.5, ((py - BY) / S) / H * GH - 0.5);
const inside = (px, py) => { const x = (px - BX) / S, y = (py - BY) / S; return x >= 0 && y >= 0 && x < W && y < H; };
const last = fields[FRAMES - 1]; let wetPx = 0;
for (let oy = 0; oy < OH; oy++) for (let ox = 0; ox < OW; ox++) {
  const px = (ox + 0.5) * 2, py = (oy + 0.5) * 2; if (!inside(px, py)) continue;
  let cov = 0; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const qx = px + (i - 1) * 0.66, qy = py + (j - 1) * 0.66; if (inside(qx, qy) && at(last, qx, qy) > 0) cov++; }
  if (!cov) continue;
  let k = 0; while (k < FRAMES - 1 && at(fields[k], px, py) <= 0) k++;
  let when = k; if (k > 0) { const a = at(fields[k - 1], px, py), b = at(fields[k], px, py); when = b > a && b > 0 ? k - 1 + Math.min(1, Math.max(0, -a / (b - a))) : k; }
  const o = (oy * OW + ox) * 3;
  rgb[o] = Math.max(1, Math.min(255, Math.round(1 + 254 * when / (FRAMES - 1))));
  rgb[o + 1] = Math.round(255 * cov / 9);
  rgb[o + 2] = Math.max(1, Math.min(255, Math.round(Math.max(0, at(last, px, py)) * 100)));
  wetPx++;
}
// PNG, 8-bit RGB
const crcT = new Int32Array(256).map((_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = b => { let c = -1; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, "ascii"), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(OW, 0); ihdr.writeUInt32BE(OH, 4); ihdr[8] = 8; ihdr[9] = 2;
const raw = Buffer.alloc((OW * 3 + 1) * OH); for (let y = 0; y < OH; y++) rgb.copy(raw, y * (OW * 3 + 1) + 1, y * OW * 3, (y + 1) * OW * 3);
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
fs.writeFileSync(path.join(ROOT, "shared/home/hero-flood.png"), png);
// the sensors on the hero: where each sits in the image, and when (on the same 1..255 clock) it first reads "water on
// the street" (5 cm) and "knee-deep or more" (33 cm), as statusOf() in template.html. Paste this line into HERO_SENSORS there.
const clock = f => { for (let k = 0; k < FRAMES; k++) if (f(t0 + (t1 - t0) * k / (FRAMES - 1))) return Math.round(1 + 254 * k / (FRAMES - 1)); return 0; };
console.log("HERO_SENSORS=" + JSON.stringify(HH.map(s => [Math.round(S * s.x + BX), Math.round(S * s.y + BY), clock(t => hhDepth(s, t) >= 0.05), clock(t => hhDepth(s, t) >= 0.33)])));
console.log(`shared/home/hero-flood.png: ${OW} x ${OH}, ${wetPx} wet pixels (${(100 * wetPx / (OW * OH)).toFixed(1)} %), ${png.length} bytes`);
