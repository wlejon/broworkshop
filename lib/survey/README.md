# lib/survey: asking people well, and reading the answers

```js
import { survey, judge, Answers, give, savePaper, howMany, rake, read, saveReport } from '/lib/survey/index.js';

const s = survey(text);                                    // a questionnaire, of a text or in code
for (const f of judge(s).findings) print(f.sentence, f.remedy);
print(howMany({ margin: 0.05, rate: 0.4, population: 4000 }).sentence);

const answers = new Answers(s, { path: 'answers.json', how: 'random', invited: 1200, population: 4000 });
const at = await give(answers, { to: 'home' });            // print(at.url); at.close()

const w = rake(answers, { age: { 'Under 30': 0.25, '30 to 59': 0.45, '60 or older': 0.3 } });
const found = read(answers, { weights: w, by: 'age' });
print(found.text);                                         // each question, what may be concluded, what may not
saveReport('report.pdf', found);
```

`examples/library.js` and `examples/box.js` are two questionnaires with answers made from a seed by rules
written in them; the tests hold what is read against those rules.

## Asking

```
# The library and you
about: Hill Street library asks its members about hours and rooms.
asker: Hill Street library
anonymous: 5

## Your visits
visits. How many times did you come to the library in the last 4 weeks?
must
( ) Not at all
( ) Once or twice
( ) 3 times or more

uses. What did you do there?
if: visits is not "Not at all"
[ ] Borrow books
[ ] other: Something else
[ ] alone: None of these
```

`name. words` begins a question, `> words` is something to read. Below a question stands how it is answered:

| Kind | Written |
|------|---------|
| `choice`, `many` | `( )` and `[ ]` lines; `other:` with own words, `alone:` goes with no other answer; `choose: at most 3` |
| `scale` | `scale: agree`, `satisfied`, `good`, `likely` (5 places; also `agree 4` or `7`), `important`, `much`, `often`; `scale: Bad \| Fair \| Good`; `scale: 0 to 10 \| Not at all \| Completely`; `none: Don't know` |
| `grid` | a scale and `- rows`; `- reversed: a row that points the other way` |
| `number` | `number: 16 to 100 years`, `with decimals` |
| `text` | `text: 3` (lines) |
| `rank` | `rank: 3` (how many places) and `- items` |
| `pairs` | `pairs: 6` and `- items`: which of two, 6 times |
| `best` | `best: 4 at a time, 6 times` and `- items`: most and least of a few (MaxDiff) |
| `cards` | `cards: 3 at a time, 8 times`, `- Price: 10 \| 14 \| 18`, `neither: None of them`: offers to choose from (conjoint) |

Any question may have `help:`, `if:`, `stop if:`, and the words `must`, `shuffle` and `background` (it says who someone is).
A condition is `visits is "Not at all"`, `uses has "Borrow books"`, `age at least 65`, `hours not answered`, joined by `and`, `or`,
`not` and brackets. A part (`##`) may have an `if:` too. In code it is `survey({ title, sections: [{ title, if, questions: [{ id, text,
kind, options, ... }] }] })`, with the names in `ask/survey.js`. `writeSurvey(s)` gives the text again.

`pairs`, `best` and `cards` come in 12 versions, in which everything is seen about equally often; each person gets one.

`judge(s)` gives `{ findings, length, ready, sentence }`. A finding has its `question`, a `severity` (`fault`, `warning`, `note`), a
`sentence` and a `remedy`. Its kinds: `leading double vague choices scale negative absolute presumes hypothetical memory hard
order anonymity branch length about`. They go by English words and are signs, not proof. Lengths are rules of thumb, good to
about a third.

## Giving

`give(answers, { to, port, until, most, onAnswer })` serves the questionnaire as plain HTML forms without script. `to: 'here'` (the
default) is this machine alone, `'home'` the home network: other addresses are refused, and the page comes without encryption.
Either needs the `net` permission in the app's `bro.json`. The link has a word in it that nobody guesses. What a
person fills in travels in their own form and is kept when they send the last page. What is left open is mentioned once a page.

`answers.invite(n)` gives codes, each good for one answer through `at.link(code)`; `answers.waiting()` says which have not been used.

`savePaper('paper.pdf', s, { version })` is the paper; `answers.add(typed(s, lines, { version }), { from: 'paper' })` takes in what came back,
typed by the small numbers beside the boxes (`visits 2`, `uses 1 3`, `staff 4 5 - 0`; `give/paper.js` lists them).

## Anonymity

With `anonymous: 5` people are told so before the first question, and:

- a row holds the answers alone, without name, code, time or address, at a place in the file that chance picks;
- nothing is read while fewer than 5 have answered, and no group of fewer than 5 is shown, nor the next smallest when it would
  give the first away;
- e-mail addresses, telephone numbers and links are taken out of examples in own words. Names are not found.

`answers.singledOut()` says how many people their background answers point to, and `answers.release()` gives rows that may be passed
on. The file itself holds every row: whoever has it can count what the library does not show, and with codes it holds which of
them were used.

## Sampling

| | |
|--|--|
| `howMany({ margin, rate, population, groups })`, `marginOf(n)`, `forDifference(a, b)`, `forChoices(question)` | how many are needed, and how sure a number is |
| `draw(people, n, { seed, by })` | who to ask, by chance; `by` gives each group its share |
| `rake(answers, targets, { most })` | a weight for each row so that several groupings have their known shares; `design` is what it costs. Make it anew when answers have come |
| `nonresponse(asked, answered, { share })` | whether groups answered unequally, and where a share lies whatever the others think |

## Reading

`read(answers, { weights, by, money, themes })` reads every question; each part can be had by itself:

| | |
|--|--|
| `table(answers, id, { weights, by })` | shares, means and their 95% ranges, groups and whether they differ |
| `reliability(answers, id)` | whether the rows of a grid measure one thing (Cronbach's alpha), and which do not fit |
| `ranking(answers, id)` | pairs (Bradley and Terry) and bests and worsts: how often each would be taken from among all, and which are not told apart |
| `offers(answers, id, { money })` | cards: the worth of each value, how much each property matters, worths in money, `would([offers])` for shares among offers |
| `themes(answers, id, { themes: { Noise: ['loud', 'noise'] } })` | own words grouped by the words in them, with examples |
| `figureOf(part)` | a figure of `lib/figure` |

Ranges allow for weights, and for how much of the `population` answered. Comparisons in `read` are held against how many were made
(Holm); `test.sure` is the outcome. Choices are fitted as if all people had the same worths, with errors by person.

`may` and `mayNot` follow from `how` people were found (`random`, `everyone`, `open`), how many answered and what each kind of
question can tell. `report(found)` is HTML; `saveReport(path, found)` writes `.pdf .html .xlsx .ods .json .txt`.

What does not fit throws a `SurveyError`: `why` in a sentence, and every fault in `faults`.

## Files

`ask/` the questionnaire: `survey.js text.js condition.js design.js wording.js length.js`. `give/`: `page.js server.js paper.js answers.js
anonymity.js`. `sample/`: `sample.js weights.js`. `read/`: `tables.js scales.js choices.js open.js conclude.js report.js`.

Tests: `lib/survey/tests/test_ask.js`, `test_give.js`, `test_sample.js`, `test_read.js`.
