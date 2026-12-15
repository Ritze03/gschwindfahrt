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
  assert.ok(st.boost > 0.1, st.boost);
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
  st.alive = false; st.ramLeft = 0; st.charge = 0; st.boost = 1; st.dist = 9; st.gone.set('z', 1);
  spawn(st, { s: 500, x: 4.4, v: 30 });
  assert.deepEqual([st.s, st.x, st.v, st.vx, st.alive, st.safe, st.dist, st.ramLeft, st.charge, st.boost, st.gone.size],
    [500, 4.4, 30, 0, true, 2, 0, 3, 1, 0, 0]);
});

test('events array is reused', () => {
  const st = make('coupe', { v: 30 });
  const a = step(st, gasIn, STEP, { ...env, t: 0 });
  const b = step(st, gasIn, STEP, { ...env, t: 0 });
  assert.equal(a, b);
});
