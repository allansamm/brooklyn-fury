// =====================================================================
// Brooklyn Fury - boss super skills
// Every mini-boss (end of each stage) and the final boss has one super
// move that matches the way he looks. Telegraphed by a wind-up (glowing
// aura + the move's name over his head); he can be interrupted during
// the wind-up, but is untouchable while the move itself plays.
// Damage: normal mini-boss hit = 5% of max health, final boss hit = 7% (l_dmgHero);
// a super hit is 5 points more: 10% and 12% (sp_hit).
// Private helpers are prefixed sp_.
// =====================================================================

const SP = {
  rocco: { name: 'HOME RUN TORNADO', col: '#ffb040', wind: 45, range: 420 },
  viper: { name: 'CRIMSON PHANTOM', col: '#ff2a3a', wind: 40, range: 460 },
  brutus: { name: 'TIDAL SLAM', col: '#4ab8ff', wind: 45, range: 600 },
  lucky: { name: 'LUCKY SEVEN', col: '#ffd84a', wind: 35, range: 520 },
  duke: { name: 'GOLDEN STORM', col: '#ffd040', wind: 40, range: 620 },
  boss: { name: 'CIGAR INFERNO', col: '#ff7a20', wind: 45, range: 620 },
  bull: { name: 'STAMPEDE QUAKE', col: '#ff3020', wind: 40, range: 360 }
};
// super hits are 5 points stronger than normal boss hits: mini-boss 10%, final boss 12%
function sp_pct(f) { return f && f.boss ? 0.12 : 0.10; }

// called from l_brain for idle/walking bosses; returns true when a super started
function sp_try(w, f) {
  const S = SP[f.kind];
  if (!S || f.dead || f.z > 0) return false;
  if (f.superCd == null) f.superCd = randi(200, 360);
  if (f.superCd > 0) { f.superCd--; return false; }
  if (f.boss && !f.phase2 && f.hp <= f.maxHp * 0.5) return false; // let the phase-2 roar happen first
  if (f.x < w.camX + 30 || f.x > w.camX + W - 30) return false;
  const hs = l_liveHeroes(w).filter(h => !h.dead && !h.out);
  if (!hs.length) return false;
  const t = l_nearest(hs, f), adx = Math.abs(t.x - f.x), ady = Math.abs(t.y - f.y);
  if (adx > S.range || ady > 90) return false;
  if (Math.random() > 0.03) return false;
  sp_start(w, f, t);
  return true;
}
function sp_start(w, f, t) {
  const S = SP[f.kind];
  setState(f, 'super');
  f.vx = 0; f.vy = 0; f.facing = sign(t.x - f.x) || f.facing;
  f.sp = { k: f.kind, hits: [], dash: -1, trail: [], leapt: false, landed: false, fired: 0 };
  f.superCd = Math.round(randi(560, 820) / diff().aggr);
  floatText(w, f.x, f.y, 175 * f.scale, S.name, S.col, 22);
  Sound.play('charge'); Sound.play('roar');
  w.shake = Math.max(w.shake, 4);
  if (!w.hazards) w.hazards = [];
}
function sp_target(w, f) { const hs = l_liveHeroes(w); return hs.length ? l_nearest(hs, f) : null; }

// a super hit on a hero: fixed share of max health, always knocks down
function sp_hit(w, f, h, dir) {
  if (!h || h.team !== 'hero' || !hittable(h) || f.sp && f.sp.hits.includes(h.id)) return false;
  if (f.sp) f.sp.hits.push(h.id);
  if (l_isHuman(h)) w.combo = null;
  h.hp -= h.maxHp * sp_pct(f); h.flash = 8;
  l_hitFx(w, h, true, dir);
  Sound.hit('heavy');
  w.freeze = Math.max(w.freeze, 5);
  if (h.hp <= 0) l_koHero(w, h, dir);
  else { l_voice(w, h, 'hurt'); l_knock(w, h, dir, 4.5, 6.5); }
  return true;
}

