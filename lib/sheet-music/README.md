# sheet-music

Paper and practice for people, from a finished `bro.score` score: parts, pages that turn in
rests, a piano reduction, tracks to play along with, and studies. The engraving is
`Score.engrave`'s and the PDF `bro.pdf`'s.

```js
import { paged, partFor, pianoReduction, practiceTrack, printed, study } from '/lib/sheet-music/index.js';

const viola = partFor(piece, 'Viola');
printed(paged(viola), { path: 'viola.pdf' });
const mine = partFor(piece, 'Oboe', { for: 'Clarinet' });      // another player has it
const piano = pianoReduction(piece).score;
writeSound('viola.wav', practiceTrack(piece, 'Viola', { tempo: [0.6, 0.8, 1], from: 9, to: 16 }));
const s = study({ instrument: 'piano', level: 3, what: 'left hand jumps' });
```

No call plays a sound, and none changes the score it is given.

## Parts

`partFor(score, part, options)` gives `{score, name, instrument, changes, findings}`; `partsOf` does
it for all. The score has the one part, at sounding pitch: it is drawn, and written to MusicXML,
in the instrument's own transposition. Tempo words over another part are copied into it. Clefs
change by whole bars where a line lies high or low for long: tenor and treble for a cello,
treble for a viola, tenor for a bassoon or trombone, either for a hand at the piano. Clef
changes that are there already are left alone.

`playable(score, part, options)` is what makes it fit a person, and works on any score:

| | changed | said |
| --- | --- | --- |
| winds, brass, solo voices | the highest of several notes; one voice; breaths written in | notes at the edge, more than 12 (brass 9) a second |
| violin family | chords that cannot be stopped lose a note; bows written where they do not simply alternate | the same |
| keyboards, harp | chords closed up to `span` semitones (14) and five notes, the outer note kept | stretches over held notes, jumps too fast, speed |
| guitar, banjo | | what `fretting` of lib/compose finds |
| all | a phrase outside the range goes to another octave, whole where that is possible | |

Each is `{rule, severity, bar, at, voices, text, why, try}`, `bar` from 0, as lib/compose's `review` gives
them. `marks: false` leaves out breaths and bows, which are those lib/perform takes.

`handed(score, part)` writes fingers for a keyboard part, `sparse` only where the hand moves.

## Pages

`paged(part, {paper, space, margin, facing, turn})` gives `{count, svg(i), turns, rests, findings}`.
Runs of empty bars become one rest with its number, broken at letters, keys, times and tempos.
A page that has to be turned ends at the bar line with `turn` seconds (1.8) of silence about it and
the fullest page; if there is none, at the longest silence there is, with V.S. at the foot and a
finding. With `facing` (true) only every other page is turned; `facing: false` is for a tablet.
`printed(pages, {path})` writes a PDF, or gives its bytes; an array of pages goes into one file.

## Piano reduction

`pianoReduction(score, {easy, span})`: the tune, which lib/perform finds bar by bar, and the lowest
notes stay; the harmony goes between them on the beats, in whatever octave lies under the hand, at
most two notes to a line (`easy`: one, twice a bar). Where the tune is low the left hand has it.
Drums are left out, and `left` names them. What several players do between the beats is not kept.

## Practice tracks

`practiceTrack(score, part, options)` renders one's own part in front of the rest: `tempo` a factor or
a list of them, one after another; `countIn` bars of clicks, an upbeat counted into; `from` and `to` as
printed; `own: 'none'` to play it oneself; `hand` for one hand of a keyboard part; `clicks` all through.
`passes` says where each bar is, in seconds.

## Studies

`study({instrument, level, what, key, tempo, seed})`, levels 1 to 8: sixteen bars, a question, its
answer, a middle and the answer again. The level sets key signature (as the player reads it),
range, notes to a beat, tempo and how far jumps go. `trains` is the share of notes that do what the
study is for, counted in the finished score, against the share it has to be. `tip` says how to
practise it. `skillsFor(instrument)` lists what there is; a keyboard has any line for the 'left
hand' too. A new one is an entry in `skills.js`.

## Tests

`bash scripts/validate.sh --tests 'lib/sheet-music/tests/*.js'`. `examples/make.js` writes PDFs,
tracks and studies to `tests/out/sheet-music`.
