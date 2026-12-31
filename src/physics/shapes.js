// Collision shapes, in world space. x,y,z,R bound each one.
//   ball {r}   rod {a, b, r}   box {h: half sizes, X, Y, Z: unit axes}
export const ball = (x, y, z, r) => ({ x, y, z, r, R: r });
export const rod = (a, b, r) => ({ a, b, r, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2, R: Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2 + r });
/** yaw about y, then lean about the local z axis. */
export function box(x, y, z, w, h, d, yaw = 0, lean = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw), cl = Math.cos(lean), sl = Math.sin(lean);
  return { x, y, z, h: [w / 2, h / 2, d / 2], X: [c * cl, sl, -s * cl], Y: [-c * sl, cl, s * sl], Z: [s, 0, c], R: Math.hypot(w, h, d) / 2, dims: [w, h, d, yaw, lean] };
}
/** Moves a shape from a place's own frame into the world. */
export function place(sh, X, Y, Z, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw), P = (p) => [X + p[0] * c + p[2] * s, Y + p[1], Z - p[0] * s + p[2] * c];
  if (sh.h) return box(...P([sh.x, sh.y, sh.z]), sh.dims[0], sh.dims[1], sh.dims[2], sh.dims[3] + yaw, sh.dims[4]);
  if (sh.a) return rod(P(sh.a), P(sh.b), sh.r); return ball(...P([sh.x, sh.y, sh.z]), sh.r);
}
/** Is the point inside? Returns the way out: {n, depth}. */
export function contact(s, x, y, z) {
  if (s.h) {
    const d = [x - s.x, y - s.y, z - s.z], A = [s.X, s.Y, s.Z]; let best = 1e9, n = null;
    for (let i = 0; i < 3; i++) { const a = A[i], k = d[0] * a[0] + d[1] * a[1] + d[2] * a[2], o = s.h[i] - Math.abs(k); if (o <= 0) return null; if (o < best) { best = o; const g = k < 0 ? -1 : 1; n = [a[0] * g, a[1] * g, a[2] * g]; } }
    return { n, depth: best };
  }
  let cx = s.x, cy = s.y, cz = s.z;
  if (s.a) { const { a, b } = s, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], t = Math.max(0, Math.min(1, ((x - a[0]) * ux + (y - a[1]) * uy + (z - a[2]) * uz) / (ux * ux + uy * uy + uz * uz || 1))); cx = a[0] + ux * t; cy = a[1] + uy * t; cz = a[2] + uz * t; }
  const dx = x - cx, dy = y - cy, dz = z - cz, l = Math.hypot(dx, dy, dz); if (l >= s.r || l < 1e-6) return null; return { n: [dx / l, dy / l, dz / l], depth: s.r - l };
}
