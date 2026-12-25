# assembly: a whole machine, looked at before it is built

Parts of `bro.cad`, bought parts and profiles put together, screwed, moved through all of their range, and an order found
in which hands and tools get to everything. It is [`lib/mechanism`](../mechanism/README.md)'s `Machine` with more to it: all mates,
gears, motions, loads and springs are there. Millimetres, degrees, kilograms.

```js
import { assembly, profile } from '/lib/assembly/index.js';

const a = assembly('box').part('block', block, { material: 'aluminium' }).part('lid', lid, { at: [0, 0, 30] });
a.bolt('lid screws', { size: 'M5', on: ['lid', 'lid:top'], at: [[-20, 0], [20, 0]], into: 'block' });

a.check();                 // { ok, faults: ["'arm' runs into 'post' when 'elbow' is past 78°: ..."], hints, sweep, order }
console.log(a.describe()); // size, weight, joints, screws, what to buy, saw and make, the steps
a.write('out/box');        // report, parts.csv, drawings, a sheet for each step, STEP
```

`examples/machines.js` has a desk lamp with a jointed arm and a small vice.

## Held together

| Call | |
|------|---|
| `part(name, what, { at, rotate, material, bought, fixed })` | a solid, or anything bought or cut as it is; `material` gives the weight and how deep a thread goes |
| `coincident`, `flush(a, b, by)`, `distance`, `concentric`, `hinge`, `slider`, `lock`, ... | flat faces against each other, in one plane, apart; the rest as in `Machine` |
| `slot(a, b)` | a pin (`b`) in a slot, told by its two round ends or by `{ origin, axis, along, length }`; that it stays within is looked at by `sweep` |
| `bolt(name, { size, on, at, through, into })` | screws where the parts stand, so the mates come first |
| `turning`, `travel` with `min`, `max` | a joint with a range, counted from where it stands |
| `shares(a, b)` | pressed, screwed or glued into each other: no clash |

`bolt` makes the holes that are not there yet, takes the shortest screw sold that holds, and adds washers, nuts or inserts as
parts. `into` is `'nut'`, `'lock nut'` or a part, whose thread is as deep as its material wants, or with `insert: true` a brass insert.
`head` is `'cap'`, `'hex'`, `'button'` or `'countersunk'`; `sunk` puts a cap head in a counterbore; `hold: false` lets the parts turn on it.
`bolts` has for each its `length`, `grip`, `engaged`, `torque` in N mm for dry steel, the `clamp` force in N, what limits it, and `faults`: air between the
parts, too little thread, a wall left too thin.

## Asked

- **`sweep()`** takes each joint alone from end to end and all together over a grid. A clash of one joint has the value it begins at, and one
  that takes several joints the values it is worst at. What is shorter than a step (`step`) may be missed. Faces that only touch,
  and round ones of one size within each other, are no clash. A joint that follows another by a gear or a screw is held to its range too.
- **`holding()`**: the torque or force that each joint has to hold against weight, loads and springs, at its worst.
- **`order()`** takes the machine apart. A part goes in along a straight way past what is there; a screw where a hex key, a driver, a
  spanner or a socket has room to turn, brought from a side where something stands before it; a nut where its screw can be held as well. What only comes out together with others is made
  beforehand, and is a step of its own. Hints say where fingers do not reach. Parts that go in round a corner, bend or snap are
  told as faults; `ways: { part: [x, y, z] }` gives a way out that is known. Whether a part stays up on its own until it is held is not looked at.
- **`bill()`**: `rows` numbered and grouped as made, sawn and bought, with weights, `bars` with what is cut from each, `text()`, `csv()`.

## Drawn

`drawing()` is the machine from the front, the right and on the slant, numbered, with the bill as a table; `exploded()` has each part along its
way out; `sheets()` one for each step. `balloons(drawing, view, [{ number, at }])` and `table(drawing, rows)` work on any `bro.cad.drawing`.

## Bought

`screw(size, length, { head })`, `nut`, `lockNut`, `washer`, `insert`, `rod`, `pin`, `ring`, `bush`, `spacer`, `knob`, `bearing`, and `profile(kind, size, length)`: square,
rectangular and round tube, round and square bar, flat, angle, channel (`STOCK` has the usual sizes) and slotted `frame` of 20, 30 and 40 mm. Slotted frames have
the common proportions; a maker's own differ by some tenths. `cutting(pieces)` lays lengths on bars.

`bought`, `profiles` what there is, `bolts` the joints, `range` the sweep, `order` and `tools` the steps, `bill`, `drawings`. Tests: `bash scripts/validate.sh --tests lib/assembly`.
