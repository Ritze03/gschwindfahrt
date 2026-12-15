import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeLoc, decodeLoc, cleanHi, SendGate, ClockFilter, SharedClock, Track, createNet } from '../src/net.js';

// small seeded random
let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

test('encode/decode round trip keeps double precision', () => {
  const st = { s: 1234567.89, x: -3.25, v: 88.5, vx: 2, alive: true, dist: 98765.4321 };
  const d = decodeLoc(encodeLoc(1234.5, st));
  assert.deepEqual(d, { sent: 1234.5, ...st });
  const b = encodeLoc(1, st), shifted = new Uint8Array(b.length + 3); shifted.set(b, 3);
  assert.equal(decodeLoc(shifted.subarray(3)).s, 1234567.89);
});

test('garbage is rejected', () => {
  assert.equal(decodeLoc(null), null);
  assert.equal(decodeLoc('x'), null);
  assert.equal(decodeLoc(new Uint8Array(10)), null);
  const b = encodeLoc(1, { s: 1, x: 0, v: 1, vx: 0, alive: true, dist: 1 });
  new DataView(b.buffer).setFloat64(8, NaN);
  assert.equal(decodeLoc(b), null);
  const c = encodeLoc(1, { s: 1, x: 0, v: 1, vx: 0, alive: true, dist: 1 });
  new DataView(c.buffer).setFloat64(40, 7);
  assert.equal(decodeLoc(c), null);
  assert.deepEqual(cleanHi({ name: 'x'.repeat(40), car: 99, color: -4 }), { name: 'x'.repeat(16), car: 9, color: 0 });
  assert.deepEqual(cleanHi({ name: 5, car: NaN, color: 3.6 }), { name: '5', car: 0, color: 4 });
  assert.equal(cleanHi(null), null);
});

const pkt = (sent, s, v = 80, x = 0, vx = 0, alive = true) => ({ sent, s, x, v, vx, alive, dist: s });

test('stale packets are dropped', () => {
  const t = new Track(), o = {};
  assert.ok(t.update(pkt(10, 1000), 10.05));
  assert.ok(t.update(pkt(10.2, 1016), 10.25));
  assert.equal(t.update(pkt(10.1, 1008), 10.26), false);
  assert.equal(t.update(pkt(10.2, 1016), 10.26), false);
  assert.ok(Math.abs(t.view(10.2, o).s - 1016) < 1e-9);
});

test('burst after a 600 ms stall ends right and never goes backwards', () => {
  const t = new Track(), o = {}, v = 80;
  let now = 0, last = -Infinity;
  const truth = (n) => 5000 + v * n;
  for (; now < 2; now += 1 / 15) t.update(pkt(now, truth(now), v), now + 0.08);
  const chk = (n) => { const s = t.view(n, o).s; assert.ok(s >= last - 1e-9, `back at ${n}`); last = s; return s; };
  // stall: no packets 600 ms, frames keep going
  for (let f = now; f < now + 0.6; f += 1 / 60) chk(f + 0.08);
  // burst of delayed packets arriving at once
  const arrive = now + 0.68;
  for (let k = 0; k < 9; k++) { const sent = now + k / 15; t.update(pkt(sent, truth(sent), v), arrive); chk(arrive); }
  for (let f = arrive; f < arrive + 0.5; f += 1 / 60) chk(f);
  assert.ok(Math.abs(t.view(arrive + 0.5, o).s - truth(arrive + 0.5)) < 0.5);
});

test('prediction error stays under 1 m at 80 ms latency, 30 ms jitter, 90 m/s', () => {
  const t = new Track(), o = {}, v = 90;
  const truth = (n) => 1000 + v * n;
  const q = []; let nextSend = 0, worst = 0;
  for (let now = 0; now < 20; now += 1 / 60) {
    if (now >= nextSend) { q.push({ at: now + 0.08 + (rnd() - 0.5) * 0.03, p: pkt(now, truth(now), v) }); nextSend += 1 / 15; }
    q.sort((a, b) => a.at - b.at);
    while (q.length && q[0].at <= now) t.update(q.shift().p, now);
    if (now > 2) worst = Math.max(worst, Math.abs(t.view(now, o).s - truth(now)));
  }
  assert.ok(worst < 1, `worst ${worst}`);
});

