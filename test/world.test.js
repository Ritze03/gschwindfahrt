import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRoad } from '../src/road.js';
import { createWorld, groundReach } from '../src/world.js';

test('ground reach: inside of a bend stays within 0.8 of the radius, outside is free', () => {
  assert.ok(Math.abs(groundReach(1 / 300, -1) - 240) < 1e-6);
  assert.equal(groundReach(1 / 300, 1), 1e9);
  assert.ok(Math.abs(groundReach(-1 / 300, 1) - 240) < 1e-6);
  assert.equal(groundReach(0, -1), 1e9);
});

test('ground reach holds over 50 km of real road', () => {
  for (const seed of [1, 2, 3, 99]) {
    const road = createRoad(seed);
    for (let s = 0; s < 50000; s += 10) {
      const k = road.at(s).curve;
      for (const sg of [-1, 1]) if (sg * k < 0) assert.ok(groundReach(k, sg) * Math.abs(k) <= 0.8000001);
    }
  }
});

test('world builds one chunk per frame once filled', () => {
  const world = createWorld(new THREE.Scene(), createRoad(5));
  world.update(1000, 0);
  const n = world.stats().chunks;
  world.update(1100, 0);
  assert.ok(world.stats().chunks <= n + 1);
  world.dispose();
});
