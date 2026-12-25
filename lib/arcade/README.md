# Arcade game foundation

Shared **kernel + shell** for bro workshop games: classic 2D canvas titles,
and 3D/scene games that still want the same menu/HUD/session chrome.

**Copy `games/arcade-template/`** to start a new game. Older one-off game
folders were early engine experiments; use this foundation instead.

## Layers

```
game instance  (rules, draw, sfx, theme)     games/<name>/
arcade shell   (screens, session, HUD, boot) lib/arcade/shell.js
arcade kernel  (loop, view, input, audio, save)
```

| Module | Role |
|--------|------|
| `loop.js` | rAF loop, clamped dt (ms) |
| `view.js` | canvas + 2D context, size, clear |
| `input.js` | rebindable actions (`bro.settings`) |
| `audio.js` | short tones / sequences |
| `save.js` | namespaced prefs + high score |
| `shell.js` | boot, screens, menu, session, frame |
| `scene3d.js` | 3D games: `bootScene`, `createStage` (scene, orbit camera, picking, taps) |
| `grid.js` | 2D board games: grids, line matches, gravity `collapse`, `createWave` / `createFalls` animations, `fitBoard` layout |
| `random.js` | `seededRandom(seed)` → an `rng()` for rules, tests, replays and daily puzzles |
| `effects.js` | `createEffects`: particle bursts (full circle or an `angle`/`arc` cone, plus `vx`/`vy` drift), floating score labels, shake, DOM toasts |
| `pointer.js` | `bindPointer`: canvas mouse (down/move/up/click/dblclick/wheel) in drawing px, only while playing |
| `scores.js` | `recordScore` per-mode leaderboards (optional `compare`, e.g. fastest time) + `createScoreTabs` High Scores screen; `statsBlock(rows)` padded "Label   value" text, `newBest(run)` the `  ·  NEW BEST` tag |
| `options.js` | `createOptions`: Settings rows that cycle on Enter (`sfxVolume()`, `toggle()`) |
| `timers.js` | `createTimers`: `after` / `every` on the game clock (step with `dt`), so delays freeze on pause and replay exactly in tests. Use instead of `setTimeout` for anything in a run; `formatClock(ms, countdown)` → `m:ss` (a countdown rounds up) |
| `netplay.js` | `connectForm`: the Name / Server title-screen form for networked games, remembered between runs, with an error line (crater, fps) |
| `hooks.js` | `exposeHooks(id, shell, extra)`: `window.__<id>` with `shell`, `api`, `screen`, `run`, `save` + your extras, for `tests/test_main.js` |
| `draw.js` | small canvas helpers: `roundRect` path, `mixColor` hex blend |
| `arcade.css` | shared chrome; theme via CSS variables |

## Quick start

1. Copy `games/arcade-template/` to `games/mygame/`.
2. Set `bro.json` title and size.
3. Write the rules in `rules.js`, the drawing in `render.js`, and wire them in
   `game.js` (see *Game layout* below).
4. Edit `theme.css` and HTML copy.
5. Launch with `bro games/mygame`; test with `bash scripts/validate.sh games/mygame`.

```js
// main.js
import { boot } from "/lib/arcade/shell.js";
import { exposeHooks } from "/lib/arcade/hooks.js";
import { game } from "/app/game.js";
import * as rules from "/app/rules.js";
exposeHooks(game.id, boot(game, { width: 800, height: 600 }), { rules });
```

## Game layout: rules · render · plugin · test

Every classic game is four small files. **`games/snake`** (grid, fixed
step), **`games/breakout`** (continuous physics, pointer) and
**`games/arcade-template`** (the skeleton) are the references; invaders,
asteroids, hopper, missile-command, echo, 2048, chomper, touchdown and
blockfall follow the same shape.

| File | Holds | Never |
|------|-------|-------|
| `rules.js` | `createX(w, h, rng)` returns plain data; pure functions change it (`step(state, dt, controls)`, `launch`, `turn`, ...); what happened goes on `state.events`, taken with `drainEvents(state)` | DOM, audio, canvas, `Math.random` where a test needs to steer it (take an `rng`) |
| `render.js` | `layoutFor(W, H)` (usually `fitBoard`), `drawX(ctx, state, layout)` and title backdrops | changes to state |
| `game.js` | the plugin: input -> rules calls, `react(run)` maps events to `run.play(cue)`, effects, screens; HUD / game-over text | game rules |
| `main.js` | `boot` + `exposeHooks` | anything else |
| `tests/test_main.js` | rules tests on seeded state, then the shell flow: title -> play -> pause -> game over with NEW BEST (reset `G.save.set("highScore", 0)` first) | engine sleeps; use `frames` / `simUntil` |

```js
// game.js update(): input -> rules -> events
update(run, dt, input) {
    if (input.pressed("left")) turn(run.board, DIRS.left);
    step(run.board, dt);
    run.score = run.board.score;
    for (const e of drainEvents(run.board)) {
        if (e.type === "eat") run.play("eat");
        if (e.type === "die") return { status: "gameover" };
    }
},
```

