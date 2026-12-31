// Sand streaming past the camera inside a storm. Grains live in a box that wraps around the view.
import * as THREE from '../../vendor/three.module.min.js';
import { U, COMMON } from './common.js';
export class StormSand {
  constructor(scene, count = 1500) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const a = new Float32Array(count * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random(); g.setAttribute('iS', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = count;
    this.u = { ...U, uAmt: { value: 0 }, uOff: { value: new THREE.Vector3() }, uRel: { value: new THREE.Vector3() } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.u, side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `in vec4 iS; uniform vec3 uOff, uRel; out vec2 vQ; out float vA; const vec3 B = vec3(36., 14., 36.);
        void main(){ vec3 q = (fract(iS.xyz + uOff / B * (1. + 0. * iS.w)) - .5) * B; vec4 c = viewMatrix * vec4(cameraPosition + q, 1.); vec3 r = mat3(viewMatrix) * uRel * (.75 + .5 * iS.w); vec4 c2 = c + vec4(r * .030, 0.); vQ = position.xy; float d = length(q); vA = smoothstep(17., 9., d) * smoothstep(1.2, 3., -c.z);
          if (-c.z < .6 || -c2.z < .6){ gl_Position = vec4(2., 2., 2., 1.); return; } vec2 ax = c2.xy / c2.z - c.xy / c.z; float l = length(ax); ax = l > 1e-5 ? ax / l : vec2(1., 0.); vec4 e = mix(c, c2, position.x * .5 + .5); e.xy += vec2(-ax.y, ax.x) * position.y * (.006 + .014 * iS.w); gl_Position = projectionMatrix * e; }`,
      fragmentShader: `precision highp float; in vec2 vQ; in float vA; out vec4 o; ${COMMON} uniform float uAmt; void main(){ float a = vA * uAmt * (1. - vQ.y * vQ.y) * (1. - vQ.x * vQ.x) * .42; vec3 c = vec3(.95, .68, .44) * 1.15 * (uStormSun * .13 + irradiance(vec3(0., 1., 0.)) / PI + vec3(1., .86, .66) * uLampP.w * .03); o = vec4(c * a, a); }` }));
    this.mesh.frustumCulled = false; scene.add(this.mesh); this.off = [0, 0, 0];
  }
  /** wind and camera velocity in m/s; p: camera position in the world. */
  update(dt, amount, wind, vel, p) {
    this.mesh.visible = amount > .02; this.u.uAmt.value = amount; const w = [wind[0] * 1.1, .6, wind[2] * 1.1], B = [36, 14, 36];
    for (let i = 0; i < 3; i++) this.off[i] = (this.off[i] + w[i] * dt) % B[i]; this.u.uOff.value.set(...[0, 1, 2].map((i) => (((this.off[i] - p[i]) % B[i]) + B[i]) % B[i])); this.u.uRel.value.set(w[0] - vel[0], w[1] - vel[1], w[2] - vel[2]);
  }
}
