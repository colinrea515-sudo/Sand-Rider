// Builds one square terrain tile. Runs in workers (and in tests).
import { height, out } from './terrain.js';

export const N = 64;            // cells per side
export const LEAF = 64;         // metres, size of a level-0 tile
export const VERTS = (N + 1) * (N + 1) + 4 * (N + 1);
const B = 2, W = N + 1 + 2 * B; // border for normals
const M = N / 2, CB = 1, CW = M + 1 + 2 * CB;
const H = new Float64Array(W * W), HC = new Float64Array(CW * CW);
const RK = new Float32Array(W * W), LE = new Float32Array(W * W), SA = new Float32Array(W * W);
const FAR = 1300, NEAR = 32;    // horizon search: metres, and near samples

/** Shared (i, j, skirt) grid and index buffer. */
export function gridTemplate() {
  const g = new Float32Array(VERTS * 3); let k = 0;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { g[k++] = i; g[k++] = j; g[k++] = 0; }
  const edge = [];
  for (let e = 0; e < 4; e++) for (let i = 0; i <= N; i++) {
    const a = e === 0 ? [i, 0] : e === 1 ? [N, i] : e === 2 ? [N - i, N] : [0, N - i];
    g[k++] = a[0]; g[k++] = a[1]; g[k++] = 1; edge.push(a[1] * (N + 1) + a[0]);
  }
  const idx = new Uint16Array(N * N * 6 + 4 * N * 6); k = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
    // Alternate diagonals so the coarse triangulation is a subset of the fine one.
    if ((i + j) & 1) { idx.set([a, c, b, b, c, d], k); } else { idx.set([a, c, d, a, d, b], k); }
    k += 6;
  }
  const s0 = (N + 1) * (N + 1);
  for (let e = 0; e < 4; e++) for (let i = 0; i < N; i++) {
    const p = e * (N + 1) + i, a = edge[p], b = edge[p + 1], c = s0 + p, d = c + 1;
    idx.set([a, b, c, b, d, c], k); k += 6;
  }
  return { grid: g, index: idx, edge };
}
const EDGE = gridTemplate().edge;

export function allocate() {
  return { h: new Float32Array(VERTS * 2), n: new Int16Array(VERTS * 4), s: new Uint16Array(VERTS * 2), m: new Uint8Array(VERTS * 4) };
}

