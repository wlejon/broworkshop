# lib/score-for

Music made to fit something else: a picture, or a game. It writes scores of `bro.score` with `lib/compose`; `lib/perform` plays them and `lib/mixdown` mixes them.

## To a picture

```js
import { fromText, writeSound } from '/lib/film/index.js';
import { layCue, mixed, pictureOf, scoreFor, told } from '/lib/score-for/index.js';

const cue = scoreFor(pictureOf(film, { voices: 'Narrator' }), `
    title: The Lean
    mood: curious, warm
    instruments: Flute, Harp, Violin, Viola, Cello
    theme earth: D5:4. E5:8 F#5:4 A5 | G5:2 E5:4 F#5
    scene Globe: subject earth; energy 0.5
    scene Chart: subject day; energy 0.7; slows
    hit Globe+3.33: it leans
    hit "cannot turn": the plug is held`);
console.log(told(cue));                         // bars, tempos, and what each cut falls on
writeSound('music.wav', await mixed(cue, { target: -16 }));
[film] = layCue(film, 'music.wav', { voices: 'Narrator' });
```

`pictureOf` reads the cuts of a film's picture track, where somebody speaks, and what is said from its captions. A picture may be written by hand: `{ seconds, fps, scenes: [{ name, at }], speech: [{ from, to }] }`. `timed(script)` gives the speech and words of a narration nobody has spoken yet. Shots shorter than 2.2 seconds are put together to one scene, and their cuts fall on beats inside it.

The page of words:

| Line | |
|---|---|
| `title`, `key`, `tempo`, `metre`, `seed` | for the whole; without a metre the better of 4/4 and 3/4 is taken |
| `mood` | one or more of `MOODS`: tempo, mode, colour of the harmony, how lively the themes are |
| `instruments` | the parts. The lowest is the bass; harps, pianos and mallets play figures; bells take the hits |
| `theme <subject>` | notes as `line` of lib/compose reads them, in the piece's key. A subject without one is given one |
| `scene <name>` | fields apart by `;`: `subject`, `mood`, `energy` (0 to 1), `key`, `tempo`, `metre`, `instrument` (who has the tune), and `slows`, `held`, `closes`, `silent` |
| `hit <where>` | a moment all strike together: seconds, a scene, `Scene+2.5`, a cue, or `"words"` that are said |

What it does with them:

- **Time** (`clock.js`). Every scene begins on a bar line, and hits fall on beats. The way there is the cheapest by costs: a tempo some percent off, a bar of another length near a scene's end, a tempo bent before and after a hit, a ritardando over the last bar, a fermata on it. `solve` can be used alone. `cue.meets` has how far each cut and hit is from its beat in milliseconds, by `Score.perform`; `met` allows half a frame, or 20 ms if that is more.
- **Themes** (`themes.js`). Each subject has its own. When a subject is back, its theme is said again as it was, by another player or in another key, and then changed: varied, in sequence, mirrored, or in running notes.
- **Speech**. In bars that are spoken over, one inner voice and the bass stay, figures have half their notes, drums rest, the tune keeps two notes a bar, or is in notes twice as long when most of a scene is spoken, and all are softer.
- **Playing**. `cue.play` are the options that keep `lib/perform` to the picture: no rubato or pauses of its own. `performed` and `mixed` use them.

## To a game

```js
import { play, prepare } from '/lib/score-for/index.js';
import { walkPiece } from '/lib/score-for/examples/walk.js';

const piece = walkPiece(), sounds = await prepare(piece), context = new AudioContext();
const music = play(piece, sounds, { context, intensity: 0.1 });
music.intensity = 0.7;      // layers come in or go at the next bar line
music.go('view');           // at the next bar where the section may be left
music.sting('found');       // on the next beat, over the chord there
```

`layered` makes a piece: `sections` with a score, its harmony and `exits` (`{ to, every }` or `{ to, at: [bars] }`, `next: true` for one taken by itself after `rounds`); `layers`, which are the parts, each with the intensity `from` which it is heard, at which it is `full` and `until` which it stays; `stingers` in steps of whatever chord sounds. The piece is JSON: scores, chords, exits and the stingers' notes over every chord, so that a game with a sound engine of its own can use it. All sections share one tempo and metre.

`Director` decides and makes no sound: `until(seconds)` gives the events due, `{ time, kind: 'section' | 'layer' | 'sting' }`. If no exit leads straight to a section, it goes by the others. `checkGame(piece)` finds sections that are never reached or cannot be left, seams over a tritone, and gaps between layers. `rendered(piece, sounds, story, seconds)` gives an AudioBuffer of what a game would hear, with nothing played.

## judge

`judge(score, { cue })` gives findings `{ rule, severity, bar, voices, text, why, try }`, in the order of the bars; `report` prints them. It has all that `review` of lib/compose finds (harmony or bass standing still, narrow or shapeless tunes, crossing voices, close notes low down, repetition) and adds:

| Rule | |
|---|---|
| `no-goal` | a phrase with no summit and no cadence |
| `same-summit` | three phrases or more that rise to the same note |
| `mud` | five notes or more at once below B3 |
| `same-section` | a section with the players, density, register, loudness and key of the one before |
| `no-close` | an end off the tonic chord, too short, or between the beats |
| `cut-missed`, `hit-missed`, `busy-under-voice` | with a `cue`: what does not keep to its picture |

Sections are taken from rehearsal letters, double bars and changes of key, or given as `sections`. No findings means no such fault, not that the music is good.

## Examples

`examples/lean.js` and `examples/lock.js` are cues for the two films of apps/film, `examples/walk.js` is a piece in three sections for a calm game. To have them as files, with what was done and what `judge` says of them, in `tests/out/score-for`:

```bash
../bro/build/Release/bro-headless.exe --grant declared,files apps/film lib/score-for/examples/make.js
```

## Tests

```bash
bash scripts/validate.sh --tests 'lib/score-for/tests/*.js'
```
