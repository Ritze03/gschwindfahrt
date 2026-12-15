# Architecture Overview

Project: `gschwindfahrt`. A browser first-person arcade racer: endless seeded road, weave through traffic, one hit crashes you, one key re-enters next to your group. Online play over Trystero (peer to peer). Every browser computes road, traffic and its own movement; only car locations are shared. All art and sound is generated in code, no asset files. Plain JavaScript ES modules, three.js, Vite. Served by GitHub Pages under `/gschwindfahrt/`.

## Big picture

One page, one canvas (`#game`) and a DOM layer (`#ui`). `src/main.js` wires the modules and runs the loop. Exact signatures of every module: [interfaces.md](interfaces.md).

## Process model

Single browser thread. Fixed-step simulation (`STEP` = 1/120 s) inside a `requestAnimationFrame` render loop. Network messages arrive asynchronously through Trystero.

## Data flow

input -> `player.step` (uses `road`, `traffic`, shared time `net.time()`) -> events to `effects` and `audio`. Player state `{s,x,v,vx,alive,dist}` -> `net.send`. `net.peers()` and `traffic.near()` -> `fleet.update`. Camera is placed from `road.toWorld(s,x)`; `world` and `effects` draw. Road, traffic and cars are pure functions of the seed and time, so only (s, x) positions are networked.

## Module map

All in `src/`, one file each:
- `config.js` constants; `hash.js` integer hashing; `kit.js` low-poly model helpers
- `road.js` centre line, biomes, grip; `traffic.js` closed-form traffic
- `player.js` pure movement and collision logic
- `input.js` keyboard, mouse, pad; `ui.js` menu and HUD
- `world.js` road, scenery, sky; `fleet.js` traffic and peers; `cockpit.js` interior; `effects.js` camera effects and final render
- `audio.js` generated sound; `net.js` Trystero room and prediction
- `cars/` the ten cars, `cars/index.js` fixed order
- `main.js` wiring and loop; `style.css`

Tests are in `test/` (`npm test`, Node's built-in runner).

## Where to look for X

- Any module's signature or the car stats: [interfaces.md](interfaces.md)
- Car shapes: `src/cars/<id>.js`; helpers: `src/kit.js`
- Traffic rules and lane speeds: `src/traffic.js`, `src/config.js`
- Deploy: `.github/workflows/pages.yml`
