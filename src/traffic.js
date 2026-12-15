import { LANE_X, LANE_V, LANES } from './config.js';
import { hash, rand } from './hash.js';
import { CARS } from './cars/index.js';

const SLOT = 40;
// STUB-level but closed-form: one slot is 40 m of lane-relative distance u = s - v*t.
export function createTraffic(seed) {
  return {
    near(s, t, back, ahead, out = []) {
      out.length = 0;
      for (let L = 0; L < LANES; L++) {
        const v = LANE_V[L], off = v * t;
        const k0 = Math.floor((s - back - off) / SLOT) - 1, k1 = Math.floor((s + ahead - off) / SLOT) + 1;
        for (let k = k0; k <= k1; k++) {
          if (rand(seed, L, k, 1) > 0.3) continue;
          const car = hash(seed, L, k, 2) % CARS.length;
          const cs = (k + 0.2 + 0.6 * rand(seed, L, k, 3)) * SLOT + off;
          if (cs < s - back || cs > s + ahead) continue;
          out.push({
            id: L + ':' + k, lane: L, s: cs, x: LANE_X[L] + (rand(seed, L, k, 4) - 0.5) * 0.2, v,
            dir: v < 0 ? -1 : 1, car, color: hash(seed, L, k, 5) % 10,
            w: CARS[car].stats.width, l: CARS[car].length,
          });
        }
      }
      return out;
    },
  };
}
