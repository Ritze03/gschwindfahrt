import test from 'node:test';
import assert from 'node:assert/strict';
import { createTraffic } from '../src/traffic.js';
import { LANE_X, LANE_V, LANES, LANE_W } from '../src/config.js';
import { CARS } from '../src/cars/index.js';

const snap = (tr, s, t, b = 300, a = 600) => tr.near(s, t, b, a, []).map((c) => ({ ...c })).sort((p, q) => (p.id < q.id ? -1 : 1));

test('same seed equal, different seeds differ', () => {
  assert.deepEqual(snap(createTraffic(1), 500, 12.3), snap(createTraffic(1), 500, 12.3));
  assert.notDeepEqual(snap(createTraffic(1), 500, 12.3), snap(createTraffic(2), 500, 12.3));
});
test('no duplicates, no overlaps, gap >= 12 m, per lane', () => {
  const tr = createTraffic(42);
  for (const t of [-1000, -3.3, 0, 7.7, 100, 1e5, 123456.789]) {
    const cars = snap(tr, 2000 + t * 20, t, 500, 1000);
    assert.equal(new Set(cars.map((c) => c.id)).size, cars.length);
    for (let L = 0; L < LANES; L++) {
      const row = cars.filter((c) => c.lane === L).sort((a, b) => a.s - b.s);
      for (let i = 1; i < row.length; i++) {
        const gap = row[i].s - row[i].l / 2 - (row[i - 1].s + row[i - 1].l / 2);
        assert.ok(gap >= 12, `lane ${L} t ${t} gap ${gap}`);
      }
    }
  }
});
test('side by side gap exceeds widest player car', () => {
  const tr = createTraffic(7);
  let worst = Infinity;
  for (let i = 0; i < 40; i++) {
    const cars = snap(tr, 1000, i * 3.1);
    for (const c of cars) {
      assert.ok(Math.abs(c.x - LANE_X[c.lane]) <= 0.1 + 1e-9);
      for (const d of cars) if (d.lane === c.lane + 1) worst = Math.min(worst, d.x - d.w / 2 - (c.x + c.w / 2));
    }
  }
  assert.ok(worst > 2.06, `gap ${worst}`);
  assert.ok(LANE_W - 2.06 - 0.2 > 2.06);
});
test('car keeps id and moves by v*dt', () => {
  const tr = createTraffic(9);
  const a = snap(tr, 800, 10), b = snap(tr, 800, 10.5, 300, 600);
  let matched = 0;
  for (const c of a) {
    const d = b.find((e) => e.id === c.id);
    if (!d) continue;
    matched++;
    assert.ok(Math.abs(d.s - c.s - c.v * 0.5) < 1e-6);
    assert.equal(d.car, c.car); assert.equal(d.color, c.color); assert.equal(d.x, c.x);
  }
  assert.ok(matched > 10);
});
test('models and colours all occur, sizes from CARS, densities vary', () => {
  const tr = createTraffic(3), cars = new Set(), cols = new Set();
  for (const c of tr.near(0, 0, 2000, 20000, [])) {
    cars.add(c.car); cols.add(c.color);
    assert.equal(c.w, CARS[c.car].stats.width); assert.equal(c.l, CARS[c.car].length);
    assert.equal(c.dir, LANE_V[c.lane] < 0 ? -1 : 1);
  }
  assert.equal(cars.size, 10); assert.equal(cols.size, 10);
  const counts = [];
  for (let s = 0; s < 20000; s += 500) counts.push(tr.near(s + 250, 0, 250, 250, []).filter((c) => c.lane === 3).length);
  assert.ok(Math.max(...counts) - Math.min(...counts) >= 2);
});
test('huge values work', () => {
  const tr = createTraffic(5);
  for (const [s, t] of [[1e6, 1e5], [-500, -1e5], [0, 0]]) {
    const cars = tr.near(s, t, 100, 300, []);
    assert.ok(cars.length > 0);
    for (const c of cars) assert.ok(c.s >= s - 100 && c.s <= s + 300 && Number.isFinite(c.s));
  }
});
test('near() is fast', () => {
  const tr = createTraffic(5), out = [];
  const t0 = performance.now();
  for (let i = 0; i < 5000; i++) tr.near(1000 + i, i * 0.01, 100, 400, out);
  assert.ok(performance.now() - t0 < 2000);
});
