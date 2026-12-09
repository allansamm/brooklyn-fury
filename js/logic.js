'use strict';
// =====================================================================
// BROOKLYN FURY - logic.js
// Gameplay: world, fighters, combat, AI, waves, items, particles.
// Private helpers are prefixed l_ . Public names are listed in SPEC.md.
// Extra fields on world that art/ui may read: w.over, w.clearing, w.introActive,
//   w.winT, w.fightT, w.slow (ticks of slow motion left), w.gunCd.
// =====================================================================

const L_ATK = {
  throw: { wind: 0, act: 1, rec: 14, pose: 'upper', snd: 'heavy', noHit: true },
  // slide kick (block + kick): low slide along the ground that sweeps enemies off their feet
  slide: { wind: 3, act: 16, rec: 12, dmg: 22, r0: -10, r1: 72, kd: true, push: 3, pose: 'slide', snd: 'kick' },
  // weapon throw (block + punch while armed): the weapon flies forward as a projectile
  wthrow: { wind: 6, act: 1, rec: 12, pose: 'cross', snd: 'swing', noHit: true },
  bsuper: { wind: 16, act: 1, rec: 24, pose: 'jkick', noHit: true } // Alex's AZURE CYCLONE
};
// Alex's super is half the hero's flame punch: half the reach (100 x 40 instead of 200 x 80)
// and half the damage (grunts lose half their health instead of a KO, minis 1/6, bosses 1/12)
const BOT_SUPER = { rx: 100, ry: 40, cd: 600 };
const L_THROW_DMG = { bat: 40, knife: 32, sword: 50 };
// solid props: [half width, half depth]
const L_SOLID = { table: [46, 16], can: [14, 10], box: [16, 10], booth: [18, 12], hydrant: [11, 8], crate: [22, 12], barrel: [16, 10] };
let l_uid = 1;

// ---------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------
const l_isHuman = f => !!f && (f.ctrl === 'p1' || f.ctrl === 'p2');
// hit-sound flavour from the damage options (bat = heavy weapon swing, bullets = gun impact)
const l_hitType = (o, dflt) => o.bullet ? 'gun' : (o.snd === 'heavy' && o.weapon) ? 'bat' : (o.snd || dflt);
// pain grunt / KO yell, at most one grunt per fighter per 12 ticks (KO yell always plays)
function l_voice(w, f, kind) {
  const n = w.frame | 0;
  if (kind !== 'ko' && f.vcT != null && n - f.vcT < 12 && n >= f.vcT) return;
  f.vcT = n; Sound.voice(f, kind);
}
const l_liveHeroes = w => w.fighters.filter(f => f.team === 'hero' && !f.dead && !f.out);
const l_liveEnemies = w => w.fighters.filter(f => f.team === 'enemy' && !f.dead);
const l_humans = w => w.fighters.filter(f => l_isHuman(f));
function l_nearest(list, f) {
  let b = null, bd = 1e9;
  for (const o of list) { const d = Math.abs(o.x - f.x) + Math.abs(o.y - f.y) * 2; if (d < bd) { bd = d; b = o; } }
  return b || list[0] || null; // never null for a non-empty list, even if a position went NaN
}
function l_steer(f, tx, ty, spd) {
  const ex = tx - f.x, ey = ty - f.y;
  f.vx = Math.abs(ex) < 2 ? 0 : clamp(ex, -spd, spd);
  f.vy = Math.abs(ey) < 2 ? 0 : clamp(ey, -spd * 0.62, spd * 0.62);
  return Math.abs(ex) + Math.abs(ey);
}
function l_setMove(f, mv) {
  const s = mv ? 'walk' : 'idle';
  if (f.state !== s) { f.state = s; f.st = 0; }
}
function l_syncLives(f) { if (game && game.lives && (f.ctrl === 'p1' || f.ctrl === 'p2')) game.lives[f.ctrl] = f.lives; }
function l_msg(w, text, sub, dur, col) { w.msgs.push({ text, sub: sub || '', t: 0, dur: dur || 100, col: col || '#ffd84a' }); }

// ---------------------------------------------------------------------
// state machine core
// ---------------------------------------------------------------------
function setState(f, s) {
  f.state = s; f.st = 0;
  if (s !== 'attack') { f.atk = null; f.jk = 0; if (f.chainT > 900) f.chainT = 0; }
}
function hittable(f) {
  return !!f && !f.dead && !f.out && f.inv <= 0 && f.imm <= 0 &&
    f.state !== 'fall' && f.state !== 'down' && f.state !== 'out' && f.state !== 'win';
}

function makeFighter(o) {
  const f = Object.assign({
    id: l_uid++, x: 0, y: 450, z: 0, vx: 0, vy: 0, vz: 0, facing: 1, hp: 100, maxHp: 0, lag: -1,
    state: 'idle', st: 0, anim: 0, team: 'enemy', kind: 'thug', name: '', label: '', look: lookOf({}),
    scale: 1, flash: 0, inv: 0, weapon: null, wdur: 0, atk: null, jk: 0, kneeT: 0, dead: false, out: false,
    ctrl: undefined, lives: 0, flameCd: 0, boss: false, mini: false, phase2: false, casual: false, deadT: 0,
    // internal
    speed: 2, dmgMul: 1, imm: 0, cd: 0, role: 'circle', poise: 0, hitCnt: 0, hitDecay: 0, hurtDur: 16,
    blockDur: 18, blockCd: 0, grab: null, grabbedBy: null, grabT: 0, kneeN: 0, kneeP: false,
    chainN: 0, chainT: 0, bufP: 0, bufK: 0, bufJ: 0, bufF: 0, jkUsed: false, pushT: 0, bounced: false,
    thrown: false, thrower: null, thrownHit: [], aiT: 0, cside: 1, cdist: 200, cyo: 0, botLeft: 0,
    reviveTarget: null, enter: false, hench: false, roarKind: '', chargeHit: false, chargeDir: 1, ai: null
  }, o);
  if (!f.maxHp) f.maxHp = f.hp;
  if (f.lag < 0) f.lag = f.hp;
  return f;
}

function makeHero(id, ctrl) {
  const H = HEROES[id] || HEROES.danny;
  let lives = 0;
  if (ctrl !== 'bot') lives = (game && game.lives && game.lives[ctrl] != null) ? game.lives[ctrl] : 3;
  return makeFighter({
    kind: id, name: H.name, label: ctrl === 'bot' ? 'BOT' : String(ctrl).toUpperCase(), team: 'hero',
    look: H.look, hp: 70, maxHp: 70, speed: H.speed, dmgMul: H.dmg, ctrl, lives, facing: 1
  });
}

function spawnEnemy(w, type, side) {
  const d = ENEMIES[type]; if (!d) return null;
  if (!side) side = w.camX < 100 ? 1 : (Math.random() < 0.5 ? -1 : 1);
  const hp = d.boss ? Math.round(d.hp * diff().bossHp) : d.hp;
  const f = makeFighter({
    kind: type, name: d.name || pick(NAMES), label: d.label, team: 'enemy', look: d.look(), hp, maxHp: hp,
    scale: d.scale || 1, weapon: d.weapon || null, wdur: d.weapon ? 99 : 0, boss: !!d.boss, mini: !!d.mini,
    speed: d.speed, x: side < 0 ? w.camX - 60 : w.camX + W + 60, y: rand(YMIN + 12, YMAX - 12),
    facing: side < 0 ? 1 : -1, state: 'walk', cd: randi(30, 80), ai: d.ai || null, cside: side
  });
  f.cdist = rand(170, 260); f.cyo = rand(-60, 60);
  w.fighters.push(f);
  return f;
}

// ---------------------------------------------------------------------
// world creation and props
// ---------------------------------------------------------------------
function createWorld(st, idx) {
  const w = {
    st, idx, len: st.len, camX: 0, lock: null, waveIdx: 0, curWave: null, spawnQ: [], spawnT: 0,
    fighters: [], props: [], items: [], parts: [], bullets: [], floats: [], msgs: [],
    frame: 0, time: 0, rnd: rng((idx | 0) * 7919 + 101), shake: 0, freeze: 0, slow: 0, flash: 0,
    flashCol: 'rgba(255,140,40,', combo: null, lastHit: null, goT: 0, done: false, reviveUsed: false,
    bossDown: false, bg: {}, amb: {},
    over: false, clearing: false, clearT: 0, introActive: false, winT: 0, fightT: 0, gunCd: 0
  };
  if (typeof genBackground === 'function') genBackground(w);
  genProps(w);
  return w;
}

function genProps(w) {
  const st = w.st, r = rng(((w.idx | 0) + 1) * 7331 + st.len * 3 + 17);
  const R = (a, b) => a + r() * (b - a), RI = (a, b) => Math.floor(R(a, b + 1));
  const PK = a => a[Math.floor(r() * a.length)];
  const mk = (type, x, y, extra) => Object.assign({ type, x, y, breakable: false, hp: 0, maxHp: 0, food: null, umbrella: false, shakeT: 0, spray: 0, broken: false }, extra || {});
  const P = w.props;
  // lamps
  if (st.arena) { P.push(mk('lamp', 150, 379)); P.push(mk('lamp', 810, 379)); }
  else for (let x = RI(200, 300); x < w.len - 80; x += RI(380, 500)) P.push(mk('lamp', x, 379));
  // tables
  const tx = st.tables || [];
  for (const x of tx) {
    const food = r() < 0.35 ? PK(['pizza', 'steak']) : PK(['hotdog', 'pretzel']);
    P.push(mk('table', x, RI(410, 470), { food, umbrella: r() < 0.6 }));
  }
  // breakables
  if (!st.arena) {
    const kinds = (st.theme === 'docks' || st.theme === 'harbor') ? ['crate', 'barrel', 'can'] : st.theme === 'beach' ? ['can', 'crate', 'box'] : ['can', 'box', 'booth', 'hydrant'];
    for (let x = RI(300, 420); x < w.len - 160; x += RI(260, 520)) {
      if (tx.some(t => Math.abs(t - x) < 100)) continue;
      const hp = RI(2, 3);
      P.push(mk(PK(kinds), x, RI(395, 500), { breakable: true, hp, maxHp: hp }));
    }
  }
  // decals
  if (st.theme === 'city') { const n = RI(3, 4); for (let i = 0; i < n; i++) P.push(mk('manhole', R(300, Math.max(400, w.len - 300)), R(420, 480))); }
  if (st.tod === 'night') { const n = RI(5, 8); for (let i = 0; i < n; i++) P.push(mk('puddle', R(100, w.len - 100), R(400, 500))); }
  // Leo in the final story stage
  if (!st.arena && (st.waves || []).some(v => v.boss)) P.push(mk('leo', w.len - 140, 388));
}

