// What the trade adds to the bike: parcels on the rack, and the parts bought in the workshop.
import * as THREE from '../../vendor/three.module.min.js';
import { block, lathe, pipe, loft, at, Assembly } from './meshkit.js';
const GUN = { c: [.16, .155, .15], r: .42, m: .9 }, STEEL = { c: [.52, .49, .45], r: .3, m: 1 }, BRASS = { c: [.55, .36, .16], r: .34, m: 1 }, HOT = { c: [.26, .15, .11], r: .38, m: 1 }, PAD = { c: [.30, .75, 1.0], g: 1 }, JET = { c: [1.0, .52, .22], g: 2 }, STRAP = { c: [.085, .042, .024], r: .62, k: 2 }, RUST = { c: [.42, .095, .035], r: .5, m: .05, k: 1 }, BONE = { c: [.60, .53, .43], r: .5, m: .05, k: 1 };
const CLOTH = [[.10, .22, .24], [.38, .30, .20], [.30, .11, .06], [.17, .22, .10], [.12, .13, .17], [.55, .50, .42], [.42, .22, .06], [.20, .19, .18], [.36, .33, .40]];
const ring = (r, z, w = .02) => at(lathe([[r, z - w], [r + .012, z - w * .6], [r + .012, z + w * .6], [r, z + w]], 40), .55, .06, .86);
/** [from level 1, from level 3] for each upgrade */
const PARTS = {
  turbines: [(A) => { A.pair(ring(.283, -.50), BRASS); A.pair(ring(.281, -.24, .03), BRASS); }, (A) => { A.pair(at(lathe([[.0, -.86], [.02, -.80], [.055, -.66], [.06, -.52]], 20), .55, .06, .86), BRASS); for (let i = 0; i < 4; i++) { const a = i * 1.571 + .785; A.pair(at(block(.014, .17, .06, 4), 0, 0, 0).applyMatrix4(new THREE.Matrix4().makeTranslation(.55, .06, .22).multiply(new THREE.Matrix4().makeRotationZ(a)).multiply(new THREE.Matrix4().makeTranslation(0, .145, 0))), STEEL); } }],
  booster: [(A) => { const n = (g, m) => A.pair(at(g, .27, -.10, 1.22), m); n(lathe([[.045, -.22], [.07, -.18], [.072, .0], [.05, .16], [.042, .15], [.055, 0]], 24), HOT); n(lathe([[0, .06], [.047, .06]], 20), JET); }, (A) => { const n = (g, m) => A.pair(at(g, .84, .10, 1.02), m); n(lathe([[0, -.42], [.03, -.38], [.062, -.24], [.066, .06], [.045, .24], [.038, .23], [.048, .08]], 24), HOT); n(lathe([[0, .13], [.042, .13]], 20), JET); n(lathe([[.067, -.10], [.074, -.09], [.074, -.05], [.067, -.04]], 24), BRASS); }],
  repulsors: [(A) => { A.pair(at(block(.10, .05, .80, 5), .76, -.13, -1.15), GUN); for (let i = 0; i < 5; i++) A.pair(at(block(.07, .012, .08, 5), .76, -.158, -1.43 + i * .14), PAD); }, (A) => { A.pair(at(block(.10, .05, .66, 5), .80, -.20, .98), GUN); for (let i = 0; i < 4; i++) A.pair(at(block(.07, .012, .08, 5), .80, -.228, .77 + i * .14), PAD); A.pair(pipe([[.30, .02, -1.2], [.55, .06, -1.35], [.76, -.10, -1.42]], .016), BRASS); }],
  frame: [(A) => { A.pair(pipe([[.12, .16, -1.12], [.34, .26, -.92], [.44, .16, -.52], [.40, -.06, -.18], [.24, -.16, .02]], .022), STEEL); }, (A) => { A.add(loft([[-1.72, 0, -.03, .05, .02, 4], [-1.4, 0, -.10, .15, .02, 5], [-.6, 0, -.30, .21, .022, 6], [.5, 0, -.30, .20, .022, 6], [1.0, 0, -.18, .14, .02, 5]], { seg: 20, sub: 5 }), RUST); A.pair(pipe([[.10, .05, -1.72], [.24, .10, -1.52], [.30, .16, -1.2], [.34, .26, -.92]], .018), STEEL); }],
  rack: [(A) => { A.pair(pipe([[.18, .40, .66], [.20, .47, .80], [.20, .47, 1.46], [.17, .36, 1.52]], .014), STEEL); for (let i = 0; i < 4; i++) A.add(at(block(.40, .016, .03, 4), 0, .47, .86 + i * .18), STEEL); }, (A) => { A.pair(pipe([[.34, .36, .34], [.36, .42, .40], [.36, .42, .92], [.34, .36, .98]], .013), STEEL); A.pair(pipe([[.70, .36, .34], [.72, .42, .40], [.72, .42, .92], [.70, .36, .98]], .013), STEEL); A.pair(at(block(.36, .014, .54, 6), .54, .375, .66), BONE); }],
};
const SPOTS = [[0, .47, 1.13], [.54, .385, .64], [-.54, .385, .64], [0, .47, 1.13]];
function parcel(kind, w, h, d) {
  const A = new Assembly(), c = CLOTH[kind % CLOTH.length]; A.add(at(block(w, h, d, 9), 0, h / 2, 0), { c, r: .72, m: .1, k: 1 }); for (const z of [-.27, .27]) A.add(at(block(w + .014, h + .014, .03, 9), 0, h / 2, z * d), STRAP); A.add(at(block(.03, h + .016, d + .014, 9), w * .18, h / 2, 0), STRAP);
  for (const s of [-1, 1]) for (const t of [-1, 1]) A.add(at(block(.03, .03, d + .008, 4), s * w / 2 * .94, h * (t * .47 + .5), 0), GUN); A.add(at(block(w * .34, h * .22, .008, 6), -w * .2, h * .62, -d / 2 - .002), BONE); return A.build();
}
export class Outfit {
  constructor(group, material) { this.group = group; this.mat = material; this.key = ''; this.meshes = []; this.parts = {}; }
  /** levels: upgrade levels. jobs: parcels on board. */
  dress(levels, jobs) {
    const key = JSON.stringify([levels, jobs.map((j) => [j.good, j.mass])]); if (key === this.key) return; this.key = key; for (const m of this.meshes) { this.group.remove(m); if (m.userData.own) m.geometry.dispose(); } this.meshes = [];
    const put = (g, own = false) => { const m = new THREE.Mesh(g, this.mat); m.userData.own = own; this.group.add(m); this.meshes.push(m); return m; };
    for (const k in PARTS) PARTS[k].forEach((f, i) => { if (levels[k] < 1 + i * 2) return; const id = k + i; put(this.parts[id] ||= (() => { const A = new Assembly(); f(A); return A.build(); })()); });
    let top = 0; jobs.forEach((j, i) => { const s = Math.min(1, Math.cbrt(j.mass / 220)), side = i === 1 || i === 2, w = side ? .20 + .16 * s : .26 + .22 * s, h = .13 + (side ? .13 : .20) * s, d = .24 + (side ? .22 : .30) * s, m = put(parcel(j.good, w, h, d), true), [x, y, z] = SPOTS[i]; m.position.set(x, y + (i === 3 ? top : 0), z); if (!i) top = h; m.rotation.y = [.03, -.05, .04, -.06][i]; }); this.group.updateMatrixWorld(true);
  }
}
