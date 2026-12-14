'use strict';
// =====================================================================
// BROOKLYN FURY - core.js
// Shared constants, utilities, input, sound, music and game data.
// Loaded first. Every top-level name here is global for art.js, logic.js, ui.js.
// =====================================================================

const W = 960, H = 540;          // logical canvas size; everything draws in these units
const YMIN = 382, YMAX = 512;    // fight zone: allowed range of a fighter's feet y (depth)
const GRAV = 0.55;               // gravity per tick on z velocity
const FLAME_CD = 240;            // flame punch cooldown in ticks (60 ticks = 1 s)
const OUT = '#111111';           // outline colour for characters
const TF = '"Arial Black", Impact, sans-serif';  // title font family
const BF = 'Arial, Helvetica, sans-serif';       // body font family

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
let K = 1; // backing-pixels per logical pixel; ui.js sets ctx.setTransform(K,0,0,K,0,0) each frame
function resize() {
  const s = Math.min(innerWidth / W, innerHeight / H);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.style.width = Math.floor(W * s) + 'px';
  cv.style.height = Math.floor(H * s) + 'px';
  cv.width = Math.round(W * s * dpr);
  cv.height = Math.round(H * s * dpr);
  K = cv.width / W;
}
addEventListener('resize', resize);
resize();

// ---------- global state (assigned by logic.js / ui.js) ----------
let game = null;   // current run, see SPEC.md
let world = null;  // current level state, see SPEC.md
let scene = 'title';

// ---------- utils ----------
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sign = v => (v < 0 ? -1 : v > 0 ? 1 : 0);
function rng(seed) { // deterministic RNG, returns function -> [0,1)
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// shade('#rrggbb', f): f<0 darkens (-0.3 = 30% darker), f>0 lightens. Input MUST be 6-digit hex. Returns 'rgb(...)'.
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (f < 0) { r *= 1 + f; g *= 1 + f; b *= 1 + f; }
  else { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; }
  return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';
}
// Text: txt(c, 'HELLO', x, y, size, '#fff', 'center', body=false, outline=true). Baseline = middle.
function txt(c, s, x, y, size, col, align = 'center', body = false, outline = true) {
  c.font = body ? `bold ${size}px ${BF}` : `${size}px ${TF}`;
  c.textAlign = align; c.textBaseline = 'middle';
  if (outline) { c.lineJoin = 'round'; c.lineWidth = Math.max(3, size / 6); c.strokeStyle = 'rgba(0,0,0,0.85)'; c.strokeText(s, x, y); }
  c.fillStyle = col; c.fillText(s, x, y);
}
function wrapText(c, s, maxW) { // uses c.font as currently set
  const words = String(s).split(' '); const lines = []; let line = '';
  for (const wd of words) { const t = line ? line + ' ' + wd : wd; if (c.measureText(t).width > maxW && line) { lines.push(line); line = wd; } else line = t; }
  if (line) lines.push(line); return lines;
}
function rrect(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function ellipse(c, x, y, rx, ry, rot = 0) { c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, Math.PI * 2); }

// ---------- storage & settings ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem('bfury_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('bfury_' + k, JSON.stringify(v)); } catch (e) { } },
  del(k) { try { localStorage.removeItem('bfury_' + k); } catch (e) { } }
};
const settings = Object.assign({ difficulty: 1, music: 0.5, sfx: 0.8, shake: true, musicStyle: 'numetal' }, store.get('settings', {}));
function saveSettings() { store.set('settings', settings); Sound.applyVol(); }
const DIFF = [
  { name: 'EASY', dmg: 0.6, attackers: 1, aggr: 0.7, bossHp: 0.8 },
  { name: 'NORMAL', dmg: 1, attackers: 2, aggr: 1, bossHp: 1 },
  { name: 'HARD', dmg: 1.5, attackers: 3, aggr: 1.35, bossHp: 1.25 }
];
const diff = () => DIFF[settings.difficulty];