// ---------------------------------------------------------------------
// particles, floats, score
// ---------------------------------------------------------------------
function addPart(w, o) {
  if (w.parts.length > 700) return null;
  const p = Object.assign({ type: 'dot', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 20, max: 0, size: 3, grow: 0, color: '#ffffff', rot: 0, vr: 0, word: '' }, o);
  if (!p.max) p.max = p.life;
  w.parts.push(p);
  return p;
}
function floatText(w, x, y, z, text, col, size) {
  w.floats.push({ x, y, z, text, col: col || '#ffffff', size: size || 18, t: 0, life: 50 });
}
function addScore(n) {
  if (!game) return;
  game.score += n;
  if (game.mode !== 'story') return;
  while (game.score >= game.nextLife) {
    game.nextLife += 20000;
    const w = world; if (!w) continue;
    const hs = l_humans(w);
    const h = hs.find(q => !q.out) || hs[0];
    if (h) { h.lives++; l_syncLives(h); floatText(w, h.x, h.y, 120, '1UP!', '#7dff8a', 26); }
    Sound.play('oneup');
  }
}
function l_sparks(w, x, y, z, n, col, spd) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), s = rand(1.5, spd || 5);
    addPart(w, { type: 'spark', x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.3, vz: Math.sin(a) * s * 0.6 + 1.5, g: 0.2, life: randi(10, 18), size: rand(2, 4), color: col || '#ffe9a0' });
  }
}
function l_hitFx(w, t, heavy, dir) {
  const z = (t.z || 0) + 52 * t.scale, x = t.x - dir * 8;
  addPart(w, { type: 'star', x, y: t.y + 1, z, life: 8, size: heavy ? 30 : 20, rot: rand(0, 6.28) });
  l_sparks(w, x, t.y, z, heavy ? 8 : 4, '#ffe9a0', heavy ? 6 : 4);
  if (heavy) addPart(w, { type: 'pow', x: x + dir * 12, y: t.y + 2, z: z + 24, vz: 0.4, life: 22, size: 34, word: pick(['POW!', 'BAM!', 'WHAM!', 'BAP!']) });
}
function l_dust(w, x, y) {
  for (let i = 0; i < 3; i++) addPart(w, { type: 'smoke', x: x + rand(-8, 8), y, z: 4, vx: rand(-1, 1), vz: 0.4, life: 24, size: 8, grow: 0.6, color: '#cfcfcf' });
}
function l_debris(w, x, y, color, n) {
  for (let i = 0; i < n; i++) addPart(w, { type: 'debris', x, y, z: rand(10, 40), vx: rand(-3, 3), vy: rand(-1, 1), vz: rand(2, 6), g: 0.35, life: randi(40, 70), size: rand(3, 6), rot: rand(0, 6), vr: rand(-0.4, 0.4), color });
}
function l_flameFx(w, f) {
  for (let i = 0; i < 46; i++) {
    const a = rand(0, Math.PI * 2), s = rand(2, 10);
    addPart(w, { type: 'flame', x: f.x, y: f.y + rand(-6, 6), z: rand(20, 70), vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.25, vz: rand(-0.5, 2.5), g: -0.02, life: randi(26, 44), size: rand(16, 34), grow: -0.45, color: '#ffb030' });
  }
  addPart(w, { type: 'ring', x: f.x, y: f.y, z: 40, life: 24, size: 20, grow: 9, color: '#ffd070' });
  // extra fire: a bigger fireball core, a column shooting up from the hero, and a wave rolling along the ground
  for (let i = 0; i < 26; i++) {
    const a = rand(0, Math.PI * 2), s = rand(1, 5);
    addPart(w, { type: 'flame', x: f.x + f.facing * 20, y: f.y, z: (f.z || 0) + 60 + rand(-20, 20), vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.2, vz: Math.sin(a) * s * 0.5, g: -0.04, life: randi(30, 50), size: rand(26, 44), grow: -0.6, color: '#ffb030' });
  }
  for (let i = 0; i < 18; i++) {
    addPart(w, { type: 'flame', x: f.x + rand(-14, 14), y: f.y + rand(-4, 4), z: rand(0, 30), vx: rand(-0.6, 0.6), vz: rand(3, 7), g: -0.03, life: randi(28, 46), size: rand(16, 30), grow: -0.45, color: '#ffb030' });
  }
  for (const dir of [-1, 1]) for (let i = 0; i < 16; i++) {
    addPart(w, { type: 'flame', x: f.x + dir * rand(10, 40), y: clamp(f.y + rand(-18, 18), YMIN, YMAX), z: rand(2, 14), vx: dir * rand(3, 8), vy: rand(-0.5, 0.5), vz: rand(0.2, 1.4), g: -0.01, life: randi(22, 40), size: rand(14, 26), grow: -0.4, color: '#ff8a20' });
  }
  // lightning: bolts rain down from the sky around the blast, plus an electric ring
  for (let i = 0; i < 6; i++) {
    const tx = f.x + rand(-170, 170), ty = clamp(f.y + rand(-30, 30), YMIN, YMAX);
    addPart(w, { type: 'bolt', x: tx + rand(-40, 40), y: ty, z: 300 + rand(0, 60), tx, ty, tz: rand(0, 30), life: randi(10, 16), size: 2 });
  }
  addPart(w, { type: 'bolt', x: f.x, y: f.y, z: 340, tx: f.x + f.facing * 20, ty: f.y, tz: f.z + 80, life: 14, size: 3 });
  addPart(w, { type: 'ring', x: f.x, y: f.y, z: 40, life: 18, size: 30, grow: 12, color: '#9fd4ff' });
  addPart(w, { type: 'ring', x: f.x, y: f.y, z: 40, life: 34, size: 10, grow: 6, color: '#ff7a30' });
  for (let i = 0; i < 12; i++) addPart(w, { type: 'smoke', x: f.x + rand(-60, 60), y: f.y + rand(-20, 20), z: rand(20, 80), vx: rand(-1, 1), vz: rand(0.5, 1.5), life: 50, size: 14, grow: 0.8, color: '#777777' });
  l_sparks(w, f.x, f.y, 50, 12, '#ffcc66', 9);
}

function l_updateFx(w) {
  for (let i = w.parts.length - 1; i >= 0; i--) {
    const p = w.parts[i];
    p.x += p.vx; p.y += p.vy; p.z += p.vz; p.vz -= p.g; p.rot += p.vr; p.size += p.grow;
    if (p.z < 0) {
      p.z = 0;
      if (p.type === 'debris' || p.type === 'drop' || p.type === 'heart') { p.vz = -p.vz * 0.45; p.vx *= 0.7; p.vy *= 0.7; if (Math.abs(p.vz) < 0.6) p.vz = 0; }
      else { p.vz = 0; p.vx *= 0.85; p.vy *= 0.85; p.vr *= 0.8; }
    }
    p.life--;
    if (p.life <= 0 || (p.grow < 0 && p.size <= 0.5)) w.parts.splice(i, 1);
  }
  for (let i = w.floats.length - 1; i >= 0; i--) {
    const q = w.floats[i]; q.t++; q.z += 0.5;
    if (q.t >= q.life) w.floats.splice(i, 1);
  }
}

// ---------------------------------------------------------------------
// items
// ---------------------------------------------------------------------
function l_dropItem(w, x, y, kind, sub, life, dur) {
  w.items.push({ kind, sub, x, y, z: 18, vz: 4, t: 0, life: life || (kind === 'weapon' ? 900 : 1100), dur });
}
function l_breakDrop(w, p) {
  const r = Math.random(), x = p.x, y = p.y;
  if (r < 0.30) l_dropItem(w, x, y, 'food', pick(['hotdog', 'pretzel']));
  else if (r < 0.45) l_dropItem(w, x, y, 'food', pick(['pizza', 'steak']));
  else if (r < 0.58) l_dropItem(w, x, y, 'points', pick(['wallet', 'watch']));
  else if (r < 0.63) l_dropItem(w, x, y, 'oneup', null);
  else if (r < 0.71) l_dropItem(w, x, y, 'energy', null);
  else if (r < 0.80) l_dropItem(w, x, y, 'weapon', 'bat');
}
function l_eatFood(w, f, key) {
  const F = FOOD[key]; if (!F) return;
  f.hp = Math.min(f.maxHp, f.hp + F.pct * f.maxHp / 100);
  setState(f, 'eat'); f.vx = 0; f.vy = 0;
  Sound.play('eat');
  floatText(w, f.x, f.y, 110, '+' + F.pct + '%', '#7dff8a', 20);
  for (let i = 0; i < 3; i++) addPart(w, { type: 'heart', x: f.x + rand(-14, 14), y: f.y, z: 60 + rand(0, 20), vz: 1.6, g: 0.02, life: 40, size: 8, color: '#5dff7a' });
}
function l_takeItem(w, f, it) {
  const i = w.items.indexOf(it); if (i >= 0) w.items.splice(i, 1);
  if (it.kind === 'food') { l_eatFood(w, f, it.sub); return; }
  if (it.kind === 'weapon') {
    if (f.weapon) l_dropItem(w, f.x + rand(-14, 14), f.y, 'weapon', f.weapon, 600, f.wdur);
    f.weapon = it.sub; f.wdur = it.dur || WDUR[it.sub] || 8;
    Sound.play('pickup');
    floatText(w, f.x, f.y, 110, it.sub.toUpperCase(), '#ffe27a', 18);
  }
}
// punch near an item or table: returns true if something was picked up / eaten
function l_tryPickup(w, f) {
  if (f.z > 2) return false;
  let best = null, bd = 1e9;
  for (const it of w.items) {
    if (it.kind !== 'food' && it.kind !== 'weapon') continue;
    if (it.kind === 'food' && f.hp >= f.maxHp - 0.01) continue;
    const dx = Math.abs(it.x - f.x), dy = Math.abs(it.y - f.y);
    if (dx < 34 && dy < 24 && it.z < 14 && dx + dy < bd) { bd = dx + dy; best = it; }
  }
  if (best) { l_takeItem(w, f, best); return true; }
  if (f.hp < f.maxHp - 0.01) {
    for (const p of w.props) {
      if (p.type !== 'table' || !p.food) continue;
      if (Math.abs(p.x - f.x) < 76 && Math.abs(p.y - f.y) < 46) { l_eatFood(w, f, p.food); p.food = null; return true; }
    }
  }
  return false;
}

// ---------------------------------------------------------------------
// damage
// ---------------------------------------------------------------------
function l_registerHit(w, a, t) {
  if (a && (l_isHuman(a) || a.ctrl === 'bot')) w.lastHit = { f: t, t: 180 };
  if (a && l_isHuman(a)) {
    const n = w.combo ? w.combo.n + 1 : 1;
    w.combo = { n, t: 100 };
    addScore(10 * Math.min(n, 10));
  }
}
function l_release(f, thrown) {
  const t = f.grab;
  f.grab = null; f.kneeT = 0; f.kneeP = false;
  if (t) {
    if (t.grabbedBy === f) t.grabbedBy = null;
    if (!thrown && t.state === 'grabbed') { setState(t, 'idle'); t.cd = Math.max(t.cd, 40); }
  }
  if (f.state === 'grab') setState(f, 'idle');
}
function l_knock(w, t, dir, vx, vz) {
  if (t.grabbedBy) { const g = t.grabbedBy; t.grabbedBy = null; l_release(g, true); }
  if (t.grab) l_release(t, false);
  setState(t, 'fall');
  t.facing = -dir; t.vx = dir * vx; t.vy = 0; t.vz = vz; t.z = Math.max(t.z, 1);
  t.bounced = false; t.chainT = 0; t.chainN = 0; t.hitCnt = 0;
}
function l_koEnemy(w, t, a, o) {
  o = o || {};
  t.hp = 0; t.dead = true; t.deadT = 0;
  const dir = o.dir != null ? o.dir : (a ? (sign(t.x - a.x) || a.facing) : 1);
  if (t.state !== 'down') l_knock(w, t, dir, o.big ? 7 : 5, o.big ? 8 : 6.5);
  Sound.play('ko'); l_voice(w, t, 'ko');
  addPart(w, { type: 'pow', x: t.x + dir * 10, y: t.y + 2, z: 90 * t.scale, vz: 0.5, life: 26, size: 40, word: pick(['K.O.!', 'POW!', 'BAM!']) });
  l_sparks(w, t.x, t.y, 50 * t.scale, 8, '#ffe9a0', 6);
  if (a && a.team === 'hero') addScore(t.boss ? 5000 : t.mini ? 1500 : 200);
  if (t.weapon === 'bat' || t.weapon === 'knife' || t.weapon === 'sword') {
    if (Math.random() < 0.6) { l_dropItem(w, t.x + dir * 20, t.y, 'weapon', t.weapon); t.weapon = null; }
  }
  if (t.boss) l_bossKO(w, t);
}
function l_bossKO(w, b) {
  w.freeze = Math.max(w.freeze, 8);
  if (game && game.mode === 'story') {
    if (w.bossDown) return;
    w.bossDown = true; w.slow = 150; w.winT = 200; w.spawnQ = []; w.bullets.length = 0;
    for (const e of w.fighters) {
      if (e.team === 'enemy' && !e.dead && e !== b) { e.dead = true; e.hp = 0; e.weapon = null; l_knock(w, e, sign(e.x - b.x) || 1, 7, 8); }
    }
  } else {
    const alive = w.fighters.some(e => e.team === 'enemy' && e.boss && !e.dead);
    if (!alive && !w.fightT) { w.fightT = 150; w.slow = 80; }
  }
}
// damage to an enemy-team fighter. dmg is absolute hp. o: {kd,push,snd,heavy,weapon,unblockable,dir}
function l_dmgEnemy(w, a, t, dmg, o) {
  o = o || {};
  const dir = o.dir != null ? o.dir : (a ? (sign(t.x - a.x) || a.facing) : 1);
  const def = ENEMIES[t.kind] || {};
  // enemy blocking (RONIN / VIPER)
  if (!o.unblockable && !t.boss && t.state !== 'grabbed' && !t.dead &&
    (t.state === 'block' || ((t.state === 'idle' || t.state === 'walk') && def.block && t.blockCd <= 0 && Math.random() < def.block)) &&
    t.facing === -dir) {
    if (t.state !== 'block') { setState(t, 'block'); t.blockDur = 20; t.blockCd = 60; }
    Sound.hit('block');
    l_sparks(w, t.x - dir * 18, t.y, 50 * t.scale, 4, '#cfe8ff', 4);
    w.freeze = Math.max(w.freeze, 2);
    if (o.weapon) { t.hp -= dmg * 0.3; if (t.hp <= 0) l_koEnemy(w, t, a, { dir, big: true }); }
    return 'blocked';
  }
  t.hp -= dmg; t.flash = 7;
  l_hitFx(w, t, !!(o.heavy || o.kd), dir);
  Sound.hit(l_hitType(o, 'punch'));
  l_registerHit(w, a, t);
  if (t.hp <= 0) { l_koEnemy(w, t, a, { dir, big: !!o.kd }); w.freeze = Math.max(w.freeze, 6); return 'ko'; }
  w.freeze = Math.max(w.freeze, o.kd ? 6 : 3);
  l_voice(w, t, 'hurt');
  t.hitCnt++; t.hitDecay = 55;
  if (t.state === 'grabbed' || t.state === 'roar') return 'hit';
  if (t.boss) {
    t.poise += dmg;
    if (t.poise >= 70 && t.inv <= 0) {
      t.poise = 0;
      if (o.kd) l_knock(w, t, dir, 3, 5);
      else { setState(t, 'hurt'); t.hurtDur = 22; t.vx = dir * 2; }
    }
    return 'hit';
  }
  const thr = t.mini ? 6 : 4;
  const kd = t.mini ? (o.kd && t.hitCnt >= 3) : o.kd;
  if (kd || t.hitCnt >= thr) { l_knock(w, t, dir, 4.5, 6); t.hitCnt = 0; }
  else {
    setState(t, 'hurt'); t.hurtDur = t.mini ? 10 : (o.heavy ? 18 : 16);
    t.facing = -dir; t.vx = dir * (o.push || 2);
  }
  return 'hit';
}
function l_koHero(w, h, dir) {
  h.hp = 0; h.dead = true; h.deadT = 0;
  l_release(h, false);
  l_knock(w, h, dir, 4.5, 6.5);
  Sound.play('ko'); l_voice(w, h, 'ko'); w.freeze = Math.max(w.freeze, 6);
  addPart(w, { type: 'pow', x: h.x + dir * 10, y: h.y + 2, z: 90, vz: 0.5, life: 26, size: 36, word: 'K.O.!' });
  if (l_isHuman(h)) w.combo = null;
}
// damage to a hero. pct is % of maxHp before difficulty. o: {kd,kdChance,push,snd,weapon,bullet,fromX,heavy,unblockable}
function l_dmgHero(w, a, h, pct, o) {
  o = o || {};
  if (!hittable(h)) return 'miss';
  const fromX = a ? a.x : (o.fromX != null ? o.fromX : h.x - h.facing * 50);
  const dir = sign(h.x - fromX) || -h.facing;
  // hit sizes are fixed points on a 100-point scale (punch 1, bat 3 ...), not a share of the
  // hero's max health: heroes have 70 max hp, so they go down about 30% sooner
  // bosses hit for a fixed share of max health: mini-boss 5%, final boss 7%
  const dmg = (a && (a.mini || a.boss)) ? h.maxHp * (a.boss ? 0.07 : 0.05) : pct * diff().dmg;
  const front = (fromX - h.x) * h.facing > 0;
  if (h.state === 'block' && front && !o.unblockable) {
    const m = o.bullet ? 0.5 : (a && a.boss) ? 0.25 : (o.weapon ? 0.3 : 0);
    Sound.hit('block');
    l_sparks(w, h.x + h.facing * 18, h.y, 50 * h.scale, 4, '#cfe8ff', 4);
    h.vx = dir * 2.2; h.flash = 3;
    w.freeze = Math.max(w.freeze, 2);
    if (m > 0) { h.hp -= dmg * m; if (h.hp <= 0) l_koHero(w, h, dir); }
    return 'blocked';
  }
  h.hp -= dmg; h.flash = 8;
  if (h.hp <= 0) { l_hitFx(w, h, true, dir); l_koHero(w, h, dir); return 'ko'; }
  if (h.grab) l_release(h, false);
  if (l_isHuman(h)) w.combo = null;
  const kd = o.kd || (o.kdChance && Math.random() < o.kdChance);
  l_hitFx(w, h, !!(kd || o.heavy), dir);
  Sound.hit(l_hitType(o, 'punch')); l_voice(w, h, 'hurt');
  if (kd) { l_knock(w, h, dir, 4.5, 6.5); w.freeze = Math.max(w.freeze, 6); }
  else {
    setState(h, 'hurt'); h.hurtDur = 14; h.imm = 22; h.vx = dir * (o.push || 2.5); h.facing = -dir;
    w.freeze = Math.max(w.freeze, 3);
  }
  h.chainN = 0; h.chainT = 0;
  return 'hit';
}

