# Data

Opens tables, says what is odd in them, and works on them in steps. A step is
filled in (**Add step**: keep rows, add a column, join, summarise, cross table,
sort and more) and written into a program, which **Code** shows under the table:
every table, figure and finding on the page comes from running it, and it can be
changed by hand.

```js
const orders = data.open('orders.csv');
const cities = data.open('cities.parquet');

// Returned orders are no sales.
const paid = data.step('Paid', orders, (t) => t.filter('status == "paid"'));
const named = data.step('With the city', paid, cities, (t, c) => t.join(c, { on: 'city_id', how: 'left' }));

data.figure('Sales by city', named, { x: 'amount', y: 'city', mark: 'bar' });
```

A step has a name, the tables it works on, and a function that is given them
and answers with a table. Its verbs and expressions are
[lib/frame](../../lib/frame/README.md)'s, a figure's spec is
[lib/figure](../../lib/figure/README.md)'s. The comment above a step is its note.
Also in reach: `col`, `when`, `literal`, `call`, `frame`, `stats` (all of
lib/frame), the marks and `transform` of lib/figure.

## What it opens

CSV and TSV, JSON and JSON lines, Parquet, Arrow, .brotable, workbooks (.xlsx,
.xls, .ods; the names are taken from the first row that looks like them), and
maps (GeoJSON, TopoJSON, shapefiles, KML, GPX, FlatGeobuf, GeoParquet), of
which the properties are shown with each shape's kind, `lon` and `lat`.
`'sales-*.csv'` or a list of paths is one table, with a column `file`. Files
dropped on the page are opened; several that differ in a number only become one
table.

Tables are held in memory, a typed array for each column, so memory is the
limit to their size. Files over 3 MB are read in a worker, and steps on 200,000
rows and more are done by workers, save functions of a row. Over a million rows, a column's profile is of a sample
of a million, and says so.

## What it shows

- **Under each column's name:** how its values lie, its likely type, the share
  that is empty, how many problems it has, and the table it leads to.
- **Column:** the same at length, with what each problem can be met with.
- **Table:** what the step did, with its code, which can be changed or removed: rows gone or made,
  columns new or gone, values lost, how a join matched, and what else a filter
  changed (`the mean of price went from 40 to 62`).
- **Problems:** findings of all tables, the grave ones first; what a later step
  has mended stands at the end and is not counted. "It is fine" asks why, and
  writes `data.accept('orders.amount', 'outliers', 'why')`. What is pressed to
  mend one goes on from the fixes made before, so that the last table has them
  all. "Correct…" asks what the few values that are no date, or no number,
  should be.
- **A cell**, double-clicked or typed on, asks what its value should be, there
  or wherever the column says the same.
- **Results:** the figures the program draws, and the answers to what it asks.

Beside each step in the program stands its effect. Only steps whose text, or
whose input, changed are done again. A program opened from a file is shown
first and runs when Run is pressed: it is code.

Ctrl+Enter runs, Ctrl+S saves the program, Ctrl+O opens tables.

## Questions

**Ask** in the header, and "What goes with it" under a column, write one of these:

```js
data.compare('Do the storehouses differ?', orders, 'amount ~ storehouse');
data.related('What goes with the amount', orders, 'amount');
data.model('What makes the amount', orders, 'amount ~ pieces + (1 | customer_id)');
```

Two chosen columns are compared: a number, or a kind, by groups. Two numbers,
or more columns, make a model of the first number by the others. `related`
without a column says which columns go together. The answers are
[lib/stats](../../lib/stats/README.md)'s: first a sentence, that something is found
or that the data do not settle it; then a figure, the size of the effect and
what is doubtful; the method on request. What the data do not fit is not
answered, with the reason, and the program goes on.

## Checks

Those of lib/frame's `profile()`, and:

| kind | |
|---|---|
| `unmatched`, `keys written differently` | rows that found nothing to join, and whether it is only case, spaces or zeros in front |
| `many to many`, `rows multiplied` | a key that is repeated on the right, with what it does to a sum |
| `doubled rows`, `files overlap`, `repeated key` | rows that are there twice |
| `values lost`, `infinite`, `empty` | what a cast or a division did |
| `units`, `units summed` | amounts in several units: in the text (`12 kg`, `3 lb`), by a column that names the unit or currency, or by numbers of one group, or a clump of them, that lie a known factor apart |

They say what to look into, not what is right.

## Export

A table is written as .parquet, .csv, .tsv, .xlsx, .json, .jsonl, .arrow or
.brotable, with `<file>.provenance.json` beside it: the files it is from with
their SHA-256, how each column was read, each step's note, code and effect, the
findings that stood, and the program. A workbook has the same on a second
sheet. `remake(new Data(), 'x.parquet.provenance.json')` of `provenance.js` makes
the table again and says whether it is the same, and which source changed.

## For programs and agents

On the page `data` is a global (`agent.js`), so `bro-ctl eval` can ask
`data.describe()`, take `data.step('Paid', 'orders', (t) => t.filter(...))`, and
read `data.check()`. Tables go by their names, every step is written into the
program, a step that fails is taken back, and every answer is text.
`data.compare('By city', 'Paid', 'amount ~ city')`, `related` and `model` answer with the
sentence and all it rests on.

Without the page:

```js
import { Data } from '/app/session.js';
const data = new Data({ root: 'D:/tables' }).run(code);
console.log(data.describe()); console.log(data.check().text);
```

## Files

| file | |
|---|---|
| `session.js` | `data`: opening, steps, figures, questions, running a program, what is kept between runs |
| `scan.js` | the program as text: its calls, what each uses, putting steps in |
| `worker.js` | large files read off the page, by lib/frame's `open.js` |
| `about.js` | profiles, and keys between tables |
| `effect.js`, `checks.js`, `units.js` | what a step did, and what may be wrong |
| `forms.js` | a step filled in instead of written |
| `remedies.js` | steps, figures and questions written for you |
| `provenance.js` | writing a table with where it is from, and making it again |
| `head.js`, `panels.js`, `main.js`, `agent.js` | the page |
| `samples.js` | the examples, made up here |

`bash scripts/validate.sh apps/data` runs the tests.
