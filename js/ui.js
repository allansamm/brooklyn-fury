'use strict';
// =====================================================================
// BROOKLYN FURY - ui.js
// Main loop, scenes, menus, HUD, comic cutscenes, high scores, credits.
// All private helpers/state are prefixed u_ . Public: drawHUD, startCutscene and the ui hooks.
// =====================================================================

const u_s = {
  frame: 0, tw: null, cur: null, menus: {}, mouse: { x: -1, y: -1, moved: false },
  cs: null, sc: null, cont: null, go: null, fo: null, ini: null, cr: null, hl: -1,
  pf: null, charSel: 0, ctrl: { row: 0, col: 0 }, ctrlBack: 'menu', settingsBack: 'main',
  looks: null, bgCache: {}, halftone: null, comboN: 0, comboPop: 0, errs: {}, last: 0, acc: 0
};

// ---------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------
function u_guard(tag, fn) {
  try { fn(); return true; } catch (e) {
    const k = tag + ':' + e.message;
    if (!u_s.errs[k]) { u_s.errs[k] = 1; console.error('[ui ' + tag + ']', e); }
    return false;
  }
}
const u_ok = () => Input.menuHit('ok') || !!Input.click;
function u_inRect(p, x, y, w, h) { return p && p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h; }
function u_dim(c, a) { c.fillStyle = 'rgba(0,0,0,' + a + ')'; c.fillRect(0, 0, W, H); }
function u_blink(period = 30) { return Math.floor(u_s.frame / period) % 2 === 0; }
function u_tri(c, x, y, size, dir, col) { // small triangle pointing left(-1)/right(1)/up(2)/down(3)
  c.beginPath();
  if (dir === 1) { c.moveTo(x - size, y - size); c.lineTo(x + size, y); c.lineTo(x - size, y + size); }
  else if (dir === -1) { c.moveTo(x + size, y - size); c.lineTo(x - size, y); c.lineTo(x + size, y + size); }
  else if (dir === 2) { c.moveTo(x - size, y + size); c.lineTo(x, y - size); c.lineTo(x + size, y + size); }
  else { c.moveTo(x - size, y - size); c.lineTo(x, y + size); c.lineTo(x + size, y - size); }
  c.closePath(); c.fillStyle = col; c.fill(); c.lineWidth = 2; c.strokeStyle = '#000'; c.stroke();
}
function u_actor(look, scale, facing, state, casual) {
  return {
    look, scale, facing, state, st: 0, anim: 0, casual: !!casual, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, hp: 100, maxHp: 100, lag: 100,
    weapon: null, wdur: 0, atk: null, flash: 0, inv: 0, jk: 0, kneeT: 0, dead: false, out: false, team: 'hero', kind: 'cut', boss: false, mini: false, phase2: false, deadT: 0
  };
}
function u_lookOf(id) {
  if (!u_s.looks) {
    u_s.looks = {
      danny: HEROES.danny.look, marcus: HEROES.marcus.look, kat: HEROES.kat.look, leo: LEO_LOOK,
      boss: BOSS_LOOK(1), rocco: ENEMIES.rocco.look(), thug: ENEMIES.thug.look(),
      brutus: ENEMIES.brutus.look(), lucky: ENEMIES.lucky.look()
    };
  }
  return u_s.looks[id] || HEROES.danny.look;
}
function u_fullscreenOn() { return !!document.fullscreenElement; }
function u_toggleFullscreen() {
  try {
    if (document.fullscreenElement) { const p = document.exitFullscreen(); if (p && p.catch) p.catch(() => { }); }
    else { const p = document.documentElement.requestFullscreen(); if (p && p.catch) p.catch(() => { }); }
  } catch (e) { /* ignore */ }
}

