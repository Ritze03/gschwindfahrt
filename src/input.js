// Keyboard, mouse and gamepad input. The device used last steers; gas and brake are the max over all.
const UI = '#ui button, #ui input, #ui select, #ui label';
const GAS_KEYS = new Set(['KeyW', 'ArrowUp', 'KeyS', 'ArrowDown']);
const NO_SCROLL = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
const ACTION_KEYS = new Set(['Space', 'Enter', 'KeyR']);
const typing = (t) => !!t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || '');

export const DEAD = 0.12;
export const RAMP_IN = 0.12; // seconds to full lock
export const RAMP_OUT = 0.06; // seconds back to centre
export const MOVE_PX = 8;

// Dead zone with rescale, then a slight curve for precision near the middle.
export function curve(x, dead = DEAD) {
  const a = Math.abs(x);
  if (a <= dead) return 0;
  const n = Math.min(1, (a - dead) / (1 - dead));
  return Math.sign(x) * (0.35 * n + 0.65 * n * n);
}
// Digital steering: dir is -1, 0 or 1. Reversal goes straight through zero.
export function ramp(cur, dir, dt) {
  if (dir === 0) return cur > 0 ? Math.max(0, cur - dt / RAMP_OUT) : Math.min(0, cur + dt / RAMP_OUT);
  if (cur * dir < 0) cur = 0;
  return Math.max(-1, Math.min(1, cur + dir * dt / RAMP_IN));
}
export function mouseSteer(x, width) {
  return curve(Math.max(-1, Math.min(1, (x - width / 2) / (0.35 * width))), 0.03);
}
// Keep the current device unless the other one was really used.
export const pickDevice = (cur, used) => used || cur;

export function createInput(target, { nav = globalThis.navigator, now = () => performance.now() } = {}) {
  const keys = new Set();
  let device = 'keyboard', action = false, back = false;
  let mouseX = 0, moved = 0, buttons = 0, kSteer = 0, last = now();
  let lastPad = null;
  const prev = new Array(20).fill(false);
  const out = { steer: 0, gas: 0, brake: 0, action: false, back: false, device };

  const kd = (e) => {
    if (typing(e.target)) return;
    if (NO_SCROLL.has(e.code)) e.preventDefault?.();
    if (e.repeat || keys.has(e.code)) return;
    keys.add(e.code);
    if (ACTION_KEYS.has(e.code)) action = true;
    if (e.code === 'Escape') back = true;
    if (!GAS_KEYS.has(e.code)) device = pickDevice(device, 'keyboard');
  };
  const ku = (e) => keys.delete(e.code);
  const mm = (e) => {
    if (e.target?.closest?.(UI)) return; // dragging the volume slider must not steer
    moved += Math.abs(e.movementX ?? 0) + Math.abs(e.movementY ?? 0);
    if (e.movementX === undefined && mouseX !== e.clientX) moved += Math.abs(e.clientX - mouseX);
    mouseX = e.clientX;
    if (moved > MOVE_PX) device = 'mouse';
  };
  const md = (e) => {
    if (e.target?.closest?.(UI)) return;
    mouseX = e.clientX ?? mouseX;
    buttons |= 1 << (e.button | 0);
    action = true; device = 'mouse';
  };
  const mu = (e) => { buttons &= ~(1 << (e.button | 0)); };
  const cm = (e) => { if (e.target?.tagName === 'CANVAS') e.preventDefault?.(); };
  const blur = () => { keys.clear(); buttons = 0; action = back = false; kSteer = 0; prev.fill(false); };
  const ev = { keydown: kd, keyup: ku, mousemove: mm, mousedown: md, mouseup: mu, contextmenu: cm, blur };
  for (const k in ev) target.addEventListener(k, ev[k]);

  function pad() {
    const bg = typeof document !== 'undefined' && !document.hasFocus(); // no pad input into a background window
    const list = bg ? [] : nav?.getGamepads?.() || [];
    let p = null;
    for (const g of list) if (g && g.connected !== false) { p = g; break; }
    lastPad = p;
    const r = { steer: 0, gas: 0, brake: 0, used: false };
    if (!p) { prev.fill(false); return r; }
    const b = p.buttons, v = (i) => (b[i] ? b[i].value ?? (b[i].pressed ? 1 : 0) : 0);
    const down = (i) => !!b[i] && (b[i].pressed || v(i) > 0.5);
    let edge = false;
    for (let i = 0; i < 17; i++) {
      const d = down(i);
      if (d && !prev[i]) {
        edge = true;
        if (i === 0 || i === 2 || i === 9) action = true;
        if (i === 1 || i === 8) back = true;
      }
      prev[i] = d;
    }
    const sx = p.axes[0] || 0;
    r.steer = down(15) ? 1 : down(14) ? -1 : curve(sx);
    r.gas = Math.max(v(7), v(0)); r.brake = v(6);
    r.used = edge || Math.abs(sx) > DEAD;
    return r;
  }

  return {
    poll() {
      const t = now(), dt = Math.min(0.1, Math.max(0, (t - last) / 1000)); last = t;
      const p = pad();
      if (p.used) device = 'pad';
      const k = (...c) => c.some((x) => keys.has(x));
      kSteer = ramp(kSteer, (k('ArrowRight', 'KeyD') ? 1 : 0) - (k('ArrowLeft', 'KeyA') ? 1 : 0), dt);
      out.steer = device === 'pad' ? p.steer : device === 'mouse' ? mouseSteer(mouseX, target.innerWidth || 1) : kSteer;
      out.gas = Math.max(k('KeyW', 'ArrowUp') ? 1 : 0, buttons & 1 ? 1 : 0, p.gas);
      out.brake = Math.max(k('KeyS', 'ArrowDown') ? 1 : 0, buttons & 4 ? 1 : 0, p.brake);
      out.action = action; out.back = back; out.device = device;
      action = back = false;
      return out;
    },
    rumble(power = 0.5, ms = 200) {
      try {
        lastPad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: power, weakMagnitude: power })?.catch?.(() => {});
      } catch { /* no rumble */ }
    },
    dispose() { for (const k in ev) target.removeEventListener(k, ev[k]); },
  };
}
