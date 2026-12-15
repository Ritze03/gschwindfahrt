import './style.css';
import * as THREE from 'three';
import { STEP, LANE_X, SAFE_TIME } from './config.js';
import { strSeed } from './hash.js';
import { CARS } from './cars/index.js';
import { COLORS } from './config.js';
import { createRoad } from './road.js';
import { createTraffic } from './traffic.js';
import { createPlayer, spawn, step } from './player.js';
import { createInput } from './input.js';
import { createWorld } from './world.js';
import { createFleet } from './fleet.js';
import { createCockpit } from './cockpit.js';
import { createEffects } from './effects.js';
import { createAudio } from './audio.js';
import { createNet } from './net.js';
import { createUI } from './ui.js';

const SOLO_V = 45;
const BEST_KEY = 'gschwindfahrt.best';
const rnd32 = () => (Math.random() * 4294967296) >>> 0;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 1500);
scene.add(camera);
const cockpit = createCockpit(camera), fx = createEffects(renderer, scene, camera);
cockpit.setMirror(fx.mirrorTexture);
const audio = createAudio(), input = createInput(window);

let road, traffic, world, fleet;
let net = null, room = false, roomCode = '', running = false;
let player = createPlayer(CARS[0]);
let soloSeed = rnd32(), soloT = 0, menuT = 0, menuS = 0;
let best = 0, myColor = 0, myName = 'You';
try { best = +localStorage.getItem(BEST_KEY) || 0; } catch (e) { /* no storage */ }
let saved = best, crashAt = 0, crashS = 0, startedAt = 0, joinDone = false, farToast = false, unreachToast = false, seenJumps = 0;
const chipA = {}, chipB = {}, knocked = [], nearBuf = [], listBuf = [], rankPool = [], ranking = [], noPeers = [];
const game = { auto: null, get t() { return room ? net.time() : soloT; }, get room() { return room; }, get info() { return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geo: renderer.info.memory.geometries, tex: renderer.info.memory.textures }; }, get player() { return player; }, get fx() { return fx; }, get net() { return net; }, get traffic() { return traffic; }, get road() { return road; } };
window.__game = game;

function build(seed) {
  if (world) world.dispose();
  if (fleet) fleet.dispose();
  road = createRoad(seed); traffic = createTraffic(seed);
  world = createWorld(scene, road); fleet = createFleet(scene, road);
}
function saveBest() {
  if (player.dist > best) best = player.dist;
  if (best === saved) return;
  saved = best;
  try { localStorage.setItem(BEST_KEY, String(Math.floor(best))); } catch (e) { /* ignore */ }
}
function leaveNet() { if (net) { net.leave(); net = null; } }

const ui = createUI(document.getElementById('ui'), {
  cars: CARS, colors: COLORS,
  onStart(o) {
    leaveNet();
    room = o.mode === 'room' && !!(o.room || '').trim();
    roomCode = room ? o.room.trim() : '';
    if (room) { build(strSeed(roomCode.toLowerCase())); net = createNet({ room: roomCode, name: o.name, car: o.car, color: o.color }); }
    else { soloSeed = rnd32(); build(soloSeed); }
    myColor = o.color; myName = (o.name || '').trim() || 'You';
    player = createPlayer(CARS[o.car]);
    spawnSolo();
    cockpit.setCar(player.car, COLORS[o.color].hex);
    cockpit.setVisible(true); fx.setMirror(true);
    knocked.length = 0; soloT = 0; acc = 0; joinDone = false; farToast = false; unreachToast = false; seenJumps = 0;
    startedAt = performance.now() / 1000;
    running = true; ui.showHud(); audio.resume();
  },
  onMenu() { goMenu(); },
  onMute() { audio.setMuted(!audio.muted); return audio.muted; },
  volume: audio.volume ?? 0.8, muted: audio.muted, onVolume: (v) => audio.setVolume?.(v),
});

// Lane that is freest from when the 2 s of safety end until 1.5 s later, driving straight (traffic is a pure function of s and t)
function pickLane(s0, v, t) {
  const t1 = t + SAFE_TIME, cars = traffic.near(s0 + v * SAFE_TIME, t1, 60, 120, nearBuf);
  let lane = 2, free = -1;
  for (let L = 2; L < 5; L++) {
    let m = 1e9;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c.lane !== L) continue;
      for (let k = 0; k <= 3; k++) m = Math.min(m, Math.abs(c.s - s0 - v * SAFE_TIME + (c.v - v) * k * 0.5) - c.l / 2); // bumper gap
    }
    if (m > free) { free = m; lane = L; }
  }
  return lane;
}
function spawnSolo() { spawn(player, { s: 0, x: LANE_X[pickLane(0, SOLO_V, 0)], v: SOLO_V }); }

