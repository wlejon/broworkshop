# lib/figure: figures from data

```js
import { figure, dot, regression } from '/lib/figure/index.js';

const fig = figure(rows, { x: 'mass', y: 'wing', color: 'kind', title: 'Heavier birds have longer wings' });
document.body.append(fig.element);          // hover, brush, zoom, keys
fig.save('birds.png', { dpi: 300 });        // or .svg, .pdf
print(fig.describe().text);                 // what it shows, in words and numbers
print(fig.check().text);                    // its faults: where each is, and what to do
```

`apps/figures` has an example of nearly every mark, with its code beside it to be changed.

## Data

Rows (`[{ a, b }, ...]`), columns (`{ a: [...], b: [...] }`), a list of numbers, a typed array, a table or
query of `lib/frame`, a `bro.table` or its snapshot, a `bro.geo` layer, or what a transform gives. A mark can have data of its
own: `dot(otherRows, { ... })`; there, plain columns go through `transform.derive(columns, {})` first.

## The spec

| Option | What |
|--------|------|
| `x`, `y`, `color`, `r`, `symbol` | an encoding: a column's name, `(row, i) => value`, a list or a constant. A `color` that is no column is a CSS colour. As an object it has the scale's options too: `{ value: 'mass', label: 'Mass (g)', type: 'log' }` |
| `y: ['Bakery', 'Café']`, or `x` | several columns on one axis, as a table of a spreadsheet has them: each a series in its own colour (`transform.fold` into the columns `series` and `value`) |
| `mark` or `marks` | a name, or a list of marks, drawn in order. Left out, one is chosen: a line over time, bars for one value a category, dots, boxes, a histogram |
| `title`, `subtitle`, `caption`, `alt` | text round it; `alt` for screen readers in place of the description. `notes: true` adds what the marks say of themselves (what error bars are, a fit's equation) |
| `size` | `'screen'` 760 x 470, `'page'` 672 x 400, `'column'` 322 x 230, `'slide'` 1280 x 720, or `{ width, height, text }`; `width`, `height`, `text` (px) override it |
| `theme` | `'light'`, `'dark'`, or `{ base, bg, ink, mark, ... }` over one (`theme.js`) |
| `facet` | a column (panels wrap), or `{ x, y }`, or `{ wrap, columns }`; with `free: 'x'`, `'y'` or `true`, and `order` |
| `panels` | a list of specs beside each other, lettered; `columns`, `letters: false`. A spec's own `data` replaces the figure's |
| `insets` | specs with `at: [x, y, w, h]`, in parts of the frame |
| `labels: false`, `legend` | lines are named at their ends when the names fit, else by a legend; `legend: true` forces it, `false` leaves it out |
| `equal`, `grid` | the same px to a unit on both axes, the frame made smaller to fit; grid lines on or off |

Position scales: `type` (`linear`, `log`, `symlog`, `power`, `sqrt`, `time`, `band`), `domain` (either end
may be null), `zone` (an IANA name; dates without a time are in UTC, others in the local zone), `format`
(`'.1%'`, `'$,.0f'`, `'s'`, `'{} km'`, a function), `ticks` (how many, or which), `reverse`, `zero`, `nice`, `order`
(`'rising'`, `'falling'`, a function, or for bars `'value'`), `padding`, `integer`, `grid`, `hide`.

Colour scales: `type` (`ordinal`, `sequential`, `diverging`, `quantile`, `threshold`), `scheme` (blues greens oranges greys
viridis cividis magma inferno, blue-red purple-orange teal-brown, a list, or `{ value: colour }`), `domain`,
`mid`, `transform: 'log'`, `n`, `reverse`.

## Marks

Every option is in the comment above each mark.

| File | Marks |
|------|-------|
| `marks.js` | `dot line area ribbon bar rect cell rule tick segment arrow errorbar text` |
| `stats.js` | `histogram density ecdf qq box violin strip ridgeline regression heatmap hexbin contour` |
| `shapes.js` | `candlestick stream quiver waffle pie calendar` |
| `flow.js` | `sankey chord network` (rows of `source`, `target`, `value`), `tree treemap` (`path`, or `id` and `parent`, or `root`) |
| `polar.js` | `radar polar ternary parallel` |
| `geo.js` | `geo geodot`, through `bro.geo`; bro has no map data, so give a layer |
| `three.js` | `surface scatter3`, through bro's scene; as polygons without a GPU |

- Marks that fall on one place are reduced (`bar` sums, `cell` means), and the axis says so.
- `text()` finds places for its labels, with a thin line to the point where it would be in doubt; `free: true` puts each just where it is told.
- A note at a place in numbers is one note: `text({ x: 3, y: 5, text: 'peak' })`, `rule({ y: 0, label: 'none' })`, `rect({ x1: '2025-06-01', x2: '2025-09-01' })`.
- Past 20,000 dots, `dot()` draws their density at the output's own resolution; long lines keep each pixel's extremes. From there on dots, hexagons and densities are counted on the GPU (`gpu.js`), without one by the CPU; histograms and `heatmap` always by the CPU, whose 64 bits put a value on a bin's edge on the right side.
- Marks with a frame of their own (flows, polar, maps, 3D) do not share a panel with marks on x and y.

`transform` has `group bin stack window normalize sort filter derive fold rows`, each from any data to a table:
`transform.window(rows, { avg: ['mean', 'close'] }, { size: 7, order: 'day' })`.

## Checking by reading

`fig.describe()` gives `{ title, short, text, panels, notes }`, its numbers read from what was drawn. A
panel has its axes and its marks with their series, bars, groups or extremes.

`fig.check()` is a list of `{ fault, severity, what, where: { x, y, w, h }, remedy }`, worst first, with `.ok` (nothing
worse than a note) and `.text`:

| Severity | Faults |
|----------|--------|
| error or warning | `text-overlap text-outside text-small contrast truncated-axis log-bars clipped hidden-points too-many-colours colours-alike colour-blind too-many-lines too-many-parts faint empty cramped values-dropped no-axis-label` |
| note | `labels-dropped ticks-dropped missing unexplained grey-print no-title image-size` |

## On the page

`fig.element`, or `fig.mount(host, { fit: true })` to take the host's width. Dragging brushes, shift-dragging
pans, the wheel zooms once the figure has focus (or with Ctrl), a double click or Escape goes back; arrows go from point to point
(shift: ten), + and - zoom. A figure in three dimensions is turned by dragging or the arrows and brought near by the
wheel; there shift-dragging brushes.

A brush chooses rows. Marks of single rows stand out from the rest; bars, histograms, densities, boxes, hexagons and
other marks that sum rows up are drawn again from the chosen rows alone, on the same scales, over their pale whole (a
density of the chosen has area 1 of its own). Marks that lay themselves out (flows, treemaps, pies) keep
their places, as strong as the share of their rows that is chosen.

`fig.on('hover' | 'click' | 'brush' | 'view', fn)` returns what ends it. `fig.choose(rows)`, `fig.zoomTo({ x: [a, b] })`,
`fig.set({ title, data, ... })`. `link([a, b], { key, view })` shares what is pointed at and brushed; `key` is a column
that says which rows of different data are the same, `view: true`, `'x'` or `'y'` zooms them together.

`png`, `svg`, `pdf`, `canvas(scale, ...)` and `save` take `{ view }`: `{ x: [a, b], y }`, or in 3D `{ turn, tilt, near }`, so a
turning surface is a PNG for each angle.

## From one figure to another

```js
const change = transition(before, after, { key: 'country', ease: 'in-out' });
for (let i = 0; i <= 60; i++) fs.writeFileSync(`frame${i}.png`, change.png(i / 60));
fig.set({ y: 'life' }, { over: 600, key: 'country' });      // on the page; fig.moving resolves at its end
```

`at(t)`, `canvas(t, scale)`, `png(t)` and `svg(t)` depend on `t` (0 to 1) alone; at the ends they are the two figures
themselves. Rows are matched by `key`, or by their place in the data; bars and boxes by category and colour, bins by where they start,
lines by series, ticks by value. What only one figure has comes from, or goes to, its place on the other's axes. Dots
move between panels when a figure is faceted. Pictures (density clouds, grids, 3D) and marks of different kinds fade
into each other. Figures of one size make the best films: the frame is as large as the larger.

## How it works

`plot.js` reads the spec: each mark builds layers (channels, `data.js`) once; then scales are trained, axes and
legends measured (`guides.js`, `text.js`) and the layers drawn (`draw.js`, `raster.js`) into a list of plain items
(`list.js`), again for each zoom. The canvas, the SVG and the PDF are written from that list, and `check.js` and `describe.js` read it. Marks know the rows behind them (`rows.js`), by which `view.js`
brushes and `tween.js` matches.

Tests: `lib-tests/test_figure.js`, `lib-tests/test_figure_moves.js`, `apps/figures/tests/`.
