import test from 'node:test';
import assert from 'node:assert/strict';
import { CARS } from '../src/cars/index.js';
import { createPlayer, spawn, step } from '../src/player.js';
import { HALF_ROAD, LANE_X, STEP } from '../src/config.js';

const road = (curve = 0, grip = 1) => ({ at: () => ({ curve }), grip: () => grip });
const none = { near: () => [] };
const car = (id) => CARS.find((c) => c.id === id);
const idle = { steer: 0, gas: 0, brake: 0 };
const gasIn = { steer: 0, gas: 1, brake: 0 };
function make(id, o = {}) {
  const st = createPlayer(car(id));
  spawn(st, { s: 0, x: o.x ?? 0, v: o.v ?? 0 });
  if (!o.safe) st.safe = 0;
  return st;
}
function run(st, input, secs, env, t0 = 0) {
  const evs = [];
  const n = Math.round(secs / STEP);
  for (let i = 0; i < n; i++) for (const e of step(st, input, STEP, { ...env, t: t0 + i * STEP })) evs.push({ ...e });
  return evs;
}
const env = { road: road(), traffic: none };
// one traffic car at (s, x), speed v
const one = (c) => ({ near: () => [{ id: 'a', lane: 2, s: c.s + (c.v ?? 0) * 0, x: 0, v: 0, dir: 1, w: 1.8, l: 4.2, ...c }] });

test('0 to 90% of top in 5.3-7.2 s for every car', () => {
  for (const c of CARS) {
    const st = make(c.id);
    let t = 0;
    while (st.v < 0.9 * c.stats.top && t < 20) { step(st, gasIn, STEP, { ...env, t }); t += STEP; }
    assert.ok(t > 5.3 && t < 7.2, `${c.id} ${t.toFixed(2)}s`);
  }
});

test('coasting is gentle, braking is hard, v never negative', () => {
  const st = make('coupe', { v: 60 });
  run(st, idle, 1, env);
  assert.ok(st.v > 55 && st.v < 59.5, st.v);
  run(st, { steer: 0, gas: 0, brake: 1 }, 3, env);
  assert.equal(st.v, 0);
});

test('no sideways movement standing still', () => {
  const st = make('coupe');
  run(st, { steer: 1, gas: 0, brake: 0 }, 1, env);
  assert.equal(st.x, 0);
});

test('steering follows within about 0.1 s, slower on snow', () => {
  const a = make('coupe', { v: 60 }), b = make('coupe', { v: 60 });
  run(a, { steer: 1, gas: 1, brake: 0 }, 0.1, env);
  run(b, { steer: 1, gas: 1, brake: 0 }, 0.1, { ...env, road: road(0, 0.4) });
  assert.ok(a.vx > 5.5 && b.vx < a.vx * 0.8, `${a.vx} ${b.vx}`);
});

test('crash on a car in the lane; safe protects; event fields', () => {
  const st = make('coupe', { v: 30 });
  const ev = run(st, gasIn, 2, { road: road(), traffic: one({ s: 60, v: 0 }) });
  assert.equal(st.alive, false);
  const c = ev.find((e) => e.type === 'crash');
  assert.ok(c && c.id === 'a' && c.power > 0 && c.power <= 1 && (c.side === 1 || c.side === -1));
  const s2 = make('coupe', { v: 30, safe: true });
  s2.safe = 2;
  run(s2, gasIn, 1.5, { road: road(), traffic: one({ s: 60, v: 0 }) });
  assert.equal(s2.alive, true);
});

test('no tunnelling at 135 m/s closing speed', () => {
  for (const off of [0, 0.3, 0.7]) {
    const st = make('supercar', { v: 103 });
    let t = 0; const evs = [];
    const traffic = { near: () => [{ id: 'o', s: 200 - 31 * t, x: 0, v: -31, dir: -1, w: 1.8, l: 4.2 + off }] };
    for (let i = 0; i < 400 && st.alive; i++, t += STEP) {
      for (const e of step(st, gasIn, STEP, { road: road(), traffic, t })) evs.push(e.type);
    }
    assert.equal(st.alive, false, 'offset ' + off);
  }
});

