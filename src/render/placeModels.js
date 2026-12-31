// Models of the places, in each place's own frame, built from the layouts in world/places.js.
import * as THREE from '../../vendor/three.module.min.js';
import { Assembly, loft, sweep, lathe, block, at, pipe } from '../vehicle/meshkit.js';
import { lay, localSolids, caveAxis, archAt, archR } from '../world/places.js';
import { contact } from '../physics/shapes.js';
import { noise } from '../world/noise.js';

// kind (k): 0 stone, 1 ship plating, 2 plaster, 3 bare metal. g: 1 warm window, 2 red beacon, 3 old light
const M = { hull: { c: [.33, .30, .27], r: .55, m: .55, k: 1 }, hull2: { c: [.36, .13, .07], r: .6, m: .4, k: 1 }, bone: { c: [.20, .16, .135], r: .62, m: .7, k: 3 }, dark: { c: [.035, .032, .03], r: .8, m: .3, k: 3 }, soot: { c: [.10, .075, .06], r: .5, m: .8, k: 3 },
  slab: { c: [.40, .285, .20], r: .85, k: 0 }, gate: { c: [.33, .235, .17], r: .8, k: 0 }, cliff: { c: [.42, .25, .155], r: .85, k: 0 }, plaster: { c: [.62, .50, .38], r: .85, k: 2 }, trim: { c: [.09, .27, .26], r: .5, m: .3, k: 2 }, panel: { c: [.02, .035, .07], r: .16, m: .5, k: 3 },
  warm: { c: [1, .62, .28], g: 1 }, red: { c: [1, .10, .04], g: 2 }, old: { c: [.30, .95, .85], g: 3 } };
const n3 = (x, y, z, f, s) => (noise(x * f + y * f * .37, z * f, s) + noise(y * f, x * f - z * f * .41, s + 1)) * .5;
/** Turns a closed part right side out. */
function orient(g) {
  const p = g.attributes.position, i = g.index.array, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); let v = 0; for (let k = 0; k < i.length; k += 3) { a.fromBufferAttribute(p, i[k]); b.fromBufferAttribute(p, i[k + 1]); c.fromBufferAttribute(p, i[k + 2]); v += a.dot(b.cross(c)); }
  if (v < 0) { for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; } const n = g.attributes.normal.array; for (let k = 0; k < n.length; k++) n[k] = -n[k]; } return g;
}
/** Pushes a surface in and out by noise and recomputes its normals, sharing them across duplicate vertices. */
function rough(g, amp, f, seed) {
  orient(g);  const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = amp * (n3(x, y, z, f, seed) + .45 * n3(x, y, z, f * 2.7, seed + 5)); p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d); }
  g.computeVertexNormals(); return g;
}
/** A dressed block whose edges have worn away. */
function stone(w, h, d, seed) {
  const s = (v) => Math.max(2, Math.min(14, Math.round(v / .9))), g = new THREE.BoxGeometry(w, h, d, s(w), s(h), s(d)), p = g.attributes.position, H = [w / 2, h / 2, d / 2], R = .34, v = new THREE.Vector3(), q = new THREE.Vector3(), key = new Map();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); q.set(...[v.x, v.y, v.z].map((c, k) => Math.max(-H[k] + R, Math.min(H[k] - R, c)))); const e = v.clone().sub(q); if (e.length() > 1e-4) v.copy(q).addScaledVector(e.normalize(), R); const wear = 1 - .05 * Math.max(0, n3(v.x + seed * 9, v.y, v.z, .35, 31)) - .12 * Math.max(0, n3(v.x, v.y + seed * 7, v.z, .16, 33) - .25); p.setXYZ(i, v.x * wear, v.y, v.z * wear); }
  g.computeVertexNormals(); const n = g.attributes.normal; // smooth across the box's seams
  for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((c) => Math.round(c * 200)).join(); const a = key.get(k) || key.set(k, [0, 0, 0]).get(k); a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); }
  for (let i = 0; i < p.count; i++) { const a = key.get([p.getX(i), p.getY(i), p.getZ(i)].map((c) => Math.round(c * 200)).join()), l = Math.hypot(...a); n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); } return g;
}
/** Grid of rings: f(i/n, k/seg) -> [x, y, z]. */
function sheet(n, seg, f) {
  const P = [], U = [], I = []; for (let i = 0; i <= n; i++) for (let k = 0; k <= seg; k++) { P.push(...f(i / n, k / seg)); U.push(k / seg, i / n); } const w = seg + 1; for (let i = 0; i < n; i++) for (let k = 0; k < seg; k++) { const a = i * w + k; I.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); g.userData.open = true; return g;
}

