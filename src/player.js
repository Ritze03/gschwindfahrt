import { SAFE_TIME, HIT_SCALE, HALF_ROAD } from './config.js';

// Tuning
const PULL = 0.8, TAPER = 3;          // accel = stats.accel * PULL * (1 - (v/top)^TAPER)
const BRAKE = 40, COAST = 1.5, DRAG = 0.0002;
const TAU = 0.1, FULL_STEER_V = 12;    // sideways response, speed where steering is complete
const WIND = 0.25, WIND_CAP = 0.3;     // bend push: curve*v^2*WIND, at most WIND_CAP * stats.steer
const CORNER_LOSS = 0.15, CORNER_FREE = 6;
const RAIL_LIMIT = 0.6, RAIL_CRASH_V = 40, RAIL_DRAG = 8, RAIL_GRACE = 0.15;
const NEAR_GAP = 0.7, RAM_SPEED = 0.85, RAM_REFILL = 2500, FLIP_REFILL = 600, AFTER_HIT_SAFE = 0.3;
const FORGET = 60;
const CRASH_RATIO = 1.2, CORNER_FULL = 0.5, SIDE_CRASH = 7;  // end hit: limit (ratio-1)*|car v|, full force at half-width overlap; side hit limit m/s
const SQUEEZE_OK = 0.5, SQUEEZE_DRAG = 25;  // missing width we scrape through, m/s^2 lost per contact
const GRAZE_MIN = 0.02, GRAZE_MAX = 0.18, GRAZE_ONCOMING = 1.3;  // speed lost: min + max*(impact/limit)
const BUMP_PUSH = 12, BUMP_REPEAT = 0.33, BUMP_FOLLOW = 0.97;  // push-out m/s, event gap s, speed behind a car
const LOAD_TAU = 0.12, LOAD_SPEED = 0.35, LOAD_TAU_CUT = 0.35, LOAD_WIND_CUT = 0.6;  // braking helps steering

const STACK_V = 30 / 3.6, STACK_MAX = 5, STACK_TIME = 5;  // close-call boost: m/s per stack, max stacks, seconds (one shared timer)
const STACK_PULL = 25, STACK_EASE = 1.5, STACK_FALL = 15;  // m/s^2 to reach the raised top, easing zone m/s, fall back after the end m/s^2

const EV = [];
const POOL = Array.from({ length: 16 }, () => ({ type: '', id: undefined, side: 0, power: 0 }));
let poolI = 0;
const clamp = (a, lo, hi) => (a < lo ? lo : a > hi ? hi : a);
function emit(type, id, side, power) {
  const e = POOL[poolI++ & 15];
  e.type = type; e.id = id; e.side = side; e.power = power;
  EV.push(e);
}
const hits = [];

// Ram / flip / crash for a hit judged too hard. Returns true when the player died.
function hitCar(st, c, side, closing, t) {
  const k = st.car.stats, p = clamp(closing / 130, 0, 1);
  if (k.ram > 0 && st.ramLeft > 0) {
    st.ramLeft--; st.gone.set(c.id, t); st.v *= RAM_SPEED; st.safe = AFTER_HIT_SAFE;
    emit('ram', c.id, side, p);
  } else if (st.car.ability === 'flip' && st.charge >= 1) {
    st.gone.set(c.id, t); st.charge = 0; st.boost = Math.min(1, st.boost + 0.5); st.safe = AFTER_HIT_SAFE;
    emit('flip', c.id, side, p);
  } else {
    st.alive = false; st.stacks = 0; st.stackT = 0;
    emit('crash', c.id, side, p);
    return true;
  }
  return false;
}

// Graze. Along the road (hold behind / carried) only for a same-direction car at a similar speed;
// otherwise push sideways out of the car and keep the speed. Returns true while touching.
function bump(st, c, side, rel, reach, dx, reachX, dt, lim, power) {
  const oS = reach - Math.abs(rel), oX = reachX - dx;
  if (oS <= 0 || oX <= 0) return false;
  const closing = st.v - c.v;
  if (st.bumpT <= 0) { st.bumpT = BUMP_REPEAT; emit('bump', c.id, side, clamp(power, 0.05, 1)); }
  const along = c.dir !== -1 && (Math.abs(closing) <= (CRASH_RATIO - 1) * Math.abs(c.v) || (closing < 0 && rel < 0));  // or rear-ended while slower
  if (oX < oS || !along) {
    const vin = st.vx * side;
    const m = Math.min(oX, (BUMP_PUSH + Math.max(0, vin)) * dt);
    st.x = clamp(st.x - side * m, -lim, lim);
    if (vin > 0) st.vx -= vin * 1.2;
    return true;
  }
  const m = Math.min(oS, (BUMP_PUSH + Math.abs(closing)) * dt);
  if (rel >= 0) { st.s -= m; st.dist -= m; st.v = Math.min(st.v, c.v * BUMP_FOLLOW); }
  else { st.s += m; st.dist += m; st.v = Math.max(st.v, c.v); }
  return true;
}

