import { LANE_X, LANE_V, LANES } from './config.js';
import { hash, rand } from './hash.js';
import { MODELS } from './trucks.js';
import { CARS } from './cars/index.js';

// Slot length per lane (m). A vehicle's centre sits half its length plus GAP/2 inside its slot, so two neighbours
// are at least GAP (12 m) apart bumper to bumper, whatever their length (a 28 m semi needs a slot of 40 m, the smallest slot has 1 m more).
// With the occupancy below the mean spacing is about 62 m per lane.
const SLOT = [41, 43, 45, 47, 49];
const GAP = 12, RUN = 8, TRUCK = 0.2;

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
          // occupancy 50-95%, changes every RUN slots: dense and light stretches
          const occ = 0.5 + 0.45 * rand(seed, L, Math.floor(k / RUN), 7);
          if (rand(seed, L, k, 1) >= occ) continue;
          // 20% trucks, half of them semis; the rest of the cars evenly
          const car = rand(seed, L, k, 6) < TRUCK ? CARS.length + (hash(seed, L, k, 8) & 1) : hash(seed, L, k, 2) % CARS.length;
          const m = MODELS[car], len = m.length;
          const room = sl - len - GAP;
          const cs = k * sl + (GAP / 2 + len / 2) + room * rand(seed, L, k, 3) + off;
          if (cs < lo || cs > hi) continue;
          const c = pool[n] || (pool[n] = { id: '', lane: 0, s: 0, x: 0, v: 0, dir: 1, car: 0, color: 0, w: 0, l: 0, large: false, under: false });
          n++;
          c.id = L + ':' + k; c.lane = L; c.s = cs;
          c.x = LANE_X[L];
          c.v = v; c.dir = v < 0 ? -1 : 1; c.car = car; c.color = hash(seed, L, k, 5) % 10;
          c.w = m.stats.width; c.l = len;
          c.large = c.w > 2.4; c.under = !!m.under;
          out.push(c);
        }
      }
      return out;
    },
  };
}
