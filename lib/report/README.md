# lib/report: a table and questions, a finished report

```js
import { report, compare, trend, relate, share, spread } from '/lib/report/index.js';

const r = report(visits, {
    title: 'Waiting at four clinics',
    columns: { wait: { label: 'Waiting time', unit: 'min', better: 'lower' } },
    questions: [compare('wait', 'clinic'), trend('wait', 'day', { every: '1mo' })],
    claims: ['Waits are longer in Harbour than in Mill Lane.'],
    about: 'All walk-in visits in March, as reception timed them.',
});
print(r.text);                      // all of it, to read
print(r.review().text);             // what a careful reader would object to
document.body.append(r.element);    // the page, its figures live
r.save('waiting.pdf');              // or .pptx, .html
```

Each question becomes a figure ([lib/figure](../figure/README.md)), a headline and a sentence computed from the data, a
table, cautions, and how it was worked out. [apps/reports](../../apps/reports/README.md) has three reports.

## Questions

| | Answers | By |
|---|---|---|
| `compare(value, by, { of: 'mean' \| 'median', order })` | does a number differ between 2 to 20 groups | Welch's tests; for medians, dealing the values out anew |
| `share(column, { by, is, said, order })` | what share is so, and does it differ between groups; `is` the value counted, `said` how a sentence has it ("came") | chi-square or Fisher's test; Wilson's and Newcombe's intervals |
| `trend(value, over, { every, reduce, season, label })` | does a number change over time; `every` `'1w'`, `'1mo'`..., `reduce` `'mean'`, `'sum'`, `'count'` (`value` may then be null), `season` `'month'`, `'weekday'`, `'hour'` or how many times make a round | a straight line, its interval widened as neighbouring times are alike |
| `relate(value, other, { given, step })` | does a number go with another, the columns `given` taken into account; `step` is the change told of | least squares, errors that allow for uneven spread (HC3) |
| `spread(value)` | how one number is spread | quartiles; the median's interval by ranks |

All take `id`, `question` and `headline`, words of your own; a headline is reviewed as a claim is.

## Options

`title`, `subtitle`, `author`, `date`, `intro`, `about` (where the data come from), `claims`, `questions`, and:

- `columns`: for each `{ label, unit, better: 'higher' | 'lower', words, more, less }`. `words` are other names claims may use for it, `more` and `less` words that say which way it goes (`less: ['colder']`).
- `design`: `'observed'`, or `{ randomised: 'arm' }` when chance decided the groups of that column. Only then may a claim say why.
- `subject`: a column that says which rows are of one person or thing. `compare()` averages these first; other questions caution.
- `rows`: what a row is, as `'visit'`.

## How sure

Every estimate has its 95% interval. All tests of a report are adjusted together (Holm), and a finding is *clear* when its
adjusted p is under 0.05; else the sentence says that the data do not settle it, and what range fits them. Pairs among several
groups are adjusted among themselves, and their intervals widened. Rows left out, few rows, skewed groups, single rows that
carry a line, bent relations and answers that change once other columns are taken into account are said as cautions.

`r.findings` (or `r.finding(id)`) have the numbers: `estimate`, `low`, `high`, `p`, `adjusted`, `clear`, `groups`, `pairs`,
`table`, `cautions`, `figure`, `headline`, `sentence`.

## Review

`r.review()` is a list of `{ fault, severity, what, where, remedy }`, worst first, with `ok` (no errors) and `text`. While there
is an error `pdf()`, `slides()`, `html()` and `save()` throw; with `anyway: true` they write the report with the refused claims
struck through and why. Claims, titles and headlines are read; introductions only for causes and certainty.

| Fault | A claim that |
|-------|--------------|
| `contradicted`, `unsettled` | says the opposite of what the numbers show, or what they leave open |
| `no-difference` | takes "none was found" for "there is none", without a margin (`within`) the interval keeps to |
| `cause`, `certainty`, `every` | says why of observed data; says it is proven; speaks of every single one from averages |
| `number`, `points` | quotes a number that is not the finding's, or is another group's; takes percentage points for percent |
| `unread` | cannot be read, or does not say which finding it is about |

A claim is a sentence, or `{ text, from, says }`: `from` the finding's `id`, `says` one or a list of `{ more, than }`,
`{ most }`, `{ least }`, `{ rises: true }`, `{ falls: true }`, `{ unclear: true }`, `{ same: true, within }`, `{ states: true }`;
`between: [a, b]` makes `unclear` and `same` of two groups alone. Words are read
by rule, in English: a plain sentence about one thing is read, one with several clauses is best given `says`.

The other faults are of the data and figures: the cautions, `lib/frame`'s high warnings about the columns used, repeated rows, and
what `fig.check()` finds.

## Output

`r.element`, `r.pdf({ path, size, margins, dpi })`, `r.slides({ path })`, `r.html()`, `r.save(path)`, `r.text`, `r.toJSON()`.
`r.document()` is a [lib/prose](../prose/README.md) document, to be edited or shown by its editor;
`document({ src: (finding) => address })` puts pictures in it. `r.setClaims(list)` changes the claims alone.

`page.js` puts any lib/prose document with lib/figure's figures on the same page: `pageOf(doc, figures)` the element, `fileOf(doc, title)` the HTML, `printOf(doc, figures, { path, title })` the PDF.

## Files

`index.js` the questions and the report; `context.js` the columns and what a finding is; `groups.js` and `lines.js` the answers;
`words.js` numbers as sentences have them; `claims.js` and `review.js` the review; `page.js` and `slides.js` the output.

Tests: `lib-tests/test_report.js`, `apps/reports/tests/`.
