# lib/diagram

Diagrams from what is joined to what. A spec names nodes, edges, groups, lanes,
steps or tasks and never a coordinate; the library measures the text with the
engine's shaper, lays everything out, and shows it in the page or writes it as
SVG or PNG. `check()` looks through the result and says what a reader would
stumble over, so it can be put right without looking.

```js
import { diagram } from '/lib/diagram/index.js';

const d = diagram({
    direction: 'right',
    nodes: [{ id: 'db', label: 'Orders', shape: 'cylinder', tone: 'blue' }],
    groups: [{ id: 'back', label: 'Back office', nodes: ['api', 'db'] }],
    edges: ['shop -> api: buy', 'api -> db', 'shop ..> mail: event'],
});
d.mount(host);                             // fills host; pan, zoom, choose, drag
if (!d.check().ok) console.log(d.check().text);
d.save('orders.svg'); d.save('orders.png', { scale: 2 });
```

`demo/` is an app with one of each kind: `bro ../broworkshop/lib/diagram/demo`.

## What it takes

A spec, or text. Text is Mermaid (`flowchart`, `sequenceDiagram`,
`stateDiagram`, `erDiagram`, `classDiagram`, `mindmap`, `timeline`, `gantt`),
Graphviz DOT, lines of edges (`a -> b: label`, `a: its label`, `title: ...`), or an
indented outline, which is a tree. What of Mermaid or DOT is not drawn is told by
`check()`; a line that cannot be read throws with its number.

| `type` | What it says | Layout |
|---|---|---|
| `flow` | nodes, edges, groups | layers |
| `state` | the same; `[*]` is where it begins or ends | layers, curves |
| `entity` | nodes with `rows`, edges with cardinalities | layers, to the right |
| `lanes` | `lanes: [{ id, label, nodes }]` | layers across lanes |
| `tree`, `mindmap`, `radial` | `root`: `{ label, children }` or indented lines; or edges | trees, both sides, rings |
| `network`, `force`, `circle`, `pack` | nodes, edges, groups | stress, force, a circle, rows of boxes |
| `sequence` | `participants`, `steps` | columns and rows |
| `timeline` | `events` and `spans` on a scale, or `periods` in columns | an axis |
| `gantt` | `tasks` | a row each |

**Nodes** are ids or `{ id, label, detail, shape, tone, fill, stroke, ink, group, lane,
rows, max, width, height, dashed, bold }`. Those only edges name need no entry. `width` and
`height` are the least a node has; `max` is where its text wraps (190 px).
Shapes: `box rect pill circle ellipse diamond hexagon cylinder slant trapezoid
funnel flag subroutine document note person text start end bar table`. Tones:
`plain grey blue green amber red purple teal pink solid dark note`, right in both themes.
Rows of a table are `'id int pk'`, `{ name, type, key }` or `{ cells, rule }`.

**Edges** are strings or `{ from, to, label, head, tail, line, tone, stroke, width,
fromLabel, toLabel, fromPort, toPort, length, weight, id }`. In a string `->` has a head, `--` none, `<->`
two; `-->` is dashed, `..>` dotted, `==>` thick; arrows stand between spaces, and `a -> b -> c: x` is two
edges. `a:right` ends at a side, `orders.customer` at a table's row. Heads:
`none arrow open triangle diamond hollow-diamond circle cross crow one maybe many any`,
the last four being an entity diagram's. An edge can end at a group. `length` is how many
layers it spans at least; an edge of more `weight` is kept shorter and straighter.

**Groups** are `{ id, label, nodes, groups, tone, direction }`, at any depth; each can run its
own way. `same: [['a', 'b']]` puts nodes on one layer.

**Steps** of a sequence are `'a -> b: text'`, `{ from, to, label, line, head, activate, deactivate }`,
`{ note, over | left | right }`, `{ activate }`, `{ deactivate }`, `{ divider }`,
`{ loop: 'label', steps }` (also `opt`, `break`, `critical`, `box`) and `{ alt: [{ label, steps }] }` (also `par`).
`numbers` numbers them, `feet` repeats the participants at the bottom.

**A legend** is `legend: [{ label, line, tone, width } or { label, fill: 'green' }]`, a row under everything. Edges with the
same `trunk`, the id of a group they lead into, enter it through one place, where their number stands.

**Times** are numbers, `2024-03-05`, `2024-03-05T10:00` or a Date. An event is `{ at, label, detail }`,
a span `{ from, to, label, row }`, a period `{ label, section, events }`, a task
`{ id, label, start, end | duration, after, section, done, critical, milestone, progress }`.

