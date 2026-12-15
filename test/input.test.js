import test from 'node:test';
import assert from 'node:assert/strict';
import { createInput, curve, ramp, mouseSteer, pickDevice } from '../src/input.js';

function fake() {
  const h = {};
  return {
    innerWidth: 1000,
    addEventListener(t, f) { (h[t] ||= new Set()).add(f); },
    removeEventListener(t, f) { h[t]?.delete(f); },
    fire(t, e = {}) { e.preventDefault ||= () => { e.prevented = true; }; for (const f of h[t] || []) f(e); return e; },
    count: () => Object.values(h).reduce((n, s) => n + s.size, 0),
  };
}
function setup(pads = []) {
  const w = fake(); let t = 0; const nav = { pads, getGamepads: () => nav.pads };
  const inp = createInput(w, { nav, now: () => t });
  const step = (ms = 16) => { t += ms; return inp.poll(); };
  return { w, inp, nav, step, key: (c, up) => w.fire(up ? 'keyup' : 'keydown', { code: c, target: {} }) };
}
const pad = (o = {}) => ({ connected: true, axes: o.axes || [0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: !!o.b?.[i], value: o.b?.[i] || 0 })) });

test('curve dead zone and shape', () => {
  assert.equal(curve(0.1), 0);
  assert.equal(curve(-0.12), 0);
  assert.ok(Math.abs(curve(1) - 1) < 1e-9);
  assert.ok(curve(0.5) < 0.5 && curve(0.5) > 0);
  assert.equal(curve(-0.8), -curve(0.8));
});
test('ramp: full in ~0.12 s, reversal through zero, faster back', () => {
  let s = 0; for (let i = 0; i < 4; i++) s = ramp(s, 1, 0.03);
  assert.ok(Math.abs(s - 1) < 1e-9);
  assert.equal(ramp(1, -1, 0.001) < 0, true);
  assert.ok(ramp(1, -1, 0.001) > -0.1);
  assert.equal(ramp(1, 0, 0.06), 0);
  assert.equal(ramp(0.5, 1, 1), 1);
});
test('mouse steer: centre, dead zone, full lock at 35%', () => {
  assert.equal(mouseSteer(500, 1000), 0);
  assert.equal(mouseSteer(510, 1000), 0);
  assert.ok(Math.abs(mouseSteer(850, 1000) - 1) < 1e-9);
  assert.equal(mouseSteer(1000, 1000), 1);
  assert.ok(mouseSteer(100, 1000) === -1);
});
test('pickDevice', () => { assert.equal(pickDevice('mouse', null), 'mouse'); assert.equal(pickDevice('mouse', 'pad'), 'pad'); });

