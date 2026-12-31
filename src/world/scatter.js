// Where stones and plants belong. Pure and deterministic: a cell always holds the same things.
// Boulders are talus shed by the mountains, plus rare erratics in the pans. Gravel lies in
// wind-scoured pans. Plants root in hollows where water would collect. Moving dunes stay bare.
import { height, normal, out } from './terrain.js';
import { hash2, noise, smooth } from './noise.js';
import { placesNear } from './places.js';

export const BIG = 96, SMALL = 32; // cell sizes, metres
export const KINDS = { boulder: 0, stone: 1, grass: 2, thorn: 3, comb: 4 };

function rng(ix, iz, seed) { let s = hash2(ix, iz, seed) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
const N = [0, 1, 0];
function add(list, kind, x, z, size, r, sink, maxSlope) {
  const y = height(x, z), rock = out.rock, lee = out.lee; normal(x, z, N, Math.max(0.6, size * 0.5));
  if (N[1] < maxSlope || (kind > 1 && (rock > 0.35 || lee > 0.2))) return null;
  const o = { kind, x, y: y - size * sink, z, size, yaw: r() * 6.283, seed: r(), n: [N[0], N[1], N[2]] }; list.push(o); return o;
}

/** Boulders of one BIG cell. */
export function boulders(ix, iz) {
  const list = [], r = rng(ix, iz, 501), cx = (ix + 0.5) * BIG, cz = (iz + 0.5) * BIG;
  height(cx, cz); const talus = smooth(0.0, 0.16, out.mount) * (1 - 0.55 * out.rock), low = out.low;
  const field = noise(cx / 700, cz / 700, 503);
  let groups = 0;
  if (r() < talus * 0.85) groups = 1 + (r() * 2.4 * talus | 0);
  else if (r() < 0.10 * low * smooth(0.1, 0.5, field)) groups = 1;
  for (let g = 0; g < groups; g++) {
    const gx = ix * BIG + r() * BIG, gz = iz * BIG + r() * BIG, main = 0.9 + 3.6 * r() ** 3.2 + talus * 0.8 * r();
    add(list, 0, gx, gz, main, r, 0.32, 0.80); // a parent block, and the pieces that broke from it
    for (let k = (2 + r() * 6) | 0; k > 0; k--) { const a = r() * 6.283, d = main * (0.9 + 3.5 * r()); add(list, 0, gx + Math.cos(a) * d, gz + Math.sin(a) * d, main * (0.12 + 0.42 * r() * r()), r, 0.32, 0.80); }
  }
  list.forEach((o, i) => { o.id = `b${ix},${iz},${i}`; if (o.size > .6 && o.size < FIXED && (o.seed * 31) % 1 < .55) o.y += o.size * (.33 + .72 * (.72 + .55 * ((o.seed * 13) % 1)) * .82); }); // about half of the loose blocks lie on the surface, the rest are bedded in
  return list.length ? clear(list, cx, cz, .85, () => true) : list;
}
/** Keeps the insides of places free. */
function clear(list, cx, cz, k, which) { for (const { p } of placesNear(cx, cz, 170)) if (which(p)) list = list.filter((o) => Math.hypot(o.x - p.x, o.z - p.z) > p.radius * k); return list; }

/** Gravel and plants of one SMALL cell. */
export function litter(ix, iz) {
  const list = [], r = rng(ix, iz, 601), cx = (ix + 0.5) * SMALL, cz = (iz + 0.5) * SMALL;
  height(cx, cz); const low = out.low * (1 - out.lee), rock = out.rock, near = smooth(0, 0.12, out.mount);
  const pan = smooth(0.05, 0.42, noise(cx / 210, cz / 210, 603)) * low, wet = smooth(0.08, 0.45, noise(cx / 260, cz / 260, 604)) * low * (1 - near * 0.6);
  let n = (Math.max(pan * 26, near * 16 * (0.3 + r())) * (1 - rock * 0.5)) | 0;
  while (n-- > 0) { const c = r() * 6.283, d = r() * r() * 17; add(list, 1, cx + Math.cos(c) * d + (r() - 0.5) * 14, cz + Math.sin(c) * d + (r() - 0.5) * 14, 0.05 + 0.34 * r() ** 4, r, 0.28, 0.82); }
  if (wet > 0.05) for (let g = (wet * 5 * r() + wet) | 0; g > 0; g--) { // clumps: seedlings shelter by the parent
    const gx = ix * SMALL + r() * SMALL, gz = iz * SMALL + r() * SMALL, pick = r(), kind = pick < 0.60 ? 2 : pick < 0.84 ? 3 : 4;
    for (let k = 1 + (r() * (kind === 2 ? 8 : 3) | 0); k > 0; k--) { const a = r() * 6.283, d = r() * (kind === 2 ? 3.4 : 5); add(list, kind, gx + Math.cos(a) * d, gz + Math.sin(a) * d, (kind === 2 ? 0.45 : kind === 3 ? 0.8 : 0.7) * (0.55 + 0.9 * r()), r, 0.03, 0.86); }
  }
  list.forEach((o, i) => (o.id = `s${ix},${iz},${i}`));
  return clear(list, cx, cz, .9, (p) => p.kind === 'cave' || p.kind === 'outpost');
}

export const SOLID = 0.45; // stones smaller than this pass under the hover cushion
export const FIXED = 1.25; // boulders this big never move; smaller ones are loose bodies
export const solidOf = (o) => ({ x: o.x, y: o.y, z: o.z, r: o.size * 0.86 });

/** Memoised lookup of solid boulders around a point, for the physics. */
export function solidIndex() {
  const cells = new Map(); let key = '', near = [];
  return (x, z) => {
    const cx = Math.floor(x / BIG * 2), cz = Math.floor(z / BIG * 2), k = `${cx},${cz}`; if (k === key) return near; key = k; near = [];
    const ix = Math.floor(x / BIG), iz = Math.floor(z / BIG);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const c = `${ix + i},${iz + j}`; let l = cells.get(c); if (!l) cells.set(c, l = boulders(ix + i, iz + j).filter((o) => o.size >= FIXED).map(solidOf)); near.push(...l); }
    if (cells.size > 400) cells.clear(); return near;
  };
}

