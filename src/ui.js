import * as THREE from 'three';
import kit from './kit.js';

const ABILITY = {
  none: 'All-rounder', ram: n => `Rams ${n} car${n > 1 ? 's' : ''} before crashing`,
  rail: 'Rides guard rails', flip: 'Launches any car it hits, recharges in 600 m', grip: 'Keeps speed in bends',
};
const HEADLINES = [
  "That was a lorry's right of way.", 'The guard rail won that argument.', 'Parking skills: zero. Speed: plenty.',
  'Your car left the chat.', 'Free sightseeing, upside down.', 'Wheels are optional, apparently.',
  'The other car had the right of way. And a bigger bumper.', 'Brakes are the pedal on the left.',
  'Crumple zone tested. It works.', 'Well, that was fast. Very fast. Briefly.', 'Gravity sends its regards.',
];
const WORDS_A = ['fast', 'red', 'happy', 'brave', 'quick', 'lucky', 'wild', 'sunny', 'calm', 'bold'];
const WORDS_B = ['otter', 'fox', 'panda', 'lynx', 'gecko', 'moose', 'koala', 'hare', 'owl', 'seal'];
const KEY = 'gschwindfahrt.ui';

function h(tag, cls, text, parent) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
}
const fmtDist = d => d >= 1000 ? (d / 1000).toFixed(2) + ' km' : Math.floor(d) + ' m';
const css = n => '#' + n.toString(16).padStart(6, '0');

