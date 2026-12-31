// Shows the places near the view, seats them on the ground, and keeps the cave and outpost lights current.
import * as THREE from '../../vendor/three.module.min.js';
import { U, COMMON } from './common.js';
import { placeModel, preparePlaces } from './placeModels.js';
import { placesNear, groundAt, KINDS } from '../world/places.js';
import { skyline } from '../world/scatter.js';

const material = (tex) => new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { ...U, uRock: { value: tex.rock }, uGrain: { value: tex.grain }, uLine: { value: new THREE.Vector2() } },
  vertexShader: /* glsl */ `in vec3 color; in vec4 aMat; in float aSky; out vec3 vP, vN, vL, vLN, vC; out vec4 vM; out vec2 vT; out float vS;
    void main(){ vec4 p = modelMatrix * vec4(position, 1.); vP = p.xyz; vN = mat3(modelMatrix) * normal; vL = position; vLN = normal; vC = color; vM = aMat; vT = uv; vS = aSky; gl_Position = projectionMatrix * viewMatrix * p; }`,
  fragmentShader: /* glsl */ `precision highp float; in vec3 vP, vN, vL, vLN, vC; in vec4 vM; in vec2 vT; in float vS; out vec4 o; ${COMMON}
    uniform mat4 modelMatrix; uniform sampler2D uRock, uGrain; uniform vec2 uLine;
    vec3 tri(sampler2D t, vec3 p, vec3 w){ return texture(t, p.zy).rgb * w.x + texture(t, p.xz).rgb * w.y + texture(t, p.xy).rgb * w.z; }
    vec3 bump(vec3 p, vec3 w){ vec3 a = texture(uRock, p.zy).rgb * 2. - 1., b = texture(uRock, p.xz).rgb * 2. - 1., c = texture(uRock, p.xy).rgb * 2. - 1.; return vec3(0., a.g, a.r) * w.x + vec3(b.r, 0., b.g) * w.y + vec3(c.r, c.g, 0.) * w.z; }
    void main(){
      vec3 V = cameraPosition - vP; float dist = length(V); V /= dist; vec3 L0 = normalize(vLN); if (!gl_FrontFacing) L0 = -L0; vec3 w = pow(abs(L0), vec3(5.)); w /= w.x + w.y + w.z; float kind = vM.w, rough = vM.x, metal = vM.y, ao = vS, fine = 1. - smoothstep(40., 300., dist);
      vec3 g1 = tri(uNoise, vL / 23., w), g2 = tri(uNoise, vL / 5.3 + .3, w), rk = tri(uRock, vL / 7., w), alb = vC, L = L0;
      if (kind < .5){ // stone, with bedding planes
        float bed = texture(uNoise, vec2(.31, (vL.y + g1.r * 3.) / 19.)).g; alb *= mix(.62, 1.30, rk.b) * mix(.82, 1.15, bed); alb = mix(alb, alb * vec3(.66, .58, .55), smoothstep(.55, .8, g1.g) * .7);
        L = normalize(L0 + bump(vL / 11., w) * .9 + bump(vL / 3.1, w) * .5 + bump(vL / 1.3 + .4, w) * .35 * fine);
      } else if (kind < 1.5){ // hull plating: overlapping panels, streaked and rusted
        vec2 c = abs(fract(vT + vec2(0., .5 * step(.5, fract(vT.x * .5)))) - .5), fw = fwidth(vT); vec2 ln = smoothstep(vec2(.5) - fw - vec2(.012, .016), vec2(.5) - vec2(.004), c); float seam = max(ln.x, ln.y), cell = hash12(floor(vT + vec2(0., .5 * step(.5, fract(vT.x * .5)))) + 3.);
        alb *= .72 + .5 * cell; float streak = texture(uNoise, vec2(vT.x * .35, vL.y / 60.)).r, rust = smoothstep(.46, .70, g1.r * .5 + g2.g * .32 + streak * .22 + seam * .10); alb = mix(alb, mix(vec3(.21, .075, .03), vec3(.34, .15, .06), g2.r), rust); metal *= 1. - rust * .9; rough = mix(rough + (g2.r - .5) * .3, .9, rust); alb *= 1. - seam * .7; 
        L = normalize(L0 + bump(vL / 5., w) * .22 + bump(vL / 1.3, w) * .16 * rust * fine);
      } else if (kind < 2.5){ // plaster: patched, stained from below
        alb *= mix(.80, 1.10, g1.g) * mix(.9, 1.06, g2.r); alb = mix(alb, vec3(.42, .27, .16), smoothstep(3.2, -.5, vL.y + g1.r * 2.) * .7); L = normalize(L0 + bump(vL / 3., w) * .16); 
      } else { alb *= .7 + .6 * g2.g; rough = clamp(rough + (g2.r - .5) * .3, .12, 1.); L = normalize(L0 + bump(vL / 2., w) * .10 * step(.3, rough)); }
      vec3 N = normalize(mat3(modelMatrix) * L), Ng = normalize(mat3(modelMatrix) * L0);
      // Sand lies on whatever faces up and banks against the foot of things.
      float sand = smoothstep(.55, .86, N.y + (g2.g - .5) * .35) * smoothstep(.15, .5, vS) * .92; sand = max(sand, smoothstep(1.1, .1, vL.y + (g1.r - .5) * 2.4) * .55 * smoothstep(.1, .4, vS)); if (vM.z > .5) sand = 0.; if (rough < .3) sand *= .45;
      alb = mix(alb, vec3(.56, .335, .175) * (.9 + .2 * g2.r), sand); rough = mix(rough, .8, sand); metal *= 1. - sand;
      vec3 f0 = mix(vec3(.04), alb, metal), da = alb * (1. - metal); float nl = max(0., dot(N, uSunDir)), nv = clamp(dot(N, V), .03, 1.), a = max(.05, rough * rough); vec3 H = normalize(uSunDir + V);
      float el = asin(clamp(uSunDir.y, -1., 1.)), hz = (uSunDir.x > 0. ? uLine.x : uLine.y) - clamp(vL.y, 0., 30.) * .002, sh = smoothstep(-.010, .026, el - hz) * smoothstep(-.05, .10, dot(Ng, uSunDir));
      if (sh > 0. && nl > 0.) sh *= bikeShadow(vP, Ng) * (dist < 240. ? min(1., worldShadow(vP, Ng * 1.6)) : smoothstep(.05, .35, vS));
      vec3 F = F_Schlick(f0, max(0., dot(V, H))), col = uSunCol * nl * sh * (da / PI * (1. - F) + D_GGX(max(0., dot(N, H)), a) * V_Smith(max(nl, .01), nv, a) * F);
      float open = mix(.035, 1., ao); col += da / PI * (irradiance(N) * open + uSunCol * max(.12, uSunDir.y) * vec3(.55, .33, .17) * .30 * (1. - N.y) * open + lamps(vP, N));
      vec3 R = reflect(-V, N); col += skyLut(R, max(1., rough * 6.)) * (f0 + (max(vec3(1. - rough), f0) - f0) * pow(1. - nv, 5.)) * open * (1. - rough * .4);
      if (vM.z > .5){ float t = vM.z < 1.5 ? .35 + 1.6 * uNight : vM.z < 2.5 ? 7. * pow(.5 + .5 * sin(uTime * 2.1), 6.) + .3 : .10 + .8 * max(uNight, 1. - smoothstep(.0, .4, vS)) * (.75 + .25 * sin(uTime * .7 + vL.z)); col = col * .3 + vC * t; }
      o = vec4(aerial(col, cameraPosition, -V, dist), 1.);
    }` });