// ----------------------------------------------------------------- tick
function sp_tick(w, f) {
  const S = SP[f.kind], s = f.sp;
  if (!S || !s) { setState(f, 'idle'); return; }
  const t = f.st, dir = f.facing, sc = f.scale || 1;
  if (t < S.wind) { // wind-up: glow and per-character particles, still interruptible
    f.vx = 0; f.vy = 0;
    const tg = sp_target(w, f); if (tg && f.kind !== 'rocco') f.facing = sign(tg.x - f.x) || f.facing;
    sp_windFx(w, f, S, t, sc);
    return;
  }
  f.inv = Math.max(f.inv, 2);
  const a = t - S.wind;
  switch (f.kind) {
    case 'rocco': sp_rocco(w, f, a, sc); break;
    case 'viper': sp_viper(w, f, a, sc); break;
    case 'brutus': sp_brutus(w, f, a, dir, sc); break;
    case 'lucky': sp_lucky(w, f, a, dir, sc); break;
    case 'duke': sp_duke(w, f, a, dir, sc); break;
    case 'boss': sp_boss(w, f, a, dir, sc); break;
    case 'bull': sp_bull(w, f, a, sc); break;
  }
}
function sp_end(w, f, cd) { f.inv = 0; setState(f, 'idle'); f.cd = cd || 40; f.vx = 0; f.vy = 0; }
function sp_windFx(w, f, S, t, sc) {
  const top = 110 * sc;
  if (t % 2 === 0) addPart(w, { type: 'dot', x: f.x + rand(-26, 26) * sc, y: f.y + rand(-4, 4), z: rand(0, top), vz: rand(1, 2.4), life: 24, size: rand(1.5, 3), color: S.col });
  if (t % 12 === 0) addPart(w, { type: 'ring', x: f.x, y: f.y, z: 50 * sc, life: 18, size: 14, grow: 3.2, color: S.col });
  const fx = f.x + f.facing * 20 * sc;
  switch (f.kind) {
    case 'rocco': if (t % 3 === 0) { const a = t * 0.5; addPart(w, { type: 'smoke', x: f.x + Math.cos(a) * 34 * sc, y: f.y + Math.sin(a) * 8, z: 4, vx: -Math.sin(a) * 2, vz: 0.8, life: 26, size: 7, grow: 0.5 }); } break;
    case 'viper': if (t % 2 === 0) { const a = rand(0, 6.28), r = 50; addPart(w, { type: 'spark', x: fx + Math.cos(a) * r, y: f.y, z: 70 * sc + Math.sin(a) * r, vx: -Math.cos(a) * 4, vz: -Math.sin(a) * 4, life: 12, size: 3, color: '#ff3a4a' }); } break;
    case 'brutus': if (t % 2 === 0) { const a = t * 0.4; addPart(w, { type: 'drop', x: f.x + Math.cos(a) * 30 * sc, y: f.y, z: 20 + (t % 20) * 4, vx: -Math.sin(a) * 1.5, vz: 2, g: 0.12, life: 30, size: 2.5, color: '#7ad0ff' }); } break;
    case 'lucky': if (t % 3 === 0) addPart(w, { type: 'star', x: f.x + rand(-30, 30), y: f.y, z: rand(40, 130) * sc, vz: 0.4, life: 18, size: rand(1, 1.8), rot: rand(0, 3) }); break;
    case 'duke': if (t % 3 === 0) addPart(w, { type: 'spark', x: fx + f.facing * 40 * sc, y: f.y, z: 72 * sc, vx: f.facing * rand(1, 3), vz: rand(-1, 1), life: 10, size: 2.5, color: '#ffd040' }); break;
    case 'boss': {
      const mx = f.x + f.facing * 12 * sc, mz = 112 * sc;
      if (t % 4 === 0) addPart(w, { type: 'smoke', x: mx, y: f.y, z: mz, vx: f.facing * 0.5, vz: 0.9, life: 40, size: 4, grow: 0.35 });
      addPart(w, { type: 'flame', x: mx + f.facing * 8, y: f.y, z: mz - 4, life: 6, size: 5 + (t % 6) });
      break;
    }
    case 'bull': if (t % 5 === 0) for (const k of [-1, 1]) addPart(w, { type: 'steam', x: f.x + f.facing * 14 * sc, y: f.y, z: 108 * sc, vx: f.facing * 1.2 + k * 0.8, vz: -0.3, life: 26, size: 4, grow: 0.5 }); break;
  }
}

