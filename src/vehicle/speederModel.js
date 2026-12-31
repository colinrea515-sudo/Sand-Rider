// The Harrow: an original long-range courier speeder, its rider, scarf and exhaust.
// Forward is -z. The four lift pads sit where the physics applies its four forces.
import * as THREE from '../../vendor/three.module.min.js';
import { loft, sweep, pipe, lathe, block, at, Assembly } from './meshkit.js';
import { objectMaterial } from '../render/objectMaterial.js';
import { RiderBody } from './rider.js';
import { Outfit } from './outfit.js';
import { U, COMMON } from '../render/common.js';

const TEAL = { c: [.055, .195, .205], r: .40, m: .1, k: 1 }, BONE = { c: [.60, .53, .43], r: .5, m: .05, k: 1 }, RUST = { c: [.42, .095, .035], r: .5, m: .05, k: 1 };
const GUN = { c: [.16, .155, .15], r: .42, m: .9 }, DARK = { c: [.045, .044, .045], r: .55, m: .6 }, STEEL = { c: [.52, .49, .45], r: .3, m: 1 }, BRASS = { c: [.55, .36, .16], r: .36, m: 1 }, HOT = { c: [.26, .15, .11], r: .38, m: 1 };
const HIDE = { c: [.085, .042, .024], r: .62, k: 2 }, COAT = { c: [.235, .165, .105], r: .92, k: 2 }, TROUSER = { c: [.10, .082, .066], r: .92, k: 2 }, WRAP = { c: [.40, .30, .20], r: .95, k: 2 }, RED = { c: [.36, .055, .030], r: .92, k: 2 }, VISOR = { c: [.010, .011, .013], r: .10, m: .25 }, RUBBER = { c: [.025, .024, .023], r: .8 };
const PAD = { c: [.30, .75, 1.0], g: 1 }, JET = { c: [1.0, .52, .22], g: 2 }, LAMP = { c: [1.0, .86, .62], g: 3 }, TAIL = { c: [1, .10, .04], g: 4 };

