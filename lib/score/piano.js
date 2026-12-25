// piano.js — a grand piano by its physics: hammers on stiff strings, a board, dampers, the pedal.
//
//   import { piano } from '/lib/score/piano.js';
//   const [left, right] = piano(perform(score));        // Float32Arrays at 48 kHz, in a small hall
//   piano({ notes: [{ at: 0, long: 1, key: 60, loud: 0.5 }], pedal: [] }, { hall: 0 });   // one note, close to
//   const s = pianist(perform(score), { from: 12 });    // the same a piece at a time, from the 12th second:
//   for (let q; (q = s.next(2));) send(q);              // two seconds each, until it gives null
//
// Each partial of a string is where its stiffness puts it, as strong as the hammer's place and its felt
// make it (felt is harder the faster it comes: loud is brighter; the law is fitted to a concert grand's
// notes, nine keys struck four ways, and so is how long they last), and dies twice: fast while its strings
// move together, slowly once they have drifted apart. The board colours it all and knocks a little.
import { rooms } from '/lib/sing/accompany.js';

export const RATE = 48000;
const TAU = 2 * Math.PI;
const dice = (seed) => { let s = (seed * 69621 + 11) | 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s / 2147483648; }; };
/** A key's string: its pitch as tuned (stretched), and how stiff it is. */
export const string = (key) => ({ f: 440 * 2 ** ((key - 69 + 0.1 * ((key - 66) / 38) ** 3) / 12), stiff: Math.exp(0.0926 * key - 13.64) + Math.exp(-0.0847 * key - 5.82) });

// The loops, each by itself. One partial of a string: coming up as the hammer leaves it, sounding, and damped.
function partial(L, R, i0, { b, c, y2, l, r, rise, start, held, last, shut }) {
    let y1 = 0;
    for (let i = 0; i < start; i++) { const y = b * y1 + c * y2; y2 = y1; y1 = y; const q = y * (1 - Math.exp(-((i / rise) ** 2))); L[i0 + i] += q * l; R[i0 + i] += q * r; }
    for (let i = start; i < held; i++) { const y = b * y1 + c * y2; y2 = y1; y1 = y; L[i0 + i] += y * l; R[i0 + i] += y * r; }
    let e = 1; for (let i = held; i < last && e > 1e-4; i++) { const y = b * y1 + c * y2; y2 = y1; y1 = y; e *= shut; const q = y * e; L[i0 + i] += q * l; R[i0 + i] += q * r; }
}
function answer(a, b, heard, open, s) {
    const { cs, sn, keep, shut, g, l, r } = s; let { x, y } = s;
    for (let i = 0; i < heard.length; i++) { const o = open[i], d = shut + (keep - shut) * o, nx = (x * cs - y * sn) * d + heard[i] * g * o; y = (x * sn + y * cs) * d; x = nx; a[i] += y * l; b[i] += y * r; }
    s.x = x; s.y = y;
}
function mode(a, b, heard, s) {
    const { p, q, l, r } = s; let { y1, y2, x1, x2 } = s;
    for (let i = 0; i < heard.length; i++) { const x = heard[i], y = p * y1 + q * y2 + x - x2; x2 = x1; x1 = x; y2 = y1; y1 = y; a[i] += y * l; b[i] += y * r; }
    s.y1 = y1; s.y2 = y2; s.x1 = x1; s.x2 = x2;
}
const mono = (L, R, gain = 0.5) => { const m = new Float32Array(L.length); for (let i = 0; i < m.length; i++) m[i] = (L[i] + R[i]) * gain; return m; };
const mix = (into, from, gain = 1) => { for (let i = 0; i < into.length; i++) into[i] += from[i] * gain; };

