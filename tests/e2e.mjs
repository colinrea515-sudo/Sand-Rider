// Plays the real game in a real browser. Needs Playwright: node tests/e2e.mjs [part ...]
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process'; import assert from 'node:assert/strict';
const { chromium, devices } = createRequire('/')('playwright'); const port = 8100 + (process.pid % 800), out = process.env.SHOTS;
const srv = spawn('node', [new URL('../tools/serve.mjs', import.meta.url).pathname, port]); await new Promise((r) => srv.stdout.once('data', r));
const only = process.argv.slice(2), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const open = async (opts, init) => { const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); const c = await b.newContext(opts), p = await c.newPage(), errs = []; if (init) await p.addInitScript(init); p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => m.type() === 'error' && !/ERR_|Failed to load/.test(m.text()) && errs.push(m.text())); await p.goto(`http://localhost:${port}/`); await p.waitForSelector('#start:not([hidden])', { timeout: 30000 }); await p.evaluate(() => { __game.pipe.scale = .35; __game.pipe.samples = 0; dispatchEvent(new Event('resize')); }); return { b, p, errs }; };
const play = (p, s) => p.evaluate(async (s) => { const t = __game.U.uTime.value + s; while (__game.U.uTime.value < t) await new Promise((r) => setTimeout(r, 30)); }, s); // waits in game time
const st = (p) => p.evaluate(() => { const G = __game, b = G.bike; return { p: [...b.p], v: b.speed, clear: b.clearance, frames: G.frames, paused: G.paused, up: b.up[1] }; });
const parts = {
  async keyboard() {
    const { b, p, errs } = await open({ viewport: { width: 480, height: 270 } }); if (out) await p.screenshot({ path: `${out}/menu.png` });
    await play(p, 1.5); const z = await st(p); await play(p, 2); const a = await st(p); assert.ok(Math.hypot(a.p[0] - z.p[0], a.p[2] - z.p[2]) < .3 && a.v < .3, `parked on the crest: ${a.v}`); await p.keyboard.press('Enter'); assert.equal(await p.evaluate(() => document.body.dataset.state), 'ride');
    await p.keyboard.down('KeyW'); await play(p, 4); const c = await st(p); assert.ok(c.v > 10, `W accelerates: ${c.v}`); assert.ok(Math.hypot(c.p[0] - a.p[0], c.p[2] - a.p[2]) > 20);
    await p.keyboard.press('Escape'); await sleep(200); const d = await st(p); await sleep(500); const e = await st(p); assert.ok(e.paused); assert.deepEqual(d.p, e.p, 'pause freezes the bike'); await p.click('#start'); assert.ok(!(await st(p)).paused);
    await p.keyboard.up('KeyW'); await p.keyboard.press('KeyC'); assert.equal(await p.evaluate(() => __game.cam.mode), 1); assert.match(await p.textContent('#note'), /Close/); await p.keyboard.press('KeyR'); await play(p, .3); assert.ok((await st(p)).v < 4);
    assert.deepEqual(errs, []); await b.close(); return 'ok';
  },
  async streaming() { // 480 km/h for 12 s in real time: is full detail always loaded where the bike is?
    const { b, p, errs } = await open({ viewport: { width: 200, height: 112 } });
    const r = await p.evaluate(async () => { const G = __game, { sizeOf, tileDistance } = await import('./src/world/quadtree.js'); G.auto = true; G.running = true; const lv = [], ms = []; let last = performance.now(), end = last + 12000, max = 0, n = 0, [X, , Z] = G.bike.p;
      while (performance.now() < end) { await new Promise(requestAnimationFrame); const now = performance.now(), dt = Math.min(.1, (now - last) / 1000); last = now; const s = G.bike; X += 80 * dt; Z += 106 * dt; s.p = [X, s.height(X, Z) + 4, Z]; s.v = [80, 0, 106]; const t = performance.now(); G.tick(dt, { throttle: 1, brake: 0, steer: 0, pitch: 0, roll: 0, boost: true, flare: false, hoverTrim: 0 }); ms.push(performance.now() - t); G.renderer.info.reset(); let l = 9; for (const v of G.terrain.visible) if (tileDistance(s.p[0], s.p[2], sizeOf(v.level), v.x / sizeOf(v.level), v.z / sizeOf(v.level)) === 0) l = v.level; lv.push(l); max = Math.max(max, G.terrain.drawn); n++; if (n % 90 === 0) G.draw(dt); }
      ms.sort((a, b) => a - b); return { metres: Math.round(Math.hypot(G.bike.p[0] - 12881, G.bike.p[2] + 3829)), frames: n, fullDetail: lv.filter((l) => l === 0).length / lv.length, worst: Math.max(...lv), tickMs: ms[n >> 1].toFixed(2), tickP99: ms[Math.floor(n * .99)].toFixed(1), tiles: max, cached: G.terrain.tiles.size, origin: G.origin }; });
    assert.ok(r.fullDetail > .97, JSON.stringify(r)); assert.ok(r.worst <= 1); assert.deepEqual(errs, []); await b.close(); return r;
  },
  async scenery() { // Stage 2 systems, read back from the GPU
    const { b, p, errs } = await open({ viewport: { width: 320, height: 180 } });
    const r = await p.evaluate(async () => { const G = __game, I = { throttle: 0, brake: 0, steer: 0, pitch: 0, roll: 0, boost: false, flare: false, hoverTrim: 0 }; G.auto = true; G.running = true; G.place(13255, -2683, 2.5, 25);
      const px = (rt, x, y, w, h, T) => { const a = new T(w * h * 4); G.renderer.readRenderTargetPixels(rt, x, y, w, h, a); return a; }, half = (h) => 2 ** (((h >> 10) & 31) - 15) * (1 + (h & 1023) / 1024);
      const flush = () => { G.tracks.ox = G.origin.x; G.tracks.oz = G.origin.z; G.tracks.flush(G.bike.p[0], G.bike.p[2], 1 / 60); }; for (let i = 0; i < 90; i++) { G.tick(1 / 60, { ...I, throttle: .6 }); flush(); } const marks = () => { let n = 0; for (const [i, v] of px(G.tracks.rt, 0, 0, 2048, 2048, Uint8Array).entries()) if (i % 4 === 0 && v > 20) n++; return n; }; const laid = marks();
      for (let i = 0; i < 3; i++) G.draw(.2); const eye = half(px(G.pipe.eye[G.pipe.eyeI], 0, 0, 1, 1, Uint16Array)[0]), scatter = G.scatter.count, sharp = G.pipe.fx.still; for (let i = 0; i < 400; i++) G.tick(1 / 60, G.bike.speed > 1 && i < 240 ? { ...I, brake: 1 } : I); G.draw(1 / 60); for (let i = 0; i < 3; i++) G.draw(1); const still = G.pipe.fx.still;
      G.place(13255 + 5000, -2683, 2.5); flush(); return { laid, afterTeleport: marks(), eye, scatter, sharp, still, gl: G.renderer.getContext().getError() }; });
    assert.ok(r.laid > 1500, `wake texels ${r.laid}`); assert.equal(r.afterTeleport, 0, 'old wakes do not reappear on new ground'); assert.ok(r.eye > .05 && r.eye < 20); assert.ok(r.scatter > 300); assert.equal(r.sharp, 0, 'sharp while moving'); assert.ok(r.still > .9, `soft when parked ${r.still}`); assert.equal(r.gl, 0); assert.deepEqual(errs, []); await b.close(); return r;
  },
  async world() { // Stage 3 systems working together
    const { b, p, errs } = await open({ viewport: { width: 320, height: 180 } }); await p.keyboard.press('Enter');
    const r = await p.evaluate(async () => { const G = __game, P = await import('./src/world/places.js'), I = { throttle: 0, brake: 0, steer: 0, pitch: 0, roll: 0, boost: false, flare: false, hoverTrim: 0 }, run = (s, i = {}) => { for (let k = 0; k < s * 60; k++) G.tick(1 / 60, { ...I, ...i }); }; G.auto = true; G.weather.wait = 1e9;
      const lum = () => { const w = 80, h = 45, a = new Uint8Array(w * h * 4), gl = G.renderer.getContext(); G.draw(1 / 60); gl.readPixels(120, 60, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a); let s = 0; for (let i = 0; i < a.length; i += 4) s += a[i] + a[i + 1] + a[i + 2]; return s / (w * h * 3); };
      const o = {}, jr = () => G.journal.update(.5, G.bike.p[0], G.bike.p[2], G.cam.yaw, G.weather); run(.5); o.day = lum(); o.steps = 0; let last = null; for (let h = 0; h < 24; h += .25) { G.weather.hour = h; run(.02); const s = G.U.uSunDir.value; if (![s.x, s.y, G.U.uSunCol.value.x, G.U.uExposure.value].every(Number.isFinite) || s.y < -.08) o.badLight = h; o.steps++; }
      G.weather.hour = 23; run(1); for (let i = 0; i < 6; i++) G.draw(.5); o.night = lum(); o.lamp = G.lit; G.weather.hour = 15; run(.1);
      const near = P.placesNear(12881, -3829, 30000), w = near.find(({ p }) => p.kind === 'wreck').p; G.place(w.x + 95, w.z, 0); for (let i = 0; i < 9; i++) G.places.update(1, w.x + 95, w.z, G.origin); G.place(w.x, w.z, w.yaw); run(.2); jr(); o.found = document.querySelector('#note').textContent; o.count = G.journal.found.size; o.marks = [...document.querySelectorAll('.mk')].filter((e) => +e.style.opacity > 0).length;
      const cv = near.find(({ p }) => p.kind === 'cave').p; G.place(cv.x, cv.z, cv.yaw); G.places.update(1, cv.x, cv.z, G.origin); for (let i = 0; i < 9; i++) G.places.update(1, cv.x, cv.z, G.origin); G.weather.startStorm(cv.x, cv.z, -1500); run(6); o.caveWind = Math.hypot(...G.weather.wind); o.inside = G.weather.inside;
      G.weather.storm = null; G.place(12881, -3829, 0); G.weather.startStorm(12881, -3829, -1500); run(3); o.openWind = Math.hypot(...G.weather.wind); o.drift = Math.hypot(G.bike.p[0] - 12881, G.bike.p[2] + 3829); o.stormLum = lum(); G.renderer.info.reset(); o.calls = G.pipe.info.calls; o.gl = G.renderer.getContext().getError(); return o; });
    assert.equal(r.badLight, undefined, `light broke at ${r.badLight}`); assert.ok(r.day > 60 && r.night > 8 && r.night < r.day, JSON.stringify(r)); assert.ok(r.lamp > .9); assert.match(r.found, /^Wreck of the/); assert.equal(r.count, 1); assert.ok(r.inside > .9 && r.caveWind < 4 && r.openWind > 8, `wind ${r.caveWind} ${r.openWind}`); assert.ok(r.drift < 1, `parked bike holds in the storm: ${r.drift}`); assert.equal(r.gl, 0); assert.deepEqual(errs, []); await b.close(); return r;
  },
  async noWorkers() { // browsers that refuse module workers still get a playable game
    const { b, p, errs } = await open({ viewport: { width: 200, height: 112 } }, () => { delete window.Worker; }); await p.keyboard.press('Enter'); await p.keyboard.down('KeyW'); await play(p, 3); assert.ok((await st(p)).v > 5); assert.deepEqual(errs, []); await b.close(); return 'ok';
  },
  async touch() {
    const { b, p, errs } = await open({ ...devices['iPhone 14 landscape'] }); await p.tap('#start'); await sleep(700); if (out) await p.screenshot({ path: `${out}/touch.png` });
    const box = await p.locator('[data-hold=go]').boundingBox(); assert.ok(box.x + box.width <= p.viewportSize().width && box.y + box.height <= p.viewportSize().height);
    await p.dispatchEvent('[data-hold=go]', 'pointerdown', { pointerId: 1 }).catch(() => {}); await p.evaluate(() => { __game.input.touch.go = 1; }); await play(p, 3); const s = await st(p); assert.ok(s.v > 5, `throttle button: ${s.v}`);
    const o = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth); assert.ok(o); await b.close(); return errs.filter((e) => !/setPointerCapture/.test(e)).join() || 'ok';
  },
  async portrait() { const { b, p, errs } = await open({ ...devices['iPhone 14'] }); if (out) await p.screenshot({ path: `${out}/pmenu.png` }); await p.tap('#start'); await sleep(900); if (out) await p.screenshot({ path: `${out}/pride.png` }); assert.deepEqual(errs, []); await b.close(); return 'ok'; },
};
let bad = 0; for (const n of only.length ? only : Object.keys(parts)) try { console.log(n, JSON.stringify(await parts[n]())); } catch (e) { bad = 1; console.log(n, 'FAIL', e.message.slice(0, 900)); } srv.kill(); process.exit(bad);