// ---------------------------------------------------------------------
// title world (backdrop for title, menus, credits, scores)
// ---------------------------------------------------------------------
function u_makeTitleWorld() {
  u_guard('titleWorld', () => {
    const ci = Math.max(0, STAGES.findIndex(s => s.club)); // the night-rain Club Moretti street
    const w = createWorld(STAGES[ci], ci);
    w.fighters = []; w.items = []; w.parts = []; w.bullets = []; w.floats = []; w.msgs = [];
    w.props = (w.props || []).filter(p => p.type !== 'leo');
    w.spawnQ = []; w.lock = null; w.camX = 0; w.shake = 0; w.flash = 0; w.freeze = 0; w.combo = null; w.lastHit = null;
    u_s.tw = w;
  });
}
function u_updateTitleWorld() {
  const w = u_s.tw; if (!w) return;
  w.frame = (w.frame || 0) + 1; w.time = (w.time || 0) + 1;
  w.camX = Math.max(0, (w.len - W)) * (0.5 - 0.5 * Math.cos(u_s.frame * 0.0006));
  u_guard('ambient', () => updateAmbient(w));
}
function u_drawBack(c, darken) {
  if (u_s.tw) u_guard('titleRender', () => renderWorld(c, u_s.tw));
  else { const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#03040c'); g.addColorStop(1, '#2a1c44'); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  if (darken) u_dim(c, darken);
}
function u_useTitleWorld() { if (!u_s.tw) u_makeTitleWorld(); if (u_s.tw) world = u_s.tw; }

// ---------------------------------------------------------------------
// logo
// ---------------------------------------------------------------------
function u_logo(c, cx, cy, size, tilt = -0.045) {
  c.save(); c.translate(cx, cy); c.rotate(tilt);
  c.font = size + 'px ' + TF; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.miterLimit = 2;
  const s = 'BROOKLYN FURY';
  c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillText(s, 7, 11);
  c.strokeStyle = '#000'; c.lineWidth = size * 0.24; c.strokeText(s, 0, 0);
  c.strokeStyle = '#8a0c0c'; c.lineWidth = size * 0.13; c.strokeText(s, 0, 0);
  const g = c.createLinearGradient(0, -size * 0.5, 0, size * 0.5);
  g.addColorStop(0, '#fff3a6'); g.addColorStop(0.28, '#ffc426'); g.addColorStop(0.6, '#ff7a18'); g.addColorStop(1, '#d40f0f');
  c.fillStyle = g; c.fillText(s, 0, 0);
  c.strokeStyle = 'rgba(255,255,255,0.4)'; c.lineWidth = 1.5; c.strokeText(s, 0, -1);
  c.restore();
}

// ---------------------------------------------------------------------
// generic menu system
// ---------------------------------------------------------------------
function u_menu(id, o) {
  const m = Object.assign({ id, sel: 0, ih: 44, top: 200, title: '', logo: false, items: () => [], back: null }, o);
  u_s.menus[id] = m; return m;
}
function u_menuRowRect(m, i) { return { x: W / 2 - 240, y: m.top + i * m.ih - m.ih / 2 + 2, w: 480, h: m.ih - 4 }; }
function u_menuStep(m, items, dir) {
  const n = items.length; let i = m.sel;
  for (let k = 0; k < n; k++) { i = (i + dir + n) % n; if (!items[i].disabled) { m.sel = i; return; } }
}
function u_menuUpdate(m) {
  if (!m) return;
  const items = m.items(), n = items.length;
  if (m.sel >= n) m.sel = 0;
  if (items[m.sel] && items[m.sel].disabled) u_menuStep(m, items, 1);
  if (Input.menuHit('up')) { u_menuStep(m, items, -1); Sound.play('move'); }
  else if (Input.menuHit('down')) { u_menuStep(m, items, 1); Sound.play('move'); }
  const it = items[m.sel];
  if (it && it.adj) {
    if (Input.menuHit('left')) { it.adj(-1); Sound.play('move'); return; }
    if (Input.menuHit('right')) { it.adj(1); Sound.play('move'); return; }
  }
  if (u_s.mouse.moved) {
    for (let i = 0; i < n; i++) {
      const r = u_menuRowRect(m, i);
      if (!items[i].disabled && u_inRect(u_s.mouse, r.x, r.y, r.w, r.h) && m.sel !== i) { m.sel = i; Sound.play('move'); break; }
    }
  }
  if (Input.click) {
    for (let i = 0; i < n; i++) {
      const r = u_menuRowRect(m, i);
      if (!items[i].disabled && u_inRect(Input.click, r.x, r.y, r.w, r.h)) {
        m.sel = i;
        if (items[i].adj) { items[i].adj(Input.click.x >= W / 2 ? 1 : -1); Sound.play('move'); }
        else if (items[i].act) { Sound.play('select'); items[i].act(); }
        return;
      }
    }
  }
  if (Input.menuHit('ok') && it && !it.disabled) {
    if (it.act) { Sound.play('select'); it.act(); return; }
    if (it.adj) { it.adj(1); Sound.play('move'); return; }
  }
  if (Input.menuHit('back') && m.back) { Sound.play('back'); m.back(); }
}
function u_menuDraw(c, m) {
  if (!m) return;
  const items = m.items(), n = items.length, cx = W / 2;
  const th = m.title ? 46 : 0;
  const py = m.top - m.ih / 2 - 18 - th, ph = n * m.ih + 36 + th;
  c.fillStyle = 'rgba(8,8,20,0.74)'; rrect(c, cx - 262, py, 524, ph, 16); c.fill();
  c.lineWidth = 2; c.strokeStyle = 'rgba(255,170,60,0.55)'; c.stroke();
  if (m.title) txt(c, m.title, cx, py + 34, 30, '#ffb52e');
  const pulse = 0.5 + 0.5 * Math.sin(u_s.frame * 0.15);
  for (let i = 0; i < n; i++) {
    const it = items[i], y = m.top + i * m.ih, sel = i === m.sel && !it.disabled;
    if (sel) {
      const r = u_menuRowRect(m, i);
      const g = c.createLinearGradient(r.x, 0, r.x + r.w, 0);
      g.addColorStop(0, 'rgba(255,160,30,0.95)'); g.addColorStop(1, 'rgba(205,30,30,0.95)');
      c.fillStyle = g; rrect(c, r.x, r.y, r.w, r.h, 10); c.fill();
      c.strokeStyle = 'rgba(255,255,255,' + (0.6 + 0.4 * pulse) + ')'; c.lineWidth = 2; c.stroke();
    }
    const col = it.disabled ? '#6a6a76' : sel ? '#ffffff' : '#d8d8e4';
    if (it.val) {
      txt(c, it.label, cx - 216, y, 22, col, 'left');
      const vs = it.val();
      txt(c, vs, cx + 130, y, 22, sel ? '#fff7b0' : col, 'center');
      if (sel) {
        c.font = '22px ' + TF; const tw = c.measureText(vs).width / 2 + 20 + pulse * 3;
        u_tri(c, cx + 130 - tw, y, 8, -1, '#fff'); u_tri(c, cx + 130 + tw, y, 8, 1, '#fff');
      }
    } else txt(c, it.label, cx, y, 26, col, 'center');
  }
}

// ---------------------------------------------------------------------
// menu definitions
// ---------------------------------------------------------------------
function u_goTitle() {
  u_useTitleWorld(); scene = 'title'; u_s.cur = null; Music.play('menu');
}
function u_goMenu(id) {
  u_useTitleWorld(); scene = 'menu'; u_s.cur = u_s.menus[id || 'main']; Music.play('menu');
}
function u_openControls() { u_s.ctrlBack = scene; u_s.ctrl.row = 0; u_s.ctrl.col = 0; scene = 'controls'; }
function u_openSettings(back) {
  u_s.settingsBack = back; u_s.menus.settings.sel = 0; u_s.cur = u_s.menus.settings;
}
function u_pause() {
  if (scene !== 'play') return;
  scene = 'pause'; u_s.menus.pause.sel = 0; u_s.cur = u_s.menus.pause; Sound.play('select');
}
function u_startFightSel(type, helper) { u_s.pf = { type, helper }; u_s.charSel = 0; scene = 'charselect'; }

function u_buildMenus() {
  u_menu('main', {
    top: 210, ih: 42, logo: true,
    back: () => { scene = 'title'; },
    items: () => [
      { label: 'STORY MODE', act: () => { u_s.cur = u_s.menus.story; u_s.menus.story.sel = 0; } },
      { label: 'FIGHT MODE', act: () => { u_s.cur = u_s.menus.fight; u_s.menus.fight.sel = 0; } },
      { label: 'CONTINUE', disabled: !store.get('save', null), act: () => continueFromSave() },
      { label: 'HIGH SCORES', act: () => u_showScores(-1) },
      { label: 'SETTINGS', act: () => u_openSettings('main') },
      { label: 'HOW TO PLAY', act: () => { scene = 'howto'; } },
      { label: 'CREDITS', act: () => u_startCredits(null, false) }
    ]
  });
  u_menu('story', {
    top: 230, ih: 48, logo: true, title: 'STORY MODE',
    back: () => { u_s.cur = u_s.menus.main; },
    items: () => [
      { label: 'SOLO', act: () => startStory('none') },
      { label: 'WITH HELPER BOT', act: () => startStory('bot') },
      { label: 'WITH PLAYER 2', act: () => startStory('p2') },
      { label: 'BACK', act: () => { u_s.cur = u_s.menus.main; } }
    ]
  });
  u_menu('fight', {
    top: 230, ih: 48, logo: true, title: 'FIGHT MODE',
    back: () => { u_s.cur = u_s.menus.main; },
    items: () => [
      { label: '1 VS 1 BOSS', act: () => u_startFightSel('1v1', 'none') },
      { label: '1 + BOT VS 2 BOSSES', act: () => u_startFightSel('2v2', 'bot') },
      { label: '1 + PLAYER 2 VS 2 BOSSES', act: () => u_startFightSel('2v2', 'p2') },
      { label: 'BACK', act: () => { u_s.cur = u_s.menus.main; } }
    ]
  });
  const stepVol = (key, d) => { settings[key] = clamp(Math.round((settings[key] + d * 0.1) * 10) / 10, 0, 1); saveSettings(); if (key === 'sfx') Sound.play('punch'); };
  u_menu('settings', {
    top: 160, ih: 40, title: 'SETTINGS',
    back: () => { u_s.cur = u_s.settingsBack === 'pause' ? u_s.menus.pause : u_s.menus.main; },
    items: () => [
      { label: 'DIFFICULTY', val: () => DIFF[settings.difficulty].name, adj: d => { settings.difficulty = (settings.difficulty + d + DIFF.length) % DIFF.length; saveSettings(); } },
      { label: 'MUSIC STYLE', val: () => (MUSIC_STYLES.find(s => s.id === settings.musicStyle) || MUSIC_STYLES[0]).name, adj: d => {
        const i = Math.max(0, MUSIC_STYLES.findIndex(s => s.id === settings.musicStyle));
        settings.musicStyle = MUSIC_STYLES[(i + d + MUSIC_STYLES.length) % MUSIC_STYLES.length].id; saveSettings(); Music.restyle(); } },
      { label: 'MUSIC VOLUME', val: () => Math.round(settings.music * 100) + '%', adj: d => stepVol('music', d) },
      { label: 'SOUND EFFECTS', val: () => Math.round(settings.sfx * 100) + '%', adj: d => stepVol('sfx', d) },
      { label: 'SCREEN SHAKE', val: () => settings.shake ? 'ON' : 'OFF', adj: () => { settings.shake = !settings.shake; saveSettings(); } },
      { label: 'FULL SCREEN', val: () => u_fullscreenOn() ? 'ON' : 'OFF', adj: () => u_toggleFullscreen() },
      { label: 'CONTROLS', act: () => u_openControls() },
      { label: 'BACK', act: () => { u_s.cur = u_s.settingsBack === 'pause' ? u_s.menus.pause : u_s.menus.main; } }
    ]
  });
  u_menu('pause', {
    top: 235, ih: 50, title: 'PAUSED',
    back: () => { scene = 'play'; },
    items: () => [
      { label: 'RESUME', act: () => { scene = 'play'; } },
      { label: 'SETTINGS', act: () => u_openSettings('pause') },
      { label: 'RESTART STAGE', act: () => u_restart() },
      { label: 'QUIT TO MENU', act: () => { u_goMenu('main'); } }
    ]
  });
  u_menu('fightover', {
    top: 345, ih: 50,
    items: () => [
      { label: 'REMATCH', act: () => u_restart() },
      { label: 'MAIN MENU', act: () => u_goMenu('main') }
    ]
  });
}
function u_restart() {
  if (!game) { u_goMenu('main'); return; }
  if (game.mode === 'fight') startFight(game.fightType, game.heroes && game.heroes[0], game.helper);
  else startStage(game.stage);
}

// ---------------------------------------------------------------------
// high scores
// ---------------------------------------------------------------------
function u_scores() { const s = store.get('scores', []); return Array.isArray(s) ? s : []; }
function u_qualifies(score) {
  if (!(score > 0)) return false;
  const s = u_scores();
  return s.length < 5 || score > s[s.length - 1].score;
}
function u_addScore(name, score, stage) {
  const s = u_scores();
  const e = { name, score, stage, date: new Date().toISOString().slice(0, 10) };
  s.push(e); s.sort((a, b) => b.score - a.score);
  const idx = s.indexOf(e);
  store.set('scores', s.slice(0, 5));
  return idx < 5 ? idx : -1;
}
function u_showScores(hl) { u_useTitleWorld(); scene = 'scores'; u_s.hl = hl; }
function u_startInitials(score, stage) {
  const last = String(store.get('lastname', 'AAA') || 'AAA').toUpperCase().padEnd(3, 'A').slice(0, 3);
  u_useTitleWorld();
  u_s.ini = { l: last.split('').map(ch => Math.max(0, Math.min(25, ch.charCodeAt(0) - 65))), pos: 0, score, stage };
  scene = 'initials';
}
function u_afterRun() {
  if (game && game.mode === 'story' && u_qualifies(game.score)) u_startInitials(game.score, Math.min(4, (game.stage | 0) + 1));
  else u_goMenu('main');
}

// ---------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------
function u_bar(c, x, y, w, h, frac, lag, side, col) {
  frac = clamp(frac || 0, 0, 1); lag = clamp(lag == null ? frac : lag, 0, 1);
  c.fillStyle = '#000'; rrect(c, x - 2, y - 2, w + 4, h + 4, 5); c.fill();
  c.fillStyle = '#3a1520'; c.fillRect(x, y, w, h);
  const fx = f => side > 0 ? x : x + w - w * f;
  if (lag > frac) { c.fillStyle = '#e8352f'; c.fillRect(fx(lag), y, w * lag, h); }
  if (frac > 0) {
    c.fillStyle = col || (frac > 0.5 ? '#4cd04c' : frac > 0.25 ? '#e8c020' : '#e03030');
    c.fillRect(fx(frac), y, w * frac, h);
    c.fillStyle = 'rgba(255,255,255,0.28)'; c.fillRect(fx(frac), y, w * frac, h * 0.4);
  }
}
function u_flameIcon(c, x, y, ready) { // ready 0..1 (1 = available)
  c.save(); c.translate(x, y);
  c.fillStyle = '#16141e'; c.beginPath(); c.arc(0, 0, 13, 0, Math.PI * 2); c.fill();
  c.lineWidth = 2; c.strokeStyle = ready >= 1 ? '#ff9a30' : '#555'; c.stroke();
  const fl = (s, col) => {
    c.fillStyle = col; c.beginPath(); c.moveTo(0, -10 * s); c.bezierCurveTo(8 * s, -3 * s, 8 * s, 6 * s, 0, 9 * s);
    c.bezierCurveTo(-8 * s, 6 * s, -8 * s, -3 * s, 0, -10 * s); c.fill();
  };
  fl(1, ready >= 1 ? '#ff6a1a' : '#6a5a5a'); fl(0.55, ready >= 1 ? '#ffe070' : '#8a8080');
  if (ready < 1) {
    c.fillStyle = 'rgba(10,10,20,0.7)'; c.beginPath(); c.moveTo(0, 0);
    c.arc(0, 0, 12, -Math.PI / 2 + ready * Math.PI * 2, Math.PI * 1.5); c.closePath(); c.fill();
  }
  c.restore();
}
function u_hudPlayer(c, w, f, side) {
  const X = (o, wd = 0) => side > 0 ? o : W - o - wd, al = side > 0 ? 'left' : 'right';
  const out = f.state === 'out' || (typeof f.lives === 'number' && f.lives <= 0 && f.dead);
  c.save(); if (out) c.globalAlpha = 0.5;
  const px = X(10, 54);
  c.fillStyle = '#1b1b2a'; rrect(c, px, 6, 54, 54, 8); c.fill();
  c.save(); rrect(c, px, 6, 54, 54, 8); c.clip(); drawHead(c, f.look, px + 27, 38, 1.45); c.restore();
  const tag = f.ctrl === 'p1' ? 'P1' : f.ctrl === 'p2' ? 'P2' : 'BOT';
  const tcol = f.ctrl === 'p1' ? '#3a8fe0' : f.ctrl === 'p2' ? '#3cb860' : '#8a8a96';
  c.lineWidth = 3; c.strokeStyle = tcol; rrect(c, px, 6, 54, 54, 8); c.stroke();
  txt(c, f.name || (HEROES[f.id] && HEROES[f.id].name) || 'HERO', X(72), 14, 17, '#fff', al);
  const bx = X(72 + 240 - 30, 30);
  c.fillStyle = tcol; rrect(c, bx, 6, 30, 16, 4); c.fill(); c.lineWidth = 2; c.strokeStyle = '#000'; c.stroke();
  txt(c, tag, bx + 15, 14.5, 11, '#fff', 'center', true, false);
  u_bar(c, X(72, 240), 28, 240, 16, f.hp / f.maxHp, (f.lag != null ? f.lag : f.hp) / f.maxHp, side);
  if (typeof f.lives === 'number') {
    if (f.lives <= 6) for (let i = 0; i < f.lives; i++) drawHead(c, f.look, side > 0 ? 82 + i * 17 : W - 82 - i * 17, 56, 0.5);
    else txt(c, 'x' + f.lives, X(76), 55, 15, '#fff', al);
  }
  if (f.ctrl === 'p1' || f.ctrl === 'p2') {
    u_flameIcon(c, side > 0 ? 202 : W - 202, 55, 1 - clamp((f.flameCd || 0) / FLAME_CD, 0, 1));
  }
  if (f.weapon && f.weapon !== 'gun') {
    const wx = side > 0 ? 250 : W - 250;
    drawItemIcon(c, 'weapon', f.weapon, wx, 55, 0.85);
    txt(c, 'x' + (f.wdur | 0), wx + (side > 0 ? 24 : -24), 55, 12, '#fff', 'center', true);
  }
  if (out) txt(c, 'OUT', side > 0 ? 180 : W - 180, 55, 18, '#ff5050');
  c.restore();
}
function u_drawMsgs(c, w) {
  const ms = w.msgs || [];
  for (let i = 0; i < ms.length && i < 3; i++) {
    const m = ms[i], dur = m.dur || 120, t = m.t || 0;
    const a = Math.min(1, t / 8, (dur - t) / 16); if (a <= 0) continue;
    const sc = t < 12 ? 1 + 0.6 * (1 - t / 12) : 1;
    c.save(); c.globalAlpha = clamp(a, 0, 1); c.translate(W / 2, 200 + i * 100); c.scale(sc, sc);
    txt(c, m.text, 0, 0, m.size || 76, m.col || '#ffd23a');
    if (m.sub) txt(c, m.sub, 0, 54, 34, '#ffffff');
    c.restore();
  }
}
function drawHUD(c, w) {
  if (!w || !game) return;
  const fs = w.fighters || [];
  const heroes = fs.filter(f => f.team === 'hero');
  const p1 = heroes.find(f => f.ctrl === 'p1') || heroes[0];
  const p2 = heroes.find(f => f !== p1);
  const g = c.createLinearGradient(0, 0, 0, 78); g.addColorStop(0, 'rgba(0,0,0,0.78)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.fillRect(0, 0, W, 78);
  if (p1) u_hudPlayer(c, w, p1, 1);
  if (p2) u_hudPlayer(c, w, p2, -1);
  // score + stage
  txt(c, 'SCORE', W / 2, 12, 12, '#ffd23a', 'center', true);
  txt(c, String(game.score | 0).padStart(7, '0'), W / 2, 34, 28, '#fff');
  const st = w.st || {};
  txt(c, game.mode === 'fight' ? 'FIGHT MODE' : (st.name || '') + (st.title ? ' - ' + st.title : ''), W / 2, 58, 13, '#c8c8d8', 'center', true);
  // last hit enemy
  const lh = w.lastHit;
  if (lh && lh.t > 0 && lh.f && !lh.f.boss && lh.f.maxHp) {
    c.save(); c.globalAlpha = Math.min(1, lh.t / 30);
    txt(c, lh.f.name || lh.f.label || 'ENEMY', W / 2, 84, 14, '#ffd0d0');
    u_bar(c, W / 2 - 110, 96, 220, 10, lh.f.hp / lh.f.maxHp, lh.f.lag != null ? lh.f.lag / lh.f.maxHp : lh.f.hp / lh.f.maxHp, 1, '#e0602a');
    c.restore();
  }
  // boss bars
  const bosses = fs.filter(f => f.boss && f.team === 'enemy' && (f.hp > 0 || (f.lag || 0) > 0));
  if (bosses.length) {
    const n = bosses.length, bw = (W - 80 - (n - 1) * 24) / n;
    for (let i = 0; i < n; i++) {
      const b = bosses[i], x = 40 + i * (bw + 24);
      txt(c, b.name || 'BOSS', x + bw / 2, H - 44, 15, '#fff');
      u_bar(c, x, H - 32, bw, 16, b.hp / b.maxHp, (b.lag != null ? b.lag : b.hp) / b.maxHp, 1, b.hp / b.maxHp > 0.5 ? '#d83a1a' : '#ff2a2a');
    }
  }
  // combo
  const cb = w.combo;
  if (cb && cb.t > 0 && cb.n >= 2) {
    const pop = u_s.comboPop > 0 ? 1 + u_s.comboPop * 0.03 : 1;
    const col = cb.n >= 8 ? '#ff5a2a' : cb.n >= 4 ? '#ffd23a' : '#ffffff';
    c.save(); c.globalAlpha = Math.min(1, cb.t / 15); c.translate(W - 26, 135); c.scale(pop, pop);
    txt(c, cb.n + ' HITS!', 0, 0, 30 + Math.min(cb.n, 10) * 2, col, 'right'); c.restore();
  }
  // GO arrow
  let enemies = 0; for (const f of fs) if (f.team === 'enemy' && !f.dead) enemies++;
  const free = !w.lock && !enemies && !(w.spawnQ && w.spawnQ.length) && !w.done && !(st.arena) && w.camX < w.len - W - 2 && !w.bossDown;
  if ((w.goT > 0 || free) && u_blink(22)) {
    const ox = Math.sin(u_s.frame * 0.25) * 8;
    txt(c, 'GO', W - 120 + ox, 250, 54, '#ffd23a');
    u_tri(c, W - 52 + ox, 250, 22, 1, '#ffd23a');
  }
  u_drawMsgs(c, w);
}

// ---------------------------------------------------------------------
// ui hooks called by logic.js
// ---------------------------------------------------------------------
function onBossIntro(w, done) {
  startCutscene('boss', () => { scene = 'play'; done(); });
}
function onStageClear(w, bonus) {
  const b = bonus || {};
  u_s.sc = { w, t: 0, idx: w && w.idx != null ? w.idx : (game ? game.stage : 0), b: { health: b.health | 0, time: b.time | 0, total: b.total | 0 } };
  scene = 'stageclear';
}
function onAllHumansOut(w) {
  u_s.cont = { t: 600, w };
  scene = 'continue';
}
function onStoryWin(w) {
  Music.play('ending');
  startCutscene('ending', () => u_startCredits(game ? game.score : 0, true));
}
function onFightOver(w, won) {
  u_s.fo = { won: !!won, t: 0 };
  u_s.menus.fightover.sel = 0; u_s.cur = u_s.menus.fightover;
  scene = 'fightover'; Music.play(won ? 'ending' : 'gameover');
}
function u_gameOver() {
  u_s.go = { t: 0 }; scene = 'gameover'; Music.play('gameover');
}

// ---------------------------------------------------------------------
// credits
// ---------------------------------------------------------------------
function u_startCredits(score, afterRun) {
  const L = [];
  const add = (t, size, col, gap) => L.push({ t, size, col, gap: gap == null ? 40 : gap });
  add('BROOKLYN FURY', 64, '#ffb52e', 70);
  add('NEW YORK - 1992', 24, '#ffffff', 90);
  add('CREATED BY', 22, '#ff7a3a', 40);
  add('ALLAN SAMM', 36, '#ffffff', 90);
  add('STARRING', 22, '#ff7a3a', 40);
  add('AXEL SAMM', 30, '#fff', 38); add('ALEX SAMM', 30, '#fff', 38); add('KAT', 30, '#fff', 38); add('LITTLE LEO', 30, '#fff', 80);
  add('THE MORETTI FAMILY', 22, '#ff7a3a', 40);
  add('DON CARLO MORETTI', 28, '#fff', 36); add('TONY "THE BULL" MORETTI', 28, '#fff', 36);
  add('ROCCO', 26, '#ddd', 34); add('VIPER', 26, '#ddd', 34); add('DUKE', 26, '#ddd', 34);
  add('AND A LOT OF THUGS', 22, '#aaa', 80);
  add('LOCATIONS', 22, '#ff7a3a', 40);
  for (const s of STAGES) add(s.title, 28, '#fff', 36);
  add('', 10, '#fff', 40);
  add('GRAPHICS', 22, '#ff7a3a', 36); add('Every pixel drawn in code', 24, '#fff', 60);
  add('MUSIC AND SOUND', 22, '#ff7a3a', 36); add('Made live with Web Audio', 24, '#fff', 80);
  add('THANKS FOR PLAYING!', 40, '#ffd23a', 80);
  if (score != null) { add('FINAL SCORE', 24, '#ff7a3a', 40); add(String(score | 0).padStart(7, '0'), 56, '#fff', 40); }
  let total = 0; for (const l of L) total += l.gap;
  u_useTitleWorld(); u_s.cr = { L, total, y: H + 30, afterRun: !!afterRun, t: 0, fast: false };
  scene = 'credits'; Music.play('ending');
}
function u_creditsDone() {
  const afterRun = u_s.cr && u_s.cr.afterRun; u_s.cr = null;
  if (afterRun) u_afterRun(); else u_goMenu('main');
}

// ---------------------------------------------------------------------
// comic cutscenes: backgrounds
// ---------------------------------------------------------------------
const u_PW = 860, u_PH = 430, u_PX = 50, u_PY = 30, u_SLIDE = 18;
const u_BUBFONT = 'bold 19px "Comic Sans MS", "Comic Neue", ' + BF;

function u_bgCanvas(key, painter) {
  let cvs = u_s.bgCache[key]; if (cvs) return cvs;
  cvs = document.createElement('canvas'); cvs.width = u_PW * 2; cvs.height = u_PH * 2;
  const c = cvs.getContext('2d'); c.scale(2, 2);
  painter(c, u_PW, u_PH);
  const g = c.createRadialGradient(u_PW / 2, u_PH / 2, u_PH * 0.35, u_PW / 2, u_PH / 2, u_PW * 0.62);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.5)'); c.fillStyle = g; c.fillRect(0, 0, u_PW, u_PH);
  u_s.bgCache[key] = cvs; return cvs;
}
function u_glow(c, x, y, r, col, a) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, col.replace('A', a)); g.addColorStop(1, col.replace('A', 0));
  c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
}
function u_blocks(c, r, y0, minH, maxH, minW, maxW, col, win, p, x0, x1) {
  let x = x0;
  while (x < x1) {
    const bw = minW + r() * (maxW - minW), bh = minH + r() * (maxH - minH);
    c.fillStyle = col; c.fillRect(x, y0 - bh, bw + 1, bh);
    if (win) for (let wy = y0 - bh + 8; wy < y0 - 8; wy += 11) for (let wx = x + 5; wx < x + bw - 6; wx += 9) {
      if (r() < p) { c.fillStyle = win; c.fillRect(wx, wy, 4, 6); }
    }
    x += bw;
  }
}
function u_pSkyline(c, w, h, sunrise) {
  const r = rng(sunrise ? 77 : 31);
  const g = c.createLinearGradient(0, 0, 0, h);
  if (sunrise) { g.addColorStop(0, '#2d3a7a'); g.addColorStop(0.45, '#c0507a'); g.addColorStop(0.75, '#ff9a58'); g.addColorStop(1, '#ffe2a0'); }
  else { g.addColorStop(0, '#02030a'); g.addColorStop(0.55, '#15133a'); g.addColorStop(1, '#43285a'); }
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  if (sunrise) {
    u_glow(c, 560, h - 130, 330, 'rgba(255,200,120,A)', 0.8);
    c.fillStyle = '#fff2c0'; c.beginPath(); c.arc(560, h - 130, 62, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 2;
    for (let i = 0; i < 6; i++) { const bx = 120 + r() * 600, by = 60 + r() * 100; c.beginPath(); c.moveTo(bx - 8, by); c.quadraticCurveTo(bx - 4, by - 6, bx, by); c.quadraticCurveTo(bx + 4, by - 6, bx + 8, by); c.stroke(); }
  } else {
    for (let i = 0; i < 110; i++) { c.fillStyle = 'rgba(255,255,255,' + (0.3 + r() * 0.6) + ')'; const s = 0.6 + r() * 1.3; c.fillRect(r() * w, r() * h * 0.6, s, s); }
    u_glow(c, 700, 88, 120, 'rgba(200,210,255,A)', 0.35);
    c.fillStyle = '#f4f4ff'; c.beginPath(); c.arc(700, 88, 34, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(160,160,190,0.35)'; c.beginPath(); c.arc(690, 80, 7, 0, Math.PI * 2); c.arc(712, 98, 5, 0, Math.PI * 2); c.arc(704, 72, 4, 0, Math.PI * 2); c.fill();
  }
  const cols = sunrise ? ['#7a4a6a', '#4a2f55', '#241a38'] : ['#1b1a3a', '#12112c', '#0a0a1c'];
  const win = sunrise ? 'rgba(255,220,140,0.8)' : '#ffd870';
  u_blocks(c, r, h - 40, 60, 170, 26, 60, cols[0], win, 0.2, -10, w + 20);
  // tower
  const tx = 330, base = h - 40; c.fillStyle = cols[1];
  const lv = [[60, 120], [44, 50], [28, 34], [14, 24]]; let ty = base;
  for (const [lw, lh] of lv) { c.fillRect(tx - lw / 2, ty - lh, lw, lh); ty -= lh; }
  c.fillRect(tx - 1.5, ty - 36, 3, 36);
  u_blocks(c, r, h - 20, 40, 130, 28, 64, cols[1], win, 0.25, -10, w + 20);
  u_blocks(c, r, h, 30, 90, 34, 80, cols[2], win, 0.28, -10, w + 20);
  if (sunrise) {
    c.fillStyle = '#241a30'; c.fillRect(0, 372, w, h - 372);
    c.fillStyle = 'rgba(255,190,120,0.7)'; c.fillRect(0, 372, w, 3);
  } else {
    const f = c.createLinearGradient(0, h - 90, 0, h); f.addColorStop(0, 'rgba(60,40,90,0)'); f.addColorStop(1, 'rgba(60,40,90,0.7)');
    c.fillStyle = f; c.fillRect(0, h - 90, w, 90);
  }
}
function u_pDiner(c, w, h) {
  const r = rng(5);
  const g = c.createLinearGradient(0, 0, 0, 330); g.addColorStop(0, '#efe3c6'); g.addColorStop(1, '#cdbf9f');
  c.fillStyle = g; c.fillRect(0, 0, w, 330);
  c.fillStyle = '#2f8f8a'; c.fillRect(0, 250, w, 80); c.fillStyle = '#fff'; c.fillRect(0, 246, w, 6); c.fillRect(0, 328, w, 5);
  for (let y = 333; y < h; y += 34) for (let x = -((y - 333) / 34 % 2) * 34; x < w; x += 68) {
    c.fillStyle = '#f2f2f2'; c.fillRect(x, y, 34, 34); c.fillStyle = '#b8352a'; c.fillRect(x + 34, y, 34, 34);
  }
  const fg = c.createLinearGradient(0, 333, 0, h); fg.addColorStop(0, 'rgba(0,0,0,0)'); fg.addColorStop(1, 'rgba(0,0,0,0.4)'); c.fillStyle = fg; c.fillRect(0, 333, w, h - 333);
  // window with night city
  c.fillStyle = '#fff'; c.fillRect(56, 50, 280, 190);
  const wg = c.createLinearGradient(0, 58, 0, 232); wg.addColorStop(0, '#0b0d26'); wg.addColorStop(1, '#3a2858'); c.fillStyle = wg; c.fillRect(64, 58, 264, 174);
  u_blocks(c, r, 232, 30, 90, 14, 30, '#14122e', '#ffd870', 0.3, 64, 328);
  c.fillStyle = '#fff'; c.fillRect(194, 58, 4, 174); c.fillRect(64, 142, 264, 4);
  c.font = '34px ' + TF; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = 'rgba(255,60,80,0.3)'; c.fillText('DINER', 196, 100); c.fillStyle = '#ff5a6e'; c.save(); c.globalAlpha = 0.9; c.fillText('DINER', 196, 100); c.restore();
  // counter + stools in back
  c.fillStyle = '#7a5a3a'; c.fillRect(480, 250, 380, 70); c.fillStyle = '#c9d1d8'; c.fillRect(470, 238, 400, 14);
  c.fillStyle = '#b8352a'; for (let x = 520; x < 860; x += 90) { c.fillRect(x - 3, 322, 6, 14); c.beginPath(); c.ellipse(x, 320, 22, 8, 0, 0, Math.PI * 2); c.fill(); }
  // menu board
  c.fillStyle = '#1c1c22'; c.fillRect(540, 70, 220, 110); c.strokeStyle = '#7a5a3a'; c.lineWidth = 6; c.strokeRect(540, 70, 220, 110);
  c.fillStyle = '#fff'; c.font = 'bold 16px ' + BF; c.textAlign = 'left';
  ['PIZZA SLICE  $2', 'BURGER  $4', 'MILKSHAKE  $3', 'COFFEE  $1'].forEach((t, i) => c.fillText(t, 556, 96 + i * 24));
  // pendant lamps
  for (const lx of [150, 430, 700]) {
    c.fillStyle = '#222'; c.fillRect(lx - 1, 0, 2, 26);
    u_glow(c, lx, 50, 150, 'rgba(255,210,120,A)', 0.55);
    c.fillStyle = '#c9a23a'; c.beginPath(); c.moveTo(lx - 28, 48); c.lineTo(lx - 8, 26); c.lineTo(lx + 8, 26); c.lineTo(lx + 28, 48); c.closePath(); c.fill();
    c.fillStyle = '#fff4c0'; c.fillRect(lx - 24, 47, 48, 5);
  }
}
function u_pAlley(c, w, h) {
  const r = rng(9);
  const g = c.createLinearGradient(0, 0, 0, 340); g.addColorStop(0, '#2a1d22'); g.addColorStop(1, '#4a3030'); c.fillStyle = g; c.fillRect(0, 0, w, 340);
  c.strokeStyle = 'rgba(15,8,10,0.7)'; c.lineWidth = 1.5;
  for (let y = 0, row = 0; y < 340; y += 18, row++) {
    c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke();
    for (let x = (row % 2) * 24; x < w; x += 48) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 18); c.stroke(); }
  }
  for (let i = 0; i < 90; i++) { c.fillStyle = 'rgba(' + (r() < 0.5 ? '0,0,0' : '120,60,50') + ',' + (0.08 + r() * 0.1) + ')'; c.fillRect(r() * w, r() * 330, 46, 16); }
  const gr = c.createLinearGradient(0, 330, 0, h); gr.addColorStop(0, '#2a2a34'); gr.addColorStop(1, '#14141a'); c.fillStyle = gr; c.fillRect(0, 330, w, h - 330);
  c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(0, 326, w, 8);
  // fire escape
  c.strokeStyle = '#15151c'; c.lineWidth = 4;
  c.strokeRect(40, 80, 190, 6); for (let x = 46; x < 230; x += 16) { c.beginPath(); c.moveTo(x, 86); c.lineTo(x, 130); c.stroke(); }
  c.beginPath(); c.moveTo(40, 130); c.lineTo(230, 130); c.stroke();
  c.lineWidth = 3; for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(60 + i * 18, 130 + i * 14); c.lineTo(80 + i * 18, 144 + i * 14); c.stroke(); }
  c.beginPath(); c.moveTo(60, 130); c.lineTo(190, 256); c.moveTo(80, 130); c.lineTo(210, 256); c.stroke();
  // steel door with exit sign
  c.fillStyle = '#17171d'; c.fillRect(640, 140, 130, 196);
  c.fillStyle = '#5c646c'; c.fillRect(648, 148, 114, 188); c.fillStyle = '#4a5158'; c.fillRect(648, 148, 114, 6);
  c.fillStyle = '#222'; c.fillRect(738, 236, 8, 20);
  c.fillStyle = '#c01818'; c.fillRect(676, 116, 58, 18); c.fillStyle = '#fff'; c.font = 'bold 13px ' + BF; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('EXIT', 705, 125);
  u_glow(c, 705, 125, 90, 'rgba(255,60,50,A)', 0.4);
  // dumpster + cans + crates
  c.fillStyle = '#2f5a3a'; c.fillRect(70, 268, 150, 68); c.fillStyle = '#244a2e'; c.fillRect(64, 258, 162, 12);
  c.fillStyle = '#111'; c.fillRect(80, 336, 8, 6); c.fillRect(200, 336, 8, 6);
  c.fillStyle = '#7a7e86'; for (const x of [260, 285]) { c.fillRect(x, 290, 20, 46); c.fillStyle = '#5a5e66'; c.fillRect(x - 2, 286, 24, 6); c.fillStyle = '#7a7e86'; }
  c.fillStyle = '#6a4a2a'; c.fillRect(550, 296, 44, 40); c.strokeStyle = '#3a2a18'; c.lineWidth = 2; c.strokeRect(550, 296, 44, 40);
  // hanging bulb and cone
  c.fillStyle = '#111'; c.fillRect(429, 0, 2, 60);
  const cone = c.createLinearGradient(0, 66, 0, 360); cone.addColorStop(0, 'rgba(255,220,130,0.35)'); cone.addColorStop(1, 'rgba(255,220,130,0)');
  c.fillStyle = cone; c.beginPath(); c.moveTo(422, 66); c.lineTo(438, 66); c.lineTo(560, 360); c.lineTo(300, 360); c.closePath(); c.fill();
  u_glow(c, 430, 68, 110, 'rgba(255,220,130,A)', 0.7);
  c.fillStyle = '#fff6c8'; c.beginPath(); c.arc(430, 68, 8, 0, Math.PI * 2); c.fill();
  // puddles
  c.fillStyle = 'rgba(255,220,130,0.18)'; c.beginPath(); c.ellipse(430, 395, 90, 14, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = 'rgba(120,140,200,0.14)'; c.beginPath(); c.ellipse(220, 410, 60, 9, 0, 0, Math.PI * 2); c.ellipse(700, 400, 70, 10, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(0, 0, w, h);
}
function u_pStreet(c, w, h) {
  const r = rng(13);
  const g = c.createLinearGradient(0, 0, 0, 300); g.addColorStop(0, '#1c1646'); g.addColorStop(0.55, '#8a3a72'); g.addColorStop(1, '#ff7a48');
  c.fillStyle = g; c.fillRect(0, 0, w, 300);
  u_glow(c, 600, 270, 260, 'rgba(255,170,90,A)', 0.8);
  c.fillStyle = '#ffd890'; c.beginPath(); c.arc(600, 280, 44, Math.PI, 0); c.fill();
  u_blocks(c, r, 290, 40, 120, 24, 52, '#3a2552', '#ffc870', 0.12, 120, 700);
  // near buildings left/right
  c.fillStyle = '#1b1530'; c.fillRect(0, 20, 190, 290); c.fillRect(710, 60, 150, 250);
  for (let y = 36; y < 290; y += 28) for (let x = 14; x < 180; x += 30) { c.fillStyle = r() < 0.4 ? '#ffc060' : '#2a2142'; c.fillRect(x, y, 14, 18); }
  for (let y = 76; y < 290; y += 28) for (let x = 724; x < 850; x += 30) { c.fillStyle = r() < 0.4 ? '#ffc060' : '#2a2142'; c.fillRect(x, y, 14, 18); }
  // road + sidewalk
  c.fillStyle = '#2b2733'; c.fillRect(0, 296, w, 36);
  c.fillStyle = '#d8b030'; for (let x = 10; x < w; x += 80) c.fillRect(x, 313, 44, 3);
  c.fillStyle = '#4a4252'; c.fillRect(0, 332, w, 8);
  const sw = c.createLinearGradient(0, 340, 0, h); sw.addColorStop(0, '#7d7080'); sw.addColorStop(1, '#4a4054'); c.fillStyle = sw; c.fillRect(0, 340, w, h - 340);
  c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 2;
  for (let y = 340; y < h; y += 26) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
  for (let x = 0; x < w; x += 90) { c.beginPath(); c.moveTo(x, 340); c.lineTo(x - 60, h); c.stroke(); }
  // lamps
  for (const lx of [235, 790]) {
    c.fillStyle = '#17141f'; c.fillRect(lx - 3, 140, 6, 200); c.fillRect(lx - 3, 140, 28, 5);
    u_glow(c, lx + 24, 152, 130, 'rgba(255,200,110,A)', 0.55);
    c.fillStyle = '#ffe9a8'; c.beginPath(); c.ellipse(lx + 24, 150, 10, 5, 0, 0, Math.PI * 2); c.fill();
  }
  // parked car silhouette
  c.fillStyle = '#12101c'; c.fillRect(320, 280, 130, 24); c.fillRect(342, 262, 80, 20); c.beginPath(); c.arc(350, 306, 10, 0, Math.PI * 2); c.arc(425, 306, 10, 0, Math.PI * 2); c.fill();
}
function u_pDocks(c, w, h) {
  const r = rng(21);
  const g = c.createLinearGradient(0, 0, 0, 250); g.addColorStop(0, '#2a2150'); g.addColorStop(0.7, '#c0505a'); g.addColorStop(1, '#ff9448');
  c.fillStyle = g; c.fillRect(0, 0, w, 250);
  u_glow(c, 300, 240, 300, 'rgba(255,170,90,A)', 0.8);
  c.fillStyle = '#ffc070'; c.beginPath(); c.arc(300, 242, 52, Math.PI, 0); c.fill();
  u_blocks(c, r, 250, 20, 80, 16, 40, '#4a3058', '#ffd890', 0.1, 400, 860);
  const wg = c.createLinearGradient(0, 250, 0, 345); wg.addColorStop(0, '#d0745a'); wg.addColorStop(1, '#3a2c4e'); c.fillStyle = wg; c.fillRect(0, 250, w, 95);
  for (let i = 0; i < 40; i++) { c.fillStyle = 'rgba(255,200,130,' + (0.15 + r() * 0.3) + ')'; const ww = 20 + r() * 70; c.fillRect(300 - ww / 2 + (r() - 0.5) * 50, 252 + i * 2.3, ww * (1 - i / 60), 1.6); }
  // cranes
  c.fillStyle = '#1a1424'; c.strokeStyle = '#1a1424'; c.lineWidth = 5;
  for (const cx of [560, 760]) {
    c.fillRect(cx - 4, 90, 8, 160); c.fillRect(cx - 70, 90, 150, 8);
    c.lineWidth = 2; c.beginPath(); c.moveTo(cx, 60); c.lineTo(cx - 70, 90); c.moveTo(cx, 60); c.lineTo(cx + 80, 90); c.stroke();
    c.beginPath(); c.moveTo(cx - 50, 98); c.lineTo(cx - 50, 160); c.stroke(); c.fillRect(cx - 60, 160, 20, 12);
  }
  // boat
  c.fillStyle = '#1a1424'; c.beginPath(); c.moveTo(80, 262); c.lineTo(230, 262); c.lineTo(205, 282); c.lineTo(100, 282); c.closePath(); c.fill();
  c.fillRect(120, 244, 60, 18); c.fillRect(140, 230, 10, 14);
  // containers
  const cc = ['#b03a2a', '#2a5a9a', '#d0a020', '#3a8a4a', '#8a3a8a'];
  const stack = (x, n) => { for (let i = 0; i < n; i++) { const col = cc[Math.floor(r() * cc.length)]; c.fillStyle = col; c.fillRect(x, 300 - i * 30, 110, 30); c.fillStyle = 'rgba(0,0,0,0.25)'; for (let k = 6; k < 110; k += 12) c.fillRect(x + k, 300 - i * 30, 2, 30); c.strokeStyle = 'rgba(0,0,0,0.5)'; c.lineWidth = 2; c.strokeRect(x, 300 - i * 30, 110, 30); } };
  stack(-10, 3); stack(100, 2); stack(750, 3);
  // pier planks
  c.fillStyle = '#5a3d28'; c.fillRect(0, 332, w, h - 332);
  for (let y = 332, row = 0; y < h; y += 22, row++) {
    c.fillStyle = row % 2 ? '#664530' : '#5a3d28'; c.fillRect(0, y, w, 22);
    c.strokeStyle = 'rgba(0,0,0,0.45)'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke();
    for (let x = (row * 97) % 150; x < w; x += 150) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 22); c.stroke(); }
  }
  c.fillStyle = '#2a2230'; for (const x of [90, 480, 830]) { c.fillRect(x, 322, 16, 20); c.fillRect(x - 3, 320, 22, 5); }
  c.fillStyle = 'rgba(255,150,70,0.12)'; c.fillRect(0, 332, w, h - 332);
}
function u_pClub(c, w, h) {
  const r = rng(41);
  const g = c.createLinearGradient(0, 0, 0, 340); g.addColorStop(0, '#07060f'); g.addColorStop(1, '#1d1230'); c.fillStyle = g; c.fillRect(0, 0, w, 340);
  // search lights
  for (const [x, a] of [[120, -0.3], [740, 0.35]]) {
    c.save(); c.translate(x, 330); c.rotate(a);
    const sl = c.createLinearGradient(0, 0, 0, -380); sl.addColorStop(0, 'rgba(200,200,255,0.22)'); sl.addColorStop(1, 'rgba(200,200,255,0)');
    c.fillStyle = sl; c.beginPath(); c.moveTo(-8, 0); c.lineTo(8, 0); c.lineTo(46, -380); c.lineTo(-46, -380); c.closePath(); c.fill(); c.restore();
  }
  // facade
  c.fillStyle = '#1c1424'; c.fillRect(0, 40, w, 296);
  c.strokeStyle = 'rgba(0,0,0,0.4)'; c.lineWidth = 1.5;
  for (let y = 40, row = 0; y < 336; y += 16, row++) {
    c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke();
    for (let x = (row % 2) * 20; x < w; x += 40) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 16); c.stroke(); }
  }
  for (const wx of [60, 190, 590, 720]) {
    c.fillStyle = '#0a0812'; c.fillRect(wx, 170, 80, 110);
    const wg = c.createLinearGradient(0, 170, 0, 280); wg.addColorStop(0, 'rgba(180,60,200,0.55)'); wg.addColorStop(1, 'rgba(60,40,160,0.35)'); c.fillStyle = wg; c.fillRect(wx + 4, 174, 72, 102);
    c.fillStyle = '#0a0812'; c.fillRect(wx + 38, 174, 4, 102); c.fillRect(wx + 4, 222, 72, 4);
  }
  // doors
  c.fillStyle = '#c9a23a'; c.fillRect(322, 146, 216, 192);
  c.fillStyle = '#120a14'; c.fillRect(332, 156, 196, 182);
  c.fillStyle = '#2a1018'; c.fillRect(338, 162, 88, 176); c.fillRect(434, 162, 88, 176);
  c.fillStyle = '#c9a23a'; c.fillRect(416, 240, 6, 30); c.fillRect(438, 240, 6, 30);
  u_glow(c, 430, 250, 130, 'rgba(255,170,80,A)', 0.25);
  // awning
  c.fillStyle = '#7a1020'; c.beginPath(); c.moveTo(300, 150); c.lineTo(560, 150); c.lineTo(580, 176); c.lineTo(280, 176); c.closePath(); c.fill();
  c.fillStyle = '#a01830'; for (let x = 300; x < 560; x += 52) c.fillRect(x, 150, 26, 26);
  // ground + carpet
  const gr = c.createLinearGradient(0, 336, 0, h); gr.addColorStop(0, '#2c2a35'); gr.addColorStop(1, '#17161d'); c.fillStyle = gr; c.fillRect(0, 336, w, h - 336);
  c.fillStyle = '#8a0c20'; c.beginPath(); c.moveTo(332, 338); c.lineTo(528, 338); c.lineTo(640, h); c.lineTo(220, h); c.closePath(); c.fill();
  c.strokeStyle = '#d0a830'; c.lineWidth = 3; c.beginPath(); c.moveTo(332, 338); c.lineTo(220, h); c.moveTo(528, 338); c.lineTo(640, h); c.stroke();
  // rope posts
  for (const [x, y] of [[300, 350], [250, 395], [560, 350], [610, 395]]) {
    c.fillStyle = '#d0a830'; c.fillRect(x - 3, y - 36, 6, 36); c.beginPath(); c.arc(x, y - 38, 6, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#b8b8c0'; c.beginPath(); c.ellipse(x, y, 11, 4, 0, 0, Math.PI * 2); c.fill();
  }
  c.strokeStyle = '#9a1020'; c.lineWidth = 4; c.beginPath(); c.moveTo(300, 322); c.quadraticCurveTo(275, 345, 250, 361); c.moveTo(560, 322); c.quadraticCurveTo(585, 345, 610, 361); c.stroke();
  c.fillStyle = 'rgba(255,60,160,0.07)'; for (let i = 0; i < 8; i++) c.fillRect(r() * w, 340 + r() * 90, 60, 3);
}
// foggy night harbor: the docks panel under a cold fog, with a lighthouse beam
function u_pHarbor(c, w, h) {
  u_pDocks(c, w, h);
  c.fillStyle = 'rgba(20,28,44,0.55)'; c.fillRect(0, 0, w, h);
  const fg = c.createLinearGradient(0, 150, 0, 340); fg.addColorStop(0, 'rgba(170,185,205,0)'); fg.addColorStop(1, 'rgba(170,185,205,0.45)');
  c.fillStyle = fg; c.fillRect(0, 150, w, 190);
  c.fillStyle = '#d8d8e0'; c.fillRect(686, 150, 16, 90); c.fillStyle = '#b02020'; c.fillRect(686, 170, 16, 12); c.fillRect(686, 200, 16, 12);
  c.fillStyle = '#2a2a34'; c.fillRect(682, 140, 24, 12);
  u_glow(c, 694, 146, 40, 'rgba(255,240,180,A)', 0.8);
  c.save(); c.globalCompositeOperation = 'lighter';
  const b = c.createLinearGradient(694, 146, 400, 120); b.addColorStop(0, 'rgba(255,240,190,0.35)'); b.addColorStop(1, 'rgba(255,240,190,0)');
  c.fillStyle = b; c.beginPath(); c.moveTo(694, 146); c.lineTo(380, 90); c.lineTo(380, 160); c.closePath(); c.fill(); c.restore();
}
// sunny Coney Island beach: ocean, sand, boardwalk, Ferris wheel and coaster on the horizon
function u_pBeach(c, w, h) {
  const g = c.createLinearGradient(0, 0, 0, 230); g.addColorStop(0, '#3f8ee0'); g.addColorStop(1, '#bfe4ff'); c.fillStyle = g; c.fillRect(0, 0, w, 230);
  u_glow(c, 130, 70, 90, 'rgba(255,250,200,A)', 0.9); c.fillStyle = '#fff6c0'; c.beginPath(); c.arc(130, 70, 28, 0, Math.PI * 2); c.fill();
  // Ferris wheel
  const fx = 620, fy = 140, R = 78;
  c.strokeStyle = '#d23a3a'; c.lineWidth = 4; c.beginPath(); c.arc(fx, fy, R, 0, Math.PI * 2); c.stroke();
  c.lineWidth = 1.5; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; c.beginPath(); c.moveTo(fx, fy); c.lineTo(fx + Math.cos(a) * R, fy + Math.sin(a) * R); c.stroke();
    c.fillStyle = ['#ffd23a', '#3aa0ff', '#ff6ab0'][i % 3]; c.fillRect(fx + Math.cos(a) * R - 6, fy + Math.sin(a) * R, 12, 10); }
  c.strokeStyle = '#7a2a2a'; c.lineWidth = 5; c.beginPath(); c.moveTo(fx, fy); c.lineTo(fx - 50, 232); c.moveTo(fx, fy); c.lineTo(fx + 50, 232); c.stroke();
  // roller coaster
  c.strokeStyle = '#e8e0d0'; c.lineWidth = 3; c.beginPath(); c.moveTo(720, 232);
  for (let x = 720; x <= w; x += 4) c.lineTo(x, 150 + Math.sin((x - 720) / 26) * 40 + (x - 720) * 0.1); c.stroke();
  c.lineWidth = 1; for (let x = 724; x < w; x += 14) { c.beginPath(); c.moveTo(x, 232); c.lineTo(x, 152 + Math.sin((x - 720) / 26) * 40 + (x - 720) * 0.1); c.stroke(); }
  // ocean with wave lines
  const sea = c.createLinearGradient(0, 230, 0, 300); sea.addColorStop(0, '#1f6fb0'); sea.addColorStop(1, '#3fa8d8'); c.fillStyle = sea; c.fillRect(0, 230, w, 70);
  c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 2;
  for (let y = 244; y < 300; y += 14) { c.beginPath(); for (let x = (y * 7) % 60; x < w; x += 60) { c.moveTo(x, y); c.quadraticCurveTo(x + 10, y - 4, x + 20, y); } c.stroke(); }
  // a surfer on a wave
  c.fillStyle = '#ffd23a'; c.beginPath(); c.ellipse(300, 268, 26, 5, -0.1, 0, Math.PI * 2); c.fill();
  c.strokeStyle = '#3a2418'; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); c.moveTo(292, 264); c.lineTo(298, 246); c.lineTo(308, 264); c.moveTo(298, 246); c.lineTo(299, 232); c.moveTo(299, 238); c.lineTo(286, 244); c.moveTo(299, 238); c.lineTo(312, 236); c.stroke();
  c.fillStyle = '#c68642'; c.beginPath(); c.arc(299, 228, 5, 0, Math.PI * 2); c.fill();
  // sand
  const sd = c.createLinearGradient(0, 300, 0, h); sd.addColorStop(0, '#f0dca0'); sd.addColorStop(1, '#d8bc78'); c.fillStyle = sd; c.fillRect(0, 300, w, h - 300);
  const r = rng(53); c.fillStyle = 'rgba(150,110,50,0.25)'; for (let i = 0; i < 160; i++) c.fillRect(r() * w, 305 + r() * (h - 305), 2, 2);
  // umbrellas + boardwalk planks in front
  for (const [x, col] of [[90, '#e04040'], [470, '#3a8ae0'], [820, '#ffb020']]) {
    c.strokeStyle = '#ddd'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, 300); c.lineTo(x + 6, 352); c.stroke();
    c.fillStyle = col; c.beginPath(); c.moveTo(x - 46, 306); c.quadraticCurveTo(x, 268, x + 46, 306); c.closePath(); c.fill();
    c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(x - 15, 293); c.quadraticCurveTo(x, 280, x + 15, 293); c.lineTo(x + 8, 306); c.lineTo(x - 8, 306); c.closePath(); c.fill();
  }
  c.fillStyle = '#9a7048'; c.fillRect(0, 352, w, h - 352);
  c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 2; for (let x = 0; x < w; x += 46) { c.beginPath(); c.moveTo(x, 352); c.lineTo(x - 20, h); c.stroke(); }
}
const u_BG = {
  skyline: (c, w, h) => u_pSkyline(c, w, h, false), sunrise: (c, w, h) => u_pSkyline(c, w, h, true),
  diner: u_pDiner, alley: u_pAlley, street: u_pStreet, docks: u_pDocks, club: u_pClub, harbor: u_pHarbor, beach: u_pBeach
};
function u_dynBg(c, key, t) { // animated overlays drawn per frame (local panel coords)
  if (key === 'skyline') {
    if (Math.floor(t / 30) % 2 === 0) { c.fillStyle = '#ff2a2a'; c.beginPath(); c.arc(330, u_PH - 40 - 264 - 36, 3, 0, Math.PI * 2); c.fill(); u_glow(c, 330, u_PH - 340, 20, 'rgba(255,40,40,A)', 0.6); }
  } else if (key === 'club') {
    const fl = (Math.floor(t / 4) % 23 === 0) ? 0.35 : 1;
    c.save(); c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '52px ' + TF; c.lineJoin = 'round';
    c.globalAlpha = 0.25 * fl; c.strokeStyle = '#ff3aa8'; c.lineWidth = 16; c.strokeText('CLUB MORETTI', 430, 96);
    c.globalAlpha = 0.5 * fl; c.lineWidth = 8; c.strokeText('CLUB MORETTI', 430, 96);
    c.globalAlpha = fl; c.fillStyle = '#ffe6f4'; c.fillText('CLUB MORETTI', 430, 96);
    c.lineWidth = 2; c.strokeStyle = '#ff3aa8'; c.strokeText('CLUB MORETTI', 430, 96);
    c.restore();
    u_glow(c, 430, 96, 360, 'rgba(255,50,160,A)', 0.15 * fl);
  } else if (key === 'alley') {
    c.fillStyle = 'rgba(160,170,200,0.25)';
    for (let i = 0; i < 3; i++) { const p = ((t * 0.4 + i * 40) % 120) / 120; c.globalAlpha = (1 - p) * 0.35; c.beginPath(); c.arc(300 + i * 8, 330 - p * 120, 10 + p * 28, 0, Math.PI * 2); c.fill(); }
    c.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------------
// comic cutscenes: scripts and engine
// ---------------------------------------------------------------------
function u_script(name) {
  const helper = !!(game && game.helper && game.helper !== 'none');
  const D = (x, o) => Object.assign({ id: 'danny', x, y: 388, s: 1.6, f: 1, st: 'idle', casual: false }, o);
  switch (name) {
    case 'intro': {
      const p4 = helper ? {
        bg: 'street', cast: [{ id: 'marcus', x: 210, y: 388, s: 1.65, f: 1, st: 'idle' }, D(430)],
        cap: 'Axel is going to get his son back. One block at a time.',
        bub: [{ who: 'danny', text: "Hold on, Leo. I'm coming.", at: [600, 112] }, { who: 'marcus', text: "You're not doing this alone, champ.", at: [190, 170] }]
      } : {
        bg: 'street', cast: [D(430, { s: 1.7 })],
        cap: 'Axel is going to get his son back. One block at a time.',
        bub: [{ who: 'danny', text: "Hold on, Leo. I'm coming.", at: [440, 112] }]
      };
      return [
        { bg: 'skyline', cast: [], cap: 'NEW YORK CITY, 1992. After dark, the streets belong to the Moretti family.' },
        {
          bg: 'diner', props: [{ type: 'table', food: 'pizza', x: 430, y: 392, s: 1.7 }],
          cast: [D(285, { st: 'sit', casual: true }), { id: 'leo', x: 575, y: 388, s: 1.3, f: -1, st: 'sit', casual: true }],
          cap: 'Axel Cruz used to box for a living. Now he runs a small gym in Brooklyn and raises his son Leo alone.',
          bub: [{ who: 'leo', text: 'Dad, can we get pizza after?', at: [610, 150] }]
        },
        {
          bg: 'alley', cast: [{ id: 'leo', x: 215, y: 388, s: 1.3, f: 1, st: 'tied' }, { id: 'thug', x: 400, y: 388, s: 1.5, f: -1, st: 'idle' }, { id: 'boss', x: 660, y: 388, s: 1.65, f: -1, st: 'idle' }],
          cap: 'Axel refused to pay the Morettis for "protection". Tonight they took Leo.',
          bub: [{ who: 'boss', text: 'Tell your old man this is what happens when you say no.', at: [600, 112] }]
        },
        p4
      ];
    }
    case 'after0': return [{
      bg: 'street', cast: [D(290), { id: 'rocco', x: 570, y: 388, s: 1.5, f: -1, st: 'down' }],
      cap: 'Rocco talked. The Morettis are moving Leo through the docks tonight.',
      bub: [{ who: 'rocco', text: "Pier 17! Just don't hit me again!", at: [590, 190] }]
    }];
    case 'after1': return [{
      bg: 'docks', cast: [D(430)], cap: "Leo was already gone. A boat log says the Morettis took him out across the harbor.",
      bub: [{ who: 'danny', text: "Then I'm going across.", at: [450, 150] }]
    }];
    case 'after2': return [{
      bg: 'harbor', cast: [D(290), { id: 'brutus', x: 575, y: 388, s: 1.5, f: -1, st: 'down' }],
      cap: 'Brutus cracked. Leo is being held in a beach house near Coney Island.',
      bub: [{ who: 'brutus', text: 'The boardwalk! Blue house at the end!', at: [590, 190] }]
    }];
    case 'after3': return [{
      bg: 'beach', cast: [D(300), { id: 'lucky', x: 590, y: 388, s: 1.45, f: -1, st: 'down' }],
      cap: 'The beach house was empty. In Lucky\'s pocket: a matchbook from a club in the Bronx.',
      bub: [{ who: 'danny', text: 'Almost there, kid.', at: [330, 150] }]
    }];
    case 'after4': return [{
      bg: 'alley', cast: [D(330)], cap: "Duke's keys open the back door of Club Moretti. Last stop.",
      bub: [{ who: 'danny', text: "Let's finish this.", at: [360, 150] }]
    }];
    case 'boss': return [{
      bg: 'club', props: [{ type: 'leo', x: 470, y: 392, s: 1.5 }],
      cast: [D(170), { id: 'boss', x: 710, y: 388, s: 1.7, f: -1, st: 'idle' }],
      bub: [{ who: 'boss', text: 'You walked all this way for the kid? Come and take him, champ.', at: [590, 50] }, { who: 'danny', text: 'Let him go, Moretti.', at: [220, 150] }]
    }];
    case 'ending': return [
      {
        bg: 'club', cast: [D(400, { st: 'hug' }), { id: 'leo', x: 495, y: 388, s: 1.3, f: -1, st: 'hug' }],
        cap: 'Don Carlo Moretti is going away for a very long time.',
        bub: [{ who: 'leo', text: 'Is it over, Dad?', at: [640, 140] }, { who: 'danny', text: "It's over, kid. Let's go home.", at: [250, 150] }]
      },
      {
        bg: 'sunrise', cast: [D(300, { st: 'walk', casual: true, drift: 0.22 }), { id: 'leo', x: 385, y: 388, s: 1.3, f: 1, st: 'walk', casual: true, drift: 0.22 }],
        cap: 'The sun rises over New York. The streets are a little safer this morning.'
      }
    ];
  }
  return [];
}
function startCutscene(name, onDone) {
  const panels = u_script(name);
  if (name === 'intro' || name.indexOf('after') === 0) Music.play('menu');
  else if (name === 'ending') Music.play('ending');
  u_s.cs = { name, panels, i: 0, t: 0, line: 0, ch: 0, wait: 6, onDone };
  scene = 'cutscene';
  if (!panels.length) u_csFinish();
}
function u_csFinish() {
  const cs = u_s.cs; if (!cs) return;
  u_s.cs = null;
  if (cs.onDone) cs.onDone();
}
function u_prepPanel(p) {
  if (p.ready) return; p.ready = true;
  p.actors = (p.cast || []).map(m => ({ m, a: u_actor(u_lookOf(m.id), m.s || 1.6, m.f == null ? 1 : m.f, m.st || 'idle', m.casual) }));
  p.seq = [];
  const c = ctx;
  if (p.cap) {
    c.font = 'bold 18px ' + BF; const lines = wrapText(c, p.cap, 500); let mw = 0;
    for (const l of lines) mw = Math.max(mw, c.measureText(l).width);
    p.seq.push({ kind: 'cap', text: p.cap, lines, w: mw + 28, h: lines.length * 24 + 18, speed: 0.75 });
  }
  const tipUp = { down: 30, sit: 80, tied: 85, hug: 100 };
  for (const b of p.bub || []) {
    c.font = u_BUBFONT; const lines = wrapText(c, b.text, 310); let mw = 0;
    for (const l of lines) mw = Math.max(mw, c.measureText(l).width);
    const bw = mw + 30, bh = lines.length * 24 + 20;
    const m = (p.cast || []).find(q => q.id === b.who) || { x: b.at[0], y: 388, s: 1.6, st: 'idle' };
    const s = m.s || 1.6;
    p.seq.push({ kind: 'bub', text: b.text, lines, x: clamp(b.at[0] - bw / 2, 14, u_PW - 14 - bw), y: b.at[1], w: bw, h: bh, tip: [m.x, (m.y || 388) - (tipUp[m.st] || 108) * s], speed: 0.65 });
  }
}
function u_csUpdate() {
  const cs = u_s.cs; if (!cs) return;
  const p = cs.panels[cs.i]; if (!p) { u_csFinish(); return; }
  u_prepPanel(p);
  cs.t++;
  if (Input.pressed.has('Escape')) { Sound.play('back'); u_csFinish(); return; }
  let ok = u_ok();
  if (cs.t < u_SLIDE) { if (ok) cs.t = u_SLIDE; return; }
  const n = p.seq.length;
  if (ok) {
    if (cs.line < n) { cs.line = n; Sound.play('move'); }
    else {
      cs.i++; Sound.play('select');
      if (cs.i >= cs.panels.length) { u_csFinish(); return; }
      cs.t = 0; cs.line = 0; cs.ch = 0; cs.wait = 6;
    }
    return;
  }
  if (cs.line < n) {
    if (cs.wait > 0) cs.wait--;
    else {
      const L = p.seq[cs.line]; cs.ch += L.speed;
      if (cs.ch >= L.text.length) { cs.line++; cs.ch = 0; cs.wait = 22; }
    }
  }
}
function u_drawTyped(c, lines, x, y, lh, nch, align) {
  let left = nch; c.textAlign = align || 'left'; c.textBaseline = 'middle';
  for (let i = 0; i < lines.length; i++) {
    const s = lines[i]; if (left <= 0) break;
    c.fillText(s.slice(0, Math.floor(left)), x, y + i * lh); left -= s.length + 1;
  }
}
function u_csDraw(c) {
  const cs = u_s.cs; if (!cs) return;
  if (!u_s.halftone) {
    const h = document.createElement('canvas'); h.width = W; h.height = H; const hc = h.getContext('2d');
    hc.fillStyle = '#13111e'; hc.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 14) for (let x = (y / 14 % 2) * 7; x < W; x += 14) {
      hc.fillStyle = '#231e36'; hc.beginPath(); hc.arc(x, y, 1.5 + (y / H) * 2.6, 0, Math.PI * 2); hc.fill();
    }
    u_s.halftone = h;
  }
  c.drawImage(u_s.halftone, 0, 0, W, H);
  const p = cs.panels[cs.i]; if (!p) return;
  u_prepPanel(p);
  const e = Math.min(1, cs.t / u_SLIDE), off = (1 - (1 - Math.pow(1 - e, 3))) * 0 + Math.pow(1 - e, 3) * 900;
  c.save(); c.translate(off, 0);
  c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(u_PX - 4, u_PY + 6, u_PW + 18, u_PH + 18);
  c.fillStyle = '#fff'; c.fillRect(u_PX - 12, u_PY - 12, u_PW + 24, u_PH + 24);
  c.fillStyle = '#000'; c.fillRect(u_PX - 8, u_PY - 8, u_PW + 16, u_PH + 16);
  c.save(); c.beginPath(); c.rect(u_PX, u_PY, u_PW, u_PH); c.clip(); c.translate(u_PX, u_PY);
  const bg = u_bgCanvas(p.bg, u_BG[p.bg] || u_BG.skyline);
  c.drawImage(bg, 0, 0, u_PW, u_PH);
  u_dynBg(c, p.bg, u_s.frame);
  for (const pr of p.props || []) {
    c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(pr.x, pr.y, 60 * (pr.s || 1), 10, 0, 0, Math.PI * 2); c.fill();
    u_guard('prop', () => drawProp(c, { type: pr.type, food: pr.food || null, umbrella: false, shakeT: 0, spray: 0, broken: false, breakable: false, hp: 1, maxHp: 1 }, pr.x, pr.y, pr.s || 1));
  }
  for (const e2 of p.actors) {
    const m = e2.m, a = e2.a, x = (m.x || 0) + (m.drift || 0) * cs.t, y = m.y || 388;
    a.anim = u_s.frame;
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(x, y + 2, 38 * a.scale, 8 * a.scale * 0.8, 0, 0, Math.PI * 2); c.fill();
    u_guard('fighter', () => drawFighter(c, a, x, y));
  }
  // caption / bubbles
  const n = p.seq.length;
  if (cs.t >= u_SLIDE) {
    for (let i = 0; i < n && i <= cs.line; i++) {
      const L = p.seq[i], nch = i < cs.line ? 9999 : cs.ch;
      if (L.kind === 'cap') {
        c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(18, 18, L.w, L.h);
        c.fillStyle = '#ffd84a'; c.fillRect(14, 14, L.w, L.h); c.lineWidth = 3; c.strokeStyle = '#000'; c.strokeRect(14, 14, L.w, L.h);
        c.fillStyle = '#1a1200'; c.font = 'bold 18px ' + BF; u_drawTyped(c, L.lines, 28, 14 + 9 + 12, 24, nch);
      } else {
        const tipx = L.tip[0], tipy = L.tip[1];
        c.fillStyle = '#fff'; c.strokeStyle = '#000'; c.lineWidth = 3;
        rrect(c, L.x, L.y, L.w, L.h, 16); c.fill(); c.stroke();
        const b1 = clamp(tipx - 14, L.x + 16, L.x + L.w - 44), b2 = b1 + 26, by = L.y + L.h;
        c.beginPath(); c.moveTo(b1, by); c.lineTo(clamp(tipx, 20, u_PW - 20), Math.max(by + 14, tipy)); c.lineTo(b2, by); c.closePath();
        c.fillStyle = '#fff'; c.fill(); c.stroke();
        c.fillStyle = '#fff'; c.fillRect(b1 + 1.5, by - 2, b2 - b1 - 3, 5);
        c.fillStyle = '#111'; c.font = u_BUBFONT; u_drawTyped(c, L.lines, L.x + L.w / 2, L.y + 10 + 12, 24, nch, 'center');
      }
    }
    if (cs.line >= n && u_blink(24)) { u_tri(c, u_PW - 26, u_PH - 24, 9, 1, '#ffd84a'); }
  }
  c.restore();
  c.restore();
  txt(c, 'ENTER - NEXT     ESC - SKIP', W / 2, 500, 15, '#b8b4d0', 'center', true);
  txt(c, (cs.i + 1) + '/' + cs.panels.length, W - 50, 500, 14, '#b8b4d0', 'right', true);
}

// ---------------------------------------------------------------------
// scene handlers
// ---------------------------------------------------------------------
const u_scenes = {};

u_scenes.title = {
  update() {
    u_updateTitleWorld();
    if (u_ok()) { Sound.play('select'); scene = 'menu'; u_s.cur = u_s.menus.main; }
  },
  draw(c) {
    u_drawBack(c, 0);
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(0,0,10,0.55)'); g.addColorStop(0.5, 'rgba(0,0,10,0.15)'); g.addColorStop(1, 'rgba(0,0,10,0.6)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    u_logo(c, W / 2, 160, 82);
    txt(c, 'NEW YORK - 1992', W / 2, 238, 28, '#ffd23a');
    if (u_blink(34)) txt(c, 'PRESS ENTER', W / 2, 430, 36, '#ffffff');
    txt(c, 'KEYBOARD + MOUSE', W / 2, 508, 13, '#9a9ab0', 'center', true);
  }
};

u_scenes.menu = {
  update() { u_updateTitleWorld(); u_menuUpdate(u_s.cur); },
  draw(c) {
    u_drawBack(c, 0.35);
    const m = u_s.cur;
    if (m && m.logo) { u_logo(c, W / 2, 78, 58); txt(c, 'NEW YORK - 1992', W / 2, 126, 18, '#ffd23a'); }
    u_menuDraw(c, m);
    txt(c, 'ARROWS + ENTER  /  MOUSE', W / 2, 518, 13, '#9a9ab0', 'center', true);
  }
};

u_scenes.controls = {
  rect(i) { return i < ACTIONS.length ? { y: 120 + i * 34 } : { y: 120 + ACTIONS.length * 34 + 22 + (i - ACTIONS.length) * 40 }; },
  update() {
    u_updateTitleWorld();
    if (Input.rebinding) return;
    const cs = u_s.ctrl, N = ACTIONS.length + 2;
    if (Input.menuHit('up')) { cs.row = (cs.row + N - 1) % N; Sound.play('move'); }
    else if (Input.menuHit('down')) { cs.row = (cs.row + 1) % N; Sound.play('move'); }
    else if (Input.menuHit('left')) { cs.col = 0; Sound.play('move'); }
    else if (Input.menuHit('right')) { cs.col = 1; Sound.play('move'); }
    const act = (row, col) => {
      cs.row = row; cs.col = col;
      if (row < ACTIONS.length) { Input.rebinding = { p: col ? 'p2' : 'p1', a: ACTIONS[row] }; Sound.play('select'); }
      else if (row === ACTIONS.length) { resetKeys(); Sound.play('select'); }
      else { Sound.play('back'); scene = u_s.ctrlBack; }
    };
    const hit = pt => {
      for (let i = 0; i < N; i++) {
        const y = this.rect(i).y;
        if (i < ACTIONS.length) {
          for (let col = 0; col < 2; col++) if (u_inRect(pt, (col ? 770 : 590) - 85, y - 15, 170, 30)) return [i, col];
        } else if (u_inRect(pt, W / 2 - 160, y - 17, 320, 34)) return [i, 0];
      }
      return null;
    };
    if (u_s.mouse.moved) { const h = hit(u_s.mouse); if (h && (h[0] !== cs.row || h[1] !== cs.col)) { cs.row = h[0]; cs.col = h[1]; } }
    if (Input.click) { const h = hit(Input.click); if (h) { act(h[0], h[1]); return; } }
    if (Input.menuHit('ok')) { act(cs.row, cs.col); return; }
    if (Input.menuHit('back')) { Sound.play('back'); scene = u_s.ctrlBack; }
  },
  draw(c) {
    if (u_s.ctrlBack === 'pause' && world) { u_guard('r', () => renderWorld(c, world)); u_dim(c, 0.82); } else u_drawBack(c, 0.6);
    txt(c, 'CONTROLS', W / 2, 44, 40, '#ffb52e');
    c.fillStyle = 'rgba(8,8,20,0.78)'; rrect(c, 90, 66, 780, 450, 16); c.fill(); c.lineWidth = 2; c.strokeStyle = 'rgba(255,170,60,0.5)'; c.stroke();
    txt(c, 'ACTION', 130, 92, 16, '#ff9a3a', 'left', true); txt(c, 'PLAYER 1', 590, 92, 16, '#6ab4ff', 'center', true); txt(c, 'PLAYER 2', 770, 92, 16, '#6adf8a', 'center', true);
    const cs = u_s.ctrl, pulse = 0.5 + 0.5 * Math.sin(u_s.frame * 0.15);
    for (let i = 0; i < ACTIONS.length; i++) {
      const a = ACTIONS[i], y = this.rect(i).y;
      if (i === cs.row) { c.fillStyle = 'rgba(255,255,255,0.08)'; c.fillRect(104, y - 16, 752, 32); }
      txt(c, ACTION_LABEL[a], 130, y, 18, i === cs.row ? '#fff' : '#cfcfdc', 'left', true, false);
      for (let col = 0; col < 2; col++) {
        const p = col ? 'p2' : 'p1', cx = col ? 770 : 590, sel = i === cs.row && col === cs.col;
        const rb = Input.rebinding && Input.rebinding.p === p && Input.rebinding.a === a;
        if (sel) {
          const g = c.createLinearGradient(cx - 85, 0, cx + 85, 0); g.addColorStop(0, 'rgba(255,160,30,0.95)'); g.addColorStop(1, 'rgba(205,30,30,0.95)');
          c.fillStyle = g; rrect(c, cx - 85, y - 15, 170, 30, 8); c.fill(); c.strokeStyle = 'rgba(255,255,255,' + (0.6 + 0.4 * pulse) + ')'; c.lineWidth = 2; c.stroke();
        } else { c.fillStyle = 'rgba(255,255,255,0.07)'; rrect(c, cx - 85, y - 15, 170, 30, 8); c.fill(); }
        if (rb) { if (u_blink(16)) txt(c, 'PRESS A KEY', cx, y, 17, '#fff58a', 'center', true, false); }
        else txt(c, keyName(keymap[p][a]), cx, y, 18, sel ? '#fff' : '#e8e8f4', 'center', true, false);
      }
    }
    const extra = [['RESET TO DEFAULTS', ACTIONS.length], ['BACK', ACTIONS.length + 1]];
    for (const [label, i] of extra) {
      const y = this.rect(i).y, sel = cs.row === i;
      if (sel) {
        const g = c.createLinearGradient(W / 2 - 160, 0, W / 2 + 160, 0); g.addColorStop(0, 'rgba(255,160,30,0.95)'); g.addColorStop(1, 'rgba(205,30,30,0.95)');
        c.fillStyle = g; rrect(c, W / 2 - 160, y - 17, 320, 34, 9); c.fill(); c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 2; c.stroke();
      }
      txt(c, label, W / 2, y, 20, sel ? '#fff' : '#d0d0dc');
    }
    txt(c, Input.rebinding ? 'PRESS THE NEW KEY  -  ESC CANCELS' : 'ENTER: REBIND    ARROWS: MOVE    ESC: BACK', W / 2, 526, 13, '#9a9ab0', 'center', true);
  }
};

u_scenes.charselect = {
  heroes: ['danny', 'marcus', 'kat'],
  card(i) { return { x: 55 + i * 290, y: 95, w: 270, h: 385 }; },
  confirm() {
    const id = this.heroes[u_s.charSel], pf = u_s.pf; Sound.play('select');
    startFight(pf.type, id, pf.helper);
  },
  update() {
    u_updateTitleWorld();
    const n = this.heroes.length;
    if (Input.menuHit('left')) { u_s.charSel = (u_s.charSel + n - 1) % n; Sound.play('move'); }
    else if (Input.menuHit('right')) { u_s.charSel = (u_s.charSel + 1) % n; Sound.play('move'); }
    if (u_s.mouse.moved) for (let i = 0; i < n; i++) { const r = this.card(i); if (u_inRect(u_s.mouse, r.x, r.y, r.w, r.h) && u_s.charSel !== i) { u_s.charSel = i; Sound.play('move'); } }
    if (Input.click) for (let i = 0; i < n; i++) {
      const r = this.card(i);
      if (u_inRect(Input.click, r.x, r.y, r.w, r.h)) { if (u_s.charSel === i) { this.confirm(); return; } u_s.charSel = i; Sound.play('move'); return; }
    }
    if (Input.menuHit('ok')) { this.confirm(); return; }
    if (Input.menuHit('back')) { Sound.play('back'); u_goMenu('fight'); }
  },
  draw(c) {
    u_drawBack(c, 0.55);
    txt(c, 'CHOOSE YOUR FIGHTER', W / 2, 46, 40, '#ffb52e');
    const pf = u_s.pf || { type: '1v1', helper: 'none' };
    txt(c, pf.type === '1v1' ? '1 VS 1 BOSS' : (pf.helper === 'p2' ? '1 + PLAYER 2 VS 2 BOSSES' : '1 + BOT VS 2 BOSSES'), W / 2, 76, 16, '#c8c8d8', 'center', true);
    const pulse = 0.5 + 0.5 * Math.sin(u_s.frame * 0.15);
    for (let i = 0; i < this.heroes.length; i++) {
      const id = this.heroes[i], h = HEROES[id], r = this.card(i), cx = r.x + r.w / 2, sel = i === u_s.charSel;
      c.fillStyle = sel ? 'rgba(40,24,16,0.88)' : 'rgba(8,8,20,0.72)'; rrect(c, r.x, r.y, r.w, r.h, 16); c.fill();
      c.lineWidth = sel ? 4 : 2; c.strokeStyle = sel ? 'rgba(255,' + (150 + 60 * pulse | 0) + ',40,1)' : 'rgba(255,255,255,0.2)'; c.stroke();
      if (sel) { const g = c.createRadialGradient(cx, r.y + 200, 10, cx, r.y + 200, 150); g.addColorStop(0, 'rgba(255,170,60,0.3)'); g.addColorStop(1, 'rgba(255,170,60,0)'); c.fillStyle = g; c.fillRect(r.x, r.y, r.w, r.h); }
      c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(cx, r.y + 232, 54, 10, 0, 0, Math.PI * 2); c.fill();
      const a = u_actor(h.look, 1.5, 1, sel ? 'idle' : 'idle', !sel); a.anim = u_s.frame + i * 17;
      u_guard('preview', () => drawFighter(c, a, cx, r.y + 230));
      txt(c, h.name, cx, r.y + 262, 30, sel ? '#ffd23a' : '#fff');
      c.font = 'bold 14px ' + BF; const lines = wrapText(c, h.desc, r.w - 40);
      c.fillStyle = '#c8c8d8'; u_drawTyped(c, lines, cx, r.y + 290, 18, 999, 'center');
      const bar = (label, v, y, col) => {
        txt(c, label, r.x + 24, y, 13, '#ffd0a0', 'left', true, false);
        c.fillStyle = '#000'; c.fillRect(cx - 28, y - 7, 134, 14); c.fillStyle = '#2a2230'; c.fillRect(cx - 26, y - 5, 130, 10);
        c.fillStyle = col; c.fillRect(cx - 26, y - 5, 130 * clamp(v, 0.05, 1), 10); c.fillStyle = 'rgba(255,255,255,0.25)'; c.fillRect(cx - 26, y - 5, 130 * clamp(v, 0.05, 1), 4);
      };
      bar('SPEED', (h.speed - 2) / 1.6, r.y + 340, '#4aa8ff'); bar('POWER', (h.dmg - 0.5) / 1.0, r.y + 366, '#ff5a3a');
    }
    txt(c, 'LEFT / RIGHT: CHOOSE    ENTER: FIGHT    ESC: BACK', W / 2, 516, 13, '#9a9ab0', 'center', true);
  }
};

u_scenes.howto = {
  update() { u_updateTitleWorld(); if (u_ok() || Input.menuHit('back')) { Sound.play('back'); u_goMenu('main'); } },
  draw(c) {
    u_drawBack(c, 0.6);
    txt(c, 'HOW TO PLAY', W / 2, 40, 38, '#ffb52e');
    c.fillStyle = 'rgba(8,8,20,0.8)'; rrect(c, 24, 68, 440, 440, 14); c.fill(); rrect(c, 480, 68, 456, 440, 14); c.fill();
    txt(c, 'ACTION', 44, 92, 14, '#ff9a3a', 'left', true); txt(c, 'P1', 330, 92, 14, '#6ab4ff', 'center', true); txt(c, 'P2', 412, 92, 14, '#6adf8a', 'center', true);
    ACTIONS.forEach((a, i) => {
      const y = 124 + i * 42;
      c.fillStyle = i % 2 ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.09)'; c.fillRect(34, y - 19, 420, 38);
      txt(c, ACTION_LABEL[a], 44, y, 15, '#e8e8f4', 'left', true, false);
      txt(c, keyName(keymap.p1[a]), 330, y, 15, '#9ccaff', 'center', true, false);
      txt(c, keyName(keymap.p2[a]), 412, y, 15, '#9ceaaa', 'center', true, false);
    });
    txt(c, 'MENUS: ARROWS + ENTER, ESC = BACK', 244, 490, 12, '#8a8aa0', 'center', true, false);
    const tips = [
      ['COMBO', 'Tap punch three times: jab, cross, uppercut. Punch or kick in the air for a jump kick.'],
      ['BLOCK', 'Hold block to stop fists from the front. Block + kick = slide kick that trips enemies.'],
      ['GRAB', 'Walk into an unarmed enemy. Then punch to knee, kick to throw.'],
      ['FLAME', 'Costs 5% health and never kills you. It wipes regular enemies and hurts bosses. Recharges over time, or at once with an energy item.'],
      ['FOOD', 'Stand on food and press punch. Hot dogs and pretzels give 10% health, pizza and steak 15%. At tables you can eat when hurt.'],
      ['WEAPONS', 'Pick up with punch; they break after a few hits. Block + punch throws it at enemies.'],
      ['LOOT', 'Smash cans, crates and booths. 1UP every 20,000 points.'],
      ['TEAM', 'A helper bot or Player 2 can revive you once per stage.']
    ];
    let y = 92; c.font = 'bold 14px ' + BF;
    for (const [h, t] of tips) {
      txt(c, h, 498, y, 14, '#ff9a3a', 'left', true, false);
      c.font = 'bold 14px ' + BF; const lines = wrapText(c, t, 420); c.fillStyle = '#dcdcea';
      u_drawTyped(c, lines, 498, y + 20, 18, 999, 'left');
      y += 20 + lines.length * 18 + 10;
    }
    if (u_blink(30)) txt(c, 'PRESS ENTER', W / 2, 526, 14, '#fff', 'center', true);
  }
};

