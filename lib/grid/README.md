# lib/grid

A table to look through and change. Only the cells that are seen are drawn, on
a canvas, so a million rows scroll as ten do.

```js
import { grid } from '/lib/grid/index.js';

const g = grid(host, rows, { editable: true, distributions: true, totals: { price: 'sum' } });
g.sort(['city', 'price desc']);
g.filter('price', { min: 10 });
g.on('edit', ({ changes }) => save(changes));
print(g.describe());
```

`host` is an element with a size. `rows` is whatever lib/frame's `frame()`
takes (a list of objects, `{ name: [...] }`, a table of lib/frame), or a source.

## Options

| option | |
|---|---|
| `columns` | names, or `{ key, ... }`, in the order they are shown, or `{ name: { ... } }` over all of them |
| `editable` | cells may be changed (`editable: false` on a column, or `mayEdit(row, column)`) |
| `sort`, `filters`, `groupBy`, `totals`, `pinned`, `open` | as the methods below take them; `open: false` starts with the groups closed |
| `distributions` | draws how a column's values lie under its name: pale all rows, full those that are left |
| `headDetail` | in place of `distributions`, more under each name: `{ height, paint(view, column, { x, y, w, h }), say(column) }`; `view.ctx` draws, `view.spark(column, x, y, w, h)` is the distribution, `say` is it in words for screen readers |
| `rowNumbers`, `header`, `lines` | `false` leaves them out; `header: 'letters'` is a spreadsheet's, where a click chooses the column |
| `frozenRows`, `merges` | rows that stay at the top; cells joined, `[{ r0, c0, r1, c1 }]` |
| `look(row, column, value)` | how a cell looks: `{ fill, color, bold, italic, underline, strike, size, align, valign, wrap, indent, border, bar, icon, corner, text, loose }`; a `loose` number is rounded to fit its column |
| `overflow` | long texts go on over empty cells beside them |
| `theme`, `fontSize`, `fontFamily`, `rowHeight`, `columnWidth`, `label` | `'dark'`, `'light'` or `{ base, ... }`; `label` is the grid's name for screen readers |
| `history` | a `History` of lib/kit, to share undo with the rest of an app |
| `read`, `editText`, `complete`, `onPoint`, `onKey`, `onPaste`, `onClear`, `onFill`, `onCut` | take over a step of editing, as apps/sheet does for formulas |

A column has `label`, `type` (`number`, `int`, `text`, `bool`, `date`,
`datetime`; from the data when not given), `format` (a number of decimals, an
Excel format such as `'#,##0.00'`, or a function), `width`, `align`, `hidden`,
`pinned`, `editable`, `options` (offered while typing; with `strict` nothing
else is taken) and `parse(text)` giving `{ value }` or `{ error }`.

## Methods

- **Order:** `sort(list)`, `filter(key, f)`, `clearFilters()`,
  `groupBy(...keys)`, `totals({ key: 'sum' | 'mean' | 'min' | 'max' | 'count' | 'distinct' })`,
  `toggle(group, open)`, `settle()` (edited rows keep their place until then).
  A filter is `{ min, max }`, `{ in: [...] }`, `{ text }`, `{ empty }` or a function.
- **Columns:** `setWidth(key, px)`, `autoWidth(key)`, `hide`, `show`, `pin`, `moveColumn(from, to)`.
- **Choosing:** `select(row, key)`, `select({ row, col }, { row, col })`, `move`, `reveal`, `summary()`, `selection.ranges`.
- **Changing:** `edit([{ row, key, value }], label)`, `clear()`, `fill(from, to)`, `beginEdit()`, `undo()`, `redo()`.
- **Clipboard:** `copy()`, `cut()`, `paste(text)`, `block({ range, header })` as `{ rows, text, html }`.
- **Reading:** `textOf(row, col)`, `describe()`, `source.table({ seen: true })` as a table of lib/frame.

`on(name, fn)` hears `select`, `edit`, `rows`, `sort`, `filter`, `group`,
`columns`, `click`, `context`, `refused`, `invalid`, `failed` and more
(index.js), and gives a function that ends it. An `edit` names rows by `id`,
their place in the data, and comes for undo and redo too.

## By hand

A click on a heading sorts (rising, falling, not at all; Shift adds a column),
the funnel or Alt+Down opens its filter: a histogram to brush, or values to
tick. Edges of headings are dragged, or double-clicked to fit; headings are
dragged to another place.

Arrows, Page Up and Down, Home, End, Tab and Enter move; Enter after a run of
Tabs goes under where the run began. Shift extends, Ctrl
goes to the end of what is filled, Ctrl with a click adds a range. Ctrl+Space
and Shift+Space choose columns and rows. Typing replaces a cell, F2 or a
double-click opens it, Alt+Enter is a new line, Escape leaves it. Ctrl+D and
Ctrl+R fill down and right, as the handle at the corner does by dragging: two
numbers or dates go on in their steps.

Copies are tab-separated text and an HTML table. One pasted value fills all
that is chosen; what is no value for its column is left as it was, and
`invalid` says so.

## Pages

```js
grid(host, new PagedSource({
    columns: [{ key: 'id', type: 'int' }, { key: 'name' }],
    page: async ({ from, count, sort, filters }) => ({ rows: await ask(...), rowCount: 81234 }),
}));
```

Pages are asked for as they come into view and the last 200 are kept. Sorting
and filtering are the query's work; there are no groups or totals. With
`distribution(key)` the filter panel shows it, else it asks for a text. Any
object with the members listed at the top of source.js is a source too.

## Roles

The cells in view are also elements (`grid`, `row`, `columnheader`, `gridcell`
with their places, order and selection), transparent and made when the grid has
stood still for a moment, so a screen reader and `bro-ctl view` read what is
drawn.

Tests are in `lib-tests/test_grid.js`; `demo/` is a million orders.
