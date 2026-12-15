import * as THREE from 'three';
import { CARS } from './cars/index.js';
import { COLORS } from './config.js';

// STUB: boxes only. Instance matrices are relative to a group at `origin`.
export function createFleet(scene, road) {
  const group = new THREE.Group(); scene.add(group);
  const geo = new THREE.BoxGeometry(1, 1.3, 1).translate(0, 0.65, 0);
  const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff }), 256);
  im.frustumCulled = false; group.add(im);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), w = { x: 0, y: 0, z: 0 }, col = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  return {
    update({ traffic = [], peers = [], origin, dt }) {
      group.position.set(origin.x, origin.y, origin.z);
      let n = 0;
      const put = (s, x, dir, wd, len, color) => {
        if (n >= 256) return;
        road.toWorld(s, x, w);
        q.setFromAxisAngle(up, road.at(s).heading + (dir < 0 ? Math.PI : 0));
        p.set(w.x - origin.x, w.y - origin.y, w.z - origin.z); sc.set(wd, 1, len);
        im.setMatrixAt(n, m.compose(p, q, sc)); im.setColorAt(n, col.setHex(color)); n++;
      };
      for (const c of traffic) put(c.s, c.x, c.dir, c.w, c.l, COLORS[c.color].hex);
      for (const c of peers) put(c.s, c.x, 1, CARS[c.car].stats.width, CARS[c.car].length, COLORS[c.color].hex);
      im.count = n; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    },
    dispose() { scene.remove(group); geo.dispose(); },
  };
}