// ROCCO: spins with the bat like a whirlwind and drifts toward you
function sp_rocco(w, f, a, sc) {
  if (a < 85) {
    const tg = sp_target(w, f);
    if (tg) { const dx = tg.x - f.x, dy = tg.y - f.y, d = Math.hypot(dx, dy) || 1; f.vx = dx / d * 3.3; f.vy = dy / d * 2.2; }
    if (a % 4 === 0) f.facing = -f.facing;
    if (a % 10 === 0) Sound.play('swing');
    if (a % 3 === 0) { l_dust(w, f.x, f.y); addPart(w, { type: 'debris', x: f.x, y: f.y, z: 6, vx: rand(-4, 4), vy: rand(-1, 1), vz: rand(3, 6), g: 0.35, life: 40, size: rand(2, 4), rot: rand(0, 6), vr: rand(-0.4, 0.4), color: '#8a7a66' }); }
    for (const h of w.fighters) if (h.team === 'hero' && Math.abs(h.x - f.x) < 66 * sc && Math.abs(h.y - f.y) < 30 && h.z < 90) sp_hit(w, f, h, sign(h.x - f.x) || 1);
  } else if (a < 115) { // dizzy afterwards: open to punishment
    f.vx = 0; f.vy = 0; f.inv = 0;
    if (a % 8 === 0) addPart(w, { type: 'star', x: f.x + Math.cos(a * 0.3) * 18, y: f.y, z: 150 * sc, life: 10, size: 1.2 });
  } else sp_end(w, f, 30);
}
// VIPER: three phantom dashes through you, leaving red after-images and slashes
function sp_viper(w, f, a, sc) {
  const s = f.sp, d = Math.floor(a / 24), u = a % 24;
  for (const tr of s.trail) tr.life--;
  s.trail = s.trail.filter(tr => tr.life > 0);
  if (d >= 3) { if (a > 3 * 24 + 16) sp_end(w, f, 50); else { f.inv = 0; f.vx = 0; f.vy = 0; } return; }
  if (u === 0) {
    const tg = sp_target(w, f); if (!tg) { sp_end(w, f); return; }
    const dir = sign(tg.x - f.x) || f.facing;
    s.fx = f.x; s.fy = f.y; s.dir = dir;
    s.tx = clamp(tg.x + dir * 120, w.camX + 40, w.camX + W - 40); s.ty = clamp(tg.y, YMIN, YMAX);
    f.facing = dir; Sound.play('swing');
  }
  f.vx = 0; f.vy = 0;
  if (u < 8) {
    const k = (u + 1) / 8, px = f.x;
    f.x = s.fx + (s.tx - s.fx) * k; f.y = s.fy + (s.ty - s.fy) * k;
    s.trail.push({ x: f.x, y: f.y, facing: f.facing, life: 14 });
    const lo = Math.min(px, f.x) - 20, hi = Math.max(px, f.x) + 20;
    for (const h of w.fighters) if (h.team === 'hero' && h.x >= lo && h.x <= hi && Math.abs(h.y - f.y) < 30 && h.z < 90) {
      if (sp_hit(w, f, h, s.dir)) w.hazards.push({ k: 'slash', x: h.x, y: h.y, z: 70, life: 16, max: 16, dir: s.dir, fx: true });
    }
    if (u === 7) w.hazards.push({ k: 'slashLine', x: (s.fx + s.tx) / 2, y: s.ty, z: 70 * sc, len: Math.abs(s.tx - s.fx), life: 14, max: 14, dir: s.dir, fx: true });
  }
}
// BRUTUS: slams the bat into the planks and sends a rolling wave along the ground
function sp_brutus(w, f, a, dir, sc) {
  f.vx = 0; f.vy = 0;
  if (a === 0) {
    w.shake = Math.max(w.shake, 12); Sound.play('break'); Sound.play('water');
    addPart(w, { type: 'ring', x: f.x + dir * 50 * sc, y: f.y, z: 2, life: 22, size: 10, grow: 5, color: '#bfe6ff' });
    for (let i = 0; i < 18; i++) addPart(w, { type: 'drop', x: f.x + dir * 50 * sc, y: f.y, z: 4, vx: rand(-4, 4), vy: rand(-1, 1), vz: rand(3, 8), g: 0.3, life: 40, size: rand(2, 3.5), color: '#8fd8ff' });
    w.hazards.push({ k: 'wave', x: f.x + dir * 60 * sc, y: f.y, vx: dir * 6.5, dir, life: 100, max: 100, r: 36, ry: 32, zt: 80, owner: f });
  }
  if (a > 40) sp_end(w, f, 40);
}
// LUCKY: a fan of seven golden spinning knives
function sp_lucky(w, f, a, dir, sc) {
  f.vx = 0; f.vy = 0;
  if (a === 0) {
    Sound.play('swing');
    for (let i = -3; i <= 3; i++) w.hazards.push({ k: 'knife', air: true, x: f.x + dir * 30 * sc, y: f.y, z: 62 * sc, vx: dir * 9, vy: i * 0.85, dir, life: 80, max: 80, r: 16, ry: 13, owner: f, rot: 0 });
    addPart(w, { type: 'star', x: f.x + dir * 30 * sc, y: f.y, z: 62 * sc, life: 14, size: 3 });
  }
  if (a > 30) sp_end(w, f, 40);
}
// DUKE: a sweeping burst of golden tracer bullets across every lane
function sp_duke(w, f, a, dir, sc) {
  f.vx = 0; f.vy = 0;
  if (a < 33 && a % 3 === 0) {
    const i = a / 3, oy = Math.sin(i * 0.95) * 44;
    w.hazards.push({ k: 'gbullet', air: true, x: f.x + dir * 64 * sc, y: clamp(f.y + oy, YMIN - 6, YMAX + 6), z: 72 * sc, vx: dir * 14, vy: 0, dir, life: 70, max: 70, r: 16, ry: 14, owner: f });
    Sound.play('gun');
    addPart(w, { type: 'flame', x: f.x + dir * 66 * sc, y: f.y, z: 72 * sc, life: 5, size: 9 });
    f.x -= dir * 0.8;
  }
  if (a > 50) sp_end(w, f, 50);
}
// DON CARLO: flicks his cigar and a trail of fire races along the floor
function sp_boss(w, f, a, dir, sc) {
  f.vx = 0; f.vy = 0;
  if (a === 0) {
    Sound.play('flame');
    const lanes = f.phase2 ? [-44, 0, 44] : [0];
    for (const o of lanes) w.hazards.push({ k: 'fire', x: f.x + dir * 40 * sc, y: clamp(f.y + o, YMIN, YMAX), vx: dir * 7.5, dir, life: 80, max: 80, r: 26, ry: 18, zt: 100, owner: f });
    for (let i = 0; i < 8; i++) addPart(w, { type: 'spark', x: f.x + dir * 14 * sc, y: f.y, z: 110 * sc, vx: dir * rand(2, 5), vz: rand(-1, 3), g: 0.3, life: 16, size: 3, color: '#ffb040' });
  }
  if (a > 45) sp_end(w, f, 40);
}
// THE BULL: leaps and stomps, a quake ring rolls out and rocks fly
function sp_bull(w, f, a, sc) {
  const s = f.sp;
  if (!s.leapt) {
    s.leapt = true;
    const tg = sp_target(w, f), dx = tg ? tg.x - f.x - (sign(tg.x - f.x) || 1) * 70 : 0, dy = tg ? tg.y - f.y : 0;
    f.vz = 11; f.z = 0.5; f.vx = clamp(dx / 42, -6, 6); f.vy = clamp(dy / 42, -2, 2);
    Sound.play('swing');
    return;
  }
  if (!s.landed) {
    if (f.z > 0) { if (a % 2 === 0) addPart(w, { type: 'flame', x: f.x, y: f.y, z: f.z + 40 * sc, life: 8, size: 8 }); return; }
    s.landed = true; f.vx = 0; f.vy = 0;
    w.shake = Math.max(w.shake, 18); w.flash = Math.max(w.flash, 0.25);
    Sound.play('break'); Sound.play('land');
    w.hazards.push({ k: 'quake', x: f.x, y: f.y, life: 34, max: 34, owner: f, rad: 30 });
    w.hazards.push({ k: 'crack', x: f.x, y: f.y, life: 110, max: 110, fx: true, seed: Math.random() * 100 });
    for (let i = 0; i < 22; i++) addPart(w, { type: 'debris', x: f.x + rand(-60, 60), y: f.y + rand(-14, 14), z: rand(4, 20), vx: rand(-5, 5), vy: rand(-1, 1), vz: rand(4, 10), g: 0.4, life: 60, size: rand(2.5, 5), rot: rand(0, 6), vr: rand(-0.4, 0.4), color: pick(['#6a5a4a', '#8a7a66', '#4a4038']) });
    for (let i = 0; i < 6; i++) l_dust(w, f.x + rand(-70, 70), f.y + rand(-12, 12));
    s.landA = a;
    return;
  }
  f.vx = 0; f.vy = 0;
  if (a - s.landA > 34) sp_end(w, f, 50);
}

