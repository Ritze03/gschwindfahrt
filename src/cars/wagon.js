export default {
  id: 'wagon',
  name: 'Wagon',
  blurb: 'The school run has never been this quick.',
  ability: 'grip',
  length: 4.7,
  height: 1.82,
  stats: { top: 90, accel: 20, steer: 9.8, width: 1.86, grip: 1.15, ram: 0, rail: 0 },
  parts(kit) {
    const { box, prism, wheel, merge } = kit;
    const chrome = 0xc9ced4, glass = 0x1b232b, wood = 0x7a4a24, frame = 0xb98650;
    const paint = merge([
      // lower body with a flat bonnet, then the long cabin ending in an upright tailgate
      prism([[-2.3, 0.25], [-2.3, 0.82], [-1.4, 0.95], [-0.8, 0.98], [2.3, 0.98], [2.3, 0.25]], 1.8),
      prism([[-0.85, 0.95], [-0.55, 1.42], [2.2, 1.42], [2.2, 0.95]], 1.7),
    ]);
    const list = [
      // windows: windscreen, three side windows per side (pillars between), tailgate glass
      box(1.62, 0.56, 0.03, { y: 1.195, z: -0.715, rx: 0.57, color: glass }),
      box(1.5, 0.3, 0.04, { y: 1.2, z: 2.2, color: glass }),
      // wood-look side panels with a lighter frame (panel protrudes past the frame)
      box(0.04, 0.22, 2.6, { x: 0.9, y: 0.79, z: 0.85, color: wood }),
      box(0.04, 0.22, 2.6, { x: -0.9, y: 0.79, z: 0.85, color: wood }),
      box(0.026, 0.3, 2.68, { x: 0.9, y: 0.79, z: 0.85, color: frame }),
      box(0.026, 0.3, 2.68, { x: -0.9, y: 0.79, z: 0.85, color: frame }),
      // chrome bumpers, grille, headlights, plate, tail lights
      box(1.86, 0.16, 0.14, { y: 0.42, z: -2.28, color: chrome }),
      box(1.86, 0.16, 0.14, { y: 0.42, z: 2.28, color: chrome }),
      box(0.7, 0.2, 0.05, { y: 0.7, z: -2.31, color: 0x2a2a2e }),
      box(0.28, 0.2, 0.06, { x: 0.62, y: 0.7, z: -2.3, color: 0xfff3c8 }),
      box(0.28, 0.2, 0.06, { x: -0.62, y: 0.7, z: -2.3, color: 0xfff3c8 }),
      box(0.5, 0.12, 0.03, { y: 0.65, z: 2.31, color: 0xe8e8e0 }),
      box(0.14, 0.46, 0.05, { x: 0.8, y: 0.72, z: 2.3, color: 0xc01818 }),
      box(0.14, 0.46, 0.05, { x: -0.8, y: 0.72, z: 2.3, color: 0xc01818 }),
      // roof rails, cross bars, canoe and rolled blanket
      box(0.04, 0.04, 2.1, { x: 0.7, y: 1.45, z: 1.05, color: chrome }),
      box(0.04, 0.04, 2.1, { x: -0.7, y: 1.45, z: 1.05, color: chrome }),
      box(1.5, 0.04, 0.05, { y: 1.485, z: 0.3, color: chrome }),
      box(1.5, 0.04, 0.05, { y: 1.485, z: 1.7, color: chrome }),
      prism([[-1.6, 0.2], [-1.0, 0], [1.0, 0], [1.6, 0.2], [1.0, 0.3], [-1.0, 0.3]], 0.6, { x: 0.35, y: 1.5, z: 0.5, color: 0xd9a21b }),
      box(0.5, 0.28, 1.2, { x: -0.45, y: 1.64, z: 1.1, color: 0x8a2f2f }),
      box(0.52, 0.06, 0.1, { x: -0.45, y: 1.64, z: 0.8, color: 0xe8dcc0 }),
    ];
      for (const [z0, z1] of [[-0.45, 0.55], [0.67, 1.47], [1.59, 2.12]]) {
        list.push(box(1.74, 0.31, z1 - z0, { y: 1.205, z: (z0 + z1) / 2, color: glass }));
      }
    for (const x of [-0.84, 0.84]) for (const z of [-1.4, 1.4]) list.push(wheel(0.32, 0.2, { x, y: 0.32, z }));
    return { paint, details: merge(list) };
  },
};
