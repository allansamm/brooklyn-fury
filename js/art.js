'use strict';
// =====================================================================
// BROOKLYN FURY - art.js
// All world drawing and ambient animation. Pure Canvas 2D, fully procedural.
// Provides: genBackground, updateAmbient, renderWorld, drawFighter, drawHead,
//           drawProp, drawItemIcon. Private helpers are prefixed a_ / A_.
// =====================================================================

const A_PI = Math.PI, A_TAU = Math.PI * 2;
const a_ease = t => t * t * (3 - 2 * t);
const a_c01 = t => (t < 0 ? 0 : t > 1 ? 1 : t);
const A_M = 24; // overscan margin so camera shake never shows the canvas edge

// Real-time decorative clock in 60 Hz ticks (neon flicker, waves, cutscene props).
function a_T() { return (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 16.667; }
function a_isLit() { return typeof world !== 'undefined' && world && world.st && TOD[world.st.tod] ? !!TOD[world.st.tod].lights : false; }
function a_hexa(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
}
function a_flick(seed, T) {
  const a = Math.sin(T * 0.045 + seed * 7.3) * Math.sin(T * 0.0173 + seed * 3.1);
  if (a < -0.82) return Math.sin(T * 0.9 + seed * 11) > 0 ? 0.25 : 0.05;
  return a < -0.7 ? 0.7 : 1;
}

// ---------- cached sprites ----------
const a_cache = {};
function a_canvas(w, h) { const k = document.createElement('canvas'); k.width = w; k.height = h; return k; }
function a_glow(col) {
  const key = 'g' + col; let g = a_cache[key]; if (g) return g;
  g = a_canvas(64, 64); const x = g.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, a_hexa(col, 1)); gr.addColorStop(0.3, a_hexa(col, 0.5)); gr.addColorStop(1, a_hexa(col, 0));
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  return (a_cache[key] = g);
}
// additive glow blob; caller sets globalCompositeOperation = 'lighter'
function a_glowAt(c, col, x, y, rx, a, ry) {
  if (a <= 0.01) return;
  const h = ry || rx;
  c.globalAlpha = a > 1 ? 1 : a; c.drawImage(a_glow(col), x - rx, y - h, rx * 2, h * 2); c.globalAlpha = 1;
}
function a_vigSprite() {
  let g = a_cache.vig; if (g) return g;
  g = a_canvas(160, 90); const x = g.getContext('2d');
  const gr = x.createRadialGradient(80, 45, 28, 80, 45, 100);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.5)');
  x.fillStyle = gr; x.fillRect(0, 0, 160, 90);
  return (a_cache.vig = g);
}
function a_text(c, s, x, y, size, col, align) {
  c.font = size + 'px ' + TF; c.textAlign = align || 'center'; c.textBaseline = 'middle';
  c.fillStyle = col; c.fillText(s, x, y);
}
function a_outline(c, w) { c.lineWidth = w || 2; c.strokeStyle = OUT; c.lineJoin = 'round'; c.lineCap = 'round'; }

// =====================================================================
// DATA TABLES
// =====================================================================
const A_BRICKS = ['#9a4a38', '#8a3f30', '#a65c42', '#7a5a48', '#b0764f', '#6a4a58', '#a89a88', '#7f8f98'];
const A_LIT = ['#ffd878', '#ffe9a8', '#ffc060', '#cfe8ff'];
const A_SHOPS = [
  { name: 'PIZZA', bg: '#b8201e', txt: '#fff2c0', awn: ['#d33a2a', '#f4f4f0'], neon: '#ff5040' },
  { name: 'DELI', bg: '#1f5f3a', txt: '#ffffff', awn: ['#2a7a48', '#f4f4f0'], neon: '#40ff90' },
  { name: 'DINER', bg: '#2a4a8a', txt: '#ffe070', awn: ['#3a6ac0', '#f4f4f0'], neon: '#40c8ff' },
  { name: 'BODEGA', bg: '#c07020', txt: '#fff6d0', awn: ['#e08a20', '#fff0c0'], neon: '#ffb040' },
  { name: 'RECORDS', bg: '#242424', txt: '#ffd020', awn: ['#2a2a2a', '#7a3aa0'], neon: '#d060ff' },
  { name: 'ARCADE', bg: '#101030', txt: '#40e0ff', awn: ['#7a20c0', '#181840'], neon: '#40e0ff' },
  { name: 'LAUNDROMAT', bg: '#2a6a9a', txt: '#ffffff', awn: ['#3a90c0', '#f4f4f0'], neon: '#80d0ff' },
  { name: 'BARBER', bg: '#ececec', txt: '#c02020', awn: ['#d02828', '#f4f4f0'], neon: '#ff4040' },
  { name: 'PAWN SHOP', bg: '#3a2a10', txt: '#ffd040', awn: null, neon: '#ffd040' },
  { name: 'VIDEO', bg: '#6a1a8a', txt: '#ffe0ff', awn: ['#8a2aaa', '#2a1040'], neon: '#ff60ff' },
  { name: 'BAKERY', bg: '#e8a8c0', txt: '#7a2a40', awn: ['#f4a0b8', '#fff8f8'], neon: '#ff90b0' }
];
const A_TAGS = ['KING', 'REZ', 'BX', 'NOVA', 'SKEE', 'DOPE', '7TH', 'RAGE', 'CRUZ', 'FLY'];
const A_CONT = ['#b03a2e', '#2e5c9a', '#2f7a4a', '#d8a020', '#7a3a8a', '#b8bcc0', '#d86a20', '#2a8a8a'];
const A_LANES = [
  { base: 345, dir: -1, sc: 0.86, vmin: 1.5, vmax: 2.6 },
  { base: 368, dir: 1, sc: 1.0, vmin: 2.2, vmax: 3.4 }
];
const A_CARL = { sedan: 92, taxi: 92, van: 104, truck: 128, moto: 46 };

// =====================================================================
// BACKGROUND GENERATION
// =====================================================================
function genBackground(w) {
  const st = w.st, tod = TOD[st.tod] || TOD.day, dk = tod.dk;
  const rnd = w.rnd || rng(7 + (st.len | 0));
  const R = (a, b) => a + rnd() * (b - a);
  const RI = (a, b) => Math.floor(R(a, b + 1));
  const P = a => a[Math.floor(rnd() * a.length)];
  const docks = st.theme === 'docks', base = docks ? 268 : 300, len = w.len || st.len || 3600;
  const bg = { docks, base, tod: st.tod, far: [], mid: [], near: [], fg: [], stars: [], clouds: [], gd: [], parked: [], blamps: [], cross: [], club: null };
  bg.c = {
    ground: tod.ground, groundD: shade(tod.ground, -0.22), groundL: shade(tod.ground, 0.08),
    road: tod.road, roadD: shade(tod.road, -0.3), roadL: shade(tod.road, 0.1),
    walk: tod.walk, walkD: shade(tod.walk, -0.2), walkL: shade(tod.walk, 0.12), curbF: shade(tod.walk, -0.38),
    dash: shade('#d8d0a0', dk), plankA: shade('#7a5634', dk), plankB: shade('#68482a', dk), plankD: shade('#2e1f10', dk),
    wood: shade('#7a5636', dk), woodD: shade('#4a3220', dk), roofC: shade('#3a2c24', dk), iron: shade('#2a2d33', dk),
    train: shade('#a9b0bb', dk), trainD: shade('#4a5062', dk), steel: shade('#3a3f4a', dk), steelL: shade('#5a606c', dk),
    glass: { day: '#7ea3c4', sunset: '#b07878', dusk: '#27304c', night: '#10162a' }[st.tod] || '#7ea3c4',
    carGlass: { day: '#a9c8dc', sunset: '#d8a888', dusk: '#2a3650', night: '#1a2438' }[st.tod] || '#a9c8dc'
  };
  const winLit = tod.winLit;
  const litArr = (n, p) => { const a = new Array(n); for (let i = 0; i < n; i++) a[i] = rnd() < p ? RI(0, 3) : -1; return a; };

  // ----- far skyline (parallax 0.25)
  const farSpan = (len - W) * 0.25 + W + 80;
  for (let x = -40; x < farSpan;) {
    const bw = R(34, 90);
    const o = { x, w: bw, h: R(55, docks ? 125 : 185), col: shade(tod.far, R(-0.12, 0.08)), up: null, ant: 0, lit: [] };
    if (rnd() < 0.35) o.up = { w: bw * R(0.45, 0.7), h: R(15, 45) };
    if (rnd() < 0.1 && !docks) { o.h = R(150, 205); o.up = { w: bw * 0.5, h: R(40, 60) }; o.ant = R(30, 44); }
    else if (rnd() < 0.18) o.ant = R(14, 34);
    if (winLit > 0) {
      const cols = Math.floor((bw - 6) / 7), rows = Math.floor((o.h - 8) / 9);
      for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) if (rnd() < winLit * 0.8) o.lit.push(3 + k * 7, 6 + r * 9);
    }
    bg.far.push(o); x += bw + R(-6, 10);
  }

  // ----- mid layer (parallax 0.55)
  const midSpan = (len - W) * 0.55 + W + 160;
  if (!docks) {
    for (let x = -80; x < midSpan;) {
      const bw = RI(110, 190), bh = RI(150, 270), cb = P(A_BRICKS);
      const cols = Math.max(1, Math.floor((bw - 20) / 22)), rows = Math.max(1, Math.floor((bh - 26) / 30));
      const o = { type: 'b', x, w: bw, h: bh, col: shade(cb, dk - 0.12), colD: shade(cb, dk - 0.34), cols, rows, gx: (bw - 20) / cols, lit: litArr(cols * rows, winLit), wt: null, fe: null, ant: rnd() < 0.25 };
      if (rnd() < 0.3) o.wt = { x: R(20, bw - 40), s: R(0.8, 1.1) };
      if (rnd() < 0.4 && rows > 2) o.fe = { x: R(8, bw - 56), floors: Math.min(rows - 1, RI(2, 4)) };
      bg.mid.push(o); x += bw + (rnd() < 0.15 ? R(20, 70) : R(-4, 4));
    }
  } else {
    for (let x = -80; x < midSpan;) {
      const r = rnd();
      if (r < 0.45) {
        const bw = RI(140, 240), cb = P(['#7a6a5a', '#5a6a72', '#8a5a4a', '#6a7a6a']);
        const cols = Math.floor((bw - 24) / 20);
        bg.mid.push({ type: 'wh', x, w: bw, h: RI(46, 90), col: shade(cb, dk - 0.1), colD: shade(cb, dk - 0.3), roof: P(['gable', 'flat', 'saw']), cols, lit: litArr(cols, winLit + 0.1) });
        x += bw + RI(6, 40);
      } else if (r < 0.75) {
        bg.mid.push({ type: 'crane', x, w: 230, h: RI(150, 195), boom: RI(150, 220), col: shade(P(['#c44a22', '#d0a020', '#2a6aa0']), dk), colD: shade('#222a30', dk), seed: rnd() * 10 });
        x += RI(240, 330);
      } else {
        bg.mid.push({ type: 'tank', x, w: 74, h: RI(48, 72), col: shade(P(['#b8bcc0', '#a89a88', '#c0a080']), dk - 0.1), colD: shade('#444a50', dk) });
        x += RI(90, 160);
      }
    }
  }

  // ----- near layer (parallax 0.82)
  const nearSpan = (len - W) * 0.82 + W + 120;
  const clubX = st.club ? (len - W) * 0.82 + 300 : null;
  if (clubX !== null) {
    bg.club = {
      x: clubX, w: 340, h: 210, col: shade('#3a2250', dk + 0.1), colD: shade('#1a0e28', dk), colL: shade('#6a4088', dk + 0.1),
      guards: [0, 1].map(i => ({ look: lookOf({ skin: i ? '#8d5524' : '#c68642', hair: '#111111', hairStyle: 'bald', shirt: '#f0f0f0', jacket: '#111118', sleeves: 'long', pants: '#111118', shoes: '#050505', glasses: true, bulk: 1.25, tie: '#8a1010' }) }))
    };
  }
  if (!docks) {
    for (let x = -60; x < nearSpan;) {
      let bw = RI(150, 250);
      if (clubX !== null && x < clubX + 346 && x + bw > clubX - 6) {
        const room = clubX - 6 - x;
        if (room >= 100) bw = room; else { x = clubX + 346; continue; }
      }
      const shop = P(A_SHOPS), wb = P(A_BRICKS), h = st.train ? RI(112, 128) : RI(135, 185);
      const cols = Math.max(0, Math.floor((bw - 28) / 32)), rows = Math.max(0, Math.floor((h - 70 - 20) / 34));
      const gx = cols ? (bw - 24) / cols : 0;
      const o = {
        x, w: bw, h, wall: shade(wb, dk), wallD: shade(wb, dk - 0.24), wallL: shade(wb, Math.min(0.2, dk + 0.2)), shop,
        awn: !!shop.awn && rnd() < 0.8, shut: rnd() < (tod.lights ? 0.22 : 0.08), cols, rows, gx, wx: 12 + (gx - 15) / 2,
        lit: litArr(cols * rows, Math.min(0.9, winLit * 1.4)), sz: Math.min(15, Math.floor((bw - 34) / (shop.name.length * 0.8))),
        glowSign: rnd() < 0.65, neon: rnd() < 0.6 ? (rnd() < 0.5 ? 'OPEN' : shop.name) : null,
        fe: rnd() < 0.25 && rows > 1 ? { x: R(6, bw - 52), floors: Math.min(rows, 3) } : null,
        wt: rnd() < 0.15 ? { x: R(20, bw - 30), s: R(0.7, 0.95) } : null,
        ac: [RI(0, Math.max(0, cols - 1)), RI(0, Math.max(0, cols - 1))], graf: [], seed: rnd() * 100
      };
      if (st.graffiti) {
        const n = RI(1, 3);
        for (let i = 0; i < n; i++) o.graf.push({ t: P(A_TAGS), x: R(0.2, 0.8) * bw, y: o.shut ? 250 + R(0, 25) : R(0.15, 0.55) * h, col: P(['#ff3a5a', '#3affc0', '#ffe03a', '#a85aff', '#ffffff', '#3ab0ff']), rot: R(-0.25, 0.1), size: RI(15, 24), shut: o.shut });
      }
      bg.near.push(o); x += bw + (rnd() < 0.12 ? RI(18, 60) : 0);
    }
  } else {
    for (let x = -40; x < nearSpan;) {
      const nW = rnd() < 0.4 ? 2 : 1, tiers = RI(1, 3), cols = [];
      for (let i = 0; i < nW * tiers; i++) cols.push(shade(P(A_CONT), dk));
      bg.near.push({ x, nW, tiers, w: nW * 98, cols, seed: rnd() * 10, label: P(['MORETTI', 'NYSHIP', 'CARGO', 'BROOKLYN']) });
      x += nW * 98 + (rnd() < 0.8 ? RI(120, 340) : RI(0, 6));
    }
  }

  // foreground silhouettes (parallax 1.25), only at the very bottom
  const fgSpan = (len - W) * 1.25 + W + 100;
  for (let x = 40; x < fgSpan; x += RI(240, 560)) bg.fg.push({ x, t: P(docks ? ['bollard', 'rope', 'crate', 'bollard', 'post'] : ['can', 'bush', 'hydrant', 'bag', 'post']), s: R(0.8, 1.3) });
  // ground decals
  for (let x = 20; x < len; x += RI(80, 200)) bg.gd.push({ x, y: R(YMIN + 12, YMAX), t: P(['gum', 'crack', 'stain', 'gum', 'stain']), s: R(0.7, 1.4) });
  if (!docks) {
    for (let x = 200; x < (len - W) * 0.9 + W + 100; x += RI(520, 980)) bg.parked.push({ x, col: P(CAR_COLORS), type: P(['sedan', 'sedan', 'taxi', 'van']), dir: P([1, -1]) });
    for (let x = 400; x < (len - W) * 0.9 + W + 100; x += RI(800, 1300)) bg.cross.push(x);
    for (let x = 120; x < (len - W) * 0.86 + W + 100; x += RI(300, 420)) bg.blamps.push(x);
    for (const pc of bg.parked) pc.cc = a_carCols(pc.col, st.tod, bg);
  }
  // sky
  for (let i = 0; i < 110; i++) bg.stars.push({ x: R(0, W), y: R(0, base - 40), r: R(0.6, 1.6), ph: R(0, 6.28) });
  for (let i = 0; i < 7; i++) {
    const puffs = [], n = RI(5, 7);
    for (let k = 0; k < n; k++) puffs.push({ dx: (k - n / 2) * R(14, 22), dy: R(-8, 6), r: R(14, 26) });
    bg.clouds.push({ x: R(0, W + 500), y: R(20, 150), sc: R(0.7, 1.4), sp: R(0.04, 0.14), puffs });
  }
  w.bg = bg;
  w.amb = a_newAmb(w, tod, bg);
}

function a_carCols(col, todName, bg) {
  const dk = TOD[todName].dk;
  return { body: shade(col, dk * 0.7), dark: shade(col, dk * 0.7 - 0.3), light: shade(col, Math.min(0.35, dk * 0.7 + 0.3)), glass: bg.c.carGlass };
}

function a_newAmb(w, tod, bg) {
  const amb = {
    t: 0, cars: [], peds: [], pigeons: [], papers: [], boats: [], gulls: [], rain: [], ripples: [], train: null,
    trainT: 240 + Math.random() * 300, bolt: null, lightning: 0, boltT: 300 + Math.random() * 700, thunderT: -1,
    spawnT: [0, 0], pedT: 0, pigT: 0, paperT: 200, boatT: 0, wind: Math.random() < 0.5 ? 1 : -1
  };
  const camX = w.camX || 0;
  if (!bg.docks) {
    for (let lane = 0; lane < 2; lane++) {
      const n = randi(2, 3);
      for (let i = 0; i < n; i++) amb.cars.push(a_newCar(lane, camX * 0.9 - 100 + (i + Math.random() * 0.6) * (W + 200) / n, bg, w.st.tod));
    }
    for (let i = 0; i < 7; i++) amb.peds.push(a_newPed(camX * 0.86 - 100 + Math.random() * (W + 200)));
  } else {
    for (let i = 0; i < 3; i++) amb.boats.push(a_newBoat(camX * 0.6 + (i + Math.random() * 0.6) * (W / 3) - 50, bg));
    for (let i = 0; i < 6; i++) amb.gulls.push({ x: rand(0, W + 400), y: rand(40, 170), vx: rand(0.35, 0.9) * (Math.random() < 0.5 ? 1 : -1), ph: rand(0, 6), s: rand(0.8, 1.3) });
  }
  if (tod.rain) for (let i = 0; i < 140; i++) amb.rain.push(a_newDrop(true));
  return amb;
}
function a_newDrop(scatter) { return { x: rand(-30, W + 30), y: scatter ? rand(-20, H) : rand(-40, -5), vy: rand(13, 20), vx: -2.6, len: rand(0.7, 1.3) }; }
function a_newCar(lane, x, bg, todName) {
  const L = A_LANES[lane], r = Math.random();
  const type = r < 0.42 ? 'sedan' : r < 0.62 ? 'taxi' : r < 0.78 ? 'van' : r < 0.88 ? 'truck' : 'moto';
  const col = type === 'taxi' ? '#f2c200' : pick(CAR_COLORS);
  const v = rand(L.vmin, L.vmax) * (type === 'moto' ? 1.25 : type === 'truck' ? 0.85 : 1);
  return { x, lane, dir: L.dir, v, cur: v, type, col, L: A_CARL[type], wheel: Math.random() * 6, cc: a_carCols(col, todName, bg) };
}
function a_newPed(x) {
  const shirts = ['#d83a3a', '#f0f0f0', '#3a66c4', '#e0a020', '#3aa060', '#a04aa0', '#2a2a2a', '#e86a3a'];
  const pants = ['#3a3a5a', '#2d4f8a', '#4a3a2a', '#222222', '#5a5a64'];
  const hat = Math.random() < 0.18 ? pick(['fedora', 'cap']) : null;
  const look = lookOf({
    skin: pick(SKINS), hair: pick(HAIRC), hairStyle: pick(['short', 'bald', 'slick', 'flat', 'pony', 'long', 'short']),
    shirt: pick(shirts), jacket: Math.random() < 0.45 ? pick(['#5a3a22', '#2f3a5a', '#3a3a3a', '#6a2a2a', '#8a7355']) : null,
    coat: Math.random() < 0.1, sleeves: Math.random() < 0.4 ? 'short' : 'long', pants: pick(pants), shoes: pick(['#222222', '#553322', '#eeeeee']),
    bulk: rand(0.88, 1.12), hat, hatCol: pick(['#222222', '#5a3a22', '#203a80']), glasses: Math.random() < 0.12, belly: Math.random() < 0.12, beard: Math.random() < 0.1
  });
  const dir = Math.random() < 0.5 ? 1 : -1, sp = rand(0.45, 1.0);
  return { x, y: randi(304, 316), vx: dir * sp, sp, look, scale: rand(0.48, 0.54), facing: dir, state: 'walk', anim: rand(0, 100), st: 0, casual: true, pauseT: 0 };
}
function a_newBoat(x, bg) {
  const type = pick(['tug', 'sail', 'barge', 'ferry']);
  const dir = Math.random() < 0.5 ? 1 : -1;
  return { x, y: rand(284, 340), dir, v: rand(0.25, 0.7) * dir, type, ph: rand(0, 6), col: pick(['#a8321e', '#2a4a7a', '#2a6a4a', '#555a62', '#7a3a2a']) };
}

// =====================================================================
// AMBIENT UPDATE
// =====================================================================
function updateAmbient(w) {
  const amb = w && w.amb, bg = w && w.bg; if (!amb || !bg) return;
  const st = w.st, tod = TOD[st.tod] || TOD.day, camX = w.camX || 0;
  amb.t++;
  for (const cl of bg.clouds) cl.x += cl.sp;
  const fighters = w.fighters || [];

  if (!bg.docks) {
    // ----- traffic
    const camL = camX * 0.9, camR = camL + W;
    for (let i = amb.cars.length - 1; i >= 0; i--) {
      const cr = amb.cars[i], sc = A_LANES[cr.lane].sc;
      let tv = cr.v;
      for (const o of amb.cars) {
        if (o === cr || o.lane !== cr.lane) continue;
        const gap = (o.x - cr.x) * cr.dir - (o.L + cr.L) * 0.5 * sc;
        if (gap > 0 && gap < 70) tv = Math.min(tv, o.cur * Math.max(0, (gap - 18) / 52));
      }
      cr.cur += (tv - cr.cur) * 0.08;
      cr.x += cr.dir * cr.cur; cr.wheel += cr.dir * cr.cur / 7;
      if (cr.x < camL - 450 || cr.x > camR + 450) amb.cars.splice(i, 1);
      else if (cr.x > camL && cr.x < camR && Math.random() < 0.0005) Sound.play('horn');
    }
    for (let lane = 0; lane < 2; lane++) {
      amb.spawnT[lane]--;
      let n = 0; for (const cr of amb.cars) if (cr.lane === lane) n++;
      if (n < 3 && amb.spawnT[lane] <= 0) {
        const x = A_LANES[lane].dir > 0 ? camL - 260 : camR + 260;
        let ok = true; for (const cr of amb.cars) if (cr.lane === lane && Math.abs(cr.x - x) < 170) ok = false;
        if (ok) { amb.cars.push(a_newCar(lane, x, bg, st.tod)); amb.spawnT[lane] = randi(50, 240); }
      }
    }
    // ----- pedestrians
    const pL = camX * 0.86, pR = pL + W;
    for (let i = amb.peds.length - 1; i >= 0; i--) {
      const p = amb.peds[i];
      if (p.pauseT > 0) { p.pauseT--; p.state = 'idle'; p.anim += 0.3; }
      else {
        if (Math.random() < 0.0012) p.pauseT = randi(60, 220);
        p.state = 'walk'; p.x += p.vx; p.anim += p.sp / (p.scale * 3);
      }
      if (p.x < pL - 520 || p.x > pR + 520) amb.peds.splice(i, 1);
    }
    amb.pedT--;
    if (amb.peds.length < 8 && amb.pedT <= 0) {
      const left = Math.random() < 0.5, p = a_newPed(left ? pL - 80 - Math.random() * 300 : pR + 80 + Math.random() * 300);
      if (Math.random() < 0.8) { p.vx = Math.abs(p.vx) * (left ? 1 : -1); p.facing = Math.sign(p.vx); }
      amb.peds.push(p); amb.pedT = randi(40, 160);
    }
    // ----- newspapers on the wind
    amb.paperT--;
    if (amb.papers.length < 2 && amb.paperT <= 0) {
      const dirW = amb.wind;
      amb.papers.push({ x: dirW > 0 ? camX - 40 : camX + W + 40, y: rand(YMIN + 10, YMAX - 6), vx: dirW * rand(1.3, 2.6), rot: rand(0, 6), vr: rand(0.08, 0.2), t: 0, ph: rand(0, 6) });
      amb.paperT = randi(300, 700);
    }
    for (let i = amb.papers.length - 1; i >= 0; i--) {
      const p = amb.papers[i]; p.t++; p.x += p.vx; p.rot += p.vr; p.y += Math.sin(p.t * 0.05 + p.ph) * 0.15;
      if (p.x < camX - 140 || p.x > camX + W + 140) amb.papers.splice(i, 1);
    }
    // ----- elevated train (Bronx)
    if (st.train) {
      if (amb.train) {
        const t = amb.train; t.x += t.v * t.dir;
        if ((t.dir > 0 && t.x > W + 60) || (t.dir < 0 && t.x + t.len < -60)) { amb.train = null; amb.trainT = randi(900, 1800); }
      } else if (--amb.trainT <= 0) {
        const n = randi(4, 7), len = n * 80, dir = Math.random() < 0.5 ? 1 : -1;
        amb.train = { n, len, dir, v: rand(6, 9), x: dir > 0 ? -len - 40 : W + 40 };
      }
    }
  } else {
    // ----- boats and gulls
    const bL = camX * 0.6, bR = bL + W;
    for (let i = amb.boats.length - 1; i >= 0; i--) {
      const b = amb.boats[i]; b.x += b.v;
      if (b.x < bL - 400 || b.x > bR + 400) amb.boats.splice(i, 1);
    }
    amb.boatT--;
    if (amb.boats.length < 3 && amb.boatT <= 0) {
      const b = a_newBoat(0, bg); b.x = b.dir > 0 ? bL - 300 : bR + 300;
      let ok = true; for (const o of amb.boats) if (Math.abs(o.x - b.x) < 260 && Math.abs(o.y - b.y) < 30) ok = false;
      if (ok) { amb.boats.push(b); amb.boatT = randi(120, 400); }
    }
    for (const g of amb.gulls) { g.x += g.vx; g.ph += 0.14; }
  }

  // ----- pigeons in the fight zone
  for (let i = amb.pigeons.length - 1; i >= 0; i--) {
    const pg = amb.pigeons[i];
    if (pg.state === 'fly') {
      pg.x += pg.vx; pg.z += pg.vz; pg.vz = Math.max(pg.vz * 0.995, 1.4); pg.flap += 0.7; pg.t++;
      if (pg.z > 280 || pg.t > 160) amb.pigeons.splice(i, 1);
      continue;
    }
    pg.anim += 1; pg.t--;
    if (pg.state === 'walk') { pg.x += pg.vx; pg.dir = pg.vx > 0 ? 1 : -1; }
    if (pg.t <= 0) {
      if (Math.random() < 0.55) { pg.state = 'peck'; pg.t = randi(40, 160); }
      else { pg.state = 'walk'; pg.vx = rand(0.25, 0.55) * (Math.random() < 0.5 ? 1 : -1); pg.t = randi(30, 80); }
    }
    for (const f of fighters) {
      if (!f || f.dead || f.state === 'out') continue;
      const dx = pg.x - f.x, dy = (pg.y - f.y) * 2;
      if (dx * dx + dy * dy < 8100) {
        pg.state = 'fly'; pg.t = 0; pg.vx = (dx === 0 ? (Math.random() < 0.5 ? 1 : -1) : Math.sign(dx)) * rand(2, 3.8); pg.vz = rand(2.6, 3.4); pg.dir = Math.sign(pg.vx); pg.z = 1;
        break;
      }
    }
    if (pg.x < camX - 140 || pg.x > camX + W + 140) amb.pigeons.splice(i, 1);
  }
  amb.pigT--;
  if (amb.pigeons.length < 4 && amb.pigT <= 0) {
    const x = camX + randi(60, W - 60), y = randi(YMIN + 6, YMAX - 8);
    let ok = true; for (const f of fighters) if (f && !f.dead && Math.abs(f.x - x) < 140 && Math.abs(f.y - y) < 60) ok = false;
    if (ok) { amb.pigeons.push({ x, y, z: 0, state: 'peck', t: randi(30, 100), vx: 0, vz: 0, dir: Math.random() < 0.5 ? 1 : -1, flap: 0, anim: rand(0, 50) }); amb.pigT = randi(120, 400); }
    else amb.pigT = 20;
  }

  // ----- rain, ripples, lightning
  if (tod.rain) {
    for (const d of amb.rain) { d.y += d.vy; d.x += d.vx; if (d.y > H + 10) { d.y = rand(-60, -5); d.x = rand(-10, W + 40); } }
    if (amb.ripples.length < 14 && Math.random() < 0.35) amb.ripples.push({ x: rand(0, W), y: rand(YMIN + 5, H - 4), r: 1, life: 0 });
    for (let i = amb.ripples.length - 1; i >= 0; i--) { const r = amb.ripples[i]; r.r += 0.35; r.life++; if (r.life > 24) amb.ripples.splice(i, 1); }
    amb.boltT--;
    if (amb.boltT <= 0) {
      amb.lightning = 1; amb.boltT = randi(500, 1400); amb.thunderT = randi(40, 110); amb.lf2 = Math.random() < 0.6;
      const pts = []; let x = rand(100, W - 100), y = -10; pts.push([x, y]);
      while (y < 290) { y += rand(18, 36); x += rand(-26, 26); pts.push([x, y]); }
      amb.bolt = pts;
    }
    if (amb.lightning > 0) {
      amb.lightning -= 0.05;
      if (amb.lf2 && amb.lightning < 0.45) { amb.lightning = 0.9; amb.lf2 = false; }
      if (amb.lightning < 0) amb.lightning = 0;
    }
    if (amb.thunderT > 0 && --amb.thunderT === 0) Sound.play('thunder');
  }

  // ----- manhole steam, hydrant spray
  const props = w.props || [];
  if (typeof addPart === 'function') {
    for (const p of props) {
      const sx = p.x - camX; if (sx < -80 || sx > W + 80) continue;
      if (p.type === 'manhole') {
        if (w.frame % 7 === 0) addPart(w, { type: 'steam', x: p.x + rand(-6, 6), y: p.y, z: 3, vx: rand(-0.2, 0.2), vy: 0, vz: rand(0.4, 0.8), g: 0, life: 70, max: 70, size: rand(6, 10), grow: 0.25, color: '#ffffff', rot: 0, vr: 0 });
      } else if (p.type === 'hydrant' && p.spray > 0) {
        for (let k = 0; k < 3; k++) addPart(w, { type: 'drop', x: p.x + rand(-3, 3), y: p.y, z: 34, vx: rand(-1.5, 1.5), vy: rand(-0.5, 0.5), vz: rand(4.5, 7), g: 0.28, life: 46, max: 46, size: 2.2, grow: 0, color: '#bfe6ff', rot: 0, vr: 0 });
        if (p.spray % 40 === 0) Sound.play('water');
      }
    }
  }
  for (const p of props) if (p.type === 'hydrant' && p.spray > 0) p.spray--;
}

