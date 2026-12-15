import { hash, rand } from './hash.js';

const STEP_M = 5, S_MIN = -500, SECTION = 250, FLAT = 300, RAMP = 300;
const BIOMES = ['mountain', 'desert', 'snow', 'city'];
const BLEND = 200;
const sm = (x) => x * x * (3 - 2 * x);

// Target curvature and slope of section i (before ramp and pull-back).
function sectionTarget(seed, i) {
  const r = rand(seed, i, 1), sign = rand(seed, i, 2) < 0.5 ? -1 : 1, m = rand(seed, i, 3);
  let k;
  if (r < 0.25) k = 0;
  else if (r < 0.65) k = sign / (800 + 700 * m);       // gentle sweep
  else if (r < 0.85) k = sign / (500 + 500 * m);
  else k = sign / (300 + 120 * m);                    // tight bend
  // S-bend: odd sections flip the sign of the previous one
  if (rand(seed, i, 4) < 0.25 && i > 0) k = -sectionTarget(seed, i - 1)[0] * (0.5 + 0.5 * m);
  const slope = rand(seed, i, 5) < 0.5 ? 0 : (rand(seed, i, 6) * 2 - 1) * 0.055;
  return [k, slope];
}

export function createRoad(seed) {
  seed = seed | 0;
  // node j is at s = S_MIN + j*STEP_M
  let cap = 4096, n = 0;
  let PX = new Float64Array(cap), PY = new Float64Array(cap), PZ = new Float64Array(cap);
  let HD = new Float64Array(cap), CV = new Float64Array(cap), SL = new Float64Array(cap);
  const tg = new Map();
  const target = (i) => { let t = tg.get(i); if (!t) { t = sectionTarget(seed, i); tg.set(i, t); if (tg.size > 64) tg.delete(tg.keys().next().value); } return t; };

  function grow() {
    cap *= 2;
    for (const [name, a] of [['PX', PX], ['PY', PY], ['PZ', PZ], ['HD', HD], ['CV', CV], ['SL', SL]]) {
      const b = new Float64Array(cap); b.set(a);
      if (name === 'PX') PX = b; else if (name === 'PY') PY = b; else if (name === 'PZ') PZ = b;
      else if (name === 'HD') HD = b; else if (name === 'CV') CV = b; else SL = b;
    }
  }
  // curvature and slope at node, given heading and height (pull-back terms)
  function fill(j, h, y) {
    const s = S_MIN + j * STEP_M;
    const f = s / SECTION, i = Math.floor(f), a = target(i), b = target(i + 1);
    const w = sm(f - i);
    const ramp = s <= FLAT ? 0 : s >= FLAT + RAMP ? 1 : sm((s - FLAT) / RAMP);
    CV[j] = ramp * (a[0] + (b[0] - a[0]) * w) - 0.0025 * h * ramp;
    SL[j] = ramp * (a[1] + (b[1] - a[1]) * w) - 0.0004 * y * ramp;
    HD[j] = h; PY[j] = y;
  }
  function extend(j) {
    if (n === 0) { PX[0] = 0; PZ[0] = -S_MIN; fill(0, 0, 0); n = 1; }
    while (n <= j) {
      if (n >= cap) grow();
      const p = n - 1, h0 = HD[p];
      // midpoint heading using this step's curvature at start
      const hm = h0 + CV[p] * STEP_M * 0.5;
      const h1 = h0 + CV[p] * STEP_M;
      PX[n] = PX[p] - Math.sin(hm) * STEP_M;
      PZ[n] = PZ[p] - Math.cos(hm) * STEP_M;
      fill(n, h1, PY[p] + SL[p] * STEP_M);
      n++;
    }
  }
  extend(1);

  function at(s, out = { px: 0, py: 0, pz: 0, heading: 0, pitch: 0, curve: 0 }) {
    if (s < S_MIN) s = S_MIN;
    const f = (s - S_MIN) / STEP_M, j = Math.floor(f);
    if (j + 1 >= n) extend(j + 1);
    const w = f - j, v = 1 - w;
    out.px = PX[j] * v + PX[j + 1] * w;
    out.py = PY[j] * v + PY[j + 1] * w;
    out.pz = PZ[j] * v + PZ[j + 1] * w;
    out.heading = HD[j] * v + HD[j + 1] * w;
    out.curve = CV[j] * v + CV[j + 1] * w;
    out.pitch = Math.atan(SL[j] * v + SL[j + 1] * w);
    return out;
  }

  // biome segments
  const bStart = [S_MIN - 100], bId = [Math.floor(rand(seed, 77) * 4)];
  function bExtend(s) {
    while (bStart[bStart.length - 1] <= s + 2500) {
      const i = bStart.length, prevLen = 1500 + 1000 * rand(seed, 90, i - 1);
      bStart.push(bStart[i - 1] + prevLen);
      bId.push((bId[i - 1] + 1 + hash(seed, 91, i) % 3) % 4);
    }
  }
  function segment(s) {
    bExtend(s);
    let lo = 0, hi = bStart.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bStart[m] <= s) lo = m; else hi = m - 1; }
    return lo;
  }
  function biome(s) {
    const i = segment(s), end = bStart[i + 1], d = end - s;
    if (d >= BLEND) return { id: BIOMES[bId[i]], next: BIOMES[bId[i]], mix: 0 };
    return { id: BIOMES[bId[i]], next: BIOMES[bId[i + 1]], mix: sm(1 - d / BLEND) };
  }
  function grip(s) {
    const i = segment(s), end = bStart[i + 1], d = end - s;
    const mix = d >= BLEND ? 0 : sm(1 - d / BLEND);
    const snow = (bId[i] === 2 ? 1 - mix : 0) + (bId[i + 1] === 2 ? mix : 0);
    return 1 - 0.25 * snow;
  }

  const tmp = { px: 0, py: 0, pz: 0, heading: 0, pitch: 0, curve: 0 };
  return {
    seed, at, biome, grip,
    toWorld(s, x, out = { x: 0, y: 0, z: 0 }) {
      const p = at(s, tmp), c = Math.cos(p.heading), n2 = Math.sin(p.heading);
      // heading 0 faces -z, positive turns left; right vector = (cos h, 0, -sin h)
      out.x = p.px + c * x; out.y = p.py; out.z = p.pz - n2 * x;
      return out;
    },
  };
}