// ---------------------------------------------------------------------
// attacks
// ---------------------------------------------------------------------
function l_startAtk(f, name) {
  const A = ATK[name] || L_ATK[name];
  f.atk = { name, t: 0, wind: A.wind, act: A.act, rec: A.rec, pose: A.pose, hits: [] };
  if (A.shoot) f.atk.shoot = A.shoot;
  setState(f, 'attack');
  return f.atk;
}
function l_fireBullet(w, f, pct) {
  w.bullets.push({ x: f.x + f.facing * 38 * f.scale, y: f.y, z: 52 * Math.min(1.2, f.scale), vx: f.facing * 11, life: 120, pct, owner: f });
  l_sparks(w, f.x + f.facing * 44 * f.scale, f.y, 52, 4, '#ffe9a0', 4);
  Sound.play('gun');
}
function l_atkAct(w, f, a, A) {
  if (A.lunge) f.vx = f.facing * A.lunge * 2;
  if (A.weapon && f.weapon !== 'gun') Sound.play('swing');
  if (a.name === 'flame') l_flameBlast(w, f);
  if (a.name === 'bsuper') l_botBlast(w, f);
  if (a.name === 'wthrow') l_throwWeapon(w, f);
  if (A.shoot) l_fireBullet(w, f, A.shoot);
}
function l_hitProp(w, f, p, A, a) {
  a.hits.push(p);
  p.hp--; p.shakeT = 10;
  Sound.play(A.snd || 'punch');
  l_sparks(w, p.x, p.y, 40, 4, '#ffffff', 4);
  if (A.weapon && f.weapon) l_weaponUse(w, f);
  if (p.hp > 0) return;
  Sound.play('break'); w.freeze = Math.max(w.freeze, 3);
  const col = { can: '#8b95a0', box: '#2f5fb0', booth: '#b02a2a', hydrant: '#c0261d', crate: '#9a6b3a', barrel: '#7a4a2a' }[p.type] || '#999999';
  l_debris(w, p.x, p.y, col, 10);
  if (p.type === 'hydrant') { p.breakable = false; p.broken = true; p.spray = 360; Sound.play('water'); return; }
  w.props.splice(w.props.indexOf(p), 1);
  l_breakDrop(w, p);
}
function l_weaponUse(w, f) {
  f.wdur--;
  if (f.wdur <= 0 && f.weapon) {
    Sound.play('break');
    l_debris(w, f.x + f.facing * 30, f.y, '#c9a26a', 6);
    floatText(w, f.x, f.y, 110, 'BROKEN', '#ff9a5a', 16);
    f.weapon = null; f.wdur = 0;
  }
}
function l_atkHits(w, f, a, A) {
  if (A.noHit || (A.dmg == null && A.pct == null)) return;
  const hero = f.team === 'hero';
  for (const g of w.fighters) {
    if (g.team === f.team || !hittable(g) || a.hits.includes(g.id)) continue;
    const dx = (g.x - f.x) * f.facing;
    if (dx < A.r0 * f.scale || dx > A.r1 * f.scale) continue;
    if (Math.abs(g.y - f.y) > 22 * Math.max(f.scale, g.scale)) continue;
    if (Math.abs(f.z - g.z) > (A.air ? 70 : 38)) continue;
    a.hits.push(g.id);
    if (hero) {
      const r = l_dmgEnemy(w, f, g, A.dmg * f.dmgMul, { kd: A.kd, push: A.push, snd: A.snd, heavy: !!A.kd, weapon: A.weapon });
      if (A.weapon && f.weapon && r !== 'blocked') l_weaponUse(w, f);
    } else {
      l_dmgHero(w, f, g, A.pct, { kd: A.kd, kdChance: A.kdChance, push: A.push, snd: A.snd, weapon: A.weapon, heavy: !!(f.boss || A.kd) });
    }
  }
  if (hero) {
    for (const p of w.props.slice()) {
      if (!p.breakable || a.hits.includes(p)) continue;
      const dx = (p.x - f.x) * f.facing;
      if (dx < A.r0 * f.scale || dx > A.r1 * f.scale || Math.abs(p.y - f.y) > 26 || f.z > 40) continue;
      l_hitProp(w, f, p, A, a);
    }
  }
}
function l_flameBlast(w, f) {
  Sound.play('flame'); Sound.play('thunder');
  Sound.nz(0.12, 0.9, 'highpass', 2500, 900); // lightning crack
  w.flash = 0.75; w.flashCol = 'rgba(255,190,120,';
  w.shake = Math.max(w.shake, 14); w.freeze = Math.max(w.freeze, 4);
  l_flameFx(w, f);
  w.bullets = w.bullets.filter(b => Math.abs(b.x - f.x) > 200 || Math.abs(b.y - f.y) > 80);
  for (const e of w.fighters.slice()) {
    if (e.team === f.team || e.dead || e.out) continue;
    if (Math.abs(e.x - f.x) > 200 || Math.abs(e.y - f.y) > 80) continue;
    const dir = sign(e.x - f.x) || f.facing;
    if (e.boss && e.inv > 0) continue;
    e.flash = 10; Sound.hit('flame');
    l_registerHit(w, f, e);
    addPart(w, { type: 'bolt', x: e.x + rand(-30, 30), y: e.y, z: 320, tx: e.x, ty: e.y, tz: 60 * e.scale, life: 16, size: 3 }); // bolt strikes the enemy
    for (let k = 0; k < 8; k++) addPart(w, { type: 'flame', x: e.x + rand(-14, 14), y: e.y, z: rand(20, 90) * e.scale, vx: rand(-1, 1), vz: rand(0.5, 2.5), g: -0.03, life: randi(24, 40), size: rand(14, 24), grow: -0.45, color: '#ffb030' }); // enemy set ablaze
    addPart(w, { type: 'star', x: e.x, y: e.y + 1, z: 60 * e.scale, life: 10, size: 34, rot: rand(0, 6) });
    if (e.boss || e.mini) {
      e.hp -= e.boss ? e.maxHp / 6 + 0.01 : e.maxHp / 3 + 0.01;
      if (e.hp <= 0) l_koEnemy(w, e, f, { dir, big: true });
      else if (e.state !== 'fall' && e.state !== 'down') { l_knock(w, e, dir, 4, 7); if (e.boss) e.inv = Math.max(e.inv, 0); }
    } else {
      l_koEnemy(w, e, f, { dir, big: true });
    }
  }
}

// ---- Alex's super: AZURE CYCLONE, a spinning leap kick wrapped in blue storm energy
function l_botCanSuper(w, f, enemies) {
  if ((f.botSuperCd || 0) > 0 || f.z >= 1 || f.weapon) return false;
  let n = 0, big = false;
  for (const e of enemies) {
    if (!hittable(e) || Math.abs(e.x - f.x) > BOT_SUPER.rx - 10 || Math.abs(e.y - f.y) > BOT_SUPER.ry - 6) continue;
    n++; if (e.mini || e.boss) big = true;
  }
  return n >= 2 || big;
}
function l_botSuper(w, f) {
  f.botSuperCd = BOT_SUPER.cd; f.chainN = 0; f.chainT = 0; f.botLeft = 0;
  l_startAtk(f, 'bsuper');
  f.inv = Math.max(f.inv, 40);
  f.vz = 9; f.z = Math.max(f.z, 0.5); f.vx = 0; f.vy = 0;
  Sound.play('charge');
  floatText(w, f.x, f.y, 150, 'AZURE CYCLONE!', '#7fe0ff', 20);
}
function l_botBlast(w, f) {
  Sound.play('thunder'); Sound.play('swing');
  Sound.nz(0.1, 0.7, 'highpass', 3000, 1200);
  w.flash = 0.45; w.flashCol = 'rgba(140,220,255,';
  w.shake = Math.max(w.shake, 9); w.freeze = Math.max(w.freeze, 3);
  l_botSuperFx(w, f);
  for (const e of w.fighters.slice()) {
    if (e.team === f.team || e.dead || e.out) continue;
    if (Math.abs(e.x - f.x) > BOT_SUPER.rx || Math.abs(e.y - f.y) > BOT_SUPER.ry) continue;
    if (e.boss && e.inv > 0) continue;
    const dir = sign(e.x - f.x) || f.facing;
    e.flash = 10; Sound.hit('kick');
    l_registerHit(w, f, e);
    addPart(w, { type: 'bolt', x: f.x, y: f.y, z: f.z + 70, tx: e.x, ty: e.y, tz: 60 * e.scale, life: 12, size: 2 }); // arc from Alex to the enemy
    for (let k = 0; k < 10; k++) addPart(w, { type: 'spark', x: e.x, y: e.y, z: 60 * e.scale, vx: rand(-5, 5), vy: rand(-1, 1), vz: rand(-2, 5), g: 0.2, life: randi(12, 20), size: rand(2, 4), color: pick(['#7fe0ff', '#ffffff', '#3a9aff']) });
    addPart(w, { type: 'star', x: e.x, y: e.y + 1, z: 60 * e.scale, life: 10, size: 26, rot: rand(0, 6) });
    e.hp -= e.boss ? e.maxHp / 12 : e.mini ? e.maxHp / 6 : e.maxHp / 2;
    if (e.hp <= 0) l_koEnemy(w, e, f, { dir, big: true });
    else if (e.state !== 'fall' && e.state !== 'down') l_knock(w, e, dir, e.boss ? 3 : 4, 6.5);
  }
}
function l_botSuperFx(w, f) {
  const cx = f.x, cy = f.y, cz = (f.z || 0) + 60;
  // spiral of blue energy spinning out from the kick
  for (let i = 0; i < 40; i++) {
    const a = i / 40 * Math.PI * 6, r = 6 + i * 2.4, s = 2 + i * 0.12;
    addPart(w, { type: 'flame', x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r * 0.25, z: cz + Math.sin(a * 0.5) * 20, vx: Math.cos(a + 1.4) * s, vy: Math.sin(a + 1.4) * s * 0.25, vz: rand(-0.4, 1.2), g: -0.02, life: randi(24, 40), size: rand(12, 22), grow: -0.45, color: '#5ac8ff', blue: true });
  }
  // shockwave rings: white core, cyan and deep-blue outer waves (half the size of Axel's)
  addPart(w, { type: 'ring', x: cx, y: cy, z: 2, life: 22, size: 12, grow: 4.6, color: '#bff0ff' });
  addPart(w, { type: 'ring', x: cx, y: cy, z: 40, life: 18, size: 16, grow: 5.5, color: '#5ad0ff' });
  addPart(w, { type: 'ring', x: cx, y: cy, z: 40, life: 30, size: 8, grow: 3, color: '#2a6aff' });
  // pillar of light and a sky bolt into Alex
  for (let i = 0; i < 14; i++) addPart(w, { type: 'flame', x: cx + rand(-8, 8), y: cy + rand(-3, 3), z: rand(0, 40), vx: rand(-0.4, 0.4), vz: rand(4, 8), g: -0.03, life: randi(22, 36), size: rand(10, 18), grow: -0.4, color: '#9fe6ff', blue: true });
  addPart(w, { type: 'bolt', x: cx + rand(-20, 20), y: cy, z: 340, tx: cx, ty: cy, tz: cz + 20, life: 14, size: 2.5 });
  for (let i = 0; i < 3; i++) { const tx = cx + rand(-90, 90), ty = clamp(cy + rand(-20, 20), YMIN, YMAX); addPart(w, { type: 'bolt', x: tx + rand(-30, 30), y: ty, z: 280, tx, ty, tz: rand(0, 20), life: randi(8, 12), size: 1.6 }); }
  // ice-blue sparkle burst
  for (let i = 0; i < 16; i++) addPart(w, { type: 'star', x: cx + rand(-70, 70), y: cy + rand(-14, 14), z: rand(20, 110), vz: rand(0.2, 1), life: randi(14, 24), size: rand(0.8, 1.6), rot: rand(0, 6) });
  l_sparks(w, cx, cy, cz, 14, '#9fe6ff', 8);
}

