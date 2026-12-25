# Strength

Whether a part holds, by `lib/strength`. Run it with `bro apps/strength`.

**A part** comes from *+ New part* (a shelf, bracket, beam, plate, leg, lever or shaft by its measures, material and load; shelves and beams rest on their ends), from a STEP or STL
file, or from a house saved by `apps/house` (one of its walls, as if its thickest layer were cast in plain concrete); files are opened
from the menu under the part's name or dropped on it. A file with several parts has a list of them at the top. An STL file does not say
its unit; mm is taken, unless one writes `the file is in inches`.

**Supports and loads.** Click a face, with Shift several, to fix it, let it rest or load it. Blue faces are held, violet ones loaded; the
column at the right lists them, with each load as a field. Dragging turns the part, the right button moves it, the wheel goes nearer.

**The result** is at the top right: how many times its load it bears, and what would make it hold. Each row beneath leads to its picture:
the weakest spot (*Stress*), how far it bends (*Movement*; for wood and boards also after years under the load), *Buckling*, *Vibration* (slowed down), and how accurate that is; pointing at a
row says it in a sentence. The part is drawn bent, and the slider changes how much. A click brings the plain part back.

**Changes.** The part's measures, its material and how many times over it must hold are fields. *Make it hold* tries several ways, each only
as far as it needs, sets them side by side and takes the lightest that holds: a part with measures grows by them, another solid is thickened
where it is weakest, and a stronger material is taken where nothing else does. *Make it lighter* cuts holes and pockets where the material
does little (`lib/strength/advice`), each studied, which may take a minute. A mesh is only studied, not cut or thickened. Undo and Redo go
through every change with what was found of it.

**The box at the top** takes the same as sentences, and shows what can be said: `make it hold 40 kg`, `40 kg down on the top`,
`a leg 1.2 m long, 20 mm across, for 100 kg`, `will it hold 40 kg?`, `will a 2x4 hold 200 lb?`, `make it 5 cm longer`, `twice as thick`.
The reply says what was taken for granted. `how thick should it be?` and `would oak be better?` are answered without changing anything;
`yes` then does what was answered. Inches, feet and pounds are read (`lib/kit/plainly.js`), and wood is solid, in the sizes it is sold in.

**How sure it is.** *Accuracy* goes on with smaller elements until neither safety nor movement changes by more than 3 %, and shows each step;
it stops before a step that would take longer than some twelve seconds. What was put in stays unsure: the material's strength, how the part
is really held, loads that come suddenly.

*Save* keeps the part with its supports and loads (`.strength`), *Export the part* writes .step, .stl, .3mf or .obj, and *Report* a PDF with
all that was found and the bent part from two sides.

An agent drives it through `strength`:

```js
await strength.say('a shelf bracket for 20 kg, 3 mm steel');    // the reply; throws what cannot be
await strength.open('part.step');                                // the names of its parts; choose(i) takes another
await strength.take(solid, { name: 'arm', material: 'S355' });   // of bro.cad, or a machine or an enclosure
strength.faces;                                                  // [{ id, label, kind, center, normal, tags, area }]
await strength.hold(['screw']);                                  // by numbers, labels, bro.cad names or a function
await strength.load(7, { force: [0, 0, -400] });                 // N; or { pressure }, { torque, axis }; gives the study
strength.study.safety;  strength.study.spots[0];                 // see plainStudy in work.js
await strength.settle();                                         // { rows, settled, why }
await strength.frequencies();                                    // Hz
await strength.makeHold('40 kg');  await strength.makeLighter();
strength.state.tries;                                            // the ways that were tried, and what each gave
await strength.view('bent.png', { show: 'stress', from: 'front', by: 50 });
await strength.report('bracket.pdf');  await strength.save('bracket.step');
strength.undo();                                                 // save('x.strength') and open() keep supports and loads too
```

All is worked out in a Worker (`worker.js`, `work.js`), which can be given up. A Worker has no GPU for `bro.kernel`, so the numbers come
from the tetrahedra of `lib/strength`: some 4000 for a stout part, half of what the library takes by itself, more where walls are thin or
holes small. `study.took` says how long it was, in ms. `desk.quick` = `{ elements, tries }` takes fewer elements and cuts: sooner known, less sure.

`bash scripts/validate.sh apps/strength` runs the tests; `BRO_TESTS=1-6` and `BRO_TESTS=7-` run them in two parts.