function bike() {
  const A = new Assembly();
  // Spine: one long hull, knife nose, waisted at the saddle, blunt tail.
  A.add(loft([[-2.02, 0, .02, .035, .03, 2.2], [-1.86, 0, .035, .10, .065, 2.4], [-1.45, 0, .07, .185, .125, 2.7], [-.95, 0, .11, .235, .185, 3], [-.50, 0, .145, .25, .235, 3], [-.10, 0, .10, .20, .195, 2.8], [.35, 0, .06, .165, .165, 2.8], [.80, 0, .09, .20, .185, 3], [1.20, 0, .13, .19, .165, 3], [1.52, 0, .16, .12, .10, 2.8]], { seg: 44, sub: 8 }), TEAL);
  A.add(loft([[-1.93, 0, .075, .02, .02, 2], [-1.45, 0, .185, .075, .025, 2.4], [-.95, 0, .285, .10, .03, 2.6], [-.52, 0, .375, .11, .03, 2.6], [-.30, 0, .345, .085, .02, 2.4]], { seg: 24, sub: 7, panel: [1, .9] }), BONE);   // dorsal stripe
  A.pair(loft([[-1.62, .155, .04, .012, .030, 2.4], [-1.1, .232, .075, .012, .045, 2.6], [-.55, .262, .11, .012, .055, 2.6], [-.18, .222, .09, .010, .035, 2.4]], { seg: 16, sub: 6, panel: [1, .6] }), RUST);
  // Belly machinery
  A.add(loft([[-1.35, 0, -.06, .09, .05, 3], [-.9, 0, -.12, .16, .11, 4], [-.2, 0, -.17, .17, .13, 5], [.5, 0, -.15, .16, .13, 5], [1.1, 0, -.06, .13, .09, 4]], { seg: 28, sub: 5 }), DARK);
  for (let i = 0; i < 9; i++) A.add(at(block(.37, .035, .035, 5), 0, -.19, -.62 + i * .13), GUN);
  for (let i = 0; i < 7; i++) A.pair(at(lathe([[0, -.012], [.045, -.012], [.055, 0], [.045, .012], [0, .012]], 16), .19, -.07 + (i % 2) * .05, -.70 + i * .16, 0, Math.PI / 2), i % 3 ? GUN : BRASS);
  A.pair(pipe([[.17, -.02, -1.15], [.25, -.05, -.7], [.24, -.13, -.1], [.22, -.09, .5], [.36, -.02, .72]], .021), BRASS); A.pair(pipe([[.13, -.09, -1.2], [.22, -.13, -.6], [.215, -.19, .1], [.17, -.17, .7]], .028), RUBBER);
  A.pair(pipe([[.18, .19, -.62], [.27, .10, -.35], [.25, .0, .1], [.33, .06, .55]], .013), RUBBER);

  // Forward lift foils on swept arms
  A.pair(sweep([[.14, .05, -1.02, .10, .045], [.34, .07, -1.10, .085, .035], [.52, .0, -1.15, .10, .03], [.62, -.08, -1.15, .13, .035]], { seg: 16, sub: 6, exp: 2.6 }), BONE);
  A.pair(pipe([[.16, -.05, -.78], [.36, -.06, -.95], [.56, -.13, -1.05]], .022), STEEL);
  const foil = loft([[-1.86, 0, .0, .02, .012, 2.2], [-1.66, 0, .012, .085, .035, 2.6], [-1.3, 0, .015, .125, .055, 3], [-.92, 0, .0, .125, .055, 3], [-.62, 0, -.01, .09, .035, 2.8], [-.50, 0, -.01, .05, .015, 2.4]], { seg: 28, sub: 6, panel: [2, .40] });
  A.pair(at(foil, .62, -.10, 0, 0, 0, -.10), TEAL); A.pair(at(loft([[-1.62, 0, 0, .05, .012, 3], [-1.15, 0, 0, .085, .014, 3], [-.70, 0, 0, .05, .012, 3]], { seg: 16, sub: 4 }), .625, -.048, 0, 0, 0, -.10), RUST);
  const pad = (z, l, y) => { A.pair(at(block(.20, .05, l, 5), .62, y, z), DARK); for (let i = 0; i < 6; i++) A.pair(at(block(.15, .012, l * .085, 6), .62, y - .024, z - l * .38 + i * l * .152), PAD); };
  pad(-1.15, .74, -.165);

  // Turbines: open intake with fan, banded casing, petalled nozzle
  const eng = new Assembly(), shell = lathe([[.205, -.62], [.238, -.655], [.262, -.62], [.272, -.50], [.276, -.2], [.262, .15], [.232, .42], [.205, .50]], 48);
  const E = (g, m) => A.pair(at(g, .55, .06, .86), m);
  E(shell, TEAL); E(lathe([[.205, -.62], [.19, -.45], [.185, -.30]], 40), GUN); E(lathe([[.0, -.52], [.03, -.50], [.062, -.42], [.07, -.30], [.0, -.30]], 24), STEEL);
  E(lathe([[.0, -.29], [.19, -.29]], 24), DARK); for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; E(at(block(.13, .010, .07, 4), .128, 0, -.37, .75).applyMatrix4(new THREE.Matrix4().makeRotationZ(a)), STEEL); }
  E(lathe([[.279, -.44], [.286, -.435], [.286, -.36], [.279, -.355]], 48), BONE); E(lathe([[.277, .02], [.282, .025], [.279, .065], [.272, .07]], 48), GUN); E(lathe([[.279, -.10], [.287, -.095], [.287, -.075], [.279, -.07]], 48), BRASS);
  E(lathe([[.205, .46], [.222, .50], [.205, .66], [.175, .78], [.165, .775], [.185, .62], [.18, .48]], 40), HOT);
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; E(at(block(.018, .06, .25, 5), 0, 0, 0, .12, 0, 0).applyMatrix4(new THREE.Matrix4().makeRotationZ(a).multiply(new THREE.Matrix4().makeTranslation(0, .213, .64))), GUN); }
  E(lathe([[.0, .52], [.172, .52]], 32), JET); E(lathe([[.0, .74], [.02, .72], [.075, .58], [.08, .52]], 24), HOT);
  for (let i = 0; i < 5; i++) E(at(block(.05, .05, .11, 5), .225 * Math.cos(1.9 + i * .45), .225 * Math.sin(1.9 + i * .45) + .02, -.12 + (i % 2) * .16), i % 2 ? GUN : DARK);
  A.pair(sweep([[.12, .06, .55, .16, .05], [.30, .05, .62, .15, .045], [.42, .05, .70, .16, .05]], { seg: 16, sub: 4, exp: 3 }), BONE); A.pair(sweep([[.12, .09, 1.05, .13, .04], [.32, .08, 1.08, .12, .035], [.42, .07, 1.08, .13, .04]], { seg: 16, sub: 4, exp: 3 }), GUN);
  pad(1.02, .62, -.235); A.pair(at(block(.10, .10, .46, 4), .6, -.18, 1.0), GUN);
  // Canted fins with a worn tip
  const fin = loft([[.95, 0, 0, .012, .02, 2.4], [1.12, 0, .06, .020, .09, 2.8], [1.42, 0, .15, .020, .18, 3], [1.66, 0, .22, .014, .20, 3], [1.74, 0, .24, .006, .19, 3]], { seg: 20, sub: 5, panel: [0, .31] });
  A.pair(at(fin, .60, .30, 0, 0, 0, -.32), RUST);

  // Tank, saddle, luggage: the lived-in part
  A.add(loft([[-.62, 0, .32, .10, .05, 2.5], [-.45, 0, .37, .175, .115, 2.8], [-.22, 0, .37, .175, .12, 2.8], [-.05, 0, .31, .12, .07, 2.6]], { seg: 28, sub: 6, panel: [2, .6] }), BONE);
  A.add(at(lathe([[0, .012], [.035, .012], [.042, 0], [.042, -.02]], 20), 0, .492, -.33, -Math.PI / 2), STEEL);
  A.add(loft([[-.10, 0, .285, .085, .045, 2.6], [.08, 0, .275, .135, .055, 2.8], [.36, 0, .285, .165, .06, 3], [.58, 0, .335, .155, .075, 3], [.72, 0, .375, .11, .05, 2.6]], { seg: 28, sub: 6 }), HIDE);
  A.add(at(sweep([[-.29, 0, 0, .085, .085], [-.14, 0, 0, .10, .10], [.14, 0, 0, .10, .10], [.29, 0, 0, .085, .085]], { seg: 20, sub: 4 }), 0, .385, .88), WRAP);
  A.pair(at(lathe([[.098, -.014], [.106, -.012], [.106, .012], [.098, .014]], 24), .13, .385, .88, 0, Math.PI / 2), HIDE);
  A.pair(at(block(.10, .20, .36, 5), .245, .235, .86, 0, 0, .12), HIDE); A.pair(at(block(.022, .05, .05, 4), .30, .25, .86), BRASS); A.add(at(block(.26, .10, .26, 5), 0, .33, 1.13), DARK);
  A.add(pipe([[.11, .35, 1.2], [.115, .8, 1.24], [.12, 1.25, 1.33]], .005, { seg: 6 }), DARK); A.add(at(lathe([[0, -.02], [.013, 0], [0, .02]], 10), .12, 1.26, 1.33), TAIL);

  // Cockpit: fork, bars, grips, dial, low screen
  A.pair(pipe([[.07, .36, -.62], [.10, .52, -.60], [.24, .60, -.575], [.42, .575, -.50]], .015), GUN); A.pair(pipe([[.30, .597, -.555], [.44, .572, -.49]], .021), RUBBER);
  A.pair(pipe([[.33, .60, -.55], [.36, .60, -.62], [.43, .58, -.60]], .006, { seg: 6 }), STEEL); A.add(at(block(.17, .07, .05, 4), 0, .50, -.60, -.6), DARK); A.add(at(block(.13, .045, .01, 5), 0, .517, -.575, -.6), PAD);
  A.add(loft([[-.98, 0, .30, .05, .008, 2.4], [-.84, 0, .39, .125, .018, 2.4], [-.70, 0, .50, .15, .018, 2.4], [-.63, 0, .575, .13, .008, 2.4]], { seg: 24, sub: 5 }), VISOR);
  A.add(at(block(.13, .022, .05, 4), 0, .035, -1.90), DARK); A.pair(at(block(.045, .012, .03, 4), .035, .048, -1.93), LAMP); A.pair(at(block(.03, .10, .03, 5), .10, .16, 1.51), TAIL);
  A.pair(pipe([[.17, -.12, .42], [.30, -.12, .44], [.38, -.12, .44]], .016), STEEL); A.pair(at(block(.13, .02, .09, 4), .33, -.10, .44), GUN);
  return A.build();
}

