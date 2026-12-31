// Bends the rider's mesh to a set of joints, and works out those joints while riding:
// hands stay on the bars, feet on the pegs, and the body between them carries its own weight.
import * as THREE from '../../vendor/three.module.min.js';
import { JOINTS, PELVIS, NECK, HEAD, L, R } from '../physics/ragdoll.js';
const V = (a) => new THREE.Vector3(...a), REST = JOINTS.map(V);
const BONES = [[PELVIS, NECK], [NECK, HEAD], ...[L, R].flatMap((s) => [[s, s + 1], [s + 1, s + 2], [s + 3, s + 4], [s + 4, s + 5]])];
const WIDE = [.17, .13, .06, .05, .09, .06, .06, .05, .09, .06], NEXT = [[1, 2, 4, 6, 8], [0], [0, 3], [2], [0, 5], [4], [0, 7], [6], [0, 9], [8]];
const segment = (p, a, b) => { const d = b.clone().sub(a), t = Math.max(0, Math.min(1, p.clone().sub(a).dot(d) / d.lengthSq())); return p.distanceTo(a.clone().addScaledVector(d, t)); };
const A = new THREE.Vector3(), B = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), Q = new THREE.Quaternion();
const trunk = (j, m) => { Y.subVectors(j[NECK], j[PELVIS]).normalize(); X.subVectors(j[R], j[L]); X.addScaledVector(Y, -X.dot(Y)).normalize(); Z.crossVectors(X, Y); return m.makeBasis(X, Y, Z); };
const REST_INV = trunk(REST, new THREE.Matrix4()).clone().transpose();

