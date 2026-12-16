import { SAFE_TIME, HIT_SCALE, HALF_ROAD } from './config.js';
import { UNDER } from './trucks.js';
import { CARS } from './cars/index.js';

// Tuning
const PULL = 1.05, TAPER = 7;         // accel = stats.accel * PULL * (1 - (v/top)^TAPER)
const BRAKE = 55, COAST = 1.5, DRAG = 0.0002;
const TAU = 0.1, FULL_STEER_V = 12;    // sideways response, speed where steering is complete
const WIND = 0.25, WIND_CAP = 0.3;     // bend push: curve*v^2*WIND, at most WIND_CAP * stats.steer
const CORNER_LOSS = 0.15, CORNER_FREE = 6;
const RAIL_LIMIT = 0.6, RAIL_CRASH_V = 40, RAIL_DRAG = 8, RAIL_GRACE = 0.15;
const NEAR_GAP = 0.7, RAM_SPEED = 0.85, RAM_REFILL = 2500, FLIP_REFILL = 600, AFTER_HIT_SAFE = 0.3;
const FORGET = 60;
const CRASH_RATIO = 1.2, CORNER_FULL = 0.5, SIDE_CRASH = 7;  // end hit: limit (ratio-1)*|car v|, full force at half-width overlap; side hit limit m/s
const SQUEEZE_OK = 0.5, SQUEEZE_BIG = 0.005, SQUEEZE_DRAG = 25;  // missing width we scrape through (a few mm of rounding next to a large vehicle), m/s^2 lost per contact
const GRAZE_MIN = 0.02, GRAZE_MAX = 0.18, GRAZE_ONCOMING = 1.3;  // speed lost: min + max*(impact/limit)
const BUMP_PUSH = 12, BUMP_REPEAT = 0.33, BUMP_FOLLOW = 0.97;  // push-out m/s, event gap s, speed behind a car
const LOAD_TAU = 0.12, LOAD_SPEED = 0.35, LOAD_TAU_CUT = 0.35, LOAD_WIND_CUT = 0.6;  // braking helps steering

const STACK_V = 15 / 3.6, STACK_MAX = 5, STACK_TIME = 5;  // close-call boost: m/s per stack, max stacks, seconds (one shared timer)
const NEAR_SPEED = 0.95, WEAVE = 1.5;  // a close call counts at this share of top speed, after this much sideways travel since the last counted one
const STACK_PULL = 25, STACK_EASE = 1.5, STACK_FALL = 15;  // m/s^2 to reach the raised top, easing zone m/s, fall back after the end m/s^2

// Semi trailer, u = metres from the truck's centre towards its front (src/trucks.js:UNDER): only the cab is solid.
// REAR is the trailer's rear end; being under it starts UNDER_IN metres in (a clipped rear corner earns nothing).
const CAB_MID = (UNDER.cab[0] + UNDER.cab[1]) / 2, CAB_LEN = UNDER.cab[1] - UNDER.cab[0];
const REAR = -UNDER.cab[1], UNDER_IN = 4;
const DRAFT_NEAR = 4, DRAFT_FULL = 20, DRAFT_FAR = 45, DRAFT_SIDE = 1.6, DRAFT_MIN_V = 20, DRAFT_UP = 2, DRAFT_DOWN = 1;  // slipstream window m, rise and fall per s
const DRAFT_TOP = 0.1, DRAFT_PULL = 0.3, DRAFT_DRAG = 0.5;  // full draft: top speed, acceleration, less coasting drag

