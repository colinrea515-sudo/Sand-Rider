// Physically based material for the bike and rider: painted metal, bare metal, cloth, glow.
import * as THREE from '../../vendor/three.module.min.js';
import { U, COMMON } from './common.js';

export function objectMaterial(tex, glow, opts = {}) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: { ...U, uRock: { value: tex.rock }, uGrain: { value: tex.grain }, uGlow: glow }, ...opts,
    vertexShader: /* glsl */ `in vec3 color; in vec4 aMat;
      #ifdef SKIN
      in vec3 aRest, aRestN; // texture and dust stay fixed to the cloth while it bends
      #endif
      out vec3 vP, vN, vL, vLN, vC; out vec4 vM; out vec2 vT;
      void main(){ vec4 p = modelMatrix * vec4(position, 1.); vP = p.xyz; vN = mat3(modelMatrix) * normal; vL = position; vLN = normal; vC = color; vM = aMat; vT = uv;
      #ifdef SKIN
      vL = aRest; vLN = aRestN;
      #endif
      #ifdef LOOSE
      vN = normalize(vN); vL = position * .5; // unit shapes, scaled by their matrix
      #endif
      gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: /* glsl */ `precision highp float; in vec3 vP, vN, vL, vLN, vC; in vec4 vM; in vec2 vT; out vec4 o; ${COMMON}
      uniform mat4 modelMatrix;
      uniform sampler2D uRock, uGrain; uniform vec4 uGlow;
      vec3 tri(sampler2D t, vec3 p, vec3 n){ vec3 w = pow(abs(n), vec3(4.)); w /= w.x + w.y + w.z; return texture(t, p.zy).rgb * w.x + texture(t, p.xz).rgb * w.y + texture(t, p.xy).rgb * w.z; }
      void main(){
        vec3 V = cameraPosition - vP; float dist = length(V); V /= dist; vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N; vec3 L0 = normalize(vLN);
        // vM: roughness, metalness, glow channel, surface kind (0 bare, 1 painted panel, 2 cloth)
        float rough = vM.x, metal = vM.y; vec3 alb = vC; float kind = vM.w;
        vec3 g1 = tri(uNoise, vL * .9, L0), g2 = tri(uNoise, vL * 3.7 + .3, L0), rk = tri(uRock, vL * .55, L0); float ao = 1.;
        if (kind > .5 && kind < 1.5){
          vec2 c = abs(fract(vT + .5) - .5), wd = fwidth(vT); vec2 ln = smoothstep(vec2(.5) - wd * .9 - vec2(.006, .010), vec2(.5) - vec2(.004, .006), c); float seam = max(ln.x, ln.y);
          float chip = smoothstep(.66, .74, g2.g * .55 + g1.r * .45 + seam * .10 + (.5 - rk.b) * .12);
          float worn = smoothstep(.35, .85, g1.g); alb *= mix(1.06, .80, worn * .6); rough = mix(rough, rough + .18, worn);
          alb = mix(alb, vec3(.33, .30, .28), chip); metal = mix(metal, .85, chip); rough = mix(rough, .48, chip);
          alb *= 1. - seam * .82; ao *= 1. - seam * .6;
        } else if (kind > 1.5){
          vec3 f = tri(uRock, vL * 1.4, L0); N = normalize(N + (mat3(modelMatrix) * vec3(f.r - .5, f.g - .5, f.r - f.g)) * .45); alb *= .72 + .5 * g2.g * .6 + .16 * g1.r; 
        } else { rough = clamp(rough + (g2.g - .5) * .35, .12, 1.); alb *= .78 + .4 * g1.r; }
        // Desert dust settles on anything facing up and collects low on the machine.
        float cs = caveSky(vP); float set = smoothstep(.15, .95, N.y) * smoothstep(.30, .75, g1.r * .5 + g2.r * .5) * .55 + smoothstep(.12, -.35, vL.y) * .35 * smoothstep(.3, .7, g2.g);
        if (kind > 1.5) set *= .35; if (vM.z < .5){ alb = mix(alb, vec3(.50, .33, .19), set); rough = mix(rough, .92, set); metal *= 1. - set; }
        vec3 f0 = mix(vec3(.04), alb, metal), da = alb * (1. - metal);
        float nl = max(0., dot(N, uSunDir)), nv = clamp(dot(N, V), .02, 1.); vec3 H = normalize(uSunDir + V); float a = max(.03, rough * rough);
        float sh = nl > 0. ? bikeShadow(vP, N * 1.4) * uBikeSun * worldShadow(vP, N) : 0.; vec3 F = F_Schlick(f0, max(0., dot(V, H)));
        vec3 col = uSunCol * nl * sh * (da / PI * (1. - F) + D_GGX(max(0., dot(N, H)), a) * V_Smith(nl, nv, a) * F);
        if (kind > 1.5) col += uSunCol * sh * alb * .05 * pow(1. - nv, 3.);
        ao *= mix(.42, 1., smoothstep(-1., .5, N.y + vL.y * .7)); // crude self-occlusion: undersides see the bike and the ground
        col += da / PI * (irradiance(N) * ao * cs + lamps(vP, N) * step(1.6, distance(vP, uLampP.xyz)));
        vec3 R = reflect(-V, N); vec3 env = skyLut(R, rough * 6.), Fe = f0 + (max(vec3(1. - rough), f0) - f0) * pow(1. - nv, 5.); col += env * Fe * ao * (1. - rough * .35) * cs;
        if (vM.z > .5){ float g = vM.z < 1.5 ? uGlow.x : vM.z < 2.5 ? uGlow.y : vM.z < 3.5 ? uGlow.z : uGlow.w; col = col * .2 + vC * g * (vM.z > 1.5 && vM.z < 2.5 ? smoothstep(.0, 1.4, 1. - length(vL.xy - vec2(sign(vL.x) * .55, .06)) / .172) * 1.6 + .08 : 1.); }
        o = vec4(aerial(col, cameraPosition, -V, dist), 0.); // alpha 0 marks pixels that move with the camera
      }` });
}
