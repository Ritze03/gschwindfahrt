export default {
  id: 'wedge',
  name: 'Wedge',
  blurb: 'Stub car.',
  ability: 'flip',
  length: 4.3,
  height: 1.3,
  stats: { top: 94, accel: 22.5, steer: 9.6, width: 1.92, grip: 1, ram: 0, rail: 0 },
  // STUB: replace with the real model. Origin at ground, middle of car, nose to -z.
  parts(kit) {
    return {
      paint: kit.box(1.92, 0.8, 4.3, { y: 0.6 }),
      details: kit.box(1.62, 0.5, 2.15, { y: 1.25, z: 0.2, color: 0x222a33 }),
    };
  },
};
