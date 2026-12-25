# lib/stats: questions answered in a sentence

```js
import { compare, related } from '/lib/stats/index.js';

const a = compare(t, 'mpg ~ am');
a.sentence;     // "mpg is 7.2 higher for 1 than for 0: 24.4 against 17.1 on average (95% interval ...)"
a.text;         // with the size of the effect, cautions, the method and what it takes for granted
a.figure();     // of lib/figure
```

Data are what `lib/frame` takes (a table, rows, columns). The tests and fits are `lib/frame`'s; here are the choice
between them, their assumptions looked at, effect sizes with intervals, and the words. Names in formulas may be
expressions: `'log(price) ~ city'`.

| Call | Answers |
|------|---------|
| `compare(t, 'value ~ group', { test, pair, level, anyway })` | whether a number or a kind differs between groups |
| `regress(t, 'y ~ a + b', { errors, level, anyway })` | one column by others: least squares for a number, the odds for yes and no (true/false, 0/1) |
| `mixed(t, 'y ~ a + (1 \| subject)', { level })` | the same for a number, where several rows are of one subject |
| `related(t, { target, columns })` | what goes with a column, or which columns go together |
| `resample(t, 'income ~ city', median, { times })` | any statistic of a column, or its difference between two groups, by drawing the rows again |
| `power(kind, { ... })` | how many are needed, how likely a study is to see an effect, or how small a one it sees; kind `means pairs groups shares correlation` |

## Which test

`compare` of a number takes Welch's t test for two groups and Welch's analysis of variance for more, with Games and
Howell's intervals for each two. Where a group has fewer than 30 values that lean far, or one of three and more has no
spread, it goes by ranks: Mann-Whitney, or Kruskal-Wallis with Dunn's test by Holm's method. `test` asks for one: `'welch'`, `'student'`, `'anova'` (with Tukey and Kramer's
intervals), `'ranks'`, `'ks'`. `pair: 'subject'` compares the two values of each subject, by the paired t test or signed ranks.

A kind goes by chi-square where every cell expects enough rows, else by Fisher's test (two by two) or by dealing the
rows out anew. `test` is `'chi2'`, `'fisher'` or `'dealt'`.

`regress` goes over to errors that hold for an uneven spread when Breusch and Pagan's test finds one.

## The answer

`sentence`, `p`, `clear` (p under 0.05), `estimate`, `low`, `high`, `n`, `effect` (`{ name, value, low, high, text }`), `cautions`,
`method`, `table` (text), `text`, `figure(options)`, and for models `coefficients` and `diagnostics()`, a figure of the errors.
`assumptions` are `{ what, holds, text }`: `holds` is null where the data cannot tell, as with rows that are not
separate subjects. When p is not under 0.05 the sentence says that the data do not settle it, and what is still possible; it never says that there is no
difference. No sentence says that one thing causes another.

## Refusals

A question that the data do not fit throws a `Refusal`; its `why` says what is wrong and what to do instead: groups
without spread, one column made from others, a column that parts yes from no completely, too few expected counts for
an asked-for chi-square, an analysis of variance over groups of unequal size and spread, subjects with one row each. `anyway:
true` answers the last-resort ones all the same (chi-square, `student` and `anova`, a complete parting).

## Notes

- Every distribution's tail is worked out by itself, so small p-values keep their digits: `studentizedRange`, `noncentralT`, `noncentralF` and `noncentralChi2` here (`distributions.js`), the others in `lib/frame`.
- `mixed` has one random intercept, by restricted likelihood with Satterthwaite's degrees of freedom; no random slopes.
- `related` puts all pairs on a scale from 0 to 1: Spearman's correlation, or tenths of one column where the relation turns; the share of the ranks' variance a kind accounts for; Cramér's V corrected for chance. Its p-values are adjusted for all pairs. Of more than 20,000 rows it looks at 20,000. `left` names the columns left out and why.

Tests: `lib-tests/test_stats.js`, against published results.