Anything timed inside a run (sequence playback, AI turns, move animations,
delayed popups) runs on the game clock: in `rules.step` with `dt`, or
`createTimers()` stepped from `update`. `setTimeout` keeps firing while
the game is paused and makes tests depend on wall time.

Put the HUD in a strip across the top (`<div id="hud" class="hud-row">`)
and lay the board out below it (`fitBoard(..., { minY: 96 })`). Fill stats
screens with `statsBlock(rows)` into a `class="stats-block stats-table"`
element so the columns line up.

## Game plugin contract

```js
export const game = {
  id: "mygame",           // required (save namespace)
  clearColor: "#0a0a0c",  // optional canvas clear
  actions: [],            // optional extra input actions
  defaults: {},           // optional save defaults (merged with highScore: 0)
  hudScreens: [],         // optional extra screen names that keep #hud visible

  // optional, once after the title is up: pointer listeners, saved settings,
  // async loads (may switchTo a loading screen and back)
  init(api) {},

  create(api) { return { score: 0, play: api.play, highScore: api.highScore }; },
  // api: { audio, save, input, view, play, highScore, switchTo, getScreen, getRun }

  update(run, dt, input) {
    // return { status: "gameover" } to end the run
    // return { status: "screen", name: "levelclear" } for mid-run overlays
  },

  draw(run, ctx, view) {},
  drawTitle(ctx, view, o) {},  // optional, under title when no run yet;
                               // o = { screen, run, dt } (dt in ms, for backdrops)

  hud(run) { return { score: run.score, best: /* or omit; shell fills */ }; },
  gameOverText(run, result) {},
  // Game SFX only; menu move/select tones are shell-owned.
  cue(name, audio) {},
  // Optional override for shell menu tones:
  // cueMenu(name, audio) {},

  onEnterScreen(name, run, api) {},
  onMenuAction(action, run, api) {
    // custom data-action handlers
    // return "playing" | { switchTo, startRun, gameover }
  },
};
```

### Input during play

```js
if (input.pressed("left")) { /* once */ }
if (input.down("primary")) { /* held */ }
```

Standard actions: `up` `down` `left` `right` `primary` `secondary` `pause` `confirm`.  
Pause (Esc / P) is owned by the shell. Entering `playing` clears pending
presses, so the Enter or click that picked a menu item never reaches the game.

The shell records the high score when a run ends (`run._newBest`); do not
call `save.maybeHighScore` from the game, or "NEW BEST" never shows.

### Puzzle / board games

`games/gemswap`, `games/fluffshuffle` and `games/wordspire` are the
references: `rules.js` (pure grid functions) · `board.js` (a `Board` class,
one session, no DOM, effects out through an `fx` object in cell
coordinates) · `render.js` · a thin `game.js` that wires `createEffects`,
`bindPointer`, `createScoreTabs` and `createOptions` in `init` and puts
`board` and `layout` on `run` · `hooks.js` for the test surface.

### Screens (HTML)

| Element | Purpose |
|---------|---------|
| `#view` | primary canvas (2D game **or** 3D scene) |
| `[role="button"]` | anything pressed with the mouse in play; the shell gives it Tab, Enter and Space |
| `#hud` | live stats; children `#hud-<key>` (also `#hud-high` alias); `class="hud-row"` lays them out as a top strip |
| `#overlay` | menu host |
| `#screen-title` `#screen-howto` `#screen-pause` `#screen-gameover` | required |
| `#gameover-stats` | optional stats text (`class="stats-block stats-table"` keeps padded columns aligned) |
| `#screen-<custom>` | intermediate screens |

| `data-action` | Effect |
|---------------|--------|
| `play` / `restart` | new run → playing |
| `resume` | back to playing |
| `howto` / `howtoplay` | how-to |
| `back` / `title` | title menu |
| `quit` | exit app |
| *(other)* | `game.onMenuAction` |

### Intermediate screens

```js
// update:
return { status: "screen", name: "levelclear" };

onMenuAction(action, run, api) {
  if (action === "nextlevel") { advance(run); return "playing"; }
},
onEnterScreen(name, run, api) {
  if (name === "levelclear") { /* fill stats DOM */ }
},
```

## 3D / scene games

The shell always needs a **2D** view for its clear/loop, so a scene game
boots it on a hidden canvas and keeps `#view` for `getContext("scene")`.
`scene3d.js` does both halves; **`games/tumble`** is the reference:

```js
// main.js
import { bootScene } from "/lib/arcade/scene3d.js";
import { game } from "/app/game.js";
bootScene(game, { width: 1280, height: 800 });

// game.js: build the stage inside create(), never at module load
stage = stage || createStage({
    orbit: { target: [0, 3, 0], dist: 12, fov: 50 },
    controls: { minDist: 4, maxDist: 60 },        // kit orbitControls options
});
stage.onTap((p) => place(stage.planeHit(stage.rayAt(p.clientX, p.clientY), 0)));
stage.onTap((p) => remove(stage.pick(p.clientX, p.clientY)), { button: 2 });
draw() { stage.applyCamera(); }
```

