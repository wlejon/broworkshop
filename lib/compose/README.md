# lib/compose: writing music by code

Over `bro.score` (`docs/score-api.js` in bro), which holds, checks, plays and draws the piece.

```js
import { Sheet, chords, figure, hands, line, review, report, interpret } from '/lib/compose/index.js';

const time = '3/4', harmony = chords('G | Em | C | D7 | G/B | Am7 | D7 | G', { time });
const tune = line(`(D5:4 B4 G4 | B4:2 E5:4) | (E5:4. D5:8 C5:4 | A4:2.) |
    (D5:4 G5 B5 | A5:2 G5:4) | (F#5:4. E5:8 C5:4 | B4:2.)`, { time });

const s = new Sheet({ title: 'Air', key: 'G', time, tempo: 92, parts: ['Flute', 'Harp'] });
s.put('Flute', tune).put('Harp', figure(hands(harmony), 'waltz'));
s.dynamics('Flute', '1 mp; 4 < 6; 6 f; 6.2 > 8; 8 p').symbols('Flute', harmony);

const score = s.score();
console.log(report(review(score)));
score.play({ performance: interpret(score, { rubato: 0.8 }) });
```

## Lines and sheets

`core.js`. A `Line` is notes in exact time without bar lines; every method gives a new one. A
`Sheet` puts lines into parts by bar and beat as printed, and `score()` makes the bars, ties and
rests.

| Call | What |
|------|------|
| `line(text, { time, upbeat })` | `(D5:4. E5:8) F#5+A5:2* r:4 G5@trill`; a length stays until the next; `8t` a triplet eighth, `2+8` tied; `time` checks each bar between the `\|` |
| `up`, `along(key, steps)`, `mirror`, `backwards`, `stretch`, `cut`, `then`, `times`, `with`, `words` | what a `Line` can do |
| `chords('G \| Em C:2 \| V7/V', { time, key })` | harmony: `[{ at, length, chord, roman }]`, a bar between bars, shares after `:` |
| `sheet.put(part, line, { bar, beat, staff, voice })` | |
| `sheet.dynamics(part, '1 p; 5 < 8.3; 8.3 f')`, `words`, `pedal`, `symbols`, `about(bar, { time, key, tempo, repeat, rehearsal })` | marks; the part `'*'` is all of them. A time or key holds from its bar on, and may be said after the lines are put |
| `drums({ hat: 'x x X x', kick: 'x . . .' }, { unit, times, voices })` | a line for a part of drums; `X` is hard, `r` a roll |

## Making

| Call | What |
|------|------|
| `plan({ form: 'ABA', key, phrase, coda })` | sections, their keys, what each bar of a phrase is for, cadences, and `energy` for every bar |
| `progress({ key, count, cadence, colour, seed })`, `harmonise(melody, { key })` | chords that lead to a cadence, or that fit a tune |
| `lead(harmony, { ranges, melody, place, rhythm, key })` | voices under (or about) a melody; with `rhythm` all move with it, and sing its words. Parallels it finds are searched out again, and so is what `check(lines)` finds: `(lines) => parallelsOf([melody, ...lines], { time, parts })` asks bro.score's own checker |
| `suspend(line)`, `strike(line, 'x* . x> -')`, `doubled(line)` | held over, in a rhythm, in octaves |
| `hands(harmony)`, `figure(hands, 'alberti' or '0 1 2 3 2 1')` | an accompaniment; `FIGURES` has the names |
| `sing({ ideas, harmony, key, energy, low, high })` | ideas strung into a melody with one summit; `fit`, `vary` and `contour` are its parts |
| `counter(melody, harmony, { low, high, step })` | a line that moves while the other rests |
| `suits(line, instrument)`, `whoFor(line, instruments)`, `placed`, `carry(instrument, pitch)`, `balance(score)` | who can play it, in which octave, and whether it is heard |
| `breathe(line, instrument, tempo)` | breath marks before the air is gone |
| `fretting(score, part, { tuning, capo })`, `fingered(score, part)` | a string, fret and finger for every note of a guitar, and what no hand can do; the fingers written in a copy |

### Working an idea out, and long forms

| Call | What |
|------|------|
| `develop(idea, key, 'a up:1 inv head:3.seq:-1x3 liq:3')` | words in time, operations joined by points: `up`, `inv`, `back`, `aug`, `dim`, `head`, `tail`, `seq:stepsxtimes`, `liq` (`OPERATIONS`); `fragment`, `sequence`, `liquidate` are functions too |
| `divide(line, key, unit)` | the tune in running notes |
| `rekey(line, from, to, octaves)` | the same degrees in another key or mode |
| `occurrences(score, idea)` | where it is, moved, upside down, faster or slower |
| `weave(lines, harmony, { voice, from, to, rhythm, low, high })` | one more voice among the others for a stretch; lines and `chords(..., { key })` run from the beginning of the piece, `joined` puts harmonies in a row, `laid` a line in its place |
| `sonata({ key, first, bridge, second, development, ... })`, `variations({ key, bars, count })` | plans as `plan` gives them; `at(name)` finds a section |
| `answer(subject, key)`, `strettos(subject)`, `invertible(upper, lower)` | what a fugue's subject can do |
| `fugue({ key, voices, subject })`, `entered(plan, { subject, counter, ranges, time })` | who enters where, and those entries as lines, with the stretches left `free` |

What `progress` and `sing` make is a start: it is correct, and it is nobody's tune. The pieces in
`pieces/` have their melodies and chords written by hand, and the voices, figures and marks made.

## Playing

`mark(score, { energy, soft, loud })` writes loudness, hairpins and a slowing end into a copy that
has none. `interpret(score, { rubato, air, voicing, seed })` gives a performance for
`score.play({ performance })` and `score.render({ performance })`: that of `Score.perform`, with time
that gives at the ends of phrases, air after them for who breathes, and the tune in front.

## Review

`review(score, { style, lead, key, allow })` gives findings:
`{ rule, severity, bar, at, voices, text, why, try }`. `error` is a fault, `warning` most likely
one, `hint` may be meant. `report(findings)` is the same as text, `measure(score)` the numbers
under it.

| About | Rules |
|-------|-------|
| voices | `parallel-fifths` and the others of `Score.checkVoices`, `doubling`, `range`, `low-and-close`, `covered`, `no-breath`; on a guitar `unplayable`, `stretch`, `shift`, `cut-short` |
| harmony | `no-cadence`, `no-final-cadence`, `open-end`, `static-bass`, `static-harmony`, `few-chords` |
| the tune | `narrow-melody`, `leaping-melody`, `repeated-notes`, `many-summits`, `early-summit`, `even-rhythm`, `same-rhythm` |
| the whole | `same-bar`, `repetition`, `even-density`, `always-all`, `silence`, `no-dynamics`, `one-level` |
| `motif`: a line | `no-motif`, `motif-lost` |
| `sonata: { plan, second }` | `second-theme`, `second-theme-away` |
| `fugue: { subject, key }` | `no-entry`, `answer`, `one-key`, `no-stretto`, `subject-away`, `plain-subject` |

The last three are asked for: `review(score, { fugue: { subject, key: 'D minor' } })`.

A score without findings has none of these faults, and that is all it says; whether it is any
good is for ears.

## Pieces

`pieces/index.js` has `PIECES`, functions that each give a `Score`: `tideTable` (piano),
`assembly` (string quartet), `wrongUmbrella` (wind quintet), `whereItFalls` (choir),
`goatOnTheRoof` (a dance in seven), `windowLate` (guitar); and, longer, `stairwell` (a fugue for
organ), `sameStreet` (a theme and six variations for piano), `harbourBeforeRain` (an overture for
orchestra, a sonata of about four minutes). `MEANT` has the options `review` takes for them.

Tests: `tests/test_*.js`, run by `bash scripts/validate.sh --tests 'lib/compose/tests/*.js'`. They
play nothing.
