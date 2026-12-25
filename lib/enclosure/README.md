# enclosure

A printed case for given things: boards with their ports, batteries, displays. It is laid out round them, checked, and
written as plates for the printer. Lengths are mm; solids are `bro.cad`'s.

```js
import { enclosure } from '/lib/enclosure/index.js';

const e = enclosure('Raspberry Pi 4', { name: 'Pi 4 case', lid: 'screws', vents: true, text: 'PI 4' });
e.problems;                 // [] or sentences: "The plug for 'usb' of 'Pico' does not reach: ..."
e.describe();               // size, openings, what to buy, steps to put it together, what was checked
e.printing();               // "base: 3 h 10 min, 38.4 g of PETG" and the lid
e.write('out/pi');          // plates as .3mf, .step, the parts drawn apart as .svg, the report as .txt
for (const p of e.apart()) bro.cad.show(scene, p.solid, { color: p.color });
```

## Things

A name out of `BOARDS` (Raspberry Pi 4 and 5, Pico, Arduino Uno, ESP32 dev kit with 30 pins), an object, or a list of these.
**The boards' sizes are from memory**, and the report says so: measure the board before printing.

| | |
|---|---|
| `board`, or `size: [w, d, h]`, or `solid` | what it is; for a board of your own `size` is with its thickness, and `holes` or `flat: true` make it one |
| `at` `turn` | its left front corner, and 0, 90, 180 or 270; without `at` things stand in a row |
| `holes: { diameter, at, screw }` | from the board's corner |
| `under` `blocks: [[name, x, y, w, d, h]]` | what is below the board and on it |
| `ports: [{ name, side, at, plug, out, deep, z }]` | `side` as the board lies unturned; `plug` out of `PLUGS`, or `size` or `diameter`; `at` along the side, `out` over the edge, `z` its middle above the board. `top` and `bottom` go through lid and floor, `at` then being [x, y]: a display, a button |
| `without: ['card']` | ports to leave closed |
| `hold` | `screws` or `snaps` (split pegs) in its holes, `fence` (corners on the floor), `none` |
| `lift` `watts` | how high it stands; how warm it gets |

## Options

| | |
|---|---|
| `lid` | `screws` (four, in the corners), `snaps`, `slide` (in from the right) |
| `wall` `floor` `thick` `radius` `gap` `room` `play` | walls 2 (2.4 for a slide), floor 2, lid 2, corners 4, 1 round the boards, 1 above, 0.4 round plugs |
| `vents` | true (in the lid, over what is warmest), or `{ side, at, size, width, rib }` or a list |
| `text` | words, or `{ text, side, at, size, turn, raised, depth }` or a list. Capitals of one stroke's width. Words that stand out of the side on the bed (`raised` on the floor, or on a lid that does not slide) are named as a fault |
| `screw` `plastic` `printer` `quality` | the lid's screw, with a `head` that is `pan` (on the lid) or `flat` (let into a lid of 2.6); the rest as in lib/print3d. The plastic says how long a snap must be |

## How it is laid out

A connector that sticks out over its board's edge stays clear of the wall, since the board goes straight down past it. Where the wall then
keeps the plug's grip too far from the mouth, the opening is made as wide as the grip. An opening wider than a bridge (20 mm) has a roof with slopes at its
ends, and the lid's snaps and rails slope by 45 degrees, so that both pieces print without supports: the base as it stands, the lid on its face.

## What is checked

Shared room between all solids; each plug, as a box, pushed in with the others in use; every part's way straight down, as one solid; the lid's way at six
places; both pieces by `print3d.examine`; words, vents and openings against each other. The snaps' and pegs' arms are as long as the
plastic's strain asks for. Not looked at: cables, what hangs under a board of your own beyond `under`, whether it keeps water out, and how much a print shrinks.

`boards` has the table, `layout` where all goes, `case` the solids, `letters` the alphabet, `checks` the checks. Examples are in `examples/cases.js`.
Tests: `bash scripts/validate.sh --tests lib/enclosure`.
