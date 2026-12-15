// All sound is synthesised with WebAudio. Nothing is created before resume().
const BPM = 128, STEP = 60 / BPM / 4, AHEAD = 0.15, MAX_LIVE = 90;
const KEY = 'gschwindfahrt.muted', VKEY = 'gschwindfahrt.volume';
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const rnd = (a, b) => a + Math.random() * (b - a);

// 8 bars per variation, one chord per 2 bars. Triads in MIDI; bass roots.
const CHORDS = [
  [[57, 60, 64], [53, 57, 60], [55, 60, 64], [55, 59, 62]], // A: Am F C G
  [[57, 60, 64], [55, 59, 62], [53, 57, 60], [52, 56, 59]], // B: Am G F E
];
const BASS = [[33, 29, 36, 31], [33, 31, 29, 28]];
const ARP = [[0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 3, 2, 1, 2, 1], [0, 2, 1, 2, 0, 2, 1, 2, 3, 2, 1, 2, 3, 2, 1, 0]];
// lead: chord-tone index per 16th (0-2 = triad, 3-5 = octave up), -1 = rest
const LEAD = [[2, -1, -1, 1, -1, -1, 0, -1, -1, 1, -1, -1, 2, -1, 3, -1],
  [3, -1, 2, -1, 1, -1, 2, -1, 3, -1, -1, 4, -1, -1, 5, -1]];

