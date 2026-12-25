# ring

What a round thing of metal or glass sounds like, from its drawing: bells, bowls, glasses, gongs. No partial is typed in. The
shape and the metal give the ways it can move, the air gives each of them its loudness, its direction and its end, and the
blow says how much of each is woken. And a ring of bells, rung in changes by people.

```js
import { bell, bowl } from '/lib/ring/shape.js';
import { rung } from '/lib/ring/strike.js';
import { saveWav } from '/lib/kit/audio.js';

const x = rung(bell({ wide: 1.2 }), { seconds: 20 });                       // Pa, a metre off, 48 kHz
rung(bowl(), { by: 'leather', weight: 0.15, speed: 0.7, inside: false });   // a singing bowl, struck
```

Step by step, to keep what costs time (`radiate`) and strike it often:

```js
const air = radiate(modes(bell({ wide: 1.2 }), { upTo: 9000 }));
air.list[0];                                              // { m, n, hz, sixty (s to fall by 60 dB), watts, share, to(degrees) }
const blow = strike(air, { speed: 1.6 });
sound(blow, { seconds: 10, away: 30, from: 120 });        // from below its mouth
sound(blow, { from: 'all' });                             // the mean of all sides: what a room is given
```

| File | What |
|------|------|
| `shape.js` | the drawing: half a section by its stations. `bell`, `bowl`, `glass`, `disc`, `turned` for one of your own, `METALS` |
| `modes.js` | `modes()`: the ways it can move, by bricks of elastic metal that go round the axis in m waves |
| `air.js` | `radiate()`: what each does to the air on both sides of the wall, so how loud it is, where to, and how long it lives |
| `strike.js` | `strike()`: a clapper, a mallet, with the time it stays on; `sound()`: samples for a listener who may move about it; `rung()`: all in one |
| `tune.js` | `founded()`: a shape changed until its partials stand as wanted; `partials()`; `sized()` for a pitch |
| `changes.js` | `changes()`: methods from Plain Bob Minimus to Major by their place notation, with calls; `ringing()`: when people strike; `swing()`, `facing()`: a bell going full circle, seen by a listener |
| `tower.js` | `ringOf()`: bells down a scale; `given()`: a touch of ringing as sound, bell by bell; `tolled()`: one alone |

Where it is heard is [lib/foley](../foley)`/space.js`: a stone room, a square with its houses, fields and wind.

## How far it can be trusted

- A free disc and a ring in their lowest modes are within half a percent of the books, a shaking ball's sound within two.
- A bell 0.7 m wide falls by 60 dB in 47, 17, 13, 5 and 3 s (hum, prime, tierce, quint, nominal). Rossing and Perrin measured 52, 16, 16, 6 and 3.
- The stock bell was drawn by `founded` out of a plain cup and five wishes; its octave nominal, not asked for, came out at 4.14, stretched as real ones are.
- Above `exact` Hz (3000) a mode's sound is reckoned from how fast its faces move and goes evenly to all sides.
- Not in it: the crown and the headstock, the yoke's own creak, blows so hard that the metal stops being springy, and cymbals,
  whose modes feed one another.

## What it costs

A bell of a ton with 360 modes takes about 1.5 s for its modes and 4 s for the air; each strike some milliseconds; 10 s of sound a second. A wide thin
disc has many modes under a very thin wall: 0.7 m of gong took 50 s for its air. Lower `exact` for a draft.
`ringOf` founds each bell anew, 3 s each: keep `shape.stations` and give them back as `shapes`.
