// Loose things: rocks small enough to shove, crates, barrels. Each is a rigid body with a handful of
// contact points. They sleep where the world put them and only cost anything once disturbed.
import { contact } from './shapes.js';
const G = 9.81, DT = 1 / 120, MAX = 56;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const rotate = (q, l) => { const [x, y, z, w] = q, a = 2 * (y * l[2] - z * l[1]), b = 2 * (z * l[0] - x * l[2]), c = 2 * (x * l[1] - y * l[0]); return [l[0] + w * a + y * c - z * b, l[1] + w * b + z * a - x * c, l[2] + w * c + x * b - y * a]; };
const shell = { rock: [], crate: [], barrel: [] };
for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) { shell.crate.push([x, y, z]); shell.rock.push([x * .6, y * .43, z * .52]); }
for (const [x, y, z] of [[1, 0, 0], [0, .72, 0], [0, 0, .86]]) shell.rock.push([x, y, z], [-x, -y, -z]);
for (let i = 0; i < 6; i++) for (const y of [-1, 1]) shell.barrel.push([Math.cos(i * 1.0472), y * 1.5, Math.sin(i * 1.0472)]);
/** Mass in kg for something of this size (half-width, metres). */
export const massOf = (kind, s) => (kind === 'rock' ? 1100 /* porous volcanic stone, kg/m^3 */ * 4.19 * .62 * s ** 3 * .7 : kind === 'crate' ? 62 : 44);

/** o: {id, kind, x, y, z, size, q} where y is the centre. */
export function makeBody(o) {
  const m = massOf(o.kind, o.size), r = o.size * (o.kind === 'rock' ? .84 : o.kind === 'crate' ? 1.15 : 1.25);
  return { id: o.id, kind: o.kind, size: o.size, r, R: o.size * 1.8, m, im: 1 / m, ii: 1 / ((o.kind === 'rock' ? .4 : .62) * m * o.size * o.size), p: [o.x, o.y, o.z], v: [0, 0, 0], w: [0, 0, 0], q: [...o.q], awake: false, moved: false, rest: 0, pts: shell[o.kind], ref: o };
}

