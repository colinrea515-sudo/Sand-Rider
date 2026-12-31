// Pooled GPU dust. A particle is written once when it is born; the vertex shader does the rest.
import * as THREE from '../../vendor/three.module.min.js';
import { U, COMMON } from './common.js';
const MAX = 3600;

export class Dust {
  constructor(tex) {
    this.scene = new THREE.Scene(); this.next = 0; this.lo = MAX; this.hi = -1;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new Float32Array(MAX * 4); this.b = new Float32Array(MAX * 4); this.c = new Float32Array(MAX * 4); this.a.fill(-1e4);
    this.attrs = [['iA', this.a], ['iB', this.b], ['iC', this.c]].map(([n, d]) => { const t = new THREE.InstancedBufferAttribute(d, 4); t.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, t); return t; }); g.instanceCount = MAX;
    this.uniforms = { ...U, uPuff: { value: tex.puff }, uDepth: { value: null }, uInvP: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.uniforms, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `in vec4 iA, iB, iC; uniform float uTime; out vec2 vQ, vT; out vec3 vP; out float vA, vS, vK; 
        void main(){ // iA: position, birth. iB: velocity, life. iC: start size, end size, opacity, seed (negative = loose grain)
          float t = uTime - iA.w, u = t / iB.w; vA = 0.; if (t < 0. || u >= 1.){ gl_Position = vec4(2., 2., 2., 1.); return; }
          float grain = step(iC.w, 0.), sd = abs(iC.w), k = mix(2.3, .5, grain), e = (1. - exp(-k * t)) / k; vec3 wind = vec3(.6, 0., .8) * mix(4.2, 1., grain);
          vP = iA.xyz + iB.xyz * e + wind * (t - e) * (.5 + .5 * fract(sd * 7.3)); vP.y += grain * -4.9 * t * t + (1. - grain) * .25 * sin(sd * 40. + t);
          float sz = mix(iC.x, iC.y, 1. - exp(-3. * u)); vec4 c = viewMatrix * vec4(vP, 1.); float r = sd * 6.283 + (1. - grain) * t * (fract(sd * 3.1) - .5) * .9; vec2 q = position.xy;
          vQ = mat2(cos(r), sin(r), -sin(r), cos(r)) * q; vT = (q * .5 + .5 + vec2(step(.5, fract(sd * 11.)), step(.5, fract(sd * 23.)))) * .5; vS = sz; vK = grain;
          vA = iC.z * smoothstep(0., .016, u) * pow(1. - u, mix(1.5, .5, grain)) * smoothstep(.5, 3.2, -c.z); c.xy += vQ * sz; gl_Position = projectionMatrix * c; }`,
      fragmentShader: /* glsl */ `precision highp float; in vec2 vQ, vT; in vec3 vP; in float vA, vS, vK; out vec4 o; ${COMMON} uniform sampler2D uPuff; uniform highp sampler2D uDepth; uniform mat4 uInvP; uniform vec2 uRes;
        void main(){ if (vA <= 0.) discard; vec4 d = uInvP * vec4(0., 0., texture(uDepth, gl_FragCoord.xy / uRes).r * 2. - 1., 1.); float scene = -d.z / d.w, me = -(viewMatrix * vec4(vP, 1.)).z;
          vec3 V = normalize(cameraPosition - vP), t = texture(uPuff, vT).rgb; float den = mix(t.b, 1. - smoothstep(.5, 1., length(vQ)), vK); float a = den * vA * clamp((scene - me) / (vS * mix(.55, .1, vK)), 0., 1.); if (a < .003) discard;
          vec2 pn = t.rg * 2. - 1.; vec3 X = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), Y = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); vec3 N = normalize(X * pn.x + Y * pn.y + V * .6);
          float mu = -dot(V, uSunDir), ph = .055 + .30 * pow(max(0., mu), 6.); float wrap = clamp(dot(N, uSunDir) * .6 + .45, 0., 1.);
          vec3 al = mix(vec3(.62, .425, .265), vec3(.40, .235, .12), vK), c = al * (uSunCol * uBikeSun * (wrap * .23 + ph * (1. - den * .6)) + irradiance(vec3(0., 1., 0.)) / PI * .95 + uSunCol * .012) * caveSky(vP) + al * lamps(vP, V) * .35;
          c = aerial(c, cameraPosition, -V, me); o = vec4(c * a, a); }` }));
    this.mesh.frustumCulled = false; this.scene.add(this.mesh);
  }
  spawn(x, y, z, vx, vy, vz, life, s0, s1, alpha, grain = false) {
    const i = this.next; this.next = (i + 1) % MAX; this.a.set([x, y, z, U.uTime.value], i * 4); this.b.set([vx, vy, vz, life], i * 4); this.c.set([s0, s1, alpha, (Math.random() * .98 + .01) * (grain ? -1 : 1)], i * 4);
    this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i);
  }
  shift(dx, dz) { for (let i = 0; i < MAX; i++) { this.a[i * 4] -= dx; this.a[i * 4 + 2] -= dz; } this.lo = 0; this.hi = MAX - 1; }
  flush() { if (this.hi < this.lo) return; for (const t of this.attrs) { t.clearUpdateRanges(); t.addUpdateRange(this.lo * 4, (this.hi - this.lo + 1) * 4); t.needsUpdate = true; } this.lo = MAX; this.hi = -1; }
}

