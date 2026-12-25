# lib/perform

A `bro.score` score played as somebody plays it, with a reason for every decision, and each of them can be
overruled by a mark in the score.

```js
import { explain, overrule, perform, writeMidi } from '/lib/perform/index.js';

const score = bro.score.read('nocturne.musicxml');
const p = perform(score);                              // the style that suits the players
const q = perform(score, { style: 'romantic piano', override: { rubato: 0.4, 'pedal/12': 'off' } });

score.play({ performance: p });                        // or score.render({ performance: p, soundfont })
writeMidi(score, p, 'nocturne.mid');                   // the rubato is the tempo track: bars stay bars
console.log(explain(p, { bar: 12 }));
// rubato/9: presses on by 5% towards the summit and gives way by 12% at the end; a phrase ends there, by a rest and a cadence.

overrule(score, p.decisions[3], 'off');                // writes '=rubato off' there; perform again to hear it
```

A performance is what `Score.perform` gives (notes, controls, bars, `timeAt`), so `play`, `render` and a view's
`follow` take it, with `style`, `phrases`, `melody` (the part that has it, for each bar) and `decisions` besides.
The same score, style and seed give the same performance, and overruling one decision moves nothing it does not name.

## Styles

`ensemble`, `baroque keyboard`, `romantic piano`, `string quartet`, `jazz trio`, and `plain` for as written. With none
given `styleFor(score)` chooses by the instruments. A style of one's own is numbers over another:
`{ style: { from: 'string quartet', rubato: 0.2, spread: 8 } }`; the names are in `styles.js`.

## What is decided

| Rule | What |
|------|------|
| `rubato` `linger` `pause` `ending` | the tempo over a phrase, its summit held, silence before the next, the last bars |
| `swing` `behind` | where the offbeat falls, more even the faster it is, and the soloist after the beat |
| `melody-early` `spread` | the melody before its chord, the players apart |
| `voicing` `arch` `metre` `level` `swell` | the melody over the rest, phrases, the bar, loudness where none is written, held notes (controller 11) |
| `touch` `pedal` | how long unmarked notes sound; the pedal by harmony (controller 64) |
| `bow` `breath` | down and up, one bow to a slur, turned when it runs out; breath at phrase ends or before the air is gone |
| `trill` `trill-speed` `grace` `turn` `roll` | ornaments written out |
| `lead` | which part has the melody, when it is marked |

`RULES` says what the value of each is. As marks they are words over the staff: `=rubato 0.2`, `=trill main`,
`=pedal off`, `=lead`. A mark about one place (`POINTS`) holds for the rest of its bar, the others until the next mark or
`=rule auto`. Musicians' own words work too: `senza rubato`, `rubato`, `senza ped.`, `secco`, `con ped.`, `solo`,
`tutti`, `swing`, `straight`, `legato`, `non legato`. In `override` a rule may be narrowed to `rule/Part`, `rule/12`
(a printed bar) or `rule/Part/12`; a decision's `id` is such a key.

Written things come first: tempo words, fermatas, dynamics, hairpins, pedal and bow signs are followed, and less is
added where they stand.

`measured(score, performance)` gives lateness, tempo and loudness as statistics; `automation(score, performance)` the
curves alone. bro's built-in sounds know the pedal as down or up: `half` is sent as 72, which they take as down.

| File | What |
|------|------|
| `read.js` | strokes, who has the melody, phrases, how far the harmony pulls |
| `time.js`, `together.js` | the clock and the swing; players apart |
| `loud.js`, `hands.js`, `air.js`, `ornaments.js` | loudness; touch and pedal; bows and breath; ornaments |
| `ledger.js`, `styles.js`, `midi.js` | decisions and marks; the styles; MIDI, curves and measures |

Tests: `bash scripts/validate.sh --tests 'lib/perform/tests/*.js'`.
