// Things worth finding: where they are, what they are called, and what is solid about them.
// Pure and deterministic. Models in src/render/placeModels.js are built from the same layouts.
import { height, normal, regionAt } from './terrain.js';
import { hash2 } from './noise.js';
import { ball, rod, box, place } from '../physics/shapes.js';

export const CELL = 2400;
const rnd = (ix, iz, s) => hash2(ix, iz, s) / 4294967296;
export const lay = {
  // Freighter, broken-backed. Bow and stern are closed hulls; the cargo hold between is bare ribs you can ride through.
  wreck: { ribs: Array.from({ length: 8 }, (_, i) => ({ z: -21 + i * 6, w: 10.5 - Math.abs(i - 3.5) * .18, h: 13.2 - (i % 3) * .5, cut: i === 2 ? .62 : i === 5 ? .80 : 1 })),
    plates: [[0, 1.15], [0, 1.6], [3, 1.45], [3, 1.0], [3, 1.95], [6, .85], [6, 1.4], [6, 2.3]] }, // [bay, angle] of hull plates still hanging on
  // Avenue of standing slabs leading to a gate.
  ruin: (() => { const s = []; for (let i = 0; i < 7; i++) for (const e of [-1, 1]) { const k = hash2(i, e, 5) / 4294967296; if (k < .12) continue; const h = 8 + 5 * k, fallen = k > .86; s.push(fallen ? { x: e * 13, y: 1.0, z: 30 - i * 13, w: 11, h: 2.6, d: 2.6, yaw: k * 3, lean: 0 } : { x: e * (11 + k), y: h / 2 - 2, z: 30 - i * 13, w: 2.4, h: h + 4, d: 3.4, yaw: (k - .5) * .2, lean: (k - .45) * .16 }); }
    s.push({ x: -10.5, y: 7, z: -62, w: 7, h: 26, d: 9, yaw: 0, lean: .02 }, { x: 10.5, y: 7, z: -62, w: 7, h: 26, d: 9, yaw: 0, lean: -.015 }, { x: 0, y: 22, z: -62, w: 31, h: 5, d: 10.5, yaw: 0, lean: .012 }, { x: -1.5, y: 26.4, z: -62, w: 21, h: 3.8, d: 8.4, yaw: .02, lean: .012 }, { x: 24, y: 2, z: -58, w: 13, h: 8, d: 7, yaw: .5, lean: .12 }, { x: -25, y: 1.4, z: -65, w: 12, h: 7, d: 7, yaw: -.35, lean: -.1 }); return s; })(),
  outpost: { domes: [[-13, 0, 9], [12, -9, 7], [15, 13, 5]], pad: [0, 31, 8], mast: [-2, -18, 27] },
  arch: { span: 25, rise: 27, n: 14 },
  cave: { half: 38, w: 11, h: 10.5, bend: 7 },
};
export const caveAxis = (t) => lay.cave.bend * Math.sin(t * 2.6); // sideways wander, t in [-1, 1]
export const archAt = (t) => { const a = Math.PI * t; return [-Math.cos(a) * lay.arch.span, Math.sin(a) ** .8 * lay.arch.rise - 3, Math.sin(a * 2) * 3]; };
export const archR = (t) => 6.2 - 2.6 * Math.sin(Math.PI * t) + 1.1 * Math.sin(t * 17);