function l_endAttack(w, f) {
  const a = f.atk, name = a ? a.name : '';
  if (name === 'jkick' || name === 'e_jkick') {
    if (f.z > 1) { setState(f, 'jump'); f.jkUsed = true; } else { setState(f, 'idle'); f.jkUsed = false; }
    return;
  }
  setState(f, 'idle');
  const chainAtk = name === 'jab' || name === 'cross' || name === 'upper';
  if (l_isHuman(f)) { if (chainAtk) f.chainT = 16; }
  else if (f.ctrl === 'bot') {
    if (f.botLeft > 0) { f.cd = 1; if (chainAtk) f.chainT = 16; }
    else { f.cd = randi(25, 55); f.chainN = 0; f.chainT = 0; }
  } else if (f.team === 'enemy') {
    f.cd = (f.boss ? randi(40, 80) * (f.phase2 ? 0.75 : 1) : randi(50, 100)) / diff().aggr;
  }
}
function l_heroChain(w, f, a) {
  if (a.name === 'jkick' || a.name === 'throw' || a.name === 'flame') return false;
  if (a.t < a.wind + a.act + Math.floor(a.rec * 0.4)) return false;
  const c = f.ctrl;
  const dx = (Input.held(c, 'right') ? 1 : 0) - (Input.held(c, 'left') ? 1 : 0);
  const dy = (Input.held(c, 'down') ? 1 : 0) - (Input.held(c, 'up') ? 1 : 0);
  if (f.bufF > 0) { f.bufF = 0; if (l_canFlame(f)) { l_startFlame(f); return true; } }
  if (f.bufJ > 0 && f.z < 1) { f.bufJ = 0; l_startJump(f, dx, dy); return true; }
  if (f.bufP > 0) { f.bufP = 0; if (dx) f.facing = dx; l_heroPunch(f); return true; }
  if (f.bufK > 0) { f.bufK = 0; if (dx) f.facing = dx; l_heroKick(f); return true; }
  return false;
}
function l_attackTick(w, f) {
  const a = f.atk;
  if (!a) { setState(f, 'idle'); return; }
  const A = ATK[a.name] || L_ATK[a.name];
  if (a.name === 'jkick' || a.name === 'e_jkick') f.jk = Math.max(1, a.wind + a.act - a.t);
  else if (a.name === 'slide' && a.t < a.wind + a.act) { // glide along the ground, slowing down (~110 px)
    f.vx = f.facing * Math.max(0, 8 - a.t * 0.4); f.vy = 0;
    if (a.t % 3 === 0) l_dust(w, f.x - f.facing * 10, f.y);
  }
  else if (f.z < 1) { f.vx *= 0.8; f.vy *= 0.8; }
  if (a.name === 'flame' && a.t < a.wind) { // rising: burning fist crackles with electricity
    const fx = f.x + f.facing * 24 * f.scale, fz = f.z + 78 * f.scale;
    addPart(w, { type: 'flame', x: fx + rand(-6, 6), y: f.y, z: fz + rand(-6, 6), vx: -f.facing * rand(0.5, 2), vz: rand(-1, 1), g: -0.02, life: randi(12, 20), size: rand(10, 18), grow: -0.5, color: '#ffb030' });
    if (a.t % 3 === 0) addPart(w, { type: 'bolt', x: fx, y: f.y, z: fz, tx: fx + rand(-46, 46), ty: f.y, tz: fz + rand(-40, 40), life: 5, size: 1 });
  }
  if (a.name === 'bsuper' && a.t < a.wind) { // rising spin: blue storm energy swirls around Alex
    if (a.t % 3 === 0) f.facing = -f.facing;
    const ang = a.t * 0.9, r = 34, fz = f.z + 50;
    for (const k of [0, Math.PI]) addPart(w, { type: 'flame', x: f.x + Math.cos(ang + k) * r, y: f.y + Math.sin(ang + k) * 6, z: fz + Math.sin(ang + k) * 22, vx: -Math.sin(ang + k) * 1.5, vz: 0.6, g: -0.02, life: randi(10, 16), size: rand(9, 15), grow: -0.6, color: '#6ad4ff', blue: true });
    if (a.t % 4 === 0) addPart(w, { type: 'bolt', x: f.x, y: f.y, z: fz, tx: f.x + rand(-40, 40), ty: f.y, tz: fz + rand(-35, 35), life: 5, size: 1 });
    if (a.t === a.wind - 1) { const t = l_nearest(l_liveEnemies(w), f); if (t) f.facing = sign(t.x - f.x) || f.facing; }
  }
  if (a.t === a.wind) l_atkAct(w, f, a, A);
  if (a.t >= a.wind && a.t < a.wind + a.act) l_atkHits(w, f, a, A);
  a.t++;
  if (f.state !== 'attack' || f.atk !== a) return; // the attack itself changed our state (e.g. ko)
  if (l_isHuman(f) && l_heroChain(w, f, a)) return;
  if (a.t >= a.wind + a.act + a.rec) l_endAttack(w, f);
}

// ---------------------------------------------------------------------
// hero control
// ---------------------------------------------------------------------
function l_readInput(f) {
  const c = f.ctrl;
  if (Input.hit(c, 'punch')) f.bufP = 16; else if (f.bufP > 0) f.bufP--;
  if (Input.hit(c, 'kick')) f.bufK = 16; else if (f.bufK > 0) f.bufK--;
  if (Input.hit(c, 'jump')) f.bufJ = 8; else if (f.bufJ > 0) f.bufJ--;
  if (Input.hit(c, 'flame')) f.bufF = 8; else if (f.bufF > 0) f.bufF--;
}
function l_canFlame(f) { return f.flameCd <= 0 && f.hp > f.maxHp * 0.05 + 0.001 && f.z < 1; }
function l_startFlame(f) {
  f.hp -= f.maxHp * 0.05; f.flameCd = FLAME_CD;
  f.chainN = 0; f.chainT = 0;
  l_startAtk(f, 'flame');
  f.inv = Math.max(f.inv, 40);
  // leap: rise for the 12-tick wind-up, blast near the top, land as the move ends (~33 ticks airborne)
  f.vz = 9; f.z = Math.max(f.z, 0.5); f.vx = f.facing * 1.2; f.vy = 0;
  Sound.play('charge');
}
function l_startJump(f, dx, dy) {
  setState(f, 'jump');
  f.vz = 10.5; f.z = 0.5; f.vx = dx * f.speed; f.vy = dy * f.speed * 0.5; f.jkUsed = false;
  if (dx) f.facing = dx;
  f.chainN = 0; f.chainT = 0;
}
function l_heroPunch(f) {
  if (f.weapon) { f.chainN = 0; f.chainT = 0; l_startAtk(f, 'w_' + f.weapon); return; }
  const names = ['jab', 'cross', 'upper'];
  const i = f.chainT > 0 ? f.chainN : 0;
  l_startAtk(f, names[i]);
  f.chainN = (i + 1) % 3; f.chainT = 999;
}
function l_heroKick(f) { f.chainN = 0; f.chainT = 0; l_startAtk(f, 'kick'); }
// block + kick = slide kick; block + punch while armed = throw the weapon
function l_comboMoves(f, dx) {
  if (!Input.held(f.ctrl, 'block')) return false;
  if (f.bufK > 0) { f.bufK = 0; if (dx) f.facing = dx; l_heroSlide(f); return true; }
  if (f.bufP > 0 && f.weapon) { f.bufP = 0; if (dx) f.facing = dx; l_heroThrow(f); return true; }
  return false;
}
function l_heroSlide(f) { f.chainN = 0; f.chainT = 0; l_startAtk(f, 'slide'); f.vy = 0; Sound.play('swing'); }
function l_heroThrow(f) { f.chainN = 0; f.chainT = 0; l_startAtk(f, 'wthrow'); f.vx = 0; f.vy = 0; }
// the held weapon leaves the hand and flies forward; it becomes a 'flying' item (see l_flyingItem)
function l_throwWeapon(w, f) {
  if (!f.weapon) return;
  w.items.push({ kind: 'weapon', sub: f.weapon, x: f.x + f.facing * 30 * f.scale, y: f.y, z: 62 * f.scale, vz: 0, t: 0, life: 900,
    dur: Math.max(0, (f.wdur || 1) - 1), flying: true, vx: f.facing * 13, owner: f, hits: [], spin: 0 });
  f.weapon = null; f.wdur = 0;
  Sound.play('swing');
}
function l_flyingItem(w, it) {
  it.x += it.vx; it.spin += 0.6; it.z = Math.max(18, it.z - 0.15);
  const dmg = (L_THROW_DMG[it.sub] || 30) * ((it.owner && it.owner.dmgMul) || 1);
  for (const e of w.fighters) {
    if (e.team === 'hero' || !hittable(e) || it.hits.includes(e.id)) continue;
    if (Math.abs(e.x - it.x) > 26 * e.scale || Math.abs(e.y - it.y) > 20 || Math.abs((e.z || 0) + 50 * e.scale - it.z) > 55) continue;
    it.hits.push(e.id);
    l_dmgEnemy(w, it.owner || null, e, dmg, { kd: true, heavy: true, snd: 'heavy', weapon: true });
    it.x -= sign(it.vx) * 10; it.flying = false; it.vx = 0; it.vz = 4; // bounce off and drop
    return;
  }
  if (it.x < w.camX + 8 || it.x > w.camX + W - 8) { it.flying = false; it.vx = 0; it.x = clamp(it.x, w.camX + 20, w.camX + W - 20); it.vz = 1; }
}
function l_grabbable(e) {
  return e.team === 'enemy' && !e.dead && !e.boss && !e.mini && !e.weapon && e.z < 2 &&
    (e.state === 'idle' || e.state === 'walk' || e.state === 'hurt' || e.state === 'block');
}
function l_startGrab(w, f, e) {
  f.grab = e; f.grabT = 110; f.kneeN = 0; f.kneeT = 0; f.kneeP = false; f.pushT = 0;
  f.facing = sign(e.x - f.x) || f.facing;
  setState(f, 'grab'); f.vx = 0; f.vy = 0;
  setState(e, 'grabbed'); e.grabbedBy = f; e.vx = 0; e.vy = 0;
  Sound.play('land');
}
function l_heroControl(w, f) {
  const c = f.ctrl, sp = f.speed;
  const dx = (Input.held(c, 'right') ? 1 : 0) - (Input.held(c, 'left') ? 1 : 0);
  const dy = (Input.held(c, 'down') ? 1 : 0) - (Input.held(c, 'up') ? 1 : 0);
  if (f.bufF > 0) { f.bufF = 0; if (l_canFlame(f)) { l_startFlame(f); return; } }
  if (f.bufJ > 0) { f.bufJ = 0; l_startJump(f, dx, dy); return; }
  if (l_comboMoves(f, dx)) return;
  if (f.bufP > 0) {
    f.bufP = 0;
    if (l_tryPickup(w, f)) return;
    if (dx) f.facing = dx;
    l_heroPunch(f); return;
  }
  if (f.bufK > 0) { f.bufK = 0; if (dx) f.facing = dx; l_heroKick(f); return; }
  if (Input.held(c, 'block')) { setState(f, 'block'); return; }
  f.vx = dx * sp; f.vy = dy * sp * 0.62;
  if (dx) f.facing = dx;
  if (dx) {
    let tgt = null;
    for (const e of w.fighters) {
      if (!l_grabbable(e)) continue;
      const fx = (e.x - f.x) * dx;
      if (fx > -6 && fx < 58 && Math.abs(e.y - f.y) < 14) { tgt = e; break; }
    }
    if (tgt) { if (++f.pushT >= 10) l_startGrab(w, f, tgt); } else f.pushT = 0;
  } else f.pushT = 0;
}
function l_airTick(w, f) {
  if (l_isHuman(f)) {
    const c = f.ctrl;
    const dx = (Input.held(c, 'right') ? 1 : 0) - (Input.held(c, 'left') ? 1 : 0);
    const dy = (Input.held(c, 'down') ? 1 : 0) - (Input.held(c, 'up') ? 1 : 0);
    f.vx = dx * f.speed; f.vy = dy * f.speed * 0.5;
    if (dx) f.facing = dx;
    if ((f.bufP > 0 || f.bufK > 0) && !f.jkUsed) {
      f.bufP = 0; f.bufK = 0; f.jkUsed = true;
      l_startAtk(f, 'jkick'); f.jk = 22; f.vx = f.facing * f.speed * 1.3; f.vy = 0;
    }
  } else if (f.team === 'enemy' && f.jkWant && !f.jkUsed && f.z > 16) {
    // enemy flying kick: kick out on the way up and fly at the target
    f.jkWant = false; f.jkUsed = true;
    l_startAtk(f, 'e_jkick'); f.jk = 22; f.vx = f.facing * f.speed * 2.6; f.vy = 0;
  }
}
function l_blockTick(w, f) {
  f.vx = 0; f.vy = 0;
  if (l_isHuman(f)) {
    const c = f.ctrl;
    const dx = (Input.held(c, 'right') ? 1 : 0) - (Input.held(c, 'left') ? 1 : 0);
    if (dx) f.facing = dx;
    if (f.bufF > 0) { f.bufF = 0; if (l_canFlame(f)) { l_startFlame(f); return; } }
    if (l_comboMoves(f, dx)) return;
    if (!Input.held(c, 'block')) setState(f, 'idle');
  } else if (f.st >= f.blockDur) setState(f, 'idle');
}
function l_grabTick(w, f) {
  const t = f.grab;
  f.vx = 0; f.vy = 0;
  if (!t || t.dead || t.state !== 'grabbed' || t.grabbedBy !== f) { l_release(f, false); return; }
  t.x = f.x + f.facing * 34 * f.scale; t.y = f.y; t.z = 0; t.vx = 0; t.vy = 0; t.facing = -f.facing;
  if (--f.grabT <= 0) { l_release(f, false); return; }
  if (f.kneeP && f.kneeT === 10) {
    f.kneeP = false;
    f.kneeN++;
    const r = l_dmgEnemy(w, f, t, 12 * f.dmgMul, { snd: 'punch', quietKd: true });
    if (r !== 'ko' && f.kneeN >= 3 && t.state === 'grabbed') {
      l_release(f, true); setState(t, 'idle');
      l_knock(w, t, f.facing, 5, 6);
    }
    return;
  }
  if (!l_isHuman(f) || f.kneeT > 0) return;
  if (f.bufP > 0) { f.bufP = 0; f.kneeT = 16; f.kneeP = true; return; }
  if (f.bufK > 0) {
    f.bufK = 0;
    l_release(f, true);
    setState(t, 'idle');
    l_startAtk(f, 'throw');
    const r = l_dmgEnemy(w, f, t, 25 * f.dmgMul, { kd: true, heavy: true, unblockable: true, snd: 'heavy', dir: f.facing });
    if (t.state === 'fall') { t.vx = f.facing * 9; t.vz = 5.5; t.z = 1; t.thrown = true; t.thrower = f; t.thrownHit = []; }
    void r;
  }
}

