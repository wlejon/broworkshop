# lib/frame: tables, queries and statistics

```js
import { readTable, linear } from '/lib/frame/index.js';

const t = readTable('sales.csv');
print(t.profile().text);                                   // what to know before trusting it
const by = t.filter('qty > 0').groupBy('city', { year: 'year(day)' })
            .agg({ sales: 'sum(price * qty)', mid: 'median(price)' }).sort('sales desc');
print(by.text());                                          // the rows, laid out
print(linear(t, 'price ~ qty + city').text);
figure(by, { x: 'year', y: 'sales', color: 'city' });      // lib/figure takes a table or query as it is
```

`demo/` does this to a CSV with faults in it.

## Tables

`frame(data)` takes rows, `{ name: values }`, a `bro.table` or a `bro.geo` layer. A table has `rowCount`, `schema`,
`columnArray(name)`, `column(name)`, `get(i, name)`, `row(i)`, `rows(n)`, `text(n)`, `notes`, and can be looped over.

| Type | Held as | Missing |
|------|---------|---------|
| `f64` `f32` | typed array | NaN |
| `i32` | `Int32Array` | -2147483648 |
| `bool` | `Uint8Array` | 255 |
| `string` | places in a dictionary of the texts there are | -1 |
| `date` | milliseconds since 1970, UTC, in a `Float64Array`; `day` when there is no time of day | NaN |

There is no 64-bit whole number: those past 2^53 are read as text, so no digit is lost. NaN and missing are one.

## Reading and writing

`readTable(path)`, `await loadTable(path)`, `parseTable(bytesOrText)`; `writeTable(t, path)`, `formatTable(t, format)`.
CSV, TSV, JSON, JSON lines, Arrow (stream, file, Feather 2), Parquet, `.brotable`; `.gz` over the text ones.
`fromSQLite(db, sql, ...params)` and `toBroTable(t)` reach the engine's own stores.
`readBytes(pathOrBytes, 'geometry')` gives the cells of a Parquet column of bytes, a `Uint8Array` for each row or null; in a table such a column is text, and `notes.warnings` says so.

`t.notes` says what was made of a file: `types[name]` is `{ type, why }`, `problems` are faults of the file (uneven
rows, two columns of one name), `warnings` are readings to doubt (dates that may be day or month first).
A column whose cells do not all fit one type stays text, and `why` shows the odd cells and where they are.
`types: { zip: 'string', price: 'number' }` settles it; also `delimiter header missing dayFirst commaIsDecimal skip maxRows`.
Digits with zeros in front stay text. Blank lines are no rows, nor are those with nothing between their commas. A title above the names of
the columns is left out unless `header` or `skip` is given (`notes.above` has it), and so is a last row called a total that is the
sum of the others (`total: true` keeps it). Where one column has decimal commas, `1.200` in another is 1200. `warnings` tell all this.
Spaces about a text are dropped unless it is in quotes.

`scan(path)` is a query whose file is read when it is asked: of Parquet only the columns used, of CSV only those parsed.
Nested Parquet and Arrow columns are left out and named in `notes.problems`.

`openSource(path)` of `/lib/frame/open.js` reads all of these and spreadsheets and maps as well (`KINDS` are the endings, for a file
dialog); `*` in the file's name takes several files as one table. `notes.files` says which.


## Queries

Verbs give a `Query`, which is not carried out until something of it is read, and then once. `explain()` shows its plan:
filters go ahead of sorts and joins, columns nobody uses are not computed, and runs of filters, derived columns and
a grouping become one compiled loop.

`await q.collect({ workers: 6 })` leaves the page free: from 200,000 rows on, those loops are spread over workers, and
a sort, join, window, pivot or grouping with medians is done by one. On the page stay reading the source, functions of a
row or a group, and putting the columns on shared memory, which is a copy. Reading `rowCount` or a column of a query
that was not collected carries it out there and then, on the page.

Where a page or worker may not make code from text (`new Function`), its loops are interpreted: the same answers, slower.
Workers that may not are given no loops when the page may, and `notes.workers` says so. `interpretLoops()` asks for it anywhere.

