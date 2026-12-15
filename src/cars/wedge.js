// Body top line: y = 0.26 + K * (z + 2.15), one straight wedge from nose to roof.
const K = 0.1946;
const A = Math.atan(K);
const top = (z) => 0.26 + K * (z + 2.15);

export default {
  id: 'wedge',
  name: 'Wedge',
  blurb: 'Excuse me, coming through underneath.',
  ability: 'flip',
  length: 4.3,
  height: 1.1,
  stats: { top: 94, accel: 22.5, steer: 9.6, width: 1.92, grip: 1, ram: 0, rail: 0 },
  parts(kit) {
    const { box, prism, wheel, merge } = kit;
    const paint = prism([[-2.15, 0.26], [1.55, 0.98], [2.15, 0.98], [2.15, 0.22], [-2.15, 0.22]], 1.78);

    const d = [];
    // windscreen and roof glass band, a little above the slope
    d.push(prism([[-0.6, 0.45], [-0.6, top(-0.6) + 0.1], [1.4, top(1.4) + 0.1], [1.4, 0.75]], 1.7, { color: 0x14202a }));
    // steel ramp plate on the nose, reaching down to 0.06 m
    d.push(prism([[-2.2, 0.06], [-2.2, top(-2.2) + 0.03], [-0.9, top(-0.9) + 0.03], [-0.9, 0.3], [-1.5, 0.18]], 1.7, { color: 0x9aa3ad }));
    for (let i = 0; i < 6; i++) {
      const z = -2.0 + 0.17 * i;
      d.push(box(1.6, 0.02, 0.17, { y: top(z) + 0.045, z, rx: -A, color: i % 2 ? 0x16161a : 0xf2c200 }));
    }
    // pop-up headlights, raised
    for (const s of [-1, 1]) {
      d.push(box(0.34, 0.16, 0.2, { x: s * 0.6, y: 0.62, z: -0.8, color: 0x23262b }));
      d.push(box(0.26, 0.1, 0.03, { x: s * 0.6, y: 0.64, z: -0.92, color: 0xfff1c8 }));
    }
    // glowing cyan accent line along each side, parallel to the roof line
    const len = Math.hypot(2.35, 0.458);
    for (const s of [-1, 1]) d.push(box(0.04, 0.025, len, { x: s * 0.895, y: 0.642, z: 0.325, rx: -0.1925, color: 0x30f0ff }));
    // rear slats on two rails
    for (const s of [-1, 1]) d.push(box(0.04, 0.11, 0.6, { x: s * 0.8, y: 1.025, z: 1.85, color: 0x1a1c20 }));
    for (const z of [1.7, 1.85, 2.0]) d.push(box(1.64, 0.03, 0.1, { y: 1.06, z, color: 0x1a1c20 }));
    // full-width thin red strip and dark rear bumper
    d.push(box(1.7, 0.07, 0.06, { y: 0.78, z: 2.17, color: 0xff1a1a }));
    d.push(box(1.8, 0.1, 0.08, { y: 0.3, z: 2.17, color: 0x1a1c20 }));
    // wheels
    for (const x of [-0.83, 0.83]) for (const z of [-1.35, 1.35]) d.push(wheel(0.32, 0.24, { x, y: 0.32, z }));
    return { paint, details: merge(d) };
  },
};