## Options

Second argument of `diagram`, or fields of the spec; the options go first.

| Option | |
|---|---|
| `theme` | `'light'`, `'dark'` or an object over one: `{ base: 'dark', accent, tones: { mine: [fill, stroke, ink] } }` |
| `direction` | `down`, `right`, `up`, `left` |
| `routing` | `ortho`, `spline`, `straight` |
| `layout` | another than the type's: `layered tree radial stress force circle pack` |
| `gap` | px between layers, or `{ layer, node, edge }` |
| `fold` | cuts a layer into several where it makes the whole more than so many times as broad as deep, 1 for about square; 0, never, unless given |
| `size`, `pad`, `margin`, `aspect`, `columns` | text px; inside groups; round the whole; width to height of what is packed; boxes in a row of `pack` |
| `largest` | how much a small diagram is enlarged to fill its host, 1.5 |
| `slice` | no more than so many parts (a node, an edge, a label) are put on the page in one frame, 0 for all at once; `drawn` is a promise of the whole |
| `fill`, `drag`, `animate`, `transparent` | the element takes its host's size (`mount` sets it); nodes can be dragged; ms a new layout takes to move there, 0 for none; no ground |

## A diagram

| | |
|---|---|
| `mount(host)`, `element`, `destroy()` | `element` alone is as large as the diagram and does not catch the wheel until it has focus |
| `set(spec)`, `set({ theme: 'dark' })` | another spec, or a setting |
| `add({ nodes, edges, groups })`, `remove(ids)`, `update(id, change)` | the rest keeps its order and nearly its place, and the page stays where it was |
| `move(ids, dx, dy)`, `relayout()` | what is moved by hand or dragged stays where it is put, until `relayout` |
| `select(ids)`, `focus(ids)`, `fit(ids)`, `zoom(by)` | `focus` dims all but these and what they are joined to |
| `on(name, fn)` | `click`, `open` (double click), `hover`: `{ kind, id, data }` or null; `select`, `move`, `change`, `view`. Returns the function that ends it |
| `svg()`, `pixels({ scale })`, `png({ scale })`, `save(path)` | text, RGBA, the bytes of a file, a file |
| `laid()`, `standing()` | for a Worker, see below |
| `box(id)`, `scene`, `width`, `height` | where things are, in the diagram's px |
| `describe()` | every node and edge with its place, as text |

Edges are called `a->b`, the second of a pair `a->b#2`, unless they have an `id`.
Keys: arrows choose the next node, `+` `-` `0` zoom, Escape lets go.

**In a Worker.** All but the element works in a Worker too, and a diagram that was laid out there is shown by the page without
laying it out again. `laid()` is the whole of it as plain data, to be sent in one message; `diagram(it)` and `set(it)` take it like a spec, with the
theme and settings it was laid out with. For a new picture that is to stay near the old one the page sends `standing()`, which is the option `near`
over there. What is dragged meanwhile stays where it was put.

```js
postMessage({ laid: diagram(spec, { theme: 'dark', near }).laid() });   // in the Worker
d.set(e.data.laid);                                                     // on the page
```

## check()

A list of `{ fault, severity, what, where: { x, y, w, h }, ids, remedy }`, worst first, with `ok` (nothing worse
than a note), `text` and `counts` (`crossings`, `bends`, `overlaps`). `check({ width: 600 })`
also asks whether the names can be read when it is shown that wide.