test('gone cars are skipped and forgotten after 60 s', () => {
  const st = make('coupe', { v: 30 });
  st.gone.set('a', 0);
  run(st, gasIn, 2, { road: road(), traffic: one({ s: 60, v: 0 }) });
  assert.equal(st.alive, true);
  run(st, idle, 1.1, env, 100);
  assert.equal(st.gone.size, 0);
});

test('ram uses up charges, costs speed, grants 0.3 s safety, refills per 2500 m', () => {
  const st = make('van', { v: 40 });
  assert.equal(st.ramLeft, 3);
  const ev = run(st, idle, 0.5, { road: road(), traffic: one({ s: 20, v: 0 }) });
  assert.equal(ev.filter((e) => e.type === 'ram').length, 1);
  assert.equal(st.ramLeft, 2);
  assert.ok(st.gone.has('a') && st.alive && st.v < 40 * 0.9);
  st.safe = 0; st.v = 80;
  run(st, gasIn, 2500 / 80 + 1, env, 10);
  assert.equal(st.ramLeft, 3);
  const p = make('pickup', { v: 40 });
  p.ramLeft = 0;
  run(p, gasIn, 2, { road: road(), traffic: one({ s: 20, v: 0 }) });
  assert.equal(p.alive, false);
});

test('flip (Wedge): any direction, no speed cost, boost, recharges over 600 m', () => {
  const st = make('wedge', { v: 40 });
  const v0 = st.v;
  const ev = run(st, gasIn, 0.6, { road: road(), traffic: one({ s: 20, v: 0 }) });
  assert.equal(ev.filter((e) => e.type === 'flip').length, 1);
  assert.ok(st.alive && st.charge < 0.1 && st.boost > 0.3 && st.v >= v0);
  // oncoming car is flipped too
  const w = make('wedge', { v: 40 });
  const ew = run(w, gasIn, 1, { road: road(), traffic: one({ s: 20, v: -26, dir: -1 }) });
  assert.equal(ew.filter((e) => e.type === 'flip').length, 1);
  assert.ok(w.alive);
  // no charge: crash
  const n = make('wedge', { v: 40 }); n.charge = 0.5;
  run(n, gasIn, 1, { road: road(), traffic: one({ s: 20, v: -26, dir: -1 }) });
  assert.equal(n.alive, false);
  st.safe = 0; st.v = 75;
  const s0 = st.s;
  let t = 0;
  while (st.charge < 1 && t < 30) { run(st, gasIn, 0.1, env, 5); t += 0.1; }
  assert.equal(st.charge, 1);
  assert.ok(st.s - s0 > 570 && st.s - s0 < 640, st.s - s0);
});

test('rails: normal swerve from the next lane crashes, gentle contact scrapes', () => {
  const st = make('coupe', { x: LANE_X[4], v: 60 });
  const ev = run(st, { steer: 1, gas: 1, brake: 0 }, 1, env);
  assert.ok(ev.some((e) => e.type === 'crash') && !st.alive);
  const g = make('coupe', { x: LANE_X[4], v: 60 });
  const e2 = run(g, { steer: 0.3, gas: 1, brake: 0 }, 3, env);
  assert.ok(g.alive);
  const sc = e2.filter((e) => e.type === 'scrape');
  assert.ok(sc.length > 0 && sc.length <= 31, sc.length);
  assert.ok(Math.abs(g.x) <= HALF_ROAD - 0.9 + 1e-9);
  // slowed while touching, and it can leave at once
  const vA = g.v;
  run(g, { steer: -1, gas: 1, brake: 0 }, 0.3, env);
  assert.ok(g.x < HALF_ROAD - 0.9 - 0.5, g.x);
  // full lock held while already touching does not crash
  const h = make('coupe', { x: HALF_ROAD - 0.9 - 0.2, v: 60 });
  run(h, { steer: 0.3, gas: 1, brake: 0 }, 0.5, env);
  run(h, { steer: 1, gas: 1, brake: 0 }, 1, env);
  assert.ok(h.alive && vA > 0);
});

