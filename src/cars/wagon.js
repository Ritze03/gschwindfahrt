export default {
  id: 'wagon',
  name: 'Wagon',
  blurb: 'Stub car.',
  ability: 'grip',
  length: 4.7,
  height: 1.3,
  stats: { top: 90, accel: 20, steer: 9.8, width: 1.86, grip: 1.15, ram: 0, rail: 0 },
  // STUB: replace with the real model. Origin at ground, middle of car, nose to -z.
  parts(kit) {
    return {
      paint: kit.box(1.86, 0.8, 4.7, { y: 0.6 }),
      details: kit.box(1.56, 0.5, 2.35, { y: 1.25, z: 0.2, color: 0x222a33 }),
    };
  },
};