u_scenes.scores = {
  update() { u_updateTitleWorld(); if (u_ok() || Input.menuHit('back')) { Sound.play('back'); u_goMenu('main'); } },
  draw(c) {
    u_drawBack(c, 0.6);
    txt(c, 'HIGH SCORES', W / 2, 60, 52, '#ffb52e');
    c.fillStyle = 'rgba(8,8,20,0.8)'; rrect(c, 130, 105, 700, 340, 16); c.fill(); c.lineWidth = 2; c.strokeStyle = 'rgba(255,170,60,0.5)'; c.stroke();
    txt(c, 'RANK', 175, 130, 13, '#ff9a3a', 'left', true); txt(c, 'NAME', 275, 130, 13, '#ff9a3a', 'left', true);
    txt(c, 'SCORE', 520, 130, 13, '#ff9a3a', 'right', true); txt(c, 'STAGE', 600, 130, 13, '#ff9a3a', 'center', true); txt(c, 'DATE', 690, 130, 13, '#ff9a3a', 'left', true);
    const s = u_scores(), cols = ['#ffd23a', '#e0e0e8', '#d89a5a', '#cfcfdc', '#cfcfdc'];
    for (let i = 0; i < 5; i++) {
      const y = 172 + i * 56, e = s[i], hl = i === u_s.hl;
      if (hl) { c.fillStyle = 'rgba(255,170,60,' + (0.2 + 0.15 * Math.sin(u_s.frame * 0.2)) + ')'; c.fillRect(140, y - 24, 680, 48); }
      const col = hl ? '#fff58a' : cols[i];
      txt(c, (i + 1) + '.', 175, y, 30, col, 'left');
      txt(c, e ? e.name : '---', 275, y, 30, col, 'left');
      txt(c, e ? String(e.score).padStart(7, '0') : '0000000', 520, y, 30, e ? col : '#666', 'right');
      txt(c, e ? 'ST ' + e.stage : '-', 600, y, 20, col, 'center');
      txt(c, e ? e.date : '', 690, y, 16, '#aaa', 'left', true, false);
    }
    if (u_blink(30)) txt(c, 'PRESS ENTER', W / 2, 490, 22, '#fff');
  }
};

