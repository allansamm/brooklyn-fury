# Brooklyn Fury - implementation spec

A side-scrolling street-fighting (belt-scroll) game in plain HTML5 Canvas 2D and JavaScript. It has no libraries, no image files and no network access. All graphics are drawn in code and all audio is made with Web Audio.
Setting: New York, 1992. Danny fights through 4 stages to rescue his son Leo from mafia boss Don Carlo Moretti.

Files (classic `<script>` tags, loaded in this order; every top-level `function` and `const`/`let` is shared across the files):
- `js/core.js` - **DONE, read it first and do not change it.** It holds constants, utilities (`rand, randi, pick, clamp, lerp, sign, rng, shade, txt, wrapText, rrect, ellipse`), `store`, `settings`, `diff()`, `Input`, `keymap`, `keyName`, `Sound.play(name)`, `Music.play(name)` and game data (`TOD, STAGES, ARENA, HEROES, ENEMIES, LEO_LOOK, BOSS_LOOK, lookOf, ATK, STAND, WDUR, FOOD, NAMES, CAR_COLORS, SKINS, HAIRC`).
- `js/art.js` - all world drawing plus ambient animation (agent A).
- `js/logic.js` - gameplay: world creation, fighters, combat, AI, waves, items and particles (agent B).
- `js/ui.js` - main loop, scenes, menus, HUD, cutscenes, high scores (agent C).

Scope rules: keyboard and mouse only. There is **no gamepad and no touch support**. Player 2 shares the keyboard (`keymap.p2`). Keep the code readable and use only ES2020. Write only your own file. Do not redefine any name that another file owns. The logical canvas is always 960x540 (`W`,`H`). Every draw happens in logical coordinates, because ui.js sets `ctx.setTransform(K,0,0,K,0,0)` once per frame. The game ticks at a fixed 60 ticks per second, so any timer counts ticks.

## Coordinate system
- World x runs from 0 to `w.len`. The camera's left edge is `w.camX`, so screen x = `x - w.camX` for the fight layer.
- A fighter has a ground depth `y` (feet, from `YMIN` 382 to `YMAX` 512) and a height above ground `z` (0 means on the ground). Screen position of the feet = `(x - camX, y - z)`. Its shadow sits at `(x - camX, y)`.
- Scene layout by screen y for the city theme: sky 0-300, building bases at 300, back sidewalk 300-320, road 320-372 (two traffic lanes with bases at y 345 and 368, cars parked at base 330), curb 372-381, fight-zone sidewalk 381-540. In the docks theme, the far skyline base is at 268, water fills 268-374 and the fight zone is wooden pier planks.
- Parallax factors: far skyline 0.25, mid buildings 0.55, near buildings 0.82, back sidewalk/peds 0.86, road/vehicles 0.9, fight zone 1.0, foreground 1.25.
- `facing` is 1 (right) or -1 (left).

## Shared data shapes (logic.js creates them, art.js and ui.js read them)

### game (global `game`, set by logic.js)
`{ mode:'story'|'fight', helper:'none'|'bot'|'p2', heroes:[p1HeroId, helperHeroId], stage:0, score:0, nextLife:20000, lives:{p1:3,p2:3}, continues:0, fightType:'1v1'|'2v2' }`
Hero ids are keys of `HEROES` ('danny','marcus','kat'). In story mode P1 is always 'danny' and the helper is 'marcus'.

### world (global `world`; `w` in function arguments)
```
{ st, idx, len, camX, lock:null|number, waveIdx, curWave, spawnQ:[], spawnT,
  fighters:[], props:[], items:[], parts:[], bullets:[], floats:[], msgs:[],
  frame, time, rnd (seeded rng fn), shake, freeze, slow, flash:0..1, flashCol:'rgba(255,140,40,',
  combo:{n,t}|null, lastHit:{f,t}|null, goT, done, reviveUsed, bossDown,
  bg:{...}  (owned by art.js: background generation data),
  amb:{...} (owned by art.js: vehicles, peds, pigeons, papers, boats, birds, rain, train, lightning...) }
```
- `msgs`: `{text, sub, t, dur, col}`, big centre text drawn by the HUD (for example "STAGE 1"/"DOWNTOWN", "GO!", "ENOUGH!").
- `combo`: the human player's current hit-combo count for the HUD. `lastHit`: the enemy hit most recently (its health bar shows while `t>0`).

