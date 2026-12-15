export default {
  id: 'rally',
  name: 'Rally',
  blurb: 'Stub car.',
  ability: 'rail',
  length: 4.0,
  height: 1.3,
  stats: { top: 88, accel: 23, steer: 10.6, width: 1.8, grip: 1, ram: 0, rail: 1 },
  // STUB: replace with the real model. Origin at ground, middle of car, nose to -z.
  parts(kit) {
    return {
      paint: kit.box(1.8, 0.8, 4.0, { y: 0.6 }),
      details: kit.box(1.5, 0.5, 2.0, { y: 1.25, z: 0.2, color: 0x222a33 }),
    };
  },
};
