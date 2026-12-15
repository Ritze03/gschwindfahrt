export default {
  id: 'pickup',
  name: 'Pickup',
  blurb: 'One free mistake included.',
  ability: 'ram',
  length: 5.2,
  height: 1.8,
  stats: { top: 86, accel: 21, steer: 9.4, width: 1.98, grip: 1, ram: 1, rail: 0 },
  // Origin at ground, middle of car, nose to -z. Body x = +-0.85, wheels reach +-0.99.
  parts(kit) {
    const { box, prism, wheel, merge } = kit;
    const chrome = 0xc8ccd2, dark = 0x15171a, hay = 0xd8b24a;
    const paint = merge([
      box(1.7, 0.75, 4.8, { y: 0.575, z: 0.1 }),                       // lower body, z -2.3..2.5
      box(1.7, 0.18, 1.5, { y: 1.06, z: -1.55 }),                      // bonnet
      prism([[-0.85, 0.93], [-0.55, 1.5], [0.4, 1.5], [0.55, 0.93]], 1.68), // cab
      box(0.08, 0.46, 1.95, { x: -0.81, y: 1.17, z: 1.525 }),          // bed walls
      box(0.08, 0.46, 1.95, { x: 0.81, y: 1.17, z: 1.525 }),
      box(1.7, 0.46, 0.08, { y: 1.17, z: 2.46 }),                      // tailgate
      box(0.16, 0.12, 1.0, { x: -0.9, y: 0.9, z: -1.65 }),            // fender flares
      box(0.16, 0.12, 1.0, { x: 0.9, y: 0.9, z: -1.65 }),
      box(0.16, 0.12, 1.0, { x: -0.9, y: 0.9, z: 1.65 }),
      box(0.16, 0.12, 1.0, { x: 0.9, y: 0.9, z: 1.65 }),
    ]);
    const bar = (o) => box(o.w, o.h, o.l, { x: o.x, y: o.y, z: o.z, color: dark });
    const lamp = (x) => box(0.16, 0.16, 0.16, { x, y: 1.7, z: 0.62, color: 0xffd21f });
    const details = merge([
      prism([[-0.765, 1.15], [-0.635, 1.4], [0.455, 1.4], [0.52, 1.15]], 1.74, { color: 0x1a222b }), // windows
      ...[-0.85, 0.85].flatMap((x) => [-1.65, 1.65].map((z) => wheel(0.42, 0.3, { x, y: 0.42, z }))),
      // grille, headlights, bumpers
      box(1.0, 0.45, 0.06, { y: 0.85, z: -2.33, color: chrome }),
      box(0.9, 0.05, 0.04, { y: 0.8, z: -2.37, color: 0x2a2c30 }),
      box(0.9, 0.05, 0.04, { y: 0.95, z: -2.37, color: 0x2a2c30 }),
      box(0.28, 0.24, 0.08, { x: -0.68, y: 0.9, z: -2.33, color: 0xfff3c4 }),
      box(0.28, 0.24, 0.08, { x: 0.68, y: 0.9, z: -2.33, color: 0xfff3c4 }),
      box(1.8, 0.16, 0.14, { y: 0.4, z: -2.36, color: chrome }),
      box(1.8, 0.2, 0.12, { y: 0.45, z: 2.54, color: chrome }),
      box(0.14, 0.24, 0.06, { x: -0.7, y: 0.8, z: 2.52, color: 0xff2a1a }),
      box(0.14, 0.24, 0.06, { x: 0.7, y: 0.8, z: 2.52, color: 0xff2a1a }),
      box(0.45, 0.14, 0.03, { y: 0.8, z: 2.52, color: 0xe8e8e0 }),
      // bull bar (reaches z = -2.6)
      bar({ w: 1.96, h: 0.2, l: 0.16, x: 0, y: 0.55, z: -2.52 }),
      bar({ w: 1.96, h: 0.16, l: 0.16, x: 0, y: 1.2, z: -2.52 }),
      bar({ w: 1.0, h: 0.14, l: 0.16, x: 0, y: 0.88, z: -2.52 }),
      ...[-0.9, -0.2, 0.2, 0.9].map((x) => bar({ w: 0.16, h: 0.8, l: 0.16, x, y: 0.9, z: -2.52 })),
      bar({ w: 0.14, h: 0.14, l: 0.4, x: -0.8, y: 0.55, z: -2.4 }),
      bar({ w: 0.14, h: 0.14, l: 0.4, x: 0.8, y: 0.55, z: -2.4 }),
      // roll bar with four spotlights
      bar({ w: 0.07, h: 0.67, l: 0.07, x: -0.8, y: 1.285, z: 0.62 }),
      bar({ w: 0.07, h: 0.67, l: 0.07, x: 0.8, y: 1.285, z: 0.62 }),
      bar({ w: 1.66, h: 0.07, l: 0.07, x: 0, y: 1.62, z: 0.62 }),
      ...[-0.6, -0.2, 0.2, 0.6].map(lamp),
      // load
      box(0.8, 0.4, 0.5, { x: -0.4, y: 1.15, z: 1.0, color: hay }),
      box(0.8, 0.4, 0.5, { x: 0.4, y: 1.15, z: 1.0, color: hay }),
      box(0.8, 0.4, 0.5, { x: -0.4, y: 1.15, z: 1.7, color: hay }),
      wheel(0.38, 0.22, { x: 0.4, y: 1.07, z: 1.75, rz: Math.PI / 2 }),
    ]);
    return { paint, details };
  },
};