test('Rally rides rails: no crash, no speed loss, gains boost', () => {
  const st = make('rally', { x: LANE_X[4], v: 80 });
  const ev = run(st, { steer: 1, gas: 0, brake: 0 }, 1, env);
  assert.ok(st.alive && !ev.some((e) => e.type === 'crash'));
  assert.ok(st.boost > 0);
  const v = st.v;
  const st2 = make('rally', { x: HALF_ROAD - 0.9, v: 80 });
  run(st2, { steer: 1, gas: 1, brake: 0 }, 0.2, env);
  assert.ok(st2.v >= 79.9 && v > 0);
});

test('near miss once per car, boosts, boost raises top speed', () => {
  const st = make('coupe', { v: 40 });
  // car 2.3 m to the side: sides 2.3-1.8 = 0.5 m apart
  const side = { near: () => [{ id: 'n', lane: 3, s: 30, x: 2.3, v: 0, dir: 1, w: 1.8, l: 4.2 }] };
  const ev = run(st, gasIn, 1, { road: road(), traffic: side });
  const n = ev.filter((e) => e.type === 'near');
  assert.equal(n.length, 1);
  assert.equal(n[0].side, 1);
  assert.ok(n[0].power > 0 && n[0].power <= 1);
  assert.equal(st.stacks, 1); assert.equal(st.boost, 0);
  run(st, gasIn, 1, { road: road(), traffic: side }, 1);
  assert.equal(st.seen.size, 1);
  const far = make('coupe', { v: 40 });
  const e2 = run(far, gasIn, 2, { road: road(), traffic: { near: () => [{ id: 'n', s: 30, x: 4.4, v: 0, dir: 1, w: 1.8, l: 4.2 }] } });
  assert.equal(e2.filter((e) => e.type === 'near').length, 0);
  const a = make('coupe', { v: 90 }), b = make('coupe', { v: 90 });
  b.boost = 1;
  run(a, gasIn, 8, env); run(b, gasIn, 1, env);
  assert.ok(a.v < 90.5 && b.v > 91);
});

test('every car holds its lane in the tightest bend with a third of its steering', () => {
  for (const c of CARS) for (const sign of [1, -1]) {
    const st = make(c.id, { v: c.stats.top });
    // curve > 0 pushes right, so steer left (negative) against it
    run(st, { steer: -sign * 0.34, gas: 1, brake: 0 }, 2, { road: road(sign / 150), traffic: none });
    assert.ok(Math.abs(st.vx) < 0.2 * c.stats.steer, `${c.id} vx ${st.vx}`);
    assert.ok(st.alive, c.id);
  }
});

test('dead car slides to a stop and keeps dist', () => {
  const st = make('coupe', { v: 50 });
  st.alive = false; st.dist = 123;
  run(st, gasIn, 4, env);
  assert.equal(st.v, 0);
  assert.equal(st.dist, 123);
});

test('spawn resets everything', () => {
  const st = make('van', { v: 40 });
  st.stacks = 3; st.stackT = 2; st.alive = false; st.ramLeft = 0; st.charge = 0; st.boost = 1; st.dist = 9; st.gone.set('z', 1);
  spawn(st, { s: 500, x: 4.4, v: 30 });
  assert.deepEqual([st.s, st.x, st.v, st.vx, st.alive, st.safe, st.dist, st.ramLeft, st.charge, st.boost, st.stacks, st.stackT, st.gone.size],
    [500, 4.4, 30, 0, true, 2, 0, 3, 1, 0, 0, 0, 0]);
});

test('events array is reused', () => {
  const st = make('coupe', { v: 30 });
  const a = step(st, gasIn, STEP, { ...env, t: 0 });
  const b = step(st, gasIn, STEP, { ...env, t: 0 });
  assert.equal(a, b);
});

// a same-direction car moving at v, as a pure function of time
const mov = (s0, v, x = 0, id = 'a') => ({ near: (s, t) => [{ id, lane: 2, s: s0 + v * t, x, v, dir: 1, w: 1.8, l: 4.2 }] });

test('same-direction hit: 15% faster bumps, 30% faster crashes', () => {
  const a = make("coupe", { v: 28.75 });
  const ea = run(a, idle, 1, { road: road(), traffic: mov(6, 25) });
  assert.ok(a.alive && ea.some((e) => e.type === 'bump') && !ea.some((e) => e.type === 'crash'));
  const b = make('coupe', { v: 32.5 });
  run(b, idle, 1, { road: road(), traffic: mov(10, 25) });
  assert.equal(b.alive, false);
});

