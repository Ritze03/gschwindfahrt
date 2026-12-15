import * as THREE from 'three';
import { strSeed, rand } from './hash.js';
import { HALF_ROAD, LANE_W, LANE_X } from './config.js';

// Streamed world: 100 m chunks of merged flat-shaded geometry, vertices local to the chunk origin.
let SEED = strSeed('gschwindfahrt-world'); // per world: set from road.seed in createWorld
const CH = 100, BACK = 150, AHEAD = 900, HALF = HALF_ROAD, LW = LANE_W;
const COLS = [0.6, 3, 9, 20, 40, 75, 120, 180, 250]; // ground columns, metres beyond the rail
const NC = COLS.length, NR = 10; // ground rows of 10 m per chunk
const IDS = ['mountain', 'desert', 'snow', 'city'];
const IDX = { mountain: 0, desert: 1, snow: 2, city: 3 };
const rgb = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const C = (h) => new THREE.Color(h);

const BIOME = {
  mountain: { ground: C(0x58a845), skyTop: C(0x3f86df), skyBot: C(0xbfe2ff), fog: C(0xbfe0f5), hemiS: C(0xe4f3ff), hemiG: C(0x4d7a3a), dir: C(0xfff0d0), hemiI: 2.0, dirI: 1.9, fogN: 120, fogF: 820, road: C(0x40434b), cloud: C(0xffffff), sun: C(0xfff6c8), sunR: 26, star: 0 },
  desert: { ground: C(0xe08a3c), skyTop: C(0x4a8fe0), skyBot: C(0xffdcaa), fog: C(0xf4c996), hemiS: C(0xfff0d8), hemiG: C(0xb0642c), dir: C(0xffd9a0), hemiI: 2.0, dirI: 2.0, fogN: 90, fogF: 760, road: C(0x4d4642), cloud: C(0xfff0e0), sun: C(0xfffae0), sunR: 32, star: 0 },
  snow: { ground: C(0xf2f6fb), skyTop: C(0x9fbbdc), skyBot: C(0xdce8f4), fog: C(0xd2dfec), hemiS: C(0xe0ecff), hemiG: C(0xb8c8dc), dir: C(0xd6e4ff), hemiI: 2.3, dirI: 1.4, fogN: 50, fogF: 620, road: C(0x59606c), cloud: C(0xf4f8ff), sun: C(0xffffff), sunR: 20, star: 0 },
  city: { ground: C(0x222840), skyTop: C(0x040818), skyBot: C(0x1b2a58), fog: C(0x141c3c), hemiS: C(0x8aa0e8), hemiG: C(0x3a4274), dir: C(0x8fa6ff), hemiI: 3.3, dirI: 1.2, fogN: 100, fogF: 720, road: C(0x2b2f3d), cloud: C(0x2a3566), sun: C(0xdfe8ff), sunR: 16, star: 1 },
};
const GC = IDS.map((i) => rgb(BIOME[i].ground)), FC = IDS.map((i) => rgb(BIOME[i].fog)), RC = IDS.map((i) => rgb(BIOME[i].road));
const ROCK = rgb(0x8a8f98), WHITE = rgb(0xf4f8ff), TRUNK = rgb(0x6b4a2e);
const GREENS = [0x2f8a3a, 0x287a45, 0x3a9a3a, 0x24703a].map(rgb);
const FIRS = [0x2f7a62, 0x276a56, 0x3b8a70].map(rgb);
const BLDG = [0x2b3350, 0x343c5e, 0x262c47, 0x3a2f55, 0x2a4058].map(rgb);
const WIN = [0xffd98a, 0xfff2b8, 0x8fd8ff, 0xffc070].map(rgb);
const NEON = [0xff2d95, 0x28e0ff, 0x7cff4a, 0xffb020].map(rgb);
const MESA = [0xc8602e, 0xe07a3c, 0xd9a05a, 0xb5502a].map(rgb);
const SIGNC = [0xf2c230, 0x2a62c4, 0xd0382a, 0xf0f0f0].map(rgb);