// =====================================================================
// WORLD RENDER
// =====================================================================
const a_list = [];
function renderWorld(c, w) {
  if (!w || !w.bg || !w.amb) return;
  const st = w.st, tod = TOD[st.tod] || TOD.day, bg = w.bg, amb = w.amb, camX = w.camX || 0, T = a_T();
  const night = !!tod.lights;
  c.save();
  if (w.shake > 0 && settings.shake) { const m = Math.min(w.shake, 14) * 1.4; c.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m); }

  a_sky(c, w, bg, tod, camX, T);
  a_far(c, bg, tod, camX, T, false);
  a_mid(c, bg, tod, camX, T);
  if (st.train) a_train(c, bg, amb, tod, camX, T);
  if (bg.docks) {
    for (const g of amb.gulls) if (!tod.stars) a_gull(c, ((g.x - camX * 0.3) % (W + 400) + W + 400) % (W + 400) - 200, g.y + Math.sin(g.ph * 0.5) * 3, g.s, g.ph, g.vx);
    a_water(c, bg, tod, camX, T);
    a_boats(c, bg, amb, tod, camX, T);
    a_nearDocks(c, bg, tod, camX, T);
  } else {
    a_near(c, bg, tod, camX, T);
    a_backWalk(c, bg, tod, camX, T);
    for (const p of amb.peds) {
      const sx = p.x - camX * 0.86; if (sx < -50 || sx > W + 50) continue;
      c.fillStyle = 'rgba(0,0,0,0.25)'; ellipse(c, sx, p.y + 1, 11, 3); c.fill();
      drawFighter(c, p, sx, p.y);
    }
    a_road(c, bg, tod, camX, T);
    a_vehicles(c, bg, amb, tod, camX, T);
  }
  a_ground(c, bg, tod, camX, T);

  const props = w.props || [], items = w.items || [], fighters = w.fighters || [];
  // decals
  for (const p of props) if (p.type === 'manhole' || p.type === 'puddle') { const sx = p.x - camX; if (sx > -90 && sx < W + 90) drawProp(c, p, sx, p.y, 1); }
  // shadows
  for (const p of props) {
    if (p.type === 'manhole' || p.type === 'puddle') continue;
    const sx = p.x - camX; if (sx < -120 || sx > W + 120) continue;
    const r = { lamp: 10, table: 56, can: 17, box: 15, booth: 20, hydrant: 13, crate: 26, barrel: 19, leo: 26 }[p.type] || 16;
    c.fillStyle = 'rgba(0,0,0,0.3)'; ellipse(c, sx, p.y, r, r * 0.25); c.fill();
  }
  for (const it of items) { const sx = it.x - camX; if (sx < -40 || sx > W + 40) continue; c.fillStyle = 'rgba(0,0,0,0.3)'; ellipse(c, sx, it.y, 12 - Math.min(5, (it.z || 0) * 0.1), 3.2); c.fill(); }
  for (const f of fighters) {
    if (!f || f.state === 'out') continue;
    const sx = f.x - camX; if (sx < -220 || sx > W + 220) continue;
    const z = f.z || 0, k = 1 - Math.min(1, z / 160) * 0.6, sc = f.scale || 1, lay = f.state === 'down' || f.state === 'fall' ? 1.5 : 1;
    c.fillStyle = 'rgba(0,0,0,' + (0.38 * k) + ')'; ellipse(c, sx, f.y, 27 * sc * (0.5 + 0.5 * k) * lay, 7.5 * sc * k * (lay > 1 ? 0.9 : 1)); c.fill();
  }
  for (const pg of amb.pigeons) { const sx = pg.x - camX; if (sx < -30 || sx > W + 30) continue; c.fillStyle = 'rgba(0,0,0,0.25)'; ellipse(c, sx, pg.y, 7, 2); c.fill(); }

  // depth-sorted entities
  a_list.length = 0;
  for (const p of props) { if (p.type === 'manhole' || p.type === 'puddle' || p.broken) continue; const sx = p.x - camX; if (sx > -170 && sx < W + 170) a_list.push({ y: p.y, k: 0, o: p }); }
  for (const it of items) { const sx = it.x - camX; if (sx > -40 && sx < W + 40) a_list.push({ y: it.y, k: 1, o: it }); }
  for (const f of fighters) { if (!f || f.state === 'out') continue; const sx = f.x - camX; if (sx > -220 && sx < W + 220) a_list.push({ y: f.y + (f.dead ? -0.5 : 0), k: 2, o: f }); }
  for (const pg of amb.pigeons) { const sx = pg.x - camX; if (sx > -30 && sx < W + 30) a_list.push({ y: pg.y, k: 3, o: pg }); }
  for (const pp of amb.papers) { const sx = pp.x - camX; if (sx > -30 && sx < W + 30) a_list.push({ y: pp.y, k: 4, o: pp }); }
  a_list.sort((a, b) => a.y - b.y);
  for (const e of a_list) {
    const o = e.o;
    if (e.k === 0) drawProp(c, o, o.x - camX, o.y, 1);
    else if (e.k === 1) a_drawItemWorld(c, o, o.x - camX, o.y - (o.z || 0), T);
    else if (e.k === 2) {
      if (o.dead && o.team === 'enemy' && o.state === 'down' && (o.st || 0) > 12 && ((o.st >> 2) & 1)) continue;
      const leap = o.state === 'attack' && o.atk && o.atk.name === 'flame';
      if (leap) a_flameAura(c, o, o.x - camX, o.y - (o.z || 0), T, true);
      drawFighter(c, o, o.x - camX, o.y - (o.z || 0));
      if (leap) a_flameAura(c, o, o.x - camX, o.y - (o.z || 0), T, false);
    }
    else if (e.k === 3) a_drawPigeon(c, o, o.x - camX, o.y - o.z);
    else a_drawPaper(c, o, o.x - camX, o.y - (3 + Math.abs(Math.sin(o.t * 0.08 + o.ph)) * 11));
  }

  // night tint
  if (tod.tint) { c.fillStyle = tod.tint; c.fillRect(-A_M, -A_M, W + 2 * A_M, H + 2 * A_M); }

  // additive glows
  c.globalCompositeOperation = 'lighter';
  a_glows(c, w, bg, amb, tod, camX, T, night);
  for (const f of fighters) {
    if (!f || f.state !== 'attack' || !f.atk || !f.atk.shoot || f.atk.t >= f.atk.wind) continue;
    const sc = f.scale || 1, fc = f.facing || 1, mx = f.x - camX + fc * 62 * sc, my = f.y - (f.z || 0) - 72 * sc, blink = ((f.atk.t >> 2) & 1) ? 1 : 0.4;
    c.strokeStyle = 'rgba(255,40,40,' + (0.12 + 0.12 * blink) + ')'; c.lineWidth = 2; c.beginPath(); c.moveTo(mx, my); c.lineTo(mx + fc * 420, my); c.stroke();
    a_glowAt(c, '#ff2020', mx, my, 10 + 4 * blink, blink);
  }
  c.globalCompositeOperation = 'source-over';
  // soft vignette
  c.globalAlpha = night ? 1 : 0.7; c.drawImage(a_vigSprite(), -A_M, -A_M, W + 2 * A_M, H + 2 * A_M); c.globalAlpha = 1;

  a_drawParts(c, w, camX, T);
  // bullets
  for (const b of (w.bullets || [])) {
    const sx = b.x - camX, sy = b.y - (b.z || 0); if (sx < -60 || sx > W + 60) continue;
    const d = b.vx < 0 ? -1 : 1;
    c.lineCap = 'round';
    c.strokeStyle = '#ffd23a'; c.lineWidth = 4; c.beginPath(); c.moveTo(sx - d * 26, sy); c.lineTo(sx, sy); c.stroke();
    c.strokeStyle = '#ffffff'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(sx - d * 18, sy); c.lineTo(sx, sy); c.stroke();
    c.globalCompositeOperation = 'lighter'; a_glowAt(c, '#ffe080', sx, sy, 9, 0.9); c.globalCompositeOperation = 'source-over';
  }
  // floats
  for (const f of (w.floats || [])) {
    const sx = f.x - camX, sy = f.y - (f.z || 0) - (f.t || 0) * 0.6; if (sx < -80 || sx > W + 80) continue;
    const rem = (f.life || 60) - (f.t || 0); c.globalAlpha = a_c01(rem / 20);
    txt(c, f.text, sx, sy, f.size || 18, f.col || '#ffffff'); c.globalAlpha = 1;
  }
  a_foreground(c, bg, tod, camX, T);
  // rain
  if (tod.rain) {
    c.strokeStyle = 'rgba(190,205,255,0.34)'; c.lineWidth = 1.1; c.beginPath();
    for (const d of amb.rain) { c.moveTo(d.x, d.y); c.lineTo(d.x - d.vx * 1.2 * d.len, d.y - d.vy * 1.2 * d.len); }
    c.stroke();
    c.strokeStyle = 'rgba(200,215,255,0.22)'; c.lineWidth = 1;
    for (const r of amb.ripples) { c.globalAlpha = 1 - r.life / 24; ellipse(c, r.x, r.y, r.r * 2.2, r.r * 0.7); c.stroke(); }
    c.globalAlpha = 1;
  }
  // lightning, then screen flash
  if (amb.lightning > 0) {
    if (amb.bolt && amb.lightning > 0.55) {
      c.strokeStyle = 'rgba(255,255,255,0.95)'; c.lineWidth = 3; c.lineJoin = 'round'; c.beginPath();
      amb.bolt.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.stroke();
      c.strokeStyle = 'rgba(160,180,255,0.4)'; c.lineWidth = 8; c.stroke();
    }
    c.fillStyle = 'rgba(205,215,255,' + (amb.lightning * 0.32) + ')'; c.fillRect(-A_M, -A_M, W + 2 * A_M, H + 2 * A_M);
  }
  if (w.flash > 0) { c.fillStyle = (w.flashCol || 'rgba(255,255,255,') + (w.flash * 0.55) + ')'; c.fillRect(-A_M, -A_M, W + 2 * A_M, H + 2 * A_M); }
  c.restore();
}

// ---------------- sky ----------------
function a_sky(c, w, bg, tod, camX, T) {
  const by = bg.base + 40;
  const g = c.createLinearGradient(0, 0, 0, by);
  g.addColorStop(0, tod.sky[0]); g.addColorStop(1, tod.sky[1]);
  c.fillStyle = g; c.fillRect(-A_M, -A_M, W + 2 * A_M, by + A_M);
  if (tod.stars) {
    c.fillStyle = '#ffffff';
    for (const s of bg.stars) {
      const x = s.x - camX * 0.02; c.globalAlpha = 0.45 + 0.4 * Math.sin(T * 0.04 + s.ph);
      c.fillRect(((x % W) + W) % W, s.y, s.r, s.r);
    }
    c.globalAlpha = 1;
  }
  const sun = tod.sun, sx = sun.x - camX * 0.02, sy = sun.y;
  if (!tod.stars) {
    c.globalCompositeOperation = 'lighter'; a_glowAt(c, '#ffe9a8', sx, sy, sun.r * 5, tod === TOD.sunset ? 0.8 : 0.55); c.globalCompositeOperation = 'source-over';
    c.fillStyle = sun.col; c.beginPath(); c.arc(sx, sy, sun.r, 0, A_TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.beginPath(); c.arc(sx - sun.r * 0.2, sy - sun.r * 0.2, sun.r * 0.62, 0, A_TAU); c.fill();
  } else {
    c.globalCompositeOperation = 'lighter'; a_glowAt(c, '#aab4ff', sx, sy, sun.r * 4.2, 0.4); c.globalCompositeOperation = 'source-over';
    c.fillStyle = sun.col; c.beginPath(); c.arc(sx, sy, sun.r, 0, A_TAU); c.fill();
    c.fillStyle = 'rgba(120,125,170,0.28)';
    for (const k of [[-0.35, -0.2, 0.22], [0.3, 0.15, 0.3], [-0.05, 0.45, 0.16], [0.35, -0.4, 0.14]]) { c.beginPath(); c.arc(sx + k[0] * sun.r, sy + k[1] * sun.r, k[2] * sun.r, 0, A_TAU); c.fill(); }
  }
  // club searchlights
  if (bg.club && tod.lights) {
    const bx = bg.club.x - camX * 0.82, by0 = 105;
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 2; i++) {
      const ox = bx + 90 + i * 160, ang = Math.sin(T * 0.013 + i * 2.2) * 0.45 + (i ? 0.25 : -0.25), L = 420;
      const ex = ox + Math.sin(ang) * L, ey = by0 - Math.cos(ang) * L, nx = Math.cos(ang) * 22, ny = Math.sin(ang) * 22;
      const gr = c.createLinearGradient(ox, by0, ex, ey);
      gr.addColorStop(0, 'rgba(255,200,255,0.30)'); gr.addColorStop(1, 'rgba(255,200,255,0)');
      c.fillStyle = gr; c.beginPath(); c.moveTo(ox - 3, by0); c.lineTo(ox + 3, by0); c.lineTo(ex + nx, ey + ny); c.lineTo(ex - nx, ey - ny); c.closePath(); c.fill();
    }
    c.globalCompositeOperation = 'source-over';
  }
  // clouds
  if (tod.clouds || tod.rain) {
    const rainy = !!tod.rain, sunset = tod === TOD.sunset;
    const top = rainy ? 'rgba(16,16,32,0.8)' : sunset ? 'rgba(255,170,120,0.75)' : 'rgba(255,255,255,0.92)';
    const bot = rainy ? 'rgba(34,34,60,0.6)' : sunset ? 'rgba(120,70,110,0.75)' : 'rgba(186,208,236,0.9)';
    for (const cl of bg.clouds) {
      let x = (cl.x - camX * 0.06) % (W + 500); if (x < 0) x += W + 500; x -= 250;
      for (let pass = 0; pass < 2; pass++) {
        c.fillStyle = pass ? top : bot;
        for (const pf of cl.puffs) { c.beginPath(); c.ellipse(x + pf.dx * cl.sc, cl.y + (pf.dy + (pass ? 0 : 5)) * cl.sc, pf.r * cl.sc * 1.2, pf.r * cl.sc * 0.8, 0, 0, A_TAU); c.fill(); }
      }
    }
  }
}
function a_gull(c, x, y, s, ph, vx) {
  if (x < -30 || x > W + 30) return;
  const f = Math.sin(ph) * s * 5;
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = 'rgba(20,20,30,0.7)'; c.lineWidth = 3.4 * s; c.beginPath(); c.moveTo(x - 9 * s, y - f); c.quadraticCurveTo(x - 4 * s, y - 6 * s - f * 0.3, x, y); c.quadraticCurveTo(x + 4 * s, y - 6 * s - f * 0.3, x + 9 * s, y - f); c.stroke();
  c.strokeStyle = '#f4f4f4'; c.lineWidth = 2 * s; c.stroke();
}

// ---------------- far skyline ----------------
function a_far(c, bg, tod, camX, T, refl) {
  const px = camX * 0.25, base = bg.base;
  if (refl) { c.save(); c.beginPath(); c.rect(0, base, W, 108); c.clip(); c.translate(0, 2 * base); c.scale(1, -1); c.globalAlpha = 0.2; }
  for (const b of bg.far) {
    const sx = b.x - px; if (sx > W + 20 || sx + b.w < -20) continue;
    const topY = base - b.h;
    c.fillStyle = b.col; c.fillRect(sx, topY, b.w, b.h + 4);
    let tY = topY;
    if (b.up) { c.fillRect(sx + (b.w - b.up.w) / 2, topY - b.up.h, b.up.w, b.up.h + 1); tY = topY - b.up.h; }
    if (b.ant) { c.fillRect(sx + b.w / 2 - 1, tY - b.ant, 2, b.ant); }
    if (b.lit.length) { c.fillStyle = '#ffd98a'; c.beginPath(); for (let i = 0; i < b.lit.length; i += 2) c.rect(sx + b.lit[i], topY + b.lit[i + 1], 3, 4); c.fill(); }
    if (b.ant && tod.lights && ((T / 30) | 0) % 2 === 0) { c.fillStyle = '#ff3030'; c.fillRect(sx + b.w / 2 - 1.5, tY - b.ant - 2, 3, 3); }
  }
  if (!refl) {
    const g = c.createLinearGradient(0, base - 90, 0, base);
    g.addColorStop(0, a_hexa(tod.sky[1], 0)); g.addColorStop(1, a_hexa(tod.sky[1], 0.5));
    c.fillStyle = g; c.fillRect(-A_M, base - 90, W + 2 * A_M, 92);
  } else c.restore();
}

// ---------------- mid layer ----------------
function a_winGrid(c, x, y, cols, rows, ww, wh, gx, gy, lit, glass, frame, day) {
  const n = cols * rows;
  c.fillStyle = glass; c.beginPath();
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) if (lit[r * cols + k] < 0) c.rect(x + k * gx, y + r * gy, ww, wh);
  c.fill();
  if (day) {
    c.fillStyle = 'rgba(255,255,255,0.2)'; c.beginPath();
    for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) if (lit[r * cols + k] < 0) { const wx = x + k * gx, wy = y + r * gy; c.moveTo(wx, wy + wh); c.lineTo(wx + ww * 0.55, wy); c.lineTo(wx + ww * 0.85, wy); c.lineTo(wx + ww * 0.3, wy + wh); }
    c.fill();
  }
  for (let ci = 0; ci < 4; ci++) {
    let any = false; c.fillStyle = A_LIT[ci]; c.beginPath();
    for (let i = 0; i < n; i++) if (lit[i] === ci) { c.rect(x + (i % cols) * gx, y + Math.floor(i / cols) * gy, ww, wh); any = true; }
    if (any) c.fill();
  }
  c.strokeStyle = frame; c.lineWidth = 1.6; c.beginPath();
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
    const wx = x + k * gx, wy = y + r * gy; c.rect(wx, wy, ww, wh); c.moveTo(wx, wy + wh * 0.5); c.lineTo(wx + ww, wy + wh * 0.5);
  }
  c.stroke();
  c.fillStyle = frame; c.beginPath();
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) c.rect(x + k * gx - 2, y + r * gy + wh, ww + 4, 3);
  c.fill();
}
function a_fireEscape(c, x, y, wd, floors, fh, col) {
  c.strokeStyle = col; c.lineWidth = 1.8; c.lineCap = 'butt'; c.beginPath();
  for (let i = 0; i <= floors; i++) {
    const py = y + i * fh;
    c.moveTo(x, py - 10); c.lineTo(x + wd, py - 10);
    for (let k = 0; k <= 4; k++) { c.moveTo(x + k * wd / 4, py); c.lineTo(x + k * wd / 4, py - 10); }
    if (i < floors) {
      const dir = i % 2 ? -1 : 1, s0 = dir > 0 ? x + 4 : x + wd - 4, s1 = dir > 0 ? x + wd - 4 : x + 4;
      c.moveTo(s0, py); c.lineTo(s1, py + fh); c.moveTo(s0 + 4 * dir, py); c.lineTo(s1 + 4 * dir, py + fh);
    }
  }
  c.stroke();
  c.lineWidth = 3.2; c.beginPath();
  for (let i = 0; i <= floors; i++) { c.moveTo(x, y + i * fh); c.lineTo(x + wd, y + i * fh); }
  c.stroke();
  c.lineWidth = 1.5; c.beginPath(); c.moveTo(x + 6, y + floors * fh); c.lineTo(x + 6, y + floors * fh + fh * 0.7); c.stroke();
}
function a_waterTower(c, x, y, s, k) {
  c.save(); c.translate(x, y); c.scale(s, s);
  c.strokeStyle = k.iron; c.lineWidth = 2.4; c.beginPath();
  c.moveTo(-15, 0); c.lineTo(-13, -20); c.moveTo(15, 0); c.lineTo(13, -20); c.moveTo(-4, 0); c.lineTo(-4, -20); c.moveTo(4, 0); c.lineTo(4, -20);
  c.moveTo(-14, -3); c.lineTo(14, -18); c.moveTo(14, -3); c.lineTo(-14, -18); c.stroke();
  c.fillStyle = k.iron; c.fillRect(-18, -22, 36, 3);
  c.fillStyle = k.wood; c.fillRect(-15, -50, 30, 28);
  c.strokeStyle = k.woodD; c.lineWidth = 1; c.beginPath(); for (let i = -10; i <= 10; i += 5) { c.moveTo(i, -50); c.lineTo(i, -22); } c.stroke();
  c.strokeStyle = k.iron; c.lineWidth = 2; c.beginPath(); for (const yy of [-27, -36, -45]) { c.moveTo(-15, yy); c.lineTo(15, yy); } c.stroke();
  c.fillStyle = k.roofC; c.beginPath(); c.moveTo(-18, -50); c.lineTo(0, -66); c.lineTo(18, -50); c.closePath(); c.fill();
  c.restore();
}
function a_mid(c, bg, tod, camX, T) {
  const px = camX * 0.55, base = bg.base + 2, day = tod.winLit === 0;
  for (const b of bg.mid) {
    const sx = b.x - px; if (sx > W + 30 || sx + b.w < -30) continue;
    if (b.type === 'b') {
      const top = base - b.h;
      c.fillStyle = b.col; c.fillRect(sx, top, b.w, b.h + 4);
      c.strokeStyle = 'rgba(0,0,0,0.10)'; c.lineWidth = 1; c.beginPath();
      for (let y = top + 8; y < base; y += 8) { c.moveTo(sx, y); c.lineTo(sx + b.w, y); }
      c.stroke();
      c.fillStyle = 'rgba(0,0,0,0.13)'; c.fillRect(sx + b.w - 9, top, 9, b.h);
      c.fillStyle = b.colD; c.fillRect(sx - 3, top - 5, b.w + 6, 7);
      a_winGrid(c, sx + 10 + (b.gx - 11) / 2, top + 16, b.cols, b.rows, 11, 15, b.gx, 30, b.lit, bg.c.glass, b.colD, day);
      if (b.fe) a_fireEscape(c, sx + b.fe.x, top + 30, 42, b.fe.floors, 30, bg.c.iron);
      if (b.wt) a_waterTower(c, sx + b.wt.x, top - 5, b.wt.s, bg.c);
      if (b.ant) { c.fillStyle = b.colD; c.fillRect(sx + b.w * 0.8, top - 26, 2, 22); }
    } else if (b.type === 'wh') {
      const top = base - b.h;
      c.fillStyle = b.col; c.fillRect(sx, top, b.w, b.h + 4);
      c.strokeStyle = 'rgba(0,0,0,0.13)'; c.lineWidth = 1; c.beginPath(); for (let x = sx + 5; x < sx + b.w; x += 6) { c.moveTo(x, top); c.lineTo(x, base); } c.stroke();
      c.fillStyle = b.colD;
      if (b.roof === 'gable') { c.beginPath(); c.moveTo(sx - 4, top); c.lineTo(sx + b.w / 2, top - 22); c.lineTo(sx + b.w + 4, top); c.closePath(); c.fill(); }
      else if (b.roof === 'saw') { c.beginPath(); c.moveTo(sx, top); for (let x = sx; x < sx + b.w - 20; x += 40) { c.lineTo(x, top - 14); c.lineTo(x + 40, top); } c.lineTo(sx + b.w, top); c.closePath(); c.fill(); }
      else c.fillRect(sx - 3, top - 5, b.w + 6, 6);
      c.fillStyle = b.colD; c.fillRect(sx + b.w * 0.35, base - 30, 34, 30);
      c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(sx + b.w * 0.35 + 16, base - 30, 2, 30);
      const cols = b.cols;
      for (let k = 0; k < cols; k++) { c.fillStyle = b.lit[k] >= 0 ? A_LIT[b.lit[k]] : bg.c.glass; c.fillRect(sx + 12 + k * 20, top + 8, 10, 8); }
    } else if (b.type === 'tank') {
      const top = base - b.h;
      c.fillStyle = b.col; c.fillRect(sx, top, b.w, b.h + 4);
      c.beginPath(); c.ellipse(sx + b.w / 2, top, b.w / 2, 7, 0, 0, A_TAU); c.fill();
      c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(sx + b.w * 0.7, top, b.w * 0.3, b.h);
      c.strokeStyle = b.colD; c.lineWidth = 2; c.beginPath(); c.moveTo(sx + 8, top + 4); c.lineTo(sx + 8, base); for (let y = top + 10; y < base; y += 8) { c.moveTo(sx + 4, y); c.lineTo(sx + 12, y); } c.stroke();
      c.beginPath(); c.ellipse(sx + b.w / 2, top, b.w / 2, 7, 0, 0, A_TAU); c.stroke();
    } else if (b.type === 'crane') a_crane(c, bg, sx, base, b, T);
  }
}
function a_crane(c, bg, sx, base, b, T) {
  const top = base - b.h, tx = sx + 60, boom = b.boom;
  c.fillStyle = b.col; c.fillRect(tx, top, 6, b.h); c.fillRect(tx + 22, top, 6, b.h);
  c.strokeStyle = b.colD; c.lineWidth = 1.5; c.beginPath();
  for (let y = top; y < base - 8; y += 16) { c.moveTo(tx + 6, y); c.lineTo(tx + 22, y + 16); c.moveTo(tx + 22, y); c.lineTo(tx + 6, y + 16); }
  c.stroke();
  c.fillStyle = b.col; c.fillRect(tx - 46, top - 6, 46 + boom + 28, 7);
  c.strokeStyle = b.col; c.lineWidth = 2; c.beginPath();
  c.moveTo(tx + 14, top - 40); c.lineTo(tx + boom + 24, top - 6); c.moveTo(tx + 14, top - 40); c.lineTo(tx - 40, top - 6); c.stroke();
  c.strokeStyle = b.colD; c.lineWidth = 1.2; c.beginPath();
  for (let i = 0; i < 8; i++) { const t0 = i / 8, t1 = (i + 1) / 8; c.moveTo(tx + 14 + (boom + 10) * t0, top - 40 + 34 * t0); c.lineTo(tx + 14 + (boom + 10) * t1, top - 6); }
  c.stroke();
  c.fillStyle = bg.c.steel; c.fillRect(tx - 6, top - 22, 40, 16);
  c.fillStyle = bg.c.glass; c.fillRect(tx + 24, top - 18, 8, 8);
  c.fillStyle = b.colD; c.fillRect(tx - 46, top - 12, 16, 10);
  const tr = 0.5 + 0.38 * Math.sin(T * 0.004 + b.seed), trx = tx + 44 + (boom - 30) * tr, cab = 28 + 24 * Math.sin(T * 0.006 + b.seed * 2);
  c.fillStyle = bg.c.steel; c.fillRect(trx - 7, top - 1, 14, 6);
  c.strokeStyle = '#222'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(trx - 5, top + 5); c.lineTo(trx - 5, top + cab); c.moveTo(trx + 5, top + 5); c.lineTo(trx + 5, top + cab); c.stroke();
  c.fillStyle = bg.c.steel; c.fillRect(trx - 9, top + cab, 18, 3);
  if (Math.sin(b.seed * 5) > -0.2) { c.fillStyle = A_CONT[Math.floor(b.seed) % A_CONT.length]; c.fillRect(trx - 12, top + cab + 3, 24, 11); c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(trx - 12, top + cab + 11, 24, 3); }
}

// ---------------- elevated train ----------------
function a_train(c, bg, amb, tod, camX, T) {
  const px = camX * 0.7, deck = 172;
  c.fillStyle = bg.c.steel; c.fillRect(-A_M, deck, W + 2 * A_M, 10);
  c.fillStyle = bg.c.steelL; c.fillRect(-A_M, deck, W + 2 * A_M, 3);
  c.strokeStyle = bg.c.steel; c.lineWidth = 2; c.beginPath();
  const off = -(px % 24) - 24;
  for (let x = off; x < W + 24; x += 24) { c.moveTo(x, deck + 10); c.lineTo(x + 12, deck + 22); c.lineTo(x + 24, deck + 10); }
  c.stroke();
  c.fillStyle = bg.c.steel; c.fillRect(-A_M, deck + 20, W + 2 * A_M, 3);
  c.fillStyle = bg.c.steel;
  const p0 = Math.floor(px / 160) * 160;
  for (let x = p0 - 160; x < px + W + 160; x += 160) { const sx = x - px; c.fillRect(sx, deck + 22, 12, 140); c.fillRect(sx - 6, deck + 22, 24, 6); }
  c.fillStyle = bg.c.steelL; c.fillRect(-A_M, deck - 3, W + 2 * A_M, 2);
  const t = amb.train; if (!t) return;
  const night = tod.lights;
  for (let i = 0; i < t.n; i++) {
    const cx = t.x + i * 80;
    if (cx > W + 10 || cx + 78 < -10) continue;
    c.fillStyle = bg.c.train; rrect(c, cx, deck - 42, 77, 40, 5); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.7)'; c.lineWidth = 1.6; c.stroke();
    c.fillStyle = '#2a50a0'; c.fillRect(cx + 1, deck - 14, 75, 5);
    c.fillStyle = bg.c.trainD; c.fillRect(cx + 1, deck - 8, 75, 5);
    c.fillStyle = night ? '#ffe9a0' : '#fff3c0';
    for (let k = 0; k < 4; k++) c.fillRect(cx + 7 + k * 17, deck - 36, 12, 15);
    c.fillStyle = 'rgba(30,30,40,0.8)';
    for (let k = 0; k < 4; k++) { if (((i * 7 + k * 3) % 5) < 3) { c.beginPath(); c.arc(cx + 13 + k * 17, deck - 29, 3, 0, A_TAU); c.fill(); c.fillRect(cx + 9 + k * 17, deck - 26, 8, 5); } }
    c.strokeStyle = 'rgba(0,0,0,0.55)'; c.lineWidth = 1; c.beginPath(); c.moveTo(cx + 38, deck - 40); c.lineTo(cx + 38, deck - 3); c.stroke();
    c.fillStyle = bg.c.steel; c.fillRect(cx + 14, deck - 46, 14, 5); c.fillRect(cx + 46, deck - 46, 14, 5);
    c.fillStyle = '#222'; c.fillRect(cx + 8, deck - 2, 16, 4); c.fillRect(cx + 54, deck - 2, 16, 4);
  }
  if (tod.lights) {
    c.globalCompositeOperation = 'lighter';
    const hx = t.dir > 0 ? t.x + t.n * 80 : t.x;
    a_glowAt(c, '#fff2c0', hx, deck - 20, 30, 0.8);
    c.globalCompositeOperation = 'source-over';
  }
}

