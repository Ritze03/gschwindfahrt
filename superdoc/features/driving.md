# Driving feel

How a car moves, what crashes it and what rewards it. All of it is `src/player.js` (pure logic, tested in `test/player.test.js`); constants sit at the top of that file. Back to [overview.md](../architecture/overview.md); signatures in [interfaces.md](../architecture/interfaces.md).

## Gas and brakes

`PULL` 1.05 and `TAPER` 7 (accel = `stats.accel * PULL * (1 - (v/top)^TAPER)`) and `BRAKE` 55 m/s2. The Coupe reaches 95% of its top in about 4.3 s (cars 3.8 to 4.7 s) and really reaches it; braking from top takes about 1.6 s (Coupe 70 m, Supercar 92 m). The differences between the cars stay in `stats.accel` and `top`.

Why: the user: "cars should accelerate faster and brake quicker". A high `TAPER` keeps the pull strong almost up to the top instead of creeping towards it.

## Contact with traffic (impact model)

Hit boxes are `HIT_SCALE` (90%) of the visible size; large vehicles (`large`: trucks) count with their full width and length. Nothing happens in `safe` time (2 s after a spawn, 0.3 s after a ram or flip). A contact is judged once, when it starts, by which axis was entered last:

- **END contact** (nose into a tail, or head-on): `impact = closing speed * q^2`, where `q` grows with the overlap width up to half the narrower car (`CORNER_FULL`), so a corner touch is soft. The limit is `(CRASH_RATIO - 1) * |car speed|`, i.e. you crash only when you close faster than 20% of the other car's speed. Oncoming cars therefore have a high limit (their own speed counts) but also a huge closing speed.
- **SIDE contact** (you steer into its flank): impact is your sideways speed into it, limit `SIDE_CRASH` = 7 m/s.
- **Below the limit** it is a **graze**: you lose speed from 2% up to 20% by `impact/limit` (1.3x against oncoming), and `bump` pushes you out sideways, or holds you behind a same-direction car at 97% of its speed. A 'bump' event fires at most every 0.33 s.
- **Squeeze**: touching vehicles on both sides (or one and the rail) leave less width than you have. Missing up to `SQUEEZE_OK` = 0.5 m scrapes through, losing `SQUEEZE_DRAG` m/s2 per contact. More is judged like an END contact on the slowest one touched. If one of them is large there is no tolerance (`SQUEEZE_BIG` = 5 mm for rounding).
- Above the limit: crash, unless an ability absorbs it (below).

Why (large vehicles): the user: "if there's two big cars that you can't squeeze in between them, that should only work if there's medium cars or smaller cars, otherwise, it should be a certain crash. Only for the micro car that should fit in between a large and a medium-sized car." With 3.7 m lanes a truck (2.72 m) and a medium car leave 1.41 to 1.53 m: only the Micro (hit width 1.386) fits; two trucks leave 0.98 m. Sweeping every car, sideways offsets (within 5 cm of the gap centre), staggers up to 6 m, oncoming or not, shows no slip-through (`test/player.test.js`): the pushes out of one vehicle land in the other while both are alongside.

Why: the user asked: "Driving into a car should only crash the player if it's above a certain speed faster than the other car, like if it's more than 20%", and "squeezing through cars shouldn't just immediately crash the player only based on the speed. It should actually calculate some type of impact". So a crash compares the closing speed with a limit, and a squeeze is an impact calculation, not a speed check.

Guard rails crash only a hard hit (sideways speed above `RAIL_LIMIT * steer`, over `RAIL_CRASH_V` m/s); otherwise they scrape and cost a little speed.

## Driving under a semi

