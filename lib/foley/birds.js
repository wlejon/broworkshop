// birds.js — small birds heard: their wings, one or a thousand, and what they say.
//
//   import { beat, cheep, chatter, flutter, wings } from '/lib/foley/birds.js';
//   addTo(track, flutter({ seconds: 0.8, rate: 13, hard: (u) => 1 - 0.4 * u }), 22 * RATE, 0.3);     // one, near
//   const [left, right] = wings(strokes, { seconds: 70 });       // strokes [{ at, near, pan }]: every downstroke of a flock, each in its time and place
//   addTo(track, cheep({ says: 'eep', hz: 3600, seed: 4 }), 23 * RATE, 0.2);
//   const [l, r] = chatter({ seconds: 20, busy: (t) => 1, count: 300, seed: 2 });       // a roost before it sleeps
//
// Mono Float32Arrays (wings and chatter give two ears), 48 kHz, peak about 1, the same for the same seed. A wing is air
// pushed: soft and low, sharper at its start the harder it is beaten. A flock is not one long noise but every stroke there is, so that it
// has a grain, comes and goes by itself, and is wherever its birds are. A voice is a throat's: a tone that is bent, with a second
// one twice as high, and roughened by a flutter; what it `says` is only how it is bent.
import { RATE } from '/lib/sing/voice.js';