The stage gives right-drag orbit / middle-drag pan / wheel zoom (kit
`orbitControls`), `reframe(pivot, dist)`, `rayAt` (screen → world ray),
`planeHit(ray, y)`, `pick` (scene raycast) and `onTap`, a press + release
that did not drag, so right-click actions do not fire at the end of an
orbit. Rebuild a level with `scene.clear()` + a fresh
`bro.dynamics.createWorld()` rather than tracking every node and body. Fixed-view board games pass
`iso` instead of `orbit`; **`games/hexfront`** shows picking a TileWorld
cell with `stage.rayAt` + `world.raycastCell`, and `stage.toScreen` for
tests that click a cell.

### Large 3D titles: `sim.js` + plugin

When rules grow past a few hundred lines, split the file:

```
sim.js    createGame(scene, seed) + constants  (pure domain)
game.js   thin plugin: ensureScene, syncRender, HUD, cue, tests
```

Examples: `tumble` (board / marbles / aids / ui split), `deepdelve`,
`blastgrid`, `tilehaven`, `hearthfolk`, `hexfront` (`rules.js` queries the
TileWorld it is handed; `board.js` owns every scene node).  
Do not call `getContext("scene")` or touch the DOM from `sim.js`.

## Theme tokens

```css
:root {
  --arcade-bg: #06100a;
  --arcade-accent: #7bd88f;
  --arcade-text: #e0ffe8;
  --arcade-muted: #669a78;   /* read as text: 4.5:1 on the background */
  --arcade-faint: #3a5a44;   /* lines and empty cells, never text */
  --arcade-overlay: rgba(6, 16, 10, 0.9);
  --arcade-hud-border: #1e3a25;
  --arcade-menu-hover: rgba(123, 216, 143, 0.08);
  --arcade-menu-selected: rgba(123, 216, 143, 0.18);
}
```

Additional `:root` tokens: `--arcade-hud-bg`, `--arcade-font`,
`--arcade-title-size`, and `--arcade-hud-radius`.

## Games on this foundation

Every folder under `games/` boots via `main.js` + `boot(game)` (or
`bootScene`).
Import modules directly; there is no arcade `index.js`.

| Cluster | Games |
|---------|--------|
| Template | `arcade-template` |
| Classic 2D | snake, breakout, invaders, asteroids, hopper, missile-command, echo, chomper, blockfall, 2048 |
| Arcade+ modes | pegbounce, blockpop, serpcoil, gemswap, wordspire, fluffshuffle, fintank, starfighter, touchdown, stompworld, clap-runner (mic-driven) |
| 3D / scene | tumble, deepdelve, blastgrid, hexfront, gridkeep, tilehaven, hearthfolk, farm |
| Netplay client | crater (`shared.js` + server), fps (`protocol.js` + server) |

## HTML conventions (polished chrome)

```html
<!-- HUD slots: game.hud() returns { score }; the shell fills #hud-best. -->
<div id="hud" class="hud-row" hidden>
  <div class="hud-stat">
    <div class="hud-label">Score</div>
    <div id="hud-score" class="hud-value">0</div>
  </div>
</div>
```

Menu labels use title case (`Play`, `How to Play`, `Title Menu`).  
Hints: `Up / Down navigate · Enter select`.  
How-to controls live in a `<pre>` inside `.htp-body`.

## Gameplay code style

Reference implementations: `games/snake`, `games/breakout`,
`games/arcade-template` (see *Game layout* above).

| Do | Don't |
|----|--------|
| Put session state on `run` (rules state as `run.board` / `run.field` ...) | Module-level mutable game state |
| Rules emit events; `game.js` turns them into cues and effects | `run.play` / DOM calls inside rules |
| `cue` for game events only; a `CUES` table of sequences | `menu` / `select` in `cue` (shell) |
| `gameOverText` via `statsBlock` + `newBest(run)` | Ad-hoc high-score strings |
| Pointer input through `bindPointer(api, ...)` in `init` | Listeners on the canvas per run, global `mouseWired` flags |
| `createTimers` / `dt` for delays | `setTimeout` / `setInterval` in a run |
| Names like `stepBall` / `drawFood` | Opaque one-letter control flow |

## Design rules

1. **Template first**: shell changes help every game, not one title.
2. **HTML structure, CSS theme, JS rules**: no multi-line chrome HTML in JS.
3. **One boot path**: `main.js` only calls `boot(game)` (or `bootScene`) and `exposeHooks`.
4. **Readable over clever**: score and death should be obvious in `game.js`.
5. **Lazy scene init**: 3D setup belongs in `create()`, not import time.
6. **Theme = variables only**: avoid restyling shell layout in `theme.css`.
