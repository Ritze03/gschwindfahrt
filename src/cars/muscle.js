export default {
  id: 'muscle',
  name: 'Muscle',
  blurb: 'Zero to regret in four seconds.',
  ability: 'none',
  length: 4.8,
  height: 1.35,
  stats: { top: 91, accel: 25.3, steer: 9.2, width: 1.9, grip: 1, ram: 0, rail: 0 },
  // Origin at ground, middle of car, nose to -z. Long bonnet, hips over fat rear wheels.
  parts(kit) {
    const { box, prism, taper, wheel, merge } = kit;
    const sides = (f) => [f(-1), f(1)];
    const chrome = 0xb8bcc4, dark = 0x101114, white = 0xf2f2f2;
    const paint = merge([
      prism([[-2.35, 0.2], [2.35, 0.2], [2.35, 1.0], [-2.1, 1.0], [-2.35, 0.82]], 1.74),
      prism([[-0.6, 0.95], [-0.05, 1.33], [0.85, 1.33], [1.4, 0.95]], 1.6),
      ...sides((s) => box(0.1, 0.34, 1.1, { x: s * 0.9, y: 0.88, z: 1.35 })),
    ]);
    const details = merge([
      // glass: side windows (wide) and windshield/rear window (narrow, offset outwards)
      prism([[-0.42, 1.02], [-0.1, 1.28], [0.8, 1.28], [1.2, 1.02]], 1.64, { color: dark }),
      prism([[-0.6, 0.97], [-0.125, 1.3], [0.953, 1.3], [1.4, 0.97]], 1.4, { color: dark }),
      // bumpers, grille, headlights, tail light bar, plate
      box(1.84, 0.14, 0.12, { y: 0.38, z: -2.35, color: chrome }),
      box(1.84, 0.14, 0.12, { y: 0.38, z: 2.35, color: chrome }),
      box(1.78, 0.2, 0.1, { y: 0.62, z: -2.34, color: dark }),
      ...sides((s) => box(0.28, 0.2, 0.12, { x: s * 0.68, y: 0.62, z: -2.35, color: 0xfff2c0 })),
      ...[0.14, 0.42, 0.7].flatMap((x) => sides((s) => box(0.24, 0.16, 0.08, { x: s * x, y: 0.82, z: 2.35, color: 0xd01010 }))),
      box(0.5, 0.14, 0.04, { y: 0.56, z: 2.37, color: white }),
      // racing stripes over bonnet, roof and boot
      // 0x5a4b2d: best worst-case luminance contrast (1.68:1, the maximum possible) against all ten body colours
      ...sides((s) => merge([
        box(0.24, 0.03, 1.6, { x: s * 0.32, y: 1.01, z: -1.3, color: 0x5a4b2d }),
        box(0.24, 0.03, 0.9, { x: s * 0.32, y: 1.335, z: 0.4, color: 0x5a4b2d }),
        box(0.24, 0.03, 0.9, { x: s * 0.32, y: 1.01, z: 1.9, color: 0x5a4b2d }),
      ])),
      // blower: base, chrome scoop, dark intake
      box(0.4, 0.16, 0.6, { y: 1.04, z: -1.25, color: dark }),
      taper(0.5, 0.36, 0.22, 0.6, 0.46, { y: 1.22, z: -1.25, color: chrome }),
      box(0.3, 0.04, 0.34, { y: 1.34, z: -1.25, color: 0x050505 }),
      // wheels: rear wider and larger
      ...sides((s) => wheel(0.33, 0.26, { x: s * 0.82, y: 0.33, z: -1.45 })),
      ...sides((s) => wheel(0.37, 0.34, { x: s * 0.78, y: 0.37, z: 1.35 })),
    ]);
    return { paint, details };
  },
};
