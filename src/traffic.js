import { LANE_X, LANE_V, LANES } from './config.js';
import { hash, rand } from './hash.js';
import { CARS } from './cars/index.js';

// Slot length per lane (m). A car centre sits MARGIN..SLOT-MARGIN inside its slot, so two
// neighbours are at least 2*MARGIN apart: 18 m minus the longest car (5.2) leaves 12.8 m bumper to bumper.
const SLOT = [64, 72, 80, 86, 90];
const MARGIN = 9, RUN = 8;

export function createTraffic(seed) {
  seed = seed | 0;
  const pool = [];
  return {
    near(s, t, back, ahead, out = []) {
      out.length = 0;
      let n = 0;
      for (let L = 0; L < LANES; L++) {
        const v = LANE_V[L], off = v * t, sl = SLOT[L];
        const lo = s - back, hi = s + ahead;
        const k0 = Math.floor((lo - off) / sl) - 1, k1 = Math.floor((hi - off) / sl) + 1;
        for (let k = k0; k <= k1; k++) {
          // occupancy 50-85%, changes every RUN slots: dense and light stretches
          const occ = 0.5 + 0.35 * rand(seed, L, Math.floor(k / RUN), 7);
          if (rand(seed, L, k, 1) >= occ) continue;
          const cs = (k + (MARGIN + (sl - 2 * MARGIN) * rand(seed, L, k, 3)) / sl) * sl + off;
          if (cs < lo || cs > hi) continue;
          const car = hash(seed, L, k, 2) % CARS.length;
          const c = pool[n] || (pool[n] = { id: '', lane: 0, s: 0, x: 0, v: 0, dir: 1, car: 0, color: 0, w: 0, l: 0 });
          n++;
          c.id = L + ':' + k; c.lane = L; c.s = cs;
          c.x = LANE_X[L] + (rand(seed, L, k, 4) - 0.5) * 0.2;
          c.v = v; c.dir = v < 0 ? -1 : 1; c.car = car; c.color = hash(seed, L, k, 5) % 10;
          c.w = CARS[car].stats.width; c.l = CARS[car].length;
          out.push(c);
        }
      }
      return out;
    },
  };
}