const build = {
  wreck(A) {
    A.add(loft([[-86, 0, 3.2, .8, .7, 2.2], [-82, 0, 3.5, 4.4, 3.4, 2.4], [-72, 0, 3.8, 7.7, 6.6, 2.8], [-54, 0, 4.2, 8.8, 8.2, 3], [-36.5, 0, 4.5, 9.0, 8.7, 3.2]], { seg: 40, sub: 7, panel: [14, 2.6] }), M.hull);
    A.add(loft([[-73, 0, 9.6, 2.2, 1.0, 3], [-68, 0, 10.6, 3.6, 2.2, 3], [-58, 0, 12.0, 3.8, 1.9, 3], [-52, 0, 12.4, 3.4, .6, 3]], { seg: 24, sub: 4, panel: [6, 1.2] }), M.hull2);
    A.add(loft([[35, 1, 4.2, 8.8, 8.7, 3.2], [44, 1.5, 4.5, 9.5, 9.2, 3], [58, 2.6, 4.9, 9.4, 9.0, 2.8], [70, 3.2, 5, 7.6, 7.4, 2.6]], { seg: 40, sub: 7, panel: [14, 2.6] }), M.hull);
    for (const [z, s] of [[-35.9, 1], [34.5, 1]]) A.add(at(block(17 * s, 15.6, 1.4, 3.2), z > 0 ? 1 : 0, 4.4, z), M.dark); // torn bulkheads
    for (const [x, y] of [[-1.4, 8.2], [7.6, 6.2], [2.8, .8]]) { A.add(at(lathe([[1.4, -3], [1.5, 0], [2.3, 2.6], [2.9, 4.8], [2.7, 4.8], [2.0, 2.4], [1.1, .2], [0, .1]], 28), x, y, 71), M.soot); }
    A.add(at(block(1.6, 20, 13, 5), 3, 17, 62, 0, 0, -.14), M.hull2); A.add(at(block(1.75, 2.2, 13.2, 5), 3.9, 23.4, 62, 0, 0, -.14), M.hull);
    for (const r of lay.wreck.ribs) { const n = Math.max(3, Math.round(16 * r.cut)), pts = []; for (let i = 0; i <= n; i++) { const a = i / 16 * Math.PI; pts.push([-Math.cos(a) * r.w, Math.sin(a) * r.h - 1.5, r.z, .42, .85]); } if (r.cut < 1) pts.at(-1)[3] = pts.at(-1)[4] = .16; A.add(sweep(pts, { seg: 10, sub: 2, exp: 4 }), M.bone); }
    const e = (a, z, r = 0) => [-Math.cos(a) * (10.3 + r), Math.sin(a) * (12.8 + r) - 1.5, z]; for (const a of [.95, 1.57, 2.2]) A.add(pipe([e(a, -38), e(a, -14), e(a + .01, 12), e(a, 36)], .36, { seg: 8, sub: 3 }), M.bone);
    lay.wreck.plates.forEach(([i, a], k) => A.add(at(rough(block(.45, 4.4, 5.7, 6), .12, .5, k), ...e(a, -18 + i * 6, 1), 0, 0, Math.atan2(Math.sin(a), -Math.cos(a))), k % 3 ? M.hull : M.hull2));
    A.add(at(block(11, 2.2, 7, 5), -27, 1, 6, 0, .6, .25), M.hull); A.add(at(block(8, 2.4, 12, 5), 24, 1.4, -26, 0, -.4, -.2), M.hull2);
  },
  ruin(A) {
    lay.ruin.forEach((s, i) => { const gate = s.z < -60 && Math.abs(s.x) < 12, seat = gate ? [0, -62] : [s.x, s.z]; A.seat = seat; A.add(at(stone(s.w, s.h, s.d, i), s.x, s.y, s.z, 0, s.yaw, s.lean), gate ? M.gate : M.slab);
      if (!gate && s.h > 8 && i % 3 === 0) { const e = -Math.sign(s.x); A.add(at(at(block(.10, s.h * .36, .16, 6), e * (s.w / 2 + .01), s.h * .12, 0), s.x, s.y, s.z, 0, s.yaw, s.lean), M.old); } });
    A.seat = [0, -62]; for (const e of [-1, 1]) A.add(at(block(.14, 9, .3, 6), e * 7.0, 9, -58.4), M.old); A.add(at(block(8, .3, .14, 6), 0, 21.6, -56.7), M.old);
  },
  outpost(A) {
    for (const [x, z, r] of lay.outpost.domes) {
      A.seat = [x, z]; const rows = []; for (let i = 0; i <= 16; i++) { const a = i / 16 * Math.PI * .62; rows.push([Math.sin(a) * r, Math.cos(a) * r]); } A.add(at(lathe(rows.reverse(), 44), x, -r * .18, z, -Math.PI / 2), M.plaster);
      A.add(at(lathe([[r * .995, 0], [r * 1.025, .1], [r * 1.025, .55], [r * .985, .65]], 44), x, .25, z, -Math.PI / 2), M.trim); A.add(at(lathe([[r * .24, 0], [r * .26, .5], [r * .15, .9], [0, 1]], 20), x, r * .78, z, -Math.PI / 2), M.trim);
      for (let k = 0; k < 7; k++) { const a = k / 7 * 6.283 + r, y = r * .34, q = Math.sqrt(r * r - (y + r * .18) ** 2); A.add(at(block(.9, .55, .3, 4), x + Math.sin(a) * (q - .02), y, z + Math.cos(a) * (q - .02), 0, a, 0), M.warm); A.add(at(block(1.2, .85, .2, 4), x + Math.sin(a) * (q - .04), y, z + Math.cos(a) * (q - .04), 0, a, 0), M.trim); }
    }
    A.seat = null; A.add(sweep([[-13, .8, 0, 1.9], [0, .8, -4.5, 1.9], [12, .8, -9, 1.9]], { seg: 18, sub: 6 }), M.plaster); A.add(sweep([[12, .8, -9, 1.6], [13.5, .8, 2, 1.6], [15, .8, 13, 1.6]], { seg: 18, sub: 6 }), M.plaster);
    const [px, pz, pr] = lay.outpost.pad; A.seat = [px, pz]; A.add(at(lathe([[pr * 1.06, -2], [pr * 1.1, .35], [pr * 1.07, .55], [pr * .8, .55], [pr * .8, .6], [pr * .74, .6], [pr * .74, .55], [0, .55]], 6), px, 0, pz, -Math.PI / 2, 0, 0), M.bone); for (let k = 0; k < 6; k++) { const a = (k + .5) / 6 * 6.283; A.add(at(block(.5, .16, .5, 4), px + Math.cos(a) * pr * .92, .62, pz + Math.sin(a) * pr * .92), M.warm); }
    const [mx, mz, mh] = lay.outpost.mast; A.seat = [mx, mz]; for (let k = 0; k < 3; k++) { const a = k * 2.094, f = (h) => [mx + Math.cos(a) * (.85 - h * .022), h, mz + Math.sin(a) * (.85 - h * .022)]; A.add(pipe([f(-2), f(mh / 2), f(mh)], .09, { seg: 6, sub: 2 }), M.bone); for (let h = 0; h < mh - 2; h += 2) { const b = a + 2.094, g = (h) => [mx + Math.cos(b) * (.85 - h * .022), h, mz + Math.sin(b) * (.85 - h * .022)]; A.add(pipe([f(h), g(h + 2)], .045, { seg: 5, sub: 1 }), M.bone); } }
    A.add(at(lathe([[0, 0], [1.2, .12], [2.2, .5], [2.9, 1.1], [2.86, 1.16], [2.1, .56], [0, .08]], 32), mx, mh * .74, mz + .5, -.35), M.plaster); A.add(at(block(.5, .5, .5, 3), mx, mh + .2, mz), M.red);
    for (let i = 0; i < 4; i++) { const x = -32 - (i % 2) * 7, z = -14 + i * 9; A.seat = [x, z]; A.add(at(block(.16, 5.4, 6.4, 9), x, 2.2, z, 0, .2, .5), M.panel); A.add(at(block(.3, 5.6, .16, 6), x, 2.2, z, 0, .2, .5), M.bone); A.add(pipe([[x + .3, -2, z], [x + .1, 2.1, z]], .16, { seg: 8, sub: 1 }), M.bone); }
  },
  arch(A) { const rows = []; for (let i = 0; i <= 34; i++) { const t = -.04 + i / 34 * 1.08, p = archAt(Math.max(0, Math.min(1, t))), r = archR(Math.max(0, Math.min(1, t))); if (t < 0) p[1] -= 3; if (t > 1) p[1] -= 3; rows.push([p[0], p[1], p[2], r * (t < 0 || t > 1 ? 1.35 : 1), r * .92]); } A.add(rough(sweep(rows, { seg: 56, sub: 4 }), 1.25, .23, 51), M.cliff); },
  cave(A) {
    const C = lay.cave, S = localSolids.cave, inner = (t, a, o) => [caveAxis(t) - Math.cos(a) * (C.w + o), Math.sin(a) * (C.h + o) - 1, t * C.half], rim = (t) => Math.max(0, (Math.abs(t) - .9) / .1) ** 2;
    const sweepA = (k) => -.16 + k * (Math.PI + .32);
    const wall = (t, a) => { const q = inner(t, a, 0); return inner(t, a, -.1 + 1.0 * n3(...q, .13, 61) + .4 * n3(...q, .4, 63) + rim(t) * 1.4); };
    { const g = sheet(46, 48, (i, k) => wall((i * 2 - 1) * 1.03, sweepA(k))); g.userData.sky = (x, y, z) => .02 + .62 * Math.exp(-Math.max(0, C.half * 1.03 - Math.abs(z)) / 7.5); A.add(g, M.cliff); }
    // The outside is found by walking in from far away until something solid is met.
    const outer = (t, a) => { const z = Math.max(-.98, Math.min(.98, t)) * C.half, x = caveAxis(t), dx = -Math.cos(a), dy = Math.sin(a); const T = S.filter((s) => Math.abs(s.z - z) < s.R), hit = (r) => T.some((s) => contact(s, x + dx * r, dy * r - 1, z)); let r = 32; while (r > C.w && !hit(r)) r -= 1.6; for (const h of [.8, .4, .2]) if (hit(r + h)) r += h; return r; };
    const memo = []; const R = (i, k) => (memo[i * 64 + k] ??= outer((i / 36 * 2 - 1), sweepA(k / 48)));
    const sm = (i, k) => { let s = 0, w = 0; for (let a = -1; a <= 1; a++) for (let b = -2; b <= 2; b++) { const ii = i + a, kk = k + b; if (ii < 0 || ii > 36 || kk < 0 || kk > 48) continue; s += R(ii, kk); w++; } return s / w; };
    const shell = (t, a, i, k) => { const r0 = sm(i, k) - Math.min(1, rim(t)) * 2.2, x = caveAxis(t) - Math.cos(a) * r0, y = Math.sin(a) * r0 - 1, z = t * C.half, r = r0 + 1.1 * n3(x, y, z, .1, 71) + .5 * n3(x, y, z, .33, 73); return [caveAxis(t) - Math.cos(a) * r, Math.sin(a) * r - 1, z]; };
    A.add(flip(sheet(36, 48, (i, k) => shell((i * 2 - 1) * 1.03, sweepA(k), Math.round(i * 36), Math.round(k * 48)))), M.cliff);
    for (const e of [-1, 1]) { const lip = sheet(6, 48, (i, k) => { const t = e * 1.03, a = sweepA(k), I = wall(t, a), O = shell(t, a, e < 0 ? 0 : 36, Math.round(k * 48)); return I.map((v, c) => v + (O[c] - v) * i + (c === 2 ? e * Math.sin(i * Math.PI) * 1.1 : 0)); }); A.add(e < 0 ? lip : flip(lip), M.cliff); }
    for (let k = 0; k < 9; k++) { const t = -.75 + k * .19, s = k % 2 ? 1 : -1, x = caveAxis(t) + s * (C.w - .7 - (k % 3) * .3); A.add(at(block(.22, .5 + (k % 3) * .25, .22, 2), x, .5 + (k * .37) % .8, t * C.half, k, k, k), M.old); } // crystals that hold a little light
  },
};
const flip = (g) => { const i = g.index.array; for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; } g.computeVertexNormals(); return g; };

