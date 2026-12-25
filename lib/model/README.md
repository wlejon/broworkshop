# lib/model: engineered systems, modelled and simulated

```js
import { circuit, compile, component, parts as P, mesh, rectangle, heat } from '/lib/model/index.js';

const run = circuit(`low pass
V1 in 0 pulse(0 5 1m 1u 1u 5m 10m)
R1 in out 1k
C1 out 0 1u`).tran({ end: 20e-3 });
run.at(2e-3).v('out');  run.trust;      // { kcl, worst, steps, energy: { supplied, lost, stored, gap, relative }, ... }
```

| Part | Files | For |
|------|-------|-----|
| numbers | `num/` | sparse LU, Cholesky and QR; Newton; ODEs and DAEs; fitting, linear, whole-number, quadratic and nonlinear programs |
| components | `acausal/` | parts joined at ports, across electricity, motion, heat, liquid and signals |
| control | `control.js` | transfer functions, state space, Bode, margins, root locus, LQR, Kalman |
| circuits | `circuit/` | SPICE netlists: rest, sweeps, small signals, noise, time |
| events | `events/` | queues and shared resources, stores, random processes, replications, agents |
| logic | `logic/` | a subset of Verilog, four-valued, with waves |
| fields | `fem/` | meshes of an outline; heat, electric and magnetic fields, plane elasticity; in solid bodies heat, elasticity, natural frequencies and buckling |

Everything is in SI units and double precision, on the CPU. Whether a part holds is `lib/strength`, which builds on `fem/`. Rigid bodies are `bro.dynamics`; symbolic answers over
integers are `bro.solve`; formulas are `lib/algebra`.

## Trust and failure

Every result has a `trust`: what was measured about it, not a verdict.

| Result | `trust` |
|--------|---------|
| `solve` | `backwardError`, `condition`, `digits` (figures of x the numbers can bear) |
| `newton`, `leastSquares`, `minimize`, `quadratic`, `linear` | how nearly the conditions of an answer hold; `undetermined` names what a fit's data cannot tell apart; `minimize` finds a local optimum and says so |
| `ode`, `dae`, `simulate` | steps, rejections, method, drift of invariants or constraints; with `check: true`, `checked.error` from a second, finer run |
| `Model.simulate(...).energy()` | supplied, lost and stored, and the gap between them, by component |
| circuits | the worst sum of currents and its node; in time also the energy gap. Nonlinear capacitances and lines do not tell what they store, so then `energy.untold` names them and the gap is null |
| `replicate` | intervals for every measure; `sim.trust` says who is stuck, which queues grow without end, and Little's law |
| Verilog | signals unknown, undriven or fought over |
| fields | `balance` of what goes in and out, `digits`, and `error`, an estimate from how far the flux jumps between elements |

What fails throws a `ModelError`: its message names the component and the equation, and `kind` (`singular`, `diverged`,
`structure`, `step`, `input`, `parse`, `infeasible`, `unbounded`), `component`, `equation` and `detail` say the same to a
program. An option that does not exist is an error.

## Numbers

```js
const { x, trust } = solve(Sparse.from(n, n, [[row, column, value], ...]), b);
const s = ode((t, y, dy) => { ... }, [0, 10], [1, 0], { rtol: 1e-8, names: ['x', 'v'], events: [{ name: 'floor', when: (t, y) => y[0], act: (t, y) => { y[1] *= -0.8; } }] });
s.at(3.7); s.series('x', 200); s.events;
const r = linear({ maximize: { a: 3, b: 2 }, subject: { steel: [{ a: 2, b: 1 }, '<=', 100] }, integer: ['a'] });
r.x.a; r.rows.steel.price;
```

