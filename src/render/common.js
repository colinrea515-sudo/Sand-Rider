// Uniforms and GLSL shared by every material: one sun, one sky, one haze model.
import * as THREE from '../../vendor/three.module.min.js';

export const U = {
  uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(1, 0.3, 0).normalize() }, uSunCol: { value: new THREE.Vector3(1, 1, 1) },
  uSky: { value: null }, uIrr: { value: null }, uNoise: { value: null },
  uShadow: { value: null }, uShadowMat: { value: new THREE.Matrix4() }, uShadowSpan: { value: 6 },
  uShadow2: { value: null }, uShadowMat2: { value: new THREE.Matrix4() }, // stones and plants, ~90 m around the view
  uTracks: { value: null }, uTrackC: { value: new THREE.Vector2() },
  uWash: { value: new THREE.Vector3() },        // x: repulsor downwash on plants
  uBike: { value: new THREE.Vector4() },       // relative position, w = clearance
  uBikeSun: { value: 1 },                       // is the bike itself in a dune's shadow
  uLod: { value: new THREE.Vector2() }, uSplit: { value: 1.9 },
  uExposure: { value: 1 }, uHaze: { value: 1 },
  uStorm: { value: new THREE.Vector4(-1e9, 1, 0, 260) }, uStormO: { value: new THREE.Vector3() }, uStormSun: { value: new THREE.Vector3() }, // front position downwind, depth, density, height; across offset, base height, shelter; sun outside it
  uSunTrue: { value: new THREE.Vector3(1, .3, 0) }, uMoon: { value: 0 },
  uCave: { value: new THREE.Vector4(0, -1e5, 0, 0) }, uCaveA: { value: new THREE.Vector2(1, 0) }, // nearest cave: position, on/off; cos and sin of its heading
  uLampP: { value: new THREE.Vector4() }, uLampD: { value: new THREE.Vector3(0, 0, -1) }, // headlight: position and brightness, direction
  uPost: { value: new THREE.Vector4() }, uNight: { value: 0 }, // light of the nearest outpost; 0 day to 1 night
};
export const WIND_GLSL = 'vec2(0.6, 0.8)';

