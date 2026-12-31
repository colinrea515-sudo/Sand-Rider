// Small modelling kit: lofts, sweeps and lathes, merged into one mesh with per-vertex material data.
import * as THREE from '../../vendor/three.module.min.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
const resample = (rows, sub) => {
  if (sub <= 1) return rows; const o = [];
  for (let i = 0; i < rows.length - 1; i++) for (let s = 0; s < sub; s++) { const a = rows[Math.max(0, i - 1)], b = rows[i], c = rows[i + 1], d = rows[Math.min(rows.length - 1, i + 2)]; o.push(b.map((_, k) => cr(a[k], b[k], c[k], d[k], s / sub))); }
  o.push(rows.at(-1)); return o;
};
function skin(rings, seg, uvs, capA = true, capB = true) {
  const pos = [], uv = [], idx = [], n = rings.length;
  rings.forEach((r, i) => r.forEach((p, k) => { pos.push(p.x, p.y, p.z); uv.push(uvs[i][0] * (k / seg), uvs[i][1]); }));
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) { const a = i * seg + k, b = i * seg + (k + 1) % seg, c = a + seg, d = b + seg; idx.push(a, c, b, b, c, d); }
  const cap = (r, flip) => { const m = r.reduce((s, p) => s.add(p), V(0, 0, 0)).divideScalar(seg), o = pos.length / 3; pos.push(m.x, m.y, m.z); uv.push(.25, .25); r.forEach((p) => { pos.push(p.x, p.y, p.z); uv.push(.25, .25); }); for (let k = 0; k < seg; k++) { const a = o + 1 + k, b = o + 1 + (k + 1) % seg; flip ? idx.push(o, b, a) : idx.push(o, a, b); } };
  if (capA) cap(rings[0], false); if (capB) cap(rings[n - 1], true);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** Body of superellipse sections along z: rows of [z, cx, cy, halfWidth, halfHeight, exponent]. */
export function loft(rows, { seg = 32, sub = 6, panel = [4, 0.45] } = {}) {
  const R = resample(rows, sub);
  return skin(R.map(([z, x, y, w, h, n]) => Array.from({ length: seg }, (_, k) => { const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return V(x + w * Math.sign(c) * Math.abs(c) ** (2 / n), y + h * Math.sign(s) * Math.abs(s) ** (2 / n), z); })), seg, R.map((r) => [panel[0], r[0] / panel[1]]));
}
/** Tube or limb through rows of [x, y, z, rx, ry]. */
export function sweep(rows, { seg = 12, sub = 5, exp = 2 } = {}) {
  const R = resample(rows, sub), P = R.map((r) => V(r[0], r[1], r[2])); let side = null; let len = 0;
  const rings = P.map((p, i) => {
    const t = P[Math.min(P.length - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize();
    if (!side) side = Math.abs(t.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0).cross(t).normalize();
    side = side.clone().addScaledVector(t, -side.dot(t)).normalize(); const up = t.clone().cross(side);
    return Array.from({ length: seg }, (_, k) => { const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return p.clone().addScaledVector(side, R[i][3] * Math.sign(c) * Math.abs(c) ** (2 / exp)).addScaledVector(up, (R[i][4] ?? R[i][3]) * Math.sign(s) * Math.abs(s) ** (2 / exp)); });
  });
  return skin(rings, seg, P.map((p, i) => { if (i) len += p.distanceTo(P[i - 1]); return [2, len / 0.4]; }));
}
export const pipe = (pts, r, o) => sweep(pts.map((p) => [...p, r, r]), { seg: 8, sub: 4, ...o });
/** Surface of revolution about z from [radius, z] rows. Sharp profile corners stay sharp. */
export function lathe(rows, seg = 36) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i < rows.length - 1; i++) { const o = pos.length / 3; for (const [r, z] of [rows[i], rows[i + 1]]) for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI * 2; pos.push(Math.cos(a) * r, Math.sin(a) * r, z); uv.push((k / seg) * 4, z / 0.4); } for (let k = 0; k < seg; k++) { const a = o + k, c = a + seg + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
export const block = (w, h, d, n = 7) => loft([[-d / 2, 0, 0, w / 2 * .93, h / 2 * .93, n], [-d / 2 + Math.min(.02, d * .2), 0, 0, w / 2, h / 2, n], [d / 2 - Math.min(.02, d * .2), 0, 0, w / 2, h / 2, n], [d / 2, 0, 0, w / 2 * .93, h / 2 * .93, n]], { seg: 24, sub: 1 });
export const at = (g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => { const m = new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), typeof s === 'number' ? V(s, s, s) : V(...s)); return g.clone().applyMatrix4(m); };
export const mirror = (g) => { const m = g.clone().scale(-1, 1, 1), i = m.index.array; for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; } m.computeVertexNormals(); return m; };

export class Assembly {
  constructor() { this.parts = []; }
  /** mat: {c:[r,g,b] linear, r: roughness, m: metalness, g: glow channel, k: kind} */
  add(g, mat) { this.parts.push([g, mat]); return this; }
  pair(g, mat) { return this.add(g, mat).add(mirror(g), mat); }
  build() {
    let nv = 0, ni = 0; for (const [g] of this.parts) { nv += g.attributes.position.count; ni += g.index.count; }
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), T = new Float32Array(nv * 2), C = new Float32Array(nv * 3), M = new Float32Array(nv * 4), I = new Uint32Array(ni); let v = 0, i = 0;
    for (const [g, m] of this.parts) {
      const n = g.attributes.position.count; P.set(g.attributes.position.array, v * 3); N.set(g.attributes.normal.array, v * 3); T.set(g.attributes.uv.array, v * 2);
      for (let k = 0; k < n; k++) { C.set(m.c, (v + k) * 3); M.set([m.r ?? .6, m.m ?? 0, m.g ?? 0, m.k ?? 0], (v + k) * 4); }
      for (let k = 0; k < g.index.count; k++) I[i + k] = g.index.array[k] + v; v += n; i += g.index.count;
    }
    const o = new THREE.BufferGeometry(); for (const [n, a, s] of [['position', P, 3], ['normal', N, 3], ['uv', T, 2], ['color', C, 3], ['aMat', M, 4]]) o.setAttribute(n, new THREE.BufferAttribute(a, s)); o.setIndex(new THREE.BufferAttribute(I, 1)); return o;
  }
}
