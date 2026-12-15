import * as THREE from 'three';
import kit from './kit.js';
import { CARS } from './cars/index.js';
import { MODELS } from './trucks.js';
import { COLORS } from './config.js';

const CAP = 64;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function tagTexture(name) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,0.55)'; g.beginPath(); g.roundRect(4, 6, 248, 52, 16); g.fill();
  g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  g.fillText(String(name || '?').slice(0, 16), 128, 33, 236);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Launch flight of a hit car, from the player's speed pv at the hit (player assumed to hold it).
// out.ds: metres along the road from the hit point (player at pv*a), out.h: height, out.dx: sideways per unit side,
// out.tumble: radians of pitch (caller picks the sign), out.spin: yaw radians.
export function launchArc(a, pv, kind, out) {
  const flip = kind === 'flip';
  const r0 = flip ? 0.3 * pv + 7 : 0.2 * pv + 5;   // speed ahead of the player at launch
  const T = flip ? 1.5 : 1.1, b = ((flip ? 22.5 : 2.5) + r0 * T) / (T * T);
  const g = flip ? 21 : 16, vy = g * T / 2;   // peak = g*T^2/8: about 5.9 m / 2.4 m
  out.ds = pv * a + 2.5 + r0 * a - b * a * a;
  out.h = Math.max(0, vy * a - 0.5 * g * a * a);
  out.dx = (flip ? 0.8 : 9) * a;
  out.tumble = flip ? 2 * Math.PI * Math.min(a / T, 1) : 0;
  out.spin = flip ? 0 : Math.min(a, 1.8) * 7;
  return out;
}
const arc = { ds: 0, h: 0, dx: 0, tumble: 0, spin: 0 };

