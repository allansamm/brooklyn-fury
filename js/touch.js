'use strict';
// =====================================================================
// BROOKLYN FURY - touch.js
// On-screen controls for phones and tablets. Only switches on for touch input.
// The controls press player 1's keys (keymap.p1), so the rest of the game
// and key rebinding work unchanged.
//  - play: floating joystick (left half) + PUNCH / KICK / JUMP / BLOCK / FLAME + pause
//  - menus: tap an item to choose it; elsewhere a tap means Enter; BACK button = Esc
//  - initials entry: joystick + PUNCH (= confirm)
// =====================================================================
(function () {
  const canTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
  if (!canTouch) return;

  let touched = false;                       // becomes true on the first real touch
  const MENU_SCENES = ['menu', 'controls', 'charselect', 'pause', 'fightover'];  // scenes that understand taps on items
  const BACK_SCENES = ['menu', 'controls', 'charselect', 'howto', 'scores', 'credits', 'pause'];
  const PAD_SCENES = ['play', 'initials'];

  // ---- key simulation ----
  function press(code) { if (!code) return; if (!Input.down.has(code)) Input.pressed.add(code); Input.down.add(code); }
  function release(code) { if (code) Input.down.delete(code); }
  function tapKey(code) { press(code); setTimeout(() => release(code), 90); }
  const keyOf = a => keymap.p1[a];

  // ---- styles ----
  const st = document.createElement('style');
  st.textContent = `
    html,body{touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;overscroll-behavior:none;}
    #tc{position:fixed;display:none;pointer-events:none;z-index:10;--u:5px;font-family:"Arial Black",Impact,sans-serif;}
    #tc .tc-zone{position:absolute;left:0;top:18%;width:46%;height:82%;pointer-events:auto;}
    #tc .tc-base{position:absolute;width:calc(var(--u)*34);height:calc(var(--u)*34);margin:calc(var(--u)*-17) 0 0 calc(var(--u)*-17);
      border-radius:50%;border:2px solid rgba(255,255,255,.35);background:rgba(255,255,255,.08);pointer-events:none;transition:opacity .15s;}
    #tc .tc-knob{position:absolute;left:50%;top:50%;width:calc(var(--u)*15);height:calc(var(--u)*15);margin:calc(var(--u)*-7.5) 0 0 calc(var(--u)*-7.5);
      border-radius:50%;background:rgba(255,255,255,.35);border:2px solid rgba(255,255,255,.6);}
    #tc .tc-btn{position:absolute;border-radius:50%;pointer-events:auto;display:flex;align-items:center;justify-content:center;
      color:#fff;font-size:calc(var(--u)*3.4);letter-spacing:.02em;text-shadow:0 1px 3px #000;
      background:rgba(255,255,255,.12);border:2px solid rgba(255,255,255,.4);box-sizing:border-box;}
    #tc .tc-btn.on{background:rgba(255,190,60,.55);border-color:#ffd070;transform:scale(.94);}
    #tc .tc-flame{background:rgba(255,110,30,.28);border-color:rgba(255,170,80,.8);}
    #tc .tc-small{border-radius:calc(var(--u)*2);font-size:calc(var(--u)*3.2);}
    #tc-rotate{position:fixed;left:0;right:0;top:0;padding:10px;text-align:center;font:bold 15px Arial,sans-serif;color:#fff;
      background:rgba(200,60,20,.85);z-index:11;display:none;}
  `;
  document.head.appendChild(st);

  // ---- DOM ----
  const tc = document.createElement('div'); tc.id = 'tc';
  tc.innerHTML = `
    <div class="tc-zone"><div class="tc-base"><div class="tc-knob"></div></div></div>
    <div class="tc-btn" data-a="punch">PUNCH</div>
    <div class="tc-btn" data-a="kick">KICK</div>
    <div class="tc-btn" data-a="jump">JUMP</div>
    <div class="tc-btn" data-a="block">BLOCK</div>
    <div class="tc-btn tc-flame" data-a="flame">FLAME</div>
    <div class="tc-btn tc-small" data-k="Escape" data-role="pause">II</div>
    <div class="tc-btn tc-small" data-k="Escape" data-role="back">BACK</div>`;
  document.body.appendChild(tc);
  const rot = document.createElement('div'); rot.id = 'tc-rotate';
  rot.textContent = 'Turn your phone sideways for the best view';
  document.body.appendChild(rot);

  // button layout, in units of 1% of the game height (u). [right, bottom, size] or [left, top, size]
  const LAYOUT = {
    punch: { r: 18, b: 5, s: 18 }, kick: { r: 2, b: 17, s: 15 }, jump: { r: 3, b: 1, s: 14 },
    block: { r: 20, b: 26, s: 13 }, flame: { r: 4, b: 35, s: 14 },
    pause: { r: 2, t: 14, s: 9 }, back: { l: 2, t: 2, w: 16, h: 9 }
  };
  const btns = [...tc.querySelectorAll('.tc-btn')];
  function place() {
    const r = cv.getBoundingClientRect(), u = r.height / 100;
    Object.assign(tc.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    tc.style.setProperty('--u', u + 'px');
    for (const b of btns) {
      const L = LAYOUT[b.dataset.a || b.dataset.role]; if (!L) continue;
      const w = (L.w || L.s) * u, h = (L.h || L.s) * u;
      b.style.width = w + 'px'; b.style.height = h + 'px';
      b.style.right = L.r != null ? L.r * u + 'px' : ''; b.style.left = L.l != null ? L.l * u + 'px' : '';
      b.style.bottom = L.b != null ? L.b * u + 'px' : ''; b.style.top = L.t != null ? L.t * u + 'px' : '';
    }
  }
  addEventListener('resize', place); place();

  // ---- buttons ----
  for (const b of btns) {
    const code = () => b.dataset.k || keyOf(b.dataset.a);
    b.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation(); Sound.init(); touched = true;
      try { b.setPointerCapture(e.pointerId); } catch (_) { }
      b._code = code(); b.classList.add('on');
      if (b.dataset.k) tapKey(b._code); else press(b._code);
    });
    const up = e => { if (!b.classList.contains('on')) return; b.classList.remove('on'); if (!b.dataset.k) release(b._code); };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
  }

  // ---- floating joystick ----
  const zone = tc.querySelector('.tc-zone'), base = tc.querySelector('.tc-base'), knob = tc.querySelector('.tc-knob');
  let stickId = null, cx = 0, cy = 0, held = new Set();
  function homeStick() { // resting position when not touched
    const zr = zone.getBoundingClientRect(), u = cv.getBoundingClientRect().height / 100;
    base.style.left = (u * 22) + 'px'; base.style.top = (zr.height - u * 24) + 'px';
    knob.style.transform = ''; base.style.opacity = '0.55';
  }
  function setDirs(dirs) {
    for (const d of held) if (!dirs.has(d)) release(keyOf(d));
    for (const d of dirs) if (!held.has(d)) press(keyOf(d));
    held = dirs;
  }
  zone.addEventListener('pointerdown', e => {
    e.preventDefault(); Sound.init(); touched = true;
    if (stickId !== null) return;
    stickId = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch (_) { }
    const zr = zone.getBoundingClientRect(); cx = e.clientX - zr.left; cy = e.clientY - zr.top;
    base.style.left = cx + 'px'; base.style.top = cy + 'px'; base.style.opacity = '1'; knob.style.transform = '';
  });
  zone.addEventListener('pointermove', e => {
    if (e.pointerId !== stickId) return;
    const zr = zone.getBoundingClientRect(), u = cv.getBoundingClientRect().height / 100, R = u * 17;
    let dx = e.clientX - zr.left - cx, dy = e.clientY - zr.top - cy;
    const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    const th = R * 0.35, dirs = new Set();
    if (dx < -th) dirs.add('left'); else if (dx > th) dirs.add('right');
    if (dy < -th) dirs.add('up'); else if (dy > th) dirs.add('down');
    setDirs(dirs);
  });
  const stickUp = e => { if (e.pointerId !== stickId) return; stickId = null; setDirs(new Set()); homeStick(); };
  zone.addEventListener('pointerup', stickUp); zone.addEventListener('pointercancel', stickUp);

  // ---- taps on the game picture outside play: menus get a click, other screens get Enter ----
  cv.addEventListener('touchstart', e => {
    e.preventDefault(); // stops the browser's emulated mouse click, which would act twice
    Sound.init(); touched = true;
    if (PAD_SCENES.includes(scene)) return;
    const t = e.changedTouches[0], r = cv.getBoundingClientRect();
    if (MENU_SCENES.includes(scene)) Input.click = { x: (t.clientX - r.left) / r.width * W, y: (t.clientY - r.top) / r.height * H };
    else tapKey('Enter');
  }, { passive: false });

  // ---- show what fits the current screen ----
  let lastKey = '';
  function frame() {
    requestAnimationFrame(frame);
    const pad = touched && PAD_SCENES.includes(scene), back = touched && BACK_SCENES.includes(scene);
    const key = pad + '|' + back + '|' + scene;
    if (key !== lastKey) {
      lastKey = key;
      tc.style.display = (pad || back) ? 'block' : 'none';
      zone.style.display = pad ? 'block' : 'none';
      for (const b of btns) {
        const role = b.dataset.role;
        const show = role === 'back' ? back && !pad : role === 'pause' ? pad && scene === 'play' : pad && (scene === 'play' || b.dataset.a === 'punch');
        b.style.display = show ? 'flex' : 'none';
      }
      if (!pad) { setDirs(new Set()); stickId = null; for (const b of btns) b.classList.remove('on'); }
      place(); homeStick();
    }
    rot.style.display = touched && innerHeight > innerWidth ? 'block' : 'none';
  }
  requestAnimationFrame(frame);
})();