const RANGE = 7000, UP = new THREE.Vector3(0, 1, 0);
export class PlaceRenderer {
  constructor(scene, shadowScene, tex) { this.scene = scene; this.shadows = shadowScene; this.tex = tex; this.flat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false }); this.live = new Map(); this.near = []; this.t = 9; this.ready = false; preparePlaces(KINDS).then(() => (this.ready = true)); }
  add(p) {
    const { geometry: g, seats, id } = placeModel(p.kind); let geo = g; // independent parts follow the ground under them
    if (seats.length > 1) { const dy = seats.map((s) => (s ? groundAt(p, ...s) : 0)), a = g.attributes.position.array.slice(); for (let i = 0; i < id.length; i++) a[i * 3 + 1] += dy[id[i]]; geo = new THREE.BufferGeometry(); for (const n in g.attributes) geo.setAttribute(n, g.attributes[n]); geo.setIndex(g.index); geo.setAttribute('position', new THREE.BufferAttribute(a, 3)); }
    const m = material(this.tex); m.uniforms.uLine.value.set(...skyline(p.x, p.y + 1, p.z));
    const mesh = new THREE.Mesh(geo, m), cast = new THREE.Mesh(geo, this.flat); mesh.quaternion.setFromAxisAngle(UP, p.yaw); cast.quaternion.copy(mesh.quaternion); this.scene.add(mesh); this.shadows.add(cast); return { p, mesh, cast, own: geo !== g };
  }
  /** x, z: view position in the world. */
  update(dt, x, z, origin) {
    if (!this.ready) return;
    if ((this.t += dt) > .5) { this.t = 0; this.near = placesNear(x, z, RANGE); const keep = new Set(this.near.map(({ p }) => p.id)); for (const [k, l] of this.live) if (!keep.has(k) && Math.hypot(l.p.x - x, l.p.z - z) > RANGE + 400) { this.scene.remove(l.mesh); this.shadows.remove(l.cast); l.mesh.material.dispose(); if (l.own) l.mesh.geometry.dispose(); this.live.delete(k); } const next = this.near.find(({ p }) => !this.live.has(p.id)); if (next) { this.live.set(next.p.id, this.add(next.p)); if (this.near.some(({ p }) => !this.live.has(p.id))) this.t = .45; } }
    for (const { p, mesh, cast } of this.live.values()) { mesh.position.set(p.x - origin.x, p.y, p.z - origin.z); mesh.updateMatrixWorld(true); cast.position.copy(mesh.position); cast.updateMatrixWorld(true); cast.visible = Math.hypot(p.x - x, p.z - z) < 260; }
    let cave = null, post = null, cd = 900, pd = 900; for (const { p } of this.live.values()) { const d = Math.hypot(p.x - x, p.z - z); if (p.kind === 'cave' && d < cd) { cd = d; cave = p; } if (p.kind === 'outpost' && d < pd) { pd = d; post = p; } }
    this.cave = cave; if (cave) { U.uCave.value.set(cave.x - origin.x, cave.y, cave.z - origin.z, 1); U.uCaveA.value.set(Math.cos(cave.yaw), Math.sin(cave.yaw)); } else U.uCave.value.w = 0;
    if (post) U.uPost.value.set(post.x - origin.x, post.y + 9, post.z - origin.z, 9 * U.uNight.value); else U.uPost.value.w = 0;
  }
}
