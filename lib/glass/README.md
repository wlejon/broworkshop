# glass

Leaded windows, from a drawing to the colours they throw on a floor. One draws shapes over one another; what is made of it is a
window that a glazier could make: pieces that can be cut, leads where they must be, glass that is uneven, paint fired on. Then a
stone room to look at it in, with the sun going round outside.

```js
import { cartoon, circle, curve } from '/lib/glass/cartoon.js';
import { bake } from '/lib/glass/bake.js';
import { bench, daylight, room } from '/lib/glass/room.js';

const c = cartoon({ wide: 60, high: 200, arch: 'pointed', ground: 'night' });       // cm, y down
c.shape(circle(30, 60, 16), 'moon');
c.shape(curve([[0, 130, 1], [30, 118], [60, 134, 1], [60, 200, 1], [0, 200, 1]], true), 'deep green');
c.leaded().added;                                     // the leads it needed besides: round the moon, across what is too long
const pane = bake(c, { paint(g) { g.fillRect(28, 150, 0.4, 30); } });
const r = room([pane, pane], { things: bench(0, 4) });       // two lights side by side; metres from here on
const { pixels, width, height } = r.see({ eye: [1, 1.6, 8], at: [0, 1.8, 0], open: 2, ...daylight({ altitude: 30, turn: 15 }) });
```

| File | What |
|------|------|
| `cartoon.js` | the drawing: `cartoon()` with `shape`, `cut`, `within`; `curve`, `band`, `circle` to draw with; `leaded()` finds pieces, leads and joints, adds the leads without which a piece could not be cut or carried, and says in `faults` what is still wrong |
| `pieces.js` | a piece measured: its length, its narrowest, its worst hollow; and where to cut it |
| `sheets.js` | `SHEETS`, some forty glasses by name; one of your own is `{ t: [r, g, b], to, streak, ream, haze, seed }` |
| `bake.js`, `bake.bk` | `bake()`: streaks, waves, bubbles, iron paint, silver stain, lead and solder, as textures |
| `room.js`, `room.bk` | `room()`: the window in its wall, sun and sky through it on stone, limewash and oak, twice given back, and in the dust; `daylight()`; `bench()` |

## A hand's rules

`leaded({ most, length, thin, hollow })`: no piece over 600 cm² or 42 cm long, none under 0.9 cm wide, no hole in a piece and no hollow deeper
than 0.4 of its mouth, for there glass breaks. `mend: false` only says so. It cuts from the bottom of a hollow the shortest way
over, and what is too large across its waist, so that the smaller part is a tenth of it or more.

## What the light does

- The sun is half a degree wide, so on a floor 5 m away a lead of 1 cm is blurred away, and near the sill it is sharp.
- Uneven faces gather its light into faint veins. This is reckoned from their curvature, not by following rays.
- `haze` is the share of light that a glass scatters: it glows from every side, and throws less of its colour.
- The sky through the glass is gathered as from a lamp of 24 patches a light. The stone's own light goes between 1,176 patches, three times over.
- Not in it: boxes hold off the sun and some of the light about them, but give none back; the room is a box; `outside` is a sky, a line of
  trees and a field, and nothing else can be put there.

`turn` is to the right as one looks at the window. In a window that looks south that is the west, and the sun goes from left to right.

A light of 60 by 230 cm takes 1 to 3 s to lead and bake. A picture of 1920 by 1080 with 4 samples takes about a second on an M2 Pro.