/** x0,z0: world position of the corner. cell: metres between vertices. Heights are relative to y=0. */
export function buildChunk(x0, z0, cell, buf = allocate()) {
  const { h, n, s, m } = buf;
  let lo = 1e9, hi = -1e9;
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i, y = height(x0 + (i - B) * cell, z0 + (j - B) * cell, cell);
    H[k] = y; RK[k] = out.rock; LE[k] = out.lee; SA[k] = out.salt;
    if (y < lo) lo = y; if (y > hi) hi = y;
  }
  const c2 = cell * 2;
  for (let j = 0; j < CW; j++) for (let i = 0; i < CW; i++) HC[j * CW + i] = height(x0 + (i - CB) * c2, z0 + (j - CB) * c2, c2);

  const q = (v) => Math.max(-32767, Math.min(32767, Math.round(v * 32767)));
  // Parent-level values at even vertices.
  const cn = new Float32Array((M + 1) * (M + 1) * 2);
  for (let j = 0; j <= M; j++) for (let i = 0; i <= M; i++) {
    const k = (j + CB) * CW + i + CB, gx = (HC[k + 1] - HC[k - 1]) / (2 * c2), gz = (HC[k + CW] - HC[k - CW]) / (2 * c2), l = 1 / Math.sqrt(gx * gx + gz * gz + 1);
    cn[(j * (M + 1) + i) * 2] = -gx * l; cn[(j * (M + 1) + i) * 2 + 1] = -gz * l;
  }
  const hor = horizons(x0, z0, cell);
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const v = j * (N + 1) + i, k = (j + B) * W + i + B;
    const gx = (H[k + 1] - H[k - 1]) / c2, gz = (H[k + W] - H[k - W]) / c2, l = 1 / Math.sqrt(gx * gx + gz * gz + 1);
    // Odd vertices morph onto the parent's edge or diagonal: the average of two parent vertices.
    const i0 = i >> 1, j0 = j >> 1, oi = i & 1, oj = j & 1;
    let ax = i0, az = j0, bx = i0 + oi, bz = j0 + oj;
    if (oi && oj && ((i0 + j0) & 1)) { ax = i0 + 1; bx = i0; }
    const ca = az * (M + 1) + ax, cb = bz * (M + 1) + bx;
    h[v * 2] = H[k];
    h[v * 2 + 1] = 0.5 * (HC[(az + CB) * CW + ax + CB] + HC[(bz + CB) * CW + bx + CB]);
    n[v * 4] = q(-gx * l); n[v * 4 + 1] = q(-gz * l);
    n[v * 4 + 2] = q(0.5 * (cn[ca * 2] + cn[cb * 2])); n[v * 4 + 3] = q(0.5 * (cn[ca * 2 + 1] + cn[cb * 2 + 1]));
    const i1 = i0 + oi, j1 = j0 + oj, S = M + 1;
    for (let e = 0; e < 2; e++) s[v * 2 + e] = 0.25 * (hor[e][j0 * S + i0] + hor[e][j0 * S + i1] + hor[e][j1 * S + i0] + hor[e][j1 * S + i1]) / (Math.PI / 2) * 65535;
    // Curvature: positive on crests, negative in hollows.
    const cv = (4 * H[k] - H[k - 1] - H[k + 1] - H[k - W] - H[k + W]) / cell;
    m[v * 4] = RK[k] * 255; m[v * 4 + 1] = LE[k] * 255; m[v * 4 + 2] = Math.max(0, Math.min(255, 128 + cv * 220)); m[v * 4 + 3] = SA[k] * 255;
  }
  const s0 = (N + 1) * (N + 1);
  for (let e = 0; e < EDGE.length; e++) {
    const a = EDGE[e], b = s0 + e;
    h[b * 2] = h[a * 2]; h[b * 2 + 1] = h[a * 2 + 1];
    for (let c = 0; c < 4; c++) { n[b * 4 + c] = n[a * 4 + c]; m[b * 4 + c] = m[a * 4 + c]; }
    s[b * 2] = s[a * 2]; s[b * 2 + 1] = s[a * 2 + 1];
  }
  return { buf, lo, hi };
}

/** Elevation angle of the skyline toward +x and -x. The sun travels in the x-y plane,
 *  so these two angles give soft terrain shadows at any distance and any time of day. */
function horizons(x0, z0, cell) {
  const S = M + 1, st = cell * 2, far = Math.max(st, 16);
  const up = new Float32Array(S * S), dn = new Float32Array(S * S);
  const xs = [];
  const a = x0 - NEAR * st, b = x0 + (M + NEAR) * st;
  for (let x = Math.floor((x0 - FAR) / far) * far; x < a; x += far) xs.push(x);
  const first = xs.length + NEAR;
  for (let i = -NEAR; i <= M + NEAR; i++) xs.push(x0 + i * st);
  for (let x = Math.floor(b / far + 1) * far; x < x0 + M * st + FAR; x += far) xs.push(x);
  const ys = new Float64Array(xs.length);
  for (let j = 0; j < S; j++) {
    const z = z0 + j * st;
    for (let i = 0; i < xs.length; i++) ys[i] = height(xs[i], z, i >= first - NEAR && i <= first + M + NEAR ? st : far);
    for (let i = 0; i < S; i++) {
      const p = first + i, x = xs[p], y = ys[p] + 0.05; let r = 0, l = 0;
      for (let k = p + 1; k < xs.length; k++) { const t = (ys[k] - y) / (xs[k] - x); if (t > r) r = t; }
      for (let k = p - 1; k >= 0; k--) { const t = (ys[k] - y) / (x - xs[k]); if (t > l) l = t; }
      up[j * S + i] = Math.atan(r); dn[j * S + i] = Math.atan(l);
    }
  }
  return [up, dn];
}
