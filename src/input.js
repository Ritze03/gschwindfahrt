export function createInput(target) {
  const keys = new Set(); let action = false, back = false;
  const dn = (e) => {
    if (!keys.has(e.code)) { if (e.code === 'Space' || e.code === 'Enter') action = true; if (e.code === 'Escape') back = true; }
    keys.add(e.code);
  };
  const up = (e) => keys.delete(e.code);
  target.addEventListener('keydown', dn); target.addEventListener('keyup', up);
  return {
    poll() {
      const k = (...c) => c.some((x) => keys.has(x));
      const r = { steer: (k('ArrowRight', 'KeyD') ? 1 : 0) - (k('ArrowLeft', 'KeyA') ? 1 : 0),
        gas: k('ArrowUp', 'KeyW') ? 1 : 0, brake: k('ArrowDown', 'KeyS') ? 1 : 0, action, back, device: 'keyboard' };
      action = false; back = false; return r;
    },
    rumble() {},
    dispose() { target.removeEventListener('keydown', dn); target.removeEventListener('keyup', up); },
  };
}
