import * as THREE from 'three';

// Shared with effects.js so it can lean into the steering without a new argument.
export const cockpitState = { steer: 0, gas: 0, shake: 0 };

const DASH = [0x2b2a30, 0x3a2e26, 0x23303a, 0x302838, 0x2e3a2c, 0x3a3a3a];
const TRIM = [0xb0b0b8, 0xc89a5a, 0x7ab0c8, 0xc87a9a, 0x9ac87a, 0xd0d0d0];
const TILT = -0.5;
const tmpC = new THREE.Color();
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const noise = (t) => Math.sin(t * 37.1) * 0.5 + Math.sin(t * 61.7 + 1.3) * 0.3 + Math.sin(t * 23.3 + 0.7) * 0.2;

// Bake simple directional shading into vertex colours (cockpit materials are unlit).
function bake(geo, hex) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  let c = geo.attributes.color;
  if (!c) geo.setAttribute('color', c = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3));
  tmpC.set(hex);
  for (let i = 0; i < p.count; i++) {
    const ny = n.getY(i), nz = n.getZ(i);
    const f = ny > 0.5 ? 1 : ny < -0.5 ? 0.4 : Math.abs(nz) > 0.5 ? 0.8 : 0.65;
    c.setXYZ(i, tmpC.r * f, tmpC.g * f, tmpC.b * f);
  }
  c.needsUpdate = true;
}

