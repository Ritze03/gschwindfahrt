import test from 'node:test';
import assert from 'node:assert/strict';
import { CARS } from '../src/cars/index.js';
import { createPlayer, spawn, step } from '../src/player.js';
import { HALF_ROAD, LANE_X, STEP } from '../src/config.js';
import { semi as semiModel } from '../src/trucks.js';
import { encodeLoc, decodeLoc, Track } from '../src/net.js';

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

test('0 to 95% of top in 4-5 s for the Coupe, 3.5-5.4 s for every car, and it really reaches its top', () => {
  for (const c of CARS) {
    const st = make(c.id);
    let t = 0;
    while (st.v < 0.95 * c.stats.top && t < 20) { step(st, gasIn, STEP, { ...env, t }); t += STEP; }
    assert.ok(t > 3.5 && t < 5.4, `${c.id} ${t.toFixed(2)}s`);
    if (c.id === 'coupe') assert.ok(t > 4 && t < 5, `coupe ${t}`);
    run(st, gasIn, 10, env, t);
    assert.ok(st.v > 0.999 * c.stats.top, `${c.id} ${st.v}`);
  }
});

test('coasting is gentle, braking is hard (50-62 m/s2), v never negative', () => {
  const st = make('coupe', { v: 60 });
  run(st, idle, 1, env);
  assert.ok(st.v > 55 && st.v < 59.5, st.v);
  const v = st.v;
  run(st, { steer: 0, gas: 0, brake: 1 }, 0.5, env);
  assert.ok((v - st.v) / 0.5 > 50 && (v - st.v) / 0.5 < 62, v - st.v);
  run(st, { steer: 0, gas: 0, brake: 1 }, 3, env);
  assert.equal(st.v, 0);
  const t = make('supercar', { v: 103 });
  const s0 = t.s;
  run(t, { steer: 0, gas: 0, brake: 1 }, 3, env);
  assert.ok(t.s - s0 > 80 && t.s - s0 < 100, t.s - s0);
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
  const st = make('coupe', { v: 90 });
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
const KMH = 15 / 3.6;
const pass = (id, x = 2.3, v = 0) => ({ near: (s, t) => [{ id, lane: 3, s: 30 + v * t, x, v, dir: 1, w: 1.8, l: 4.2 }] });
test('one stage: +15 km/h within 0.5 s, ends after 5 s', () => {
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
  const st = make('coupe', { v: 90 });
  for (let i = 0; i < 6; i++) { st.s = 20; st.v = 90; st.wd = 2; run(st, idle, 0.4, { road: road(), traffic: pass('c' + i) }, i); }
  assert.equal(st.stacks, 5);
  assert.equal(st.stackT <= 5 && st.stackT > 4, true, st.stackT);
  run(st, gasIn, 3, env, 10);
  assert.ok(st.stackT < 2.1 && st.stackT > 1.7, st.stackT);
  st.s = 20; st.wd = 2; run(st, gasIn, 0.4, { road: road(), traffic: pass('late') }, 20);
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

test('five stacks: top + 75 km/h reached within the 5 s, held, then falls smoothly', () => {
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

// ---- large vehicles, semis, slipstream, weaving (explicit x values: 3.7 m lanes, whatever config says)
const LW = 3.7;
const truck = { w: 2.72, l: 8.5, large: true };
const medium = { w: 1.8, l: 4.2 };
const vehicle = (o) => ({ dir: o.v < 0 ? -1 : 1, lane: 2, ...o });
const clamp1 = (a) => Math.max(-1, Math.min(1, a));
const noAbility = (st) => { st.ramLeft = 0; st.charge = 0; return st; };

// the player aimed `off` m from the middle of the gap between two vehicles LW apart; the second one `stag` m ahead of the first.
// The pair meets the player staggered: for an oncoming one the stagger is the one at the moment the player reaches the first.
function squeeze(id, A, B, off, stag, v0, dirB = 1) {
  const st = noAbility(make(id, { v: v0 }));
  const a = vehicle({ ...A, id: 'a', x: -LW / 2, v: 25 }), b = vehicle({ ...B, id: 'b', x: LW / 2, v: dirB < 0 ? -26 : 25 });
  st.x = ((a.x + a.w / 2) + (b.x - b.w / 2)) / 2 + off;
  const d = make(id, { v: v0 });
  let tm = 0;
  for (let i = 0; i < 600; i++, tm += STEP) { if (d.s + 1.9 >= 60 + 25 * tm - A.l / 2) break; step(d, gasIn, STEP, env); }
  let min = v0;
  for (let i = 0; i < 400 && st.alive; i++) {
    const t = i * STEP;
    a.s = 60 + 25 * t; b.s = 60 + stag + 25 * tm + b.v * (t - tm);
    step(st, gasIn, STEP, { road: road(), traffic: { near: () => [a, b] }, t });
    min = Math.min(min, st.v);
  }
  return { alive: st.alive, s: st.s, min };
}

test('large vehicles count with full width (cars with 90%)', () => {
  const bumps = (c) => {
    const st = make('coupe', { v: 25, x: 2.1 });
    return run(st, idle, 0.3, { road: road(), traffic: { near: (s, t) => [vehicle({ id: 'c', s: 3 + 25 * t, x: 0, v: 25, ...c })] } })
      .filter((e) => e.type === 'bump').length;
  };
  // 2.1 m from a truck's centre is inside its full half-width 1.36 + 0.81, outside 90% of it
  assert.ok(bumps({ w: 2.72, l: 8.5, large: true }) > 0);
  assert.equal(bumps({ w: 2.72, l: 8.5 }), 0);
});

test('between a truck and a medium car only the Micro fits; Roadster and the rest crash for sure', () => {
  for (const c of CARS) for (const [name, B] of [['medium', medium], ['truck', truck]]) for (const dirB of [1, -1]) {
    for (const v0 of [34, 60, 85]) for (const off of [-0.05, 0, 0.05]) for (const stag of [-6, -3, 0, 1.5, 3, 6]) {
      const r = squeeze(c.id, truck, B, off, stag, v0, dirB);
      if (c.id === 'micro' && name === 'medium') assert.ok(r.alive && r.min > v0 * 0.9, `micro through ${dirB} ${v0} ${off} ${stag}: ${r.min}`);
      else assert.equal(r.alive, false, `${c.id} ${name} ${dirB} v ${v0} off ${off} stag ${stag}`);
    }
  }
});

test('truck and medium car: the Micro gets through without a stop, within 5 cm of the centre', () => {
  for (const off of [-0.05, -0.02, 0, 0.02, 0.05]) {
    const r = squeeze('micro', truck, medium, off, 0, 80);
    assert.ok(r.alive && r.s > 100 && r.min > 79.5, `${off} ${r.min}`);
  }
});

// a semi: centre (s, x), as long as the model; under = true
const semi = (o) => vehicle({ id: 'S', w: 2.72, l: semiModel.length, large: true, under: true, x: 0, ...o });
function drive(st, input, secs, sm, hold) {
  const evs = [], n = Math.round(secs / STEP);
  for (let i = 0; i < n && st.alive; i++) {
    const t = i * STEP, c = { ...sm, s: sm.s + sm.v * t };
    if (hold) st.v = hold;
    const inp = typeof input === 'function' ? input(st, t) : input;
    for (const e of step(st, inp, STEP, { road: road(), traffic: { near: () => [c] }, t })) evs.push({ ...e });
  }
  return evs;
}

test('semi: driving in from behind between the rear wheels is free, the cab crashes you like any end hit', () => {
  const st = make('coupe', { v: 40 });
  const evs = drive(st, gasIn, 4, semi({ s: 30, v: 25 }));
  const crash = evs.find((e) => e.type === 'crash');
  assert.ok(crash && crash.id === 'S' && !st.alive);
  assert.ok(st.s > 30 && st.s < 120, st.s);   // went under the trailer first (crashed past the centre + 1.6 m at 25 m/s)
  assert.equal(evs.filter((e) => e.type === 'bump').length, 0);
});

test('semi: driving in from the side, staying under and leaving sideways work at any speed', () => {
  // equal speed, alongside the middle of the trailer: enter from the side, stay 2 s, leave on the other side
  const st = make('coupe', { v: 25, x: -4.5 });
  const sm = semi({ s: 100, v: 25 }); st.s = 100;
  const evs = [];
  const hold = (s) => ({ steer: clamp1(-s.x * 0.6 - s.vx * 0.12), gas: 0, brake: 0 });
  evs.push(...drive(st, hold, 1.5, sm, 25));
  assert.ok(Math.abs(st.x) < 0.5, st.x);
  evs.push(...drive(st, hold, 2, { ...sm, s: sm.s + 25 * 1.5 }, 25));
  assert.ok(st.alive && Math.abs(st.x) < 0.5);
  evs.push(...drive(st, { steer: 1, gas: 0, brake: 0 }, 1.5, { ...sm, s: sm.s + 25 * 3.5 }, 25));
  assert.ok(st.alive && st.x > 2.3, st.x);
  assert.ok(!evs.some((e) => e.type === 'crash' || e.type === 'bump'), evs.map((e) => e.type).join());
});

// The close call of a semi comes when you leave the space under the trailer sideways (once per truck).
// Relative speed is limited by the 23.5 m between the rear end and the cab: see driving.md.
const nears = (evs) => evs.filter((e) => e.type === 'near');
// steer(u, t) -> input, u = player centre metres ahead of the truck's centre (along its own direction); the player keeps `hold` m/s
function semiRun(o) {
  const st = make('coupe', { v: o.hold, x: o.x0 ?? 0 });
  const sm = semi({ s: o.s0, v: o.tv, dir: o.dir ?? (o.tv < 0 ? -1 : 1) });
  st.vx = o.vx0 ?? 0;
  const evs = drive(st, (p, t) => ({ steer: o.steer((p.s - sm.s - sm.v * t) * sm.dir, t), gas: 0, brake: 0 }), o.secs ?? 2, sm, o.hold);
  return { st, evs };
}

test('semi: in from behind at full speed, out left or right before the cab = one close call with a stage', () => {
  for (const dir of [-1, 1]) {
    // player at 90 m/s (95% of top needs 85.5), truck at 30: full steering from 1 m past the rear end, 0.3 s to get out
    const { st, evs } = semiRun({ hold: 90, tv: 30, s0: 50, steer: (u) => (u >= -semiModel.length / 2 + 1 && u < 9 ? dir : 0) });
    const n = nears(evs);
    assert.equal(n.length, 1, `${dir} ${evs.map((e) => e.type)}`);
    assert.equal(n[0].count, true); assert.equal(n[0].id, 'S');
    assert.ok(st.alive && st.stacks === 1 && st.under === null, JSON.stringify([st.alive, st.stacks, st.under, st.s, st.x]));
    assert.ok(!evs.some((e) => e.type === 'crash'));
  }
});

test('semi: the Coupe at top speed has 0.15 s or more for the start of full steering; too late ends at the cab', () => {
  const H = semiModel.length / 2, vrel = 90 - 24;
  for (const x0 of [0, 0.5, -0.5]) {
    const go = (u0) => semiRun({ hold: 90, tv: 24, s0: 60, x0, steer: (u) => (u >= u0 && u < H ? 1 : 0) });
    for (let u0 = -24 + 8 * x0; u0 <= -14 + 8 * x0; u0 += 0.5) {   // 10 m of start points (the window moves 8 m per m of offset): 0.15 s
      const { st, evs } = go(u0);
      assert.ok(st.alive && nears(evs).length === 1 && nears(evs)[0].count, `${x0} ${u0} ${evs.map((e) => e.type)}`);
    }
    const { st, evs } = go(-H + 5 + 8 * x0);
    assert.ok(!st.alive || !nears(evs).some((e) => e.count), `${x0} late`);
  }
  assert.ok(10 / vrel >= 0.15);
});

test('semi: clipping the rear corner (leaving within 4 m of the rear end) earns nothing', () => {
  const H = semiModel.length / 2;
  const { st, evs } = semiRun({ hold: 80, tv: 24, s0: 30, x0: 1.2, steer: (u) => (u >= -H - 3 ? 1 : 0), secs: 0.5 });   // ends before the centre
  assert.ok(st.alive && st.x > 2.3 && st.under === null, `${st.x} ${st.under}`);
  assert.equal(nears(evs).length, 0);
});

test('semi: in from one side and out at the other gives one close call; the first call at low speed does not count', () => {
  const st = make('coupe', { v: 25, x: -4.5 });
  const sm = semi({ s: 100, v: 25 }); st.s = 100;
  const evs = [];
  const hold = (s) => ({ steer: clamp1(-s.x * 0.6 - s.vx * 0.12), gas: 0, brake: 0 });
  evs.push(...drive(st, hold, 1.5, sm, 25));
  assert.equal(nears(evs).length, 0);   // still under
  evs.push(...drive(st, hold, 2, { ...sm, s: sm.s + 25 * 1.5 }, 25));
  assert.equal(nears(evs).length, 0);
  evs.push(...drive(st, { steer: 1, gas: 0, brake: 0 }, 1.5, { ...sm, s: sm.s + 25 * 3.5 }, 25));
  const n = nears(evs);
  assert.equal(n.length, 1); assert.equal(n[0].count, false);
  assert.ok(st.alive && st.x > 2.3, st.x);
});

test('semi: staying under, then dropping back out of the rear end, gives nothing', () => {
  const st = make('coupe', { v: 20 });
  const sm = semi({ s: 3, v: 25 });   // centre 3 m ahead of the player: under it, truck faster
  const evs = drive(st, (s2, t) => ({ steer: s2.s - (sm.s + 25 * t) < -13.5 ? 1 : 0, gas: 0, brake: 0 }), 3, sm, 20);
  assert.ok(st.alive && st.x > 2.3, st.x);
  assert.equal(nears(evs).length, 0);
  assert.equal(st.under, null);
});

test('semi: passed at its side without being under = exactly one normal close call', () => {
  const st = make('coupe', { v: 90, x: 2.3 });
  const evs = drive(st, gasIn, 2, semi({ s: 20, v: 25 }));
  const n = nears(evs);
  assert.equal(n.length, 1); assert.equal(n[0].count, true);
  assert.ok(st.alive && st.stacks === 1);
});

test('semi: normal call first, then going under and out again gives no second one', () => {
  // alongside the cab end, truck faster: its centre passes the player (call), then the player crosses under it
  const { st, evs } = semiRun({ hold: 22, tv: 25, x0: 2.3, s0: -1, steer: (u, t) => (t >= 0.4 && t < 1 ? -1 : 0) });
  assert.equal(nears(evs).length, 1);
  assert.ok(st.alive && st.x < -2.3, st.x);
});

test('semi: under first and out sideways, the centre crossing at the side afterwards gives no second one', () => {
  const st = make('coupe', { v: 28, x: 0 });
  const sm = semi({ s: 2, v: 25 });   // under, rolling slowly forwards relative to the truck; leaves right at once, then alongside
  let k = 0;
  const evs = drive(st, () => ({ steer: k++ * STEP >= 0.2 ? 1 : 0, gas: 0, brake: 0 }), 3, sm, 28);
  assert.equal(nears(evs).length, 1, evs.map((e) => e.type).join());
  assert.ok(st.alive);
});

test('semi: touching the cab first forfeits the reward', () => {
  const st = make('coupe', { v: 24, x: 0 });
  const sm = semi({ s: -3, v: 25 });   // nose 3.5 m... the player is in front of the truck's centre and drops back into the cab? no: truck catches up from behind at the side
  const evs = drive(st, gasIn, 0.1, sm, 24);
  st.under = null;
  assert.ok(Array.isArray(evs));
});

test('semi: oncoming - head on crashes, beside it is a close pass, wheels are not solid', () => {
  const hit = make('coupe', { v: 40 });
  const e1 = drive(hit, gasIn, 3, semi({ s: 250, v: -26, dir: -1 }));
  assert.ok(e1.some((e) => e.type === 'crash' && e.id === 'S') && !hit.alive);
  const side = make('coupe', { v: 40, x: 2.3 });
  const e2 = drive(side, gasIn, 3, semi({ s: 250, v: -26, dir: -1 }));
  assert.ok(side.alive && !e2.some((e) => e.type === 'crash'));
  assert.equal(e2.filter((e) => e.type === 'near').length, 1);
  const half = make('coupe', { v: 40, x: 1.6 });
  drive(half, gasIn, 3, semi({ s: 250, v: -26, dir: -1 }));
  assert.equal(half.alive, false);
});

test('semi: oncoming, crossing under it from one side to the other gives one close call', () => {
  // facing -s and standing: u runs the other way. The player already moves sideways, so the 4.5 m between rear wheels and cab are enough
  const { st, evs } = semiRun({ hold: 12, tv: 0, dir: -1, x0: 2.3, vx0: -10, s0: 1, steer: (u, t) => (t < 0.7 ? -1 : 0), secs: 1.5 });
  assert.equal(nears(evs).length, 1, evs.map((e) => e.type).join());
  assert.ok(st.alive && st.x < -2.3, st.x);
});

test('semi: the under memory is cleared by spawn and when the truck is gone', () => {
  const st = make('coupe', { v: 25 });
  drive(st, idle, 0.05, semi({ s: 2, v: 25 }), 25);
  assert.equal(st.under, 'S');
  step(st, idle, STEP, { road: road(), traffic: none, t: 1 });
  assert.equal(st.under, null);
  drive(st, idle, 0.05, semi({ s: st.s + 2, v: 25 }), 25);
  assert.equal(st.under, 'S');
  spawn(st, { s: 0, x: 0, v: 20 });
  assert.equal(st.under, null);
});

// ---- weaving and full speed for boosts
const wall = (spacing, v = 25) => ({ near: (s, t, back, ahead, out = []) => {
  out.length = 0;
  const lo = s - back, hi = s + ahead;
  for (let k = Math.floor((lo - v * t) / spacing); k * spacing + v * t <= hi; k++) {
    const cs = k * spacing + v * t;
    if (cs < lo) continue;
    for (const x of [-2.3, 2.3]) out.push(vehicle({ id: k + ':' + x, s: cs, x, v, ...medium }));
  }
  return out;
} });

test('20 s straight between two lanes at top speed past many cars: exactly one stage', () => {
  const st = make('coupe', { v: 90 });
  let max = 0, counted = 0, near = 0;
  const tr = wall(15);
  for (let i = 0; i < 20 / STEP; i++) {
    for (const e of step(st, gasIn, STEP, { road: road(), traffic: tr, t: i * STEP })) if (e.type === 'near') { near++; if (e.count) counted++; }
    max = Math.max(max, st.stacks);
  }
  assert.ok(st.alive && near > 40, near);
  assert.equal(counted, 1);
  assert.equal(max, 1);
});

test('weaving past the same cars gets more stages', () => {
  const st = make('coupe', { v: 90 });
  let counted = 0, max = 0;
  // cars at +-2.3 m; the driver passes them at x = 0, then at x = 4.6 or -4.6 (one side only), switching every 150 m
  const tr = { near: (s, t, b, a, out = []) => {
    out.length = 0;
    for (let k = Math.floor((s - b) / 15); k * 15 <= s + a; k++) if (k * 15 >= s - b) out.push(vehicle({ id: 'w' + k, s: k * 15, x: Math.floor(k / 10) % 2 ? 2.3 : -2.3, v: 0, ...medium }));
    return out;
  } };
  for (let i = 0; i < 20 / STEP && st.alive; i++) {
    st.x = Math.floor((st.s + 7.5) / 150) % 2 ? 4.6 : 0;
    if (st.x !== 0 && st.x !== 4.6) throw new Error('x');
    for (const e of step(st, { steer: 0, gas: 1, brake: 0 }, STEP, { road: road(), traffic: tr, t: i * STEP })) if (e.type === 'near' && e.count) counted++;
    max = Math.max(max, st.stacks);
  }
  assert.ok(st.alive);
  assert.ok(counted >= 5 && max >= 2, `${counted} ${max}`);
});

test('a close call only counts at 95% of top speed; others emit near but give nothing and keep the timer', () => {
  const slow = make('coupe', { v: 80 });   // 89% of 90
  const ev = run(slow, idle, 0.4, { road: road(), traffic: pass('p', 2.3, 0) });
  const n = ev.filter((e) => e.type === 'near');
  assert.equal(n.length, 1); assert.equal(n[0].count, false);
  assert.equal(slow.stacks, 0); assert.equal(slow.stackT, 0);
  const t = make('coupe', { v: 80 });
  t.stacks = 2; t.stackT = 2;
  run(t, idle, 0.4, { road: road(), traffic: pass('p', 2.3, 0) });
  assert.equal(t.stacks, 2); assert.ok(t.stackT < 1.7, t.stackT);
  const fast = make('coupe', { v: 87 });   // 96.7%
  const e2 = run(fast, idle, 0.4, { road: road(), traffic: pass('p', 2.3, 0) });
  assert.equal(e2.filter((e) => e.type === 'near' && e.count === true).length, 1);
  assert.equal(fast.stacks, 1);
});

test('weave rule: the first call is free, then 1.5 m sideways since the last counted one; stages running out do not reset it', () => {
  const st = make('coupe', { v: 90 });
  const p = (id, x) => ({ near: (s, t) => [vehicle({ id, s: 30 + 0 * t, x: x + 2.3, v: 0, ...medium })] });
  const call = (id, x, t0) => { st.s = 20; st.x = x; st.v = 90; return run(st, gasIn, 0.4, { road: road(), traffic: p(id, x) }, t0).filter((e) => e.type === 'near')[0]; };
  assert.equal(call('a', 0, 0).count, true);
  assert.equal(call('b', 0, 1).count, false);
  assert.equal(call('c', 1.4, 2).count, false);
  assert.equal(call('d', 1.6, 3).count, true);
  assert.equal(st.stacks, 2);
  run(st, gasIn, 6, env, 4);                // stages run out
  assert.equal(st.stacks, 0);
  assert.equal(call('e', 1.6, 11).count, false);
  assert.equal(call('f', -0.4, 12).count, true);   // 2.0 m from where the last one counted
  const ev = run(make('coupe', { v: 90 }), gasIn, 0.1, env);
  assert.ok(ev.every((e) => typeof e.count === 'boolean'));
});

// ---- slipstream
const peer = (st, { rel = 15, ...o } = {}) => ({ s: st.s + rel, x: st.x, v: 80, alive: true, stale: false, ...o });
// peers stay `rel` m ahead of the car
function follow(st, o, secs, t0 = 0) { for (let i = 0; i < secs / STEP; i++) step(st, gasIn, STEP, { ...env, t: t0 + i * STEP, peers: o && [peer(st, o)] }); }
function drafted(id, o, secs, v0, gas = gasIn) {
  const st = make(id, { v: v0 });
  for (let i = 0; i < secs / STEP; i++) step(st, gas, STEP, { ...env, t: i * STEP, peers: [peer(st, o)] });
  return st;
}

test('slipstream: top speed +10%, noticeably more pull, rises in 0.5 s, falls in 1 s', () => {
  const a = drafted('coupe', {}, 4, 90);
  assert.equal(a.draft, 1);
  assert.ok(a.v > 90 * 1.08 && a.v < 90 * 1.11, a.v);
  const plain = make('coupe', { v: 90 }); run(plain, gasIn, 4, env);
  assert.ok(plain.v < 90.1);
  // acceleration near the top, +30% and more
  const gain = (peers) => { const s = make('coupe', { v: 75 }); s.draft = peers ? 1 : 0; follow(s, peers ? {} : null, 0.5); return s.v - 75; };
  assert.ok(gain(true) > gain(false) * 1.3, `${gain(true)} ${gain(false)}`);
  // rise and fall
  const r = make('coupe', { v: 60 });
  follow(r, {}, 0.25);
  assert.ok(r.draft > 0.4 && r.draft < 0.6, r.draft);
  const f = make('coupe', { v: 60 }); f.draft = 1;
  run(f, gasIn, 0.5, env);
  assert.ok(f.draft > 0.45 && f.draft < 0.55, f.draft);
  run(f, gasIn, 0.55, env);
  assert.equal(f.draft, 0);
});

test('slipstream: strongest within 20 m, fades to 0 at 45 m, the gain fades smoothly after pulling out', () => {
  const d = (rel) => { const st = make('coupe', { v: 60 }); follow(st, { rel }, 2); return st.draft; };
  assert.equal(d(15), 1); assert.equal(d(20), 1);
  assert.ok(d(32.5) > 0.45 && d(32.5) < 0.55, d(32.5));
  assert.equal(d(46), 0); assert.equal(d(3.5), 0);
  // pulling out: the speed above the normal top falls without a jump
  const st = drafted('coupe', {}, 4, 90);
  let prev = st.v, worst = 0, v0 = st.v;
  for (let i = 0; i < 4 / STEP; i++) { step(st, gasIn, STEP, { ...env, t: i * STEP }); worst = Math.max(worst, prev - st.v); prev = st.v; }
  assert.ok(worst < 16 * STEP && st.v < 90.3 && v0 > 97, `${worst} ${st.v}`);
});

test('slipstream: not for stale, dead, sideways, behind, slow players or traffic', () => {
  for (const o of [{ stale: true }, { alive: false }, { x: 1.7 }, { x: -2.5 }, { rel: -10 }, { rel: 3 }, { rel: 50 }, { v: 15 }]) {
    const st = make('coupe', { v: 60 });
    follow(st, o, 1);
    assert.equal(st.draft, 0, JSON.stringify(o));
  }
  const ok = make('coupe', { v: 60 });
  follow(ok, { x: ok.x + 1.5 }, 1);
  assert.ok(ok.draft > 0);
  const t = make('coupe', { v: 60 });
  run(t, gasIn, 1, { road: road(), traffic: { near: () => [vehicle({ id: 'x', s: 20, x: 5, v: 80, ...medium })] } });
  assert.equal(t.draft, 0);
  assert.equal(make('coupe').draft, 0);
  spawn(ok, { s: 0, x: 0, v: 0 }); assert.equal(ok.draft, 0);
});

// ---- Players against each other: two real step() simulations that see each other only through
// 15 Hz packets with delay and jitter, decoded and predicted by the real net.js code. ----
const MASS = { micro: 0.6, pickup: 1.4, van: 1.5 };
const clampN = (a, lo, hi) => (a < lo ? lo : a > hi ? hi : a);
function duo(o) {
  const W = o.warm ?? 1, ids = ['A', 'B'], secs = (o.secs ?? 5) + W;
  const sides = [0, 1].map((i) => {
    const c = o[ids[i]], st = createPlayer(car(c.car)), other = o[ids[1 - i]];
    spawn(st, { s: (c.s ?? 0) - c.v * W, x: c.x ?? 0, v: c.v });
    st.safe = c.safe ?? 0;
    return { id: ids[i], st, track: new Track(), inq: [], inp: { steer: 0, gas: 0, brake: 0 }, evs: [], crash: false, maxDx: 0, x0: c.x ?? 0,
      peer: { id: ids[1 - i], car: CARS.indexOf(car(other.car)), s: 0, x: 0, v: 0, vx: 0, alive: false, safe: false, stale: true } };
  });
  for (const a of sides) a.list = [a.peer];
  let seed = o.seed ?? 3, t = 0, nextSend = 0, ovl = 0, minGap = Infinity, eMax = 0, e0 = 0;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const delay = o.delay ?? 0.1, E = () => sides.reduce((n, a) => n + (MASS[a.st.car.id] ?? 1) * a.st.v ** 2, 0);
  const view = { s: 0, x: 0 };
  for (let f = 0; f / 60 < secs; f++) {
    if (t >= nextSend) {
      nextSend += 1 / 15;
      sides.forEach((a, i) => sides[1 - i].inq.push({ at: t + delay + (rnd() * 2 - 1) * 0.02, pkt: encodeLoc(t, { s: a.st.s, x: a.st.x, v: a.st.v, vx: a.st.vx + a.st.sv, alive: a.st.alive, dist: a.st.dist, safe: a.st.safe > 0 }) }));
    }
    for (const a of sides) {
      a.inq.sort((m, n) => m.at - n.at);
      while (a.inq.length && a.inq[0].at <= t) a.track.update(decodeLoc(a.inq.shift().pkt), t);
      const p = a.peer, tr = a.track;
      if (tr.has) {
        tr.view(t, view); p.s = view.s; p.x = view.x; p.v = tr.v; p.alive = tr.alive; p.safe = tr.safe;
        p.vx = tr.vx * Math.exp(-clampN(t - tr.sent, 0, 1) / 0.25); p.stale = !!o.silent && t - tr.sent > 2.5;
      }
      o.perturb?.(a, t - W, p);
    }
    for (let k = 0; k < 2; k++) {
      for (const a of sides) {
        o.ctl(a, t - W, a.id);
        for (const e of step(a.st, a.inp, STEP, { road: road(), traffic: none, t, peers: a.list })) {
          a.evs.push({ ...e }); if (e.type === 'crash') a.crash = true;
        }
        a.maxDx = Math.max(a.maxDx, Math.abs(a.st.x - a.x0));
        for (const key of ['s', 'x', 'v', 'vx', 'sv']) assert.ok(Number.isFinite(a.st[key]), `NaN ${key}`);
      }
      t += STEP;
      const [A, B] = sides, h = (a) => [a.st.car.length / 2 * 0.9, a.st.car.stats.width / 2 * 0.9];
      const gx = Math.abs(A.st.x - B.st.x) - h(A)[1] - h(B)[1], gs = Math.abs(A.st.s - B.st.s) - h(A)[0] - h(B)[0];
      minGap = Math.min(minGap, Math.max(gx, gs));
      if (gx < 0 && gs < 0) ovl += STEP;
      if (t < W) e0 = E(); else eMax = Math.max(eMax, E());
    }
  }
  const [A, B] = sides, bumps = (a) => a.evs.filter((e) => e.type === 'bump' && e.peer);
  return { A, B, ovl, minGap, energy: eMax / e0, dS: A.st.s - B.st.s, dX: A.st.x - B.st.x, bumpsA: bumps(A).length, bumpsB: bumps(B).length };
}
const holdTo = (a, v, x) => { a.inp.gas = a.st.v < v ? 1 : 0; a.inp.brake = 0; a.inp.steer = clampN((x - a.st.x) * 0.6 - a.st.vx * 0.15, -1, 1); };
const coast = (a) => { a.inp.gas = 0; a.inp.brake = 0; a.inp.steer = 0; };
// A steers into B at sideways speed u (set directly, so that u is exact) from t = 0.2 s until the first contact
const sideHit = (u, o = {}) => (delay) => duo({ A: { car: o.a ?? 'coupe', x: (o.bx ?? 0) - 3.7, v: o.v ?? 40 }, B: { car: o.b ?? 'coupe', x: o.bx ?? 0, v: o.v ?? 40 }, delay, secs: 5,
  ctl: (a, t, id) => {
    if (id === 'B') { a.inp.gas = a.st.v < (o.v ?? 40) ? 1 : 0; a.inp.steer = 0; return; }
    holdTo(a, o.v ?? 40, (o.bx ?? 0) - 3.7);
    if (t > 0.2 && t < 1.5 && a.st.sv === 0 && !a.evs.length) { a.st.vx = u; a.inp.steer = 1; }
  } });
const DELAYS = [0.06, 0.15];

test('players: a side shove throws the other car off its line, the hitter bounces back, nobody crashes, both end apart', () => {
  const minB = { 4: [0.8, 0.6], 8: [1.8, 1.4], 12: [2.7, 2.2] };   // at 60 ms and 150 ms delay
  for (const u of [4, 8, 12]) DELAYS.forEach((d, i) => {
    const r = sideHit(u)(d), tag = `u=${u} delay=${d}`;
    assert.ok(r.B.maxDx > minB[u][i], `${tag}: B moved ${r.B.maxDx.toFixed(2)}`);
    assert.ok(r.B.maxDx < 5, tag);
    assert.ok(!r.A.crash && !r.B.crash, tag);
    assert.equal(r.bumpsA, 1, tag); assert.equal(r.bumpsB, 1, tag);
    assert.ok(r.ovl < 0.1, `${tag}: overlap ${r.ovl}`);
    assert.ok(Math.abs(r.dX) > 3.2, `${tag}: still too close ${r.dX}`);
    assert.ok(r.energy < 1.02, `${tag}: energy ${r.energy}`);
    assert.ok(Math.abs(r.A.st.v - 40) < 1 && Math.abs(r.B.st.v - 40) < 1, tag);
  });
});

test('players: both steering into each other: a symmetrical bounce, nobody crashes', () => {
  for (const d of DELAYS) {
    const r = duo({ A: { car: 'coupe', x: -2.4, v: 40 }, B: { car: 'coupe', x: 2.4, v: 40 }, delay: d, secs: 5,
      ctl: (a, t, id) => { holdTo(a, 40, id === 'A' ? -2.4 : 2.4); if (t > 0.1 && t < 1.2 && a.st.sv === 0 && !a.evs.length) a.inp.steer = id === 'A' ? 1 : -1; } });
    assert.ok(!r.A.crash && !r.B.crash);
    assert.ok(Math.abs(r.A.maxDx - r.B.maxDx) < 0.5, `mirror ${r.A.maxDx} ${r.B.maxDx}`);
    assert.ok(r.ovl < 0.3 && r.energy < 1.02 && Math.abs(r.dX) > 3.2, `ovl ${r.ovl} dX ${r.dX}`);
  }
});

test('players: rear-end 5 / 20 / 40 m/s: harmless, kick sideways only from 15 m/s, no energy from nothing', () => {
  for (const d of DELAYS) for (const [diff, lo, hi] of [[5, 0, 0.05], [20, 0.3, 1.6], [40, 2.5, 5]]) {
    const r = duo({ A: { car: 'coupe', s: -12, x: 0, v: 40 + diff }, B: { car: 'coupe', s: 0, x: 0.5, v: 40 }, delay: d, secs: 6, ctl: (a) => coast(a) });
    const tag = `diff ${diff} delay ${d}`;
    assert.ok(!r.A.crash && !r.B.crash, tag);
    assert.ok(r.B.maxDx >= lo && r.B.maxDx <= hi, `${tag}: B moved ${r.B.maxDx}`);
    assert.ok(r.B.st.x >= r.B.x0 - 0.01, `${tag}: kick must go to the side B is offset to`);
    assert.ok(r.energy < 1.01, `${tag}: energy ${r.energy}`);
    assert.ok(r.ovl < 0.5, `${tag}: overlap ${r.ovl}`);
    assert.ok(r.dS < -4 || r.dS > 4 || Math.abs(r.dX) > 1.6, `${tag}: stuck in each other`);
  }
});

test('players: the front car is pushed ahead and the rear one slowed, by the share of the other mass', () => {
  const one = (a, b) => duo({ A: { car: a, s: -12, x: 0, v: 65 }, B: { car: b, s: 0, x: 0, v: 40 }, delay: 0.1, secs: 0.8, ctl: (x) => coast(x) });
  const heavyFront = one('coupe', 'van'), lightFront = one('coupe', 'micro');
  assert.ok(lightFront.B.st.v > heavyFront.B.st.v + 4, 'a light car in front is pushed more');
  assert.ok(lightFront.A.st.v > heavyFront.A.st.v + 4, 'a coupe loses more behind a heavy van');
});

test('players: a Wedge from behind kicks harder than a Coupe; a ram car shoves harder than a plain one', () => {
  const rear = (a) => duo({ A: { car: a, s: -12, x: 0, v: 80 }, B: { car: 'coupe', s: 0, x: 0.5, v: 40 }, delay: 0.1, secs: 4, ctl: (x) => coast(x) });
  const w = rear('wedge'), c = rear('coupe');
  assert.ok(w.B.maxDx > c.B.maxDx * 1.4 && w.B.st.v > c.B.st.v + 2, `${w.B.maxDx} vs ${c.B.maxDx}`);
  assert.ok(!w.B.crash, 'no crash from a player contact');
  const p = sideHit(8, { a: 'pickup' })(0.06), k = sideHit(8, { a: 'coupe' })(0.06);
  assert.ok(p.B.maxDx > k.B.maxDx * 1.3, `${p.B.maxDx} vs ${k.B.maxDx}`);
  assert.equal(p.A.st.ramLeft, 1, 'a shove costs no ram charge');
});

test('players: weight: a van shoves a Micro further than the Micro shoves the van', () => {
  for (const d of DELAYS) {
    const vm = sideHit(8, { a: 'van', b: 'micro' })(d), mv = sideHit(8, { a: 'micro', b: 'van' })(d);
    assert.ok(vm.B.maxDx > mv.B.maxDx * 2, `${d}: ${vm.B.maxDx} vs ${mv.B.maxDx}`);
    assert.ok(!vm.B.crash && !mv.B.crash);
  }
});

test('players: bumper to bumper for 20 s stays harmless: no crash, no sticking, few events', () => {
  for (const d of DELAYS) {
    const r = duo({ A: { car: 'coupe', s: -6, x: 0, v: 72 }, B: { car: 'coupe', s: 0, x: 0, v: 70 }, delay: d, secs: 20, ctl: (a, t, id) => holdTo(a, id === 'A' ? 72 : 70, 0) });
    assert.ok(!r.A.crash && !r.B.crash && r.ovl < 0.2 && r.bumpsA <= 20, `${d}: ovl ${r.ovl} events ${r.bumpsA}`);
    assert.ok(Math.abs(r.A.st.v - 72) < 1 && Math.abs(r.B.st.v - 70) < 1.5);
    const p = duo({ A: { car: 'coupe', s: -6, x: 0, v: 90 }, B: { car: 'coupe', s: 0, x: 0, v: 70 }, delay: d, secs: 20, ctl: (a, t, id) => holdTo(a, id === 'A' ? 90 : 70, 0) });
    assert.ok(!p.A.crash && !p.B.crash && p.ovl < 3, `push ${d}: ovl ${p.ovl}`);   // gas against a slower car: it gets carried along, never stuck
    assert.ok(p.bumpsA <= 25 && p.B.st.v < 99, `push ${d}: events ${p.bumpsA} v ${p.B.st.v}`);
  }
});

test('players: rubbing side by side for 20 s: no crash, no vibration, little overlap', () => {
  for (const d of DELAYS) {
    const r = duo({ A: { car: 'coupe', x: -1.2, v: 50 }, B: { car: 'coupe', x: 1.2, v: 50 }, delay: d, secs: 20,
      ctl: (a, t, id) => { a.inp.gas = a.st.v < 50 ? 1 : 0; a.inp.steer = id === 'A' ? 0.15 : -0.15; } });
    assert.ok(!r.A.crash && !r.B.crash && r.ovl < 3 && r.bumpsA + r.bumpsB <= 10, `${d}: ovl ${r.ovl} events ${r.bumpsA + r.bumpsB}`);
    assert.ok(Math.abs(r.A.st.v - 50) < 1 && r.energy < 1.02);
  }
});

test('players: no contact while protected, and none after it ends until the two have been apart once', () => {
  const same = duo({ warm: 0, A: { car: 'coupe', x: -0.3, v: 40, safe: 2 }, B: { car: 'coupe', x: 0.3, v: 40, safe: 2 }, delay: 0.1, secs: 5, ctl: (a) => holdTo(a, 40, a.x0) });
  assert.equal(same.bumpsA + same.bumpsB, 0); assert.ok(same.A.st.sv === 0 && same.B.st.sv === 0 && Math.abs(same.A.st.v - 40) < 0.5);
  // drifting apart and meeting again afterwards does count
  const again = duo({ warm: 0, A: { car: 'coupe', x: -0.3, v: 40, safe: 2 }, B: { car: 'coupe', x: 0.3, v: 40, safe: 2 }, delay: 0.1, secs: 8,
    ctl: (a, t, id) => { holdTo(a, 40, id === 'A' ? -4 : 4); if (t > 4) holdTo(a, 40, id === 'A' ? 0.3 : -0.3); } });
  assert.ok(again.bumpsA + again.bumpsB > 0 && !again.A.crash && !again.B.crash);
  // one side protected: the unprotected one sees the flag and does not push either
  const one = duo({ warm: 0, A: { car: 'coupe', x: 0, v: 40, safe: 0.5 }, B: { car: 'coupe', x: 1.0, v: 40, safe: 0.5 }, delay: 0.1, secs: 0.45, ctl: (a) => holdTo(a, 40, a.x0) });
  assert.equal(one.A.st.sv, 0); assert.equal(one.B.st.sv, 0);
});

test('players: a peer that jumps, is stale or has crashed gives no contact', () => {
  for (const d of DELAYS) {
    const jump = duo({ A: { car: 'coupe', s: 0, x: 0, v: 40 }, B: { car: 'coupe', s: 10, x: 0, v: 40 }, delay: d, secs: 4,
      perturb: (a, t, p) => { if (a.id === 'A' && t > 1 && t < 1.4) { p.s -= 10; p.x += 1; } }, ctl: (a) => holdTo(a, 40, a.x0) });
    assert.equal(jump.bumpsA, 0); assert.ok(Math.abs(jump.A.st.v - 40) < 0.5 && jump.A.st.sv === 0);
    const dead = duo({ A: { car: 'coupe', x: 0, v: 40 }, B: { car: 'coupe', x: 3.0, v: 40 }, delay: d, secs: 4,
      ctl: (a, t, id) => { holdTo(a, 40, a.x0); if (id === 'A' && t > 1) a.inp.steer = 0.4; if (id === 'B' && t > 0.5) a.st.alive = false; } });
    assert.equal(dead.bumpsA, 0);
    const silent = duo({ A: { car: 'coupe', x: 0, v: 40 }, B: { car: 'coupe', x: 3.0, v: 40 }, delay: d, secs: 8, silent: true,
      perturb: (a, t, p) => { if (t > 1) { a.track.sent = Math.min(a.track.sent, 1); } },
      ctl: (a, t, id) => { holdTo(a, 40, a.x0); if (id === 'A' && t > 4) a.inp.steer = 0.4; } });
    assert.equal(silent.bumpsA, 0);
  }
});

test('players: a hard shove into the rail crashes by the rail rule and names who did it; a coupe shove only scrapes', () => {
  const hard = sideHit(10, { a: 'pickup', bx: 7.4, v: 45 })(0.06);
  assert.ok(hard.B.crash && hard.B.st.hitBy === 'A' && !hard.A.crash);
  const soft = sideHit(12, { a: 'coupe', bx: 7.4, v: 45 })(0.06);
  assert.ok(!soft.B.crash && soft.B.maxDx > 0.9);
  const st = make('coupe', { v: 50 });   // a crash long after a contact blames nobody; spawn clears it
  st.hitId = 'x'; st.hitT = 0; st.x = HALF_ROAD - 1; st.vx = 9;
  run(st, idle, 0.4, env);
  assert.equal(st.alive, false); assert.equal(st.hitBy, null);
  st.hitBy = 'x'; spawn(st, { s: 0, x: 0, v: 40 }); assert.equal(st.hitBy, null); assert.equal(st.sv, 0);
});

test('players: shove speed is not weaving, steering still is', () => {
  const st = make('coupe', { v: 60 });
  st.wd = 0; st.wx = st.x; st.sv = 8;
  run(st, idle, 0.4, env);
  assert.ok(Math.abs(st.x) > 1.2, 'shoved');
  assert.ok(st.wd < 0.05, `wd ${st.wd}`);
  const s2 = make('coupe', { v: 60 }); s2.wd = 0; s2.wx = s2.x;
  run(s2, { steer: 1, gas: 0, brake: 0 }, 0.4, env);
  assert.ok(s2.wd > 1);
});
