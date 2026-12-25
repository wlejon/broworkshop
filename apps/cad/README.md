# CAD

Parts made by hand or as a short program. Run it with `bro apps/cad`.

"New part" begins with a block, a plate, a cylinder or a tube. A click on a face offers a hole, a boss, a pocket, hollowing
out and round edges, a click on an edge a round or a bevel; each is there at once, with its sizes as fields at the right.
All of it is a program, which *Program* shows: what is done by hand is written into it as one step more (`edit.js`), and the
fields are the numbers it declares at its beginning (`const width = 80, depth = 50;`).


The text calls `cad` (the engine's `bro.cad`, `docs/cad-api.js` in bro) and ends with
`return`: a solid, a `cad.part`, an assembly, or `{ name: solid }` for several. It runs as it is typed.
When it fails the last part stays, and the call that failed is marked.

- **Dimensions**: the line with the caret shows its sizes in the view, and so does a line with a
  number that sizes are made from (`const width = 80`); "All sizes" shows the others too. Drag the
  round end of one or its label, and the number in the text follows; Ctrl goes in smaller steps, and a
  double click takes a typed value. The steps are as fine as the view is near. One drag is one undo.
- A size follows a number that is written in the call, in a constant, or in a parameter of a
  `cad.part`, also with one sum or product about it (`width / 2`, `thick * 3`). Sizes made any other
  way are shown grey and stay as they are.
- **Picking**: click a face and the caret goes to the line that made it; the faces of the line
  with the caret are tinted. A face that several calls had a hand in belongs to the first that has it.
- **Measuring**: click a face or an edge, then Shift+click another: the distance between flat
  faces, axes and lines that are parallel, or the angle where they are not. For curved faces without an
  axis it is between the two places that were clicked.
- **The view**: drag turns, Shift or the middle button moves, the wheel zooms at the pointer.
- **Cut open** cuts across an axis, at the slider's place. Files and the drawing have the whole part.
- **Drawing**: the standard views on A3 with the sizes over all, the round holes and where they are. A click brings it near.
  A machine is drawn taken apart, with its list of parts.
- **Export**: STEP, STL, 3MF and PDF, the part for a workshop or a printer, and the drawing.
- **Machines**: a program also has `mechanism` ([lib/mechanism](../../lib/mechanism/README.md)) and may return
  a machine of parts, mates and a drive. "Run" moves it, with the effort the drive needs at each place and its
  peak, and then says which parts run into each other and when. The crank press, the two-speed gearbox and the
  folding bracket are made so.
- **Strength**: a machine with `m.strain = { part, material, fix, loads }`, or a program that returns
  `{ solid, strength: { material, fix, loads } }`, has the part worked out under its load by
  [lib/strength](../../lib/strength/README.md), and shows it bent and coloured by its stress.
- **Sheet**: a program also has `sheetmetal` ([lib/sheetmetal](../../lib/sheetmetal/README.md)) and may return a part folded
  from one sheet. "Fold" goes from the flat sheet to the part, with the table of bends and what is in their way; the drawing is the
  flat pattern with its bend lines, and DXF has them for the cutter. The folded tray is made so.
- **3D print**: the part (of several the one that is picked, or the first) laid bead by bead by
  [lib/print3d](../../lib/print3d/README.md), with its time and plastic and what is hard about it; the slider goes through the layers, and
  G-code writes the file. It is printed as it stands, or as the program says with `{ solid, print: { down: 'best', plastic: 'PETG', ... } }`,
  which the printed hook does. A program has `print3d` too.

| File | What |
|------|------|
| `main.js` | the app |
| `edit.js`, `panel.js` | what is done by hand, as steps of the program; the column at the right |
| `source.js` | the calls in a program's text, and which number a size comes from |
| `trace.js` | runs a program, keeps what each call made, and finds the call that made a face |
| `dims.js` | the sizes of each call, in space |
| `view.js` | the view: turning, picking, dimensions |
| `live.js` | a machine that runs, a part under its load, one that folds, one as it is printed |
| `measure.js`, `sheet.js` | measuring, the drawing |
| `examples.js`, `workshop.js`, `machines.js` | the programs to begin from: parts, one folded and one printed, and machines |

Tests: `bash scripts/validate.sh --tests apps/cad`.
