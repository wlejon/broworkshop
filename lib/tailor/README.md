# tailor

Clothes and other sewn things to a person's measure: a pattern is drafted from the body's measures, checked, laid on its cloth, printed on paper,
explained step by step, and hung on a dummy. Lengths are cm.

```js
import { grade, tailor } from '/lib/tailor/index.js';

const s = tailor('skirt', { kind: 'woman', height: 170, waist: 74, hip: 98 }, 'knee length, with pockets, in linen');
s.problems;                 // [] or sentences: "The head (56 cm) does not go through the neckline ..."
s.describe();               // measures, what to buy, pieces, seams with both lengths, steps, what was found
const t = s.change('5 cm longer, looser');      // a new one; s stays as it is
const u = s.change({ flare: 10, hem: 3 });      // the same by numbers
s.write('out/skirt');       // text, booklet, pattern on A4 and A0, DXF, the pieces on the cloth, pictures
s.picture();                // front, side and back as { width, height, data }; { strain: true } shows where it pulls
s.show(scene);              // the same in a bro scene
grade(s, [36, 38, 40, 42]).svg;                 // sizes inside each other
```

## Bodies

`kind` is `woman`, `man` or `child`. A child needs its `height` (from 50 cm), a grown body its `chest`, `waist` or `hip`. All others (`MEASURES` says how each
is taken) are worked out by proportion when they are not given; `body.from` and `describe()` mark which. A measure that is more than 22 % off what goes with the
others is named as a likely slip. `sized('woman', 40)`, `sized('man', 52)` and `sized('child', 116)` are common sizes.

## Patterns

| | options, with what they are when nothing is said |
|---|---|
| `skirt` | `shape` `a-line`, `straight`, `circle`, `half circle`, `gathered`; `length` to the knee, `flare`, `fullness` 2, `zip`, `pockets` |
| `T-shirt` | `length`, `sleeves` `short`, `neckline` `round`, `v`, `boat`, `depth` (deeper), `band` |
| `shirt` | `length`, `sleeves` `long` (with cuffs), `collar` `pointed`, `round`, `pockets` |
| `dress` | `length` from the waist, `skirt` `a-line`, `gathered`, `sleeves` `none`, `neckline`, `zip` as long as it takes, `dart` `side`, `shoulder`, `armhole`, `waist` (with a gathered skirt), `hem` (let out as width): 'darts at the shoulder' |
| `jacket` | `length`, `sleeves` `long`, `collar` `stand`, `none`, `pockets`; with facings and a lining from the same draft, a pleat at its back |
| `trousers` | `length`, `leg` `straight`, `narrow`, `wide`, `waist` `band` (with a zip), `elastic` (for children), `fly`, `pockets` `side` (slanted, in front), `patch` (behind), `true` for both |
| `apron` `baby hat` | `bib`, `pockets`; `cuff` |
| `tote bag` `cushion` `curtain` | for no body: `width`, `height`, `depth`, `handle`; `width`, `height`, `snug`; `width` of the rail, `length`, `fullness`, `panels` |
| for all | `fit` `close`, `easy`, `loose`; `fabric` (a name of `FABRICS`, or `{ name, width, repeat, ... }`); `allow` 1; `fold` `folded`, `flat`, `best`; `practice` (1 to 1.7, for the time); `hem`; `name` |

Words that are not understood are an error that says what can be said.

`alter: (pattern) => { ... }` changes a pattern before it is checked. A pattern has pieces with named edges:

| | |
|---|---|
| `p.piece(name, { cuts, grain }).from(x, y).to(edge, point or line, { hem, allow, fold }).close()` | y goes up, along the grain; a fold lies on x = 0 |
| `piece.take(edge, { at, width, depth, kind })` | a dart, or a pleat |
| `piece.facing(name, edges, width)` | a strip to line them |
| `moveDart(piece, { from, at, width, apex, to, place })` in `darts.js` | a dart closed on one edge and opened on another, the paper turned about the point it aims at |
| `p.seam(name, 'front.side', '-back.side', { ease, gather, stretch, mirror, notches })` | walked against each other, notches at the same places; `-` goes along an edge backwards |
| `p.girth(measure, round, { least })` `p.opening(name, round, measure)` | what the room and the openings are looked at by |
| `p.step(id, text, { sews, takes, hems, flat, after, minutes })` | in the order they are done |

## By hand

```js
const { garment, said } = s.pull({ piece: 'front', edge: 'side' }, [1, 0]);     // cm; `s.grips` lists edges, corners, points of darts, a pocket
```