u_scenes.credits = {
  update() {
    u_updateTitleWorld();
    const cr = u_s.cr; if (!cr) { u_goMenu('main'); return; }
    cr.t++;
    if (Input.pressed.has('Escape')) { u_creditsDone(); return; }
    const end = cr.y + cr.total - 40 <= H / 2;
    if (!end) {
      const fast = Input.down.has('Enter') || Input.down.has('Space');
      cr.y -= fast ? 3.2 : 0.8;
    } else if (u_ok()) { u_creditsDone(); }
  },
  draw(c) {
    u_drawBack(c, 0.5);
    const cr = u_s.cr; if (!cr) return;
    let y = cr.y;
    for (const l of cr.L) {
      if (y > -60 && y < H + 60) {
        if (l.size >= 60 && l.t === 'BROOKLYN FURY') u_logo(c, W / 2, y, 58, -0.03);
        else if (l.t) txt(c, l.t, W / 2, y, l.size, l.col);
      }
      y += l.gap;
    }
    const end = cr.y + cr.total - 40 <= H / 2;
    if (end && u_blink(30)) txt(c, 'PRESS ENTER', W / 2, H - 30, 20, '#fff');
  }
};

u_scenes.initials = {
  boxRect(i) { return { x: W / 2 + (i - 1) * 100 - 40, y: 250, w: 80, h: 100 }; },
  confirm() {
    const ini = u_s.ini, name = ini.l.map(n => String.fromCharCode(65 + n)).join('');
    store.set('lastname', name);
    const idx = u_addScore(name, ini.score, ini.stage);
    Sound.play('select'); u_s.ini = null; u_showScores(idx);
  },
  update() {
    u_updateTitleWorld();
    const ini = u_s.ini; if (!ini) { u_goMenu('main'); return; }
    if (Input.menuHit('up')) { ini.l[ini.pos] = (ini.l[ini.pos] + 1) % 26; Sound.play('move'); }
    else if (Input.menuHit('down')) { ini.l[ini.pos] = (ini.l[ini.pos] + 25) % 26; Sound.play('move'); }
    else if (Input.menuHit('left')) { ini.pos = Math.max(0, ini.pos - 1); Sound.play('move'); }
    else if (Input.menuHit('right')) { ini.pos = Math.min(2, ini.pos + 1); Sound.play('move'); }
    if (Input.click) {
      const ck = Input.click;
      for (let i = 0; i < 3; i++) {
        const r = this.boxRect(i);
        if (u_inRect(ck, r.x - 10, r.y - 50, r.w + 20, r.h + 100)) {
          ini.pos = i;
          if (ck.y < r.y + r.h / 2) ini.l[i] = (ini.l[i] + 1) % 26; else ini.l[i] = (ini.l[i] + 25) % 26;
          Sound.play('move'); return;
        }
      }
      if (u_inRect(ck, W / 2 - 80, 440, 160, 44)) { this.confirm(); return; }
    }
    // Enter / Space confirm. (KeyA is the punch key and is also an 'ok' menu key.)
    if (Input.menuHit('ok')) this.confirm();
  },
  draw(c) {
    u_drawBack(c, 0.65);
    const ini = u_s.ini; if (!ini) return;
    txt(c, 'NEW HIGH SCORE!', W / 2, 90, 54, '#ffd23a');
    txt(c, String(ini.score | 0).padStart(7, '0'), W / 2, 152, 40, '#fff');
    txt(c, 'ENTER YOUR INITIALS', W / 2, 205, 20, '#c8c8d8', 'center', true);
    const pulse = 0.5 + 0.5 * Math.sin(u_s.frame * 0.2);
    for (let i = 0; i < 3; i++) {
      const r = this.boxRect(i), sel = i === ini.pos;
      c.fillStyle = 'rgba(8,8,20,0.85)'; rrect(c, r.x, r.y, r.w, r.h, 12); c.fill();
      c.lineWidth = sel ? 4 : 2; c.strokeStyle = sel ? 'rgba(255,' + (150 + 60 * pulse | 0) + ',40,1)' : 'rgba(255,255,255,0.3)'; c.stroke();
      txt(c, String.fromCharCode(65 + ini.l[i]), r.x + r.w / 2, r.y + r.h / 2 + 2, 68, sel ? '#fff58a' : '#fff');
      if (sel) { u_tri(c, r.x + r.w / 2, r.y - 22, 12, 2, '#ffb52e'); u_tri(c, r.x + r.w / 2, r.y + r.h + 22, 12, 3, '#ffb52e'); }
    }
    const bx = W / 2 - 80;
    c.fillStyle = 'rgba(255,150,30,0.9)'; rrect(c, bx, 440, 160, 44, 10); c.fill(); c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke();
    txt(c, 'OK', W / 2, 463, 26, '#fff');
    txt(c, 'UP/DOWN: LETTER    LEFT/RIGHT: MOVE    ENTER: CONFIRM', W / 2, 512, 13, '#9a9ab0', 'center', true);
  }
};

