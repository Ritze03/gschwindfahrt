import { LANE_X, LANE_V, LANES, SAFE_TIME } from './config.js';
import { hash, rand } from './hash.js';
import { MODELS, UNDER } from './trucks.js';
import { CARS } from './cars/index.js';

// Per lane (0, 1 oncoming; 2, 3, 4 our direction; speeds in config.js, at least 8 m/s apart). The lane is cut into slots; a vehicle's centre sits half
// its length plus GAP/2 inside its slot, so neighbours are at least GAP (12 m) apart bumper to bumper, whatever their length
// (a 28 m semi needs 40 m, the smallest slot has 1 m more).
// A slot is filled with probability OCC_LO + OCC_SPAN * (a hash that changes every RUN slots): dense and light stretches.
// Our three lanes are as dense as the planning test allows (superdoc/features/driving.md): trucks only in the outer two of them
// (never next to each other; a car beside a truck fits through only for the Micro), the middle one rarely. The oncoming lanes are
// thinner: a real but risky way round the traffic at about 115 m/s closing speed.
const SLOT = [41, 41, 43, 45, 47];
const OCC_LO = [0.4, 0.4, 0.6, 0.6, 0.6], OCC_SPAN = [0.3, 0.3, 0.4, 0.4, 0.4];
const TRUCK = [0.15, 0.15, 0.25, 0.03, 0.25];   // share of trucks (half of them semis) per lane
const GAP = 12, RUN = 8;
// The solo start (s = 0, t = 0, 45 m/s, the protection ends at about s = 130) is always free: our lanes hold no vehicle
// that would be between START_FREE[0] and [1] m when the protection ends (counted from where it stands at t = 0).
const START_FREE = [95, 195];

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
          const occ = OCC_LO[L] + OCC_SPAN[L] * rand(seed, L, Math.floor(k / RUN), 7);
          if (rand(seed, L, k, 1) >= occ) continue;
          const car = rand(seed, L, k, 6) < TRUCK[L] ? CARS.length + (hash(seed, L, k, 8) & 1) : hash(seed, L, k, 2) % CARS.length;
          const m = MODELS[car], len = m.length;
          const room = sl - len - GAP;
          const cs = k * sl + (GAP / 2 + len / 2) + room * rand(seed, L, k, 3) + off;
          if (cs < lo || cs > hi) continue;
          if (L >= 2 && cs - off + v * SAFE_TIME > START_FREE[0] && cs - off + v * SAFE_TIME < START_FREE[1]) continue;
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

// Where to put the player (a pure function of the traffic, like everything here).
// A player spawned at s with speed v at time t is protected for SAFE_TIME. This finds the time until the first contact
// in each of our three lanes if the player then keeps the lane at full gas, using bumper gaps (vehicle length / 2 plus
// half the player's length; for a semi only the cab counts, the trailer is open underneath). A vehicle that overlaps at the moment the protection ends counts as 0 s, a faster one from behind is found too.
const CAB_MID = (UNDER.cab[0] + UNDER.cab[1]) / 2, CAB_HALF = (UNDER.cab[1] - UNDER.cab[0]) / 2;   // a semi is solid only at its cab
const PICK_LANES = [3, 2, 4], PICK_DT = 0.02, FREE_MAX = 6, PICK_BACK = 100;
const PICK_SCALE = [0.98, 1, 1.02];   // the worst of a slightly slower, the nominal and a slightly faster run counts (slipstream, boosts)
const REENTRY_BEHIND = Array.from({ length: 19 }, (_, i) => 8 + 2 * i), REENTRY_OK = 2;   // m behind the friend (all inside the slipstream range), free seconds that are good enough

export function pickLane(traffic, s, v, t, car) {
  const top = car.stats.top, acc = car.stats.accel * 1.05, half = car.length / 2;
  const end = SAFE_TIME + FREE_MAX;
  const cars = traffic.near(s, t, PICK_BACK, Math.max(v, top) * 1.1 * end + 60, []);
  const free = [0, 0, FREE_MAX, FREE_MAX, FREE_MAX];
  for (const f of PICK_SCALE) {
    let p = s, w = v;
    for (let tau = 0; tau < end; tau += PICK_DT) {
      if (tau >= SAFE_TIME) for (let i = 0; i < cars.length; i++) {
        const c = cars[i], L = c.lane;
        if (L < 2 || free[L] < tau - SAFE_TIME) continue;
        if (Math.abs(c.s + c.v * tau + (c.under ? CAB_MID : 0) - p) < (c.under ? CAB_HALF : c.l / 2) + half) free[L] = tau - SAFE_TIME;
      }
      w += Math.max(-15, acc * (1 - (w / top) ** 7)) * PICK_DT;   // the player's gas curve (PULL and TAPER of src/player.js)
      p += w * f * PICK_DT;
    }
  }
  let lane = 3;
  for (const L of PICK_LANES) if (free[L] > free[lane]) lane = L;
  return { lane, free: free[lane] };
}

// Re-entry next to a friend (position s, speed v): the nearest spot behind them whose best lane stays free for REENTRY_OK
// seconds after the protection, else the best of all. Returns { s, lane, free }.
export function pickReentry(traffic, friendS, v, t, car) {
  let best = null;
  for (const d of REENTRY_BEHIND) {
    const r = pickLane(traffic, friendS - d, v, t, car);
    r.s = friendS - d;
    if (r.free >= REENTRY_OK) return r;
    if (!best || r.free > best.free) best = r;
  }
  return best;
}