export function createPlayer(carDef) {
  const st = { s: 0, x: 0, v: 0, vx: 0, steer: 0, alive: true, safe: 0, dist: 0, ramLeft: 0,
    charge: 1, boost: 0, stacks: 0, stackT: 0, gone: new Map(), car: carDef,
    seen: new Map(), ramDist: 0, railT: 0, scrapeT: 0, purgeT: 0, load: 0, bumpT: 0 };
  st.ramLeft = carDef.stats.ram;
  return st;
}

export function spawn(st, { s, x, v }) {
  Object.assign(st, { s, x, v, vx: 0, steer: 0, alive: true, safe: SAFE_TIME, dist: 0,
    ramLeft: st.car.stats.ram, charge: 1, boost: 0, stacks: 0, stackT: 0, ramDist: 0, railT: 0, scrapeT: 0, purgeT: 0, load: 0, bumpT: 0 });
  st.gone.clear();
  st.seen.clear();
}

// The returned array and its event objects are reused: consume events immediately.
export function step(st, input, dt, { road, traffic, t }) {
  EV.length = 0;
  const k = st.car.stats;
  const sPrev = st.s, xPrev = st.x, distPrev = st.dist;

  if (!st.alive) {
    st.v = Math.max(0, st.v - 25 * dt);
    st.vx *= Math.max(0, 1 - 4 * dt);
    st.steer *= Math.max(0, 1 - 6 * dt);
    st.s += st.v * dt;
    st.x += st.vx * dt;
    const lim = HALF_ROAD - k.width / 2;
    if (Math.abs(st.x) > lim) { st.x = Math.sign(st.x) * lim; st.vx = 0; }
    return EV;
  }

  const r = road.at(st.s);
  const grip = road.grip ? road.grip(st.s) : 1;
  const gas = clamp(input.gas, 0, 1), brake = clamp(input.brake, 0, 1);

  // Speed
  st.boost = Math.max(0, st.boost - dt / 3);
  if (st.stackT > 0 && (st.stackT -= dt) <= 0) { st.stackT = 0; st.stacks = 0; }
  const top0 = k.top * (1 + 0.08 * st.boost);
  const top = top0 + STACK_V * st.stacks;
  const ratio = st.v / top;
  let a = k.accel * (1 + 0.3 * st.boost) * PULL * (1 - ratio ** TAPER);
  if (a < -8) a = -8;
  if (st.stacks > 0 && gas > 0 && brake === 0 && st.v < top) a = Math.max(a, STACK_PULL * gas * Math.min(1, (top - st.v) / STACK_EASE));
  else if (st.v > top) a = Math.min(a, -STACK_FALL * Math.min(1, (st.v - top) / STACK_EASE));
  a = a * gas - (1 - gas) * (COAST + DRAG * st.v * st.v) - BRAKE * brake;
  // bend speed loss
  const vc = Math.min(st.v, top0), lat = Math.abs(r.curve) * vc * vc;  // boost speed does not add bend loss
  if (k.grip <= 1 && lat > CORNER_FREE) a -= CORNER_LOSS * (lat - CORNER_FREE);
  st.v = Math.max(0, st.v + a * dt);

  // Steering
  st.load += (brake - st.load) * (dt / (LOAD_TAU + dt));
  const le = st.load * clamp(grip, 0, 1);       // braking benefit, fades with low grip
  const lk = 1 + LOAD_SPEED * le;
  const sf = Math.min(1, st.v / FULL_STEER_V);
  const cap = WIND_CAP * k.steer;
  // curve > 0 is a left bend, so the push is to the right (+x)
  const push = clamp(r.curve * st.v * st.v * WIND, -cap, cap) * (k.grip > 1 ? 0.5 : 1) * (1 - LOAD_WIND_CUT * le);
  const target = (clamp(input.steer, -1, 1) * k.steer * lk + push) * sf;
  const tau = TAU * (1 - LOAD_TAU_CUT * le) / clamp(grip, 0.25, 1);
  st.vx += (target - st.vx) * (dt / (tau + dt));
  st.steer += (clamp(input.steer, -1, 1) - st.steer) * Math.min(1, dt / 0.06);
  st.x += st.vx * dt;
  const ds = st.v * dt;
  st.s += ds; st.dist += ds;

  // Timers and abilities
  if (st.safe > 0) st.safe = Math.max(0, st.safe - dt);
  st.railT = Math.max(0, st.railT - dt);
  st.scrapeT = Math.max(0, st.scrapeT - dt);
  st.bumpT = Math.max(0, st.bumpT - dt);
  st.charge = Math.min(1, st.charge + ds / FLIP_REFILL);
  if (st.ramLeft < k.ram) {
    st.ramDist += ds;
    if (st.ramDist >= RAM_REFILL) { st.ramLeft++; st.ramDist = 0; }
  } else st.ramDist = 0;

  // Guard rails
  const lim = HALF_ROAD - k.width / 2;
  if (Math.abs(st.x) > lim - 0.01) {
    const side = st.x > 0 ? 1 : -1;
    const vin = st.vx * side;
    const first = st.railT <= 0;
    st.railT = RAIL_GRACE;
    st.x = side * lim;
    if (vin > 0) st.vx = 0;
    if (k.rail >= 1) {
      st.boost = Math.min(1, st.boost + 0.15 * dt);
      if (st.scrapeT <= 0) { st.scrapeT = 0.1; emit('scrape', undefined, side, clamp(st.v / 100, 0, 1)); }
    } else if (first && vin > RAIL_LIMIT * k.steer * lk && st.v > RAIL_CRASH_V) {
      st.alive = false; st.stacks = 0; st.stackT = 0;
      emit('crash', undefined, side, clamp(st.v / 100, 0, 1));
      return EV;
    } else {
      st.v = Math.max(0, st.v - RAIL_DRAG * dt);
      if (st.scrapeT <= 0) { st.scrapeT = 0.1; emit('scrape', undefined, side, clamp(vin / (RAIL_LIMIT * k.steer * lk), 0, 1)); }
    }
  }

  // Traffic
  if (traffic) {
    hits.length = 0;
    const list = traffic.near(st.s, t, 10, 14, hits);
    const pl = st.car.length / 2 * HIT_SCALE, pw = k.width / 2 * HIT_SCALE;
    let touched = 0, lo = -Infinity, hi = Infinity, sc = null, scSide = 1;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (st.gone.has(c.id)) continue;
      const s0 = c.s - sPrev, s1 = c.s + c.v * dt - st.s;
      const dx = Math.abs(c.x - st.x);
      const reach = pl + c.l / 2 * HIT_SCALE, wsum = pw + c.w / 2 * HIT_SCALE;
      if (st.safe <= 0 && dx < wsum && Math.min(s0, s1) < reach && Math.max(s0, s1) > -reach) {
        const side = c.x >= st.x ? 1 : -1;
        const closing = st.v - c.v;
        const dx0 = Math.abs(c.x - xPrev);
        const onS = Math.abs(s0) < reach, onX = dx0 < wsum;
        let crash = false, power = 0.05;
        if (!(onS && onX)) {        // fresh contact: which axis was entered last decides
          let sideHit = onS;
          if (!onS && !onX) {
            const fS = (Math.abs(s0) - reach) / Math.max(Math.abs(s0 - s1), 1e-6);
            const fX = (dx0 - wsum) / Math.max(dx0 - dx, 1e-6);
            sideHit = fX > fS;
          }
          let impact, limit;
          if (sideHit) { impact = Math.max(0, st.vx * side); limit = SIDE_CRASH; }
          else {
            const q = Math.min(1, (wsum - dx) / (Math.min(k.width, c.w) * HIT_SCALE) / CORNER_FULL);
            impact = Math.max(0, closing) * q * q; limit = (CRASH_RATIO - 1) * Math.abs(c.v);
          }
          crash = impact > limit;
          power = impact / limit;
          if (!crash) st.v *= 1 - (GRAZE_MIN + GRAZE_MAX * clamp(power, 0, 1)) * (c.dir === -1 ? GRAZE_ONCOMING : 1);
        }
        if (!crash) {
          if (bump(st, c, side, s1, reach, dx, wsum, dt, lim, power)) {
            touched++;
            if (side > 0) hi = Math.min(hi, c.x - wsum); else lo = Math.max(lo, c.x + wsum);
            if (!sc || c.v < sc.v) { sc = c; scSide = side; }
          }
          st.dist = Math.max(distPrev, st.dist);
          st.seen.set(c.id, t);
          continue;
        }
        if (hitCar(st, c, side, closing, t)) return EV;
        continue;
      }
      // near miss: centres cross, sides almost touching but the hit boxes do not overlap
      if (s0 * s1 <= 0 && dx >= wsum && !st.seen.has(c.id)) {
        const gap = dx - (c.w + k.width) / 2;
        if (gap < NEAR_GAP) {
          st.seen.set(c.id, t);
          st.stacks = Math.min(STACK_MAX, st.stacks + 1); st.stackT = STACK_TIME;
          emit('near', c.id, c.x >= st.x ? 1 : -1, clamp(1 - Math.max(gap, 0) / NEAR_GAP, 0, 1));
        }
      }
    }
    // Squeezed between cars (or a car and the rail): scrape through if little width is missing,
    // else judge it as an end hit on the slowest car touched.
    if (touched > 0) {
      const gap = Math.max(lo, -lim) - Math.min(hi, lim);
      if (gap > 0) {
        if (gap <= SQUEEZE_OK) st.v = Math.max(0, st.v - SQUEEZE_DRAG * touched * dt);
        else if (st.v - sc.v > (CRASH_RATIO - 1) * Math.abs(sc.v)) { if (hitCar(st, sc, scSide, st.v - sc.v, t)) return EV; }
        else if (sc.v > 0) st.v = Math.min(st.v, sc.v * BUMP_FOLLOW);
      }
    }
  }

  // Forget old ids
  st.purgeT += dt;
  if (st.purgeT >= 1) {
    st.purgeT = 0;
    for (const m of [st.gone, st.seen]) for (const [id, at] of m) if (t - at > FORGET) m.delete(id);
  }
  return EV;
}