// ---------------------------------------------------------------------
// bot AI
// ---------------------------------------------------------------------
function l_botAttack(f) {
  // armed: swing the weapon (with an occasional kick), like a human pressing punch
  if (f.weapon) {
    if (Math.random() < 0.15) { f.chainN = 0; f.chainT = 0; l_startAtk(f, 'kick'); return; }
    f.chainN = 0; f.chainT = 0; l_startAtk(f, 'w_' + f.weapon); return;
  }
  if (f.botLeft <= 0) {
    if (Math.random() < 0.25) { f.botLeft = 0; f.chainN = 0; f.chainT = 0; l_startAtk(f, 'kick'); return; }
    f.botLeft = randi(2, 3);
  }
  const names = ['jab', 'cross', 'upper'];
  const i = f.chainT > 0 ? f.chainN : 0;
  l_startAtk(f, names[i]);
  f.chainN = (i + 1) % 3; f.chainT = 999; f.botLeft--;
}
// ---- bot anti-stuck: every goal the bot walks to is watched. If the bot stops getting closer
// to it for ~75 ticks (blocked by a table, a screen edge ...), that goal is banned for 10 s so
// the bot picks something else instead of pushing against an obstacle forever.
let l_bid = 0;
const l_goalId = o => o._bid || (o._bid = ++l_bid);
function l_botBanned(w, f, key) { return !!(f.ban && f.ban[key] > w.frame); }
function l_botGoal(w, f, key, tx, ty, banTicks) {
  const d = Math.abs(tx - f.x) + Math.abs(ty - f.y);
  if (f.goalKey !== key) { f.goalKey = key; f.goalD = d; f.goalT = 0; return true; }
  if (d < f.goalD - 1.5) { f.goalD = d; f.goalT = 0; return true; }
  if (++f.goalT > 75) { (f.ban || (f.ban = {}))[key] = w.frame + (banTicks || 600); f.goalKey = null; return false; }
  return true;
}
function l_botAI(w, f) {
  const humans = l_humans(w).filter(h => !h.out);
  const p1 = humans.find(h => !h.dead) || null;
  const enemies = l_liveEnemies(w);
  const spd = f.speed;
  const loX = w.camX + 24, hiX = w.camX + W - 24;
  // just came back on from the left edge: walk in first
  if (f.enter) { l_steer(f, w.camX + 90, clamp(f.y, YMIN, YMAX), spd); f.facing = 1; return; }
  // revive a downed human (once per stage), from whichever side can be reached on screen
  if (!w.reviveUsed && !l_botBanned(w, f, 'rev')) {
    const down = humans.find(h => h.dead && h.state === 'down');
    if (down) {
      let sx = f.x < down.x ? -1 : 1;
      if (down.x + sx * 30 < loX || down.x + sx * 30 > hiX) sx = -sx;
      const tx = clamp(down.x + sx * 30, loX, hiX);
      if (Math.abs(tx - f.x) < 10 && Math.abs(down.y - f.y) < 12) {
        setState(f, 'revive'); f.reviveTarget = down; f.facing = sign(down.x - f.x) || -sx; f.vx = 0; f.vy = 0; return;
      }
      if (l_botGoal(w, f, 'rev', tx, down.y)) { l_steer(f, tx, down.y, spd * 1.1); f.facing = sign(down.x - f.x) || f.facing; return; }
    }
  }
  // block when an enemy winds up in front
  for (const e of enemies) {
    const a = e.atk;
    if (e.state === 'attack' && a && a.t < a.wind && !a.botSeen && !a.shoot) {
      const d = (f.x - e.x) * e.facing;
      if (d > 0 && d < 130 && Math.abs(e.y - f.y) < 26) {
        a.botSeen = true;
        if (Math.random() < 0.35) { f.facing = sign(e.x - f.x) || f.facing; setState(f, 'block'); f.blockDur = 28; return; }
      }
    }
  }
  // eat when hurt: below 50% the bot goes for reachable (on-screen) food. It only leaves the
  // last food for the player when the player is low as well.
  if (f.hp < f.maxHp * 0.5) {
    const foods = w.items.filter(it => it.kind === 'food' && it.x > loX && it.x < hiX && !l_botBanned(w, f, 'i' + l_goalId(it)));
    const tabs = w.props.filter(p => p.type === 'table' && p.food && p.x > loX && p.x < hiX && !l_botBanned(w, f, 'i' + l_goalId(p)));
    const count = foods.length + tabs.length;
    if (count > 0 && (!p1 || p1.hp >= p1.maxHp * 0.5 || count > 1)) {
      let best = null, bd = 700, bx = 0, by = 0;
      for (const it of foods) { const d = Math.abs(it.x - f.x) + Math.abs(it.y - f.y); if (d < bd) { bd = d; best = it; bx = it.x; by = it.y; } }
      for (const p of tabs) { const d = Math.abs(p.x - f.x) + Math.abs(p.y + 34 - f.y); if (d < bd) { bd = d; best = p; bx = p.x; by = p.y + 34; } }
      if (best) {
        if (best.type === 'table' ? (Math.abs(best.x - f.x) < 70 && Math.abs(best.y - f.y) < 44) : (Math.abs(bx - f.x) < 24 && Math.abs(by - f.y) < 16)) {
          if (l_tryPickup(w, f)) return;
        }
        if (l_botGoal(w, f, 'i' + l_goalId(best), bx, by)) { l_steer(f, bx, by, spd); f.facing = sign(bx - f.x) || f.facing; return; }
      }
    }
  }
  // pick up a weapon lying on screen when unarmed: within 300 px, no enemy right on top of the
  // bot, and the player is not closer to it (an unarmed player gets first pick)
  if (!f.weapon) {
    let wpn = null, wd = 300;
    for (const it of w.items) {
      if (it.kind !== 'weapon' || it.z > 14 || it.flying || it.x < loX || it.x > hiX || l_botBanned(w, f, 'i' + l_goalId(it))) continue;
      const d = Math.abs(it.x - f.x) + Math.abs(it.y - f.y);
      if (p1 && !p1.weapon && Math.abs(it.x - p1.x) + Math.abs(it.y - p1.y) < d) continue;
      if (d < wd) { wd = d; wpn = it; }
    }
    const crowded = enemies.some(e => Math.abs(e.x - f.x) < 60 && Math.abs(e.y - f.y) < 20 && hittable(e));
    if (wpn && !crowded) {
      if (Math.abs(wpn.x - f.x) < 22 && Math.abs(wpn.y - f.y) < 14) { f.vx = 0; f.vy = 0; l_takeItem(w, f, wpn); return; }
      if (l_botGoal(w, f, 'i' + l_goalId(wpn), wpn.x, wpn.y)) { l_steer(f, wpn.x, wpn.y, spd * 1.1); if (f.vx) f.facing = sign(f.vx); return; }
    }
  }
  // fight the nearest enemy that is on screen. Enemies outside the screen are never chased:
  // the bot waits inside the screen on their side and taunts, so they come in to it.
  let tgt = null, best = 1e9, lure = null, lureD = 1e9;
  for (const e of enemies) {
    const onScreen = e.x > w.camX + 20 && e.x < w.camX + W - 20;
    const d = Math.abs(e.x - f.x) + Math.abs(e.y - f.y) * 2;
    if (onScreen) { if (d < best && !l_botBanned(w, f, 'f' + e.id)) { best = d; tgt = e; } }
    else if (d < lureD) { lureD = d; lure = e; }
  }
  if (!tgt && lure) {
    const edge = lure.x < w.camX + W / 2 ? -1 : 1;
    const lx = edge < 0 ? w.camX + 170 : w.camX + W - 170, ly = clamp(lure.y, YMIN, YMAX);
    if (Math.abs(f.x - lx) > 16 || Math.abs(f.y - ly) > 12) { l_steer(f, lx, ly, spd); if (f.vx) f.facing = sign(f.vx); }
    else {
      f.vx = 0; f.vy = 0; f.facing = edge;
      if (f.state === 'idle' && w.frame >= (f.tauntAt || 0)) { setState(f, 'taunt'); f.tauntAt = w.frame + 150; }
    }
    return;
  }
  if (tgt && best < 560) {
    if (f.botSuperCd == null) f.botSuperCd = 300;
    if (l_botCanSuper(w, f, enemies)) { l_botSuper(w, f); return; }
    let side = sign(tgt.x - f.x) || f.facing;
    // the fighting spot must be on screen: if the edge cuts it off, fight from the other side
    if (tgt.x - side * 48 < loX || tgt.x - side * 48 > hiX) side = -side;
    const wx = clamp(tgt.x - side * 48, loX, hiX);
    const adx = Math.abs(tgt.x - f.x), face = sign(tgt.x - f.x) || side;
    const aligned = Math.abs(tgt.y - f.y) < 10 && adx > 26 && adx < 66;
    if (aligned) {
      f.vx = 0; f.vy = 0; f.facing = face; f.goalKey = null;
      if (f.cd <= 0 && hittable(tgt)) l_botAttack(f);
    } else if (l_botGoal(w, f, 'f' + tgt.id, wx, tgt.y, 150)) { l_steer(f, wx, tgt.y, spd); if (!f.vx) f.facing = face; else f.facing = sign(f.vx); }
    return;
  }
  // follow the player
  if (p1) {
    if (!f.followSide) f.followSide = f.x < p1.x ? -1 : 1;
    if (f.followDy == null) f.followDy = rand(-25, 25);
    if (p1.x + f.followSide * 85 < w.camX + 40 || p1.x + f.followSide * 85 > w.camX + W - 40) f.followSide = -f.followSide; // stay on screen
    const tx = clamp(p1.x + f.followSide * 85, w.camX + 40, w.camX + W - 40), ty = clamp(p1.y + f.followDy, YMIN, YMAX);
    const far = Math.abs(f.x - p1.x) > 300;
    if (Math.abs(f.x - tx) > 40 || Math.abs(f.y - ty) > 25) { l_steer(f, tx, ty, far ? spd * 1.3 : spd); if (f.vx) f.facing = sign(f.vx); }
    else { f.facing = p1.facing; }
  }
}
function l_reviveTick(w, f) {
  const t = f.reviveTarget;
  f.vx = 0; f.vy = 0;
  if (!t || !t.dead || t.out || t.state !== 'down') { f.reviveTarget = null; setState(f, 'idle'); return; }
  f.facing = sign(t.x - f.x) || f.facing;
  if (f.st % 14 === 0) addPart(w, { type: 'heart', x: t.x + rand(-10, 10), y: t.y, z: 50, vz: 1.2, g: 0.02, life: 36, size: 8, color: '#5dff7a' });
  if (f.st >= 80) {
    w.reviveUsed = true;
    t.dead = false; t.deadT = 0; t.hp = t.maxHp * 0.3; t.lag = t.hp;
    setState(t, 'getup'); t.inv = 90;
    Sound.play('oneup');
    floatText(w, t.x, t.y, 120, 'BACK UP!', '#7dff8a', 20);
    f.reviveTarget = null; setState(f, 'idle'); f.cd = 30;
  }
}