// ---------------- near layer (city) ----------------
function a_awning(c, x, y, w, h, cols, T) {
  const n = Math.max(1, Math.floor(w / 12)), sw = w / n;
  for (let i = 0; i < n; i++) {
    c.fillStyle = cols[i % cols.length]; const x0 = x + i * sw;
    c.beginPath(); c.moveTo(x0, y); c.lineTo(x0 + sw, y); c.lineTo(x0 + sw + 0.5, y + h); c.arc(x0 + sw / 2, y + h, sw / 2, 0, A_PI); c.lineTo(x0, y + h); c.closePath(); c.fill();
  }
  c.strokeStyle = 'rgba(0,0,0,0.45)'; c.lineWidth = 1.5; c.strokeRect(x, y, w, h);
  c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(x, y, w, 3);
}
function a_near(c, bg, tod, camX, T) {
  const px = camX * 0.82, base = 300, night = tod.lights, day = tod.winLit === 0;
  for (const b of bg.near) {
    const sx = b.x - px; if (sx > W + 10 || sx + b.w < -10) continue;
    const top = base - b.h, sy0 = base - 70, lit = night && !b.shut;
    c.fillStyle = b.wall; c.fillRect(sx, top, b.w, b.h + 2);
    c.strokeStyle = 'rgba(0,0,0,0.09)'; c.lineWidth = 1; c.beginPath();
    for (let y = top + 6; y < sy0; y += 7) { c.moveTo(sx, y); c.lineTo(sx + b.w, y); }
    c.stroke();
    c.fillStyle = 'rgba(0,0,0,0.14)'; c.fillRect(sx + b.w - 7, top, 7, b.h);
    c.fillStyle = b.wallL; c.fillRect(sx - 2, top - 5, b.w + 4, 6); c.fillStyle = b.wallD; c.fillRect(sx - 2, top + 1, b.w + 4, 3);
    if (b.wt) a_waterTower(c, sx + b.wt.x, top - 5, b.wt.s, bg.c);
    if (b.cols > 0 && b.rows > 0) {
      a_winGrid(c, sx + b.wx, top + 14, b.cols, b.rows, 15, 21, b.gx, 33, b.lit, bg.c.glass, b.wallD, day);
      c.fillStyle = '#7d848c';
      for (const k of b.ac) if (k < b.cols) c.fillRect(sx + b.wx + k * b.gx + 1, top + 14 + (b.rows - 1) * 33 + 22, 13, 6);
    }
    if (b.fe) a_fireEscape(c, sx + b.fe.x, top + 28, 44, b.fe.floors, 33, bg.c.iron);
    for (const g of b.graf) if (!g.shut) a_tag(c, sx + g.x, top + g.y, g);
    // shop level
    c.fillStyle = b.wallD; c.fillRect(sx, sy0, b.w, 70);
    c.fillStyle = b.wallL; c.fillRect(sx, sy0, 6, 70); c.fillRect(sx + b.w - 6, sy0, 6, 70);
    c.fillStyle = b.shop.bg; c.fillRect(sx + 9, sy0 + 2, b.w - 18, 19);
    c.strokeStyle = 'rgba(0,0,0,0.65)'; c.lineWidth = 1.5; c.strokeRect(sx + 9, sy0 + 2, b.w - 18, 19);
    c.font = b.sz + 'px ' + TF; c.textAlign = 'center'; c.textBaseline = 'middle';
    const fl = (b.glowSign && night) ? a_flick(b.seed, T) : 1;
    c.fillStyle = (night && !b.glowSign) ? '#666' : b.shop.txt; c.globalAlpha = night && b.glowSign ? 0.55 + 0.45 * fl : 1;
    c.fillText(b.shop.name, sx + b.w / 2, sy0 + 12); c.globalAlpha = 1;
    const winX = sx + 12, winW = b.w - 62, winY = b.awn ? sy0 + 36 : sy0 + 26, winH = base - 4 - winY;
    if (b.shut) {
      c.fillStyle = '#6a6e76'; c.fillRect(sx + 9, sy0 + 22, b.w - 18, 48);
      c.strokeStyle = 'rgba(0,0,0,0.3)'; c.lineWidth = 1; c.beginPath(); for (let y = sy0 + 26; y < base; y += 4) { c.moveTo(sx + 9, y); c.lineTo(sx + b.w - 9, y); } c.stroke();
      for (const g of b.graf) if (g.shut) a_tag(c, sx + g.x, top + g.y, g);
      c.fillStyle = '#4a4d54'; c.fillRect(sx + 9, sy0 + 22, b.w - 18, 3);
    } else {
      // shop window
      c.fillStyle = lit ? '#ffd890' : bg.c.glass; c.fillRect(winX, winY, winW, winH);
      c.strokeStyle = lit ? 'rgba(130,80,30,0.55)' : 'rgba(30,40,55,0.4)'; c.lineWidth = 1.5; c.beginPath();
      c.moveTo(winX, winY + winH * 0.45); c.lineTo(winX + winW, winY + winH * 0.45); c.moveTo(winX, winY + winH * 0.8); c.lineTo(winX + winW, winY + winH * 0.8); c.stroke();
      c.fillStyle = lit ? 'rgba(120,70,30,0.6)' : 'rgba(25,35,50,0.45)';
      for (let k = 0; k < 5; k++) { const ix = winX + 6 + k * (winW - 12) / 5; c.fillRect(ix, winY + winH * 0.45 - 8, 9, 8); c.fillRect(ix + 3, winY + winH * 0.8 - 6, 12, 6); }
      if (day) { c.fillStyle = 'rgba(255,255,255,0.22)'; c.beginPath(); c.moveTo(winX, winY + winH); c.lineTo(winX + winW * 0.35, winY); c.lineTo(winX + winW * 0.55, winY); c.lineTo(winX + winW * 0.2, winY + winH); c.fill(); }
      c.strokeStyle = '#1a1a1a'; c.lineWidth = 2.5; c.strokeRect(winX, winY, winW, winH);
      // door
      const dx = sx + b.w - 46, dy = sy0 + 24;
      c.fillStyle = '#2a2018'; c.fillRect(dx, dy, 32, base - dy);
      c.fillStyle = lit ? '#ffd890' : bg.c.glass; c.fillRect(dx + 4, dy + 5, 24, 26);
      c.fillStyle = '#d8c060'; c.beginPath(); c.arc(dx + 26, dy + 36, 1.8, 0, A_TAU); c.fill();
      c.strokeStyle = '#1a1a1a'; c.lineWidth = 2; c.strokeRect(dx, dy, 32, base - dy);
      if (b.awn && b.shop.awn) a_awning(c, sx + 4, sy0 + 22, b.w - 8, 14, b.shop.awn, T);
      if (b.shop.name === 'BARBER') a_barberPole(c, sx + b.w - 56, base - 40, T);
    }
    // unlit signs go dark at night
    if (night && !b.glowSign) { c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(sx + 9, sy0 + 2, b.w - 18, 19); }
    c.fillStyle = b.wallD; c.fillRect(sx - 2, base - 3, b.w + 4, 3);
    if (b.neon && night && !b.shut) {
      const nf = a_flick(b.seed + 3, T), nx = winX + winW / 2, ny = winY + 9;
      c.font = '10px ' + TF; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(nx - 22, ny - 7, 44, 14);
      c.globalAlpha = 0.35 + 0.65 * nf; c.fillStyle = b.shop.neon; c.fillText(b.neon, nx, ny + 0.5); c.globalAlpha = 1;
    }
  }
  if (bg.club) a_club(c, bg, bg.club, tod, camX, T);
}
function a_barberPole(c, x, y, T) {
  c.fillStyle = '#e8e8e8'; rrect(c, x, y, 8, 34, 3); c.fill();
  c.save(); rrect(c, x, y, 8, 34, 3); c.clip();
  const off = (T * 0.4) % 12;
  for (let i = -3; i < 5; i++) { const yy = y + i * 12 + off; c.fillStyle = '#d02828'; c.beginPath(); c.moveTo(x, yy); c.lineTo(x + 8, yy + 6); c.lineTo(x + 8, yy + 10); c.lineTo(x, yy + 4); c.fill(); c.fillStyle = '#2848c0'; c.beginPath(); c.moveTo(x, yy + 6); c.lineTo(x + 8, yy + 12); c.lineTo(x + 8, yy + 14); c.lineTo(x, yy + 8); c.fill(); }
  c.restore();
  c.strokeStyle = OUT; c.lineWidth = 1.5; rrect(c, x, y, 8, 34, 3); c.stroke();
  c.fillStyle = '#c8b050'; c.fillRect(x - 1, y - 3, 10, 3); c.fillRect(x - 1, y + 34, 10, 3);
}
function a_tag(c, x, y, g) {
  c.save(); c.translate(x, y); c.rotate(g.rot);
  c.font = 'bold ' + g.size + 'px ' + BF; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.lineJoin = 'round'; c.lineWidth = 4; c.strokeStyle = 'rgba(0,0,0,0.65)'; c.strokeText(g.t, 0, 0);
  c.fillStyle = g.col; c.fillText(g.t, 0, 0);
  c.restore();
}
function a_club(c, bg, cl, tod, camX, T) {
  const sx = cl.x - camX * 0.82, base = 300, top = base - cl.h;
  if (sx > W + 10 || sx + cl.w < -10) return;
  c.fillStyle = cl.col; c.fillRect(sx, top, cl.w, cl.h + 2);
  c.strokeStyle = 'rgba(0,0,0,0.14)'; c.lineWidth = 1; c.beginPath(); for (let y = top + 6; y < base; y += 8) { c.moveTo(sx, y); c.lineTo(sx + cl.w, y); } c.stroke();
  c.fillStyle = cl.colD; c.fillRect(sx - 4, top - 8, cl.w + 8, 10);
  c.fillStyle = cl.colL; c.fillRect(sx, top, 14, cl.h); c.fillRect(sx + cl.w - 14, top, 14, cl.h);
  // marquee
  const mx = sx + 26, my = top + 16, mw = cl.w - 52, mh = 62;
  c.fillStyle = '#0e0814'; rrect(c, mx, my, mw, mh, 6); c.fill();
  c.strokeStyle = '#d8b040'; c.lineWidth = 3; rrect(c, mx, my, mw, mh, 6); c.stroke();
  const per = (mw + mh) * 2, n = Math.floor(per / 15), step = Math.floor(T / 7);
  for (let i = 0; i < n; i++) {
    let d = i * per / n, bx, by;
    if (d < mw) { bx = mx + d; by = my; } else if ((d -= mw) < mh) { bx = mx + mw; by = my + d; } else if ((d -= mh) < mw) { bx = mx + mw - d; by = my + mh; } else { d -= mw; bx = mx; by = my + mh - d; }
    const on = (i + step) % 3 === 0;
    c.fillStyle = on ? '#fff2a0' : '#6a5a30'; c.beginPath(); c.arc(bx, by, on ? 3 : 2.4, 0, A_TAU); c.fill();
  }
  const word = 'CLUB MORETTI', fs = 30; c.font = fs + 'px ' + TF; c.textBaseline = 'middle'; c.textAlign = 'left';
  let tw = c.measureText(word).width, x = mx + (mw - tw) / 2;
  const y = my + mh / 2 + 1;
  for (let i = 0; i < word.length; i++) {
    const ch = word[i], cw = c.measureText(ch).width;
    const ph = (T / 6 + i * 0.9) % 14, bright = ph < 9 ? 1 : 0.4;
    c.fillStyle = bright > 0.9 ? (i < 4 ? '#ff4aa0' : '#ff3a3a') : (i < 4 ? '#7a1f50' : '#7a1a1a');
    if (bright > 0.9) { c.lineWidth = 5; c.strokeStyle = 'rgba(255,255,255,0.18)'; c.strokeText(ch, x, y); }
    c.fillText(ch, x, y); x += cw;
  }
  // door area
  const dx = sx + cl.w / 2 - 36, dy = base - 78;
  c.fillStyle = '#1a0e1c'; c.fillRect(dx, dy, 72, 78);
  c.fillStyle = 'rgba(255,120,200,0.45)'; c.fillRect(dx + 5, dy + 8, 29, 40); c.fillRect(dx + 38, dy + 8, 29, 40);
  c.fillStyle = '#d8b040'; c.fillRect(dx + 31, dy + 44, 3, 12); c.fillRect(dx + 38, dy + 44, 3, 12);
  c.strokeStyle = '#40e8ff'; c.lineWidth = 2.5; c.strokeRect(dx - 2, dy - 2, 76, 80);
  c.fillStyle = '#a01822'; c.beginPath(); c.moveTo(dx - 12, dy - 4); c.lineTo(dx + 84, dy - 4); c.lineTo(dx + 90, dy + 14); c.lineTo(dx - 18, dy + 14); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 1.5; c.stroke();
  // posters
  for (const px2 of [sx + 48, sx + cl.w - 98]) { c.fillStyle = '#f0e8d0'; c.fillRect(px2, base - 100, 50, 64); c.fillStyle = '#d83a6a'; c.fillRect(px2 + 4, base - 96, 42, 26); c.fillStyle = '#2a2a4a'; c.fillRect(px2 + 4, base - 66, 42, 3); c.fillRect(px2 + 4, base - 60, 30, 3); c.fillRect(px2 + 4, base - 54, 36, 3); }
  // velvet ropes
  c.strokeStyle = '#c8a030'; c.lineWidth = 2.4;
  for (const rx of [dx - 40, dx - 8, dx + 80, dx + 112]) { c.beginPath(); c.moveTo(rx, base); c.lineTo(rx, base - 22); c.stroke(); c.fillStyle = '#e8c850'; c.beginPath(); c.arc(rx, base - 23, 3, 0, A_TAU); c.fill(); }
  c.strokeStyle = '#a01020'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(dx - 40, base - 22); c.quadraticCurveTo(dx - 24, base - 12, dx - 8, base - 22); c.moveTo(dx + 80, base - 22); c.quadraticCurveTo(dx + 96, base - 12, dx + 112, base - 22); c.stroke();
  // bouncers
  for (let i = 0; i < 2; i++) {
    const g = cl.guards[i], bx = i ? dx + 98 : dx - 24;
    drawFighter(c, { look: g.look, scale: 0.52, facing: -1, state: 'idle', anim: 20 + i * 40, st: 0, casual: true }, bx, base - 1);
  }
}

// ---------------- water, boats, containers (docks) ----------------
function a_water(c, bg, tod, camX, T) {
  const top = bg.base, bot = 374;
  const g = c.createLinearGradient(0, top, 0, bot);
  g.addColorStop(0, tod.water[0]); g.addColorStop(1, tod.water[1]);
  c.fillStyle = g; c.fillRect(-A_M, top, W + 2 * A_M, bot - top + 6);
  a_far(c, bg, tod, camX, T, true);
  // sun / moon reflection
  const sun = tod.sun, sx = sun.x - camX * 0.02;
  c.fillStyle = tod.stars ? 'rgba(210,215,255,0.5)' : 'rgba(255,220,150,0.55)';
  for (let i = 0; i < 12; i++) {
    const y = top + 6 + i * 8.5, hw = 4 + i * 3.2, wob = Math.sin(T * 0.05 + i * 1.7) * 3;
    if (Math.sin(T * 0.07 + i * 2.3) > -0.3) c.fillRect(sx - hw + wob, y, hw * 2 * (0.5 + 0.5 * Math.sin(T * 0.03 + i)), 1.8);
  }
  // wave lines
  c.lineWidth = 1.2; c.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const y0 = top + 7 + i * i * 1.15 + i * 5, amp = 0.8 + i * 0.3, spd = 0.025 * (1 + i * 0.12), par = camX * (0.3 + i * 0.07);
    c.strokeStyle = 'rgba(255,255,255,' + (0.07 + i * 0.012) + ')'; c.beginPath();
    for (let x = -10; x <= W + 10; x += 12) { const y = y0 + Math.sin((x + par) * 0.05 + T * spd + i) * amp; if (x < 0) c.moveTo(x, y); else c.lineTo(x, y); }
    c.stroke();
  }
  c.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 26; i++) { const a = Math.sin(T * 0.05 + i * 2.1); if (a > 0.6) c.fillRect(((i * 131.7 - camX * 0.4) % W + W) % W, top + 10 + (i * 53) % (bot - top - 14), 2, 1); }
  // distant pier edge shading
  const g2 = c.createLinearGradient(0, bot - 18, 0, bot); g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(1, 'rgba(0,0,0,0.3)');
  c.fillStyle = g2; c.fillRect(-A_M, bot - 18, W + 2 * A_M, 18);
}
function a_boat(c, b, sx, sy, sc, tod, T) {
  const bob = Math.sin(T * 0.04 + b.ph) * 1.6, lit = tod.winLit > 0;
  c.save(); c.translate(sx, sy + bob); c.scale(b.dir * sc, sc);
  c.lineJoin = 'round'; c.lineCap = 'round';
  const dkc = tod.dk;
  if (b.type === 'tug') {
    c.fillStyle = shade(b.col, dkc); c.beginPath(); c.moveTo(-44, -14); c.lineTo(46, -14); c.lineTo(36, 4); c.lineTo(-38, 4); c.closePath(); c.fill(); a_outline(c, 1.6); c.stroke();
    c.fillStyle = shade('#e8e8e8', dkc); c.fillRect(-18, -30, 30, 16); c.strokeRect(-18, -30, 30, 16);
    c.fillStyle = lit ? '#ffd878' : shade('#9ec0d8', dkc); c.fillRect(-14, -26, 7, 7); c.fillRect(-3, -26, 7, 7);
    c.fillStyle = '#222'; c.fillRect(-26, -38, 8, 24); c.fillStyle = '#c02020'; c.fillRect(-26, -34, 8, 5);
    for (let i = 0; i < 3; i++) { const t = ((T * 0.02 + i / 3) % 1); c.fillStyle = 'rgba(180,180,190,' + 0.45 * (1 - t) + ')'; c.beginPath(); c.arc(-22 - t * 18, -42 - t * 22, 4 + t * 6, 0, A_TAU); c.fill(); }
  } else if (b.type === 'sail') {
    c.fillStyle = shade('#e8e8e8', dkc); c.beginPath(); c.moveTo(-28, -6); c.lineTo(30, -6); c.lineTo(22, 4); c.lineTo(-22, 4); c.closePath(); c.fill(); a_outline(c, 1.5); c.stroke();
    c.strokeStyle = '#333'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(2, -6); c.lineTo(2, -64); c.stroke();
    c.fillStyle = shade('#f6f0e0', dkc); c.beginPath(); c.moveTo(4, -62); c.lineTo(4, -12); c.lineTo(28, -12); c.closePath(); c.fill(); a_outline(c, 1.2); c.stroke();
    c.fillStyle = shade(b.col, dkc); c.beginPath(); c.moveTo(0, -56); c.lineTo(0, -12); c.lineTo(-20, -12); c.closePath(); c.fill(); c.stroke();
  } else if (b.type === 'barge') {
    c.fillStyle = shade('#3a3f48', dkc); c.beginPath(); c.moveTo(-86, -10); c.lineTo(88, -10); c.lineTo(78, 4); c.lineTo(-78, 4); c.closePath(); c.fill(); a_outline(c, 1.6); c.stroke();
    for (let i = 0; i < 5; i++) { c.fillStyle = shade(A_CONT[(i * 3 + Math.floor(b.ph)) % A_CONT.length], dkc); c.fillRect(-76 + i * 31, -24, 29, 14); c.strokeRect(-76 + i * 31, -24, 29, 14); if (i % 2 === 0) { c.fillStyle = shade(A_CONT[(i * 5 + 2) % A_CONT.length], dkc); c.fillRect(-74 + i * 31, -36, 25, 12); c.strokeRect(-74 + i * 31, -36, 25, 12); } }
  } else {
    c.fillStyle = shade('#f0f0f0', dkc); c.beginPath(); c.moveTo(-62, -14); c.lineTo(66, -14); c.lineTo(54, 4); c.lineTo(-56, 4); c.closePath(); c.fill(); a_outline(c, 1.6); c.stroke();
    c.fillStyle = shade('#e0e4e8', dkc); c.fillRect(-48, -30, 96, 16); c.strokeRect(-48, -30, 96, 16);
    c.fillStyle = shade('#2a4a7a', dkc); c.fillRect(-62, -14, 124, 4);
    for (let k = 0; k < 9; k++) { c.fillStyle = lit ? '#ffd878' : shade('#9ec0d8', dkc); c.fillRect(-44 + k * 10.4, -26, 6, 8); }
    c.fillStyle = shade('#e8e8e8', dkc); c.fillRect(-30, -42, 54, 12); c.strokeRect(-30, -42, 54, 12);
    c.fillStyle = '#c02020'; c.fillRect(-10, -52, 10, 10);
  }
  c.restore();
  c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(sx - b.dir * 30 * sc, sy + 3); c.lineTo(sx - b.dir * (60 + 20 * Math.abs(b.v) * 6) * sc, sy + 4); c.moveTo(sx - b.dir * 24 * sc, sy + 6); c.lineTo(sx - b.dir * (46 + 20 * Math.abs(b.v) * 4) * sc, sy + 8); c.stroke();
}
function a_boats(c, bg, amb, tod, camX, T) {
  const list = amb.boats.slice().sort((a, b) => a.y - b.y);
  for (const b of list) {
    const sx = b.x - camX * 0.6; if (sx < -240 || sx > W + 240) continue;
    a_boat(c, b, sx, b.y, 0.5 + (b.y - 280) / 60 * 0.5, tod, T);
  }
}
function a_container(c, x, y, w, h, col, label) {
  c.fillStyle = col; c.fillRect(x, y, w, h);
  c.strokeStyle = 'rgba(0,0,0,0.22)'; c.lineWidth = 1; c.beginPath(); for (let i = x + 5; i < x + w - 4; i += 5) { c.moveTo(i, y + 3); c.lineTo(i, y + h - 3); } c.stroke();
  c.fillStyle = 'rgba(255,255,255,0.2)'; c.fillRect(x, y, w, 3);
  c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(x, y + h - 4, w, 4);
  c.fillStyle = 'rgba(0,0,0,0.28)'; c.fillRect(x + w - 7, y, 7, h);
  c.strokeStyle = 'rgba(0,0,0,0.5)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x + w - 5, y + 3); c.lineTo(x + w - 5, y + h - 3); c.moveTo(x + w - 3, y + 3); c.lineTo(x + w - 3, y + h - 3); c.stroke();
  if (label) { c.fillStyle = 'rgba(255,255,255,0.85)'; c.font = 'bold 8px ' + BF; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(label, x + 6, y + 10); }
  a_outline(c, 1.8); c.strokeRect(x, y, w, h);
}
function a_nearDocks(c, bg, tod, camX, T) {
  const px = camX * 0.82, base = 374;
  for (const s of bg.near) {
    const sx = s.x - px; if (sx > W + 10 || sx + s.w < -10) continue;
    for (let t = 0; t < s.tiers; t++) for (let k = 0; k < s.nW; k++) {
      const y = base - 40 * (t + 1);
      a_container(c, sx + k * 98, y, 96, 38, s.cols[t * s.nW + k], (t + k) % 2 === 0 ? s.label : null);
    }
  }
}

// ---------------- back sidewalk, road, vehicles ----------------
function a_backWalk(c, bg, tod, camX, T) {
  const px = camX * 0.86, k = bg.c;
  c.fillStyle = k.walk; c.fillRect(-A_M, 300, W + 2 * A_M, 20);
  const g = c.createLinearGradient(0, 300, 0, 310); g.addColorStop(0, 'rgba(0,0,0,0.3)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.fillRect(-A_M, 300, W + 2 * A_M, 10);
  c.strokeStyle = 'rgba(0,0,0,0.2)'; c.lineWidth = 1; c.beginPath();
  for (let x = -(px % 52) - 52; x < W + 52; x += 52) { c.moveTo(x + 2, 303); c.lineTo(x - 2, 319); }
  c.stroke();
  c.fillStyle = k.curbF; c.fillRect(-A_M, 318, W + 2 * A_M, 3);
  for (const lx of bg.blamps) {
    const sx = lx - px; if (sx < -30 || sx > W + 30) continue;
    c.fillStyle = '#25302e'; c.fillRect(sx - 1.6, 246, 3.2, 72); c.fillRect(sx - 5, 314, 10, 4);
    c.beginPath(); c.moveTo(sx, 248); c.quadraticCurveTo(sx + 12, 240, sx + 16, 246); c.lineWidth = 2.4; c.strokeStyle = '#25302e'; c.stroke();
    c.fillStyle = tod.lights ? '#fff2b0' : '#c8c8b0'; c.beginPath(); c.ellipse(sx + 16, 249, 5, 3, 0, 0, A_TAU); c.fill();
  }
}
function a_road(c, bg, tod, camX, T) {
  const px = camX * 0.9, k = bg.c;
  const g = c.createLinearGradient(0, 320, 0, 372); g.addColorStop(0, k.roadD); g.addColorStop(1, k.road);
  c.fillStyle = g; c.fillRect(-A_M, 320, W + 2 * A_M, 52);
  c.fillStyle = 'rgba(255,255,255,0.08)'; c.fillRect(-A_M, 321, W + 2 * A_M, 1.5); c.fillRect(-A_M, 370, W + 2 * A_M, 1.5);
  for (const cx of bg.cross) {
    const sx = cx - px; if (sx < -80 || sx > W + 80) continue;
    c.fillStyle = 'rgba(230,230,225,0.5)';
    for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(sx + i * 11 + 1, 322); c.lineTo(sx + i * 11 + 8, 322); c.lineTo(sx + i * 11 + 11, 370); c.lineTo(sx + i * 11 + 1, 370); c.closePath(); c.fill(); }
  }
  c.fillStyle = k.dash;
  for (let x = -(px % 80) - 80; x < W + 80; x += 80) c.fillRect(x, 345, 40, 2.6);
  if (tod.rain) { c.fillStyle = 'rgba(140,150,230,0.07)'; c.fillRect(-A_M, 320, W + 2 * A_M, 52); }
}
function a_drawCar(c, cr, sx, base, sc, dir, bg, tod, moving) {
  const cc = cr.cc, L = cr.type;
  c.save(); c.translate(sx, base); c.scale(dir * sc, sc);
  c.lineJoin = 'round'; c.lineCap = 'round';
  const lights = tod.lights;
  const wheel = (x, y, r) => {
    c.fillStyle = '#111'; c.beginPath(); c.arc(x, y, r, 0, A_TAU); c.fill();
    c.fillStyle = '#9aa0a8'; c.beginPath(); c.arc(x, y, r * 0.48, 0, A_TAU); c.fill();
    c.strokeStyle = '#444'; c.lineWidth = 1; c.beginPath(); const a = cr.wheel || 0; c.moveTo(x + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.45); c.lineTo(x - Math.cos(a) * r * 0.45, y - Math.sin(a) * r * 0.45); c.moveTo(x + Math.cos(a + 1.57) * r * 0.45, y + Math.sin(a + 1.57) * r * 0.45); c.lineTo(x - Math.cos(a + 1.57) * r * 0.45, y - Math.sin(a + 1.57) * r * 0.45); c.stroke();
  };
  const lamps = (hx, hy, tx, ty) => {
    c.fillStyle = lights ? '#fff6c0' : '#ddd8a8'; c.fillRect(hx, hy, 5, 4);
    c.fillStyle = lights ? '#ff3030' : '#a02020'; c.fillRect(tx, ty, 4, 4);
  };
  if (L === 'moto') {
    wheel(-16, -7, 7); wheel(19, -7, 7);
    a_outline(c, 4); c.strokeStyle = OUT; c.beginPath(); c.moveTo(-16, -7); c.lineTo(-4, -15); c.lineTo(10, -15); c.lineTo(19, -7); c.moveTo(10, -15); c.lineTo(14, -24); c.stroke();
    c.strokeStyle = cc.body; c.lineWidth = 2.4; c.stroke();
    c.fillStyle = cc.body; c.fillRect(-6, -19, 16, 6); c.fillStyle = '#222'; c.fillRect(-12, -20, 10, 4);
    c.fillStyle = '#2a2a38'; c.beginPath(); c.moveTo(-8, -20); c.lineTo(2, -38); c.lineTo(8, -36); c.lineTo(6, -20); c.closePath(); c.fill(); c.strokeStyle = OUT; c.lineWidth = 1.4; c.stroke();
    c.fillStyle = '#d8d8e0'; c.beginPath(); c.arc(5, -42, 5.4, 0, A_TAU); c.fill(); c.stroke();
    c.fillStyle = '#2a2a38'; c.fillRect(5, -42, 6, 3);
    lamps(18, -24, -19, -17);
  } else if (L === 'van' || L === 'truck') {
    const big = L === 'truck';
    if (big) {
      c.fillStyle = cc.body; c.fillRect(-64, -54, 90, 44); a_outline(c, 1.8); c.strokeRect(-64, -54, 90, 44);
      c.fillStyle = cc.light; c.fillRect(-64, -54, 90, 5); c.fillStyle = cc.dark; c.fillRect(-64, -18, 90, 8);
      c.fillStyle = cc.body; c.beginPath(); c.moveTo(28, -36); c.lineTo(46, -36); c.lineTo(60, -22); c.lineTo(62, -10); c.lineTo(28, -10); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = cc.glass; c.beginPath(); c.moveTo(31, -34); c.lineTo(44, -34); c.lineTo(55, -23); c.lineTo(31, -23); c.closePath(); c.fill(); c.stroke();
      wheel(-44, -7.5, 7.5); wheel(-26, -7.5, 7.5); wheel(46, -7.5, 7.5);
      lamps(58, -17, -64, -17);
    } else {
      c.fillStyle = cc.body; c.fillRect(-52, -42, 74, 32); a_outline(c, 1.8); c.strokeRect(-52, -42, 74, 32);
      c.fillStyle = cc.body; c.beginPath(); c.moveTo(22, -42); c.lineTo(36, -42); c.lineTo(50, -26); c.lineTo(52, -10); c.lineTo(22, -10); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = cc.glass; c.beginPath(); c.moveTo(25, -39); c.lineTo(35, -39); c.lineTo(46, -27); c.lineTo(25, -27); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = cc.light; c.fillRect(-52, -42, 74, 4); c.fillStyle = cc.dark; c.fillRect(-52, -16, 74, 6);
      c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillRect(-44, -32, 40, 8);
      wheel(-32, -7.5, 7.5); wheel(34, -7.5, 7.5);
      lamps(48, -19, -52, -19);
    }
  } else {
    c.fillStyle = cc.body; rrect(c, -46, -22, 92, 15, 4); c.fill(); a_outline(c, 1.8); c.stroke();
    c.fillStyle = cc.body; c.beginPath(); c.moveTo(-27, -22); c.lineTo(-17, -36); c.lineTo(15, -36); c.lineTo(29, -22); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = cc.glass;
    c.beginPath(); c.moveTo(-23, -23.5); c.lineTo(-15.5, -33.5); c.lineTo(-2, -33.5); c.lineTo(-2, -23.5); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(1, -23.5); c.lineTo(1, -33.5); c.lineTo(13.5, -33.5); c.lineTo(24, -23.5); c.closePath(); c.fill();
    c.fillStyle = cc.light; c.fillRect(-42, -21, 84, 2.4);
    c.fillStyle = cc.dark; c.fillRect(-44, -13, 88, 4);
    if (L === 'taxi') {
      c.fillStyle = '#f4f4ec'; c.fillRect(-7, -41, 14, 5); c.strokeRect(-7, -41, 14, 5);
      for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? '#111' : '#f4f4ec'; c.fillRect(-36 + i * 6, -16, 6, 3); }
    }
    wheel(-28, -7.5, 7.5); wheel(28, -7.5, 7.5);
    lamps(41, -19, -46, -19);
  }
  c.restore();
}
function a_vehicles(c, bg, amb, tod, camX, T) {
  const px = camX * 0.9;
  for (const pc of bg.parked) {
    const sx = pc.x - px; if (sx < -90 || sx > W + 90) continue;
    c.fillStyle = 'rgba(0,0,0,0.3)'; ellipse(c, sx, 331, 44 * 0.78, 4); c.fill();
    a_drawCar(c, { cc: pc.cc, type: pc.type, wheel: 0 }, sx, 330, 0.78, pc.dir, bg, tod, false);
  }
  for (let lane = 0; lane < 2; lane++) {
    const L = A_LANES[lane];
    for (const cr of amb.cars) {
      if (cr.lane !== lane) continue;
      const sx = cr.x - px; if (sx < -90 || sx > W + 90) continue;
      c.fillStyle = 'rgba(0,0,0,0.3)'; ellipse(c, sx, L.base + 1, cr.L * 0.5 * L.sc, 4 * L.sc); c.fill();
      a_drawCar(c, cr, sx, L.base, L.sc, cr.dir, bg, tod, true);
    }
  }
}

