// The planet's height field. One pure function of world position is shared by the
// renderer's chunk workers and by the physics, so what you see is what you hit.
//
// Dunes follow the shape of real ones: a long windward ramp, a sharp crest and a
// slip face near sand's angle of repose. Rows are independent, so crests end, merge
// and curve into barchan horns where a dune gets lower.
import { noise, track, smooth, hash2, d } from './noise.js';

// Wind blows 53.13 deg off the x axis: a 3-4-5 angle keeps rotated textures tileable.
export const WIND = { x: 0.6, z: 0.8 };
const REPOSE = 0.60; // tan(31 deg)

let layerP = 0, layerLee = 0; // side outputs of duneLayer

/** One field of transverse dunes. u is downwind, v is along the crests. */
function duneLayer(u, v, L, A, seed, cell) {
  const s1x = 1 / (L * 2.6), s1z = 1 / (L * 1.9), s2x = 1 / (L * 1.0), s2z = 1 / (L * 0.8);
  let ph = u / L + 0.8 * noise(u * s1x, v * s1z, seed);
  let gx = 1 / L + 0.8 * d.x * s1x, gz = 0.8 * d.z * s1z;
  ph += 0.15 * noise(u * s2x, v * s2z, seed + 1);
  gx += 0.15 * d.x * s2x; gz += 0.15 * d.z * s2z;
  const row = Math.floor(ph), f = ph - row;
  const g = Math.sqrt(gx * gx + gz * gz) * L;
  const t = track(v / (L * 1.25) + 0.37 * row, row, seed + 2);
  const amp = 0.17 + 0.83 * t * t * (3 - 2 * t);
  // Slip-face length follows from height and angle of repose. Tight warps make short, low dunes.
  const lee = Math.min(0.5, (amp * A * 1.2 * g) / (L * REPOSE) + 0.02);
  const c = 1 - lee;
  const w = Math.pow(f / c, 1.55), l = Math.pow((1 - f) / lee, 1.2);
  // Rounded minimum of the two faces. It widens with the sampling cell, so distant levels are band limited.
  const k = Math.min(0.55, (Math.max(2.6, cell * 3)) / (0.3 * L));
  const h = Math.max(0, k - Math.abs(w - l)) / k;
  let p = Math.min(w, l) - h * h * k * 0.25;
  if (p < 0) p = 0;
  layerP = p; layerLee = f > c ? 1 : 0;
  // Where warping squeezes a row, cap height so the slip face cannot exceed repose.
  const cap = Math.min(1, (0.5 * L * REPOSE) / (amp * A * 1.2 * g + 1e-6));
  return p * amp * A * cap;
}

function rockHeight(x, z, m, cell) {
  let a = 1, f = 1 / 2300, s = 0, n = 0;
  const wx = x + 380 * noise(x / 1500, z / 1500, 71), wz = z + 380 * noise(x / 1500, z / 1500, 72);
  for (let o = 0; o < 6; o++) {
    if (1 / f < cell * 2.5) break;
    const r = 1 - Math.abs(noise(wx * f, wz * f, 60 + o)) * 1.25;
    s += a * r * r * (o ? Math.min(1, s * 1.1) : 1); n += a; a *= 0.47; f *= 2.13;
  }
  let h = (s / 1.75) * 460 * m;
  // Bedding planes: hard layers stand as cliffs, soft ones weather into benches.
  const T = 34, q = (h + 9 * noise(x / 420, z / 420, 77)) / T, i = Math.floor(q), fr = q - i;
  const st = (i + smooth(0.52, 0.98, fr)) * T;
  return h + (st - q * T) * 0.62 * smooth(24, 8, cell);
}

