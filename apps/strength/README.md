# Strength

Whether a part holds, by `lib/strength`: opened or said in words, held and loaded by a click or a sentence. Run it with
`bro apps/strength`.

**A part** is opened from a STEP or STL file (*Open*), from a house saved by `apps/house` (one of its walls, as if its thickest layer
were cast in plain concrete), taken from *Examples*, or said: `a shelf bracket for 20 kg, 3 mm steel`,
`a beam 1 m long, 40 by 60 mm, aluminium, for 3 t`, `a leg 1.2 m long, 20 mm across, for 100 kg`, `a lever ...`, `a plate ...`,
`a shaft 20 mm across for 80 Nm`. The reply says what was taken for granted. A file with several parts has a list of them at the top.
An STL file does not say its unit; mm is taken, unless `the file is in inches`.

**Held and loaded.** Click a face, with Shift several, and hold it, let it rest or load it. Or write `held at the bottom`,
`40 kg down on the top`, `also 200 N to the left on the top` (lib/strength/words.js reads these; faces are taken as a whole). Blue
faces are held, violet ones loaded. Dragging turns the part, the right button moves it, the wheel goes nearer.

**What comes of it.** The part is drawn bent, in the colours of its stress, and beneath stands how many times too far it is
drawn; the slider changes that, *As it is* draws the true bending. A ring marks the weakest place, and at the right a sentence says its
safety, others how far it moves, whether it buckles and what to make thicker. The talk only says whether it holds and the first thing to
change; `strength.describe()` gives all of it. *Movement* colours how far each place goes; *Swinging* shows the natural frequencies, slowed; *Buckling* the
way it gives when it buckles. A click brings the plain part back.

**Changes.** `make it hold 40 kg` tries several ways, each only as far as it needs, sets them side by side and takes the lightest that
holds: a part in words grows by its measures, another solid is thickened where it is weakest, and a stronger material is taken where
nothing else does. `make it lighter` cuts holes and pockets where the material does little (`lib/strength/advice`), each studied.
`make it 5 mm thick`, `with a rib`, `made of aluminium`, `three times over` change one thing. A mesh is only studied, not
cut or thickened. Undo and Redo go through every change with what was found of it.

**How sure it is.** Each study says what larger elements gave. *Refine until it settles* (`how sure is that?`) goes on with
smaller ones until neither safety nor movement changes by more than 3 %, and shows each step; it stops before a step that would take
longer than some twelve seconds, and says that they have not settled. What was put in stays unsure: the
material's strength, how the part is really held, loads that come suddenly.

*Report as PDF* has all of this with the bent part from two sides; *Save part* writes .step, .stl, .3mf or .obj.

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
strength.undo();
```

All is worked out in a Worker (`worker.js`, `work.js`), which can be given up. A Worker has no GPU for `bro.kernel`, so the numbers come
from the tetrahedra of `lib/strength`: some 4000 for a stout part, half of what the library takes by itself, more where walls are thin or
holes small. `study.took` says how long it was, in ms. `desk.quick` = `{ elements, tries }` takes fewer elements and cuts: sooner known, less sure.

`bash scripts/validate.sh apps/strength` runs the tests; `BRO_TESTS=1-6` and `BRO_TESTS=7-` run them in two parts.
