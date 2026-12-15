// STUB: one start button.
export function createUI(root, { onStart }) {
  const btn = document.createElement('button');
  btn.textContent = 'Start';
  btn.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)';
  btn.onclick = () => onStart({ mode: 'solo', room: '', name: 'Driver', car: 0, color: 0 });
  root.appendChild(btn);
  return {
    showMenu() { btn.style.display = ''; },
    showHud() { btn.style.display = 'none'; },
    update() {}, toast() {},
  };
}
