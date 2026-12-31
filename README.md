# The Long Erg

Open-world hover-speeder game set on an endless procedural desert. You are a courier: carry parts between settlements, get paid, and spend it on the bike. Three.js (vendored) with a custom renderer, terrain streamer and rigid-body solver. No build step, no install.

## Run

    npm start        # then open http://localhost:8080
    npm test         # physics, terrain, crash and sound-mix tests
    node tests/e2e.mjs   # plays the game in a browser (needs Playwright)

It must be served over http; opening index.html from disk will not load the modules.

## The trade

You start with a parcel on board; the ring on screen marks where it goes. Slow down beside a settlement and press F. Parcels are handed over and paid for, and you can take new ones or buy parts in the workshop. Pay depends on distance, goods and weight, and drops if the parcel is damaged by hard landings, collisions or a crash, or if a timed job is late. Parcels have real mass, so a loaded bike pulls away more slowly. Five upgrades (turbines, booster, repulsors, frame, cargo rack) have four levels each. Progress is kept in the browser's local storage.

## Controls

W/S throttle and brake (S also reverses), A/D steer, Shift boost, arrows pitch and roll in the air, Q/E roll, Space cushions a landing, Z/X hover height, hold T to pass the time, F trade at a settlement (X on a gamepad), C camera, mouse drag to look, M sound on or off, R reset (or get back on after a crash), H hide display, Esc pause. Gamepad and touch also work.

## Where things live

| Path | What it is |
|---|---|
| `index.html`, `style.css` | Page, menu, HUD |
| `src/main.js` | Boot and frame loop |
| `src/world/noise.js`, `terrain.js` | The planet: one height function used by both rendering and physics |
| `src/world/chunkBuilder.js`, `terrainWorker.js` | Builds terrain tiles off the main thread |
| `src/world/quadtree.js`, `terrainSystem.js` | Level of detail, streaming, pooling |
| `src/world/scatter.js` | Where stones and plants grow; boulder collision lookup |
| `src/world/places.js` | Where wrecks, ruins, stations, arches and caves stand, and their solid shapes |
| `src/world/weather.js` | Clock, haze, sandstorm fronts, wind |
| `src/physics/shapes.js` | Ball, rod and box collision |
| `src/physics/speeder.js` | Six-degree-of-freedom bike. `SPEC` at the top is the tuning sheet |
| `src/physics/debris.js` | Loose rocks, crates and barrels as rigid bodies |
| `src/physics/ragdoll.js` | The rider's body after coming off |
| `src/audio/mix.js` | What should be heard, from what the bike and weather are doing. The place to balance levels |
| `src/audio/sound.js`, `player.js` | Synthesised sound layers and impacts; start, pause and mute |
| `src/render/` | Atmosphere, sand and rock, bike material, dust, post-processing |
| `src/render/scatterRenderer.js`, `tracks.js` | Rock and plant models, instancing; wakes in the sand |
| `src/render/placeModels.js`, `placeRenderer.js`, `placeWorker.js` | Models of the places, their material and lights; built off the main thread |
| `src/render/looseRenderer.js` | Draws moved rocks, crates and barrels |
| `src/render/stormSand.js` | Sand flying past in a storm |
| `src/game/courier.js` | Jobs, pay, damage, upgrades and saving. Prices and goods are at the top |
| `src/game/depot.js` | Settlement screen, parcel list and destination marker |
| `src/vehicle/outfit.js` | Parcels and upgrade parts shown on the bike |
| `src/game/journal.js` | Compass, discoveries, region names |
| `src/vehicle/` | Bike, rider and scarf models, built in code. `rider.js` poses the rider |
| `src/game/crash.js` | From coming off to getting back on |
| `src/game/` | Camera, input, HUD |
| `assets/` | Textures baked by `tools/bake_textures.py` |
| `docs/ROADMAP.md` | Stages, status, technical decisions |
