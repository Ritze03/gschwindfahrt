# Module interfaces

The contract between all modules. Every module lives in one file and is built against this page alone. Back to [overview.md](overview.md).

## Units and axes

Metres, seconds, radians. `s` = distance along the road, growing in the player's driving direction. `x` = sideways offset from the road centre, right positive. three.js world, y up; at s=0 the road runs towards -z. Colours are hex numbers.

## Why

- **Everything in (s, x) road coordinates.** Only `s`, `x` (and speeds) go over the network; each browser derives world positions locally from its own road. Far distances stay precise and nothing 3D is ever synced.
- **Traffic is a closed-form function of seed and shared time.** No state, nothing to sync: every browser asks `traffic.near(s, t, ...)` with the shared `net.time()` and gets the same cars.
- **Lanes are 3.7 m wide** so the squeeze rule decides who fits between two neighbours: free gap = lane width minus half of each neighbour's hit width (a truck in full, a car at 90%), against 90% of the player's width. Between two cars every player car fits (at most 0.05 m short); between a truck and a medium car (1.8 m or wider) only the Micro fits; between two trucks nothing does. Traffic stands exactly in the lane centre (no jitter) because that margin is only about 2 cm.

## src/config.js (real)

LANE_W = 3.7; LANES = 5; HALF_ROAD = 9.25 (the guard rail faces stand at x = -9.25 and +9.25; `world.js` derives its markings, rails and gantry from it); LANE_X = [-7.4,-3.7,0,3.7,7.4]; LANE_V = [-33,-25,20,28,36] (m/s, negative = oncoming; neighbouring lanes at least 8 m/s apart); STEP = 1/120; SAFE_TIME = 2; NET_HZ = 15; HIT_SCALE = 0.9 (hitboxes are 90% of the visible size); COLORS = 10 objects {id,name,hex}: red, orange, yellow, green, teal, blue, purple, pink, white, black.

## src/hash.js (real, tested)

Integer-only, identical in every browser (Math.imul, shifts, xor; no Math.sin/pow/random).
- `strSeed(str)` -> uint32
- `hash(seed, a, b=0, c=0)` -> uint32 (a,b,c may be negative integers)
- `rand(seed, a, b, c)` -> float in [0,1)

## src/road.js

`createRoad(seed)` -> road
- `road.at(s)` -> `{px,py,pz,heading,pitch,curve}`: world position of the centre line as JS doubles, heading (yaw, 0 = towards -z, positive = turning left), pitch, curve = signed 1/radius (positive = left bend). Smooth; works for any s >= -500.
- `road.toWorld(s, x, out={x,y,z})` -> out
- `road.biome(s)` -> `{id:'mountain'|'desert'|'snow'|'city', next:id, mix:0..1}` (mix = blend towards next near a border)
- `road.grip(s)` -> 1 normally, lower on snow

## src/trucks.js

`TRUCKS = [semi, boxtruck]` (traffic only, never selectable or networked): car-shaped definitions `{id, name, length, height, stats:{width:2.72}, parts(kit)}`; semi length 28 with `under: UNDER`, box truck length 8.5. `MODELS = [...CARS, ...TRUCKS]`: a traffic object's `car` indexes MODELS (0-9 are the cars, 10 semi, 11 box truck); peers and the car picker stay on CARS.
- `UNDER = {cab:[9.5,14]}` (`player.js` imports it, no copy): the only solid part of the semi, `u` metres from its centre towards its own front; the 4.5 m cab at the front over the full width. Everything behind it is open underneath (deck at 2.3 m or higher); the rear wheels are drawn but not solid. The trailer's rear end is `u` = -14.

## src/traffic.js

`createTraffic(seed)` -> traffic. Closed form, no state: in lane L a car keeps speed LANE_V[L]; with u = s - LANE_V[L]*t the lane is cut into fixed slots (41 to 47 m, per lane), and hash(seed,L,slot) decides whether the slot has a vehicle, where, which model and colour. The position inside the slot comes from the vehicle's own length (bumper gap at least 12 m, a 28 m semi fits). Per-lane tables for fill probability and truck share (trucks only in lanes 0, 1, 2 and 4); about 81 vehicles per km in all lanes, 17% trucks (half semis); our lanes hold no vehicle near the solo start. Numbers and why: [driving.md](../features/driving.md#traffic-density-lanes-and-the-start). Only + - * / and Math.floor.
- `traffic.near(s, t, back, ahead, out=[])` -> array of `{id:'lane:slot', lane, s, x, v, dir:1|-1, car:index into MODELS, color:index into COLORS, w, l, large, under}`; `large` = width over 2.4 (both trucks), `under` = semi only (cars may drive below it, see UNDER). w and l come from MODELS; every field is set on reused pool objects too
- `pickLane(traffic, s, v, t, car)` -> `{lane: 2|3|4, free}`: the lane (of the three going our way) with the longest time `free` (s, at most 6) until the first contact after the 2 s protection of a player spawned at s, speed v, time t, who then holds the lane at full gas. `car` is the `CARS` entry (stats.top, stats.accel, length). Pure, allocates a result and a pooled `near()` call: for spawns only, not per frame.
- `pickReentry(traffic, friendS, v, t, car)` -> `{s, lane, free}`: same, over positions 8 to 44 m behind a friend; the nearest with `free` of at least 2 s, else the best.