const R = () => Math.random() * 2 - 1;
/** Turns what the physics did this frame into sand in the air. */
export class SandEmitter {
  constructor(dust, height) { this.d = dust; this.height = height; this.acc = [0, 0, 0, 0]; this.grain = 0; this.last = null; }
  update(dt, s, origin) {
    const PADS = [[-.62, -1.15], [.62, -1.15], [-.62, 1.05], [.62, 1.05]], sp = s.speed, v = s.v, now = s.p, was = this.last || [...now];
    PADS.forEach(([px, pz], i) => {
      const gap = s.padGap[i], push = s.padForce[i] / 834; if (gap > 4 || push < .05) { this.acc[i] = 0; return; }
      const rear = i > 1, strength = Math.min(3, push) * Math.max(0, 1 - gap / 4), slide = Math.abs(v[0] * s.right[0] + v[1] * s.right[1] + v[2] * s.right[2]);
      this.acc[i] += dt * ((rear ? 9 : 3) + sp * (rear ? 1.9 : .7) + slide * 2.2) * Math.min(1.7, strength + .25);
      const n = Math.floor(this.acc[i]); this.acc[i] -= n;
      for (let k = 0; k < n; k++) { // spread births along the path travelled this frame, so fast trails stay continuous
        const f = Math.random(), cx = was[0] + (now[0] - was[0]) * f, cz = was[2] + (now[2] - was[2]) * f, x = cx + s.right[0] * px + s.back[0] * pz + R() * .3, z = cz + s.right[2] * px + s.back[2] * pz + R() * .3, y = this.height(x, z);
        const out = Math.sign(px) * (1.6 + sp * .035 + Math.random() * 2) + (slide > 4 ? -Math.sign(v[0] * s.right[0] + v[2] * s.right[2]) * slide * -.35 : 0), c = Math.min(.52, .05 + sp * .0065) * (.55 + Math.random() * .45), big = .5 + Math.min(1, sp / 60);
        this.d.spawn(x - origin.x, y + .12, z - origin.z, v[0] * c + s.right[0] * out + R() * 1.4, .7 + sp * .034 * Math.random() + Math.random() * 1.3 + slide * .06, v[2] * c + s.right[2] * out + R() * 1.4, 1.1 + Math.random() * (1 + sp * .018), .22 * big + Math.random() * .2, (1.1 + sp * .042) * (.6 + Math.random() * .9), Math.min(.48, .14 + sp * .0040 + slide * .010) * (.6 + Math.random() * .6));
      }
    });
    if (s.load > 300 && sp > 14) { this.grain += dt * Math.min(170, sp * 1.7); const n = Math.floor(this.grain); this.grain -= n; for (let k = 0; k < n; k++) { const q = Math.random() < .5 ? -1 : 1, f = Math.random(), x = was[0] + (now[0] - was[0]) * f + s.right[0] * q * .6 + s.back[0] * 1.1, z = was[2] + (now[2] - was[2]) * f + s.right[2] * q * .6 + s.back[2] * 1.1; this.d.spawn(x - origin.x, this.height(x, z) + .05, z - origin.z, v[0] * .4 + s.right[0] * q * Math.random() * 5 + R(), 1.2 + Math.random() * (1.5 + sp * .045), v[2] * .4 + s.right[2] * q * Math.random() * 5 + R(), .5 + Math.random() * .6, .007 + Math.random() * .008, .009, .8, true); } }
    this.last = [...now];
  }
  /** Something loose striking the ground. */
  puff(p, into, size, v, origin) { const f = Math.min(1, into / 14), n = Math.round(3 + f * 16 * Math.min(1.5, size * 1.6)), y = this.height(p[0], p[2]); if (p[1] - y > size * 2.5) return; for (let k = 0; k < n; k++) { const a = Math.random() * 6.283, u = .6 + Math.random() * 4 * f; this.d.spawn(p[0] + Math.cos(a) * size * .7 - origin.x, y + .06, p[2] + Math.sin(a) * size * .7 - origin.z, Math.cos(a) * u + v[0] * .25, .5 + Math.random() * 3 * f, Math.sin(a) * u + v[2] * .25, .8 + Math.random() * 1.2, .15 + size * .3, (.6 + size * 2 * f + .5) * (.6 + Math.random() * .7), .14 + f * .25); } }
  /** A landing throws sand out in a crown, carried forward by the bike's momentum. */
  burst(e, s, origin) {
    const f = Math.min(1, e.into / 28), n = Math.round(14 + f * 150), [x, y, z] = e.p;
    for (let k = 0; k < n; k++) { const a = Math.random() * 6.283, r = .5 + Math.random() * 1.1, u = (2 + Math.random() * 9) * (.4 + f), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; this.d.spawn(px - origin.x, this.height(px, pz) + .15, pz - origin.z, Math.cos(a) * u + s.v[0] * .30 * Math.random(), 1 + Math.random() * (2 + f * 11), Math.sin(a) * u + s.v[2] * .30 * Math.random(), 1.2 + Math.random() * (1 + f * 2.4), .35 + f * .5, (1.4 + f * 4.2) * (.6 + Math.random() * .8), .22 + f * .4); }
    for (let k = 0; k < f * 320; k++) { const a = Math.random() * 6.283, u = Math.random() * 11 * (.4 + f); this.d.spawn(x + Math.cos(a) - origin.x, y - 1, z + Math.sin(a) - origin.z, Math.cos(a) * u + s.v[0] * .5, 2 + Math.random() * 10 * f, Math.sin(a) * u + s.v[2] * .5, .7 + Math.random(), .008 + Math.random() * .011, .011, .85, true); }
  }
}
