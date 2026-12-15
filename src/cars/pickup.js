export default {
  id: 'pickup',
  name: 'Pickup',
  blurb: 'Stub car.',
  ability: 'ram',
  length: 5.2,
  height: 1.3,
  stats: { top: 86, accel: 21, steer: 9.4, width: 1.98, grip: 1, ram: 1, rail: 0 },
  // STUB: replace with the real model. Origin at ground, middle of car, nose to -z.
  parts(kit) {
    return {
      paint: kit.box(1.98, 0.8, 5.2, { y: 0.6 }),
      details: kit.box(1.68, 0.5, 2.6, { y: 1.25, z: 0.2, color: 0x222a33 }),
    };
  },
};
