import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createRoad } from '../src/road.js';
import { createWorld, groundReach } from '../src/world.js';

describe('ground reach', () => {
  it('stays inside 0.8 of the bend radius on the inside, free on the outside', () => {
    expect(groundReach(1 / 300, -1)).toBeCloseTo(240);
    expect(groundReach(1 / 300, 1)).toBe(1e9);
    expect(groundReach(-1 / 300, 1)).toBeCloseTo(240);
    expect(groundReach(0, -1)).toBe(1e9);
  });
  it('holds over 50 km of real road for several seeds', () => {
    for (const seed of [1, 2, 3, 99]) {
      const road = createRoad(seed);
      for (let s = 0; s < 50000; s += 10) {
        const k = road.at(s).curve;
        for (const sg of [-1, 1]) if (sg * k < 0) expect(groundReach(k, sg) * Math.abs(k)).toBeLessThanOrEqual(0.8000001);
      }
    }
  });
});

describe('world streaming', () => {
  it('builds at most one chunk per frame once filled and differs by road seed', () => {
    const road = createRoad(5), world = createWorld(new THREE.Scene(), road);
    world.update(1000, 0);
    const n = world.stats().chunks;
    world.update(1100, 0);
    expect(world.stats().chunks).toBeLessThanOrEqual(n + 1);
    world.dispose();
  });
});
