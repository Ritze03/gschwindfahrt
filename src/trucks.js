import { CARS } from './cars/index.js';

// The semi is long so that a fast car has room to drive in from behind, cross under the trailer and leave sideways
// before the cab (see superdoc/features/driving.md). u = metres from its centre towards its own front (the nose is -z,
// so u = -z). Only the cab is solid, everything behind it is open underneath over the full width; the rear wheels are
// visible but not solid (at 55 m/s relative they are a few hundredths of a second, and as walls they would block the way out).
const LENGTH = 28;
export const UNDER = { cab: [LENGTH / 2 - 4.5, LENGTH / 2] };

const LAMP = 0xfff2c0, MARK = 0xfff0b8, TAIL = 0xd0211e, DARK = 0x1c2026, STEEL = 0x8a919b, TYRE = 0x1c1c1f;
const ORANGE = 0xff7a00, WHITE = 0xf4f4f0, CAB = 0xdfe3e8;

// Octagonal wheel: 28 triangles instead of the kit wheel's 80. Axis along x, bottom touches y = 0.
function wheel8(kit, r, w, x, z) {
  const p = [];
  for (let i = 0; i < 8; i++) p.push([r * Math.cos(i * Math.PI / 4), r * Math.sin(i * Math.PI / 4)]);
  return kit.prism(p, w, { x, y: r, z, color: TYRE });
}

function container(kit, z0, z1, out) {
  const { box } = kit, zc = (z0 + z1) / 2, len = z1 - z0;
  out.paint.push(box(2.5, 2.3, len, { y: 3.65, z: zc }));
  // corner posts and ribs along both sides
  const n = Math.max(2, Math.round(len / 4));
  for (let i = 0; i <= n; i++) for (const s of [-1, 1]) out.det.push(box(0.06, 2.1, 0.1, { x: s * 1.26, y: 3.65, z: z0 + 0.05 + (len - 0.1) * i / n, color: DARK }));
}

export const semi = {
  id: 'semi',
  name: 'Semi',
  length: LENGTH,
  height: 4.8,
  under: UNDER,
  stats: { width: 2.72 },
  // Origin at ground, middle of the truck, nose to -z. Cab at the front (4.5 m), flatbed deck underside at 2.3 m behind it,
  // crates, then two containers with a gap.
  parts(kit) {
    const { box, prism, merge } = kit;
    const H = LENGTH / 2, D = 8 - H, DECK = LENGTH - 4.7;   // cab drawn for a nose at z = -8, shifted to the real nose
    const rear = H - 0.5, front = -H + 7.6, cut = rear - 10.2;
    const out = { paint: [
      box(1.1, 1.0, 1.0, { x: -0.55, y: 3.0, z: -2.6 + D }),
      box(1.1, 1.0, 1.0, { x: 0.6, y: 3.0, z: -2.5 + D, ry: 0.1 }),
      box(1.1, 1.0, 1.0, { x: -0.55, y: 3.0, z: -1.2 + D }),
      box(1.1, 1.0, 1.0, { x: 0.55, y: 3.0, z: -1.3 + D, ry: -0.1 }),
    ], det: [] };
    container(kit, front, cut, out);
    container(kit, cut + 1.2, rear, out);
    const det = [
      // cab: solid from 0.6 m up, flat nose, raked windscreen
      prism([[-7.75 + D, 0.6], [-7.75 + D, 2.6], [-7.45 + D, 3.4], [-3.6 + D, 3.6], [-3.5 + D, 3.4], [-3.5 + D, 0.6]], 2.5, { color: CAB }),
      box(2.3, 0.7, 0.06, { y: 2.9, z: -7.55 + D, rx: -0.3, color: DARK }),
      box(2.4, 0.5, 0.08, { y: 1.5, z: -7.79 + D, color: STEEL }),
      box(2.6, 0.3, 0.2, { y: 0.7, z: -7.9 + D, color: STEEL }),
      box(0.4, 0.2, 0.08, { x: -0.9, y: 2.0, z: -7.81 + D, color: LAMP }),
      box(0.4, 0.2, 0.08, { x: 0.9, y: 2.0, z: -7.81 + D, color: LAMP }),
      box(2.4, 1.0, 1.3, { y: 4.1, z: -4.3 + D, color: CAB }),
      box(0.14, 1.0, 0.14, { x: -1.2, y: 3.9, z: -3.8 + D, color: STEEL }),
      box(0.14, 1.0, 0.14, { x: 1.2, y: 3.9, z: -3.8 + D, color: STEEL }),
      // rear face of the cab: dark panel (4 cm proud of the face), warning stripe and lamps, so it reads from far away under the trailer
      box(2.4, 1.6, 0.04, { y: 1.45, z: -3.5 + D + 0.02, color: DARK }),
      ...[0, 1, 2, 3, 4, 5].map((i) => box(0.4, 0.16, 0.04, { x: -1.0 + i * 0.4, y: 1.0, z: -3.5 + D + 0.06, color: i & 1 ? WHITE : ORANGE })),
      ...[-0.9, 0.9].map((x) => box(0.3, 0.2, 0.04, { x, y: 1.8, z: -3.5 + D + 0.06, color: TAIL })),
      // cab wheels
      ...[-1.18, 1.18].flatMap((x) => [wheel8(kit, 0.55, 0.3, x, -6.7 + D), wheel8(kit, 0.55, 0.3, x, -4.6 + D)]),
      // flatbed deck at 2.3 m, from the cab to the rear end; nothing below it
      box(2.6, 0.2, DECK, { y: 2.4, z: 2.35, color: 0x30343a }),
      // rear wheel sets at both sides, visible only (not solid, see UNDER)
      ...[-1.21, 1.21].flatMap((x) => [
        wheel8(kit, 0.5, 0.3, x, H - 2.3), wheel8(kit, 0.5, 0.3, x, H - 1.3),
      ]),
      ...out.det,
      // container doors on the rear one
      ...[-0.6, 0.6].map((x) => box(0.12, 2.1, 0.05, { x, y: 3.65, z: rear + 0.02, color: DARK })),
      // hi-vis edge across the rear and along both sides of the whole open length, warm marker lights every 5 m
      ...[0, 1, 2, 3, 4, 5].map((i) => box(0.43, 0.16, 0.05, { x: -1.08 + i * 0.432, y: 2.4, z: H + 0.02, color: i & 1 ? WHITE : ORANGE })),
      ...[-1.32, 1.32].map((x) => box(0.05, 0.16, DECK, { x, y: 2.4, z: 2.35, color: WHITE })),
      ...[-1, 1].flatMap((s) => Array.from({ length: Math.floor(DECK / 5) }, (_, i) => box(0.08, 0.1, 0.2, { x: s * 1.33, y: 2.55, z: H - 0.5 - i * 5, color: MARK }))),
      ...[-0.7, 0, 0.7].map((x) => box(0.16, 0.1, 0.06, { x, y: 2.55, z: H + 0.03, color: MARK })),
      // tail lights
      box(0.3, 0.3, 0.06, { x: -1.0, y: 2.8, z: H + 0.03, color: TAIL }),
      box(0.3, 0.3, 0.06, { x: 1.0, y: 2.8, z: H + 0.03, color: TAIL }),
      box(0.14, 0.14, 0.05, { x: -1.15, y: 4.7, z: rear + 0.03, color: TAIL }),
      box(0.14, 0.14, 0.05, { x: 1.15, y: 4.7, z: rear + 0.03, color: TAIL }),
    ];
    return { paint: merge(out.paint), details: merge(det) };
  },
};

