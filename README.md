# NX500 — Pass Attack

A browser-based 2.5D Trials / hill-climb time-attack game built around a Honda NX500, in a strict
**Superhot** art style (pale monochrome world; red reserved only for the hero bike, hazards,
checkpoints, the finish, and a low-time clock). The narrative arc runs **Pune → Konkan coast → Goa**;
the first built leg is **"Creeks & Backwaters"** — water crossings, fords, a gap jump, and checkpoints,
all against a countdown clock.

Built with **Babylon.js** + **Vite**.

**The main mode is NUMB AND NUMBER: Srinagar to Kanyakumari, 3,613 km, one life, against the clock.** The bike rolls
along by itself; hold **W** to make up time, **S** to slow down, **Space** to jump potholes, boulders, branches, shredded
tyres, landslide rubble and washouts. Every city resets the countdown. The road is generated from the date, so everyone
rides the same one each day. Stages are built ahead of the bike in small slices, so the road never stops. Distances are
approximate. See `k2k.js` (route, road generator, clock, all the difficulty numbers) and `k2kui.js` (HUD, end picture).
On a phone it plays upright or sideways: right thumb gas, left thumb jump.

## Run it

```bash
npm install
npm run dev
```

Then open the printed local URL — the **2.5D game is the root page**. (The earlier 3D prototype is at `/prototype.html`.)

## Controls

| Key | Action |
| --- | --- |
| **W** | throttle |
| **S** | brake |
| **Space** | jump / hop |
| **R** | restart |

**Into the Ghats** (`rules: 'trials'` in `level.js`) is about the ride: hold the gas, and hop the two washouts
with **Space** when prompted. The bike levels itself in the air. Miss a gap and it shatters, and you are riding
again on the run-up a third of a second later.

**On mobile / touch devices** the game auto-switches to a minimal on-screen control set (rotate to
landscape): a red **GAS** button on the right, **JUMP** on the left, and a **⟳** restart in the centre.
It also drops to a lighter render tier (capped resolution, smaller shadow map, less ground cover) to hold framerate.
Append `?touch=1` to the URL to force the touch layer on any device.

The bike rolls in from the far horizon during a 3-2-1 countdown and reaches the start line exactly at
**GO**; after GO it creeps forward with a pulsating **W** prompt until you throttle. Each level is a
**Time Attack** — beat the clock, grab checkpoint time bonuses, and clear the water gaps.

## Layout

- `index.html` + `src/game25/` — the 2.5D Pass Attack game, served at the root (`main25.js` = state
  machine, physics, camera, HUD; `level.js` = leg data and track maths; `world.js` = the landscape for each place;
  `geo.js` = low-poly geometry builder; `trials.js` = Trials ride rules; `debris.js`, `riderRig.js`,
  `wheels.js`, `sfx.js` = shards, rider animation, tyres and synthesised sound)
- `prototype.html` + `src/game/` — an earlier 3D expedition prototype ("First Light, Alibaug")
- `public/` — runtime assets (`.glb` models)
- `tools/` — mesh conversion / preprocessing scripts

## Attribution

See `ATTRIBUTION_CC-BY-4.0.txt` for model attribution.