export function createUI(root, { cars, colors, onStart, onMenu, onMute, onVolume, volume = 0.8, muted = false }) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* ignore */ }
  const urlRoom = new URLSearchParams(location.search).get('room') || '';
  let car = Math.min(Math.max(saved.car | 0, 0), cars.length - 1);
  let color = Math.min(Math.max(saved.color | 0, 0), colors.length - 1);
  let startedCar = cars[car];
  let menuOn = true, best = 0;

  // stat bars scaled between the smallest and largest value of all cars
  const statOf = {
    top: c => c.stats.top, accel: c => c.stats.accel, steer: c => c.stats.steer,
    size: c => c.stats.width * c.length,
  };
  const range = {};
  for (const k in statOf) {
    const v = cars.map(statOf[k]);
    range[k] = [Math.min(...v), Math.max(...v)];
  }

  // ---- menu ----
  const menu = h('div', 'menu', null, root);
  const panel = h('div', 'panel', null, menu);
  h('h1', 'title', 'Gschwindfahrt', panel);
  const pick = h('div', 'pick', null, panel);
  const prev = h('button', 'arrow', '‹', pick);
  prev.setAttribute('aria-label', 'Previous car');
  const stage = h('div', 'stage', null, pick);
  const cv = h('canvas', 'preview', null, stage);
  const next = h('button', 'arrow', '›', pick);
  next.setAttribute('aria-label', 'Next car');
  const cname = h('div', 'cname', '', panel);
  const blurb = h('div', 'blurb', '', panel);
  const bars = {};
  const bw = h('div', 'bars', null, panel);
  for (const [k, t] of [['top', 'Top speed'], ['accel', 'Acceleration'], ['steer', 'Steering'], ['size', 'Size']]) {
    h('span', null, t, bw);
    bars[k] = h('i', null, null, h('b', null, null, bw));
  }
  const ability = h('div', 'ability', '', panel);
  const sw = h('div', 'swatches', null, panel);
  const swBtns = colors.map((c, i) => {
    const b = h('button', 'sw', null, sw);
    b.style.background = css(c.hex);
    b.title = c.name;
    b.setAttribute('aria-label', c.name);
    b.onclick = () => { color = i; refresh(); };
    return b;
  });
  const nameIn = h('input', 'field', null, panel);
  nameIn.maxLength = 16; nameIn.placeholder = 'Your name'; nameIn.value = saved.name || '';
  nameIn.setAttribute('aria-label', 'Your name');
  const soloBtn = h('button', 'go', 'Drive solo', panel);
  const roomRow = h('div', 'roomrow', null, panel);
  const roomIn = h('input', 'field', null, roomRow);
  roomIn.maxLength = 32; roomIn.setAttribute('aria-label', 'Room code');
  roomIn.value = urlRoom || `${WORDS_A[Math.random() * 10 | 0]}-${WORDS_B[Math.random() * 10 | 0]}-${Math.random() * 90 + 10 | 0}`;
  const copyBtn = h('button', 'small', 'Copy link', roomRow);
  const roomBtn = h('button', 'go', 'Drive with friends', panel);
  (urlRoom ? roomBtn : soloBtn).classList.add('main');
  const bestEl = h('div', 'bestline', '', panel);
  const audioRows = [];
  const audioRow = (parent) => { // Mute and volume, built twice (menu and HUD) and kept in step
    const row = h('div', 'tlbtns', null, parent);
    const mb = h('button', 'small', 'Mute', row);
    const lab = h('label', 'vol', 'Volume', row);
    const sl = h('input', null, null, lab);
    sl.type = 'range'; sl.min = 0; sl.max = 100; sl.title = 'Volume'; sl.setAttribute('aria-label', 'Volume');
    sl.oninput = () => { onVolume?.(sl.value / 100); setVol(sl.value); if (sl.value > 0) setMuted(false); };
    sl.onchange = () => sl.blur(); // arrow keys must steer again
    mb.onclick = () => setMuted(!!onMute());
    audioRows.push({ mb, sl }); return row;
  };
  const setMuted = (m) => audioRows.forEach((r) => { r.mb.textContent = m ? 'Unmute' : 'Mute'; });
  const setVol = (v) => audioRows.forEach((r) => { r.sl.value = v; });
  audioRow(panel).classList.add('arow');
  h('div', 'hint', 'W/S or arrows: gas, brake, steer. Mouse: move steers, left/right button gas/brake. Pad: stick, RT, LT. Close calls at top speed: +15 km/h, up to 5x. Space: back in after a crash.', panel);

  // ---- preview ----
  const rend = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true });
  rend.setClearColor(0, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x556070, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(3, 5, 4); scene.add(sun);
  const cam = new THREE.PerspectiveCamera(30, 1.6, 0.1, 50);
  let model = null, spin = 0, raf = 0, last = 0, padHeld = false;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function buildModel() {
    if (model) scene.remove(model);
    model = kit.mesh(cars[car], colors[color].hex);
    scene.add(model);
    const L = cars[car].length;
    cam.position.set(0, L * 0.38, L * 1.5 + 1.8); cam.lookAt(0, 0.6, 0);
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1); last = now;
    const w = stage.clientWidth, hh = stage.clientHeight;
    if (cv.width !== w * devicePixelRatio | 0 || cv.height !== hh * devicePixelRatio | 0) {
      rend.setPixelRatio(devicePixelRatio); rend.setSize(w, hh, false);
      cam.aspect = w / hh; cam.updateProjectionMatrix();
    }
    if (!still) spin += dt * 0.5;
    model.rotation.y = still ? 0.6 : spin;
    rend.render(scene, cam);
    pollPad();
  }
  function pollPad() {
    const p = document.hasFocus() && navigator.getGamepads && [...navigator.getGamepads()].find(Boolean);
    if (!p) { padHeld = false; return; }
    const dir = p.buttons[15]?.pressed || p.axes[0] > 0.6 ? 1 : p.buttons[14]?.pressed || p.axes[0] < -0.6 ? -1 : 0;
    const a = p.buttons[0]?.pressed;
    if (!padHeld && (dir || a)) { if (a) start(urlRoom ? 'room' : 'solo'); else go(dir); }
    padHeld = !!(dir || a);
  }

  function refresh() {
    const c = cars[car];
    cname.textContent = c.name; blurb.textContent = c.blurb;
    for (const k in statOf) {
      const [lo, hi] = range[k];
      bars[k].style.width = (15 + 85 * (statOf[k](c) - lo) / (hi - lo || 1)).toFixed(0) + '%';
    }
    const a = ABILITY[c.ability];
    ability.textContent = typeof a === 'function' ? a(c.stats.ram) : a;
    swBtns.forEach((b, i) => b.classList.toggle('on', i === color));
    buildModel();
  }
  function go(d) { car = (car + d + cars.length) % cars.length; refresh(); }
  prev.onclick = () => go(-1); next.onclick = () => go(1);

  function link() {
    return location.origin + location.pathname + '?room=' + encodeURIComponent(roomIn.value.trim());
  }
  copyBtn.onclick = () => {
    const t = link();
    const done = () => { copyBtn.textContent = 'Copied!'; setTimeout(() => { copyBtn.textContent = 'Copy link'; }, 1500); };
    const fallback = () => { roomIn.select(); try { document.execCommand('copy'); done(); } catch (e) { /* ignore */ } };
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(done, fallback); else fallback();
  };

  function start(mode) {
    const name = nameIn.value.trim().slice(0, 16) || 'Driver';
    const code = roomIn.value.trim().replace(/\s+/g, '-') || 'room';
    try { localStorage.setItem(KEY, JSON.stringify({ name: nameIn.value.trim(), car, color })); } catch (e) { /* ignore */ }
    if (mode === 'room') history.replaceState(null, '', '?room=' + encodeURIComponent(code));
    startedCar = cars[car];
    onStart({ mode, room: mode === 'room' ? code : '', name, car, color });
  }
  soloBtn.onclick = () => start('solo');
  roomBtn.onclick = () => start('room');

  addEventListener('keydown', e => {
    if (!menuOn || e.ctrlKey || e.metaKey || e.altKey) return;
    const typing = e.target.tagName === 'INPUT';
    if (!typing && e.key === 'ArrowLeft') { go(-1); e.preventDefault(); }
    else if (!typing && e.key === 'ArrowRight') { go(1); e.preventDefault(); }
    else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { start(urlRoom ? 'room' : 'solo'); e.preventDefault(); }
  });

  // ---- HUD ----
  const hud = h('div', 'hud', null, root);
  const tl = h('div', 'tl', null, hud);
  const roomEl = h('div', 'roomcode', '', tl);
  const statusEl = h('div', 'status', '', tl);
  const btns = h('div', 'tlbtns', null, tl);
  audioRow(btns);
  const menuBtn = h('button', 'small', 'Menu', btns);
  setVol(Math.round(volume * 100)); setMuted(muted);
  menuBtn.onclick = () => { onMenu(); };
  const tm = h('div', 'tm', null, hud);
  const distEl = h('div', 'dist', '', tm);
  const bestHud = h('div', 'besthud', '', tm);
  const boostBar = h('i', null, null, h('div', 'boost', null, tm));
  const safeEl = h('div', 'safe', 'Safe', tm);
  const slipEl = h('div', 'safe slip', 'Slipstream', tm);
  const chipOf = (cls) => { const el = h('div', 'chip ' + cls, null, hud); return { el, dot: h('span', 'dot', null, el), name: h('span', 'rn', '', el), d: h('b', null, '', el) }; };
  const chipA = chipOf('ahead'), chipB = chipOf('behind');
  const rankEl = h('ol', 'rank', null, hud);
  const rows = [];
  for (let i = 0; i < 8; i++) {
    const li = h('li', null, null, rankEl);
    rows.push({ li, dot: h('span', 'dot', null, li), name: h('span', 'rn', '', li), d: h('span', 'rd', '', li), g: h('span', 'rg', '', li), c: {} });
  }
  const br = h('div', 'br', null, hud);
  const ramEl = h('div', 'rams', null, br);
  const ring = h('div', 'ring', null, br);
  const ringFill = h('i', null, null, ring);
  const stk = h('div', 'stk', null, br);
  const stkTxt = h('b', null, '', stk);
  const stkPips = h('span', 'pips', null, stk), pips = [0, 1, 2, 3, 4].map(() => h('i', null, null, stkPips));
  const stkBar = h('i', null, null, h('div', 'stkbar', null, stk));
  let lastStacks = 0;
  const speedEl = h('div', 'speed', '', br);
  const unit = h('small', null, ' km/h', speedEl);
  const speedNum = document.createTextNode('0');
  speedEl.insertBefore(speedNum, unit);
  const dead = h('div', 'dead', null, hud);
  const headEl = h('h2', null, '', dead);
  const deadDist = h('div', 'ddist', '', dead);
  const newBest = h('div', 'nb', 'New best!', dead);
  const deadHint = h('div', 'dhint', '', dead);
  const toastEl = h('div', 'toast', '', hud);
  let toastTimer = 0;

  // only touch the DOM when a value changed
  const cache = new Map();
  function set(el, key, v) {
    if (cache.get(key) === v) return;
    cache.set(key, v); el.textContent = v;
  }
  function show(el, key, on) {
    if (cache.get(key) === on) return;
    cache.set(key, on); el.style.display = on ? '' : 'none';
  }
  let wasAlive = true;
  // chip for the nearest player ahead / behind; names come from the network, so textContent only
  function chip(ch, key, p, arrow) {
    show(ch.el, key, !!p);
    if (!p) return;
    if (cache.get(key + 'c') !== p.color) { cache.set(key + 'c', p.color); const c = css(colors[p.color]?.hex ?? 0xffffff); ch.dot.style.background = c; ch.el.style.borderColor = c; }
    set(ch.name, key + 'n', p.name); set(ch.d, key + 'd', arrow + ' ' + p.d + ' m');
  }

  function update(s) {
    if (s.best != null) best = s.best;
    if (menuOn) {
      bestEl.textContent = best > 0 ? 'Best distance: ' + fmtDist(best) : '';
      return;
    }
    set(speedNum, 'sp', Math.round(s.speedKmh));
    set(distEl, 'dist', fmtDist(s.dist));
    set(bestHud, 'best', best > 0 ? 'Best ' + fmtDist(best) : '');
    const bw = Math.round(s.boost * 100);
    if (cache.get('bo') !== bw) { cache.set('bo', bw); boostBar.style.width = bw + '%'; }
    const nStk = s.stacks | 0;
    show(stk, 'stkon', nStk > 0);
    if (nStk > 0) {
      set(stkTxt, 'stk', '+' + 15 * nStk + ' km/h');
      pips.forEach((p, i) => p.classList.toggle('on', i < nStk));
      stkBar.style.width = Math.round(Math.max(0, Math.min(1, (s.stackT || 0) / 5)) * 100) + '%';
      stk.classList.toggle('max', nStk >= 5);
      if (nStk > lastStacks) { stk.classList.remove('pop'); void stk.offsetWidth; stk.classList.add('pop'); }
    }
    lastStacks = nStk;
    show(slipEl, 'slipon', (s.draft || 0) > 0.15);
    chip(chipA, 'ca', s.alive ? s.ahead : null, '▲'); chip(chipB, 'cb', s.alive ? s.behind : null, '▼');
    show(safeEl, 'safeon', s.safe > 0);
    if (s.safe > 0) set(safeEl, 'safe', 'Safe ' + Math.ceil(s.safe));

    const ab = startedCar.ability;
    show(ramEl, 'ramon', ab === 'ram');
    show(ring, 'ringon', ab === 'flip');
    if (ab === 'ram') {
      const n = startedCar.stats.ram;
      while (ramEl.children.length < n) h('span', 'ram', '■', ramEl);
      const key = 'r' + s.ramLeft;
      if (cache.get('ram') !== key) {
        cache.set('ram', key);
        [...ramEl.children].forEach((c, i) => c.classList.toggle('used', i >= s.ramLeft));
      }
    } else if (ab === 'flip') {
      const c = Math.round(s.charge * 50) * 2;
      if (cache.get('ch') !== c) { cache.set('ch', c); ringFill.style.width = c + '%'; ring.classList.toggle('full', c >= 100); }
    }

    set(roomEl, 'room', s.room ? 'Room ' + s.room : '');
    const st = { connecting: 'Connecting...', alone: 'Waiting for friends', failed: 'Could not connect' }[s.status];
    const players = s.ranking ? s.ranking.length : 0;
    set(statusEl, 'status', s.room ? (st || players + ' players') : '');

    show(rankEl, 'rankon', !!s.room && !!s.ranking);
    if (s.room && s.ranking) {
      rows.forEach((r, i) => {
        const p = s.ranking[i];
        show(r.li, 'row' + i, !!p);
        if (!p) return;
        const c = r.c;
        if (c.color !== p.color) { c.color = p.color; r.dot.style.background = css(colors[p.color]?.hex ?? 0xffffff); }
        if (c.name !== p.name) { c.name = p.name; r.name.textContent = p.name; }
        const d = fmtDist(p.dist) + (p.alive ? '' : ' ✖');
        if (c.d !== d) { c.d = d; r.d.textContent = d; }
        const g = p.ds == null ? '' : (p.ds >= 0 ? '▲ ' : '▼ ') + Math.abs(p.ds) + ' m';
        if (c.g !== g) { c.g = g; r.g.textContent = g; }
        if (c.me !== p.me) { c.me = p.me; r.li.classList.toggle('me', !!p.me); }
      });
    }

    if (!s.alive && wasAlive) {
      headEl.textContent = HEADLINES[Math.random() * HEADLINES.length | 0];
      deadHint.textContent = 'Space, click or A to get back in' + (s.room ? ' next to your group' : '');
    }
    wasAlive = s.alive;
    show(dead, 'dead', !s.alive);
    if (!s.alive) {
      set(deadDist, 'dd', 'You got ' + fmtDist(s.dist));
      show(newBest, 'nb', s.dist > 0 && s.dist >= best);
    }
  }

  function showMenu() {
    menuOn = true; menu.style.display = ''; hud.style.display = 'none';
    last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
  }
  function showHud() {
    menuOn = false; menu.style.display = 'none'; hud.style.display = '';
    cancelAnimationFrame(raf); raf = 0; wasAlive = true; cache.clear();
    rows.forEach(r => { r.c = {}; });
    document.activeElement?.blur?.();
  }
  function toast(text) {
    toastEl.textContent = text; toastEl.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('on'), 2200);
  }

  refresh();
  showMenu();
  return { showMenu, showHud, update, toast };
}
