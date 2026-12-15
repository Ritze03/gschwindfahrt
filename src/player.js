import { SAFE_TIME, HIT_SCALE, HALF_ROAD } from './config.js';

export function createPlayer(carDef) {
  return { s: 0, x: 0, v: 0, vx: 0, steer: 0, alive: true, safe: 0, dist: 0, ramLeft: 0,
    charge: 0, boost: 0, gone: new Map(), car: carDef };
}
export function spawn(st, { s, x, v }) {
  Object.assign(st, { s, x, v, vx: 0, steer: 0, alive: true, safe: SAFE_TIME, dist: 0, ramLeft: 0, charge: 0, boost: 0 });
  st.gone.clear();
}
// STUB: simple kinematics and AABB crash test.
export function step(st, input, dt, { traffic, t }) {
  const ev = [];
  if (!st.alive) { st.v = Math.max(0, st.v - 30 * dt); st.s += st.v * dt; return ev; }
  const k = st.car.stats;
  st.v += (input.gas * k.accel - input.brake * 40) * dt;
  st.v = Math.min(Math.max(st.v, 0), k.top);
  st.steer = input.steer;
  st.vx = input.steer * k.steer;
  st.s += st.v * dt; st.x += st.vx * dt; st.dist += st.v * dt;
  const lim = HALF_ROAD - k.width / 2;
  if (Math.abs(st.x) > lim) { st.x = Math.sign(st.x) * lim; ev.push({ type: 'scrape', side: Math.sign(st.x) }); }
  if (st.safe > 0) st.safe = Math.max(0, st.safe - dt);
  else if (traffic) {
    for (const c of traffic.near(st.s, t, 6, 6)) {
      if (Math.abs(c.s - st.s) < (c.l + st.car.length) / 2 * HIT_SCALE && Math.abs(c.x - st.x) < (c.w + k.width) / 2 * HIT_SCALE) {
        st.alive = false; ev.push({ type: 'crash', id: c.id, power: 1 }); break;
      }
    }
  }
  return ev;
}
