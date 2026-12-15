import * as THREE from 'three';
import { HALF_ROAD } from './config.js';

// STUB: straight road plane with dashes; follows the player along -z.
export function createWorld(scene, road) {
  scene.background = new THREE.Color(0x9fd3ff);
  scene.fog = new THREE.Fog(0x9fd3ff, 100, 500);
  const g = new THREE.Group(); scene.add(g);
  const lamb = (c) => new THREE.MeshLambertMaterial({ color: c });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000).rotateX(-Math.PI / 2), lamb(0x5a8f4a)); ground.position.y = -0.05; g.add(ground);
  const asph = new THREE.Mesh(new THREE.PlaneGeometry(HALF_ROAD * 2, 1000).rotateX(-Math.PI / 2), lamb(0x444448)); g.add(asph);
  for (let i = -250; i < 250; i++) for (const lx of [-6.6, -2.2, 2.2, 6.6]) {
    const d = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 4), lamb(0xeeeeee)); d.position.set(lx, 0.02, i * 8); g.add(d);
  }
  const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(30, 60, 20); scene.add(sun, new THREE.AmbientLight(0xffffff, 0.8));
  return {
    update(s) { const p = road.at(s); g.position.set(p.px, 0, Math.round(p.pz / 8) * 8); },
    dispose() { scene.remove(g, sun); },
  };
}
