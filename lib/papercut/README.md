# papercut

A theatre of cut paper: sheets one behind another, lamps before, between and behind them, puppets on sticks and the hands that move them.

```js
import { cut } from '/lib/papercut/cut.js';
import { theatre } from '/lib/papercut/theatre.js';
import { led, puppet } from '/lib/papercut/puppet.js';

const moon = cut({ box: [-4, -4, 4, 4], through: 0.3, draw(g) { g.fillStyle = '#e8dcc0'; g.disc(0, 0, 3.5); g.out(() => g.disc(1, 1, 0.6)); } });
const t = theatre({ moon, hill, girl, arm });                              // pieces by name

const ida = puppet({ body: { of: 'girl' }, arm: { of: 'arm', on: 'body', at: [0.6, 3.1], z: 0.1 } });
const way = led([[0, { x: -20, arm: 10 }], [6, { x: -2 }], [8, { arm: 60 }]], { hop: 0.35, puppet: ida });
t.see({ sheets: [{ of: 'moon', y: 14, z: -20 }, { of: 'hill', z: -10 }, ...ida.sheets(way(3), { z: -6 })],
        lamps: [{ at: [0, 14, -24], light: [2, 1.6, 1] }] }, { width: 1280, height: 720 });   // { pixels, width, height }
```

Centimetres and seconds; x right, y up, z towards the audience.

| File | What |
|------|------|
| `cut.js` | `cut()`: a sheet drawn with a canvas's tools; what is filled is paper, what is not is a hole. Added to the canvas: `disc`, `shape` (smooth through points, a third number makes a corner), `out` (cut away), `letters`. `strip()`, for sticks and strings |
| `theatre.js`, `theatre.bk` | `theatre()`: `see()` follows the light and gives the picture. The boards run from z `from` to z `to`; `boards: null` for none |
| `puppet.js` | `puppet()`: parts joined to parts; `spot()` is where a place on one has got to, for a lamp it carries. `led()`: where it is to be and when, taken there by a hand |

## How it comes about

- Nothing is shaded by hand. A sheet is bright from its own side by the lamps that reach it, and from behind by what comes through, with
  the shadows of all that stands between. What is lit lights its neighbours, once more round. A lamp's `size` is how soft its shadows are.
- `through` is what makes a paper: 0 is card, which behind a lamp is black, 0.12 writing paper, 0.3 and more glows. Held against the light it
  is cloudy. `tissue` is thin coloured paper glued behind the holes: windows, stars, letters that are lit from behind.
- The cut has a thickness, and shows the paper's `core`. A lamp behind a dark sheet draws a thin bright line round it.
- `light` is a lamp's colour as it falls on paper 10 cm away: at 20 cm it is a quarter of that. A lamp in the plane of a sheet lights
  neither side of it; one lantern among puppets is best made as two lamps, a little before and a little behind them.
- Sheets are planes of one z, in any number and order; what turns, turns in its plane. `flip` turns a piece over, parts and all. A sheet a
  long way in front of another throws its shadow far off: stand a puppet near what it should seem to stand on.
- In `led()` each value goes on from where it was last named, so a key names only what changes. The hand follows late, bobs with each step
  if `hop` is given, leans into its going, and is never quite still; parts with `hangs` swing by their weight.

A picture of 1920 by 1080 with 25 sheets, 7 lamps and 16 samples takes 0.7 s on an M2 Pro, two thirds of it for the lamps. It
grows with samples and sheets alike. Look at 8 samples, keep 24.