// -------------------------------------------------------------- hazards
function sp_update(w) {
  const hz = w.hazards; if (!hz || !hz.length) return;
  for (let i = hz.length - 1; i >= 0; i--) {
    const z = hz[i];
    z.life--;
    if (z.vx) z.x += z.vx;
    if (z.vy) z.y += z.vy;
    if (z.rot != null) z.rot += 0.5;
    let gone = z.life <= 0 || z.x < w.camX - 120 || z.x > w.camX + W + 120 || z.y < YMIN - 30 || z.y > YMAX + 30;
    if (!gone && !z.fx) {
      const f = z.owner;
      if (z.k === 'fire' && z.life % 5 === 0) w.hazards.push({ k: 'patch', x: z.x, y: z.y, life: 60, max: 60, r: 22, ry: 14, zt: 60, owner: f, ph: Math.random() * 6 });
      if (z.k === 'fire') addPart(w, { type: 'flame', x: z.x + rand(-10, 10), y: z.y, z: rand(4, 40), vz: rand(0.5, 2), life: 16, size: rand(8, 14) });
      if (z.k === 'wave' && z.life % 2 === 0) addPart(w, { type: 'drop', x: z.x + z.dir * rand(0, 20), y: z.y + rand(-14, 14), z: rand(30, 60), vx: z.dir * rand(0.5, 2.5), vz: rand(1, 4), g: 0.3, life: 26, size: rand(1.5, 3), color: '#bfe6ff' });
      if (z.k === 'quake') z.rad += 9;
      if (f && f.sp && !f.dead) for (const h of w.fighters) {
        if (h.team !== 'hero' || !hittable(h)) continue;
        let hit;
        if (z.k === 'quake') { const d = Math.hypot(h.x - z.x, (h.y - z.y) * 2.4); hit = d < z.rad + 24 && d > z.rad - 40 && h.z < 8; } // only the passing ring front: jump it
        else if (z.air) hit = Math.abs(h.x - z.x) < z.r && Math.abs(h.y - z.y) < z.ry && z.z >= h.z - 5 && z.z <= h.z + 95 * h.scale;
        else hit = Math.abs(h.x - z.x) < z.r && Math.abs(h.y - z.y) < z.ry && h.z < z.zt;
        if (hit && sp_hit(w, f, h, z.dir || sign(h.x - z.x) || 1) && (z.k === 'knife' || z.k === 'gbullet')) { gone = true; break; }
      }
    }
    if (gone) hz.splice(i, 1);
  }
}

