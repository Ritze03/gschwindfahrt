import './style.css';
import * as THREE from 'three';
import { STEP, LANE_X } from './config.js';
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

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 1500);
scene.add(camera);
const seed = strSeed('gschwindfahrt');
const road = createRoad(seed), traffic = createTraffic(seed);
const world = createWorld(scene, road), fleet = createFleet(scene, road);
const cockpit = createCockpit(camera), fx = createEffects(renderer, scene, camera);
const audio = createAudio(), input = createInput(window);
let net = createNet({ room: '', name: 'Driver', car: 0, color: 0 });
const player = createPlayer(CARS[0]);
spawn(player, { s: 0, x: LANE_X[2], v: 25 });
let running = false;

const ui = createUI(document.getElementById('ui'), {
  cars: CARS, colors: COLORS,
  onStart(o) {
    net = createNet(o);
    player.car = CARS[o.car]; cockpit.setCar(player.car, COLORS[o.color].hex);
    spawn(player, { s: player.s, x: LANE_X[2], v: 25 });
    running = true; ui.showHud(); audio.resume();
  },
  onMenu() { running = false; ui.showMenu(); },
  onMute() { audio.setMuted(!audio.muted); },
});
const onResize = () => fx.resize(innerWidth, innerHeight);
addEventListener('resize', onResize); onResize();

const o = { x: 0, y: 0, z: 0 }, tmp = { x: 0, y: 0, z: 0 };
let acc = 0, last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const inp = input.poll();
  if (!running) { inp.gas = 1; inp.steer = 0; inp.brake = 0; }
  acc += dt;
  while (acc >= STEP) {
    for (const ev of step(player, inp, STEP, { road, traffic, t: net.time() })) { fx.event(ev); audio.event(ev); }
    acc -= STEP;
  }
  if (!player.alive && inp.action) spawn(player, { s: player.s, x: LANE_X[2], v: 25 });
  net.send({ s: player.s, x: player.x, v: player.v, vx: player.vx, alive: player.alive, dist: player.dist });
  const t = net.time();
  road.toWorld(player.s, player.x, tmp);
  const p = road.at(player.s);
  camera.position.set(tmp.x, tmp.y + 1.2, tmp.z);
  camera.rotation.set(p.pitch, p.heading, 0, 'YXZ');
  world.update(player.s, t);
  o.x = Math.round(tmp.x); o.y = Math.round(tmp.y); o.z = Math.round(tmp.z);
  fleet.update({ traffic: traffic.near(player.s, t, 50, 400).filter((c) => !player.gone.has(c.id)), knocked: [], peers: net.peers(), origin: o, dt });
  const speed01 = player.v / player.car.stats.top;
  cockpit.update({ steer: player.steer, speed: player.v, speed01, gas: inp.gas, shake: 0, dt });
  fx.update({ speed01, boost: player.boost, alive: player.alive, safe: player.safe, biome: road.biome(player.s).id, dt });
  audio.update({ speed01, gas: inp.gas, boost: player.boost, alive: player.alive, dt });
  ui.update({ speedKmh: player.v * 3.6, dist: player.dist, best: 0, alive: player.alive, ramLeft: player.ramLeft,
    charge: player.charge, boost: player.boost, safe: player.safe, status: net.status, room: '', ranking: [] });
  fx.render();
}
requestAnimationFrame(frame);
