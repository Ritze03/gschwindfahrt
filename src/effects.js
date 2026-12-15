// STUB: plain render.
export function createEffects(renderer, scene, camera) {
  return {
    event() {},
    update({ speed01 = 0 } = {}) { camera.fov = 70 + speed01 * 15; camera.updateProjectionMatrix(); },
    render() { renderer.render(scene, camera); },
    resize(w, h) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); },
  };
}
