import * as THREE from 'three';
import { cockpitState } from './cockpit.js';

const TAU = Math.PI * 2;
const LINES = 120, POOL = 128, STARS = 5, CRASH_T = 1.2, FREEZE = 0.06;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const noise = (t) => Math.sin(t * 37.1) * 0.5 + Math.sin(t * 61.7 + 1.3) * 0.3 + Math.sin(t * 23.3 + 0.7) * 0.2;
const rnd = (a, b) => a + Math.random() * (b - a);
const PARTY = [0xff4060, 0xffd040, 0x40d0ff, 0x60e060, 0xff80ff, 0xff9030];

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const FRAG = `
uniform sampler2D tDiffuse; uniform float uBlur, uFringe, uVig, uTintAmt, uFade, uFlash; uniform vec3 uTint;
varying vec2 vUv;
void main(){
  vec2 d = vUv - 0.5; float r2 = dot(d, d) * 2.0; float k = r2 * smoothstep(0.15, 0.7, r2);
  vec2 dir = d * uBlur * k; vec3 c = vec3(0.0);
  for (int i = 0; i < 7; i++) c += texture2D(tDiffuse, vUv - dir * (float(i) / 6.0)).rgb;
  c /= 7.0;
  vec2 fr = d * uFringe * k;
  c.r = 0.5 * c.r + 0.5 * texture2D(tDiffuse, vUv - dir * 0.5 - fr).r;
  c.b = 0.5 * c.b + 0.5 * texture2D(tDiffuse, vUv - dir * 0.5 + fr).b;
  float edge = smoothstep(0.3, 1.0, r2);
  c *= 1.0 - uVig * edge;
  c += uTint * uTintAmt * edge;
  c = c * (1.0 - uFade) + vec3(uFlash);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createEffects(renderer, scene, camera) {
  const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

  // Full-screen pass; falls back to plain rendering if it cannot be built.
  let target = null, quadScene = null, quadCam = null, U = null;
  try {
    target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
    U = { tDiffuse: { value: target.texture }, uBlur: { value: 0 }, uFringe: { value: 0 }, uVig: { value: 0.25 },
      uTintAmt: { value: 0 }, uFade: { value: 0 }, uFlash: { value: 0 }, uTint: { value: new THREE.Color(0.3, 0.7, 1) } };
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    const quad = new THREE.Mesh(tri, new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false }));
    quad.frustumCulled = false;
    quadScene = new THREE.Scene(); quadScene.add(quad);
    quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  } catch (e) { target = null; }

  // Rear-view mirror: a second camera looking backwards into a small linear target (same space as the main
  // scene target, so the final pass tone-maps and converts it with the rest of the picture).
  let mTarget = null, mCam = null, mOn = false, mTick = 0;
  const hid = [];
  try {
    mTarget = new THREE.WebGLRenderTarget(512, 144, { type: THREE.HalfFloatType });
    mCam = new THREE.PerspectiveCamera(55, 512 / 144, 0.3, 250);
  } catch (e) { mTarget = null; }

  function renderMirror() {
    mCam.position.copy(camera.position);
    mCam.rotation.set(-camera.rotation.x, camera.rotation.y + Math.PI, -camera.rotation.z, 'YXZ');
    // cockpit, speed lines, particles and stars are all camera children
    const ch = camera.children;
    for (let i = 0; i < ch.length; i++) { hid[i] = ch[i].visible; ch[i].visible = false; }
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(mTarget); renderer.render(scene, mCam); renderer.setRenderTarget(prev);
    for (let i = 0; i < ch.length; i++) ch[i].visible = hid[i];
  }

  // Speed lines: camera-space streaks flying towards the viewer.
  const lx = new Float32Array(LINES), ly = new Float32Array(LINES), lz = new Float32Array(LINES), lb = new Float32Array(LINES);
  const lpos = new Float32Array(LINES * 6), lcol = new Float32Array(LINES * 6);
  const respawn = (i, far) => {
    const a = rnd(0, TAU), r = rnd(2.5, 9);
    lx[i] = Math.cos(a) * r; ly[i] = Math.sin(a) * r * 0.7; lz[i] = far ? -rnd(1, 60) : -rnd(40, 60); lb[i] = rnd(0.4, 1);
  };
  for (let i = 0; i < LINES; i++) respawn(i, true);
  const lgeo = new THREE.BufferGeometry();
  lgeo.setAttribute('position', new THREE.BufferAttribute(lpos, 3));
  lgeo.setAttribute('color', new THREE.BufferAttribute(lcol, 3));
  const lines = new THREE.LineSegments(lgeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  lines.frustumCulled = false; lines.visible = false; camera.add(lines);

  // Particle pool (sparks, debris, confetti) and orbiting stars, all in camera space.
  const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), POOL);
  pm.frustumCulled = false; pm.visible = false; camera.add(pm);
  const white = new THREE.Color(1, 1, 1), col = new THREE.Color(), dummy = new THREE.Object3D();
  for (let i = 0; i < POOL; i++) { pm.setColorAt(i, white); pm.setMatrixAt(i, dummy.matrix); }
  const P = { x: new Float32Array(POOL), y: new Float32Array(POOL), z: new Float32Array(POOL), vx: new Float32Array(POOL), vy: new Float32Array(POOL),
    vz: new Float32Array(POOL), life: new Float32Array(POOL), size: new Float32Array(POOL), flat: new Float32Array(POOL), spin: new Float32Array(POOL), grav: new Float32Array(POOL) };
  let cursor = 0, pLive = false;
  const emit = (x, y, z, vx, vy, vz, life, size, hex, flat = 1, grav = 9) => {
    const i = cursor; cursor = (cursor + 1) % POOL;
    P.x[i] = x; P.y[i] = y; P.z[i] = z; P.vx[i] = vx; P.vy[i] = vy; P.vz[i] = vz; P.life[i] = life; P.size[i] = size; P.flat[i] = flat;
    P.spin[i] = rnd(0, TAU); P.grav[i] = grav; pm.setColorAt(i, col.set(hex)); pm.instanceColor.needsUpdate = true; pLive = true;
  };
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.2 : 0.5, a = (i / 10) * TAU + Math.PI / 2; i ? starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r) : starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const stars = new THREE.InstancedMesh(new THREE.ShapeGeometry(starShape), new THREE.MeshBasicMaterial({ color: 0xffe040, side: THREE.DoubleSide }), STARS);
  stars.frustumCulled = false; stars.visible = false; camera.add(stars);

  // State.
  let W = 1, H = 1, pr = Math.min(globalThis.devicePixelRatio || 1, 2), frameAcc = 0, frameN = 0, frameT = 0;
  let time = 0, fovBase = 70, kick = 0, impulse = 0, nudge = 0, flashSide = 0, flash = 0, flashWhite = 0, aliveK = 1, prevAlive = true;
  let roll = 0, pitch = 0, crashT = -1, freeze = 0, dir = 1, fade = 0, safeK = 0, boostK = 0;
  let zoomBlur = 0, draftK = 0;

  function reset() {
    crashT = -1; freeze = 0; impulse = 0; kick = 0; nudge = 0; flash = 0; flashWhite = 0; zoomBlur = 0; fade = 1;
    P.life.fill(0); pLive = true; stars.visible = false;
  }

  const crashBurst = () => {
    for (let i = 0; i < 28; i++) emit(rnd(-0.3, 0.3), rnd(-0.3, 0), rnd(-2, -1.4), rnd(-3, 3), rnd(1.5, 5), rnd(-2, 1), rnd(1.2, 1.9), rnd(0.05, 0.1), PARTY[i % 6], 1, 9);
    for (let i = 0; i < 28; i++) emit(rnd(-0.6, 0.6), rnd(0.2, 0.6), rnd(-2.5, -1.5), rnd(-1.5, 1.5), rnd(0.5, 2.5), rnd(-1, 1), rnd(1.8, 2.6), 0.03, PARTY[(i + 2) % 6], 0.2, 2);
  };

  function event(ev) {
    if (!ev) return;
    const side = ev.side || 1, pw = ev.power ?? 0.5;
    switch (ev.type) {
      case 'near': if (ev.count === false) break; kick = Math.max(kick, 2 + 3 * pw); nudge = -side * 0.1; flashSide = side; flash = 1; impulse = Math.max(impulse, 0.15); break;
      case 'scrape':
        impulse = Math.max(impulse, 0.35);
        for (let i = 0; i < 3; i++) emit(side * rnd(0.8, 1), rnd(-0.55, -0.4), -1.2, -side * rnd(0, 0.8), rnd(0.2, 1.5), rnd(5, 10), rnd(0.2, 0.4), 0.014, i % 2 ? 0xffd040 : 0xff8020, 1, 4);
        break;
      case 'bump':
        impulse = Math.max(impulse, 0.12 + 0.2 * (ev.power || 0)); kick = Math.max(kick, 1);
        for (let i = 0; i < 3; i++) emit(side * rnd(0.8, 1), rnd(-0.55, -0.4), -1.2, -side * rnd(0, 0.8), rnd(0.2, 1.5), rnd(5, 10), rnd(0.2, 0.4), 0.014, 0xffd040, 1, 4);
        break;
      case 'ram': kick = -6; impulse = Math.max(impulse, 0.9); zoomBlur = 1; break;
      case 'flip': kick = 8; impulse = 1; zoomBlur = 1; break;
      case 'crash':
        if (crashT >= 0) break;
        crashT = 0; freeze = FREEZE; dir = Math.random() < 0.5 ? -1 : 1; impulse = 1; flashWhite = 0.5; kick = 6; crashBurst(); break;
    }
  }

  function update({ speed01 = 0, boost = 0, alive = true, safe = 0, dt = 1 / 60, steer, gas, brake = 0, draft = 0 } = {}) {
    dt = clamp(dt, 0.001, 0.1); time += dt;
    const rm = mq && mq.matches ? 0.25 : 1;
    const s01 = clamp(speed01, 0, 1.1);
    if (alive && !prevAlive) reset();
    prevAlive = alive;
    steer = steer ?? cockpitState.steer; gas = gas ?? cockpitState.gas;

    // Frame-time watchdog: drop the pixel ratio if we stay slow.
    if (dt < 0.25) { frameAcc += dt; frameT += dt; frameN++; }
    if (frameT >= 2) { if (frameAcc / frameN > 0.02 && pr > 1) { pr = 1; resize(W, H); } frameAcc = frameT = frameN = 0; }

    aliveK += ((alive ? 1 : 0) - aliveK) * (1 - Math.exp(-6 * dt));
    boostK += (clamp(boost, 0, 1) - boostK) * (1 - Math.exp(-8 * dt));
    draftK += (clamp(draft, 0, 1) - draftK) * (1 - Math.exp(-5 * dt));
    safeK += ((safe > 0 ? Math.min(1, safe * 3) : 0) - safeK) * (1 - Math.exp(-10 * dt));
    if (freeze > 0) { freeze -= dt; } else if (crashT >= 0) crashT += dt;

    // Field of view: eased towards speed, plus a decaying kick.
    const fovT = 70 + 30 * Math.pow(s01, 1.2) + 10 * boostK;
    fovBase += (fovT - fovBase) * (1 - Math.exp(-4 * dt));
    kick *= Math.exp(-7 * dt);
    camera.fov = fovBase + kick * rm; camera.updateProjectionMatrix();

    // Camera offsets, added on top of what main set this frame.
    const k6 = 1 - Math.exp(-6 * dt);
    roll += (-steer * 0.045 * rm - roll) * k6;
    pitch += ((gas * 0.012 - brake * 0.03 + boostK * 0.01) * rm - pitch) * k6;
    impulse *= Math.exp(-6 * dt); nudge *= Math.exp(-8 * dt); flash *= Math.exp(-5 * dt); flashWhite *= Math.exp(-9 * dt); zoomBlur *= Math.exp(-5 * dt);
    fade = Math.max(0, fade - dt / 0.35);
    const sh = (s01 * s01 * 0.35 + impulse + boostK * 0.15 + (cockpitState.shake || 0) * 0.3) * rm * aliveK;
    let rz = roll, rx = pitch, ry = 0, dx = nudge * rm + noise(time) * sh * 0.012, dy = noise(time * 1.7 + 3) * sh * 0.012;
    rz += noise(time * 1.1 + 9) * sh * 0.004; rx += noise(time * 0.9 + 4) * sh * 0.003;
    if (crashT >= 0) {
      const p = Math.min(crashT / CRASH_T, 1), e = 1 - (1 - p) ** 3, ct = Math.min(crashT, 3);
      const full = rm === 1;
      rz += dir * ((full ? TAU * e : 0.25 * e) + 0.2 * p);
      rx += full ? Math.sin(ct * 11) * 0.22 * Math.exp(-ct * 3.2) - 0.05 * p : -0.03 * p;
      ry += full ? dir * Math.sin(ct * 7 + 1) * 0.18 * Math.exp(-ct * 2.5) : 0;
      dy += (full ? Math.abs(Math.sin(ct * 8)) * 0.9 * Math.exp(-ct * 3) : 0) - 0.25 * sstep(0, 1, p);
    }
    camera.rotation.z += rz; camera.rotation.x += rx; camera.rotation.y += ry;
    camera.translateX(dx); camera.translateY(dy);

    // Speed lines.
    const I = clamp(sstep(0.45, 1, s01) * 0.9 + boostK * 0.6 + draftK * 0.25, 0, 1.4) * aliveK;
    const fl = flash > 0.05;
    lines.visible = I > 0.02 || fl;
    if (lines.visible) {
      const n = I > 0.02 ? Math.floor(LINES * clamp(0.25 + I * 0.75, 0, 1)) : LINES;
      lgeo.setDrawRange(0, n * 2);
      const v = (20 + 80 * s01 + boostK * 30) * dt, len = 2 + 10 * s01 + boostK * 6;
      const tr = 0.75 + boostK * 0.25, tg = 0.85 - boostK * 0.2, tb = 1 - boostK * 0.6;
      for (let i = 0; i < n; i++) {
        lz[i] += v; if (lz[i] > -0.8) respawn(i, false);
        const z = lz[i], o = i * 6;
        lpos[o] = lx[i]; lpos[o + 1] = ly[i]; lpos[o + 2] = z;
        lpos[o + 3] = lx[i]; lpos[o + 4] = ly[i]; lpos[o + 5] = z - len;
        const ang = Math.hypot(lx[i], ly[i]) / -z;
        let g = lb[i] * sstep(0.18, 0.5, ang) * I;
        if (fl && lx[i] * flashSide > 0) g += lb[i] * flash * sstep(0.18, 0.5, ang) * 1.5;
        lcol[o] = tr * g; lcol[o + 1] = tg * g; lcol[o + 2] = tb * g;
        lcol[o + 3] = lcol[o] * 0.1; lcol[o + 4] = lcol[o + 1] * 0.1; lcol[o + 5] = lcol[o + 2] * 0.1;
      }
      lgeo.attributes.position.needsUpdate = true; lgeo.attributes.color.needsUpdate = true;
    }

    // Particles.
    if (pLive) {
      let any = false;
      for (let i = 0; i < POOL; i++) {
        if (P.life[i] <= 0) { dummy.scale.setScalar(0); dummy.position.set(0, 0, 0); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); pm.setMatrixAt(i, dummy.matrix); continue; }
        any = true; P.life[i] -= dt; P.vy[i] -= P.grav[i] * dt;
        P.x[i] += P.vx[i] * dt; P.y[i] += P.vy[i] * dt; P.z[i] += P.vz[i] * dt;
        P.spin[i] += dt * 6;
        dummy.position.set(P.x[i], P.y[i], P.z[i]); dummy.rotation.set(P.spin[i], P.spin[i] * 0.7, 0);
        dummy.scale.set(P.size[i], P.size[i] * P.flat[i], P.size[i]).multiplyScalar(Math.min(1, P.life[i] * 5));
        dummy.updateMatrix(); pm.setMatrixAt(i, dummy.matrix);
      }
      pm.instanceMatrix.needsUpdate = true; pm.visible = any; pLive = any;
    }
    // Stars circle above the view while the toy car lies dizzy.
    const starOn = crashT >= 0 && freeze <= 0 && crashT < 2;
    stars.visible = starOn;
    if (starOn) {
      const sc = 0.13 * Math.min(1, (2 - crashT) * 2) * Math.min(1, crashT * 8);
      for (let i = 0; i < STARS; i++) {
        const a = time * 4 + (i / STARS) * TAU;
        dummy.position.set(Math.cos(a) * 0.55, 0.38 + Math.sin(a) * 0.1, -1.6 + Math.sin(a) * 0.2);
        dummy.rotation.set(0, 0, time * 3 + i); dummy.scale.setScalar(sc * (0.8 + 0.2 * Math.sin(time * 9 + i)));
        dummy.updateMatrix(); stars.setMatrixAt(i, dummy.matrix);
      }
      stars.instanceMatrix.needsUpdate = true;
    }

    // Full-screen pass.
    if (U) {
      const bl = (0.12 * sstep(0.3, 1, s01) + 0.07 * boostK + 0.04 * draftK) * aliveK + zoomBlur * 0.15;
      U.uBlur.value = bl * (rm < 1 ? 0.3 : 1);
      U.uFringe.value = (0.004 * s01 + 0.004 * boostK + zoomBlur * 0.01) * rm * aliveK;
      U.uVig.value = 0.25 + (0.4 * s01 + 0.2 * boostK) * aliveK;
      const pulse = 0.5 + 0.5 * Math.sin(time * 6);
      U.uTintAmt.value = safeK * (0.12 + 0.12 * pulse);
      U.uFade.value = fade; U.uFlash.value = flashWhite;
    }
  }

  function render() {
    if (freeze > 0) return; // hold the last frame for the slapstick freeze
    if (mOn && mTarget && (mTick++ & 1) === 0) renderMirror();
    if (!target) { renderer.render(scene, camera); return; }
    renderer.setRenderTarget(target); renderer.render(scene, camera);
    renderer.setRenderTarget(null); renderer.render(quadScene, quadCam);
  }

  function resize(w, h) {
    W = w; H = h;
    renderer.setPixelRatio?.(pr); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    if (target) target.setSize(Math.max(1, Math.floor(w * pr)), Math.max(1, Math.floor(h * pr)));
  }

  return { event, update, render, resize, setMirror(on) { mOn = !!on; }, get mirrorTexture() { return mTarget && mTarget.texture; }, get mirrorTarget() { return mTarget; } };
}
