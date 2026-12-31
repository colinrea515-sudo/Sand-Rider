import test from 'node:test'; import assert from 'node:assert/strict';
import { placeIn, placesNear, placeSolids, KINDS, CELL, lay, caveAxis, caveDepth } from '../src/world/places.js'; import { height, out, regionAt } from '../src/world/terrain.js'; import { contact, box, rod, place } from '../src/physics/shapes.js'; import { Speeder, STEP, idle } from '../src/physics/speeder.js';
const world = []; for (let j = -14; j < 14; j++) for (let i = -14; i < 14; i++) { const p = placeIn(i, j); if (p) world.push(p); }
test('regions: every kind exists, dunes dominate, salt is flat', () => {
  const n = {}, hs = []; for (let i = 0; i < 9000; i++) { const x = Math.random() * 160000 - 80000, z = Math.random() * 160000 - 80000, r = regionAt(x, z); n[r] = (n[r] || 0) + 1; if (r === 'salt') { height(x, z); if (out.salt > .98) hs.push(Math.abs(height(x + 5, z) - height(x - 5, z)) / 10); } }
  console.log('  regions %', Object.entries(n).map(([k, v]) => `${k} ${(v / 90).toFixed(0)}`).join(', ')); for (const k of ['dunes', 'salt', 'canyon', 'forest', 'mount']) assert.ok(n[k] > 60, k); assert.ok(n.dunes > 4000);
  hs.sort((a, b) => a - b); assert.ok(hs[Math.floor(hs.length * .95)] < .08, `salt slope ${hs[Math.floor(hs.length * .95)]}`); assert.equal(regionAt(12881, -3829), 'dunes');
});
test('places: spread out, varied, on fairly level ground, stable', () => {
  const k = Object.fromEntries(KINDS.map((t) => [t, world.filter((p) => p.kind === t).length])); console.log('  places', JSON.stringify(k), 'of', 28 * 28, 'cells; nearest to start', placesNear(12881, -3829, 6000).slice(0, 3).map(({ p, d }) => `${p.name} ${d.toFixed(0)} m`).join('; '));
  assert.ok(world.length > 300); for (const t of KINDS) assert.ok(k[t] > 20, t); for (const p of world) assert.ok(Math.abs(height(p.x, p.z) - p.y) < 2.6); for (let i = 0; i < 60; i++) { const p = placeIn(i, 5); assert.equal(p, placeIn(i, 5)); }
  let far = 0; for (let i = 0; i < 200; i++) far = Math.max(far, placesNear(Math.random() * 60000 - 30000, Math.random() * 60000 - 30000, 9000)[0].d); assert.ok(far < 7500, `${far}`);
});
test('shapes: inside, outside and the way out', () => {
  const b = box(0, 0, 0, 4, 2, 6, .7, .2); assert.ok(contact(b, 0, .9, 0).n[1] > .9); assert.equal(contact(b, 0, 2, 0), null); const r = rod([0, 0, 0], [10, 0, 0], 1); assert.ok(Math.abs(contact(r, 5, .5, 0).depth - .5) < 1e-9); assert.equal(contact(r, 12, 0, 0), null);
  const w = place(b, 100, 5, -50, 1.1); let hit = 0; for (let i = 0; i < 500; i++) { const p = [Math.random() * 6 - 3, Math.random() * 4 - 2, Math.random() * 8 - 4], c = Math.cos(1.1), s = Math.sin(1.1), a = contact(b, ...p), q = contact(w, 100 + p[0] * c + p[2] * s, 5 + p[1], -50 - p[0] * s + p[2] * c); assert.equal(!!a, !!q); if (a) hit++; } assert.ok(hit > 50);
});
const flat = (solids) => ({ height: () => 0, normal: () => [0, 1, 0], rockAt: () => 0, solids: () => solids });
const ride = (p, lx, lz, dir, v, secs, steer) => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw), W = (x, z) => [p.x + x * c + z * s, p.z - x * s + z * c], [x, z] = W(lx, lz), [dx, dz] = [dir * s, dir * c]; const b = new Speeder({ height: () => p.y, normal: () => [0, 1, 0], rockAt: () => 0, solids: () => p.solids }); b.place(x, z, Math.atan2(dx, -dz), v); let hit = 0; for (let i = 0; i < secs / STEP; i++) { const X = b.p[0] - p.x, Z = b.p[2] - p.z, l = [X * c - Z * s, X * s + Z * c]; b.step(STEP, { ...idle(), throttle: .3, steer: steer ? steer(l, b) : 0 }); for (const e of b.events) if (e.type === 'hit') hit = Math.max(hit, e.into); b.events.length = 0; } const X = b.p[0] - p.x, Z = b.p[2] - p.z; return { hit, l: [X * c - Z * s, X * s + Z * c], b }; };
const one = (k) => world.find((p) => p.kind === k);
test('you can ride through the ribs, the gate, the arch and the cave', () => {
  assert.equal(ride(one('wreck'), -24, -6.0 + 3, 0, 0, .1).hit, 0);
  const g = ride(one('ruin'), 0, 20, -1, 30, 4); assert.ok(g.hit < 1 && g.l[1] < -75, `gate ${g.hit} ${g.l}`); const a = ride(one('arch'), 0, 30, -1, 30, 2.5); assert.ok(a.hit < 1 && a.l[1] < -25, `arch ${a.hit}`);
  const cv = ride(one('cave'), caveAxis(1), 50, -1, 14, 9, ([x, z], b) => { // steer for a point on the centre line ahead
    const p = one('cave'), c = Math.cos(p.yaw), s = Math.sin(p.yaw), t = Math.max(-1, Math.min(1, (z - 13) / lay.cave.half)), dx = caveAxis(t) - x, X = dx * c - 13 * s, Z = -dx * s - 13 * c; return Math.max(-1, Math.min(1, (X * b.right[0] + Z * b.right[2]) * .18)); }); assert.ok(cv.l[1] < -45 && cv.hit < 6, `cave ${cv.hit} ${cv.l}`);
  assert.equal(caveDepth(one('cave'), one('cave').x, one('cave').z), 1);
});
test('but not through the walls, even flat out', () => {
  for (const [k, x, z, d] of [['ruin', 10.5, -20, -1], ['cave', 14.5 + caveAxis(1), 62, -1]]) { const r = ride(one(k), x, z, d, 130, 1.2); assert.ok(r.hit > 25, `${k} hit ${r.hit}`); }
});
test('wind pushes: a parked-in-air bike drifts downwind, a headwind costs speed', () => {
  const s = new Speeder({ height: () => -1e5, normal: () => [0, 1, 0], rockAt: () => 0 }); s.wind = [12, 0, 16]; for (let i = 0; i < 480; i++) s.step(STEP, idle()); assert.ok(s.v[0] > .5 && s.v[2] > .5);
  const top = (w) => { const b = new Speeder(flat([])); b.wind = [0, 0, w]; b.place(0, 0, 0, 80); for (let i = 0; i < 2400; i++) b.step(STEP, { ...idle(), throttle: 1 }); return b.speed; }; assert.ok(top(22) < top(0) - 14 && top(-22) > top(0) + 14);
});