const FOREST = 0.44; // keeps the first dunes clear
// --- Regions. Two slow noise fields divide the planet; most of it stays dune sea.
let foot = 0; // how much of the ground here is the rocky apron of a wall or spire
const R = { salt: 0, canyon: 0, forest: 0 };
function regions(x, z) {
  const b = noise(x / 9500 + 0.31, z / 9500 + 0.77, 13), f = noise(x / 7600 - 2.2, z / 7600 + 5.1, 14);
  R.salt = smooth(-0.30, -0.44, b); R.canyon = smooth(0.30, 0.42, b); R.forest = smooth(FOREST, FOREST + 0.13, f) * (1 - R.salt) * (1 - R.canyon);
}
export const REGION_NAMES = { dunes: 'The Long Erg', salt: 'The Pale Flats', canyon: 'The Cut Lands', forest: 'The Standing Stones', mount: 'The Layered Heights' };
export function regionAt(x, z) {
  regions(x, z); if (R.salt > 0.6) return 'salt'; if (R.canyon > 0.6) return 'canyon'; if (R.forest > 0.6) return 'forest';
  return region(x, z).mount > 0.5 ? 'mount' : 'dunes';
}
/** Plateau cut by winding, flat-floored canyons wide enough to race through. */
function canyonLand(x, z, cell) {
  const wx = x + 260 * noise(x / 900, z / 900, 81), wz = z + 260 * noise(x / 900, z / 900, 82);
  const c = Math.abs(noise(wx / 1500, wz / 1500, 83)), side = Math.abs(noise(wx / 620, wz / 620, 84)) + 0.05;
  const w = Math.min(c, side * 0.8), wn = w + 0.012 * noise(x / 70, z / 70, 85); foot = smooth(0.042, 0.057, wn); let h = 128 * smooth(0.055, 0.17, wn);
  const T = 26, q = h / T, i = Math.floor(q), st = (i + smooth(0.55, 0.95, q - i)) * T; h += (st - h) * 0.75 * smooth(24, 8, cell);
  return h + 5 * noise(x / 240, z / 240, 86) * smooth(0.12, 0.2, w);
}
/** Wind-carved spires: one per cell, each its own height and lean. */
function spires(x, z, cell, F) {
  const S = 150, ix = Math.floor(x / S), iz = Math.floor(z / S); let top = 0; foot = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const a = ix + i, b = iz + j, r1 = hash2(a, b, 91) / 4294967296; const on = smooth(0, 0.12, F - (1 - r1) * 1.45); if (on === 0) continue; // sparser toward the edge of the region, never cut short
    const r2 = hash2(a, b, 92) / 4294967296, r3 = hash2(a, b, 93) / 4294967296, r4 = hash2(a, b, 94) / 4294967296;
    const dx = x - (a + 0.2 + 0.6 * r2) * S, dz = z - (b + 0.2 + 0.6 * r3) * S, rad = 9 + 19 * r4, an = Math.atan2(dz, dx), d = Math.sqrt(dx * dx + dz * dz) / (rad * (1 + 0.16 * Math.sin(an * 3 + r1 * 40) + 0.08 * Math.sin(an * 7 + r2 * 40)));
    if (d > 2.05) continue; foot = Math.max(foot, smooth(2.05, 1.85, d) * smooth(0, 0.2, on)); const H = 26 + 92 * r3 * r1; // skirt, waist and shoulders of alternating hard and soft rock
    top = Math.max(top, on * H * (0.80 * smooth(1.0, 0.72, d) + 0.20 * smooth(1.9, 0.9, d) - 0.10 * smooth(0.6, 0.0, d) * r2));
  }
  return top * smooth(40, 16, cell);
}

/** Region controls, also useful to gameplay. */
export function region(x, z) {
  const wild = noise(x / 6800, z / 6800, 11);
  const mount = noise(x / 8200 + 3.7, z / 8200 - 1.2, 21) + 0.28 * noise(x / 2600, z / 2600, 22);
  return { size: 0.5 + 0.5 * smooth(-0.55, 0.2, wild), mount: smooth(0.24, 0.62, mount) };
}

