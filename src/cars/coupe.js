export default {
  id: 'coupe',
  name: 'Coupe',
  blurb: 'Stub car.',
  ability: 'none',
  length: 4.2,
  height: 1.3,
  stats: { top: 90, accel: 22, steer: 10, width: 1.8, grip: 1, ram: 0, rail: 0 },
  // STUB: replace with the real model. Origin at ground, middle of car, nose to -z.
  parts(kit) {
    return {
      paint: kit.box(1.8, 0.8, 4.2, { y: 0.6 }),
      details: kit.box(1.5, 0.5, 2.1, { y: 1.25, z: 0.2, color: 0x222a33 }),
    };
  },
};