/** How much open sky each vertex sees past the place's own solid parts. */
function bakeSky(g, solids, own) {
  const P = g.attributes.position, N = g.attributes.normal, n = P.count, o = new Float32Array(n), D = []; for (let i = 0; i < 11; i++) { const u = (i + .5) / 11, a = i * 2.39996, r = Math.sqrt(u); D.push([r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)]); }
  const seen = new Map(), cells = new Map(), around = (x, y, z) => { const a = Math.floor(x / 5), b = Math.floor(y / 5), c = Math.floor(z / 5), k = `${a},${b},${c}`; let l = cells.get(k); if (!l) cells.set(k, l = solids.filter((s) => Math.hypot(s.x - a * 5 - 2.5, s.y - b * 5 - 2.5, s.z - c * 5 - 2.5) < s.R + 20)); return l; };
  let part = 0, left = own[0][0];
  for (let i = 0; i < n; i++) {
    while (left === 0) left = own[++part][0]; left--; if (own[part][1]) { o[i] = own[part][1](P.getX(i), P.getY(i), P.getZ(i)); continue; }
    const nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i), x = P.getX(i) + nx * .35, y = P.getY(i) + ny * .35, z = P.getZ(i) + nz * .35, key = `${Math.round(x * 2)},${Math.round(y * 2)},${Math.round(z * 2)},${Math.round(nx * 2)},${Math.round(ny * 2)},${Math.round(nz * 2)}`;
    if (seen.has(key)) { o[i] = seen.get(key); continue; }
    const near = around(x, y, z).filter((s) => (s.x - x) ** 2 + (s.y - y) ** 2 + (s.z - z) ** 2 < (s.R + 16) ** 2 && !contact(s, x, y, z)), t = Math.abs(ny) < .9 ? [nz, 0, -nx] : [1, 0, 0], l = Math.hypot(...t), T = t.map((c) => c / l), B = [ny * T[2] - nz * T[1], nz * T[0] - nx * T[2], nx * T[1] - ny * T[0]]; let open = 0;
    for (const d of D) { const vx = T[0] * d[0] + B[0] * d[1] + nx * d[2], vy = T[1] * d[0] + B[1] * d[1] + ny * d[2], vz = T[2] * d[0] + B[2] * d[1] + nz * d[2]; let hit = 0; for (const s of [.8, 2.4, 6, 14]) if (near.some((q) => contact(q, x + vx * s, y + vy * s, z + vz * s))) { hit = 1; break; } open += 1 - hit; }
    seen.set(key, o[i] = open / D.length);
  }
  g.setAttribute('aSky', new THREE.BufferAttribute(o, 1));
}