const solids = {
  wreck() { const at = (a, z, r = 0) => [-Math.cos(a) * (10.3 + r), Math.sin(a) * (12.8 + r) - 1.5, z]; const o = [...[.95, 1.57, 2.2].map((a) => rod(at(a, -38), at(a, 36), .38)), ...lay.wreck.plates.map(([i, a]) => box(...at(a, -18 + i * 6, 1), .5, 4.4, 5.7, 0, Math.atan2(Math.sin(a), -Math.cos(a)))), ...[[-3.6, 7.2], [3.6, 7.2], [-3.6, 1.2], [3.6, 1.2]].flatMap(([x, y]) => [rod([x * .75, y * .9 + .2, -74], [x, y + .3, -41.3], 5.4), rod([x + 1.4, y + .4, 40.7], [x * .9 + 2.9, y * .9 + 1, 62], 5.8)]), rod([0, 3.6, -83], [0, 3.8, -74], 3.4), ...[[-1.4, 8.2], [7.6, 6.2], [2.8, .8]].map(([x, y]) => rod([x, y, 66], [x, y, 73.4], 2.4)), box(3, 17, 62, 1.6, 20, 13, 0, -.14)];
    for (const r of lay.wreck.ribs) { const P = (a) => [-Math.cos(a) * r.w, Math.sin(a) * r.h - 1.5, r.z]; for (let i = 0; i < 9 * r.cut - .01; i++) o.push(rod(P(i / 9 * Math.PI), P((i + 1) / 9 * Math.PI), .85)); }
    o.push(box(-27, 1, 6, 11, 2.2, 7, .6, .25), box(24, 1.4, -26, 8, 2.4, 12, -.4, -.2)); return o; },
  ruin: () => lay.ruin.map((s) => ({ ...box(s.x, s.y, s.z, s.w, s.h, s.d, s.yaw, s.lean), at: s.z < -60 && Math.abs(s.x) < 12 ? [0, -62] : [s.x, s.z] })),
  outpost() { const o = lay.outpost.domes.map(([x, z, r]) => ({ ...ball(x, -r * .18, z, r), at: [x, z] })), [px, pz, pr] = lay.outpost.pad, [mx, mz, mh] = lay.outpost.mast; o.push(rod([-13, .8, 0], [12, .8, -9], 1.9), rod([12, .8, -9], [15, .8, 13], 1.6), { ...rod([mx, -2, mz], [mx, mh, mz], .9), at: [mx, mz] }); for (let i = 0; i < 3; i++) o.push({ ...box(px, -.55, pz, pr * 1.93, 2.2, pr * 1.114, i * Math.PI / 3), at: [px, pz] }); for (let i = 0; i < 4; i++) { const x = -32 - (i % 2) * 7, z = -14 + i * 9; o.push({ ...box(x, 2.2, z, .6, 5.4, 6.4, .2, .5), at: [x, z] }); } return o; },
  arch() { const o = [], n = lay.arch.n; for (let i = 0; i < n; i++) o.push(rod(archAt(i / n), archAt((i + 1) / n), archR((i + .5) / n) * .93)); return o; },
  cave() { const C = lay.cave, o = []; for (let k = 0; k < 6; k++) { const t0 = -1 + k / 3, t1 = t0 + 1 / 3; for (let i = 0; i <= 10; i++) { const a = -.12 + i / 10 * (Math.PI + .24), P = (t) => [caveAxis(t) - Math.cos(a) * (C.w + 1.9), Math.sin(a) * (C.h + 1.9) - 1, t * C.half]; o.push(rod(P(t0), P(t1), 2.3)); }
      for (const e of [-1, 1]) { const Q = (t) => [caveAxis(t) + e * (C.w + 7.4 + Math.sin(k * 2.1 + e) * .8), -1.4, t * C.half * .93]; o.push(rod(Q(t0), Q(t1), 6.2)); } } return o; },
};
export const KINDS = Object.keys(solids);
export const RADIUS = { wreck: 82, ruin: 72, outpost: 50, arch: 34, cave: 48 };
/** How far the ground under a spot in a place's own frame lies above the place's origin. */
export const groundAt = (p, x, z) => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw); return height(p.x + x * c + z * s, p.z - x * s + z * c) - p.y - .25; };
export const localSolids = Object.fromEntries(KINDS.map((k) => [k, solids[k]()]));

const A = ['Ashen', 'Quiet', 'Hollow', 'Last', 'Amber', 'Sunken', 'Patient', 'Burnt', 'Far', 'Veiled', 'Bitter', 'Seventh'], S1 = ['Tamsin', 'Oreld', 'Vashka', 'Ine', 'Korrow', 'Maruth', 'Selk', 'Dhurra', 'Yevane', 'Orsk'];
const TOWN = ['Tamsin', 'Oreld', 'Vashka', 'Ine', 'Korrow', 'Maruth', 'Selk', 'Dhurra', 'Yevane', 'Orsk', 'Belloc', 'Caddis', 'Thren', 'Ulmer', 'Pesh', 'Nahal', 'Garrick', 'Low Sera', 'Izmet', 'Quill', 'Rasham', 'Fennick', 'Odda', 'Juno', 'Haskel', 'Wend', 'Mirza', 'Copper', 'Lantern', 'Ebb'];
const nameOf = (kind, r1, r2) => { const a = A[r1 * A.length | 0], s = S1[r2 * S1.length | 0]; return { wreck: `Wreck of the ${a} ${s}`, ruin: `The ${a} Avenue`, outpost: `${TOWN[(r2 * 7919 | 0) % TOWN.length]} ${['Halt', 'Well', 'Cross', 'Reach', 'Haven', 'Landing', 'Post', 'Hollow'][(r1 * 9973 | 0) % 8]}`, arch: `${s}'s Arch`, cave: `The ${a} Vault` }[kind]; };

