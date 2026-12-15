import * as THREE from 'three';
import kit from './kit.js';
import { CARS } from './cars/index.js';
import { COLORS } from './config.js';

const CAP = 64;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function tagTexture(name) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,0.55)'; g.beginPath(); g.roundRect(4, 6, 248, 52, 16); g.fill();
  g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  g.fillText(String(name || '?').slice(0, 14), 128, 33, 236);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createFleet(scene, road) {
  const group = new THREE.Group(); scene.add(group);
  const paintMat = new THREE.MeshLambertMaterial({ flatShading: true });
  const detMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const colors = COLORS.map((c) => new THREE.Color(c.hex));
  const ent = CARS.map((car) => {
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
    g.add(body);
    const tex = tagTexture(pe.name);
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    tag.position.y = (car.height || 1.4) + 0.9; g.add(tag);
    const smoke = [];
    for (let i = 0; i < 3; i++) { const sm = new THREE.Mesh(smokeGeo, smokeMat); sm.visible = false; g.add(sm); smoke.push(sm); }
    peerGroup.add(g);
    return { g, body, tag, tex, smoke, car: pe.car, color: pe.color, name: pe.name, op: -1, height: car.height || 1.4, seen: 0 };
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
        const k = knocked[i], a = k.age, ta = Math.min(a, 1.8);
        const s = k.s + k.v * a, a0 = road.at(s), d = k.v < 0;
        const base = a0.heading + (d ? Math.PI : 0);
        if (k.kind === 'flip') {
          put(k.car, k.color, ox, oy, oz, s, k.x + k.side * 1.2 * a, base, -ta * 5 + (d ? -a0.pitch : a0.pitch), 0, Math.max(0, 9 * a - 4.5 * a * a));
        } else {
          put(k.car, k.color, ox, oy, oz, s, k.x + k.side * 7 * a, base + ta * 7, a0.pitch, k.side * ta * 1.5, Math.max(0, 7 * a - 4.5 * a * a));
        }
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
        const dist = Math.sqrt(rx * rx + ry * ry + rz * rz);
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