const TAU = 2 * Math.PI, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), dice = (seed) => { let s = (Math.imul(Math.round(seed * 1000) ^ 0x1d872b41, 48271) >>> 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; };
const level = (out, to) => { let p = 1e-9; for (const v of out) p = Math.max(p, Math.abs(v)); for (let i = 0; i < out.length; i++) out[i] *= to / p; return out; };

/** One stroke of a wing. `hard` 0 to 1; `size` 1 a starling's: bigger is lower and longer. */
export function beat({ hard = 0.6, size = 1, seed = 1 } = {}) {
    const rnd = dice(seed), long = (0.05 + 0.02 * rnd()) * size ** 0.5, n = Math.round(RATE * long * 1.6), out = new Float32Array(n), top = (900 + 1700 * hard) * (0.85 + 0.3 * rnd()) / size ** 0.6; let lo = 0, bd = 0, low = 0, a = 0, b = 0; const dull = 1 - Math.exp(-TAU * top * 0.8 / RATE);
    for (let i = 0; i < n; i++) { const t = i / RATE, u = t / long, e = Math.min(1, t / (0.012 - 0.008 * hard)) * Math.exp(-((u / 0.62) ** 2)), f = 2 * Math.sin(Math.PI * top * (1 - 0.45 * Math.min(1, u)) / RATE), x = rnd() * 2 - 1; lo += f * bd; bd += f * (x - lo - 1.25 * bd); low += 0.03 * (x - low); a += dull * (e * (0.75 * bd + 1.5 * low) - a); b += dull * (a - b); out[i] = b; }
    return level(out, 1);
}

/** One bird's wings, near: `rate` strokes a second, `hard(u)` how hard from its start to its end. */
export function flutter({ seconds = 0.8, rate = 13, hard = () => 0.8, size = 1, seed = 1 } = {}) {
    const rnd = dice(seed + 0.5), out = new Float32Array(Math.round(RATE * (seconds + 0.12)));
    for (let t = 0, k = 0; t < seconds; t += (0.94 + 0.12 * rnd()) / rate, k++) { const h = clamp(hard(t / seconds)); if (h < 0.02) continue; for (const [d, g] of [[0, 1], [0.42 / rate, 0.32]]) { const b = beat({ hard: h * g, size, seed: seed * 40 + k * 2 + (d ? 1 : 0) }), i0 = Math.round((t + d) * RATE); for (let i = 0; i < b.length && i0 + i < out.length; i++) out[i0 + i] += g * h * b[i]; } }
    return level(out, 1);
}

/** Every stroke of a flock: `strokes` [{ at (s), near (loudness), pan (-1 to 1), hard }]. Two ears; as loud as all of them are: `near` 1 is one bird at one's ear. */
export function wings(strokes, { seconds, size = 1, kinds = 24, seed = 1 } = {}) {
    const n = Math.round(seconds * RATE), ears = [new Float32Array(n), new Float32Array(n)], soft = Array.from({ length: kinds }, (_, i) => beat({ hard: 0.25, size, seed: seed * 100 + i })), sharp = Array.from({ length: kinds }, (_, i) => beat({ hard: 0.85, size, seed: seed * 100 + 50 + i })), rnd = dice(seed + 0.7);
    for (const { at, near, pan = 0, hard = 0.4 } of strokes) { if (near < 1e-4) continue; const b = (rnd() < hard ? sharp : soft)[Math.floor(rnd() * kinds)], i0 = Math.round((at + 0.03 * rnd()) * RATE), a = (clamp(pan, -1, 1) + 1) * Math.PI / 4, l = near * Math.cos(a) * 1.414, r = near * Math.sin(a) * 1.414; for (let i = Math.max(0, -i0); i < b.length && i0 + i < n; i++) { ears[0][i0 + i] += l * b[i]; ears[1][i0 + i] += r * b[i]; } }
    return ears;
}

/** How each word is bent: [part of its length, part of its pitch], and how rough and how long it is. */
export const WORDS = {
    eep: { bend: [[0, 0.8], [0.18, 1.15], [0.5, 1.05], [1, 0.82]], rough: 0.05, long: 0.09 },
    tsip: { bend: [[0, 1.5], [0.25, 1.1], [1, 0.9]], rough: 0, long: 0.045 },
    ask: { bend: [[0, 0.75], [0.4, 0.8], [1, 1.35]], rough: 0.05, long: 0.17 },
    grump: { bend: [[0, 0.55], [0.3, 0.62], [1, 0.42]], rough: 0.75, long: 0.16 },
    coo: { bend: [[0, 0.5], [0.3, 0.56], [0.7, 0.54], [1, 0.46]], rough: 0.12, long: 0.26 },
    alarm: { bend: [[0, 1], [0.1, 1.35], [0.45, 1.3], [1, 0.8]], rough: 0.35, long: 0.13 },
};
/** Something said. `says` one of WORDS; `hz` about how high; `long` s. */
export function cheep({ says = 'eep', hz = 3400, long = null, breath = 0.05, seed = 1 } = {}) {
    const word = WORDS[says]; if (!word) throw new Error(`no bird here says '${says}': ${Object.keys(WORDS).join(', ')}`); const rnd = dice(seed + 0.2), T = (long ?? word.long) * (0.88 + 0.24 * rnd()), n = Math.round(RATE * T), out = new Float32Array(n), own = hz * (0.95 + 0.1 * rnd()), shake = 95 + 50 * rnd(); let p = 0, k = 0, w = 0;
    for (let i = 0; i < n; i++) { const t = i / RATE, u = t / T, b = word.bend; while (k < b.length - 2 && u > b[k + 1][0]) k++; const v = clamp((u - b[k][0]) / (b[k + 1][0] - b[k][0])), s = v * v * (3 - 2 * v), f = own * (b[k][1] + (b[k + 1][1] - b[k][1]) * s) * (1 + 0.06 * word.rough * Math.sin(TAU * shake * t)); p += f / RATE; w += 0.35 * (rnd() * 2 - 1 - w); const e = Math.sin(Math.PI * Math.min(1, u * 1.02) ** 0.72) ** 1.1, r = 1 - word.rough * (0.5 + 0.5 * Math.sin(TAU * shake * t + 1)); out[i] = e * r * (Math.sin(TAU * p) + 0.28 * Math.sin(2 * TAU * p + 0.4) + 0.1 * Math.sin(3 * TAU * p) + breath * w * 4); }
    return level(out, 1);
}

/** Many of them at once, none waiting for another: `busy(t)` 0 to 1, `count` words a second at its busiest, `wide` how far to either side. */
export function chatter({ seconds, busy = () => 1, count = 120, hz = 3300, wide = 0.8, seed = 1 } = {}) {
    const n = Math.round(seconds * RATE), ears = [new Float32Array(n), new Float32Array(n)], rnd = dice(seed + 0.9), names = ['eep', 'tsip', 'eep', 'ask', 'grump', 'tsip', 'alarm'], book = Array.from({ length: 84 }, (_, i) => cheep({ says: names[i % names.length], hz: hz * 2 ** (0.9 * (rnd() - 0.5)), seed: seed * 200 + i }));
    for (let t = 0; t < seconds; t += -Math.log(1 - rnd() * 0.999) / count) {
        if (rnd() > busy(t)) continue; const near = 0.12 + 0.88 * rnd() ** 4, a = (clamp(wide * (rnd() * 2 - 1), -1, 1) + 1) * Math.PI / 4, times = rnd() < 0.3 ? 2 + Math.floor(3 * rnd()) : 1, b = book[Math.floor(rnd() * book.length)];
        for (let k = 0; k < times; k++) { const i0 = Math.round((t + k * (b.length / RATE + 0.05)) * RATE); let dull = 0; const far = 0.25 + 0.75 * near; for (let i = 0; i < b.length && i0 + i < n; i++) { dull += far * (b[i] - dull); ears[0][i0 + i] += near * Math.cos(a) * dull; ears[1][i0 + i] += near * Math.sin(a) * dull; } }
    }
    let p = 1e-9; for (const e of ears) for (const v of e) p = Math.max(p, Math.abs(v)); for (const e of ears) for (let i = 0; i < n; i++) e[i] /= p; return ears;
}
