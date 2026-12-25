# print3d

A `bro.cad` part on a 3D printer: what is hard to print about it, which way up it goes, and the G-code with its time, its
plastic and its beads to look at. Lengths are mm, times seconds.

```js
import { examine, orient, print } from '/lib/print3d/index.js';

examine(part).problems;             // "'slab:bottom' hangs over by 90° at 12, 0, 20, 15 mm out", walls under two beads, a small foot
const [best] = orient(part);        // { down, hanging, support, contact, height, seconds, solid }, the best way up first
const p = print(part, { down: 'best', plastic: 'PETG', printer: 'plain 220', quality: 'normal', infill: 0.2 });

p.describe();                       // "2 h 5 min, 31.2 g of PETG (10.21 m), 140 layers of 0.2 mm"
p.seconds; p.grams; p.metres; p.cost;
p.write('part.gcode');              // or .stl, .3mf: the part as it stands on the bed
scene.createMesh(p.mesh(60));       // the beads up to a layer, coloured by what they are for
```

| | |
|---|---|
| `printer`, `plastic`, `quality` | a name in `PRINTERS`, `PLASTICS`, `QUALITIES`, or an object with numbers of your own |
| `down` | `'best'`, a direction, or a pick of a flat face; left out, the part is printed as it stands |
| `strong` | a direction that the part is pulled in: layers come apart more easily than beads do |
| `clean` | faces that supports are to keep off |
| `supports` | true or false; left out, they are laid when something hangs over that no bridge spans |
| `brim` | how many mm the first layer goes on round the part, or false; left out, 5 when it is tall or stands on little |
| `bridge` | the widest gap that is laid across in the air, held at both ends: 20. From 10 mm on `examine(part).notes` says so. The top of a lying round hole of up to 16 mm is no overhang |
| anything else | an option of `bro.cad.slice` (`docs/cad-api.js` in bro): `layer`, `width`, `walls`, `top`, `infill`, `pattern`, ... |

**Which way up.** Each flat side is tried on the bed, and the six ways along the axes. The part is looked at in columns for what hangs
over and how much room is under it; supports, cleaning, layers and a foot too small for the height are each worth so many seconds, and the least
wins. For the first few, `CadSolid.overhangs` then takes off what a bridge spans. A part without a flat side is tried along the axes alone.

**The time** counts speeding up, slowing down and the speed kept through corners (`acceleration` and `corner` of the printer), over the same
moves as are in the G-code. Heating, homing and what a printer's own firmware smooths are left out.

**The G-code** is for a plain printer with one nozzle (Marlin, Klipper, RepRap). A printer that wants a start of its own takes the .3mf in the maker's program.
Supports are upright lines, one layer clear of what they hold. What reaches through the air from one
side to another is a bridge: its beads go across, slower (`bridgeSpeed`) and with all of the fan, if the plastic is cooled at all. The walls
round it are printed as walls are.

`setup` has the printers and plastics, `orient` the ways up, `beads` the time and the picture. Tests: `bash scripts/validate.sh --tests lib/print3d`.