u_scenes.cutscene = { update() { u_csUpdate(); }, draw(c) { u_csDraw(c); } };

u_scenes.play = {
  update() {
    const w = world; if (!w) return;
    if (Input.menuHit('pause')) { u_pause(); return; }
    updatePlay();
    const ms = w.msgs;
    if (ms && ms.length) { for (const m of ms) m.t = (m.t || 0) + 1; w.msgs = ms.filter(m => m.t <= (m.dur || 120)); }
    const cb = w.combo;
    if (cb && cb.n !== u_s.comboN) { u_s.comboN = cb.n; u_s.comboPop = 10; } else if (!cb) u_s.comboN = 0;
    if (u_s.comboPop > 0) u_s.comboPop--;
  },
  draw(c) { if (world) { renderWorld(c, world); drawHUD(c, world); } }
};

u_scenes.pause = {
  update() { u_menuUpdate(u_s.cur); },
  draw(c) {
    if (world) { renderWorld(c, world); drawHUD(c, world); }
    u_dim(c, 0.6);
    u_menuDraw(c, u_s.cur);
    txt(c, 'ARROWS + ENTER  /  ESC: RESUME', W / 2, 518, 13, '#9a9ab0', 'center', true);
  }
};

u_scenes.stageclear = {
  update() {
    const sc = u_s.sc; if (!sc) return;
    sc.t++;
    if ((sc.t > 30 && sc.t < 80 && sc.t % 4 === 0) || (sc.t > 95 && sc.t < 145 && sc.t % 4 === 0)) Sound.play('move');
    if (sc.t === 160 || sc.t === 175) Sound.play('select');
    if (u_ok()) {
      if (sc.t < 200) { sc.t = 200; return; }
      const idx = sc.idx; u_s.sc = null;
      if (idx + 1 >= STAGES.length) { onStoryWin(world); return; }
      startCutscene('after' + idx, () => startStage(idx + 1));
    }
  },
  draw(c) {
    if (world) { renderWorld(c, world); drawHUD(c, world); }
    u_dim(c, 0.6);
    const sc = u_s.sc; if (!sc) return;
    const t = sc.t, b = sc.b, ease = v => clamp(v, 0, 1);
    const pop = t < 20 ? 1 + 0.5 * (1 - t / 20) : 1;
    c.save(); c.translate(W / 2, 100); c.scale(pop, pop); txt(c, 'STAGE CLEAR!', 0, 0, 72, '#ffd23a'); c.restore();
    c.fillStyle = 'rgba(8,8,20,0.85)'; rrect(c, 200, 160, 560, 300, 16); c.fill(); c.lineWidth = 2; c.strokeStyle = 'rgba(255,170,60,0.55)'; c.stroke();
    const row = (label, val, y, col) => { txt(c, label, 240, y, 26, col, 'left'); txt(c, String(Math.round(val)), 720, y, 30, '#fff', 'right'); };
    row('HEALTH BONUS', b.health * ease((t - 30) / 50), 210, '#7ae07a');
    row('TIME BONUS', b.time * ease((t - 95) / 50), 265, '#7ac4ff');
    if (t > 160) row('TOTAL BONUS', b.total || (b.health + b.time), 320, '#ffd23a');
    if (t > 175) {
      c.fillStyle = 'rgba(255,255,255,0.2)'; c.fillRect(230, 350, 500, 2);
      txt(c, 'SCORE', 240, 400, 34, '#ff9a3a', 'left'); txt(c, String(game ? game.score | 0 : 0).padStart(7, '0'), 720, 400, 44, '#fff', 'right');
    }
    if (t >= 200 && u_blink(30)) txt(c, 'PRESS ENTER', W / 2, 495, 24, '#fff');
  }
};