| Verb | |
|------|--|
| `filter(e, ...)` `derive({ name: e })` `select('a', { new: 'old' })` `drop` `rename({ old: 'new' })` `cast` | a function of the row works too, slower |
| `groupBy(keys).agg({ name: e })` `agg` `countBy` | `count sum mean min max sd variance first last median quantile(x, p) nunique mode skewness kurtosis corr(x, y) mad iqr texts`, or a function of the group's table |
| `window({ name: e }, { by, order })` | `lag lead diff pct_change cumsum cummean cummin cummax rank dense_rank row_number percent_rank ntile ffill bfill interpolate ewm first_value last_value`, `rolling_mean(x, 7)` or `(x, '7d')` with `sum min max sd median count`, and any aggregate |
| `sort('city', 'price desc')` `slice` `head` `tail` `distinct` `sample({ n, fraction, seed, by, replace })` | missing values sort last |
| `join(other, { on, how, suffix, validate })` | `inner left right outer semi anti cross`, and `asof` with `by direction tolerance`; `notes.joins` says what matched, and whether keys were repeated |
| `pivot({ index, columns, values, agg, fill })` `unpivot({ keep, names, values })` | |
| `resample({ time, every: '1w', by, agg, fill })` | `fill` puts in the spans without rows: a value, `'missing' 'ffill' 'bfill' 'interpolate'` |
| `concat` `dropMissing` `fillMissing({ qty: 0 })` | |

### Expressions

`'price * qty > 100 and city in ("Oslo", "Bergen")'`, or `col('price').mul(col('qty')).gt(100)`. In a verb a text is an
expression and a text value goes in quotes inside it. A name with spaces goes in backticks.

Operators: `+ - * / % **`, comparisons, `and or not`, `in`, `between a and b`, `like "a%"`, `is null`, `test ? a : b`.
Dates compare with `"2024-05-01"`. `functions` lists what may be called; `date_trunc(d, "1mo")`, `extract(s, "(\\d+)")`,
`contains`, `coalesce`, `round`, `days_between` are among them. Spans of time: `15m 1h 7d 1w 1mo 1q 1y`.

A comparison with a missing value is neither true nor false, so neither `x > 1` nor `not (x > 1)` keeps it.
Aggregates leave missing values out; a sum of nothing is missing.

## profile()

`t.profile()` is `{ rows, columns, duplicates, related, warnings, text }`. A warning is `{ kind, column, level, message,
rows }`, level `high` or `note`. Kinds: `missing empty constant 'nearly constant' id sentinel outliers negative 'piled up'
infinite 'numbers as text' 'dates as text' 'mixed types' spelling spaces blank encoding 'nearly unique'
'suspicious dates' 'gap in time' duplicates 'same information' reading`.

`oneWay(t)` of `/lib/frame/oneway.js` mends two of these: `{ table, changed }`, with one spelling for words that differ only in capitals
or spaces, and with the few dates written another way read where only one day can be meant. `changed` is a list of `{ column, from, to, rows }`.

## Statistics

Lists are arrays, typed arrays or columns; missing values are left out. Tests take lists, or a table and
`'value ~ group'`. Each answer has its numbers by name, `p`, `warnings` and `text`.

| | |
|--|--|
| Summaries | `describe quantile median mean sd` `correlation(x, y, { method })` `correlations(t)` |
| Tests | `tTest anova` (both Welch's too) `mannWhitney signedRank kruskal chiSquare fisher ksTest shapiro ljungBox pairwise adjust proportion` |
| How sure | `meanInterval`, `bootstrap(x, statistic)` (BCa), `permutationTest` |
| Models | `linear` (`errors: 'HC3'`), `robust` (Huber, bisquare), `logistic`, `glm` (gaussian, binomial, poisson, gamma), `ridge lasso penalized` (cross-validated), `compare`, `score`, `split`, `auc` |
| Smoothing | `density`, `loess`, `movingAverage`, `decompose` (STL), `smooth` (exponential smoothing with `forecast`), `autocorrelation`, `findPeriod` |
| Many columns | `kmeans chooseK dbscan hierarchy silhouette pca` |
| Distributions | `normal studentT chiSquared fDistribution gammaDistribution betaDistribution binomial poisson`: `below above at beyond density` |

Formulas: `'y ~ a + log(b) + city + a:city'`. Terms are parted by `+` and are expressions, so `a * b` is a product; `a:b` is an
interaction, `+ 0` leaves the intercept out. A model has `coefficients`, `predict(table)`, `notes` and `text`.

What is random takes a `seed` and is the same each time.

## Files

`column.js` columns; `dates.js`; `expr.js` expressions, `compile.js` their loops, `interpret.js` those without `new Function`; `table.js` verbs, `execute.js` the plan and
its carrying out, `parallel.js` and `worker.js`; `keys.js group.js window.js join.js reshape.js` the work; `io.js` with `csv.js
arrow.js parquet.js bytes.js`; `open.js` and `geoparquet.js`; `profile.js oneway.js`; `summary.js distributions.js hypothesis.js bootstrap.js linalg.js regression.js smooth.js
cluster.js random.js` statistics.

Tests: `bro-headless lib-tests lib/frame/tests/test_query.js`, and `test_io test_workers test_profile test_stats` beside it.
`bench_native.js` there times joins, sorts and pivots against `bro.table`'s own.