`ode` has `'rk'` (Dormand and Prince 5(4)) and `'bdf'` (orders 1 to 5); `'auto'` starts with the first and changes
over where the equations are stiff. `dae` takes F(t, y, y') = 0 of index one and makes its start consistent.
For thousands of unknowns give `ode` their `pattern` (or `'find'`) or the `jacobian`, a function or a constant matrix; `mass` for
M y' = f; and `save`, the only times whose states are kept. The factors are kept over steps that are nearly as long.

## Components

```js
const Rig = component('Rig', {
    parts: { s: P.VoltageSource({ V: 12 }), m: P.Motor({ k: 0.1 }), j: P.Inertia({ J: 0.01 }), g: P.Ground() },
    connect: [['s.p', 'm.p'], ['s.n', 'm.n', 'g.p'], ['m.shaft', 'j.a']],
});
const model = compile(Rig());
model.about;                                   // equations, states, index, blocks, switches, constraints
const run = model.simulate(2); run.at('j.w', 1); run.series(['j.w', 'm.i'], 400);
model.set('s.V', 24).steady().at('j.w');
ss(model.linearize({ inputs: ['s.V'], outputs: ['j.w'] })).margins();
```

A component is ports, params, variables and equations as text (`'C*der(v) = i'`); the head of `component.js` and of
`expr.js` has the whole form, `parts.js` lists what is ready made. At a joint what is across is equal and what goes
through sums to zero, counted into each component. Aliases are taken out, equations that need it are differentiated
(Pantelides), and the rest is solved in the smallest groups that depend on each other. States that a differentiated
equation binds are projected back onto it after each step.

- A comparison in an equation is a switch: held during a step, turned at the time it changes.
- `when: [{ if: 'h < 0', set: { v: '-0.8*v' } }]` acts as its condition comes true. It can set states and `discrete` values, in a model that has at least one state.
- `linearize` wants a model without constraints between its states.

## Circuits

Devices: R C L K V I E G F H S D Q M T and an `opamp`, by netlist or by the calls of `Circuit`. The diode has
breakdown, charge and series resistance; the BJT is Gummel and Poon's; the MOSFET is level 1 with constant gate capacitances.
`.subckt`, `.param`, `.model`, `{expressions}` and the analysis cards are read; what is passed over is in `circuit.notes`.

- A positive current goes into a device's first node, so a battery's is negative.
- An `ic` on a capacitor or an inductor is held while the rest comes to rest around it, and an inductor at rest is a short circuit. For a tank circuit give `uic: true`: what has no `ic` then starts empty.
- `noise` gives densities, the total, and each device's share.

## Events and agents

A process is a generator that yields what it waits for: `sim.wait(t)`, `desk.request({ priority, patience })`, `store.get()`,
another process, `sim.any([...])`, `sim.all([...])`. `yield* desk.use(5)` waits, holds and gives back. Random numbers come by name
(`sim.random('service')`), so changing one use leaves the others as they were. `World` runs agents by rules, with `near()`,
fields that spread, and a series for each `watch`.

## Logic

`verilog(text, { params })` builds a design; `set`, `tick`, `run`, `get`, `bits` drive it, `record` and `vcd` keep its waves,
`truthTable` tries every input. The head of `verilog.js` lists what is read; `fork`, `real`, `specify` and packages are not.

## Fields

`mesh({ outline, holes, regions, size, angle })` from `polygon`, `rectangle`, `circle` and `path`, whose edges have names: supports, loads and
values are given by those. Elements are quadratic and follow round edges. `heat`, `heating` (in time), `electrostatic`, `magnetostatic`
and `elasticity` take a constant as a number, a function of x and y, or `{ region: ... }`. `refined(run, spec, { error })` meshes finer where the
estimate is worst. Everything is for a metre of depth, or for the whole turn with `axis: true` (not for elasticity).

In solid bodies:

```js
const bar = solid(extrude(mesh({ outline: rectangle(0, 0, 2, 1) }), 1), { size: 0.3 });   // faces: the edges' names, front, back
const s = elasticity3({ mesh: bar, E: 210e9, nu: 0.3, fixed: { left: true }, load: { right: { force: [0, -5000, 0] } } });
s.at(2, 0.5, 0.5); s.stress(1, 0.5, 0.5).mises; s.worst; s.reaction.left; s.trust;
```

`solid` fills any closed surface with quadratic tetrahedra, a bro `Mesh` too, whose faces are then named by functions of place and
normal. `heat3` and `elasticity3` take what the flat ones do, less the axis; elements are straight-sided, so round
surfaces are met within `error`. `heating3` is heat in time, `modes3` the natural frequencies and their shapes, `buckling3` how many
times its load a body bears before it buckles. Several materials: `layered(mesh, [{ depth, count, region }])` stacks a flat mesh and
meets the borders exactly; `solid`'s `regions` go by functions of place, and their borders are stepped. For drawing there are `mesh.positions`, `mesh.skin` and `stressAt(node)`; `demo/bracket.js` goes
from an outline with bolt holes to a picture of its stress. An inner corner without a fillet has no greatest stress.

## Running

Tests: `bash scripts/validate.sh --tests 'lib/model/tests/test_*.js'`; they compare with closed-form answers. The demo is
`lib/model/demo`: a rectifier, a controlled motor, a bracket flat and one solid, and a counter.