A traffic vehicle with `under` (semi, 28 m) is solid only at the cab (full width, 4.5 m at the front: `u` 9.5 to 14). `UNDER = {cab}` is imported from `src/trucks.js` (`u` = metres from the truck's centre towards its front; the rear end is `u` = -14). Everything behind the cab is open underneath (deck at 2.3 m) over the full width: in from behind, in from the side, staying under, out sideways, at any speed difference, both directions. The two rear wheel sets are drawn at both sides of the rear end but are NOT solid. The cab from behind (or head-on when oncoming) crashes like any end hit. The model has a dark panel, a warning stripe and two red lamps on the cab's rear face, so the cab reads from far away when looking out from under the trailer.

**Reward.** A semi gives its close call when you leave the space under the trailer sideways, alive, once per truck (`seen`): you were underneath (`st.under` holds the truck's id: your centre within the truck's width, |x distance| < `w/2`, and at least `UNDER_IN` = 4 m in from the rear end, up to the cab) and are now out to the side (hit boxes no longer overlap sideways). Either side, either direction, in at one side and out at the other anywhere along the open length. Clipping the rear corner (out again within 4 m) and dropping back out of the rear end give nothing. The stage conditions are the general ones (95% of top speed, 1.5 m of weaving, measured as it is). A semi passed at its side without having been under keeps the normal close-call rule; being under and the normal rule never both count for one truck, whichever comes first. A touched cab (`seen`) forfeits it. `st.under` is reset by `spawn` and when that truck leaves the traffic list (`traffic.near(.., 20, 20)` in `player.step`: the centre of a 28 m semi can be 14 m from you while you are under it).

Reach (simulated with the real `step()`, held speed, full steering from a chosen point, truck 24/28/32 m/s, offset 0 / +-0.5 m; measured with the old lane speeds, not repeated for 20/28/36: semis only drive in lanes 2 and 4 now, so 20 m/s (about 4 m/s more relative speed, a slightly shorter window) and 36 m/s (longer window): leaving takes about 0.3 s of full steering (17 m at 57 m/s relative) and the open stretch is 23.5 m (rear end to cab). Window for the START of steering that ends in a counted close call: Coupe at 95 to 100% of top 0.167 to 0.25 s (worst case 0.167 s: 100% top vs a truck at 24 m/s, offset +0.5 m), Van 0.19 to 0.28 s, Micro 0.23 to 0.33 s, Supercar 0.04 to 0.15 s (it is too fast, no tuning for it); starts from about 10 m before the rear end up to 1 m inside work, later ends at the cab. The window moves about 8 m per metre of lateral offset. In from the neighbouring lane (3.7 m away) and out at the other side does not work at top speed (it needs about 6 m of sideways travel, over 0.8 s, the stretch is gone in 0.4 s): the Coupe manages it up to about 70 m/s against a 24 m/s truck (window 0.13 s, 0.36 s at 60 m/s, 1.2 s at 36 m/s). Entering from the side is for being close to the truck's speed, entering from behind is the high-speed stunt. Length 26 m was too short (Coupe window 0.13 s), 27 m borderline (0.15 s), so 28.

Why (leaving, not the centre): the first version gave the close call when the truck's centre passed over you. The cab starts 3.5 m beyond the centre, so at speed nobody gets out in time: with the Coupe at a relative 55 to 60 m/s the centre-crossing reward existed only at walking pace. Leaving sideways is the moment that actually shows the daring pass.

Why (length 28, wheels not solid): with the 16 m semi the stunt was impossible at racing speed: 4.8 m free between wheels and cab against 17 m needed, so only up to about 20 m/s faster than the truck, while the boost needs 95% of top. Longer trailer = more road to cross. The wheel sets used to be walls for sideways moves; at 55 m/s relative you pass them in a few hundredths of a second, and as walls they only blocked the way out. The reward needs 4 m in so that clipping the corner earns nothing.

Why: the user: "There should be trucks with cargo and the user should be able to drive below them like they do in cars or the Fast and the Furious movie."

## Slipstream

`st.draft` (0 to 1, for the HUD) follows a living, not stale peer (`step` option `peers`: `{s, x, v, alive, stale}`) that is 4 to 45 m ahead, at most 1.6 m to the side and faster than 20 m/s. Full strength within 20 m, linear to 0 at 45 m, sideways fade from 1.0 to 1.6 m. It rises in 0.5 s and falls in 1 s. At full draft: top speed +10%, pull +30%, coasting drag halved. After pulling out the speed above the normal top falls with the draft. Traffic gives none.

Why: the user: "Driving behind another player should give you a speed boost because of the aero and a reduced drag because it's he's drawn behind another car."

## Load (braking helps steering)

`load` follows the brake input (0.12 s smoothing), faded by low grip. At full load: sideways steering speed up to +35% (`LOAD_SPEED`), response 35% quicker (`LOAD_TAU_CUT`), bend push 60% weaker (`LOAD_WIND_CUT`). The rail crash limit uses the same raised steering.

Why: the user: "braking should increase the ability to steer, so there should be less understeer basically while there's more load on the front tires."

## Close calls and stacks

A close call: your centre passes a car's centre with the hit boxes not overlapping and a side gap under `NEAR_GAP` = 0.7 m, once per car (`seen`); a semi instead gives it when you leave the space under its trailer (see above). The safe time counts too, but driving through a car then does not (the boxes overlap). A **stack** is +15 km/h (`STACK_V`) on the top speed, up to `STACK_MAX` = 5 (+75 km/h), with one shared timer `stackT` set to `STACK_TIME` = 5 s on every counted close call. When it runs out all stacks go. A crash clears them. With gas held the car accelerates to the raised top at `STACK_PULL`; above the top it falls back at `STACK_FALL`. Bend speed loss ignores the boost.

A close call **counts** (adds a stack, resets the timer) only if both hold: the car is at 95% of its own top speed (`NEAR_SPEED`, top without stacks and slipstream), and it has weaved: at least `WEAVE` = 1.5 m sideways from where it was at the last counted call (`st.wx`, largest distance since `st.wd`; the first call after a spawn is free; stages running out do not reset it). Otherwise the 'near' event still fires (sound, rumble) with `count: false` and nothing else happens.

Why: the user: "Close calls should give the player a 30km/h speedboost, that lasts for 5 seconds. It should be stackable up to 5 boosts (150km/h) extra. Stacked close calls should reset the time to 5 seconds, but not go above it." Later: "The boost should be 15km/h per stage and only, when the car was at its max speed already", and "it should be more encouraged to switch lanes and weave through cars, instead of just driving inbetween two lanes and getting every boost." Driving straight between two lanes gets one stage per run, weaving gets one per lane change. The separate `boost` (0..1, rail rally and the Wedge) is a smaller, different effect.

## Abilities

Each car has one (`stats` in [interfaces.md](../architecture/interfaces.md), text in `src/ui.js`):
- **ram** (pickup 1 charge, van 3): a hit over the limit launches the car instead of crashing; costs 15% speed, a charge refills per 2500 m (`RAM_REFILL`).
- **rail** (rally): rails scrape without crashing and add boost.
- **flip** (wedge): one charge, refills per 600 m (`FLIP_REFILL`); a hit over the limit launches the car higher and gives half a boost.
- **grip** (wagon, grip 1.15): no speed loss in bends, half the bend push.

## Launched cars

Rammed and flipped cars fly in `fleet.js:launchArc`, computed from the player's speed at the hit (`pv`): a flipped car (Wedge) starts at the player's nose, peaks about 10 m ahead, crosses over the roof after about 1.1 s (about 4.7 m up at 80 m/s) and lands about 20 m behind; a rammed car is thrown ahead and off to the side.
Why: launched cars must be visible. Computed from the car's own speed they would fall behind the player at once and vanish from the cockpit view. The flipped car crosses high enough not to fall into the windscreen of the first-person camera.

## Traffic density, lanes and the start

Constants and tables are at the top of `src/traffic.js`; `src/config.js:LANE_V` holds the lane speeds. Measured with the real `step()` and road (a beam-search planning driver: always full gas, 12 steering pieces of 0.2 s, 48 candidates, three steer values), see "How it was measured".

**Lanes.** Lane speeds are `LANE_V = [-33, -25, 20, 28, 36]` m/s: neighbouring lanes always differ by at least 8 m/s (checked by a test), so a wall of cars in our three lanes does not stay lined up and no two lanes ever move together. Every vehicle of a lane keeps that lane's speed, otherwise they would drive into each other. Why: the user: "it's fine if all three lanes are blocked at once, and the player can still take the opposite road, like the oncoming traffic, and you should just make sure that to make it easier, but still kind of punishing if the player doesn't take the risk, that three cars that are driving next to each other that they never have the same speed." With 24/28/32 the lanes drift against each other at only 4 m/s, so a dense stretch in one lane lines up with the next lane's for tens of seconds.

**Density.** Slots (m) `[41, 41, 43, 45, 47]`, fill probability per run of 8 slots 40 to 70% in the oncoming lanes and 60 to 100% in ours. Vehicles per km (all five lanes / our three): old traffic 44 / 24, now 81 / 54. The oncoming lanes are thinner than our own on purpose: they are the real but risky way round a wall (closing speed about 115 m/s, no time for a mistake). Trucks 17% of all vehicles, half of them semis, only in the oncoming lanes and in our two outer lanes (25% there), the middle lane of ours has 3%: two trucks next to each other in our lanes is the exception (a car between two trucks does not fit, only a Micro between a truck and a car). Same-lane gap is at least 12 m (a 28 m semi needs 40 m, plus 1 m per slot step). Why this and not more or less: the first doubling to 62 m per lane (all lanes alike, trucks anywhere) left the planner 1.9 km median (impassable places about 0.4 per km), so the close-call boosts (95% of top speed, weaving) were out of reach for a very good driver. The rule now is: a driver who uses all five lanes gets through at full speed (median at or above 9.6 km, capped at 90 to 120 s), but one who stays in our three lanes does clearly worse (about 5.6 km median, 3 of 20 survive 90 s), so leaving our lanes pays and staying is punished.

**Solo start.** `START_FREE`: our lanes hold no vehicle that would be 95 to 195 m ahead of the start when the 2 s protection ends (the Coupe is at s of about 130 then), so the unchanged start (s = 0, t = 0, 45 m/s: same road and traffic on every restart) always has free road: at least 60 m in the tests. Why: with only a lane choice at a fixed place the old rule ended the protection inside a vehicle in 14% of the starts.

**Lane and place when the protection ends** (`traffic.js:pickLane`, `pickReentry`; main.js only calls them). For each of our three lanes: the time until the first contact after the protection ends if the player holds the lane at full gas, with bumper gaps (vehicle length / 2 plus half the player's length; for a semi only the cab, the trailer is open underneath). The player's speed is estimated with the real gas curve (`1.05 * accel * (1 - (v/top)^7)`, falls at most 15 m/s2 above the top) and the worst of 98%, 100% and 102% of that speed counts. A vehicle on top of the player when the protection ends gives 0 s, faster ones from behind are found by the same walk (0.02 s steps, 6 s). Best lane = longest free time. Re-entering next to a friend: positions 8 to 44 m behind them in steps of 2 m (all in the slipstream range), the nearest one whose best lane stays free for 2 s after the protection wins, else the best of all. Why: the old rule looked at four instants and cars slipped through in between (about 20% under 15 m of free road, 8% to 14% of the re-entries ended inside a vehicle). With the 12/20/28/36 m positions the measure was 2% under 25 m, with 2 m steps it is below that.

**How it was measured** (scratch scripts, not in the repo): planner at 85 m/s from the solo start, Coupe 20 seeds, up to 90 or 120 s; "impassable" = a decision where every steering sequence of the search dies within 2.4 s, per km driven; restricted to our lanes = the search may not go left of x = -0.95. Deaths were checked against a search six times wider started 1.2 s earlier: 0 of the deaths for the chosen setting were avoidable (a narrower search, 24 wide, missed some). The static check in `test/traffic.test.js` is a perfect-foresight lane-graph driver at 85 m/s and lanes changed in 0.45 s: it counts places where every lane is blocked.
