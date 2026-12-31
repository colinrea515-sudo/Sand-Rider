// Draws disturbed rocks (instanced, same stone as the scatter) and the crates and barrels at places.
import * as THREE from '../../vendor/three.module.min.js';
import { objectMaterial } from './objectMaterial.js';
import { block, lathe, at, pipe, Assembly } from '../vehicle/meshkit.js';
import { turnToStone } from '../world/scatter.js';
import { placesNear, propsOf } from '../world/places.js';
const BOX = { c: [.20, .215, .19], r: .62, m: .3, k: 1 }, RIM = { c: [.10, .095, .09], r: .5, m: .8 }, TAPE = { c: [.52, .20, .05], r: .6, k: 1 }, DRUM = { c: [.42, .16, .07], r: .55, m: .25, k: 1 }, TEAL = { c: [.07, .20, .21], r: .55, m: .25, k: 1 };
/** Unit crate: ribbed shipping case, half-width 1. */
function crate() { const A = new Assembly(); A.add(block(1.86, 1.86, 1.86, 9), BOX); for (const s of [-1, 1]) { for (const t of [-1, 1]) { A.add(at(block(.2, 2, .2, 6), s * .9, 0, t * .9), RIM); A.add(at(block(2, .2, .2, 6), 0, s * .9, t * .9), RIM); A.add(at(block(.2, .2, 2, 6), s * .9, t * .9, 0), RIM); } A.add(at(block(.5, .10, .12, 5), 0, .35, s * .97), RIM); A.add(at(block(1.5, .16, .04, 8), 0, -.35, s * .945), TAPE); for (const t of [-.42, .42]) A.add(at(block(.05, 1.5, .10, 6), s * .945, 0, t), RIM); } return A.build(); }
/** Unit barrel: ribbed drum, radius 1, half-height 1.5. */
function barrel(mat) { const A = new Assembly(), r = []; for (const [y, w] of [[-1.5, .0], [-1.5, .93], [-1.46, 1], [-1.40, .96], [-.56, .95], [-.50, 1.0], [-.44, .95], [.44, .95], [.50, 1.0], [.56, .95], [1.40, .96], [1.46, 1], [1.5, .93], [1.43, .90], [1.42, 0]]) r.push([w, y]); A.add(lathe(r, 40), mat); A.add(at(lathe([[0, .07], [.13, .07], [.15, 0]], 16), .5, 1.42, .2), RIM); A.add(pipe([[-.5, 1.43, -.35], [-.5, 1.55, -.2], [-.5, 1.55, .2], [-.5, 1.43, .35]], .04), RIM); return A.build(); }

const RANGE = 520;
export class LooseRenderer {
  constructor(scene, scatter, tex, debris) {
    this.scatter = scatter; this.debris = debris; this.scene = scene; this.props = new Map(); this.t = 9; this.rocks = 0; this.flat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
    const glow = { value: new THREE.Vector4(0, 0, 0, 0) }, mat = objectMaterial(tex, glow, { side: THREE.DoubleSide, defines: { LOOSE: 1 } }); this.mat = mat; this.geo = { crate: [crate()], barrel: [barrel(DRUM), barrel(TEAL)] };
  }
  update(dt, x, z, origin) {
    if ((this.t += dt) > .4) { this.t = 0; const want = new Map(); for (const { p } of placesNear(x, z, RANGE)) for (const o of propsOf(p)) want.set(o.id, o); for (const [k, m] of this.props) if (!want.has(k)) { this.scene.remove(m.mesh); this.scatter.shadowScene.remove(m.cast); this.props.delete(k); } let i = 0; for (const [k, o] of want) { i++; if (this.props.has(k)) continue; const g = this.geo[o.kind][o.kind === 'barrel' ? i % 2 : 0], mesh = new THREE.Mesh(g, this.mat), cast = new THREE.Mesh(g, this.flat); for (const m of [mesh, cast]) { m.matrixAutoUpdate = false; } this.scene.add(mesh); this.scatter.shadowScene.add(cast); this.props.set(k, { o, mesh, cast }); } }
    const s = new THREE.Vector3(), q = new THREE.Quaternion(), p = new THREE.Vector3(); for (const [k, { o, mesh, cast }] of this.props) { const b = this.debris.bodies.get(k); if (b) { p.set(b.p[0] - origin.x, b.p[1], b.p[2] - origin.z); q.set(...b.q); } else { p.set(o.x - origin.x, o.y, o.z - origin.z); q.set(...o.q); } mesh.matrixWorld.compose(p, q, s.setScalar(o.size)); cast.matrixWorld.copy(mesh.matrixWorld); }
    if (this.debris.fresh) { this.debris.fresh = false; for (const b of this.debris.bodies.values()) if (b.moved && b.kind === 'rock' && !b.shown) { b.shown = true; this.scatter.hide(b.id); } }
    this.rocks = this.scatter.loose(this.debris.bodies, origin, turnToStone);
  }
}
