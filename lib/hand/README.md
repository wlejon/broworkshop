# hand

Somebody's handwriting. Not a typeface: text becomes the way of a pen in time, and what is seen on the paper is what a hand made of
it at that speed, with that pen, that much ink on it. Then a table to see it on while it is written.

```js
import { hand } from '/lib/hand/hand.js';
import { PENS, sheet } from '/lib/hand/sheet.js';
import { desk, LIGHTS } from '/lib/hand/desk.js';
import { scratch } from '/lib/hand/scratch.js';

const her = hand({ size: 2.4, slant: 26, sure: 0.8, seed: 3 });
const w = her.write('Dear Tom,\n\tThe boat came on ~~Monday~~ Tuesday.', { wide: 110, at: [18, 30], haste: [0.9, 1.4], dip: 170 });
const s = sheet({ wide: 148, high: 210, per: 12 });                       // mm, cells to a mm
s.lay(w, PENS.dip);  s.flat();                                            // the page as a scanner sees it, RGBA, s.W by s.H

const d = desk([{ sheet: s, at: [0, 0], turn: 5 }], { table: 'oak', pot: [104, 62] }), t = 12;
d.see({ eye: [20, -190, 160], look: [0, 40, 0], pen: d.held(w, t, 0), now: t, ...LIGHTS.lamp }, { width: 1280, height: 720 });
scratch(w, { from: 0, to: 12 });                                          // the nib on the paper, at 48000
```

To see it being written, lay it a frame's time at once: `d.wrote(0, s.lay(w, PENS.dip, { from: t - 1 / 24, to: t }))`.

| File | What |
|------|------|
| `letters.js` | the way of the pen through each letter: `JOINED`, `PRINT`, and `SIGNS` for both. `hand({ letters: { g: ... } })` puts one's own in their place |
| `hand.js` | `hand()`: `write(text, how)` and `draw(strokes, how)` give `x`, `y` (mm), `press`, every `step` seconds, and `words` with when and where each was written; `through()`, a smooth way through points |
| `sheet.js` | `sheet()`: paper with a grain, `lay()` puts down what a pen leaves; `PENS`: dip, fountain, broad, ball, pencil, crayon |
| `desk.js`, `desk.bk` | `desk()`: sheets on a table by lamp or window, the pen in its place with its shade, a pot, ink that shines until it is dry; `held()`, `spot()`, `LIGHTS` |
| `scratch.js` | `scratch()`: what the pen sounds like as it goes |
| `board.js` | `board()`: slate that takes chalk and is rubbed out; `chalk()`, a stick that wears and breaks; the shadow of a hand that writes (`reaching()`), rubs (`rubbing()`) or points (`pointing()`) |

## A blackboard

```js
import { hand } from '/lib/hand/hand.js';
import { board, chalk, reaching } from '/lib/hand/board.js';
import { chalking, rubbed } from '/lib/foley/chalk.js';

const his = hand({ style: 'print', size: 34, slant: 9, pace: 11, seed: 4 }), fist = hand({ style: 'print', size: 60, pace: 14 });
const b = board({ wide: 1600, high: 900 }), c = chalk({ seed: 2 });       // mm
const w = his.write('each bridge once', { wide: 1200, at: [90, 128] }), r = fist.draw([[[100, 90], [600, 110], [100, 130]]], { haste: 2 });
b.lay(w, c);  b.wipe(r, { clock: w.seconds, leaves: 0.05 });               // or { from, to } a frame's time at once
b.see({ at: [800, 462], wide: 1790, shadows: reaching(500, 300) }, { width: 1920, height: 1080 });   // RGBA
chalking(w);  rubbed(r);                                                   // the same two, heard
```

- Chalk stays on what stands out of the slate, and gets into the pits only by pressing or by going over it. The stick wears, so that a line gets
  broader until the hand turns it, and is thinner down the way the stick leans. `snap()` gives it a new, thin edge. `hop` is chalk pushed so that it jumps: a dotted line.
- `wipe()` leaves `leaves` of what was there, each time it comes over a place, whatever its speed. What the hand took it carries some 10 cm on and
  puts down as grey streaks. `clock` must go on from one thing to the next: by it a second going-over is told from the first.
- Things rubbed out and drawn again a little beside themselves tell more of a thought than anything that is drawn once. So does what is not quite rubbed out.
- Nobody stands before the board, only their shadow. It is seen as a hand while it is near the slate; `off` mm away it is soft and stands lower and to the right.

## How it comes about

- The letters are aimed at, not drawn. A hand is slower where the way bends (as the cube root of the bend's radius) and nearly stops at a
  corner, and it follows what is wanted with a delay of its own, `settle`, about a fiftieth of a second. At ease that hardly shows. In haste
  the same delay flattens arches, closes loops, rounds corners, throws the bar of a t to the right, and drags a hair from word to word.
  So `haste` needs no second set of letters, and nothing of what it does is written anywhere.
- Letters are joined where the last one ends: low after most, high after b, o, v, w. Round letters are come to over the top. Dots and bars
  wait until the word is done, and two t's get one bar.
- `sure` is how well the hand does what it wants: near 1 a practised one, 0.1 a child of six. With `style: 'print'`, a large `size`, a slow
  `pace` and much pressing (`firm`, `light`) that is a child's writing, and `draw()` its drawing.
- Ink runs as long as the nib is there: slow is dark and broad, a stop a small blot, quick is thin. With `dip` the pen goes to the pot every
  so many millimetres; until then it writes paler, and is dark again in the middle of a sentence.

## Worth knowing

- What a letter says is told by its first stroke's direction as much as by its shape. A c that is come to from below is an e.
- One hand on one page, all in one colour, reads as a font however uneven it is. What tells is what happens in time: the pale words before
  a dip, a word struck out, a postscript in a hurry.
- Wet ink is only seen to shine from where it mirrors the light: put the eye across from the lamp, as low as the lamp is.
- A title is written at a hand's own `size`, slowly, and its `x` and `y` made larger. Asked for letters an inch high the hand rounds them all away.
- Over 2.5 `haste` nobody can read it, as in life.
