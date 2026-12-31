import test from 'node:test';
import assert from 'node:assert/strict';
import { Speeder, G, STEP, idle, SPEC } from '../src/physics/speeder.js';
const flat = (y = 0) => ({ height: () => y, normal: () => [0, 1, 0], rockAt: () => 0 });
const run = (s, t, inp, each) => { for (let i = 0; i < t / STEP; i++) { if (i % 2 === 0) s.predictLanding(); s.step(STEP, inp); each?.(s, i * STEP); } };
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m}: got ${a}, expected ${b} +- ${e}`);

test('free fall: with no air it accelerates at exactly g', () => {
  const s = new Speeder({ ...flat(-1e5), spec: { drag: [0, 0, 0] } }); s.p[1] = 0; run(s, 3, idle());
  near(s.v[1], -G * 3, 1e-6, 'speed after 3 s'); near(s.p[1], -0.5 * G * 9, 0.15, 'drop after 3 s');
});
test('a vacuum jump is a parabola: range = 2 vx vy / g', () => {
  const s = new Speeder({ ...flat(-1e5), spec: { drag: [0, 0, 0] } }); s.p = [0, 0, 0]; s.v = [0, 25, -60]; let r = 0;
  for (let i = 0; i < 2000 && (s.p[1] > 0 || i < 9); i++) { s.step(STEP, idle()); r = -s.p[2]; }
  near(r, (2 * 60 * 25) / G, 1.5, 'range');
});
test('air resistance shortens flight and limits falling speed', () => {
  const s = new Speeder(flat(-1e5)); s.p = [0, 0, 0]; s.v = [0, 25, -60]; run(s, 5, idle());
  assert.ok(-s.v[2] < 57 && -s.v[2] > 35, `forward speed after 5 s ${-s.v[2]}`); run(s, 60, idle());
  const vt = -s.v[1]; assert.ok(vt > 45 && vt < 110, `terminal ${vt}`);
});
test('hover settles at the set height, adjusts, and is not glued down', () => {
  const s = new Speeder(flat()); s.place(0, 0); s.p[1] = 2.2; run(s, 4, idle());
  near(s.padGap[0], SPEC.hover, 0.03, 'hover gap'); near(s.load, SPEC.mass * G, 30, 'pads carry the weight');
  run(s, 3, { ...idle(), hoverTrim: 0.8 }); near(s.padGap[0], SPEC.hover + 0.8, 0.04, 'raised gap');
  s.v[1] = 9; run(s, 0.6, idle()); assert.equal(s.load, 0, 'no force once clear of the ground'); assert.ok(!s.grounded);
});
test('parked on a 15 degree slope it stays put, on 40 degrees it slides', () => {
  const slope = (deg) => { const t = Math.tan(deg / 57.2958), c = Math.cos(deg / 57.2958), k = Math.sin(deg / 57.2958); const s = new Speeder({ height: (x, z) => z * t, normal: () => [0, c, -k], rockAt: () => 0 }); s.place(0, 0, 1); run(s, 20, idle()); return Math.hypot(s.p[0], s.p[2]); };
  assert.ok(slope(15) < 1.6, `drift ${slope(15)}`); assert.ok(slope(40) > 15, `slid ${slope(40)}`);
});
test('drives: acceleration, top speed, boost, braking', () => {
  const s = new Speeder(flat()); s.place(0, 0); let t100 = 0;
  run(s, 30, { ...idle(), throttle: 1 }, (s, t) => { if (!t100 && s.speed > 27.8) t100 = t; });
  const top = s.speed; assert.ok(top > 85 && top < 97, `top ${top}`); assert.ok(t100 > 2 && t100 < 4.5, `0-100 km/h ${t100}`);
  run(s, 7, { ...idle(), throttle: 1, boost: true }); assert.ok(s.speed > top + 25, `boost ${s.speed}`);
  let t = 0; while (s.speed > 2 && t < 30) { s.step(STEP, { ...idle(), brake: 1 }); t += STEP; } assert.ok(t > 4 && t < 12, `stop ${t}`);
  console.log(`  0-100 km/h ${t100.toFixed(1)} s, top ${(top * 3.6).toFixed(0)} km/h, full stop from boost ${t.toFixed(1)} s`);
});
test('turning banks into the corner and is slower to turn at speed', () => {
  const turn = (v) => { const s = new Speeder(flat()); s.place(0, 0, 0, v); const h0 = Math.atan2(s.v[0], -s.v[2]); run(s, 1.5, { ...idle(), throttle: v / 92, steer: 1 }); return { yaw: Math.atan2(s.v[0], -s.v[2]) - h0, lean: s.right[1], s }; };
  const slow = turn(18), fast = turn(85);
  assert.ok(slow.yaw > fast.yaw * 1.8, `${slow.yaw} vs ${fast.yaw}`); assert.ok(fast.yaw > 0.15, `${fast.yaw}`); assert.ok(fast.lean < -0.35, `lean ${fast.lean}`);
});
const ramp = (deg, len) => { const m = Math.tan(deg / 57.2958), top = m * len; return { height: (x, z) => (-z < 0 ? 0 : -z < len ? -z * m : 0), normal: (x, z) => (-z > 0 && -z < len ? [0, Math.cos(deg / 57.2958), Math.sin(deg / 57.2958)] : [0, 1, 0]), rockAt: () => 0, top }; };
const jump = (deg, v) => { const s = new Speeder(ramp(deg, 120)); s.place(0, -20, 0, v); let e; for (let i = 0; i < 4000 && !e; i++) { if (i % 2 === 0) s.predictLanding(); s.step(STEP, { ...idle(), throttle: 0.6 }); e = s.events.find((e) => e.type === 'land' && e.airTime > 0.8); } return e; };
test('jumps scale with speed and ramp angle', () => {
  const a = jump(20, 40), b = jump(20, 80), c = jump(30, 80);
  console.log('  jumps (rise m / distance m / air s):', [a, b, c].map((e) => `${e.rise.toFixed(0)}/${e.distance.toFixed(0)}/${e.airTime.toFixed(1)}`).join('  '));
  assert.ok(b.rise > a.rise * 2.2 && c.rise > b.rise * 1.4); assert.ok(c.rise > 45);
});
test('landing: hard flat impacts cost speed, matched slopes do not', () => {
  const drop = (n) => { const h = (x, z) => -(n[0] * x + n[2] * z) / n[1]; const s = new Speeder({ height: h, normal: () => n, rockAt: () => 0 }); s.p = [0, 8, 0]; s.v = [0, -25, -45]; s.updateAxes(); const v0 = s.speed; run(s, 4, idle()); return { keep: s.speed / v0, e: s.events.find((e) => e.type === 'land'), s }; };
  const f = drop([0, 1, 0]), a = 0.5, d = drop([0, Math.cos(a), -Math.sin(a)]);
  assert.ok(f.e.into > d.e.into * 2, `${f.e.into} vs ${d.e.into}`); assert.ok(d.keep > f.keep + 0.1, `kept ${d.keep} vs ${f.keep}`); assert.ok(f.s.up[1] > 0.8);
});
test('boulders are solid: a fast hit stops the bike dead or throws it, never lets it through', () => {
  const ball = { x: 0, y: 0.6, z: -60, r: 1.6 };
  for (const [off, v] of [[0, 25], [0, 90], [0.7, 60], [1.2, 134]]) {
    const s = new Speeder({ ...flat(), solids: () => [ball] }); s.place(off, 0, 0, v); let inside = 0, hit = 0;
    run(s, 4, idle(), (s) => { inside = Math.max(inside, ball.r - Math.hypot(s.p[0] - ball.x, s.p[1] - ball.y, s.p[2] - ball.z)); for (const e of s.events) if (e.type === 'hit') hit = Math.max(hit, e.into); s.events.length = 0; });
    assert.ok(hit > v * 0.2, `hit ${hit} at ${v}`); assert.ok(inside < 0.6, `centre got ${inside} m inside at ${v} m/s`); assert.ok(s.speed < v * 0.9 && Number.isFinite(s.speed));
  }
});
test('the rider can flip and roll in the air', () => {
  const s = new Speeder(flat(-1e5)); s.v = [0, 30, -60]; let min = 1; run(s, 4, { ...idle(), pitch: 1 }, (s) => (min = Math.min(min, s.up[1]))); assert.ok(min < -0.9);
  const r = new Speeder(flat(-1e5)); r.v = [0, 30, -60]; min = 1; run(r, 3, { ...idle(), roll: 1 }, (s) => (min = Math.min(min, s.up[1]))); assert.ok(min < -0.9);
});
test('real terrain: 3 minutes flat out from 6 places stays finite, above ground, and gets big air', () => {
  let best = { rise: 0 }, count = 0, air = 0, total = 0, worst = 0, sp = 0;
  for (let k = 0; k < 6; k++) {
    const s = new Speeder(); s.place(k * 5311, 9000 - k * 2777, k);
    const inp = idle();
    for (let i = 0; i < 30 / STEP; i++) {
      if (i % 2 === 0) s.predictLanding();
      const t = i * STEP; inp.throttle = 1; inp.boost = s.energy > 0.4 || (inp.boost && s.energy > 0.02); inp.steer = Math.sin(t * 0.35 + k) * 0.25;
      s.step(STEP, inp); total++; sp += s.speed; if (s.airTime > 0.3) air++;
      worst = Math.min(worst, s.clearance); assert.ok(Number.isFinite(s.p[0] + s.p[1] + s.q[0] + s.w[0]));
      for (const e of s.events) if (e.type === 'land' && e.airTime > 1) { count++; if (e.rise > best.rise) best = e; } s.events.length = 0;
    }
  }
  console.log(`  ${count} jumps over 1 s, ${((100 * air) / total).toFixed(0)}% airborne, mean ${((sp / total) * 3.6).toFixed(0)} km/h, best: rise ${best.rise.toFixed(0)} m, ${best.top?.toFixed(0)} m above ground, ${best.distance?.toFixed(0)} m long, ${best.airTime?.toFixed(1)} s; deepest ${worst.toFixed(2)} m`);
  assert.ok(count > 10 && best.top > 30); assert.ok(worst > -1.5);
});
