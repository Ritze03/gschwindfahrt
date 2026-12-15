const LAMP = 0xfff3c4, TAIL = 0xd0211e, DARK = 0x222a33, CREAM = 0xf2e6c4, CHROME = 0xc8ccd2, BRASS = 0xe0b040;

export default {
  id: 'micro',
  name: 'Micro',
  blurb: 'If it fits, it commits.',
  ability: 'none',
  length: 2.9,
  height: 1.47,
  stats: { top: 82, accel: 22.5, steer: 10.8, width: 1.54, grip: 1, ram: 0, rail: 0 },
  parts(kit) {
    // egg-shaped lower body, rounded nose and tail
    const paint = kit.prism([
      [-1.3, 0.2], [-1.4, 0.5], [-1.3, 0.85], [-0.9, 0.95],
      [0.9, 0.95], [1.3, 0.85], [1.38, 0.5], [1.3, 0.2],
    ], 1.4);
    const d = [
      kit.taper(1.3, 1.1, 0.46, 1.9, 1.5, { y: 1.17, z: 0.05, color: DARK }), // big upright glass
      kit.taper(1.14, 1.0, 0.1, 1.56, 1.4, { y: 1.42, z: 0.05, color: CREAM }), // cream roof
      kit.box(1.3, 0.08, 0.1, { y: 0.32, z: -1.42, color: CHROME }),
      kit.box(1.3, 0.08, 0.1, { y: 0.32, z: 1.4, color: CHROME }),
      kit.box(0.34, 0.14, 0.06, { y: 0.66, z: -1.38, color: DARK }), // grille
      kit.box(0.3, 0.12, 0.04, { y: 0.48, z: -1.39, color: 0xeeeeee }), // plates
      kit.box(0.3, 0.12, 0.04, { y: 0.5, z: 1.39, color: 0xeeeeee }),
      // wind-up key
      kit.box(0.06, 0.06, 0.2, { y: 0.9, z: 1.43, color: CHROME }),
      kit.box(0.2, 0.26, 0.05, { x: 0.18, y: 0.9, z: 1.51, color: BRASS }),
      kit.box(0.2, 0.26, 0.05, { x: -0.18, y: 0.9, z: 1.51, color: BRASS }),
    ];
    for (const s of [-1, 1]) {
      // round-ish lamps: two boxes at 45 degrees make an octagon
      d.push(kit.box(0.24, 0.24, 0.12, { x: s * 0.45, y: 0.68, z: -1.4, color: LAMP }));
      d.push(kit.box(0.24, 0.24, 0.1, { x: s * 0.45, y: 0.68, z: -1.4, rz: Math.PI / 4, color: LAMP }));
      d.push(kit.box(0.12, 0.12, 0.06, { x: s * 0.5, y: 0.7, z: 1.36, color: TAIL }));
      d.push(kit.box(0.12, 0.12, 0.05, { x: s * 0.5, y: 0.7, z: 1.36, rz: Math.PI / 4, color: TAIL }));
      for (const z of [-1, 1]) d.push(kit.wheel(0.25, 0.16, { x: s * 0.69, y: 0.25, z }));
    }
    return { paint, details: kit.merge(d) };
  },
};