function dialTexture(kind) {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d'); if (!g) return null;
  g.fillStyle = '#101014'; g.fillRect(0, 0, 128, 128);
  const a = (v) => Math.PI * (1 + v);
  const zones = kind === 'speed'
    ? [[0, 0.6, '#40c0ff'], [0.6, 0.85, '#ffc030'], [0.85, 1, '#ff3030']]
    : [[0, 0.6, '#40e070'], [0.6, 0.8, '#ffc030'], [0.8, 1, '#ff3030']];
  g.lineWidth = 5;
  for (const [s, e, col] of zones) { g.strokeStyle = col; g.beginPath(); g.arc(64, 64, 52, a(s), a(e)); g.stroke(); }
  g.strokeStyle = '#fff'; g.lineWidth = 2;
  for (let i = 0; i <= 10; i++) {
    const r0 = i % 5 === 0 ? 38 : 44, an = a(i / 10);
    g.beginPath(); g.moveTo(64 + Math.cos(an) * r0, 64 + Math.sin(an) * r0);
    g.lineTo(64 + Math.cos(an) * 47, 64 + Math.sin(an) * 47); g.stroke();
  }
  g.fillStyle = '#c0c0c8'; g.font = 'bold 12px sans-serif'; g.textAlign = 'center';
  g.fillText(kind === 'speed' ? 'KM/H' : 'RPM', 64, 84);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createCockpit(camera) {
  const rig = new THREE.Group(); camera.add(rig);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const part = (parent, geo, hex, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    bake(geo, hex);
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); parent.add(m); return m;
  };

  // Dash: wide slab bending away towards the edges.
  const dashGeo = new THREE.BoxGeometry(3.2, 0.16, 0.36, 24, 1, 1);
  { const p = dashGeo.attributes.position;
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) / 1.6; p.setZ(i, p.getZ(i) - 0.18 * u * u); p.setY(i, p.getY(i) - 0.05 * u * u); } }
  part(rig, dashGeo, DASH[0], 0, -0.42, -0.86);
  const trimGeo = new THREE.BoxGeometry(2.9, 0.012, 0.03);
  part(rig, trimGeo, TRIM[0], 0, -0.337, -0.72);
  part(rig, new THREE.BoxGeometry(3.2, 0.5, 0.1), 0x18181c, 0, -0.62, -0.62); // fills below the lip

  // Bonnet: narrower at the nose, sloping down, in the car colour.
  const bonnetGeo = new THREE.BoxGeometry(1.5, 0.06, 0.6);
  { const p = bonnetGeo.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getZ(i) < 0) p.setX(i, p.getX(i) * 0.78); }
  const bonnet = part(rig, bonnetGeo, 0xcc2222, 0, -0.37, -1.3, -0.13);

  // Frame: slim A-pillars, header, mirror.
  for (const s of [-1, 1]) part(rig, new THREE.BoxGeometry(0.07, 1.3, 0.06), 0x1a1a1e, s * 1.2, 0.12, -1.0, 0, 0, s * 0.1);
  part(rig, new THREE.BoxGeometry(2.6, 0.12, 0.06), 0x1a1a1e, 0, 0.69, -1.0);
  // Mirror at x 0.46 so it stays clear of the centre HUD; the plane shows the rear camera, flipped left to right.
  part(rig, new THREE.BoxGeometry(0.02, 0.12, 0.02), 0x222226, 0.46, 0.62, -0.97);
  part(rig, new THREE.BoxGeometry(0.56, 0.19, 0.05), 0x1a1a1e, 0.46, 0.47, -0.95);
  const mirrorGeo = new THREE.PlaneGeometry(0.52, 0.147);
  { const uv = mirrorGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); }
  const mirrorMat = new THREE.MeshBasicMaterial({ color: 0x6a8aa0 });
  const mirror = new THREE.Mesh(mirrorGeo, mirrorMat); mirror.position.set(0.46, 0.47, -0.923); rig.add(mirror);

  // Dangling toy under the mirror: a pendulum.
  const toy = new THREE.Group(); toy.position.set(0.46, 0.36, -0.93); rig.add(toy);
  part(toy, new THREE.BoxGeometry(0.004, 0.12, 0.004), 0xdddddd, 0, -0.06, 0);
  part(toy, new THREE.OctahedronGeometry(0.03), 0xff5599, 0, -0.14, 0);

  // Dials with moving needles (inverse x scale keeps them round).
  const needles = [];
  const dials = [];
  for (const [kind, x] of [['speed', -0.3], ['rev', 0.3]]) {
    const root = new THREE.Group(); root.position.set(x, -0.305, -0.9); root.rotation.x = TILT; rig.add(root); dials.push(root);
    const tex = dialTexture(kind);
    const face = new THREE.CircleGeometry(0.085, 20);
    if (tex) root.add(new THREE.Mesh(face, new THREE.MeshBasicMaterial({ map: tex })));
    else part(root, face, 0x202428);
    part(root, new THREE.RingGeometry(0.085, 0.098, 20), 0x888890, 0, 0, 0.001);
    const pivot = new THREE.Group(); pivot.position.z = 0.004; root.add(pivot);
    const ng = new THREE.BoxGeometry(0.008, 0.07, 0.003); ng.translate(0, 0.035, 0);
    part(pivot, ng, 0xff4020);
    needles.push(pivot);
  }

  // Gear display, one tiny canvas.
  let gearCtx = null, gearTex = null, gearShown = 0;
  if (typeof document !== 'undefined') {
    const cv = document.createElement('canvas'); cv.width = 48; cv.height = 48;
    gearCtx = cv.getContext('2d');
    if (gearCtx) gearTex = new THREE.CanvasTexture(cv);
    if (gearTex) gearTex.colorSpace = THREE.SRGBColorSpace;
  }
  const gearRoot = new THREE.Group(); gearRoot.position.set(0, -0.26, -0.96); gearRoot.rotation.x = TILT; rig.add(gearRoot); dials.push(gearRoot);
  if (gearTex) gearRoot.add(new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.05), new THREE.MeshBasicMaterial({ map: gearTex })));
  else part(gearRoot, new THREE.PlaneGeometry(0.05, 0.05), 0xffaa30);

  // Warning lights.
  const lampDefs = [0xff3322, 0xffaa00, 0xff2222, 0x33ff66, 0x4488ff];
  const lamps = lampDefs.map((hex, i) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.011, 8), new THREE.MeshBasicMaterial({ color: hex }));
    m.position.set(-0.1 + i * 0.05, -0.323, -0.865); m.rotation.x = TILT; rig.add(m); return { m, c: new THREE.Color(hex) };
  });

  // Steering wheel.
  const wheelRoot = new THREE.Group(); wheelRoot.position.set(0, -0.37, -0.64); rig.add(wheelRoot);
  const tilt = new THREE.Group(); tilt.rotation.x = TILT; wheelRoot.add(tilt);
  const spin = new THREE.Group(); tilt.add(spin);
  part(spin, new THREE.TorusGeometry(0.15, 0.02, 5, 18), 0x1c1c20);
  part(spin, new THREE.BoxGeometry(0.15, 0.024, 0.012), 0x2a2a30, -0.075, 0, 0);
  part(spin, new THREE.BoxGeometry(0.15, 0.024, 0.012), 0x2a2a30, 0.075, 0, 0);
  part(spin, new THREE.BoxGeometry(0.024, 0.15, 0.012), 0x2a2a30, 0, -0.075, 0);
  part(spin, new THREE.CylinderGeometry(0.04, 0.045, 0.03, 10).rotateX(Math.PI / 2), 0x34343a);
  part(spin, new THREE.BoxGeometry(0.03, 0.026, 0.03), 0xffcc22, 0, 0.15, 0);

  // State.
  let st = 0, rpmS = 0.2, spd = 0, theta = 0, omega = 0, time = 0, gear = 1, carWidth = 1.8;
  const lampOn = [0, 0, 0, 0, 1];

  function setCar(carDef, hex) {
    const idx = carDef ? [...String(carDef.id)].reduce((a, ch) => a + ch.charCodeAt(0), 0) % DASH.length : 0;
    bake(bonnetGeo, hex ?? 0xcc2222); bake(dashGeo, DASH[idx]); bake(trimGeo, TRIM[idx]);
    carWidth = carDef?.stats?.width ?? 1.8; bonnet.scale.x = carWidth / 1.8;
  }
  setCar(null);

  function drawGear(g) {
    if (!gearCtx) return;
    gearCtx.fillStyle = '#101014'; gearCtx.fillRect(0, 0, 48, 48);
    gearCtx.fillStyle = '#ffaa30'; gearCtx.font = 'bold 38px sans-serif'; gearCtx.textAlign = 'center';
    gearCtx.fillText(String(g), 24, 38); gearTex.needsUpdate = true;
  }

  return {
    setCar,
    setMirror(tex) { mirrorMat.map = tex; mirrorMat.color.set(tex ? 0xffffff : 0x6a8aa0); mirrorMat.needsUpdate = true; },
    setVisible(v) { rig.visible = !!v; },
    update({ steer = 0, speed = 0, speed01 = 0, gas = 0, shake = 0, dt = 1 / 60 } = {}) {
      dt = clamp(dt, 0.001, 0.05); time += dt;
      const s01 = clamp(speed01, 0, 1.2);
      cockpitState.steer = steer; cockpitState.gas = gas; cockpitState.shake = shake;

      // Keep the cockpit the same size on screen whatever the fov and aspect.
      const t = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.tan(THREE.MathUtils.degToRad(35));
      const sx = clamp(camera.aspect / (16 / 9), 0.3, 1.7);
      rig.scale.set(sx * t, t, 1);
      for (const d of dials) d.scale.x = 1 / sx;
      wheelRoot.scale.x = 1 / sx;

      const v = 0.0006 + 0.0025 * s01 * s01 + 0.004 * shake;
      rig.position.set(noise(time) * v, noise(time * 1.3 + 5) * v, 0);

      const prev = st; st += (steer - st) * (1 - Math.exp(-12 * dt));
      spin.rotation.z = -st * 1.75;

      spd += (clamp(s01, 0, 1) - spd) * (1 - Math.exp(-14 * dt));
      needles[0].rotation.z = Math.PI / 2 - spd * Math.PI;
      gear = Math.min(5, 1 + Math.floor(s01 * 5));
      const frac = clamp(s01 * 5 - (gear - 1), 0, 1);
      rpmS += (0.25 + 0.6 * frac + 0.12 * gas - rpmS) * (1 - Math.exp(-10 * dt));
      needles[1].rotation.z = Math.PI / 2 - clamp(rpmS, 0, 1) * Math.PI;
      if (gear !== gearShown) { gearShown = gear; drawGear(gear); }

      lampOn[0] = shake > 0.6 ? 1 : 0;
      lampOn[1] = s01 > 0.92 && Math.sin(time * 12) > 0 ? 1 : 0;
      lampOn[2] = speed < 2 ? 1 : 0;
      lampOn[3] = s01 > 0.05 ? 1 : 0;
      for (let i = 0; i < 5; i++) lamps[i].m.material.color.copy(lamps[i].c).multiplyScalar(lampOn[i] ? 1 : 0.18);

      const acc = -30 * theta - 2.2 * omega - st * 12 - ((st - prev) / dt) * 0.04 + noise(time * 2) * shake * 40 + noise(time) * s01 * 3;
      omega += acc * dt; theta += omega * dt; theta = clamp(theta, -1.2, 1.2);
      toy.rotation.z = theta;
    },
  };
}
