# sheetmetal

Parts folded from one sheet: a flat outline with flanges, hems and holes, the `bro.cad` solid that comes of it, the flat
pattern to cut, and the table of bends for the press. Lengths are mm, angles degrees.

```js
import { sheet } from '/lib/sheetmetal/index.js';

const p = sheet({ thickness: 1.5, radius: 1.5, material: 'aluminium 5754', name: 'tray' })
    .base(cad.rect(120, 80))                                  // seen from above, on z = 0
    .flange('front', { height: 25 })                          // by the name of the outline's edge
    .flange('front:end', { height: 12, taper: 45, name: 'lip' })
    .flange('back', { width: 30, at: -20, height: 15 })       // part of an edge: with reliefs
    .hem('left', { length: 8 })
    .cut(cad.circle(3), { on: 'front', at: [0, 14] });

p.solid;                  // the folded part, a CadSolid: 'front:top', 'lip:side:end', 'lip:bend:side:outer'
p.check();                // { ok, problems }: too tight or too short to bend, holes by a bend, parts that meet
p.table();                // the bends in an order to make them
p.flat();                 // { outline, size, area, cut, layers }
p.write('tray.dxf');      // or .svg: layers CUT, BEND_UP and BEND_DOWN
p.write('tray.pdf');      // the flat pattern, the table of bends and the folded part on a sheet
p.write('tray.step');
p.mesh(0.5);              // half folded, for scene.createMesh
```

| | |
|---|---|
| `sheet` | `thickness`, `radius` (inner, of every bend that gives none), `material` (a name in `MATERIALS` or `{ density, tensile, tightest }`), `relief`, `corners`, `k`, `table`, `name` |
| `base(outline)` | rings within the outline are holes; edges without a name are `edge 1`, `edge 2`, in order |
| `flange(edge, ...)` | `height` or `leg`, `angle` (90), `down`, `radius`, `inset`, `width` and `at`, `reach`, `taper`, `outline`, `outside`, `relief`, `k`, `name` |
| `hem(edge, ...)` | folded back on itself: `length` over all, `gap` (0.2) |
| `cut(outline, ...)` | a hole `on` a flat part, `at` a place, with a `name` when its edges are to be bent: `flange('window:back', ...)` |

An edge is called by its name in the base (`front`), or with the flange (`lip:end`; a plain flange has `left`, `end` and
`right`, as seen from outside with the base's upper side up) or the cut that it is of.

- **Sizes are over all.** The base's outline is the part's outer size: a flange stands within it, its outer face on the edge,
  and `height` counts from the outer face of what it stands on. `outside` begins the bend at the edge instead.
- **Corners.** Two flanges beside each other leave the corner open. `reach: 'lap'` takes one over it and `'butt'` the other just
  up to it. Lips turned in want `taper: 45`.
- **Reliefs.** A bend that ends within its edge gets a slot at that end, `{ kind: 'rect' | 'round' | 'none', width, depth }`; `depth` is
  behind the bend line. The slot is as wide as the sheet is thick, 1 mm at least, and goes as deep as that.
- **How long a bend is** follows DIN 6935 for a bend in an open die. A shop's own numbers go before it: `k`, a number or a
  function of `{ radius, thickness, angle, material }`, or `table`, rows of `{ radius, angle, thickness, allowance or deduction }`.
  Between two angles of a table it is in proportion.
- **A flange with a shape**: `outline`, seen from outside, x to the right and y up from where the outer faces would meet. Its lowest line is where it
  is bent, and as wide as the bend. Cuts on a flange count the same way.

The table has for each bend `angle`, `way`, `radius`, `length`, `k`, `allowance` (sheet in the bend), `deduction` (what the two outer
heights are longer than the flat), `gauge` (from the bend line to the far edge), and for a die of some eight times the thickness the `force` in kN.
The order is from the outside in; whether the part clears the press on the way is not looked at.

- **Holes over a bend.** A cut may go from a flat part over its bends onto what is beyond them. There it is as it is drawn on
  the flat sheet. `check` asks that it goes past both sides of the bend by twice the thickness. In the folded part its walls
  through the bend are splines where they run askew.
- **Where bends meet.** `corners: 'round' | 'square'`, or `{ kind, width }`, cuts a hole where the lines of two bends meet, as wide as
  twice the outer radius unless said. A side of a flange can be bent as well (`flange('front:left', ...)`), round the corner to
  lie beside the next flange: beside the bend that the flange itself hangs on it is kept free by the width of the relief.

A notch in an edge is drawn in the outline. Bends are straight. Louvres and beads that are pressed rather than bent are not made.

`bend` has the rules, `rings`, `layout` and `difference` the outlines, `folded` the solids and the mesh, `sheets` the drawing. Tests: `bash scripts/validate.sh --tests lib/sheetmetal`.