export const boxtruck = {
  id: 'boxtruck',
  name: 'Box truck',
  length: 8.5,
  height: 3.5,
  stats: { width: 2.72 },
  // Origin at ground, middle of the truck, nose to -z. Closed box on a low chassis: nothing to drive under.
  parts(kit) {
    const { box, prism, merge } = kit;
    const paint = [
      box(2.72, 2.55, 6.3, { y: 2.1, z: 1.05 }),
    ];
    const det = [
      // cab, flat nose
      prism([[-4.25, 0.5], [-4.25, 2.2], [-3.9, 3.0], [-3.2, 3.3], [-2.15, 3.3], [-2.15, 0.5]], 2.5, { color: CAB }),
      box(2.3, 0.7, 0.06, { y: 2.6, z: -4.1, rx: -0.3, color: DARK }),
      box(2.6, 0.3, 0.2, { y: 0.65, z: -4.33, color: STEEL }),
      box(0.4, 0.2, 0.08, { x: -0.9, y: 1.5, z: -4.28, color: LAMP }),
      box(0.4, 0.2, 0.08, { x: 0.9, y: 1.5, z: -4.28, color: LAMP }),
      box(0.12, 0.3, 0.2, { x: -1.38, y: 2.5, z: -3.7, color: DARK }),
      box(0.12, 0.3, 0.2, { x: 1.38, y: 2.5, z: -3.7, color: DARK }),
      // chassis under the box
      box(2.0, 0.35, 6.4, { y: 0.65, z: 1.05, color: DARK }),
      // wheels: front axle, dual rear axle
      ...[-1.2, 1.2].flatMap((x) => [wheel8(kit, 0.5, 0.3, x, -3.0), wheel8(kit, 0.5, 0.3, x, 2.4), wheel8(kit, 0.5, 0.3, x, 3.4)]),
      // roof edge and ribs on the box
      box(2.76, 0.1, 6.34, { y: 3.4, z: 1.05, color: STEEL }),
      ...[-1, 1].flatMap((s) => [-1.5, 0.5, 2.5].map((z) => box(0.06, 2.4, 0.1, { x: s * 1.37, y: 2.1, z, color: DARK }))),
      // rear: big doors, handles, bumper bar, lights, plate
      box(1.28, 2.3, 0.05, { x: -0.65, y: 2.05, z: 4.22, color: STEEL }),
      box(1.28, 2.3, 0.05, { x: 0.65, y: 2.05, z: 4.22, color: STEEL }),
      box(0.05, 2.3, 0.07, { y: 2.05, z: 4.24, color: DARK }),
      box(0.08, 0.5, 0.08, { x: -0.15, y: 2.0, z: 4.27, color: DARK }),
      box(0.08, 0.5, 0.08, { x: 0.15, y: 2.0, z: 4.27, color: DARK }),
      box(2.72, 0.25, 0.25, { y: 0.8, z: 4.4, color: STEEL }),
      box(0.3, 0.35, 0.06, { x: -1.1, y: 1.45, z: 4.25, color: TAIL }),
      box(0.3, 0.35, 0.06, { x: 1.1, y: 1.45, z: 4.25, color: TAIL }),
      box(0.6, 0.2, 0.04, { y: 1.2, z: 4.26, color: 0xe8e8e8 }),
    ];
    return { paint: merge(paint), details: merge(det) };
  },
};

export const TRUCKS = [semi, boxtruck];
export const MODELS = [...CARS, ...TRUCKS];