| Severity | Faults |
|---|---|
| error | `node-overlap`, `group-overlap`, `foreign` (a node on a group it is not in), `edge-through-node`, `line-through-label`, `label-overlap`, `label-on-node`, `label-clipped`, `outside`, `no-way`, `contrast` below 3 |
| warning | `edges-merge`, `short-edge`, `tangle` (too many crossings), `small`, `faint`, `contrast` below 4.5, `spec` (a name an edge has that is nearly a node's, what a reader left out) |
| note | `spec` (a node only an edge names, beside others that are described), `crossing`, `lone` (a node nothing leads to), `shape` (a strip) |

## From code

```js
import { modules, classes, calls, targets, tables, states } from '/lib/diagram/from-code/index.js';

diagram(modules('../shop')).save('modules.svg');                    // the whole, clipped
diagram(modules('../shop', { within: 'src/store' })).mount(host);   // one folder and what is round it
diagram(calls('../shop', { focus: 'openFile', depth: 2, way: 'in' })).mount(host);
```

Each takes a folder's path, `{ path: text }`, or one text, and gives a spec, which can be changed before it is
drawn. A folder is read without hidden, built and third-party folders, and without tests unless `tests: true`.

| | What it shows | Options of its own |
|---|---|---|
| `modules` | which file imports which, in JS, TS, Python, Rust, C and C++; imports in a circle are red, lazy ones dashed, files nothing imports green | `packages`, `types`, `alias` (`tsconfig` paths, workspaces and Cargo's crates are read) |
| `classes` | classes, interfaces and enums with members, what they come from and have | `members`, `hidden`, `uses` |
| `calls` | which function or method calls which, where the code says what is called | |
| `targets` | CMake targets and what they link; the lists are run, both sides of an `if` taken | `tests`, `outside`, `vars` |
| `tables` | tables, keys and views after all of a schema's or a folder of migrations' SQL | `columns`, `views` |
| `states` | the state machine in a source: a table of transitions, an XState chart, or a variable that is given one name after another, in Python and languages with braces | `variable`, `file`, `events`, `max` |

C and C++ are read without a preprocessor or a compiler's include folders: an include is the file beside, or the
nearest whose path ends so. A method belongs to its class wherever it is written, `ui/box.h/Box/turn`, and the
`file` of a call in `facts.calls` says where the call is. A name is looked up by namespaces and by what the file
includes; a call of a virtual method leads on to what overrides it (kind `override`), and one of a function that several systems have their
own of leads to all of them. Overloads are one. What templates and macros make is not known.

For a large folder, `for await (const { done, of } of new Index(src, dir).read())` from `store.js`, with `src = Sources.folder(root)`,
reads its files in Workers and keeps what it read in `dir`, adding to it as it goes, so that the next time only changed files are
read, also after one that was stopped; where none changed only a short list of them is. `src` is then given to the functions above. `all()` does the same at once and without Workers.

Of a folder on disk is left out what its `.gitignore` files name, folders called `build`, `dist`, `vendor`, `third_party`, `generated`
and the like, minified files, and files over 1 MB; `src.leftOut()` says what that was.

All but `states` clip alike. Folders are opened, the fullest first, while no more than `max` nodes are seen (36; 24 of classes
and tables); a closed one is a grey box that says how much it holds. Links between boxes are thicker for more; what a
third of all use is amber and says so instead of having a line from each; at most `edges` links are drawn, the
strongest. `9 more` names the largest three; its node's `rest` are their paths, and `among: node.rest` opens them.
Eight or more lines into one group come in through one place, with their number (`trunk`, 0 for never); a legend says
what the lines and fills in use mean. `within` looks into a folder, its neighbours dashed; `focus` shows what is within `depth` links of
one thing, `way` being `in`, `out` or `both`. What was left out is a note in `check()`, and `spec.facts` has what a
picture has no room for: circles, entry files, imports that lead nowhere, all targets, tables and calls. `clip` and
`specOf` do the same for things and links of any other kind that have paths.

## How it works

`model.js` makes a spec regular. `layered.js` lays out layers: network simplex for the
layers (`rank.js`), sweeps and swaps for the order (`order.js`), Brandes and Koepf for the
places, or simplex again in lanes (`place.js`), a level for each edge between two layers
(`channel.js`). A group is laid out first and is then one node whose ports are fixed, so
groups never overlap. An edge's label is a node of its own in the layers. `tree.js`, `free.js`,
`sequence.js` and `timeline.js` are the other layouts, `pack.js` puts unconnected parts together, and
`route.js` finds ways round nodes that already stand. `layout.js` chooses among them and
finishes edges and labels with `edges.js` into a scene, which `render.js` writes as SVG, `view.js`
shows and `check.js` looks through.

In `from-code/`, `sources.js` finds and reads files, `scan.js` cuts them into tokens (`lexed.js`, with `lib/code`'s lexer, does for `states.js` and `sql.js`), `js.js` finds what a file
imports, defines and calls, `python.js`, `rust.js` and `cpp.js` (with `cpp-tokens.js` and `cpp-body.js`) do in the same shape (`languages.js` chooses), `project.js` finds
which file and thing a name means, `program.js` does for C++, `store.js` keeps what was read (`packed.js` a file as a line of text, `reading.js` its Worker), and `clip.js` chooses what is seen.

Tests: `tests/test_diagram_layout.js`, `test_diagram_read.js`, `test_diagram_page.js`, `test_diagram_laid.js` (with its Worker `laying.js`), `test_diagram_from_code.js`, `test_diagram_cpp.js`, `test_diagram_index.js`, under `lib-tests`.
