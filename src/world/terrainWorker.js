import { buildChunk } from './chunkBuilder.js';
self.onmessage = (e) => {
  const { key, x, z, cell, buf } = e.data;
  const r = buildChunk(x, z, cell, buf || undefined);
  self.postMessage({ key, ...r }, [r.buf.h.buffer, r.buf.n.buffer, r.buf.s.buffer, r.buf.m.buffer]);
};
self.postMessage({ ready: true });