test('keyboard steering ramps and reverses', () => {
  const { step, key } = setup();
  key('KeyD'); let r = step(60); assert.ok(r.steer > 0.4 && r.steer < 0.6);
  r = step(100); assert.equal(r.steer, 1);
  key('KeyD', true); key('KeyA'); r = step(10); assert.ok(r.steer < 0 && r.steer > -0.2);
  key('KeyA', true); step(100); assert.equal(step(16).steer, 0);
});
test('action and back fire once per press', () => {
  const { step, key } = setup();
  key('Space'); assert.equal(step().action, true); assert.equal(step().action, false);
  key('Space'); assert.equal(step().action, false); // held, no repeat
  key('Space', true); key('KeyR'); assert.equal(step().action, true);
  key('Escape'); assert.equal(step().back, true); assert.equal(step().back, false);
});
test('typing in an input field is ignored', () => {
  const { w, step } = setup();
  const e = w.fire('keydown', { code: 'Space', target: { tagName: 'INPUT' } });
  w.fire('keydown', { code: 'KeyW', target: { tagName: 'TEXTAREA' } });
  const r = step(); assert.equal(r.action, false); assert.equal(r.gas, 0); assert.ok(!e.prevented);
  const a = w.fire('keydown', { code: 'ArrowUp', target: {} }); assert.ok(a.prevented);
});
test('W plus mouse: mouse keeps steering, keys give gas', () => {
  const { w, step, key } = setup();
  w.fire('mousemove', { clientX: 900, movementX: 20, movementY: 0 });
  let r = step(); assert.equal(r.device, 'mouse'); assert.equal(r.steer, 1);
  key('KeyW'); key('KeyS'); r = step();
  assert.equal(r.device, 'mouse'); assert.equal(r.gas, 1); assert.equal(r.brake, 1); assert.equal(r.steer, 1);
  key('KeyD'); r = step(); assert.equal(r.device, 'keyboard');
});
test('mouse: small jitter does not switch; buttons, click action, ui ignored', () => {
  const { w, step, key } = setup();
  key('KeyA'); step();
  w.fire('mousemove', { clientX: 900, movementX: 3, movementY: 0 });
  assert.equal(step().device, 'keyboard');
  w.fire('mousedown', { button: 0, clientX: 900, target: { closest: () => ({}) } });
  let r = step(); assert.equal(r.action, false); assert.equal(r.gas, 0); assert.equal(r.device, 'keyboard');
  w.fire('mousedown', { button: 0, clientX: 900, target: { closest: () => null } });
  r = step(); assert.equal(r.action, true); assert.equal(r.gas, 1); assert.equal(r.device, 'mouse');
  w.fire('mousedown', { button: 2, target: {} }); assert.equal(step().brake, 1);
  w.fire('mouseup', { button: 0 }); w.fire('mouseup', { button: 2 }); r = step(); assert.equal(r.gas + r.brake, 0);
  assert.ok(w.fire('contextmenu', { target: { tagName: 'CANVAS' } }).prevented);
  assert.ok(!w.fire('contextmenu', { target: { tagName: 'DIV' } }).prevented);
});
test('gamepad: dead zone, hot-plug, null entries, edge action, device switch', () => {
  const { nav, step, key } = setup([null]);
  key('KeyA'); assert.equal(step().device, 'keyboard');
  nav.pads = [null, pad({ axes: [0.1, 0] })];
  assert.equal(step().device, 'keyboard');
  nav.pads = [null, pad({ axes: [1, 0], b: { 7: 1 } })];
  let r = step(); assert.equal(r.device, 'pad'); assert.ok(r.steer > 0.9); assert.equal(r.gas, 1);
  nav.pads = [pad({ b: { 0: 1, 6: 0.5 } })];
  r = step(); assert.equal(r.action, true); assert.equal(r.brake, 0.5);
  assert.equal(step().action, false);
  nav.pads = [pad({ b: { 1: 1 } })]; assert.equal(step().back, true); assert.equal(step().back, false);
  nav.pads = [null]; step(); // unplug is fine
  key('KeyA', true); key('KeyD'); assert.equal(step().device, 'keyboard');
});
test('rumble ignores missing actuator and failures', () => {
  const { inp, nav, step } = setup([pad()]);
  step(); inp.rumble(1, 100);
  nav.pads = [{ ...pad(), vibrationActuator: { playEffect: () => { throw new Error('x'); } } }]; step(); inp.rumble(1, 100);
  let got; nav.pads = [{ ...pad(), vibrationActuator: { playEffect: (t) => { got = t; return Promise.resolve(); } } }]; step(); inp.rumble(1, 100);
  assert.equal(got, 'dual-rumble');
});
test('blur releases everything; dispose removes listeners; same object reused', () => {
  const { w, inp, step, key } = setup();
  key('KeyW'); key('KeyD'); w.fire('mousedown', { button: 0, target: {} });
  const a = step(50); assert.equal(a.gas, 1);
  key('Space'); w.fire('blur');
  const r = step(); assert.equal(r.gas, 0); assert.equal(r.action, false); assert.equal(r.steer === 0 || r.device === 'mouse', true);
  assert.equal(r, a);
  inp.dispose(); assert.equal(w.count(), 0);
});
