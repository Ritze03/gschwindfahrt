export default {
  id: 'van',
  name: 'Van',
  blurb: 'Stub car.',
  ability: 'ram',
  length: 5.0,
  height: 1.3,
  stats: { top: 80, accel: 19.5, steer: 8.8, width: 2.06, grip: 1, ram: 3, rail: 0 },
  // STUB: replace with the real model. Origin at ground, middle of car, nose to -z.
  parts(kit) {
    return {
      paint: kit.box(2.06, 0.8, 5.0, { y: 0.6 }),
      details: kit.box(1.76, 0.5, 2.5, { y: 1.25, z: 0.2, color: 0x222a33 }),
    };
  },
};