## src/player.js

Pure logic, no DOM or three.
- `createPlayer(carDef)` -> state `{s,x,v,vx,steer,alive,safe (seconds left unhittable),dist,ramLeft,charge (0..1),boost (0..1),stacks (0..5),stackT (s left of the shared boost timer),load (0..1, smoothed brake),bumpT,draft (0..1, slipstream strength, for the HUD),under (id of the semi whose trailer the player is under, else null),wx and wd (weave: x at the last counted close call, largest sideways distance since),gone:Map id->time removed,seen:Map id->time (cars already counted or touched),ramDist,railT,scrapeT,purgeT,sv (shove speed from a player contact, m/s, decays in about 0.5 s; the car moves at vx + sv),pc:Map peerId->contact state (private to player.js),hitId and hitT (the peer that pushed you hard and the seconds left of 3),hitBy (peer id of whoever pushed you in the 3 s before the crash, else null; set on a crash, cleared by spawn),car:carDef}`
- `spawn(state,{s,x,v})` resets for a new run with safe = SAFE_TIME, dist = 0, stacks = 0
- `step(state,input,dt,{road,traffic,t,peers})` -> array of events `{type:'crash'|'scrape'|'ram'|'flip'|'near'|'bump', id?, side?:-1|1, power?:0..1, count?:boolean, peer?:boolean}`. `t` is the time at the **start** of the step. `peers` is the `net.peers()` array (living, non-stale ones give the slipstream and can be touched, see [../features/driving.md](../features/driving.md#contact-between-players)), or an empty array in solo; each entry needs `{id, car (index into CARS), s, x, v, vx, alive, safe, stale}`, a missing `vx` or `safe` counts as 0 / false. The array and the event objects are reused by the next call: consume them at once. `traffic.near()` results are pooled the same way: copy what you keep.
- 'near' is a close call (see [../features/driving.md](../features/driving.md)); `count` is true when it earned a boost stage (full speed and enough weaving), false when it only fires sound and rumble. 'bump' is a graze that did not crash; with `peer` true it is a contact with another player (`id` = the peer id, `power` = the impulse as a share of 11 m/s, at least 0.1), with `peer` false (always for traffic) it is a graze on a traffic car. `hitBy`: see the state. Rules, limits and constants: the driving page.
- `state.draft` (0..1) is the slipstream strength behind a player ahead; it rises in 0.5 s and falls in 1 s.

## src/input.js

`createInput(target)` -> `{poll(), rumble(power,ms), dispose()}`. `poll()` -> `{steer:-1..1 (right positive), gas:0..1, brake:0..1, action:boolean (true once per press: re-enter/confirm), back:boolean (once per press), device:'keyboard'|'mouse'|'pad'}`.

## src/world.js

`createWorld(scene, road)` -> `{update(s, time), dispose()}`. Road surface, lane marks, rails, scenery, sky, light, fog, by biome. It owns `scene.fog` and `scene.background`, and seeds its scenery from `road.seed`, so a room sees the same world. Fog ends at 680 m (traffic ends at 700 m, so cars are fully fogged before they appear). Ground beside the road reaches at most 0.8/|curve| into the inside of a bend (`world.js:groundReach`). Mesh vertices stay local to their chunk and the chunk object gets the big offset, so far distances stay precise.

## src/fleet.js

`createFleet(scene, road)` -> `{update({traffic:[...near() results minus gone], knocked:[...], peers:[...], origin:{x,y,z}, dt}), dispose()}`. Draws traffic (MODELS) with InstancedMesh, 64 per model and other players with name tags; instance matrices are relative to a group placed at `origin`.
- knocked item `{id, car, color, s, x, v, dir, ps, pv, side, kind:'ram'|'flip', age}`: the hit car's fields, the player's `s` and `v` at the hit (`ps`, `pv`), the side it is thrown to and seconds since the hit. main.js copies it from `traffic.near()` on the event and drops it after 3 s.
- `launchArc(age, pv, kind, out)` is exported: the flight of a knocked car from the player's speed at the hit (see the driving page).
- Lights glow through `glow(material)`, which patches `onBeforeCompile`. `Material.clone` drops that hook, so every material that needs it goes through `glow`, never a clone.

## src/cockpit.js

`createCockpit(camera)` -> `{setCar(carDef, hex), update({steer, speed, speed01, gas, shake, dt}), setVisible(bool), setMirror(texture)}`. `setMirror(texture)` shows that texture (the rear view, drawn flipped so it reads as a mirror) on the mirror plane; `null` goes back to the plain mirror colour.

## src/effects.js

`createEffects(renderer, scene, camera)` -> `{event(ev), update({speed01, boost, draft, alive, safe, biome, steer, gas, brake, dt}), render(), resize(w,h), setMirror(on), mirrorTexture, mirrorTarget}`. Owns field of view, shake, speed lines, crash tumble and the final draw. `steer` and `gas` fall back to `cockpitState` (exported by `cockpit.js`, written by the cockpit each update); `brake` dips the view; `draft` (0..1) adds speed lines and blur.
- `event`: a 'near' event with `count` false animates nothing (no kick, no flash).
- Rear-view mirror: a second camera looks backwards into a small render target (`mirrorTarget`, its texture is `mirrorTexture`, handed to `cockpit.setMirror`). `setMirror(on)` switches the drawing. `render()` draws the mirror first, every second frame while it is on, with everything attached to the camera (cockpit, speed lines, particles) hidden for that pass, then the main view.

## src/audio.js

`createAudio()` -> `{resume(), update({speed01, gas, boost, alive, menu, dt}), event(ev), setMuted(bool), muted, setVolume(0..1), volume}`. `menu: true` plays the quiet menu music. Volume (default 0.8) and mute persist in local storage; raising volume above 0 unmutes.

## src/net.js

`createNet({room, name, car, color}, {joinRoom, now}={})` -> `{time(), send({s,x,v,vx,alive,dist,safe}), peers(), status, onchange, jumps, synced, unreachable, leave()}`. The second argument exists for tests (inject a fake `joinRoom` and clock). Rules and reasons: [../features/online.md](../features/online.md).
- `time()` shared seconds since room start. The clock slews towards the best estimate, only jumps forward, and the older room clock wins.
- `jumps` counts forward jumps; `synced` is true after the first clock answer; `unreachable` is true when connection errors came up and no player is connected.
- `send` is called every frame; it limits itself to NET_HZ and sends at once when `alive` changes.
- `send`: `vx` is the total sideways speed (`player.vx + player.sv`), `safe` is `player.safe > 0` (protected).
- `peers()` -> `[{id,name,car,color,s,x,v,vx,alive,safe,dist,ping,stale}]` already predicted to time() (`vx` decayed like the position extrapolation); the array and objects are reused.
- `status` -> 'connecting'|'alone'|'connected'|'failed'
- `leave()` -> Promise
- Packet (`decodeLoc`): 64 bytes, 8 float64 `sent,s,x,v,vx,alive,dist,safe`; the older 56-byte packet without `safe` is still accepted and means not protected. Accepted: finite numbers, alive and safe exactly 0 or 1, -1000 < s < 3e6, 0 <= v <= 200, |vx| <= 50, |x| <= 50, 0 <= dist <= 1e9. Anything else is dropped. Greeting (`cleanHi`): name stripped of control characters and `<>`, 16 characters at most; car and color clamped to 0..9.
- trystero is loaded with a dynamic import inside createNet, so tests can import the file in Node.

## src/ui.js

`createUI(root, {cars, colors, onStart, onMenu, onMute, onVolume, volume, muted})` -> `{showMenu(), showHud(), update({...}), toast(text)}`
- `onStart({mode:'solo'|'room', room, name, car:index, color:index})`
- `update({speedKmh, dist, best, alive, ramLeft, charge, boost, stacks, stackT, draft, ahead, behind, safe, status, room, ranking:[{name,color,dist,alive,me,ds}]})`: `stacks` and `stackT` drive the close-call boost bar (the label shows +15 km/h per stack). `draft` (0..1) shows the slipstream badge above 0.15. `ahead` and `behind` are the nearest living, non-stale player within 300 m in front of / behind you as `{name, color, d}` (`d` metres, rounded to 5) or `null`, drawn as two chips. A ranking row's `ds` is that player's signed distance along the road to you (positive = ahead, rounded to 5 m) or `null` for yourself, dead or stale players.
- `onVolume(0..1)` on the slider; `onMute()` toggles and returns the new muted state. `volume` and `muted` are the starting values. Menu and HUD each have a mute button and slider, kept in step.
- The menu shows a 3D car preview; ui.js draws it with its own small renderer and kit.mesh.

## src/main.js

Not a module with an API. Wires the rest and owns the loop. Solo start: speed 45 m/s (`SOLO_V`) in the freest of the three lanes going your way (`traffic.js:pickLane`); re-entering a room (and joining when far from the group) puts you behind the best-placed living player at their speed, at the place `pickReentry` picks (8 to 44 m behind). In a room the spawn time is `net.time()`. Once per frame `net.peers()` is read and the same array feeds `step` (slipstream and player contact), the ranking and the chips. A crash with `player.hitBy` set shows the toast "<name> pushed you off the road" (ui.toast, name from the peer list); a peer 'bump' rumbles by its power; `audio.setCar?.(id)` is called in onStart before `audio.resume()`. In a room the seed is `strSeed` of the lower-case room code. Test hook: `window.__game` exposes `{t, room, player, fx, net, traffic, road, info, auto}`; setting `auto` to an input object replaces real input.

## src/cars

`src/cars/index.js` (real): `CARS` = array in this fixed order: coupe, muscle, supercar, roadster, micro, pickup, van, rally, wagon, wedge. The order is part of the network and traffic format.

`src/cars/<id>.js`: default export `{id, name, blurb (one short line), ability:'none'|'ram'|'rail'|'flip'|'grip', length, height, stats:{top, accel, steer, width, grip, ram, rail}, parts(kit) -> {paint: BufferGeometry, details: BufferGeometry}}`.
Model origin at ground level in the middle of the car, nose towards -z, real size in metres. `paint` takes the player's colour; `details` carries its own vertex colours. No driver figure; windows are dark and opaque. Stats are final; car workers only replace `parts()`.

| id | top m/s | accel m/s2 | steer m/s | width m | grip | ram | rail | ability | length m |
|---|---|---|---|---|---|---|---|---|---|
| coupe | 90 | 22 | 10 | 1.80 | 1 | 0 | 0 | none | 4.2 |
| muscle | 91 | 25.3 | 9.2 | 1.90 | 1 | 0 | 0 | none | 4.8 |
| supercar | 103 | 23 | 8.6 | 1.95 | 1 | 0 | 0 | none | 4.4 |
| roadster | 85 | 22 | 11.5 | 1.72 | 1 | 0 | 0 | none | 3.9 |
| micro | 82 | 22.5 | 10.8 | 1.54 | 1 | 0 | 0 | none | 2.9 |
| pickup | 86 | 21 | 9.4 | 1.98 | 1 | 1 | 0 | ram | 5.2 |
| van | 80 | 19.5 | 8.8 | 2.06 | 1 | 3 | 0 | ram | 5.0 |
| rally | 88 | 23 | 10.6 | 1.80 | 1 | 0 | 1 | rail | 4.0 |
| wagon | 90 | 20 | 9.8 | 1.86 | 1.15 | 0 | 0 | grip | 4.7 |
| wedge | 94 | 22.5 | 9.6 | 1.92 | 1 | 0 | 0 | flip | 4.3 |

## src/kit.js (real)

Low-poly helpers shared by all cars, returning non-indexed, flat-shaded BufferGeometry with position, normal and color attributes so everything can be merged. Default export is an object with all of these (cars receive it as `kit` in `parts(kit)`).
- `box(w,h,l,{x,y,z,rx,ry,rz,color})` centred
- `prism(profile,width,{x,y,z,color})` extrudes a side profile `[[z,y],...]` across the car's width, centred on x (the main body tool; handles concave outlines via ExtrudeGeometry)
- `taper(w1,w2,h,l1,l2,{x,y,z,color})` box with a smaller top, for cabins (centred on its origin)
- `wheel(radius,width,{x,y,z})` low-poly tyre plus light hubcap
- `merge([...])` -> one BufferGeometry
- `mesh(carDef, hex)` -> THREE.Group with one paint mesh (material colour = hex) and one details mesh (vertexColors), cached geometry per car; materials: flat-shaded MeshLambertMaterial.