/** Skyline angles toward +x and -x, matching the terrain tiles' own shadows. */
export function skyline(x, y, z) {
  let a = 0, b = 0;
  for (let d = 5; d < 1300; d *= 1.42) { a = Math.max(a, (height(x + d, z, d * 0.12) - y) / d); b = Math.max(b, (height(x - d, z, d * 0.12) - y) / d); }
  return [Math.atan(a), Math.atan(b)];
}

/** Orientation of a stone as drawn: yaw, then tilted to the ground normal. */
export function stoneTurn(o) {
  const [nx, ny, nz] = o.n, l = Math.hypot(ny, nx) || 1, X = [ny / l, -nx / l, 0], Z = [X[1] * nz, -X[0] * nz, X[0] * ny - X[1] * nx], c = Math.cos(o.yaw), s = Math.sin(o.yaw), A = [0, 1, 2].map((i) => X[i] * c - Z[i] * s), C = [0, 1, 2].map((i) => X[i] * s + Z[i] * c), B = o.n;
  const t = A[0] + B[1] + C[2]; if (t > 0) { const k = .5 / Math.sqrt(t + 1); return [(B[2] - C[1]) * k, (C[0] - A[2]) * k, (A[1] - B[0]) * k, .25 / k]; }
  if (A[0] > B[1] && A[0] > C[2]) { const k = 2 * Math.sqrt(1 + A[0] - B[1] - C[2]); return [.25 * k, (B[0] + A[1]) / k, (C[0] + A[2]) / k, (B[2] - C[1]) / k]; }
  if (B[1] > C[2]) { const k = 2 * Math.sqrt(1 + B[1] - A[0] - C[2]); return [(B[0] + A[1]) / k, .25 * k, (C[1] + B[2]) / k, (C[0] - A[2]) / k]; }
  const k = 2 * Math.sqrt(1 + C[2] - A[0] - B[1]); return [(C[0] + A[2]) / k, (C[1] + B[2]) / k, .25 * k, (A[1] - B[0]) / k];
}
/** The reverse: a rotation as [normal, yaw]. */
export function turnToStone(q) {
  const [x, y, z, w] = q, A = [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)], n = [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)], l = Math.hypot(n[1], n[0]) || 1, X = [n[1] / l, -n[0] / l, 0], Z = [X[1] * n[2], -X[0] * n[2], X[0] * n[1] - X[1] * n[0]];
  return [n, Math.atan2(-(A[0] * Z[0] + A[1] * Z[1] + A[2] * Z[2]), A[0] * X[0] + A[1] * X[1])];
}
/** Loose stones around a point, memoised. */
export function looseIndex() {
  const cells = new Map(), get = (k, f) => { let l = cells.get(k); if (!l) { if (cells.size > 500) cells.clear(); cells.set(k, l = f().filter((o) => o.kind < 2 && o.size >= .09 && o.size < FIXED).map((o) => ({ id: o.id, kind: 'rock', x: o.x, y: o.y, z: o.z, size: o.size, q: stoneTurn(o) }))); } return l; };
  return (x, z) => { const r = []; for (const [S, f, t] of [[BIG, boulders, 'b'], [SMALL, litter, 's']]) { const a = Math.floor(x / S), b = Math.floor(z / S); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) r.push(...get(t + (a + i) + ',' + (b + j), () => f(a + i, b + j))); } return r; };
}
