import test from 'node:test';
import assert from 'node:assert/strict';
import { createTraffic, pickLane, pickReentry } from '../src/traffic.js';
import { createRoad } from '../src/road.js';
import { createPlayer, spawn, step } from '../src/player.js';
import { rand } from '../src/hash.js';
import { LANE_X, LANE_V, LANES, LANE_W, HALF_ROAD, HIT_SCALE, SAFE_TIME, STEP } from '../src/config.js';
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
test('density: more than the old traffic, trucks about 20% (half semis) and only in the outer two of our lanes, flags right on reused objects', () => {
  const tr = createTraffic(11), out = [];
  const per = new Array(LANES).fill(0), trk = new Array(LANES).fill(0);
  let n = 0, trucks = 0, semis = 0, len = 0;
  for (let i = 0; i < 40; i++) {
    const s = 5000 + i * 900;
    tr.near(s, i * 1.7, 0, 900, out);
    n += out.length; len += 900;
    for (const c of out) {
      const m = MODELS[c.car];
      assert.equal(c.large, m.stats.width > 2.4); assert.equal(c.under, m.id === 'semi');
      assert.equal(c.w, m.stats.width); assert.equal(c.l, m.length);
      per[c.lane]++;
      if (c.car >= 10) { trucks++; trk[c.lane]++; }
      if (m.id === 'semi') semis++;
    }
  }
  const OLD_PER_KM = 43.9;   // the first traffic: slots 64-90 m, 50-85% filled, no trucks
  const perKm = n / (len / 1000), ours = (per[2] + per[3] + per[4]) / (len / 1000);
  assert.ok(perKm >= 1.4 * OLD_PER_KM && perKm <= 90, `vehicles per km ${perKm}`);
  assert.ok(ours >= 46 && ours <= 62, `ours per km ${ours}`);
  assert.ok(trucks / n > 0.14 && trucks / n < 0.23, `trucks ${trucks / n}`);
  assert.ok(semis / trucks > 0.4 && semis / trucks < 0.6, `semis ${semis / trucks}`);
  assert.ok(trk[3] / per[3] < 0.08 && trk[2] / per[2] > 0.18 && trk[4] / per[4] > 0.18, `trucks per lane ${trk} of ${per}`);
});
// Cheap passability check (the full test is a planning driver with the real physics, see superdoc/features/driving.md):
// a driver at 85 m/s who sees everything in advance and changes lane in 0.45 s, in the lanes from `lo` up, with vehicle
// lengths and a 2.1 m player half length. Counts the places where every one of those lanes is blocked.
function walls(seed, km, lo, v = 85) {
  const tr = createTraffic(seed), DT = 0.05, n = Math.floor(km * 1000 / v / DT), W = 9, nl = LANES - lo, out = [];
  const free = Array.from({ length: n }, () => new Array(nl).fill(1));
  for (let i = 0; i < n; i++) {
    const p = 50 + v * i * DT;
    for (const c of tr.near(p, i * DT, 20, 20, out)) {
      if (c.lane < lo) continue;
      if (Math.abs(c.s + (c.under ? 11.75 : 0) - p) < (c.under ? 2.25 : c.l / 2) + 2.1) free[i][c.lane - lo] = 0;
    }
  }
  const hist = [free[0].slice()];
  let count = 0, dead = false;
  for (let i = 1; i < n; i++) {
    const reach = hist[i - 1], old = hist[Math.max(0, i - W)], nx = new Array(nl).fill(0);
    for (let L = 0; L < nl; L++) {
      if (!free[i][L]) continue;
      const slide = (old[L - 1] || old[L + 1]) && free.slice(Math.max(0, i - W), i).every((f) => f[L] || f[L - 1] || f[L + 1]);
      nx[L] = reach[L] || slide ? 1 : 0;
    }
    if (!nx.some(Boolean)) {
      if (!dead) count++;
      dead = true;
      if (free[i].some(Boolean)) { dead = false; hist.push(free[i].slice()); continue; }
    }
    hist.push(nx);
  }
  return count / km;
}
test('all five lanes are rarely blocked at once; our three lanes alone may be (the oncoming side is the risky way round)', () => {
  let w3 = 0, w5 = 0;
  for (let sd = 1; sd <= 4; sd++) { w3 += walls(sd * 131, 8, 2) / 4; w5 += walls(sd * 131, 8, 0) / 4; }
  assert.ok(w5 < 4, `places blocked in all five lanes per km ${w5}`);
  assert.ok(w3 > w5, `three lanes ${w3} five lanes ${w5}`);
});
test('neighbouring lanes never run at the same speed: at least 8 m/s apart, every car of a lane at its lane speed', () => {
  for (let L = 1; L < LANES; L++) if (L !== 2) assert.ok(Math.abs(LANE_V[L] - LANE_V[L - 1]) >= 8, `lane ${L}`);
  assert.ok(LANE_V[0] < 0 && LANE_V[1] < 0 && LANE_V.slice(2).every((v) => v > 0));
  for (const c of snap(createTraffic(3), 1000, 4)) assert.equal(c.v, LANE_V[c.lane]);
});
test('the solo start (s = 0, t = 0) has free road in our lanes where the protection ends', () => {
  for (let sd = 1; sd <= 60; sd++) {
    const tr = createTraffic(sd * 17);
    for (const c of tr.near(130, 2, 100, 150, [])) {
      if (c.lane < 2) continue;
      const g = Math.abs(c.s + (c.under ? 11.75 : 0) - 130) - (c.under ? 2.25 : c.l / 2) - 2.1;
      assert.ok(g > 25 || c.s < 130 - 30, `seed ${sd} lane ${c.lane} gap ${g}`);
    }
  }
});
const COUPE = CARS[0];
test('pickLane: a lane of ours, free time in seconds, a vehicle on top of the player ends it at 0, deterministic', () => {
  const tr = createTraffic(5), a = pickLane(tr, 1000, 85, 3, COUPE), b = pickLane(tr, 1000, 85, 3, COUPE);
  assert.deepEqual(a, b);
  assert.ok(a.lane >= 2 && a.lane <= 4 && a.free >= 0 && a.free <= 6);
  // an empty road: free for the whole look-ahead
  const empty = { near: () => [] };
  assert.equal(pickLane(empty, 0, 45, 0, COUPE).free, 6);
  // a car in every lane exactly where the player is when the protection ends: nothing is free
  const wall = { near: (s, t, b, a, out) => { out.length = 0; for (const L of [2, 3, 4]) out.push({ lane: L, s: 177 - 2 * LANE_V[L], v: LANE_V[L], l: 4, under: false }); return out; } };
  assert.ok(pickLane(wall, 0, 85, 0, COUPE).free < 0.2);
});
test('pickLane and pickReentry with the real player: nobody ends the protection inside a vehicle, free road mostly 25 m or more', () => {
  const road = createRoad(1);
  let n = 0, near25 = 0;
  for (let i = 0; i < 80; i++) {
    const seed = 3000 + i, tr = createTraffic(seed);
    const fs = 600 + rand(seed, 1) * 20000, t = rand(seed, 2) * 300;
    const r = pickReentry(tr, fs, 85, t, COUPE);
    assert.ok(r.s <= fs - 8 && r.s >= fs - 44 && r.lane >= 2 && r.lane <= 4);
    const st = createPlayer(COUPE); spawn(st, { s: r.s, x: LANE_X[r.lane], v: 85 });
    let tt = t;
    for (let k = 0; k < Math.round(SAFE_TIME / STEP); k++) {
      step(st, { steer: -(st.x - LANE_X[r.lane]) * 0.8 - st.vx * 0.15, gas: 1, brake: 0 }, STEP, { road, traffic: tr, t: tt, peers: null }); tt += STEP;
    }
    let gap = Infinity;
    for (const c of tr.near(st.s, tt, 60, 300, [])) {
      if (c.lane !== r.lane) continue;
      const cc = c.under ? c.s + 11.75 : c.s, hl = c.under ? 2.25 : c.l / 2;
      const g = cc - hl - (st.s + COUPE.length / 2), b = st.s - COUPE.length / 2 - (cc + hl);
      assert.ok(g > 0 || b > 0, `inside a vehicle, seed ${seed}`);
      if (g > 0 && g < gap) gap = g;
    }
    n++; if (gap < 25) near25++;
  }
  assert.ok(near25 / n <= 0.05, `share under 25 m ${near25 / n}`);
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
  assert.deepEqual(TRUCKS.map((m) => m.length), [28, 8.5]);
  for (const m of TRUCKS) {
    const { paint, details } = m.parts(kit);
    const tris = (paint.attributes.position.count + details.attributes.position.count) / 3;
    assert.ok(tris <= 1000, `${m.id} ${tris} triangles`);
    assert.equal(m.stats.width, 2.72);
    const bp = bounds(paint), bd = bounds(details);
    const lo = (a) => Math.min(bp[a][0], bd[a][0]), hi = (a) => Math.max(bp[a][1], bd[a][1]);
    assert.ok(hi('x') <= 1.46 + 1e-6 && lo('x') >= -1.46 - 1e-6 && hi('x') >= 1.36 - 1e-6, `${m.id} x ${lo('x')}..${hi('x')}`);
    assert.ok(Math.abs(lo('z') + m.length / 2) < 0.3 && Math.abs(hi('z') - m.length / 2) < 0.3, `${m.id} z ${lo('z')}..${hi('z')}`);
    assert.ok(lo('y') >= -1e-6 && Math.abs(hi('y') - m.height) < 0.3, `${m.id} y ${lo('y')}..${hi('y')}`);
  }
});
test('semi is open underneath: nothing below 2.3 m except the cab and the rear wheels (visible, not solid)', () => {
  const { paint, details } = TRUCKS[0].parts(kit);
  assert.deepEqual(UNDER, { cab: [9.5, 14] });
  for (const g of [paint, details]) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) >= 2.3 - 1e-6) continue;
      const u = -p.getZ(i), x = Math.abs(p.getX(i)), e = 1e-6;
      const cab = u >= UNDER.cab[0] - 0.1 && u <= UNDER.cab[1] + e;
      const wheel = u <= -14 + 3.5 && x >= 1.06 - e;   // rear wheel sets at both sides
      assert.ok(cab || wheel, `vertex low at u ${u} x ${x} y ${p.getY(i)}`);
    }
  }
});