export class Debris {
  constructor({ height, normal, source, solids = () => [] }) { this.height = height; this.normal = normal; this.source = source; this.solids = solids; this.bodies = new Map(); this.near = []; this.events = []; this.cx = 1e9; this.cz = 1e9; this.fresh = false; }
  /** Bodies close to a point. The list is refreshed every few metres. */
  around(x, z) {
    if (Math.abs(x - this.cx) + Math.abs(z - this.cz) > 5) {
      this.cx = x; this.cz = z; this.near = [];
      for (const o of this.source(x, z)) if (Math.abs(o.x - x) + Math.abs(o.z - z) < 24 && !this.bodies.has(o.id)) this.bodies.set(o.id, makeBody(o));
      for (const [k, b] of this.bodies) { const d = Math.abs(b.p[0] - x) + Math.abs(b.p[2] - z); if (d < 26) this.near.push(b); else if ((!b.moved && d > 60) || d > 1200) this.bodies.delete(k); }
    }
    return this.near;
  }
  wake(b) { if (!b.awake) { b.awake = true; if (!b.moved) { b.moved = true; this.fresh = true; } } b.rest = 0; }
  /** Velocity change from an impulse j along d at arm r. */
  push(b, r, d, j) { const k = j * b.im, a = j * b.ii; for (let i = 0; i < 3; i++) b.v[i] += d[i] * k; b.w[0] += (r[1] * d[2] - r[2] * d[1]) * a; b.w[1] += (r[2] * d[0] - r[0] * d[2]) * a; b.w[2] += (r[0] * d[1] - r[1] * d[0]) * a; }
  soft(b, r, d) { const c = [r[1] * d[2] - r[2] * d[1], r[2] * d[0] - r[0] * d[2], r[0] * d[1] - r[1] * d[0]]; return b.im + (c[0] * c[0] + c[1] * c[1] + c[2] * c[2]) * b.ii; }
  touch(b, r, n, depth, e, mu) {
    const v = b.v, w = b.w, u = [v[0] + w[1] * r[2] - w[2] * r[1], v[1] + w[2] * r[0] - w[0] * r[2], v[2] + w[0] * r[1] - w[1] * r[0]], vn = u[0] * n[0] + u[1] * n[1] + u[2] * n[2]; let jn = 0;
    if (vn < 0) { jn = (-(1 + (vn < -1.2 ? e : 0)) * vn) / this.soft(b, r, n); this.push(b, r, n, jn); const t = [u[0] - n[0] * vn, u[1] - n[1] * vn, u[2] - n[2] * vn], l = Math.hypot(...t); if (l > 1e-3) { for (let i = 0; i < 3; i++) t[i] /= -l; this.push(b, r, t, Math.min(l / this.soft(b, r, t), jn * mu)); } }
    return -vn;
  }
  step(dt) {
    let n = 0; for (const b of this.bodies.values()) { if (!b.awake) continue; if (++n > MAX) { b.awake = false; continue; } this.move(b, dt); }
    this.active = Math.min(n, MAX);
  }
  move(b, dt) {
    const { p, v, w } = b; v[1] -= G * dt; const sp = Math.hypot(...v), dr = 1 - Math.min(.5, sp * .5 * 1.2 * b.size * b.size * 3 * b.im * dt); for (let i = 0; i < 3; i++) { v[i] *= dr; w[i] *= 1 - .25 * dt; }
    const h = this.height(p[0], p[2]); let touching = false, bang = 0;
    if (p[1] - h < b.R * 1.6) { const n = this.normal(p[0], p[2]), top = (p[1] - h) * n[1]; let deep = 0, k = 0;
      for (const l of b.pts) { const r = rotate(b.q, [l[0] * b.size, l[1] * b.size, l[2] * b.size]), gap = top + r[0] * n[0] + r[1] * n[1] + r[2] * n[2]; if (gap >= 0) continue; k++; bang = Math.max(bang, this.touch(b, r, n, -gap, .12, .75)); deep = Math.max(deep, -gap); }
      if (k) { touching = true; const f = deep * .3, hold = n[1] > .8 ? 14 * Math.max(0, 1 - Math.hypot(...v) / 1.5) : 0; /* it beds into the sand as it slows */ for (let i = 0; i < 3; i++) { p[i] += n[i] * f; w[i] *= 1 - 7 * dt; v[i] *= 1 - (.8 + hold) * dt; if (hold > 6) w[i] *= 1 - 12 * dt; } } } // sand resists rolling
    for (const s of this.solids(p[0], p[2])) { const q = (s.R ?? s.r) + b.R; if ((p[0] - s.x) ** 2 + (p[1] - s.y) ** 2 + (p[2] - s.z) ** 2 > q * q) continue; for (const l of b.pts) { const r = rotate(b.q, [l[0] * b.size, l[1] * b.size, l[2] * b.size]), c = contact(s, p[0] + r[0], p[1] + r[1], p[2] + r[2]); if (c) { bang = Math.max(bang, this.touch(b, r, c.n, c.depth, .3, .5)); for (let i = 0; i < 3; i++) p[i] += c.n[i] * c.depth * .3; break; } } }
    for (const o of this.near) { if (o === b) continue; const d = [p[0] - o.p[0], p[1] - o.p[1], p[2] - o.p[2]], l = Math.hypot(...d), q = b.r + o.r; if (l >= q || l < 1e-4) continue; const u = d.map((c) => c / l), vn = (v[0] - o.v[0]) * u[0] + (v[1] - o.v[1]) * u[1] + (v[2] - o.v[2]) * u[2]; if (vn < 0) { const j = -1.2 * vn / (b.im + o.im); if (-vn > .4) this.wake(o); if (o.awake) { for (let i = 0; i < 3; i++) o.v[i] -= u[i] * j * o.im; } for (let i = 0; i < 3; i++) v[i] += u[i] * j * b.im; bang = Math.max(bang, -vn); } const f = (q - l) * .15; for (let i = 0; i < 3; i++) p[i] += u[i] * f; }
    if (bang > 1.6) this.events.push({ kind: b.kind, size: b.size, into: bang, m: b.m, p: [...p] });
    const s = Math.hypot(...w); if (s > 24) for (let i = 0; i < 3; i++) w[i] *= 24 / s;
    for (let i = 0; i < 3; i++) p[i] += v[i] * dt; const [x, y, z, k] = b.q, a = w[0] * dt / 2, c = w[1] * dt / 2, e = w[2] * dt / 2, q = [x + a * k + c * z - e * y, y + c * k + e * x - a * z, z + e * k + a * y - c * x, k - a * x - c * y - e * z], l = 1 / Math.hypot(...q); b.q = q.map((t) => t * l);
    if (touching && Math.hypot(...v) < .2 && s < .4) { if ((b.rest += dt) > .35) { b.awake = false; v.fill(0); w.fill(0); } } else b.rest = 0;
  }
  /** Repulsor wash sweeps small stones aside. load in newtons. */
  wash(x, z, y, load, dt) { if (load < 400 || y > 3) return; for (const b of this.near) { if (b.m > 130) continue; const dx = b.p[0] - x, dz = b.p[2] - z, d = Math.hypot(dx, dz); if (d > 2.4 || d < .02) continue; const f = Math.min(9, load * .055 * b.size * b.size * 26 * b.im * (1 - d / 2.4) * (1 - y / 3)); if (f < 1.5) continue; this.wake(b); b.v[0] += dx / d * f * dt * 6; b.v[2] += dz / d * f * dt * 6; b.v[1] += f * dt * 1.4; } }
}
