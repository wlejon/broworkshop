# Data Lens

Load any table-shaped data and view it the way you ask. Data Lens keeps a list
of what the view gets wrong, with the fix for each. A local model, the
companion, can answer questions about the data by building views. Data Lens
checks each view and tells the model what it actually drew.

```
bro tools/data-lens
bro-headless tools/data-lens tools/data-lens/tests/test_main.js
bro-headless tools/data-lens tools/data-lens/tests/test_spans.js
CUDA_VISIBLE_DEVICES=0 bro-headless tools/data-lens tools/data-lens/tests/test_shop.js
```

## In

CSV, TSV, Parquet and Arrow IPC load through `bro.table`. JSON and NDJSON load
as the array of records they hold: the top-level array, or the largest array
of objects inside. Nested objects are flattened to dotted fields. Give a path,
or paste text.

There are two samples:
- `samples/cities.csv` (30 rows), which loads at start.
- `samples/shop.js`, a generated year of sales from three stores (5,405 rows). It holds four planted stories, listed in `SHOP_FACTS`.

To keep a view on a file that changes, tick **watch**. On each change, Data
Lens reloads the file and keeps the spec and pins. It checks the view again
and says what's new. A loaded companion also says, in one sentence, what
changed that matters.

`profile.js` sums up each field:
- its kind: number, category, text, bool, time or id
- its nulls, distinct values and range
- the decimals its data carries
- whether it holds years
- a maximum more than 5× the next highest value, which is usually a typo

`derive.js` adds categories found inside other fields: the repeating parts of path-like text (`id[1]`), and the month and weekday of a date (`date.month`, `date.weekday`), or its year when there are over 60 months.
Totals by month say when the data covers only part of the first or last month.

## Views

A spec is the whole state of the picture, for example
`{ view: 'bar', x: 'country', y: 'population', agg: 'sum', scale: 'log' }`.

- **table** shows the rows, with optional `columns`, `sort` and `rowLimit`. Each number shows the decimals its data carries, and years show without separators.
- **bar** shows a category against a sum, average or count, with `topN` and an optional "other" bar.
- **line** shows a measure over time or over an ordered number.
  - Time axes tick on month or year boundaries.
  - `smooth: n` averages each point over the last n, and the legend says so. Days missing from the data are not filled from before them: the first day after a closure is its own value.
  - `split: field` draws one line per value of a category, up to six, with a legend key for each.
  - A line breaks where its data stops, and doesn't draw across the gap. A count is different: a day with no rows is 0, drawn as 0, and the legend says how many there are.
- **scatter** shows two measures against each other.

On bars, `agg: 'share'` draws the percentage of each category's rows that `where` keeps, such as each library's failure rate.
A category that keeps none is drawn at 0%. A condition that keeps all or none of every category's rows only picks which bars there are.