// ---------------- ground ----------------
function a_ground(c, bg, tod, camX, T) {
  const k = bg.c;
  if (!bg.docks) {
    c.fillStyle = k.walkL; c.fillRect(-A_M, 372, W + 2 * A_M, 4);
    c.fillStyle = k.curbF; c.fillRect(-A_M, 376, W + 2 * A_M, 5);
    c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 1; c.beginPath();
    for (let x = -(camX % 70) - 70; x < W + 70; x += 70) { c.moveTo(x, 376); c.lineTo(x, 381); }
    c.stroke();
    const g = c.createLinearGradient(0, 381, 0, H);
    g.addColorStop(0, k.groundD); g.addColorStop(0.25, k.ground); g.addColorStop(1, k.groundL);
    c.fillStyle = g; c.fillRect(-A_M, 381, W + 2 * A_M, H - 381 + A_M);
    // slab seams in perspective
    c.strokeStyle = 'rgba(0,0,0,0.22)'; c.lineWidth = 1.5; c.beginPath();
    const k0 = Math.floor((camX - 300) / 160);
    for (let i = k0; i < k0 + 12; i++) { const x = i * 160 - camX; c.moveTo(x, 381); c.lineTo(x + (x - W / 2) * 0.32, H + 4); }
    c.moveTo(-A_M, 436); c.lineTo(W + A_M, 436); c.moveTo(-A_M, 497); c.lineTo(W + A_M, 497);
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.07)'; c.beginPath(); c.moveTo(-A_M, 438); c.lineTo(W + A_M, 438); c.moveTo(-A_M, 499); c.lineTo(W + A_M, 499); c.stroke();
  } else {
    c.fillStyle = k.plankD; c.fillRect(-A_M, 366, W + 2 * A_M, 15);
    c.fillStyle = k.plankA; c.fillRect(-A_M, 366, W + 2 * A_M, 4);
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(-A_M, 376, W + 2 * A_M, 5);
    c.fillStyle = k.plankD;
    for (let x = -(camX % 90) - 90; x < W + 90; x += 90) c.fillRect(x, 370, 8, 11);
    let y = 381, h = 9, row = 0;
    while (y < H + A_M) {
      c.fillStyle = row % 2 ? k.plankA : k.plankB; c.fillRect(-A_M, y, W + 2 * A_M, h);
      c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(-A_M, y + h - 1.5, W + 2 * A_M, 1.5);
      const plankL = 150, off = (row * 53) % plankL, per = h / 9;
      c.strokeStyle = 'rgba(0,0,0,0.45)'; c.lineWidth = 1.4; c.beginPath();
      for (let x = -((camX + off) % plankL) - plankL; x < W + plankL; x += plankL) { c.moveTo(x, y); c.lineTo(x, y + h); }
      c.stroke();
      c.fillStyle = 'rgba(20,12,6,0.55)';
      for (let x = -((camX + off) % plankL) - plankL; x < W + plankL; x += plankL) { c.fillRect(x + 6, y + h * 0.4, 1.5 * per, 1.5 * per); c.fillRect(x - 6, y + h * 0.4, 1.5 * per, 1.5 * per); }
      y += h; h *= 1.13; row++;
    }
  }
  // decals (gum, cracks, stains)
  for (const d of bg.gd) {
    const sx = d.x - camX; if (sx < -30 || sx > W + 30) continue;
    if (d.t === 'gum') { c.fillStyle = 'rgba(40,30,30,0.5)'; ellipse(c, sx, d.y, 2.6 * d.s, 1.1 * d.s); c.fill(); }
    else if (d.t === 'stain') { c.fillStyle = 'rgba(0,0,0,0.1)'; ellipse(c, sx, d.y, 18 * d.s, 5 * d.s); c.fill(); }
    else { c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 1; c.beginPath(); c.moveTo(sx - 14 * d.s, d.y); c.lineTo(sx - 5 * d.s, d.y + 2); c.lineTo(sx + 2 * d.s, d.y - 1); c.lineTo(sx + 9 * d.s, d.y + 2); c.lineTo(sx + 15 * d.s, d.y); c.moveTo(sx + 2 * d.s, d.y - 1); c.lineTo(sx + 5 * d.s, d.y - 5); c.stroke(); }
  }
  if (tod.rain) { const g2 = c.createLinearGradient(0, 381, 0, H); g2.addColorStop(0, 'rgba(150,170,255,0.09)'); g2.addColorStop(1, 'rgba(150,170,255,0.02)'); c.fillStyle = g2; c.fillRect(-A_M, 381, W + 2 * A_M, H - 381 + A_M); }
}

// ---------------- additive glows (lamps, neon, headlights, club sign) ----------------
function a_glows(c, w, bg, amb, tod, camX, T, night) {
  if (night) {
    // lamp props
    for (const p of (w.props || [])) {
      if (p.type !== 'lamp') continue;
      const sx = p.x - camX; if (sx < -140 || sx > W + 140) continue;
      const hx = sx + 23, hy = p.y - 139;
      c.fillStyle = 'rgba(255,225,160,0.06)'; c.beginPath(); c.moveTo(hx, hy); c.lineTo(hx - 70, p.y + 40); c.lineTo(hx + 70, p.y + 40); c.closePath(); c.fill();
      a_glowAt(c, '#ffd890', hx, hy, 46, 0.7);
      a_glowAt(c, '#ffd890', hx, p.y + 22, 120, 0.4, 28);
    }
    // background lamps
    const bpx = camX * 0.86;
    for (const lx of bg.blamps || []) { const sx = lx - bpx + 16; if (sx < -60 || sx > W + 60) continue; a_glowAt(c, '#ffd890', sx, 249, 26, 0.55); a_glowAt(c, '#ffd890', sx, 312, 54, 0.22, 9); }
    // near-layer signs and shop light
    const npx = camX * 0.82;
    for (const b of bg.near) {
      if (!b.shop) continue;
      const sx = b.x - npx; if (sx > W + 40 || sx + b.w < -40) continue;
      if (b.glowSign) { const f = a_flick(b.seed, T); a_glowAt(c, b.shop.neon, sx + b.w / 2, 232, b.w * 0.55, 0.38 * f, 28); c.fillStyle = a_hexa(b.shop.neon, 0.07 * f); c.fillRect(sx + b.w / 2 - 12, 320, 24, 52); }
      if (b.neon && !b.shut) { const f = a_flick(b.seed + 3, T); a_glowAt(c, b.shop.neon, sx + 12 + (b.w - 62) / 2, 270, 38, 0.5 * f, 22); }
      if (!b.shut) a_glowAt(c, '#ffd890', sx + 12 + (b.w - 62) / 2, 306, 64, 0.2, 10);
    }
    // club sign + door
    if (bg.club) {
      const cl = bg.club, sx = cl.x - npx;
      if (sx < W + 200 && sx > -cl.w - 200) {
        const pulse = 0.35 + 0.15 * Math.sin(T * 0.1);
        a_glowAt(c, '#ff3a80', sx + cl.w / 2, 125, 190, pulse, 60);
        a_glowAt(c, '#ff60d0', sx + cl.w / 2, 255, 90, 0.28, 55);
        c.fillStyle = 'rgba(255,60,140,0.06)'; c.fillRect(sx + 30, 320, cl.w - 60, 52);
        c.fillStyle = 'rgba(255,60,140,0.08)'; c.beginPath(); c.moveTo(sx + 60, 300); c.lineTo(sx + cl.w - 60, 300); c.lineTo(sx + cl.w + 40, 390); c.lineTo(sx + cl.w - 100, 390); c.fill();
      }
    }
    // headlights / tail lights
    if (!bg.docks) {
      const px = camX * 0.9;
      const light = (cr, base, sc) => {
        if (cr.type === 'moto' && false) return;
        const sx = cr.x - px; if (sx < -200 || sx > W + 200) return;
        const d = cr.dir, fx = sx + d * (cr.L * 0.5) * sc, y = base - 17 * sc;
        c.fillStyle = 'rgba(255,245,200,0.09)'; c.beginPath(); c.moveTo(fx, y - 2); c.lineTo(fx + d * 170 * sc, y - 22 * sc + 10); c.lineTo(fx + d * 170 * sc, y + 14 * sc); c.lineTo(fx, y + 3); c.closePath(); c.fill();
        a_glowAt(c, '#fff2c0', fx, y, 16 * sc, 0.85);
        a_glowAt(c, '#ff2a2a', sx - d * (cr.L * 0.5) * sc, y, 10 * sc, 0.6);
      };
      for (const cr of amb.cars) light(cr, A_LANES[cr.lane].base, A_LANES[cr.lane].sc);
      for (const pc of bg.parked) { const sx = pc.x - px; if (sx < -90 || sx > W + 90) continue; a_glowAt(c, '#ff2a2a', sx - pc.dir * 36, 317, 8, 0.4); }
    }
  }
  // sunset warmth on sunlit boats is baked in tint; docks ambient glow from lit windows
  if (bg.docks && tod.winLit > 0.1) {
    const px = camX * 0.55;
    for (const b of bg.mid) { if (b.type !== 'wh') continue; const sx = b.x - px; if (sx > W + 30 || sx + b.w < -30) continue; a_glowAt(c, '#ffc060', sx + b.w / 2, 268 - b.h + 12, b.w * 0.4, 0.15, 14); }
  }
}

// ---------------- foreground silhouettes ----------------
function a_foreground(c, bg, tod, camX, T) {
  const px = camX * 1.25, col = tod.lights ? 'rgba(4,4,10,0.92)' : tod.dk < -0.1 ? 'rgba(18,12,14,0.9)' : 'rgba(28,24,24,0.88)';
  c.fillStyle = col; c.strokeStyle = col;
  for (const f of bg.fg) {
    const sx = f.x - px; if (sx < -60 || sx > W + 60) continue;
    c.save(); c.translate(sx, H + 6); c.scale(f.s, f.s);
    switch (f.t) {
      case 'bollard': c.beginPath(); c.moveTo(-9, 0); c.lineTo(-7, -18); c.quadraticCurveTo(-8, -26, 0, -26); c.quadraticCurveTo(8, -26, 7, -18); c.lineTo(9, 0); c.fill(); break;
      case 'rope': c.lineWidth = 4; c.beginPath(); c.moveTo(-26, 0); c.quadraticCurveTo(-18, -22, 0, -18); c.quadraticCurveTo(22, -14, 28, 0); c.stroke(); break;
      case 'crate': c.fillRect(-18, -24, 36, 24); break;
      case 'post': c.fillRect(-3, -28, 6, 28); c.fillRect(-9, -30, 18, 5); break;
      case 'can': c.fillRect(-12, -24, 24, 24); c.fillRect(-14, -28, 28, 6); break;
      case 'bush': c.beginPath(); c.arc(-14, -8, 12, 0, A_TAU); c.arc(2, -13, 15, 0, A_TAU); c.arc(18, -8, 11, 0, A_TAU); c.fill(); break;
      case 'hydrant': c.fillRect(-7, -18, 14, 18); c.beginPath(); c.arc(0, -19, 8, 0, A_TAU); c.fill(); c.fillRect(-12, -14, 24, 5); break;
      default: c.beginPath(); c.ellipse(0, -9, 19, 12, 0, 0, A_TAU); c.fill(); c.beginPath(); c.arc(-8, -22, 4, 0, A_TAU); c.fill();
    }
    c.restore();
  }
}

// =====================================================================
// PARTICLES
// =====================================================================
function a_fedora(c, col) {
  c.fillStyle = col; a_outline(c, 1.6);
  c.beginPath(); c.ellipse(0, 0, 19, 5.2, 0, 0, A_TAU); c.fill(); c.stroke();
  c.beginPath(); c.moveTo(-10, -1); c.lineTo(-8.5, -12); c.quadraticCurveTo(-3, -15.5, 0, -12.5); c.quadraticCurveTo(4, -15, 8.5, -12); c.lineTo(10, -1); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = shade(col, 0.3); c.fillRect(-10, -4.5, 20, 3.5);
}
// ---- flame punch leap: fiery aura, motion trail and electric arcs around the hero ----
function a_flameAura(c, f, sx, sy, T, behind) {
  const s = f.scale || 1, a = f.atk, prog = a ? Math.min(1, a.t / Math.max(1, a.wind)) : 1;
  const cy = sy - 55 * s;
  c.save(); c.globalCompositeOperation = 'lighter';
  if (behind) {
    // motion trail: fading fire ghosts along the path below the hero
    for (let k = 1; k <= 4; k++) {
      const gy = cy + k * 13 * Math.min(1, (f.z || 0) / 40), al = (0.38 - k * 0.07) * (0.6 + 0.4 * prog);
      a_glowAt(c, k < 3 ? '#ff9a30' : '#ff4a10', sx - (f.facing || 1) * k * 4, gy, 30 * s, al, 46 * s);
    }
    a_glowAt(c, '#ff7a20', sx, cy, 66 * s, 0.8 * prog, 80 * s);    // outer fire aura
    a_glowAt(c, '#ffcf60', sx, cy, 36 * s, 0.45 * prog, 56 * s);   // hot inner aura
    a_glowAt(c, '#6fb4ff', sx, cy, 48 * s, 0.45 * prog, 62 * s);   // electric blue halo
  } else {
    // white-hot fist
    const fx = sx + (f.facing || 1) * 26 * s, fy = sy - 80 * s, flick = 0.75 + 0.25 * Math.sin(T * 0.9);
    a_glowAt(c, '#ffd27a', fx, fy, 26 * s * flick, 0.9);
    a_glowAt(c, '#ffffff', fx, fy, 10 * s, 0.95);
    // crackling arcs hugging the body
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (let i = 0; i < 3; i++) {
      const ang = Math.random() * A_TAU, r1 = 24 * s, r2 = 50 * s;
      const pts = a_boltPts(sx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1 * 1.5, sx + Math.cos(ang + 1.1) * r2, cy + Math.sin(ang + 1.1) * r2 * 1.5, 11);
      a_strokeBolt(c, pts, 1.6, Math.max(0.5, prog));
    }
  }
  c.restore();
}
// jagged lightning path between two points (midpoint displacement)
function a_boltPts(x1, y1, x2, y2, disp) {
  let pts = [[x1, y1], [x2, y2]];
  for (let it = 0; it < 5; it++) {
    const n = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1], p1 = pts[i], dx = p1[0] - p0[0], dy = p1[1] - p0[1], len = Math.hypot(dx, dy) || 1;
      const off = (Math.random() * 2 - 1) * disp;
      n.push([(p0[0] + p1[0]) / 2 - dy / len * off, (p0[1] + p1[1]) / 2 + dx / len * off], p1);
    }
    pts = n; disp *= 0.55;
  }
  return pts;
}
// draw a bolt in 3 additive layers: wide blue glow, bright blue body, white-hot core
function a_strokeBolt(c, pts, w, al) {
  const path = () => { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); };
  c.globalAlpha = 1;
  path(); c.lineWidth = w * 9; c.strokeStyle = 'rgba(70,120,255,' + (0.16 * al) + ')'; c.stroke();
  path(); c.lineWidth = w * 4; c.strokeStyle = 'rgba(130,190,255,' + (0.55 * al) + ')'; c.stroke();
  path(); c.lineWidth = Math.max(1, w * 1.3); c.strokeStyle = 'rgba(255,255,255,' + Math.min(1, 0.95 * al) + ')'; c.stroke();
}

function a_drawParts(c, w, camX, T) {
  for (const p of (w.parts || [])) {
    const sx = p.x - camX, sy = p.y - (p.z || 0);
    if (sx < -90 || sx > W + 90 || sy < -90 || sy > H + 90) continue;
    const lf = p.max ? a_c01(p.life / p.max) : 1, sz = p.size || 3, col = p.color || '#ffffff';
    switch (p.type) {
      case 'dot': c.globalAlpha = lf; c.fillStyle = col; c.beginPath(); c.arc(sx, sy, Math.max(0.5, sz), 0, A_TAU); c.fill(); break;
      case 'spark': {
        const vx = p.vx || 0, vy = (p.vy || 0) - (p.vz || 0);
        c.globalAlpha = lf; c.strokeStyle = col; c.lineWidth = Math.max(1, sz * 0.6); c.lineCap = 'round';
        c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx - vx * 2.2, sy - vy * 2.2); c.stroke(); break;
      }
      case 'star': {
        const r = sz < 4 ? sz * 8 : sz;
        c.globalAlpha = lf; c.fillStyle = '#ffffff'; c.beginPath();
        for (let i = 0; i < 8; i++) { const a = (i * A_PI) / 4 + (p.rot || 0), rr = i % 2 ? r * 0.28 : r; c.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr); }
        c.closePath(); c.fill(); break;
      }
      case 'flame': {
        const t = lf, r = Math.max(2, sz * (0.4 + 0.6 * t)), cc = t > 0.66 ? '#ffe070' : t > 0.33 ? '#ff8a20' : '#d02010';
        c.globalCompositeOperation = 'lighter'; a_glowAt(c, cc, sx, sy, r * 1.6, Math.min(1, 0.4 + t)); c.globalCompositeOperation = 'source-over'; break;
      }
      case 'smoke': c.globalAlpha = lf * 0.5; c.fillStyle = '#7a7a82'; c.beginPath(); c.arc(sx, sy, Math.max(0.1, sz), 0, A_TAU); c.fill(); break;
      case 'steam': c.globalAlpha = lf * 0.38; c.fillStyle = '#ffffff'; c.beginPath(); c.arc(sx, sy, Math.max(0.1, sz), 0, A_TAU); c.fill(); break;
      case 'debris': c.globalAlpha = lf; c.save(); c.translate(sx, sy); c.rotate(p.rot || 0); c.fillStyle = col; c.fillRect(-sz, -sz * 0.6, sz * 2, sz * 1.2); c.strokeStyle = 'rgba(0,0,0,0.5)'; c.lineWidth = 1; c.strokeRect(-sz, -sz * 0.6, sz * 2, sz * 1.2); c.restore(); break;
      case 'drop': c.globalAlpha = lf * 0.85; c.fillStyle = col; c.beginPath(); c.arc(sx, sy, Math.max(1, sz), 0, A_TAU); c.fill(); break;
      case 'ring': c.globalAlpha = lf; c.strokeStyle = col; c.lineWidth = 1 + 3 * lf; c.beginPath(); c.arc(sx, sy, Math.max(1, sz), 0, A_TAU); c.stroke(); break;
      case 'bolt': { // lightning: re-jagged every frame so it flickers; size 1 = small arc, 2-3 = sky strike
        const x2 = (p.tx != null ? p.tx : p.x) - camX, y2 = (p.ty != null ? p.ty : p.y) - (p.tz || 0);
        const flick = (p.life & 1) ? 1 : 0.7, len = Math.hypot(x2 - sx, y2 - sy);
        c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'; c.lineJoin = 'round';
        const pts = a_boltPts(sx, sy, x2, y2, Math.min(60, len * 0.18));
        a_strokeBolt(c, pts, sz, lf * flick);
        if (sz >= 2) { // forks
          for (let k = 0; k < 3; k++) {
            const q = pts[2 + Math.floor(Math.random() * (pts.length - 4))], bl = len * (0.12 + Math.random() * 0.18);
            const ang = Math.atan2(y2 - sy, x2 - sx) + (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.6);
            a_strokeBolt(c, a_boltPts(q[0], q[1], q[0] + Math.cos(ang) * bl, q[1] + Math.sin(ang) * bl, bl * 0.25), sz * 0.5, lf * flick * 0.8);
          }
          a_glowAt(c, '#7fb8ff', x2, y2, 22 + sz * 10, 0.75 * lf);   // impact flash
          a_glowAt(c, '#ffffff', x2, y2, 8 + sz * 4, 0.95 * lf, 5 + sz * 2);
          a_glowAt(c, '#9fcfff', sx, sy, 30 + sz * 6, 0.35 * lf);    // glow where it leaves the sky
        }
        c.restore(); break;
      }
      case 'pow': {
        const r = sz < 6 ? sz * 22 : sz, t0 = 1 - lf, pop = t0 < 0.15 ? 0.5 + (t0 / 0.15) * 0.6 : 1.1 - Math.min(0.1, (t0 - 0.15) * 0.2);
        c.globalAlpha = lf < 0.25 ? lf * 4 : 1; c.save(); c.translate(sx, sy); c.rotate((p.rot || 0) * 0.3 - 0.1); c.scale(pop, pop);
        c.beginPath(); const n = 12;
        for (let i = 0; i < n * 2; i++) { const a = (i * A_PI) / n, rr = i % 2 ? r * 0.58 : r * (0.85 + 0.15 * ((i * 7) % 3) / 2); c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.85); }
        c.closePath(); c.fillStyle = '#ffe21a'; c.fill(); c.lineWidth = 4; c.strokeStyle = '#d41a1a'; c.lineJoin = 'round'; c.stroke();
        c.lineWidth = 1.5; c.strokeStyle = '#111'; c.stroke();
        if (p.word) txt(c, p.word, 0, 1, Math.max(10, r * 0.55), '#d41a1a');
        c.restore(); break;
      }
      case 'jacket': {
        const s = (sz < 4 ? 14 : sz) / 14;
        c.globalAlpha = lf; c.save(); c.translate(sx, sy); c.rotate(p.rot || 0); c.scale(s, s);
        c.fillStyle = p.color || '#26263a'; a_outline(c, 1.6);
        c.beginPath(); c.moveTo(-9, -10); c.lineTo(9, -10); c.lineTo(15, 2); c.lineTo(11, 6); c.lineTo(9, 14); c.lineTo(-9, 14); c.lineTo(-11, 6); c.lineTo(-15, 2); c.closePath(); c.fill(); c.stroke();
        c.fillStyle = '#f4f4f4'; c.beginPath(); c.moveTo(-3, -10); c.lineTo(3, -10); c.lineTo(0, 5); c.closePath(); c.fill(); c.restore(); break;
      }
      case 'hat': { const s = (sz < 4 ? 14 : sz) / 14; c.globalAlpha = lf; c.save(); c.translate(sx, sy); c.rotate(p.rot || 0); c.scale(s * 0.8, s * 0.8); a_fedora(c, p.color || '#1a1a22'); c.restore(); break; }
      case 'cigar': {
        c.globalAlpha = lf; c.save(); c.translate(sx, sy); c.rotate(p.rot || 0); a_outline(c, 1.2);
        c.fillStyle = '#7a4a22'; c.fillRect(-7, -1.8, 14, 3.6); c.strokeRect(-7, -1.8, 14, 3.6);
        c.fillStyle = '#ff7a20'; c.beginPath(); c.arc(7, 0, 2.4, 0, A_TAU); c.fill();
        c.globalCompositeOperation = 'lighter'; a_glowAt(c, '#ff8a20', 7, 0, 7, 0.8); c.globalCompositeOperation = 'source-over'; c.restore(); break;
      }
      case 'heart': {
        const s = (sz < 4 ? 10 : sz) / 10;
        c.globalAlpha = lf; c.save(); c.translate(sx, sy - Math.sin(T * 0.1 + p.x) * 1.5); c.scale(s, s);
        c.fillStyle = '#35e060'; c.strokeStyle = '#ffffff'; c.lineWidth = 2.2; c.lineJoin = 'round';
        c.beginPath(); c.moveTo(-3, -9); c.lineTo(3, -9); c.lineTo(3, -3); c.lineTo(9, -3); c.lineTo(9, 3); c.lineTo(3, 3); c.lineTo(3, 9); c.lineTo(-3, 9); c.lineTo(-3, 3); c.lineTo(-9, 3); c.lineTo(-9, -3); c.lineTo(-3, -3); c.closePath(); c.stroke(); c.fill();
        c.globalCompositeOperation = 'lighter'; a_glowAt(c, '#40ff80', 0, 0, 16, 0.5); c.globalCompositeOperation = 'source-over'; c.restore(); break;
      }
      default: c.globalAlpha = lf; c.fillStyle = col; c.beginPath(); c.arc(sx, sy, Math.max(1, sz), 0, A_TAU); c.fill();
    }
    c.globalAlpha = 1;
  }
}

// =====================================================================
// PIGEONS AND PAPERS
// =====================================================================
function a_drawPigeon(c, pg, sx, sy) {
  c.save(); c.translate(sx, sy); c.scale(pg.dir || 1, 1);
  c.lineJoin = 'round'; c.lineCap = 'round';
  if (pg.state === 'fly') {
    const f = Math.sin(pg.flap);
    c.fillStyle = '#7a808e'; a_outline(c, 1.2);
    c.beginPath(); c.ellipse(0, -2, 6.5, 3.6, 0, 0, A_TAU); c.fill(); c.stroke();
    c.fillStyle = '#9aa0ae'; c.beginPath(); c.moveTo(-2, -3); c.lineTo(-5, -3 - f * 11); c.lineTo(5, -3 - f * 9); c.lineTo(4, -2); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.arc(6, -4.5, 2.6, 0, A_TAU); c.fillStyle = '#6a7080'; c.fill(); c.stroke();
  } else {
    const peck = pg.state === 'peck' ? Math.max(0, Math.sin(pg.anim * 0.35)) : 0, hy = -9 + peck * 6, hx = 5 + peck * 2;
    c.strokeStyle = '#d86a7a'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-1, -3); c.lineTo(-1, 0); c.moveTo(2, -3); c.lineTo(2, 0); c.stroke();
    c.fillStyle = '#7a808e'; a_outline(c, 1.2);
    c.beginPath(); c.moveTo(-8, -6); c.lineTo(-3, -9); c.lineTo(4, -6); c.quadraticCurveTo(5, -2, 0, -2.5); c.quadraticCurveTo(-5, -1, -8, -6); c.fill(); c.stroke();
    c.fillStyle = '#5a8a7a'; c.beginPath(); c.ellipse(3, -6.5, 2.4, 2, 0, 0, A_TAU); c.fill();
    c.fillStyle = '#7a808e'; c.beginPath(); c.arc(hx, hy + 1.5, 2.8, 0, A_TAU); c.fill(); c.stroke();
    c.fillStyle = '#e0a020'; c.fillRect(hx + 0.8, hy + 0.5, 1.4, 1.4);
    c.fillStyle = '#d8d0c0'; c.beginPath(); c.moveTo(hx + 2.4, hy + 1); c.lineTo(hx + 5.2, hy + 2.2); c.lineTo(hx + 2.4, hy + 3); c.fill();
  }
  c.restore();
}
function a_drawPaper(c, p, sx, sy) {
  c.save(); c.translate(sx, sy); c.rotate(Math.sin(p.rot * 0.5) * 0.6); c.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(p.rot)));
  c.fillStyle = '#e8e4d8'; c.fillRect(-8, -5, 16, 10); c.strokeStyle = 'rgba(0,0,0,0.5)'; c.lineWidth = 1; c.strokeRect(-8, -5, 16, 10);
  c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(-6, -3.5, 12, 2); c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(-6, 0, 5, 3); c.fillRect(0, 0, 6, 3);
  c.restore();
}

// =====================================================================
// FOOD, ITEMS
// =====================================================================
function a_food(c, kind, x, y, s, flat) {
  c.save(); c.translate(x, y); c.scale(s, flat ? s * 0.55 : s); a_outline(c, 1.8);
  if (kind === 'pizza') {
    if (flat) {
      c.fillStyle = '#e0a848'; c.beginPath(); c.arc(0, 0, 13, 0, A_TAU); c.fill(); c.stroke();
      c.fillStyle = '#f4c542'; c.beginPath(); c.arc(0, 0, 10.5, 0, A_TAU); c.fill();
      c.fillStyle = '#b3261e'; for (const q of [[-4, -4], [4, -3], [0, 4], [-6, 3], [6, 4]]) { c.beginPath(); c.arc(q[0], q[1], 2.3, 0, A_TAU); c.fill(); }
      c.strokeStyle = 'rgba(0,0,0,0.5)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, -13); c.lineTo(0, 13); c.moveTo(-13, 0); c.lineTo(13, 0); c.stroke();
    } else {
      c.fillStyle = '#f4c542'; c.beginPath(); c.moveTo(-11, -9); c.lineTo(11, -9); c.lineTo(0, 13); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#d9923a'; rrect(c, -12, -12, 24, 6, 3); c.fill(); c.stroke();
      c.fillStyle = '#b3261e'; for (const q of [[-4, -3], [4, -2], [0, 5]]) { c.beginPath(); c.arc(q[0], q[1], 2.6, 0, A_TAU); c.fill(); }
    }
  } else if (kind === 'steak') {
    c.fillStyle = '#8a3a22'; c.beginPath(); c.moveTo(-10, -5); c.quadraticCurveTo(-6, -11, 4, -9); c.quadraticCurveTo(13, -6, 11, 3); c.quadraticCurveTo(7, 10, -3, 8); c.quadraticCurveTo(-12, 5, -10, -5); c.fill(); c.stroke();
    c.strokeStyle = '#4a1a10'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-5, -6); c.lineTo(2, 4); c.moveTo(0, -8); c.lineTo(7, 2); c.moveTo(4, -7); c.lineTo(9, -1); c.stroke();
    c.fillStyle = '#f2e6d0'; a_outline(c, 1.4); c.beginPath(); c.arc(-9, 2, 2.6, 0, A_TAU); c.fill(); c.stroke();
  } else if (kind === 'hotdog') {
    c.fillStyle = '#e0a860'; rrect(c, -12, -4.5, 24, 10, 5); c.fill(); c.stroke();
    c.fillStyle = '#b83a2a'; rrect(c, -13.5, -3, 27, 6, 3); c.fill(); c.stroke();
    c.strokeStyle = '#f2c020'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-10, 0); for (let i = 0; i < 6; i++) c.lineTo(-10 + (i + 1) * 3.6, i % 2 ? 1.5 : -1.5); c.stroke();
  } else {
    c.strokeStyle = OUT; c.lineWidth = 6.4; c.lineCap = 'round';
    const pth = () => { c.beginPath(); c.moveTo(-5, 8); c.bezierCurveTo(-14, -2, -8, -12, 0, -6); c.bezierCurveTo(8, -12, 14, -2, 5, 8); c.moveTo(-6, 0); c.bezierCurveTo(-2, 4, 2, 4, 6, 0); };
    pth(); c.stroke(); c.strokeStyle = '#b86a2a'; c.lineWidth = 3.4; pth(); c.stroke();
    c.fillStyle = '#ffffff'; for (const q of [[-8, -4], [0, -8], [7, -3], [-1, 5]]) c.fillRect(q[0], q[1], 1.4, 1.4);
  }
  c.restore();
}
function a_drawItemWorld(c, it, sx, sy, T) {
  if (it.life != null && it.life < 120 && (((T / 4) | 0) & 1)) return;
  const grounded = (it.z || 0) < 1, bob = grounded ? Math.sin(T * 0.08 + it.x * 0.1) * 2 : 0;
  const pickup = it.kind === 'points' || it.kind === 'oneup' || it.kind === 'energy';
  if (pickup || it.kind === 'weapon') {
    c.globalCompositeOperation = 'lighter';
    a_glowAt(c, it.kind === 'energy' ? '#ffa030' : it.kind === 'oneup' ? '#40ff80' : it.kind === 'weapon' ? '#a0c0ff' : '#ffe080', sx, sy - 13 - bob, 22, 0.35 + 0.15 * Math.sin(T * 0.12));
    c.globalCompositeOperation = 'source-over';
  }
  drawItemIcon(c, it.kind, it.sub, sx, sy - 13 - bob, 1.25);
  if (pickup && Math.sin(T * 0.15 + it.x) > 0.7) { c.fillStyle = '#ffffff'; const q = Math.sin(T * 0.15 + it.x) * 4; c.fillRect(sx + 10 - q * 0.2, sy - 26 - bob, 1.6, 6); c.fillRect(sx + 8, sy - 24 - bob, 6, 1.6); }
}
function drawItemIcon(c, kind, sub, x, y, s = 1) {
  c.save(); c.translate(x, y); c.scale(s, s); c.lineJoin = 'round'; c.lineCap = 'round';
  if (kind === 'food') a_food(c, sub, 0, 0, 1, false);
  else if (kind === 'weapon') {
    const cfg = { bat: [0.62, 21], knife: [0.95, 14], sword: [0.4, 35], gun: [1.1, 8] }[sub] || [0.6, 20];
    c.scale(cfg[0], cfg[0]); c.rotate(sub === 'gun' ? -0.3 : -0.78); c.translate(-cfg[1], 0); a_weapon(c, sub, 0, 0, A_PI / 2);
  } else if (kind === 'points') {
    if (sub === 'watch') {
      c.fillStyle = '#2a2a2a'; a_outline(c, 1.6); c.fillRect(-3.5, -13, 7, 26); c.strokeRect(-3.5, -13, 7, 26);
      c.fillStyle = '#e8c040'; c.beginPath(); c.arc(0, 0, 8.5, 0, A_TAU); c.fill(); c.stroke();
      c.fillStyle = '#fffbe8'; c.beginPath(); c.arc(0, 0, 5.8, 0, A_TAU); c.fill();
      c.strokeStyle = '#222'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -4); c.moveTo(0, 0); c.lineTo(3, 1); c.stroke();
    } else {
      c.fillStyle = '#6fbf5a'; a_outline(c, 1.4); c.fillRect(-6, -11, 12, 7); c.strokeRect(-6, -11, 12, 7);
      c.fillStyle = '#6a3d1c'; a_outline(c, 1.8); rrect(c, -11, -7, 22, 15, 3); c.fill(); c.stroke();
      c.fillStyle = '#8a5a30'; c.fillRect(-11, -3, 22, 2.4); c.fillStyle = '#e8c040'; c.beginPath(); c.arc(6, 1, 2.4, 0, A_TAU); c.fill();
    }
  } else if (kind === 'oneup') {
    c.fillStyle = '#3ac85a'; a_outline(c, 2); c.beginPath(); c.arc(0, 0, 11, 0, A_TAU); c.fill(); c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.35)'; c.beginPath(); c.ellipse(-3, -5, 6, 3, -0.4, 0, A_TAU); c.fill();
    txt(c, '1UP', 0, 1, 9, '#ffffff');
  } else if (kind === 'energy') {
    c.fillStyle = '#ffd23a'; a_outline(c, 2);
    c.beginPath(); c.moveTo(3, -13); c.lineTo(-8, 2); c.lineTo(-1, 2); c.lineTo(-4, 13); c.lineTo(9, -3); c.lineTo(2, -3); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#ff7a20'; c.beginPath(); c.moveTo(2, -3); c.lineTo(9, -3); c.lineTo(-4, 13); c.lineTo(-2, 4); c.closePath(); c.fill();
  }
  c.restore();
}

