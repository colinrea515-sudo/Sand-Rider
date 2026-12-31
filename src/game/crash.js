// What happens between coming off and riding again: the rider flies, the bike tumbles, then both are reunited.
import { Ragdoll } from '../physics/ragdoll.js';
import { contact } from '../physics/shapes.js';
const LONGEST = 7;
export class Crash {
  constructor({ height, normal, solids, bike, onBack }) { this.env = { height, normal, solids }; this.bike = bike; this.doll = new Ragdoll(this.env); this.on = false; this.t = 0; this.fade = 0; this.onBack = onBack; }
  /** pose: joints in world space. The rider keeps the speed the bike had before the blow. */
  start(e, pose) { const c = this.bike.p, w = e.w; this.on = true; this.t = 0; this.leaving = 0; this.doll.start(pose, (i) => { const r = pose[i].map((v, k) => v - c[k]); return [e.v[0] * .9 + (w[1] * r[2] - w[2] * r[1]) * .4, e.v[1] * .6 + 1.8 + (w[2] * r[0] - w[0] * r[2]) * .4, e.v[2] * .9 + (w[0] * r[1] - w[1] * r[0]) * .4]; }); }
  /** Ask to get back on. Ignored for the first moments so a held key does not skip the fall. */
  back() { if (this.on && this.t > .9 && !this.leaving) this.leaving = 1e-3; }
  cancel() { this.on = false; this.leaving = 0; this.fade = 0; }
  update(dt) {
    if (!this.on) { this.fade = Math.max(0, this.fade - dt * 2.2); return; }
    this.t += dt; this.doll.update(dt); if ((this.doll.still > 1.3 && this.t > 2.5) || this.t > LONGEST) this.back();
    if (this.leaving) { this.leaving += dt; this.fade = Math.min(1, this.leaving / .35); if (this.leaving > .42) { this.on = false; this.leaving = 0; const [x, z] = this.spot(this.bike.p[0], this.bike.p[2]); this.onBack(x, z); } }
  }
  /** The direction closest to `yaw` with a clear run ahead, wide enough for the bike. */
  facing(x, z, yaw, run = 22) {
    const y = this.env.height(x, z) + 1, near = this.env.solids(x, z).filter((b) => (x - b.x) ** 2 + (y - b.y) ** 2 + (z - b.z) ** 2 < ((b.R ?? b.r) + run + 2) ** 2); let best = yaw, far = -1;
    for (let i = 0; i < 24; i++) { const a = yaw + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * .262, s = Math.sin(a), c = -Math.cos(a); let d = 1; for (; d < run; d += .5) { const X = x + s * d, Z = z + c * d, h = this.env.height(X, Z) + 1; if ([-1.1, 0, 1.1].some((w) => near.some((b) => contact(b, X - c * w, h, Z + s * w)))) break; } if (d > far + .4) { far = d; best = a; } if (d >= run) break; } return best;
  }
  /** Nearest open, fairly level ground, clear of anything solid. */
  spot(x, z) {
    let best = [x, z], score = 1e9; for (let r = 0; r <= 36; r += 4) for (let k = 0; k < (r ? 10 : 1); k++) { const a = k * .628 + r, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r, y = this.env.height(X, Z), up = this.env.normal(X, Z)[1]; let s = r * .02 + Math.max(0, .93 - up) * 14; for (const b of this.env.solids(X, Z)) { const q = (b.R ?? b.r) + 4; if ((X - b.x) ** 2 + (y + 1 - b.y) ** 2 + (Z - b.z) ** 2 > q * q) continue; for (const [i, j] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2], [1.4, 1.4], [-1.4, 1.4], [1.4, -1.4], [-1.4, -1.4]]) for (const h of [.5, 1.6]) if (contact(b, X + i, y + h, Z + j)) s += 3; } if (s < score) { score = s; best = [X, Z]; } if (score < r * .02) break; } return best;
  }
}
