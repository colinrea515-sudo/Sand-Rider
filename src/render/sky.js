// Single-scattering atmosphere (Rayleigh + dust Mie) baked to small lookup textures
// whenever the sun moves. The visible sky, ambient light, reflections and haze all read them.
import * as THREE from '../../vendor/three.module.min.js';
import { U, COMMON, Pass, tri } from './common.js';

const BR = [5.8e-6, 13.5e-6, 33.1e-6], BM = [25e-6, 21e-6, 15.6e-6], BME = [26e-6, 25e-6, 24e-6], HR = 8000, HM = 1500, RP = 6.36e6, RA = 6.42e6, E0 = 21;

const ATMO = /* glsl */ `
#define PI 3.14159265
const vec3 bR = vec3(${BR}), bM = vec3(${BM}), bME = vec3(${BME});
float exitDist(vec3 o, vec3 d, float r){ float b = dot(o, d), c = dot(o, o) - r * r; return -b + sqrt(max(0., b * b - c)); }
bool hitsGround(vec3 o, vec3 d){ float b = dot(o, d), c = dot(o, o) - ${RP.toFixed(1)} * ${RP.toFixed(1)}; return b < 0. && b * b - c > 0.; }
vec3 scatter(vec3 rd, vec3 sun){
  vec3 o = vec3(0., ${RP.toFixed(1)} + 60., 0.); float L = exitDist(o, rd, ${RA.toFixed(1)}); vec2 od = vec2(0.); vec3 sR = vec3(0.), sM = vec3(0.); float prev = 0.;
  for (int i = 0; i < 40; i++){
    float t1 = L * pow((float(i) + 1.) / 40., 2.2), ds = t1 - prev; vec3 p = o + rd * (prev + ds * .5); prev = t1;
    float h = max(0., length(p) - ${RP.toFixed(1)}); vec2 d = exp(-h / vec2(${HR}., ${HM}.)) * ds; od += d;
    vec2 so = vec2(0.); float vis = hitsGround(p, sun) ? 0. : 1.; float SL = exitDist(p, sun, ${RA.toFixed(1)}), sp = 0.;
    for (int j = 0; j < 10; j++){ float s1 = SL * pow((float(j) + 1.) / 10., 2.), sd = s1 - sp; vec3 q = p + sun * (sp + sd * .5); sp = s1; so += exp(-max(0., length(q) - ${RP.toFixed(1)}) / vec2(${HR}., ${HM}.)) * sd; }
    vec3 T = exp(-(bR * (od.x + so.x) + bME * (od.y + so.y))) * vis; 
    // Light scattered more than once arrives from everywhere and is less reddened.
    vec3 T2 = exp(-(bR * (od.x + so.x * .22) + bME * (od.y + so.y * .22))) * smoothstep(-.12, .12, sun.y);
    sR += (T + T2 * .62) * d.x; sM += (T + T2 * .55) * d.y;
  }
  float mu = dot(rd, sun), g = .76, g2 = g * g;
  float pR = 3. / (16. * PI) * (1. + mu * mu), pM = 3. / (8. * PI) * ((1. - g2) * (1. + mu * mu)) / ((2. + g2) * pow(1. + g2 - 2. * g * mu, 1.5));
  return ${E0.toFixed(1)} * (sR * bR * pR + sM * bM * (pM + .02));
}`;

/** Sunlight colour after crossing the atmosphere, for surfaces. */
export function sunColor(dir) {
  const L = -RP * dir.y + Math.sqrt(RP * RP * dir.y * dir.y + RA * RA - RP * RP); let r = 0, m = 0, prev = 0;
  for (let i = 1; i <= 64; i++) { const s = L * (i / 64) ** 2, ds = s - prev, t = prev + ds / 2; prev = s; const h = Math.max(0, Math.hypot(dir.x * t, RP + dir.y * t) - RP); r += Math.exp(-h / HR) * ds; m += Math.exp(-h / HM) * ds; }
  const f = THREE.MathUtils.smoothstep(dir.y, -0.02, 0.03);
  return BR.map((b, i) => E0 * Math.exp(-(b * r + BME[i] * m)) * f);
}

