// tower.js — a ring of bells in their frame, and what comes of them when they are rung.
//
//   import { ringOf, given, tolled } from '/lib/ring/tower.js';
//   const ring = ringOf({ bells: 6, tenor: 1.1 });                       // six bells down a major scale, the heaviest 1.1 m wide
//   const g = given(ring, ringing(changes('Plain Bob Minor')), { up: -30, turn: 20 });
//   g.bells[0].straight;  g.bells[0].around;                             // mono samples: towards the listener, and to all sides
//
// `straight` goes through the first way of a response (/lib/foley/space.js), `around` through its echoes: a bell that swings
// turns its mouth to the listener and away, but the walls have it from all sides.
import { bell } from './shape.js';
import { modes } from './modes.js';
import { radiate } from './air.js';
import { founded, sized } from './tune.js';
import { strike, sound, RATE } from './strike.js';
import { facing, swing } from './changes.js';

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
/** How many times as high as the heaviest each bell is, the lightest first. */
export const scale = (bells) => Array.from({ length: bells }, (_, i) => { const k = bells - 1 - i; return 2 ** ((12 * Math.floor(k / 7) + MAJOR[k % 7]) / 12); });

/**
 * A ring: `bells` down a major scale to a tenor `tenor` m wide. The light ones are cast thicker for their pitch than the heavy ones, so
 * that they are not drowned; each is founded anew for that, which takes some seconds a bell (`shapes`, stations as another call gave them, saves it).
 * `age` 0 is a ring of our time, each bell in tune with itself; 1 an old village's, tuned by ear to one another by the nominal and to nothing else:
 * their walls uneven as they were cast, their hums and primes off by up to a semitone.
 * Gives a list: { shape, air, wide, weight, hz }, the lightest first.
 */
export function ringOf({ bells = 6, tenor = 1.1, upTo = 9000, exact = 2600, shapes = null, age = 0, seed = 1 } = {}) {
    const base = bell({ wide: tenor }), top = founded(base, { nominal: 1 }, { by: 'ratio', rounds: 0 }).pitch;
    let s = (Math.imul(seed, 48271) ^ 0x2c1b3c6d) >>> 0; const r = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; for (let i = 0; i < 8; i++) r();
    return scale(bells).map((up, i) => {
        // A bell an octave up is 0.6 as wide, not half: by so much its walls are thicker.
        const cents = age * 9 * (r() + r() - 1), hz = top * up * 2 ** (cents / 1200), thick = up ** 0.26; let shape;
        if (shapes) shape = base.with(shapes[i]); else {
            const fat = base.with(base.stations.map(([a, b, c, d]) => [a, b, c > 0 ? a + (c - a) * thick : 0, b + (d - b) * thick]));
            shape = up === 1 ? base : founded(fat, { hum: 0.5, prime: 1, tierce: 1.2, quint: 1.5, nominal: 2 }, { outline: 0.5, weights: { quint: 0.4 }, rounds: 8 }).shape;
            // An old one as it came out of its mould: its wall here a little thicker, there a little thinner than was meant.
            if (age) { const a = 0.13 * age * (r() + r() - 1), c = 0.13 * age * (r() + r() - 1), e = 0.1 * age * (r() + r() - 1), n = base.stations.length - 1; shape = shape.with(shape.stations.map(([p, q, s, t], k) => { const u = k / n, g = Math.exp(a * Math.cos(Math.PI * u) + c * Math.cos(2 * Math.PI * u) + e * Math.cos(3 * Math.PI * u)); return [p, q, s > 0 ? p + (s - p) * g : 0, q + (t - q) * g]; })); }
            shape = sized(shape, 'nominal', hz);
        }
        return { shape, air: radiate(modes(shape, { upTo }), { exact }), wide: shape.wide, weight: shape.weight, hz };
    });
}

/** The blows of `ringing()` as sound. `up` and `turn` say where the listener is, seen from the tower: degrees above it and round; `ways` which way each bell swings (they stand crosswise in their frame). `seconds` is how long a blow is followed, `drag` how much the resting clapper drags for each kg of the bell (more than about 1 and it is no church bell any more). */
export function given(ring, blows, { up = -20, turn = 0, ways = null, seconds = 9, speed = 1.6, drag = 0.4, straight = true, around = true } = {}) {
    const last = blows.reduce((m, b) => Math.max(m, b.at), 0), n = Math.ceil((last + seconds + 0.1) * RATE), out = [];
    ring.forEach((b, i) => {
        const mine = blows.filter((q) => q.bell === i); if (!mine.length) { out.push(null); return; }
        const next = mine.length > 1 ? (mine[mine.length - 1].at - mine[0].at) / (mine.length - 1) : 3, blow = strike(b.air, { speed, seed: i + 3 }), angle = swing({ wide: b.wide, next }), rests = { from: 0.03, to: next - 0.35, drag: drag * b.weight }, hear = [];
        // The clapper lies on the rim till the next pull, and drags on it: so one bell makes room for the next.
        for (const hand of [true, false]) hear.push([straight && sound(blow, { seconds, ...facing(angle, { turn: turn - (ways ? ways[i] : i % 2 ? 90 : 0), up, hand }), rests }), around && sound(blow, { seconds, from: 'all', rests })]);
        const lines = [straight && new Float32Array(n), around && new Float32Array(n)];
        for (const q of mine) for (const w of [0, 1]) if (lines[w]) { const x = hear[q.hand ? 0 : 1][w], at = Math.round(q.at * RATE), o = lines[w]; for (let k = 0; k < x.length && at + k < n; k++) o[at + k] += x[k] * (q.hard ?? 1); }
        out.push({ straight: lines[0], around: lines[1] });
    });
    return { bells: out, seconds: n / RATE };
}

/** One bell hung still, its clapper pulled against it: `times` blows, `every` s. */
export function tolled(b, { times = 5, every = 4, speed = 1.1, up = -20, turn = 0, seconds = 22, seed = 5 } = {}) {
    const blow = strike(b.air, { speed, seed }), one = sound(blow, { seconds, from: 90 - up, round: turn }), all = sound(blow, { seconds, from: 'all' }), n = Math.ceil((every * (times - 1) + seconds + 0.6) * RATE), straight = new Float32Array(n), around = new Float32Array(n);
    for (let i = 0; i < times; i++) { const at = Math.round((0.5 + i * every + 0.02 * Math.sin(i * 7.1)) * RATE), g = 1 + 0.06 * Math.sin(i * 3.7); for (let k = 0; k < one.length && at + k < n; k++) { straight[at + k] += one[k] * g; around[at + k] += all[k] * g; } }
    return { straight, around, seconds: n / RATE };
}