// Contact with other players. Each browser changes only its own car; the other one does the same from its side.
const MASS = { micro: 0.6, pickup: 1.4, van: 1.5 };  // everything else 1
const P_BOUNCE = 0.5, SHOVE_TAU = 0.5, SHOVE_MAX = 11, SHOVE_MIN_U = 1;  // side: bounce, decay s of the shove speed, m/s cap per contact, closing m/s needed
const P_GAP = 0.3, P_SEP = 3, P_RUB = 3, RAM_SHOVE = 1.5;  // s between impulses of one pair, soft push-apart m/s, side friction m/s^2, ram cars shove this much harder
const REAR_K = 1.1, REAR_MAX = 30, REAR_MIN = 0.5;  // from behind: share of the speed difference, m/s cap, closing m/s needed
const KICK_FROM = 15, KICK_K = 0.3, KICK_MAX = 8, WEDGE_FROM = 12, WEDGE_FWD = 1.3, WEDGE_KICK = 2;  // sideways kick above this difference, per m/s, cap; wedge strikes from behind
const BUMP_MIN = 0.1, BUMP_HARD = 0.3, BUMP_QUIET = 1;  // impulse (share of SHOVE_MAX) from which a bump event fires: rubbing stays quiet
const VX_MEM = 0.4, LAG = 0.06, LAG_MAX = 0.7;  // s how long the peer's extreme sideways speed is remembered; widening of the box per m/s of closing, cap m
const JUMP_S = 2.5, JUMP_X = 1.2, HIT_MEMORY = 3, PAIR_FORGET = 10;  // peer position jump that cancels a contact (m), seconds a hit stays the cause of a crash

