// Builds the place models off the main thread and hands the finished arrays over.
import { placeModel } from './placeModels.js';
import { KINDS } from '../world/places.js';
for (const kind of KINDS) { const { geometry: g, seats, id } = placeModel(kind), attrs = {}; for (const n in g.attributes) attrs[n] = [g.attributes[n].array, g.attributes[n].itemSize]; self.postMessage({ kind, attrs, index: g.index.array, seats, id }, [...new Set([...Object.values(attrs).map(([a]) => a.buffer), g.index.array.buffer, id.buffer])]); }
self.close();
