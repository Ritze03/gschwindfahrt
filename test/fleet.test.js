import test from 'node:test';
import assert from 'node:assert/strict';
import { launchArc } from '../src/fleet.js';

test('flip arc at 80 m/s: ahead of the player, high, comes down behind', () => {
  const o = {};
  let ahead = 0, peak = 0, lastAhead = 0;
  for (let a = 0; a <= 2; a += 0.01) {
    launchArc(a, 80, 'flip', o);
    const rel = o.ds - 80 * a;
    if (rel > 3 && o.h > 0.3) lastAhead = a;
    peak = Math.max(peak, o.h);
    if (a <= 0.8) { assert.ok(rel > 2.4 && o.h >= 0, `a=${a} rel=${rel} h=${o.h}`); ahead = rel; }
  }
  assert.ok(peak > 4 && peak < 8, peak);
  assert.ok(lastAhead > 0.9, lastAhead);
  launchArc(1.5, 80, 'flip', o);
  assert.ok(o.ds - 120 < 0.5 && o.h < 0.01);
  launchArc(0, 80, 'flip', o);
  assert.ok(Math.abs(o.ds - 2.5) < 1e-9 && o.h === 0);
});

test('ram arc leaves the road sideways while still ahead', () => {
  const o = {};
  launchArc(0.8, 80, 'ram', o);
  assert.ok(o.ds - 64 > 3 && o.dx > 6);
});

test('flip passes over the player and lands well behind at 40, 80, 95 m/s', () => {
  const o = {};
  for (const pv of [40, 80, 95]) {
    for (let a = 0.3; a <= 1.5; a += 0.01) {
      launchArc(a, pv, 'flip', o);
      if (Math.abs(o.ds - pv * a) < 4) assert.ok(o.h >= 3.5, `pv=${pv} a=${a} h=${o.h}`);
    }
    launchArc(1.5, pv, 'flip', o);
    assert.ok(o.ds - pv * 1.5 < -10 && o.h < 0.01, `pv=${pv} rel=${o.ds - pv * 1.5}`);
  }
});
