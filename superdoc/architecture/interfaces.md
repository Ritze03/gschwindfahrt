# Module interfaces

The contract between all modules. Every module lives in one file and is built against this page alone. Back to [overview.md](overview.md).

## Units and axes

Metres, seconds, radians. `s` = distance along the road, growing in the player's driving direction. `x` = sideways offset from the road centre, right positive. three.js world, y up; at s=0 the road runs towards -z. Colours are hex numbers.

## Why

- **Everything in (s, x) road coordinates.** Only `s`, `x` (and speeds) go over the network; each browser derives world positions locally from its own road. Far distances stay precise and nothing 3D is ever synced.
- **Traffic is a closed-form function of seed and shared time.** No state, nothing to sync: every browser asks `traffic.near(s, t, ...)` with the shared `net.time()` and gets the same cars.
- **Lanes are 4.4 m wide** so there is always a gap between two cars side by side (the widest car is 2.06 m).

## src/config.js (real)

LANE_W = 4.4; LANES = 5; HALF_ROAD = 11 (guard rails stand at x = -11 and +11); LANE_X = [-8.8,-4.4,0,4.4,8.8]; LANE_V = [-31,-26,24,28,32] (m/s, negative = oncoming); STEP = 1/120; SAFE_TIME = 2; NET_HZ = 15; HIT_SCALE = 0.9 (hitboxes are 90% of the visible size); COLORS = 10 objects {id,name,hex}: red, orange, yellow, green, teal, blue, purple, pink, white, black.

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

## src/traffic.js

`createTraffic(seed)` -> traffic. Closed form, no state: in lane L a car keeps speed LANE_V[L]; with u = s - LANE_V[L]*t the lane is cut into fixed slots, and hash(seed,L,slot) decides whether the slot has a car, where, which model, colour and small sideways offset (at most 0.1 m). Only + - * / and Math.floor.
- `traffic.near(s, t, back, ahead, out=[])` -> array of `{id:'lane:slot', lane, s, x, v, dir:1|-1, car:index into CARS, color:index into COLORS, w, l}`

## src/player.js

Pure logic, no DOM or three.
- `createPlayer(carDef)` -> state `{s,x,v,vx,steer,alive,safe (seconds left unhittable),dist,ramLeft,charge (0..1),boost (0..1),gone:Map id->time removed, car:carDef}`
- `spawn(state,{s,x,v})` resets for a new run with safe = SAFE_TIME, dist = 0
- `step(state,input,dt,{road,traffic,t})` -> array of events `{type:'crash'|'scrape'|'ram'|'flip'|'near', id?, side?:-1|1, power?:0..1}`

## src/input.js

`createInput(target)` -> `{poll(), rumble(power,ms), dispose()}`. `poll()` -> `{steer:-1..1 (right positive), gas:0..1, brake:0..1, action:boolean (true once per press: re-enter/confirm), back:boolean (once per press), device:'keyboard'|'mouse'|'pad'}`.

## src/world.js

`createWorld(scene, road)` -> `{update(s, time), dispose()}`. Road surface, lane marks, rails, scenery, sky, light, fog, by biome. Mesh vertices stay local to their chunk and the chunk object gets the big offset, so far distances stay precise.

## src/fleet.js

`createFleet(scene, road)` -> `{update({traffic:[...near() results minus gone], knocked:[...], peers:[...], origin:{x,y,z}, dt}), dispose()}`. Draws traffic with InstancedMesh and other players with name tags; instance matrices are relative to a group placed at `origin`.

## src/cockpit.js

`createCockpit(camera)` -> `{setCar(carDef, hex), update({steer, speed, speed01, gas, shake, dt}), setVisible(bool)}`

## src/effects.js

`createEffects(renderer, scene, camera)` -> `{event(ev), update({speed01, boost, alive, safe, biome, dt}), render(), resize(w,h)}`. Owns field of view, shake, speed lines, crash tumble and the final draw.

## src/audio.js

`createAudio()` -> `{resume(), update({speed01, gas, boost, alive, dt}), event(ev), setMuted(bool), muted}`

## src/net.js

`createNet({room, name, car, color})` -> `{time(), send({s,x,v,vx,alive,dist}), peers(), status, onchange, leave()}`
- `time()` shared seconds since room start
- `send` is called every frame; it limits itself to NET_HZ
- `peers()` -> `[{id,name,car,color,s,x,v,alive,dist,ping,stale}]` already predicted to time()
- `status` -> 'connecting'|'alone'|'connected'|'failed'
- `leave()` -> Promise
- trystero is loaded with a dynamic import inside createNet, so tests can import the file in Node.

## src/ui.js

`createUI(root, {cars, colors, onStart, onMenu, onMute})` -> `{showMenu(), showHud(), update({...}), toast(text)}`
- `onStart({mode:'solo'|'room', room, name, car:index, color:index})`
- `update({speedKmh, dist, best, alive, ramLeft, charge, boost, safe, status, room, ranking:[{name,color,dist,alive,me}]})`
- The menu shows a 3D car preview; ui.js draws it with its own small renderer and kit.mesh.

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
