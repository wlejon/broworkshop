# joinery

Furniture from boards: outer sizes become boards with real joints, checked for fit, movement and sagging, with a cut list
laid on stock, a drawing for each board and the steps to build it. Lengths are mm, loads kg; solids are `bro.cad`'s.

```js
import { box, piece, shelf, table, workbench } from '/lib/joinery/index.js';

const p = shelf({ name: 'Bookshelf', width: 800, height: 1800, depth: 280, shelves: 4, wood: 'birch plywood', load: 30 });
p.problems;                 // [] or sentences: "'shelf 1': over 1264 mm with 30 kg to the metre it sinks ..."
p.describe();               // what to buy, the cut list, joints, movement, sagging, steps
p.cutList; p.nest; p.hardware; p.mass; p.sagging;
p.drawing('left side').write('side.pdf');
p.write('out/shelf');       // the report, stock.svg, a drawing for each board, all drawn apart, .step
for (const b of p.apart(0)) bro.cad.show(scene, b.solid, { color: b.color });
```

| | |
|---|---|
| `shelf` | `width` `height` `depth` `shelves` or `heights`, `thickness` 18, `joint` (`dado`, `dowels`, `pocket screws`), `back` 6, `foot` 60, `lip` (a strip under the front edges, laid when a shelf would sink too far) |
| `table` | `length` `width` `height` 740, `top` 25, `leg` 60, `rail` [90, 22], `over` 40. The top is held by buttons |
| `box` | `length` `width` `height` `thickness` 12, `joint` (`dovetail`, `box`), `bottom` 6 and `bottomWood` in a groove, `count` of tails. No lid |
| `workbench` | `length` 1800, `width` 600, `height` 870, `top` 70, `leg` 90, `dogs`; its long rails come off. No vice |
| for all | `name`, `wood` (`WOODS`), `load` (kg to the metre), `change` (of moisture over a year, 4 %), `stock` `kerf` `trim` `spare` |

`stock` is a list of `{ wood, thickness, length, width, count }`. Without it, boards of 2400 × 200 and sheets of 2440 × 1220 are counted; a piece of
solid wood wider than a board is glued up from strips.

## Of your own

`piece(name, (w) => { ... }, { wood })` lays boards where they stand and joins them (`examples/furniture.js` has a stool):

| | |
|---|---|
| `w.board(name, { at, size, grain, wood })` | its lowest corner, [x, y, z], and the axis of its grain |
| `w.dado(a, b, { depth, stop })` | the end of `b`, which stands against `a`, goes into a groove across `a`; at the edge it is a rabbet |
| `w.tenon(a, b, { depth, thickness, shoulder, through })` | mortise in `a`, tenon on `b` |
| `w.dowels(a, b, { count, diameter })` `w.pocketScrews(a, b, { count, from })` | |
| `w.dovetail(tails, pins, { count, slope })` `w.boxJoint(a, b, { finger })` | corners; both boards are as long as the outside |
| `w.panel(name, [boards], { depth })` | in grooves, without glue, with room to move |
| `w.glue(a, b)` `w.loose(a, b, words)` | glued on; held so that it can move |
| `w.cut(name, solid, words)` `w.carries(name, { span, depth, thickness, load })` | a cut of your own; a board to look at for sagging |

## What is checked, and what is not

- No two boards share room, and each joint comes apart the way it goes together. Joints are cut to size: what play a saw or a glue needs is the maker's.
- A joint glued across the grain of one board and along that of the other is a fault when they move more than 2 mm apart in a year.
- A shelf is a beam on two ends under an even load, 1.5 times what it sinks on the first day; a 300th of its span is the limit. Shaking, racking and the
  strength of the joints are not worked out: a shelf without a back is told to be fixed to the wall.
- The nesting makes straight cuts from edge to edge and keeps the grain; it is good, not the best there is.
- The woods' numbers are averages from memory.

`wood` has movement and sagging, `work` boards and joints, `makers` the furniture, `nest` cut lists and stock. Tests: `bash scripts/validate.sh --tests lib/joinery`.
