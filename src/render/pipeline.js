// Frame graph: bike shadow -> HDR scene (MSAA) -> half-res dust -> motion blur -> bloom -> film response.
import * as THREE from '../../vendor/three.module.min.js';
import { U, Pass } from './common.js';

const HDR = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
export class Pipeline {
  constructor(renderer) {
    this.r = renderer; this.scale = 1; this.samples = 4; this.motionBlur = 1;
    this.shadow = new THREE.WebGLRenderTarget(1024, 1024, { depthBuffer: true }); const dt = this.shadow.depthTexture = new THREE.DepthTexture(1024, 1024, THREE.UnsignedIntType);
    dt.compareFunction = THREE.LessEqualCompare; dt.minFilter = dt.magFilter = THREE.LinearFilter; U.uShadow.value = dt; U.uShadowSpan.value = 7;
    this.sunCam = new THREE.OrthographicCamera(-3.5, 3.5, 3.5, -3.5, 1, 60); this.casters = new THREE.Scene(); this.depthMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false }); this.casters.overrideMaterial = this.depthMat;
    this.prevVP = new THREE.Matrix4(); this.VP = new THREE.Matrix4(); this.first = true;
    this.blur = new Pass(`uniform sampler2D uScene, uDust; uniform highp sampler2D uDepth; uniform mat4 uInv, uPrev; uniform float uAmt, uTime, uHeat, uAspect; uniform vec2 uRes; uniform sampler2D uNoise, uShaft; uniform vec4 uJet[2]; uniform vec2 uJetK; uniform vec3 uShaftCol;
      float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
      // One pixel that is not a number would be spread by bloom into a black block, so none gets past here. Tested by bits: compilers may drop isnan().
      bool sound(vec4 c){ return !any(equal(floatBitsToUint(c) & uvec4(0x7f800000u), uvec4(0x7f800000u))); }
      vec4 mend(vec2 u){ vec4 c = textureLod(uScene, u, 0.); if (sound(c)) return c; vec4 s = vec4(0.); float n = 0.; for (int i = 0; i < 8; i++){ float a = float(i) * .7854; vec4 q = textureLod(uScene, u + vec2(cos(a), sin(a)) * 3. / uRes, 0.); if (sound(q)){ s += q; n += 1.; } } return n > 0. ? s / n : vec4(0., 0., 0., 1.); }
      vec2 wob(vec2 p, float f){ return texture(uNoise, p * f + vec2(0., -uTime * .11)).rg + texture(uNoise, p * f * 2.3 + vec2(.4, -uTime * .19)).gr - 1.; }
      void main(){ vec2 vUv = vUv; vec4 c = mend(vUv);
        // Hot air. Over distant ground the wobble grows with the path length; behind the turbines it follows the plume.
        vec2 off = vec2(0.); vec2 q = vUv * vec2(uAspect, 1.);
        if (c.a > .5){ float z0 = texture(uDepth, vUv).r; vec4 w0 = uInv * vec4(vUv * 2. - 1., z0 * 2. - 1., 1.); vec4 n0 = uInv * vec4(vUv * 2. - 1., -1., 1.); vec3 d0 = w0.xyz / w0.w - n0.xyz / n0.w; float L = length(d0); float low = 1. - smoothstep(.02, .10, abs(d0.y / L)); off += wob(q * vec2(1., 2.2), 2.4) * smoothstep(350., 3500., L) * low * uHeat * .0024; }
        for (int i = 0; i < 2; i++){ vec2 a = uJet[i].xy * vec2(uAspect, 1.), b = uJet[i].zw * vec2(uAspect, 1.) - a; float h = clamp(dot(q - a, b) / max(dot(b, b), 1e-6), 0., 1.), r = uJetK.y * (.8 + 1.6 * h); off += wob(q, 7.) * exp(-dot(q - a - b * h, q - a - b * h) / (r * r)) * (1. - h * h) * uJetK.x * .0045; }
        if (dot(off, off) > 1e-9){ vec2 u2 = clamp(vUv + off, .001, .999); vec4 c2 = mend(u2); if (c2.a > .5 || c.a < .5){ c = c2; vUv = u2; } }
        vec4 du = texture(uDust, vUv); if (!sound(du)) du = vec4(0.); vec3 s = c.rgb;
        if (uAmt > 0. && c.a > .5){ float z = texture(uDepth, vUv).r; vec4 w = uInv * vec4(vUv * 2. - 1., z * 2. - 1., 1.); vec4 p = uPrev * vec4(w.xyz / w.w, 1.); vec2 v = (vUv - (p.xy / p.w * .5 + .5)) * uAmt; float l = length(v * uRes); 
          if (p.w > 0. && l > 1.){ v *= min(1., uRes.y * .035 / l); vec3 a = vec3(0.); float n = 0., j = ign(gl_FragCoord.xy); for (int i = 0; i < 9; i++){ vec4 q = textureLod(uScene, clamp(vUv - v * ((float(i) + j) / 9. - .5), .001, .999), 0.); if (sound(q) && q.a > .5){ a += min(q.rgb, vec3(60.)); n += 1.; } } s = a / max(n, 1.); } }
        o = vec4(s * (1. - du.a) + du.rgb + uShaftCol * texture(uShaft, vUv).r, 1.); }`, { uScene: { value: null }, uDust: { value: null }, uDepth: { value: null }, uInv: { value: new THREE.Matrix4() }, uPrev: { value: this.prevVP }, uAmt: { value: 1 }, uRes: { value: new THREE.Vector2() }, uTime: U.uTime, uNoise: U.uNoise, uHeat: { value: 1 }, uAspect: { value: 1 }, uJet: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uJetK: { value: new THREE.Vector2(0, 1) }, uShaft: { value: null }, uShaftCol: { value: new THREE.Vector3() } });
    // Light shafts: how much open sky lies between each pixel and the sun, on screen.
    this.shaft = new Pass(`uniform highp sampler2D uDepth; uniform vec2 uSun; uniform float uAspect; float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
      void main(){ vec2 d = (uSun - vUv) * .92 / 28.; vec2 p = vUv + d * ign(gl_FragCoord.xy); float s = 0., w = 1., n = 0.; for (int i = 0; i < 28; i++){ vec2 e = (p - uSun) * vec2(uAspect, 1.); s += step(.99999, textureLod(uDepth, clamp(p, .001, .999), 0.).r) * exp(-dot(e, e) * 5.) * w; n += w; w *= .965; p += d; } vec2 e = (vUv - uSun) * vec2(uAspect, 1.); o = vec4(s / n * exp(-dot(e, e) * 1.1)); }`, { uDepth: { value: null }, uSun: { value: new THREE.Vector2() }, uAspect: { value: 1 } });
    // Eye adaptation: one pixel that drifts toward the scene's average brightness.
    this.adapt = new Pass(`uniform sampler2D uT, uOld; uniform float uK; void main(){ float s = 0.; for (int j = 0; j < 6; j++) for (int i = 0; i < 6; i++){ vec2 p = (vec2(i, j) + .5) / 6.; s += log(max(dot(textureLod(uT, p, 0.).rgb, vec3(.2126, .7152, .0722)), 1e-3)); } float n = exp(s / 36.), old = texture(uOld, vec2(.5)).r; if (!(old > 0.)) old = n; if (!(n > 0. && n < 1e4)) n = old; o = vec4(mix(old, n, uK)); }`, { uT: { value: null }, uOld: { value: null }, uK: { value: 1 } });
    this.eye = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { ...HDR, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false })); this.eyeI = 0;
    // Depth of field, only when the ride has stopped. Focus sits on the bike.
    this.dof = new Pass(`uniform sampler2D uT; uniform highp sampler2D uDepth; uniform mat4 uInvP; uniform float uFocus, uAmt; uniform vec2 uRes; float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
      float depth(vec2 u){ vec4 v = uInvP * vec4(0., 0., textureLod(uDepth, u, 0.).r * 2. - 1., 1.); return -v.z / v.w; } float coc(float z){ return clamp(abs(1. - uFocus / z) - .22, 0., .78) * uAmt * uRes.y * .0085; }
      void main(){ float z = depth(vUv), c = coc(z), R = uAmt * uRes.y * .0068, a = ign(gl_FragCoord.xy) * 6.283; vec3 s = textureLod(uT, vUv, 0.).rgb; float n = 1.; for (int i = 0; i < 40; i++){ float r = sqrt((float(i) + .5) / 40.) * R, th = a + float(i) * 2.39996; vec2 u = clamp(vUv + vec2(cos(th), sin(th)) * r / uRes, .001, .999); float zi = depth(u), ci = coc(zi); if (zi > z) ci = min(ci, c); float w = smoothstep(r - 1., r + 1., ci); s += min(textureLod(uT, u, 0.).rgb, vec3(80.)) * w; n += w; } o = vec4(s / n, 1.); }`, { uT: { value: null }, uDepth: { value: null }, uInvP: { value: new THREE.Matrix4() }, uFocus: { value: 6 }, uAmt: { value: 0 }, uRes: { value: new THREE.Vector2() } });
    this.fx = { heat: 1, jets: null, still: 0, focus: 6 };
    this.down = new Pass(`uniform sampler2D uT; uniform vec2 uPx; uniform float uFirst; vec3 s(vec2 d){ vec3 c = textureLod(uT, vUv + d * uPx, 0.).rgb; return uFirst > .5 ? c / (1. + max(c.r, max(c.g, c.b)) * .04) : c; }
      void main(){ vec3 c = s(vec2(0.)) * 4. + s(vec2(-1.)) + s(vec2(1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.)); o = vec4(c / 8., 1.); }`, { uT: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    this.upP = new Pass(`uniform sampler2D uT; uniform vec2 uPx; uniform float uK; vec3 s(vec2 d){ return textureLod(uT, vUv + d * uPx, 0.).rgb; }
      void main(){ vec3 c = (s(vec2(-1., 0.)) + s(vec2(1., 0.)) + s(vec2(0., 1.)) + s(vec2(0., -1.))) * 2. + s(vec2(-1.)) + s(vec2(1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.)) + s(vec2(0.)) * 4.; o = vec4(c / 16. * uK, 1.); }`, { uT: { value: null }, uPx: { value: new THREE.Vector2() }, uK: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.final = new Pass(`uniform sampler2D uT, uB, uEye; uniform float uKey; uniform float uExp, uTime, uAspect;
      // ACES fitted (S. Hill)
      vec3 aces(vec3 c){ c = mat3(.59719,.07600,.02840, .35458,.90834,.13383, .04823,.01566,.83777) * c; vec3 a = c * (c + .0245786) - .000090537, b = c * (.983729 * c + .4329510) + .238081; return clamp(mat3(1.60475,-.10208,-.00327, -.53108,1.10813,-.07276, -.07367,-.00605,1.07602) * (a / b), 0., 1.); }
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){ vec3 c = mix(texture(uT, vUv).rgb, texture(uB, vUv).rgb, .055) * uExp * clamp(pow(uKey / max(texture(uEye, vec2(.5)).r, 1e-3), .45), .72, 1.55); vec2 q = (vUv - .5) * vec2(uAspect, 1.); c *= 1. - .30 * smoothstep(.35, 1.15, length(q));
        c = aces(c * 1.05); float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, .93); c = pow(c, vec3(1. / 2.2)); c += (h(gl_FragCoord.xy + fract(uTime) * 61.) - .5) * .014; o = vec4(c, 1.); }`, { uT: { value: null }, uB: { value: null }, uExp: U.uExposure, uEye: { value: null }, uKey: { value: .8 }, uTime: U.uTime, uAspect: { value: 1 } });
    this.targets = [];
  }
  resize(w, h) {
    this.w = Math.max(2, Math.round(w * this.scale)); this.h = Math.max(2, Math.round(h * this.scale)); for (const t of this.targets) t.dispose(); const { w: W, h: H } = this, T = (a, b, o = {}) => { const t = new THREE.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), { ...HDR, depthBuffer: false, ...o }); this.targets.push(t); return t; };
    this.targets = []; this.scene = T(W, H, { depthBuffer: true, samples: this.samples }); this.scene.depthTexture = new THREE.DepthTexture(W, H, THREE.FloatType); this.dust = T(W / 2, H / 2); this.mid = T(W, H); this.sharp = T(W, H); this.shaftRT = T(W / 4, H / 4); this.bloom = []; let a = W, b = H; for (let i = 0; i < 6 && b > 12; i++) this.bloom.push(T(a = a / 2, b = b / 2));
  }
  /** Shadows of stones and plants around the view. Snapped to whole texels so edges do not crawl. */
  worldShadowPass(camera, castScene, on = true) {
    if (!this.shadow2) { const n = 2048, t = this.shadow2 = new THREE.WebGLRenderTarget(n, n, { depthBuffer: true }), d = t.depthTexture = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; U.uShadow2.value = d; this.sunCam2 = new THREE.OrthographicCamera(-90, 90, 90, -90, 1, 900); }
    const c = this.sunCam2, f = new THREE.Vector3(); camera.getWorldDirection(f); f.y = 0; f.normalize().multiplyScalar(62).add(camera.position); c.position.copy(U.uSunDir.value).multiplyScalar(450); c.up.set(0, 1, 0); c.lookAt(0, 0, 0); c.updateMatrixWorld();
    const q = f.clone().applyQuaternion(c.quaternion.clone().invert()), tx = 180 / 2048; q.x = Math.round(q.x / tx) * tx; q.y = Math.round(q.y / tx) * tx; c.position.add(q.applyQuaternion(c.quaternion)); c.updateMatrixWorld(); U.uShadowMat2.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    this.r.setRenderTarget(this.shadow2); this.r.clear(); if (on) this.r.render(castScene, c);
  }
  shadowPass(bikePos, group) {
    const c = this.sunCam; c.position.copy(bikePos).addScaledVector(U.uSunDir.value, 25); c.up.set(0, 1, 0); c.lookAt(bikePos); c.updateMatrixWorld(); U.uShadowMat.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    this.casters.children = group; this.casters.matrixWorldAutoUpdate = false; this.r.setRenderTarget(this.shadow); this.r.clear(); this.r.render(this.casters, c); this.casters.children = [];
  }
  render(scene, camera, dust, dt) {
    const r = this.r; r.setRenderTarget(this.scene); r.clear(); r.render(scene, camera); this.info = { calls: r.info.render.calls, triangles: r.info.render.triangles };
    const u = dust.uniforms; u.uDepth.value = this.scene.depthTexture; u.uInvP.value.copy(camera.projectionMatrixInverse); u.uRes.value.set(this.dust.width, this.dust.height); r.setRenderTarget(this.dust); r.clear(); r.render(dust.scene, camera);
    this.VP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); if (this.first) { this.prevVP.copy(this.VP); this.first = false; }
    const b = this.blur.u; b.uScene.value = this.scene.texture; b.uDust.value = this.dust.texture; b.uDepth.value = this.scene.depthTexture; b.uInv.value.copy(this.VP).invert(); b.uAmt.value = this.motionBlur * Math.min(1, (.30 / 60) / Math.max(dt, 1e-3)); b.uRes.value.set(this.w, this.h);
    const asp = this.w / this.h, sun = this.sv ||= new THREE.Vector4(); sun.set(U.uSunDir.value.x, U.uSunDir.value.y, U.uSunDir.value.z, 0).applyMatrix4(this.VP); const sx = sun.x / sun.w * .5 + .5, sy = sun.y / sun.w * .5 + .5, inView = sun.w > .05 ? Math.max(0, 1 - Math.max(0, Math.max(Math.abs(sx - .5), Math.abs(sy - .5)) - .5) / .35) : 0;
    b.uShaftCol.value.copy(U.uSunCol.value).multiplyScalar(.085 * inView); this.shaft.u.uDepth.value = this.scene.depthTexture; this.shaft.u.uSun.value.set(sx, sy); this.shaft.u.uAspect.value = asp; if (inView > 0) this.shaft.render(r, this.shaftRT); b.uShaft.value = this.shaftRT.texture; b.uAspect.value = asp; b.uHeat.value = this.fx.heat;
    const J = this.fx.jets; b.uJetK.value.x = 0; if (J) J.forEach((j, i) => { const p = j.map((v) => v.clone().project(camera)); if (p.every((v) => v.z < 1 && v.z > -1)) { b.uJet.value[i].set(p[0].x * .5 + .5, p[0].y * .5 + .5, p[1].x * .5 + .5, p[1].y * .5 + .5); b.uJetK.value.set(this.fx.power, .17 * .5 / Math.tan(camera.fov * Math.PI / 360) / Math.max(1, j[0].distanceTo(camera.position))); } });
    const still = this.fx.still > .02; this.blur.render(r, still ? this.sharp : this.mid);
    if (still) { const d = this.dof.u; d.uT.value = this.sharp.texture; d.uDepth.value = this.scene.depthTexture; d.uInvP.value.copy(camera.projectionMatrixInverse); d.uFocus.value = this.fx.focus; d.uAmt.value = this.fx.still; d.uRes.value.set(this.w, this.h); this.dof.render(r, this.mid); } this.prevVP.copy(this.VP);
    const B = this.bloom; let src = this.mid; B.forEach((t, i) => { this.down.u.uT.value = src.texture; this.down.u.uPx.value.set(1 / src.width, 1 / src.height); this.down.u.uFirst.value = i ? 0 : 1; this.down.render(r, t); src = t; });
    const e = this.eye, k = this.eyeI ^= 1; this.adapt.u.uT.value = B[B.length - 1].texture; this.adapt.u.uOld.value = e[k ^ 1].texture; this.adapt.u.uK.value = this.woke ? 1 - Math.exp(-dt * 1.1) : 1; this.woke = true; this.adapt.render(r, e[k]); this.final.u.uEye.value = e[k].texture;
    r.autoClear = false; for (let i = B.length - 1; i > 0; i--) { this.upP.u.uT.value = B[i].texture; this.upP.u.uPx.value.set(1 / B[i].width, 1 / B[i].height); this.upP.u.uK.value = 1; this.upP.render(r, B[i - 1]); }
    const f = this.final.u; f.uT.value = this.mid.texture; f.uB.value = B[0].texture; f.uAspect.value = this.w / this.h; this.normalizeBloom(B.length); this.final.render(r, null);
  }
  normalizeBloom(n) { if (this.bn === n) return; this.bn = n; this.final.material.fragmentShader = this.final.material.fragmentShader.replace(/texture\(uB, vUv\)\.rgb( \/ \d+\.)?/, `texture(uB, vUv).rgb / ${n}.`); this.final.material.needsUpdate = true; }
  shift(dx, dz) { this.prevVP.multiply(new THREE.Matrix4().makeTranslation(dx, 0, dz)); } // keeps motion vectors valid across an origin change
}
