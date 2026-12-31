import test from 'node:test'; import assert from 'node:assert/strict';
import { boulders, litter, solidIndex, BIG, SMALL, SOLID, skyline } from '../src/world/scatter.js'; import { height, out } from '../src/world/terrain.js';
const all = (f, n, o = 0) => { const l = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) l.push(...f(o + i, o + j)); return l; };
test('cells are deterministic, near and far', () => { for (const o of [0, -900, 60000]) assert.deepEqual(all(boulders, 12, o), all(boulders, 12, o)); assert.deepEqual(litter(5, 9), litter(5, 9)); });
test('things sit on the ground, and dune crests stay clear', () => {
  const b = all(boulders, 160, -80), l = all(litter, 170, 100); assert.ok(b.length > 200, `${b.length}`); assert.ok(l.length > 1500, `${l.length}`);
  for (const o of [...b.slice(0, 600), ...l.slice(0, 2000)]) assert.ok(Math.abs(o.y - height(o.x, o.z)) <= o.size * 0.33);
  let crest = 0; for (const o of b) { height(o.x, o.z); if (out.mount < 0.001 && out.low < 0.05) crest++; } assert.ok(crest / b.length < 0.03, `on open crests: ${crest}/${b.length}`);
  let plantsOnRock = 0; for (const o of l) if (o.kind > 1) { height(o.x, o.z); if (out.rock > 0.35 || out.lee > 0.2) plantsOnRock++; } assert.equal(plantsOnRock, 0);
  const k = [0, 0, 0, 0, 0]; for (const o of [...b, ...l]) k[o.kind]++; console.log('  boulder/stone/grass/thorn/comb', k.join('/')); assert.ok(k.every((n) => n > 5));
});
test('every solid boulder drawn is also in the collision index', () => { const at = solidIndex(); let n = 0; for (const o of all(boulders, 60, -30)) if (o.size >= SOLID) { n++; assert.ok(at(o.x + 3, o.z - 3).some((s) => s.x === o.x && s.z === o.z)); } assert.ok(n > 10); });
test('cost of a cell', () => { let t = performance.now(); all(litter, 40, 300); const a = (performance.now() - t) / 1600; t = performance.now(); for (let i = 0; i < 500; i++) skyline(i * 40, 0, 0); console.log(`  litter ${a.toFixed(3)} ms/cell, skyline ${((performance.now() - t) / 500).toFixed(3)} ms`); assert.ok(a < 1.5); });
