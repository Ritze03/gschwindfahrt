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

A traffic vehicle with `under` (semi, 16 m) is solid only at the cab (full width, `u` 3.5 to 8). `UNDER` is imported from `src/trucks.js` (`u` = metres from the truck's centre towards its front; the rear end is `u` = -8). The two rear wheel sets are ONE range, `u` -7.2 to -5.2 (exactly where the model draws the wheels), 0.3 m wide at |x| 1.06 to 1.36. They are soft: touching one never crashes or squeezes, it only pushes you out sideways and cancels the sideways speed into it, so from between the wheels you cannot steer through a wheel set while you are beside it. Everything else is open: in from behind between the wheels, in from the side, staying under, out sideways, at any speed difference, both directions. The cab from behind (or head-on when oncoming) crashes like any end hit.

**Reward.** A semi gives its close call when you leave the space under the trailer sideways, alive, once per truck (`seen`): you were underneath (`st.under` holds the truck's id: your centre within the truck's width, |x distance| < `w/2`, and between the rear end and the cab, `u` -8 to 3.5) and are now out to the side (hit boxes no longer overlap sideways). Either side, either direction, also in at one side and out at the other. Dropping back out of the rear end gives nothing. The stage conditions are the general ones (95% of top speed, 1.5 m of weaving, measured as it is). A semi passed at its side without having been under keeps the normal close-call rule; being under and the normal rule never both count for one truck, whichever comes first. A touched cab (`seen`) forfeits it. `st.under` is reset by `spawn` and when that truck leaves the traffic list.

Reach (Coupe, simulated, no tuning): leaving needs about 0.3 s of full steering (2.2 m to clear the half widths) and the free stretch past the wheels (`u` -3.3) to the cab contact (`u` 1.5) is only 4.8 m. Centred from behind that works up to a relative speed of about 20 m/s, nowhere near the 55 to 60 m/s of a Coupe at top speed passing a truck: there it takes braking first.

Why (leaving, not the centre): the first version gave the close call when the truck's centre passed over you. The cab starts 3.5 m beyond the centre, so at speed nobody gets out in time: with the Coupe at a relative 55 to 60 m/s the centre-crossing reward existed only at walking pace. Leaving sideways is the moment that actually shows the daring pass.

Why (one range): the wheels used to be two centres with a 0.6 m half length each (solid from u -7.8 to -4.6); the model draws them from -7.2 to -5.2, so the range is the truth.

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