test('oncoming always crashes, even standing still', () => {
  const st = make('coupe', { v: 0 });
  const tr = { near: (s, t) => [{ id: 'o', s: 20 - 26 * t, x: 0, v: -26, dir: -1, w: 1.8, l: 4.2 }] };
  run(st, idle, 2, { road: road(), traffic: tr });
  assert.equal(st.alive, false);
});

test('leaning on a car with full gas for 5 s is stable behind it', () => {
  const st = make('supercar', { v: 25 });
  const ev = run(st, gasIn, 5, { road: road(), traffic: mov(4.3, 25) });
  assert.ok(st.alive && Number.isFinite(st.s));
  const c = 4.3 + 25 * 5;
  const gap = c - st.s, min = (4.2 / 2 + st.car.length / 2) * 0.9;
  assert.ok(gap > min - 0.35 && gap < min + 3, `gap ${gap} min ${min}`);
  assert.ok(ev.filter((e) => e.type === 'bump').length <= 17);
  assert.equal(ev.filter((e) => e.type === 'crash' || e.type === 'ram').length, 0);
});

test('side contact at equal speed pushes out; two cars do not stick or NaN', () => {
  const st = make('coupe', { v: 25 });
  const ev = run(st, { steer: 1, gas: 0, brake: 0 }, 1.5, { road: road(), traffic: mov(0, 25, 1.5) });
  assert.ok(st.alive && ev.some((e) => e.type === 'bump'));
  assert.ok(Math.abs(st.x - 1.5) >= (1.8 + st.car.stats.width) / 2 * 0.9 - 0.3, st.x);
  const two = { near: (s, t) => [{ id: 'a', s: 20 + 25 * t, x: 0, v: 25, dir: 1, w: 1.8, l: 4.2 }, { id: 'b', s: 12 + 25 * t, x: 2.2, v: 25, dir: 1, w: 1.8, l: 4.2 }] };
  const d = make('coupe', { v: 25 });
  run(d, gasIn, 5, { road: road(), traffic: two });
  for (const k of ['s', 'x', 'v', 'vx', 'dist']) assert.ok(Number.isFinite(d[k]), k);
});

test('hit from behind while slow or standing is a bump, carried along', () => {
  const st = make('coupe', { v: 0 });
  const ev = run(st, idle, 2, { road: road(), traffic: mov(-10, 25) });
  assert.ok(st.alive && ev.some((e) => e.type === 'bump'));
  assert.ok(st.v >= 24.9, st.v);
});

test('bump costs no ram charge and no flip charge, no near boost', () => {
  const v = make('van', { v: 28 });
  run(v, gasIn, 0.6, { road: road(), traffic: mov(20, 25) });
  assert.equal(v.ramLeft, 3); assert.equal(v.boost, 0);
  const w = make('wedge', { v: 28 });
  run(w, gasIn, 0.6, { road: road(), traffic: mov(20, 25) });
  assert.equal(w.charge, 1); assert.ok(w.alive);
});

test('safety ending inside a car at similar speed does not crash', () => {
  const st = make('coupe', { v: 25 });
  st.safe = 0.5;
  run(st, { steer: 0, gas: 0, brake: 0 }, 1.5, { road: road(), traffic: mov(1, 25) });
  assert.ok(st.alive);
});

test('dist never decreases', () => {
  const st = make('coupe', { v: 25 });
  let last = 0;
  for (let i = 0; i < 600; i++) { step(st, gasIn, STEP, { road: road(), traffic: mov(30, 25), t: i * STEP }); assert.ok(st.dist >= last); last = st.dist; }
});

