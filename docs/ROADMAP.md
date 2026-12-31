# Roadmap

## Technical decisions

- **Engine: Three.js on WebGL 2.** The project was empty. Unreal Engine 5 has a higher visual ceiling (Lumen, Nanite), but nothing built for it could be run or tested where this is being developed. In the browser every change can be run, measured and played from a link. The height function, physics and tuning are engine-independent and could be ported.
- **One height function.** Tiles and physics sample the same maths, so the ground you see is the ground you hit, and tile loading can never affect collision.
- **Real gravity.** 9.81 m/s2 is applied every step. Four repulsor pads act as damped springs that only push, and only near the ground. Past that the bike is ballistic.
- **Endless world.** Positions are double precision; rendering uses a moving origin.
- **Sun moves in one vertical plane.** Each vertex stores its skyline angle both ways along that plane, which gives soft dune shadows at any distance and time of day at almost no cost.

## Stage 1: playable prototype. Done
Speeder, hover, gravity, air control, landings, endless streamed terrain with LOD, cameras, keyboard/mouse/gamepad/touch.

## Stage 2: visual realism. Done
- [x] Sand and rock materials, atmosphere, haze, ambient and bounce light, dune shadows, bike shadow, dust, landing bursts, motion blur, bloom, bike and rider
- [x] Boulders, gravel, dry grass, thorn scrub and windcombs, placed by terrain, with shadows. Boulders are solid
- [x] Wakes and landing craters in the sand, slowly filled by wind. Plants bend in wind and repulsor wash
- [x] Heat shimmer, light shafts, eye adaptation, depth of field when stopped (off on phones)

Not possible in WebGL at playable speed: fully ray-traced global illumination. Bounce light is approximated from the baked sky and sunlit sand.

## Stage 3: open world. Done
- [x] Endless generation, dynamic loading
- [x] Distinct regions: salt flats, canyons, stone forests, besides the dune sea and mountains
- [x] Places to find: wrecks, ruins, outposts, arches, caves, all solid. Compass markers, names, a saved record of finds
- [x] Day and night: moving sun, twilight, moonlight, stars, headlight, lit outposts. A day lasts 48 minutes
- [x] Weather: changing haze, and sandstorms that cross the map as a front, push the bike, and can be outrun or sat out in a cave

Limits: caves are rock tunnels standing on the surface, because the ground is a height map. Outposts have no people and cannot be entered.

## Stage 4: polish. Built, awaiting tuning from real play
- [x] Sound, all synthesised: turbines that spool, boost, hover hum, wind, sand, storm, echo in caves, landings and impacts by material. Mute, and silence when paused
- [x] Loose rocks up to 1.25 m, crates and barrels, with mass; momentum is shared with the bike. Larger boulders are fixed
- [x] Crashes: a hard enough blow throws the rider, who falls as a jointed body while the bike tumbles. Reset, or a few seconds' wait, puts them back on
- [x] Rider reactions: the body is thrown about by the bike's motion while hands and feet stay put
- [x] Camera pulls in instead of passing through walls and rock
- [x] Place models are built in a worker, so they no longer hold up loading
- [ ] Tuning from real play: sound balance by ear, crash threshold (`tough` in `SPEC`), handling, gamepad
- [ ] Frame rate on real GPUs. Development had software rendering only

Limits: moved things return to their places once you are over about 1.2 km away. The bike does not show damage.

## Stage 5: the courier's trade. Built, awaiting tuning from real play

- Settlements offer deliveries. Pay depends on distance, goods and weight, less damage and lateness.
- Parcels have mass in the physics and are drawn on the bike.
- Five upgrades with four levels each change the physics (`Courier.spec`) and the bike's model.
- Measured on a flat test surface, 0-100 km/h and top speed without boost: standard 3.2 s and 340 km/h, 90 kg load 4.0 s and 338, fully upgraded 2.2 s and 415, fully upgraded with 420 kg 4.8 s and 400.
- Not tuned by a person yet: prices, time limits and how easily parcels are damaged.
