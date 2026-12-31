// Sand and rock. Heights come from the tile, everything finer than a metre from here.
import * as THREE from '../../vendor/three.module.min.js';
import { U, COMMON } from './common.js';

export function terrainMaterial(tex) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: { ...U, uRipple: { value: tex.ripple }, uGrain: { value: tex.grain }, uRock: { value: tex.rock } },
    vertexShader: /* glsl */ `
      in vec3 aGrid; in vec2 aH; in vec4 aN; in vec2 aS; in vec4 aM;
      uniform vec2 uLod; uniform float uSplit; out vec3 vP; out vec2 vN; out vec2 vS; out vec4 vM;
      void main(){
        float cell = modelMatrix[0][0], size = cell * 64.; vec2 xz = aGrid.xy * cell + vec2(modelMatrix[3][0], modelMatrix[3][2]);
        // Slide each vertex onto the parent level's surface before the tile is swapped for it.
        float d = distance(xz, uLod), far = uSplit * size * 2., m = smoothstep(.62, .97, d / far);
        vP = vec3(xz.x, mix(aH.x, aH.y, m) - aGrid.z * cell * 3., xz.y); vN = mix(aN.xy, aN.zw, m); vS = aS; vM = aM;
        gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
      }`,
    fragmentShader: /* glsl */ `precision highp float; in vec3 vP; in vec2 vN; in vec2 vS; in vec4 vM; out vec4 o; ${COMMON}
      uniform sampler2D uRipple, uGrain, uRock, uTracks; uniform vec2 uTrackC;
      vec3 rockN(vec3 p, vec3 n, float s, out float h){ // triplanar
        vec3 w = pow(abs(n), vec3(4.)); w /= w.x + w.y + w.z; vec3 a = texture(uRock, p.zy / s).rgb, b = texture(uRock, p.xz / s).rgb, c = texture(uRock, p.xy / s).rgb; h = a.b * w.x + b.b * w.y + c.b * w.z;
        a.rg = a.rg * 2. - 1.; b.rg = b.rg * 2. - 1.; c.rg = c.rg * 2. - 1.; return vec3(0., a.g, a.r) * w.x + vec3(b.r, 0., b.g) * w.y + vec3(c.r, c.g, 0.) * w.z; }
      void main(){
        vec3 N0 = normalize(vec3(vN.x, sqrt(max(.02, 1. - dot(vN, vN))), vN.y)), toC = cameraPosition - vP; float dist = length(toC); vec3 V = toC / dist;
        vec2 xz = vP.xz, w = vec2(dot(xz, WIND), dot(xz, vec2(-WIND.y, WIND.x))); // wind frame
        vec3 big = texture(uNoise, xz / 1280.).rgb, mid = texture(uNoise, xz / 256.).rgb, sml = texture(uNoise, w / 32.).rgb;
        float lee = vM.g, curv = vM.b * 2. - 1.;

        // --- Sand
        float calm = smoothstep(.875, .945, N0.y) * (1. - lee * .9);           // ripples cannot hold on a slip face
        float mix1 = smoothstep(.35, .65, mid.g * .6 + sml.r * .4);
        vec3 r1 = texture(uRipple, w / 8.).rgb, r2 = texture(uRipple, (w + 11.3) / 32.).rgb;
        vec2 t = ((r1.rg * 2. - 1.) * mix(.62, .26, mix1) + (r2.rg * 2. - 1.) * mix(.16, .60, mix1)) * calm * mix(.55, 1., mid.g);
        // Slip faces: thin tongues of avalanched sand running downhill.
        vec2 dn = normalize(vN + 1e-4), sf = vec2(dot(xz, dn), dot(xz, vec2(-dn.y, dn.x)));
        float av = texture(uNoise, vec2(sf.y / 16., sf.x / 128.)).g; t += vec2(0., (av - .5) * .30) * lee;
        t += (sml.rg - .5) * .10;
        // Wakes left by the speeder: ripples smoothed away, a shallow trough, sand thrown up at the sides
        vec2 tk = vec2(0.), te = abs(xz - uTrackC); float tf = 1. - smoothstep(108., 122., max(te.x, te.y));
        if (tf > 0. && dist < 260.){ vec2 u = xz / 256.; const float px = 1.5 / 2048.; tk = texture(uTracks, u).rg * tf; vec2 k = vec2(-1., 1.35);
          float hx = dot(texture(uTracks, u + vec2(px, 0.)).rg - texture(uTracks, u - vec2(px, 0.)).rg, k), hz = dot(texture(uTracks, u + vec2(0., px)).rg - texture(uTracks, u - vec2(0., px)).rg, k);
          t *= 1. - .88 * max(tk.r, tk.g * .7); vec2 g = -vec2(hx, hz) * .34 * tf; t += vec2(dot(g, WIND), dot(g, vec2(-WIND.y, WIND.x))); }
        float near = 1. - smoothstep(3., 26., dist); vec3 gr = texture(uGrain, w * 1.0).rgb; t += (gr.rg * 2. - 1.) * .55 * near;
        vec3 N = normalize(N0 + vec3(t.x * WIND.x - t.y * WIND.y, 0., t.x * WIND.y + t.y * WIND.x));
        float rh = mix(r1.b, r2.b, mix1);
        vec3 alb = mix(vec3(.605, .372, .200), vec3(.500, .262, .118), smoothstep(.30, .80, big.r));
        alb = mix(alb, vec3(.685, .478, .292), smoothstep(.45, .95, mid.r) * .55);
        alb *= 1. + .16 * clamp(curv, -1., 1.);                                // fine pale grains gather on crests
        alb = mix(alb, alb * vec3(.80, .74, .70), (1. - rh) * calm * .55 * (1. - smoothstep(20., 160., dist))); // coarse dark grains lie in troughs
        alb *= .94 + .12 * sml.g; alb *= 1. + (gr.b - .5) * .55 * near;
        alb *= 1. - .18 * tk.r + .05 * tk.g;                                   // damper, darker sand shows in the trough
        float rough = .62;
        // --- Salt: a pale crust split into plates, edges curled up
        if (vM.a > .01){
          float fade = 1. - smoothstep(60., 260., dist); vec2 q = xz / 2.5 + (mid.rg - .5) * 1.6, c0 = floor(q), f = q - c0; float d1 = 9., d2 = 9., id = 0.; vec2 g1 = vec2(0.), g2 = vec2(0.);
          if (fade > 0.) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){ vec2 b = vec2(i, j), c = mod(c0 + b, 512.); float h = hash12(c); vec2 r = b + vec2(h, hash12(c + 71.)) * .86 + .07 - f; float d = dot(r, r); if (d < d1){ d2 = d1; g2 = g1; d1 = d; g1 = r; id = h; } else if (d < d2){ d2 = d; g2 = r; } }
          vec2 ax = normalize(g2 - g1 + 1e-5); float e = dot(.5 * (g1 + g2), ax), ridge = (1. - smoothstep(.02, .13, e)) * fade, crack = (1. - smoothstep(.0, .022, e)) * fade;
          vec3 sc = mix(vec3(.66, .59, .50), vec3(.80, .77, .71), smoothstep(.3, .7, mid.g * .6 + sml.g * .4)) * (.93 + .14 * id * fade); sc = mix(sc, vec3(.52, .40, .29), smoothstep(.62, .9, big.g) * .5); sc *= 1. + .07 * ridge - .40 * crack; sc *= 1. + (gr.b - .5) * .3 * near;
          vec2 gs = ax * (smoothstep(.13, .06, e) - smoothstep(.05, .01, e) * 1.6) * .20 * fade; vec3 Ns = normalize(N0 + vec3(gs.x + (gr.r - .5) * .4 * near, 0., gs.y + (gr.g - .5) * .4 * near)); float k = smoothstep(.25, .75, vM.a + (mid.b - .5) * .5 + (sml.r - .5) * .3);
          N = normalize(mix(N, Ns, k)); alb = mix(alb, sc, k); rough = mix(rough, .46, k); }

        // --- Rock, sharpened against the sand by its own relief, with drifts lying on the ledges
        float rock = 0.; 
        if (vM.r > .01){
          float h1, h2; vec3 a = rockN(vP, N0, 8., h1), b = rockN(vP, N0, 64., h2);
          float ledge = smoothstep(.80, .93, N0.y + (sml.g - .5) * .16 + (h2 - .5) * .14);
          rock = smoothstep(.36, .62, vM.r + (h2 - .5) * .5 + (h1 - .5) * .16) * (1. - ledge * .88);
          float y = vP.y + (mid.r - .5) * 26. + (h2 - .5) * 5.; float s1 = texture(uNoise, vec2(.21, y / 230.)).r, s2 = texture(uNoise, vec2(.63, y / 46.)).g;
          vec3 rc = mix(vec3(.270, .128, .078), vec3(.470, .290, .180), smoothstep(.25, .8, s1)); rc = mix(rc, vec3(.150, .082, .060), smoothstep(.55, .85, s2) * .6);
          rc *= .55 + .55 * h2 + .28 * h1; vec3 Nr = normalize(N0 + a * .55 * (1. - smoothstep(60., 420., dist)) + b * .95);
          N = normalize(mix(N, Nr, rock)); alb = mix(alb, rc, rock); rough = mix(rough, .72, rock);
        }

        // --- Light
        float el = asin(clamp(uSunDir.y, -1., 1.)), hz = (uSunDir.x > 0. ? vS.x : vS.y) * PI * .5;
        float sun = smoothstep(-.010, .026, el - hz); float bs = 1.; vec3 dB = vP - uBike.xyz;
        if (sun > 0.) bs = bikeShadow(vP, N0) * (dist < 240. ? worldShadow(vP, N0) : 1.);
        float gl = smoothstep(0., .10, dot(N0, uSunDir)); sun *= gl;
        float nl = max(0., dot(N, uSunDir)), nv = clamp(dot(N, V), .03, 1.); vec3 Hh = normalize(uSunDir + V); float nh = max(0., dot(N, Hh)), vh = max(0., dot(V, Hh));
        // Oren-Nayar: sand is matte and throws light back toward the sun.
        float s = dot(uSunDir, V) - nl * nv, on = .74 + .26 * s / (s > 0. ? max(nl, nv) : 1.);
        vec3 dif = alb / PI * nl * clamp(on, .4, 1.25);
        float a = rough * rough; float spec = D_GGX(nh, a) * V_Smith(nl, nv, a) * nl; vec3 F = F_Schlick(vec3(.035), vh);
        // Quartz facets that flash one at a time
        vec3 g2 = texture(uGrain, w * 1.0 * 2. + .37).rgb; vec3 fn = normalize(N + vec3(g2.r - .5, 0., g2.g - .5) * 3.2); float gli = pow(max(0., dot(fn, Hh)), 380.) * near * (1. - rock) * smoothstep(.62, .8, g2.b);
        vec3 col = uSunCol * sun * bs * (dif + spec * F * .8 + gli * .9 * nl);
        float vis = 1. - .42 * (sin(vS.x * PI * .5) + sin(vS.y * PI * .5)); vis *= 1. - .35 * max(0., -curv);
        float under = exp(-dot(dB.xz, dB.xz) / 1.5) * exp(-uBike.w * .55); vis *= 1. - .62 * under;
        float micro = mix(1., .72 + .28 * rh, calm * (1. - smoothstep(10., 120., dist)));
        vec3 amb = irradiance(N) * vis * micro;
        // Light bounced between sunlit faces: what keeps dune shadows warm.
        amb += uSunCol * max(.12, uSunDir.y) * alb * .16 * (1.25 - N0.y) + uSunCol * alb * (1. - vis) * .05;
        col += alb / PI * (amb * caveSky(vP) + lamps(vP, N));

        // --- Sand carried in sheets just above the surface, thickest where wind crosses a crest
        float gust = texture(uNoise, vec2(w.x / 256. - uTime * .030, w.y / 256.)).r; vec2 sw = vec2(w.x / 64. - uTime * .19, w.y / 16.);
        float st = texture(uNoise, sw).b * texture(uNoise, sw * vec2(2., 1.) + vec2(-uTime * .11, .31)).b;
        float graz = pow(1. - clamp(dot(N0, V), 0., 1.), 2.); float blow = smoothstep(.20, .62, st) * smoothstep(.42, .75, gust) * (.12 + .9 * smoothstep(.02, .5, curv)) * (1. - lee) * graz * (1. - smoothstep(300., 900., dist));
        vec3 dust = vec3(.66, .46, .30) * (uSunCol * max(sun, .06) * (.10 + .24 * pow(max(0., -dot(V, uSunDir)), 5.)) + irradiance(vec3(0., 1., 0.)) / PI);
        col = mix(col, dust, clamp(blow * .62, 0., .7));
        o = vec4(aerial(col, cameraPosition, -V, dist), 1.);
      }` });
}