The other side of the seam moves along, facings and linings that were drafted over the piece too, and bands, collars and sleeves get as much longer as what they are sewn to: they are spread
evenly along that edge. Where that cannot be done the seam is named by the checks. Hems, sleeves, flare and necklines change their option; everything else is kept as data
in `plan.moves` and made again on every draft, so that it stays through `change` and `for`. `garment.lost` are the moves a draft has no place for.

## Knitting and quilts

```js
import { jumper, quilt } from '/lib/tailor/index.js';

const j = jumper({ kind: 'woman', chest: 92 }, { yarn: 'dk', gauge: { stitches: 21, rows: 29 } });   // over 10 cm; fit, length, sleeve, rib
j.describe();               // finished size, yarn, every piece in words, making up
j.pieces[1].rows;           // [stitches, stitches missing in the middle] after each row
const q = quilt({ block: 'sawtooth star', size: 30, bed: 'single', sashing: 5, borders: [{ width: 10, colour: 'D' }] });
q.cuts; q.cloth;            // patches with their seams, cm to buy; q.svg(), q.svg({ block: true }), q.steps, q.describe()
```

A jumper is raglan, in four pieces from the hem up. Its rows are counted one by one, and its words come from the same numbers: pieces that are sewn together have as many rows. The yarn needed is
an estimate. Without a `gauge` it takes the one the yarn usually has, and says so. A quilt has blocks of squares, triangles and strips (`QUILTS`, with `log cabin`), or `across` and `down` instead
of a bed; colours `A` to `D` are `{ name, hex }`. Triangles are cut as squares two and two, and trimmed. Neither is hung on the dummy.

## What is checked, and what is not

- Both edges of every seam, within its ease; a sleeve's cap against its armhole; right angles at folds, and hems that run on across seams.
- Room at chest, waist, hip, thigh, knee, arm, wrist and neck, less for a cloth that gives; head, hips and heels through their openings.
- The grain; each piece against the width of the washed cloth; the order: a seam before its darts, a hem before the seam across it, what must lie flat after it was closed to a tube.
- Not looked at: posture, uneven shoulders or hips, and how a cloth behaves under the needle. **The proportions, the room to move and the cloths' numbers are from
  memory**: sew a trial in cheap cloth before cutting a dear one.

A hem's corner is cut as the seam beside it mirrored on the fold line, so that it lies flat turned up. The cloth is laid by trying three orders of the pieces, each put as low as it goes; a
person who moves pieces by hand may save some. Pieces are taken as full between their left and right edge on every centimetre. What is said to buy counts in shrinking and 5 cm for a
crooked cut.

## In the round

`hang()` makes the flat pieces into triangles, puts them about a dummy of the body's measures (no head, hands or feet; a plain head for hats), draws the seams together and lets it
hang: small steps of position based dynamics on the CPU. It is its own, since a sheet of `bro.dynamics` takes its shape at rest from where its points are
put, and has nothing that draws two edges together. `report` says where the cloth is stretched (more than 3 %, for a knit by what it gives), where it lies in folds, and how even the hem is.

`drape.recut(pattern)` cuts what hangs otherwise where it hangs, and lets it settle: false when it is another garment or body. `solid(drape)` gives both halves as plain arrays, with
places on the cloth for a print, colours for strain, and the lines of seams, for a worker to send.

- One half is worked out and mirrored: laps, a zip and anything uneven are not in the picture.
- Cloth does not meet other cloth: layers keep apart by their distance from the dummy, and gathers may go through each other. Facings, pockets (drawn as lines), ties and straps are left out;
  an apron and a bag are held where those would hold them.
- It shows a fit, not a cloth's character: stiffness is one number for a cloth, taken as the length it stands out over an edge. Folds finer than the points (2 to 3 cm) are not there; cloth pressed together gives way instead.
- Only the points of the cloth keep out of the dummy. In pictures the dummy is therefore drawn 1.2 cm further off, in a scene 0.8 cm slimmer, or it would come through between them.
- The room of a shirt or jacket at the hip gathers in front: it stands off there by some 5 cm, and its hem is up to 4 cm higher than at the back.
- The dummy has arms only for sleeves. A circle skirt and a gathered one begin in even folds, as many all round as were chosen, not found.

`measures` has bodies, room and cloths; `curve` lines; `piece` pieces and patterns; `skirts`, `tops`, `darts`, `jacket`, `trousers`, `things` the drafts; `knit`; `quilt`; `blocks` options and words; `hand` moves; `checks`; `lay`; `paper`; `guide` steps and the
booklet; `figure`, `drape`, `picture`. Examples are in `examples/clothes.js`. Tests: `bash scripts/validate.sh --tests lib/tailor`.