On bars, `versus: field` draws a second measure beside the first for each category, aggregated the same way.
The line under the chart names the category where the ratio between them is widest.
Bars are ranked by value, except hours, years, weekdays, months and dates, which keep their own order (`views/order.js`) unless only the highest few are shown.
`versus: 'the rest'` sets the rows `where` keeps beside all the rows it leaves out, by the same measure, and also gives both sides over all their rows, and each side's average of up to four other measures.
With no `x` (the x menu's "just the two sides") it draws two bars, one for each side, with their values on them.

`where` filters the rows, for example `[{ field: 'region', op: '=', value: 'Africa' }]`.
Its value may name another number (or time) field, to compare the two row by row: `{ field: 'removed', op: '>', value: 'added' }`.
`contains` finds text in upper or lower case.
A filtered view says which rows it shows under its title.
A filtered table grouped by a field shows each count beside the rows the group has in all, such as "12 of 16".
So do filtered count and share bars, where the text fits.

Each render returns a manifest of what was drawn, as numbers, set against what
the data holds:
- the drawn values;
- each line's ends, extremes and gaps;
- the bars and labels on screen, as rects in CSS px.

## Findings

`heal.js` checks the view in two ways.

**Look** (`bro.eye.audit` on the view): cut-off text, contrast and overlap. A cut-off table cell is mapped back to its column.

**Faithful** (the manifest against the data, and the chart's declared marks against the pixels with `bro.eye.marks`):

| finding | what it catches |
|---|---|
| `rows-hidden` | rows are left out and the page doesn't say so |
| `filter-unstated` | the view shows a subset of the rows and doesn't say which |
| `categories-dropped` | categories are left out with no "other" bar |
| `axis-cuts-data` | the axis cuts off some values |
| `marks-invisible` | a bar can't be seen on screen: too thin, or too close to the background |
| `labels-collide` | category labels overlap on screen, rotated or not, or a marked point's label covers a point or another label |
| `sum-means-nothing` | a price, rate or percentage is added up over rows |
| `sides-differ-in-size` | totals of the filtered rows are set beside totals of the rest, and one side has many more rows |
| `share-of-all` | a share is drawn with no filter to take it of, so every bar is 100% |
| `plot-squeezed` | category names take over half the chart's height; the fix turns the bars sideways |
| `labels-unreadable` | a label doesn't stand out from what's behind it |
| `marks-squashed` | three quarters of the bars fit in a sliver of the plot |
| `scale-set-by-outliers` | a few values far above the rest set a line's or scatter's scale; it names them |
| `log-unneeded` | bars within 8 times of each other are drawn on a log scale |
| `points-pile-up` | points land on top of each other |
| `highlight-missing` | a highlighted value isn't in the picture |
| `rounded-together` | different values show as the same number |
| `nothing-drawn` | no rows have both chosen fields |
| `filter-empty` | no rows match the filter; it names the fields that do contain the text asked for, and what the filtered ones hold |

Most findings come with a fix: a patch to the spec. **heal** applies every fix
it can, renders again, and repeats until no fix applies.

A control the person touches pins its key. A fix that would change a pinned
key is not applied: the finding says what blocks it (`blockedBy: ['pin:scale']`).
The fixed view is drawn small beside the person's, healed in its own strip, and
shown only if nothing is still wrong with it. It says what the person's view
hides, and **use this** adopts it.

## The companion

The companion is Qwen4 35B-A3B, run on the GPU through `bro.lm.loadHf`. Data
Lens looks for it at `DATA_LENS_MODEL` or `D:/models/qwen4-35b-a3b`, and loads
it on the first question. `companion.js` queues calls, and a JSON Schema
constrains each reply, so field names are always real ones.

**ask** (`ask.js`) answers a question with a view:
1. The model proposes a spec.
2. Data Lens draws and heals the view, then reports back what it drew, as numbers, and the findings the model's spec can change.
3. The model revises the spec, or answers from those numbers.

After five views, the model answers from what it has seen. Earlier views fold
down to their facts, so the prompt stays short. Findings about Data Lens's own
page are returned as `toolIssues`, not put on the model. A follow-up question
builds on the views before it.

Each sentence of the answer is tied to its evidence (`evidence.js`). The dates
and numbers in a sentence are looked up in what each view drew, allowing for
rounding ("about 668", "114.5 million"), and the view that holds most of them
is the sentence's. Clicking the sentence brings that view back, and clicking a
number that only another view showed brings back that one. A number or
date no view drew is marked as not read off any view, unless it is in the field
list, the notes or the views of the last three answers. The model's own
arithmetic passes when it follows from what the answer is about: a difference,
sum, percentage or multiple ("4x", "double") of two values it cites or that were
drawn for names in the same sentence, or the total of the numbers the sentence lists.
So does the sum of a run of bars it names (`spans.js`): "23:00–04:00 totals 1,356", with or without the last hour.

An answer also goes back when:
- a number written just after a name was drawn for another name
- it says "every" or "all of their" of a group whose count says otherwise, such as 12 of 16, or "12 of their 12" of one that has 16
- "faster than", "higher than" or "above" goes against the two numbers it compares
- it calls a name drawn as a bar "the most" or "the lowest" and another bar is
- it says "eight libraries" and then lists seven, or "nine never do" when seven are drawn at 0
- it says "every other is at 5 or below" and one drawn isn't
- it says "more than the next two combined" and their bars add up to more
- it says a group "accounts for" a percentage that is the rate within that group
- its view keeps a filter from the question before that nothing mentions

What fails goes back to the model once; what still fails is marked. Explore
captions and watch notes are held to the same checks, filters aside. Other claims
made in words ("flips the pattern") are not checked.

**notes** (`notes.js`) are counted from the rows on loading, without the model,
and listed under "odd in the data". A click opens the view that shows one, and
the companion reads them with every question. There are two kinds:
- a value of a category with no rows for five or more days on which the others have some
- a row whose number is over five times any other in its group, such as one mug priced 950 among mugs at 9.5

**explore** (`explore.js`) works in three steps:
1. The model proposes six different views of the data.
2. Each view is drawn and healed in its own card, and cards Data Lens still finds wrong are dropped.
3. The model captions each remaining card from the numbers it drew, and marks the dull ones.

## For agents

`window.__LENS` runs the same loop. Call it from a headless script, or on a
running app with `bro-ctl eval`.

```js
__LENS.load(text | { path })   // ingest, profile, pick a view; returns report()
__LENS.sample('cities' | 'shop')
__LENS.watch(path)             // load and watch; returns { check(), stop() }
__LENS.report()                // { spec, pins, manifest, findings, alt, altRejected }
__LENS.set(patch, { pin })     // change the spec; pin: as the person would
__LENS.fix(id)                 // apply one finding's fix
__LENS.heal()                  // apply fixes until none apply; { steps, findings, spec }
__LENS.unpin()
__LENS.ask(question)           // Promise of { answer, spec, rounds, toolIssues }
__LENS.explore()               // Promise of { cards }
```
