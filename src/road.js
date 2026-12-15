// STUB: straight flat road towards -z.
export function createRoad(seed) {
  const road = {
    seed,
    at(s) { return { px: 0, py: 0, pz: -s, heading: 0, pitch: 0, curve: 0 }; },
    toWorld(s, x, out = { x: 0, y: 0, z: 0 }) {
      const p = road.at(s), c = Math.cos(p.heading), n = Math.sin(p.heading);
      out.x = p.px + c * x; out.y = p.py; out.z = p.pz - n * x;
      return out;
    },
    biome() { return { id: 'mountain', next: 'mountain', mix: 0 }; },
    grip() { return 1; },
  };
  return road;
}