const cache = new Map();
/** The place in one CELL, or null. Looks for the flattest ground on offer. */
export function placeIn(ix, iz) {
  const key = ix + ',' + iz; if (cache.has(key)) return cache.get(key); if (cache.size > 900) cache.clear();
  let best = null;
  if (rnd(ix, iz, 701) < 0.86) for (let k = 0; k < 16; k++) {
    const x = (ix + .1 + .8 * rnd(ix * 31 + k, iz, 702)) * CELL, z = (iz + .1 + .8 * rnd(ix, iz * 31 + k, 703)) * CELL, y = height(x, z); let rough = 0;
    for (let a = 0; a < 8; a++) for (const r of [16, 40]) rough = Math.max(rough, Math.abs(height(x + Math.cos(a * .785) * r, z + Math.sin(a * .785) * r) - y) * (r === 16 ? 1.6 : 1));
    if (!best || rough < best.rough) best = { x, z, y, rough };
  }
  let p = null;
  if (best && best.rough < 9) {
    const reg = regionAt(best.x, best.z), r = rnd(ix, iz, 704), pick = { dunes: [.32, .56, .80, .90], salt: [.55, .62, .95, 1], canyon: [.10, .45, .55, .78], forest: [.12, .50, .60, .82], mount: [.15, .40, .50, .75] }[reg], kind = ['wreck', 'ruin', 'outpost', 'arch', 'cave'][pick.filter((c) => r >= c).length];
    const yaw = rnd(ix, iz, 705) * 6.283, y = best.y - Math.min(2.2, best.rough * .28);
    p = { id: key, kind, x: best.x, y, z: best.z, yaw, name: nameOf(kind, rnd(ix, iz, 706), rnd(ix, iz, 707)), region: reg, radius: RADIUS[kind] };
    p.solids = localSolids[kind].map((s) => place(s, p.x, p.y + (s.at ? groundAt(p, ...s.at) : 0), p.z, yaw));
  }
  cache.set(key, p); return p;
}
export function placesNear(x, z, range) {
  const o = [], n = Math.ceil(range / CELL), cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const p = placeIn(cx + i, cz + j); if (p) { const d = Math.hypot(p.x - x, p.z - z); if (d < range) o.push({ p, d }); } }
  return o.sort((a, b) => a.d - b.d);
}
/** Solid shapes close to a point, for the physics. */
export function placeSolids(x, z) { const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), o = []; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const p = placeIn(cx + i, cz + j); if (p && Math.hypot(p.x - x, p.z - z) < p.radius + 20) o.push(...p.solids); } return o; }
/** 0 outside, 1 deep inside a cave. */
export function caveDepth(p, x, z) { if (!p || p.kind !== 'cave') return 0; const c = Math.cos(p.yaw), s = Math.sin(p.yaw), dx = x - p.x, dz = z - p.z, lx = dx * c - dz * s, lz = dx * s + dz * c, t = lz / lay.cave.half; if (Math.abs(t) > 1.05 || Math.abs(lx - caveAxis(t)) > lay.cave.w + 1) return 0; return Math.min(1, (1.05 - Math.abs(t)) * 3); }

/** Cargo lying around a place: crates and barrels that can be knocked about. */
const cargo = {
  outpost: [['crate', 7.6, 22.5], ['crate', 9.3, 23.4], ['crate', 8.2, 25.3], ['barrel', -8.5, 22], ['barrel', -9.7, 22.8], ['barrel', -8.4, 23.6], ['barrel', 23.5, -3], ['crate', -24, 5], ['barrel', -25.4, 3.2]],
  wreck: [['crate', -4, -28], ['crate', 3.5, -24], ['barrel', 1, -19.5], ['barrel', -17, -9], ['crate', -21, -15], ['barrel', 15, 3], ['crate', 19, 10], ['barrel', 21, 12.5], ['barrel', -14, 21], ['crate', 4, 15], ['barrel', -3.5, 27]],
};
export const PROP = { crate: .60, barrel: .42 };
export function propsOf(p) {
  return (p.props ??= (cargo[p.kind] || []).map(([kind, lx, lz], i) => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw), x = p.x + lx * c + lz * s, z = p.z - lx * s + lz * c, a = (i * 2.4 + p.yaw) / 2, size = PROP[kind], down = kind === 'barrel' && i % 3 === 1, h = down ? size : size * (kind === 'crate' ? 1 : 1.5), q = [0, Math.sin(a), 0, Math.cos(a)];
    return { id: `p${p.id}:${i}`, kind, size, x, y: height(x, z) + h - .04, z, q: down ? [Math.cos(a) * .7071, Math.sin(a) * .7071, -Math.sin(a) * .7071, Math.cos(a) * .7071] : q }; }));
}
export const propsNear = (x, z) => placesNear(x, z, 130).flatMap(({ p }) => propsOf(p));