// =====================================================================
// PROPS
// =====================================================================
function a_chair(c, x, y, back) { // side-view wooden chair, back on side `back` (+1/-1)
  c.save(); c.translate(x, y); c.scale(back, 1);
  c.fillStyle = '#7a5230'; a_outline(c, 1.6);
  c.fillRect(-11, -26, 22, 4); c.strokeRect(-11, -26, 22, 4);
  c.fillRect(-10, -22, 3, 22); c.fillRect(8, -22, 3, 22);
  c.fillRect(8, -52, 3.4, 28); c.strokeRect(8, -52, 3.4, 28);
  c.fillRect(7, -50, 5, 3); c.fillRect(7, -41, 5, 3);
  c.restore();
}
function drawProp(c, p, sx, sy, s = 1) {
  c.save(); c.translate(sx, sy); c.scale(s, s);
  if (p.shakeT > 0) c.translate(Math.sin(p.shakeT * 2.2) * 2.5, 0);
  c.lineJoin = 'round'; c.lineCap = 'round';
  const dmg = p.maxHp ? 1 - (p.hp / p.maxHp) : 0, T = a_T();
  switch (p.type) {
    case 'lamp': {
      c.fillStyle = '#2f3b38'; a_outline(c, 1.8);
      c.beginPath(); c.moveTo(-9, 0); c.lineTo(9, 0); c.lineTo(5, -16); c.lineTo(-5, -16); c.closePath(); c.fill(); c.stroke();
      c.fillRect(-3, -134, 6, 118); c.strokeRect(-3, -134, 6, 118);
      c.fillRect(-5, -60, 10, 4); c.fillRect(-5, -100, 10, 3);
      c.beginPath(); c.moveTo(0, -132); c.quadraticCurveTo(18, -144, 26, -140); c.lineWidth = 5; c.strokeStyle = OUT; c.stroke(); c.lineWidth = 3; c.strokeStyle = '#2f3b38'; c.stroke();
      a_outline(c, 1.6); c.beginPath(); c.moveTo(13, -141); c.lineTo(33, -141); c.lineTo(29, -150); c.lineTo(17, -150); c.closePath(); c.fillStyle = '#2f3b38'; c.fill(); c.stroke();
      c.fillStyle = a_isLit() ? '#fff4b0' : '#c8c8a8'; c.beginPath(); c.ellipse(23, -139, 7, 3.6, 0, 0, A_TAU); c.fill();
      break;
    }
    case 'table': {
      const hot = p.food === 'pizza' || p.food === 'steak' || p.food === 'hotdog';
      a_chair(c, -58, 0, -1); a_chair(c, 58, 0, 1);
      c.fillStyle = '#3a3a42'; a_outline(c, 1.8); c.fillRect(-3, -34, 6, 34); c.strokeRect(-3, -34, 6, 34);
      c.beginPath(); c.ellipse(0, -1, 17, 4.4, 0, 0, A_TAU); c.fill(); c.stroke();
      // cloth drape
      c.save(); c.beginPath(); c.moveTo(-46, -36); c.lineTo(46, -36); c.lineTo(46, -28); c.ellipse(0, -28, 46, 11, 0, 0, A_PI); c.lineTo(-46, -36); c.closePath(); c.clip();
      for (let i = 0; i < 10; i++) for (let r = 0; r < 4; r++) { c.fillStyle = (i + r) % 2 ? '#f4f0e8' : '#c82828'; c.fillRect(-46 + i * 9.2, -40 + r * 7, 9.2, 7); }
      c.restore();
      c.beginPath(); c.moveTo(-46, -36); c.lineTo(-46, -28); c.ellipse(0, -28, 46, 11, 0, A_PI, 0, true); c.lineTo(46, -36); c.stroke();
      c.save(); c.beginPath(); c.ellipse(0, -36, 46, 10.5, 0, 0, A_TAU); c.clip();
      for (let i = 0; i < 10; i++) for (let r = 0; r < 3; r++) { c.fillStyle = (i + r) % 2 ? '#f4f0e8' : '#c82828'; c.fillRect(-46 + i * 9.2, -48 + r * 7.5, 9.2, 7.5); }
      c.restore();
      a_outline(c, 1.8); c.beginPath(); c.ellipse(0, -36, 46, 10.5, 0, 0, A_TAU); c.stroke();
      // plate + food
      c.fillStyle = '#f8f8f8'; c.beginPath(); c.ellipse(0, -37, 17, 5.2, 0, 0, A_TAU); c.fill(); c.lineWidth = 1.4; c.stroke();
      c.fillStyle = '#dcdcdc'; c.beginPath(); c.ellipse(0, -37, 11, 3.2, 0, 0, A_TAU); c.fill();
      if (p.food && FOOD[p.food]) {
        a_food(c, p.food, 0, -39, 0.85, true);
        if (hot) { c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 1.6; for (let i = -1; i <= 1; i++) { c.beginPath(); const ph = T * 0.06 + i * 2; c.moveTo(i * 6, -46); c.quadraticCurveTo(i * 6 + Math.sin(ph) * 3, -52, i * 6 - Math.sin(ph) * 3, -58); c.stroke(); } }
      }
      if (p.umbrella) {
        c.strokeStyle = '#d8d8d8'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, -38); c.lineTo(0, -124); c.stroke();
        c.save(); c.beginPath(); c.moveTo(-58, -108); c.quadraticCurveTo(-30, -142, 0, -146); c.quadraticCurveTo(30, -142, 58, -108);
        for (let i = 0; i < 5; i++) c.quadraticCurveTo(58 - i * 23.2 - 5.8, -100, 58 - (i + 1) * 23.2, -108);
        c.closePath(); c.clip();
        for (let i = 0; i < 10; i++) { c.fillStyle = i % 2 ? '#f4f0e8' : '#c82828'; c.beginPath(); c.moveTo(0, -148); c.lineTo(-60 + i * 12, -96); c.lineTo(-60 + (i + 1) * 12, -96); c.closePath(); c.fill(); }
        c.restore();
        a_outline(c, 1.8); c.beginPath(); c.moveTo(-58, -108); c.quadraticCurveTo(-30, -142, 0, -146); c.quadraticCurveTo(30, -142, 58, -108);
        for (let i = 0; i < 5; i++) c.quadraticCurveTo(58 - i * 23.2 - 5.8, -100, 58 - (i + 1) * 23.2, -108);
        c.closePath(); c.stroke();
        c.fillStyle = '#d8d8d8'; c.fillRect(-2, -152, 4, 7);
      }
      break;
    }
    case 'can': {
      c.fillStyle = '#7d868c'; a_outline(c, 1.8);
      c.beginPath(); c.moveTo(-14, -34); c.lineTo(14, -34); c.lineTo(12, 0); c.lineTo(-12, 0); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = 'rgba(0,0,0,0.3)'; c.lineWidth = 1.2; c.beginPath(); for (let i = -8; i <= 8; i += 4) { c.moveTo(i, -32); c.lineTo(i * 0.85, -2); } c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.3)'; c.fillRect(-11, -33, 4, 30);
      c.fillStyle = '#5a6268'; a_outline(c, 1.8); rrect(c, -16, -40, 32, 8, 3); c.fill(); c.stroke();
      c.fillStyle = '#e8e4d8'; c.beginPath(); c.moveTo(-5, -40); c.lineTo(2, -46); c.lineTo(6, -41); c.closePath(); c.fill();
      if (dmg > 0.3) { c.fillStyle = 'rgba(0,0,0,0.3)'; ellipse(c, 6, -18, 5, 7); c.fill(); }
      if (dmg > 0.6) { c.fillStyle = 'rgba(0,0,0,0.3)'; ellipse(c, -6, -10, 4, 5); c.fill(); }
      break;
    }
    case 'box': {
      c.fillStyle = '#2a5ab0'; a_outline(c, 1.8);
      c.fillRect(-12, -38, 24, 32); c.strokeRect(-12, -38, 24, 32);
      c.fillStyle = '#1c4a96'; c.fillRect(-12, -42, 24, 6); c.strokeRect(-12, -42, 24, 6);
      c.fillStyle = '#d8e8f0'; c.fillRect(-8, -33, 16, 14); c.strokeRect(-8, -33, 16, 14);
      c.fillStyle = '#e8e4d8'; c.fillRect(-6, -31, 12, 10); c.fillStyle = '#444'; c.fillRect(-5, -29, 10, 2); c.fillRect(-5, -25, 6, 2);
      c.fillStyle = '#c8c8c8'; c.fillRect(-4, -17, 8, 3);
      c.fillStyle = '#2a2a30'; c.fillRect(-10, -6, 3, 6); c.fillRect(7, -6, 3, 6);
      if (dmg > 0.4) { c.strokeStyle = '#d8e8f0'; c.lineWidth = 1; c.beginPath(); c.moveTo(-6, -33); c.lineTo(0, -26); c.lineTo(4, -19); c.stroke(); }
      break;
    }
    case 'booth': {
      c.fillStyle = '#4a0e12'; c.fillRect(-18, -112, 36, 112);
      c.fillStyle = 'rgba(160,210,230,0.5)';
      for (let i = 0; i < 3; i++) for (let r = 0; r < 3; r++) c.fillRect(-14 + i * 10.4, -96 + r * 28, 9, 24);
      c.fillStyle = '#2a2a36'; c.fillRect(-8, -60, 12, 18); c.fillStyle = '#111'; c.fillRect(-9, -68, 5, 10);
      c.strokeStyle = '#b02020'; c.lineWidth = 3.4; c.strokeRect(-17, -111, 34, 110);
      c.beginPath(); c.moveTo(-6, -111); c.lineTo(-6, -1); c.moveTo(6, -111); c.lineTo(6, -1); c.moveTo(-17, -83); c.lineTo(17, -83); c.moveTo(-17, -55); c.lineTo(17, -55); c.stroke();
      c.fillStyle = '#b02020'; a_outline(c, 1.8); c.fillRect(-21, -122, 42, 12); c.strokeRect(-21, -122, 42, 12);
      c.fillStyle = '#f4f0e0'; c.fillRect(-14, -119, 28, 6); c.fillStyle = '#b02020'; c.font = 'bold 6px ' + BF; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('PHONE', 0, -116);
      c.fillStyle = '#7a1414'; c.fillRect(-20, -4, 40, 4);
      if (dmg > 0.3) { c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 1; c.beginPath(); c.moveTo(-12, -90); c.lineTo(-4, -74); c.lineTo(-9, -66); c.moveTo(8, -50); c.lineTo(2, -38); c.stroke(); }
      break;
    }
    case 'hydrant': {
      c.fillStyle = '#c22a22'; a_outline(c, 1.8);
      c.fillRect(-9, -28, 18, 28); c.strokeRect(-9, -28, 18, 28);
      c.fillRect(-12, -6, 24, 6); c.strokeRect(-12, -6, 24, 6);
      c.beginPath(); c.arc(0, -29, 9.5, A_PI, 0); c.closePath(); c.fill(); c.stroke();
      c.fillRect(-14, -22, 6, 8); c.fillRect(8, -22, 6, 8); c.strokeRect(-14, -22, 6, 8); c.strokeRect(8, -22, 6, 8);
      c.fillStyle = '#e8c040'; c.fillRect(-3, -40, 6, 4); c.fillStyle = 'rgba(255,255,255,0.3)'; c.fillRect(-7, -26, 3, 20);
      if (p.spray > 0) {
        c.fillStyle = 'rgba(120,180,230,0.5)'; ellipse(c, 0, 1, 26, 6); c.fill();
        c.strokeStyle = 'rgba(200,235,255,0.7)'; c.lineWidth = 2.4;
        for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(0, -40); c.quadraticCurveTo(i * 14, -86 - Math.abs(i) * -4 + Math.sin(T * 0.4 + i) * 4, i * 24, -14 + Math.abs(i) * 6); c.stroke(); }
      }
      break;
    }
    case 'crate': {
      c.fillStyle = '#b0824a'; a_outline(c, 2);
      c.fillRect(-23, -46, 46, 46); c.strokeRect(-23, -46, 46, 46);
      c.strokeStyle = '#6a4a28'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(-23, -31); c.lineTo(23, -31); c.moveTo(-23, -15); c.lineTo(23, -15); c.moveTo(-21, -44); c.lineTo(21, -2); c.moveTo(21, -44); c.lineTo(-21, -2); c.stroke();
      c.fillStyle = '#3a2a18'; for (const q of [[-19, -42], [17, -42], [-19, -6], [17, -6]]) c.fillRect(q[0], q[1], 3, 3);
      c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(-23, -46, 46, 4);
      if (dmg > 0.3) { c.strokeStyle = '#2a1c10'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-8, -46); c.lineTo(-3, -32); c.lineTo(-10, -22); c.moveTo(12, -30); c.lineTo(6, -14); c.stroke(); }
      break;
    }
    case 'barrel': {
      const blue = (Math.abs((p.x | 0) * 7) % 2) === 0, col = blue ? '#2a5a8a' : '#a03020';
      c.fillStyle = col; a_outline(c, 2);
      c.beginPath(); c.moveTo(-17, -6); c.lineTo(-18, -38); c.quadraticCurveTo(0, -44, 18, -38); c.lineTo(17, -6); c.quadraticCurveTo(0, 2, -17, -6); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(-13, -38, 5, 30);
      c.strokeStyle = 'rgba(0,0,0,0.4)'; c.lineWidth = 2; c.beginPath(); for (const yy of [-30, -22, -14]) { c.moveTo(-17.5, yy); c.quadraticCurveTo(0, yy + 4, 17.5, yy); } c.stroke();
      c.fillStyle = shade(col, -0.25); c.beginPath(); c.ellipse(0, -40, 18, 5, 0, 0, A_TAU); c.fill(); a_outline(c, 1.8); c.stroke();
      c.fillStyle = '#222'; c.beginPath(); c.arc(7, -40, 2, 0, A_TAU); c.fill();
      if (dmg > 0.3) { c.fillStyle = 'rgba(0,0,0,0.3)'; ellipse(c, 6, -22, 5, 6); c.fill(); }
      break;
    }
    case 'manhole': {
      c.fillStyle = '#2a2a30'; c.beginPath(); c.ellipse(0, 0, 24, 7.2, 0, 0, A_TAU); c.fill();
      c.strokeStyle = '#55555e'; c.lineWidth = 2; c.stroke();
      c.strokeStyle = 'rgba(120,120,130,0.55)'; c.lineWidth = 1; c.beginPath(); c.ellipse(0, 0, 17, 5, 0, 0, A_TAU); c.stroke();
      c.beginPath(); for (let i = -14; i <= 14; i += 5) { c.moveTo(i, -4.2); c.lineTo(i, 4.2); } c.stroke();
      break;
    }
    case 'puddle': {
      const g = c.createLinearGradient(-44, 0, 44, 0);
      g.addColorStop(0, 'rgba(60,70,120,0.55)'); g.addColorStop(0.5, 'rgba(120,130,190,0.6)'); g.addColorStop(1, 'rgba(60,70,120,0.55)');
      c.fillStyle = g; c.beginPath(); c.ellipse(0, 0, 44, 10, 0, 0, A_TAU); c.fill();
      c.fillStyle = 'rgba(255,230,170,0.22)'; ellipse(c, 6, -1, 14, 3); c.fill();
      const rt = (T * 0.03) % 1; c.strokeStyle = 'rgba(210,220,255,' + (0.4 * (1 - rt)) + ')'; c.lineWidth = 1; c.beginPath(); c.ellipse(-8, 1, 4 + rt * 14, 1.2 + rt * 3.5, 0, 0, A_TAU); c.stroke();
      break;
    }
    case 'leo': {
      const wig = Math.sin(T * 0.18) * 1.6;
      a_chair(c, wig * 0.3, 0, 1);
      drawFighter(c, { look: LEO_LOOK, scale: 0.8, facing: -1, state: 'tied', anim: T * 0.7, st: 0, casual: true, gag: true, scared: true }, wig * 0.3, 0);
      a_outline(c, 3.2); c.strokeStyle = '#b89860';
      c.beginPath(); c.moveTo(-9, -48); c.lineTo(9, -37); c.moveTo(-9, -39); c.lineTo(9, -48); c.moveTo(-10, -20); c.lineTo(12, -20); c.stroke();
      c.strokeStyle = '#d8b878'; c.lineWidth = 2; c.stroke();
      break;
    }
    default: break;
  }
  c.restore();
}

