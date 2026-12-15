# gschwindfahrt

A fast first-person arcade racer for the browser: weave through motorway traffic at extreme speed. A hard enough impact ends the run; a graze only costs speed.

**[Play it here](https://ritze03.github.io/gschwindfahrt/)**

## Controls

- Keyboard: W/S or Up/Down for gas and brake, A/D or Left/Right to steer. Space or Enter: back in after a crash. Escape: menu.
- Mouse: move to steer, left button gas, right button brake.
- Controller: left stick or d-pad steers, right trigger gas, left trigger brake, A to confirm, B for the menu.

Braking helps steering. The menu has a volume slider and a mute button.

## Close calls

Pass a car without touching it and you get +30 km/h for 5 seconds. Each close call adds one, up to 5 (+150 km/h), and resets the timer to 5 seconds.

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