test('braking speeds up a lane change (and in a bend)', () => {
  const time = (brake, curve) => {
    const st = make('coupe', { v: 50 }); st.safe = 0;
    const x0 = st.x;
    for (let i = 0; i < 400; i++) {
      step(st, { steer: -1, gas: 0, brake }, STEP, { road: road(curve), traffic: none, t: i * STEP });
      if (Math.abs(st.x - x0) >= 3.5) return i * STEP;
    }
    return 99;
  };
  const warm = (brake, curve) => { // brake already applied for a second
    const st = make('coupe', { v: 70 }); st.safe = 0;
    run(st, { steer: 0, gas: 0, brake }, 0.4, { road: road(curve), traffic: none });
    const x0 = st.x;
    for (let i = 0; i < 400; i++) {
      step(st, { steer: -1, gas: 0, brake }, STEP, { road: road(curve), traffic: none, t: i * STEP });
      if (Math.abs(st.x - x0) >= 3.5) return i * STEP;
    }
    return 99;
  };
  const a = warm(0, 0), b = warm(1, 0), c = warm(0, 1 / 200), d = warm(1, 1 / 200);
  console.log(`lane change 3.5 m: no brake ${a.toFixed(2)} s, brake ${b.toFixed(2)} s; bend ${c.toFixed(2)} vs ${d.toFixed(2)}`);
  assert.ok(b < a * 0.92 && d < c * 0.92 && time(1, 0) < time(0, 0));
});

test('random inputs for 60 s keep every state value finite', () => {
  const st = make('supercar', { v: 30 });
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tr = { near: (s, t) => [0, 1, 2].map((i) => ({ id: 'c' + i, s: 40 * i + 28 * t, x: (i - 1) * 3, v: 28, dir: 1, w: 1.8, l: 4.2 })) };
  let inp = { steer: 0, gas: 1, brake: 0 };
  for (let i = 0; i < 60 * 120; i++) {
    if (i % 30 === 0) inp = { steer: rnd() * 2 - 1, gas: rnd(), brake: rnd() < 0.3 ? 1 : 0 };
    step(st, inp, STEP, { road: road(0.004 * Math.sin(i / 500)), traffic: tr, t: i * STEP });
    if (!st.alive) spawn(st, { s: st.s, x: 0, v: 30 });
    for (const k of ['s', 'x', 'v', 'vx', 'dist', 'load', 'boost', 'steer']) assert.ok(Number.isFinite(st[k]), k);
    assert.ok(st.v >= 0);
  }
});

// impact model: a graze or scrape below the limit, a crash above it
const cars = (list) => ({ near: (s, t) => list.map((c, i) => ({ id: 'k' + i, lane: 2, dir: c.v < 0 ? -1 : 1, w: 1.8, l: 4.2, ...c, s: c.s + c.v * t })) });
function watch(st, input, secs, traffic) {
  const n = Math.round(secs / STEP); let through = false;
  for (let i = 0; i < n && st.alive; i++) {
    step(st, input, STEP, { road: road(), traffic, t: i * STEP });
    for (const c of traffic.near(st.s, i * STEP)) if (Math.abs(c.x - st.x) < 0.6 && Math.abs(c.s - st.s) < 1.2) through = true;
  }
  return through;
}

test('squeezing between two cars 0.2 m too narrow at 80 m/s survives and slows', () => {
  const st = make('coupe', { v: 80 });
  const tr = cars([{ s: 60, x: -1.52, v: 25 }, { s: 60, x: 1.52, v: 25 }]);
  const through = watch(st, idle, 1.5, tr);
  assert.ok(st.alive && !through && st.v < 80 * 0.9 && st.v > 20, `v ${st.v}`);
  assert.ok(st.x > -0.3 && st.x < 0.3);
});

test('corner clip: 0.3 m at +35 m/s is a graze, 1 m overlap crashes', () => {
  const clip = (ov) => {
    const st = make('coupe', { v: 58 });
    const ev = run(st, idle, 1, { road: road(), traffic: cars([{ s: 25, x: 1.62 - ov, v: 25 }]) });
    return { st, ev };
  };
  const a = clip(0.3);
  assert.ok(a.st.alive && a.ev.some((e) => e.type === 'bump') && a.st.v < 58);
  assert.ok(clip(1).st.alive === false);
});