// ---------------------------------------------------------------------
// enemy AI
// ---------------------------------------------------------------------
function l_slotsFree(w) {
  const n = diff().attackers + (l_liveHeroes(w).length > 1 ? 1 : 0);
  let c = 0;
  for (const e of w.fighters) if (e.team === 'enemy' && !e.dead && !e.boss && e.state === 'attack' && e.atk && !e.atk.shoot) c++;
  return c < n;
}
function l_assignRoles(w) {
  const hs = l_liveHeroes(w);
  if (!hs.length) return;
  const n = diff().attackers + (hs.length > 1 ? 1 : 0);
  const br = [];
  for (const e of w.fighters) {
    if (e.team !== 'enemy' || e.dead || e.boss) continue;
    const d = ENEMIES[e.kind];
    if (d && d.ai === 'ranged') { e.role = 'ranged'; continue; }
    br.push(e);
  }
  const nd = e => Math.min(...hs.map(h => Math.abs(h.x - e.x) + Math.abs(h.y - e.y) * 2));
  br.sort((a, b) => nd(a) - nd(b));
  br.forEach((e, i) => { e.role = i < n ? 'attack' : 'circle'; });
}
function l_enemyAI(w, f) {
  const hs = l_liveHeroes(w);
  if (!hs.length) return;
  const t = l_nearest(hs, f);
  const dx = t.x - f.x, dy = t.y - f.y, adx = Math.abs(dx), spd = f.speed;
  if (f.ai === 'ranged') { l_gunAI(w, f, t); return; }
  // knife guys hop back from close hero attacks
  if (f.weapon === 'knife') {
    for (const h of hs) {
      const a = h.atk;
      if (h.state === 'attack' && a && a.t <= a.wind + a.act && f.hopAtk !== a && Math.abs(h.x - f.x) < 110 && Math.abs(h.y - f.y) < 30) {
        f.hopAtk = a;
        if (Math.random() < 0.4) {
          setState(f, 'jump'); f.vz = 5; f.z = 0.5; f.vx = -(sign(h.x - f.x) || 1) * 4.5; f.vy = 0; return;
        }
      }
    }
  }
  // unarmed enemies look for a weapon lying around
  if (!f.weapon && !f.mini) {
    let it = null, bd = 221;
    for (const q of w.items) if (q.kind === 'weapon' && !q.flying && q.z < 14) { const d = Math.abs(q.x - f.x) + Math.abs(q.y - f.y); if (d < bd) { bd = d; it = q; } }
    if (it) {
      if (Math.abs(it.x - f.x) < 18 && Math.abs(it.y - f.y) < 12) {
        w.items.splice(w.items.indexOf(it), 1);
        f.weapon = it.sub; f.wdur = 99; f.cd = Math.max(f.cd, 30);
        Sound.play('pickup');
      } else { l_steer(f, it.x, it.y, spd); if (f.vx) f.facing = sign(f.vx); }
      return;
    }
  }
  f.facing = sign(dx) || f.facing;
  if (f.role === 'attack') {
    // flying kick from mid range: leap at the hero and kick in the air (not gunmen or bosses)
    if (f.z < 1 && f.cd <= 12 && Math.abs(dy) < 16 && adx > 100 * f.scale && adx < 230 * f.scale &&
        hittable(t) && l_slotsFree(w) && Math.random() < 0.045 * diff().aggr) {
      setState(f, 'jump'); f.facing = sign(dx) || f.facing;
      f.vz = 8.5; f.z = 0.5; f.vx = f.facing * f.speed * 1.8; f.vy = 0; f.jkWant = true; f.jkUsed = false;
      Sound.play('swing'); return;
    }
    const stand = (STAND[f.weapon] || 52) * f.scale;
    const want = t.x - (sign(dx) || f.facing) * stand;
    if (Math.abs(dy) < 12 && Math.abs(adx - stand) < 12) {
      f.vx = 0; f.vy = 0;
      if (f.cd <= 0 && hittable(t) && l_slotsFree(w)) {
        const name = f.weapon === 'knife' ? 'e_knife' : f.weapon === 'bat' ? 'e_bat' : f.weapon === 'sword' ? 'e_sword' : (Math.random() < 0.55 ? 'e_punch' : 'e_kick');
        l_startAtk(f, name);
      }
    } else l_steer(f, want, t.y, spd);
  } else {
    if (f.aiT <= 0) { f.aiT = randi(60, 140); f.cdist = rand(170, 260); f.cyo = rand(-60, 60); if (Math.random() < 0.3) f.cside = -f.cside; }
    f.aiT--;
    const tx = clamp(t.x + f.cside * f.cdist, w.camX + 40, w.camX + W - 40), ty = clamp(t.y + f.cyo, YMIN, YMAX);
    if (Math.abs(tx - f.x) > 14 || Math.abs(ty - f.y) > 10) l_steer(f, tx, ty, spd * 0.85);
  }
}
function l_gunAI(w, f, t) {
  const dx = t.x - f.x, dy = t.y - f.y, adx = Math.abs(dx), spd = f.speed;
  const sd = sign(dx) || f.facing;
  f.facing = sd;
  if (adx < 90) {
    if (Math.abs(dy) < 12 && adx <= 60 * f.scale) {
      f.vx = 0; f.vy = 0;
      if (f.cd <= 0 && hittable(t) && l_slotsFree(w)) l_startAtk(f, 'e_punch');
    } else l_steer(f, t.x - sd * 50 * f.scale, t.y, spd);
    return;
  }
  // keep shooting distance (~300 px) but never leave the visible screen: if the edge is in the way,
  // move to the other side of the target instead (otherwise he backs off-screen and the wave never ends)
  const lo = w.camX + 40, hi = w.camX + W - 40;
  let side = -sd, gx = t.x + side * 300;
  if (gx < lo || gx > hi) { side = -side; gx = t.x + side * 300; }
  gx = clamp(gx, lo, hi);
  const gdx = gx - f.x;
  f.vx = Math.abs(gdx) > 12 ? sign(gdx) * spd : 0;
  f.vy =Math.abs(dy) > 4 ? clamp(dy, -spd * 0.62, spd * 0.62) : 0;
  const onScreen = f.x > w.camX + 20 && f.x < w.camX + W - 20;
  if (adx >= 200 && adx <= 340 && Math.abs(dy) < 10 && f.cd <= 0 && w.gunCd <= 0 && hittable(t) && onScreen) {
    f.vx = 0; f.vy = 0; f.facing = sd;
    l_startAtk(f, 'e_shoot');
    w.gunCd = randi(60, 110);
  }
}

// ---------------------------------------------------------------------
// boss AI
// ---------------------------------------------------------------------
function l_startRoar(w, f, kind) {
  setState(f, 'roar'); f.roarKind = kind; f.vx = 0; f.vy = 0;
  f.inv = kind === 'p2' ? 100 : 70;
  Sound.play('roar');
  if (kind !== 'p2') return;
  const d = ENEMIES[f.kind] || {};
  const old = f.look;
  f.phase2 = true; f.speed *= 1.35;
  f.look = BOSS_LOOK(d.variant || 1, true);
  w.shake = Math.max(w.shake, 12);
  l_msg(w, 'ENOUGH!', '', 100, '#ff4a3a');
  const z = 80 * f.scale;
  addPart(w, { type: 'jacket', x: f.x, y: f.y + 2, z, vx: -f.facing * 3 + rand(-1, 1), vz: 6, g: 0.3, life: 80, size: 26, vr: 0.2, color: old.jacket || '#26263a' });
  addPart(w, { type: 'hat', x: f.x, y: f.y + 2, z: z + 30, vx: f.facing * 2 + rand(-1, 1), vz: 8, g: 0.3, life: 80, size: 18, vr: -0.25, color: old.hatCol || '#1a1a22' });
  addPart(w, { type: 'cigar', x: f.x + f.facing * 14, y: f.y + 2, z: z + 20, vx: f.facing * 4, vz: 5, g: 0.3, life: 60, size: 8, vr: 0.3, color: '#6b3a1a' });
  l_sparks(w, f.x, f.y, z, 10, '#ffcc66', 7);
}
function l_roarTick(w, f) {
  f.vx = 0; f.vy = 0;
  const dur = f.roarKind === 'p2' ? 90 : 60;
  if (f.roarKind === 'p2' && f.st % 12 === 0) w.shake = Math.max(w.shake, 6);
  if (f.st >= dur) { setState(f, 'idle'); f.cd = 30; }
}
function l_startCharge(w, f) {
  setState(f, 'charge'); f.vx = 0; f.vy = 0; f.chargeHit = false; f.chargeDir = f.facing;
  floatText(w, f.x, f.y, 150 * f.scale, '!', '#ff3b3b', 38);
}
function l_chargeTick(w, f) {
  const hs = l_liveHeroes(w);
  if (f.st < 36) {
    f.vx = 0; f.vy = 0;
    const t = l_nearest(hs, f);
    if (t) { f.facing = sign(t.x - f.x) || f.facing; f.chargeDir = f.facing; f.vy = clamp(t.y - f.y, -0.8, 0.8); }
    if (f.st === 2) Sound.play('charge');
    return;
  }
  f.vx = f.chargeDir * (f.phase2 ? 11 : 9); f.vy = 0;
  if (f.st % 6 === 0) l_dust(w, f.x - f.chargeDir * 20, f.y);
  for (const h of hs) {
    if (Math.abs(h.x - f.x) < 46 * f.scale && Math.abs(h.y - f.y) < 26 && h.z < 40 && hittable(h)) {
      l_dmgHero(w, f, h, 5, { kd: true, heavy: true, snd: 'heavy' });
      f.chargeHit = true;
    }
  }
  const wall = (f.chargeDir < 0 && f.x <= w.camX + 10) || (f.chargeDir > 0 && f.x >= w.camX + W - 10);
  if (wall) {
    w.shake = Math.max(w.shake, 10); Sound.play('break');
    setState(f, 'hurt'); f.hurtDur = 40; f.cd = 60; f.vx = 0; return;
  }
  if (f.chargeHit) { setState(f, 'idle'); f.cd = 70; return; }
  if (f.st >= 36 + 90) { setState(f, 'idle'); f.cd = 50; }
}
function l_bossAI(w, f) {
  const hs = l_liveHeroes(w);
  if (!hs.length) return;
  const t = l_nearest(hs, f);
  const dx = t.x - f.x, dy = t.y - f.y, adx = Math.abs(dx), spd = f.speed;
  f.facing = sign(dx) || f.facing;
  if (!f.phase2 && f.hp <= f.maxHp * 0.5) { l_startRoar(w, f, 'p2'); return; }
  if (game && game.mode === 'story' && !f.hench && f.hp <= f.maxHp * 0.25) {
    f.hench = true;
    spawnEnemy(w, 'thug', -1); spawnEnemy(w, 'knife', 1);
    l_msg(w, 'BOYS! GET HIM!', '', 100, '#ffd84a');
    Sound.play('roar');
  }
  if (f.cd <= 0) {
    if (adx > 230 && Math.random() < 0.02) { l_startCharge(w, f); return; }
    if (f.phase2 && adx > 260 && Math.random() < 0.02 && w.gunCd <= 0) {
      f.vx = 0; f.vy = 0; l_startAtk(f, 'b_shoot'); w.gunCd = randi(40, 80); return;
    }
  }
  const stand = 62 * f.scale;
  if (Math.abs(dy) < 12 && adx <= stand + 12) {
    f.vx = 0; f.vy = 0;
    if (f.cd <= 0 && hittable(t)) l_startAtk(f, 'b_punch');
  } else l_steer(f, t.x - (sign(dx) || f.facing) * stand, t.y, spd);
}

