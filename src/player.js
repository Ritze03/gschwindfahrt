import { SAFE_TIME, HIT_SCALE, HALF_ROAD } from './config.js';

// Tuning
const PULL = 0.8, TAPER = 3;          // accel = stats.accel * PULL * (1 - (v/top)^TAPER)
const BRAKE = 40, COAST = 1.5, DRAG = 0.0002;
const TAU = 0.1, FULL_STEER_V = 12;    // sideways response, speed where steering is complete
const WIND = 0.25, WIND_CAP = 0.3;     // bend push: curve*v^2*WIND, at most WIND_CAP * stats.steer
const CORNER_LOSS = 0.15, CORNER_FREE = 6;
const RAIL_LIMIT = 0.6, RAIL_CRASH_V = 40, RAIL_DRAG = 8, RAIL_GRACE = 0.15;
const NEAR_GAP = 0.7, RAM_SPEED = 0.85, RAM_REFILL = 2500, FLIP_REFILL = 1500, AFTER_HIT_SAFE = 0.3;
const FORGET = 60;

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

export function createPlayer(carDef) {
  const st = { s: 0, x: 0, v: 0, vx: 0, steer: 0, alive: true, safe: 0, dist: 0, ramLeft: 0,
    charge: 1, boost: 0, gone: new Map(), car: carDef,
    seen: new Map(), ramDist: 0, railT: 0, scrapeT: 0, purgeT: 0 };
  st.ramLeft = carDef.stats.ram;
  return st;
}

export function spawn(st, { s, x, v }) {
  Object.assign(st, { s, x, v, vx: 0, steer: 0, alive: true, safe: SAFE_TIME, dist: 0,
    ramLeft: st.car.stats.ram, charge: 1, boost: 0, ramDist: 0, railT: 0, scrapeT: 0, purgeT: 0 });
  st.gone.clear();
  st.seen.clear();
}

// The returned array and its event objects are reused: consume events immediately.
export function step(st, input, dt, { road, traffic, t }) {
  EV.length = 0;
  const k = st.car.stats;
  const sPrev = st.s;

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
  const top = k.top * (1 + 0.08 * st.boost);
  const ratio = st.v / top;
  let a = k.accel * (1 + 0.3 * st.boost) * PULL * (1 - ratio ** TAPER);
  if (a < -8) a = -8;
  a = a * gas - (1 - gas) * (COAST + DRAG * st.v * st.v) - BRAKE * brake;
  // bend speed loss
  const lat = Math.abs(r.curve) * st.v * st.v;
  if (k.grip <= 1 && lat > CORNER_FREE) a -= CORNER_LOSS * (lat - CORNER_FREE);
  st.v = Math.max(0, st.v + a * dt);

  // Steering
  const sf = Math.min(1, st.v / FULL_STEER_V);
  const cap = WIND_CAP * k.steer;
  // curve > 0 is a left bend, so the push is to the right (+x)
  const push = clamp(r.curve * st.v * st.v * WIND, -cap, cap) * (k.grip > 1 ? 0.5 : 1);
  const target = (clamp(input.steer, -1, 1) * k.steer + push) * sf;
  const tau = TAU / clamp(grip, 0.25, 1);
  st.vx += (target - st.vx) * (dt / (tau + dt));
  st.steer += (clamp(input.steer, -1, 1) - st.steer) * Math.min(1, dt / 0.06);
  st.x += st.vx * dt;
  const ds = st.v * dt;
  st.s += ds; st.dist += ds;

  // Timers and abilities
  if (st.safe > 0) st.safe = Math.max(0, st.safe - dt);
  st.railT = Math.max(0, st.railT - dt);
  st.scrapeT = Math.max(0, st.scrapeT - dt);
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
    } else if (first && vin > RAIL_LIMIT * k.steer && st.v > RAIL_CRASH_V) {
      st.alive = false;
      emit('crash', undefined, side, clamp(st.v / 100, 0, 1));
      return EV;
    } else {
      st.v = Math.max(0, st.v - RAIL_DRAG * dt);
      if (st.scrapeT <= 0) { st.scrapeT = 0.1; emit('scrape', undefined, side, clamp(vin / (RAIL_LIMIT * k.steer), 0, 1)); }
    }
  }

  // Traffic
  if (traffic) {
    hits.length = 0;
    const list = traffic.near(st.s, t, 10, 14, hits);
    const pl = st.car.length / 2 * HIT_SCALE, pw = k.width / 2 * HIT_SCALE;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (st.gone.has(c.id)) continue;
      const s0 = c.s - sPrev, s1 = c.s + c.v * dt - st.s;
      const dx = Math.abs(c.x - st.x);
      const reach = pl + c.l / 2 * HIT_SCALE;
      if (st.safe <= 0 && dx < pw + c.w / 2 * HIT_SCALE && Math.min(s0, s1) < reach && Math.max(s0, s1) > -reach) {
        const side = c.x >= st.x ? 1 : -1;
        const closing = st.v - c.v;
        if (k.ram > 0 && st.ramLeft > 0) {
          st.ramLeft--; st.gone.set(c.id, t); st.v *= RAM_SPEED; st.safe = AFTER_HIT_SAFE;
          emit('ram', c.id, side, clamp(closing / 130, 0, 1));
        } else if (st.car.ability === 'flip' && st.charge >= 1 && c.dir === 1) {
          st.gone.set(c.id, t); st.charge = 0; st.boost = Math.min(1, st.boost + 0.5); st.safe = AFTER_HIT_SAFE;
          emit('flip', c.id, side, clamp(closing / 130, 0, 1));
        } else {
          st.alive = false;
          emit('crash', c.id, side, clamp(closing / 130, 0, 1));
          return EV;
        }
        continue;
      }
      // near miss: centres cross, sides almost touching
      if (s0 * s1 <= 0 && !st.seen.has(c.id)) {
        const gap = dx - (c.w + k.width) / 2;
        if (gap < NEAR_GAP) {
          st.seen.set(c.id, t);
          st.boost = Math.min(1, st.boost + 0.25);
          emit('near', c.id, c.x >= st.x ? 1 : -1, clamp(1 - Math.max(gap, 0) / NEAR_GAP, 0, 1));
        }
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
