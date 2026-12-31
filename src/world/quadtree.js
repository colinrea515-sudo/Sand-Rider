// Which tiles should exist, and which should be drawn, for a viewer position. No rendering code.
import { LEAF } from './chunkBuilder.js';
export const LEVELS = 8;
export const sizeOf = (level) => LEAF * 2 ** level;
const OFF = 2 ** 21, SPAN = 2 ** 22;
export const keyOf = (level, ix, iz) => ((ix + OFF) * SPAN + iz + OFF) * 8 + level;

/** Horizontal distance from a point to a tile. */
export function tileDistance(px, pz, size, ix, iz) {
  const dx = Math.max(ix * size - px, 0, px - (ix + 1) * size), dz = Math.max(iz * size - pz, 0, pz - (iz + 1) * size);
  return Math.sqrt(dx * dx + dz * dz);
}

/** has(key) -> tile ready. want(level,ix,iz,key,priority) asks for a missing tile. draw(key) marks it visible.
 *  A tile is replaced by its children only when all four are ready, so there is never a hole. */
export function select(px, pz, split, viewDist, has, want, draw) {
  const top = LEVELS - 1, S = sizeOf(top);
  const visit = (level, ix, iz) => {
    const size = sizeOf(level), key = keyOf(level, ix, iz);
    if (level > 0 && tileDistance(px, pz, size, ix, iz) < split * size) {
      let all = true;
      for (let c = 0; c < 4; c++) {
        const cx = ix * 2 + (c & 1), cz = iz * 2 + (c >> 1), k = keyOf(level - 1, cx, cz);
        if (!has(k)) { all = false; want(level - 1, cx, cz, k, tileDistance(px, pz, size / 2, cx, cz) / size); }
      }
      if (all) { for (let c = 0; c < 4; c++) visit(level - 1, ix * 2 + (c & 1), iz * 2 + (c >> 1)); return; }
    }
    draw(key, level, ix, iz);
  };
  const x0 = Math.floor((px - viewDist) / S), x1 = Math.floor((px + viewDist) / S), z0 = Math.floor((pz - viewDist) / S), z1 = Math.floor((pz + viewDist) / S);
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const d = tileDistance(px, pz, S, x, z);
    if (d > viewDist) continue;
    const k = keyOf(top, x, z);
    if (has(k)) visit(top, x, z); else want(top, x, z, k, d / S - 10);
  }
}