const EV = [];
const POOL = Array.from({ length: 16 }, () => ({ type: '', id: undefined, side: 0, power: 0, count: false, peer: false }));
let poolI = 0;
const clamp = (a, lo, hi) => (a < lo ? lo : a > hi ? hi : a);
function emit(type, id, side, power, count = false, peer = false) {
  const e = POOL[poolI++ & 15];
  e.type = type; e.id = id; e.side = side; e.power = power; e.count = count; e.peer = peer;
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
    st.alive = false; st.stacks = 0; st.stackT = 0; st.hitBy = st.hitT > 0 ? st.hitId : null;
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

// A close call: counts as a boost stage at full speed after enough weaving, always emits 'near'.
function nearCall(st, c, dx, t, top0) {
  const gap = dx - (c.w + st.car.stats.width) / 2;
  st.seen.set(c.id, t);
  const count = st.v >= NEAR_SPEED * top0 && st.wd >= WEAVE;
  if (count) { st.stacks = Math.min(STACK_MAX, st.stacks + 1); st.stackT = STACK_TIME; st.wx = st.x; st.wd = 0; }
  emit('near', c.id, c.x >= st.x ? 1 : -1, clamp(1 - Math.max(gap, 0) / NEAR_GAP, 0, 1), count);
}

// A steady push (small impulses again and again) stays quiet: one event per second unless it is a hard hit.
function bumpEv(pc, t, id, side, power) {
  if (power < BUMP_HARD && t - pc.evT < BUMP_QUIET) return;
  pc.evT = t; emit('bump', id, side, clamp(power, 0.1, 1), false, true);
}
function keep(pc, touch, dS, dX) { pc.has = true; pc.touch = touch; pc.rs = dS; pc.rx = dX; }

// Contact with the other players (see driving.md). Reads only `peers`, changes only `st`.
function contacts(st, peers, dt, t, lim) {
  const k = st.car.stats, pl = st.car.length / 2 * HIT_SCALE, pw = k.width / 2 * HIT_SCALE;
  const mA = MASS[st.car.id] ?? 1;
  for (let i = 0; i < peers.length; i++) {
    const p = peers[i], q = CARS[p.car] ?? CARS[0];
    let pc = st.pc.get(p.id);
    if (!pc) st.pc.set(p.id, pc = { at: t, has: false, ps: 0, px: 0, pt: 0, rs: 0, rx: 0, vlo: 0, vhi: 0, loT: 0, hiT: 0, evT: -9, sep: false, touch: false, side: false, cd: 0 });
    pc.at = t; pc.cd -= dt;
    const pvx = p.vx || 0;   // the peer's sideways speed with a short memory of its extremes: its packet about a bounce arrives after our own contact
    if (!pc.has) { pc.vlo = pc.vhi = pvx; pc.loT = pc.hiT = t; }
    else {
      if (pvx <= pc.vlo || t - pc.loT > VX_MEM) { pc.vlo = pvx; pc.loT = t; }
      if (pvx >= pc.vhi || t - pc.hiT > VX_MEM) { pc.vhi = pvx; pc.hiT = t; }
    }
    const dS = p.s - st.s, dX = p.x - st.x, aS = Math.abs(dS), aX = Math.abs(dX);
    const sd = dX >= 0 ? 1 : -1, vB = sd > 0 ? pc.vlo : pc.vhi, u = (st.vx + st.sv - vB) * sd;
    // the peer is drawn from old packets, so it lags behind where it really is: its sideways approach widens the box a little
    const reachS = pl + q.length / 2 * HIT_SCALE, reachX = pw + q.stats.width / 2 * HIT_SCALE + clamp(-vB * sd * LAG, 0, LAG_MAX);
    let jump = false;
    if (pc.has && (p.s !== pc.ps || p.x !== pc.px)) {   // the array changes once per frame, not per step
      const dt2 = Math.max(t - pc.pt, dt);
      jump = Math.abs(p.s - pc.ps - p.v * dt2) > JUMP_S || Math.abs(p.x - pc.px) > JUMP_X;
      pc.ps = p.s; pc.px = p.x; pc.pt = t;
    } else if (!pc.has) { pc.ps = p.s; pc.px = p.x; pc.pt = t; }
    if (!p.alive || p.stale) { pc.sep = false; keep(pc, false, dS, dX); continue; }
    const over = aS < reachS && aX < reachX;
    if (p.safe || st.safe > 0) { if (p.safe || st.safe > AFTER_HIT_SAFE) pc.sep = false; keep(pc, over, dS, dX); continue; }
    if (!over) { pc.sep = true; keep(pc, false, dS, dX); continue; }
    if (!pc.sep || jump) { keep(pc, true, dS, dX); continue; }   // overlapping since the protection or a jump: no contact until apart once
    if (!pc.touch) {                                  // fresh contact: the axis entered last decides
      const onS = Math.abs(pc.rs) < reachS, onX = Math.abs(pc.rx) < reachX;
      if (onS !== onX) pc.side = onS;
      else {
        const fS = (Math.abs(pc.rs) - reachS) / Math.max(Math.abs(pc.rs) - aS, 1e-6);
        const fX = (Math.abs(pc.rx) - reachX) / Math.max(Math.abs(pc.rx) - aX, 1e-6);
        pc.side = fX > fS;
      }
    }
    const mB = MASS[q.id] ?? 1, M = mA + mB, ram = q.ability === 'ram' ? RAM_SHOVE : 1;
    const go = pc.cd <= 0;
    let power = 0, pushed = false;
    if (pc.side) {
      if (go && u > SHOVE_MIN_U) {
        const dv = Math.min(SHOVE_MAX, (1 + P_BOUNCE) * mB / M * u * ram);
        st.sv = clamp(st.sv - sd * dv, -SHOVE_MAX * 1.3, SHOVE_MAX * 1.3);
        power = dv / SHOVE_MAX; pushed = -vB * sd > 1;
      }
      if (u > -SHOVE_MIN_U) st.v = Math.max(0, st.v - P_RUB * dt);
      const m = Math.max(0, Math.min(reachX - aX, P_SEP * 2 * mB / M * dt));
      st.x = clamp(st.x - sd * m, -lim, lim); st.wx -= sd * m;
      if (go && power > BUMP_MIN) bumpEv(pc, t, p.id, sd, power);
    } else {
      const behind = dS > 0, closing = behind ? st.v - p.v : p.v - st.v;
      if (go && closing > REAR_MIN) {
        if (behind) { const dv = Math.min(REAR_MAX, REAR_K * closing * mB / M); st.v = Math.max(0, st.v - dv); power = dv / SHOVE_MAX; }
        else {
          const wedge = q.ability === 'flip' && closing > WEDGE_FROM, f = ram * (wedge ? WEDGE_KICK : 1);
          const dv = Math.min(REAR_MAX, REAR_K * closing * mB / M * (wedge ? WEDGE_FWD : 1));
          st.v += dv; power = dv / SHOVE_MAX;
          if (closing > KICK_FROM) {
            const kick = Math.min(KICK_MAX * f, KICK_K * (closing - KICK_FROM) * 2 * mB / M * f), dir = Math.abs(dX) > 0.05 ? (dX < 0 ? 1 : -1) : (st.x > 0 ? -1 : 1);
            st.sv = clamp(st.sv + dir * kick, -SHOVE_MAX * 1.3, SHOVE_MAX * 1.3);
          }
          pushed = closing > 5;
        }
      }
      const m = Math.max(0, Math.min(reachS - aS, P_SEP * 2 * mB / M * dt)), d = behind ? -m : m;
      st.s += d; st.dist += d;
      if (go && power > BUMP_MIN) bumpEv(pc, t, p.id, dX >= 0 ? 1 : -1, power);
    }
    if (go && power > 0) { pc.cd = P_GAP; if (pushed) { st.hitId = p.id; st.hitT = HIT_MEMORY; } }
    keep(pc, true, dS, dX);
  }
}

export function createPlayer(carDef) {
  const st = { s: 0, x: 0, v: 0, vx: 0, steer: 0, alive: true, safe: 0, dist: 0, ramLeft: 0,
    charge: 1, boost: 0, stacks: 0, stackT: 0, gone: new Map(), car: carDef,
    seen: new Map(), ramDist: 0, railT: 0, scrapeT: 0, purgeT: 0, load: 0, bumpT: 0, draft: 0, wx: 0, wd: Infinity, under: null,
    sv: 0, pc: new Map(), hitT: 0, hitId: null, hitBy: null };
  st.ramLeft = carDef.stats.ram;
  return st;
}

export function spawn(st, { s, x, v }) {
  Object.assign(st, { s, x, v, vx: 0, steer: 0, alive: true, safe: SAFE_TIME, dist: 0,
    ramLeft: st.car.stats.ram, charge: 1, boost: 0, stacks: 0, stackT: 0, ramDist: 0, railT: 0, scrapeT: 0, purgeT: 0, load: 0, bumpT: 0, draft: 0, wx: 0, wd: Infinity, under: null, sv: 0, hitT: 0, hitId: null, hitBy: null });
  st.pc.clear();
  st.gone.clear();
  st.seen.clear();
}

// The returned array and its event objects are reused: consume events immediately.
export function step(st, input, dt, { road, traffic, t, peers }) {
  EV.length = 0;
  const k = st.car.stats;
  const sPrev = st.s, xPrev = st.x, distPrev = st.dist;

  if (!st.alive) {
    st.draft = Math.max(0, st.draft - dt * DRAFT_DOWN);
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
  let want = 0;
  if (peers) for (let i = 0; i < peers.length; i++) {
    const p = peers[i], ds = p.s - st.s, ax = Math.abs(p.x - st.x);
    if (!p.alive || p.stale || p.v <= DRAFT_MIN_V || ds < DRAFT_NEAR || ds > DRAFT_FAR || ax > DRAFT_SIDE) continue;
    const f = (ds <= DRAFT_FULL ? 1 : (DRAFT_FAR - ds) / (DRAFT_FAR - DRAFT_FULL)) * Math.min(1, (DRAFT_SIDE - ax) / 0.6);
    if (f > want) want = f;
  }
  st.draft += clamp(want - st.draft, -dt * DRAFT_DOWN, dt * DRAFT_UP);
  const top0 = k.top * (1 + 0.08 * st.boost);
  const top = top0 * (1 + DRAFT_TOP * st.draft) + STACK_V * st.stacks;
  const ratio = st.v / top;
  let a = k.accel * (1 + 0.3 * st.boost + DRAFT_PULL * st.draft) * PULL * (1 - ratio ** TAPER);
  if (a < -8) a = -8;
  if (st.stacks > 0 && gas > 0 && brake === 0 && st.v < top) a = Math.max(a, STACK_PULL * gas * Math.min(1, (top - st.v) / STACK_EASE));
  else if (st.v > top) a = Math.min(a, -STACK_FALL * Math.min(1, (st.v - top) / STACK_EASE));
  a = a * gas - (1 - gas) * (COAST + DRAG * st.v * st.v * (1 - DRAFT_DRAG * st.draft)) - BRAKE * brake;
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
  st.sv *= 1 - dt / (SHOVE_TAU + dt);   // shove from a player contact: decays on its own, steering cannot cancel it
  const sx = st.sv * dt;
  st.x += st.vx * dt + sx;
  st.wx += sx;                           // a shove is not weaving
  const wd = Math.abs(st.x - st.wx);
  if (wd > st.wd) st.wd = wd;
  const ds = st.v * dt;
  st.s += ds; st.dist += ds;

  // Timers and abilities
  if (st.safe > 0) st.safe = Math.max(0, st.safe - dt);
  st.railT = Math.max(0, st.railT - dt);
  st.scrapeT = Math.max(0, st.scrapeT - dt);
  st.bumpT = Math.max(0, st.bumpT - dt);
  st.hitT = Math.max(0, st.hitT - dt);
  st.charge = Math.min(1, st.charge + ds / FLIP_REFILL);
  if (st.ramLeft < k.ram) {
    st.ramDist += ds;
    if (st.ramDist >= RAM_REFILL) { st.ramLeft++; st.ramDist = 0; }
  } else st.ramDist = 0;

  const lim = HALF_ROAD - k.width / 2;
  if (peers && peers.length) contacts(st, peers, dt, t, lim);

  // Guard rails
  if (Math.abs(st.x) > lim - 0.01) {
    const side = st.x > 0 ? 1 : -1;
    const vin = (st.vx + st.sv) * side;
    const first = st.railT <= 0;
    st.railT = RAIL_GRACE;
    st.x = side * lim;
    if (vin > 0) { st.vx = 0; st.sv = 0; }
    if (k.rail >= 1) {
      st.boost = Math.min(1, st.boost + 0.15 * dt);
      if (st.scrapeT <= 0) { st.scrapeT = 0.1; emit('scrape', undefined, side, clamp(st.v / 100, 0, 1)); }
    } else if (first && vin > RAIL_LIMIT * k.steer * lk && st.v > RAIL_CRASH_V) {
      st.alive = false; st.stacks = 0; st.stackT = 0; st.hitBy = st.hitT > 0 ? st.hitId : null;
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
    const list = traffic.near(st.s, t, 20, 20, hits);  // wide enough for a 28 m semi picked by its centre
    const pl = st.car.length / 2 * HIT_SCALE, pw = k.width / 2 * HIT_SCALE;
    let underOk = false, touched = 0, big = false, lo = -Infinity, hi = Infinity, sc = null, scSide = 1;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (st.gone.has(c.id)) continue;
      const dx = Math.abs(c.x - st.x);
      const s0c = c.s - sPrev, s1c = c.s + c.v * dt - st.s;
      if (c.under) {            // remember being under the trailer; leaving sideways is the close call
        if (st.under === c.id) underOk = true;
        const u = -s1c * c.dir;
        if (st.seen.has(c.id)) st.under = null;
        else if (st.under === c.id) {
          if (dx >= pw + c.w / 2) { st.under = null; nearCall(st, c, dx, t, top0); }
          else if (u <= REAR) st.under = null;
        } else if (dx < c.w / 2 && u > REAR + UNDER_IN && u < UNDER.cab[0]) { st.under = c.id; underOk = true; }
      }
      let s0 = s0c, s1 = s1c, hl = c.l, hs = c.large ? 1 : HIT_SCALE;
      if (c.under) {            // only the cab is solid
        const o = c.dir * CAB_MID;
        s0 += o; s1 += o; hl = CAB_LEN; hs = 1;
      }
      const reach = pl + hl / 2 * hs, wsum = pw + c.w / 2 * hs;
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
          if (sideHit) { impact = Math.max(0, (st.vx + st.sv) * side); limit = SIDE_CRASH; }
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
            if (c.large || c.under) big = true;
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
      // (a semi passed at its side; under it the close call comes when you leave sideways)
      if (s0c * s1c <= 0 && dx >= wsum && !st.seen.has(c.id) && dx - (c.w + k.width) / 2 < NEAR_GAP) nearCall(st, c, dx, t, top0);
    }
    if (st.under !== null && !underOk) st.under = null;
    // Squeezed between cars (or a car and the rail): scrape through if little width is missing,
    // else judge it as an end hit on the slowest car touched.
    if (touched > 0) {
      const gap = Math.max(lo, -lim) - Math.min(hi, lim);
      if (gap > 0) {
        if (gap <= (big ? SQUEEZE_BIG : SQUEEZE_OK)) st.v = Math.max(0, st.v - SQUEEZE_DRAG * touched * dt);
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
    for (const [id, pc] of st.pc) if (t - pc.at > PAIR_FORGET) st.pc.delete(id);
  }
  return EV;
}
