# elements

Machine elements worked out by formula and, where they are made or bought as a piece, as `bro.cad` solids. Lengths are mm, forces N, torques N mm, stresses N/mm2, angles degrees. Each answer has its numbers, `ok`, `faults` (sentences that say what to change) and `text`. What has a `solid` goes into lib/mechanism's `part` and lib/assembly's as it is; the solid is made when it is first asked for.

```js
import * as E from '/lib/elements/index.js';

const g = E.gearsFor(20, 60, { torque: 40000, rpm: 1000 });          // the least module that holds
const b = E.bearingFor({ bore: 20, radial: 1350, rpm: 1000, hours: 10000 });
const s = E.compression({ low: [20, 40], high: [60, 30], cycles: 1e6, inside: 8 });
console.log(g.text, b.text, s.text);
```

| | |
|---|---|
| `compression`, `extension`, `torsion` | the lightest spring through two points of force and length (N mm and degrees for `torsion`), in the room there is and for the cycles wanted; or, with `wire`, `diameter` and `coils`, whether that one does |
| `gearStrength`, `gearsFor`, `lewis` | spur and helical teeth: Lewis's bending with the drawn tooth's own shape, Hertz's pressure, over their life; `GEARS` are the materials |
| `helical`, `helicalPair` | true involute across the shaft, single or `double`; the second gear has the other hand |
| `bevel`, `bevelPair` | straight teeth after Tredgold, with where the second gear goes (`place`), forces and strength |
| `toothedBelt`, `pulley` | GT2 and HTD: teeth on the belt, true centre distance, width, tension, load on the shafts |
| `veeBelt` | how many belts, tight and slack side, tension, by friction round the smaller wheel |
| `chain`, `sprocket` | ISO 606: links, centre distance, life by plates and rollers, jerk, sag |
| `bearingFor` | the lightest ball bearing for a bore, a load, a speed and hours |
| `shaft`, `section` | bearings' loads, bending and lean, twist, fatigue at each shoulder and keyway, the speed it whirls at |
| `lipSeal`, `oring` | the seal and the groove or housing it needs |
| `limits`, `fit`, `pressFit`, `USES` | ISO 286 to 500 mm, what two classes do together, what a press fit carries |
| `stack` | what several tolerances come to: at worst, by chance, the share outside, and which one costs most |

Spur gears, racks and rings (`gear`, `rack`, `ringGear`, `gearPair`) are lib/mechanism's and come along.

## What the numbers are

- **Springs**: wire of EN 10270-1 SH or stainless 1.4310. Life is by Zimmerli's data and Goodman's line. An extension spring's hooks are looked at too, which give first.
- **Teeth**: the force is taken at the tip of one tooth, which is on the safe side, with the root's corner and the speed counted. It is no ISO 6336 calculation. Values for plastics are rough.
- **Belts**: what a belt bears is a rough mean of makers' lists; theirs decide where it is near.
- **Shafts**: bending turns with the shaft and the torque stays. Goodman on von Mises stress, with Peterson's factors and Neuber's for the steel. The bearings are taken as stiff.
- **By chance**: `law: 'normal'` takes a tolerance as three spreads to either side, `cp` more or fewer; `'even'` as any size alike. With `of`, a function of the sizes, 40000 parts are drawn by lot, the same ones each time.

Tests are in `tests/`: `bash scripts/validate.sh --tests lib/elements`.
