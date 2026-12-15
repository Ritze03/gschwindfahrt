import test from 'node:test';
import assert from 'node:assert/strict';
import { createTraffic } from '../src/traffic.js';
import { LANE_X, LANE_V, LANES, LANE_W, HALF_ROAD, HIT_SCALE } from '../src/config.js';
import { MODELS, TRUCKS, UNDER } from '../src/trucks.js';
import kit from '../src/kit.js';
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
// The squeeze rule as the player computes it: free gap = LANE_W - half of each neighbour's hit width
// (a truck counts in full, a car at HIT_SCALE) against HIT_SCALE of the player's width.
const hit = (m) => (m.stats.width > 2.4 ? m.stats.width : m.stats.width * HIT_SCALE) / 2;
const gapBetween = (a, b) => LANE_W - hit(a) - hit(b);
const fits = (p, a, b) => gapBetween(a, b) >= p.stats.width * HIT_SCALE;
test('squeeze rule: only the Micro fits between a truck and a medium car, nothing between trucks', () => {
  for (const p of CARS) {
    const micro = p.id === 'micro';
    for (const tk of TRUCKS) for (const c of CARS) {
      if (c.stats.width >= 1.8) assert.equal(fits(p, tk, c), micro, `${p.id} between ${tk.id} and ${c.id}`);
    }
    for (const a of TRUCKS) for (const b of TRUCKS) assert.ok(!fits(p, a, b), `${p.id} between two trucks`);
    for (const a of CARS) for (const b of CARS) {
      assert.ok(gapBetween(a, b) >= 1.84 - 1e-9);
      assert.ok(p.stats.width * HIT_SCALE - gapBetween(a, b) <= 0.05, `${p.id} between ${a.id} and ${b.id}`);
    }
  }
});
test('traffic sits exactly in the lane centre, so the squeeze margin is the arithmetic above', () => {
  for (const c of snap(createTraffic(7), 1000, 12.5)) assert.equal(c.x, LANE_X[c.lane]);
  assert.equal(LANE_W, 3.7); assert.equal(HALF_ROAD, 9.25);
});
test('density 55-70 m per lane, about 20% trucks, half of them semis, flags right on reused objects', () => {
  const tr = createTraffic(11), out = [];
  let n = 0, trucks = 0, semis = 0, len = 0;
  for (let i = 0; i < 40; i++) {
    const s = 5000 + i * 900;
    tr.near(s, i * 1.7, 0, 900, out);
    n += out.length; len += 900 * LANES;
    for (const c of out) {
      const m = MODELS[c.car];
      assert.equal(c.large, m.stats.width > 2.4); assert.equal(c.under, m.id === 'semi');
      assert.equal(c.w, m.stats.width); assert.equal(c.l, m.length);
      if (c.car >= 10) trucks++;
      if (m.id === 'semi') semis++;
    }
  }
  const spacing = len / n;
  assert.ok(spacing >= 55 && spacing <= 70, `spacing ${spacing}`);
  assert.ok(trucks / n > 0.17 && trucks / n < 0.23, `trucks ${trucks / n}`);
  assert.ok(semis / trucks > 0.4 && semis / trucks < 0.6, `semis ${semis / trucks}`);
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
    assert.equal(d.car, c.car); assert.equal(d.color, c.color); assert.equal(d.x, c.x); assert.equal(d.large, c.large);
  }
  assert.ok(matched > 10);
});
test('models and colours all occur, sizes from CARS, densities vary', () => {
  const tr = createTraffic(3), cars = new Set(), cols = new Set();
  for (const c of tr.near(0, 0, 2000, 20000, [])) {
    cars.add(c.car); cols.add(c.color);
    assert.equal(c.w, MODELS[c.car].stats.width); assert.equal(c.l, MODELS[c.car].length);
    assert.equal(c.dir, LANE_V[c.lane] < 0 ? -1 : 1);
  }
  assert.equal(cars.size, MODELS.length); assert.equal(cols.size, 10);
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

const bounds = (g) => {
  const p = g.attributes.position, b = { x: [Infinity, -Infinity], y: [Infinity, -Infinity], z: [Infinity, -Infinity] };
  for (let i = 0; i < p.count; i++) for (const a of ['x', 'y', 'z']) {
    const v = p['get' + a.toUpperCase()](i); b[a][0] = Math.min(b[a][0], v); b[a][1] = Math.max(b[a][1], v);
  }
  return b;
};
test('truck models: MODELS order, sizes, triangle budget', () => {
  assert.deepEqual(MODELS.slice(0, 10), CARS); assert.deepEqual(MODELS.slice(10), TRUCKS);
  assert.deepEqual(TRUCKS.map((m) => m.length), [16, 8.5]);
  for (const m of TRUCKS) {
    const { paint, details } = m.parts(kit);
    const tris = (paint.attributes.position.count + details.attributes.position.count) / 3;
    assert.ok(tris <= 900, `${m.id} ${tris} triangles`);
    assert.equal(m.stats.width, 2.72);
    const bp = bounds(paint), bd = bounds(details);
    const lo = (a) => Math.min(bp[a][0], bd[a][0]), hi = (a) => Math.max(bp[a][1], bd[a][1]);
    assert.ok(hi('x') <= 1.46 + 1e-6 && lo('x') >= -1.46 - 1e-6 && hi('x') >= 1.36 - 1e-6, `${m.id} x ${lo('x')}..${hi('x')}`);
    assert.ok(Math.abs(lo('z') + m.length / 2) < 0.3 && Math.abs(hi('z') - m.length / 2) < 0.3, `${m.id} z ${lo('z')}..${hi('z')}`);
    assert.ok(lo('y') >= -1e-6 && Math.abs(hi('y') - m.height) < 0.3, `${m.id} y ${lo('y')}..${hi('y')}`);
  }
});
test('semi is open underneath: nothing below 2.3 m except the cab and the rear wheel sets', () => {
  const { paint, details } = TRUCKS[0].parts(kit);
  assert.deepEqual(UNDER, { cab: [3.5, 8], posts: [-7.2, -5.2], postX: [1.06, 1.36] });
  for (const g of [paint, details]) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) >= 2.3 - 1e-6) continue;
      const u = -p.getZ(i), x = Math.abs(p.getX(i)), e = 1e-6;
      const cab = u >= UNDER.cab[0] - e && u <= UNDER.cab[1] + e;
      const post = u >= UNDER.posts[0] - e && u <= UNDER.posts[1] + e && x >= UNDER.postX[0] - e && x <= UNDER.postX[1] + e;
      assert.ok(cab || post, `vertex low at u ${u} x ${x} y ${p.getY(i)}`);
    }
  }
});