### fighter (heroes and enemies)
Created by `makeFighter(o)` in logic.js. Fields that art and ui read:
`id, x, y, z, vx, vy, vz, facing, hp, maxHp, lag (trailing hp for the HUD's damage bar), state, st (ticks in state), anim (ever-increasing tick counter), team:'hero'|'enemy', kind, name, label, look (lookOf object), scale, flash (>0 = hit flash), inv (>0 = invulnerable; heroes blink while inv>0), weapon:'bat'|'knife'|'sword'|'gun'|null, wdur, atk:{name,t,wind,act,rec,pose,shoot?,...}|null, jk (>0 while a jump kick is active), kneeT (>0 while kneeing in grab), dead, out, ctrl:'p1'|'p2'|'bot'|undefined, lives, flameCd, boss, mini, phase2, casual (true = civilian/relaxed pose), deadT`.

**States** (`f.state`): `idle, walk, attack, jump, hurt, fall, down, getup, block, grab, grabbed, eat, revive, roar, charge, taunt, out`.
Cutscene-only states that art.js must also pose: `sit, tied, hug, win`.
- `fall`: knocked into the air, rotating backward. `down`: lying flat. `getup`: rotating back up over about 20 ticks. A fighter with `dead && state==='down'` lies still (enemies blink before logic removes them).
- `out`: a hero with no lives left. Do not draw it.
- `attack`: pose comes from `f.atk.pose` (`jab, cross, upper, kick, jkick, swing, stab, slash, aim, flame, knee`). Use the progress `f.atk.t` against `wind/act/rec`. When `f.z>2` during an attack, blend from the jump pose.
- `charge`: the boss runs fast, leaning forward with arms out. During its first 36 ticks it winds up (shaking or crouching).

