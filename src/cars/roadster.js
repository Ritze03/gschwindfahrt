const CHROME = 0xd5d9de, GLASS = 0x1b2128, DARK = 0x23262b, LIGHT = 0xfff1c4, RED = 0xd01c1c, LEATHER = 0x7a4a24;

export default {
  id: 'roadster',
  name: 'Roadster',
  blurb: 'Turns before you think of it.',
  ability: 'none',
  length: 3.9,
  height: 1.2,
  stats: { top: 85, accel: 22, steer: 11.5, width: 1.72, grip: 1, ram: 0, rail: 0 },
  // Origin at ground, middle of car, nose to -z.
  parts(kit) {
    const { box, prism, taper, wheel, merge } = kit;
    const oct = (r) => [[r, 0], [r * 0.7, r * 0.7], [0, r], [-r * 0.7, r * 0.7], [-r, 0], [-r * 0.7, -r * 0.7], [0, -r], [r * 0.7, -r * 0.7]];
    const lamp = (r, x, y, z, color) => prism(oct(r), 0.07, { ry: Math.PI / 2, x, y, z, color });
    const c = (w, h, l, x, y, z, color, o = {}) => box(w, h, l, { x, y, z, color, ...o });
    const paint = merge([
      prism([[-1.85, 0.25], [-1.85, 0.65], [-1.5, 0.78], [-0.5, 0.8], [0.3, 0.8], [1.3, 0.85], [1.85, 0.8], [1.85, 0.25]], 1.6),
      // wing pods the headlights stand on
      box(0.3, 0.2, 0.3, { x: -0.58, y: 0.8, z: -1.4 }),
      box(0.3, 0.2, 0.3, { x: 0.58, y: 0.8, z: -1.4 }),
    ]);
    const list = [
      wheel(0.3, 0.2, { x: -0.76, y: 0.3, z: -1.2 }), wheel(0.3, 0.2, { x: 0.76, y: 0.3, z: -1.2 }),
      wheel(0.3, 0.2, { x: -0.76, y: 0.3, z: 1.2 }), wheel(0.3, 0.2, { x: 0.76, y: 0.3, z: 1.2 }),
      // nose: bumper, oval grille, round headlights with chrome rims
      c(1.5, 0.12, 0.12, 0, 0.32, -1.89, CHROME),
      c(0.7, 0.26, 0.1, 0, 0.5, -1.87, DARK),
      lamp(0.14, -0.58, 0.9, -1.57, LIGHT), lamp(0.14, 0.58, 0.9, -1.57, LIGHT),
      lamp(0.18, -0.58, 0.9, -1.52, CHROME), lamp(0.18, 0.58, 0.9, -1.52, CHROME),
      // low raked windscreen, chrome frame
      c(1.4, 0.36, 0.04, 0, 0.958, -0.41, GLASS, { rx: 0.5 }),
      c(1.5, 0.05, 0.06, 0, 1.12, -0.327, CHROME, { rx: 0.5 }),
      c(0.05, 0.38, 0.06, -0.72, 0.958, -0.41, CHROME, { rx: 0.5 }),
      c(0.05, 0.38, 0.06, 0.72, 0.958, -0.41, CHROME, { rx: 0.5 }),
      // tonneau over the cabin, folded top behind it, roll hoop
      c(1.5, 0.06, 0.95, 0, 0.82, 0.02, DARK),
      taper(1.4, 1.2, 0.2, 0.5, 0.4, { y: 0.93, z: 0.72, color: DARK }),
      c(0.05, 0.34, 0.05, -0.5, 0.99, 0.3, CHROME), c(0.05, 0.34, 0.05, 0.5, 0.99, 0.3, CHROME),
      c(1.05, 0.05, 0.05, 0, 1.17, 0.3, CHROME),
      // luggage rack with strapped leather suitcase
      c(0.04, 0.04, 0.9, -0.45, 0.92, 1.4, CHROME), c(0.04, 0.04, 0.9, 0.45, 0.92, 1.4, CHROME),
      c(1.0, 0.04, 0.04, 0, 0.92, 0.97, CHROME), c(1.0, 0.04, 0.04, 0, 0.92, 1.83, CHROME),
      c(0.04, 0.1, 0.04, -0.45, 0.87, 0.97, CHROME), c(0.04, 0.1, 0.04, 0.45, 0.87, 0.97, CHROME),
      c(0.04, 0.1, 0.04, -0.45, 0.87, 1.83, CHROME), c(0.04, 0.1, 0.04, 0.45, 0.87, 1.83, CHROME),
      c(0.7, 0.24, 0.5, 0, 1.04, 1.4, LEATHER),
      c(0.08, 0.26, 0.52, -0.2, 1.04, 1.4, DARK), c(0.08, 0.26, 0.52, 0.2, 1.04, 1.4, DARK),
      // tail: round lights, plate, bumper
      c(0.16, 0.16, 0.06, -0.62, 0.62, 1.87, RED), c(0.16, 0.16, 0.06, 0.62, 0.62, 1.87, RED),
      c(0.4, 0.12, 0.03, 0, 0.5, 1.87, 0xe8e8e0),
      c(1.5, 0.12, 0.12, 0, 0.32, 1.89, CHROME),
    ];
    return { paint, details: merge(list) };
  },
};
