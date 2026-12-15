export default {
  id: 'supercar',
  name: 'Supercar',
  blurb: 'Stub car.',
  ability: 'none',
  length: 4.4,
  height: 1.3,
  stats: { top: 103, accel: 23, steer: 8.6, width: 1.95, grip: 1, ram: 0, rail: 0 },
  // STUB: replace with the real model. Origin at ground, middle of car, nose to -z.
  parts(kit) {
    return {
      paint: kit.box(1.95, 0.8, 4.4, { y: 0.6 }),
      details: kit.box(1.65, 0.5, 2.2, { y: 1.25, z: 0.2, color: 0x222a33 }),
    };
  },
};