function strike(L, R, note, until, seed) {
    const { key, loud } = note, { f, stiff } = string(key), hand = dice(key * 131 + 7), touch = dice(seed), i0 = Math.round(note.at * RATE), damped = key < 90;
    const fall = damped ? 0.11 + 0.14 * Math.max(0, (72 - key) / 50) : 3, stop = damped ? Math.round((until - note.at) * RATE) : 1e9, n = Math.min(L.length - i0, damped ? stop + Math.round(fall * 7 * RATE) : 5 * RATE);
    const where = key < 85 ? 0.121 : 0.121 - 0.04 * (key - 85) / 23, felt = (200 + 353 * loud ** 1.22) * (f / 262) ** 0.32, level = 0.13 * loud ** 1.2 * 10 ** ((key - 43) * 0.48 / 20), rise = Math.max(20, RATE * (0.0028 - 0.0017 * loud) * (262 / f) ** 0.25);
    const side = Math.max(-0.5, Math.min(0.5, (key - 62) / 70)), most = Math.min(70, Math.floor(11000 / f)), base = 2.2 * (f / 262) ** 0.75, off = 1 / (fall * RATE / 2.3);
    for (let k = 1; k <= most; k++) {
        const hz = k * f * Math.sqrt((1 + stiff * k * k) / (1 + stiff)); if (hz > 13000) break;
        // No two partials of a real one keep to the law: each key has its own, always the same.
        const under = hz * hz / (hz * hz + 95 * 95), own = 10 ** ((k === 1 ? 1.5 : 5) * hand() / 20), a = level * (Math.abs(Math.sin(Math.PI * k * where)) + 0.06) * Math.exp(-((hz / felt) ** 0.8)) * 6.2 * under * own; if (Math.abs(a) < 3e-6) continue;
        const quick = base * (1 + hz / 4500) * (1 + 0.35 * hand()), pan = Math.max(-0.85, Math.min(0.85, side + 0.45 * hand())), l = Math.sqrt((1 - pan) / 2) * 1.41, r = Math.sqrt((1 + pan) / 2) * 1.41;
        // Two ways of moving, a hair apart in pitch, one dying three to four times as slowly.
        const one = key < 33;
        for (const [part, die, cents] of [[one ? 0.7 : 0.8, quick, 0], [one ? 0.3 : 0.24, quick * 0.26, 0.5 + 0.7 * Math.abs(hand())]]) {
            const w = TAU * hz * 2 ** (cents / 1200) / RATE, keep = Math.exp(-die / RATE), size = Math.abs(a * part), last = Math.min(n, Math.ceil(Math.log(Math.max(1.01, size / 1.5e-6)) / die * RATE)), held = Math.min(stop, last), start = Math.min(held, Math.round(rise * 3));
            partial(L, R, i0, { b: 2 * keep * Math.cos(w), c: -keep * keep, y2: -a * part * Math.sin(w) / keep, l, r, rise, start, held, last, shut: Math.exp(-off * (1 + hz / 2500)) });
        }
    }
    // The felt's own noise, and the key on its bed.
    let low = 0, was = 0; const thud = level * 0.35, m = Math.min(2400, L.length - i0); for (let i = 0; i < m; i++) { low += (touch() - low) * (0.06 + 0.12 * loud); was += (low - was) * 0.25; const q = was * thud * Math.min(1, i / 30) * Math.exp(-i / 420); L[i0 + i] += q; R[i0 + i] += q; }
}

/** The sound of a performance: [left, right], to the end of its last note and `tail` seconds of what is left ringing. */
export function piano(played, options = {}) {
    const s = pianist(played, options), L = new Float32Array(s.length), R = new Float32Array(s.length); let at = 0;
    for (let q; (q = s.next(5));) { L.set(q[0], at); R.set(q[1], at); at += q[0].length; }
    return [L, R];
}

/**
 * The same as it goes: `next(seconds)` the next piece, null after the last. `hall` 0 to 1, how much of
 * the room is heard; `from` the second to begin at. `length` in samples, all of it.
 */
