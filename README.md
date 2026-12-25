# NX500 — Pass Attack

A browser-based 2.5D Trials / hill-climb time-attack game built around a Honda NX500, in a strict
**Superhot** art style (pale monochrome world; red reserved only for the hero bike, hazards,
checkpoints, the finish, and a low-time clock). The narrative arc runs **Pune → Konkan coast → Goa**;
the first built leg is **"Creeks & Backwaters"** — water crossings, fords, a gap jump, and checkpoints,
all against a countdown clock.

Built with **Babylon.js** + **Vite**.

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
| **A / D** | rotate in the air |
| **R** | restart |

**Into the Ghats rides by Trials rules** (`rules: 'trials'` in `level.js`): time slows in the air, and you
tilt the bike to match the outline where it will land (**W** nose up, **S** nose down). Clean landings give
speed; bad ones destroy the bike. On climbs, holding **W** lifts the front wheel until it loops out, and
leaning forward with **D** holds it down but spins the rear.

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
