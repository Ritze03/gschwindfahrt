import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CARS } from '../src/cars/index.js';
import kit from '../src/kit.js';

const ORDER = ['coupe', 'muscle', 'supercar', 'roadster', 'micro', 'pickup', 'van', 'rally', 'wagon', 'wedge'];
test('ten cars in fixed order', () => {
  assert.deepEqual(CARS.map((c) => c.id), ORDER);
});
test('stats within 15% of the coupe', () => {
  const c = CARS[0].stats;
  for (const car of CARS) for (const k of ['top', 'accel', 'steer', 'width']) {
    const r = car.stats[k] / c[k];
    assert.ok(r > 0.85 && r < 1.15 + 1e-9, `${car.id}.${k} ratio ${r}`);
  }
});
test('parts are valid and sized', () => {
  for (const car of CARS) {
    assert.ok(car.name && car.blurb && ['none', 'ram', 'rail', 'flip', 'grip'].includes(car.ability), car.id);
    const { paint, details } = car.parts(kit);
    for (const g of [paint, details]) for (const a of ['position', 'normal', 'color']) assert.ok(g.attributes[a], `${car.id} ${a}`);
    const box = new THREE.Box3().union(new THREE.Box3().setFromBufferAttribute(paint.attributes.position))
      .union(new THREE.Box3().setFromBufferAttribute(details.attributes.position));
    const size = box.getSize(new THREE.Vector3());
    assert.ok(Math.abs(size.x - car.stats.width) <= 0.15, `${car.id} width ${size.x}`);
    assert.ok(Math.abs(size.z - car.length) <= 0.2, `${car.id} length ${size.z}`);
  }
});
