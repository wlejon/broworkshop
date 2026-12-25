# Geometry

Plane figures as the way they are constructed. A figure is moved by hand or by code, what is claimed of it is tried and then proved,
and it is drawn with its names clear of its lines.

```js
import { GeometryView, discover, geometry, proveAll, toSVG, layout } from '/lib/geometry/index.js';

const g = geometry(`
    A = point(0, 0)
    B = point(6, 0)
    C = point(1.5, 4)
    G = centroid(A, B, C)
    H = orthocenter(A, B, C)
    O = circumcenter(A, B, C)
    claim collinear(G, H, O)
    claim |G H| = 2 |G O|
    claim |A B| = |A C|
`);
proveAll(g).map((c) => c.verdict);          // ['true', 'true', 'false']
g.move('C', [3, 5]);                        // false where it cannot go there
document.body.append(new GeometryView({ g }).element);
```

## Constructions

A line of text for each step; `X, Y = meet(k, l)` gives both points. `#` and `//` begin a remark. An argument may be a construction
itself, `foot(A, line(B, C))`, which is then not drawn. By code: `g.add('midpoint', ['A', 'B'], 'M')`, or `g.midpoint('A', 'B')`,
which gives back the name it chose. After claims were added by code, `prepare(g)` reads them.

| Step | Makes |
|------|-------|
| `point(x, y)` | a point that can be dragged |
| `on(k, t)` | a point that can be dragged along a circle (`t` in degrees) or a line (0 and 1 at the two points it was made from) |
| `line(A, B)` `segment(A, B)` `ray(A, B)` `polygon(A, B, C, ...)` | |
| `circle(O, A)` `circle(O, 3)` `circle(A, B, C)` `compass(O, A, B)` | about O through A; of radius 3; through three; about O with the radius AB |
| `meet(k, l)` | where lines and circles meet. If one common point is known already, the other one, and the known one second |
| `midpoint(A, B)` `divide(A, B, 1/3)` `shift(P, A, B)` | half way; part of the way; P moved as A is to B |
| `perpendicular(P, l)` `parallel(P, l)` `foot(P, l)` | |
| `mediator(A, B)` `bisector(A, B, C)` | the line of points as far from A as from B; the half of the angle at B |
| `tangent(P, k)` `tangents(P, k)` | at a point of the circle; `s, t = tangents(P, k)` from a point outside |
| `reflect(P, l)` `reflect(P, M)` `rotate(P, O, 60)` `invert(P, k)` | |
| `centroid` `circumcenter` `orthocenter` `incenter` `(A, B, C)`, `center(k)` | |
| `locus(X, P)` | the path of X as P, a point made by `on`, runs along its line or circle |

Words that are no steps: `claim R`; `given R`, which the free points then give way to; `show |A B|` or `show d = |A B|`, a value under the
figure; `hide a, b`; `plain a`, drawn without its name.

A name in place of a number is looked up in the second argument of `geometry(text, { t: 30 })`; what is placed by it is not dragged.

## Relations

`collinear(P, Q, R, ...)` `concyclic(P, Q, R, S, ...)` `concurrent(l, m, n, ...)` `parallel(l, m)` `perpendicular(l, m)` `same(P, Q)` `on(P, k)`
`tangent(k, l)`, and equations of `|A B|`, `radius(k)`, `area(A, B, C)` and `angle(A, B, C)`: `|A B|^2 + |B C|^2 = |A C|^2`.

## Verdicts

`prove(g, relation)` gives `{ verdict, how, says, counterexample, steps }`; `proveAll(g)` does so for each claim.

- **false**: a placement was found where it fails. `counterexample.points` says where the free points stand, and `g.place(counterexample.numbers)`
  is that placement.
- **true**: it held in placements at random and was then proved, for every placement where all of it exists. `steps()` is the proof in the
  same form as the steps of `lib/algebra`.
- **not decided**: it held wherever it was tried, and no proof was found. `how` says why.

`prove` and `proveAll` answer at once, and a hard claim can take seconds. `verdicts(g)` has a worker do it: `{ claims, done, watch(f) }`, where
a verdict is `checking` until it is there. A claim gets 20 seconds. `GeometryView` uses this when it is given no `claims`. A figure that
was only moved keeps its verdicts.

The proof is by coordinates (`exact.js`). The first two free points are laid on the axis and every other free number is a letter. All
that is constructed becomes polynomials in these with whole coefficients; square roots are letters `w` with `w^2` known, so that a claim
is true if it reduces to 0. Where a root has a sign that changes from place to place (the size of a product), each sign has to
work. With `given`, the claim has to follow by a Groebner basis: 1 is in the ideal of what is given, of the free points being apart, and
of the claim being false.

What to know of it: the sums of angles are proved as angles between lines, that is up to 180 degrees, and the placements at random settle the
rest. A claim that holds for some placements only is false. Angles other than multiples of 30 and 45 degrees in `rotate`, more than
eight different square roots and very large polynomials end as "not decided".

`discover(g)` looks for relations that nobody put in: it finds them in three placements, leaves out what the construction says anyway, and
proves the rest. What a `locus` looks like (`shapeOf`: line, circle, ellipse, parabola, hyperbola) is seen in its points and not proved.

## Drawing

`layout(g, { width, height, window, at })` gives shapes in pixels; `toCanvas(drawing, scale)`, `paint(context, drawing)` and `toSVG(drawing, title)`
make pictures of it. Every name goes where the fewest lines, points and other names are; `faults(drawing)` measures what is left
of that. Lines and circles show names of one or two characters. Blue points can be dragged. Right angles are marked at `foot` and
`perpendicular`, and equal halves at `midpoint` where the segment is drawn. `describe(g)` says the figure in words.

`GeometryView` is the live figure, with claims and measures under it. `view.put({ g })` gives it another state, `onMove(name, g)` hears of
moves by hand, and `withNumbers(text, g, view.places)` is the text with the new places in it and nothing else changed. A page puts
`GEOMETRY_CSS` in its style.

## Files

`plane.js` the plane in doubles, `construction.js` steps, moving, loci, `relations.js` what can be claimed, `exact.js` coordinates as polynomials,
`prove.js` verdicts and discovery, `later.js` and `prove_worker.js` the same by a worker, `draw.js`, `view.js`.

Tests: `bash scripts/validate.sh --tests 'lib/geometry/tests/test_*.js'`. The notebook (`apps/notebook`) has it as a kind of cell.
