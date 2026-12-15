// STUB: always alone. Real version loads trystero with a dynamic import inside createNet.
export function createNet({ room, name, car, color }) {
  const t0 = performance.now();
  return {
    status: 'alone', onchange: null,
    time: () => (performance.now() - t0) / 1000,
    send() {}, peers: () => [], leave: async () => {},
  };
}