// ---------- input ----------
const ACTIONS = ['up', 'down', 'left', 'right', 'punch', 'kick', 'jump', 'block', 'flame'];
const ACTION_LABEL = { up: 'Move up', down: 'Move down', left: 'Move left', right: 'Move right', punch: 'Punch / pick up / eat', kick: 'Kick / throw', jump: 'Jump', block: 'Block', flame: 'Flame punch' };
const DEFAULT_KEYS = {
  p1: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', punch: 'KeyA', kick: 'KeyS', jump: 'KeyD', block: 'KeyF', flame: 'Space' },
  p2: { up: 'KeyI', down: 'KeyK', left: 'KeyJ', right: 'KeyL', punch: 'KeyU', kick: 'KeyO', jump: 'KeyP', block: 'KeyY', flame: 'KeyH' }
};
let keymap = store.get('keys', null) || JSON.parse(JSON.stringify(DEFAULT_KEYS));
for (const p of ['p1', 'p2']) { if (!keymap[p]) keymap[p] = { ...DEFAULT_KEYS[p] }; for (const a of ACTIONS) if (!keymap[p][a]) keymap[p][a] = DEFAULT_KEYS[p][a]; }
function resetKeys() { keymap = JSON.parse(JSON.stringify(DEFAULT_KEYS)); store.set('keys', keymap); }
function keyName(code) {
  if (!code) return '-';
  const m = { ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', Space: 'SPACE', Enter: 'ENTER', ShiftLeft: 'L-SHIFT', ShiftRight: 'R-SHIFT', ControlLeft: 'L-CTRL', ControlRight: 'R-CTRL', AltLeft: 'L-ALT', AltRight: 'R-ALT', Semicolon: ';', Comma: ',', Period: '.', Slash: '/', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`', Tab: 'TAB', Backspace: 'BKSP' };
  if (m[code]) return m[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'NUM ' + code.slice(6);
  return code.toUpperCase();
}
const Input = {
  down: new Set(), pressed: new Set(),
  rebinding: null,   // {p:'p1'|'p2', a:action} while waiting for a key
  click: null,       // {x,y} in logical coords, consumed by ui.js each tick
  held(p, a) { return this.down.has(keymap[p][a]); },
  hit(p, a) { return this.pressed.has(keymap[p][a]); },
  // menu actions: 'up','down','left','right','ok','back','pause'
  menuHit(a) {
    const map = { up: ['ArrowUp', keymap.p1.up], down: ['ArrowDown', keymap.p1.down], left: ['ArrowLeft', keymap.p1.left], right: ['ArrowRight', keymap.p1.right], ok: ['Enter', 'NumpadEnter', 'Space', keymap.p1.punch], back: ['Escape', 'Backspace'], pause: ['Escape'] }[a];
    for (const c of map) if (this.pressed.has(c)) return true;
    return false;
  },
  rebindKey(code) {
    const r = this.rebinding; this.rebinding = null;
    if (!r || code === 'Escape') return;
    for (const p of ['p1', 'p2']) for (const a of ACTIONS) if (keymap[p][a] === code) keymap[p][a] = keymap[r.p][r.a];
    keymap[r.p][r.a] = code; store.set('keys', keymap); Sound.play('select');
  },
  endTick() { this.pressed.clear(); this.click = null; }
};
addEventListener('keydown', e => {
  Sound.init();
  if (Input.rebinding) { e.preventDefault(); Input.rebindKey(e.code); return; }
  if (!Input.down.has(e.code)) Input.pressed.add(e.code);
  Input.down.add(e.code);
  const used = Object.values(keymap.p1).includes(e.code) || Object.values(keymap.p2).includes(e.code);
  if (used || ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab', 'Backspace'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', e => Input.down.delete(e.code));
addEventListener('blur', () => Input.down.clear());
cv.addEventListener('mousedown', e => {
  Sound.init();
  const r = cv.getBoundingClientRect();
  Input.click = { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
});

// ---------- sound effects (Web Audio, all procedural) ----------
const Sound = {
  ac: null, master: null, mus: null, fx: null, noise: null,
  init() {
    if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { this.ac = new AC(); } catch (e) { return; }
    const a = this.ac;
    this.master = a.createGain(); this.master.gain.value = 0.9;
    const comp = a.createDynamicsCompressor(); this.master.connect(comp); comp.connect(a.destination);
    this.mus = a.createGain(); this.mus.connect(this.master);
    this.fx = a.createGain(); this.fx.connect(this.master);
    const len = a.sampleRate, buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf; this.applyVol(); Music.start();
  },
  applyVol() { if (!this.ac) return; this.mus.gain.value = settings.music * 0.55; this.fx.gain.value = settings.sfx; },
  tone(type, f0, f1, dur, vol, delay = 0, dest) {
    const a = this.ac; if (!a) return; const t = a.currentTime + delay;
    const o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || this.fx); o.start(t); o.stop(t + dur + 0.02);
  },
  nz(dur, vol, ftype, f0, f1, delay = 0, q = 1, dest) {
    const a = this.ac; if (!a) return; const t = a.currentTime + delay;
    const s = a.createBufferSource(); s.buffer = this.noise;
    const f = a.createBiquadFilter(); f.type = ftype; f.Q.value = q; f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = a.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest || this.fx); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  },
  // layered impact sounds with small random pitch/filter variation.
  // type: punch|kick|heavy|bat|slash|gun|flame|block (anything else = punch). All routed through this.fx.
  hit(type) {
    if (!this.ac) return;
    const r = () => 0.9 + Math.random() * 0.2, p = r(), q = r();
    switch (type) {
      case 'kick': // fat thump + body crack
        this.nz(0.12, 0.75, 'lowpass', 1800 * q, 300, 0, 1); this.tone('sine', 135 * p, 42, 0.16, 0.85); this.tone('triangle', 320 * p, 110, 0.06, 0.25); break;
      case 'heavy': // knockdown / uppercut: deep boom
        this.nz(0.22, 0.95, 'lowpass', 1400 * q, 130, 0, 1); this.tone('sine', 95 * p, 32, 0.28, 1); this.tone('square', 60 * p, 28, 0.12, 0.25); break;
      case 'bat': // wooden crack + knock
        this.nz(0.07, 0.7, 'bandpass', 2600 * q, 900, 0, 1.4); this.tone('triangle', 780 * p, 240, 0.07, 0.3); this.tone('sine', 200 * p, 80, 0.16, 0.8); break;
      case 'slash': // swish + metallic ring
        this.nz(0.14, 0.5, 'highpass', 3200 * q, 7000, 0, 1); this.tone('triangle', 2500 * p, 1500, 0.14, 0.14); this.tone('sine', 140 * p, 70, 0.08, 0.35); break;
      case 'gun': // bullet impact: crack + thud
        this.nz(0.13, 0.9, 'lowpass', 5000 * q, 250, 0, 1); this.tone('sine', 150 * p, 45, 0.14, 0.7); this.tone('square', 850 * p, 200, 0.05, 0.2); break;
      case 'flame': // whoosh + crackle
        this.nz(0.4, 0.55, 'bandpass', 350 * q, 2600, 0, 0.9); this.nz(0.3, 0.35, 'highpass', 4000 * q, 7000, 0.05, 1); break;
      case 'block': // clang + thud
        this.tone('square', 900 * p, 820 * p, 0.07, 0.14); this.tone('triangle', 1430 * p, 1300 * p, 0.1, 0.15); this.tone('sine', 115 * p, 60, 0.1, 0.5); break;
      default: // fist: jab / cross
        this.nz(0.08, 0.6, 'lowpass', 2500 * q, 450, 0, 1); this.tone('sine', 175 * p, 62, 0.11, 0.65);
    }
  },
  // synthesized pain grunt ("ugh") or knockout yell. f = fighter; stores a voice pitch on f.vp once.
  // sawtooth through two parallel bandpass formant filters with a quick pitch drop. 4 audio nodes.
  voice(f, kind) {
    const a = this.ac; if (!a || !f) return;
    if (f.vp == null) f.vp = f.boss ? 0.5 : f.kind === 'marcus' ? 0.72 : f.kind === 'kat' ? 1.55 : f.kind === 'danny' ? 1 : 0.8 + Math.random() * 0.55;
    const ko = kind === 'ko', t = a.currentTime, dur = ko ? 0.55 : 0.2;
    const jit = 0.94 + Math.random() * 0.12, fs = Math.pow(f.vp, 0.4);
    const f0 = 135 * f.vp * jit * (ko ? 1.25 : 1), vol = (ko ? 1.7 : 1.2) * (f.boss ? 1.35 : 1);
    const o = a.createOscillator(), b1 = a.createBiquadFilter(), b2 = a.createBiquadFilter(), g = a.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * (ko ? 0.5 : 0.7), t + dur);
    const F1 = (ko ? 760 : 480) * fs * jit, F2 = (ko ? 1250 : 1000) * fs * jit;
    b1.type = 'bandpass'; b1.Q.value = 5; b1.frequency.setValueAtTime(F1, t); b1.frequency.exponentialRampToValueAtTime(F1 * 0.85, t + dur);
    b2.type = 'bandpass'; b2.Q.value = 5; b2.frequency.setValueAtTime(F2, t); b2.frequency.exponentialRampToValueAtTime(F2 * 0.85, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(b1); o.connect(b2); b1.connect(g); b2.connect(g); g.connect(this.fx);
    o.start(t); o.stop(t + dur + 0.02);
  },
  // soft low-health heartbeat (lub-dub)
  heart() { this.tone('sine', 62, 42, 0.12, 0.22); this.tone('sine', 54, 38, 0.15, 0.17, 0.17); },
  // names: punch kick swing heavy slash block hurt ko flame eat pickup oneup gun break land move select back thunder roar go clear charge water horn
  play(n) {
    if (!this.ac) return;
    switch (n) {
      case 'punch': case 'kick': case 'heavy': case 'slash': case 'block': this.hit(n); break;
      case 'swing': this.nz(0.12, 0.25, 'bandpass', 800, 2500, 0, 2); break;
      case 'hurt': this.tone('sawtooth', 260, 120, 0.18, 0.18); break;
      case 'ko': this.hit('heavy'); this.tone('sine', 100, 30, 0.45, 0.5); break;
      case 'flame': this.nz(0.9, 0.9, 'bandpass', 300, 3000, 0, 0.8); this.tone('sawtooth', 80, 40, 0.8, 0.5); this.tone('sine', 60, 30, 0.9, 0.7); break;
      case 'eat': [660, 880, 1320].forEach((f, i) => this.tone('square', f, f, 0.09, 0.15, i * 0.09)); break;
      case 'pickup': [523, 659, 784, 1046].forEach((f, i) => this.tone('square', f, f, 0.07, 0.12, i * 0.05)); break;
      case 'oneup': [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone('square', f, f, 0.09, 0.15, i * 0.07)); break;
      case 'gun': this.nz(0.25, 1, 'lowpass', 5000, 200); this.tone('square', 150, 40, 0.12, 0.4); break;
      case 'break': this.nz(0.3, 0.7, 'bandpass', 2500, 600, 0, 1.5); this.tone('triangle', 900, 300, 0.2, 0.15); break;
      case 'land': this.nz(0.1, 0.4, 'lowpass', 500, 100); break;
      case 'move': this.tone('square', 440, 440, 0.04, 0.08); break;
      case 'select': this.tone('square', 660, 990, 0.1, 0.12); break;
      case 'back': this.tone('square', 440, 220, 0.1, 0.1); break;
      case 'thunder': this.nz(2.2, 0.8, 'lowpass', 400, 60); break;
      case 'roar': this.tone('sawtooth', 110, 70, 0.8, 0.35); this.nz(0.8, 0.3, 'lowpass', 600, 200); break;
      case 'go': this.tone('square', 880, 880, 0.1, 0.12); this.tone('square', 880, 880, 0.1, 0.12, 0.15); break;
      case 'clear': [523, 659, 784, 659, 784, 1046].forEach((f, i) => this.tone('square', f, f, 0.12, 0.14, i * 0.11)); break;
      case 'charge': this.tone('sawtooth', 100, 300, 0.6, 0.2); break;
      case 'water': this.nz(0.6, 0.3, 'highpass', 2000, 4000); break;
      case 'horn': this.tone('square', 350, 350, 0.25, 0.05); this.tone('square', 440, 440, 0.25, 0.04); break;
    }
  }
};

// ---------- music (step sequencer). Music.play(name) with a TRACKS key. ----------
const midi = n => 440 * Math.pow(2, (n - 69) / 12);
const Music = {
  cur: null, track: null, next: 0, step: 0, timer: null,
  TRACKS: {
    menu: { bpm: 92, root: 45, prog: [0, -4, -2, -5], kick: 'x.....x...x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.xo', bass: [0, null, null, 0, null, null, null, 12, 0, null, 3, null, null, 5, null, null], pad: [0, 3, 7] },
    stage1: { bpm: 100, root: 43, prog: [0, 0, 3, -2], kick: 'x..x..x...x..x..', snare: '....x.......x...', hat: 'x.xxx.x.x.xxx.xo', bass: [0, null, 0, null, 10, null, 0, null, null, 0, null, 7, null, 10, 12, null], pad: [0, 3, 7] },
    stage2: { bpm: 96, root: 41, prog: [0, -2, -4, -5], kick: 'x.....x.x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', bass: [0, null, null, 7, null, null, 0, null, null, null, 3, null, 5, null, 7, null], pad: [0, 3, 10] },
    stage3: { bpm: 104, root: 40, prog: [0, 3, 5, 3], kick: 'x...x.x...x..x..', snare: '....x..x....x...', hat: 'xxxxxxxxxxxxxxxo', bass: [0, null, 0, 12, null, 0, null, 10, 0, null, 0, null, 7, null, 5, null], pad: [0, 3, 7] },
    stage4: { bpm: 110, root: 38, prog: [0, 1, 0, -2], kick: 'x...x...x...x...', snare: '....x.......x...', hat: '.x.x.x.x.x.x.x.x', bass: [0, 0, 12, 0, null, 0, 10, null, 0, 0, 12, 0, null, 7, null, 5], pad: [0, 3, 6] },
    stage5: { bpm: 88, root: 42, prog: [0, -2, -4, -2], kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'x...x...x...x..o', bass: [0, null, null, null, 7, null, null, 5, 0, null, null, 3, null, null, 2, null], pad: [0, 3, 7] },
    stage6: { bpm: 112, root: 45, prog: [0, 5, 7, 5], kick: 'x..x..x...x.x...', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx', bass: [0, null, 12, null, 0, 7, null, 12, 0, null, 12, null, 5, null, 7, null], pad: [0, 4, 7] },
    boss: { bpm: 128, root: 40, prog: [0, 0, 1, -2], kick: 'x...x...x...x.x.', snare: '....x.......x..x', hat: 'xxxxxxxxxxxxxxxx', bass: [0, 0, 12, 0, 0, 12, 0, 0, 10, 0, 0, 12, 0, 7, 0, 5], pad: [0, 3, 6], arp: true },
    ending: { bpm: 84, root: 48, prog: [0, 5, 7, 5], kick: 'x.......x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', bass: [0, null, null, null, 7, null, null, null, 0, null, null, null, 4, null, 7, null], pad: [0, 4, 7] },
    gameover: { bpm: 70, root: 45, prog: [0, -2, -4, -5], kick: 'x...............', snare: '................', hat: '................', bass: [0, null, null, null, null, null, null, null, -5, null, null, null, null, null, null, null], pad: [0, 3, 7] }
  },
  play(name) {
    if (this.cur === name) return; this.cur = name; this.step = 0;
    const st = settings.musicStyle;
    this.track = (st && st !== 'classic' && ROCK[st]) ? (ROCK[st][name] || ROCK[st].stage1) : (this.TRACKS[name] || null);
    if (Sound.ac) this.next = Sound.ac.currentTime + 0.1;
  },
  restyle() { const n = this.cur; this.cur = null; if (n) this.play(n); }, // after the style setting changes
  stop() { this.cur = null; this.track = null; },
  start() { if (this.timer || !Sound.ac) return; this.next = Sound.ac.currentTime + 0.1; this.timer = setInterval(() => this.tick(), 25); },
  tick() {
    const a = Sound.ac; if (!a || !this.track || a.state !== 'running') return;
    const spb = 60 / this.track.bpm / 4;
    if (this.next < a.currentTime - 0.2) this.next = a.currentTime + 0.05;
    while (this.next < a.currentTime + 0.15) { this.sched(this.track, this.step, this.next, spb); this.next += spb; this.step++; }
  },
  sched(tr, step, t, spb) {
    if (tr.gtr) { this.schedRock(tr, step, t, spb); return; }
    const a = Sound.ac, d = Math.max(0, t - a.currentTime), s = step % 16, bar = Math.floor(step / 16) % tr.prog.length, M = Sound.mus;
    const root = tr.root + tr.prog[bar];
    if (tr.kick[s] === 'x') Sound.tone('sine', 150, 40, 0.22, 0.9, d, M);
    if (tr.snare[s] === 'x') { Sound.nz(0.16, 0.5, 'bandpass', 1800, 1200, d, 0.8, M); Sound.tone('triangle', 220, 160, 0.08, 0.25, d, M); }
    if (tr.hat[s] === 'x') Sound.nz(0.04, 0.18, 'highpass', 7000, 7000, d, 1, M);
    if (tr.hat[s] === 'o') Sound.nz(0.14, 0.15, 'highpass', 6000, 6000, d, 1, M);
    const b = tr.bass[s];
    if (b != null) this.bassNote(midi(root + b), spb * 1.8, d);
    if (s === 0) tr.pad.forEach(n => Sound.tone('triangle', midi(root + 12 + n), midi(root + 12 + n), spb * 15, 0.05, d, M));
    if (tr.arp && s % 2 === 0) { const n = root + 24 + [0, 3, 7, 12][(s / 2) % 4]; Sound.tone('square', midi(n), midi(n), 0.1, 0.03, d, M); }
  },
  // ---- rock engine: tracks with `gtr` bars (see ROCK below) ----
  // Riff characters per 16th step: '.' rest/stop, '-' hold, 'x' palm-muted chug on the root,
  // '0'-'9','a','b' = power chord that many semitones above the root. `lead` bars use the same
  // characters but play single notes an octave up.
  gtrBus() {
    if (this._gb) return this._gb;
    const a = Sound.ac, inp = a.createGain(), sh = a.createWaveShaper(), k = 60, n = 1024, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i * 2 / n - 1; curve[i] = (1 + k) * x / (1 + k * Math.abs(x)); }
    sh.curve = curve; sh.oversample = '2x';
    const hp = a.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 90;
    const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200;
    const mid = a.createBiquadFilter(); mid.type = 'peaking'; mid.frequency.value = 700; mid.gain.value = -5; mid.Q.value = 0.8;
    const out = a.createGain(); out.gain.value = 0.16;
    inp.connect(sh); sh.connect(hp); hp.connect(mid); mid.connect(lp); lp.connect(out); out.connect(Sound.mus);
    return (this._gb = inp);
  },
  gtrNote(notes, dur, d, muted) {
    const a = Sound.ac, t = a.currentTime + d, bus = this.gtrBus();
    const env = a.createGain(), fl = a.createBiquadFilter();
    fl.type = 'lowpass'; fl.frequency.value = muted ? 700 : 5200;
    env.gain.setValueAtTime(0.0001, t); env.gain.linearRampToValueAtTime(muted ? 0.9 : 0.7, t + 0.006);
    env.gain.setValueAtTime(muted ? 0.9 : 0.7, t + Math.max(0.01, dur - 0.04)); env.gain.linearRampToValueAtTime(0.0001, t + dur);
    fl.connect(env); env.connect(bus);
    for (const m of notes) for (const det of [-9, 9]) {
      const o = a.createOscillator(); o.type = 'sawtooth'; o.frequency.value = midi(m); o.detune.value = det;
      o.connect(fl); o.start(t); o.stop(t + dur + 0.05);
    }
  },
  rockBar(v, bar) { return Array.isArray(v) ? v[bar % v.length] : v; },
  schedRock(tr, step, t, spb) {
    const a = Sound.ac, d = Math.max(0, t - a.currentTime), s = step % 16, M = Sound.mus;
    const bar = Math.floor(step / 16) % tr.gtr.length, R = tr.root, B = this.rockBar.bind(this);
    const hold = (str, i) => { let n = 1; while (i + n < 16 && str[i + n] === '-') n++; return n; };
    // guitar
    const g = tr.gtr[bar], c = g[s];
    if (c === 'x') { this.gtrNote([R, R + 7], spb * 0.85, d, true); this.bassNote(midi(R - 12), spb * 0.9, d); }
    else if (c !== '.' && c !== '-' && c !== undefined) {
      const off = parseInt(c, 16), len = hold(g, s) * spb;
      this.gtrNote(tr.single ? [R + off, R + off + 12] : [R + off, R + off + 7, R + off + 12], len, d, false);
      this.bassNote(midi(R + off - 12), Math.min(len, spb * 3), d);
    }
    if (tr.lead) { const l = tr.lead[bar % tr.lead.length], lc = l[s];
      if (lc && lc !== '.' && lc !== '-') { const off = parseInt(lc, 16); this.gtrNote([R + 12 + off], hold(l, s) * spb, d, false); } }
    // drums
    const k = B(tr.kick, bar), sn = B(tr.snare, bar), h = B(tr.hat, bar), cr = tr.crash ? B(tr.crash, bar) : '';
    if (k && k[s] === 'x') { Sound.tone('sine', 120, 42, 0.2, 1.0, d, M); Sound.nz(0.02, 0.5, 'highpass', 3000, 3000, d, 1, M); }
    if (sn && sn[s] === 'x') { Sound.nz(0.2, 0.75, 'bandpass', 2000, 1500, d, 0.7, M); Sound.tone('triangle', 200, 150, 0.1, 0.35, d, M); }
    if (h && h[s] === 'x') Sound.nz(0.035, 0.16, 'highpass', 8000, 8000, d, 1, M);
    if (h && h[s] === 'o') Sound.nz(0.18, 0.14, 'highpass', 6500, 6500, d, 1, M);
    if (cr && cr[s] === 'c') Sound.nz(1.4, 0.3, 'highpass', 5000, 3000, d, 0.5, M);
    if (tr.fx) { const fx = B(tr.fx, bar); if (fx && fx[s] === 's') { // DJ scratch
      Sound.nz(0.09, 0.35, 'bandpass', 500, 2600, d, 4, M); Sound.nz(0.09, 0.3, 'bandpass', 2600, 600, d + 0.09, 4, M); } }
    if (tr.pad && s === 0) tr.pad.forEach(n => Sound.tone('sawtooth', midi(R + 24 + n), midi(R + 24 + n), spb * 15, 0.018, d, M));
  },
  bassNote(f, dur, d) {
    const a = Sound.ac, t = a.currentTime + d;
    const o = a.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
    const fl = a.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = 6; fl.frequency.setValueAtTime(900, t); fl.frequency.exponentialRampToValueAtTime(200, t + dur);
    const g = a.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.35, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(fl); fl.connect(g); g.connect(Sound.mus); o.start(t); o.stop(t + dur + 0.05);
  }
};

// ---------- music styles (Settings > Music style). All riffs are original. ----------
const MUSIC_STYLES = [
  { id: 'numetal', name: 'NU-METAL' },
  { id: 'grunge', name: 'GRUNGE' },
  { id: 'altmetal', name: 'ALT-METAL' },
  { id: 'classic', name: '90s ARCADE' }
];
const RK = { // shared drum patterns
  hiphop: 'x..x..x.x..x..x.', back: '....x.......x...', eighth: 'x.x.x.x.x.x.x.x.', sixteen: 'xxxxxxxxxxxxxxxx',
  rock: 'x...x.x.x.....x.', half: 'x.........x.....', halfSn: '........x.......', four: 'x...x...x...x...', dbl: 'x.x.x.x.x.x.x.x.'
};
const ROCK = {
  // drop-tuned chugs, tritone stabs, synth pads and scratches
  numetal: {
    menu: { bpm: 95, root: 38, gtr: ['0-------....3---', 'x.x.x...5---3---', '0-------....6---', 'x.x.x...5---1---'], kick: RK.half, snare: RK.halfSn, hat: RK.eighth, crash: ['c', '', '', ''], pad: [0, 3, 7] },
    stage1: { bpm: 100, root: 38, gtr: ['x.xx.x..x.xx3-..', 'x.xx.x..x.xx5-3-', 'x.xx.x..x.xx3-..', '8---7---5---3---'], kick: RK.hiphop, snare: RK.back, hat: RK.eighth, crash: ['c', '', '', ''], pad: [0, 3, 7], fx: ['', '', '', '..............s.'] },
    stage2: { bpm: 104, root: 36, gtr: ['0-..x.x.0-..x.6-', 'x.x.x.x.1-0-....', '0-..x.x.0-..x.6-', 'x.x.x.x.3-1-0-..'], kick: RK.hiphop, snare: RK.back, hat: RK.eighth, crash: ['c', '', '', ''], pad: [0, 3, 6], fx: ['', '......s.', '', '......s.'] },
    stage3: { bpm: 108, root: 38, gtr: ['x.x.3.x.x.x.5.3.', 'x.x.3.x.x.x.7-6-', 'x.x.3.x.x.x.5.3.', 'a-a-8-8-7-7-5---'], kick: 'x..x..x...x..x..', snare: RK.back, hat: 'x.xxx.x.x.xxx.xo', crash: ['c', '', 'c', ''], pad: [0, 3, 7], fx: ['', '', '', '............s...'] },
    stage4: { bpm: 98, root: 35, gtr: ['0-----x.x.x.0---', 'x.x.x.x.1---0---', '0-----x.x.x.0---', 'x.x.x.x.6---5---'], kick: RK.half, snare: RK.halfSn, hat: RK.eighth, crash: ['c', '', 'c', ''], pad: [0, 1, 7] },
    stage5: { bpm: 92, root: 37, gtr: ['0-------x.x.x...', '3-------1-------', '0-------x.x.x...', '6-------5---3---'], kick: RK.half, snare: RK.halfSn, hat: RK.eighth, crash: ['c', '', '', ''], pad: [0, 3, 7], fx: ['', '', '', '............s...'] },
    stage6: { bpm: 112, root: 40, gtr: ['0.0.x.x.5.5.x.x.', '7.7.x.x.5.5.3.3.', '0.0.x.x.5.5.x.x.', '8---7---5---7---'], kick: RK.hiphop, snare: RK.back, hat: 'x.xxx.xxx.xxx.xx', crash: ['c', '', 'c', ''], pad: [0, 4, 7], fx: ['', '......s.', '', '......s.'] },
    boss: { bpm: 122, root: 35, gtr: ['x.x.x.x.x.x.1.0.', 'x.x.x.x.x.x.6-5-', 'x.xx.xx.x.xx3-2-', '1-1-1-1-0-0-0-0-'], kick: RK.dbl, snare: RK.back, hat: RK.sixteen, crash: ['c', '', 'c', 'c'], pad: [0, 1, 6], fx: ['', '..s.....', '', '..s...s.'] },
    ending: { bpm: 84, root: 40, gtr: ['0-------7-------', '5-------4-------', '0-------7-------', '9-------7-------'], kick: RK.half, snare: RK.halfSn, hat: RK.eighth, crash: ['c', '', '', ''], pad: [0, 4, 7] },
    gameover: { bpm: 70, root: 38, gtr: ['0---------------', '1---------------'], kick: 'x...............', snare: '', hat: '', pad: [0, 3, 7] }
  },
  // strummed distorted chords, quiet verses and loud choruses
  grunge: {
    menu: { bpm: 100, root: 40, gtr: ['0-------5-------', '3-------7-------'], kick: RK.half, snare: RK.halfSn, hat: RK.eighth, crash: ['c', ''] },
    stage1: { bpm: 116, root: 40, gtr: ['0.0.0.0.7.7.7.7.', 'a.a.a.a.5.5.5.5.', '0.0.0.0.7.7.7.7.', '3-3-5-5-0-------'], kick: RK.rock, snare: RK.back, hat: RK.eighth, crash: ['c', '', '', ''] },
    stage2: { bpm: 112, root: 43, gtr: ['0---0.3.5---3.0.', '0---0.3.8-7-5-3-', '0---0.3.5---3.0.', 'a---8---7-------'], kick: RK.rock, snare: RK.back, hat: RK.eighth, crash: ['c', '', '', ''] },
    stage3: { bpm: 120, root: 41, gtr: ['x.x.x.x.x.x.x.x.', 'x.x.x.x.x.x.3.5.', '0-0-0-0-5-5-3-3-', '0-0-0-0-a-a-8---'], kick: ['x.......x.......', 'x.......x.......', RK.rock, RK.rock], snare: ['........', '........', RK.back, RK.back], hat: RK.eighth, crash: ['', '', 'c', 'c'] },
    stage4: { bpm: 110, root: 40, gtr: ['0-..0-..a-..a-..', '8-..8-..7-7-7-7-', '0-..0-..a-..a-..', '5-..5-..3-3-2-2-'], kick: RK.rock, snare: RK.back, hat: RK.eighth, crash: ['c', '', 'c', ''] },
    stage5: { bpm: 96, root: 38, gtr: ['x.x.x.x.x.x.x.x.', '0-------3-------', '5-------3---0---', 'a-------8-------'], kick: ['x.......x.......', RK.rock, RK.rock, RK.rock], snare: ['........', RK.back, RK.back, RK.back], hat: RK.eighth, crash: ['', 'c', '', ''] },
    stage6: { bpm: 126, root: 45, gtr: ['0.0.0.0.5.5.5.5.', '7.7.7.7.5.5.5.5.', '0.0.0.0.5.5.5.5.', '9-9-7-7-5-------'], kick: RK.rock, snare: RK.back, hat: RK.eighth, crash: ['c', '', '', 'c'] },
    boss: { bpm: 140, root: 40, gtr: ['0.0.0.0.3.3.5.5.', '6.6.5.5.3.3.0.0.', '0.0.0.0.3.3.5.5.', '8.8.7.7.6.6.5.5.'], kick: RK.four, snare: RK.back, hat: RK.eighth, crash: ['c', '', 'c', ''] },
    ending: { bpm: 90, root: 45, gtr: ['0-------5-------', '7-------5-------'], kick: RK.half, snare: RK.halfSn, hat: RK.eighth, crash: ['c', ''] },
    gameover: { bpm: 70, root: 40, gtr: ['0---------------', 'a---------------'], kick: 'x...............', snare: '', hat: '' }
  },
  // fast staccato riffs with a Middle-Eastern scale (0 1 4 5 7 8 a) and sudden stops
  altmetal: {
    menu: { bpm: 110, root: 38, single: true, gtr: ['0-------........', '1-------4-------'], lead: ['0...1...4...5...', '7...8...7...5...'], kick: RK.half, snare: RK.halfSn, hat: RK.eighth },
    stage1: { bpm: 160, root: 38, gtr: ['x.x.x.x.0.0.1.1.', 'x.x.x.x.4.4.5.5.'], lead: ['0101.4.5.4.1.0..', '0101.4.5.7.8.7.5'], kick: RK.dbl, snare: RK.back, hat: RK.eighth, crash: ['c', ''] },
    stage2: { bpm: 150, root: 37, gtr: ['0.0.0.0.0.0.1.0.', '4.4.5.5.4.4.1.1.', '0.0.0.0.0.0.1.0.', '7.7.8.8.7.7.5...'], lead: ['..0.1.4.5.7.8.7.', '5.4.1.0.........'], kick: RK.dbl, snare: RK.back, hat: RK.eighth, crash: ['c', '', '', ''] },
    stage3: { bpm: 170, root: 38, gtr: ['0-0-....0-0-....', '1-1-....4-5-....', '0-0-....0-0-....', '7-8-7-5-4-1-0-..'], lead: ['0..1..4..5..7.8.', '................'], kick: ['x.x.....x.x.....', 'x.x.....x.x.....', 'x.x.....x.x.....', RK.dbl], snare: RK.back, hat: RK.eighth, crash: ['c', '', 'c', ''] },
    stage4: { bpm: 140, root: 35, gtr: ['0---0---0-1-0---', 'x.x.x.x.4---5---', '0---0---0-1-0---', 'x.x.x.x.8---7---'], kick: RK.four, snare: RK.back, hat: RK.eighth, crash: ['c', '', 'c', ''] },
    stage5: { bpm: 132, root: 36, gtr: ['0---....0---....', '1---....4---....', '0---....0---....', '7-8-7-5-4-1-0---'], lead: ['0..1..4.........', '5..4..1..0......'], kick: ['x...x...........', 'x...x...........', 'x...x...........', RK.dbl], snare: RK.back, hat: RK.eighth, crash: ['c', '', '', 'c'] },
    stage6: { bpm: 164, root: 40, gtr: ['x.x.x.x.0.0.4.4.', 'x.x.x.x.5.5.7.7.'], lead: ['0101.4.5.7.5.4..', '8787.5.4.1.0....'], kick: RK.dbl, snare: RK.back, hat: RK.eighth, crash: ['c', ''] },
    boss: { bpm: 180, root: 35, gtr: ['x.x.x.x.x.x.x.x.', '1.1.0.0.4.4.5.5.'], lead: ['0101010145457878', '8787545410101...'], kick: RK.dbl, snare: RK.back, hat: RK.sixteen, crash: ['c', 'c'] },
    ending: { bpm: 96, root: 40, gtr: ['0-------7-------', '5-------4-------'], lead: ['0...4...7...4...', '5...4...1...0...'], kick: RK.half, snare: RK.halfSn, hat: RK.eighth, crash: ['c', ''] },
    gameover: { bpm: 70, root: 38, single: true, gtr: ['0-------1-------', '4-------0-------'], kick: 'x...............', snare: '', hat: '' }
  }
};

// =====================================================================
// GAME DATA
// =====================================================================
// Time of day palettes. dk = darkening factor for building colours (use shade(hex, dk)).
const TOD = {
  day: { sky: ['#3f86d6', '#bfe1ff'], far: '#8ea8c6', dk: 0, winLit: 0, tint: null, lights: false, stars: false, sun: { x: 760, y: 70, r: 30, col: '#fff6c8' }, clouds: true, ground: '#9a958c', road: '#46464d', walk: '#a7a197', water: ['#3d6f9e', '#25507a'] },
  sunset: { sky: ['#2a2150', '#ff8a48'], far: '#5b4a70', dk: -0.18, winLit: 0.12, tint: 'rgba(255,120,50,0.10)', lights: false, stars: false, sun: { x: 300, y: 230, r: 46, col: '#ffb060' }, clouds: true, ground: '#8a7f78', road: '#3d3842', walk: '#948a80', water: ['#c26a4a', '#3a2c4e'] },
  dusk: { sky: ['#121834', '#6a4a80'], far: '#34344f', dk: -0.38, winLit: 0.35, tint: 'rgba(30,25,90,0.20)', lights: true, stars: true, sun: { x: 820, y: 60, r: 16, col: '#e8e8ff' }, clouds: false, ground: '#6c6874', road: '#2c2b35', walk: '#77737c', water: ['#3a3460', '#16182e'] },
  fog: { sky: ['#252c3a', '#77838f'], far: '#56606c', dk: -0.34, winLit: 0.3, tint: 'rgba(150,165,185,0.16)', lights: true, stars: false, sun: { x: 700, y: 85, r: 22, col: '#d8dde4' }, clouds: false, fog: true, ground: '#5e5c5a', road: '#34343c', walk: '#66646a', water: ['#3a4a5a', '#1a2430'] },
  night: { sky: ['#03040c', '#1c1838'], far: '#191a2c', dk: -0.52, winLit: 0.45, tint: 'rgba(8,8,35,0.30)', lights: true, stars: true, sun: { x: 160, y: 70, r: 18, col: '#f0f0ff' }, clouds: false, rain: true, ground: '#4a4852', road: '#1f1f27', walk: '#55525c', water: ['#1a1a33', '#0a0a18'] }
};

// Stages. Wave x = camera-left x that triggers the wave. The final wave x always equals len - W.
const STAGES = [
  { name: 'STAGE 1', title: 'DOWNTOWN', tod: 'day', theme: 'city', len: 3800, music: 'stage1', tables: [700, 2000, 3150],
    waves: [{ x: 250, e: ['thug', 'thug'] }, { x: 800, e: ['thug', 'knife', 'thug'] }, { x: 1400, e: ['thug', 'bat', 'thug', 'knife'] }, { x: 2050, e: ['knife', 'knife', 'thug', 'gunman'] }, { x: 2840, e: ['thug', 'bat', 'knife', 'rocco'], final: true }] },
  { name: 'STAGE 2', title: 'THE DOCKS', tod: 'sunset', theme: 'docks', len: 4000, music: 'stage2', tables: [800, 2300, 3300],
    waves: [{ x: 300, e: ['thug', 'knife', 'sword'] }, { x: 900, e: ['bat', 'thug', 'thug', 'knife'] }, { x: 1550, e: ['sword', 'gunman', 'thug'] }, { x: 2250, e: ['knife', 'knife', 'sword', 'bat', 'thug'] }, { x: 3040, e: ['sword', 'thug', 'gunman', 'viper'], final: true }] },
  { name: 'STAGE 3', title: 'THE HARBOR', tod: 'fog', theme: 'harbor', len: 4000, music: 'stage5', tables: [850, 2400],
    waves: [{ x: 300, e: ['thug', 'thug', 'knife'] }, { x: 950, e: ['bat', 'gunman', 'thug'] }, { x: 1600, e: ['knife', 'sword', 'thug', 'bat'] }, { x: 2300, e: ['gunman', 'thug', 'knife', 'sword', 'thug'] }, { x: 3040, e: ['thug', 'bat', 'knife', 'brutus'], final: true }] },
  { name: 'STAGE 4', title: 'CONEY ISLAND BEACH', tod: 'day', theme: 'beach', len: 4200, music: 'stage6', tables: [700, 1900, 3300],
    waves: [{ x: 300, e: ['thug', 'knife'] }, { x: 950, e: ['thug', 'thug', 'bat', 'knife'] }, { x: 1650, e: ['sword', 'knife', 'gunman'] }, { x: 2400, e: ['bat', 'thug', 'knife', 'sword', 'gunman'] }, { x: 3240, e: ['knife', 'thug', 'sword', 'lucky'], final: true }] },
  { name: 'STAGE 5', title: 'THE BRONX', tod: 'dusk', theme: 'city', train: true, graffiti: true, len: 4200, music: 'stage3', tables: [900, 2100, 3500],
    waves: [{ x: 300, e: ['gunman', 'thug', 'thug'] }, { x: 950, e: ['bat', 'bat', 'knife', 'thug'] }, { x: 1650, e: ['sword', 'sword', 'gunman'] }, { x: 2350, e: ['thug', 'knife', 'bat', 'gunman', 'thug'] }, { x: 3240, e: ['gunman', 'thug', 'knife', 'bat', 'duke'], final: true }] },
  { name: 'FINAL STAGE', title: 'CLUB MORETTI', tod: 'night', theme: 'city', club: true, len: 3600, music: 'stage4', tables: [750, 1900],
    waves: [{ x: 300, e: ['thug', 'knife', 'bat'] }, { x: 950, e: ['sword', 'gunman', 'knife', 'thug'] }, { x: 1650, e: ['bat', 'sword', 'gunman', 'thug', 'knife'] }, { x: 2640, e: ['boss'], final: true, boss: true }] }
];
const ARENA = { name: 'FIGHT MODE', title: 'CLUB MORETTI', tod: 'night', theme: 'city', club: true, len: 960, music: 'boss', tables: [], waves: [], arena: true };

// Character looks. All colours are 6-digit hex (so shade() works).
const SKINS = ['#f1c9a5', '#e0a878', '#c68642', '#8d5524', '#5c3a21'];
const HAIRC = ['#1a1410', '#3b2314', '#6b4423', '#111111', '#8a5a2b', '#2b2b2b'];
const NAMES = ['VINNIE', 'SAL', 'JOEY', 'RICO', 'BENNY', 'FRANKIE', 'NICKY', 'LOU', 'TOMMY', 'PAULIE', 'GINO', 'MICKEY', 'RAY', 'DEZ', 'KNOX'];
const CAR_COLORS = ['#b22222', '#1e3f8a', '#2f6b3a', '#d9d9d9', '#222222', '#7a2e8a', '#c0a060', '#5a7a9a'];
// hairStyle: short | bald | mohawk | flat | slick | pony | long | spiky. hat: null | 'fedora' | 'cap'. sleeves: none | short | long.
// bare: no shirt (bare chest, or bare under an open vest/jacket). baggy: wide street trousers with folds.
// gloves: colour of fingerless gloves (or null). wraps: white boxing hand wraps.
function lookOf(base) {
  return Object.assign({ skin: '#e0a878', hair: '#1a1410', hairStyle: 'short', shirt: '#ffffff', sleeves: 'short', jacket: null, coat: false, pants: '#2d4f8a', shoes: '#222222', bulk: 1, belly: false, hat: null, hatCol: '#222222', band: null, bandana: false, glasses: false, cigar: false, stripes: false, tie: null, mustache: false, beard: false, chain: false, suspenders: null, bare: false, baggy: false, gloves: null, wraps: false }, base);
}
// a random street thug: tank top, bare chest under an open vest, or bare-chested
function thugLook() {
  const kind = pick(['tank', 'vest', 'bare', 'tank', 'vest']);
  return lookOf({
    skin: pick(SKINS), hair: pick(HAIRC), hairStyle: pick(['bald', 'mohawk', 'short', 'slick', 'spiky', 'spiky']),
    shirt: pick(['#d83a3a', '#f0f0f0', '#4a4a4a', '#3a66c4', '#e0a020']), sleeves: 'none',
    jacket: kind === 'vest' ? pick(['#3a5a8a', '#2a2a2a', '#6a4a2a', '#7a1c1c']) : null, bare: kind !== 'tank',
    pants: pick(['#3a3a5a', '#2d4f8a', '#4a3a2a', '#3d5a3a', '#556070']), baggy: Math.random() < 0.6,
    shoes: pick(['#1a1a1a', '#f0f0f0', '#c8a040', '#a02020']), beard: Math.random() < 0.3,
    gloves: Math.random() < 0.45 ? pick(['#1a1a1a', '#5a2a1a', '#8a1a1a']) : null, wraps: false, bulk: pick([1, 1.05, 1.1])
  });
}
const HEROES = {
  danny: { name: 'AXEL', desc: 'Ex-boxer. Balanced speed and power.', speed: 3.0, dmg: 1.0, look: lookOf({ skin: '#e0a878', hair: '#1a1410', hairStyle: 'short', shirt: '#f2f2f2', jacket: '#5a3a22', sleeves: 'long', pants: '#2d4f8a', shoes: '#1e1e1e', band: '#d42a2a', wraps: true }) },
  marcus: { name: 'ALEX', desc: "Axel's old sparring partner. Slower, hits harder.", speed: 2.7, dmg: 1.2, look: lookOf({ skin: '#7a4a2a', hair: '#111111', hairStyle: 'flat', shirt: '#e8b923', jacket: '#2f5d3a', sleeves: 'long', pants: '#2b2b3a', shoes: '#eeeeee', bulk: 1.12, chain: true, gloves: '#1a1a1a', baggy: true }) },
  kat: { name: 'KAT', desc: 'Kickboxer. Fast, lighter hits.', speed: 3.4, dmg: 0.85, look: lookOf({ skin: '#f1c9a5', hair: '#8a2b12', hairStyle: 'pony', shirt: '#ff3e8a', sleeves: 'none', pants: '#1c1c2a', shoes: '#ffffff', bulk: 0.88, wraps: true }) }
};
const LEO_LOOK = lookOf({ skin: '#e0a878', hair: '#4a2a14', hairStyle: 'short', shirt: '#3a7bd5', stripes: true, sleeves: 'short', pants: '#556677', shoes: '#cc3333' });
function BOSS_LOOK(v, p2) {
  const suit = v === 2 ? '#4a1e1e' : '#26263a';
  return lookOf({ skin: '#e8b890', hair: '#2b2b2b', hairStyle: 'slick', hat: p2 ? null : 'fedora', hatCol: v === 2 ? '#2a1010' : '#1a1a22', shirt: '#f4f4f4', jacket: p2 ? null : suit, stripes: !p2, tie: '#8a1010', sleeves: 'long', pants: suit, shoes: '#111111', bulk: 1.5, belly: true, cigar: !p2, mustache: true, suspenders: p2 ? '#8a1010' : null });
}
// Enemy types. hp for regular enemies is NOT scaled by difficulty (they always need 5-6 punches).
const ENEMIES = {
  thug: { label: 'THUG', hp: 100, speed: 1.7, look: () => thugLook() },
  knife: { label: 'KNIFE', hp: 85, speed: 2.5, weapon: 'knife', look: () => lookOf({ skin: pick(SKINS), hair: pick(HAIRC), hairStyle: pick(['short', 'spiky']), bandana: true, band: pick(['#c02020', '#2040c0', '#202020']), shirt: '#7a3fbf', jacket: '#202020', sleeves: 'none', bare: Math.random() < 0.5, pants: '#4a4a4a', gloves: '#1a1a1a' }) },
  bat: { label: 'BRUISER', hp: 130, speed: 1.35, weapon: 'bat', scale: 1.1, look: () => lookOf({ skin: pick(SKINS), hair: pick(HAIRC), hat: 'cap', hatCol: pick(['#c02020', '#203a80', '#1a1a1a']), shirt: '#eeeeee', jacket: pick(['#7a1c1c', '#1c3a7a', '#2a5a2a']), sleeves: 'long', pants: pick(['#2a2a3a', '#2d4f8a', '#3d3a30']), baggy: true, shoes: pick(['#1a1a1a', '#f0f0f0']), bulk: 1.2 }) },
  sword: { label: 'RONIN', hp: 110, speed: 1.95, weapon: 'sword', block: 0.3, look: () => lookOf({ skin: pick(SKINS), hair: '#111111', hairStyle: 'pony', band: '#eeeeee', shirt: '#1a1a1a', sleeves: 'long', pants: '#1a1a1a', shoes: '#333333' }) },
  gunman: { label: 'SHOOTER', hp: 80, speed: 1.8, weapon: 'gun', ai: 'ranged', look: () => lookOf({ skin: pick(SKINS), hair: pick(HAIRC), hairStyle: 'slick', glasses: true, shirt: '#d8d8d8', jacket: '#8a7355', coat: true, sleeves: 'long', pants: '#3a3a3a' }) },
  rocco: { label: 'MINI-BOSS', name: 'ROCCO', hp: 416, speed: 1.45, weapon: 'bat', scale: 1.3, mini: true, look: () => lookOf({ skin: '#e8b48a', hairStyle: 'bald', beard: true, hair: '#3b2314', shirt: '#f4f4f4', sleeves: 'none', pants: '#2a2a4a', baggy: true, bulk: 1.35, belly: true, gloves: '#3a2010' }) },
  viper: { label: 'MINI-BOSS', name: 'VIPER', hp: 377, speed: 2.4, weapon: 'sword', scale: 1.15, mini: true, block: 0.45, look: () => lookOf({ skin: '#c68642', hair: '#eeeeee', hairStyle: 'long', shirt: '#111111', jacket: '#a01818', sleeves: 'long', pants: '#111111', band: '#111111' }) },
  brutus: { label: 'MINI-BOSS', name: 'BRUTUS', hp: 400, speed: 1.4, weapon: 'bat', scale: 1.35, mini: true, look: () => lookOf({ skin: '#c68642', hairStyle: 'bald', beard: true, hair: '#2b2b2b', hat: 'cap', hatCol: '#1a2a4a', shirt: '#2f4f7a', jacket: '#1a2a4a', bare: true, sleeves: 'none', pants: '#3a3a3a', baggy: true, shoes: '#2a1a10', bulk: 1.45, gloves: '#1a1a1a' }) },
  lucky: { label: 'MINI-BOSS', name: 'LUCKY', hp: 360, speed: 2.6, weapon: 'knife', scale: 1.15, mini: true, block: 0.35, look: () => lookOf({ skin: '#e0a878', hair: '#e8c060', hairStyle: 'slick', glasses: true, shirt: '#ff5aa0', sleeves: 'short', pants: '#f0e0c0', shoes: '#ffffff', chain: true }) },
  duke: { label: 'MINI-BOSS', name: 'DUKE', hp: 338, speed: 2.0, weapon: 'gun', ai: 'ranged', scale: 1.2, mini: true, look: () => lookOf({ skin: '#8d5524', hair: '#111111', hairStyle: 'flat', glasses: true, shirt: '#d4a017', jacket: '#f0f0f0', sleeves: 'long', pants: '#f0f0f0', shoes: '#d4a017', chain: true }) },
  boss: { label: 'BOSS', name: 'DON CARLO MORETTI', hp: 700, speed: 1.6, scale: 1.45, boss: true, variant: 1, look: () => BOSS_LOOK(1) },
  bull: { label: 'BOSS', name: 'TONY "THE BULL" MORETTI', hp: 600, speed: 1.8, scale: 1.4, boss: true, variant: 2, look: () => BOSS_LOOK(2) }
};
const STAND = { bat: 80, sword: 92, knife: 54 }; // distance enemies stand from target before attacking (x scale)
const WDUR = { bat: 8, knife: 10, sword: 6 };     // hits before a hero's weapon breaks
const FOOD = { hotdog: { pct: 10, name: 'HOT DOG' }, pretzel: { pct: 10, name: 'PRETZEL' }, pizza: { pct: 15, name: 'PIZZA' }, steak: { pct: 15, name: 'STEAK' } };

// Attacks. Timings in ticks: wind (before hit), act (hit frames), rec (recovery).
// Hero attacks use dmg (absolute; enemies have 80-130 hp). Enemy attacks use pct (% of the TARGET hero's max hp).
// r0..r1 = reach in front of attacker (multiplied by attacker.scale). pose = key into AP (art.js).
const ATK = {
  jab: { wind: 3, act: 4, rec: 8, dmg: 18, r0: -12, r1: 66, pose: 'jab', snd: 'punch' },
  cross: { wind: 4, act: 4, rec: 9, dmg: 20, r0: -12, r1: 70, pose: 'cross', snd: 'punch', lunge: 1.5 },
  upper: { wind: 6, act: 5, rec: 15, dmg: 24, r0: -12, r1: 60, kd: true, pose: 'upper', snd: 'heavy' },
  kick: { wind: 7, act: 5, rec: 14, dmg: 25, r0: -12, r1: 88, push: 6, pose: 'kick', snd: 'kick', lunge: 2 },
  jkick: { wind: 0, act: 22, rec: 0, dmg: 30, r0: -15, r1: 78, kd: true, air: true, pose: 'jkick', snd: 'kick' },
  w_bat: { wind: 9, act: 6, rec: 16, dmg: 34, r0: -12, r1: 100, kd: true, pose: 'swing', weapon: true, snd: 'heavy' },
  w_knife: { wind: 3, act: 4, rec: 8, dmg: 24, r0: -12, r1: 72, pose: 'stab', weapon: true, snd: 'slash' },
  w_sword: { wind: 8, act: 6, rec: 15, dmg: 40, r0: -12, r1: 120, kd: true, pose: 'slash', weapon: true, snd: 'slash' },
  flame: { wind: 12, act: 1, rec: 24, pose: 'flame' },
  e_punch: { wind: 16, act: 4, rec: 22, pct: 1, r0: -12, r1: 64, pose: 'cross', snd: 'punch' },
  e_kick: { wind: 18, act: 5, rec: 24, pct: 1, r0: -12, r1: 84, pose: 'kick', snd: 'kick', push: 4 },
  e_jkick: { wind: 0, act: 22, rec: 0, pct: 2, r0: -15, r1: 80, kd: true, air: true, pose: 'jkick', snd: 'kick' }, // enemy flying kick
  e_knife: { wind: 12, act: 4, rec: 20, pct: 4, r0: -12, r1: 72, pose: 'stab', weapon: true, snd: 'slash' },
  e_bat: { wind: 22, act: 6, rec: 28, pct: 3, r0: -12, r1: 100, kd: true, pose: 'swing', weapon: true, snd: 'heavy' },
  e_sword: { wind: 20, act: 6, rec: 26, pct: 6, r0: -12, r1: 120, kd: true, pose: 'slash', weapon: true, snd: 'slash' },
  e_shoot: { wind: 36, act: 1, rec: 26, pose: 'aim', shoot: 8 },
  b_punch: { wind: 18, act: 6, rec: 24, pct: 4, r0: -12, r1: 72, kdChance: 0.4, pose: 'cross', snd: 'heavy', push: 6 },
  b_shoot: { wind: 30, act: 1, rec: 30, pose: 'aim', shoot: 6 }
};
