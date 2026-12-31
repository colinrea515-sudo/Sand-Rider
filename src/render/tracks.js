// What the repulsors do to the sand. A 256 m map wraps around the bike: new ground is wiped as it
// scrolls in, wakes are drawn between frames, and the wind slowly fills them.
import * as THREE from '../../vendor/three.module.min.js';
import { U } from './common.js';
export const SPAN = 256, BLOCK = 8, RES = 2048;
const MAX = 24;
export class Tracks {
  constructor(renderer) {
    this.r = renderer; this.rt = new THREE.WebGLRenderTarget(RES, RES, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    U.uTracks.value = this.rt.texture; this.cam = new THREE.Camera(); this.cx = null; this.quads = []; this.fade = 0; this.last = null;
    const g = new THREE.BufferGeometry(), nv = MAX * 9 * 4; this.pos = new Float32Array(nv * 3); this.dat = new Float32Array(nv * 4); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('aD', new THREE.BufferAttribute(this.dat, 4)); const ix = []; for (let i = 0; i < MAX * 9; i++) ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3); g.setIndex(ix); this.geo = g;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: 'in vec4 aD; out vec4 vD; out vec2 vW; void main(){ vD = aD; vW = position.xy; gl_Position = vec4(position.xy * 2. - 1., 0., 1.); }',
      fragmentShader: `precision highp float; in vec4 vD; in vec2 vW; out vec4 o; uniform sampler2D uNoise; // vD: across, along, strength, round
        void main(){ float r = vD.w > .5 ? length(vD.xy) : abs(vD.x); float n = texture(uNoise, vW * 40.).g - .5; r += n * .22; o = vec4((1. - smoothstep(.12, .72, r)) * vD.z, (smoothstep(.45, .72, r) - smoothstep(.76, 1., r)) * vD.z, 0., 1.); }`, uniforms: { uNoise: U.uNoise } })); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.mesh);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.ReverseSubtractEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'void main(){ gl_FragColor = vec4(1.01 / 255., 1.01 / 255., 0., 0.); }' })); f.frustumCulled = false; this.fader = new THREE.Scene(); this.fader.add(f);
  }
  quad(ax, az, bx, bz, w, s0, s1, round) {
    if (this.quads.length >= MAX) return; let dx = bx - ax, dz = bz - az; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const nx = -dz * w, nz = dx * w; if (round) { ax -= dx * w; az -= dz * w; bx = ax + dx * 2 * w; bz = az + dz * 2 * w; }
    this.quads.push([[ax - nx, az - nz, -1, -1, s0], [ax + nx, az + nz, 1, -1, s0], [bx - nx, bz - nz, -1, 1, s1], [bx + nx, bz + nz, 1, 1, s1], round ? 1 : 0]);
  }
  /** Both rear pads lay a wake while they are pushing on sand. */
  ride(s, rockAt) {
    const pads = [-.62, .62].map((x, i) => { const q = s.padForce[2 + i] / 834, g = s.padGap[2 + i], k = Math.min(1, q * .75) * Math.max(0, 1 - g / 3.2); return { x: s.p[0] + s.right[0] * x + s.back[0] * 1.05, z: s.p[2] + s.right[2] * x + s.back[2] * 1.05, k: Math.min(1, k * (.55 + Math.min(.6, s.speed / 70))), w: .42 + Math.min(.35, s.speed * .004) + Math.min(.4, q * .08) }; });
    if (this.last) pads.forEach((p, i) => { const o = this.last[i], d = Math.hypot(p.x - o.x, p.z - o.z); if (d < .04) { pads[i] = o; o.k = Math.max(o.k * .98, p.k); return; } if (d < 30 && (p.k > .03 || o.k > .03) && s.speed > .6) this.quad(o.x, o.z, p.x, p.z, p.w, o.k, p.k, false); }); this.last = pads;
  }
  crater(x, z, into) { const w = 1.1 + Math.min(3.4, into * .10); this.quad(x, z, x + 1, z, w, Math.min(1, .3 + into / 30), Math.min(1, .3 + into / 30), true); }
  flush(px, pz, dt) {
    const r = this.r, half = SPAN / 2, cx = Math.round(px / BLOCK), cz = Math.round(pz / BLOCK), n = SPAN / BLOCK; r.setRenderTarget(this.rt); r.setClearColor(0, 0);
    if (this.cx === null || Math.abs(cx - this.cx) >= n || Math.abs(cz - this.cz) >= n) { this.rt.scissorTest = false; r.clear(); }
    else { const wipe = (axis, from, to) => { const px8 = RES / n; for (let c = from; c < to; c++) { const m = ((c % n) + n) % n; this.rt.scissorTest = true; axis ? this.rt.scissor.set(0, m * px8, RES, px8) : this.rt.scissor.set(m * px8, 0, px8, RES); r.setRenderTarget(this.rt); r.clear(); } }; const h = n / 2; if (cx > this.cx) wipe(0, this.cx + h, cx + h); else if (cx < this.cx) wipe(0, cx - h, this.cx - h); if (cz > this.cz) wipe(1, this.cz + h, cz + h); else if (cz < this.cz) wipe(1, cz - h, this.cz - h); }
    this.rt.scissorTest = false; this.cx = cx; this.cz = cz; U.uTrackC.value.set(cx * BLOCK - (this.ox || 0), cz * BLOCK - (this.oz || 0)); const ac = r.autoClear; r.autoClear = false; r.setRenderTarget(this.rt);
    if ((this.fade += dt) > .5) { this.fade = 0; r.render(this.fader, this.cam); }
    if (this.quads.length) { let v = 0; for (const q of this.quads) { const bx = Math.floor(q[0][0] / SPAN), bz = Math.floor(q[0][1] / SPAN); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (let k = 0; k < 4; k++) { this.pos.set([q[k][0] / SPAN - bx + i, q[k][1] / SPAN - bz + j, 0], v * 3); this.dat.set([q[k][2], q[k][3], q[k][4], q[4]], v * 4); v++; } } this.geo.setDrawRange(0, v / 4 * 6); this.geo.attributes.position.needsUpdate = this.geo.attributes.aD.needsUpdate = true; r.render(this.scene, this.cam); this.quads.length = 0; }
    r.autoClear = ac; r.setRenderTarget(null);
  }
}
