export default {
  id: 'roadster',
  name: 'Roadster',
  blurb: 'Stub car.',
  ability: 'none',
  length: 3.9,
  height: 1.3,
  stats: { top: 85, accel: 22, steer: 11.5, width: 1.72, grip: 1, ram: 0, rail: 0 },
  // STUB: replace with the real model. Origin at ground, middle of car, nose to -z.
  parts(kit) {
    return {
      paint: kit.box(1.72, 0.8, 3.9, { y: 0.6 }),
      details: kit.box(1.42, 0.5, 1.95, { y: 1.25, z: 0.2, color: 0x222a33 }),
    };
  },
};