u_scenes.continue = {
  update() {
    const ct = u_s.cont; if (!ct) return;
    ct.t--;
    if (ct.t > 0 && ct.t % 60 === 0) Sound.play('move');
    if (u_ok()) {
      u_s.cont = null; Sound.play('select');
      continueGame();
      if (scene === 'continue') scene = 'play';
      return;
    }
    if (ct.t <= 0 || Input.pressed.has('Escape')) { u_s.cont = null; u_gameOver(); }
  },
  draw(c) {
    if (world) { renderWorld(c, world); drawHUD(c, world); }
    u_dim(c, 0.72);
    const ct = u_s.cont; if (!ct) return;
    txt(c, 'CONTINUE?', W / 2, 120, 84, '#ffd23a');
    const sec = Math.max(0, Math.ceil(ct.t / 60)), ph = (ct.t % 60) / 60;
    c.save(); c.translate(W / 2, 285); const sc = 1 + 0.22 * ph; c.scale(sc, sc);
    txt(c, String(sec), 0, 0, 170, sec <= 3 ? '#ff4a3a' : '#ffffff'); c.restore();
    if (u_blink(30)) txt(c, 'PRESS ENTER', W / 2, 430, 30, '#fff');
    txt(c, 'SCORE ' + String(game ? game.score | 0 : 0).padStart(7, '0'), W / 2, 485, 20, '#c8c8d8', 'center', true);
  }
};

