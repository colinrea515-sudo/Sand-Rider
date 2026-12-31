// Six-degree-of-freedom rigid body for the hover speeder. SI units, no rendering code.
// Body axes: +x right, +y up, -z forward. Only forces and impulses change its motion;
// nothing ever writes its height.
import { contact } from './shapes.js';
import { height as terrainHeight, normal as terrainNormal, out as terrainOut } from '../world/terrain.js';

export const G = 9.81;
export const STEP = 1 / 120;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export const SPEC = {
  mass: 340,                       // kg, bike and rider
  inertia: [308, 318, 48],         // kg m^2 about pitch, yaw, roll
  thrust: 3300, boost: 3600,       // N
  airThrust: 0.55,                 // the turbines lose the ground-effect inlet cushion in flight
  drain: 0.14, charge: 0.11,       // boost energy per second, spent and regained
  drag: [0.80, 0.55, 0.36],        // N/(m/s)^2 along body x, y, z
  hover: 1.15, hoverMin: 0.75, hoverMax: 2.2, // m, pad height above sand
  stiffness: 58000, damping: 4700, // N/m and N s/m, all pads together
  maxPadG: 13,                     // repulsor saturation, in g
  grip: 1.7,                       // sideways force limit as a multiple of repulsor load
  bank: 0.60,                      // rad at full lock
  tough: 45,                       // m/s (160 km/h) straight into rock that the bike and rider can take
};
const PADS = [[-0.62, -0.2, -1.15], [0.62, -0.2, -1.15], [-0.62, -0.2, 1.05], [0.62, -0.2, 1.05]];
const HULL = [[0, -0.12, -1.95], [0, 0, 1.75], [-0.85, -0.18, 0.8], [0.85, -0.18, 0.8], [-0.75, -0.2, -1.1], [0.75, -0.2, -1.1], [0, -0.42, 0], [0, 1.15, 0]];

// The body as three rods, for loose things that could slip between the points above. [from, to, radius]
const RODS = [[[0, -.12, -1.75], [0, 0, 1.5], .42], [[-.62, -.05, -1.2], [-.62, 0, 1.5], .30], [[.62, -.05, -1.2], [.62, 0, 1.5], .30]];

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export const idle = () => ({ throttle: 0, brake: 0, steer: 0, pitch: 0, roll: 0, boost: false, flare: false, hoverTrim: 0 });

export class Speeder {
  constructor(env = {}) {
    this.height = env.height || ((x, z) => terrainHeight(x, z));
    this.normal = env.normal || ((x, z) => terrainNormal(x, z, [0, 1, 0]));
    this.rockAt = env.rockAt || ((x, z) => { terrainHeight(x, z); return terrainOut.rock; });
    this.solids = env.solids || (() => []); // boulders near a point: [{x, y, z, r}]
    this.debris = env.debris || null; this.crashed = 0; // seconds since a crash, 0 when riding
    this.wind = [0, 0, 0]; // m/s; the air the bike moves through
    this.spec = { ...SPEC, ...env.spec };
    this.p = [0, 0, 0]; this.v = [0, 0, 0]; this.w = [0, 0, 0]; this.q = [0, 0, 0, 1];
    this.hoverH = this.spec.hover; this.energy = 1; this.boosting = false;
    this.grounded = false; this.airTime = 0; this.load = 0; this.clearance = 0;
    this.padGap = [0, 0, 0, 0]; this.padForce = [0, 0, 0, 0];
    this.steer = 0; this.power = 0; this.events = []; this.impact = null; this.jump = null; this.overturned = 0;
    this.acc = 0; this.landing = null;
    this.prev = { p: [0, 0, 0], q: [0, 0, 0, 1] };
    this.updateAxes();
  }