export const COMMON = /* glsl */ `
#define PI 3.14159265
uniform float uTime; uniform vec3 uSunDir, uSunCol; uniform sampler2D uSky, uIrr, uNoise;
uniform highp sampler2DShadow uShadow; uniform mat4 uShadowMat; uniform float uShadowSpan;
uniform highp sampler2DShadow uShadow2; uniform mat4 uShadowMat2; uniform vec4 uBike; uniform float uBikeSun;
const vec2 WIND = ${WIND_GLSL};
vec2 skyUv(vec3 d){ float e = asin(clamp(d.y, -1., 1.)) / (PI * .5); return vec2(atan(d.z, d.x + 1e-7) / (2. * PI) + .5, .5 + .5 * sign(e) * sqrt(abs(e))); }
vec3 skyLut(vec3 d, float lod){ return textureLod(uSky, skyUv(d), lod).rgb; }
vec3 irradiance(vec3 n){ return textureLod(uIrr, vec2(atan(n.z, n.x + 1e-7) / (2. * PI) + .5, asin(clamp(n.y, -1., 1.)) / PI + .5), 0.).rgb; }
float hash12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

uniform float uHaze, uMoon; uniform vec4 uStorm; uniform vec3 uStormO, uStormSun, uSunTrue;
// A sandstorm is a wall of dust moving downwind. Its share of each view ray is worked out directly, so it costs one evaluation.
vec3 storm(vec3 col, vec3 ro, vec3 rd, float t){
  if (uStorm.z <= 0.) return col; vec2 cr = vec2(-WIND.y, WIND.x); float a = dot(rd.xz, WIND), s0 = dot(ro.xz, WIND), F = uStorm.x, B = F - uStorm.y; if (abs(a) < 1e-4) a = 1e-4;
  float ta = (F - s0) / a, tb = (B - s0) / a, t0 = max(min(ta, tb), 0.), t1 = min(max(ta, tb), t); if (t0 >= t1) return col;
  vec3 q = ro + rd * t0; float ac = dot(q.xz, cr) + uStormO.x, h = q.y - uStormO.y, out1 = smoothstep(0., 60., t0); // billows on the face of the wall
  vec2 u1 = vec2(ac / 2048., h / 900. - uTime * .010), u2 = vec2(ac / 512. + .3, h / 260. - uTime * .022); vec3 b1 = textureLod(uNoise, u1, 4.4).rgb, b2 = textureLod(uNoise, u2, 4.6).rgb; float bl = smoothstep(.2, .8, b1.r * .6 + b2.g * .4);
  if (t0 > 0.) t0 = min(t0 + (1. - bl) * 420. * out1 / max(.35, abs(a)), t1); t0 = max(t0, uStormO.z * 30.); if (t0 >= t1) return col;
  float w0 = (ac + (b2.b - .5) * 260.) * 3.14159265 / 2048., crest = .42 * abs(sin(w0 * 3. + 1.)) + .26 * abs(sin(w0 * 7. + 4.)) + .13 * abs(sin(w0 * 15. + 2.)); float H = uStorm.w * mix(1., .40 + .62 * crest, out1), y0 = max(0., mix(ro.y + rd.y * t0 - uStormO.y, h + (bl - .5) * 110., out1)), L = t1 - t0, k = rd.y * L / H; float dens = exp(-pow(y0 / H, 2.4)) * (abs(k) < 1e-3 ? 1. : (1. - exp(-max(k, -20.))) / k);
  float gust = mix(.65 + .7 * texture(uNoise, vec2(dot(ro.xz + rd.xz * min(t1, 60.), WIND) / 256. - uTime * .12, (ac) / 256.)).r, 1., out1), A = 1. - exp(-uStorm.z * gust * max(0., dens) * L);
  vec3 n = normalize(vec3(WIND.x, .35, WIND.y) + vec3(cr.x, 0., cr.y) * (b1.g + b2.r - 1.) * 1.8 + vec3(0., (b1.b + b2.b - 1.) * 1.8, 0.)); float mu = max(0., dot(rd, uSunDir));
  float lit = mix(.42, clamp(dot(n, uSunDir) * .55 + .45, 0., 1.) * mix(.7, 1.05, bl), out1); vec3 al = vec3(.60, .385, .225);
  vec3 c = al * (uStormSun * lit * (.115 + .22 * pow(mu, 5.)) + irradiance(vec3(0., 1., 0.)) / PI * mix(.55, .75, bl)); 
  return mix(col, c, A);
}
// Dust haze that thins with height, integrated exactly along the view ray, plus Rayleigh.
vec3 aerial(vec3 col, vec3 ro, vec3 rd, float t){
  const float H = 420.; float k = rd.y * t / H;
  float dens = exp(-max(ro.y + 40., -200.) / H) * (abs(k) < 1e-3 ? 1. : (1. - exp(-k)) / k);
  vec3 od = vec3(.92, 1., 1.16) * dens * t * uHaze / 9000. + vec3(5.8, 13.5, 33.1) * 1.4e-6 * t;
  vec3 ex = exp(-od);
  vec3 L = skyLut(normalize(vec3(rd.x, max(rd.y, .012), rd.z)), 2.);
  return storm(col * ex + L * (1. - ex), ro, rd, t);
}
// Shadow of the bike. The map hugs the bike, so it is sharp nearby and softens with distance like a real penumbra.
float bikeShadow(vec3 p, vec3 n){
  vec4 s = uShadowMat * vec4(p + n * .012, 1.); vec3 c = s.xyz * .5 + .5;
  if (any(lessThan(c.xy, vec2(0.))) || any(greaterThan(c.xy, vec2(1.))) || c.z < 0.) return 1.;
  float away = max(0., dot(uBike.xyz - p, uSunDir)); float r = (.012 + away * .0052) / uShadowSpan;
  float a = hash12(gl_FragCoord.xy) * 6.283, sum = 0.; c.z = min(c.z, .9999) - .0012;
  for (int i = 0; i < 12; i++){ float f = (float(i) + .5) / 12., th = a + float(i) * 2.39996; sum += texture(uShadow, vec3(c.xy + vec2(cos(th), sin(th)) * sqrt(f) * r, c.z)); }
  return sum / 12.;
}
float worldShadow(vec3 p, vec3 n){
  vec3 c = (uShadowMat2 * vec4(p + n * .10 + uSunDir * .05, 1.)).xyz * .5 + .5; vec2 e = abs(c.xy - .5) * 2.; float fade = smoothstep(.98, .82, max(e.x, e.y)); if (fade <= 0. || c.z > 1. || c.z < 0.) return 1.;
  float a = hash12(gl_FragCoord.xy + 7.) * 6.283, sum = 0.; for (int i = 0; i < 8; i++){ float f = (float(i) + .5) / 8., th = a + float(i) * 2.39996; sum += texture(uShadow2, vec3(c.xy + vec2(cos(th), sin(th)) * sqrt(f) * .0011, c.z - .0002)); }
  return mix(1., sum / 8., fade);
}
uniform vec4 uCave, uLampP, uPost; uniform vec2 uCaveA; uniform vec3 uLampD; uniform float uNight;
// Share of sky light that reaches a point inside the nearest cave.
float caveSky(vec3 p){ if (uCave.w < .5) return 1.; vec2 q = p.xz - uCave.xz; float x = q.x * uCaveA.x - q.y * uCaveA.y, t = (q.x * uCaveA.y + q.y * uCaveA.x) / 38.; if (abs(t) > 1.15 || p.y > uCave.y + 13.) return 1.;
  float in1 = 1. - smoothstep(11., 14., abs(x - 7. * sin(t * 2.6))), d = (1.03 - abs(t)) * 38.; return mix(1., .035 + .8 * exp(-max(0., d + 3.) / 7.), in1 * smoothstep(-4., 3., d)); }
// Headlight and outpost light.
vec3 lamps(vec3 p, vec3 n){ vec3 s = vec3(0.); if (uLampP.w > .001){ vec3 d = p - uLampP.xyz; float r = length(d); d /= r; float c = dot(d, uLampD); s += vec3(1., .86, .66) * uLampP.w * (smoothstep(.84, .99, c) + .10 * smoothstep(.3, .9, c)) * (.25 + .75 * max(0., dot(n, -d))) / (1. + r * r * .006); }
  if (uPost.w > .001){ vec3 d = uPost.xyz - p; float r = length(d); s += vec3(1., .55, .24) * uPost.w * (.35 + .65 * max(0., dot(n, d / r))) / (1. + r * r * .02); } return s; }
float D_GGX(float nh, float a){ float a2 = a * a, d = nh * nh * (a2 - 1.) + 1.; return a2 / (PI * d * d); }
float V_Smith(float nl, float nv, float a){ float a2 = a * a; return .5 / (nl * sqrt(nv * nv * (1. - a2) + a2) + nv * sqrt(nl * nl * (1. - a2) + a2) + 1e-5); }
vec3 F_Schlick(vec3 f0, float u){ return f0 + (1. - f0) * pow(clamp(1. - u, 0., 1.), 5.); } // rounding can push u past 1, and a negative base is NaN on many GPUs
`;

/** Full-screen pass helper. */
const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const cam = new THREE.Camera();
export class Pass {
  constructor(frag, uniforms = {}, opts = {}) {
    this.material = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms,
      vertexShader: 'out vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `precision highp float; in vec2 vUv; out vec4 o;\n${frag}`, ...opts });
    this.u = uniforms; this.mesh = new THREE.Mesh(tri, this.material); this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.mesh);
  }
  render(renderer, target) { renderer.setRenderTarget(target); renderer.render(this.scene, cam); }
}
export { tri };