u_scenes.gameover = {
  update() {
    const g = u_s.go; if (!g) { u_goMenu('main'); return; }
    g.t++;
    if (g.t >= 180 || (g.t > 50 && u_ok())) { u_s.go = null; u_afterRun(); }
  },
  draw(c) {
    if (world) { renderWorld(c, world); }
    const g = u_s.go; const t = g ? g.t : 0;
    u_dim(c, Math.min(0.85, 0.3 + t / 60));
    const sc = t < 25 ? 1 + 0.8 * (1 - t / 25) : 1;
    c.save(); c.translate(W / 2, 220); c.scale(sc, sc); c.globalAlpha = Math.min(1, t / 15);
    txt(c, 'GAME OVER', 0, 0, 108, '#ff3a2a'); c.restore();
    if (t > 40) txt(c, 'FINAL SCORE ' + String(game ? game.score | 0 : 0).padStart(7, '0'), W / 2, 330, 30, '#fff');
  }
};

u_scenes.fightover = {
  update() {
    const fo = u_s.fo; if (!fo) return;
    fo.t++;
    if (fo.t < 30) return;
    u_menuUpdate(u_s.menus.fightover);
  },
  draw(c) {
    if (world) { renderWorld(c, world); drawHUD(c, world); }
    u_dim(c, 0.6);
    const fo = u_s.fo; if (!fo) return;
    const sc = fo.t < 25 ? 1 + 0.8 * (1 - fo.t / 25) : 1;
    c.save(); c.translate(W / 2, 170); c.scale(sc, sc);
    txt(c, fo.won ? 'YOU WIN!' : 'YOU LOSE', 0, 0, 100, fo.won ? '#ffd23a' : '#ff3a2a'); c.restore();
    if (fo.t >= 30) u_menuDraw(c, u_s.menus.fightover);
  }
};