// =====================================================================
// CHARACTERS
// =====================================================================
// ---------------- colour helpers (character art) ----------------
const a_shM = Object.create(null), a_setM = Object.create(null);
function a_rgb(col) {
  if (typeof col !== 'string') return null;
  let m = /^#([0-9a-f]{6})$/i.exec(col);
  if (m) { const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(col);
  if (m) return [parseInt(m[1] + m[1], 16), parseInt(m[2] + m[2], 16), parseInt(m[3] + m[3], 16)];
  m = /^rgba?\(\s*(\d+)\D+(\d+)\D+(\d+)/.exec(col);
  if (m) return [+m[1], +m[2], +m[3]];
  return null;
}
function a_sh(col, f) {
  const key = col + '|' + f; let v = a_shM[key]; if (v) return v;
  const q = a_rgb(col); if (!q) return (a_shM[key] = col);
  let r = q[0], g = q[1], b = q[2];
  if (f < 0) { r *= 1 + f; g *= 1 + f; b *= 1 + f; } else { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; }
  return (a_shM[key] = 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')');
}
function a_rgba(col, al) { const q = a_rgb(col) || [0, 0, 0]; return 'rgba(' + q[0] + ',' + q[1] + ',' + q[2] + ',' + al + ')'; }
function a_lum(col) { const q = a_rgb(col); return q ? (0.3 * q[0] + 0.59 * q[1] + 0.11 * q[2]) / 255 : 0.5; }
// colour set: b base, s shadow, d deep shadow, h highlight, l light, bb/bs = back-limb base / shadow
function a_setC(col) {
  let s = a_setM[col]; if (s) return s;
  s = a_setM[col] = { b: col, s: a_sh(col, -0.3), d: a_sh(col, -0.55), h: a_sh(col, 0.4), l: a_sh(col, 0.14), m: a_sh(col, 0.24), bb: a_sh(col, -0.3), bs: a_sh(col, -0.5) };
  return s;
}
const A_L1 = 26, A_L2 = 25, A_A1 = 16.5, A_A2 = 16, A_TL = 29, A_ANK = 4;
const A_W0 = { bat: 0.35, knife: -1.0, sword: -0.35, gun: -1.0 };
const A_WLEN = { bat: 50, knife: 35, sword: 78, gun: 20 };
const A_KEYS = ['lean', 'fT', 'fK', 'bT', 'bK', 'fA', 'fE', 'bA', 'bE', 'hd', 'ox', 'wr'];
function a_P(o) { return Object.assign({ lean: 0, fT: 0, fK: 0, bT: 0, bK: 0, fA: 0, fE: 0, bA: 0, bE: 0, hd: 0, ox: 0, wr: null }, o); }
function a_mix(a, b, t) { const r = {}; for (const k of A_KEYS) r[k] = a[k] + (b[k] - a[k]) * t; return r; }
function a_res(p, wk) { const r = Object.assign({}, p); if (r.wr == null) r.wr = A_W0[wk] || 0; return r; }

const A_G = a_P({ lean: 0.12, fT: 0.35, fK: 0.28, bT: -0.4, bK: 0.22, fA: 0.55, fE: 1.9, bA: 0.35, bE: 2.1 });
const A_C = a_P({ lean: 0.0, fT: 0.07, fK: 0.04, bT: -0.07, bK: 0.04, fA: 0.08, fE: 0.22, bA: -0.05, bE: 0.15 });
const A_DOWN = a_P({ lean: 0, fT: 0.15, fK: 0.25, bT: -0.2, bK: 0.1, fA: 0.55, fE: 0.15, bA: -0.25, bE: 0.2, hd: -0.05 });
const AP = {
  jab: { A: a_P({ lean: 0.02, fT: 0.3, fK: 0.3, bT: -0.42, bK: 0.25, fA: 0.15, fE: 2.5, bA: 0.35, bE: 2.1, ox: -3 }), B: a_P({ lean: 0.26, fT: 0.6, fK: 0.15, bT: -0.55, bK: 0.1, fA: 1.58, fE: 0.04, bA: 0.3, bE: 2.2, ox: 10 }) },
  cross: { bF: true, A: a_P({ lean: -0.06, fT: 0.35, fK: 0.3, bT: -0.4, bK: 0.3, fA: 0.5, fE: 2.0, bA: -0.35, bE: 2.6, ox: -4 }), B: a_P({ lean: 0.32, fT: 0.55, fK: 0.3, bT: -0.6, bK: 0.1, fA: 0.4, fE: 2.2, bA: 1.55, bE: 0.05, ox: 14 }) },
  upper: { bF: true, A: a_P({ lean: 0.25, fT: 0.7, fK: 1.0, bT: -0.45, bK: 0.95, fA: 0.5, fE: 2.0, bA: -0.15, bE: 0.6, ox: -2 }), B: a_P({ lean: -0.08, fT: 0.4, fK: 0.1, bT: -0.35, bK: 0.1, fA: 0.4, fE: 2.1, bA: 1.15, bE: 1.75, ox: 8, hd: -0.12 }) },
  kick: { A: a_P({ lean: -0.08, fT: 1.0, fK: 1.9, bT: -0.12, bK: 0.1, fA: 0.45, fE: 1.9, bA: 0.3, bE: 2.0, ox: -2 }), B: a_P({ lean: -0.22, fT: 1.5, fK: 0.08, bT: -0.1, bK: 0.06, fA: 0.1, fE: 1.4, bA: -0.55, bE: 0.6, ox: 5 }) },
  jkick: { air: true, A: a_P({ lean: -0.1, fT: 0.9, fK: 1.4, bT: 0.2, bK: 1.5, fA: 1.4, fE: 0.9, bA: 1.0, bE: 1.0 }), B: a_P({ lean: -0.3, fT: 1.35, fK: 0.05, bT: 0.3, bK: 1.7, fA: 0.2, fE: 0.6, bA: -0.7, bE: 0.5, ox: 4 }) },
  swing: { sw: true, A: a_P({ lean: -0.14, fT: 0.3, fK: 0.3, bT: -0.4, bK: 0.25, fA: 2.5, fE: 0.55, bA: 1.2, bE: 0.9, wr: 0.85, ox: -4 }), B: a_P({ lean: 0.34, fT: 0.65, fK: 0.2, bT: -0.6, bK: 0.1, fA: 1.55, fE: 0.2, bA: 1.0, bE: 0.8, wr: -0.45, ox: 12 }) },
  slash: { sw: true, A: a_P({ lean: -0.12, fT: 0.3, fK: 0.3, bT: -0.42, bK: 0.25, fA: 2.2, fE: 0.7, bA: 1.0, bE: 1.0, wr: 0.8, ox: -4 }), B: a_P({ lean: 0.32, fT: 0.65, fK: 0.2, bT: -0.6, bK: 0.1, fA: 1.2, fE: 0.5, bA: 0.8, bE: 1.0, wr: -0.7, ox: 12 }) },
  stab: { stab: true, A: a_P({ lean: 0.04, fT: 0.3, fK: 0.3, bT: -0.42, bK: 0.25, fA: 0.1, fE: 2.6, bA: 0.35, bE: 2.1, wr: -1.1, ox: -3 }), B: a_P({ lean: 0.26, fT: 0.6, fK: 0.15, bT: -0.55, bK: 0.1, fA: 1.5, fE: 0.1, bA: 0.3, bE: 2.2, wr: 0, ox: 12 }) },
  aim: { ru: 2.2, A: a_P({ lean: 0.08, fT: 0.3, fK: 0.2, bT: -0.35, bK: 0.2, fA: 1.55, fE: 0.02, bA: 1.25, bE: 0.5, wr: 0 }), B: a_P({ lean: -0.04, fT: 0.3, fK: 0.2, bT: -0.35, bK: 0.2, fA: 1.7, fE: 0.12, bA: 1.3, bE: 0.5, wr: 0, ox: -3 }) },
  flame: { A: a_P({ lean: -0.1, fT: 0.35, fK: 0.3, bT: -0.45, bK: 0.3, fA: -0.2, fE: 2.4, bA: 1.0, bE: 1.8, ox: -4 }), B: a_P({ lean: 0.3, fT: 0.7, fK: 0.2, bT: -0.65, bK: 0.1, fA: 1.55, fE: 0.05, bA: 1.0, bE: 1.8, ox: 18 }) },
  slide: { slide: true, A: a_P({ lean: -0.55, fT: 0.8, fK: 0.3, bT: -0.3, bK: 1.2, fA: 1.2, fE: 0.4, bA: -0.3, bE: 0.2, hd: 0.5 }), B: a_P({ lean: -1.15, fT: 1.12, fK: 0.04, bT: -0.35, bK: 1.9, fA: 1.4, fE: 0.2, bA: -0.4, bE: 0.0, hd: 0.85, ox: -4 }) },
  knee: { A: a_P({ lean: 0.18, fT: 0.4, fK: 0.3, bT: -0.4, bK: 0.3, fA: 1.4, fE: 0.5, bA: 1.2, bE: 0.6, ox: 6 }), B: a_P({ lean: 0.22, fT: 1.45, fK: 1.8, bT: -0.35, bK: 0.2, fA: 1.3, fE: 0.5, bA: 1.2, bE: 0.6, ox: 8 }) }
};
let a_defLookV = null;
function a_defLook() { return a_defLookV || (a_defLookV = lookOf({})); }
function a_cols(look) {
  let c = look._c; if (c && c.v === 2) return c;
  const sk = look.skin || '#e0a878', pants = look.pants || '#2d4f8a', jk = look.jacket || null, sh = look.shirt || '#ffffff', shoe = look.shoes || '#222222', hair = look.hair || '#1a1410';
  const jq = a_rgb(jk || '#000000') || [0, 0, 0], pq = a_rgb(pants) || [0, 0, 0], sq = a_rgb(shoe) || [0, 0, 0];
  const sat = Math.max(sq[0], sq[1], sq[2]) - Math.min(sq[0], sq[1], sq[2]);
  const hq = a_rgb(hair) || [0, 0, 0];
  c = {
    v: 2,
    skin: a_setC(sk), pants: a_setC(pants), shoe: a_setC(shoe), shirt: a_setC(sh), jacket: jk ? a_setC(jk) : null, hair: a_setC(hair),
    base: a_setC(jk || sh),
    hairA: 'rgba(' + hq[0] + ',' + hq[1] + ',' + hq[2] + ',0.42)',
    brow: a_lum(hair) > 0.55 ? '#7c7c84' : a_sh(hair, -0.35),
    leather: !!jk && jq[0] > jq[1] * 1.25 && jq[1] > jq[2] * 1.15 && jq[0] < 125 && jq[0] > 60,
    denim: pq[2] > pq[0] * 1.2 && pq[2] >= pq[1] && pq[2] > 60,
    shoeKind: (a_lum(shoe) > 0.55 || sat > 110) ? 'sneaker' : (look.tie || look.stripes || look.coat) ? 'dress' : 'boot',
    tieC: look.tie ? a_setC(look.tie) : null
  };
  try { look._c = c; } catch (e) { /* frozen */ }
  return c;
}

function a_walkPose(an, cas, rate, amp) {
  const ph = an * rate, s1 = Math.sin(ph), cs = Math.cos(ph);
  const k1 = Math.max(0, cs) * 0.95 + 0.07, k2 = Math.max(0, -cs) * 0.95 + 0.07;
  if (cas) return a_P({ lean: 0.04, fT: s1 * amp, fK: k1, bT: -s1 * amp, bK: k2, fA: -s1 * 0.6, fE: 0.3 + k2 * 0.3, bA: s1 * 0.6, bE: 0.3 + k1 * 0.3 });
  return a_P({ lean: 0.14, fT: s1 * amp + 0.05, fK: k1, bT: -s1 * amp - 0.05, bK: k2, fA: 0.5 - s1 * 0.22, fE: 1.9, bA: 0.35 + s1 * 0.22, bE: 2.1 });
}
function a_jumpPose(f) {
  const vz = f.vz || 0;
  if (vz > 1) return a_P({ lean: 0.06, fT: 0.95, fK: 1.6, bT: -0.15, bK: 1.4, fA: 1.9, fE: 0.9, bA: 1.3, bE: 1.1 });
  if (vz < -1) return a_P({ lean: 0.02, fT: 0.45, fK: 0.3, bT: -0.35, bK: 0.35, fA: 1.4, fE: 0.7, bA: 0.9, bE: 0.9 });
  return a_P({ lean: 0.04, fT: 0.7, fK: 1.2, bT: -0.25, bK: 1.1, fA: 1.6, fE: 0.8, bA: 1.1, bE: 1.0 });
}

// Builds the target pose for this tick and fills the render options object `o`.
function a_target(f, look, o) {
  const state = f.state || 'idle', st = f.st || 0, an = f.anim || 0, cas = !!f.casual, wk = f.weapon || null;
  const guard = cas ? A_C : A_G;
  let p;
  switch (state) {
    case 'walk': p = a_walkPose(an, cas, 0.17, cas ? 0.55 : (f.boss ? 0.5 : 0.65)); break;
    case 'idle': {
      p = Object.assign({}, guard); const br = Math.sin(an * 0.07);
      p.lean += br * 0.02; p.fA += br * 0.03; p.bA += br * 0.03; p.fE += br * 0.05;
      if (cas && f.state === 'idle' && f.talk) o.mouth = Math.abs(Math.sin(an * 0.4)) * 0.8;
      break;
    }
    case 'jump': p = a_jumpPose(f); o.air = true; break;
    case 'hurt': {
      const sh = Math.sin(an * 1.6);
      p = a_P({ lean: -0.3, fT: 0.2, fK: 0.15, bT: -0.45, bK: 0.2, fA: 0.9 + sh * 0.1, fE: 0.4, bA: 0.2, bE: 0.5, hd: -0.35, ox: -5 + sh * 1.5 });
      o.eyes = 'squint'; o.mouth = 0.6; o.pain = 1; break;
    }
    case 'fall': {
      const fl = Math.sin(an * 0.5) * 0.3;
      p = a_P({ lean: -0.2, fT: 0.9 + fl, fK: 0.6, bT: -0.1 - fl, bK: 0.8, fA: 2.3 + fl, fE: 0.4, bA: 1.9 - fl, bE: 0.5, hd: -0.4 });
      o.ang = 0.25 + 1.2 * a_c01(st / 22); o.eyes = 'squint'; o.mouth = 0.8; o.pain = 1; break;
    }
    case 'down': p = Object.assign({}, A_DOWN); o.ang = A_PI / 2 - 0.05; o.eyes = f.dead ? 'x' : 'closed'; break;
    case 'getup': {
      const u = a_c01(st / 20);
      p = a_mix(A_DOWN, A_G, a_ease(u)); o.ang = (1 - a_ease(u)) * (A_PI / 2 - 0.05); o.eyes = 'squint'; break;
    }
    case 'block': p = a_P({ lean: 0.1, fT: 0.4, fK: 0.5, bT: -0.45, bK: 0.4, fA: 0.7, fE: 2.35, bA: 0.55, bE: 2.45, hd: 0.15 }); break;
    case 'grab': {
      if (f.kneeT > 0) { p = Object.assign({}, AP.knee.B); o.mouth = 0.5; }
      else { p = a_P({ lean: 0.18, fT: 0.4, fK: 0.3, bT: -0.4, bK: 0.3, fA: 1.4, fE: 0.5, bA: 1.2, bE: 0.6, ox: 6 }); o.open = true; }
      break;
    }
    case 'grabbed': {
      const w = Math.sin(an * 0.7);
      p = a_P({ lean: 0.4 + w * 0.06, fT: 0.15, fK: 0.5, bT: -0.2, bK: 0.6, fA: 0.25 + w * 0.2, fE: 0.5, bA: 0.1 - w * 0.2, bE: 0.6, hd: 0.35, ox: -3 });
      o.eyes = 'squint'; o.mouth = 0.5; o.pain = 1; o.open = true; break;
    }
    case 'eat': {
      const e = Math.sin(an * 0.55);
      p = a_P({ lean: 0.12, fT: 0.2, fK: 0.1, bT: -0.25, bK: 0.1, fA: 0.5, fE: 2.5 + e * 0.25, bA: 0.1, bE: 0.4, hd: 0.1 });
      o.mouth = Math.max(0, e) * 0.6; o.smile = 1; break;
    }
    case 'revive': {
      const pump = Math.sin(an * 0.45);
      p = a_P({ lean: 0.45 + pump * 0.1, fT: 0.9, fK: 1.4, bT: -0.5, bK: 1.8, fA: 1.35 + pump * 0.15, fE: 0.1, bA: 1.25 + pump * 0.15, bE: 0.1, hd: 0.25 }); break;
    }
    case 'roar': {
      const sh = Math.sin(an * 1.8);
      p = a_P({ lean: -0.22, fT: 0.4, fK: 0.2, bT: -0.45, bK: 0.2, fA: 2.2 + sh * 0.1, fE: 0.5, bA: 1.9 - sh * 0.1, bE: 0.6, hd: -0.3, ox: sh * 1.5 });
      o.mouth = 1; o.brow = 1; o.open = true; break;
    }
    case 'charge': {
      if (st < 36) {
        const sh = Math.sin(an * 2);
        p = a_P({ lean: 0.35, fT: 0.7, fK: 1.1, bT: -0.5, bK: 1.0, fA: -0.7, fE: 0.8, bA: -0.5, bE: 0.9, hd: 0.1, ox: sh * 2 }); o.mouth = 0.5; o.open = true;
      } else {
        const ph = an * 0.42, s1 = Math.sin(ph), cs = Math.cos(ph);
        p = a_P({ lean: 0.5, fT: s1 * 1.0 + 0.1, fK: Math.max(0, cs) * 1.3 + 0.2, bT: -s1 * 1.0 - 0.1, bK: Math.max(0, -cs) * 1.3 + 0.2, fA: 1.35 + s1 * 0.15, fE: 0.3, bA: 1.0 - s1 * 0.15, bE: 0.4, hd: 0.1 }); o.mouth = 0.6; o.open = true;
      }
      break;
    }
    case 'taunt': {
      p = a_P({ lean: -0.08, fT: 0.3, fK: 0.2, bT: -0.35, bK: 0.2, fA: 1.1 + Math.sin(an * 0.25) * 0.1, fE: 2.4, bA: 0.9, bE: 2.3, hd: -0.05 });
      o.ty = Math.abs(Math.sin(an * 0.2)) * 1.5; o.smile = 1; o.mouth = 0.3; o.open = true; break;
    }
    case 'win': {
      const hop = Math.abs(Math.sin(an * 0.14));
      p = a_P({ lean: -0.05, fT: 0.4, fK: 0.7, bT: -0.2, bK: 0.9, fA: 2.9 + Math.sin(an * 0.3) * 0.2, fE: 0.3, bA: 2.7 + Math.cos(an * 0.3) * 0.2, bE: 0.3, hd: -0.1 });
      o.air = true; o.ty = hop * 7; o.smile = 1; o.mouth = 0.6; break;
    }
    case 'sit': {
      p = a_P({ lean: 0, fT: 1.5, fK: 1.5, bT: 1.45, bK: 1.5, fA: 0.5, fE: 1.0, bA: 0.3, bE: 1.2 }); p.lean += Math.sin(an * 0.06) * 0.015;
      if (f.talk) o.mouth = Math.abs(Math.sin(an * 0.4)) * 0.8; break;
    }
    case 'tied': {
      const wg = Math.sin(an * 0.18);
      p = a_P({ lean: 0.12 + wg * 0.03, fT: 1.5, fK: 1.5, bT: 1.4, bK: 1.5, fA: -0.55, fE: 0.1, bA: -0.6, bE: 0.1, hd: 0.4 + wg * 0.06 }); o.brow = -1; break;
    }
    case 'hug': p = a_P({ lean: 0.12, fT: 0.25, fK: 0.2, bT: -0.25, bK: 0.2, fA: 1.65, fE: 0.6, bA: 1.4, bE: 0.7, hd: 0.2, ox: 4 }); o.smile = 1; o.eyes = 'closed'; o.open = true; break;
    case 'attack': {
      const a = f.atk;
      if (!a) { p = Object.assign({}, A_G); break; }
      const K = AP[a.pose] || AP.jab, wind = Math.max(0, a.wind || 0), act = Math.max(1, a.act || 1), rec = Math.max(1, a.rec || 1), t = a.t || 0;
      const G = a_res(A_G, wk), KA = a_res(K.A, wk), KB = a_res(K.B, wk);
      if (t < wind) p = a_mix(G, KA, a_ease(a_c01((t / Math.max(1, wind)) * (K.ru || 1))));
      else if (t < wind + act) p = a_mix(KA, KB, a_c01((t - wind) / Math.max(1, act * 0.4)));
      else {
        const u = a_c01((t - wind - act) / rec), e = a_ease(u), ov = u < 0.35 ? Math.sin(u / 0.35 * A_PI) * 0.1 : 0;
        p = a_mix(KB, G, e);
        if (ov) for (const k of A_KEYS) p[k] += (KB[k] - KA[k]) * ov * (1 - e);   // follow-through
      }
      if (K.slide) o.slide = t < wind ? a_ease(a_c01(t / Math.max(1, wind))) : t < wind + act ? 1 : 1 - a_ease(a_c01((t - wind - act) / rec));
      if (K.air) o.air = true;
      if (K.bF) o.bF = true;
      if ((f.z || 0) > 2 && !K.air) { p = a_mix(a_res(a_jumpPose(f), wk), p, 0.65); o.air = true; }
      const inAct = t >= wind && t < wind + act;
      if (inAct) o.mouth = 0.7;
      if (wk && K.sw && t >= wind && t < wind + act + 4) o.sw = { a0: KA.fA + KA.fE + KA.wr, v: 1 - Math.max(0, t - wind - act) / 5 };
      if (wk && K.stab && t >= wind && t < wind + act + 3) o.stab = 1 - Math.max(0, t - wind - act) / 4;
      if (a.shoot && t >= wind && t < wind + 4) o.shot = 1 - (t - wind) / 4;
      if (a.pose === 'flame') o.flame = t < wind ? (t / Math.max(1, wind)) * 0.8 : t < wind + act ? 1 : 1 - a_c01((t - wind - act) / rec);
      return p;
    }
    default: p = Object.assign({}, guard);
  }
  return a_res(p, wk);
}

// ---------------- drawFighter ----------------
function a_isKid(look) { return !!look && (look.kid === true || (typeof LEO_LOOK !== 'undefined' && look === LEO_LOOK)); }
function drawFighter(c, f, sx, sy) {
  if (!f || f.state === 'out') return;
  const look = f.look || a_defLook(), sc = f.scale || 1, face = f.facing || 1, an = f.anim || 0, state = f.state || 'idle';
  const hostile = f.team === 'enemy' && !f.casual;
  const vx = +f.vx || 0;
  const o = {
    weapon: f.weapon || null, air: false, bF: false, ty: 0, ang: 0, mouth: 0, eyes: 'open', brow: f.boss ? 1 : hostile ? 1 : (f.team === 'hero' ? 0.35 : 0),
    smile: 0, flame: 0, sw: null, stab: 0, shot: 0, anim: an, gag: !!f.gag, scared: !!f.scared,
    pain: 0, open: false, lx: -face, lod: sc < 0.62, kid: a_isKid(look), boss: !!f.boss, dl: 0,
    mv: Math.max(-3, Math.min(3, vx * face * 0.9)) || (state === 'walk' ? 1 : 0), sway: Math.sin(an * 0.18) * 2.2
  };
  const T = a_target(f, look, o);
  if ((((an | 0) + ((f.id | 0) * 37)) % 170) < 6 && o.eyes === 'open') o.eyes = 'closed';
  let cur = f._ap;
  if (!cur) { cur = {}; for (const k of A_KEYS) cur[k] = T[k]; try { f._ap = cur; } catch (e) { /* frozen object */ } }
  else {
    const k = state === 'attack' ? 0.6 : state === 'hurt' ? 0.55 : 0.32;
    for (const key of A_KEYS) cur[key] += (T[key] - cur[key]) * k;
  }
  // landing squash: remember the previous height above ground
  let sq = 0;
  try {
    const z = +f.z || 0, pz = f._pz;
    if (pz !== undefined && pz > 3 && z <= 1 && state !== 'fall' && state !== 'down') f._lt = 9;
    f._pz = z;
    if (f._lt > 0) { sq = f._lt / 9; f._lt--; }
  } catch (e) { /* frozen object */ }
  o.dl = sq * 0.16;
  c.save();
  const superMove = state === 'attack' && f.atk && f.atk.name === 'flame'; // stays solid during the flame leap
  if (f.inv > 0 && f.team === 'hero' && !superMove && (((an / 3) | 0) & 1)) c.globalAlpha = 0.3;
  const flash = f.flash > 0 && 'filter' in c;
  if (flash) c.filter = 'brightness(2.4) saturate(0.4)';
  c.translate(sx, sy); c.scale(face * sc * (1 + 0.11 * sq), sc * (1 - 0.1 * sq));
  if (o.ang > 0.001) {
    const k2 = Math.min(1, o.ang / (A_PI / 2)), py = -48 * Math.max(0, 1 - o.ang / 1.5);
    c.translate(0, -11 * k2); c.translate(0, py); c.rotate(-o.ang); c.translate(0, -py);
  }
  a_body(c, look, cur, o);
  c.restore();
  if (flash) c.filter = 'none';
}

// ---- limbs: tapered, filled, cel-shaded tubes ----
function a_segPath(c, x0, y0, x1, y1, w0, w1, b1, b2) {
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len, h0 = w0 / 2, h1 = w1 / 2;
  const d1 = h0 + (h1 - h0) / 3 + b1, d2 = h0 + (h1 - h0) * 2 / 3 + b2;
  const ax = x0 + dx / 3, ay = y0 + dy / 3, bx = x0 + dx * 2 / 3, by = y0 + dy * 2 / 3;
  c.moveTo(x0 + nx * h0, y0 + ny * h0);
  c.bezierCurveTo(ax + nx * d1, ay + ny * d1, bx + nx * d2, by + ny * d2, x1 + nx * h1, y1 + ny * h1);
  c.lineTo(x1 - nx * h1, y1 - ny * h1);
  c.bezierCurveTo(bx - nx * d2, by - ny * d2, ax - nx * d1, ay - ny * d1, x0 - nx * h0, y0 - ny * h0);
  c.closePath();
}
// J: joints [{x,y,w}], cols: colour set per segment, bul: [b1,b2] per segment, light comes from local (lx,-1)
function a_limb(c, J, cols, back, lx, lod, bul, stripes, seam) {
  const n = J.length - 1;
  c.beginPath();
  for (let i = 0; i < n; i++) { const a = J[i], b = J[i + 1]; a_segPath(c, a.x, a.y, b.x, b.y, a.w, b.w, bul[i][0], bul[i][1]); }
  for (let i = 0; i <= n; i++) { c.moveTo(J[i].x + J[i].w / 2, J[i].y); c.arc(J[i].x, J[i].y, J[i].w / 2, 0, A_TAU); }
  c.fillStyle = OUT; c.strokeStyle = OUT; c.lineWidth = 4; c.lineJoin = 'round'; c.lineCap = 'round'; c.fill(); c.stroke();
  for (let i = 1; i < n; i++) {   // joint wedge
    const p = J[i - 1], q = J[i], r = J[i + 1];
    const ox = q.x - (p.x + r.x) / 2, oy = q.y - (p.y + r.y) / 2, l = Math.hypot(ox, oy) || 1;
    const S = cols[i - 1];
    c.fillStyle = back ? S.bb : ((ox * lx - oy) / l > -0.1 ? S.b : S.s);
    c.beginPath(); c.arc(q.x, q.y, q.w / 2, 0, A_TAU); c.fill();
  }
  for (const e of [0, n]) {   // end caps
    const S = cols[e === 0 ? 0 : n - 1], q = J[e];
    c.fillStyle = back ? S.bb : S.b; c.beginPath(); c.arc(q.x, q.y, q.w / 2, 0, A_TAU); c.fill();
  }
  for (let i = 0; i < n; i++) {
    const a = J[i], b = J[i + 1], S = cols[i], dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    const sg = (nx * lx - ny) >= 0 ? 1 : -1, bl = bul[i];
    c.fillStyle = back ? S.bs : S.s; c.beginPath(); a_segPath(c, a.x, a.y, b.x, b.y, a.w, b.w, bl[0], bl[1]); c.fill();
    c.fillStyle = back ? S.bb : S.b; c.beginPath();
    a_segPath(c, a.x + nx * sg * a.w * 0.17, a.y + ny * sg * a.w * 0.17, b.x + nx * sg * b.w * 0.17, b.y + ny * sg * b.w * 0.17, a.w * 0.66, b.w * 0.66, bl[0], bl[1]); c.fill();
    if (lod) continue;
    if (!back) {
      c.strokeStyle = S.m; c.lineWidth = 1; c.beginPath();
      c.moveTo(a.x + nx * sg * (a.w / 2 - 1.5) + dx * 0.08, a.y + ny * sg * (a.w / 2 - 1.5) + dy * 0.08); c.lineTo(b.x + nx * sg * (b.w / 2 - 1.5) - dx * 0.08, b.y + ny * sg * (b.w / 2 - 1.5) - dy * 0.08); c.stroke();
    }
    if (seam) {
      c.strokeStyle = seam; c.lineWidth = 0.8; c.beginPath();
      c.moveTo(a.x + nx * sg * (a.w / 2 - 2.8), a.y + ny * sg * (a.w / 2 - 2.8)); c.lineTo(b.x + nx * sg * (b.w / 2 - 2.6), b.y + ny * sg * (b.w / 2 - 2.6)); c.stroke();
    }
    if (stripes) {
      c.strokeStyle = 'rgba(255,255,255,0.2)'; c.lineWidth = 0.8; c.beginPath();
      for (const q of [-0.2, 0.2]) { c.moveTo(a.x + nx * a.w * q, a.y + ny * a.w * q); c.lineTo(b.x + nx * b.w * q, b.y + ny * b.w * q); }
      c.stroke();
    }
  }
}
function a_band(c, x0, y0, x1, y1, w, col, edge) {
  const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l * w / 2, ny = dx / l * w / 2;
  c.fillStyle = col; c.beginPath(); c.moveTo(x0 + nx, y0 + ny); c.lineTo(x1 + nx, y1 + ny); c.lineTo(x1 - nx, y1 - ny); c.lineTo(x0 - nx, y0 - ny); c.closePath(); c.fill();
  if (edge) { c.strokeStyle = edge; c.lineWidth = 0.9; c.beginPath(); c.moveTo(x0 + nx, y0 + ny); c.lineTo(x0 - nx, y0 - ny); c.moveTo(x1 + nx, y1 + ny); c.lineTo(x1 - nx, y1 - ny); c.stroke(); }
}

function a_shoe(c, x, y, rot, cc, w, back, lod) {
  const S = cc.shoe, kind = cc.shoeKind, k = Math.min(1.15, w), xe = 13.4 * k;
  c.save(); c.translate(x, y); c.rotate(rot);
  c.lineJoin = 'round'; c.lineCap = 'round';
  const col = back ? S.bb : S.b, shd = back ? S.bs : S.s;
  const upper = () => {
    c.beginPath(); c.moveTo(-4.8, -3.2); c.lineTo(2.2, -3.4); c.quadraticCurveTo(6.6, -2.8, 9.2, -0.4);
    c.quadraticCurveTo(xe + 0.6, 0.4, xe, 2.4); c.lineTo(-5.6, 2.4); c.quadraticCurveTo(-6.2, -0.8, -4.8, -3.2); c.closePath();
  };
  c.fillStyle = kind === 'sneaker' ? (back ? '#bcbcbc' : '#f4f4f0') : kind === 'boot' ? (back ? '#241a12' : '#4a3626') : (back ? '#0a0a0a' : '#1c1c1c');
  rrect(c, -6.2, 1.5, xe + 6.8, 3.2, 1.4); c.fill(); a_outline(c, 2); c.stroke();
  upper(); c.fillStyle = col; c.fill();
  c.save(); upper(); c.clip();
  c.fillStyle = shd; c.fillRect(-7, 0.4, xe + 8, 3);
  if (!lod) {
    if (kind === 'sneaker') {
      c.fillStyle = back ? '#c4c4c4' : '#fbfbf8'; c.beginPath(); c.moveTo(8.4, -1); c.quadraticCurveTo(xe + 0.5, 0, xe + 0.5, 2.6); c.lineTo(8.8, 2.6); c.closePath(); c.fill();
      c.strokeStyle = shd; c.lineWidth = 1.1; c.beginPath(); c.moveTo(-3.6, 0.2); c.lineTo(5, -1); c.stroke();
    } else if (kind === 'boot') {
      c.strokeStyle = shd; c.lineWidth = 0.9; c.beginPath(); c.moveTo(8.6, -1.2); c.lineTo(8.8, 2.6); c.stroke();
    } else if (!back) {
      c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 0.9; c.beginPath(); c.moveTo(1, -2.4); c.quadraticCurveTo(5, -2.2, 8, -0.6); c.stroke();
    }
    if (kind !== 'dress') {
      c.strokeStyle = kind === 'boot' ? '#b4a48c' : 'rgba(60,60,70,0.55)'; c.lineWidth = 0.9; c.beginPath();
      for (let i = 0; i < 3; i++) { const lx2 = 2.2 + i * 2.2, ly = -3.4 + i * 0.7; c.moveTo(lx2, ly); c.lineTo(lx2 + 0.9, ly + 2.4); }
      c.stroke();
    }
  }
  c.restore();
  upper(); a_outline(c, 2); c.stroke();
  if (kind === 'dress') { c.fillStyle = back ? '#050505' : '#0e0e0e'; c.fillRect(-5.6, 3.4, 4.4, 1.4); }
  c.restore();
}

// fist (knuckle lines) or open hand, drawn at the wrist; h.ang is the forearm direction
function a_hand(c, h, mode, back, glow, cc, bw, lx, lod) {
  const S = cc.skin, col = glow ? '#ff9a30' : (back ? S.bb : S.b), shd = glow ? '#d85a10' : (back ? S.bs : S.s), hi = glow ? '#ffe9a0' : S.h;
  const k = Math.min(1.25, bw);
  c.save(); c.translate(h.x - Math.sin(h.ang) * 1.5, h.y - Math.cos(h.ang) * 1.5); c.rotate(A_PI / 2 - h.ang);
  c.lineJoin = 'round'; c.lineCap = 'round';
  const dotY = -Math.cos(h.ang) * lx - Math.sin(h.ang);   // >0: the +y side of the hand faces the light
  if (mode === 'open') {
    for (let i = 0; i < 4; i++) { const yy = (i - 1.5) * 2.3 * k, a = (i - 1.5) * 0.28; c.strokeStyle = OUT; c.lineWidth = 3.7; c.beginPath(); c.moveTo(2.5, yy); c.lineTo(2.5 + Math.cos(a) * 7.2 * k, yy + Math.sin(a) * 7.2 * k); c.stroke(); }
    c.strokeStyle = OUT; c.lineWidth = 3.7; c.beginPath(); c.moveTo(0.5, -3.6 * k * (dotY > 0 ? -1 : 1)); c.lineTo(4.5, -6.8 * k * (dotY > 0 ? -1 : 1)); c.stroke();
    for (let i = 0; i < 4; i++) { const yy = (i - 1.5) * 2.3 * k, a = (i - 1.5) * 0.28; c.strokeStyle = col; c.lineWidth = 1.9; c.beginPath(); c.moveTo(2.5, yy); c.lineTo(2.5 + Math.cos(a) * 7.2 * k, yy + Math.sin(a) * 7.2 * k); c.stroke(); }
    c.strokeStyle = col; c.lineWidth = 1.9; c.beginPath(); c.moveTo(0.5, -3.6 * k * (dotY > 0 ? -1 : 1)); c.lineTo(4.5, -6.8 * k * (dotY > 0 ? -1 : 1)); c.stroke();
    rrect(c, -2.6, -4.2 * k, 7.4, 8.4 * k, 2.8); c.fillStyle = col; c.fill(); a_outline(c, 1.8); c.stroke();
    if (!lod) { c.fillStyle = shd; c.fillRect(-1.6, dotY > 0 ? -3.2 * k : 1.4 * k, 5.6, 1.8 * k); }
  } else {
    rrect(c, -1.8, -4.3 * k, 9.4, 8.6 * k, 3.4); c.fillStyle = col; c.fill();
    c.fillStyle = shd; rrect(c, -1.4, dotY > 0 ? -4 * k : 1 * k, 8.6, 3 * k, 1.6); c.fill();
    rrect(c, -1.8, -4.3 * k, 9.4, 8.6 * k, 3.4); a_outline(c, 1.9); c.stroke();
    if (!lod) {
      c.strokeStyle = glow ? '#b04a10' : 'rgba(0,0,0,0.42)'; c.lineWidth = 0.8; c.beginPath();
      c.moveTo(3.7, -3.4 * k); c.lineTo(3.7, 3.4 * k);
      for (let i = -1; i <= 1; i++) { c.moveTo(3.7, i * 2.1 * k); c.lineTo(8, i * 2.1 * k); }
      c.stroke();
      c.fillStyle = col; a_outline(c, 1.3); c.beginPath(); c.ellipse(1.6, (dotY > 0 ? 1 : -1) * 3.8 * k, 3, 1.7 * k, 0, 0, A_TAU); c.fill(); c.stroke();
      c.fillStyle = hi; c.fillRect(0, (dotY > 0 ? 1 : -1) * 3.1 * k - 0.4, 2.4, 0.8);
    }
  }
  c.restore();
}
function a_body(c, look, P, o) {
  const cc = a_cols(look), bulk = look.bulk || 1, bw = Math.pow(bulk, 0.75), bt = Math.pow(bulk, 0.9);
  const kid = o.kid, kk = kid ? 0.82 : 1, kw = kid ? 0.86 : 1, lx = o.lx, lod = o.lod;
  const L1 = A_L1 * kk, L2 = A_L2 * kk, A1 = A_A1 * kk, A2 = A_A2 * kk, TL = A_TL * kk, ANK = A_ANK * kk;
  const L = P.lean + o.dl, CL = Math.cos(L), SL = Math.sin(L);
  const tf = L1 * Math.cos(P.fT) + L2 * Math.cos(P.fT - P.fK), tb = L1 * Math.cos(P.bT) + L2 * Math.cos(P.bT - P.bK);
  let hipH = o.air ? 56 * kk : Math.max(20, Math.max(tf, tb) + ANK) - o.dl * 18;
  if (o.slide > 0) hipH = hipH * (1 - o.slide) + 26 * kk * o.slide;
  const hx = P.ox, hy = -hipH - o.ty;
  const tp = (px, py) => ({ x: hx + px * CL - py * SL, y: hy + px * SL + py * CL });   // torso-local -> body
  const sh = tp(0, -TL);
  const HS = kid ? 0.9 : 0.62, HN = kid ? 15.5 : 15.2, nk = L * 0.8 + P.hd * 0.6, hr = L * 0.5 + P.hd;
  const hc = { x: sh.x + Math.sin(nk) * HN + 1.8, y: sh.y - Math.cos(nk) * HN };
  const sleeves = look.sleeves || 'short', wk = o.weapon;
  const open = o.open;

  const leg = (hox, T, K, back) => {
    const x0 = hx + hox, y0 = hy, kx = x0 + Math.sin(T) * L1, ky = y0 + Math.cos(T) * L1;
    const sa = T - K, ax = kx + Math.sin(sa) * L2, ay = ky + Math.cos(sa) * L2;
    const pc = cc.pants, wd = bw * kw;
    const J = [{ x: x0, y: y0, w: 13.4 * wd }, { x: kx, y: ky, w: 9.6 * wd }, { x: ax, y: ay, w: 6.8 * wd }];
    a_limb(c, J, [pc, pc], back, lx, lod, [[1.7, 0.7], [1.9, 0.1]], look.stripes, cc.denim && !back ? a_sh(pc.b, 0.3) : null);
    const ux = Math.sin(sa), uy = Math.cos(sa);
    if (!lod && !back) {
      const mx = (x0 + ax) / 2, my = (y0 + ay) / 2, vx = kx - mx, vy = ky - my, vl = Math.hypot(vx, vy);
      if (vl > 1.2) {   // knee cap sheen and trouser folds
        const kvx = vx / vl, kvy = vy / vl;
        c.fillStyle = pc.h; c.beginPath(); c.ellipse(kx + kvx * 1.6, ky + kvy * 1.6, 1.5, 2.4, Math.atan2(kvy, kvx), 0, A_TAU); c.fill();
        if (K > 0.4) {
          const tx = Math.sin(T), ty = Math.cos(T), nx = -ty, ny = tx;
          c.strokeStyle = pc.d; c.lineWidth = 0.9; c.beginPath();
          for (let i = 0; i < 2; i++) { const bx = kx - tx * (3.6 + i * 2.8), by = ky - ty * (3.6 + i * 2.8); c.moveTo(bx + nx * 1.2, by + ny * 1.2); c.lineTo(bx + nx * 4.8 * (i ? 0.7 : 1), by + ny * 4.8 * (i ? 0.7 : 1)); c.moveTo(bx - nx * 1.2, by - ny * 1.2); c.lineTo(bx - nx * 4.2 * (i ? 0.7 : 1), by - ny * 4.2 * (i ? 0.7 : 1)); }
          c.stroke();
        }
      }
    }
    // hem / boot shaft / sock
    const kind = cc.shoeKind;
    if (kind === 'boot') {
      const J2 = [{ x: ax - ux * 8.5, y: ay - uy * 8.5, w: 9 * wd }, { x: ax + ux * 0.5, y: ay + uy * 0.5, w: 7.6 * wd }];
      a_limb(c, J2, [cc.shoe], back, lx, lod, [[0.5, 0.3]], false, null);
      if (!lod) a_band(c, ax - ux * 8, ay - uy * 8, ax - ux * 6.6, ay - uy * 6.6, 9.4 * wd, back ? cc.shoe.bs : cc.shoe.d, null);
    } else {
      a_band(c, ax - ux * 3.2, ay - uy * 3.2, ax - ux * 0.4, ay - uy * 0.4, 7.4 * wd, back ? pc.bs : pc.d, lod ? null : OUT);
      if (kind === 'sneaker' && !lod) a_band(c, ax + ux * 0.2, ay + uy * 0.2, ax + ux * 2.4, ay + uy * 2.4, 6.4 * wd, back ? '#bdbdbd' : '#ececec', null);
    }
    a_shoe(c, ax, ay + 1.5 * kk, Math.max(-1.1, Math.min(0.5, -sa * 0.7)), cc, bw * kw, back, lod);
  };

  const arm = (shx, shy, A, E, back) => {
    const ex = shx + Math.sin(A) * A1, ey = shy + Math.cos(A) * A1, fa = A + E, ux = Math.sin(fa), uy = Math.cos(fa);
    const wx = ex + ux * A2, wy = ey + uy * A2, wd = bw * kw;
    const up = sleeves === 'none' ? cc.skin : sleeves === 'short' ? cc.shirt : (cc.jacket || cc.shirt);
    const lo = sleeves === 'long' ? up : cc.skin;
    let J, cols, bul;
    if (sleeves === 'short') {
      const t = 0.6, mx = shx + (ex - shx) * t, my = shy + (ey - shy) * t;
      J = [{ x: shx, y: shy, w: 10.6 * wd }, { x: mx, y: my, w: 9.6 * wd }, { x: ex, y: ey, w: 7.8 * wd }, { x: wx, y: wy, w: 5.8 * wd }];
      cols = [up, cc.skin, cc.skin]; bul = [[1.6, 1.0], [0.4, 0.3], [1.5, 0.1]];
    } else {
      J = [{ x: shx, y: shy, w: 10.6 * wd }, { x: ex, y: ey, w: 7.8 * wd }, { x: wx, y: wy, w: 5.8 * wd }];
      cols = [up, lo]; bul = [[1.7, 0.6], [1.5, 0.1]];
    }
    a_limb(c, J, cols, back, lx, lod, bul, look.stripes && sleeves === 'long' && !!look.jacket, null);
    if (!lod) {
      if (sleeves === 'short') a_band(c, J[1].x - Math.sin(A) * 0.5, J[1].y - Math.cos(A) * 0.5, J[1].x + Math.sin(A) * 1.4, J[1].y + Math.cos(A) * 1.4, 10.8 * wd, back ? cc.shirt.bs : cc.shirt.s, OUT);
      if (sleeves === 'long') {
        const suitC = look.tie && look.jacket;
        a_band(c, wx - ux * 3.4, wy - uy * 3.4, wx - ux * 0.6, wy - uy * 0.6, 6.6 * wd, suitC ? (back ? cc.shirt.bb : cc.shirt.b) : (back ? up.bs : up.d), OUT);
      }
      if (sleeves === 'none' && !back) {   // soft elbow crease
        c.strokeStyle = cc.skin.s; c.lineWidth = 0.9; c.beginPath(); c.moveTo(ex - uy * 2.5, ey + ux * 2.5); c.lineTo(ex - uy * 0.5 - ux, ey + ux * 0.5 - uy); c.stroke();
      }
    }
    return { x: wx, y: wy, ang: fa };
  };
  const hnd = (h, back, glow) => a_hand(c, h, open && !wk ? 'open' : 'fist', back, glow, cc, bw * kw, lx, lod);

  const sF = tp(6.4 * bt * kw, -TL + 3.6), sB = tp(-5.6 * bt * kw, -TL + 3.6);
  const flame = o.flame > 0;

  // back arm (behind body) unless it is the punching arm
  let hB = null;
  if (!o.bF) { hB = arm(sB.x, sB.y, P.bA, P.bE, true); hnd(hB, true, false); }
  leg(-2.2, P.bT, P.bK, true);
  leg(2.2, P.fT, P.fK, false);
  // trench coat skirts: swing with the legs and with speed
  if (look.coat) {
    const jc = cc.jacket || a_setC('#8a7355');
    const spread = Math.abs(P.fT - P.bT) * 6 + o.mv * 1.2, fl = Math.sin((o.anim || 0) * 0.3) * 1.2;
    c.save(); c.translate(hx, hy); c.rotate(L * 0.5);
    // inner/back panel
    c.fillStyle = jc.s; a_outline(c, 2);
    c.beginPath(); c.moveTo(-11 * bt, -7); c.lineTo(-1, -7); c.lineTo(-1 - spread * 0.5 - o.mv * 1.5 + fl, 26); c.lineTo(-15 * bt - spread * 0.7 - o.mv * 1.8, 24); c.closePath(); c.fill(); c.stroke();
    // front panel
    c.fillStyle = jc.b; c.beginPath(); c.moveTo(1, -7); c.lineTo(11 * bt, -7); c.lineTo(15 * bt + spread * 0.9 - o.mv * 0.6 + fl, 25); c.lineTo(2 + spread * 0.3 + fl, 28); c.closePath(); c.fill(); c.stroke();
    if (!lod) {
      c.strokeStyle = jc.d; c.lineWidth = 0.9; c.beginPath(); c.moveTo(5, -4); c.lineTo(7 + spread * 0.5 + fl, 26); c.stroke();
      c.strokeStyle = jc.h; c.lineWidth = 1; c.beginPath(); c.moveTo(lx < 0 ? 2.5 : 10 * bt, -3); c.lineTo(lx < 0 ? 3.5 + spread * 0.25 + fl : 13.5 * bt + spread * 0.8 + fl, 22); c.stroke();
    }
    c.restore();
  }
  // neck (before the torso so collars overlap it)
  const nb = tp(1.4, -TL + 2.4), cr = Math.cos(hr), sr = Math.sin(hr), nlx = -1.4 * HS, nly = 8.8 * HS;
  const nt = { x: hc.x + nlx * cr - nly * sr, y: hc.y + nlx * sr + nly * cr };
  a_limb(c, [{ x: nb.x, y: nb.y, w: 10 * bw * kw }, { x: nt.x, y: nt.y, w: 7.4 * bw * kw }], [cc.skin], false, lx, lod, [[0.4, 0.2]], false, null);
  a_band(c, nt.x, nt.y, nt.x + (nb.x - nt.x) * 0.5, nt.y + (nb.y - nt.y) * 0.5, 6.2 * bw * kw, cc.skin.s, null);
  // torso
  c.save(); c.translate(hx, hy); c.rotate(L);
  a_torso(c, look, cc, bt * kw, o, TL);
  c.restore();
  // head
  c.save(); c.translate(hc.x, hc.y); c.rotate(hr); c.scale(HS, HS);
  o.ow = 1 / HS;
  a_head(c, look, o);
  c.restore();
  // front arm and weapon
  const hF = arm(sF.x, sF.y, P.fA, P.fE, false);
  if (wk) {
    const dir = hF.ang + P.wr;
    a_weapon(c, wk, hF.x, hF.y, dir);
    if (o.sw) {
      const len = A_WLEN[wk] || 40, tx = hF.x + Math.sin(dir) * len, ty = hF.y + Math.cos(dir) * len, r = Math.hypot(tx - sF.x, ty - sF.y);
      a_swoosh(c, sF.x, sF.y, r, o.sw.a0, P.fA + P.fE + P.wr, o.sw.v);
    }
    if (o.stab) {
      const len = A_WLEN[wk] || 40, tx = hF.x + Math.sin(dir) * len, ty = hF.y + Math.cos(dir) * len;
      c.fillStyle = 'rgba(255,255,255,' + (0.5 * o.stab) + ')'; c.beginPath();
      c.moveTo(tx, ty); c.lineTo(hF.x - Math.sin(dir) * 20 + Math.cos(dir) * 4, hF.y - Math.cos(dir) * 20 - Math.sin(dir) * 4); c.lineTo(hF.x - Math.sin(dir) * 20 - Math.cos(dir) * 4, hF.y - Math.cos(dir) * 20 + Math.sin(dir) * 4); c.closePath(); c.fill();
    }
    if (o.shot) {
      const mx = hF.x + Math.sin(dir) * 21, my = hF.y + Math.cos(dir) * 21 - 1.5;
      c.globalCompositeOperation = 'lighter'; a_glowAt(c, '#ffd060', mx, my, 18, o.shot);
      c.fillStyle = '#fff2a0'; c.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * A_PI / 4, rr = i % 2 ? 4 : 13 * o.shot; c.lineTo(mx + Math.cos(a) * rr, my + Math.sin(a) * rr); }
      c.closePath(); c.fill(); c.globalCompositeOperation = 'source-over';
    }
  }
  hnd(hF, false, flame && !o.bF);
  if (o.bF) { hB = arm(sB.x, sB.y, P.bA, P.bE, false); hnd(hB, false, flame); }
  if (flame) {
    const h = o.bF ? hB : hF;
    c.globalCompositeOperation = 'lighter';
    a_glowAt(c, '#ff9020', h.x, h.y, 16 + 22 * o.flame, 0.5 + 0.5 * o.flame);
    a_glowAt(c, '#ffe070', h.x, h.y, 8 + 10 * o.flame, 0.9);
    const t = (o.anim || 0);
    for (let i = 0; i < 3; i++) a_glowAt(c, '#ff6a10', h.x + Math.sin(t * 0.7 + i * 2) * 5, h.y - 6 - ((t * 1.4 + i * 9) % 18) * o.flame, 8 * o.flame + 2, 0.7);
    c.globalCompositeOperation = 'source-over';
  }
}

function a_swoosh(c, cx, cy, r, th0, th1, v) {
  let a0 = A_PI / 2 - th0, a1 = A_PI / 2 - th1;
  if (a0 > a1) { const t = a0; a0 = a1; a1 = t; }
  if (a1 - a0 < 0.12) return;
  if (a1 - a0 > 3.3) a0 = a1 - 3.3;
  c.fillStyle = 'rgba(255,255,255,' + (0.5 * v) + ')';
  c.beginPath(); c.arc(cx, cy, r, a0, a1, false); c.arc(cx, cy, r * 0.74, a1, a0, true); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(255,255,255,' + (0.8 * v) + ')'; c.lineWidth = 1.6; c.beginPath(); c.arc(cx, cy, r, a0, a1, false); c.stroke();
}

function a_weapon(c, kind, x, y, ang) {
  c.save(); c.translate(x, y); c.rotate(A_PI / 2 - ang);
  c.lineJoin = 'round'; c.lineCap = 'round'; a_outline(c, 2);
  if (kind === 'bat') {
    c.fillStyle = '#c9954f'; c.beginPath(); c.moveTo(-7, -1.8); c.lineTo(22, -2.2); c.lineTo(46, -4.8); c.quadraticCurveTo(54, 0, 46, 4.8); c.lineTo(22, 2.2); c.lineTo(-7, 1.8); c.closePath(); c.fill();
    c.fillStyle = '#a2723a'; c.beginPath(); c.moveTo(-7, 0.2); c.lineTo(22, 0.3); c.lineTo(46, 0.4); c.lineTo(46, 4.8); c.lineTo(22, 2.2); c.lineTo(-7, 1.8); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(-7, -1.8); c.lineTo(22, -2.2); c.lineTo(46, -4.8); c.quadraticCurveTo(54, 0, 46, 4.8); c.lineTo(22, 2.2); c.lineTo(-7, 1.8); c.closePath(); c.stroke();
    c.fillStyle = '#d9a95f'; c.fillRect(24, -3.6, 20, 1.5);
    c.strokeStyle = 'rgba(90,50,20,0.55)'; c.lineWidth = 0.7; c.beginPath(); c.moveTo(28, -0.4); c.lineTo(46, -1); c.moveTo(30, 1.2); c.lineTo(44, 1.2); c.stroke();
    c.fillStyle = '#242424'; c.fillRect(-6, -2, 11, 4);
    c.strokeStyle = 'rgba(255,255,255,0.18)'; c.lineWidth = 0.8; c.beginPath(); for (let i = -5; i < 4; i += 3) { c.moveTo(i, -2); c.lineTo(i + 2, 2); } c.stroke();
    a_outline(c, 1.6); c.strokeRect(-6, -2, 11, 4);
    c.fillStyle = '#c9954f'; a_outline(c, 2); c.beginPath(); c.arc(-8, 0, 3, 0, A_TAU); c.fill(); c.stroke();
  } else if (kind === 'knife') {
    c.fillStyle = '#4a2c18'; rrect(c, -6, -2.7, 12.4, 5.4, 2); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(0,0,0,0.5)'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(-3, -2); c.lineTo(-3, 2); c.moveTo(0, -2); c.lineTo(0, 2); c.moveTo(3, -2); c.lineTo(3, 2); c.stroke();
    c.fillStyle = '#9a9a9e'; c.fillRect(5.4, -5.2, 2.8, 10.4); a_outline(c, 1.4); c.strokeRect(5.4, -5.2, 2.8, 10.4);
    a_outline(c, 2);
    c.fillStyle = '#e8eef4'; c.beginPath(); c.moveTo(8.2, -3); c.lineTo(27, -3.6); c.lineTo(35.5, 0.5); c.lineTo(27, 2.7); c.lineTo(8.2, 2.9); c.closePath(); c.fill();
    c.fillStyle = '#aeb8c6'; c.beginPath(); c.moveTo(8.2, 0); c.lineTo(31, 0.2); c.lineTo(27, 2.7); c.lineTo(8.2, 2.9); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(8.2, -3); c.lineTo(27, -3.6); c.lineTo(35.5, 0.5); c.lineTo(27, 2.7); c.lineTo(8.2, 2.9); c.closePath(); c.stroke();
    c.strokeStyle = '#ffffff'; c.lineWidth = 0.9; c.beginPath(); c.moveTo(10, -2.2); c.lineTo(26, -2.7); c.stroke();
  } else if (kind === 'sword') {
    c.fillStyle = '#1a1a22'; c.fillRect(-10, -2.3, 18, 4.6); c.strokeRect(-10, -2.3, 18, 4.6);
    c.strokeStyle = '#8a8a96'; c.lineWidth = 1; c.beginPath(); for (let i = -9; i < 7; i += 3.6) { c.moveTo(i, -2.1); c.lineTo(i + 2.6, 0); c.lineTo(i, 2.1); } c.stroke();
    c.fillStyle = '#c9a227'; a_outline(c, 1.6); c.beginPath(); c.ellipse(8.8, 0, 2.7, 5.6, 0, 0, A_TAU); c.fill(); c.stroke();
    c.fillStyle = '#f0d060'; c.beginPath(); c.ellipse(8.2, -1.6, 1, 2.4, 0, 0, A_TAU); c.fill();
    a_outline(c, 2);
    c.fillStyle = '#dce6f0'; c.beginPath(); c.moveTo(10.4, -2); c.quadraticCurveTo(42, -4.8, 76, -1.6); c.lineTo(79.5, 0.4); c.quadraticCurveTo(42, 1.8, 10.4, 2); c.closePath(); c.fill();
    c.fillStyle = '#b4c0d0'; c.beginPath(); c.moveTo(10.4, 0.2); c.quadraticCurveTo(42, -1.4, 77, -0.6); c.lineTo(79.5, 0.4); c.quadraticCurveTo(42, 1.8, 10.4, 2); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(10.4, -2); c.quadraticCurveTo(42, -4.8, 76, -1.6); c.lineTo(79.5, 0.4); c.quadraticCurveTo(42, 1.8, 10.4, 2); c.closePath(); c.stroke();
    c.strokeStyle = '#ffffff'; c.lineWidth = 0.9; c.beginPath(); c.moveTo(14, -1.5); c.quadraticCurveTo(42, -3.6, 72, -1.4); c.stroke();
    c.strokeStyle = 'rgba(110,120,140,0.7)'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(14, 0.5); c.quadraticCurveTo(42, -1.2, 70, 0); c.stroke();
  } else if (kind === 'gun') {
    c.fillStyle = '#3a3d44'; c.fillRect(-2, -4.4, 22, 5.8); c.strokeRect(-2, -4.4, 22, 5.8);
    c.fillStyle = '#565b66'; c.fillRect(-1, -4, 20, 1.8);
    c.fillStyle = '#2a2a30'; c.beginPath(); c.moveTo(1, 1.4); c.lineTo(9, 1.4); c.lineTo(7.4, 11.4); c.lineTo(-0.4, 11.4); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.22)'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(2.6, 3); c.lineTo(1.8, 10); c.stroke();
    c.fillStyle = '#16161a'; c.fillRect(19, -3.2, 2, 2.2);
    c.strokeStyle = '#111'; c.lineWidth = 1.2; c.beginPath(); c.arc(9.6, 3.2, 2.7, 0, A_PI); c.stroke();
    c.strokeStyle = 'rgba(0,0,0,0.5)'; c.lineWidth = 0.8; c.beginPath(); for (let i = 2; i < 9; i += 2) { c.moveTo(i, -4); c.lineTo(i, -2.4); } c.stroke();
  }
  c.restore();
}
function a_torso(c, look, cc, bt, o, TL) {
  const lx = o.lx, sd = -lx, lod = o.lod;
  const bx = look.belly ? 7 * Math.min(1.3, bt) : 0;
  const SW = 11.6 * bt, WW = 7.6 * bt, HW = 8.8 * bt;
  const jk = look.jacket ? cc.jacket : null, suit = !!(jk && look.tie), coat = !!look.coat;
  const sl = look.sleeves || 'short';
  const tank = !jk && sl === 'none', vest = !!jk && sl === 'none';
  const hemY = suit ? 4 : jk ? 1.5 : -3.5;
  const cx = 4.6 * bt + bx * 0.45;
  const letter = look.hat === 'cap' && !!jk;   // varsity jacket
  const pc = cc.pants;

  // pelvis (trousers)
  const pv = () => { c.beginPath(); c.moveTo(-HW * 0.95, -8); c.lineTo(-HW * 0.9, 2); c.quadraticCurveTo(0, 7.5, HW * 0.9 + bx * 0.25, 2); c.lineTo(HW * 0.95 + bx * 0.35, -8); c.closePath(); };
  pv(); c.fillStyle = pc.b; c.fill();
  c.save(); pv(); c.clip(); c.fillStyle = pc.s; c.fillRect(sd > 0 ? HW * 0.3 : -HW - 2, -9, HW + 4 + bx, 20); c.restore();
  pv(); a_outline(c, 2); c.stroke();
  if (!lod && !jk) {   // fly + pocket stitching
    c.strokeStyle = pc.d; c.lineWidth = 0.8; c.beginPath(); c.moveTo(cx + 1, 1.5); c.quadraticCurveTo(cx + 1.8, 4.2, cx - 0.8, 6.2); c.moveTo(cx + 3.5, 1.4); c.quadraticCurveTo(cx + 5.5, 2.8, cx + 5.8, 0.6); c.stroke();
  }

  const U = () => {
    c.beginPath(); c.moveTo(-HW * 0.92, hemY);
    c.quadraticCurveTo(-WW - 1.2 * bt, hemY - 9, -WW - 0.4, -TL * 0.45);
    c.quadraticCurveTo(-SW - 0.6 * bt, -TL * 0.62, -SW + 0.4, -TL + 4);
    c.quadraticCurveTo(-SW + 1.2, -TL - 0.4, -SW * 0.55, -TL - 1.6);
    c.lineTo(-3.2, -TL - 3.2);
    c.quadraticCurveTo(0.8, -TL - 4.4, 4.2, -TL - 2.8);
    c.lineTo(SW * 0.6 + 0.8, -TL - 1.4);
    c.quadraticCurveTo(SW + 0.6, -TL, SW + 0.3, -TL + 5);
    c.quadraticCurveTo(SW + 1.2 + bx * 0.2, -TL * 0.62, WW + 1 + bx * 0.7, -TL * 0.38);
    c.quadraticCurveTo(WW + 1.4 + bx, -TL * 0.12, HW * 0.92 + bx * 0.5, hemY);
    c.closePath();
  };
  U(); c.fillStyle = jk ? jk.b : cc.shirt.b; c.fill();
  c.save(); U(); c.clip();
  const topY = -TL - 6;
  if (tank) {
    c.fillStyle = cc.skin.b;
    c.beginPath(); c.moveTo(-SW - 4, topY); c.lineTo(-SW * 0.56, topY); c.quadraticCurveTo(-SW * 0.5, -TL * 0.74, -SW * 0.74, -TL * 0.52); c.lineTo(-SW - 4, -TL * 0.5); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(SW + 6, topY); c.lineTo(SW * 0.68, topY); c.quadraticCurveTo(SW * 0.6, -TL * 0.72, SW * 0.84, -TL * 0.5); c.lineTo(SW + 6, -TL * 0.5); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(-3.6 * bt, topY); c.bezierCurveTo(-3.2 * bt, -TL * 0.74, 6.6 * bt + bx * 0.3, -TL * 0.66, 6.4 * bt, topY); c.closePath(); c.fill();
    c.fillStyle = cc.skin.s; c.beginPath(); c.moveTo(sd > 0 ? 6.4 * bt : -3.6 * bt, topY); c.bezierCurveTo(sd > 0 ? 6.6 * bt : -3.2 * bt, -TL * 0.7, sd > 0 ? 3 : 0, -TL * 0.7, sd > 0 ? 0 : 3, topY); c.fill();
    if (!lod) {
      c.strokeStyle = cc.shirt.d; c.lineWidth = 1; c.beginPath();
      c.moveTo(-3.6 * bt, -TL - 4); c.bezierCurveTo(-3.2 * bt, -TL * 0.74, 6.6 * bt + bx * 0.3, -TL * 0.66, 6.4 * bt, -TL - 4);
      c.moveTo(-SW * 0.56, -TL - 4); c.quadraticCurveTo(-SW * 0.5, -TL * 0.74, -SW * 0.74, -TL * 0.52);
      c.moveTo(SW * 0.68, -TL - 4); c.quadraticCurveTo(SW * 0.6, -TL * 0.72, SW * 0.84, -TL * 0.5);
      c.stroke();
      c.strokeStyle = cc.skin.s; c.lineWidth = 0.9; c.beginPath(); c.moveTo(cx - 1, -TL * 0.62); c.quadraticCurveTo(cx + 2.4, -TL * 0.5, cx + 0.4, -TL * 0.4); c.stroke();
    }
  } else if (!jk) {
    // tee / long-sleeve shirt: crew neck
    c.fillStyle = cc.skin.b; c.beginPath(); c.moveTo(-3.8 * bt, topY); c.bezierCurveTo(-3.4 * bt, -TL + 1.4, 6.8 * bt, -TL + 2.4, 6.6 * bt, topY); c.closePath(); c.fill();
    c.fillStyle = cc.skin.s; c.beginPath(); c.moveTo(sd > 0 ? 6.6 * bt : -3.8 * bt, topY); c.bezierCurveTo(sd > 0 ? 6.8 * bt : -3.4 * bt, -TL + 2, sd > 0 ? 3 : 0, -TL + 1.4, sd > 0 ? 1 : 2, topY); c.fill();
    c.strokeStyle = cc.shirt.d; c.lineWidth = 1.7; c.beginPath(); c.moveTo(-3.8 * bt, -TL - 3); c.bezierCurveTo(-3.4 * bt, -TL + 1.4, 6.8 * bt, -TL + 2.4, 6.6 * bt, -TL - 3); c.stroke();
    if (!lod && a_lum(look.shirt || '#fff') < 0.2 && sl === 'long') {   // wrapped collar on dark tunics
      c.strokeStyle = cc.shirt.h; c.lineWidth = 1; c.beginPath(); c.moveTo(-1, -TL + 1.4); c.lineTo(7 * bt, -TL * 0.3); c.moveTo(6 * bt, -TL + 2); c.lineTo(-2 * bt, -TL * 0.34); c.stroke();
    }
    if (look.stripes) { c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 2.2; c.beginPath(); for (let y = -TL + 8; y < hemY; y += 7) { c.moveTo(-SW - 2, y); c.quadraticCurveTo(cx, y + 1.6, SW + bx + 4, y); } c.stroke(); }
    if (!lod) { c.strokeStyle = cc.shirt.s; c.lineWidth = 0.9; c.beginPath(); c.moveTo(-WW, -TL * 0.3); c.quadraticCurveTo(-1, -TL * 0.2, 3, -TL * 0.34); c.moveTo(WW * 0.7, -TL * 0.18); c.quadraticCurveTo(4, -TL * 0.12, 0, -TL * 0.1); c.stroke(); }
  } else if (suit) {
    c.fillStyle = cc.shirt.b; c.beginPath(); c.moveTo(0.2, topY); c.lineTo(8.8 * bt, topY); c.lineTo(cx + 0.8, -TL * 0.26); c.closePath(); c.fill();
    // lapels
    c.fillStyle = jk.l; c.beginPath(); c.moveTo(8.8 * bt, -TL - 3); c.lineTo(11.4 * bt + bx * 0.3, -TL * 0.6); c.lineTo(cx + 0.8, -TL * 0.26); c.closePath(); c.fill();
    c.fillStyle = jk.s; c.beginPath(); c.moveTo(0.2, -TL - 3); c.lineTo(cx + 0.8, -TL * 0.26); c.lineTo(-2.4 * bt, -TL * 0.5); c.closePath(); c.fill();
    c.strokeStyle = jk.d; c.lineWidth = 1.4; c.beginPath(); c.moveTo(0.2, -TL - 3); c.lineTo(cx + 0.8, -TL * 0.26); c.moveTo(8.8 * bt, -TL - 3); c.lineTo(cx + 0.8, -TL * 0.26); c.stroke();
    // tie
    const tc = cc.tieC || a_setC('#8a1010'), xt = cx * 0.85 + 0.8;
    c.fillStyle = tc.b; c.beginPath(); c.moveTo(xt - 1.9, -TL - 2.4); c.lineTo(xt + 1.9, -TL - 2.4); c.lineTo(xt + 1.5, -TL + 1.2); c.lineTo(xt - 1.5, -TL + 1.2); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(xt - 1.5, -TL + 1.2); c.lineTo(xt + 1.5, -TL + 1.2); c.lineTo(xt + 2.6, -TL * 0.44); c.lineTo(xt + 0.2, -TL * 0.34); c.lineTo(xt - 2.4, -TL * 0.44); c.closePath(); c.fill();
    c.strokeStyle = tc.d; c.lineWidth = 0.9; c.stroke();
    c.fillStyle = tc.s; c.beginPath(); c.moveTo(xt + sd * 0.6, -TL + 1.2); c.lineTo(xt + sd * 2.6, -TL * 0.44); c.lineTo(xt + 0.2, -TL * 0.34); c.closePath(); c.fill();
    if (!lod) {
      c.fillStyle = '#d8b040'; c.beginPath(); c.arc(cx + 1.2, -TL * 0.18, 0.9, 0, A_TAU); c.fill();
      c.strokeStyle = jk.d; c.lineWidth = 1; c.beginPath(); c.moveTo(cx + 0.8, -TL * 0.26); c.quadraticCurveTo(cx + 2.8 + bx * 0.5, -TL * 0.1, cx + 1 + bx * 0.5, hemY); c.stroke();
      // pocket + pocket square
      c.strokeStyle = jk.d; c.lineWidth = 1; c.beginPath(); c.moveTo(-5.4 * bt, -TL * 0.42); c.lineTo(-1.2 * bt, -TL * 0.46); c.stroke();
      c.fillStyle = '#f4f4f4'; c.beginPath(); c.moveTo(-4.8 * bt, -TL * 0.42); c.lineTo(-4 * bt, -TL * 0.55); c.lineTo(-2.8 * bt, -TL * 0.43); c.closePath(); c.fill();
    }
  } else {
    // open jacket: the shirt shows between the fronts
    const xa = (vest ? -0.4 : 1.6) * bt, xb = (vest ? 8.4 : 7.4) * bt + bx * 0.3;
    c.fillStyle = cc.shirt.b; c.beginPath(); c.moveTo(xa, topY); c.lineTo(xb + 1, topY); c.lineTo(xb + 0.8 + bx * 0.3, hemY + 2); c.lineTo(xa + 0.8, hemY + 2); c.closePath(); c.fill();
    c.fillStyle = cc.shirt.s; c.fillRect(sd > 0 ? (xa + xb) / 2 + 0.5 : xa - 1, topY, (xb - xa) / 2 + 1, TL + 12);
    c.fillStyle = cc.skin.b; c.beginPath(); c.moveTo(xa + 0.5, topY); c.bezierCurveTo(xa + 1, -TL + 1.4, xb - 0.6, -TL + 2.2, xb + 0.8, topY); c.closePath(); c.fill();
    c.strokeStyle = cc.shirt.d; c.lineWidth = 1.3; c.beginPath(); c.moveTo(xa + 0.5, -TL - 3); c.bezierCurveTo(xa + 1, -TL + 1.4, xb - 0.6, -TL + 2.2, xb + 0.8, -TL - 3); c.stroke();
    c.strokeStyle = jk.d; c.lineWidth = 1.6; c.beginPath(); c.moveTo(xa, topY); c.lineTo(xa + 0.8, hemY + 2); c.moveTo(xb + 1, topY); c.lineTo(xb + 0.8 + bx * 0.3, hemY + 2); c.stroke();
    if (!lod) {
      c.strokeStyle = '#b8bcc8'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(xb + 1.4, -TL + 2); c.lineTo(xb + 1.2 + bx * 0.3, hemY + 1); c.stroke();
      // ribbed hem (bomber / varsity)
      if (!cc.leather && !coat) {
        c.fillStyle = letter ? '#eeeeee' : jk.s; c.fillRect(-SW - 2, hemY - 3.8, SW * 2 + bx + 6, 4.4);
        if (letter) { c.fillStyle = jk.d; c.fillRect(-SW - 2, hemY - 2.2, SW * 2 + bx + 6, 1.1); }
        c.strokeStyle = jk.d; c.lineWidth = 0.7; c.beginPath(); for (let x = -SW; x < SW + bx + 3; x += 2.6) { c.moveTo(x, hemY - 3.6); c.lineTo(x, hemY + 0.4); } c.stroke();
      }
      if (cc.leather) {   // leather sheen and seams
        c.strokeStyle = jk.h; c.lineWidth = 2.2; c.beginPath(); c.moveTo(hx2(-SW * 0.82), -TL + 5); c.quadraticCurveTo(hx2(-SW * 0.74), -TL * 0.62, hx2(-SW * 0.66), -TL * 0.42); c.stroke();
        c.lineWidth = 1.1; c.beginPath(); c.moveTo(hx2(-SW * 0.5), -TL * 0.9); c.quadraticCurveTo(hx2(-SW * 0.44), -TL * 0.7, hx2(-SW * 0.4), -TL * 0.56); c.stroke();
        c.strokeStyle = jk.d; c.lineWidth = 0.8; c.beginPath(); c.moveTo(-WW + 1, -TL * 0.38); c.lineTo(WW + bx * 0.5, -TL * 0.34); c.moveTo(-1, -TL + 5); c.lineTo(-WW * 0.7, -TL * 0.3); c.stroke();
      }
      if (look.stripes) { c.strokeStyle = 'rgba(255,255,255,0.18)'; c.lineWidth = 0.8; c.beginPath(); for (let x = -SW; x < SW + bx; x += 4.6) { c.moveTo(x, topY); c.lineTo(x, hemY); } c.stroke(); }
    }
  }
  function hx2(x) { return lx < 0 ? x : -x; }
  if (suit && look.stripes) { c.strokeStyle = 'rgba(255,255,255,0.17)'; c.lineWidth = 0.8; c.beginPath(); for (let x = -SW; x < SW + bx; x += 4.2) { c.moveTo(x, topY); c.lineTo(x, hemY); } c.stroke(); }
  // two-tone shading and rim light
  c.fillStyle = 'rgba(8,10,30,0.2)'; c.fillRect(sd > 0 ? SW * 0.42 : -SW - 8, topY, SW * 0.7 + bx + 8, TL + 14);
  c.fillStyle = 'rgba(8,10,30,0.13)'; c.fillRect(-SW - 6, -TL * 0.2, SW * 2 + bx + 12, TL);
  if (!lod) { c.fillStyle = 'rgba(255,255,255,0.2)'; c.fillRect(sd > 0 ? -SW - 3 : SW + bx * 0.2 - 1.2, topY, 3.4, TL + 14); }
  c.restore();
  U(); a_outline(c, 2.3); c.stroke();

  // ---- details that sit over the outline ----
  if (!jk) {   // belt with buckle
    const by0 = -4.2, bh = 4.8, bxr = HW * 0.92 + bx * 0.45;
    c.fillStyle = '#2b1b12'; c.beginPath(); c.moveTo(-HW * 0.92, by0); c.lineTo(bxr, by0); c.lineTo(bxr, by0 + bh); c.lineTo(-HW * 0.92, by0 + bh); c.closePath(); c.fill();
    a_outline(c, 1.2); c.stroke();
    if (!lod) { c.strokeStyle = '#5a3a28'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(-HW * 0.9, by0 + 1); c.lineTo(bxr - 0.5, by0 + 1); c.stroke(); }
    const bxc = cx + 0.4 + bx * 0.1;
    c.fillStyle = '#e8c040'; c.fillRect(bxc - 2.6, by0 - 0.5, 5.2, bh + 1); a_outline(c, 1); c.strokeRect(bxc - 2.6, by0 - 0.5, 5.2, bh + 1);
    c.fillStyle = '#6a4a10'; c.fillRect(bxc - 1.1, by0 + 1, 2.2, bh - 2);
  }
  if (look.suspenders) {
    const sc2 = look.suspenders, hi = a_sh(sc2, 0.35);
    c.lineCap = 'butt';
    for (const s of [[5.6 * bt, 7.4 * bt + bx * 0.6, 8.2 * bt + bx * 0.9], [-3.2 * bt, -5.8 * bt, -5.4 * bt]]) {
      c.strokeStyle = OUT; c.lineWidth = 4.8; c.beginPath(); c.moveTo(s[0], -TL - 3); c.quadraticCurveTo(s[2], -TL * 0.45, s[1], -3); c.stroke();
      c.strokeStyle = sc2; c.lineWidth = 3; c.stroke();
      c.strokeStyle = hi; c.lineWidth = 0.8; c.beginPath(); c.moveTo(s[0] - 0.6, -TL - 2); c.quadraticCurveTo(s[2] - 0.6, -TL * 0.45, s[1] - 0.6, -4); c.stroke();
      c.fillStyle = '#c8c8d0'; c.fillRect(s[1] - 1.8, -5, 3.6, 3);
    }
    c.lineCap = 'round';
  }
  if (look.chain) {
    c.strokeStyle = '#a67c10'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(0.4, -TL - 2.4); c.quadraticCurveTo(cx - 1, -TL * 0.42, 7.4 * bt, -TL - 0.8); c.stroke();
    c.strokeStyle = '#f0cc50'; c.lineWidth = 1.5; c.stroke();
    const px = cx - 0.2, py = -TL * 0.52;
    c.fillStyle = '#f4d860'; a_outline(c, 1); c.beginPath(); c.arc(px, py, 2.6, 0, A_TAU); c.fill(); c.stroke();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(px - 0.8, py - 0.8, 0.8, 0, A_TAU); c.fill();
    if (!lod) { const g = 0.5 + 0.5 * Math.sin((o.anim || 0) * 0.1); c.strokeStyle = 'rgba(255,255,255,' + (0.4 + 0.5 * g) + ')'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(px - 4.4, py - 3.8); c.lineTo(px - 1.6, py - 1.4); c.moveTo(px - 3.6, py - 1.4); c.lineTo(px - 2.4, py - 3.4); c.stroke(); }
  }
  // collars
  if (coat || (jk && !suit)) {
    const jc = jk || a_setC('#8a7355');
    if (cc.leather || coat) {
      c.fillStyle = jc.b; a_outline(c, 1.6);
      c.beginPath(); c.moveTo(0.6, -TL - 4); c.lineTo(7 * bt, -TL - 3.4); c.lineTo(9.6 * bt, -TL * 0.78); c.lineTo(3.4 * bt, -TL * 0.88); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = jc.s; c.beginPath(); c.moveTo(-4.8 * bt, -TL - 2.8); c.lineTo(0.6, -TL - 5.6); c.lineTo(1.4, -TL - 1.6); c.closePath(); c.fill(); c.stroke();
      if (!lod) { c.strokeStyle = jc.h; c.lineWidth = 0.9; c.beginPath(); c.moveTo(1.6, -TL - 3.2); c.lineTo(8.4 * bt, -TL * 0.8); c.stroke(); }
    } else {
      c.fillStyle = letter ? '#eeeeee' : jc.s; a_outline(c, 1.6);
      c.beginPath(); c.moveTo(-4.2 * bt, -TL - 2); c.quadraticCurveTo(0.8, -TL - 6.8, 6.4 * bt, -TL - 2.4); c.lineTo(6.8 * bt, -TL + 0.6); c.quadraticCurveTo(1, -TL - 3.4, -4.2 * bt, -TL + 0.4); c.closePath(); c.fill(); c.stroke();
      if (!lod) { c.strokeStyle = jc.d; c.lineWidth = 0.7; c.beginPath(); for (let x = -3; x < 6.4 * bt; x += 2.2) { c.moveTo(x, -TL - 5 + (x * 0.08)); c.lineTo(x + 0.4, -TL - 0.6); } c.stroke(); }
    }
    if (coat) {   // belt and buttons
      c.fillStyle = jc.d; c.fillRect(-HW * 0.92, -5, HW * 1.84 + bx * 0.4, 4); a_outline(c, 1.2); c.strokeRect(-HW * 0.92, -5, HW * 1.84 + bx * 0.4, 4);
      c.fillStyle = '#c8c8d0'; c.fillRect(cx - 1.8, -5.4, 3.6, 4.8);
      c.fillStyle = '#222'; c.beginPath(); c.arc(cx + 1, -TL * 0.52, 1.2, 0, A_TAU); c.arc(cx + 1.2, -TL * 0.3, 1.2, 0, A_TAU); c.fill();
    }
  } else if (!jk && look.tie) {   // dress shirt collar and tie (phase-2 don)
    c.fillStyle = cc.shirt.l; a_outline(c, 1.2);
    c.beginPath(); c.moveTo(-3.8, -TL - 5); c.lineTo(1.6, -TL + 1.4); c.lineTo(3.4, -TL - 3.4); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(7.6 * bt, -TL - 3.6); c.lineTo(3.8, -TL + 3.6); c.lineTo(3.6, -TL - 3); c.closePath(); c.fill(); c.stroke();
    const tc = cc.tieC || a_setC('#8a1010'), xt = 4.6;
    c.fillStyle = tc.b; c.beginPath(); c.moveTo(xt - 1.8, -TL - 1.6); c.lineTo(xt + 1.8, -TL - 1.6); c.lineTo(xt + 1.4, -TL + 2); c.lineTo(xt - 1.4, -TL + 2); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(xt - 1.4, -TL + 2); c.lineTo(xt + 1.4, -TL + 2); c.lineTo(xt + 2.8 + bx * 0.2, -TL * 0.36); c.lineTo(xt + 0.4 + bx * 0.1, -TL * 0.26); c.lineTo(xt - 2.4, -TL * 0.38); c.closePath(); c.fill();
    c.strokeStyle = tc.d; c.lineWidth = 0.9; c.stroke();
  }
}
function a_head(c, look, o) {
  const cc = a_cols(look), hs = look.hairStyle || 'short', an = o.anim || 0, ow = o.ow || 1, lx = o.lx || -1, lod = !!o.lod;
  const SK = cc.skin, HR = cc.hair, R = 12.5, sd = -lx;
  const ol = w => { c.lineWidth = w * ow; c.strokeStyle = OUT; c.lineJoin = 'round'; c.lineCap = 'round'; };
  const hx = x => (lx < 0 ? x : -x);
  const sway = o.sway || 0, mv = o.mv || 0;
  const hv = ((look.bulk || 1) >= 1.3 || look.belly) ? 1 : 0;
  const skull = () => {
    c.beginPath(); c.moveTo(-11.8, 3.2);
    c.bezierCurveTo(-13.8, -8.5, -6, -14, 1.5, -13.2);
    c.bezierCurveTo(8.8, -12.6, 12.4, -7.5, 12, -2.2);
    c.bezierCurveTo(12.2, 2.5, 12.2 + hv * 0.4, 5.8, 11.4 + hv * 0.6, 8.6);
    c.bezierCurveTo(10.8 + hv * 0.6, 12.2, 7.6, 14.6 + hv * 0.8, 3.6, 14.3 + hv * 0.8);
    c.bezierCurveTo(-2, 13.8, -8.8, 11, -11.8, 3.2);
    c.closePath();
  };
  // two-layer hair: dark under layer + lit top layer
  const hairLayer = (path) => {
    path(); c.fillStyle = HR.s; c.fill(); ol(2); c.stroke();
    c.save(); c.translate(0, -5); c.scale(0.92, 0.85); c.translate(0, 5); path(); c.fillStyle = HR.b; c.fill(); c.restore();
  };
  const streak = (pts, w) => { c.strokeStyle = HR.h; c.lineWidth = (w || 1.3) * ow; c.beginPath(); c.moveTo(hx(pts[0]), pts[1]); c.quadraticCurveTo(hx(pts[2]), pts[3], hx(pts[4]), pts[5]); c.stroke(); };

  // ---- hair behind the head ----
  if (hs === 'pony') {
    const ex = -23 + sway * 0.7 - mv * 1.6, ey = 13 + Math.abs(sway) * 0.7 + Math.abs(mv) * 0.4;
    const tail = () => { c.beginPath(); c.moveTo(-10, -9.5); c.bezierCurveTo(-20, -14, -27 + sway * 0.4 - mv, 0, ex, ey); c.bezierCurveTo(ex + 6, ey - 8, -14, 1, -10.5, -2.5); c.closePath(); };
    tail(); c.fillStyle = HR.s; c.fill(); ol(2); c.stroke();
    c.save(); tail(); c.clip(); c.fillStyle = HR.b; c.beginPath(); c.moveTo(-9, -10); c.bezierCurveTo(-20, -14, -27 + sway * 0.4 - mv, -1, ex + 1, ey - 4); c.lineTo(-12, -3.5); c.closePath(); c.fill(); c.restore();
    c.strokeStyle = HR.h; c.lineWidth = 1.2 * ow; c.beginPath(); c.moveTo(-12, -10); c.bezierCurveTo(-20, -12.6, -25 + sway * 0.4 - mv, -3, -24 + sway * 0.5 - mv, 4 + sway * 0.4); c.stroke();
  } else if (hs === 'long') {
    const lk = () => { c.beginPath(); c.moveTo(-3, -14.5); c.bezierCurveTo(-17, -14, -22, 2, -19.5 + sway * 0.5 - mv, 26); c.lineTo(-13 + sway * 0.4 - mv * 0.6, 30); c.quadraticCurveTo(-9.5, 20, -6.5, 8); c.lineTo(-1, 2); c.closePath(); };
    lk(); c.fillStyle = HR.s; c.fill(); ol(2); c.stroke();
    c.save(); lk(); c.clip(); c.fillStyle = HR.b; c.beginPath(); c.moveTo(-3, -14.5); c.bezierCurveTo(-17, -14, -21, 2, -18.5 + sway * 0.5 - mv, 20); c.lineTo(-9, 14); c.lineTo(-1, 2); c.closePath(); c.fill(); c.restore();
    c.strokeStyle = HR.h; c.lineWidth = 1.2 * ow; c.beginPath(); c.moveTo(-14, -9); c.quadraticCurveTo(-19, 4, -17 + sway * 0.4 - mv, 18); c.stroke();
  }
  // ---- head ----
  skull(); c.fillStyle = SK.b; c.fill();
  c.save(); skull(); c.clip();
  c.fillStyle = SK.s; c.beginPath(); c.moveTo(sd * 12.8, -4); c.bezierCurveTo(sd * 9.8, 1, sd * 7.2, 6.6, sd * 4.4, 16); c.lineTo(sd * 17, 17); c.lineTo(sd * 17, -4); c.closePath(); c.fill();
  c.beginPath(); c.ellipse(0, 16, 14, 4.6, 0, 0, A_TAU); c.fill();
  if (!lod) {
    c.fillStyle = SK.l; c.beginPath(); c.ellipse(hx(-3.4), -8.6, 4.4, 2.2, hx(-0.3), 0, A_TAU); c.fill();
    c.fillStyle = SK.s; c.beginPath(); c.ellipse(hx(4.4), 4.6, 3.6, 1.7, hx(-0.5), 0, A_TAU); c.fill();   // cheekbone shadow
  }
  if (look.hat === 'fedora' || look.hat === 'cap') { c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(3, -5.6, 14, 4.6, 0, 0, A_TAU); c.fill(); }
  c.restore();
  skull(); ol(2.2); c.stroke();
  if (!lod) { c.strokeStyle = SK.h; c.lineWidth = 1.1 * ow; c.beginPath(); if (lx < 0) c.arc(0, 0, R - 1.6, 0.95 * A_PI, 1.45 * A_PI); else c.arc(0, 0, R - 1.6, -0.45 * A_PI, 0.05 * A_PI); c.stroke(); }
  // ear
  c.fillStyle = SK.s; ol(1.3); c.beginPath(); c.ellipse(-2.4, 2.6, 2.5, 3.4, 0.1, 0, A_TAU); c.fill(); c.stroke();
  if (!lod) { c.strokeStyle = SK.d; c.lineWidth = 0.8 * ow; c.beginPath(); c.arc(-2.2, 2.6, 1.2, 0.6, 5); c.stroke(); }
  // beard
  if (look.beard) {
    c.fillStyle = HR.b; ol(1.8);
    c.beginPath(); c.moveTo(-8.6, -0.5); c.lineTo(-8.8, 5.5); c.bezierCurveTo(-7, 12.5, -1, 16.8, 4.8, 16.4); c.bezierCurveTo(9, 16, 12.4, 11.4, 12.6, 6.2); c.lineTo(11.8, 5); c.quadraticCurveTo(7.5, 3.6, 3.5, 6.2); c.quadraticCurveTo(-2.5, 3.5, -5.5, 0); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = HR.s; c.beginPath(); c.moveTo(sd * 12.6, 6); c.lineTo(sd * 12.6, 12); c.quadraticCurveTo(sd * 8, 17, sd * 2, 16.6); c.lineTo(sd * 2, 8); c.closePath(); c.fill();
    if (!lod) { c.strokeStyle = HR.h; c.lineWidth = 0.7 * ow; c.beginPath(); for (let i = 0; i < 5; i++) { c.moveTo(-5 + i * 3.4, 8 + (i % 2) * 2); c.lineTo(-4.4 + i * 3.4, 13 - (i % 2)); } c.stroke(); }
  }
  // ---- face ----
  const ex = 5.9, ey = -1.6;
  const pain = o.pain > 0 || o.brow < 0;
  if (look.glasses) {
    c.fillStyle = '#0c0c14'; ol(1.6);
    c.beginPath(); c.moveTo(2, -5.8); c.lineTo(12.4, -5.4); c.quadraticCurveTo(13.4, -1.2, 10.6, 0.6); c.quadraticCurveTo(6.4, 1.4, 3.2, -0.2); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#1e2030'; c.beginPath(); c.moveTo(2.8, -2.4); c.lineTo(12.6, -2.2); c.quadraticCurveTo(12.4, -0.2, 10.6, 0.6); c.quadraticCurveTo(6.4, 1.4, 3.2, -0.2); c.closePath(); c.fill();
    c.strokeStyle = OUT; c.lineWidth = 1.4 * ow; c.beginPath(); c.moveTo(2, -4.2); c.lineTo(-3, -3.4); c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.8)'; c.beginPath(); c.moveTo(4.2, -4.9); c.lineTo(6.6, -5); c.lineTo(4.8, -1.4); c.lineTo(3.8, -1.6); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.45)'; c.fillRect(7.6, -4.9, 1.3, 2.6);
  } else if (o.eyes === 'closed' || o.eyes === 'squint' || pain) {
    ol(1.8); c.beginPath(); c.moveTo(2.8, -1.4); c.quadraticCurveTo(5.8, (o.eyes === 'closed' || pain) ? 0.8 : -0.8, 9, -1.4); c.stroke();
    if (pain && !lod) { c.beginPath(); c.moveTo(3.4, -2.2); c.lineTo(5.6, -0.6); c.stroke(); }
  } else if (o.eyes === 'x') {
    ol(1.6); c.beginPath(); c.moveTo(3, -4); c.lineTo(8, 1); c.moveTo(8, -4); c.lineTo(3, 1); c.stroke();
  } else {
    const big = o.scared ? 1.25 : 1;
    c.fillStyle = '#f6f6f2'; ol(1.2); c.beginPath(); c.ellipse(ex, ey, 3.1 * big, 2.8 * big, 0, 0, A_TAU); c.fill(); c.stroke();
    c.save(); c.beginPath(); c.ellipse(ex, ey, 3.1 * big, 2.8 * big, 0, 0, A_TAU); c.clip();
    c.fillStyle = '#2a1c12'; c.beginPath(); c.arc(ex + 1.5, ey + 0.1, (o.scared ? 1.6 : 2.2), 0, A_TAU); c.fill();
    c.fillStyle = '#050505'; c.beginPath(); c.arc(ex + 1.8, ey + 0.1, o.scared ? 0.8 : 1.1, 0, A_TAU); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(ex + 2.2, ey - 0.9, 0.6, 0, A_TAU); c.fill();
    if (o.brow >= 0.9 || o.brow > 0.2) {   // heavy lid
      c.fillStyle = SK.b; c.beginPath(); c.moveTo(ex - 4, ey - 4); c.lineTo(ex + 4.4, ey - 4); c.lineTo(ex + 4.4, ey - (o.brow >= 0.9 ? 0.6 : 1.7)); c.lineTo(ex - 4, ey - 2.8); c.closePath(); c.fill();
    }
    c.restore();
    ol(1.6); c.beginPath();
    if (o.brow >= 0.9) { c.moveTo(ex - 3.4, ey - 2.4); c.lineTo(ex + 3.6, ey - 0.8); }
    else if (o.brow > 0.2) { c.moveTo(ex - 3.4, ey - 2.2); c.lineTo(ex + 3.6, ey - 1.8); }
    else c.ellipse(ex, ey, 3.1 * big, 2.8 * big, 0, 1.08 * A_PI, 1.92 * A_PI);
    c.stroke();
    if (!lod) { c.strokeStyle = SK.s; c.lineWidth = 0.9 * ow; c.beginPath(); c.ellipse(ex, ey + 0.4, 3.6, 3.3, 0, 0.25 * A_PI, 0.8 * A_PI); c.stroke(); }
  }
  // brow
  c.strokeStyle = cc.brow; c.lineCap = 'round'; c.lineWidth = 2.5 * ow;
  c.beginPath();
  if (o.scared) { c.moveTo(2.4, -8.8); c.lineTo(9.4, -10.2); }
  else if (pain) { c.moveTo(2.4, -6.2); c.lineTo(9.4, -9.4); }
  else if (o.brow >= 0.9) { c.moveTo(1.8, -8.8); c.lineTo(10, -4.8); }
  else if (o.brow > 0.2) { c.moveTo(2.4, -7.8); c.lineTo(9.4, -6.2); }
  else { c.moveTo(2.6, -6.8); c.lineTo(9.2, -7.2); }
  c.stroke();
  // nose
  c.fillStyle = SK.b; ol(1.6);
  c.beginPath(); c.moveTo(11.4, -3.4); c.bezierCurveTo(13.2, -1.6, 16.6, 1.8, 16.2, 3.6); c.quadraticCurveTo(15.4, 5, 12.4, 4.8); c.closePath(); c.fill(); c.stroke();
  if (!lod) {
    c.fillStyle = SK.s; c.beginPath(); c.moveTo(12.4, 4.8); c.quadraticCurveTo(15.4, 5, 16.2, 3.6); c.lineTo(13.4, 3.4); c.closePath(); c.fill();
    c.strokeStyle = SK.h; c.lineWidth = 0.8 * ow; c.beginPath(); c.moveTo(11.8, -2.6); c.lineTo(15, 1.8); c.stroke();
    c.fillStyle = '#2a1410'; c.beginPath(); c.arc(13.8, 4, 0.6, 0, A_TAU); c.fill();
    c.strokeStyle = SK.s; c.lineWidth = 0.9 * ow; c.beginPath(); c.moveTo(11.2, 5.6); c.quadraticCurveTo(7.6, 5.8, 6.8, 8.2); c.stroke();
  }
  // mustache
  if (look.mustache) {
    c.fillStyle = HR.b; ol(1.6); c.beginPath(); c.moveTo(5.6, 4.6); c.quadraticCurveTo(10.8, 2.6, 15.6, 5.4); c.quadraticCurveTo(15.8, 7.6, 14.4, 8); c.quadraticCurveTo(11, 6.4, 5.8, 7); c.closePath(); c.fill(); c.stroke();
    if (!lod) { c.strokeStyle = HR.h; c.lineWidth = 0.7 * ow; c.beginPath(); c.moveTo(7, 4.8); c.lineTo(13, 4.8); c.moveTo(8, 6); c.lineTo(14, 6.4); c.stroke(); }
  }
  // mouth
  if (o.gag) { c.fillStyle = '#cfcfd4'; ol(1.4); c.fillRect(5.5, 4.8, 9, 5.4); c.strokeRect(5.5, 4.8, 9, 5.4); c.strokeStyle = '#9a9aa4'; c.lineWidth = 0.8 * ow; c.beginPath(); c.moveTo(5.5, 7.5); c.lineTo(14.5, 7.5); c.stroke(); }
  else if (o.mouth > 0.1) {
    const m = Math.min(1, o.mouth), ry = 1.2 + 2.8 * m;
    c.fillStyle = '#5a1010'; ol(1.6); c.beginPath(); c.ellipse(9.4, 8.6, 3.3, ry, 0, 0, A_TAU); c.fill(); c.stroke();
    c.save(); c.beginPath(); c.ellipse(9.4, 8.6, 3.3, ry, 0, 0, A_TAU); c.clip();
    c.fillStyle = '#f4f4f0'; c.fillRect(5.8, 8.6 - ry, 7.2, 1.6);
    c.fillStyle = '#c4505a'; c.beginPath(); c.ellipse(9.8, 8.6 + ry, 3, ry * 0.6, 0, 0, A_TAU); c.fill();
    c.restore();
  } else if (!look.beard || look.mustache) {
    ol(1.6); c.beginPath();
    if (o.smile) { c.moveTo(6.6, 7.6); c.quadraticCurveTo(9.8, 10.6, 12.2, 6.6); }
    else if (o.brow >= 0.9) { c.moveTo(6.8, 8.8); c.lineTo(12, 8); c.moveTo(11.6, 8); c.lineTo(12.2, 9.4); }
    else if (o.brow > 0.2) { c.moveTo(7, 8.4); c.quadraticCurveTo(10, 9.2, 12.2, 7.8); }
    else { c.moveTo(7.5, 8.2); c.lineTo(12, 8.2); }
    c.stroke();
    if (!lod && !look.mustache) { c.strokeStyle = SK.s; c.lineWidth = 1 * ow; c.beginPath(); c.moveTo(8, 10.2); c.quadraticCurveTo(10, 11, 11.8, 10); c.stroke(); }
    if ((look.bulk || 1) < 0.95 && look.sleeves === 'none') { c.strokeStyle = '#d02a50'; c.lineWidth = 1.8 * ow; c.beginPath(); c.moveTo(7.6, 8.6); c.lineTo(12, 8.2); c.stroke(); }
  } else {
    ol(1.5); c.beginPath(); c.moveTo(7, 8.6); c.lineTo(12, 8.2); c.stroke();
  }
  // cigar
  if (look.cigar) {
    c.strokeStyle = OUT; c.lineWidth = 5.6; c.beginPath(); c.moveTo(10, 8.6); c.lineTo(22, 4.4); c.stroke();
    c.strokeStyle = '#7a4a22'; c.lineWidth = 3.4; c.stroke();
    c.strokeStyle = '#4e2e14'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(10.4, 9.4); c.lineTo(21.6, 5.4); c.stroke();
    c.strokeStyle = '#c02020'; c.lineWidth = 3.4; c.beginPath(); c.moveTo(14, 7.2); c.lineTo(15.2, 6.8); c.stroke();
    c.strokeStyle = '#d8b040'; c.lineWidth = 3.4; c.beginPath(); c.moveTo(15.4, 6.7); c.lineTo(16, 6.5); c.stroke();
    const pulse = 0.75 + 0.25 * Math.sin(an * 0.15);
    c.fillStyle = '#9a9a9e'; c.beginPath(); c.arc(22.6, 4.1, 2.2, 0, A_TAU); c.fill();
    c.fillStyle = '#ff7a20'; c.beginPath(); c.arc(23.2, 3.9, 1.7, 0, A_TAU); c.fill();
    c.globalCompositeOperation = 'lighter'; a_glowAt(c, '#ff8a20', 23.2, 3.9, 7 + pulse * 2, pulse); c.globalCompositeOperation = 'source-over';
    if (!lod) for (let i = 0; i < 3; i++) { const t = ((an * 0.025 + i / 3) % 1); c.fillStyle = 'rgba(210,210,215,' + (0.38 * (1 - t)) + ')'; c.beginPath(); c.arc(23 + t * 6 + Math.sin(t * 6 + i) * 3, 2 - t * 22, 1.8 + t * 4, 0, A_TAU); c.fill(); }
  }
  // ---- front hair ----
  const hline = () => { c.quadraticCurveTo(-3.6, 1.6, -2.4, -3.6); c.quadraticCurveTo(2.6, -5.4, 5.6, -7.8); c.quadraticCurveTo(8.4, -9.2, 10.6, -7.4); };
  if (hs === 'short' || hs === 'pony' || hs === 'long') {
    hairLayer(() => { c.beginPath(); c.moveTo(10.6, -7.4); c.bezierCurveTo(10.4, -16.8, 0, -18.4, -8, -15); c.bezierCurveTo(-14.6, -12.4, -15.2, -2, -12.8, 6.2); c.lineTo(-8.6, 9.4); c.lineTo(-7.4, 3.2); hline(); c.closePath(); });
    if (!lod) { streak([-10, -11, -5, -16, 2, -14.8]); streak([-12, -4, -12.6, -9, -9.5, -12.6], 1); }
  } else if (hs === 'slick') {
    hairLayer(() => { c.beginPath(); c.moveTo(11, -7); c.bezierCurveTo(10.8, -18, 0, -20, -9, -15.6); c.bezierCurveTo(-15.4, -12.6, -15.4, -2, -13, 6.4); c.lineTo(-8.6, 9.6); c.lineTo(-7.4, 3.2); c.quadraticCurveTo(-3.6, 1.6, -2.4, -3.8); c.quadraticCurveTo(2.6, -5.6, 6.4, -6.6); c.lineTo(8, -8.6); c.quadraticCurveTo(9.4, -8.4, 11, -7); c.closePath(); });
    if (!lod) { streak([-9, -9, -3, -16.5, 6, -13.6], 1.4); streak([-11, -5, -6, -13, 2, -15.6], 1); streak([-1, -15.4, 4, -16.4, 8, -12.6], 1); }
  } else if (hs === 'flat') {
    hairLayer(() => { c.beginPath(); c.moveTo(10.8, -7.8); c.lineTo(10.4, -20); c.quadraticCurveTo(9.8, -22, 7, -22); c.lineTo(-9, -22); c.quadraticCurveTo(-12.6, -21.6, -13.4, -18); c.lineTo(-14.4, -3); c.lineTo(-12.8, 6.2); c.lineTo(-8.6, 9.4); c.lineTo(-7.4, 3.2); hline(); c.closePath(); });
    c.fillStyle = cc.hairA; c.beginPath(); c.ellipse(-9.4, 3, 4.6, 7.4, 0.1, 0, A_TAU); c.fill();   // faded sides
    if (!lod) { streak([-10, -19.4, -2, -21, 7, -19.8], 1.3); c.strokeStyle = HR.s; c.lineWidth = 0.8 * ow; c.beginPath(); c.moveTo(-10, -16); c.lineTo(8, -16.4); c.moveTo(-10.4, -11); c.lineTo(8.6, -11.6); c.stroke(); }
  } else if (hs === 'mohawk') {
    c.save(); skull(); c.clip(); c.fillStyle = cc.hairA; c.beginPath(); c.ellipse(-3, -7, 12, 7, 0, 0, A_TAU); c.fill(); c.restore();
    hairLayer(() => { c.beginPath(); c.moveTo(8.4, -9.6); c.lineTo(9, -20.6); c.lineTo(5, -14.6); c.lineTo(3.6, -24); c.lineTo(-0.2, -15.4); c.lineTo(-2.6, -24.4); c.lineTo(-5.4, -15); c.lineTo(-8, -22.4); c.lineTo(-9.8, -13); c.lineTo(-12, -17); c.lineTo(-12.2, -6); c.lineTo(-6, -9.5); c.quadraticCurveTo(0, -11.4, 8.4, -9.6); c.closePath(); });
    if (!lod) { c.strokeStyle = HR.h; c.lineWidth = 1.1 * ow; c.beginPath(); c.moveTo(hx(2.4), -22); c.lineTo(hx(3.8), -15.6); c.moveTo(hx(-3.4), -22.6); c.lineTo(hx(-1.2), -15.6); c.moveTo(hx(-9), -20.6); c.lineTo(hx(-9.6), -14); c.stroke(); }
  } else if (hs === 'bald') {
    c.save(); skull(); c.clip(); c.fillStyle = cc.hairA; c.beginPath(); c.ellipse(-8.4, 0.5, 4.2, 7.2, 0, 0, A_TAU); c.ellipse(-3, -11.4, 9, 2.6, 0, 0, A_TAU); c.fill(); c.restore();
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.beginPath(); c.ellipse(hx(-2.4), -9, 4.6, 2.2, hx(-0.3), 0, A_TAU); c.fill();
  }
  // ---- headband / bandana ----
  const bandCol = look.band || '#d42a2a';
  if (look.band && look.bandana) {
    c.save(); c.beginPath(); c.arc(0, -1, R + 2.2, 0, A_TAU); c.clip();
    c.fillStyle = look.band; c.beginPath(); c.moveTo(-16, -2.6); c.quadraticCurveTo(0, -8, 12.8, -9.6); c.lineTo(12.8, -22); c.lineTo(-16, -22); c.closePath(); c.fill();
    c.fillStyle = a_sh(bandCol, -0.3); c.beginPath(); c.moveTo(sd * 3, -24); c.quadraticCurveTo(sd * 5, -14, sd * 12, -9); c.lineTo(sd * 16, -9); c.lineTo(sd * 16, -24); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.6)'; for (const q of [[-8, -10], [-1, -12.5], [5, -12], [-5, -6.4], [1, -8]]) { c.beginPath(); c.arc(q[0], q[1], 1.1, 0, A_TAU); c.fill(); }
    c.restore();
    c.strokeStyle = OUT; c.lineWidth = 1.7 * ow; c.beginPath(); c.moveTo(-13.4, -3); c.quadraticCurveTo(0, -8.4, 12.4, -9.8); c.stroke();
    a_bandTails(c, look.band, sway, mv, ow);
  } else if (look.band) {
    c.save(); c.beginPath(); c.arc(0, -1, R + 2.2, 0, A_TAU); c.clip();
    c.fillStyle = bandCol; c.beginPath(); c.moveTo(-16, -8.2); c.quadraticCurveTo(0, -13, 14, -11.8); c.lineTo(14, -6.8); c.quadraticCurveTo(0, -8, -16, -3.4); c.closePath(); c.fill();
    c.fillStyle = a_sh(bandCol, -0.32); c.beginPath(); c.moveTo(-16, -5.4); c.quadraticCurveTo(0, -9.6, 14, -8.6); c.lineTo(14, -6.8); c.quadraticCurveTo(0, -8, -16, -3.4); c.closePath(); c.fill();
    c.strokeStyle = a_sh(bandCol, 0.4); c.lineWidth = 0.9 * ow; c.beginPath(); c.moveTo(hx(-10), -10.8); c.quadraticCurveTo(hx(-3), -12.6, hx(5), -12.2); c.stroke();
    c.restore();
    c.strokeStyle = OUT; c.lineWidth = 1.3 * ow; c.beginPath(); c.moveTo(-13.6, -8.2); c.quadraticCurveTo(0, -13, 12.8, -11.8); c.moveTo(-13.6, -3.6); c.quadraticCurveTo(0, -8, 12.8, -6.8); c.stroke();
    if (hs !== 'pony') a_bandTails(c, look.band, sway, mv, ow);
  }
  // ---- hats ----
  if (look.hat === 'fedora') {
    c.save(); c.translate(1, -9); c.rotate(-0.06); a_hatFed(c, look.hatCol || '#222222', ow, lx, look.tie || '#6a6a72', lod); c.restore();
  } else if (look.hat === 'cap') {
    a_hatCap(c, look.hatCol || '#222222', ow, lx, lod);
  }
}
function a_bandTails(c, col, sway, mv, ow) {
  mv = mv || 0; ow = ow || 1;
  c.fillStyle = col; c.strokeStyle = OUT; c.lineWidth = 1.4 * ow; c.lineJoin = 'round';
  const s = sway - mv * 1.6;
  c.beginPath(); c.moveTo(-11.5, -9); c.quadraticCurveTo(-18, -7 + s, -23 + s * 0.3, -2 + s * 1.3); c.lineTo(-20.5, -0.5 + s * 1.1); c.quadraticCurveTo(-16, -4.5 + s * 0.6, -11.5, -6); c.closePath(); c.fill(); c.stroke();
  c.beginPath(); c.moveTo(-11.5, -8); c.quadraticCurveTo(-17, -12 - s * 0.6, -22 + s * 0.3, -10 - s); c.lineTo(-21, -7.5 - s); c.quadraticCurveTo(-16, -9 - s * 0.3, -11.5, -6.6); c.closePath(); c.fill(); c.stroke();
}
function a_hatFed(c, col, ow, lx, band, lod) {
  const S = a_setC(col), sd = -lx, hx = x => (lx < 0 ? x : -x), bc = a_setC(band);
  c.lineJoin = 'round'; c.lineCap = 'round';
  c.fillStyle = S.d; c.beginPath(); c.ellipse(0, 0.9, 19.4, 5.4, 0, 0, A_TAU); c.fill();
  c.fillStyle = S.b; c.beginPath(); c.ellipse(0, 0, 19, 5, 0, 0, A_TAU); c.fill(); c.strokeStyle = OUT; c.lineWidth = 1.8 * ow; c.stroke();
  const crown = () => { c.beginPath(); c.moveTo(-10.4, -1); c.lineTo(-9, -12); c.quadraticCurveTo(-4.5, -16.2, 0, -13); c.quadraticCurveTo(4.5, -16.2, 9, -12); c.lineTo(10.6, -1); c.closePath(); };
  crown(); c.fillStyle = S.b; c.fill();
  c.save(); crown(); c.clip();
  c.fillStyle = S.s; c.beginPath(); c.moveTo(sd > 0 ? 1 : -11, -17); c.lineTo(sd > 0 ? 12 : 0, -17); c.lineTo(sd > 0 ? 12 : 0, 1); c.lineTo(sd > 0 ? 1 : -11, 1); c.closePath(); c.fill();
  c.fillStyle = bc.b; c.fillRect(-11, -5.2, 22, 4.4); c.fillStyle = bc.s; c.fillRect(-11, -2.6, 22, 1.8);
  c.restore();
  crown(); c.strokeStyle = OUT; c.lineWidth = 1.8 * ow; c.stroke();
  if (!lod) {
    c.strokeStyle = S.d; c.lineWidth = 1 * ow; c.beginPath(); c.moveTo(0, -13); c.lineTo(0, -9); c.stroke();
    c.strokeStyle = S.h; c.lineWidth = 1.1 * ow; c.beginPath(); c.moveTo(hx(-7.6), -11); c.lineTo(hx(-8.8), -6.2); c.stroke();
    c.beginPath(); if (lx < 0) c.arc(0, 0, 18, 0.9 * A_PI, 1.1 * A_PI); else c.arc(0, 0, 18, -0.1 * A_PI, 0.1 * A_PI); c.stroke();
  }
}
function a_hatCap(c, col, ow, lx, lod) {
  const S = a_setC(col), sd = -lx, hx = x => (lx < 0 ? x : -x);
  c.lineJoin = 'round'; c.lineCap = 'round';
  const dome = () => { c.beginPath(); c.ellipse(0, -4.6, 13.9, 12.8, 0, A_PI, 0); c.closePath(); };
  dome(); c.fillStyle = S.b; c.fill();
  c.save(); dome(); c.clip(); c.fillStyle = S.s; c.fillRect(sd > 0 ? 3 : -15, -20, 12, 18); c.restore();
  dome(); c.strokeStyle = OUT; c.lineWidth = 2 * ow; c.stroke();
  if (!lod) {
    c.strokeStyle = S.d; c.lineWidth = 0.9 * ow; c.beginPath(); c.moveTo(0.4, -17.2); c.quadraticCurveTo(7, -13, 9.2, -5); c.moveTo(0.4, -17.2); c.quadraticCurveTo(-5, -13, -8.4, -5); c.stroke();
    c.strokeStyle = S.h; c.lineWidth = 1.1 * ow; c.beginPath(); c.moveTo(hx(-9), -11); c.quadraticCurveTo(hx(-6), -15.4, hx(-1), -16.4); c.stroke();
    c.fillStyle = S.h; c.beginPath(); c.arc(0.4, -17.2, 1.7, 0, A_TAU); c.fill();
  }
  c.fillStyle = S.d; c.fillRect(-14, -5.4, 28, 1.6);
  c.fillStyle = S.s; c.beginPath(); c.moveTo(7, -8); c.bezierCurveTo(14, -8.4, 21, -7, 23, -4); c.quadraticCurveTo(21.4, -1.6, 17, -2); c.lineTo(6.6, -2.8); c.closePath(); c.fill();
  c.strokeStyle = OUT; c.lineWidth = 1.8 * ow; c.stroke();
  c.fillStyle = S.b; c.beginPath(); c.moveTo(7, -8); c.bezierCurveTo(14, -8.4, 21, -7, 23, -4); c.quadraticCurveTo(15, -5.4, 7, -5.4); c.closePath(); c.fill();
  if (!lod) { c.strokeStyle = S.h; c.lineWidth = 0.9 * ow; c.beginPath(); c.moveTo(9, -7.4); c.bezierCurveTo(14, -7.6, 19, -6.8, 21, -4.8); c.stroke(); }
}

// HUD portrait: head only, centred at (x, y), scale s
function drawHead(c, look, x, y, s) {
  c.save(); c.translate(x, y); c.scale(s || 1, s || 1);
  a_head(c, look || a_defLook(), { anim: a_T(), brow: 0.35, mouth: 0, eyes: 'open', smile: 0, gag: false, scared: false, lx: -1, ow: 1, sway: 0, mv: 0, pain: 0, lod: false });
  c.restore();
}
