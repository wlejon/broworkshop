# lib/building

Houses and rooms as data: designed from a sentence or wall by wall, drawn to scale, checked, shown in 3D
and handed on as IFC.

```js
import { check, design, Stage, toIFC, writeDrawings } from '/lib/building/index.js';

const { options, text } = design('a house for four on two floors, 120 m2, kitchen to the garden, a study');
console.log(text);                               // the three best plans, what speaks for each and against it
const house = options[0].building;
writeDrawings(house, 'house.pdf');               // plans, elevations, sections, tables
check(house).faults.forEach((f) => console.log(f.says, f.remedy));
require('fs').writeFileSync('house.ifc', toIFC(house));
```

Metres everywhere. A plan's x runs right and y up the sheet; `site.north` is the compass bearing of y and
`site.place` its [longitude, latitude].

## The model

```js
const b = new Building({ name: 'Hut', roof: { kind: 'gable', pitch: 35 } });
b.addStorey({ height: 2.8 });                             // from floor to floor
const [south, east, north, west] = b.box(0, [0, 0], [6, 4]);   // exterior walls by their middle lines
const w = b.wall(0, [4, 0], [4, 4]);                      // a partition
b.room(0, [2, 2], { name: 'Living room', use: 'living' });     // names the room about a point
b.open(w, { kind: 'door', at: 1, hinge: 'a', side: 'left' });
b.open(south, { kind: 'window', at: 2, width: 1.6 });
b.moveWall(w, 0.5);                                       // to its left; rooms, doors and names follow
b.describe();                                             // in words, room by room
```

- Walls are layers from the outside in (`WALLS`, or your own by `new Building({ walls })`). Where they meet they
  are mitred, or the thinner ends at the thicker one's face, so that every joint is filled once.
- `plan(n)` has what follows from a storey's walls: `rooms` (ring, area, perimeter, width, openings),
  `openings`, `stairs`, `outline`, `net` (the walls from joint to joint). `rooms`, `area`, `gross` and `cover`
  (the roof) are of the whole building.
- `stair(n, { at, angle, kind, width })` lays a straight, `l` or `u` stair; its steps come from the storey's height.
- Roofs are `flat`, `shed`, `gable` or `hip`; right-angled outlines of any shape are roofed wing by wing.
- `find`, `set`, `remove`, `clone`; `toJSON` and `Building.from`. Who changes the data by hand calls `touch()`.

## From a brief

`design(brief, { seed, effort, count })` takes a sentence, or an object such as `{ people: 4, floors: 2, area: 120,
rooms: [{ use: 'study', area: 10 }], to: { kitchen: 'garden' }, touch: [['kitchen', 'dining']], garden: 'south' }`.
`area` is what lies within the outer walls on all floors. What was not said is assumed and told in `notes`.

A search cuts rectangles into rooms about a hall and keeps what does best for sizes, proportions, daylight,
ways, pipes and what was asked to touch or stay apart. Doors, windows, a stair and furniture are then set.
Each option has `building`, `points` (less is better), `reasons`, `faults` and `missing` (furniture that found no
place). Houses it lays out are rectangles. What the search leaves short of the rules of `check` is mended first, as far as
it can be.

`await designAsync(brief, { signal })` finds the same plans in several Workers at once, without each option's `plan`.

`furnish(building, { people, wheelchair })` furnishes any building anew. `extend(building, { use: 'garage' })` builds a room onto a house of
one storey, where it shuts no door and takes no room its only window.

## Changing one by hand

```js
const pull = pullWall(house, wallId);               // or pullOpening(house, doorId)
const { building, by, stopped } = pull.to(0.6);     // as far as the rules let it, and what stopped it
refit(building, house);                             // furniture anew in the rooms that changed
mend(building, check(building).faults[0]);          // { building, said, left }, or null
```

A pull goes in steps of 5 cm on copies and stops where a room would get too small or narrow, or a door, window or
stair would be in the way; what was wrong before may stay so. `resize(house, roomId, area)` moves the wall that costs
the other rooms least. `mend` tries a few changes for a fault and gives the one that leaves the fewest; `mendAll(building, options)` goes
through all faults: `{ building, said, left }`.

## The garden

`sayGarden(house, 'a terrace of 20 m2 to the south, a hedge along the street')` puts a garden round it, which then is in its data, on its
sheets and in 3D: see [garden/README.md](garden/README.md).

## Drawings

`drawings(building, { paper: 'A3', scale })` gives a `Sheet` for each floor, the elevations, the sections and the
tables, at the largest usual scale that fits. A sheet has `canvas({ dpi })`, `svg()` and `dxf()`;
`toPDF(sheets, { path })` puts them in one PDF. `writeDrawings(building, 'x.pdf' | '.svg' | '.dxf' | '.png')` writes files.
`planSheet`, `elevationSheet` and `sectionSheet` make one, with `dims`, `furniture`, `names` or `lines` to choose.
DXF is release 12 in millimetres of the building, a layer each for walls, doors, windows, dimensions and so on.
`drawPlan`, `drawElevation` and `drawSection` draw through a `View` on a sheet of your own.

## Checks

`check(building, { wheelchair, rules, climate })` tries room sizes and heights, daylight, door and hall widths, the
stair, the way out, doors that hit each other or furniture, U-values and heating. Each fault has `says` and `remedy`. The limits (`RULES`) are usual European
ones, not the law of one country; put your own in `rules`.

`building.recovery` is the share of the used air's heat that a ventilation unit keeps (0 without one, some 0.8 with it).
`heatDemand(building, { climate, recovery })` follows the monthly method of EN ISO 13790. `CLIMATES` are rounded figures
for a region; `{ months: [{ t, south, side, north }, ...] }` takes those of the place. It compares designs and is no
certificate. `quantities(building)` counts rooms, walls, openings, slabs and materials, as numbers and as tables.
`sunHours(building, '2026-03-21')` says how long the sun shines into each room; neighbours are not in it.
`costOf(building, { prices })` gives a total and its parts in euros. `PRICES` are rounded guesses, without land and
tax: they compare two plans and are no offer.

Nothing here works out whether a structure stands.

## In 3D

```js
const stage = new Stage(canvas.getContext('scene'), house, { when: localTime('2026-06-21', 16, 10) });
scene.setCamera(stage.outside(225, 15));            // from the south-west
stage.cutAt(0); scene.setCamera(stage.above(0));    // opened over the ground floor
stage.showAll();
const walk = stage.walk();                          // in by the front door, through every room, up the stair
scene.setCamera(walk.pose(seconds));
```

The house stands in grass with paving at its doors, shrubs and trees (`garden(building)`; `planting: false` or
`ground: false` leaves them away). `inRoom(name)` stands where most of a room is in view through a 24 mm lens.
Indoors the sky shines in at every window, each room has a lamp lit, and the exposure is the room's: the sun on the
floor may burn, the walls are pale, and the land outside is held back. `setWhen` moves the sun. `picture(camera)` gives
ImageData after some frames (`settle`) in which the light gathers from wall to wall. `solids(building)` are the meshes alone, one for each material and storey; `LOOKS` says what the materials look like.
Rooms have curtains, rugs and pictures, each room in colours of its own; `dressed: false` leaves them away.

`toIFC(building)` is an IFC4 file with walls in layers, openings, doors, windows, slabs, stairs, the roof, rooms with
their areas, and furniture as boxes.

`examples/houses.js` has a cabin, a bungalow in an L and a house from a sentence; `examples/write.js` writes all their files.
