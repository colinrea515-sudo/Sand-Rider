import * as THREE from '../vendor/three.module.min.js';
import { U } from './render/common.js';
import { Sky } from './render/sky.js';
import { terrainMaterial } from './render/terrainMaterial.js';
import { Pipeline } from './render/pipeline.js';
import { Dust, SandEmitter } from './render/dust.js';
import { TerrainSystem } from './world/terrainSystem.js';
import { height } from './world/terrain.js';
import { solidIndex } from './world/scatter.js';
import { ScatterRenderer } from './render/scatterRenderer.js';
import { PlaceRenderer } from './render/placeRenderer.js';
import { StormSand } from './render/stormSand.js';
import { Weather, STORM } from './world/weather.js';
import { Journal } from './game/journal.js';
import { WIND } from './world/terrain.js';
import { placeSolids, caveDepth } from './world/places.js';
import { Tracks } from './render/tracks.js';
import { Speeder } from './physics/speeder.js';
import { SpeederModel } from './vehicle/speederModel.js';
import { ChaseCamera, MODES } from './game/camera.js';
import { Input } from './game/input.js';
import { Hud } from './game/hud.js';

const SPAWN = { x: 12881, z: -3829, heading: Math.atan2(0.6, -0.8) }; // on a crest, facing downwind
const REBASE = 1280; // origin moves in steps every sand texture period divides
const ground = (x, z) => height(x, z);
const canvas = document.querySelector('#view'), hud = new Hud();

/** Boulders and the solid parts of places, refreshed every few metres. */
function worldSolids() { const rocks = solidIndex(); let lx = 1e9, lz = 1e9, near = []; return (x, z) => { if (Math.abs(x - lx) + Math.abs(z - lz) > 6) { lx = x; lz = z; near = placeSolids(x, z); } const r = rocks(x, z); return near.length ? r.concat(near) : r; }; }

async function texture(name) {
  const t = await new THREE.TextureLoader().loadAsync(new URL(`../assets/${name}.png`, import.meta.url).href);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; t.flipY = false; return t;
}

