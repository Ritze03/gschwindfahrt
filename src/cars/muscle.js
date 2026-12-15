export default {
  id: 'muscle',
  name: 'Muscle',
  blurb: 'Stub car.',
  ability: 'none',
  length: 4.8,
  height: 1.3,
  stats: { top: 91, accel: 25.3, steer: 9.2, width: 1.9, grip: 1, ram: 0, rail: 0 },
  // STUB: replace with the real model. Origin at ground, middle of car, nose to -z.
  parts(kit) {
    return {
      paint: kit.box(1.9, 0.8, 4.8, { y: 0.6 }),
      details: kit.box(1.6, 0.5, 2.4, { y: 1.25, z: 0.2, color: 0x222a33 }),
    };
  },
};