function goMenu() {
  saveBest(); leaveNet(); room = false; roomCode = ''; running = false; knocked.length = 0;
  cockpit.setVisible(false); fx.setMirror(false); ui.showMenu();
}
build(soloSeed); cockpit.setVisible(false);

const onResize = () => fx.resize(innerWidth, innerHeight);
addEventListener('resize', onResize); onResize();

// Put the player next to the living group (or the crash place); spawn sets the safe time.
function reenter(fromS) {
  saveBest();
  knocked.length = 0;
  if (!room) { soloT = 0; spawnSolo(); return; }
  const t = net.time(), peers = net.peers();
  let bp = null, bscore = -Infinity;
  for (const a of peers) {
    if (!a.alive || a.stale) continue;
    let n = 0;
    for (const b of peers) if (b.alive && !b.stale && Math.abs(b.s - a.s) < 200) n++;
    const score = n * 500 - Math.abs(a.s - fromS);
    if (score > bscore) { bscore = score; bp = a; }
  }
  if (!bp) { spawn(player, { s: fromS, x: LANE_X[pickLane(fromS, SOLO_V, t)], v: SOLO_V }); return; }
  const s0 = bp.s - 12;
  spawn(player, { s: s0, x: LANE_X[pickLane(s0, bp.v, t)], v: bp.v });
}

function fillChip(c, a, d) { if (!a) return null; c.name = a.name; c.color = a.color; c.d = Math.round(d / 5) * 5; return c; }
function nearestLiving(peers) {
  let bp = null, bd = Infinity;
  for (const a of peers) {
    if (!a.alive || a.stale) continue;
    const d = Math.abs(a.s - player.s);
    if (d < bd) { bd = d; bp = a; }
  }
  return bp;
}

let curT = 0, hop = 0; // hop: seconds left of the camera bump after a flip
function onEvent(ev) {
  fx.event(ev); audio.event(ev);
  switch (ev.type) {
    case 'near': input.rumble(0.15, 60); break; // count:false = no boost stage; fx skips the animation
    case 'scrape': input.rumble(0.25, 80); break;
    case 'bump': input.rumble(0.4, 120); break;
    case 'crash': input.rumble(1, 400); crashAt = performance.now() / 1000; crashS = player.s; saveBest(); break;
    case 'ram': case 'flip': {
      input.rumble(ev.type === 'ram' ? 0.7 : 0.8, 200);
      if (ev.type === 'flip') hop = 0.35;
      // near() results are pooled: query again now and copy the fields we keep
      const cars = traffic.near(player.s, curT, 20, 20, nearBuf);
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        if (c.id === ev.id) { knocked.push({ id: c.id, car: c.car, color: c.color, s: c.s, x: c.x, v: c.v, dir: c.dir, ps: player.s, pv: player.v, side: ev.side || 1, kind: ev.type, age: 0 }); break; }
      }
      break;
    }
  }
}