/** Details of the last height() call. low: 0 on a dune crest, 1 in the pan between dunes. mount: mountain influence. */
export const out = { h: 0, rock: 0, lee: 0, low: 0, mount: 0, salt: 0 };

/** Height in metres. `cell` is the sampling interval, used to drop detail that cannot be represented. */
export function height(x, z, cell = 0) {
  const u = x * WIND.x + z * WIND.z, v = -x * WIND.z + z * WIND.x;
  const wild = noise(x / 6800, z / 6800, 11);
  const size = 0.5 + 0.5 * smooth(-0.55, 0.2, wild);
  const mn = noise(x / 8200 + 3.7, z / 8200 - 1.2, 21) + 0.28 * noise(x / 2600, z / 2600, 22);
  const m = smooth(0.24, 0.62, mn);
  let h = 62 * noise(x / 5200, z / 5200, 1) + 20 * noise(x / 1700, z / 1700, 2);

  regions(x, z); const salt = R.salt, dune = (1 - salt) * (1 - 0.86 * R.canyon) * (1 - 0.85 * R.forest);
  // Draa: the giants. Their flanks carry the smaller dunes, their crests stay clean.
  const draa = duneLayer(u, v, 860, 118 * size, 30, cell);
  const P = layerP, L = layerLee;
  h += draa * dune;
  // Must reach zero by the crest (P >= 0.86 there), where `quiet` switches sides.
  const flank = 1 - smooth(0.45, 0.84, P);
  const quiet = L ? 1 - smooth(0.06, 0.35, P) : 1;
  let lee = L * smooth(0.08, 0.3, P);
  if (cell < 60) {
    const patch = 0.25 + 0.75 * smooth(-0.35, 0.35, noise(x / 900, z / 900, 41));
    const a2 = flank * quiet * patch;
    if (a2 > 0.01) {
      const u2 = u * 0.956 + v * 0.292, v2 = -u * 0.292 + v * 0.956;
      h += duneLayer(u2, v2, 215, 17.5, 33, cell) * a2 * dune;
      lee = Math.max(lee, layerLee * smooth(0.15, 0.4, layerP) * a2);
    }
    if (cell < 12) {
      const a3 = flank * quiet * smooth(0.0, 0.4, noise(x / 330, z / 330, 42)) * smooth(12, 5, cell);
      if (a3 > 0.01) h += duneLayer(u * 0.97 - v * 0.243, u * 0.243 + v * 0.97, 58, 1.7, 36, cell) * a3 * (1 - salt);
    }
  }
  let rock = 0; lee *= dune;
  if (R.canyon > 0.001) { const c = canyonLand(x, z, cell) * R.canyon; h += c; rock = foot * smooth(0, 0.06, R.canyon); }
  if (R.forest > 0.001) { const s = spires(x, z, cell, R.forest); h += s; rock = Math.max(rock, foot * smooth(40, 16, cell)); }
  if (m > 0.001) {
    const r = rockHeight(x, z, m, cell) - 40 * (1 - m) - 14 + 62 * noise(x / 5200, z / 5200, 1);
    const k = 7, dlt = r - h, q = Math.max(0, k - Math.abs(dlt)) / k;
    h = Math.max(h, r) + q * q * k * 0.25;
    rock = Math.max(rock, smooth(-2.5, 3.5, dlt));
    lee *= 1 - rock;
  }
  out.h = h; out.rock = rock; out.lee = lee; out.salt = salt * (1 - rock); out.low = 1 - smooth(0.06, 0.4, P); out.mount = m;
  return h;
}

/** Surface normal by central difference, written into n[0..2]. */
export function normal(x, z, n, e = 0.6) {
  const gx = (height(x + e, z) - height(x - e, z)) / (2 * e), gz = (height(x, z + e) - height(x, z - e)) / (2 * e);
  const l = 1 / Math.sqrt(gx * gx + gz * gz + 1);
  n[0] = -gx * l; n[1] = l; n[2] = -gz * l;
  return n;
}
