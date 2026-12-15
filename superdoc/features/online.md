# Online play

Rooms of friends in one world, peer to peer. Code: `src/net.js` (`createNet`, plus the small pure classes it uses, all tested in `test/net.test.js`); wiring in `src/main.js`. Back to [overview.md](../architecture/overview.md); signatures in [interfaces.md](../architecture/interfaces.md).

## Rooms

A room is a code (the page link carries it as `?room=`). Joining uses Trystero with its default signalling; players then talk directly. The road and traffic are seeded from the room code, so everyone drives the same world.

## What is shared

Only locations: `s`, `x`, speed, sideways speed, alive, distance, 15 times per second (`NET_HZ`), plus name, car and colour once, and a small clock exchange. Not shared: road, traffic, collisions, abilities, knocked cars.

Why: the user: "Movement + Map should be calculated on each individual client. Only locations should be shared." Road and traffic are pure functions of seed and time, so there is nothing to send; collisions with traffic are local, and players do not collide with each other.

## Shared clock

Traffic depends on time, so all clients need the same `time()`. Each peer pair measures the offset by round trips (`ClockFilter` keeps the lowest-round-trip sample). The clock moves towards it slowly (`SharedClock`), so it never runs backwards. It jumps only forward, and only when behind by more than 1 s: the older room clock wins, a newer client adopts it. Others follow only the lowest peer id. After a jump the player gets safe time, because traffic moved under them.

## Prediction

Each remote car (`Track`) is extrapolated from its last packet to the shared time (at most 1 s, sideways speed decaying). A correction is hidden by an error that fades in 0.15 s; over 60 m it snaps. A peer silent for 2.5 s is drawn faint and ignored for re-entry; after 8 s it is only left out of the list `net.peers()` returns and comes back with its next packet (a hidden browser tab stops sending); it is removed only when Trystero reports that the user left.

## Re-entry and rejoin

After a crash, Space puts you in a lane next to the living group (the player with most living neighbours within 200 m, preferring the nearest), 12 m behind, at their speed, with safe time. Joining a room late does the same once the clock is synced if the group is over 300 m away. If you drift over 800 m from the nearest living player, a toast offers Space to rejoin.

## Limits

- About 10 players: every player is a direct connection to every other, and each draws all the others.
- There is no relay (TURN) server, so players behind networks that block direct connections cannot connect: roughly 10-15% of networks. When errors come up and no one is connected for 4 s, `unreachable` is set and a toast says so.

## Bad peer data

Every incoming packet is checked (length, finite numbers, ranges; see `decodeLoc` and `cleanHi` in interfaces.md) and dropped on any failure. Old packets are ignored by `sent`. Clock answers must match an open request and sane ranges. Names are stripped of control characters and `<>` and drawn on a canvas, never as HTML.
