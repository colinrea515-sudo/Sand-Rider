// Chase camera on a damped boom. Works in world doubles, stays above ground, shakes on impact.
import * as THREE from '../../vendor/three.module.min.js';
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const MODES = ['Chase', 'Close', 'Wide', 'Rider'];

export class ChaseCamera {
  constructor(height) { this.height = height; this.cam = new THREE.PerspectiveCamera(58, 1, 0.3, 30000); this.cam.layers.enable(1); this.homing = 0; this.mode = 0; this.yaw = 0; this.pitch = 0; this.dist = 6; this.look = { x: 0, y: 0, idle: 9 }; this.shake = 0; this.t = 0; this.p = [0, 0, 0]; this.fov = 58; this.lift = 1.7; this.roll = 0; }
  snap(s) { this.yaw = Math.atan2(s.fwd[0], -s.fwd[2]); this.pitch = Math.asin(s.fwd[1]) * .5; this.sm = null; }
  drag(dx, dy) { this.look.x += dx; this.look.y = Math.max(-1.0, Math.min(1.2, this.look.y + dy)); this.look.idle = 0; }
  kick(into) { this.shake = Math.min(1, this.shake + Math.max(0, into - 3) / 26); }
  update(dt, s, pos, quat, origin) {
    this.t += dt; this.homing -= dt; const L = this.look; L.idle += dt; if (L.idle > 1.6 && (s.speed > 8 || this.homing > 0)) { L.x = damp(L.x, 0, 2.4, dt); L.y = damp(L.y, 0, 2.4, dt); }
    const sp = s.speed, air = Math.min(1, s.airTime / .7), hv = Math.hypot(s.v[0], s.v[2]);
    const yawT = hv > 5 ? Math.atan2(s.v[0], -s.v[2]) : Math.atan2(s.fwd[0], -s.fwd[2]); this.yaw += wrap(yawT - this.yaw) * (1 - Math.exp(-(hv > 5 ? 4.2 : 2.2) * dt));
    const climb = hv > 5 ? Math.atan2(s.v[1], hv) : Math.asin(Math.max(-1, Math.min(1, s.fwd[1]))); this.pitch = damp(this.pitch, climb * (air > .5 ? .42 : .66), 3.2, dt);
    const [d0, h0] = [[5.2, .72], [3.6, .50], [10.5, 2.1], [0, 0]][this.mode], k = Math.min(1, sp / 110);
    this.dist = damp(this.dist, d0 * (1 + k * .16 + air * .28), 3, dt); this.lift = damp(this.lift, h0 * (1 + air * .25), 3, dt);
    this.fov = damp(this.fov, 56 + k * 21 + (s.boosting ? 7 : 0), 2.6, dt); this.shake = Math.max(0, this.shake - dt * 1.7);
    const c = this.cam, n = (f, o) => Math.sin(this.t * f + o) * .6 + Math.sin(this.t * f * 1.73 + o * 2.1) * .4, amp = this.shake * this.shake * .34 + (s.grounded ? k * k * .010 : k * .004) + (s.boosting ? .010 : 0);
    if (this.mode === 3) {
      const h = new THREE.Vector3(0, 1.16, -.30).applyQuaternion(quat).add(pos); c.position.copy(h); c.quaternion.copy(quat).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-.05 - L.y + n(31, 1) * amp * .3, -L.x, 0, 'YXZ')));
    } else {
      const a = this.yaw + L.x, e = -this.pitch * .8 + .07 + L.y, ce = Math.cos(e);
      const tx = pos.x + origin.x, ty = pos.y + .75, tz = pos.z + origin.z; let x = tx - Math.sin(a) * ce * this.dist, y = ty + Math.sin(e) * this.dist + this.lift, z = tz + Math.cos(a) * ce * this.dist;
      const g = Math.max(this.height(x, z), this.height((x + tx) / 2, (z + tz) / 2) - .4) + .75; // smooth floor instead of a hard clamp
      const q = y - g, w = 1.2; if (q < w) y = g + (q < -w ? 0 : (q + w) * (q + w) / (4 * w));
      c.position.set(x - origin.x, y, z - origin.z);
      const lead = this.mode === 1 ? .6 : 1; c.up.set(0, 1, 0); c.lookAt(pos.x + Math.sin(a) * 4 * lead, pos.y + .98 + this.pitch * 2.6 - air * .5, pos.z - Math.cos(a) * 4 * lead);
      this.roll = damp(this.roll, s.steer * -.045 * Math.min(1, sp / 40), 3.5, dt); c.rotateZ(this.roll + n(27, 3) * amp * .10); c.position.x += n(37, 0) * amp; c.position.y += n(43, 2) * amp; c.rotateX(n(33, 5) * amp * .12);
    }
    c.fov = this.fov; c.updateProjectionMatrix(); c.updateMatrixWorld(true); this.p = [c.position.x + origin.x, c.position.y, c.position.z + origin.z];
  }
}
