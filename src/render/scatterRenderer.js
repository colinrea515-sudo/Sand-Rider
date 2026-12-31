// Draws the scatter around the camera with instancing. Cells are generated a few at a time and cached.
import * as THREE from '../../vendor/three.module.min.js';
import { U, COMMON } from './common.js';
import { boulders, litter, skyline, BIG, SMALL } from '../world/scatter.js';
import { hash2 } from '../world/noise.js';

const rand = (s) => { let i = 0; return () => hash2(i++, s, 77) / 4294967296; };
/** Weathered block: a ball cut by random planes, edges softened, surface broken up. */
function rockGeometry(seed, detail) {
  const r = rand(seed), cuts = Array.from({ length: 15 }, () => { const n = new THREE.Vector3(r() - .5, (r() - .5) * .9, r() - .5).normalize(); return [n, .62 + r() * .36]; }), ph = [r() * 9, r() * 9, r() * 9];
  const radius = (d) => { let m = 1.15; for (const [n, c] of cuts) { const k = d.dot(n); if (k > .05) { const t = c / k, h = Math.max(0, .09 - Math.abs(m - t)) / .09; m = Math.min(m, t) - h * h * .09 * .25; } } return m * (1 + .035 * Math.sin(d.x * 9 + ph[0]) * Math.sin(d.y * 11 + ph[1]) + .02 * Math.sin(d.z * 23 + ph[2]) * Math.sin(d.x * 19)); };
  const g = new THREE.IcosahedronGeometry(1, detail), P = g.attributes.position, nor = new Float32Array(P.count * 3), d = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3(), s = new THREE.Vector3(), e = .07;
  const at = (o, v) => o.copy(v).normalize().multiplyScalar(radius(o)); const sc = [1, .72, .86];
  for (let i = 0; i < P.count; i++) {
    d.fromBufferAttribute(P, i).normalize(); t.set(d.y, -d.x, .01).cross(d).normalize(); b.crossVectors(d, t); at(p, s.copy(d)); at(q, s.copy(d).addScaledVector(t, e)); const u = q.clone().sub(p); at(q, s.copy(d).addScaledVector(b, e)); const v = q.clone().sub(p);
    for (const w of [p, u, v]) { w.x *= sc[0]; w.y *= sc[1]; w.z *= sc[2]; } const n = u.cross(v).normalize(); if (n.dot(d) < 0) n.negate(); P.setXYZ(i, p.x, p.y, p.z); nor.set([n.x, n.y, n.z], i * 3);
  }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', P); o.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); return o;
}
/** Plants store colour, and in aBend how far each vertex gives to the wind. */
class Plant {
  constructor() { this.p = []; this.n = []; this.c = []; this.b = []; }
  tri(a, b, c, n, cols, bend) { [a, b, c].forEach((v, i) => { this.p.push(v.x, v.y, v.z); this.n.push(n.x, n.y, n.z); this.c.push(...cols[i]); this.b.push(bend[i]); }); }
  strip(pts, widths, side, colA, colB, bendTop) { // tapering ribbon along pts
    for (let i = 0; i < pts.length - 1; i++) { const f = i / (pts.length - 1), g = (i + 1) / (pts.length - 1), mix = (k) => colA.map((v, j) => v + (colB[j] - v) * k), A = pts[i].clone().addScaledVector(side, -widths[i]), B = pts[i].clone().addScaledVector(side, widths[i]), C = pts[i + 1].clone().addScaledVector(side, -widths[i + 1]), D = pts[i + 1].clone().addScaledVector(side, widths[i + 1]), n = pts[i + 1].clone().sub(pts[i]).cross(side).normalize(); n.y = Math.abs(n.y) + .5; n.normalize(); const c0 = mix(f), c1 = mix(g), b0 = f * f * bendTop, b1 = g * g * bendTop; this.tri(A, B, C, n, [c0, c0, c1], [b0, b0, b1]); if (widths[i + 1] > 1e-4) this.tri(B, D, C, n, [c0, c1, c1], [b0, b1, b1]); }
  }
  tube(a, b, ra, rb, col, ba, bb) { const d = b.clone().sub(a).normalize(), s = (Math.abs(d.y) > .9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).cross(d).normalize(), t = d.clone().cross(s); const R = (o, r, k) => o.clone().addScaledVector(s, Math.cos(k * 2.0944) * r).addScaledVector(t, Math.sin(k * 2.0944) * r), N = (k) => s.clone().multiplyScalar(Math.cos((k + .5) * 2.0944)).addScaledVector(t, Math.sin((k + .5) * 2.0944)); for (let k = 0; k < 3; k++) { const n = N(k); this.tri(R(a, ra, k), R(a, ra, k + 1), R(b, rb, k), n, [col, col, col], [ba, ba, bb]); this.tri(R(a, ra, k + 1), R(b, rb, k + 1), R(b, rb, k), n, [col, col, col], [ba, bb, bb]); } }
  build() { const g = new THREE.BufferGeometry(); for (const [n, a, s] of [['position', this.p, 3], ['normal', this.n, 3], ['color', this.c, 3], ['aBend', this.b, 1]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); return g; }
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function grass() { const P = new Plant(), r = rand(3); for (let i = 0; i < 95; i++) { const a = r() * 6.283, out = r() ** .7, h = .55 + r() * .6, b = V(Math.cos(a), 0, Math.sin(a)), root = b.clone().multiplyScalar(out * .20), lean = .15 + out * .75, side = V(-Math.sin(a + r() - .5), 0, Math.cos(a + r() - .5)); const pts = [0, .35, .7, 1].map((t) => root.clone().addScaledVector(b, lean * t * t * h).add(V(0, h * (t - .38 * t * t * lean), 0))); const dry = r(), w = .0075 + r() * .006; P.strip(pts, [w, w * .9, w * .55, 0], side, [.30 + dry * .10, .20 + dry * .05, .085], [.55 + dry * .16, .42 + dry * .10, .20], .30); } return P.build(); }
function thorn() { const P = new Plant(), r = rand(9), bark = [.17, .115, .08]; const grow = (a, d, len, rad, lv, b) => { const e = a.clone().addScaledVector(d, len), nb = b + .03 * (4 - lv); P.tube(a, e, rad, rad * .62, bark, b, nb); if (!lv) { for (let k = 0; k < 2; k++) { const s = V(r() - .5, r() - .2, r() - .5).normalize(); P.strip([e.clone().addScaledVector(d, -len * r()), e.clone().addScaledVector(s, .05 + r() * .03)], [.010, 0], V(-s.z, .3, s.x).normalize(), [.23, .23, .115], [.34, .32, .17], .16); } return; } for (let k = 2 + (r() * 1.6 | 0); k > 0; k--) grow(a.clone().lerp(e, .55 + r() * .45), d.clone().add(V((r() - .5) * 1.5, (r() - .25) * .8, (r() - .5) * 1.5)).normalize(), len * (.62 + r() * .22), rad * .6, lv - 1, nb); }; for (let k = 0; k < 6; k++) { const a = k * 1.05 + r(); grow(V(0, -.03, 0), V(Math.cos(a) * .8, .75 + r() * .5, Math.sin(a) * .8).normalize(), .30, .017, 3, 0); } return P.build(); }
/** Windcomb: a native succulent that grows ribbed fans edge-on to the wind to rake moisture from it. */
function comb() { const P = new Plant(), r = rand(21); for (let f = 0; f < 5; f++) { const o = V((r() - .5) * .22, 0, (f - 2) * .15), yaw = (r() - .5) * .5, X = V(Math.cos(yaw), 0, Math.sin(yaw)), Z = V(-X.z, 0, X.x), H = .55 + r() * .55, n = 13; for (let i = 0; i < n; i++) { const q = (i / (n - 1) - .5) * 2, an = q * 1.05, d = X.clone().multiplyScalar(Math.sin(an)).add(V(0, Math.cos(an), 0)), L = H * (1 - .22 * q * q) * (.92 + r() * .12), pts = [.0, .4, .8, 1].map((t) => o.clone().addScaledVector(d, L * t).addScaledVector(Z, Math.sin(t * 2.4) * .05 * (f % 2 ? 1 : -1))); const w = .012 + .022 * H, col = [.20, .235, .155], tip = [.47, .23, .17]; P.strip(pts, [w * .5, w * 1.1, w, w * .25], d.clone().cross(Z).normalize(), col, tip, .035); P.strip(pts, [.010, .024, .020, .004], Z, col.map((c) => c * .8), tip, .035); } } return P.build(); }

const LIGHT = /* glsl */ `
  float skySun(vec2 h){ return smoothstep(-.010, .030, asin(clamp(uSunDir.y, -1., 1.)) - (uSunDir.x > 0. ? h.x : h.y)); }`;
const INST = /* glsl */ `in vec4 iA, iB, iC; // position + size, yaw + seed + skyline, ground normal + kind range
  mat3 yawM(float a){ float c = cos(a), s = sin(a); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); }
  mat3 tilt(vec3 n){ vec3 x = normalize(vec3(n.y, -n.x, 0.)), z = cross(x, n); return mat3(x, n, z); }`;
const GROW = 'float grow = 1. - smoothstep(iC.w * .78, iC.w * .98, distance(wp.xz, uLod));'; // shrink away at the edge of range instead of popping

function rockMaterial(tex, depth) {
  return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...U, uRock: { value: tex.rock } }, defines: depth ? { DEPTH: 1 } : {},
    vertexShader: `${INST} uniform vec2 uLod; out vec3 vP, vN; out vec4 vI; out float vH;
      void main(){ vec3 wp = iA.xyz + modelMatrix[3].xyz; ${GROW} mat3 R = tilt(iC.xyz) * yawM(iB.x); vec3 st = vec3(.85 + .4 * fract(iB.y * 7.), .72 + .55 * fract(iB.y * 13.), .85 + .4 * fract(iB.y * 23.)); vec3 q = R * (position * st) * iA.w * grow; vP = wp + q; vN = R * (normal / st); vI = iB; vH = dot(q, iC.xyz) - iA.w * .30; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`,
    fragmentShader: depth ? 'precision highp float; out vec4 o; void main(){ o = vec4(1.); }' : `precision highp float; in vec3 vP, vN; in vec4 vI; in float vH; out vec4 o; ${COMMON} ${LIGHT} uniform sampler2D uRock;
      vec3 tp(vec3 p, vec3 n, out float h){ vec3 w = pow(abs(n), vec3(4.)); w /= w.x + w.y + w.z; vec3 a = texture(uRock, p.zy).rgb, b = texture(uRock, p.xz).rgb, c = texture(uRock, p.xy).rgb; h = a.b * w.x + b.b * w.y + c.b * w.z; a.rg = a.rg * 2. - 1.; b.rg = b.rg * 2. - 1.; c.rg = c.rg * 2. - 1.; return vec3(0., a.g, a.r) * w.x + vec3(b.r, 0., b.g) * w.y + vec3(c.r, c.g, 0.) * w.z; }
      void main(){ vec3 V = cameraPosition - vP; float dist = length(V); V /= dist; vec3 N0 = normalize(vN), N; float h1, h2; vec3 a = tp(vP / 4., N0, h1), b = tp(vP / 16. + vI.y, N0, h2); N = normalize(N0 + a * .55 * (1. - smoothstep(40., 200., dist)) + b * .45);
        vec3 n1 = texture(uNoise, vP.xz / 16. + vP.y * .09).rgb; vec3 alb = mix(vec3(.300, .150, .092), vec3(.470, .305, .195), fract(vI.y * 5.)); alb = mix(alb, vec3(.155, .088, .064), smoothstep(.45, .8, n1.g) * .55 * smoothstep(.1, .8, N0.y + .3)); alb *= .55 + .5 * h2 + .35 * h1;
        float drift = max(smoothstep(.80, .97, N.y + (n1.r - .5) * .4) * .65, 1. - smoothstep(.0, .16, vH + (n1.g - .5) * .12)); alb = mix(alb, vec3(.56, .33, .17), drift);
        float nl = max(0., dot(N, uSunDir)), nv = clamp(dot(N, V), .03, 1.), sun = skySun(vI.zw) * bikeShadow(vP, N0) * worldShadow(vP, N0); vec3 H = normalize(uSunDir + V);
        vec3 col = uSunCol * sun * nl * (alb / PI + D_GGX(max(0., dot(N, H)), .5) * V_Smith(max(nl, .01), nv, .5) * F_Schlick(vec3(.035), max(0., dot(V, H))));
        float ao = mix(.45, 1., smoothstep(-.1, .55, vH)) * mix(.6, 1., smoothstep(-.8, .4, N0.y)); col += alb / PI * (irradiance(N) + uSunCol * max(.12, uSunDir.y) * vec3(.55, .33, .17) * .28 * (1. - N.y)) * ao * caveSky(vP) + alb / PI * lamps(vP, N);
        o = vec4(aerial(col, cameraPosition, -V, dist), 1.); }` });
}
function plantMaterial(depth) {
  return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { ...U }, defines: depth ? { DEPTH: 1 } : {},
    vertexShader: `${INST} in vec3 color; in float aBend; uniform vec2 uLod; uniform float uTime; uniform vec4 uBike; uniform vec3 uWash; out vec3 vP, vN, vC; out vec4 vI; out float vH;
      void main(){ vec3 wp = iA.xyz + modelMatrix[3].xyz; ${GROW} mat3 R = yawM(iB.x); vec3 q = R * position * iA.w * grow; vec2 w = vec2(.6, .8);
        float g = .55 + .45 * sin(uTime * 1.1 - dot(wp.xz, w) * .13) + .22 * sin(uTime * 5.3 + iB.y * 40. + position.x * 5.); q.xz += w * aBend * iA.w * g; q.y -= aBend * iA.w * g * .18;
        vec2 d = wp.xz - uBike.xz; float k = uWash.x * exp(-dot(d, d) / 9.); q.xz += normalize(d + 1e-3) * aBend * 2.2 * k * iA.w; q.y *= 1. - .35 * k * step(.001, aBend); // flattened by the passing repulsors
        vP = wp + q; vN = R * normal; vC = color * (.8 + .4 * fract(iB.y * 9.)); vI = iB; vH = position.y; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`,
    fragmentShader: depth ? 'precision highp float; out vec4 o; void main(){ o = vec4(1.); }' : `precision highp float; in vec3 vP, vN, vC; in vec4 vI; in float vH; out vec4 o; ${COMMON} ${LIGHT}
      void main(){ vec3 V = cameraPosition - vP; float dist = length(V); V /= dist; vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N; float nl = dot(N, uSunDir), sun = skySun(vI.zw) * mix(1., worldShadow(vP, vec3(0., 1., 0.)), .8);
        vec3 col = vC / PI * uSunCol * sun * (max(0., nl) * .8 + max(0., -nl) * .45 * vec3(1.1, .95, .6) + .10); col += vC / PI * irradiance(normalize(N + vec3(0., 1., 0.))) * mix(.35, 1., smoothstep(0., .45, vH)) + vC / PI * lamps(vP, N); o = vec4(aerial(col, cameraPosition, -V, dist), 1.); }` });
}

