export default {
  id: 'coupe',
  name: 'Coupe',
  blurb: 'Good at everything, scared of nothing.',
  ability: 'none',
  length: 4.2,
  height: 1.3,
  stats: { top: 90, accel: 22, steer: 10, width: 1.8, grip: 1, ram: 0, rail: 0 },
  // Origin at ground, middle of car, nose to -z.
  parts(kit) {
    const { box, prism, wheel, merge } = kit;
    const oct = (r) => [[r, 0], [r * 0.7, r * 0.7], [0, r], [-r * 0.7, r * 0.7], [-r, 0], [-r * 0.7, -r * 0.7], [0, -r], [r * 0.7, -r * 0.7]];
    const lamp = (r, x, y, z, color) => prism(oct(r), 0.07, { ry: Math.PI / 2, x, y, z, color });
    const chrome = 0xd5d9de;
    const body = prism([[-1.97, 0.2], [1.97, 0.2], [1.97, 0.85], [0.9, 0.88], [-0.6, 0.88], [-1.4, 0.82], [-1.97, 0.68]], 1.7);
    const roof = box(1.56, 0.06, 0.7, { y: 1.27, z: 0.05 });
    const flares = [];
    for (const sx of [-1, 1]) for (const z of [-1.3, 1.3]) flares.push(box(0.12, 0.14, 0.9, { x: sx * 0.84, y: 0.66, z }));
    const glass = prism([[-0.6, 0.85], [-0.22, 1.24], [0.15, 1.24], [1.3, 0.88]], 1.64, { color: 0x151c24 });
    const louvres = [0.4, 0.62, 0.84, 1.06].map((z) =>
      box(1.4, 0.04, 0.12, { y: 1.24 - (z - 0.15) * 0.313 + 0.03, z, rx: 0.3, color: 0x08090a }));
    const wheels = [];
    for (const sx of [-1, 1]) for (const z of [-1.3, 1.3]) wheels.push(wheel(0.32, 0.22, { x: sx * 0.77, y: 0.32, z }));
    const stripes = [-1, 1].map((sx) => box(0.02, 0.05, 3.4, { x: sx * 0.855, y: 0.55, color: 0xf2efe6 }));
    const tails = [];
    for (const sx of [-1, 1]) for (const x of [0.35, 0.65]) tails.push(lamp(0.08, sx * x, 0.72, 2.0, 0xd8201c));
    const details = merge([
      glass, ...louvres, ...wheels, ...stripes, ...tails,
      box(1.74, 0.1, 0.14, { y: 0.34, z: -2.03, color: chrome }),
      box(1.74, 0.1, 0.14, { y: 0.34, z: 2.03, color: chrome }),
      box(0.8, 0.16, 0.05, { y: 0.5, z: -2.0, color: 0x15171a }),
      lamp(0.14, -0.55, 0.7, -1.95, 0xfff3d0),
      lamp(0.14, 0.55, 0.7, -1.95, 0xfff3d0),
      box(1.5, 0.2, 0.04, { y: 0.72, z: 1.98, color: 0x1a1a1d }),
      box(0.4, 0.12, 0.03, { y: 0.5, z: 1.985, color: 0xe8e8e0 }),
      box(1.5, 0.08, 3.6, { y: 0.2, color: 0x1a1a1d }),
    ]);
    return { paint: merge([body, roof, ...flares]), details };
  },
};
