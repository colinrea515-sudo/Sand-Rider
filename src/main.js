import * as THREE from '../vendor/three.module.min.js';
import { U } from './render/common.js';
import { Sky } from './render/sky.js';
import { terrainMaterial } from './render/terrainMaterial.js';
import { Pipeline } from './render/pipeline.js';
import { Dust, SandEmitter } from './render/dust.js';
import { TerrainSystem } from './world/terrainSystem.js';
import { height, normal, out } from './world/terrain.js';
import { Debris } from './physics/debris.js';
import { LooseRenderer } from './render/looseRenderer.js';
import { Crash } from './game/crash.js';
import { Courier, settlementsNear } from './game/courier.js';
import { Depot } from './game/depot.js';
import { Player } from './audio/player.js';
import { solidIndex, looseIndex } from './world/scatter.js';
import { ScatterRenderer } from './render/scatterRenderer.js';
import { PlaceRenderer } from './render/placeRenderer.js';
import { StormSand } from './render/stormSand.js';
import { Weather, STORM } from './world/weather.js';
import { Journal } from './game/journal.js';
import { WIND } from './world/terrain.js';
import { placeSolids, propsNear, caveDepth } from './world/places.js';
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
  const model = new SpeederModel(tex), dust = new Dust(tex), sand = new SandEmitter(dust, ground); scene.add(model.group, model.rider.mesh, model.scarf.mesh);
  const slope = (x, z) => normal(x, z, [0, 1, 0]), solids = worldSolids(), stones = looseIndex(), debris = new Debris({ height: ground, normal: slope, solids, source: (x, z) => stones(x, z).concat(propsNear(x, z)) });
  const pipe = new Pipeline(renderer), cam = new ChaseCamera(ground, solids), bike = new Speeder({ solids, debris }), scatter = new ScatterRenderer(scene, tex, { scale: touch ? .65 : 1 }), tracks = new Tracks(renderer), origin = { x: 0, z: 0 }, places = new PlaceRenderer(scene, scatter.shadowScene, tex), weather = new Weather(), storm = new StormSand(dust.scene, touch ? 700 : 1500), journal = new Journal(document.querySelector('#compass'), (m, t) => hud.note(m, t));

  const loose = new LooseRenderer(scene, scatter, tex, debris), crash = new Crash({ height: ground, normal: slope, solids, bike, onBack: (x, z) => { G.place(x, z, crash.facing(x, z, cam.yaw)); hud.note('Back on'); } }), veil = document.querySelector('#veil'); scatter.shadowScene.add(model.riderCast);
  const sound = new Player(), heard = { boost: false, surface: 0, rock: 0, salt: 0 };
  /** Tell the sound what is going on. */
  const listen = (dt) => {
    const b = bike, slip = Math.abs(b.v[0] * b.right[0] + b.v[1] * b.right[1] + b.v[2] * b.right[2]); if ((heard.surface -= dt) < 0) { heard.surface = .15; height(b.p[0], b.p[2]); heard.rock = out.rock; heard.salt = out.salt; }
    const d = Math.hypot(cam.p[0] - b.p[0], cam.p[1] - b.p[1], cam.p[2] - b.p[2]); if (b.boosting && !heard.boost) sound.strike('boost', 20); heard.boost = b.boosting;
    sound.update(dt, { power: b.power, boost: b.boosting, speed: crash.on ? crash.doll.speed : b.speed, load: b.load, clearance: b.clearance, airTime: b.airTime, slip: crash.on ? 0 : slip, storm: weather.inside, shelter, rock: heard.rock, salt: heard.salt, away: crash.on ? d : 0, aboard: cam.mode === 3 && !crash.on, dead: b.crashed > 0 });
  };
  const strike = (kind, into, p, opts) => { const d = Math.hypot(p[0] - cam.p[0], p[1] - cam.p[1], p[2] - cam.p[2]); sound.strike(kind, into, { ...opts, gain: (opts?.gain ?? 1) / (1 + (Math.max(0, d - 6) / 14) ** 2) }); };
  let shelf = null; try { shelf = localStorage; } catch { /* blocked: progress lasts for this visit */ }
  const courier = new Courier(shelf), outfit = () => { bike.spec = courier.spec(); model.outfit.dress(courier.s.levels, courier.s.jobs); };
  const depot = new Depot(courier, { onChange: (did) => { outfit(); if (did) sound.strike(did, 12); }, onPay: () => sound.strike('pay', 24), onLeave: () => { input.k.clear(); input.enabled = true; cam.look.idle = 9; canvas.focus(); } });
  const town = { t: 9, near: null }; /** The settlement within reach, if any. */
  const trade = (dt) => {
    const [x, , z] = bike.p; if ((town.t += dt) > .3) { town.t = 0; const o = settlementsNear(x, z, 2600)[0]; town.near = o && o.d < o.p.radius + 14 ? o.p : null; } if (!crash.on && bike.airTime < .2) courier.s.at = [Math.round(x), Math.round(z), +Math.atan2(bike.fwd[0], -bike.fwd[2]).toFixed(2)]; courier.update(depot.place ? 0 : dt);
    depot.update(dt, { x, z, near: crash.on ? null : town.near, slow: bike.speed < 6 && bike.airTime < .3, camera: cam.cam, origin });
  };
  const dock = () => { if (!G.running || G.paused || depot.place || crash.on || !town.near || bike.speed >= 6) return; input.enabled = false; input.k.clear(); depot.open(town.near); };
  const jolt = (into, soft) => { if (!G.running || depot.place) return; const l = courier.jolt(into, soft); if (l > .02) hud.note(`Rough handling: a parcel lost ${Math.max(1, Math.round(l * 100))}% of its condition`, 3); };
  const G = { courier, depot, dock, outfit, town, sound, debris, loose, crash, weather, journal, storm, places, scatter, tracks, bike, cam, terrain, pipe, dust, sky, model, origin, scene, renderer, hud, U, dusty: 0, running: false, paused: false, frames: 0, stats: { jump: 0 } };
  const rebase = (force) => { const x = Math.round(cam.p[0] / REBASE) * REBASE, z = Math.round(cam.p[2] / REBASE) * REBASE; if (!force && Math.abs(cam.p[0] - origin.x) < REBASE && Math.abs(cam.p[2] - origin.z) < REBASE) return; const dx = x - origin.x, dz = z - origin.z; if (!dx && !dz) return; origin.x = x; origin.z = z; dust.shift(dx, dz); model.scarf.shift(dx, dz); pipe.shift(dx, dz); };
  G.place = (x, z, h = 0, v = 0) => { crash.on = false; crash.leaving = 0; bike.place(x, z, h, v); cam.snap(bike); cam.p = [...bike.p]; model.scarf.fresh = true; rebase(true); sand.last = null; tracks.last = null; pipe.first = true; };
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
  if (saved?.hour) { weather.hour = saved.hour; weather.day = saved.day; bakeSky(true); } if (saved?.p) { G.place(saved.p[0], saved.p[1], saved.h || 0); G.restored = true; } else if (courier.s.at) { G.place(...courier.s.at); G.restored = true; } else G.place(SPAWN.x, SPAWN.z, SPAWN.heading); outfit();
  self.claude?.hot?.snapshot?.(() => ({ hour: weather.hour, day: weather.day, p: [bike.p[0], bike.p[2]], h: Math.atan2(bike.fwd[0], -bike.fwd[2]) }));

  const input = new Input(canvas, { onLook: (x, y) => cam.drag(x, y), onKey: (c) => { if (depot.place) { if (c === 'KeyF' || c === 'Escape' || c === 'PadB') depot.leave(); else if (c.startsWith('Pad')) depot.pad(c); return; } if (c === 'KeyF') dock(); if (c === 'KeyC' && G.running) { cam.mode = (cam.mode + 1) % MODES.length; hud.note(`${MODES[cam.mode]} camera`); } if (c === 'KeyR' && G.running && crash.on) crash.back(); else if (c === 'KeyR' && G.running) { G.place(bike.p[0], bike.p[2], cam.yaw); hud.note('Bike reset'); } if (c === 'KeyH') hud.toggle(); if (c === 'KeyM') { hud.note(sound.mute() ? 'Sound off' : 'Sound on'); document.querySelector('#soundBtn').textContent = sound.muted ? 'Unmute' : 'Mute'; } if (c === 'Escape' || c === 'KeyP') if (G.running) { hud.pause(G.paused = !G.paused); sound.rest(G.paused); } if (c === 'Enter' && !G.running && G.ready) G.start(); } });
  input.bindTouch(document.querySelector('#touch')); G.input = input; document.querySelector('#camBtn').onclick = () => input.onKey('KeyC'); document.querySelector('#resetBtn').onclick = () => input.onKey('KeyR');
  document.querySelector('#dockBtn').onclick = () => dock(); document.querySelector('#leave').onclick = () => depot.leave(); document.querySelector('#soundBtn').onclick = () => input.onKey('KeyM'); if (sound.muted) document.querySelector('#soundBtn').textContent = 'Unmute';
  G.start = () => { sound.start(); G.running = true; G.paused = false; input.enabled = true; cam.homing = 3; cam.look.idle = 9; cam.cam.clearViewOffset(); hud.start(touch); canvas.focus(); const j = courier.begin(bike.p[0], bike.p[2]); if (j) { outfit(); hud.note(`${courier.name(j)} on board for ${depot.nameOf(j.to)}. Follow the marker`, 8); } }; document.querySelector('#start').onclick = () => (G.paused ? (hud.pause(G.paused = false), sound.rest(false)) : G.start());
  addEventListener('pagehide', () => { if (G.running) courier.save(); }); addEventListener('blur', () => { if (G.running && !G.auto && !depot.place) { hud.pause(G.paused = true); sound.rest(true); } }); document.addEventListener('visibilitychange', () => { if (document.hidden && G.running && !G.auto && !depot.place) { hud.pause(G.paused = true); sound.rest(true); } });

  const size = () => { const dpr = Math.min(devicePixelRatio || 1, touch ? 1.5 : 1.75), w = innerWidth, h = innerHeight; renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); cam.cam.aspect = w / h; if (!G.running && w > h && w > 800) cam.cam.setViewOffset(w, h, -w * .2, 0, w, h); else cam.cam.clearViewOffset(); pipe.resize(w * dpr, h * dpr); pipe.first = true; };
  const rescale = () => { const c = renderer.domElement; pipe.resize(c.width, c.height); pipe.first = true; }; G.rescale = rescale; // render scale only: touching the canvas size here would blank the frame just drawn
  if (touch) { pipe.samples = 2; pipe.scale = .8; } addEventListener('resize', size); size();

  // Interpolated pose, so motion is smooth at any refresh rate
  const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), q0 = new THREE.Quaternion(); const still = { throttle: 0, brake: 0, steer: 0, pitch: 0, roll: 0, boost: false, flare: false, hoverTrim: 0 };
  G.tick = (dt, override) => {
    U.uTime.value += dt; if (depot.place && !override) input.read(dt, false); const inp = depot.place ? still : override || (G.running ? input.read(dt, bike.airTime > .15) : still); if (input.lookPad) cam.drag(...input.lookPad);
    const f = bike.update(dt, inp); bike.braking = inp.brake > .1 && G.running; const a = bike.prev, b = bike;
    pos.set(a.p[0] + (b.p[0] - a.p[0]) * f - origin.x, a.p[1] + (b.p[1] - a.p[1]) * f, a.p[2] + (b.p[2] - a.p[2]) * f - origin.z); quat.copy(q0.set(...a.q)).slerp(new THREE.Quaternion(...b.q), f);
    for (const e of bike.events) { if (e.type === 'land') { jolt(e.into, 15 + courier.s.levels.repulsors * 1.5); if (e.into > 2) strike('land', e.into, e.p); sand.burst(e, bike, origin); if (e.into > 2.5) tracks.crater(e.p[0], e.p[2], e.into); cam.kick(e.into); if (e.airTime > 1.2 && G.running) hud.jump(e); } else if (e.type === 'hit') { if (!crash.on) jolt(e.into * (.4 + .6 * e.rock), 14); if (e.into > 2.5) strike(e.rock > .4 ? 'hull' : 'land', e.into, e.p, { gain: e.rock > .4 ? 1 : .6 }); G.dusty -= dt; if (bike.p[1] - ground(bike.p[0], bike.p[2]) < 2 && G.dusty < 0) { G.dusty = .25; const k = (crash.on ? .22 : .6) * (1 - .8 * e.rock); if (e.into * k > 1.2) sand.burst({ ...e, into: e.into * k }, bike, origin); } cam.kick(e.into); } else if (e.type === 'crash') { jolt(48, 14); crash.start(e, model.pose(origin)); sound.strike('crash', 30); cam.kick(30); hud.note(touch ? 'Thrown off. Tap Reset to get back on' : 'Thrown off. Press R to get back on', 4); } else if (e.type === 'bump') { strike(e.kind, e.into, e.p, { size: e.size }); if (e.felt > 3) strike('hull', e.felt * 1.4, e.p, { gain: .6 }); cam.kick(e.felt * 1.5); sand.puff(e.p, e.into, .5, bike.v, origin); } else if (e.type === 'righted') hud.note('Gyros righted the bike'); } bike.events.length = 0;
    for (const e of debris.events) { strike(e.kind, e.into, e.p, { size: e.size, gain: .8 }); sand.puff(e.p, e.into, e.kind === 'rock' ? .3 + Math.cbrt(e.m) * .05 : .5, [0, 0, 0], origin); } debris.events.length = 0;
    crash.update(dt); for (const e of crash.doll.hits) if (crash.on && e.into > 3.5) strike('body', e.into, e.p); for (const e of crash.doll.hits) if (crash.on && e.into > 4 && Math.random() < .12) sand.puff(e.p, e.into, .3, [0, 0, 0], origin); crash.doll.hits.length = 0; veil.style.opacity = crash.fade; const D = crash.on && crash.doll, thrown = D ? D.p[0].map((c, i) => (c - D.o[0][i]) * 120) : null;
    if (!G.running && !G.auto) { cam.look.x = -.95 + Math.sin(U.uTime.value * .07) * .5; cam.look.y = .02; cam.look.idle = 0; } // slow drift behind the menu
    if (!crash.on) tracks.ride(bike); else tracks.last = null; U.uWash.value.x += (Math.min(1, bike.load / 3335 * .6 + bike.speed / 60) * Math.max(0, 1 - bike.clearance / 7) - U.uWash.value.x) * Math.min(1, dt * 8);
    sand.update(dt, bike, origin); model.update(dt, bike, U.uTime.value, pos, quat, D && D.p, origin, thrown || bike.v); air(dt); cam.update(dt, bike, pos, quat, origin, D ? new THREE.Vector3(D.p[0][0] - origin.x, D.p[0][1] - .3, D.p[0][2] - origin.z) : null, thrown);
    const ox = origin.x, oz = origin.z; rebase(); if (ox !== origin.x || oz !== origin.z) { const dx = origin.x - ox, dz = origin.z - oz; for (const v of [pos, cam.cam.position]) { v.x -= dx; v.z -= dz; } if (cam.at) { cam.at.x -= dx; cam.at.z -= dz; } model.shift(dx, dz); cam.cam.updateMatrixWorld(true); }
    model.scarf.mesh.updateMatrixWorld(true); U.uBike.value.set(pos.x, pos.y, pos.z, Math.max(0, bike.clearance)); U.uBikeSun.value += (sunVisible(bike.p) - U.uBikeSun.value) * Math.min(1, dt * 9);
    listen(dt); places.update(dt, cam.p[0], cam.p[2], origin);
    loose.update(dt, cam.p[0], cam.p[2], origin);
    if (G.running) trade(dt);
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
  G.draw = (dt) => { lens(dt); tracks.ox = origin.x; tracks.oz = origin.z; tracks.flush(bike.p[0], bike.p[2], dt); dust.flush(); sky.update(cam.cam); pipe.shadowPass(pos, crash.on ? [model.group] : [model.group, model.rider.mesh, model.scarf.mesh]); pipe.worldShadowPass(cam.cam, scatter.shadowScene); pipe.render(scene, cam.cam, dust, dt); G.frames++; };

  // Resolution follows the frame time so the ride stays smooth on slower GPUs.
  let slow = 0, fast = 0; const adapt = G.adapt = (ms) => { if (G.auto || pipe.fx.still > 0) return; if (ms > 21) { slow++; fast = 0; } else if (ms < 12.5) { fast++; slow = Math.max(0, slow - 1); } else { slow = Math.max(0, slow - 1); fast = 0; } if (slow > 45 && pipe.scale > .5) { pipe.scale = Math.max(.5, pipe.scale - .1); if (pipe.scale < .75) pipe.samples = 2; slow = 0; rescale(); } else if (fast > 400 && pipe.scale < 1) { pipe.scale = Math.min(1, pipe.scale + .1); fast = 0; rescale(); } };
  let last = performance.now(), drawn = 0; const loop = (now) => {
    requestAnimationFrame(loop); if (G.auto) return; const raw = now - last; last = now; const dt = Math.min(.05, raw / 1000);
    if (!G.ready) { terrain.update(cam.p[0], cam.p[2], null, origin); const want = terrain.waiting + terrain.arrived.length, got = terrain.tiles.size; hud.progress(.3 + .7 * got / Math.max(1, got + want)); if (terrain.tiles.size > 60 && terrain.loaded && places.ready) { G.ready = true; G.readyAt = Math.round(performance.now()); terrain.loading(false); hud.ready(G.restored); } else if (now - drawn < 450) return; }
    if (G.paused) return; G.tick(dt); G.draw(dt); drawn = now; hud.update(dt, bike, input.trim); if (G.running) journal.update(dt, bike.p[0], bike.p[2], cam.yaw + cam.look.x, weather); if (G.ready && raw < 250) adapt(raw);
  };
  renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); hud.fail('The graphics driver reset. Reload the page to ride again.'); });
  self.__game = G; requestAnimationFrame(loop);
}
boot().catch((e) => { console.error(e); hud.fail(`The game could not start: ${e.message}`); });