  /** Place on the ground, facing `heading` radians (0 = -z), level with the slope. */
  place(x, z, heading = 0, speed = 0) {
    const n = this.normal(x, z), h = this.height(x, z);
    this.p = [x + n[0] * 1.35, h + n[1] * 1.35, z + n[2] * 1.35];
    let f = [Math.sin(heading), 0, -Math.cos(heading)];
    const k = dot(f, n); f = unit([f[0] - n[0] * k, f[1] - n[1] * k, f[2] - n[2] * k]);
    this.setBasis(f, n); this.v = f.map((c) => c * speed); this.w = [0, 0, 0];
    this.airTime = 0; this.jump = null; this.anchor = null; this.crashed = 0; this.power = 0; this.boosting = false; this.overturned = 0; this.grounded = true; this.impact = null;
    this.prev = { p: [...this.p], q: [...this.q] };
  }
  setBasis(f, up) {
    const r = unit(cross(f, up)), u = cross(r, f), b = [-f[0], -f[1], -f[2]];
    const m00 = r[0], m10 = r[1], m20 = r[2], m01 = u[0], m11 = u[1], m21 = u[2], m02 = b[0], m12 = b[1], m22 = b[2], t = m00 + m11 + m22;
    let q;
    if (t > 0) { const s = 0.5 / Math.sqrt(t + 1); q = [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s]; }
    else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
    else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s]; }
    else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s]; }
    this.q = q; this.updateAxes();
  }
  updateAxes() {
    const [x, y, z, w] = this.q;
    this.right = [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)];
    this.up = [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)];
    this.back = [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)];
    this.fwd = [-this.back[0], -this.back[1], -this.back[2]];
  }
  toWorld(l) { const { right: r, up: u, back: b } = this; return [r[0] * l[0] + u[0] * l[1] + b[0] * l[2], r[1] * l[0] + u[1] * l[1] + b[1] * l[2], r[2] * l[0] + u[2] * l[1] + b[2] * l[2]]; }
  get speed() { return Math.hypot(this.v[0], this.v[1], this.v[2]); }

  /** Advance by a frame's worth of fixed steps. Returns the interpolation factor for rendering. */
  update(dt, input) {
    this.acc = Math.min(this.acc + dt, 0.1);
    if (this.acc >= STEP) this.predictLanding();
    while (this.acc >= STEP) { this.prev.p = [...this.p]; this.prev.q = [...this.q]; this.step(STEP, input); this.acc -= STEP; }
    return this.acc / STEP;
  }

  /** Walks the ballistic arc to find where and on what slope the bike will come down. */
  predictLanding() {
    this.landing = null;
    if (this.airTime < 0.15) return;
    let [x, y, z] = this.p, [vx, vy, vz] = this.v;
    for (let i = 1; i <= 60; i++) {
      const dt = 0.1; x += vx * dt; y += vy * dt - 0.5 * G * dt * dt; z += vz * dt; vy -= G * dt;
      const h = this.height(x, z);
      if (y < h + 1) { this.landing = { t: i * dt, x, y: h, z, n: this.normal(x, z), v: [vx, vy, vz] }; return; }
    }
  }

  step(dt, inp) {
    const S = this.spec, { v, w, p } = this, m = S.mass, dead = this.crashed > 0; if (dead) { this.crashed += dt; inp = DEAD; }
    const F = [0, -m * G, 0], T = [0, 0, 0]; // gravity: always on, whatever the bike is doing
    const apply = (r, f) => { F[0] += f[0]; F[1] += f[1]; F[2] += f[2]; const t = cross(r, f); T[0] += t[0]; T[1] += t[1]; T[2] += t[2]; };
    const vf = dot(v, this.fwd), vr = dot(v, this.right), vu = dot(v, this.up), speed = this.speed;

    // Rider inputs are not instantaneous.
    this.steer += clamp(inp.steer - this.steer, -5 * dt, 5 * dt);
    this.power += (inp.throttle - this.power) * Math.min(1, dt * 5);
    const trim = clamp(S.hover + inp.hoverTrim, S.hoverMin, S.hoverMax);
    this.hoverH += ((inp.flare ? 2.6 : trim) - this.hoverH) * Math.min(1, dt * (inp.flare ? 7 : 4));

    // --- Repulsor pads: four damped springs that can only push, and only near the ground.
    const bank = this.steer * S.bank * clamp(vf / 22, -0.3, 1);
    let load = 0, contact = 0, nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < 4; i++) {
      const r = this.toWorld(PADS[i]), x = p[0] + r[0], y = p[1] + r[1], z = p[2] + r[2];
      const n = this.normal(x, z), c = y - this.height(x, z), align = dot(this.up, n);
      let f = 0, gap = 9;
      if (align > 0.25 && !dead) {
        gap = Math.max(0, (c * n[1]) / align);
        const target = this.hoverH - Math.sign(PADS[i][0]) * Math.tan(bank) * 0.62;
        const pv = cross(w, r), closing = -((v[0] + pv[0]) * n[0] + (v[1] + pv[1]) * n[1] + (v[2] + pv[2]) * n[2]) / align;
        const comp = target - gap;
        const reach = clamp(1 - (gap - target) / 0.5, 0, 1); // the cushion thins out just above rest height
        f = (m * G) / 4 + (S.stiffness / 4) * comp + (S.damping / 4) * closing * reach;
        if (gap < 0.55) f += (0.55 - gap) * (0.55 - gap) * 160000;
        f = clamp(f, 0, (S.maxPadG * m * G) / 4) * reach;
      }
      this.padGap[i] = gap; this.padForce[i] = f;
      if (f > 0) { apply(r, [this.up[0] * f, this.up[1] * f, this.up[2] * f]); load += f; contact++; nx += n[0]; ny += n[1]; nz += n[2]; }
    }
    this.load = load;
    const held = clamp(load / (m * G), 0, 1);
    const onGround = contact >= 2 && load > 0.08 * m * G;

    // --- Propulsion
    const wantBoost = inp.boost && inp.throttle > 0.05;
    if (this.energy <= 0) this.spent = true; if (this.energy > 0.2 || !inp.boost) this.spent = false;
    this.boosting = wantBoost && !this.spent && this.energy > 0;
    this.energy = clamp(this.energy + dt * (this.boosting ? -S.drain : S.charge), 0, 1);
    let thrust = this.power * S.thrust + (this.boosting ? S.boost : 0);
    thrust *= S.airThrust + (1 - S.airThrust) * held;
    if (inp.brake > 0) {
      if (vf > 0.5) thrust -= inp.brake * m * (3 + 9 * held) * clamp(vf / 4, 0, 1);
      else if (onGround) thrust -= inp.brake * m * 5 * clamp((9 + vf) / 4, 0, 1);
    }
    for (let i = 0; i < 3; i++) F[i] += this.fwd[i] * thrust;

    // --- Air: quadratic drag, different for each face of the body. Broadside and belly drag also give real side force and lift.
    const D = S.drag, va = [v[0] - this.wind[0], v[1] - this.wind[1], v[2] - this.wind[2]], as = Math.hypot(...va), ar = dot(va, this.right), au = dot(va, this.up), af = dot(va, this.fwd);
    for (let i = 0; i < 3; i++) F[i] -= as * (D[0] * ar * this.right[i] + D[1] * au * this.up[i] + D[2] * af * this.fwd[i]);

    // --- Repulsor field against sand: sideways grip with a limit, slight rolling loss, station keeping at rest.
    if (load > 0 && !this.anchor) {
      const lat = clamp(-vr * m * 7, -S.grip * load, S.grip * load);
      let lon = -clamp(vf, -1, 1) * 0.022 * load;
      if (inp.throttle < 0.05 && !inp.brake) lon -= clamp(vf * m * 3, -0.55 * load, 0.55 * load) * clamp(1.6 - Math.abs(vf) / 3, 0.05, 1);
      for (let i = 0; i < 3; i++) F[i] += this.right[i] * lat + this.fwd[i] * lon;
    }
    // Parked: the pads hold the spot they stopped at, up to the grip sand can offer.
    if (onGround && inp.throttle < 0.05 && Math.abs(inp.steer) < 0.05 && speed < (this.anchor ? 2.5 : 0.8)) {
      const a = (this.anchor ||= [...p]), h = [0, 1, 2].map((i) => (a[i] - p[i]) * 24 - v[i] * 9), k = dot(h, this.up), t = h.map((c, i) => (c - this.up[i] * k) * m), l = Math.hypot(...t), c = Math.min(1, (0.75 * load) / (l || 1));
      for (let i = 0; i < 3; i++) F[i] += t[i] * c;
    } else this.anchor = null;

    // --- Attitude. Torque-limited, so rotation has inertia on the ground and in the air.
    const wb = [dot(w, this.right), dot(w, this.up), dot(w, this.back)], I = S.inertia, tb = [0, 0, 0];
    if (onGround) {
      const rate = Math.min(1.9, 27 / Math.max(6, Math.abs(vf))) * clamp(Math.abs(vf) / 5, 0.55, 1) * (vf < -1 ? -1 : 1);
      tb[1] += I[1] * clamp((-this.steer * rate - wb[1]) * 9, -16, 16) * held;
    }
    const free = 1 - held;
    if (free > 0.02 && !dead) {
      const u = [-inp.pitch * 1.9, -this.steer * 1.0, -inp.roll * 3.0 - this.steer * 0.5];
      const manual = Math.max(Math.abs(inp.pitch), Math.abs(inp.roll));
      let a = [0, 0, 0];
      if (speed > 6 && manual < 0.1) {
        // Gyros ease the bike onto its flight path, then onto the slope it is about to meet.
        let up = [0, 1, 0], f = unit([v[0], v[1] * 0.75, v[2]]);
        if (Math.hypot(v[0], v[2]) < 4) f = unit([this.fwd[0], 0, this.fwd[2]]);
        if (this.landing && this.landing.t < 1.4) {
          const n = this.landing.n, k = clamp((1.4 - this.landing.t) / 0.7, 0, 1);
          up = unit([n[0] * k, 1 - k + n[1] * k, n[2] * k]);
          const s = dot(this.landing.v, n), g = unit([this.landing.v[0] - n[0] * s, this.landing.v[1] - n[1] * s, this.landing.v[2] - n[2] * s]);
          f = unit([f[0] * (1 - k) + g[0] * k, f[1] * (1 - k) + g[1] * k, f[2] * (1 - k) + g[2] * k]);
        }
        const h = unit([this.fwd[0], 0, this.fwd[2]]);
        // Yaw follows the rider, pitch follows the path.
        const fl = Math.hypot(f[0], f[2]); f = unit([h[0] * fl * 0.7 + f[0] * 0.3, f[1], h[2] * fl * 0.7 + f[2] * 0.3]);
        const e1 = cross(this.fwd, f), e2 = cross(this.up, up);
        const e = [e1[0] + e2[0], e1[1] + e2[1], e1[2] + e2[2]];
        a = [clamp(dot(e, this.right) * 1.9, -1.5, 1.5), 0, clamp(dot(e, this.back) * 2.4, -2, 2)];
      }
      for (let i = 0; i < 3; i++) tb[i] += I[i] * clamp((u[i] + a[i] - wb[i]) * 5, -9, 9) * free;
    }
    for (let i = 0; i < 3; i++) T[i] += this.right[i] * tb[0] + this.up[i] * tb[1] + this.back[i] * tb[2];

    // --- Integrate (semi-implicit Euler, gyroscopic term included)
    for (let i = 0; i < 3; i++) v[i] += (F[i] / m) * dt;
    const L = [wb[0] * I[0], wb[1] * I[1], wb[2] * I[2]], gy = cross(wb, L);
    const al = [(dot(T, this.right) - gy[0]) / I[0], (dot(T, this.up) - gy[1]) / I[1], (dot(T, this.back) - gy[2]) / I[2]];
    for (let i = 0; i < 3; i++) w[i] += (this.right[i] * al[0] + this.up[i] * al[1] + this.back[i] * al[2]) * dt;
    const before = [...v];
    const hit = this.collide(dt); if (this.debris) { this.debris.wash(p[0], p[2], this.clearance, load, dt); this.debris.step(dt); }
    for (let i = 0; i < 3; i++) p[i] += v[i] * dt;
    const [qx, qy, qz, qw] = this.q, hx = w[0] * dt * 0.5, hy = w[1] * dt * 0.5, hz = w[2] * dt * 0.5;
    const nq = [qx + hx * qw + hy * qz - hz * qy, qy + hy * qw + hz * qx - hx * qz, qz + hz * qw + hx * qy - hy * qx, qw - hx * qx - hy * qy - hz * qz];
    const ql = 1 / Math.hypot(...nq); this.q = nq.map((c) => c * ql); this.updateAxes();

    // --- Bookkeeping: launches, landings, crashes
    this.clearance = p[1] - this.height(p[0], p[2]);
    const touching = onGround || hit > 0;
    if (!touching) {
      if (this.airTime === 0) this.jump = { x: p[0], y: p[1], z: p[2], speed, top: 0, rise: 0 };
      this.airTime += dt;
      this.jump.top = Math.max(this.jump.top, this.clearance); this.jump.rise = Math.max(this.jump.rise, p[1] - this.jump.y);
    } else if (this.airTime > 0) {
      const l = Math.hypot(nx, ny, nz), n = l ? [nx / l, ny / l, nz / l] : this.normal(p[0], p[2]);
      const into = Math.max(0, -dot(before, n)), j = this.jump;
      this.impact = { into, n, t: 0 };
      this.events.push({ type: 'land', into, airTime: this.airTime, top: j.top, rise: j.rise, distance: Math.hypot(p[0] - j.x, p[2] - j.z), speed, n, p: [...p] });
      this.airTime = 0;
    }
    if (hit > 1.5) this.events.push({ type: 'hit', into: hit, rock: this.hitRock, p: [...p] });
    if (!dead && this.shock > S.tough) { this.crashed = dt; this.events.push({ type: 'crash', into: this.shock, rock: this.shockRock, up: this.up[1], p: [...p], v: before, w: [...w] }); }
    this.grounded = touching;
    this.overturned = !dead && this.up[1] < 0.25 && speed < 6 && this.clearance < 2.5 ? this.overturned + dt : 0;
    if (this.overturned > 1.6) { const e = Math.atan2(this.fwd[0], -this.fwd[2]); this.place(p[0], p[2], e); this.events.push({ type: 'righted' }); }
  }

  /** Hull contact: sequential impulses with friction. Sand is dead and grabby, rock is hard. */
  collide(dt = 0) {
    const S = this.spec, { v, w, p } = this, I = S.inertia; let worst = 0; this.shock = 0; this.hitRock = 0;
    const resolve = (r, n, depth, rock) => {
      const wr = cross(w, r), u = [v[0] + wr[0], v[1] + wr[1], v[2] + wr[2]], vn = dot(u, n);
      const invMass = (d) => { const c = cross(r, d), a = dot(c, this.right), b = dot(c, this.up), e = dot(c, this.back); return 1 / S.mass + (a * a) / I[0] + (b * b) / I[1] + (e * e) / I[2]; };
      const push = (d, j) => {
        for (let i = 0; i < 3; i++) v[i] += (d[i] * j) / S.mass;
        const c = cross(r, d), a = (dot(c, this.right) * j) / I[0], b = (dot(c, this.up) * j) / I[1], e = (dot(c, this.back) * j) / I[2];
        for (let i = 0; i < 3; i++) w[i] += this.right[i] * a + this.up[i] * b + this.back[i] * e;
      };
      if (vn < 0) {
        const jn = (-(1 + (vn < -2 ? 0.06 + 0.2 * rock : 0)) * vn) / invMass(n); push(n, jn);
        let t = [u[0] - n[0] * vn, u[1] - n[1] * vn, u[2] - n[2] * vn]; const tl = Math.hypot(...t);
        if (tl > 0.01) { t = t.map((c) => -c / tl); push(t, Math.min(tl / invMass(t), jn * (0.32 + 0.2 * rock))); }
        if (-vn > worst) this.hitRock = rock; worst = Math.max(worst, -vn);
        // Sand gives; rock does not. Coming down on the rider's head or the nose is worse than on the belly.
        if (-vn > 9) this.shockRock = rock; this.shock = Math.max(this.shock, -vn * (0.36 + 0.64 * rock) * (dot(this.up, n) < 0.35 ? 1.25 : 1));
      }
      for (let i = 0; i < 3; i++) p[i] += n[i] * depth * 0.35;
      worst = Math.max(worst, 0.001);
    };
    for (const l of HULL) {
      const r = this.toWorld(l), x = p[0] + r[0], y = p[1] + r[1], z = p[2] + r[2], h = this.height(x, z);
      if (y >= h) continue;
      const n = this.normal(x, z); resolve(r, n, (h - y) * n[1], this.rockAt(x, z));
    }
    // Solid things. Each hull point is tested where it is and half a step ahead, so thin ribs cannot be skipped at speed.
    for (const b of this.solids(p[0], p[2])) {
      const R = (b.R ?? b.r) + 2.8; if ((p[0] - b.x) ** 2 + (p[1] - b.y) ** 2 + (p[2] - b.z) ** 2 > R * R) continue;
      for (const l of HULL) for (const f of [0, 0.5]) {
        const r = this.toWorld(l), c = contact(b, p[0] + r[0] + v[0] * dt * f, p[1] + r[1] + v[1] * dt * f, p[2] + r[2] + v[2] * dt * f);
        if (c) { resolve(r, c.n, f ? 0 : c.depth, 1); break; }
      }
    }
    if (this.debris) for (const b of this.debris.around(p[0], p[2])) this.bump(b);
    const s = Math.hypot(...w); if (s > 9) for (let i = 0; i < 3; i++) w[i] *= 9 / s;
    return worst;
  }

  /** Two-body collision with something loose: momentum is shared by mass. */
  bump(b) {
    const { p, v, w } = this, S = this.spec, I = S.inertia, reach = b.r + 3.6; if ((b.p[0] - p[0]) ** 2 + (b.p[1] - p[1]) ** 2 + (b.p[2] - p[2]) ** 2 > reach * reach) return;
    // Walk through the step just taken: at top speed the bike covers over a metre in it, enough to pass a barrel's face.
    const go = [v[0] - b.v[0], v[1] - b.v[1], v[2] - b.v[2]], n0 = Math.max(1, Math.ceil(Math.hypot(...go) * STEP / 0.2)); let best = null;
    for (let k0 = n0 - 1; k0 >= 0 && !best; k0--) for (const [a, c, rad] of RODS) {
      const back = (k0 / n0) * STEP, bx = b.p[0] - p[0] + go[0] * back, by = b.p[1] - p[1] + go[1] * back, bz = b.p[2] - p[2] + go[2] * back;
      const A = this.toWorld(a), C = this.toWorld(c), d = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], o = [bx - A[0], by - A[1], bz - A[2]], t = clamp(dot(o, d) / dot(d, d), 0, 1);
      const r = [A[0] + d[0] * t, A[1] + d[1] * t, A[2] + d[2] * t], g = [r[0] - bx, r[1] - by, r[2] - bz], l = Math.hypot(...g), depth = b.r + rad - l;
      if (depth > 0 && l > 1e-4 && (!best || depth > best.depth)) best = { n: g.map((k) => k / l), r, depth, rad };
    }
    if (!best) return; const { n, depth, rad } = best, r = best.r.map((k, i) => k - n[i] * rad), q = n.map((k) => k * b.r), D = this.debris;
    const wr = cross(w, r), br = cross(b.w, q), u = [0, 1, 2].map((i) => v[i] + wr[i] - b.v[i] - br[i]), vn = dot(u, n), share = b.im / (b.im + 1 / S.mass);
    if (vn < 0) {
      if (vn < -0.3) D.wake(b);
      const soft = (d) => { const c = cross(r, d), x = dot(c, this.right), y = dot(c, this.up), z = dot(c, this.back); return 1 / S.mass + (x * x) / I[0] + (y * y) / I[1] + (z * z) / I[2] + D.soft(b, q, d); };
      const push = (d, j) => { for (let i = 0; i < 3; i++) v[i] += (d[i] * j) / S.mass; const c = cross(r, d), x = (dot(c, this.right) * j) / I[0], y = (dot(c, this.up) * j) / I[1], z = (dot(c, this.back) * j) / I[2]; for (let i = 0; i < 3; i++) w[i] += this.right[i] * x + this.up[i] * y + this.back[i] * z; D.push(b, q, d, -j); };
      const jn = (-1.18 * vn) / soft(n); push(n, jn); const t = [0, 1, 2].map((i) => u[i] - n[i] * vn), tl = Math.hypot(...t); if (tl > 0.01) { const d = t.map((k) => -k / tl); push(d, Math.min(tl / soft(d), jn * 0.35)); }
      const felt = jn / S.mass; this.shock = Math.max(this.shock, felt); if (-vn > 1) this.events.push({ type: 'bump', kind: b.kind, size: b.size, into: -vn, felt, p: [...b.p] });
    }
    for (let i = 0; i < 3; i++) { p[i] += n[i] * depth * 0.3 * (1 - share); b.p[i] -= n[i] * depth * 0.3 * share; }
  }
}
const DEAD = idle();
