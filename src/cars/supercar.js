export default {
  id: 'supercar',
  name: 'Supercar',
  blurb: 'Steers like a train, goes like one through a tunnel.',
  ability: 'none',
  length: 4.4,
  height: 1.13,
  stats: { top: 103, accel: 23, steer: 8.6, width: 1.95, grip: 1, ram: 0, rail: 0 },
  parts(kit) {
    const { box, prism, taper, wheel, merge } = kit;
    const dark = 0x15181c, glass = 0x1d242c, red = 0xd01818, lamp = 0xfff2c8, steel = 0x8a8d92;
    const paint = [
      prism([[-2.2, 0.22], [-2.2, 0.5], [-1.0, 0.7], [1.0, 0.78], [2.1, 0.8], [2.1, 0.22]], 1.8),
      // wide muscular rear haunches
      prism([[0.3, 0.3], [0.3, 0.75], [0.9, 0.86], [2.2, 0.86], [2.2, 0.3]], 1.95),
      taper(1.5, 1.2, 0.38, 1.9, 1.0, { y: 0.9, z: -0.6 }),
      // rear wing on two struts, with end plates
      box(1.9, 0.05, 0.5, { y: 1.08, z: 1.95 }),
      box(0.08, 0.26, 0.1, { x: 0.6, y: 0.96, z: 1.95 }),
      box(0.08, 0.26, 0.1, { x: -0.6, y: 0.96, z: 1.95 }),
      box(0.05, 0.1, 0.56, { x: 0.95, y: 1.08, z: 1.95 }),
      box(0.05, 0.1, 0.56, { x: -0.95, y: 1.08, z: 1.95 }),
    ];
    const details = [
      taper(1.53, 1.23, 0.3, 1.95, 1.05, { y: 0.93, z: -0.6, color: glass }),
      wheel(0.32, 0.26, { x: 0.84, y: 0.32, z: -1.35 }),
      wheel(0.32, 0.26, { x: -0.84, y: 0.32, z: -1.35 }),
      wheel(0.36, 0.4, { x: 0.77, y: 0.36, z: 1.3 }),
      wheel(0.36, 0.4, { x: -0.77, y: 0.36, z: 1.3 }),
      // nose: narrow lights, grille, bumpers
      box(0.45, 0.07, 0.04, { x: 0.55, y: 0.44, z: -2.19, color: lamp }),
      box(0.45, 0.07, 0.04, { x: -0.55, y: 0.44, z: -2.19, color: lamp }),
      box(0.7, 0.1, 0.04, { y: 0.32, z: -2.19, color: dark }),
      box(1.85, 0.08, 0.1, { y: 0.26, z: -2.16, color: dark }),
      box(1.9, 0.08, 0.1, { y: 0.26, z: 2.16, color: dark }),
      // side intakes behind the doors
      box(0.06, 0.22, 0.5, { x: 0.97, y: 0.55, z: 0.6, color: dark }),
      box(0.06, 0.22, 0.5, { x: -0.97, y: 0.55, z: 0.6, color: dark }),
      // engine slats
      box(1.2, 0.04, 0.1, { y: 0.87, z: 0.9, color: dark }),
      box(1.2, 0.04, 0.1, { y: 0.87, z: 1.15, color: dark }),
      box(1.2, 0.04, 0.1, { y: 0.87, z: 1.4, color: dark }),
      box(1.2, 0.04, 0.1, { y: 0.87, z: 1.65, color: dark }),
      // tail: dark light panel, red lights, four exhausts
      box(1.7, 0.16, 0.04, { y: 0.7, z: 2.19, color: dark }),
      box(0.55, 0.08, 0.04, { x: 0.55, y: 0.7, z: 2.215, color: red }),
      box(0.55, 0.08, 0.04, { x: -0.55, y: 0.7, z: 2.215, color: red }),
      box(0.1, 0.1, 0.1, { x: 0.2, y: 0.42, z: 2.17, color: steel }),
      box(0.1, 0.1, 0.1, { x: 0.42, y: 0.42, z: 2.17, color: steel }),
      box(0.1, 0.1, 0.1, { x: -0.2, y: 0.42, z: 2.17, color: steel }),
      box(0.1, 0.1, 0.1, { x: -0.42, y: 0.42, z: 2.17, color: steel }),
    ];
    return { paint: merge(paint), details: merge(details) };
  },
};
