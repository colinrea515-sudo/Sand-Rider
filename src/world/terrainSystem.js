// Streams terrain tiles around the viewer: worker pool, upload budget, geometry pool, LRU cache.
import * as THREE from '../../vendor/three.module.min.js';
import { gridTemplate, allocate, buildChunk, N } from './chunkBuilder.js';
import { select, sizeOf } from './quadtree.js';


export class TerrainSystem {
  constructor(scene, material, { split = 1.9, viewDist = 13000, cache = 620, workers = Math.min(4, Math.max(2, (navigator.hardwareConcurrency || 4) - 1)) } = {}) {
    Object.assign(this, { material, split, viewDist, cache });
    this.group = new THREE.Group(); this.group.matrixAutoUpdate = false; scene.add(this.group);
    const t = gridTemplate(); this.grid = new THREE.BufferAttribute(t.grid, 3); this.index = new THREE.BufferAttribute(t.index, 1);
    this.tiles = new Map(); this.pending = new Map(); this.arrived = []; this.pool = []; this.buffers = []; this.frame = 0; this.drawn = 0;
    this.workers = []; this.loading(true);
    try {
      for (let i = 0; i < workers; i++) {
        const w = new Worker(new URL('./terrainWorker.js', import.meta.url), { type: 'module' }); w.jobs = 0; w.live = false;
        w.onmessage = (e) => { if (e.data.ready) { w.live = true; return; } w.jobs--; this.arrived.push(e.data); };
        w.onerror = () => { this.workers = this.workers.filter((o) => o !== w); };
        this.workers.push(w);
      }
      setTimeout(() => { if (!this.workers.some((w) => w.live)) this.workers = []; }, 5000);
    } catch { this.workers = []; } // no module workers: tiles are built on this thread, a couple per frame
  }

  /** While loading, throughput matters. While riding, an even frame time does. */
  loading(on) { this.uploads = on ? 80 : 5; this.perWorker = on ? 8 : 2; }

  /** px,pz: viewer. ahead: where the viewer will be shortly, so tiles arrive before they are needed. */
  update(px, pz, ahead, origin) {
    this.frame++;
    for (let i = 0; i < this.uploads && this.arrived.length; i++) this.finish(this.arrived.shift());
    const wants = new Map(), f = this.frame;
    const has = (k) => { const t = this.tiles.get(k); if (t) t.used = f; return !!t; };
    const want = (bias) => (level, ix, iz, k, p) => { if (!this.pending.has(k) && (!wants.has(k) || wants.get(k).p > p + bias)) wants.set(k, { k, level, ix, iz, p: p + bias }); };
    for (const t of this.visible || []) t.mesh.visible = false;
    this.visible = [];
    select(px, pz, this.split, this.viewDist, has, want(0), (k) => { const t = this.tiles.get(k); if (!t) return; t.mesh.visible = true; t.mesh.position.set(t.x - origin.x, 0, t.z - origin.z); t.mesh.updateMatrix(); t.mesh.matrixWorld.copy(t.mesh.matrix); this.visible.push(t); });
    if (ahead) select(ahead.x, ahead.z, this.split, this.viewDist * 0.6, has, want(0.25), () => {});
    this.drawn = this.visible.length; this.waiting = wants.size + this.pending.size;
    if (wants.size) this.dispatch([...wants.values()].sort((a, b) => a.p - b.p));
    if (this.tiles.size > this.cache && f % 20 === 0) this.evict();
  }
  dispatch(list) {
    const live = this.workers.filter((w) => w.live);
    if (!this.workers.length) { for (const j of list.slice(0, this.perWorker)) { const s = sizeOf(j.level); this.pending.set(j.k, j); this.arrived.push({ key: j.k, ...buildChunk(j.ix * s, j.iz * s, s / N, this.buffers.pop() || allocate()) }); } return; }
    let i = 0;
    for (let pass = 0; pass < this.perWorker; pass++) for (const w of live) {
      if (i >= list.length) return; if (w.jobs > pass) continue;
      const j = list[i++], s = sizeOf(j.level), buf = this.buffers.pop();
      w.jobs++; this.pending.set(j.k, j);
      w.postMessage({ key: j.k, x: j.ix * s, z: j.iz * s, cell: s / N, buf }, buf ? [buf.h.buffer, buf.n.buffer, buf.s.buffer, buf.m.buffer] : []);
    }
  }
  finish({ key, buf, lo, hi }) {
    const j = this.pending.get(key); this.pending.delete(key); if (!j) return;
    const size = sizeOf(j.level), cell = size / N; let mesh = this.pool.pop();
    if (mesh) {
      const g = mesh.geometry; const old = {};
      for (const [n, a, k] of [['aH', buf.h, 'h'], ['aN', buf.n, 'n'], ['aS', buf.s, 's'], ['aM', buf.m, 'm']]) { const at = g.attributes[n]; old[k] = at.array; at.array = a; at.needsUpdate = true; }
      this.buffers.push(old);
    } else {
      const g = new THREE.BufferGeometry(); g.setIndex(this.index); g.setAttribute('aGrid', this.grid);
      g.setAttribute('aH', new THREE.BufferAttribute(buf.h, 2)); g.setAttribute('aN', new THREE.BufferAttribute(buf.n, 4, true)); g.setAttribute('aS', new THREE.BufferAttribute(buf.s, 2, true)); g.setAttribute('aM', new THREE.BufferAttribute(buf.m, 4, true));
      mesh = new THREE.Mesh(g, this.material); g.boundingSphere = new THREE.Sphere(); mesh.matrixAutoUpdate = false; mesh.matrixWorldAutoUpdate = false; this.group.add(mesh);
    }
    const mid = (lo + hi) / 2, s = mesh.geometry.boundingSphere; s.center.set(N / 2, mid, N / 2); // tile-local units: x,z in cells
    s.radius = Math.hypot(N * Math.SQRT1_2, (hi - lo) / 2 / cell + 4) ; mesh.scale.set(cell, 1, cell); mesh.visible = false; mesh.renderOrder = j.level;
    this.tiles.set(key, { mesh, x: j.ix * size, z: j.iz * size, level: j.level, used: this.frame });
  }
  evict() {
    const old = [...this.tiles.entries()].filter(([, t]) => t.used < this.frame - 60).sort((a, b) => a[1].used - b[1].used);
    for (const [k, t] of old.slice(0, this.tiles.size - this.cache + 40)) { this.tiles.delete(k); t.mesh.visible = false; this.pool.push(t.mesh); }
  }
  get loaded() { return this.waiting === 0 && this.arrived.length === 0; }
}