// ---------------------------------------------------------------------
// per-fighter tick
// ---------------------------------------------------------------------
function l_brain(w, f) {
  if (l_isHuman(f)) l_heroControl(w, f);
  else if (f.ctrl === 'bot') l_botAI(w, f);
  else if (f.team === 'enemy' && (f.mini || f.boss) && typeof sp_try === 'function' && sp_try(w, f)) return;
  else if (f.boss) l_bossAI(w, f);
  else l_enemyAI(w, f);
}
function l_heroDeadTick(w, f) {
  f.deadT++;
  if (f.ctrl === 'bot') {
    if (f.deadT >= 480) l_botReturn(w, f);
    return;
  }
  if (f.out) return;
  const bots = w.fighters.filter(b => b.ctrl === 'bot' && !b.dead && !b.out);
  if (bots.some(b => b.state === 'revive' && b.reviveTarget === f)) return;
  const limit = (bots.length > 0 && !w.reviveUsed) ? 360 : 70;
  if (f.deadT >= limit) l_heroLoseLife(w, f);
}
function l_heroLoseLife(w, f) {
  f.lives--; l_syncLives(f);
  if (f.lives > 0) {
    f.dead = false; f.deadT = 0; f.hp = f.maxHp; f.lag = f.hp; f.flameCd = 0;
    setState(f, 'getup'); f.inv = 150;
    Sound.play('select');
    for (const e of w.fighters) {
      if (e.team !== 'enemy' || e.dead || Math.abs(e.x - f.x) > 160 || Math.abs(e.y - f.y) > 80) continue;
      const dir = sign(e.x - f.x) || 1;
      if (e.boss) { e.vx = dir * 6; continue; }
      if (e.state === 'down' || e.state === 'fall') continue;
      l_knock(w, e, dir, 4, 5);
    }
    l_sparks(w, f.x, f.y, 50, 12, '#9fe8ff', 7);
    addPart(w, { type: 'ring', x: f.x, y: f.y, z: 40, life: 26, size: 16, grow: 7, color: '#9fe8ff' });
  } else {
    f.out = true; f.dead = true; f.hp = 0; setState(f, 'out');
  }
}
function l_botReturn(w, f) {
  f.dead = false; f.deadT = 0; f.hp = f.maxHp * 0.6; f.lag = f.hp;
  f.x = w.camX - 40; f.y = rand(YMIN + 20, YMAX - 20); f.z = 0; f.vx = 0; f.vy = 0;
  setState(f, 'walk'); f.inv = 60; f.enter = true; f.cd = 40; f.botLeft = 0;
  l_msg(w, f.name + ' IS BACK', '', 90, '#7dff8a');
  Sound.play('select');
}
function l_downTick(w, f) {
  f.vx *= 0.8; f.vy *= 0.8;
  if (f.dead) { if (f.team === 'hero') l_heroDeadTick(w, f); return; }
  if (f.st >= (f.boss ? 50 : 40)) { setState(f, 'getup'); f.inv = Math.max(f.inv, f.boss ? 45 : 30); }
}
function l_land(w, f) {
  f.z = 0;
  const s = f.state;
  if (s === 'fall') {
    if (!f.bounced && f.vz < -4) { f.bounced = true; f.vz = -f.vz * 0.3; f.z = 0.01; l_dust(w, f.x, f.y); Sound.play('land'); return; }
    f.vz = 0; f.bounced = false; f.thrown = false; f.thrower = null;
    setState(f, 'down'); f.vx *= 0.5;
    Sound.play('land'); l_dust(w, f.x, f.y);
    return;
  }
  f.vz = 0; f.jkUsed = false;
  if (s === 'jump') { setState(f, 'idle'); if (f.team === 'enemy') f.cd = Math.max(f.cd, 25); }
  else if (s === 'attack' && f.atk && (f.atk.name === 'jkick' || f.atk.name === 'e_jkick')) { f.jk = 0; setState(f, 'idle'); if (f.team === 'enemy') f.cd = Math.max(f.cd, 40); }
}
function l_bounds(w, f) {
  f.y = clamp(f.y, YMIN, YMAX);
  if (w.st.arena) f.x = clamp(f.x, 30, W - 30);
  else if (f.team === 'hero') {
    const lo = f.enter ? -9999 : Math.max(20, w.camX + 20), hi = Math.min(w.len - 20, w.camX + W - 20);
    f.x = clamp(f.x, lo, hi);
    if (f.enter && f.x > w.camX + 30) f.enter = false;
  } else f.x = clamp(f.x, Math.max(-80, w.camX - 90), Math.min(w.len + 80, w.camX + W + 90));
  if (f.z < 30) {
    for (const p of w.props) {
      const s = L_SOLID[p.type]; if (!s) continue;
      const dx = f.x - p.x, dy = f.y - p.y;
      const ox = s[0] + 10 - Math.abs(dx), oy = s[1] + 4 - Math.abs(dy);
      if (ox > 0 && oy > 0) {
        if (ox < oy * 2.2) {
          f.x += (dx < 0 ? -1 : 1) * ox;
          if (f.state !== 'fall') f.y +=(dy === 0 ? (f.id % 2 ? 1 : -1) : sign(dy)) * 1.6; // slide around the obstacle
        } else f.y += (dy < 0 ? -1 : 1) * oy;
      }
    }
    f.y = clamp(f.y, YMIN, YMAX);
  }
}
function l_physics(w, f) {
  if (f.z > 0 || f.vz > 0) {
    f.vz -= GRAV; f.z += f.vz;
    if (f.z <= 0) l_land(w, f);
  }
  // soft sand on the beach: everybody walks 20% slower
  const sand = w.st && w.st.theme === 'beach' && f.state === 'walk' && f.z <= 0 ? 0.8 : 1;
  f.x += f.vx * sand; f.y += f.vy * sand;
  if (f.state !== 'grabbed') l_bounds(w, f);
  l_puddleSlip(w, f);
}
// harbor: stepping into a puddle makes you slip, fall and lose 3% of max health
function l_puddleSlip(w, f) {
  if (f.slipCd > 0) { f.slipCd--; return; }
  const hb = w.bg && w.bg.hb; if (!hb || !hb.puddles || w.st.theme !== 'harbor') return;
  if (f.out || f.dead || f.z > 0 || f.inv > 0 || f.enter) return;
  if (!(f.state === 'walk' || f.state === 'idle' || f.state === 'attack' || f.state === 'block')) return;
  if (Math.abs(f.vx) + Math.abs(f.vy) < 0.4) return;
  for (const p of hb.puddles) {
    const dx = (f.x - p.x) / (p.rx * 0.85), dy = (f.y - p.y) / (Math.max(6, p.ry) * 0.9);
    if (dx * dx + dy * dy > 1) continue;
    f.slipCd = 150;
    const dir = sign(f.vx) || f.facing;
    l_sparks(w, f.x, f.y, 4, 12, '#cfe2f4', 4);
    Sound.play('water');
    f.hp -= f.maxHp * 0.03; f.flash = 6;
    if (f.hp <= 0) { if (f.team === 'hero') l_koHero(w, f, dir); else l_koEnemy(w, f, null, { dir }); }
    else l_knock(w, f, dir, 2.5, 5);
    addPart(w, { type: 'pow', x: f.x, y: f.y + 2, z: 70 * (f.scale || 1), vz: 0.4, life: 24, size: 26, word: 'SLIP!' });
    return;
  }
}
function l_tick(w, f) {
  f.anim++; f.st++;
  if (f.flash > 0) f.flash--;
  if (f.inv > 0) f.inv--;
  if (f.imm > 0) f.imm--;
  if (f.flameCd > 0) f.flameCd--;
  if (f.botSuperCd > 0) f.botSuperCd--;
  if (f.kneeT > 0) f.kneeT--;
  if (f.cd > 0) f.cd--;
  if (f.blockCd > 0) f.blockCd--;
  if (f.hitDecay > 0) f.hitDecay--; else f.hitCnt = 0;
  if (l_isHuman(f) && !f.dead && f.hp > 0 && f.hp < f.maxHp * 0.25 && w.frame % 48 === 0) Sound.heart();
  if (f.poise > 0) f.poise = Math.max(0, f.poise - 0.12);
  if (f.chainT > 0 && f.chainT < 900) f.chainT--;
  f.lag = f.lag > f.hp ? Math.max(f.hp, f.lag - 0.35) : f.hp;
  if (f.out) return;
  if (l_isHuman(f)) l_readInput(f);
  if (f.dead && f.team === 'enemy' && f.state !== 'fall') f.deadT++;
  switch (f.state) {
    case 'idle': case 'walk':
      f.vx = 0; f.vy = 0;
      if (w.clearing && f.team === 'hero') { setState(f, 'win'); break; }
      l_brain(w, f);
      if (f.state === 'idle' || f.state === 'walk') l_setMove(f, Math.abs(f.vx) + Math.abs(f.vy) > 0.05);
      break;
    case 'attack': l_attackTick(w, f); break;
    case 'jump': l_airTick(w, f); break;
    case 'block': l_blockTick(w, f); break;
    case 'grab': l_grabTick(w, f); break;
    case 'grabbed':
      f.vx = 0; f.vy = 0;
      if (!f.grabbedBy || f.grabbedBy.grab !== f || f.grabbedBy.state !== 'grab') { f.grabbedBy = null; setState(f, 'idle'); }
      break;
    case 'hurt':
      f.vx *= 0.82; f.vy *= 0.82;
      if (f.st >= f.hurtDur) { setState(f, 'idle'); if (f.team === 'enemy') f.cd = Math.max(f.cd, randi(20, 45)); }
      break;
    case 'fall':
      if (f.z <= 0) f.vx *= 0.8;
      if (f.thrown) l_thrownHits(w, f);
      break;
    case 'down': l_downTick(w, f); break;
    case 'getup':
      f.vx *= 0.8; f.vy *= 0.8;
      if (f.st >= 20) setState(f, 'idle');
      break;
    case 'eat':
      f.vx = 0; f.vy = 0;
      if (f.st >= 36) setState(f, 'idle');
      break;
    case 'revive': l_reviveTick(w, f); break;
    case 'roar': l_roarTick(w, f); break;
    case 'charge': l_chargeTick(w, f); break;
    case 'super': sp_tick(w, f); break;
    case 'taunt':
      f.vx = 0; f.vy = 0;
      if (f.st >= 60) setState(f, 'idle');
      break;
    case 'win': f.vx = 0; f.vy = 0; break;
    default: f.vx *= 0.8; f.vy *= 0.8; break;
  }
  l_physics(w, f);
}
function l_thrownHits(w, f) {
  for (const e of w.fighters) {
    if (e === f || e.team !== f.team || e.dead || !hittable(e) || f.thrownHit.includes(e.id)) continue;
    if (Math.abs(e.x - f.x) < 42 && Math.abs(e.y - f.y) < 24 && e.z < 50) {
      f.thrownHit.push(e.id);
      l_dmgEnemy(w, f.thrower, e, 15, { kd: true, heavy: true, unblockable: true, snd: 'heavy', dir: sign(f.vx) || 1 });
    }
  }
}

