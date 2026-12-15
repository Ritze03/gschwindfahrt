import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoad } from '../src/road.js';

test('same seed equal, different seeds differ', () => {
  const a = createRoad(5), b = createRoad(5), c = createRoad(6);
  assert.deepEqual(a.at(3000), b.at(3000));
  assert.notDeepEqual(a.at(3000), c.at(3000));
});
test('first 300 m straight and flat', () => {
  const r = createRoad(1);
  for (let s = 0; s <= 300; s += 10) { const p = r.at(s); assert.equal(p.px, 0); assert.equal(p.py, 0); assert.equal(p.heading, 0); }
});
test('continuity and heading bound over 20 km, many seeds', () => {
  for (const seed of [1, 2, 3, 99, 12345]) {
    const r = createRoad(seed);
    let prev = r.at(-500), maxH = 0, maxSlope = 0, minR = Infinity;
    for (let s = -499; s <= 20000; s++) {
      const p = r.at(s);
      assert.ok(Math.hypot(p.px - prev.px, p.pz - prev.pz) < 1.01, `step at ${s}`);
      assert.ok(Math.abs(p.heading - prev.heading) < 0.01, `heading jump at ${s}`);
      assert.ok(Math.abs(p.curve - prev.curve) < 0.001, `curve jump at ${s}`);
      maxH = Math.max(maxH, Math.abs(p.heading)); maxSlope = Math.max(maxSlope, Math.abs(Math.tan(p.pitch)));
      if (p.curve) minR = Math.min(minR, 1 / Math.abs(p.curve));
      prev = p;
    }
    assert.ok(maxH <= 1.05, `seed ${seed} heading ${maxH}`);
    assert.ok(maxSlope <= 0.065, `slope ${maxSlope}`);
    assert.ok(minR >= 250, `radius ${minR}`);
  }
});
test('biome and grip ranges, never same twice', () => {
  const r = createRoad(8), seen = new Set();
  let last = null, changes = 0;
  for (let s = -500; s < 60000; s += 10) {
    const b = r.biome(s), g = r.grip(s);
    seen.add(b.id);
    assert.ok(b.mix >= 0 && b.mix <= 1 && g >= 0.75 - 1e-9 && g <= 1);
    if (b.mix === 0) assert.equal(b.next, b.id); else assert.notEqual(b.next, b.id);
    if (b.mix === 0) { if (last && last !== b.id) changes++; last = b.id; }
  }
  assert.equal(seen.size, 4);
  assert.ok(changes > 15);
});
test('snow gives grip 0.75', () => {
  const r = createRoad(8);
  let min = 1;
  for (let s = 0; s < 60000; s += 10) min = Math.min(min, r.grip(s));
  assert.ok(Math.abs(min - 0.75) < 1e-9);
});
test('far and negative s, toWorld, speed', () => {
  const r = createRoad(3);
  let t0 = performance.now();
  const p = r.at(1e6);
  assert.ok(Number.isFinite(p.px + p.py + p.pz));
  assert.ok(performance.now() - t0 < 2000, 'jump to 1e6 too slow');
  t0 = performance.now();
  assert.ok(Number.isFinite(createRoad(4).at(100000).px));
  assert.ok(performance.now() - t0 < 2000, 'jump to 100 km too slow');
  assert.ok(Number.isFinite(r.at(-500).px) && Number.isFinite(r.at(-9999).px));
  const w = r.toWorld(0, 4.4);
  assert.ok(Math.abs(w.x - 4.4) < 1e-9);
  t0 = performance.now();
  for (let i = 0; i < 1e6; i++) r.at(5000 + (i % 3000) * 0.37);
  assert.ok(performance.now() - t0 < 2000, 'at() too slow');
});
