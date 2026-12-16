import { HALF_ROAD, NET_HZ } from './config.js';

const APP_ID = 'gschwindfahrt-v1';
const LOC_BYTES = 64, LOC_BYTES_OLD = 56;
const BLEND = 0.15, VX_TAU = 0.25, MAX_AGE = 1, SNAP = 60;
const STALE = 2.5, DROP = 8;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const int09 = (v) => (Number.isFinite(v) ? clamp(Math.round(v), 0, 9) : 0);

// Packet: 8 float64: sent, s, x, v, vx (total sideways speed, shove included), alive, dist, safe (protected).
// The older 56-byte packet without `safe` still decodes (as not protected).
export function encodeLoc(sent, { s, x, v, vx, alive, dist, safe }) {
  const b = new Uint8Array(LOC_BYTES), d = new DataView(b.buffer);
  [sent, s, x, v, vx, alive ? 1 : 0, dist, safe ? 1 : 0].forEach((n, i) => d.setFloat64(i * 8, n));
  return b;
}
export function decodeLoc(b) {
  if (!(b instanceof Uint8Array) || (b.length !== LOC_BYTES && b.length !== LOC_BYTES_OLD)) return null;
  const d = new DataView(b.buffer, b.byteOffset, b.length), n = [], cnt = b.length / 8;
  for (let i = 0; i < cnt; i++) { const f = d.getFloat64(i * 8); if (!Number.isFinite(f)) return null; n.push(f); }
  if (n[5] !== 0 && n[5] !== 1) return null;
  if (cnt === 8 && n[7] !== 0 && n[7] !== 1) return null;
  const [, s, x, v, vx, , dist] = n;
  if (!(s > -1000 && s < 3e6 && v >= 0 && v <= 200 && Math.abs(vx) <= 50 && Math.abs(x) <= 50 && dist >= 0 && dist <= 1e9)) return null;
  return { sent: n[0], s: n[1], x: n[2], v: n[3], vx: n[4], alive: n[5] === 1, dist: n[6], safe: n[7] === 1 };
}
export function cleanHi(m) {
  if (!m || typeof m !== 'object') return null;
  return { name: String(m.name ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16) || 'Player', car: int09(m.car), color: int09(m.color) };
}

// Sends at most hz per second; tolerant of frame-time jitter.
export class SendGate {
  constructor(hz = NET_HZ) { this.gap = 1 / hz; this.last = -Infinity; }
  ok(now, force) {
    if (!force && now - this.last < this.gap - 0.004) return false;
    this.last = now; return true;
  }
}

// Keeps the lowest round-trip sample of the last n; its offset is the best estimate.
export class ClockFilter {
  constructor(n = 8) { this.n = n; this.samples = []; this.rtt = 0; }
  add(rtt, offset) {
    if (this.samples.length && Math.abs(offset - this.best()) > 0.25) { this.samples.length = 0; this.rtt = 0; } // other side jumped
    this.rtt = this.rtt ? this.rtt * 0.7 + rtt * 0.3 : rtt;
    this.samples.push({ rtt, offset });
    if (this.samples.length > this.n) this.samples.shift();
    return this.best();
  }
  best() { let b = null; for (const s of this.samples) if (!b || s.rtt < b.rtt) b = s; return b ? b.offset : 0; }
}

// time() = raw + offset. Offset moves towards `target` slowly, so time never runs backwards except on jump().
export class SharedClock {
  constructor(raw = () => performance.now() / 1000) {
    this.raw = raw; this.offset = -raw(); this.target = this.offset; this.last = raw();
  }
  time() {
    const r = this.raw(), dt = r - this.last; this.last = r;
    const err = this.target - this.offset, a = Math.abs(err);
    if (a > 0) this.offset += Math.sign(err) * Math.min(a, (a < 0.1 ? 0.02 : 0.1) * dt);
    return r + this.offset;
  }
  // wanted: offset that would make time() equal the reference
  follow(wanted) {
    this.target = wanted;
  }
  jump(wanted) { this.offset = this.target = wanted; }
}

// Older clock wins: behind by more than 1 s -> jump; ahead by more than 1 s -> ignore (the other side adopts ours);
// otherwise follow, but only the smallest id.
export function applySample(clock, filter, rtt, offset, followOk) {
  const wanted = filter.add(rtt, offset), behind = wanted - clock.offset;
  if (behind > 1) { clock.jump(wanted); return 'jump'; }
  if (behind < -1) return 'ignore';
  if (followOk) { clock.follow(wanted); return 'follow'; }
  return 'none';
}