export function pianist({ notes, pedal = [] }, { hall = 0.35, tail = 3, seed = 1, from = 0 } = {}) {
    const all = notes.map((q, i) => ({ ...q, n: i, at: q.at - from })).filter((q) => q.at > -0.03).map((q) => ({ ...q, at: Math.max(0, q.at) })), feet = pedal.map((p) => ({ at: p.at - from, down: p.down }));
    const end = Math.max(0.5, ...all.map((q) => q.at + q.long)), n = Math.round((end + tail) * RATE), L = new Float32Array(n), R = new Float32Array(n);
    // A key let go sounds on until the pedal comes up, or the same key is struck again.
    const upAfter = (t) => { let down = false; for (const p of feet) { if (p.at <= t) down = p.down; else if (down && !p.down) return p.at; else if (!down) return t; } return down ? end + tail : t; }, next = {};
    const until = all.map((q) => upAfter(q.at + q.long)); for (let i = all.length - 1; i >= 0; i--) { const q = all[i]; if (next[q.key] !== undefined) until[i] = Math.min(until[i], next[q.key] + 0.02); next[q.key] = q.at; }
    const strings = pedal.length ? answers() : [], modes = board(), hear = hall > 0 ? rooms({ seconds: 1.7, size: 1.3, dark: 0.5, before: 0.022 }) : null, fade = Math.round(0.8 * RATE);
    let struck = 0, pos = 0, foot = 0, down = 0, lifted = 0;
    return {
        length: n,
        next(seconds) {
            if (pos >= n) return null; const stop = Math.min(n, pos + Math.round(seconds * RATE)), len = stop - pos;
            for (; struck < all.length && all[struck].at * RATE < stop; struck++) strike(L, R, all[struck], until[struck], seed + all[struck].n);
            const l = L.slice(pos, stop), r = R.slice(pos, stop); let a = new Float32Array(len), b = new Float32Array(len);
            if (strings.length) {
                const open = new Float32Array(len), heard = mono(l, r);
                for (let i = 0; i < len; i++) { while (foot < feet.length && feet[foot].at * RATE <= pos + i) down = feet[foot++].down ? 1 : 0; lifted += (down - lifted) * (down ? 0.0012 : 0.0005); open[i] = lifted; }
                for (const s of strings) answer(a, b, heard, open, s); mix(l, a); mix(r, b); a = new Float32Array(len); b = new Float32Array(len);
            }
            const heard = mono(l, r); for (const s of modes) mode(a, b, heard, s); mix(l, a); mix(r, b);
            if (hear) { const [x, y] = hear(mono(l, r)); mix(l, x, hall); mix(r, y, hall); }
            for (const c of [l, r]) for (let i = 0; i < len; i++) { const x = c[i] * GAIN, m = Math.abs(x), g = Math.min(1, (n - pos - i) / fade); c[i] = (m < 0.7 ? x : Math.sign(x) * (0.7 + 0.29 * Math.tanh((m - 0.7) / 0.29))) * g; }
            pos = stop; return [l, r];
        },
    };
}
const GAIN = 0.3;                                // a full chord, both hands, comes to about 1

// With the pedal down every string answers what it hears: as much of it whatever its pitch.
function answers() {
    const out = [];
    for (let key = 28; key < 88; key++) {
        const { f, stiff } = string(key), side = (key - 58) / 60; for (const p of [1, 2]) {
            const hz = p * f * Math.sqrt(1 + stiff * p * p), w = TAU * hz / RATE, fall = 1.1 * (hz / 262) ** 0.5 / RATE;
            out.push({ x: 0, y: 0, cs: Math.cos(w), sn: Math.sin(w), keep: Math.exp(-fall), shut: Math.exp(-26 / RATE), g: 0.12 * fall / p, l: 1 - side * 0.6, r: 1 + side * 0.6 });
        }
    }
    return out;
}

// The board: broad low modes close together, each heard more by one ear.
function board() {
    const out = [], rnd = dice(5);
    for (let hz = 62; hz < 2600; hz *= 1.085 + 0.03 * rnd()) {
        const wide = 9 + hz * 0.035, keep = Math.exp(-Math.PI * wide / RATE), g = (1 - keep) * 0.42 * (400 / (400 + hz)) ** 0.5, l = g * (0.6 + 0.5 * rnd()), r = g * (0.6 + 0.5 * rnd());
        out.push({ p: 2 * keep * Math.cos(TAU * hz / RATE), q: -keep * keep, l, r, y1: 0, y2: 0, x1: 0, x2: 0 });
    }
    return out;
}
