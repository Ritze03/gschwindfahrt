# gschwindfahrt

A fast first-person arcade racer for the browser: weave through motorway traffic at extreme speed. A hard enough impact ends the run; a graze only costs speed.

**[Play it here](https://ritze03.github.io/gschwindfahrt/)**

## Controls

- Keyboard: W/S or Up/Down for gas and brake, A/D or Left/Right to steer. Space or Enter: back in after a crash. Escape: menu.
- Mouse: move to steer, left button gas, right button brake.
- Controller: left stick or d-pad steers, right trigger gas, left trigger brake, A to confirm, B for the menu.

Braking helps steering. The menu has a volume slider and a mute button.

## Close calls

Pass a car without touching it for a close call. Drive at your top speed and change lanes between close calls: each one then adds a stack of +15 km/h, up to 5 (+75 km/h), and resets a 5 second timer. Close calls at lower speed or in the same lane still sound and feel good but give no stack.

Weave, do not hug the lane line. The mirror shows the road behind, and the ranking and two chips show how far ahead and behind your friends are.

## Other players

Players are solid. Steer into a friend and you shove them sideways (and bounce back), run into one from behind and the front car is pushed on while you lose speed; heavy cars (Van, Pickup) shove more, the Micro less, and the ram cars shove extra hard. A big speed difference also kicks the front car to the side, so you can ram someone into the rail or into traffic: if they crash soon after, they see who pushed them. Normal bumper to bumper driving in the slipstream is harmless, and nobody can be touched during the 2 seconds of protection after a respawn.

## Slipstream

Right behind another player you sit in their slipstream: less drag and a little extra speed. "Slipstream" shows on screen while it works.

## Trucks

Semis are 28 m long and open underneath everywhere behind the cab: you can drive in from behind or from the side, but you must swerve out sideways before the cab. Swerving out from under the trailer counts as a close call. Only the Micro fits between a truck and a normal car; for any other car the gap is a certain crash.

## Cars

Coupe (all-rounder), Muscle (fast pull), Supercar (highest top speed), Roadster (sharpest steering), Micro (smallest), Pickup (one ram), Van (three rams), Rally (rides guard rails), Wagon (keeps speed in bends), Wedge (launches the car it hits).

## With friends

Choose "Drive with friends" and send the room link. Players connect directly to each other, with no game server in between, so on some networks a connection is not possible. About 10 players fit in a room.

## Run it locally

```
npm ci
npm run dev
npm test
```