const tmp = { x: 0, y: 0, z: 0 }, org = { x: 0, y: 0, z: 0 }, autoInp = { steer: 0, gas: 0, brake: 0, action: false, back: false };
let acc = 0, last = performance.now();
function frame(nowMs) {
  requestAnimationFrame(frame);
  const gap = (nowMs - last) / 1000; last = nowMs;
  const dt = Math.min(0.1, gap);
  const inp = game.auto ? Object.assign(autoInp, game.auto) : input.poll();
  if (inp.back && running) goMenu();
  const sec = nowMs / 1000;
  let s, x, t, peers = noPeers;

  if (!running) {
    menuT += dt; menuS += 22 * dt;
    s = menuS; x = LANE_X[2] + Math.sin(menuT * 0.3) * 0.6; t = menuT;
  } else {
    if (room && gap > 1) { acc = 0; player.safe = Math.max(player.safe, SAFE_TIME); } // hidden tab: do not simulate
    else acc += dt;
    if (room && net.jumps !== seenJumps) { seenJumps = net.jumps; player.safe = Math.max(player.safe, SAFE_TIME); }
    const tf = room ? net.time() : 0;
    if (room) peers = net.peers(); // once per frame: the same array feeds the physics (slipstream) and the HUD
    while (acc >= STEP) {
      acc -= STEP;
      curT = room ? tf - acc - STEP : soloT; // time at the start of the step
      if (!room) soloT += STEP;
      const evs = step(player, inp, STEP, { road, traffic, t: curT, peers });
      for (let i = 0; i < evs.length; i++) onEvent(evs[i]);
    }
    if (room) {
      const lp = nearestLiving(peers);
      if (!joinDone && lp && net.synced) {
        joinDone = true;
        if (player.alive && crashAt < startedAt && sec - startedAt < 4.5 && Math.abs(lp.s - player.s) > 300) reenter(player.s);
      } else if (!joinDone && sec - startedAt > 4.5) joinDone = true;
      const far = player.alive && lp && Math.abs(lp.s - player.s) > 800;
      if (far && !farToast) { farToast = true; ui.toast('Press Space to rejoin your group'); }
      else if (!far) farToast = false;
      if (inp.action && far) reenter(player.s);
    }
    if (!player.alive && inp.action && sec - crashAt > 0.6) reenter(crashS);
    if (room) net.send({ s: player.s, x: player.x, v: player.v, vx: player.vx, alive: player.alive, dist: player.dist });
    s = player.s; x = player.x; t = room ? net.time() : soloT;
  }

  road.toWorld(s, x, tmp);
  const p = road.at(s);
  const yaw = running
    ? p.heading - clamp(player.vx / Math.max(player.v, 1), -0.3, 0.3) * 0.5 + clamp(p.curve * 15, -0.12, 0.12)
    : p.heading;
  if (hop > 0) hop = Math.max(0, hop - dt);
  camera.position.set(tmp.x, tmp.y + 1.2 + 0.25 * Math.sin(Math.PI * hop / 0.35), tmp.z);
  camera.rotation.set(p.pitch, yaw, 0, 'YXZ');
  world.update(s, t);
  org.x = Math.round(tmp.x); org.y = Math.round(tmp.y); org.z = Math.round(tmp.z);

  // fleet query last: near() results are pooled
  const all = traffic.near(s, t, 160, 700, listBuf);
  if (running) {
    for (let i = knocked.length - 1; i >= 0; i--) {
      knocked[i].age += dt;
      if (knocked[i].age > 3) { knocked[i] = knocked[knocked.length - 1]; knocked.pop(); }
    }
    let n = 0;
    for (let i = 0; i < all.length; i++) if (!player.gone.has(all[i].id)) all[n++] = all[i];
    all.length = n;
  }
  fleet.update({ traffic: all, knocked, peers, origin: org, dt });

  if (running) {
    const speed01 = player.v / player.car.stats.top;
    cockpit.update({ steer: player.steer, speed: player.v, speed01, gas: inp.gas, shake: 0, dt });
    const stacks = player.stacks || 0, boost = Math.max(player.boost, stacks / 5), sp1 = Math.min(speed01, 1); // stacked boosts push v past top
    const draft = player.draft || 0;
    fx.update({ speed01: sp1, boost, draft, alive: player.alive, safe: player.safe, biome: road.biome(s).id, steer: player.steer, gas: inp.gas, brake: inp.brake, dt });
    audio.update({ speed01: sp1, gas: inp.gas, boost, alive: player.alive, dt });
    // alive: show the running best; dead: crash already stored it, so dist >= best means a new best
    const shownBest = player.alive ? Math.max(best, player.dist) : best;
    let k = 0;
    const row = (name, color, dist, alive, me) => {
      const r = rankPool[k] || (rankPool[k] = {});
      r.name = name; r.color = color; r.dist = dist; r.alive = alive; r.me = me; r.ds = null; ranking[k++] = r;
    };
    row(myName === 'You' ? 'You' : myName + ' (you)', myColor, player.dist, player.alive, true);
    for (const a of peers) { row(a.name, a.color, a.dist, a.alive, false); rankPool[k - 1].ds = a.alive && !a.stale ? Math.round((a.s - player.s) / 5) * 5 : null; }
    ranking.length = k;
    let na = null, nb = null, da = 301, db = 301;
    for (const a of peers) {
      if (!a.alive || a.stale) continue;
      const d = a.s - player.s;
      if (d >= 0 && d < da) { da = d; na = a; } else if (d < 0 && -d < db) { db = -d; nb = a; }
    }
    ranking.sort((a, b) => b.dist - a.dist);
    if (net && net.unreachable && !unreachToast) { unreachToast = true; ui.toast('Could not reach a player (their network blocks direct connections)'); }
    ui.update({ speedKmh: player.v * 3.6, dist: player.dist, best: shownBest, alive: player.alive, ramLeft: player.ramLeft,
      charge: player.charge, boost: player.boost, stacks, stackT: player.stackT || 0, draft, ahead: fillChip(chipA, na, da), behind: fillChip(chipB, nb, db), safe: player.safe, status: net ? net.status : 'alone', room: roomCode, ranking });
  } else {
    audio.update({ speed01: 0, gas: 0, boost: 0, alive: false, menu: true, dt });
    fx.update({ speed01: 0.3, boost: 0, alive: true, safe: 0, biome: road.biome(s).id, dt });
    ui.update({ speedKmh: 0, dist: 0, ahead: null, behind: null, best, alive: true, ramLeft: 0, charge: 0, boost: 0, safe: 0, status: 'alone', room: '', ranking: noPeers });
  }
  fx.render();
}
addEventListener('pagehide', leaveNet);
addEventListener('pageshow', (e) => { if (e.persisted) goMenu(); });
requestAnimationFrame(frame);