test('side: full-lock slam crashes, gentle drift scrapes, whatever the speed', () => {
  const side = (steer, gas) => {
    const st = make('coupe', { v: 25, x: -3.5 });
    const ev = run(st, { steer, gas, brake: 0 }, 1.5, { road: road(), traffic: cars([{ s: 0, x: 0, v: 25 }]) });
    return { st, ev };
  };
  assert.equal(side(1, 0).st.alive, false);
  const d = side(0.3, 0);
  assert.ok(d.st.alive && d.ev.some((e) => e.type === 'bump'));
});

test('oncoming: square hit crashes, corner touch only grazes', () => {
  const hit = (x) => {
    const st = make('coupe', { v: 40 });
    run(st, idle, 2, { road: road(), traffic: cars([{ s: 80, x, v: -26 }]) });
    return st;
  };
  assert.equal(hit(0).alive, false);
  assert.ok(hit(1.52).alive);
});

// corner clips: same outcome kind for every sub-step offset, bounded speed loss, no stop dead
test('corner clips 0.1-0.3 m at 60/80/95 m/s: same outcome for all offsets, loss under 25%', () => {
  for (const v0 of [60, 80, 95]) for (const dir of [1, -1]) for (const ov of [0.1, 0.2, 0.3]) {
    const cv = dir > 0 ? 25 : -26;
    const speedDiff = v0 - cv, q = (ov / 1.62 / 0.5) ** 2;
    if (speedDiff * q > 0.19 * Math.abs(cv)) continue;        // would be a legitimate crash
    const kinds = new Set();
    for (let o = 0; o < 20; o++) {
      const st = make('coupe', { v: v0 });
      const tr = cars([{ s: 30 + o * (v0 - cv) * STEP / 20, x: 1.62 - ov, v: cv }]);
      let minV = v0;
      const n = Math.round(1.2 / STEP);
      for (let i = 0; i < n && st.alive; i++) {
        step(st, { steer: 0, gas: 1, brake: 0 }, STEP, { road: road(), traffic: tr, t: i * STEP });
        assert.ok(st.v >= 0);
        minV = Math.min(minV, st.v);
      }
      kinds.add(st.alive);
      assert.ok(minV > v0 * 0.75 - 1, `${v0} dir ${dir} ov ${ov} off ${o}: ${minV}`);
    }
    assert.equal(kinds.size, 1, `${v0} dir ${dir} ov ${ov}`);
  }
});

test('squeeze between cars: 0.2 m too narrow survives above 60 m/s, 1 m too narrow crashes', () => {
  for (const second of [25, -26]) for (const [narrow, ok] of [[0.2, true], [1, false]]) {
    const st = make('coupe', { v: 80 });
    const d = 1.62 - narrow / 2;
    const tr = cars([{ s: 60, x: -d, v: 25 }, { s: 60, x: d, v: second }]);
    let minV = 80;
    for (let i = 0; i < 240 && st.alive; i++) { step(st, gasIn, STEP, { road: road(), traffic: tr, t: i * STEP }); minV = Math.min(minV, st.v); }
    assert.equal(st.alive, ok, `${second} ${narrow}`);
    if (ok) assert.ok(minV > 60, `${second} minV ${minV}`);
  }
});

// Close-call stacks
const KMH = 30 / 3.6;
const pass = (id, x = 2.3, v = 0) => ({ near: (s, t) => [{ id, lane: 3, s: 30 + v * t, x, v, dir: 1, w: 1.8, l: 4.2 }] });
test('one close call: +30 km/h within 0.5 s, ends after 5 s', () => {
  const st = make('coupe', { v: 40 });
  run(st, gasIn, 3, env);
  const base = st.v;
  st.stacks = 1; st.stackT = 5;
  run(st, gasIn, 0.5, env);
  assert.ok(st.v > base + KMH - 0.5, st.v - base);
  run(st, gasIn, 4.4, env, 0.5);
  assert.equal(st.stacks, 1);
  run(st, gasIn, 0.2, env, 5);
  assert.equal(st.stacks, 0); assert.equal(st.stackT, 0);
});

