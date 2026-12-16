# Architecture Overview

Project: `gschwindfahrt`. A browser first-person arcade racer: endless seeded road, weave through traffic, a hard enough impact crashes you (a graze does not), close calls stack a speed boost, one key re-enters next to your group. Online play over Trystero (peer to peer). Every browser computes road, traffic and its own movement; only car locations are shared. All art and sound is generated in code, no asset files. Plain JavaScript ES modules, three.js, Vite. Served by GitHub Pages under `/gschwindfahrt/`.

## Big picture

One page, one canvas (`#game`) and a DOM layer (`#ui`). `src/main.js` wires the modules and runs the loop. Exact signatures of every module: [interfaces.md](interfaces.md).

## Process model

Single browser thread. Fixed-step simulation (`STEP` = 1/120 s) inside a `requestAnimationFrame` render loop. Network messages arrive asynchronously through Trystero.

## Data flow

input -> `player.step` (uses `road`, `traffic`, shared time `net.time()`) -> events to `effects` and `audio`. Player state `{s,x,v,vx+sv,alive,dist,safe}` -> `net.send`; `net.peers()` -> `step` for slipstream and player contact. Events (`near`, `bump`, `scrape`, `ram`, `flip`, `crash`) go to `effects`, `audio` and rumble; `ram` and `flip` also add a knocked car to `fleet`. `net.peers()` and `traffic.near()` -> `fleet.update`. Camera is placed from `road.toWorld(s,x)`; `world` and `effects` draw. Road, traffic and cars are pure functions of the seed and time, so only (s, x) positions are networked.

## Module map

All in `src/`, one file each:
- `config.js` constants; `hash.js` integer hashing; `kit.js` low-poly model helpers
- `road.js` centre line, biomes, grip; `traffic.js` closed-form traffic; `trucks.js` semi and box truck models, `MODELS`, `UNDER`
- `player.js` pure movement and collision logic
- `input.js` keyboard, mouse, pad; `ui.js` menu and HUD
- `world.js` road, scenery, sky, fog; `fleet.js` traffic and peers; `cockpit.js` interior; `effects.js` camera effects and final render
- `audio.js` generated sound; `net.js` Trystero room and prediction
- `cars/` the ten cars, `cars/index.js` fixed order
- `main.js` wiring and loop; `style.css`

Feature pages: [driving.md](../features/driving.md) and [online.md](../features/online.md); index: [../README.md](../README.md).

Tests are in `test/` (`npm test`, Node's built-in runner).

## Where to look for X

- Any module's signature or the car stats: [interfaces.md](interfaces.md)
- Car shapes: `src/cars/<id>.js`; helpers: `src/kit.js`
- Traffic rules and lane speeds: `src/traffic.js`, `src/config.js`; truck shapes and the drive-under zones: `src/trucks.js`
- Collision, load, close-call stacks, abilities: [features/driving.md](../features/driving.md), `src/player.js`
- Rooms, clock, prediction, limits: [features/online.md](../features/online.md), `src/net.js`
- Test hook for scripted runs: `window.__game` in `src/main.js`
- Deploy: `.github/workflows/pages.yml`
