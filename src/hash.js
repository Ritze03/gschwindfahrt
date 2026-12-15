// Integer-only hashing, identical in every browser.
export function strSeed(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return h >>> 0;
}
function mix(h, v) {
  h ^= v | 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return h ^ (h >>> 16);
}
export function hash(seed, a, b = 0, c = 0) {
  let h = seed | 0;
  h = mix(h, a); h = mix(h ^ 0x9e3779b9, b); h = mix(h ^ 0x85ebca6b, c);
  return h >>> 0;
}
export function rand(seed, a, b = 0, c = 0) {
  return hash(seed, a, b, c) / 4294967296;
}
