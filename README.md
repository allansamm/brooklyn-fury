# Brooklyn Fury

A side-scrolling street-fighting game set in New York, 1992. Axel fights through four stages to rescue his son Leo from mafia boss Don Carlo Moretti, alone, with the helper bot Alex, or with a second player on the same keyboard.

Created by Allan Samm.

## Run it

The game is plain HTML5 Canvas and JavaScript, with no libraries, images or build step. Browsers block scripts from `file://` pages in some setups, so serve the folder with any static web server, for example:

```
npx serve .
```

Then open the address it prints and press Enter.

## Controls (default, changeable in Settings > Controls)

| Action | Player 1 | Player 2 |
|---|---|---|
| Move | Arrow keys | I J K L |
| Punch / pick up / eat | A | U |
| Kick / throw | S | O |
| Jump | D | P |
| Block | F | Y |
| Flame punch | Space | H |
| Pause | Esc | Esc |

### Phones and tablets

Touch controls switch on automatically on touch screens: a joystick on the left half of the screen, PUNCH / KICK / JUMP / BLOCK / FLAME buttons on the right and a pause button. In menus, tap an item to choose it. Turn the phone sideways for the best view.

## Features

- Story mode: 4 stages (Downtown, The Docks, The Bronx, Club Moretti), mini-bosses, a two-phase final boss and comic-book cutscenes
- Fight mode: 1 vs 1 boss, or 1 + helper vs 2 bosses, with 3 selectable fighters
- Helper bot that fights, picks up weapons, eats when low and revives you once per stage
- Weapons (bat, knife, katana), breakable objects, food, lives, continues and high scores
- Living background: traffic, pedestrians, pigeons, an elevated train, boats, rain and neon
- Procedural music in 4 selectable styles (nu-metal, grunge, alt-metal, 90s arcade) and sound effects, all generated with Web Audio

## Code layout

- `js/core.js`: constants, input, sound, music and game data
- `js/art.js`: all drawing (characters, backgrounds, effects)
- `js/logic.js`: gameplay, AI, combat, waves
- `js/ui.js`: main loop, menus, HUD, cutscenes
- `js/touch.js`: on-screen touch controls for phones and tablets
- `SPEC.md`: the design spec the modules follow