export class RiderBody {
  constructor(geometry, material) {
    const g = this.geometry = geometry; this.rest = g.attributes.position.array.slice(); this.restN = g.attributes.normal.array.slice(); g.setAttribute('aRest', new THREE.BufferAttribute(this.rest, 3)); g.setAttribute('aRestN', new THREE.BufferAttribute(this.restN, 3)); for (const n of ['position', 'normal']) g.attributes[n].setUsage(THREE.DynamicDrawUsage);
    const n = this.rest.length / 3; this.b0 = new Uint8Array(n); this.b1 = new Uint8Array(n); this.w = new Float32Array(n); const p = new THREE.Vector3();
    for (let i = 0; i < n; i++) { p.fromArray(this.rest, i * 3); const d = BONES.map(([a, b], k) => segment(p, REST[a], REST[b]) / WIDE[k]); let m = 0; d.forEach((v, k) => { if (v < d[m]) m = k; }); let s = NEXT[m][0]; for (const k of NEXT[m]) if (d[k] < d[s]) s = k; const a = 1 / (d[m] ** 4 + 1e-4), b = 1 / (d[s] ** 4 + 1e-4); this.b0[i] = m; this.b1[i] = s; this.w[i] = b / (a + b); }
    this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.joints = REST.map((v) => v.clone()); this.m = BONES.map(() => new THREE.Matrix4()); this.flat = new Float32Array(BONES.length * 12);
    this.sway = new THREE.Vector3(); this.swayV = new THREE.Vector3(); this.lean = 0; this.tuck = 0; this.last = null; this.head = 0;
  }
  /** Joints while riding, in bike space. */
  ride(dt, s) {
    const h = Math.min(dt, 1 / 30), acc = this.last && dt > 0 ? s.v.map((c, i) => (c - this.last[i]) / dt) : [0, 0, 0]; this.last = [...s.v]; const lim = (v, m) => Math.max(-m, Math.min(m, v)), on = (a) => acc[0] * a[0] + acc[1] * a[1] + acc[2] * a[2];
    // Inertia: the body lags whatever the bike does, held by legs and arms acting as springs.
    const pull = [lim(on(s.right), 40), lim(on(s.up), 120), lim(on(s.back), 40)], K = [150, 190, 170], C = [17, 15, 18]; ['x', 'y', 'z'].forEach((a, i) => { this.swayV[a] += (-this.sway[a] * K[i] - this.swayV[a] * C[i] - pull[i] * [.16, .8, .2][i]) * h; this.sway[a] += this.swayV[a] * h; });
    this.sway.x = lim(this.sway.x, .07); this.sway.y = Math.max(-.13, Math.min(.05, this.sway.y)); this.sway.z = lim(this.sway.z, .06);
    const k = 1 - Math.exp(-h * 7), air = s.airTime > .3 ? 1 : 0; this.lean += (s.steer * .13 * Math.min(1, s.speed / 15) - this.lean) * k; this.tuck += ((air ? -.25 : Math.min(1, s.speed / 70)) - this.tuck) * k * .6; this.head += (s.steer - this.head) * k;
    const j = this.joints; j.forEach((v, i) => v.copy(REST[i])); const pel = j[PELVIS], up = Math.max(0, -this.tuck) * .34; pel.x += this.lean * .55 + this.sway.x; pel.y += up + this.sway.y; pel.z += this.sway.z - up * .5;
    const n = j[NECK]; n.x += this.lean * 1.25 + this.sway.x * 1.4; n.y += -Math.max(0, this.tuck) * .10 + up * .2 + this.sway.y * 1.1; n.z += -Math.max(0, this.tuck) * .05 - up * .2 + this.sway.z * .8; Y.subVectors(n, pel).setLength(REST[NECK].distanceTo(REST[PELVIS])); n.addVectors(pel, Y);
    const M = trunk(j, this.m0 ||= new THREE.Matrix4()).multiply(REST_INV), carry = (i, o) => j[i].subVectors(REST[i], REST[o]).applyMatrix4(M).add(j[o]); for (const s of [L, R]) { carry(s, NECK); carry(s + 3, PELVIS); this.reach(s, s + 1, s + 2); this.reach(s + 3, s + 4, s + 5); }
    j[HEAD].subVectors(REST[HEAD], REST[NECK]); j[HEAD].x += this.head * .05; j[HEAD].add(n); return j; // eyes stay level with the horizon ahead, whatever the back does
  }
  /** Two-bone reach: puts the middle joint so that the end stays where it is held. */
  reach(a, b, c) { const j = this.joints, l1 = REST[a].distanceTo(REST[b]), l2 = REST[b].distanceTo(REST[c]); A.subVectors(j[c], j[a]); const d = Math.min(l1 + l2 - .004, Math.max(.12, A.length())); A.normalize(); const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), y = Math.sqrt(Math.max(0, l1 * l1 - x * x)); B.subVectors(REST[b], REST[a]); B.addScaledVector(A, -B.dot(A)).normalize(); j[b].copy(j[a]).addScaledVector(A, x).addScaledVector(B, y); }
  /** Bend the mesh to the joints, relative to `base`. */
  skin(j = this.joints, base = null) {
    const T = trunk(j, new THREE.Matrix4()).multiply(REST_INV), F = this.flat;
    BONES.forEach(([a, b], k) => { const m = this.m[k]; if (!k) m.copy(T); else { A.subVectors(REST[b], REST[a]).applyMatrix4(T).normalize(); B.subVectors(j[b], j[a]).normalize(); m.makeRotationFromQuaternion(Q.setFromUnitVectors(A, B)).multiply(T); } const e = m.elements, r = REST[a], o = j[a], bx = base ? base.x : 0, by = base ? base.y : 0, bz = base ? base.z : 0, f = k * 12; F[f] = e[0]; F[f + 1] = e[4]; F[f + 2] = e[8]; F[f + 4] = e[1]; F[f + 5] = e[5]; F[f + 6] = e[9]; F[f + 8] = e[2]; F[f + 9] = e[6]; F[f + 10] = e[10]; F[f + 3] = o.x - bx - (e[0] * r.x + e[4] * r.y + e[8] * r.z); F[f + 7] = o.y - by - (e[1] * r.x + e[5] * r.y + e[9] * r.z); F[f + 11] = o.z - bz - (e[2] * r.x + e[6] * r.y + e[10] * r.z); });
    const P = this.geometry.attributes.position.array, N = this.geometry.attributes.normal.array, S = this.rest, W = this.restN;
    for (let i = 0, v = 0; v < this.w.length; v++, i += 3) { const a = this.b0[v] * 12, b = this.b1[v] * 12, w = this.w[v], u = 1 - w, x = S[i], y = S[i + 1], z = S[i + 2], nx = W[i], ny = W[i + 1], nz = W[i + 2]; for (let r = 0; r < 3; r++) { const q = r * 4, m0 = F[a + q] * u + F[b + q] * w, m1 = F[a + q + 1] * u + F[b + q + 1] * w, m2 = F[a + q + 2] * u + F[b + q + 2] * w; P[i + r] = m0 * x + m1 * y + m2 * z + F[a + q + 3] * u + F[b + q + 3] * w; N[i + r] = m0 * nx + m1 * ny + m2 * nz; } }
    this.geometry.attributes.position.needsUpdate = this.geometry.attributes.normal.needsUpdate = true; return T;
  }
}