test('snaps on large error and on re-entry', () => {
  const t = new Track(), o = {};
  t.update(pkt(0, 0), 0.05); t.update(pkt(1, 500, 80), 1.05);
  assert.ok(Math.abs(t.view(1.05, o).s - (500 + 80 * 0.05)) < 1e-6);
  t.update(pkt(1.1, 0, 0, 0, 0, false), 1.15);
  t.update(pkt(1.2, 900, 80), 1.25);
  assert.ok(Math.abs(t.view(1.25, o).s - (900 + 80 * 0.05)) < 1e-6);
});

test('x is clamped to the road', () => {
  const t = new Track(), o = {};
  t.update(pkt(0, 0, 80, 10.9, 50), 0);
  assert.ok(t.view(1, o).x <= 11);
});

test('send gate allows 15 per second at 60 fps and forces on demand', () => {
  const g = new SendGate(15); let n = 0;
  for (let i = 0; i < 600; i++) if (g.ok(i / 60 + (rnd() - 0.5) * 0.002)) n++;
  assert.ok(n >= 148 && n <= 152, `n=${n}`);
  assert.ok(g.ok(1000, false) && g.ok(1000.001, true));
});

// Leader (smaller id) created at t=0, follower created 100 s later with raw clock of a different origin.
// The follower adopts the room's time at first contact, then follows the leader gently.
test('two peers converge on one clock under asymmetric delay and do not run away', () => {
  let now = 0;
  const L = new SharedClock(() => now + 3), F = new SharedClock(() => now + 5000);
  const dLF = 0.12, dFL = 0.03; // leader->follower slow, follower->leader fast
  let f = null, met = false, maxErr = 0, nextProbe = 100, started = false;
  const lead0 = L.offset;
  for (now = 0; now < 700; now += 1 / 60) {
    L.time();
    if (now >= 100 && !started) { started = true; f = new ClockFilter(); F.time(); } // follower joins
    if (!started) continue;
    F.time();
    if (now >= nextProbe) {
      nextProbe = now + (nextProbe < 100.7 ? 0.15 : 2);
      const out = dFL + rnd() * 0.01, back = dLF + rnd() * 0.01; // follower asks the leader
      const peerTime = now + out + 3 + L.offset;      // leader's time at arrival
      const rawBack = now + out + back + 5000;       // follower's raw at reply
      const wanted = f.add(out + back, peerTime + (out + back) / 2 - rawBack);
      if (!met) { met = true; if (wanted - F.offset > 1) F.jump(wanted); else F.follow(wanted); } else F.follow(wanted);
    }
    if (now > 160) maxErr = Math.max(maxErr, Math.abs(F.time() - L.time()));
  }
  assert.ok(maxErr < 0.08, `err ${maxErr}`); // bounded by half the asymmetry (45 ms) plus jitter
  assert.equal(L.offset, lead0, 'leader follows nobody');
  assert.ok(Math.abs(L.time() - (700 + lead0 + 3)) < 1e-6 + 0.02, 'no runaway');
});

test('clock never runs backwards while slewing', () => {
  let now = 0; const c = new SharedClock(() => now); let last = c.time();
  c.follow(c.offset + 0.2);
  for (; now < 60; now += 1 / 60) { const t = c.time(); assert.ok(t >= last); last = t; }
  assert.ok(Math.abs(c.offset - c.target) < 1e-9);
});

test('clock filter prefers lowest round trip', () => {
  const f = new ClockFilter();
  f.add(0.3, 5); f.add(0.05, 1); f.add(0.2, 9);
  assert.equal(f.best(), 1);
});

test('solo room: no network, status alone, time starts at 0', async () => {
  const n = createNet({ room: '  ', name: 'a', car: 0, color: 0 });
  assert.equal(n.status, 'alone');
  assert.ok(n.time() < 0.1);
  n.send({ s: 0, x: 0, v: 0, vx: 0, alive: true, dist: 0 });
  assert.deepEqual(n.peers(), []);
  await n.leave(); await n.leave();
});
