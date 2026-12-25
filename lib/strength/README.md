# strength

Whether a part holds: how far it bends under steady loads, how hard it is strained, how many times over the material stands
that, where it gives first and what to thicken. The part is a `bro.cad` solid (mm, z up) or a closed mesh (metres, y up; `unit`,
`up` and `front` say otherwise). Answers are in mm, N, N/mm2 (MPa) and N mm.

```js
import { strength } from '/lib/strength/index.js';

const r = strength(bracket, 'aluminium, held at the two bolt holes, 500 N down on the shelf');
r.text;                   // what was understood, the safety factor, where it gives first, what to thicken and to how much
r.picture();              // an OffscreenCanvas: the bent part coloured by stress, its loads and supports, and the text
```

The same by picks of faces, as `CadSolid.faces` takes them (a mesh is picked by a face's number, a name, `'>x'` or a function):

```js
const r = strength(bracket, {
    material: 'aluminium 6061-T6',
    fix: 'mount',
    loads: [{ on: 'shelf:top', force: [0, 0, -400] }],
});
r.safety;  r.ok;          // the material's limit over the stress to go by; whether that and buckling reach `target` (2)
r.first;                  // { how: 'yields' | 'breaks' | 'buckles', where, point, stress, sharp }
r.thicken;  r.round;      // [{ wall, thickness, to, near, why }], and the corners that want a larger radius
r.buckling;               // how many times the load until it buckles, Infinity beyond a hundred; worked out when first asked for
r.stress;                 // { max, at, away: { max, at } }: von Mises, and away from what is held
r.displacement;           // { max, at, vector }
r.settled;                // { ok, displacement, stress, safety, why }: what larger elements said
r.at([0, 0, 5]);          // { move, stress: [xx, yy, zz, xy, yz, zx], vonMises, principal }
r.reactions;              // [{ name, force }]
r.describe();             // a few sentences, without buckling
const { positions, normals, colors, indices } = r.mesh();     // bent and coloured, for scene.createMesh
vibration(bracket, 'steel, held at the bolt holes').frequencies;      // Hz
```

| | |
|---|---|
| `fix` | a pick or a list; `{ on, along: 'xy' }` holds only those ways; `{ on, slide: true }` is a flat face on something smooth |
| `loads` | `{ on, force }` spread evenly, with `bearing: true` as a pin pushes in its hole; `{ on, pressure }`; `{ on, torque, axis }`; `{ gravity }` |
| `material` | a name in `MATERIALS` or one it also goes by ("steel" is S235), `{ E, nu, yield, density }`, or `{ from: 'PLA', yield: 30 }` |
| `size` | of an element; some five thousand bricks to a part unless given |
| `check: false` | one run, without `settled` |
| `solver` | `'bricks'` or `'tetrahedra'`; chosen by the part's size unless given |

The head of `words.js` lists the places, directions and units that are read, names given in `bro.cad` among them. Words that are
not understood are an error that lists what the part has; those passed over are in `ignored`. `text` starts with how the words were taken: read it.

## Loads that repeat

```js
const t = r.fatigue({ cycles: 2e6 });                       // from nothing to the whole load and back; from: -1 for to and fro
t.text;  t.factor;  t.life;  t.damage;  t.first.where;      // factor: by how much the load could grow and still be borne so often
r.fatigue({ blocks: [{ to: 1, cycles: 1e4 }, { from: 0.3, to: 0.6, cycles: 1e7 }], finish: 'rolled', survival: 0.999 });
```

It goes by stress, for more than a thousand cycles: Goodman for what the stress swings about, a straight line in logarithms for how often a
swing is borne, Miner for cycles of several kinds. Finish factors are those of steel. At a held rim or a sharp inner corner `notch` (2) times
the straightened stress is taken, which is a guess: give the corner its radius. Threads, welds and rust shorten a life in ways that are not
in it. Plastics have no `endurance` in `MATERIALS`; give one from a data sheet.

## A load that moves

```js
const m = moving(beam, 'steel, held at the left and right ends, 2 kN down on the top', { steps: 13, radius: 15 });
m.text;  m.safety;  m.first.when;               // when: where the load is when it asks the most
m.displacement;  m.reactions;                   // the furthest move, and least and most of what each end bears
m.worst.picture();  m.fatigue({ cycles: 1e6 }); // the Study of the worst position; a cycle is one passage
```

One force goes along the longest way over its faces, or along `path`; other loads stay. It touches a round patch, most in the middle, of
`radius` (at least a little over an element). Each position is a study of its own, slow enough that nothing swings: a wheel at speed asks more.
Between two positions nothing is looked at, so take steps no longer than the patch is wide where the stress under the load itself matters.

## Two parts bolted together

```js
const j = bolted({
    wall: { part: wall, how: 'steel, held at the back' },
    bracket: { part: bracket, how: 'aluminium, 500 N down on the shelf' },
}, { bolts: { size: 'M8', grade: '8.8', preload: 16000 }, friction: 0.12 });
j.text;  j.ok;  j.faults;
j.bolts;                  // [{ size, at, preload, tension, shear, used, under, swing }]
j.contact;                // { force, before, along, holds, slip, most, open, wavers }: how they press, what friction holds, what the load parts
j.parts.bracket.safety;   // a Study of each part, with its picture
j.fatigue({ cycles: 2e6 }).factor;
```

Both parts are taken where they stand, and must lie on each other with flat faces. A bolt goes wherever a hole of one goes on in the other; a hole
narrower than the bolt, or without a far end, is a thread. The bolts are tightened first, then the loads come (`joint.js` says how it is solved).

- Where the parts press they are taken not to slide. `contact.slip` says how many times over friction can hold that for the joint as a whole;
  one corner may still slip before.
- Right beneath a head or nut the stress is left out of a part's `safety`; the mean pressure there is in `under`, and is a fault beyond one
  and a half times the yield stress, a rule of thumb.
- Heads do not tilt and bolts do not bear on their holes. Threads are taken to hold, and bolts to stay as tight as they were made.

## Two solvers

**Bricks** (`grid.js`, `solve.js`, `bricks.js`) are the usual one. A grid is laid with its planes in the part's flat faces that are square to
x, y or z. Each brick has 27 nodes (quadratic), and 64 places in it say how much of it is material. A brick that the surface cuts through
counts only what is inside, so any closed solid can be taken and none fails to mesh. What lies along the axes is exact; round and slanted
faces are as good as the 64 places. Turn a part so that its main faces lie along the axes. Held faces are very stiff springs all over the
face. Conjugate gradients run on the GPU in 32 bits; what is left over is worked out in 64 bits and solved for again, until it is under a
hundred millionth of the loads (`residual`). Stress at a place comes from a curved field fitted to the bricks about it.

**Tetrahedra** (`elements.js`, on `lib/model/fem`) have ten nodes and one factored matrix in 64 bits. They are taken where the given `size` makes
fewer than four thousand of them, without a GPU (as in a Worker), where neither solver nor size is given and bricks come to no answer (thin
sheets), and always for buckling and vibration, there with no more than some twelve thousand
unless the size says so. An element is never larger than the wall it is in, whatever `size` says, so `settled` cannot tell anything of thin walls.
A long part with thin walls and one section all along (a tube) is meshed in its section and stacked in long layers (`prism.js`). The tests hold the two within 2 % of each other.

## What to know

- The answer is for small movements of a material that springs back, one part alone but for `bolted`, and a load that comes slowly; once, but for `fatigue`.
  Welds and shocks are not in it.
- At a sharp inner corner, and at the rim of a held face, the stress has no greatest value: `stress.max` grows as the elements shrink.
  `safety` goes there by the stress straightened out through the wall (its mean and its bending), which has one; `first.sharp` says so.
  What a small radius would add is not in that.
- A wall is what lies between two faces that look away from each other. Where a place has none (a wedge), `thicken` says nothing of it.
- `thicken` is reckoned from the stress through each wall with the load as it is: study the changed part to see.
- `buckling` is the bound for a perfect part. Real ones, thin shells above all, give way before.
- A wall wants two bricks through it for its stress; set `size` for a thin one.
- A brittle material is weighed by its greatest pull, one with `crush` (wood and boards) by its greatest push as well. `MATERIALS` has usual values and no more; a printed part is weaker between its layers.
- Wood is taken as equally stiff and strong all ways, by its values along the grain: right for boards and posts that bend or press along it, not
  for a pull across it or for its screws. `creep` is how much further it sags in years; the answer itself is the first sag.
- A way in which nothing holds the part (a board with both ends `along: 'yz'`) is allowed as long as the loads do not push it that way.

Tests hold it to a pulled bar, a beam, a twisted shaft, a plate with a hole, a column and others by the books:
`bash scripts/validate.sh --tests 'lib/strength/tests/test_*.js'`.
