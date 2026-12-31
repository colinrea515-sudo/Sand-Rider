// The rider's body as fifteen joints held apart by links. Used when they come off the bike.
// Joints are in bike space at rest; +x right, +y up, -z forward. No rendering code.
import { contact } from './shapes.js';
const side = (s) => [[.155 * s, .885, -.02], [.345 * s, .67, -.16], [.37 * s, .595, -.50], [.09 * s, .42, .32], [.29 * s, .355, -.09], [.32 * s, -.02, .36]];
export const PELVIS = 0, NECK = 1, HEAD = 2, L = 3, R = 9; // each side: shoulder, elbow, hand, hip, knee, foot
export const JOINTS = [[0, .42, .32], [0, .93, -.03], [0, 1.20, -.12], ...side(-1), ...side(1)];
const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const RAD = [.15, .11, .15, .10, .06, .05, .12, .08, .07, .10, .06, .05, .12, .08, .07];
const links = []; const link = (a, b, k = 1) => links.push([a, b, len(JOINTS[a], JOINTS[b]) * k, 0]), apart = (a, b, d) => links.push([a, b, d, 1]);
const TRUNK = [0, 1, 3, 6, 9, 12]; TRUNK.forEach((a, i) => TRUNK.slice(i + 1).forEach((b) => link(a, b))); link(1, 2); apart(2, 3, .30); apart(2, 9, .30); apart(2, 0, .66);
for (const s of [L, R]) { link(s, s + 1); link(s + 1, s + 2); link(s + 3, s + 4); link(s + 4, s + 5); apart(s, s + 2, .30); apart(s + 3, s + 5, .42); apart(s + 4, 1, .36); apart(s + 2, 0, .22); } apart(7, 13, .16); apart(8, 14, .16);

export class Ragdoll {
  constructor({ height, normal, solids = () => [] }) { this.height = height; this.normal = normal; this.solids = solids; this.p = JOINTS.map((j) => [...j]); this.o = this.p.map((j) => [...j]); this.time = 0; this.speed = 0; this.acc = 0; this.hits = []; }
  /** pose: world joint positions; vel(i): velocity of joint i. */
  start(pose, vel) { const h = 1 / 120; pose.forEach((j, i) => { const v = vel(i); this.p[i] = [...j]; this.o[i] = j.map((c, k) => c - v[k] * h); }); this.time = 0; this.still = 0; this.speed = Math.hypot(...vel(0)); this.acc = 0; this.hits.length = 0; }
  update(dt) { this.acc = Math.min(.1, this.acc + dt); while (this.acc >= 1 / 120) { this.acc -= 1 / 120; this.step(1 / 120); } }
  step(h) {
    const { p, o } = this; this.time += h; let sum = 0;
    for (let i = 0; i < 15; i++) { const a = p[i], b = o[i], v = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], s = Math.hypot(...v) / h, d = 1 - Math.min(.2, s * .004 * h); for (let k = 0; k < 3; k++) { b[k] = a[k]; a[k] += v[k] * d; } a[1] -= 9.81 * h * h; }
    const near = this.solids(p[0][0], p[0][2]).filter((s) => { const q = (s.R ?? s.r) + 3; return (p[0][0] - s.x) ** 2 + (p[0][1] - s.y) ** 2 + (p[0][2] - s.z) ** 2 < q * q; }), n = this.normal(p[0][0], p[0][2]);
    for (let it = 0; it < 8; it++) {
      for (const [a, b, L, min] of links) { const A = p[a], B = p[b], d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], l = Math.hypot(...d) || 1e-6; if (min && l > L) continue; const k = (l - L) / l * (min ? .25 : .5); for (let i = 0; i < 3; i++) { A[i] += d[i] * k; B[i] -= d[i] * k; } }
      if (it < 5) continue; for (let i = 0; i < 15; i++) this.touch(p[i], o[i], RAD[i], n, near, h, it === 5);
    }
    for (let i = 0; i < 15; i++) sum += len(p[i], o[i]) / h; this.speed = sum / 15; this.still = this.speed < .35 ? this.still + h : 0;
  }
  touch(a, b, r, n, near, h, first) {
    const gap = (a[1] - this.height(a[0], a[2])) * n[1] - r; if (gap < 0) this.slide(a, b, n, -gap, 1.05, h, first);
    for (const s of near) for (const f of [1, .5]) { const c = contact(s, b[0] + (a[0] - b[0]) * f, b[1] + (a[1] - b[1]) * f, b[2] + (a[2] - b[2]) * f); if (c) { if (f < 1) for (let i = 0; i < 3; i++) a[i] = b[i] + (a[i] - b[i]) * f; this.slide(a, b, c.n, c.depth, .6, h, first); break; } }
  }
  slide(a, b, n, depth, mu, h, first) { // push out, then take friction from the sideways motion
    const v = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], vn = v[0] * n[0] + v[1] * n[1] + v[2] * n[2]; if (first && -vn / h > 3) this.hits.push({ into: -vn / h, p: [...a] });
    for (let i = 0; i < 3; i++) a[i] += n[i] * depth; const t = v.map((c, i) => c - n[i] * vn), l = Math.hypot(...t); if (l > 1e-9) { const k = Math.min(1, (depth + 9.81 * h * h * .5) * mu / l); for (let i = 0; i < 3; i++) a[i] -= t[i] * k; }
  }
}
