# mechanism

Machines of `bro.cad` solids: parts held by mates, driven and followed, with their forces, standard parts
and drawings to put them together by. Lengths are mm, angles degrees, times seconds, forces N, torques N mm, masses kg.

```js
import { machine } from '/lib/mechanism/index.js';

const m = machine('press');
m.part('frame', frame)                                   // the first part stands still
    .part('crank', crank, { at: [0, 0, 100] })           // about where it goes
    .part('rod', rod, { at: [20, 0, 100] })
    .part('ram', ram, { at: [20, 0, 20] });
m.hinge(['frame', 'bearing:side'], ['crank', 'journal:side'])
    .hinge(['crank', 'pin:side'], ['rod', 'big:side'])
    .hinge(['rod', 'small:side'], ['ram', 'eye:side'])
    .slider(['frame', 'z'], ['ram', 'z']);
m.turning('angle', 'crank', 'journal:side').travel('stroke', 'ram', 'z');
m.drive('angle', 360);                                   // one turn a second, or a function of the time

const run = m.motion({ to: 1, steps: 72 });
run.curve('stroke');          // [{ t, value, speed, acceleration }]
run.effort('angle');          // the torque: { effort, peak: { effort, t, value }, mean, rms, power }
run.clashes();                // [{ a, b, from, to, worst: { t, volume, at } }]
run.clearance('ram', 'frame');// { distance, t, a, b }
bro.cad.write('press.step', m);
```

## Mates

A side of a mate is `[part, pick]`. A pick is a face as `CadSolid.face` takes it, `{ edge: pick }`, `'x'`, `'y'` or `'z'` for an
axis of the part through its origin, a place `[x, y, z]`, `{ origin, axis }` or `{ origin, normal }`, in the part's own coordinates.

| mate | holds |
|---|---|
| `coincident(a, b, { flip })` | two flat faces against each other; with `flip`, looking the same way |
| `distance(a, b, d)` | the same, `d` apart along the way the first looks |
| `concentric(a, b)` | two axes in one line |
| `hinge(a, b, { d })` | the same, and not along it: as they are put, or `d` from origin to origin |
| `slider(a, b)` | goes along a direction, does not turn |
| `ball` `onPlane` `onAxis` | a place on a place, on a flat face, on an axis |
| `parallel` `perpendicular` `angle(a, b, degrees)` | directions |
| `tangent(a, b, { inside })` | a round face on a flat one, or two round ones |
| `link(a, b, d)` | two places as far apart as they are put, or `d` |
| `lock(a, b)` | as they are put; parts by name |

`assemble()` finds the places nearest to where the parts were put at which all mates hold, to rounding, and names those that do not.
Mates may say a thing twice. `freedom` is `{ freedom, free, twice }`; `mobility` counts without the drives.

`turning(name, part, axis)` and `travel(name, part, direction)` name coordinates, counted from where the parts start and on past a full turn,
seen from the first fixed part or from `{ from }`. Coordinates are tied by `gear(by, out, [z1, z2], { inside })`, `belt(by, out, [d1, d2], { crossed })`,
`rack(by, out, radius)`, `screw(by, out, lead, { left, nut })`, `cam(by, out, law)` and `couple(out, by, f)`, and driven by `drive(name, law)`.
A planet's gears are tied by coordinates that are seen from its carrier.

## Motion and forces

`motion({ from, to, steps })`, or by `lasts(seconds, steps)`, goes in as small steps as it needs, and ends with `stuck` set to the time where the parts cannot go on.
It throws while something is left free. `path(part, point)` is the way of a place; `placed(i)` are the solids of a frame, `pose(i, part)` a part's `{ p, q }`.

`spring(a, b, { rate, free, damping })` and `load(part, { at, force, torque })`, whose force may be a function of `{ t, value(name), rate(name) }`,
pull at the parts; `gravity` is `[0, 0, -9.81]` m/s2. `effort`, `forces()`, `carried(mate)` and `statics()` answer from the parts' masses and
inertias. There is no friction. Where mates say a thing twice (a shaft in two hinges), who carries what depends on stiffness, which is not known:
the load is shared evenly and `shared` is not 0.

`clashes` and `clearance` are found on the exact solids. A clash's beginning and end are found between the frames; one that is over within a frame may be missed.

`toDynamics(world)` makes bodies and joints in a `bro.dynamics` world.

## Parts

| | |
|---|---|
| `gear(teeth, { module, width, angle, shift, backlash, bore, key, hub, web, plain })` | a spur gear with involute flanks and the root a rack cutter leaves; `plain` is a disc |
| `ringGear` `rack` `gearPair(z1, z2, { module, shift, ring })` | the pair's `center`, `contact`, `phase(way, turned)` to fit the teeth, `forces(torque)` |
| `motionLaw([{ rise, over, law }, { over }])` | what a follower does over a turn; the laws are in `LAWS` |
| `cam(law, { base, roller, offset, clockwise })` | a disc for a roller; `pressure`, `sharpest`, `height` of the roller's centre |
| `spring({ wire, diameter, coils, free, length })` | `rate`, `force(length)`, `stress(length)`, `slender` |
| `bearing(6204, { open })` `bearingLife(6204, { radial, axial, rpm })` | sizes and life by ISO 15 and ISO 281 |
| `screw('M8', 30, { head })` `nut` `washer` `screwLoad` | with preload and tightening torque |
| `shaft(steps)` `key(diameter, length)` `keyFor` `bored` | keys by DIN 6885 |

Each has `solid` and `note` (its name in a parts list), and is a part as it is: `m.part('left', bearing(6204), { at })`.
Gears are straight here; helical and bevel ones, and whether gears, springs, belts, bearings and shafts hold, are in [lib/elements](../elements/README.md). A step of a shaft may have `round`, the radius in the corner to the next. A spring in a machine is drawn at one length; its force comes from `m.spring`.

## Drawings

`explodedView(m)` is a `CadDrawing` of the machine taken apart, numbered, with its parts list. `assemblySteps(m, { steps })` is a sheet for each step;
without `steps`, parts with the same `group` come together. `explode(m, { gap, ways })` says how far each part goes, and `apart(m, shifts, { share })` gives the solids there.

`pose` places, `mates` the equations, `solve` the solver, `machine`, `motion`, `dynamics` the forces, `gears` `cams` `standard` the parts, `sheets` the drawings.

Tests: `bash scripts/validate.sh --tests 'lib/mechanism/tests/test_*.js'`.
