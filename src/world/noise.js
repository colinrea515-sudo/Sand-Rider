// 2D gradient noise with analytic derivatives. Coordinates are doubles, so the
// field stays exact millions of metres from the origin.
const G = new Float64Array(512);
for (let i = 0; i < 256; i++) { const a = (i / 256) * Math.PI * 2; G[i * 2] = Math.cos(a) * 1.55; G[i * 2 + 1] = Math.sin(a) * 1.55; }

export function hash2(ix, iz, seed) {
  let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iz, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** d.x / d.z hold the derivative of the last noise() call. */
export const d = { x: 0, z: 0 };

/** Roughly [-1, 1]. */
export function noise(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const a = (hash2(ix, iz, seed) & 255) * 2, b = (hash2(ix + 1, iz, seed) & 255) * 2;
  const c = (hash2(ix, iz + 1, seed) & 255) * 2, e = (hash2(ix + 1, iz + 1, seed) & 255) * 2;
  const va = G[a] * fx + G[a + 1] * fz, vb = G[b] * (fx - 1) + G[b + 1] * fz;
  const vc = G[c] * fx + G[c + 1] * (fz - 1), ve = G[e] * (fx - 1) + G[e + 1] * (fz - 1);
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const du = 30 * fx * fx * (fx - 1) * (fx - 1), dv = 30 * fz * fz * (fz - 1) * (fz - 1);
  const k1 = vb - va, k2 = vc - va, k3 = va - vb - vc + ve;
  d.x = G[a] + u * (G[b] - G[a]) + v * (G[c] - G[a]) + u * v * (G[a] - G[b] - G[c] + G[e]) + du * (k1 + v * k3);
  d.z = G[a + 1] + u * (G[b + 1] - G[a + 1]) + v * (G[c + 1] - G[a + 1]) + u * v * (G[a + 1] - G[b + 1] - G[c + 1] + G[e + 1]) + dv * (k2 + u * k3);
  return va + u * k1 + v * k2 + u * v * k3;
}

/** 1D value noise in [0,1], one independent track per (row, seed). */
export function track(x, row, seed) {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  const a = hash2(i, row, seed) / 4294967296, b = hash2(i + 1, row, seed) / 4294967296;
  return a + (b - a) * u;
}
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