// ---- geometry builders: layer = {p:[], c:[]}; ref is a point inside the solid (orients the face)
function tri(L, a, b, c, col, k, ref) {
  const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
  const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (nx * (a[0] - ref[0]) + ny * (a[1] - ref[1]) + nz * (a[2] - ref[2]) < 0) { const t = b; b = c; c = t; }
  L.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  const r = col[0] * k, g = col[1] * k, bl = col[2] * k;
  L.c.push(r, g, bl, r, g, bl, r, g, bl);
}
function quad(L, a, b, c, d, col, k, ref) { tri(L, a, b, c, col, k, ref); tri(L, a, c, d, col, k, ref); }
const quadUp = (L, a, b, c, d, col, k) => quad(L, a, b, c, d, col, k, [a[0], a[1] - 1, a[2]]);
const FACES = [[0, 2, 6, 4], [1, 3, 7, 5], [0, 1, 5, 4], [2, 3, 7, 6], [0, 1, 3, 2], [4, 5, 7, 6]];
function solid(L, c8, col, k) { // corner i = ix + 2*iy + 4*iz
  const ref = [0, 0, 0];
  for (const c of c8) { ref[0] += c[0] / 8; ref[1] += c[1] / 8; ref[2] += c[2] / 8; }
  for (const f of FACES) quad(L, c8[f[0]], c8[f[1]], c8[f[2]], c8[f[3]], col, k, ref);
}
// box centred at (cx,cy,cz), half sizes along right/up/forward of heading h
function box(L, cx, cy, cz, hx, hy, hz, h, col, k = 1) {
  const co = Math.cos(h), si = Math.sin(h), c8 = [];
  for (let i = 0; i < 8; i++) {
    const sx = (i & 1) ? hx : -hx, sy = (i & 2) ? hy : -hy, sz = (i & 4) ? hz : -hz;
    c8.push([cx + co * sx - si * sz, cy + sy, cz - si * sx - co * sz]);
  }
  solid(L, c8, col, k);
}
function cone(L, cx, cy, cz, r, h, n, col, k, rot = 0, jit = null) {
  const apex = [cx, cy + h, cz], ref = [cx, cy + h * 0.4, cz];
  const pt = (i) => { const a = rot + (i % n) * 6.2832 / n, rj = r * (jit ? jit(i % n) : 1); return [cx + Math.cos(a) * rj, cy, cz + Math.sin(a) * rj]; };
  for (let i = 0; i < n; i++) tri(L, apex, pt(i), pt(i + 1), col, k, ref);
}
function frustum(L, cx, cy, cz, r0, r1, h, n, col, k, rot = 0) {
  const ref = [cx, cy + h / 2, cz], ring = (y, r) => Array.from({ length: n }, (_, i) => { const a = rot + i * 6.2832 / n; return [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]; });
  const b = ring(cy, r0), t = ring(cy + h, r1);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; quad(L, b[i], b[j], t[j], t[i], col, k, ref); if (i > 1) tri(L, t[0], t[i - 1], t[i], col, k, ref); }
}
function rock(L, cx, cy, cz, r, col, k, q) { // squashed jittered octahedron
  const v = (i, sgn) => { const j = 0.7 + 0.6 * q(i + (sgn > 0 ? 0 : 3)); return j * r * sgn; };
  const X = [cx + v(0, 1), cy + r * 0.45, cz], Xm = [cx - v(3, 1), cy + r * 0.45, cz];
  const top = [cx, cy + r * (0.6 + 0.8 * q(4)), cz], bot = [cx, cy - r * 0.3, cz];
  const Zp = [cx, cy + r * 0.4, cz + v(2, 1)], Zm = [cx, cy + r * 0.4, cz - v(5, 1)];
  const ref = [cx, cy + r * 0.4, cz], ring = [X, Zp, Xm, Zm];
  for (let i = 0; i < 4; i++) { tri(L, top, ring[i], ring[(i + 1) % 4], col, k, ref); tri(L, bot, ring[i], ring[(i + 1) % 4], col, k, ref); }

}
function hash32(a, b) { return Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 1, 0xc2b2ae35); }
function lcg(seed) { let s = seed | 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (v) => Math.min(1, Math.max(0, v));
function toGeo(L) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(L.p), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(L.c), 3));
  g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}
function vnoise(x) { const i = Math.floor(x), f = x - i, t = f * f * (3 - 2 * f); return rand(SEED, i, 77) * (1 - t) + rand(SEED, i + 1, 77) * t; }
const TMIN = [-0.25, -0.04, -0.05, 0], TMAX = [0.55, 0.06, 0.3, 0], NA = [1.2, 1, 0.7, 0];
function nodeH(rowG, col, sd, w) { // ground height relative to the road, a pure function of the global row
  const d = COLS[col], tn = vnoise(rowG / 16 + sd * 31);
  let slope = 0, na = 0;
  for (let i = 0; i < 4; i++) { slope += w[i] * (TMIN[i] + (TMAX[i] - TMIN[i]) * tn); na += w[i] * NA[i]; }
  let h = slope * Math.max(0, d - 3) + (rand(SEED, rowG, col * 2 + (sd > 0 ? 1 : 0), 5) - 0.5) * 2 * Math.min(d * 0.12, 6) * na;
  h = Math.max(-40, Math.min(110, h));
  return (d <= 3 ? Math.min(h, 0) : h) - 0.35;
}

// Largest |x| (m) the ground may reach on this side: on the inside of a bend stay well within the radius.
export function groundReach(curve, sg, far = 1e9) {
  return sg * curve < 0 ? Math.min(far, 0.8 / Math.max(Math.abs(curve), 1e-9)) : far;
}
function colH(h, r, d) { // ground height at row r, distance d beyond the rail
  let j = 0; while (j < NC - 2 && d > COLS[j + 1]) j++;
  const tc = clamp01((d - COLS[j]) / (COLS[j + 1] - COLS[j]));
  return h[r * NC + j] * (1 - tc) + h[r * NC + j + 1] * tc;
}