// ---------------------------------------------------------------- drawing
// ground-level effects (under the fighters)
function sp_drawGround(c, w, camX, T) {
  const hz = w.hazards; if (!hz) return;
  for (const z of hz) {
    const sx = z.x - camX, lf = z.max ? a_c01(z.life / z.max) : 1;
    if (z.k === 'crack') {
      c.save(); c.globalAlpha = Math.min(1, lf * 2); c.strokeStyle = '#1a1410'; c.lineWidth = 2.4; c.lineCap = 'round'; c.beginPath();
      for (let k = 0; k < 9; k++) {
        const a = k / 9 * A_TAU + z.seed, L = 50 + ((z.seed * 7 + k * 13) % 40);
        c.moveTo(sx, z.y); let px = sx, py = z.y;
        for (let s = 1; s <= 3; s++) { px = sx + Math.cos(a + Math.sin(k * s + z.seed) * 0.3) * L * s / 3; py = z.y + Math.sin(a) * L * s / 3 * 0.35; c.lineTo(px, py); }
      }
      c.stroke(); c.restore();
    } else if (z.k === 'quake') {
      c.save(); c.globalAlpha = lf;
      c.strokeStyle = '#ffb070'; c.lineWidth = 7 * lf + 2; ellipse(c, sx, z.y, z.rad, z.rad / 2.4); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 2; ellipse(c, sx, z.y, z.rad * 0.92, z.rad / 2.6); c.stroke();
      c.restore();
    } else if (z.k === 'patch') {
      c.save(); c.globalCompositeOperation = 'lighter';
      const fl = 0.75 + 0.25 * Math.sin(T * 0.5 + z.ph);
      a_glowAt(c, '#ff6010', sx, z.y, 30, 0.55 * lf * fl, 10);
      c.restore();
      c.fillStyle = 'rgba(30,15,5,' + (0.35 * lf) + ')'; ellipse(c, sx, z.y + 1, 22, 6); c.fill();
    } else if (z.k === 'fire') {
      c.fillStyle = 'rgba(0,0,0,0.3)'; ellipse(c, sx, z.y + 1, 26, 6); c.fill();
    } else if (z.k === 'wave') {
      c.fillStyle = 'rgba(40,110,170,0.35)'; ellipse(c, sx - z.dir * 30, z.y + 2, 60, 12); c.fill();
    } else if (z.air) {
      c.fillStyle = 'rgba(0,0,0,0.25)'; ellipse(c, sx, z.y, 6, 2); c.fill();
    }
  }
}
// effects that stand up or fly (over the fighters)
function sp_drawTop(c, w, camX, T) {
  const hz = w.hazards; if (!hz) return;
  for (const z of hz) {
    const sx = z.x - camX, lf = z.max ? a_c01(z.life / z.max) : 1, sy = z.y - (z.z || 0);
    switch (z.k) {
      case 'wave': {
        const d = z.dir, hgt = 58 + Math.sin(T * 0.3) * 4, by = z.y + 4;
        c.save(); c.translate(sx, by); c.scale(d, 1);
        const g = c.createLinearGradient(0, -hgt, 0, 0); g.addColorStop(0, '#bfe9ff'); g.addColorStop(0.4, '#3aa0e0'); g.addColorStop(1, '#1a5a9a');
        c.fillStyle = g; c.beginPath();
        c.moveTo(-70, 0); c.quadraticCurveTo(-40, -hgt * 0.35, -6, -hgt * 0.8); c.quadraticCurveTo(14, -hgt * 1.05, 26, -hgt * 0.78);
        c.quadraticCurveTo(34, -hgt * 0.62, 22, -hgt * 0.55); c.quadraticCurveTo(14, -hgt * 0.3, 30, 0); c.closePath(); c.fill();
        c.strokeStyle = 'rgba(10,40,80,0.7)'; c.lineWidth = 2; c.stroke();
        c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(-14, -hgt * 0.86); c.quadraticCurveTo(12, -hgt * 1.12, 28, -hgt * 0.8); c.quadraticCurveTo(14, -hgt * 0.9, -14, -hgt * 0.86); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.8)'; for (let k = 0; k < 5; k++) { c.beginPath(); c.arc(-50 + k * 16, -4 - Math.abs(Math.sin(T * 0.4 + k)) * 6, 4, 0, A_TAU); c.fill(); }
        c.restore(); break;
      }
      case 'knife': {
        c.save(); c.translate(sx, sy); c.globalCompositeOperation = 'lighter';
        a_glowAt(c, '#ffd84a', -z.dir * 10, 0, 22, 0.5, 6); c.globalCompositeOperation = 'source-over';
        c.strokeStyle = 'rgba(255,220,90,0.7)'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 0); c.lineTo(-z.vx * 3, -z.vy * 3); c.stroke();
        c.rotate(z.rot * z.dir);
        c.fillStyle = '#e8eef4'; c.beginPath(); c.moveTo(0, -2); c.lineTo(13, 0); c.lineTo(0, 2); c.closePath(); c.fill(); c.strokeStyle = '#333'; c.lineWidth = 0.8; c.stroke();
        c.fillStyle = '#d4a017'; c.fillRect(-8, -2.2, 8, 4.4); c.fillRect(-1, -4, 2, 8);
        c.restore(); break;
      }
      case 'gbullet': {
        c.save(); c.globalCompositeOperation = 'lighter';
        c.strokeStyle = 'rgba(255,200,60,0.75)'; c.lineWidth = 3; c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx - z.dir * 42, sy); c.stroke();
        a_glowAt(c, '#ffd040', sx, sy, 12, 0.9); c.restore();
        c.fillStyle = '#fff4c0'; c.beginPath(); c.arc(sx, sy, 2.6, 0, A_TAU); c.fill(); break;
      }
      case 'fire': {
        c.save(); c.globalCompositeOperation = 'lighter';
        for (let k = 0; k < 4; k++) { const h = 30 + k * 12 + Math.sin(T * 0.6 + k) * 6; a_glowAt(c, k < 2 ? '#ffd060' : '#ff5010', sx - z.dir * k * 8, z.y - h * 0.5, 16 + k * 3, 0.65, h * 0.55); }
        a_glowAt(c, '#ffffff', sx, z.y - 18, 10, 0.7); c.restore(); break;
      }
      case 'patch': {
        c.save(); c.globalCompositeOperation = 'lighter';
        const h = (18 + Math.sin(T * 0.7 + z.ph) * 6) * lf;
        a_glowAt(c, '#ff8020', sx, z.y - h * 0.5, 12, 0.6 * lf, h * 0.6); c.restore(); break;
      }
      case 'slash': {
        c.save(); c.translate(sx, z.y - z.z); c.globalCompositeOperation = 'lighter';
        c.strokeStyle = 'rgba(255,60,70,' + lf + ')'; c.lineWidth = 6 * lf + 1; c.lineCap = 'round';
        c.beginPath(); c.arc(0, 0, 34, -2.4, 0.2); c.stroke();
        c.strokeStyle = 'rgba(255,255,255,' + lf + ')'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 34, -2.2, 0); c.stroke();
        c.restore(); break;
      }
      case 'slashLine': {
        c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
        c.strokeStyle = 'rgba(255,40,60,' + (0.6 * lf) + ')'; c.lineWidth = 10 * lf; c.beginPath(); c.moveTo(sx - z.len / 2, sy + 6); c.lineTo(sx + z.len / 2, sy - 6); c.stroke();
        c.strokeStyle = 'rgba(255,230,230,' + lf + ')'; c.lineWidth = 2; c.stroke();
        c.restore(); break;
      }
    }
  }
}
// glow around a boss while his super is going, plus Viper's after-images
function sp_drawAura(c, f, sx, sy, T, behind) {
  const S = SP[f.kind]; if (!S || !f.sp) return;
  const sc = f.scale || 1, wind = f.st < S.wind, k = wind ? f.st / S.wind : 1;
  if (behind) {
    if (f.kind === 'viper') {
      const camX = sx - f.x;
      for (const tr of f.sp.trail) {
        c.save(); c.globalAlpha = tr.life / 14 * 0.45; c.globalCompositeOperation = 'lighter';
        a_glowAt(c, '#ff2030', tr.x + camX, tr.y - 60 * sc, 26 * sc, 0.8, 60 * sc); c.restore();
      }
    }
    c.save(); c.globalCompositeOperation = 'lighter';
    const pulse = 0.75 + 0.25 * Math.sin(T * 0.4);
    a_glowAt(c, S.col, sx, sy - 60 * sc, (46 + 20 * k) * sc, (0.35 + 0.35 * k) * pulse, (72 + 10 * k) * sc);
    c.restore();
    if (f.kind === 'rocco' && !wind && f.st - S.wind < 85) { // whirlwind
      c.save(); c.globalAlpha = 0.6; c.strokeStyle = '#d8c8a8'; c.lineWidth = 2.5;
      for (let i = 0; i < 4; i++) { const a = T * 0.6 + i * 1.6; ellipse(c, sx, sy - 18 - i * 26 * sc, (46 + i * 6) * sc, 9 * sc); c.setLineDash([22, 18]); c.lineDashOffset = -a * 20; c.stroke(); }
      c.setLineDash([]); c.restore();
    }
  } else {
    if (f.kind === 'rocco' && !wind && f.st - S.wind < 85) {
      c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = 'rgba(255,200,120,0.55)'; c.lineWidth = 4;
      for (let i = 0; i < 3; i++) { const a = T * 0.7 + i * 2.1; c.beginPath(); c.ellipse(sx, sy - 55 * sc, 62 * sc, 22 * sc, 0, a, a + 1.4); c.stroke(); }
      c.restore();
    }
    if (f.kind === 'duke' && wind) { // laser sight sweeping the lanes
      const my = sy - 72 * sc, sw = Math.sin(f.st * 0.25) * 30;
      c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = 'rgba(255,40,40,0.5)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(sx + f.facing * 60 * sc, my); c.lineTo(sx + f.facing * 520, my + sw); c.stroke(); c.restore();
    }
  }
}
