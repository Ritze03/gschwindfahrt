export default {
  id: 'micro',
  name: 'Micro',
  blurb: 'Stub car.',
  ability: 'none',
  length: 2.9,
  height: 1.3,
  stats: { top: 82, accel: 22.5, steer: 10.8, width: 1.54, grip: 1, ram: 0, rail: 0 },
  // STUB: replace with the real model. Origin at ground, middle of car, nose to -z.
  parts(kit) {
    return {
      paint: kit.box(1.54, 0.8, 2.9, { y: 0.6 }),
      details: kit.box(1.24, 0.5, 1.45, { y: 1.25, z: 0.2, color: 0x222a33 }),
    };
  },
};