function rider() {
  const A = new Assembly();
  A.add(sweep([[0, .40, .34, .155, .125], [0, .50, .30, .160, .125], [0, .64, .20, .150, .115], [0, .80, .07, .185, .125], [0, .90, -.015, .185, .110], [0, .955, -.055, .095, .075], [0, .985, -.07, .06, .06]], { seg: 24, sub: 6, exp: 2.4 }), COAT);
  A.add(sweep([[0, .90, .0, .13, .10], [0, .965, -.055, .115, .105], [0, 1.02, -.09, .085, .085]], { seg: 20, sub: 5 }), RED); // scarf collar
  // Helmet with a wrap-around visor
  A.add(loft([[-.275, 0, 1.105, .045, .055, 2.4], [-.245, 0, 1.115, .088, .095, 2.4], [-.17, 0, 1.13, .118, .135, 2.3], [-.09, 0, 1.135, .124, .142, 2.2], [-.01, 0, 1.13, .105, .125, 2.2], [.045, 0, 1.12, .05, .07, 2]], { seg: 28, sub: 6, panel: [2, .5] }), BONE);
  A.add(loft([[-.282, 0, 1.135, .05, .025, 2.6], [-.258, 0, 1.14, .092, .038, 2.8], [-.19, 0, 1.147, .1215, .042, 2.6], [-.135, 0, 1.147, .124, .030, 2.4]], { seg: 28, sub: 5 }), VISOR);
  A.add(loft([[-.25, 0, 1.23, .010, .012, 2], [-.15, 0, 1.265, .017, .012, 2.4], [0, 0, 1.235, .014, .014, 2.4]], { seg: 10, sub: 4 }), RUST); A.add(at(block(.075, .05, .05, 4), 0, 1.045, -.25), DARK);
  A.pair(at(lathe([[0, .018], [.03, .016], [.036, 0]], 18), .118, 1.12, -.09, 0, Math.PI / 2), GUN);
  // Limbs
  A.pair(sweep([[.155, .885, -.02, .078, .078], [.255, .82, -.06, .072, .072], [.345, .67, -.16, .058, .056], [.375, .63, -.24, .054, .052], [.38, .605, -.40, .044, .042], [.375, .592, -.475, .040, .038]], { seg: 16, sub: 6 }), COAT);
  A.pair(at(block(.135, .05, .15, 3), .20, .905, -.02, .3, 0, -.45), GUN); A.pair(sweep([[.378, .598, -.445, .050, .046], [.375, .59, -.51, .046, .042], [.355, .588, -.56, .034, .036]], { seg: 14, sub: 4 }), HIDE); A.pair(sweep([[.375, .612, -.375, .050, .049], [.377, .601, -.43, .053, .050]], { seg: 14, sub: 3 }), WRAP);
  A.pair(sweep([[.09, .42, .33, .105, .10], [.20, .42, .16, .092, .088], [.285, .375, -.06, .074, .072], [.30, .30, -.115, .066, .064], [.31, .14, .10, .056, .056], [.32, .0, .30, .044, .046]], { seg: 18, sub: 6 }), TROUSER);
  A.pair(at(block(.12, .13, .05, 3), .29, .335, -.155, .5), GUN); A.pair(sweep([[.312, .13, .11, .064, .066], [.32, -.0, .30, .055, .058], [.325, -.055, .385, .050, .055]], { seg: 16, sub: 4 }), HIDE); A.pair(at(loft([[-.17, 0, -.01, .032, .022, 2.6], [-.10, 0, 0, .046, .036, 3], [.03, 0, .01, .045, .048, 3], [.10, 0, .01, .038, .045, 3]], { seg: 18, sub: 4 }), .33, -.045, .42), HIDE);
  A.add(sweep([[-.155, .53, .285, .030, .012], [0, .53, .165, .030, .012], [.155, .53, .285, .030, .012]], { seg: 8, sub: 5 }), HIDE); A.add(sweep([[.12, .91, .06, .022, .01], [.02, .74, .235, .022, .01], [-.13, .54, .36, .022, .01]], { seg: 8, sub: 5 }), HIDE);
  A.pair(sweep([[.10, .45, .42, .10, .018], [.16, .34, .56, .115, .016], [.21, .24, .74, .10, .010]], { seg: 14, sub: 5, exp: 3 }), COAT); // coat tails
  return A.build();
}

