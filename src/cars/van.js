export default {
  id: 'van',
  name: 'Van',
  blurb: 'Three strikes and you are still in.',
  ability: 'ram',
  length: 5.0,
  height: 2.4,
  stats: { top: 80, accel: 19.5, steer: 8.8, width: 2.06, grip: 1, ram: 3, rail: 0 },
  // Origin at ground, middle of car, nose to -z. Roof rack tops out at 2.4 m.
  parts(kit) {
    const { box, prism, wheel, merge } = kit;
    const CREAM = 0xf1e6c8, DARK = 0x14181d, STEEL = 0x9aa0a8;
    const paint = [
      prism([[-2.3, 0.45], [-2.18, 0.25], [2.28, 0.25], [2.4, 0.4], [2.4, 1.05], [-2.3, 1.05]], 1.9),
      // V-shaped colour split on the nose
      box(0.9, 0.18, 0.06, { x: -0.44, y: 1.15, z: -2.31, rz: -0.22 }),
      box(0.9, 0.18, 0.06, { x: 0.44, y: 1.15, z: -2.31, rz: 0.22 }),
    ];
    const det = [
      prism([[-2.28, 1.0], [2.38, 1.0], [2.38, 1.9], [2.28, 1.98], [-2.18, 1.98], [-2.28, 1.88]], 1.86, { color: CREAM }),
      // split windscreen and rear window
      box(0.78, 0.46, 0.06, { x: -0.46, y: 1.58, z: -2.29, color: DARK }),
      box(0.78, 0.46, 0.06, { x: 0.46, y: 1.58, z: -2.29, color: DARK }),
      box(1.3, 0.45, 0.06, { y: 1.58, z: 2.39, color: DARK }),
      // round-ish headlights
      ...[-0.62, 0.62].flatMap((x) => [
        box(0.32, 0.32, 0.08, { x, y: 0.8, z: -2.33, color: 0xfff2c0 }),
        box(0.32, 0.32, 0.07, { x, y: 0.8, z: -2.325, rz: Math.PI / 4, color: 0xfff2c0 }),
      ]),
      // heavy steel front bumper, bull bar, spare wheel
      box(2.0, 0.28, 0.14, { y: 0.5, z: -2.43, color: STEEL }),
      box(0.08, 0.55, 0.1, { x: -0.4, y: 0.85, z: -2.42, color: STEEL }),
      box(0.08, 0.55, 0.1, { x: 0.4, y: 0.85, z: -2.42, color: STEEL }),
      wheel(0.32, 0.2, { y: 0.85, z: -2.39, ry: Math.PI / 2 }),
      // rear bumper, tail lights, plate
      box(2.0, 0.2, 0.14, { y: 0.45, z: 2.43, color: STEEL }),
      box(0.2, 0.3, 0.06, { x: -0.75, y: 0.85, z: 2.42, color: 0xd01818 }),
      box(0.2, 0.3, 0.06, { x: 0.75, y: 0.85, z: 2.42, color: 0xd01818 }),
      box(0.5, 0.16, 0.04, { y: 0.75, z: 2.42, color: 0xe8e8e8 }),
      // loaded roof rack
      box(0.06, 0.1, 3.2, { x: -0.8, y: 2.0, z: 0.1, color: STEEL }),
      box(0.06, 0.1, 3.2, { x: 0.8, y: 2.0, z: 0.1, color: STEEL }),
      box(1.7, 0.08, 0.06, { y: 2.02, z: -1.2, color: STEEL }),
      box(1.7, 0.08, 0.06, { y: 2.02, z: 0.1, color: STEEL }),
      box(1.7, 0.08, 0.06, { y: 2.02, z: 1.4, color: STEEL }),
      box(0.46, 0.07, 2.8, { x: -0.35, y: 2.1, z: 0.1, color: 0x3fb7d8 }),
      box(0.1, 0.075, 2.0, { x: -0.35, y: 2.1, z: 0.1, color: 0xf2f2f2 }),
      box(0.7, 0.4, 0.5, { x: 0.35, y: 2.2, z: 0.9, color: 0x7a4a2a }),
      box(0.6, 0.3, 0.45, { x: 0.35, y: 2.15, z: -0.3, color: 0xc89a5a }),
      box(0.4, 0.16, 0.3, { x: 0.35, y: 2.38, z: 0.9, ry: 0.3, color: 0xb03a2e }),
    ];
    // side windows with curtains; upper half-width is 0.93
    for (const s of [-1, 1]) {
      for (const z of [-1.5, -0.55, 0.4, 1.35]) {
        det.push(box(0.05, 0.45, 0.75, { x: s * 0.94, y: 1.58, z, color: DARK }));
        det.push(box(0.06, 0.3, 0.26, { x: s * 0.945, y: 1.65, z: z - 0.24, color: 0xd9623b }));
      }
    }
    for (const x of [-0.92, 0.92]) for (const z of [-1.55, 1.55]) det.push(wheel(0.37, 0.22, { x, y: 0.37, z }));
    return { paint: merge(paint), details: merge(det) };
  },
};