export class ScatterRenderer {
  constructor(scene, tex, { scale = 1 } = {}) {
    this.anchor = { x: 0, z: 0 }; this.cells = new Map(); this.shadowScene = new THREE.Scene(); this.shadowScene.matrixWorldAutoUpdate = false; this.group = new THREE.Group(); scene.add(this.group); this.key = ''; this.queue = []; this.slots = new Map(); this.hidden = new Set();
    this.range = { big: 1300 * scale, small: 210 * scale, near: 170 * scale };
    const rock = rockMaterial(tex), rockD = rockMaterial(tex, true), pl = plantMaterial(), plD = plantMaterial(true), S = [11, 12, 13];
    const set = (g, m, d, max, range) => { const ig = new THREE.InstancedBufferGeometry(); for (const n in g.attributes) ig.setAttribute(n, g.attributes[n]); const a = ['iA', 'iB', 'iC'].map((n) => { const t = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); t.setUsage(THREE.DynamicDrawUsage); ig.setAttribute(n, t); return t; }); ig.instanceCount = 0; const mk = (mat, s) => { const o = new THREE.Mesh(ig, mat); o.frustumCulled = false; o.matrixAutoUpdate = false; s.add(o); return o; }; return { g: ig, a, max, range, n: 0, mesh: mk(m, this.group), cast: d && mk(d, this.shadowScene) }; };
    this.sets = { near: S.map((s) => set(rockGeometry(s, 9), rock, rockD, 260, this.range.big)), far: S.map((s) => set(rockGeometry(s, 3), rock, null, 2600, this.range.big)), stone: S.map((s) => set(rockGeometry(s, 2), rock, rockD, 1600, this.range.small)), 2: [set(grass(), pl, plD, 900, this.range.small)], 3: [set(thorn(), pl, plD, 260, this.range.small * 1.0)], 4: [set(comb(), pl, plD, 260, this.range.small)] };
    this.moved = S.map((s) => set(rockGeometry(s, 6), rock, rockD, 220, 1300));
  }
  cell(big, ix, iz, make) { const k = (big ? 'b' : 's') + ix + ',' + iz; let c = this.cells.get(k); if (!c && make) { c = { list: big ? boulders(ix, iz) : litter(ix, iz), used: 0 }; const size = big ? BIG : SMALL; let s = null; if (c.list.length && !big) { const o = c.list[0]; s = skyline(o.x, o.y + .3, o.z); } for (const o of c.list) o.sky = s || skyline(o.x, o.y + o.size * .5, o.z); this.cells.set(k, c); } if (c) c.used = this.stamp; return c; }
  /** budget: milliseconds this frame may spend creating new cells. */
  update(px, pz, origin, budget = 1.5) {
    const kx = Math.floor(px / 16), kz = Math.floor(pz / 16), key = kx + ',' + kz + ',' + origin.x + ',' + origin.z;
    if (key !== this.key) { this.key = key; this.stamp = performance.now(); this.queue = []; this.live = []; for (const [big, size, range] of [[false, SMALL, this.range.small], [true, BIG, this.range.big]]) { const n = Math.ceil(range / size), cx = Math.floor(px / size), cz = Math.floor(pz / size); for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const d = Math.hypot(Math.max(0, Math.abs(i) - 1), Math.max(0, Math.abs(j) - 1)) * size; if (d > range) continue; const e = [big, cx + i, cz + j, d / range]; this.live.push(e); if (!this.cell(big, cx + i, cz + j, false)) this.queue.push(e); } } this.queue.sort((a, b) => b[3] - a[3]); this.dirty = true; }
    const t = performance.now(); let made = 0; while (this.queue.length && (performance.now() - t < budget)) { const e = this.queue.pop(); this.cell(e[0], e[1], e[2], true); made++; }
    if (made && !this.queue.length) this.dirty = true; if (this.dirty && (!this.queue.length || (this.wait = (this.wait || 0) + 1) > 12)) { this.wait = 0; this.dirty = this.queue.length > 0; this.fill(px, pz, origin); }
    if (this.cells.size > 3500) for (const [k, c] of this.cells) if (c.used < this.stamp) this.cells.delete(k);
  }
  fill(px, pz, origin) {
    for (const k in this.sets) for (const s of this.sets[k]) s.n = 0; this.slots.clear();
    for (const [big, ix, iz] of this.live) { const c = this.cell(big, ix, iz, false); if (!c) continue; for (const o of c.list) {
      if (o.kind < 2 && this.hidden.has(o.id)) continue; const d = Math.hypot(o.x - px, o.z - pz), v = (o.seed * 97 | 0) % 3; let s = o.kind === 0 ? (d < this.range.near ? this.sets.near[v] : this.sets.far[v]) : o.kind === 1 ? this.sets.stone[v] : this.sets[o.kind][0]; if (s.n >= s.max) { if (s === this.sets.near[v]) s = this.sets.far[v]; if (s.n >= s.max) continue; }
      const range = o.kind === 0 ? Math.min(s.range, 260 + o.size * 700) : o.kind === 1 ? Math.min(s.range, 40 + o.size * 520) : s.range; if (d > range + 16) continue; const i = s.n++ * 4; if (o.kind < 2 && d < 90) this.slots.set(o.id, [s, i, o]);
      s.a[0].array.set([o.x - origin.x, o.y, o.z - origin.z, o.size], i); s.a[1].array.set([o.yaw, o.seed, o.sky[0], o.sky[1]], i); s.a[2].array.set([o.n[0], o.n[1], o.n[2] + 1e-5, range], i); } }
    this.count = 0; for (const k in this.sets) for (const s of this.sets[k]) { s.g.instanceCount = s.n; this.count += s.n; s.mesh.visible = s.n > 0; if (s.cast) s.cast.visible = s.n > 0; for (const a of s.a) { a.clearUpdateRanges(); a.addUpdateRange(0, s.n * 4); a.needsUpdate = true; } }
  }
  /** A stone has been knocked loose: stop drawing it where the world put it. */
  hide(id) { this.hidden.add(id); const e = this.slots.get(id); if (!e) return; const [s, i] = e; for (const t of [s.a[0]]) { t.array[i + 3] = 0; t.needsUpdate = true; } }
  /** Draw every rock that has been moved, at its body's position. Returns how many. */
  loose(bodies, origin, turn) {
    for (const s of this.moved) s.n = 0; let total = 0; if (this.hidden.size) { for (const id of this.hidden) if (!bodies.has(id)) { this.hidden.delete(id); this.dirty = true; } // forgotten far away: it is back in place on return
      for (const b of bodies.values()) { if (!b.shown) continue; const o = this.slots.get(b.id)?.[2] || b.look, src = b.look ||= o || { seed: .37, sky: [-.2, -.2] }, s = this.moved[(src.seed * 97 | 0) % 3]; if (s.n >= s.max) continue; const i = s.n++ * 4, [n, yaw] = turn(b.q); total++; s.a[0].array.set([b.p[0] - origin.x, b.p[1], b.p[2] - origin.z, b.size], i); s.a[1].array.set([yaw, src.seed, src.sky[0], src.sky[1]], i); s.a[2].array.set([n[0], n[1], n[2] + 1e-5, 1300], i); } }
    for (const s of this.moved) { s.g.instanceCount = s.n; s.mesh.visible = s.cast.visible = s.n > 0; if (s.n) for (const a of s.a) { a.clearUpdateRanges(); a.addUpdateRange(0, s.n * 4); a.needsUpdate = true; } } return total;
  }
}
