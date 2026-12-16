# Online play

Rooms of friends in one world, peer to peer. Code: `src/net.js` (`createNet`, plus the small pure classes it uses, all tested in `test/net.test.js`); wiring in `src/main.js`. Back to [overview.md](../architecture/overview.md); signatures in [interfaces.md](../architecture/interfaces.md).

## Rooms

A room is a code (the page link carries it as `?room=`). Joining uses Trystero with its default signalling; players then talk directly. The road and traffic are seeded from the room code, so everyone drives the same world.

## What is shared

Only locations: `s`, `x`, speed, total sideways speed (steering plus shove), alive, distance and a `safe` flag (protected: spawn, hidden tab, after a ram or flip), 15 times per second (`NET_HZ`), plus name, car and colour once, and a small clock exchange. Not shared: road, traffic, abilities, knocked cars, and no contact results.

Why: the user: "Movement + Map should be calculated on each individual client. Only locations should be shared." Road and traffic are pure functions of seed and time, so there is nothing to send; collisions with traffic are local.

## Shared clock

Traffic depends on time, so all clients need the same `time()`. Each peer pair measures the offset by round trips (`ClockFilter` keeps the lowest-round-trip sample). The clock moves towards it slowly (`SharedClock`), so it never runs backwards. It jumps only forward, and only when behind by more than 1 s: the older room clock wins, a newer client adopts it. Others follow only the lowest peer id. After a jump the player gets safe time, because traffic moved under them.

## Contact between players

Players do collide (rules and numbers: [driving.md](driving.md#contact-between-players)). Nobody can move another player's car, so each browser computes only what a contact does to its OWN car, from both cars' positions and speeds (the other car is the predicted peer from `net.peers()`), and the other browser does the same from its side. Why: no state is ever written across the network, and one rule on both sides gives roughly mirrored results without a referee.

The `safe` flag exists because contact is off while either car is protected: a browser must know the other side's protection, which only that side can tell. After a protection ends with the boxes still overlapping, nothing happens until they have been apart once. A packet without the flag (the older 56-byte one) counts as not protected.

What delay does: the peer is 60 to 150 ms old (extrapolated), so the two browsers see a contact at slightly different moments and strengths. To keep it roughly symmetrical the contact code remembers the peer's strongest sideways speed for 0.4 s, widens the side box by the peer's approach (up to 0.7 m), ignores a peer whose position just jumped, and limits and spaces the impulses. Measured side shoves at 150 ms delay come out about 25% weaker for the hit car than at 60 ms; it is never doubled. A hard hit can still be felt by only one side if the peer's picture never touches (then the hitter bounces and the other car does not move).

## Prediction

Each remote car (`Track`) is extrapolated from its last packet to the shared time (at most 1 s, sideways speed decaying; `net.peers()` also gives the decayed `vx`). A correction is hidden by an error that fades in 0.15 s; over 60 m it snaps. A peer silent for 2.5 s is drawn faint and ignored for re-entry; after 8 s it is only left out of the list `net.peers()` returns and comes back with its next packet (a hidden browser tab stops sending); it is removed only when Trystero reports that the user left.

## Re-entry and rejoin

After a crash, Space puts you behind the living group (the player with most living neighbours within 200 m, preferring the nearest), 8 to 44 m behind that friend at the spot `pickReentry` chooses, at their speed, with safe time. Joining a room late does the same once the clock is synced if the group is over 300 m away. If you drift over 800 m from the nearest living player, a toast offers Space to rejoin.

## Limits

- About 10 players: every player is a direct connection to every other, and each draws all the others.
- There is no relay (TURN) server, so players behind networks that block direct connections cannot connect: roughly 10-15% of networks. When errors come up and no one is connected for 4 s, `unreachable` is set and a toast says so.

## Bad peer data

Every incoming packet is checked (length, finite numbers, ranges; see `decodeLoc` and `cleanHi` in interfaces.md) and dropped on any failure. Old packets are ignored by `sent`. Clock answers must match an open request and sane ranges. Names are stripped of control characters and `<>` and drawn on a canvas, never as HTML.
