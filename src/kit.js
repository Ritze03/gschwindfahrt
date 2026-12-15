import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function finish(g, color) {
  if (g.index) g = g.toNonIndexed();
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  const n = g.attributes.position.count;
  const c = new THREE.Color(color === undefined ? 0xffffff : color);
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}
function place(g, o = {}) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(o.x || 0, o.y || 0, o.z || 0),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0)),
    new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  return g;
}
export function box(w, h, l, o = {}) {
  return finish(place(new THREE.BoxGeometry(w, h, l), o), o.color);
}
// profile: [[z,y],...] side outline; extruded across width, centred on x.
export function prism(profile, width, o = {}) {
  const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(-z, y)));
  let g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false, steps: 1 });
  g.translate(0, 0, -width / 2);
  // (X,Y,Z) -> (x=Z, y=Y, z=-X): shape X becomes -z, extrusion becomes x
  g.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1));
  return finish(place(g, o), o.color);
}
// box with a smaller top: bottom w1 x l1, top w2 x l2, height h; base at y=0 of the box centre.
export function taper(w1, w2, h, l1, l2, o = {}) {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const top = p.getY(i) > 0;
    p.setXYZ(i, p.getX(i) * (top ? w2 : w1), p.getY(i) * h, p.getZ(i) * (top ? l2 : l1));
  }
  return finish(place(g, o), o.color);
}
export function wheel(radius, width, o = {}) {
  const tyre = new THREE.CylinderGeometry(radius, radius, width, 12);
  tyre.rotateZ(Math.PI / 2);
  const tg = finish(tyre, 0x1c1c1f);
  const hub = new THREE.CylinderGeometry(radius * 0.55, radius * 0.55, width * 1.02, 8);
  hub.rotateZ(Math.PI / 2);
  const hg = finish(hub, 0xc8ccd2);
  const m = mergeGeometries([tg, hg]);
  return place(m, o);
}
export function merge(list) {
  return mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)));
}
const cache = new Map();
export function mesh(carDef, hex) {
  let e = cache.get(carDef.id);
  if (!e) { e = carDef.parts({ box, prism, taper, wheel, merge, mesh }); cache.set(carDef.id, e); }
  const group = new THREE.Group();
  const paint = new THREE.Mesh(e.paint, new THREE.MeshLambertMaterial({ color: hex, flatShading: true }));
  const details = new THREE.Mesh(e.details, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  group.add(paint, details);
  return group;
}
export default { box, prism, taper, wheel, merge, mesh };
