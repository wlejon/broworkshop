# strength

Whether a part holds: how far a `bro.cad` solid bends under steady loads, how hard it is strained, and how many times over
the material stands that. Lengths are mm, forces N, stresses N/mm2 (MPa), torques N mm.

```js
import { strength } from '/lib/strength/index.js';

const r = strength(bracket, {
    material: 'aluminium 6061-T6',
    fix: 'mount',                                             // faces, as CadSolid.faces picks them
    loads: [{ on: 'shelf:top', force: [0, 0, -400] }],
});
r.safety;                 // the material's limit over the greatest stress
r.stress;                 // { max, at, away: { max, at } }: von Mises, and away from what is held
r.displacement;           // { max, at, vector }
r.settled;                // { ok, displacement, stress, why }: what larger bricks said
r.at([0, 0, 5]);          // { move, stress: [xx, yy, zz, xy, yz, zx], vonMises, principal }
r.reactions;              // [{ name, force }]
r.describe();             // the same in sentences
const { positions, normals, colors, indices } = r.mesh();     // bent and coloured, for scene.createMesh
```

| | |
|---|---|
| `fix` | a pick or a list; `{ on, along: 'xy' }` holds only those ways; `{ on, slide: true }` is a flat face on something smooth |
| `loads` | `{ on, force }` spread evenly, with `bearing: true` as a pin pushes in its hole; `{ on, pressure }`; `{ on, torque, axis }`; `{ gravity }` |
| `material` | a name in `MATERIALS`, or `{ E, nu, yield, density }` |
| `size` | of a brick; some five thousand to a part unless given |
| `check: false` | one run, without `settled` |

## How it works

The part is not cut into tetrahedra. A grid of bricks is laid with its planes in the part's flat faces that are square to x, y or z. Each
brick has 27 nodes (quadratic), and 64 places in it say how much of it is material. A brick that the surface cuts through counts only what is
inside, so any closed solid can be taken and none fails to mesh. What lies along the axes is exact; round and slanted faces are as good as the
64 places, and get better with smaller bricks. Turn a part so that its main faces lie along the axes.

Held faces are very stiff springs all over the face. Conjugate gradients run on the GPU in 32 bits; what is left over is worked out in 64 bits
and solved for again, until it is under a hundred millionth of the loads (`residual`). Without a GPU all of it runs in 64 bits, slowly.
Stress at a place comes from a curved field fitted to the bricks about it.

## What to know

- The answer is for small movements of a material that springs back, one part alone. Past the yield stress, or where a thin wall buckles, the
  numbers do not hold; neither is looked for.
- At a sharp inner corner, and at the rim of a held face, the stress has no greatest value: it grows as the bricks shrink. `settled.ok` is then
  false and `why` says so. Round the corner, or go by `stress.away`.
- A wall wants two bricks through it for its stress; set `size` for a thin one.
- For a brittle material (`grey iron`) von Mises is only a guide; look at `principal`.
- A printed part is weaker between its layers than the numbers for its plastic.

`grid` lays the bricks, `solve` finds the movement. Tests hold it to a pulled bar, a beam, a twisted shaft, a plate with a hole and others by
the books: `bash scripts/validate.sh --tests lib/strength/tests/test_strength.js`.
