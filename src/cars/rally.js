const DARK = 0x16181c, GLASS = 0x1b2630, STEEL = 0x9aa0a8, A = 0xf2662a, B = 0xf2d02a;

export default {
  id: 'rally',
  name: 'Rally',
  blurb: 'Guard rails are just vertical road.',
  ability: 'rail',
  length: 4.0,
  height: 1.42,
  stats: { top: 88, accel: 23, steer: 10.6, width: 1.8, grip: 1, ram: 0, rail: 1 },
  // Origin at ground, middle of car, nose to -z. Body 1.64 wide, rub rails reach x = +-0.90.
  parts(kit) {
    const { box, prism, taper, wheel, merge } = kit;
    const paint = [
      prism([[-1.92, 0.25], [1.92, 0.25], [1.92, 1.02], [-1.92, 0.92]], 1.64),
      prism([[-0.75, 0.9], [-0.2, 1.3], [1.45, 1.3], [1.6, 0.9]], 1.5),
      taper(0.8, 0.5, 0.1, 0.8, 0.5, { y: 0.97, z: -1.0 }), // bonnet scoop
      box(1.3, 0.06, 0.24, { y: 1.37, z: 1.5 }),           // roof spoiler
      box(0.05, 0.1, 0.1, { x: 0.55, y: 1.31, z: 1.42 }),
      box(0.05, 0.1, 0.1, { x: -0.55, y: 1.31, z: 1.42 }),
    ];
    const d = [
      prism([[-0.78, 0.9], [-0.22, 1.28], [1.42, 1.28], [1.63, 0.9]], 1.54, { color: GLASS }),
      box(0.3, 0.06, 0.06, { y: 0.95, z: -1.38, color: DARK }),            // scoop intake
      box(0.36, 0.05, 0.3, { y: 1.325, z: 0.4, color: DARK }),             // roof vent
      box(1.7, 0.22, 0.16, { y: 0.42, z: -1.92, color: 0x2a2c30 }),        // bumpers
      box(1.7, 0.22, 0.16, { y: 0.42, z: 1.92, color: 0x2a2c30 }),
      box(1.0, 0.14, 0.05, { y: 0.6, z: -1.945, color: DARK }),            // grille
      box(0.4, 0.12, 0.04, { y: 0.72, z: 1.94, color: 0xe8e8e0 }),         // blank plate
    ];
    for (const s of [-1, 1]) {
      d.push(box(0.18, 0.16, 0.06, { x: s * 0.72, y: 0.78, z: -1.95, color: 0xfff1c8 })); // headlights
      d.push(box(0.3, 0.14, 0.06, { x: s * 0.62, y: 0.88, z: 1.94, color: 0xd01818 }));   // tail lights
      for (const x of [0.2, 0.43]) { // spotlights: two boxes, one turned, make an octagon
        d.push(box(0.14, 0.14, 0.08, { x: s * x, y: 0.78, z: -1.95, color: 0xfff6d8 }));
        d.push(box(0.14, 0.14, 0.07, { x: s * x, y: 0.78, z: -1.945, rz: Math.PI / 4, color: 0xfff6d8 }));
      }
      d.push(box(0.1, 0.1, 1.5, { x: s * 0.84, y: 0.5, color: STEEL }));  // rub rail
      for (const z of [-0.5, 0, 0.5]) d.push(box(0.04, 0.16, 0.12, { x: s * 0.88, y: 0.5, z, color: 0x30343a }));
      for (const z of [-1.3, 1.3]) {
        d.push(wheel(0.32, 0.2, { x: s * 0.78, y: 0.32, z }));
        d.push(box(0.12, 0.1, 0.8, { x: s * 0.82, y: 0.72, z, color: DARK })); // square arch flare
        d.push(box(0.2, 0.2, 0.03, { x: s * 0.78, y: 0.22, z: z + Math.sign(z) * 0.36, color: 0x8a1a1a })); // mud flap
      }
      [-0.8, -0.6, -0.4, -0.2].forEach((z, i) =>
        d.push(box(0.03, 0.34, 0.1, { x: s * 0.82, y: 0.78, z, rx: 0.55, color: i % 2 ? B : A })));
      d.push(box(0.03, 0.3, 0.3, { x: s * 0.82, y: 0.76, z: 0.6, color: 0xf4f4f0 })); // number circle
      d.push(box(0.02, 0.3, 0.3, { x: s * 0.82, y: 0.76, z: 0.6, rx: Math.PI / 4, color: 0xf4f4f0 }));
    }
    return { paint: merge(paint), details: merge(d) };
  },
};
