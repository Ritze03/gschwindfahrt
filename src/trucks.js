import { CARS } from './cars/index.js';

// Solid parts of the semi, u = metres from its centre towards its own front (the nose is -z, so u = -z).
// The cab is solid over the full width, the posts are the rear wheel sets at both sides; everything else is open
// underneath, so a car can drive in from behind between the wheels or from the side, and leave sideways before the cab.
export const UNDER = { cab: [3.5, 8], posts: [-7.2, -5.2], postX: [1.06, 1.36] };

const LAMP = 0xfff2c0, MARK = 0xfff0b8, TAIL = 0xd0211e, DARK = 0x1c2026, STEEL = 0x8a919b, TYRE = 0x1c1c1f;
const ORANGE = 0xff7a00, WHITE = 0xf4f4f0, CAB = 0xdfe3e8;

// Octagonal wheel: 28 triangles instead of the kit wheel's 80. Axis along x, bottom touches y = 0.
function wheel8(kit, r, w, x, z) {
  const p = [];
  for (let i = 0; i < 8; i++) p.push([r * Math.cos(i * Math.PI / 4), r * Math.sin(i * Math.PI / 4)]);
  return kit.prism(p, w, { x, y: r, z, color: TYRE });
}

export const semi = {
  id: 'semi',
  name: 'Semi',
  length: 16,
  height: 4.8,
  under: UNDER,
  stats: { width: 2.72 },
  // Origin at ground, middle of the truck, nose to -z. Cab z -8..-3.5, trailer deck underside at 2.3 m from z -3.3 to 8.
  parts(kit) {
    const { box, prism, merge } = kit;
    const paint = [
      // container on the rear of the deck, crates on the front
      box(2.5, 2.3, 7.0, { y: 3.65, z: 4.0 }),
      box(1.1, 1.0, 1.0, { x: -0.55, y: 3.0, z: -2.6 }),
      box(1.1, 1.0, 1.0, { x: 0.6, y: 3.0, z: -2.5, ry: 0.1 }),
      box(1.1, 1.0, 1.0, { x: -0.55, y: 3.0, z: -1.2 }),
      box(1.1, 1.0, 1.0, { x: 0.55, y: 3.0, z: -1.3, ry: -0.1 }),
    ];
    const det = [
      // cab: solid from 0.6 m up, flat nose, raked windscreen
      prism([[-7.75, 0.6], [-7.75, 2.6], [-7.45, 3.4], [-3.6, 3.6], [-3.5, 3.4], [-3.5, 0.6]], 2.5, { color: CAB }),
      box(2.3, 0.7, 0.06, { y: 2.9, z: -7.55, rx: -0.3, color: DARK }),
      box(2.4, 0.5, 0.08, { y: 1.5, z: -7.79, color: STEEL }),
      box(2.6, 0.3, 0.2, { y: 0.7, z: -7.9, color: STEEL }),
      box(0.4, 0.2, 0.08, { x: -0.9, y: 2.0, z: -7.81, color: LAMP }),
      box(0.4, 0.2, 0.08, { x: 0.9, y: 2.0, z: -7.81, color: LAMP }),
      box(2.4, 1.0, 1.3, { y: 4.1, z: -4.3, color: CAB }),
      box(0.12, 0.3, 0.2, { x: -1.38, y: 2.9, z: -7.4, color: DARK }),
      box(0.12, 0.3, 0.2, { x: 1.38, y: 2.9, z: -7.4, color: DARK }),
      box(0.14, 1.0, 0.14, { x: -1.2, y: 3.9, z: -3.8, color: STEEL }),
      box(0.14, 1.0, 0.14, { x: 1.2, y: 3.9, z: -3.8, color: STEEL }),
      // cab wheels
      ...[-1.18, 1.18].flatMap((x) => [wheel8(kit, 0.55, 0.3, x, -6.7), wheel8(kit, 0.55, 0.3, x, -4.6)]),
      // flatbed deck at 2.3 m; nothing below it between the cab and the rear wheels
      box(2.6, 0.2, 11.3, { y: 2.4, z: 2.35, color: 0x30343a }),
      // rear wheel sets: the only things under the trailer, at |x| 1.06..1.36, z 5.2..7.2
      ...[-1.21, 1.21].flatMap((x) => [
        wheel8(kit, 0.5, 0.3, x, 5.7), wheel8(kit, 0.5, 0.3, x, 6.7),
        box(0.3, 1.4, 2.0, { x, y: 1.6, z: 6.2, color: DARK }),
      ]),
      // container: ribs, doors, locking bars, corner posts
      ...[-0.6, 0.6].map((x) => box(0.12, 2.1, 0.05, { x, y: 3.65, z: 7.52, color: DARK })),
      box(2.5, 0.08, 0.06, { y: 3.4, z: 7.53, color: STEEL }),
      box(2.5, 0.08, 0.06, { y: 3.9, z: 7.53, color: STEEL }),
      ...[1.5, 3.5, 5.5].flatMap((z) => [-1, 1].map((s) => box(0.06, 2.1, 0.1, { x: s * 1.26, y: 3.65, z, color: DARK }))),
      // straps over the crates
      box(2.45, 0.05, 0.1, { y: 3.52, z: -2.55, color: ORANGE }),
      box(2.45, 0.05, 0.1, { y: 3.52, z: -1.25, color: ORANGE }),
      // hi-vis edge across the rear and along both sides of the lower edge, warm marker lights
      ...[0, 1, 2, 3, 4, 5].map((i) => box(0.43, 0.16, 0.05, { x: -1.08 + i * 0.432, y: 2.4, z: 8.02, color: i & 1 ? WHITE : ORANGE })),
      box(0.05, 0.16, 11.3, { x: -1.32, y: 2.4, z: 2.35, color: WHITE }),
      box(0.05, 0.16, 11.3, { x: 1.32, y: 2.4, z: 2.35, color: WHITE }),
      ...[-1, 1].flatMap((s) => [-2, 1, 4, 7].map((z) => box(0.08, 0.1, 0.2, { x: s * 1.33, y: 2.55, z, color: MARK }))),
      ...[-0.7, 0, 0.7].map((x) => box(0.16, 0.1, 0.06, { x, y: 2.55, z: 8.03, color: MARK })),
      // tail lights
      box(0.3, 0.3, 0.06, { x: -1.0, y: 2.8, z: 8.03, color: TAIL }),
      box(0.3, 0.3, 0.06, { x: 1.0, y: 2.8, z: 8.03, color: TAIL }),
      box(0.14, 0.14, 0.05, { x: -1.15, y: 4.7, z: 7.53, color: TAIL }),
      box(0.14, 0.14, 0.05, { x: 1.15, y: 4.7, z: 7.53, color: TAIL }),
    ];
    return { paint: merge(paint), details: merge(det) };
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