export class Sky {
  constructor(renderer) {
    this.renderer = renderer;
    const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.lut = new THREE.WebGLRenderTarget(256, 128, { ...o, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.irr = new THREE.WebGLRenderTarget(32, 16, o);
    this.lutPass = new Pass(`${ATMO} uniform vec3 uSun, uGround, uMoonD; uniform float uMoonK;
      void main(){ float az = (vUv.x - .5) * 2. * PI, s = vUv.y * 2. - 1., e = sign(s) * s * s * PI * .5; vec3 d = vec3(cos(az) * cos(e), sin(e), sin(az) * cos(e));
        vec3 c = scatter(normalize(vec3(d.x, max(d.y, .004), d.z)), uSun);
        if (uMoonK > 0.) c += scatter(normalize(vec3(d.x, max(d.y, .004), d.z)), uMoonD) * uMoonK * vec3(.62, .80, 1.25);
        c += vec3(.0016, .0024, .0046) + vec3(.085, .10, .25) * exp(-pow((uSun.y + .06) / .075, 2.)) * (.35 + .65 * d.y); // airglow, and the blue hour
        if (d.y < 0.) c = mix(c, uGround, smoothstep(0., .16, -d.y)); // sunlit sand below the horizon, for bounce light and reflections
        o = vec4(c, 1.); }`, { uSun: U.uSunTrue, uMoonD: { value: new THREE.Vector3(0, 1, 0) }, uMoonK: { value: 0 }, uGround: { value: new THREE.Vector3() } });
    this.irrPass = new Pass(`#define PI 3.14159265
      uniform sampler2D uSky; vec2 skyUv(vec3 d){ float e = asin(clamp(d.y, -1., 1.)) / (PI * .5); return vec2(atan(d.z, d.x) / (2. * PI) + .5, .5 + .5 * sign(e) * sqrt(abs(e))); }
      void main(){ float az = (vUv.x - .5) * 2. * PI, e = (vUv.y - .5) * PI; vec3 n = vec3(cos(az) * cos(e), sin(e), sin(az) * cos(e));
        vec3 t = normalize(abs(n.y) < .9 ? cross(n, vec3(0., 1., 0.)) : cross(n, vec3(1., 0., 0.))), b = cross(n, t), s = vec3(0.);
        for (int i = 0; i < 256; i++){ float u = (float(i) + .5) / 256., a = float(i) * 2.39996, r = sqrt(u); s += min(textureLod(uSky, skyUv(t * cos(a) * r + b * sin(a) * r + n * sqrt(1. - u)), 3.).rgb, vec3(40.)); }
        o = vec4(s / 256. * PI, 1.); }`, { uSky: { value: this.lut.texture } });
    U.uSky.value = this.lut.texture; U.uIrr.value = this.irr.texture;
    this.mesh = new THREE.Mesh(tri, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthWrite: false, depthFunc: THREE.LessEqualDepth, uniforms: { ...U, uInvVP: { value: new THREE.Matrix4() } },
      vertexShader: `uniform mat4 uInvVP; out vec3 vD; void main(){ vec4 a = uInvVP * vec4(position.xy, 1., 1.); vD = a.xyz / a.w; gl_Position = vec4(position.xy, 1., 1.); }`,
      fragmentShader: `precision highp float; in vec3 vD; out vec4 o; ${COMMON}
      const vec3 GD = vec3(.86, .30, .44); // the ringed neighbour, Oruun's primary
      void main(){
        vec3 d = normalize(vD), c = skyLut(d, 0.); float up = max(d.y, 0.);
        // Stars turn with the sun, about the z axis. One possible star per cell of a cube around the view.
        float dark = smoothstep(.02, -.16, uSunTrue.y); if (dark > 0. && d.y > -.02){
          vec2 sa2 = normalize(uSunTrue.xy); vec3 sd = vec3(d.x * sa2.x + d.y * sa2.y, d.y * sa2.x - d.x * sa2.y, d.z), as = abs(sd); vec2 fuv; float face; if (as.x > as.y && as.x > as.z){ fuv = sd.yz / as.x; face = sd.x > 0. ? 1. : 2.; } else if (as.y > as.z){ fuv = sd.xz / as.y; face = sd.y > 0. ? 3. : 4.; } else { fuv = sd.xy / as.z; face = sd.z > 0. ? 5. : 6.; }
          float river = exp(-pow(dot(sd, normalize(vec3(.35, .55, .75))) / .20, 2.)), cloud = texture(uNoise, sd.xy * .55 + sd.z * .31).r * .6 + texture(uNoise, sd.zy * 1.7).g * .4; vec3 st = vec3(.020, .023, .032) * river * smoothstep(.30, .85, cloud);
          float pxs = max(length(fwidth(d)), .0004); for (int k = 0; k < 2; k++){ float g = k == 0 ? 46. : 120.; vec2 c0 = floor(fuv * g), f = fract(fuv * g); float h1 = hash12(c0 + face * 57.3 + float(k) * 11.), h2 = hash12(c0 + 19.7 + face * 31.), h3 = hash12(c0 + 47.1 + face * 13.); if (h1 > (k == 0 ? .80 : .90 - .30 * river)) { float r = length(f - .15 - .7 * vec2(h2, h3)) / g, w = pxs * .62; float m = pow(h3, 7.) * 1.7 + .10; st += mix(vec3(1., .72, .48), vec3(.68, .82, 1.), h2) * m * exp(-r * r / (w * w)) * (k == 0 ? .42 : .12); } }
          c += st * dark * smoothstep(-.01, .22, d.y);
        }
        // Gas giant with rings, seen through the daytime sky.
        vec3 G = normalize(GD), gx = normalize(cross(vec3(0.,1.,0.), G)), gy = cross(G, gx); float ca = cos(.42), sa = sin(.42);
        vec3 ax = gx * ca + gy * sa, ay = gy * ca - gx * sa; float haze = smoothstep(.02, .42, d.y);
        if (dot(d, G) > .8){
          vec2 q = vec2(dot(d, ax), dot(d, ay)) / dot(d, G) / .118; float r = length(q), px = fwidth(r);
          float disc = 1. - smoothstep(1. - px, 1. + px, r); vec3 n = ax * q.x + ay * q.y - G * sqrt(max(0., 1. - r * r));
          float band = q.y * 1.15 + .05 * (texture(uNoise, vec2(q.x * .12, q.y * .5)).r - .5); float b = texture(uNoise, vec2(.37, band * .42)).r;
          vec3 al = mix(vec3(.80, .66, .52), vec3(.52, .33, .25), b) * mix(.85, 1.15, texture(uNoise, vec2(.71, band * 1.9)).g);
          vec3 ps = normalize(uSunTrue + vec3(0., .0, -.55) * dark); float lit = smoothstep(-.08, .9, dot(n, ps));
          vec2 rq = vec2(q.x, q.y / .21); float rr = length(rq); float ring = smoothstep(1.38, 1.43, rr) * (1. - smoothstep(2.24, 2.3, rr));
          ring *= .35 + .65 * texture(uNoise, vec2(rr * .62, .13)).r; ring *= 1. - .9 * smoothstep(.03, .0, abs(rr - 1.93));
          float front = step(q.y, 0.); float shade = 1. - .75 * (1. - smoothstep(.95, 1.05, length(vec2(q.x + .9 * sign(uSunDir.x) * -ax.x, q.y)))) * (1. - front);
          vec3 sun = mix(uSunCol * .105, vec3(.40, .36, .32), dark) * haze; c *= 1. - disc * dark * .96;
          c = mix(c, c * .62 + al * lit * sun, disc * (.25 + .75 * haze));
          float ra = ring * (disc > .5 ? front : 1.); c += vec3(.86, .74, .62) * sun * .55 * ra * shade;
        }
        // High cirrus drawn out by the wind.
        if (d.y > .015){
          vec2 p = d.xz / (d.y + .14); vec2 w = vec2(dot(p, WIND), dot(p, vec2(-WIND.y, WIND.x)));
          vec2 wp = w + .22 * (texture(uNoise, w * .045).rg - .5); float t = uTime * .0006;
          float a = texture(uNoise, vec2(wp.x * .035 - t, wp.y * .12)).r, e = texture(uNoise, vec2(wp.x * .11 - t * 2., wp.y * .52)).r;
          float dn = smoothstep(.50, 1.05, a * .72 + e * .42) * smoothstep(.015, .2, d.y); float mu = max(0., dot(d, uSunDir));
          vec3 cl = uSunCol * (.050 + .10 * pow(mu, 6.) + .55 * pow(mu, 60.)) + skyLut(vec3(0., 1., 0.), 4.) * .55; c = mix(c, cl, dn * .55);
        }
        float mu = dot(d, uSunDir); float edge = smoothstep(cos(.0062), cos(.0050), mu); if (uMoon < .5) c += uStormSun * 260. * edge * step(0., d.y + .004);
        else { vec3 mx = normalize(cross(vec3(0., 0., 1.), uSunDir)); vec2 mq = vec2(dot(d, mx), d.z) / .0105; float mr = length(mq), mp = fwidth(mr); c += vec3(1.5, 1.6, 1.75) * (1. - smoothstep(1. - mp, 1. + mp, mr)) * (.55 + .6 * texture(uNoise, mq * .09 + .3).r) * uMoon * step(0., mu) + vec3(.05, .06, .08) * exp(-max(0., mr - 1.) * .28) * step(0., mu); }
        c = storm(c, cameraPosition, d, 14000.);
        o = vec4(min(c, vec3(900.)), 1.); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 10;
  }
  /** a: the sun's angle along its path, radians. 0 and PI are the horizons, PI / 2 noon, beyond PI night.
   *  Once the sun is well down the moon, opposite it, becomes the key light. */
  setAngle(a) {
    const t = U.uSunTrue.value.set(Math.cos(a), Math.sin(a), 0), night = THREE.MathUtils.smoothstep(-t.y, .05, .16), moon = t.y < -.06, k = U.uSunDir.value;
    if (moon) k.set(-t.x, -t.y, 0); else k.copy(t).y = Math.max(t.y, -.06); k.normalize();
    const c = moon ? sunColor(k).map((v, i) => v * [.020, .028, .044][i] * night) : sunColor(k); this.base = c; U.uNight.value = night; U.uMoon.value = moon ? Math.max(night, .5) : 0; U.uStormSun.value.fromArray(c); U.uSunCol.value.fromArray(c);
    const u = this.lutPass.u, g = u.uGround.value, s = Math.max(0, k.y) / Math.PI, d = 1 - night; u.uMoonD.value.copy(k); u.uMoonK.value = moon ? .026 * night : 0;
    g.set(.50 * (c[0] * s + .35 * d), .33 * (c[1] * s + .35 * d), .19 * (c[2] * s + .35 * d)); const day = THREE.MathUtils.smoothstep(t.y, -.14, .06); g.multiplyScalar(.04 + .96 * day);
    U.uExposure.value = THREE.MathUtils.lerp(3.4, .235 / Math.max(.16, Math.min(1, .16 + .14 * THREE.MathUtils.smoothstep(t.y, 0, .24) + Math.max(0, t.y) * .75)), THREE.MathUtils.smoothstep(t.y, -.16, .02));
    this.lutPass.render(this.renderer, this.lut); this.irrPass.render(this.renderer, this.irr); this.renderer.setRenderTarget(null);
  }
  update(camera) { this.mesh.material.uniforms.uInvVP.value.copy(camera.matrixWorld).setPosition(0, 0, 0).multiply(camera.projectionMatrixInverse); }
}