export function createFleet(scene, road) {
  const group = new THREE.Group(); scene.add(group);
  const paintMat = new THREE.MeshLambertMaterial({ flatShading: true });
  // Head and tail lights glow: picked out by their vertex colour (linear values: warm white, saturated red, weaker orange).
  // Not cloneable: Material.clone drops onBeforeCompile, so every material that needs it goes through here.
  const glow = (mat) => {
    mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `
#include <emissivemap_fragment>
vec3 vc = vColor.rgb;
if (vc.r > 0.95 && vc.b > 0.45 && vc.b < 0.75) totalEmissiveRadiance += vc * 0.9;
if (vc.r > 0.5 && vc.g < 0.03) totalEmissiveRadiance += vc * 0.8;
if (vc.r > 0.95 && vc.g > 0.15 && vc.g < 0.25 && vc.b < 0.03) totalEmissiveRadiance += vc * 0.3;`); // orange warning edges of the semi (linear 1, 0.195, 0)
    };
    return mat;
  };
  const detMat = glow(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  const colors = COLORS.map((c) => new THREE.Color(c.hex));
  // traffic and knocked cars index MODELS (cars, then trucks); peers stay on CARS
  const ent = MODELS.map((car) => {
    const parts = car.parts(kit);
    const paint = new THREE.InstancedMesh(parts.paint, paintMat, CAP);
    const det = new THREE.InstancedMesh(parts.details, detMat, CAP);
    for (const m of [paint, det]) { m.frustumCulled = false; m.count = 0; group.add(m); }
    paint.setColorAt(0, colors[0]);
    return { paint, det, n: 0 };
  });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(0, 0, 0, 'YXZ');
  const p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), w = { x: 0, y: 0, z: 0 };
  let time = 0;

  function put(car, color, ox, oy, oz, s, x, yaw, pitch, roll, up) {
    const e = ent[car];
    if (!e || e.n >= CAP) return;
    road.toWorld(s, x, w);
    p.set(w.x - ox, w.y - oy + up, w.z - oz);
    q.setFromEuler(eu.set(pitch, yaw, roll));
    m4.compose(p, q, one);
    e.paint.setMatrixAt(e.n, m4); e.paint.setColorAt(e.n, colors[color]);
    e.det.setMatrixAt(e.n, m4); e.n++;
  }

  // other players
  const peerGroup = new THREE.Group(); group.add(peerGroup);
  const cache = new Map();
  const smokeGeo = new THREE.IcosahedronGeometry(0.5, 0);
  const smokeMat = new THREE.MeshBasicMaterial({ color: 0x555555, transparent: true, opacity: 0.35, depthWrite: false });
  function makePeer(pe) {
    const car = CARS[pe.car] || CARS[0];
    const g = new THREE.Group(); g.rotation.order = 'YXZ';
    const body = kit.mesh(car, COLORS[pe.color] ? COLORS[pe.color].hex : 0xffffff);
    glow(body.children[1].material); // own material per peer (opacity and dispose are per peer)
    g.add(body);
    const tex = tagTexture(pe.name);
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    tag.position.y = (car.height || 1.4) + 0.9; g.add(tag);
    const smoke = [];
    for (let i = 0; i < 3; i++) { const sm = new THREE.Mesh(smokeGeo, smokeMat); sm.visible = false; g.add(sm); smoke.push(sm); }
    peerGroup.add(g);
    return { g, body, tag, tex, smoke, rx: 0, ry: 0, rz: 0, dist: 1, alive: true, car: pe.car, color: pe.color, name: pe.name, op: -1, height: car.height || 1.4, seen: 0 };
  }
  function freePeer(e) {
    peerGroup.remove(e.g);
    e.tex.dispose(); e.tag.material.dispose();
    for (const ch of e.body.children) ch.material.dispose();
  }
  function setOpacity(e, op) {
    if (Math.abs(op - e.op) < 0.01) return;
    e.op = op;
    for (const ch of e.body.children) { ch.material.transparent = op < 0.999; ch.material.opacity = op; }
    e.tag.material.opacity = Math.min(1, op + 0.3);
  }

  let stamp = 0;
  return {
    update({ traffic = [], knocked = [], peers = [], origin, dt = 0 }) {
      time += dt; stamp++;
      group.position.set(origin.x, origin.y, origin.z);
      const ox = origin.x, oy = origin.y, oz = origin.z;
      for (const e of ent) e.n = 0;
      for (let i = 0; i < traffic.length; i++) {
        const c = traffic[i], a = road.at(c.s), d = c.dir < 0;
        const ph = c.car * 1.7 + c.color * 0.9 + c.lane * 2.3;
        const sway = Math.sin(time * 1.9 + ph);
        put(c.car, c.color, ox, oy, oz, c.s, c.x, a.heading + (d ? Math.PI : 0), (d ? -a.pitch : a.pitch) + sway * 0.004,
          sway * 0.008 + a.curve * c.v * c.v * 0.0015 * (d ? -1 : 1), 0);
      }
      for (let i = 0; i < knocked.length; i++) {
        const k = knocked[i], d = k.dir < 0;
        launchArc(k.age, k.pv, k.kind, arc);
        const s = k.ps + arc.ds, a0 = road.at(s);
        const base = a0.heading + (d ? Math.PI : 0) + arc.spin;
        // the end that met the ramp lifts: nose down for a car facing away, nose up for an oncoming one
        const pitch = (d ? -a0.pitch : a0.pitch) - (d ? -1 : 1) * arc.tumble;
        put(k.car, k.color, ox, oy, oz, s, k.x + k.side * arc.dx, base, pitch, k.kind === 'ram' ? k.side * Math.min(k.age, 1.2) * 1.5 : 0, arc.h);
      }
      for (const e of ent) {
        if (e.n === 0) { e.paint.count = 0; e.det.count = 0; continue; }
        e.paint.count = e.det.count = e.n;
        e.paint.instanceMatrix.needsUpdate = e.det.instanceMatrix.needsUpdate = true;
        e.paint.instanceColor.needsUpdate = true;
      }
      for (let i = 0; i < peers.length; i++) {
        const pe = peers[i];
        let e = cache.get(pe.id);
        if (e && (e.car !== pe.car || e.color !== pe.color || e.name !== pe.name)) { freePeer(e); e = null; }
        if (!e) { e = makePeer(pe); cache.set(pe.id, e); }
        e.seen = stamp;
        const a = road.at(pe.s);
        road.toWorld(pe.s, pe.x, w);
        const rx = w.x - ox, ry = w.y - oy, rz = w.z - oz;
        e.g.position.set(rx, ry, rz);
        const crashed = !pe.alive;
        e.g.rotation.set(a.pitch, a.heading + (crashed ? 0.35 : 0), crashed ? 0.45 : 0);
        const dist = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1;
        e.rx = rx; e.ry = ry; e.rz = rz; e.dist = dist; e.alive = !crashed;
        setOpacity(e, clamp((dist - 2) / 4, 0.15, 1) * (pe.stale ? 0.4 : 1));
        const k = clamp(dist / 18, 0.5, 6);
        e.tag.scale.set(4 * k, k, 1);
        e.tag.position.y = e.height + 0.6 + 0.3 * k;
        for (let j = 0; j < 3; j++) {
          const sm = e.smoke[j]; sm.visible = crashed;
          if (!crashed) continue;
          const f = (time * 0.7 + j / 3) % 1;
          sm.position.set(0, 0.8 + f * 2.5, 0.8); sm.scale.setScalar(0.5 + f * 1.4);
        }
      }
      // a tag hides while a nearer living car is in almost the same direction (cos 12 degrees)
      for (let i = 0; i < peers.length; i++) {
        const e = cache.get(peers[i].id); let hide = false;
        for (let j = 0; j < peers.length && !hide; j++) {
          const o = cache.get(peers[j].id);
          hide = j !== i && o.alive && o.dist < e.dist && (e.rx * o.rx + e.ry * o.ry + e.rz * o.rz) > 0.978 * e.dist * o.dist;
        }
        e.tag.visible = !hide;
      }
      if (cache.size > peers.length) {
        for (const [id, e] of cache) if (e.seen !== stamp) { freePeer(e); cache.delete(id); }
      }
    },
    dispose() {
      scene.remove(group);
      for (const e of cache.values()) freePeer(e);
      cache.clear();
      for (const e of ent) { e.paint.geometry.dispose(); e.det.geometry.dispose(); e.paint.dispose(); e.det.dispose(); }
      paintMat.dispose(); detMat.dispose(); smokeGeo.dispose(); smokeMat.dispose();
    },
  };
}