const done = {};
/** {geometry, seats}: vertices with aSeat = i ride up and down with the ground at seats[i]. */
export function placeModel(kind) {
  if (done[kind]) return done[kind]; const A = new Assembly(), seats = [null], ids = []; A.seat = null; const own = [], add = A.add.bind(A); A.add = (g, m) => { if (!g.userData.open) orient(g); let i = seats.findIndex((s) => s === A.seat || (s && A.seat && s[0] === A.seat[0] && s[1] === A.seat[1])); if (i < 0) i = seats.push(A.seat) - 1; ids.push([i, g.attributes.position.count]); own.push([g.attributes.position.count, g.userData.sky]); return add(g, m); };
  build[kind](A); const g = A.build(), id = new Uint8Array(g.attributes.position.count); let v = 0; for (const [i, n] of ids) { id.fill(i, v, v + n); v += n; } bakeSky(g, localSolids[kind], own); return (done[kind] = { geometry: g, seats, id });
}

/** Build every model in a worker. Resolves when all are ready; falls back to building here if workers are refused. */
export function preparePlaces(kinds) {
  return new Promise((ok) => {
    let w, timer; const here = async () => { clearTimeout(timer); w?.terminate(); w = null; for (const k of kinds) { placeModel(k); await new Promise((r) => setTimeout(r)); } ok(); }; if (typeof Worker === 'undefined') return here();
    try { w = new Worker(new URL('./placeWorker.js', import.meta.url), { type: 'module' }); } catch { return here(); } let failed = false; const fail = () => { if (!failed) { failed = true; here(); } }; timer = setTimeout(fail, 9000); w.onerror = fail;
    w.onmessage = ({ data: d }) => { if (failed) return; const g = new THREE.BufferGeometry(); for (const n in d.attrs) g.setAttribute(n, new THREE.BufferAttribute(...d.attrs[n])); g.setIndex(new THREE.BufferAttribute(d.index, 1)); done[d.kind] = { geometry: g, seats: d.seats, id: d.id }; if (kinds.every((k) => done[k])) { clearTimeout(timer); ok(); } };
  });
}