### prop (logic generates in `w.props`, art draws)
`{ type, x, y, breakable, hp, maxHp, food:FOOD-key|null, umbrella:bool, shakeT, spray, broken }`
Types: `lamp` (street lamp at the fight zone's back edge, y=379, glows at night), `table` (restaurant table with checkered cloth, 2 chairs, optional striped umbrella and the `food` on a plate; an empty plate once eaten), breakables `can` (metal trash can), `box` (blue newspaper box), `booth` (tall phone booth), `hydrant` (red; while `spray>0` water shoots up), `crate`, `barrel`, flat decals `manhole` (emits steam) and `puddle` (night reflection), and `leo` (Leo tied to a wooden chair, wiggling).

### item (`w.items`)
`{ kind:'food'|'weapon'|'points'|'oneup'|'energy', sub, x, y, z, vz, t, life }`. For food, `sub` is a FOOD key. For a weapon it is 'bat'|'knife'|'sword'. For points it is 'wallet'|'watch'. Blink while `life < 120`.

### bullet (`w.bullets`) `{x, y, z, vx, life}`. Draw a short yellow-white streak.

### particle (`w.parts`), created with `addPart(w, o)` (logic.js)
`{ type, x, y, z, vx, vy, vz, g, life, max, size, grow, color, rot, vr, word }`.
Types art must draw: `dot`, `spark` (line along velocity), `star` (white 4-point hit flash), `flame` (additive yellow-orange-red blob that shrinks), `smoke` (grey puff, grows and fades), `steam` (white puff), `debris` (rotating small rect in `color`), `drop` (water drop), `ring` (expanding stroked circle, radius = size), `pow` (comic starburst, yellow with red outline, containing `word` such as POW!/BAM!), `jacket` (boss's suit jacket flying), `hat` (fedora flying), `cigar` (small cigar with glowing tip), `heart` (green "+").
The alpha for most types is `life/max`.

### float text (`w.floats`) `{x, y, z, text, col, size, t, life}`. Rises and fades.

## Function ownership (exact names)

### art.js provides
- `genBackground(w)` - fills `w.bg` (skyline, buildings, signs, cranes/containers for docks, club building for `st.club`, foreground silhouettes, stars, clouds) using `w.rnd`, so a stage always looks the same. It also initialises `w.amb`.
- `updateAmbient(w)` - one tick of the ambient life: cars, taxis, vans and motorcycles driving on 2 lanes; parked cars; pedestrians walking on the back sidewalk; pigeons in the fight zone that fly off when any fighter comes within 90 px; newspapers blowing across the ground; seagulls and boats in the docks; an elevated subway train in the Bronx (`st.train`); rain and lightning with a thunder sound for `TOD[st.tod].rain`; steam from manholes; water spray from hydrants whose `spray>0` (decrement `spray`). It may call `addPart(w,o)` and `Sound.play()`. It must also work for a world with no fighters (the title screen).
- `renderWorld(c, w)` - draws the whole world in this order: sky, sun or moon, stars, clouds, far, mid, train, near buildings (or water, boats and containers), back sidewalk, peds, road, vehicles, ground, decals, shadows, then props, items, fighters, pigeons and papers depth-sorted by `y`, then the night tint, additive glows (lamps, neon, headlights, club sign), particles, bullets, floats, foreground and rain. Lightning and `w.flash` come last. It applies camera shake itself (`w.shake`, only if `settings.shake`). Night/dusk lights come from `TOD[...].lights`. Gunmen aiming (`state==='attack' && atk.shoot && atk.t<atk.wind`) show a blinking red glint plus a faint red line. A weapon in the active frames shows a white swoosh arc.
- `drawFighter(c, f, sx, sy)` - draws a stick-and-shape cartoon character with outlines, articulated limbs, a head with hair, hat, glasses, cigar or mustache from `look`, a torso with a jacket, belly, pinstripes, tie, suspenders or chain, and the weapon in the front hand. Feet go at (sx, sy), scaled by `f.scale` (about 110 px tall at scale 1) and mirrored by `f.facing`. It must also work for minimal objects such as `{look, scale, facing, state, st, anim, casual}` (cutscenes and pedestrians) where other fields are missing.
- `drawHead(c, look, x, y, s)` - head only, centred at x,y, scale s (HUD portraits).
- `drawProp(c, p, sx, sy, s=1)` - draws one prop (ui uses `{type:'leo'}` and `{type:'table', food:'pizza'}` in cutscenes).
- `drawItemIcon(c, kind, sub, x, y, s=1)` - small icon for the HUD (weapon, food).

### logic.js provides
- `makeFighter(o)`, `makeHero(id, ctrl)`, `spawnEnemy(w, type, side)`.
- `createWorld(stageDef, idx)` - builds the world object, calls `genBackground(w)` and its own `genProps(w)`.
- `startStory(helper)` sets `game` and calls the ui hook `startCutscene('intro', ()=>startStage(0))`. `startStage(idx)` builds the world and heroes, then sets `scene='play'`, plays music and adds the stage message. `continueFromSave()` loads `store.get('save')` and calls `startStage`. `startFight(fightType, heroId, helper)` covers fight mode. `saveProgress(nextIdx)`. `continueGame()` revives all human heroes with 3 lives after the continue screen.
- `updatePlay()` - one tick of gameplay on `world`. It calls `updateAmbient(world)` itself. It must not read the pause key (ui does that).
- `addPart(w,o)`, `floatText(w,x,y,z,text,col,size)`, `addScore(n)`, `hittable(f)`.
- It calls these **ui hooks**: `onBossIntro(w, done)` (when the final story wave triggers; logic spawns the boss in `done`), `onStageClear(w, bonus)` (bonus = `{health, time, total}`, already added to the score), `onAllHumansOut(w)` (story only), `onStoryWin(w)`, `onFightOver(w, won)`.

### ui.js provides
- The main loop: `requestAnimationFrame` with a fixed 60 Hz accumulator (at most 5 ticks per frame). Per tick it calls `update()` then `Input.endTick()`, and it renders once per frame. Before each render it calls `ctx.setTransform(K,0,0,K,0,0)`.
- Scenes (`scene`): `title, menu, controls, charselect, howto, scores, credits, cutscene, play, pause, stageclear, continue, gameover, fightover, initials`.
- `drawHUD(c, w)`, `startCutscene(name, onDone)` and the hooks listed above.
- Pause (Esc) is only read in `play`. It also auto-pauses on `visibilitychange`.

## Gameplay rules (logic.js)
- **Heroes**: hp 100. Speed `HEROES[id].speed` px/tick in x and 0.62x that in y. Damage is multiplied by `HEROES[id].dmg`. Human heroes have `lives` (3 in story, 1 in fight mode). The helper bot has none: when knocked out it lies for 8 s, then returns from the left edge with 60% hp ("MARCUS IS BACK").
- **Controls** (`Input.held/hit(ctrl, action)`): 3-hit punch chain jab->cross->upper (press punch during the active or recovery frames, or within 16 ticks after). Kick. Jump (vz 10.5); punch or kick in the air does a jump kick once per jump. Hold block. Flame punch. Walking into an unarmed regular enemy for 10 ticks starts a grab: in a grab, punch = knee (12 dmg; the 3rd knee knocks down) and kick = throw (25 dmg; the thrown body damages enemies it flies into for 15 and knocks them down). A grab releases after 110 ticks. Punch picks up when the hero is standing on food or a weapon, or eats at a table (only if hp < max). Points, 1UP and energy are picked up on touch.
- **Damage to heroes**: `pct * maxHp/100 * diff().dmg`, times 1.5 if the attacker is a mini-boss. Fists and kicks do 1% (an explicit requirement), bat 3%, knife 4%, sword 6%, gunshot 8% (boss shot 6%), boss punch 4% (40% knockdown chance), boss charge 5% plus knockdown.
- **Regular enemies** have 80-130 hp and need 5-6 punches. Hero weapons: bat 34, knife 24, sword 40, breaking after `WDUR` hits.
- **Block**: frontal only. Fists are fully blocked, weapons and the boss do 30%/25% chip damage, bullets 50%. RONIN/VIPER enemies auto-block with chance `block`.
- **Flame punch**: costs 5% of the hero's max hp (it cannot be used at 5 hp or below and can never kill the hero), with a `FLAME_CD` cooldown. An 'energy' item resets the cooldown. On the wind frame, every enemy within 200 px x and 80 px y gets an unblockable hit: regular enemies die, mini-bosses lose `maxHp/3+0.01`, bosses lose `maxHp/6+0.01` and are knocked down, so the boss needs at least 6 flame hits. There is a big flame burst, a screen flash, shake and the 'flame' sound. Bosses are immune while `inv>0` (during the roar).
- **No friendly fire**: attacks only hit the other team.
- **Hit feel**: hit-stop (`w.freeze` 3 ticks, 6 on knockdown or KO), sparks, a 'pow' burst on heavy hits and KOs, shake, `Sound.play(atk.snd)`, combo count and score (`10*min(combo,10)` per hit, 200 per KO, 1500 per mini-boss, 5000 per boss). An extra life every 20000 points ("1UP!").
- **Enemy AI**: every 30 ticks roles are assigned. The nearest `diff().attackers` (+1 with 2 heroes) brawlers get 'attack' and the rest 'circle' (they hover 170-260 px away at a random y offset). Attackers stand at `(STAND[weapon]||52)*scale` and attack when aligned (|dy|<12). The cooldown is 50-100 ticks divided by `diff().aggr`. The attack is picked by weapon (e_knife/e_bat/e_sword, otherwise e_punch or e_kick). Unarmed enemies walk to a weapon lying within 220 px and pick it up. Knife guys sometimes hop back when a hero attacks close by. Gunmen ('ranged') keep 260-340 px away on the same y, aim (36-tick wind), then shoot a bullet (vx 11), and punch if a hero gets within 90 px. Enemies separate from each other. Enemies stay within `[camX-90, camX+W+90]` and walk into view. Dead enemies blink for 50 ticks, then are removed. A KO'd armed enemy drops its bat/knife/sword 60% of the time.
- **Boss** (DON CARLO MORETTI, scale 1.45, hp 700 x `diff().bossHp`; BULL in fight mode): super armour, so hits do not stagger it unless 70 damage accumulates ("poise"). It punches when in range, and when more than 230 px away it sometimes charges (a telegraph with a "!" float, then runs at speed 9, 11 in phase 2). **Phase 2 at 50% hp**: it roars for 90 ticks (invulnerable, message "ENOUGH!"), its jacket and hat fly off as particles, the cigar is flicked away, `look = BOSS_LOOK(v,true)` and it is 35% faster, and it now also shoots from range. **At 25% (story only)**: it calls 2 henchmen ("BOYS! GET HIM!"). When the boss is KO'd in story mode, slow motion plays, the remaining enemies are knocked away, and after about 200 ticks `onStoryWin(w)` is called and the save is deleted.
- **Helper bot AI** (`ctrl==='bot'`): it fights the nearest enemy (punch combos, sometimes a kick, blocks 35% of the time when an enemy winds up) and otherwise follows P1. It never uses the flame. It revives the downed P1 once per stage (`w.reviveUsed`): it walks over, revives for 80 ticks, and P1 gets up with 30% hp. It eats only when its own hp < 45% and (P1 hp >= 60% or more than one food is available). Only the bot's deliberate food trips pick up food.
- **Hero death**: a downed human waits up to 6 s for a bot revive if one is possible, then `lives--`. If lives remain, the hero respawns in place with full hp, 150 ticks of invulnerability and nearby enemies knocked back. Otherwise it is `out`. When all humans are out: story calls `onAllHumansOut(w)`, fight calls `onFightOver(w,false)`.
- **Camera & waves**: the camera follows the average x of the alive humans (target = focus - 0.38W), never moves backward, is clamped to `[0, len-W]`, and is locked at `w.lock` while a wave is active. Heroes are clamped to `[camX+20, camX+W-20]`. A wave triggers when `camX >= wave.x`. Spawning is queued: one enemy every 25-60 ticks, at most 5 alive at once, from a random edge (right only at the stage start). When a wave is cleared, show "GO ->" (`w.goT=180`) and play the 'go' sound. Clearing the `final` wave starts a 90-tick celebration, then `onStageClear(w, bonus)` with a health bonus of hp*20 per human and a time bonus of max(0, 300 - seconds)*20. The final story wave (`boss:true`) calls `onBossIntro(w, done)` first and switches the music to 'boss'.
- **Props per stage** (seeded): lamps every 380-500 px; tables at `st.tables`, each with food (35% chance of 60% food: pizza/steak, otherwise 30%: hotdog/pretzel) and 60% with an umbrella; breakables every 260-520 px (city: can, box, booth, hydrant; docks: crate, barrel, can; never within 100 px of a table) with hp 2-3 hits; 3-4 manholes in city stages; puddles at night; and the `leo` prop at `len-140, y 388` in the final story stage. Fighters are pushed out of tables and breakables. A breakable takes 1 hp per hero hit, shakes, and when it breaks scatters debris, plays the 'break' sound and drops (random) small food 30%, big food 15%, points 13%, 1UP 5%, energy 8% or a bat 9%. A hydrant sprays water for 6 s instead.
- **Fight mode**: an arena world (`ARENA`, len = W). 1v1 = P1 vs 'boss'. 2v2 = P1 + helper vs 'boss' + 'bull'. Bosses start on screen and roar. There are no henchmen and 1 life each (bot revive still allowed). When all bosses are KO'd, `onFightOver(w,true)` is called after 150 ticks.

## UI (ui.js)
- **Title**: a night-rain city scene (`createWorld(STAGES[3],3)`, no fighters, `camX` panning slowly and looping, `updateAmbient` each tick), the big logo "BROOKLYN FURY", "NEW YORK - 1992", a blinking "PRESS ENTER". Music 'menu'.
- **Main menu**: STORY MODE (SOLO / WITH HELPER BOT / WITH PLAYER 2 / BACK), FIGHT MODE (1 VS 1 BOSS / 1 + BOT VS 2 BOSSES / 1 + PLAYER 2 VS 2 BOSSES / BACK, then character select for P1: Danny, Marcus, Kat with idle-animated previews and speed/power bars; the helper gets the first other hero), CONTINUE (disabled without a save), HIGH SCORES, SETTINGS, HOW TO PLAY, CREDITS. Arrow keys and Enter navigate, Esc goes back, and the mouse can click items. Menu sounds: 'move', 'select', 'back'.
- **Settings**: Difficulty (EASY/NORMAL/HARD), Music volume, Sound effects volume (in 10% steps), Screen shake ON/OFF, Full screen toggle, Controls, Back. Save with `saveSettings()`.
- **Controls screen**: a table of every action with P1 and P2 key columns. Enter on a cell sets `Input.rebinding={p,a}` and shows "PRESS A KEY" (Esc cancels; core.js handles the swap). It also has RESET TO DEFAULTS (`resetKeys()`) and BACK.
- **How to play**: lists the moves with the current key names (`keyName(keymap.p1.x)`) plus tips (food, weapons, grab, flame cost and recharge).
- **HUD**: top bar with P1 on the left and the helper or P2 on the right: portrait (`drawHead`), name and tag (P1/P2/BOT), hp bar with a trailing red `lag` bar, lives, a flame icon with a cooldown pie, and the weapon with durability. SCORE and stage title in the centre. The last-hit enemy's name and bar sit under the score. Boss bar(s) along the bottom. Combo "N HITS!" on the right. Blinking "GO ->" while `w.goT>0` or when free to advance. `w.msgs` big in the centre (logic adds them, ui ages them: t++ and removes them when t>dur).
- **Pause**: overlay menu over the frozen world: RESUME, SETTINGS, RESTART STAGE (story: `startStage(game.stage)`; fight: `startFight` again), QUIT TO MENU.
- **Stage clear**: overlay "STAGE CLEAR!" with an animated tally (health bonus, time bonus, score). Enter, then `startCutscene('after'+idx, ()=>startStage(idx+1))` (logic has already saved).
- **Continue**: "CONTINUE?" with a 10-second countdown. Enter -> `continueGame()`, timeout -> gameover.
- **Game over**: "GAME OVER" for 3 s, music 'gameover', then the high-score check.
- **Fight over**: "YOU WIN!" / "YOU LOSE" with REMATCH / MAIN MENU.
- **High scores**: top 5 `{name, score, stage, date}` in `store` 'scores' (story mode only). A qualifying score gets a 3-letter initials entry (up/down changes the letter, left/right moves, Enter confirms).
- **Credits**: scrolling text over a night skyline, ending with the final score.
- **Cutscenes**: comic-book panels (one at a time, sliding in) inside a thick black border on a dark halftone background. Each panel has a background painted in ui.js, cast members drawn with `drawFighter` on minimal objects (scale ~1.6-1.8), a yellow caption box with typewriter text, and white speech bubbles with tails that appear after the caption. Enter completes the typing, then goes to the next panel. Esc skips the whole cutscene. Scripts:
  - `intro`: (1) night skyline: "NEW YORK CITY, 1992. After dark, the streets belong to the Moretti family." (2) diner: Danny and Leo; "Danny Cruz used to box for a living. Now he runs a small gym in Brooklyn and raises his son Leo alone." Leo: "Dad, can we get pizza after?" (3) alley: boss with cigar, a thug and a scared Leo; "Danny refused to pay the Morettis for 'protection'. Tonight they took Leo." Boss: "Tell your old man this is what happens when you say no." (4) street at dusk: Danny with fists up (and Marcus if there is a helper); "Danny is going to get his son back. One block at a time." Danny: "Hold on, Leo. I'm coming." (Marcus: "You're not doing this alone, champ.")
  - `after0`: Rocco on the ground: "Rocco talked. The Morettis are moving Leo through the docks tonight." Rocco: "Pier 17! Just don't hit me again!"
  - `after1`: "Leo was already gone. A shipping manifest points north, to the Bronx." Danny: "Almost there, kid."
  - `after2`: "Duke's keys open the back door of Club Moretti. Last stop." Danny: "Let's finish this."
  - `boss`: club exterior: the boss with cigar, Leo tied to a chair, Danny. Boss: "You walked all this way for the kid? Come and take him, champ." Then Danny: "Let him go, Moretti."
  - `ending`: (1) Danny hugging Leo: "Don Carlo Moretti is going away for a very long time." Leo: "Is it over, Dad?" Danny: "It's over, kid. Let's go home." (2) sunrise skyline: "The sun rises over New York. The streets are a little safer this morning." Then credits and the high score.