async function boot() {
  let renderer; try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false }); } catch { return hud.fail('This game needs WebGL 2. Turn on hardware acceleration in your browser, or try another browser.'); }
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.info.autoReset = true; renderer.setClearColor(0, 0); renderer.shadowMap.enabled = false; renderer.sortObjects = true;
  const touch = matchMedia('(pointer: coarse)').matches, names = ['ripple', 'grain', 'rock', 'noise', 'puff']; let done = 0;
  const tex = Object.fromEntries(await Promise.all(names.map(async (n) => { const t = await texture(n); hud.progress(++done / names.length * .3); return [n, t]; }))); U.uNoise.value = tex.noise;
  const scene = new THREE.Scene(); scene.matrixWorldAutoUpdate = false;
  const sky = new Sky(renderer); scene.add(sky.mesh);
  const split = touch ? 1.5 : 1.9; U.uSplit.value = split; const terrain = new TerrainSystem(scene, terrainMaterial(tex), { split, viewDist: touch ? 9000 : 13000, cache: touch ? 380 : 620 });
  const model = new SpeederModel(tex), dust = new Dust(tex), sand = new SandEmitter(dust, ground); scene.add(model.group, model.scarf.mesh);
  const pipe = new Pipeline(renderer), cam = new ChaseCamera(ground), bike = new Speeder({ solids: worldSolids() }), scatter = new ScatterRenderer(scene, tex, { scale: touch ? .65 : 1 }), tracks = new Tracks(renderer), origin = { x: 0, z: 0 }, places = new PlaceRenderer(scene, scatter.shadowScene, tex), weather = new Weather(), storm = new StormSand(dust.scene, touch ? 700 : 1500), journal = new Journal(document.querySelector('#compass'), (m, t) => hud.note(m, t));

  const G = { weather, journal, storm, places, scatter, tracks, bike, cam, terrain, pipe, dust, sky, model, origin, scene, renderer, hud, U, running: false, paused: false, frames: 0, stats: { jump: 0 } };
  const rebase = (force) => { const x = Math.round(cam.p[0] / REBASE) * REBASE, z = Math.round(cam.p[2] / REBASE) * REBASE; if (!force && Math.abs(cam.p[0] - origin.x) < REBASE && Math.abs(cam.p[2] - origin.z) < REBASE) return; const dx = x - origin.x, dz = z - origin.z; if (!dx && !dz) return; origin.x = x; origin.z = z; dust.shift(dx, dz); model.scarf.shift(dx, dz); pipe.shift(dx, dz); };
  G.place = (x, z, h = 0, v = 0) => { bike.place(x, z, h, v); cam.snap(bike); cam.p = [...bike.p]; model.scarf.fresh = true; rebase(true); sand.last = null; tracks.last = null; pipe.first = true; };
  let shelter = 0, lampOn = 0, baked = 1e9; const bakeSky = (force) => { const a = weather.angle; if (!force && Math.abs(a - baked) < .0021) return; baked = a; sky.setAngle(a); }; G.bakeSky = bakeSky; bakeSky(true);
  /** Weather and light that follow the bike's position. */
  const air = (dt) => {
    const sh = caveDepth(places.cave, bike.p[0], bike.p[2]); shelter += (sh - shelter) * Math.min(1, dt * 1.5); weather.update(dt, bike.p[0], bike.p[2], shelter, G.running && input.k.has('KeyT') ? 90 : 1); bakeSky(); bike.wind = weather.wind;
    const S = weather.storm, k = weather.inside, dim = 1 - .82 * k; U.uHaze.value = weather.haze; U.uSunCol.value.copy(U.uStormSun.value).multiplyScalar(dim); U.uStorm.value.set(S ? S.front - origin.x * WIND.x - origin.z * WIND.z : -1e9, STORM.depth, S ? STORM.density : 0, STORM.height);
    U.uStormO.value.set((((-origin.x * WIND.z + origin.z * WIND.x) % 2048) + 2048) % 2048, bike.p[1] - Math.max(0, bike.clearance) - 6, shelter);
    const on = Math.max(U.uNight.value, k * .7, shelter), ex = U.uExposure.value; lampOn += (on - lampOn) * Math.min(1, dt * 2); G.lit = lampOn;
    storm.update(dt, k * (1 - shelter), [WIND.x * STORM.wind, 0, WIND.z * STORM.wind], bike.v, cam.p); model.glow.value.multiplyScalar(Math.min(1, (.6 / ex) ** .7));
    const m = model.group.matrixWorld; U.uLampP.value.set(0, .05, -1.9, 1).applyMatrix4(m).setW(lampOn * 8 / ex); U.uLampD.value.set(0, -.10, -1).transformDirection(m);
    if (G.running) for (const e of weather.events) hud.note({ coming: 'Sandstorm coming from the north-west. Outrun it, or find a cave', hit: 'Inside the storm', passed: 'The storm has passed', outran: 'You outran the storm', gone: 'The storm has died away' }[e], 5); weather.events.length = 0;
  }; 
  const saved = await new Promise((r) => { const h = self.claude?.hot; if (h?.ready) { h.ready((d) => r(d)); setTimeout(() => r(null), 400); } else r(h?.data); });
  if (saved?.hour) { weather.hour = saved.hour; weather.day = saved.day; bakeSky(true); } if (saved?.p) { G.place(saved.p[0], saved.p[1], saved.h || 0); G.restored = true; } else G.place(SPAWN.x, SPAWN.z, SPAWN.heading);
  self.claude?.hot?.snapshot?.(() => ({ hour: weather.hour, day: weather.day, p: [bike.p[0], bike.p[2]], h: Math.atan2(bike.fwd[0], -bike.fwd[2]) }));

  const input = new Input(canvas, { onLook: (x, y) => cam.drag(x, y), onKey: (c) => { if (c === 'KeyC' && G.running) { cam.mode = (cam.mode + 1) % MODES.length; hud.note(`${MODES[cam.mode]} camera`); } if (c === 'KeyR' && G.running) { G.place(bike.p[0], bike.p[2], cam.yaw); hud.note('Bike reset'); } if (c === 'KeyH') hud.toggle(); if (c === 'Escape' || c === 'KeyP') G.running && hud.pause(G.paused = !G.paused); if (c === 'Enter' && !G.running && G.ready) G.start(); } });
  input.bindTouch(document.querySelector('#touch')); G.input = input; document.querySelector('#camBtn').onclick = () => input.onKey('KeyC'); document.querySelector('#resetBtn').onclick = () => input.onKey('KeyR');
  G.start = () => { G.running = true; G.paused = false; input.enabled = true; cam.homing = 3; cam.look.idle = 9; cam.cam.clearViewOffset(); hud.start(touch); canvas.focus(); }; document.querySelector('#start').onclick = () => (G.paused ? hud.pause(G.paused = false) : G.start());
  addEventListener('blur', () => { if (G.running && !G.auto) hud.pause(G.paused = true); });

  const size = () => { const dpr = Math.min(devicePixelRatio || 1, touch ? 1.5 : 1.75), w = innerWidth, h = innerHeight; renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); cam.cam.aspect = w / h; if (!G.running && w > h && w > 800) cam.cam.setViewOffset(w, h, -w * .2, 0, w, h); else cam.cam.clearViewOffset(); pipe.resize(w * dpr, h * dpr); pipe.first = true; };
  if (touch) { pipe.samples = 2; pipe.scale = .8; } addEventListener('resize', size); size();

  // Interpolated pose, so motion is smooth at any refresh rate
  const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), q0 = new THREE.Quaternion(); const still = { throttle: 0, brake: 0, steer: 0, pitch: 0, roll: 0, boost: false, flare: false, hoverTrim: 0 };
  G.tick = (dt, override) => {
    U.uTime.value += dt; const inp = override || (G.running ? input.read(dt, bike.airTime > .15) : still); if (input.lookPad) cam.drag(...input.lookPad);
    const f = bike.update(dt, inp); bike.braking = inp.brake > .1 && G.running; const a = bike.prev, b = bike;
    pos.set(a.p[0] + (b.p[0] - a.p[0]) * f - origin.x, a.p[1] + (b.p[1] - a.p[1]) * f, a.p[2] + (b.p[2] - a.p[2]) * f - origin.z); quat.copy(q0.set(...a.q)).slerp(new THREE.Quaternion(...b.q), f);
    for (const e of bike.events) { if (e.type === 'land') { sand.burst(e, bike, origin); if (e.into > 2.5) tracks.crater(e.p[0], e.p[2], e.into); cam.kick(e.into); if (e.airTime > 1.2 && G.running) hud.jump(e); } else if (e.type === 'hit') { sand.burst({ ...e, into: e.into * .6 }, bike, origin); cam.kick(e.into); } else if (e.type === 'righted') hud.note('Gyros righted the bike'); } bike.events.length = 0;
    if (!G.running && !G.auto) { cam.look.x = -.95 + Math.sin(U.uTime.value * .07) * .5; cam.look.y = .02; cam.look.idle = 0; } // slow drift behind the menu
    tracks.ride(bike); U.uWash.value.x += (Math.min(1, bike.load / 3335 * .6 + bike.speed / 60) * Math.max(0, 1 - bike.clearance / 7) - U.uWash.value.x) * Math.min(1, dt * 8);
    sand.update(dt, bike, origin); model.update(dt, bike, U.uTime.value, pos, quat); air(dt); cam.update(dt, bike, pos, quat, origin);
    const ox = origin.x, oz = origin.z; rebase(); if (ox !== origin.x || oz !== origin.z) { const dx = origin.x - ox, dz = origin.z - oz; for (const v of [pos, cam.cam.position, model.group.position, model.scarf.mesh.position]) { v.x -= dx; v.z -= dz; } cam.cam.updateMatrixWorld(true); model.group.updateMatrixWorld(true); }
    model.scarf.mesh.updateMatrixWorld(true); U.uBike.value.set(pos.x, pos.y, pos.z, Math.max(0, bike.clearance)); U.uBikeSun.value += (sunVisible(bike.p) - U.uBikeSun.value) * Math.min(1, dt * 9);
    places.update(dt, cam.p[0], cam.p[2], origin);
    scatter.update(cam.p[0], cam.p[2], origin, G.ready ? 1.5 : 40);
    const L = .9; terrain.update(cam.p[0], cam.p[2], bike.speed > 25 ? { x: cam.p[0] + bike.v[0] * L, z: cam.p[2] + bike.v[2] * L } : null, origin); U.uLod.value.set(cam.p[0] - origin.x, cam.p[2] - origin.z);
  };
  const sunVisible = ([x, y, z]) => { const s = U.uSunDir.value; let v = 1; for (let d = 6; d < 1300; d *= 1.18) { const g = y + 1 + s.y * d - height(x + s.x * d, z, 4); v = Math.min(v, .5 + g / (d * .03)); if (v <= 0) return 0; } return v; };
  const jetPts = [-.55, .55].map(() => [new THREE.Vector3(), new THREE.Vector3()]); let stillness = 0;
  const lens = (dt) => {
    const slow = bike.speed < 1.2 && cam.mode !== 3 && !touch; stillness = Math.max(0, Math.min(1, stillness + (slow ? dt * .7 : -dt * 3))); // sharp again the moment you move
    const m = model.group.matrixWorld, f = pipe.fx; jetPts.forEach((j, i) => { const x = i ? .55 : -.55; j[0].set(x, .06, 1.6).applyMatrix4(m); j[1].set(x, .06, 3.2 + bike.power).applyMatrix4(m); });
    f.jets = jetPts; f.power = .22 + bike.power * .6 + (bike.boosting ? .6 : 0); f.heat = Math.max(0, Math.min(1, U.uSunTrue.value.y * 3)) * (1 - weather.inside); f.still = stillness * stillness * (3 - 2 * stillness); f.focus = cam.cam.position.distanceTo(pos);
  };
  G.draw = (dt) => { lens(dt); tracks.ox = origin.x; tracks.oz = origin.z; tracks.flush(bike.p[0], bike.p[2], dt); dust.flush(); sky.update(cam.cam); pipe.shadowPass(pos, [model.group, model.scarf.mesh]); pipe.worldShadowPass(cam.cam, scatter.shadowScene); pipe.render(scene, cam.cam, dust, dt); G.frames++; };

  // Resolution follows the frame time so the ride stays smooth on slower GPUs.
  let slow = 0, fast = 0; const adapt = (ms) => { if (G.auto || pipe.fx.still > 0) return; if (ms > 21) { slow++; fast = 0; } else if (ms < 12.5) { fast++; slow = Math.max(0, slow - 1); } else { slow = Math.max(0, slow - 1); fast = 0; } if (slow > 45 && pipe.scale > .5) { pipe.scale = Math.max(.5, pipe.scale - .1); if (pipe.scale < .75) pipe.samples = 2; slow = 0; size(); } else if (fast > 400 && pipe.scale < 1) { pipe.scale = Math.min(1, pipe.scale + .1); fast = 0; size(); } };
  let last = performance.now(), drawn = 0; const loop = (now) => {
    requestAnimationFrame(loop); if (G.auto) return; const raw = now - last; last = now; const dt = Math.min(.05, raw / 1000);
    if (!G.ready) { terrain.update(cam.p[0], cam.p[2], null, origin); const want = terrain.waiting + terrain.arrived.length, got = terrain.tiles.size; hud.progress(.3 + .7 * got / Math.max(1, got + want)); if (terrain.tiles.size > 60 && terrain.loaded) { G.ready = true; terrain.loading(false); hud.ready(G.restored); } else if (now - drawn < 450) return; }
    if (G.paused) return; G.tick(dt); G.draw(dt); drawn = now; hud.update(dt, bike, input.trim); if (G.running) journal.update(dt, bike.p[0], bike.p[2], cam.yaw + cam.look.x, weather); if (G.ready && raw < 250) adapt(raw);
  };
  renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); hud.fail('The graphics driver reset. Reload the page to ride again.'); });
  self.__game = G; requestAnimationFrame(loop);
}
boot().catch((e) => { console.error(e); hud.fail(`The game could not start: ${e.message}`); });
