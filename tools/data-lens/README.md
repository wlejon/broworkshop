# Data Lens

Load any table-shaped data, view it the way you ask, and keep a list of what
the view gets wrong, with the fix for each.

```
bro tools/data-lens
bro-headless tools/data-lens tools/data-lens/tests/test_main.js
```

## In

CSV, TSV, Parquet and Arrow IPC load through `bro.table`. JSON and NDJSON load
as the array of records they hold (the top-level array, or the largest array
of objects inside), with nested objects flattened to dotted fields. Give a
path or paste text; `samples/cities.csv` loads at start.

`profile.js` sums up each field:
- its kind: number, category, text, bool, time or id
- its nulls, distinct values and range
- the decimals its data carries
- whether it holds years

## Views

A spec is the whole state of the picture, for example
`{ view: 'bar', x: 'country', y: 'population', agg: 'sum', scale: 'log' }`.

- **table** shows the rows. Each number shows the decimals its data carries, and years show without separators.
- **bar** shows a category against a sum, average or count, with `topN` and an optional "other" bar.
- **line** shows a measure over time or over an ordered number.
- **scatter** shows two measures against each other.

Each render returns a manifest: what was drawn, against what the data holds.

## Findings

`heal.js` checks the view in two ways.

**Look** (`bro.eye.audit` on the view): cut-off text, contrast and overlap. A cut-off table cell is mapped back to its column.

**Faithful** (the manifest against the data):

| finding | what it catches |
|---|---|
| `rows-hidden` | rows are left out and the page doesn't say so |
| `categories-dropped` | categories are left out with no "other" bar |
| `axis-cuts-data` | the axis cuts off some values |
| `marks-invisible` | a bar is under 1.5 px tall and looks empty |
| `marks-squashed` | three quarters of the marks fit in a sliver of the plot |
| `labels-collide` | category labels overlap their neighbours |
| `points-pile-up` | points land on top of each other |
| `rounded-together` | different values show as the same number |
| `nothing-drawn` | no rows have both chosen fields |

Most findings come with a fix: a patch to the spec. **heal** applies every fix
it can, renders again, and repeats until no fix applies.

A control the person touches pins its key. A fix that would change a pinned
key is not applied: the finding says what blocks it (`blockedBy: ['pin:scale']`),
and stays listed until the person unpins.

## For agents

`window.__LENS` runs the same loop. Call it from a headless script, or on a
running app with `bro-ctl eval`.

```js
__LENS.load(text | { path })   // ingest, profile, pick a view; returns report()
__LENS.report()                // { spec, pins, manifest, findings }
__LENS.set(patch, { pin })     // change the spec; pin: as the person would
__LENS.fix(id)                 // apply one finding's fix
__LENS.heal()                  // apply fixes until none apply; { steps, findings, spec }
__LENS.unpin()
```
