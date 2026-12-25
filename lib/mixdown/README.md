# lib/mixdown

Stems to a mix by the rules an engineer goes by, with a report of each step: what, why, and what it measured
before and after.

```js
import { perform } from '/lib/perform/index.js';
import { mixScore, told } from '/lib/mixdown/index.js';
import { saveWav } from '/lib/kit/audio.js';

const m = await mixScore(score, { performance: perform(score) });
console.log(told(m));
// For a quartet, in the chamber.
// gain, Violin: +4.2 dB (-24.2 to -20); it has the melody.
// eq, Viola: −4 dB at 1.3 kHz; it covers Violin there, and has little of its own to lose.
// ...
saveWav(m.samples, m.sampleRate, { path: 'mix.wav', channels: 2 });
```

`mix(stems, options)` takes sound of any origin: `{ name, instrument, channels: [Float32Array, ...], sampleRate }`, all
at one rate. `stemsOf(score, options)` renders the parts of a `bro.score` score one by one, dry; those of a long
piece are not kept but rendered twice.

## The steps

| Step | What |
|------|------|
| `gain` | each stem to a loudness (gated LUFS) by its role: lead, bass, drums, harmony. Half of what one is played louder than another is kept, and the score's sliders are heeded |
| `place` | a seat in metres by the kind of ensemble: orchestra, choir, quartet, band, solo, group. Low notes are drawn to the middle; a part's own `pan` goes first |
| `eq` | nothing under the lowest note; then up to three cuts of 4 dB or less in whoever covers another in a band it needs little itself, each kept only when less is lost. The lead is not cut for the others |
| `masking` | the share lost under the others, from the third octaves of `bro.ear.loudness`, before the filters and after them |
| `reverb` `hall` | first reflections from the walls for each seat, one reverberation for all, fed 6 dB more for twice the distance; air takes treble from what is far |
| `bus` | one slow compressor over the whole |
| `loudness` | to the target in LUFS, the peak between samples under the ceiling; a limiter for the last 3 dB at most, and when that is not enough the mix stays softer and says so |

## Options

`kind`, `hall` (`studio`, `club`, `chamber`, `concert hall`, `church`, or numbers over one: `{ from: 'chamber', time: 0.9 }`),
`target`, `ceiling` (-1), `glue: false` for no compressor, `onProgress(share, what)` and `pause`, a function awaited
between steps so that a page can go on. `MANNERS` has hall, target and compressor for each kind.

What is wanted otherwise for one stem goes in `parts` (in `mixScore`, `mix`), and has the last word:
`{ Viola: { gain: -3, pan: 0.2, distance: 6, reverb: -10, eq: [{ type: 'peak', freq: 400, gain: -2, q: 1 }] } }`.

The result has `samples` (pairs), `sampleRate`, `duration`, `loudness`, `masking`, `stems` with their settings, and
`report`: `[{ step, stem, what, why, before, after }]`.

The masking figure is a model of its own over measured levels. It says whether a cut helped, not how good a mix is.
A pair of channels of pairs is one array, so a mix is at most about eleven minutes at 48 kHz.

| File | What |
|------|------|
| `index.js` | the order of work, and the report |
| `stage.js`, `masking.js` | roles, seats and manners; who covers whom, and the cuts |
| `hall.js`, `dsp.js` | the halls; filters, compressor, peak |
| `stems.js` | a score's parts as stems |

Tests: `bash scripts/validate.sh --tests 'lib/mixdown/tests/*.js'`.