// Predicts a remote car to the present and hides corrections by a decaying error.
export class Track {
  constructor() { this.has = false; this.sent = -Infinity; this.es = 0; this.ex = 0; this.errT = 0; this.alive = true; this.safe = false; }
  _pred(t, o) {
    const age = clamp(t - this.sent, 0, MAX_AGE);
    o.s = this.s + this.v * age;
    o.x = clamp(this.x + this.vx * VX_TAU * (1 - Math.exp(-age / VX_TAU)), -HALF_ROAD, HALF_ROAD);
    return o;
  }
  update(p, t) {
    if (p.sent <= this.sent) return false;
    const was = this.has && this.alive;
    let es = 0, ex = 0;
    if (was && p.alive) {
      const cur = this.view(t, T1), k = this._tmp ??= {};
      this._set(p);
      this._pred(t, k);
      es = cur.s - k.s; ex = cur.x - k.x;
      if (Math.abs(es) > SNAP || Math.abs(ex) > SNAP) es = ex = 0;
    } else this._set(p);
    this.es = es; this.ex = ex; this.errT = t; this.has = true;
    return true;
  }
  _set(p) {
    this.sent = p.sent; this.s = p.s; this.x = p.x; this.v = p.v; this.vx = p.vx; this.alive = p.alive; this.dist = p.dist; this.safe = p.safe;
  }
  view(t, o) {
    this._pred(t, o);
    const f = Math.exp(-Math.max(0, t - this.errT) / BLEND);
    o.s += this.es * f; o.x += this.ex * f;
    return o;
  }
}
const pack = (...n) => new Uint8Array(Float64Array.from(n).buffer);
const T1 = { s: 0, x: 0 };

