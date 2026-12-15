# Driving feel

How a car moves, what crashes it and what rewards it. All of it is `src/player.js` (pure logic, tested in `test/player.test.js`); constants sit at the top of that file. Back to [overview.md](../architecture/overview.md); signatures in [interfaces.md](../architecture/interfaces.md).

## Contact with traffic (impact model)

Hit boxes are `HIT_SCALE` (90%) of the visible size. Nothing happens in `safe` time (2 s after a spawn, 0.3 s after a ram or flip). A contact is judged once, when it starts, by which axis was entered last:

- **END contact** (nose into a tail, or head-on): `impact = closing speed * q^2`, where `q` grows with the overlap width up to half the narrower car (`CORNER_FULL`), so a corner touch is soft. The limit is `(CRASH_RATIO - 1) * |car speed|`, i.e. you crash only when you close faster than 20% of the other car's speed. Oncoming cars therefore have a high limit (their own speed counts) but also a huge closing speed.
- **SIDE contact** (you steer into its flank): impact is your sideways speed into it, limit `SIDE_CRASH` = 7 m/s.
- **Below the limit** it is a **graze**: you lose speed from 2% up to 20% by `impact/limit` (1.3x against oncoming), and `bump` pushes you out sideways, or holds you behind a same-direction car at 97% of its speed. A 'bump' event fires at most every 0.33 s.
- **Squeeze**: touching cars on both sides (or a car and the rail) leave less width than you have. Missing up to `SQUEEZE_OK` = 0.5 m scrapes through, losing `SQUEEZE_DRAG` m/s2 per contact. More is judged like an END contact on the slowest car touched.
- Above the limit: crash, unless an ability absorbs it (below).

Why: the user asked: "Driving into a car should only crash the player if it's above a certain speed faster than the other car, like if it's more than 20%", and "squeezing through cars shouldn't just immediately crash the player only based on the speed. It should actually calculate some type of impact". So a crash compares the closing speed with a limit, and a squeeze is an impact calculation, not a speed check.

Guard rails crash only a hard hit (sideways speed above `RAIL_LIMIT * steer`, over `RAIL_CRASH_V` m/s); otherwise they scrape and cost a little speed.

## Load (braking helps steering)

`load` follows the brake input (0.12 s smoothing), faded by low grip. At full load: sideways steering speed up to +35% (`LOAD_SPEED`), response 35% quicker (`LOAD_TAU_CUT`), bend push 60% weaker (`LOAD_WIND_CUT`). The rail crash limit uses the same raised steering.

Why: the user: "braking should increase the ability to steer, so there should be less understeer basically while there's more load on the front tires."

## Close calls and stacks

A close call: your centre passes a car's centre with the hit boxes not overlapping and a side gap under `NEAR_GAP` = 0.7 m, once per car (`seen`). The safe time counts too, but driving through a car then does not (the boxes overlap). Each close call adds a **stack**: +30 km/h to the top speed, up to `STACK_MAX` = 5 (+150 km/h), with one shared timer `stackT` set to `STACK_TIME` = 5 s on every close call (never higher). When it runs out all stacks go. A crash clears them. With gas held the car accelerates to the raised top at `STACK_PULL`; above the top it falls back at `STACK_FALL`. Bend speed loss ignores the boost.

Why: the user: "Close calls should give the player a 30km/h speedboost, that lasts for 5 seconds. It should be stackable up to 5 boosts (150km/h) extra. Stacked close calls should reset the time to 5 seconds, but not go above it." The separate `boost` (0..1, rail rally and the Wedge) is a smaller, different effect.

## Abilities

Each car has one (`stats` in [interfaces.md](../architecture/interfaces.md), text in `src/ui.js`):
- **ram** (pickup 1 charge, van 3): a hit over the limit launches the car instead of crashing; costs 15% speed, a charge refills per 2500 m (`RAM_REFILL`).
- **rail** (rally): rails scrape without crashing and add boost.
- **flip** (wedge): one charge, refills per 600 m (`FLIP_REFILL`); a hit over the limit launches the car higher and gives half a boost.
- **grip** (wagon, grip 1.15): no speed loss in bends, half the bend push.

## Launched cars

Rammed and flipped cars fly in `fleet.js:launchArc`, computed from the player's speed at the hit (`pv`): a flipped car (Wedge) starts at the player's nose, peaks about 10 m ahead, crosses over the roof after about 1.1 s (about 4.7 m up at 80 m/s) and lands about 20 m behind; a rammed car is thrown ahead and off to the side.
Why: launched cars must be visible. Computed from the car's own speed they would fall behind the player at once and vanish from the cockpit view. The flipped car crosses high enough not to fall into the windscreen of the first-person camera.