// ---------------------------------------------------------------------
// bullets, items, props, separation, camera
// ---------------------------------------------------------------------
function l_bullets(w) {
  for (let i = w.bullets.length - 1; i >= 0; i--) {
    const b = w.bullets[i];
    const px = b.x; b.x += b.vx; b.life--;
    let gone = b.life <= 0 || b.x < w.camX - 60 || b.x > w.camX + W + 60;
    if (!gone) {
      const lo = Math.min(px, b.x) - 14, hi = Math.max(px, b.x) + 14;
      for (const h of w.fighters) {
        if (h.team !== 'hero' || !hittable(h)) continue;
        if (h.x >= lo && h.x <= hi && Math.abs(h.y - b.y) < 14 && b.z >= h.z - 5 && b.z <= h.z + 95 * h.scale) {
          l_dmgHero(w, b.owner, h, b.pct, { bullet: true, fromX: px, snd: 'hurt', heavy: false });
          gone = true; break;
        }
      }
    }
    if (gone) w.bullets.splice(i, 1);
  }
}
function l_items(w) {
  const humans = l_humans(w).filter(h => !h.dead && !h.out && h.state !== 'fall' && h.state !== 'down');
  for (let i = w.items.length - 1; i >= 0; i--) {
    const it = w.items[i];
    it.t++; it.life--;
    if (it.flying) { l_flyingItem(w, it); continue; }
    if (it.z > 0 || it.vz !== 0) {
      it.vz -= GRAV * 0.8; it.z += it.vz;
      if (it.z <= 0) {
        it.z = 0; it.vz = Math.abs(it.vz) > 2 ? -it.vz * 0.4 : 0;
        if (it.owner && it.dur <= 0 && it.vz === 0) { // a worn-out thrown weapon breaks on landing
          Sound.play('break'); l_debris(w, it.x, it.y, '#c9a26a', 6); w.items.splice(i, 1); continue;
        }
      }
    }
    if (it.life <= 0) { w.items.splice(i, 1); continue; }
    if (it.kind !== 'points' && it.kind !== 'oneup' && it.kind !== 'energy') continue;
    for (const h of humans) {
      if (h.z < 20 && it.z < 24 && Math.abs(h.x - it.x) < 26 && Math.abs(h.y - it.y) < 20) {
        w.items.splice(i, 1);
        if (it.kind === 'points') { const n = it.sub === 'watch' ? 1000 : 500; addScore(n); floatText(w, h.x, h.y, 110, '+' + n, '#ffe27a', 18); Sound.play('pickup'); }
        else if (it.kind === 'oneup') { h.lives++; l_syncLives(h); floatText(w, h.x, h.y, 110, '1UP!', '#7dff8a', 24); Sound.play('oneup'); }
        else { h.flameCd = 0; floatText(w, h.x, h.y, 110, 'FLAME READY!', '#ffb030', 18); Sound.play('pickup'); }
        break;
      }
    }
  }
}
function l_separate(w) {
  const es = w.fighters.filter(f => f.team === 'enemy' && !f.dead && !f.boss && (f.state === 'idle' || f.state === 'walk' || f.state === 'hurt'));
  for (let i = 0; i < es.length; i++) {
    for (let j = i + 1; j < es.length; j++) {
      const a = es[i], b = es[j], dx = b.x - a.x, dy = b.y - a.y;
      if (Math.abs(dx) < 34 && Math.abs(dy) < 14) {
        const sx = dx === 0 ? (a.id < b.id ? 1 : -1) : sign(dx), sy = dy === 0 ? (a.id < b.id ? 1 : -1) : sign(dy);
        a.x -= sx * 0.8; b.x += sx * 0.8; a.y = clamp(a.y - sy * 0.5, YMIN, YMAX); b.y = clamp(b.y + sy * 0.5, YMIN, YMAX);
      }
    }
  }
}
function l_camera(w) {
  if (w.lock != null) { w.camX = w.lock; return; }
  let list = l_humans(w).filter(h => !h.dead && !h.out);
  if (!list.length) list = l_liveHeroes(w);
  if (!list.length) return;
  let fx = 0; for (const h of list) fx += h.x; fx /= list.length;
  const target = fx - 0.38 * W, maxC = Math.max(0, w.len - W);
  const d = target - w.camX;
  if (d > 0) w.camX += d < 1 ? d : Math.max(d * 0.12, 1);
  w.camX = clamp(w.camX, 0, maxC);
}

// ---------------------------------------------------------------------
// waves, stage flow
// ---------------------------------------------------------------------
function l_bossIntro(w) {
  w.introActive = true;
  Music.play('boss');
  let fired = false;
  const done = () => {
    if (fired) return; fired = true;
    w.introActive = false;
    if (world !== w) return;
    spawnEnemy(w, 'boss', 1);
    l_assignRoles(w);
  };
  if (typeof onBossIntro === 'function') onBossIntro(w, done); else done();
}
function l_startClear(w) {
  w.clearing = true; w.clearT = 90; w.bullets.length = 0;
  Sound.play('clear');
}
function l_finishClear(w) {
  const hs = l_humans(w);
  let hp = 0;
  for (const h of hs) if (!h.dead && !h.out) hp += h.hp;
  const health = Math.round(hp * 20);
  const time = Math.max(0, 300 - Math.floor(w.time / 60)) * 20;
  const bonus = { health, time, total: health + time };
  addScore(bonus.total);
  if (game && game.mode === 'story') saveProgress(w.idx + 1);
  w.done = true;
  if (typeof onStageClear === 'function') onStageClear(w, bonus);
}
function l_waves(w) {
  const st = w.st;
  if (st.arena || w.clearing || w.bossDown) return;
  const waves = st.waves || [];
  if (!w.curWave && w.waveIdx < waves.length && w.camX >= waves[w.waveIdx].x - 0.01) {
    const wv = waves[w.waveIdx]; w.waveIdx++;
    w.curWave = wv; w.lock = w.camX;
    w.spawnQ = wv.boss ? [] : wv.e.slice();
    w.spawnT = 24;
    if (wv.boss) l_bossIntro(w);
  }
  const wv = w.curWave;
  if (!wv || w.introActive) return;
  // safety net: an enemy that stays off-screen for 3 s during a wave is walked back into view,
  // so a wave can never get stuck waiting for someone the player cannot reach
  for (const e of l_liveEnemies(w)) {
    const off = e.x < w.camX + 10 ? 1 : e.x > w.camX + W - 10 ? -1 : 0;
    if (!off) { e.offT = 0; continue; }
    if ((e.offT = (e.offT || 0) + 1) > 180 && !e.dead) e.x += off * 2.5;
  }
  if (w.spawnQ.length) {
    if (--w.spawnT <= 0 && l_liveEnemies(w).length < 5) {
      spawnEnemy(w, w.spawnQ.shift(), 0);
      w.spawnT = randi(25, 60);
      l_assignRoles(w);
    }
    return;
  }
  if (wv.boss) return;
  if (l_liveEnemies(w).length === 0) {
    w.lock = null; w.curWave = null;
    if (wv.final) l_startClear(w);
    else { w.goT = 180; Sound.play('go'); }
  }
}
function l_endTimers(w) {
  if (w.clearing && !w.done) { if (--w.clearT <= 0) l_finishClear(w); }
  if (w.winT > 0 && !w.done) {
    if (--w.winT <= 0) { w.done = true; store.del('save'); if (typeof onStoryWin === 'function') onStoryWin(w); }
  }
  if (w.fightT > 0 && !w.done) {
    if (--w.fightT <= 0) { w.done = true; if (typeof onFightOver === 'function') onFightOver(w, true); }
  }
}
function l_checkEnd(w) {
  if (w.over || w.done || w.clearing || w.bossDown || w.fightT > 0) return;
  const hs = l_humans(w);
  if (!hs.length || !hs.every(h => h.out)) return;
  w.over = true; w.done = true;
  if (game && game.mode === 'story') { if (typeof onAllHumansOut === 'function') onAllHumansOut(w); }
  else if (typeof onFightOver === 'function') onFightOver(w, false);
}

// ---------------------------------------------------------------------
// main per-tick update
// ---------------------------------------------------------------------
function updatePlay() {
  const w = world;
  if (!w) return;
  if (typeof updateAmbient === 'function') updateAmbient(w);
  if (w.done) { l_updateFx(w); return; }
  w.frame++;
  if (w.shake > 0) w.shake = w.shake < 0.4 ? 0 : w.shake * 0.86;
  if (w.flash > 0) w.flash = Math.max(0, w.flash - 0.045);
  l_endTimers(w);
  if (w.done) return;
  if (w.freeze > 0) { w.freeze--; return; }
  if (w.slow > 0) { w.slow--; if (w.frame & 1) return; }
  if (!w.clearing && !w.over) w.time++;
  if (w.goT > 0) w.goT--;
  if (w.combo && --w.combo.t <= 0) w.combo = null;
  if (w.lastHit && --w.lastHit.t <= 0) w.lastHit = null;
  if (w.gunCd > 0) w.gunCd--;
  if (w.frame % 30 === 0) l_assignRoles(w);
  l_waves(w);
  for (const f of w.fighters.slice()) l_tick(w, f);
  l_separate(w);
  l_bullets(w);
  if (typeof sp_update === 'function') sp_update(w);
  l_items(w);
  for (const p of w.props) if (p.shakeT > 0) p.shakeT--;
  l_updateFx(w);
  for (let i = w.fighters.length - 1; i >= 0; i--) {
    const f = w.fighters[i];
    if (f.team === 'enemy' && f.dead && f.deadT >= 50) w.fighters.splice(i, 1);
  }
  l_camera(w);
  l_checkEnd(w);
}

// ---------------------------------------------------------------------
// game start / save / continue
// ---------------------------------------------------------------------
function l_spawnHeroes(w) {
  const p1 = makeHero(game.heroes[0], 'p1'); p1.x = 140; p1.y = 440;
  w.fighters.push(p1);
  if (game.helper === 'bot' || game.helper === 'p2') {
    const h = makeHero(game.heroes[1], game.helper === 'bot' ? 'bot' : 'p2');
    h.x = 90; h.y = 480;
    if (h.ctrl !== 'bot' && h.lives <= 0) { h.out = true; h.dead = true; h.state = 'out'; }
    w.fighters.push(h);
  }
}
function startStory(helper) {
  game = {
    mode: 'story', helper: helper || 'none', heroes: ['danny', 'marcus'], stage: 0, score: 0, nextLife: 20000,
    lives: { p1: 3, p2: 3 }, continues: 0, fightType: '1v1'
  };
  if (typeof startCutscene === 'function') startCutscene('intro', () => startStage(0));
  else startStage(0);
}
function startStage(idx) {
  if (!game) return;
  game.stage = idx;
  const st = STAGES[idx];
  const w = createWorld(st, idx);
  l_spawnHeroes(w);
  world = w;
  scene = 'play';
  Music.play(st.music);
  l_msg(w, st.name, st.title, 120, '#ffd84a');
}
function saveProgress(nextIdx) {
  if (!game) return;
  store.set('save', {
    mode: 'story', stage: nextIdx, score: game.score, nextLife: game.nextLife, helper: game.helper,
    heroes: game.heroes, lives: { p1: game.lives.p1, p2: game.lives.p2 }, continues: game.continues
  });
}
function continueFromSave() {
  const s = store.get('save', null);
  if (!s) return false;
  game = {
    mode: 'story', helper: s.helper || 'none', heroes: s.heroes || ['danny', 'marcus'], stage: s.stage || 0,
    score: s.score || 0, nextLife: s.nextLife || 20000,
    lives: Object.assign({ p1: 3, p2: 3 }, s.lives || {}), continues: s.continues || 0, fightType: '1v1'
  };
  if (game.lives.p1 < 1) game.lives.p1 = 3;
  if (game.stage > STAGES.length - 1) game.stage = STAGES.length - 1;
  startStage(game.stage);
  return true;
}
function continueGame() {
  if (!game) return;
  game.continues++;
  game.lives.p1 = 3;
  if (game.helper === 'p2') game.lives.p2 = 3;
  game.score = 0; game.nextLife = 20000;
  startStage(game.stage);
}
function startFight(fightType, heroId, helper) {
  const keys = Object.keys(HEROES);
  if (!HEROES[heroId]) heroId = 'danny';
  const other = keys.find(k => k !== heroId) || 'marcus';
  helper = helper || 'none';
  if (fightType === '1v1') helper = 'none';
  game = {
    mode: 'fight', helper, heroes: [heroId, other], stage: 0, score: 0, nextLife: Infinity,
    lives: { p1: 1, p2: 1 }, continues: 0, fightType: fightType || '1v1'
  };
  const w = createWorld(ARENA, 4);
  l_spawnHeroes(w);
  const p1 = w.fighters[0]; p1.x = 220; p1.y = 450;
  if (w.fighters[1]) { w.fighters[1].x = 150; w.fighters[1].y = 490; }
  const types = game.fightType === '2v2' ? ['boss', 'bull'] : ['boss'];
  types.forEach((ty, i) => {
    const b = spawnEnemy(w, ty, 1);
    b.x = W - 200 + i * 90; b.y = i ? 420 : 470; b.facing = -1; b.cd = 70;
    l_startRoar(w, b, 'intro');
  });
  world = w;
  scene = 'play';
  Music.play('boss');
  l_msg(w, 'FIGHT!', game.fightType === '2v2' ? '2 VS 2' : '1 VS 1', 100, '#ff5a3a');
}