export function createNet({ room, name, car, color }, { joinRoom: injected, now: nowMs = () => performance.now() } = {}) {
  const code = String(room ?? '').trim().toLowerCase();
  const clock = new SharedClock(() => nowMs() / 1000);
  const net = {
    status: code ? 'connecting' : 'alone', onchange: null,
    time: () => clock.time(), jumps: 0, synced: false, unreachable: false,
    send: () => {}, peers: () => list, leave: async () => {},
  };
  const list = [];
  if (!code) return net;

  const peers = new Map(); // peerId -> state
  const me = { name: String(name ?? 'Player'), car, color };
  const gate = new SendGate();
  const view = { s: 0, x: 0 };
  let r = null, selfId = '', hiA, locA, clkA, timers = [], unsubs = [], left = false, ready = false, graceUp = false;
  let errs = 0, warned = false, lastAlive = null, pending = null, nextReq = 1;

  const setStatus = (st) => { if (net.status !== st && !left) { net.status = st; net.onchange?.(); } };
  const refresh = () => {
    if (left || net.status === 'failed') return;
    if (peers.size) setStatus('connected');
    else if (ready && graceUp) setStatus('alone');
  };
  const flagUnreachable = () => {
    if (!errs || peers.size || net.unreachable) return;
    net.unreachable = true; net.onchange?.();
    if (!warned) { warned = true; console.warn('net: no connection to any player'); }
  };
  const smallest = () => { let m = selfId; for (const id of peers.keys()) if (id < m) m = id; return m; };

  const newPeer = (id) => ({
    id, name: 'Player', car: 0, color: 0, s: 0, x: 0, v: 0, vx: 0, safe: false, alive: true, dist: 0, ping: 0, stale: false,
    track: new Track(), filter: new ClockFilter(), met: false, reqs: new Map(), busy: false, recv: nowMs(),
  });

  const requestClock = (p) => {
    const id = nextReq++ % 1e9;
    p.reqs.set(id, nowMs() / 1000);
    if (p.reqs.size > 20) p.reqs.delete(p.reqs.keys().next().value);
    clkA.send(pack(0, id, 0), { target: p.id }).catch(() => {});
  };

  const onClock = (p, data) => {
    const a = data?.buffer && data.byteLength === 24 ? new Float64Array(data.buffer.slice(data.byteOffset, data.byteOffset + 24)) : null;
    if (!a || !a.every(Number.isFinite)) return;
    if (a[0] === 1 && !(a[2] >= 0 && a[2] <= 1e6)) return;
    if (a[0] === 0) { clkA.send(pack(1, a[1], clock.time()), { target: p.id }).catch(() => {}); return; }
    const t0 = p.reqs.get(a[1]); if (t0 === undefined) return;
    p.reqs.delete(a[1]);
    const raw = nowMs() / 1000, rtt = raw - t0;
    if (rtt < 0 || rtt > 5) return;
    const res = applySample(clock, p.filter, rtt, a[2] + rtt / 2 - raw, smallest() === p.id && p.id < selfId);
    net.synced = true;
    if (res === 'jump') net.jumps++;
    p.ping = Math.round(p.filter.rtt * 1000);
  };

  const ensure = (id) => {
    let st = peers.get(id); if (st) return st;
    st = newPeer(id); peers.set(id, st);
    hiA.send(me, { target: id }).catch(() => {});
    for (let i = 0; i < 5; i++) timers.push(setTimeout(() => !left && peers.has(st.id) && requestClock(st), i * 150));
    net.unreachable = false;
    refresh(); net.onchange?.();
    return st;
  };
  const leavePeer = (id) => { if (peers.delete(id)) { refresh(); net.onchange?.(); } };

  (async () => {
    try {
      const joinRoom = injected ?? (await import('trystero')).joinRoom;
      if (left) return;
      r = joinRoom({ appId: APP_ID, identity: 'none' }, code);
      hiA = r.makeAction('hi'); locA = r.makeAction('loc'); clkA = r.makeAction('clk');
      unsubs.push(
        r.onUserJoin((c) => ensure(c.peerId)),
        r.onUserLeave((c) => leavePeer(c.peerId)),
        r.onError?.(() => { errs++; if (graceUp) flagUnreachable(); }),
        hiA.onMessage((m, c) => { const p = ensure(c.peerId), h = cleanHi(m); if (h) Object.assign(p, h); }),
        locA.onMessage((m, c) => {
          const l = decodeLoc(m); if (!l) return; const p = ensure(c.peerId);
          if (p.track.update(l, clock.time())) p.recv = nowMs();
        }),
        clkA.onMessage((m, c) => onClock(ensure(c.peerId), m)),
      );
      selfId = (await r.getSelf()).peerId;
      if (left) return;
      timers.push(setInterval(() => { for (const p of peers.values()) requestClock(p); }, 2000));
      timers.push(setTimeout(() => {
        graceUp = true; refresh();
        flagUnreachable();
      }, 4000));
      await Promise.race([r.ready, new Promise((ok) => setTimeout(ok, 5000))]);
      ready = true; refresh();
    } catch (e) {
      console.warn('net: join failed', e);
      setStatus('failed');
    }
  })();

  net.send = (st) => {
    if (left || !locA || !peers.size) return;
    const alive = !!st.alive, force = lastAlive !== null && alive !== lastAlive;
    lastAlive = alive; pending = st;
    if (!gate.ok(nowMs() / 1000, force)) return;
    const pkt = encodeLoc(clock.time(), pending);
    for (const p of peers.values()) {
      if (p.busy && !force) continue;
      p.busy = true;
      locA.send(pkt, { target: p.id }).catch(() => {}).finally(() => { p.busy = false; });
    }
  };

  net.peers = () => {
    const now = nowMs(), t = clock.time();
    let n = 0;
    for (const p of peers.values()) {
      if (!p.track.has || now - p.recv > DROP * 1000) continue;
      p.track.view(t, view);
      p.s = view.s; p.x = view.x; p.v = p.track.v; p.safe = p.track.safe;
      p.vx = p.track.vx * Math.exp(-clamp(t - p.track.sent, 0, MAX_AGE) / VX_TAU); p.alive = p.track.alive; p.dist = p.track.dist;
      p.stale = now - p.recv > STALE * 1000;
      list[n++] = p;
    }
    list.length = n;
    return list;
  };

  net.leave = async () => {
    if (left) return; left = true;
    timers.forEach((t) => { clearTimeout(t); clearInterval(t); });
    unsubs.forEach((u) => { try { u?.(); } catch {} });
    peers.clear(); list.length = 0;
    try { await r?.leave(); } catch {}
  };
  return net;
}
