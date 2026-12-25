# signal: measured signals and machines to steer

Spectra, filters, control loops and models from data, for someone who has a
record of numbers or a plant and wants an answer. Results carry their numbers, most
also a sentence (`text`) and a figure from lib/figure (`figure()`); what makes no sense is
refused with a reason. Linear systems are those of [lib/model](../model/README.md).

```js
import { study } from '/lib/signal/index.js';
const s = study({ t, x }, 'is there mains hum?', { unit: 'V' });   // or { x, rate }, or a lib/frame table
s.answer;                       // the findings the question is about
s.text;                         // all of them, the weightiest first
s.find('hum').numbers;          // { mains, rms, parts }
s.save('out');                  // a figure for each
```

`study` looks for uneven or missing samples, gaps, clipping, stuck stretches and coarse
steps; lone samples out of place; drift, steps and wandering of the level; hum of 50 or
60 Hz with its multiples, folded down too; tones, resonances with their damping, the colour of
the noise; and what repeats: events with a beat, and knocks hidden in noise. It understands
a question by its words (hum, drift, resonance, how often, fault...), no more than that. It says
what is there, not why.

## Spectra

| Call | Gives |
|------|-------|
| `fft` `ifft` `rfft` `irfft` `fft2` `ifft2` | transforms of any length, inverse ones divided by n; `convolve`, `correlate` by them |
| `spectrum(x, { rate, segment, method, unit })` | density in unit²/Hz with its interval, by Welch or `'multitaper'`; `.power(from, to)`, `.rms()`, `.peaks()` between the bins with a tone's amplitude |
| `cross(x, y, { rate })` | gain, phase and coherence, with the coherence chance alone gives |
| `spectrogram`, `wavelets` | how it changes, evenly in frequency or by octaves |
| `tone(x, { rate, near })` | one frequency, amplitude and phase as exactly as the noise lets |
| `lombScargle(t, x)` | periods at uneven times, and the chance that noise alone gives as much |
| `envelope`, `autocorrelation`, `period` | how large it swings, how it repeats |
| `knockingBand`, `envelopeSpectrum` | the band in which something rings, and how often it is struck |

| `between(x, y, { rate, speed, spacing })` | two signals compared in words: where they go together, how much later the second comes and how sure that is, gain, phase without the delay; for two microphones the angle |
| `orders(x, { rate, turning })` | a machine that changes its speed, by times a turn: the lines, how large each is at which speed, and what rings; `turning` from `pulses` (a pickup), `turnsOf` (a measured speed), or `followed` (the strongest line that moves, whose order you have to know) |

`rate` is samples a second and frequencies are Hz; without it both are per sample.

## Filters

```js
const f = design({ rate: 1000, pass: 40, stop: 60, ripple: 1, attenuation: 60 });   // the least order that does it
f.check().text;      // ripple, attenuation, delay and ringing
f.run(x);            // as samples come; f.stream() for one at a time
f.both(x);           // a whole record, without delay
```

`method` is `'elliptic'` unless given: `butterworth`, `chebyshev1`, `chebyshev2`, `bessel` (by `order`), and without feedback
`equiripple`, `least squares`, `kaiser`. `pass` and `stop` with two edges make a band. Also `notch`, `comb`, `savitzkyGolay`,
`runningMedian`, `resample`. Run forth and back, a filter takes away twice as many dB.

## Loops

```js
const G = tf([2], [5, 6, 1]);
margins(G.times(pid(3, 1)), { delay: 0.5 }).text;                 // exact with dead time
const best = tunePid(G, { delay: 0.5, overshoot: 0.05, sensitivity: 1.6, low: 0, high: 10 });
best.text;                                                        // what is met and what is not
const c = best.controller();  u = c.step(wanted, measured);       // every c.dt seconds
```

Frequencies of systems are in rad/s. `rules({ gain, tau, delay })` has Ziegler and Nichols, Cohen and Coon, SIMC, IMC and AMIGO, and with
`{ ultimate }` those from the swinging loop; `firstOrder` fits such a plant to a step. `Pid` holds limits and a rate, and leads its integral back.
`StateController` feeds back an estimated state by LQR, with an integral if asked; `Predictive` plans within limits
over a horizon, for some ten states. `simulate({ plant, controller, reference, disturbance, noise, delay, end, dt })` runs any of them
against a System or your own equations of motion. `nyquist`, `bodeFigure`, `locusFigure`, `stepFigure` draw.

## A model from data

```js
const r = identify(u, y, { dt: 0.1 });    // ARX, output error, subspace; orders 1 to 4; dead time found first
r.text;                                   // judged on the last third, which the fit has not seen
r.best.system;                            // a sampled System for tunePid, lqr or Predictive
```

The model is about the means of the record: `best.offset` has them. The input has to move enough to show what the plant does; data taken in a closed
loop mislead. `best.check(u, y)` tests any other record: the fit, and whether the errors still follow the input. ARX's poles come out
too fast when the sensor is noisy; the output error model's do not. `changePoints`, `outliers`, `events`, `rhythm` and `Watch` (sample by sample) find when something happened.

## Examples and tests

`examples/bearing.js` makes the vibration of a bearing with a fault and finds the part from its geometry, `pendulum.js` holds a pendulum upright on a cart,
`room.js` finds a model of a room and heats it by PI and by prediction; `runup.js` makes a machine that speeds up. The first three's sentences, and figures into `tests/out/signal`:

```
../bro/build/Release/bro-headless.exe --grant declared,files lib-tests lib/signal/examples/make.js
```

Tests: `bash scripts/validate.sh --tests lib/signal`; they compare with closed forms, textbooks' figures and signals whose contents are known.