export function createAudio() {
  let ctx = null, live = 0, noiseBuf = null;
  let master, musicBus, musicLP, engineBus, fxBus;
  let eng = null, wind = null;
  let nextTime = 0, step = 0, timer = 0;
  let intensity = 0, survived = 0, alive = true, gear = 0, dip = 0, lastScrape = 0, lastBump = 0;
  let muted = false;
  try { muted = localStorage.getItem(KEY) === '1'; } catch (e) { /* no storage */ }

  let volume = 0.8;
  try {
    const sv = localStorage.getItem(VKEY);
    if (sv !== null && sv !== '' && Number.isFinite(+sv)) volume = Math.min(1, Math.max(0, +sv));
  } catch (e) { /* no storage */ }
  const level = () => (muted ? 0 : volume * volume / 0.8);  // 0.8 at the default
  const layer = (k) => clamp((intensity - (k - 1) * 0.2) / 0.15); // layers 1..5 fade in

  function done(nodes) {
    live++;
    return () => { for (const n of nodes) { try { n.disconnect(); } catch (e) { /* gone */ } } live--; };
  }

  // one-shot oscillator, exponential pitch ramp f0 -> f1, optional low-pass
  function tone(t, type, f0, f1, dur, vol, dest, cut = 0, atk = 0.004, detune = 0) {
    if (live >= MAX_LIVE || vol < 0.003) return null;
    const o = ctx.createOscillator(), g = ctx.createGain(), nodes = [o, g];
    o.type = type; o.detune.value = detune;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (cut) {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut;
      nodes.push(f); o.connect(f); f.connect(g);
    } else o.connect(g);
    g.connect(dest);
    o.onended = done(nodes);
    o.start(t); o.stop(t + dur + 0.05);
    return o;
  }

  // one-shot filtered noise, filter sweeps f0 -> f1, optional pan
  function noise(t, dur, vol, dest, type, f0, f1 = f0, q = 1, pan = null, atk = 0.003) {
    if (live >= MAX_LIVE || vol < 0.003) return;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    const nodes = [s, f, g];
    s.buffer = noiseBuf;
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g);
    if (pan !== null && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner(); p.pan.value = pan; nodes.push(p);
      g.connect(p); p.connect(dest);
    } else g.connect(dest);
    s.onended = done(nodes);
    s.start(t, rnd(0, 0.5)); s.stop(t + dur + 0.05);
  }

  function loopNoise(filterType, q) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = filterType; f.Q.value = q; g.gain.value = 0;
    s.connect(f); f.connect(g); s.start(0, rnd(0, 0.5));
    return { f, g };
  }

  function init() {
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return;
    try { ctx = new AC(); } catch (e) { ctx = null; return; }
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -14; lim.knee.value = 18; lim.ratio.value = 6;
    lim.attack.value = 0.005; lim.release.value = 0.2;
    master = ctx.createGain(); master.gain.value = level();
    master.connect(lim); lim.connect(ctx.destination);
    musicBus = ctx.createGain(); musicBus.gain.value = 0.55;
    musicLP = ctx.createBiquadFilter(); musicLP.type = 'lowpass'; musicLP.frequency.value = 3500;
    musicBus.connect(musicLP); musicLP.connect(master);
    engineBus = ctx.createGain(); engineBus.gain.value = 0.4; engineBus.connect(master);
    fxBus = ctx.createGain(); fxBus.gain.value = 0.9; fxBus.connect(master);

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // engine: three detuned oscillators and noise -> low-pass
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500;
    const eg = ctx.createGain(); eg.gain.value = 0;
    lp.connect(eg); eg.connect(engineBus);
    const oscs = [['sawtooth', 0], ['square', 7], ['sawtooth', -9]].map(([type, det]) => {
      const o = ctx.createOscillator(); o.type = type; o.detune.value = det;
      o.frequency.value = 50; o.connect(lp); o.start(); return o;
    });
    const n = loopNoise('bandpass', 0.8); n.f.frequency.value = 400; n.g.connect(engineBus);
    eng = { oscs, lp, eg, n };
    const w = loopNoise('bandpass', 0.7); w.g.connect(fxBus);
    wind = w;

    nextTime = ctx.currentTime + 0.1; step = 0;
    timer = setInterval(tick, 25);
  }

  // ---- music ----
  function tick() {
    if (!ctx) return;
    const now = ctx.currentTime;
    if (ctx.state !== 'running') { nextTime = now + 0.05; return; }
    if (nextTime < now - 0.05) { // tab was hidden: skip what we missed
      const n = Math.ceil((now - nextTime) / STEP);
      nextTime += n * STEP; step += n;
    }
    while (nextTime < now + AHEAD) { playStep(step % 256, nextTime); nextTime += STEP; step++; }
  }

  function playStep(s, t) {
    const bar = s >> 4, k = s & 15, v = bar >> 3, ci = (bar >> 1) & 3;
    const chord = CHORDS[v][ci], root = BASS[v][ci];
    const L1 = layer(1), L2 = layer(2), L3 = layer(3), L4 = layer(4), L5 = layer(5);
    // layer 1: bass and pad
    if ((k & 1) === 0) {
      const m = root + (k === 6 || k === 14 ? 12 : 0);
      tone(t, 'sawtooth', hz(m), hz(m), STEP * 1.8, 0.32 * L1, musicBus, 380 + 600 * L2);
    }
    if ((s & 31) === 0) {
      for (let i = 0; i < 3; i++) {
        tone(t, 'sawtooth', hz(chord[i]), hz(chord[i]), STEP * 32, 0.07 * L1, musicBus, 1100, STEP * 8, i * 9 - 9);
      }
    }
    // layer 2: kick, clap, closed hats
    if (L2 > 0.02) {
      if ((k & 3) === 0) {
        tone(t, 'sine', 160, 42, 0.16, 0.95 * L2, musicBus);
        noise(t, 0.02, 0.12 * L2, musicBus, 'highpass', 3000);
      }
      if (k === 4 || k === 12) noise(t, 0.13, 0.22 * L2, musicBus, 'bandpass', 1800, 1500, 1.2);
      if ((k & 3) === 2) noise(t, 0.04, 0.1 * L2, musicBus, 'highpass', 7500);
    }
    // layer 3: arpeggio
    if (L3 > 0.02) {
      const i = ARP[v][k];
      const m = i > 2 ? chord[i - 3] + 24 : chord[i] + 12;
      tone(t, 'square', hz(m), hz(m), STEP * 1.5, 0.07 * L3, musicBus, 2600);
    }
    // layer 4: lead and open hats
    if (L4 > 0.02) {
      const i = LEAD[v][k];
      if (i >= 0) {
        const m = i > 2 ? chord[i - 3] + 24 : chord[i] + 12;
        tone(t, 'sawtooth', hz(m), hz(m), STEP * 3, 0.1 * L4, musicBus, 3200, 0.01, -6);
        tone(t, 'sawtooth', hz(m), hz(m), STEP * 3, 0.1 * L4, musicBus, 3200, 0.01, 6);
      }
      if ((s & 7) === 6) noise(t, 0.16, 0.12 * L4, musicBus, 'highpass', 6500);
    }
    // layer 5: snare fill every 4th bar, crash every 8th
    if (L5 > 0.02) {
      if ((bar & 3) === 3 && k >= 12) noise(t, 0.09, (0.14 + (k - 12) * 0.05) * L5, musicBus, 'bandpass', 2200, 1800, 1);
      if ((bar & 7) === 0 && k === 0) noise(t, 1.2, 0.16 * L5, musicBus, 'highpass', 5000, 3500);
    }
  }

  // ---- events ----
  function boing(t) {
    const o = tone(t, 'sine', 200, 200, 0.9, 0.5, fxBus, 0, 0.01);
    if (!o) return;
    o.frequency.cancelScheduledValues(t);
    let f = 420;
    o.frequency.setValueAtTime(f, t);
    for (let i = 1; i <= 9; i++) {
      f = 300 + (i & 1 ? 1 : -1) * 220 * 0.7 ** i;
      o.frequency.linearRampToValueAtTime(f, t + i * 0.085);
    }
    tone(t + 0.5, 'sine', 600, 2400, 0.4, 0.12, fxBus, 0, 0.05);
  }

  function crash(t) {
    noise(t, 0.7, 1, fxBus, 'lowpass', 1800, 80);
    tone(t, 'sine', 110, 28, 0.6, 1, fxBus);
    tone(t, 'square', 180, 90, 0.25, 0.25, fxBus, 900);
    for (let i = 0; i < 10; i++) noise(t + rnd(0.12, 0.9), 0.05, rnd(0.08, 0.25), fxBus, 'bandpass', rnd(900, 5000), rnd(500, 2500), 4);
    let at = 0.8, gap = 0.26; // hubcap bouncing, then ringing out
    for (let i = 0; i < 7; i++, gap *= 0.72) {
      tone(t + at, 'sine', 3100, 2900, 0.25, 0.14 * 0.8 ** i, fxBus);
      at += gap;
    }
    tone(t + at, 'sine', 2350, 2300, 1.6, 0.1, fxBus, 0, 0.003);
    tone(t + at, 'sine', 3720, 3700, 1.2, 0.06, fxBus, 0, 0.003);
    tone(t + 1.5, 'triangle', 520, 150, 1, 0.16, fxBus, 0, 0.05); // sad slide
  }

  function event(ev) {
    if (!ctx || !ev) return;
    const t = ctx.currentTime + 0.01, p = clamp(ev.power == null ? 0.6 : ev.power);
    switch (ev.type) {
      case 'near':
        noise(t, 0.55, 0.12 + 0.4 * p, fxBus, 'bandpass', 2400, 450, 1.5, clamp((ev.side || 0) * 0.85, -1, 1), 0.15);
        break;
      case 'scrape':
        if (t - lastScrape < 0.12) return;
        lastScrape = t;
        noise(t, 0.14, 0.16, fxBus, 'bandpass', rnd(2200, 3400), 1500, 8);
        tone(t, 'square', rnd(700, 1100), 500, 0.12, 0.045, fxBus, 3000);
        break;
      case 'bump':
        if (t - lastBump < 0.15) return;
        lastBump = t;
        tone(t, 'sine', 110, 55, 0.12, 0.35 + 0.3 * (ev.power || 0), fxBus);
        noise(t, 0.08, 0.2, fxBus, 'lowpass', 600, 200);
        break;
      case 'ram':
        tone(t, 'sine', 130, 38, 0.4, 1, fxBus);
        noise(t, 0.3, 0.6, fxBus, 'lowpass', 900, 150);
        for (let i = 0; i < 5; i++) tone(t + rnd(0.05, 0.45), 'square', rnd(1200, 4000), rnd(600, 1500), 0.05, rnd(0.04, 0.1), fxBus, 5000);
        break;
      case 'flip': boing(t); break;
      case 'crash': crash(t); break;
    }
  }

  // ---- per frame ----
  function update({ speed01 = 0, gas = 0, boost = 0, alive: a = true, menu = false, dt = 0.016 } = {}) {
    if (!ctx) return;
    const now = ctx.currentTime;
    dt = clamp(dt, 0, 0.1);
    speed01 = clamp(speed01); gas = clamp(Number(gas) || 0);
    const b = boost ? clamp(Number(boost) || 1) : 0;
    if (a) {
      survived += dt;
      const target = clamp(Math.min(survived / 75, 1) * 0.55 + speed01 * 0.45 + b * 0.15);
      intensity += (target - intensity) * Math.min(1, dt * 0.6);
    } else { survived = 0; intensity = Math.max(0, intensity - dt * 1.5); }
    alive = a;

    // crash: duck and muffle the music
    musicBus.gain.setTargetAtTime(menu ? 0.07 : a ? 0.55 : 0.25, now, menu ? 0.5 : 0.15);
    musicLP.frequency.setTargetAtTime(a && !menu ? 3500 + layer(5) * 11000 : 380, now, a ? 0.4 : 0.08);

    // engine: 5 gears, quick pitch drop at each shift
    const g = Math.min(4, (speed01 * 5) | 0), f = speed01 * 5 - g;
    if (g !== gear) { if (g > gear) dip = 1; gear = g; }
    dip *= Math.exp(-dt * 9);
    const rpm = (g ? 0.42 + 0.58 * clamp(f) : 0.15 + 0.85 * clamp(f)) - 0.18 * dip;
    const fr = 34 + rpm * 62 + g * 5;
    for (let i = 0; i < 3; i++) eng.oscs[i].frequency.setTargetAtTime(fr * (i === 1 ? 2 : 1), now, 0.03);
    eng.lp.frequency.setTargetAtTime(260 + 900 * gas + 500 * rpm, now, 0.08);
    eng.eg.gain.setTargetAtTime(a ? (0.06 + 0.1 * gas) * (1 - 0.5 * dip) : 0, now, 0.06);
    eng.n.f.frequency.setTargetAtTime(300 + rpm * 700 + gas * 400, now, 0.1);
    eng.n.g.gain.setTargetAtTime(a ? 0.03 + 0.07 * gas : 0, now, 0.1);

    // wind: rises steeply with speed
    const w3 = speed01 * speed01 * speed01;
    wind.f.frequency.setTargetAtTime(350 + 1800 * speed01 * speed01, now, 0.15);
    wind.g.gain.setTargetAtTime(0.45 * w3, now, 0.15);
  }

  function setVolume(v) {
    v = +v;
    if (!Number.isFinite(v)) return;
    volume = Math.min(1, Math.max(0, v)); api.volume = volume;
    try { localStorage.setItem(VKEY, String(volume)); } catch (e) { /* ignore */ }
    if (volume > 0 && muted) setMuted(false);
    else if (ctx) master.gain.setTargetAtTime(level(), ctx.currentTime, 0.015);
  }

  function setMuted(m) {
    muted = !!m; api.muted = muted;
    try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch (e) { /* ignore */ }
    if (ctx) master.gain.setTargetAtTime(level(), ctx.currentTime, 0.015);
  }

  function resume() {
    if (!ctx) init();
    if (ctx && ctx.state === 'suspended') { try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ } }
  }

  const api = { muted, volume, resume, update, event, setMuted, setVolume };
  return api;
}
