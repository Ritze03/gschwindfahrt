import test from 'node:test';
import assert from 'node:assert/strict';
import { strSeed, hash, rand } from '../src/hash.js';

test('fixed values', () => {
  assert.equal(strSeed('abc'), EXP.strSeed);
  assert.equal(hash(1, 2, 3, 4), EXP.h1);
  assert.equal(hash(1, -2, 3, -4), EXP.h2);
});
test('rand in [0,1) with spread', () => {
  const bins = new Array(10).fill(0);
  for (let i = -500; i < 4500; i++) {
    const r = rand(7, i, 3);
    assert.ok(r >= 0 && r < 1);
    bins[Math.floor(r * 10)]++;
  }
  for (const b of bins) assert.ok(b > 400 && b < 600, String(bins));
});
test('deterministic and distinct', () => {
  assert.equal(hash(5, 1), hash(5, 1));
  assert.notEqual(hash(5, 1, 2), hash(5, 2, 1));
  assert.notEqual(strSeed('a'), strSeed('b'));
});
const EXP = { strSeed: 359732784, h1: 3980991937, h2: 2689753671 };