const SEG = 11;
/** Two scarf tails, simulated as chains in world space and dragged by the real airflow. */
class Scarf {
  constructor(material) {
    this.chains = [0, 1].map((c) => Array.from({ length: SEG }, () => ({ p: new THREE.Vector3(), o: new THREE.Vector3() }))); this.fresh = true;
    const g = new THREE.BufferGeometry(), nv = SEG * 2 * 2; this.pos = new Float32Array(nv * 3); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    const uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3), m = new Float32Array(nv * 4), idx = []; for (let i = 0; i < nv; i++) { col.set(RED.c, i * 3); m.set([.92, 0, 0, 2], i * 4); }
    for (let c = 0; c < 2; c++) for (let i = 0; i < SEG - 1; i++) { const a = (c * SEG + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aMat', new THREE.BufferAttribute(m, 4)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false;
  }
  shift(dx, dz) { for (const c of this.chains) for (const n of c) { n.p.x -= dx; n.p.z -= dz; n.o.x -= dx; n.o.z -= dz; } }
  update(dt, anchor, right, back, vel, t) { // anchor in render space
    const T = new THREE.Vector3(), W = new THREE.Vector3(5 * .6 - vel[0], -vel[1], 5 * .8 - vel[2]), sp = W.length(), h = Math.min(dt, 1 / 30);
    this.chains.forEach((c, k) => {
      const L = k ? .072 : .085, a = T.copy(anchor).addScaledVector(right, k ? .05 : -.04).clone();
      if (this.fresh) c.forEach((n, i) => { n.p.copy(a).addScaledVector(back, i * L); n.o.copy(n.p); });
      c.forEach((n, i) => { // positions ride along with the bike: simulate in its frame of reference
        if (!i) { n.p.copy(a); n.o.copy(a); return; }
        const vx = (n.p.x - n.o.x) * .90, vy = (n.p.y - n.o.y) * .90, vz = (n.p.z - n.o.z) * .90; n.o.copy(n.p); const f = i / SEG, w = 9 + sp * .22, fl = Math.sin(t * w - i * .95 + k * 2.1) * (0.6 + sp * .26) * f;
        n.p.x += vx + (W.x * 5 + right.x * fl * 6) * h * h; n.p.y += vy + (-9.8 + W.y * 5 + Math.cos(t * w * .83 - i * .8 + k) * (.5 + sp * .20) * f * 5) * h * h; n.p.z += vz + (W.z * 5 + right.z * fl * 6) * h * h; });
      for (let it = 0; it < 8; it++) for (let i = 1; i < SEG; i++) { const A = c[i - 1].p, B = c[i].p, d = T.subVectors(B, A), l = d.length() || 1e-3, e = (l - L) / l; if (i === 1) B.addScaledVector(d, -e); else { B.addScaledVector(d, -e * .5); A.addScaledVector(d, e * .5); } }
      c.forEach((n, i) => { const w = (k ? .032 : .042) * (1 - i / SEG * .25), tw = Math.sin(t * 5 + i * .6 + k) * .5; for (let s = 0; s < 2; s++) { const o = ((k * SEG + i) * 2 + s) * 3, g = s ? w : -w; this.pos[o] = n.p.x - anchor.x + right.x * g; this.pos[o + 1] = n.p.y - anchor.y + right.y * g + tw * g; this.pos[o + 2] = n.p.z - anchor.z + right.z * g; } });
    });
    this.fresh = false; this.mesh.position.copy(anchor); this.mesh.geometry.attributes.position.needsUpdate = true; this.mesh.geometry.computeVertexNormals();
  }
}

function jets() {
  const g = new THREE.CylinderGeometry(1, 1, 1, 24, 16, true).rotateX(Math.PI / 2).translate(0, 0, .5);
  return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide, uniforms: { ...U, uPower: { value: 0 }, uBoost: { value: 0 } }, userData: { g },
    vertexShader: `uniform float uPower, uBoost, uTime; out float vZ; out vec3 vN, vP; void main(){ vZ = position.z; float len = .35 + uPower * .75 + uBoost * 1.5; len *= 1. + .06 * sin(uTime * 97.) + .05 * sin(uTime * 61.); float r = mix(.155, .03, pow(vZ, .8)) * (1. + .10 * sin(vZ * 26. - uTime * 70.) * uBoost);
      vec4 p = modelMatrix * vec4(position.xy * r, vZ * len, 1.); vP = p.xyz; vN = mat3(modelMatrix) * vec3(position.xy, .15); gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: `precision highp float; in float vZ; in vec3 vN, vP; out vec4 o; ${COMMON} uniform float uPower, uBoost; void main(){ float f = abs(dot(normalize(vN), normalize(cameraPosition - vP))); float core = pow(f, 2.4);
      float dia = 1. + uBoost * .9 * pow(.5 + .5 * cos(vZ * 34.), 3.) * (1. - vZ); vec3 c = mix(vec3(1., .42, .12), vec3(.38, .62, 1.), clamp(uBoost * .8 + .15 - vZ * .5, 0., 1.)) + vec3(.7) * core * (1. - vZ) * .6;
      o = vec4(c * core * pow(1. - vZ, 1.7) * dia * (.08 + uPower * .95 + uBoost * 2.1), 0.); }` });
}

export class SpeederModel {
  constructor(tex) {
    this.glow = { value: new THREE.Vector4(3, 1, 6, 1) }; const mat = objectMaterial(tex, this.glow, { side: THREE.DoubleSide });
    this.group = new THREE.Group(); this.body = new THREE.Mesh(bike(), mat); this.rider = new RiderBody(rider(), objectMaterial(tex, this.glow, { side: THREE.DoubleSide, defines: { SKIN: 1 } })); this.riderCast = new THREE.Mesh(this.rider.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false })); this.riderCast.matrixAutoUpdate = false; this.riderCast.frustumCulled = false; this.riderCast.visible = false;
    this.group.add(this.body); this.outfit = new Outfit(this.group, mat); this.scarf = new Scarf(objectMaterial(tex, this.glow, { side: THREE.DoubleSide }));
    this.jetMat = jets(); this.jets = [-.55, .55].map((x) => { const m = new THREE.Mesh(this.jetMat.userData.g, this.jetMat); m.position.set(x, .06, 1.5); m.frustumCulled = false; m.layers.set(1); this.group.add(m); return m; /* layer 1: seen by the camera, not by the shadow pass */ });
    this.triangles = (this.body.geometry.index.count + this.rider.geometry.index.count) / 3;
  }
  update(dt, s, t, pos, quat, fallen = null, origin = null, vel = s.v) {
    this.group.position.copy(pos); this.group.quaternion.copy(quat); this.group.updateMatrixWorld(true);
    const k = 1 - Math.exp(-dt * 7), rm = this.rider.mesh.matrixWorld, up = new THREE.Vector3(), right = new THREE.Vector3(), back = new THREE.Vector3(); let neck, T;
    if (fallen) { // off the bike: joints come from the ragdoll, in the world
      const j = fallen.map((p) => new THREE.Vector3(p[0] - origin.x, p[1], p[2] - origin.z)); T = this.rider.skin(j, j[0]); rm.makeTranslation(j[0]); neck = j[1]; this.riderCast.matrixWorld.copy(rm); this.rider.last = null;
    } else { this.rider.ride(dt, s); T = this.rider.skin(); rm.copy(this.group.matrixWorld); neck = this.rider.joints[1].clone().applyMatrix4(rm); T.premultiply(rm); }
    this.riderCast.visible = !!fallen; T.extractBasis(right, up, back); neck.addScaledVector(up, .025).addScaledVector(back, .09);
    const b = s.boosting ? 1 : 0, u = this.jetMat.uniforms; u.uBoost.value += (b - u.uBoost.value) * k * 1.4; u.uPower.value = s.power;
    this.glow.value.set(1.6 + Math.min(3, s.load / 3335) * 2.2, .25 + s.power * 2.2 + u.uBoost.value * 7, 9, s.braking ? 9 : 1.6);
    if (s.crashed) this.glow.value.set(.1, .15, 4, 1.6); this.scarf.update(dt, neck, right, back, vel, t);
  }
  /** The rider's joints in world space. */
  pose(origin) { return this.rider.joints.map((j) => { const v = j.clone().applyMatrix4(this.group.matrixWorld); return [v.x + origin.x, v.y, v.z + origin.z]; }); }
  shift(dx, dz) { this.group.position.x -= dx; this.group.position.z -= dz; this.group.updateMatrixWorld(true); this.scarf.mesh.position.x -= dx; this.scarf.mesh.position.z -= dz; for (const m of [this.rider.mesh, this.riderCast]) { m.matrixWorld.elements[12] -= dx; m.matrixWorld.elements[14] -= dz; } }
}