// ---------------------------------------------------------------------
// main loop
// ---------------------------------------------------------------------
function u_update() {
  u_s.frame++;
  const s = u_scenes[scene];
  if (s && s.update) s.update();
  u_s.mouse.moved = false;
}
function u_render() {
  ctx.setTransform(K, 0, 0, K, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.shadowBlur = 0;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const s = u_scenes[scene];
  if (s && s.draw) s.draw(ctx);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
function u_frame(now) {
  requestAnimationFrame(u_frame);
  const dt = Math.min(250, now - (u_s.last || now)); u_s.last = now; u_s.acc += dt;
  const step = 1000 / 60; let n = 0;
  while (u_s.acc >= step && n < 5) {
    u_guard('update', u_update); Input.endTick();
    u_s.acc -= step; n++;
  }
  if (n >= 5) u_s.acc = 0;
  if (!u_guard('render', u_render)) { cv.width = cv.width; } // reset canvas state after a failed render
}

cv.addEventListener('mousemove', e => {
  const r = cv.getBoundingClientRect();
  u_s.mouse.x = (e.clientX - r.left) / r.width * W; u_s.mouse.y = (e.clientY - r.top) / r.height * H; u_s.mouse.moved = true;
});
document.addEventListener('visibilitychange', () => { if (document.hidden && scene === 'play') u_pause(); });

u_buildMenus();
u_makeTitleWorld();
if (u_s.tw) world = u_s.tw;
scene = 'title';
Music.play('menu');
requestAnimationFrame(u_frame);