test('five stack, a sixth only resets the timer, a call after 3 s gives 5 not 7', () => {
  const st = make('coupe', { v: 40 });
  for (let i = 0; i < 6; i++) { st.s = 20; run(st, idle, 0.4, { road: road(), traffic: pass('c' + i) }, i); }
  assert.equal(st.stacks, 5);
  assert.equal(st.stackT <= 5 && st.stackT > 4, true, st.stackT);
  run(st, gasIn, 3, env, 10);
  assert.ok(st.stackT < 2.1 && st.stackT > 1.7, st.stackT);
  st.s = 20; run(st, gasIn, 0.4, { road: road(), traffic: pass('late') }, 20);
  assert.ok(st.stackT <= 5 && st.stackT > 4.5, st.stackT);
  assert.equal(st.stacks, 5);
});

test('crash and spawn clear stacks', () => {
  const st = make('coupe', { v: 40 });
  st.stacks = 4; st.stackT = 3;
  run(st, gasIn, 1.5, { road: road(), traffic: one({ s: 60, v: 0 }) });
  assert.equal(st.alive, false); assert.equal(st.stacks, 0); assert.equal(st.stackT, 0);
  st.stacks = 2; st.stackT = 2; spawn(st, { s: 0, x: 0, v: 20 });
  assert.equal(st.stacks, 0); assert.equal(st.stackT, 0);
});

test('five stacks: top + 150 km/h reached within the 5 s, held, then falls smoothly', () => {
  const st = make('coupe', { v: 0 });
  run(st, gasIn, 25, env);
  const top = st.v;
  st.stacks = 5; st.stackT = 5;
  let t = 0, reached = -1;
  for (let i = 0; i < 4.9 / STEP; i++, t += STEP) {
    step(st, gasIn, STEP, { ...env, t });
    if (reached < 0 && st.v >= top + 5 * KMH - 0.3) reached = t;
  }
  assert.ok(reached > 0 && reached < 3, reached);
  assert.ok(Math.abs(st.v - (top + 5 * KMH)) < 0.5, st.v - top);
  let prev = st.v, worst = 0;
  for (let i = 0; i < 4 / STEP; i++, t += STEP) {
    step(st, gasIn, STEP, { ...env, t });
    worst = Math.max(worst, prev - st.v); prev = st.v;
  }
  assert.equal(st.stacks, 0);
  assert.ok(st.v < top + 3, st.v - top);
  assert.ok(worst < 16 * STEP, worst);  // no jump: at most ~15 m/s^2
});

test('no extra speed while braking', () => {
  const st = make('coupe', { v: 30 });
  st.stacks = 3; st.stackT = 5;
  run(st, { steer: 0, gas: 1, brake: 1 }, 1, env);
  assert.ok(st.v < 30);
});

test('at 137 m/s: oncoming car still crashes, and a close pass is still one near event', () => {
  const st = make('coupe', { v: 137 });
  st.stacks = 5; st.stackT = 5;
  const o = { near: (s, t) => [{ id: 'o', s: 60 - 30 * t, x: 0, v: -30, dir: -1, w: 1.8, l: 4.2 }] };
  run(st, gasIn, 1, { road: road(), traffic: o });
  assert.equal(st.alive, false);
  const p = make('coupe', { v: 137 });
  p.stacks = 5; p.stackT = 5;
  const ev = run(p, gasIn, 0.6, { road: road(), traffic: { near: (s, t) => [{ id: 'q', s: 60 - 30 * t, x: 2.3, v: -30, dir: -1, w: 1.8, l: 4.2 }] } });
  assert.equal(p.alive, true);
  assert.equal(ev.filter((e) => e.type === 'near').length, 1);
});

test('safe time: passing through a car is no close call, a genuine pass is', () => {
  const through = make('coupe', { v: 40, safe: true });
  const hit = run(through, gasIn, 1, { road: road(), traffic: { near: () => [{ id: 'n', s: 30, x: 0, v: 0, dir: 1, w: 1.8, l: 4.2 }] } });
  assert.equal(hit.filter((e) => e.type === 'near').length, 0);
  assert.equal(through.stacks, 0);
  const pass = make('coupe', { v: 40, safe: true });
  const ev = run(pass, gasIn, 1, { road: road(), traffic: { near: () => [{ id: 'n', s: 30, x: 2.3, v: 0, dir: 1, w: 1.8, l: 4.2 }] } });
  assert.equal(ev.filter((e) => e.type === 'near').length, 1);
});