export function createWorld(scene, road) {
  SEED = hash32(strSeed('gschwindfahrt-world'), road.seed | 0);
  const root = new THREE.Group(); scene.add(root);
  const mat = (M, o) => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, ...o });
  const M = {
    ground: mat(), road: mat(), props: mat(),
    marks: new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  };
  const tmp = { x: 0, y: 0, z: 0 };
  const chunks = new Map();

  function buildChunk(ci) {
    const c0 = ci * CH, o = road.at(c0), ox = o.px, oy = o.py, oz = o.pz;
    const Lg = { p: [], c: [] }, Lr = { p: [], c: [] }, Lm = { p: [], c: [] }, Lp = { p: [], c: [] }, Lw = { p: [], c: [] };
    const rr = (a, b) => rand(SEED, ci, a, b);
    const P = (s, x, y = 0) => { road.toWorld(s, x, tmp); return [tmp.x - ox, tmp.y - oy + y, tmp.z - oz]; };
    const head = (s) => road.at(s).heading;

    // biome weights per 10 m row
    const W = [];
    for (let r = 0; r <= NR; r++) {
      const b = road.biome(c0 + r * 10), w = [0, 0, 0, 0];
      w[IDX[b.id]] += 1 - b.mix; w[IDX[b.next]] += b.mix; W.push(w);
    }
    const pick = (s, q) => { const w = W[Math.min(NR, Math.max(0, Math.round((s - c0) / 10)))]; let a = 0; for (let i = 0; i < 4; i++) { a += w[i]; if (q < a) return i; } return IDX.mountain; };

    // ground
    const H = [new Float64Array((NR + 1) * NC), new Float64Array((NR + 1) * NC)];
    for (let sd = 0; sd < 2; sd++) for (let r = 0; r <= NR; r++) for (let c = 0; c < NC; c++) H[sd][r * NC + c] = nodeH(ci * NR + r, c, sd ? 1 : -1, W[r]);
    const gAt = (s, x) => {
      const sd = x < 0 ? 0 : 1, d = Math.min(Math.abs(x), lim(s, sd ? 1 : -1)) - HALF;
      const r = Math.min(Math.max((s - c0) / 10, 0), NR - 1e-6), r0 = Math.floor(r), tr = r - r0;
      return colH(H[sd], r0, d) * (1 - tr) + colH(H[sd], r0 + 1, d) * tr;
    };
    const lim = (s, sg) => Math.max(HALF + COLS[0], groundReach(road.at(s).curve, sg));
    for (let sd = 0; sd < 2; sd++) {
      const sg = sd ? 1 : -1, V = [];
      for (let r = 0; r <= NR; r++) {
        V.push([]);
        const reach = lim(c0 + r * 10, sg) - HALF; // columns beyond it collapse onto it, so the ground never folds over the road
        for (let c = 0; c < NC; c++) { const d = Math.min(COLS[c], reach); V[r].push(P(c0 + r * 10, sg * (HALF + d), d < COLS[c] ? colH(H[sd], r, d) : H[sd][r * NC + c])); }
      }
      for (let r = 0; r < NR; r++) for (let c = 0; c < NC - 1; c++) {
        const w = W[r], hq = (H[sd][r * NC + c] + H[sd][r * NC + c + 1]) * 0.5;
        let col = [0, 0, 0];
        for (let i = 0; i < 4; i++) { col[0] += w[i] * GC[i][0]; col[1] += w[i] * GC[i][1]; col[2] += w[i] * GC[i][2]; }
        if (w[0] > 0) { col = mixc(col, ROCK, clamp01((hq - 16) / 20) * w[0]); col = mixc(col, WHITE, clamp01((hq - 50) / 20) * w[0]); }
        const fog = [0, 0, 0]; for (let i = 0; i < 4; i++) { fog[0] += w[i] * FC[i][0]; fog[1] += w[i] * FC[i][1]; fog[2] += w[i] * FC[i][2]; }
        col = mixc(col, [fog[0] * 0.85, fog[1] * 0.85, fog[2] * 0.85], clamp01((c + 1 - 5) / 3));
        const k = 0.86 + 0.28 * rand(SEED, ci * NR + r, c * 2 + sd, 9);
        quadUp(Lg, V[r][c], V[r][c + 1], V[r + 1][c + 1], V[r + 1][c], col, k);
      }
    }

    // road surface
    const RX = [-HALF - 1.4, -HALF, -1.5 * LW, -LW / 2, LW / 2, 1.5 * LW, HALF, HALF + 1.4];
    for (let i = 0; i < 20; i++) {
      const s0 = c0 + i * 5, s1 = s0 + 5, w = W[Math.min(NR, Math.round((i * 5 + 2.5) / 10))];
      const base = [0, 0, 0]; for (let j = 0; j < 4; j++) { base[0] += w[j] * RC[j][0]; base[1] += w[j] * RC[j][1]; base[2] += w[j] * RC[j][2]; }
      for (let j = 0; j < RX.length - 1; j++) {
        const sh = j === 0 || j === RX.length - 2;
        const k = (sh ? 0.8 : 0.9) + 0.2 * rand(SEED, ci * 20 + i, j, 11);
        quadUp(Lr, P(s0, RX[j]), P(s0, RX[j + 1]), P(s1, RX[j + 1]), P(s1, RX[j]), base, k);
      }
    }

    // lane marks (raised 0.03, polygonOffset in the material)
    const WH = rgb(0xf0f0e8), YE = rgb(0xf2c230);
    const strip = (xc, wd, col) => { for (let i = 0; i < 20; i++) { const s0 = c0 + i * 5, s1 = s0 + 5; quadUp(Lm, P(s0, xc - wd / 2, 0.03), P(s0, xc + wd / 2, 0.03), P(s1, xc + wd / 2, 0.03), P(s1, xc - wd / 2, 0.03), col, 1); } };
    strip(-HALF + 0.5, 0.25, WH); strip(HALF - 0.5, 0.25, WH); strip(-LW / 2 - 0.15, 0.14, YE); strip(-LW / 2 + 0.15, 0.14, YE);
    for (let s = Math.ceil(c0 / 12) * 12; s < c0 + CH; s += 12) for (const xc of [-1.5 * LW, LW / 2, 1.5 * LW]) for (let q = 0; q < 2; q++) {
      const a = s + q * 2.25, b = a + 2.25, wd = 0.09;
      quadUp(Lm, P(a, xc - wd, 0.03), P(a, xc + wd, 0.03), P(b, xc + wd, 0.03), P(b, xc - wd, 0.03), WH, 1);
    }

    // guard rails: kerb, W-beam, posts, reflectors
    const RAILC = rgb(0xbfc5cc), POSTC = rgb(0x4d5762), KERB = rgb(0x6c7078);
    const sweep = (L, s0, s1, xa, xb, ya, yb, col, k) => solid(L, [P(s0, xa, ya), P(s0, xb, ya), P(s0, xa, yb), P(s0, xb, yb), P(s1, xa, ya), P(s1, xb, ya), P(s1, xa, yb), P(s1, xb, yb)], col, k);
    for (const sg of [-1, 1]) {
      for (let i = 0; i < 20; i++) {
        const s0 = c0 + i * 5, s1 = s0 + 5;
        sweep(Lp, s0, s1, sg * HALF, sg * (HALF + 0.2), 0.45, 0.85, RAILC, 0.9 + 0.1 * (i & 1));
        sweep(Lp, s0, s1, sg * (HALF - 0.2), sg * (HALF + 0.2), 0, 0.2, KERB, 1);
      }
      for (let s = c0; s < c0 + CH; s += 4) {
        const p = P(s, sg * (HALF + 0.38), 0.3);
        box(Lp, p[0], p[1], p[2], 0.07, 0.65, 0.07, head(s), POSTC, 1);
      }
      for (let s = c0 + 2; s < c0 + CH; s += 8) {
        const p = P(s, sg * (HALF - 0.03), 0.66);
        box(Lw, p[0], p[1], p[2], 0.04, 0.08, 0.12, head(s), sg > 0 ? [1, 1, 0.9] : [1, 0.45, 0.05], 1);
      }
    }

    // props
    const place = (s, x, sink = 0.3) => { x = Math.sign(x) * Math.min(Math.abs(x), lim(s, Math.sign(x))); const p = P(s, x, gAt(s, x) - sink); return [p[0], p[1], p[2], head(s)]; };
    const pine = (s, x, sc, q, snowy) => {
      const [X, Y, Z] = place(s, x, 0.8), col = (snowy ? FIRS : GREENS)[Math.floor(q * 7) % (snowy ? 3 : 4)];
      box(Lp, X, Y + 0.7 * sc, Z, 0.22 * sc, 0.7 * sc, 0.22 * sc, 0, TRUNK, 1);
      const T = [[1.7, 2.6, 1.2], [1.35, 2.2, 2.8], [0.95, 1.9, 4.2]];
      T.forEach(([r, h, y], i) => {
        cone(Lp, X, Y + y * sc, Z, r * sc, h * sc, 6, col, 0.9 + 0.1 * i, q * 3 + i);
        if (snowy) cone(Lp, X, Y + (y + h * 0.45) * sc, Z, r * sc * 0.55 * 1.08, h * sc * 0.55, 6, WHITE, 1, q * 3 + i);
      });
    };
    const mkRock = (s, x, r, q, col) => { const [X, Y, Z] = place(s, x, 0.2 + 0.45 * r); const f = lcg(Math.floor(q * 1e6)); rock(Lp, X, Y, Z, r, col, 0.85 + 0.3 * q, () => f()); };
    const cactus = (s, x, q) => {
      const [X, Y, Z, h] = place(s, x), g = rgb(0x4f9a4a), t = 1.6 + q * 2;
      box(Lp, X, Y + t, Z, 0.28, t, 0.28, h, g, 1);
      box(Lp, X + 0.6, Y + t * 0.9, Z, 0.34, 0.12, 0.14, h, g, 1);
      box(Lp, X + 0.85, Y + t * 1.15, Z, 0.12, 0.45, 0.14, h, g, 1);
      box(Lp, X - 0.6, Y + t * 0.7, Z, 0.34, 0.12, 0.14, h, g, 1);
      box(Lp, X - 0.85, Y + t * 0.95, Z, 0.12, 0.4, 0.14, h, g, 1);
    };
    const tuft = (s, x, col, q) => { const [X, Y, Z] = place(s, x, 0.1); cone(Lp, X, Y, Z, 0.5 + q * 0.5, 0.7 + q * 0.6, 5, col, 0.9 + 0.2 * q, q * 6); };
    const mesa = (s, x, q) => {
      const [X, Y, Z] = place(s, x, 2), rad = 18 + q * 30, hh = 20 + q * 35, col = MESA[Math.floor(q * 40) % 4];
      frustum(Lp, X, Y, Z, rad * 1.3, rad, hh * 0.6, 7, col, 0.95, q * 5);
      frustum(Lp, X, Y + hh * 0.6, Z, rad * 1.0, rad * 0.9, hh * 0.4, 7, MESA[Math.floor(q * 90) % 4], 1.05, q * 5);
    };
    const peak = (s, x, q) => {
      const rad = 45 + q * 50, sink = 0.5 * rad, hh = 70 + q * 90, [X, Y, Z] = place(s, x, sink), jit = (i) => 0.85 + 0.3 * rand(SEED, ci * 13 + i, Math.floor(s), 3);
      cone(Lp, X, Y, Z, rad, hh + sink, 7, rgb(0x7d838e), 0.9 + 0.2 * q, q * 2, jit);
      cone(Lp, X, Y + sink + hh * 0.62, Z, rad * 0.38 * 1.06, hh * 0.38, 7, WHITE, 1, q * 2, jit);
    };
    const windows = (bx, by, bz, hx, hy, hz, h, sg, f) => { // separate lit windows on the road-facing and the viewer-facing wall
      const co = Math.cos(h), si = Math.sin(h), R = [co, -si], F = [-si, -co];
      const strip = (cx, cz, ux, uz, nx, nz, u0, u1, y, col) => { // from u0 to u1 along (ux,uz), normal (nx,nz) points out
        const a = [cx + ux * u0 + nx * 0.06, y - 0.6, cz + uz * u0 + nz * 0.06], b = [cx + ux * u1 + nx * 0.06, y - 0.6, cz + uz * u1 + nz * 0.06];
        quad(Lw, a, b, [b[0], y + 0.6, b[2]], [a[0], y + 0.6, a[2]], col, 0.6, [cx - nx, y, cz - nz]);
      };
      const wall = (cx, cz, ux, uz, nx, nz, half, y) => {
        for (let u = -half + 1.6; u <= half - 1.6; u += 2.6) if (f() < 0.4) strip(cx, cz, ux, uz, nx, nz, u - 0.65, u + 0.65, y, WIN[Math.floor(f() * 4)]);
      };
      for (let y = 2.5; y < hy * 2 - 1.5; y += 3.4) {
        wall(bx - sg * R[0] * hx, bz - sg * R[1] * hx, F[0], F[1], -sg * R[0], -sg * R[1], hz, by - hy + y);
        wall(bx - F[0] * hz, bz - F[1] * hz, R[0], R[1], -F[0], -F[1], hx, by - hy + y);
      }
    };
    const building = (s, sg, x0, hxMax, hMin, hMax, key) => {
      const f = lcg(hash32(ci, key)), hx = 4 + f() * (hxMax - 4), hz = 5 + f() * 5, hh = hMin + f() * (hMax - hMin);
      if (f() < 0.12) return;
      const x = sg * (x0 + hx), p = P(s, x, 0), h = head(s), by = p[1] - 0.35 + hh / 2;
      box(Lp, p[0], by, p[2], hx, hh / 2 + 0.35, hz, h, BLDG[Math.floor(f() * 5)], 1);
      windows(p[0], by, p[2], hx, hh / 2, hz, h, sg, f);
      if (f() < 0.4) box(Lw, p[0], by + hh / 2 + 3, p[2], 0.12, 3, 0.12, h, [1, 0.15, 0.1], 1);
    };
        const neon = (s, sg, q) => {
      const x = sg * (HALF + 4 + q * 8), p = P(s, x, 0), h = head(s), col = NEON[Math.floor(q * 40) % 4], yb = 5 + q * 4;
      box(Lp, p[0], p[1] + yb / 2, p[2], 0.15, yb / 2, 0.15, h, POSTC, 1);
      box(Lp, p[0], p[1] + yb + 1.4, p[2], 3.3, 1.5, 0.1, h, [0.03, 0.03, 0.06], 1);
      const f = [-Math.sin(h), -Math.cos(h)];
      box(Lw, p[0] - f[0] * 0.16, p[1] + yb + 1.4, p[2] - f[1] * 0.16, 3.0, 1.2, 0.04, h, col, 1);
    };
    const lamp = (s, sg) => {
      const p = P(s, sg * (HALF + 2.7), 0), h = head(s), co = Math.cos(h), si = Math.sin(h);
      box(Lp, p[0], p[1] + 3.8, p[2], 0.12, 3.8, 0.12, h, POSTC, 1);
      box(Lp, p[0] - sg * co * 1.0, p[1] + 7.2, p[2] + sg * si * 1.0, 1.1, 0.08, 0.1, h, POSTC, 1);
      box(Lw, p[0] - sg * co * 2.0, p[1] + 7.05, p[2] + sg * si * 2.0, 0.5, 0.06, 0.25, h, rgb(0xffe7a0), 1);
    };
    const gantry = (s) => {
      const h = head(s), f = [-Math.sin(h), -Math.cos(h)];
      for (const sg of [-1, 1]) { const p = P(s, sg * (HALF + 2.8), 0); box(Lp, p[0], p[1] + 4.6, p[2], 0.35, 4.6, 0.35, h, POSTC, 1); }
      const m = P(s, 0, 8.8); box(Lp, m[0], m[1], m[2], HALF + 3.1, 0.4, 0.3, h, rgb(0x8c96a2), 1);
      [LANE_X[1], LANE_X[3]].forEach((x, i) => {
        const p = P(s, x, 7.6);
        box(Lp, p[0], p[1], p[2], 2.3, 0.8, 0.07, h, i ? rgb(0x1f4fa0) : rgb(0x1f6f4a), 1);
        for (let j = 0; j < 3; j++) { const q = P(s, x + (j - 1) * 1.1, 7.6); box(Lw, q[0] - f[0] * 0.1, q[1], q[2] - f[1] * 0.1, 0.5, 0.12, 0.02, h, [0.95, 0.95, 0.95], 1); }
      });
    };
    const gate = (s) => {
      const h = head(s);
      for (const sg of [-1, 1]) { const p = P(s, sg * (HALF + 5.2), 0); box(Lp, p[0], p[1] + 7, p[2], 2.7, 8, 5.5, h, rgb(0x777d88), 0.95); }
      const m = P(s, 0, 12); box(Lp, m[0], m[1], m[2], HALF + 7.95, 3.5, 5.8, h, rgb(0x6c727d), 1);
    };

    // tunnel gates sit in mountain chunks; keep roadside props off their side walls (also from the neighbouring chunks' gates)
    const gateAt = (cj) => {
      if (rand(SEED, cj, 910, 1) >= 0.09) return null;
      const s = cj * CH + 40 + rand(SEED, cj, 910, 0) * 50, b = road.biome(cj * CH + Math.round((s - cj * CH) / 10) * 10);
      return (b.id === 'mountain' ? 1 - b.mix : 0) + (b.next === 'mountain' ? b.mix : 0) > 0.8 ? s : null;
    };
    const gates = [gateAt(ci - 1), gateAt(ci), gateAt(ci + 1)].filter((g) => g !== null);
    const nearGate = (s) => gates.some((g) => Math.abs(s - g) < 8);

    // placement
    for (let sd = 0; sd < 2; sd++) {
      const sg = sd ? 1 : -1;
      for (let k = 0; k < 17; k++) {
        const id = k * 2 + sd, s = c0 + k * 6 + 1 + rr(id, 1) * 4, b = pick(s, rr(id, 2)), q = rr(id, 3), v = rr(id, 4), e = rr(id, 5);
        if (nearGate(s)) continue;
        if (b === 0) {
          if (q < 0.5) { const sc = 0.8 + v * 0.9; pine(s, sg * (HALF + 2.4 + 1.7 * sc + e * e * 30), sc, e, false); }
          else if (q < 0.6) mkRock(s, sg * (HALF + 3.5 + e * 10), 0.7 + v * 1.4, e, ROCK);
          else if (q < 0.78) tuft(s, sg * (HALF + 2.8 + e * 6), GREENS[Math.floor(v * 4)], e);
        } else if (b === 1) {
          if (q < 0.18) cactus(s, sg * (HALF + 3 + e * 30), v);
          else if (q < 0.4) mkRock(s, sg * (HALF + 3.5 + e * 14), 0.6 + v * 1.8, e, MESA[Math.floor(v * 4)]);
          else if (q < 0.62) tuft(s, sg * (HALF + 2.8 + e * 12), rgb(0x9c7a3a), e);
        } else if (b === 2) {
          if (q < 0.5) { const sc = 0.8 + v * 0.9; pine(s, sg * (HALF + 2.4 + 1.7 * sc + e * e * 30), sc, e, true); }
          else if (q < 0.6) mkRock(s, sg * (HALF + 3.5 + e * 10), 0.7 + v, e, rgb(0x9aa5b5));
          else if (q < 0.75) { const [X, Y, Z] = place(s, sg * (HALF + 3 + e * 8), 0.3); cone(Lp, X, Y, Z, 1.6, 0.8, 5, WHITE, 0.95, e * 5); }
        }
      }
      // far layer every ~20 m
      for (let k = 0; k < 5; k++) {
        const id = 100 + k * 2 + sd, s = c0 + k * 20 + rr(id, 1) * 18, b = pick(s, rr(id, 2)), q = rr(id, 3), v = rr(id, 4), e = rr(id, 5);
        if (b === 0) { if (q < 0.6) pine(s, sg * (50 + e * 110), 1.6 + v * 1.2, e, false); if (q > 0.85) peak(s, sg * (120 + e * 120), v); }
        else if (b === 1) { if (q < 0.4) mesa(s, sg * (70 + e * 150), v); else if (q < 0.6) cactus(s, sg * (45 + e * 60), v); }
        else if (b === 2) { if (q < 0.65) pine(s, sg * (45 + e * 110), 1.5 + v * 1.4, e, true); if (q > 0.9) peak(s, sg * (130 + e * 100), v); }
      }
      // city
      for (let k = 0; k < 4; k++) {
        const s = c0 + 12.5 + k * 25, key = k * 8 + sd;
        if (W[Math.round((s - c0) / 10)][3] > 0.5) building(s, sg, HALF + 3.6, 9, 15, 70, key);
        if (W[Math.round((s - c0) / 10)][3] > 0.5) building(s, sg, 38, 12, 25, 100, key + 4);
      }
      for (let k = 0; k < 2; k++) { const s = c0 + 25 + k * 50; if (W[Math.round((s - c0) / 10)][3] > 0.5) building(s, sg, 70, 16, 50, 130, 40 + k * 2 + sd); }
    }
    for (let s = c0 + 20 * 0; s < c0 + CH; s += 40) { const w3 = W[Math.round((s - c0) / 10)][3]; if (w3 > 0.5) { lamp(s + 5, 1); lamp(s + 25, -1); } }
    for (let k = 0; k < 5; k++) { const s = c0 + k * 20 + 6 + rr(300 + k, 0) * 10, w3 = W[Math.round((s - c0) / 10)][3]; if (w3 > 0.5 && rr(300 + k, 1) < 0.45) neon(s, rr(300 + k, 2) < 0.5 ? -1 : 1, rr(300 + k, 3)); }
    if (rr(900, 0) < 0.3) gantry(c0 + 15 + rr(900, 1) * 60);
    { const g = gateAt(ci); if (g !== null) gate(g); }
    for (let k = 0; k < 2; k++) {
      if (rr(920 + k, 0) > 0.6) continue;
      const s = c0 + 8 + rr(920 + k, 1) * 84, sg = rr(920 + k, 2) < 0.5 ? -1 : 1;
      if (nearGate(s)) continue;
      const p = P(s, sg * (HALF + 2.7), 0), h = head(s), f = [-Math.sin(h), -Math.cos(h)];
      box(Lp, p[0], p[1] + 1.2, p[2], 0.05, 1.2, 0.05, h, POSTC, 1);
      box(Lp, p[0], p[1] + 2.9, p[2], 0.75, 0.75, 0.04, h, SIGNC[Math.floor(rr(920 + k, 3) * 4)], 1);
      box(Lw, p[0] - f[0] * 0.07, p[1] + 2.9, p[2] - f[1] * 0.07, 0.35, 0.35, 0.02, h, [0.05, 0.05, 0.08], 1);
    }
    if (!nearGate(c0)) { // hectometre post, kilometre post every 1000 m
      const km = ci % 10 === 0, p = P(c0, HALF + 2.6, 0), h = head(c0);
      box(Lp, p[0], p[1] + (km ? 0.9 : 0.55), p[2], km ? 0.22 : 0.12, km ? 0.9 : 0.55, 0.06, h, [0.9, 0.9, 0.9], 1);
      box(Lp, p[0], p[1] + (km ? 1.6 : 0.9), p[2], km ? 0.23 : 0.13, km ? 0.25 : 0.12, 0.07, h, km ? [0.85, 0.1, 0.1] : [0.1, 0.1, 0.1], 1);
    }

    const g = new THREE.Group(); g.position.set(ox, oy, oz);
    for (const [L, m] of [[Lg, M.ground], [Lr, M.road], [Lm, M.marks], [Lp, M.props], [Lw, M.glow]]) {
      if (!L.p.length) continue;
      const mesh = new THREE.Mesh(toGeo(L), m); mesh.matrixAutoUpdate = false; mesh.updateMatrix(); g.add(mesh);
    }
    root.add(g);
    return g;
  }

  // ---- sky, lights, particles
  const skyU = { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() } };
  const sky = new THREE.Group(); sky.frustumCulled = false; root.add(sky);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 16, 10), new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    vertexShader: 'varying float vy; void main(){ vy = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying float vy; void main(){ gl_FragColor = vec4(mix(bot, top, pow(clamp(vy,0.0,1.0),0.55)),1.0);\n#include <colorspace_fragment>\n }',
  }));
  dome.renderOrder = -3; dome.frustumCulled = false; sky.add(dome);
  const sunMat = new THREE.MeshBasicMaterial({ fog: false, depthTest: false, depthWrite: false });
  const sun = new THREE.Mesh(new THREE.CircleGeometry(1, 20), sunMat); sun.renderOrder = -2; sun.frustumCulled = false; sky.add(sun);
  const starPos = new Float32Array(300 * 3);
  for (let i = 0; i < 300; i++) { const a = rand(SEED, i, 1) * 6.2832, e = 0.08 + rand(SEED, i, 2) * 1.4, r = 380; starPos.set([Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r], i * 3); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, blending: THREE.AdditiveBlending, fog: false, depthWrite: false }); // not transparent: drawn with the opaque pass in renderOrder, behind everything solid (depth test on)
  const stars = new THREE.Points(sg, starMat); stars.renderOrder = -2; stars.frustumCulled = false; sky.add(stars);
  const cloudMat = new THREE.MeshBasicMaterial({ fog: false, depthTest: false, depthWrite: false });
  const clouds = new THREE.Group(); clouds.renderOrder = -1; sky.add(clouds);
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7 + rand(SEED, i, 3) * 0.5, d = 220 + rand(SEED, i, 4) * 120, cl = new THREE.Group();
    for (let j = 0; j < 3; j++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 0), cloudMat);
      m.scale.set(26 + rand(SEED, i, 10 + j) * 18, 6 + rand(SEED, i, 20 + j) * 4, 14); m.position.set((j - 1) * 24, rand(SEED, i, 30 + j) * 4, 0); m.renderOrder = -1; cl.add(m);
    }
    cl.position.set(Math.cos(a) * d, 70 + rand(SEED, i, 5) * 50, Math.sin(a) * d); cl.rotation.y = Math.PI / 2 - a; clouds.add(cl);
  }
  const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 2); const dirL = new THREE.DirectionalLight(0xffffff, 1.8); dirL.position.set(30, 60, 25);
  root.add(hemi, dirL);
  const fog = new THREE.Fog(0xbfe0f5, 100, 800); scene.fog = fog; scene.background = new THREE.Color(0xbfe0f5);
  const SN = 450, snowPos = new Float32Array(SN * 3), snowBase = new Float32Array(SN * 3);
  for (let i = 0; i < SN; i++) snowBase.set([rand(SEED, i, 41) * 60, rand(SEED, i, 42) * 28, rand(SEED, i, 43) * 60], i * 3);
  const snowG = new THREE.BufferGeometry(); snowG.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snowMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.15, transparent: true, depthWrite: false, fog: false });
  const snow = new THREE.Points(snowG, snowMat); snow.frustumCulled = false; root.add(snow);

  const cA = new THREE.Color(), cB = new THREE.Color();
  const lerpKey = (out, key, A, B, m) => out.copy(A[key]).lerp(B[key], m);
  const wrap = (v, n) => ((v % n) + n) % n;

  function update(s, time) {
    const p = road.at(s);
    // streaming
    const lo = Math.floor((s - BACK) / CH), hi = Math.floor((s + AHEAD) / CH);
    for (const [ci, g] of chunks) if (ci < lo || ci > hi) { root.remove(g); g.children.forEach((m) => m.geometry.dispose()); chunks.delete(ci); }
    let missing = 0; for (let ci = lo; ci <= hi; ci++) if (!chunks.has(ci)) missing++;
    let budget = missing > (hi - lo + 1) / 2 ? 999 : 1; // first fill at once, then one chunk per frame
    const mid = Math.min(hi, Math.max(lo, Math.floor(s / CH)));
    for (let d = 0; d <= hi - lo && budget > 0; d++) for (const ci of d ? [mid + d, mid - d] : [mid]) {
      if (ci < lo || ci > hi || chunks.has(ci) || budget <= 0) continue;
      chunks.set(ci, buildChunk(ci)); budget--;
    }
    // atmosphere
    const b = road.biome(s), A = BIOME[b.id], B2 = BIOME[b.next], m = b.mix;
    const mx = (k) => A[k] + (B2[k] - A[k]) * m;
    fog.color.copy(A.fog).lerp(B2.fog, m); fog.near = mx('fogN'); fog.far = Math.min(mx('fogF'), 680); // traffic ends at 700 m: cars are fully fogged before they pop in
    scene.background.copy(fog.color);
    lerpKey(skyU.top.value, 'skyTop', A, B2, m); lerpKey(skyU.bot.value, 'fog', A, B2, m);
    hemi.color.copy(A.hemiS).lerp(B2.hemiS, m); hemi.groundColor.copy(A.hemiG).lerp(B2.hemiG, m); hemi.intensity = mx('hemiI');
    dirL.color.copy(A.dir).lerp(B2.dir, m); dirL.intensity = mx('dirI');
    sky.position.set(p.px, p.py + 1.5, p.pz);
    const co = Math.cos(p.heading), si = Math.sin(p.heading), sr = mx('sunR');
    sun.position.set((-si * 0.93 - co * 0.25) * 350, 0.3 * 350, (-co * 0.93 + si * 0.25) * 350);
    sun.scale.setScalar(sr); sun.lookAt(sky.position.x, sky.position.y, sky.position.z); sunMat.color.copy(A.sun).lerp(B2.sun, m);
    cloudMat.color.copy(A.cloud).lerp(B2.cloud, m); clouds.rotation.y = time * 0.004;
    starMat.opacity = mx('star'); stars.visible = starMat.opacity > 0.02;
    // snow
    const sw = (b.id === 'snow' ? 1 - m : 0) + (b.next === 'snow' ? m : 0);
    snow.visible = sw > 0.02; snowMat.opacity = 0.9 * sw;
    if (snow.visible) {
      snow.position.set(p.px, p.py, p.pz);
      for (let i = 0; i < SN; i++) {
        const j = i * 3;
        snowPos[j] = wrap(snowBase[j] - p.px + Math.sin(time * 0.7 + i) * 1.5, 60) - 30;
        snowPos[j + 1] = wrap(snowBase[j + 1] - time * (2 + (i % 5) * 0.4), 28) - 4;
        snowPos[j + 2] = wrap(snowBase[j + 2] - p.pz, 60) - 30;
        if (snowPos[j] * snowPos[j] + snowPos[j + 2] * snowPos[j + 2] < 16) snowPos[j] += snowPos[j] < 0 ? -4 : 4; // none closer than 4 m: they would fill the screen
      }
      snowG.attributes.position.needsUpdate = true;
    }
  }
  return {
    update,
    stats() { let tris = 0, calls = 0; for (const g of chunks.values()) for (const me of g.children) { calls++; tris += me.geometry.attributes.position.count / 3; } return { chunks: chunks.size, calls, tris }; },
    dispose() { root.traverse((o) => { o.geometry?.dispose(); if (o.material && !Object.values(M).includes(o.material)) o.material.dispose(); }); chunks.clear(); scene.remove(root); Object.values(M).forEach((x) => x.dispose()); },
  };
}
