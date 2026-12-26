# musicbox

A music box as the thing it is: steel teeth plucked by the pins of a cylinder, a spring that runs down, a fly that beats the air, a wooden box
on a table. Nothing says how it slows, where it stops or what a tooth's overtones are; that follows from the parts. The parts are of
use alone: a `tooth` is any bar held at one end (a kalimba's, a reed's), a `board` any wooden thing that something is fastened to.

```js
import { comb } from '/lib/musicbox/comb.js';
import { run, whir } from '/lib/musicbox/movement.js';
import { ring, sounded } from '/lib/musicbox/ring.js';
import { board } from '/lib/musicbox/box.js';

const c = comb(notes);                                      // [{ at (s), key }], one turn of the cylinder
const r = run(c, { turn: 47, wound: 2.08 });                // when each tooth is let go, and what it stops under
const force = ring(c, r), fly = whir(r, { loud: 6 });       // N on the bed
const [left, right] = sounded(force, board({ wide: 0.24, deep: 0.15, thick: 0.008, bed: 0.3 }));   // Pa, a metre off
```

| File | What |
|------|------|
| `comb.js` | `beam()`: the ways a bar held at one end can move; `tooth()`: one filed, or loaded with lead, until it is in tune; `comb()`: those a tune needs |
| `movement.js` | `run()`: spring, teeth to be lifted, rubbing, fly; when each note comes, and where it stops. `whir()`, `winding()`, `catches()`, `lid()`: its other noises, as forces |
| `ring.js` | `ring()`: all teeth together, under their pins and free, each shaking all; `sounded()`, `heardThrough()`: from force to sound |
| `box.js` | `board()`: a board's bending, `answer()` its sound for a push at a place, `gives()` how it yields; `shutIn`: with the lid down |

Where it is heard is [lib/foley](../foley)`/space.js`: `through(left, await response(room({ ... })))`.

## Pinning a tune

- A comb cannot hold a note or play one softer. What is long is said again, or gone round; what matters has an octave over it.
- A note that comes back within `rest` gets a second tooth. The pin rests under a tooth before it plucks it, longer as the cylinder slows:
  so each repeated note has a silence before it, and those silences grow.
- It stops where most teeth must be lifted at once. Pin a full chord there, not rolled, and look for the `wound` that stops under it.
- It hardly slows for a long time and then quickly: with a spring near its end the last eight bars take two to three times as long as the first.
- With no `damper` it buzzes on every repeated note, as old boxes do.

## How far it can be trusted

Held against twelve single notes and one tune of real boxes (Wikimedia Commons), measured and not heard: one line and hardly any overtone, the next at 5.0
times the first; 60 dB in 2 to 2.7 s about 1200 Hz and 1.2 to 1.5 s about 1900; other teeth waking at -20 to -50 dB. `STEEL.loss` was set by them, and so was
how much octave and twelfth a tooth gives (`twice`, `thrice`). Theirs has more above 3 kHz than mine by some 15 dB. How loud the wheels are is a guess.

Two minutes of 47 teeth take about a minute. Test: `lib-tests/test_musicbox.js`.
