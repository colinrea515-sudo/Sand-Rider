import test from 'node:test';
import assert from 'node:assert/strict';
import { height, out, normal } from '../src/world/terrain.js';
import { noise, d } from '../src/world/noise.js';
import { buildChunk, allocate, N } from '../src/world/chunkBuilder.js';
import { select, sizeOf, keyOf, tileDistance, LEVELS } from '../src/world/quadtree.js';

test('noise derivatives match finite differences', () => {
  for (let i = 0; i < 300; i++) {
    const x = Math.random() * 90 - 45, z = Math.random() * 90 - 45, e = 1e-5;
    noise(x, z, 5); const dx = d.x, dz = d.z;
    assert.ok(Math.abs((noise(x + e, z, 5) - noise(x - e, z, 5)) / (2 * e) - dx) < 1e-4);
    assert.ok(Math.abs((noise(x, z + e, 5) - noise(x, z - e, 5)) / (2 * e) - dz) < 1e-4);
  }
});
test('ground is continuous: no cliffs in sand, at the origin or 5000 km away', () => {
  for (const o of [0, 5e6, -5e6]) {
    let worst = 0, steep = 0, total = 0;
    for (let l = 0; l < 30; l++) {
      const a = Math.random() * 6.28, x0 = o + Math.random() * 40000, z0 = -o + Math.random() * 40000; let prev = null;
      for (let i = 0; i < 1500; i++) { const y = height(x0 + Math.cos(a) * i * 0.5, z0 + Math.sin(a) * i * 0.5); if (prev !== null && out.rock === 0) { const g = Math.abs(y - prev) / 0.5; worst = Math.max(worst, g); total++; if (g > 0.85) steep++; } prev = y; }
    }
    assert.ok(worst < 1.35, `steepest sand at ${o}: ${worst}`); assert.ok(steep / total < 0.001, `steeper than 40 deg: ${steep / total}`);
  }
});
test('dunes: real relief, slopes near the angle of repose, and variety', () => {
  const slopes = [], hs = []; const n = [0, 0, 0];
  for (let i = 0; i < 20000; i++) { const x = Math.random() * 60000, z = Math.random() * 60000; hs.push(height(x, z)); if (out.rock === 0) { normal(x, z, n); slopes.push(Math.acos(n[1]) * 57.3); } }
  slopes.sort((a, b) => a - b); hs.sort((a, b) => a - b);
  const p = (q) => slopes[Math.floor(q * slopes.length)];
  assert.ok(p(0.99) > 26 && p(0.99) < 35, `p99 slope ${p(0.99)}`); assert.ok(p(0.5) > 4 && p(0.5) < 14);
  assert.ok(hs.at(-1) - hs[0] > 300, 'mountains and basins');
});
test('neighbouring tiles share identical edges, and a tile fully morphed equals its parent', () => {
  for (const [x, z] of [[0, 0], [-64 * 9, 64 * 5], [64 * 70001, -64 * 40003]]) {
    const a = buildChunk(x, z, 1).buf, b = buildChunk(x + 64, z, 1).buf, S = N + 1;
    for (let j = 0; j <= N; j++) for (let c = 0; c < 2; c++) assert.equal(a.h[(j * S + N) * 2 + c], b.h[(j * S) * 2 + c]);
    for (let j = 0; j <= N; j++) for (let c = 0; c < 4; c++) assert.equal(a.n[(j * S + N) * 4 + c], b.n[(j * S) * 4 + c]);
    const px = Math.floor(x / 128) * 128, pz = Math.floor(z / 128) * 128, p = buildChunk(px, pz, 2).buf, oi = (x - px) / 2, oj = (z - pz) / 2;
    for (let j = 0; j <= N; j += 2) for (let i = 0; i <= N; i += 2) assert.equal(a.h[(j * S + i) * 2 + 1], p.h[((j / 2 + oj) * S + i / 2 + oi) * 2]);
  }
});
test('LOD selection covers the view exactly once, with no neighbour gap over one level', () => {
  for (const [px, pz] of [[0, 0], [12345.6, -98765.4], [3e6, 3e6]]) {
    const drawn = []; select(px, pz, 1.9, 13000, () => true, () => {}, (k, l, x, z) => drawn.push([l, x, z]));
    const at = (x, z) => drawn.filter(([l, i, j]) => { const s = sizeOf(l); return x >= i * s && x < (i + 1) * s && z >= j * s && z < (j + 1) * s; });
    for (let i = 0; i < 600; i++) { const a = Math.random() * 6.28, r = Math.random() * 12900; assert.equal(at(px + Math.cos(a) * r, pz + Math.sin(a) * r).length, 1); }
    for (const [l, i, j] of drawn) { const s = sizeOf(l); for (const [x, z] of [[(i + 1) * s + 1, (j + .5) * s], [i * s - 1, (j + .5) * s], [(i + .5) * s, (j + 1) * s + 1]]) { const o = at(x, z)[0]; if (o) assert.ok(Math.abs(o[0] - l) <= 1); } }
    assert.ok(drawn.length < 460, `${drawn.length} tiles`);
  }
});
test('no holes while tiles are still loading', () => {
  const ready = new Set(), top = LEVELS - 1; const has = (k) => ready.has(k);
  for (let pass = 0; pass < 40; pass++) {
    const wants = [], drawn = []; select(500, 500, 1.9, 9000, has, (l, x, z, k) => wants.push(k), (k, l, x, z) => { assert.ok(l === top || has(k)); drawn.push([l, x, z]); });
    if (pass > 0) { const s = drawn.filter(([l, i, j]) => tileDistance(500, 500, sizeOf(l), i, j) === 0); assert.equal(s.length, 1); }
    for (const k of wants.sort(() => Math.random() - .5).slice(0, pass ? 25 : 99)) ready.add(k);
  }
});
test('tile build time', () => {
  const b = allocate(); buildChunk(0, 0, 1, b); const t = performance.now(); for (let i = 0; i < 12; i++) buildChunk(64 * i, 6400, 1, b);
  const ms = (performance.now() - t) / 12; console.log(`  tile build: ${ms.toFixed(1)} ms`); assert.ok(ms < 90);
});
