// guitar.js — a guitar with nylon strings, and two hands on it.
//
//   import { guitar, pick } from '/lib/orchestra/guitar.js';
//   const done = pick([
//       { at: 0, frets: '320003', play: 'pa . i m . i' },          // from beat 0: G, thumb and ring finger together, then i, m, i
//       { at: 3, frets: 'x02010', play: 'p i m a m i' },
//       { at: 6, frets: '320003', play: 'pima', for: 6 },           // all four at once is a little rolled
//   ], { time: (beat) => 0.5 + beat * 0.8 });
//   const { left, right, bridge } = guitar(done, { seconds: 12 });  // Float32Arrays at 48 kHz
//
// guitar() is the instrument. It has six strings, and a string has one pitch at a time and rings until something stops it: the finger
// that plucks it next, the left hand that lifts, or time. What it is told is what hands do, in seconds:
//   { at, string, fret, loud, finger, where }   plucked. `string` 1 (high) to 6 (low), `finger` p, i, m or a (the thumb is rounder), `where` m from the bridge
//   { at, string, fret, how: 'hammer' | 'pull' | 'slide', over }    the left hand alone, on a string that rings
//   { at, string, how: 'stop' }                 touched, and quiet
//   { at, string, how: 'squeak', from, to, over, loud }     a fingertip drawn along the winding of 4, 5 or 6, from fret to fret
// Strings that nobody touches answer to the ones that sound. How fast each tone dies, how stiff a string is and how much of
// each tone the box sends out were set beside the University of Iowa's anechoic guitar notes; nothing of those is here.
//
// pick() is the hands: chords as frets from the low string up, and in `play` which finger when, evenly spread over the chord.
// p is the chord's lowest string, P the next thumb string up, i m a the third, second and first. Letters together are one chord,
// '.' nothing, a capital I M A louder. What it adds is what hands do by themselves: a chord rolls up from the thumb, no two notes are as
// loud, fingers lift just before the chord changes while open strings and shared notes ring on, and one that stays on a wound string as it moves squeaks.
import { hz } from '../sing/voice.js';

const RATE = 48000, TAU = 2 * Math.PI, LONG = 0.65;
const dice = (seed) => { let s = (Math.imul(Math.round(seed * 1000) ^ 0x51ab3c7d, 48271) >>> 0) || 1; const r = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; for (let i = 0; i < 6; i++) r(); return r; };
const smooth = (u) => { const t = Math.min(1, Math.max(0, u)); return t * t * (3 - 2 * t); };

/**
 * The strings, high to low: open key; `stiff`, how far its overtones are sharp (n squared times this); `dies`, how fast a tone of f kHz goes (1/s): a + b f + c f f; `wraps` to the metre, if wound.
 */
export const STRINGS = [
    { open: 64, stiff: 4e-5, dies: [1.3, 1.1, 0.55] },
    { open: 59, stiff: 5e-5, dies: [1.3, 1.3, 0.75] },
    { open: 55, stiff: 9e-5, dies: [1.4, 1.7, 1.0] },
    { open: 50, stiff: 2.5e-5, dies: [0.95, 0.5, 1.5], wraps: 5200 },
    { open: 45, stiff: 2.5e-5, dies: [0.85, 0.6, 1.7], wraps: 4300 },
    { open: 40, stiff: 2.6e-5, dies: [0.75, 0.7, 1.9], wraps: 3600 },
];
/** What a finger is like: how high the tones go that it leaves in the string (Hz), and how strong it is. */
const FINGERS = { p: { top: 2300, strong: 1.05 }, i: { top: 3900, strong: 0.95 }, m: { top: 4300, strong: 1 }, a: { top: 4100, strong: 0.92 } };

/** The box: [Hz, sharpness, how much, side]. Its air, its top and back, then so many that only their slope is told apart. */
function box(seed) {
    const rnd = dice(seed + 0.37), modes = [[97, 12, 0.42, 0], [207, 14, 0.62, 0.1], [238, 20, 0.45, -0.3], [291, 24, 0.38, 0.4], [372, 26, 0.45, -0.35], [431, 28, 0.42, 0.3]];
    for (let f = 490; f < 9500; f += 45 + 50 * rnd() + f * 0.012) modes.push([f, 24 + 14 * rnd(), 0.5 * (0.45 + 0.9 * rnd()) * (rnd() < 0.5 ? -1 : 1) / (1 + (f / 3800) ** 1.6), 1.3 * (rnd() - 0.5)]);
    return modes;
}
/** How easily the bridge gives at a frequency: there a string loses its sound soonest. */
const gives = (modes, f) => { let s = 0; for (let k = 0; k < 6; k++) { const [m, q, a] = modes[k], d = q * (f / m - m / f); s += a / (1 + d * d); } return s; };

/** What a string goes through: from `at` on it is at `fret`, `touch` 0 free, 1 under a plucking finger, 2 stopped; `hit` what is put into it there, `keep` what of the old is left. */
function marksOf(events, rnd) {
    const marks = [{ at: 0, fret: 0, touch: 0 }]; let fret = 0;
    for (const e of events) {
        const last = marks[marks.length - 1].at;
        if (e.how === 'stop') { marks.push({ at: Math.max(last, e.at), fret, touch: 2 }); continue; }
        if (e.how === 'squeak') continue;
        const to = e.fret ?? fret;
        if (e.how === 'slide') { const over = e.over ?? 0.12, from = fret; for (let k = 1; k <= 16; k++) marks.push({ at: Math.max(last, e.at + over * k / 16), fret: from + (to - from) * smooth(k / 16), touch: 0, keep: 0.985 }); fret = to; continue; }
        if (e.how === 'hammer' || e.how === 'pull') { marks.push({ at: Math.max(last, e.at), fret: to, touch: 0, keep: 0.55, hit: { loud: (e.loud ?? 0.4) * (e.how === 'hammer' ? 0.5 : 0.6), top: 1700, where: LONG * 2 ** (-to / 12) * 0.93 } }); fret = to; continue; }
        if (e.how) throw new Error(`guitar: nobody can '${e.how}' a string: hammer, pull, slide, stop, squeak, or pluck it`);
        const by = FINGERS[e.finger ?? 'm']; if (!by) throw new Error(`guitar: '${e.finger}' is not a finger: p, i, m, a`);
        const loud = e.loud ?? 0.5;
        marks.push({ at: Math.max(last, e.at - 0.018 - 0.012 * rnd()), fret: to, touch: 1 }, { at: e.at, fret: to, touch: 0, hit: { loud: loud * by.strong, top: by.top * (0.45 + 1.1 * loud), where: (e.where ?? (e.finger === 'p' ? 0.17 : 0.135)) + 0.012 * (rnd() - 0.5), skew: 0.25 + 0.5 * rnd() } }); fret = to;
    }
    return marks;
}

/** One string, as its bridge feels it. */
function ring(string, marks, out, modes) {
    const n = out.length, open = hz(string.open);
    // Before it is let go the string is drawn aside: the bridge is leaned on, and then is not.
    for (let k = 1; k < marks.length; k++) if (marks[k].hit) {
        const q = marks[k], h = q.hit, f = open * 2 ** (q.fret / 12), beta = Math.min(0.5, h.where / (LONG * 2 ** (-q.fret / 12))), parts = []; let sum = 0;
        for (let m = 1; m <= 90 && m * f < 10500; m++) { const a = h.loud * h.loud ** 0.35 * Math.sin(Math.PI * m * beta) / m / (1 + (m * f / h.top) ** 2); parts.push(a); sum += a; }
        h.parts = parts;
        const to = Math.round(q.at * RATE), from = Math.round(marks[k - 1].at * RATE);
        for (let i = Math.max(0, from); i < Math.min(n, to); i++) out[i] += sum * smooth((i - from) / (to - from));
    }
    // Up and down it moves the bridge and is soon spent; sideways it is heard less and longer, and is not quite in tune with itself.
    for (const way of [0, 1]) for (let m = 1; m <= 90; m++) {
        if (m * open > 10500) break;
        let re = 0, im = 0;
        for (let k = 0; k < marks.length; k++) {
            const q = marks[k], a = Math.round(q.at * RATE), b = Math.min(n, k + 1 < marks.length ? Math.round(marks[k + 1].at * RATE) : n), hit = q.hit?.parts[m - 1];
            if (q.keep !== undefined) { re *= q.keep; im *= q.keep; }
            if (hit !== undefined) { const side = 0.42 * (q.hit.skew ?? 0.5), share = way ? side : 1 - side; re += hit * share; }
            if (re * re + im * im < 1e-13 || a >= b) { if (a < b) re = im = 0; continue; }
            const f = m * open * 2 ** (q.fret / 12) * Math.sqrt(1 + string.stiff * 2 ** (q.fret / 6) * m * m) * (way ? 1.0004 : 1);
            if (f > 11500) { re = im = 0; continue; }
            const kHz = f / 1000, d = string.dies, die = (d[0] + d[1] * kHz + d[2] * kHz * kHz) * (way ? 0.6 : 1) * (q.fret > 0 ? 1.15 : 1) + (way ? 0.15 : 1) * 1.6 * gives(modes, f) + (q.touch === 1 ? 110 + 60 * kHz : q.touch === 2 ? 45 + 40 * kHz : 0);
            const r = Math.exp(-die / RATE), c = r * Math.cos(TAU * f / RATE), s = r * Math.sin(TAU * f / RATE);
            // A tone 80 dB down is let go: most of the high ones are, long before the note is.
            for (let i = a; i < b;) { if (re * re + im * im < 4e-10) { re = im = 0; break; } for (const to = Math.min(b, i + 2048); i < to; i++) { out[i] += re; const t = re * c - im * s; im = re * s + im * c; re = t; } }
        }
    }
}

/** What a string does that is only moved by the bridge. */
function answer(string, marks, drive, out, much) {
    const open = hz(string.open), n = out.length;
    for (let m = 1; m <= 9; m++) {
        let re = 0, im = 0;
        for (let k = 0; k < marks.length; k++) {
            const q = marks[k], a = Math.round(q.at * RATE), b = Math.min(n, k + 1 < marks.length ? Math.round(marks[k + 1].at * RATE) : n), f = m * open * 2 ** (q.fret / 12) * Math.sqrt(1 + string.stiff * m * m), kHz = f / 1000, d = string.dies;
            const r = Math.exp(-(d[0] * 1.2 + d[1] * kHz + d[2] * kHz * kHz + (q.touch ? 60 : 0)) / RATE), c = r * Math.cos(TAU * f / RATE), s = r * Math.sin(TAU * f / RATE), g = much / Math.sqrt(m);
            for (let i = a; i < b; i++) { const t = re * c - im * s + drive[i] * g; im = re * s + im * c; re = t; out[i] += im; }
        }
    }
}

/** A fingertip along a winding: ridges as they pass, uneven, heard through the string's length between finger and bridge, and through skin. */
function squeak(string, e, out, seed) {
    if (!string.wraps) throw new Error('guitar: strings 1, 2 and 3 are smooth and do not squeak');
    const rnd = dice(seed), over = e.over ?? 0.14, n = Math.round(over * RATE), at = Math.round(e.at * RATE), place = (fret) => LONG * (1 - 2 ** (-fret / 12)), from = place(e.from), way = place(e.to) - from;
    const g = 0.055 * (e.loud ?? 0.5), S = [1, 2, 3, 4].map(() => [0, 0]); let turn = 0, jag = 0, low = 0;
    for (let i = 0; i < n + 1500 && at + i < out.length; i++) {
        const u = Math.min(1, i / n), speed = i < n ? Math.abs(way) / over * 6 * u * (1 - u) : 0, x = from + way * smooth(u);
        turn += speed * string.wraps / RATE * (1 + 0.5 * jag); if (turn >= 1) { turn -= 1; jag = rnd() - 0.5; }
        const push = (Math.exp(-turn * 5) - 0.2 + 0.8 * (rnd() - 0.5)) * Math.min(1, speed / 0.25) * (0.7 + 0.6 * jag);
        // Waves along the string's own metal, not across it: high, and higher as the finger nears the bridge.
        let s = 0; if (i % 32 === 0) S.f = 1150 / (LONG - x) * 0.65;
        for (let k = 0; k < 4; k++) { const f = Math.min(9000, S.f * (k + 1)), r = Math.exp(-Math.PI * (160 + 90 * k) / RATE), y = (1 - r) * push + 2 * r * Math.cos(TAU * f / RATE) * S[k][0] - r * r * S[k][1]; S[k][1] = S[k][0]; S[k][0] = y; s += y / (k + 1); }
        low += (s - low) * 0.5; out[at + i] += low * g;
    }
}

/**
 * The guitar played. `events` as above; `bridge` in what comes back is the strings alone, before the box. `tuning` is the open keys from string 1 to 6 if they are others, `capo` a fret that all are counted from.
 */
export function guitar(events, { seconds, seed = 1, tuning = null, capo = 0, answers = 1 } = {}) {
    const last = Math.max(...events.map((e) => e.at)), n = Math.round((seconds ?? last + 5) * RATE), modes = box(seed), rnd = dice(seed + 3), bridge = new Float32Array(n), rub = new Float32Array(n), touch = new Float32Array(n);
    const strings = STRINGS.map((s, i) => ({ ...s, open: (tuning ? tuning[i] : s.open) + capo })), own = [], marks = [];
    for (const e of events) if (!(e.string >= 1 && e.string <= 6)) throw new Error(`guitar: there is no string ${e.string}: 1 is the highest, 6 the lowest`);
    strings.forEach((s, i) => {
        const its = events.filter((e) => e.string === i + 1).sort((a, b) => a.at - b.at); marks.push(marksOf(its, rnd)); own.push(new Float32Array(n));
        ring(s, marks[i], own[i], modes); for (let k = 0; k < n; k++) bridge[k] += own[i][k];
        for (const e of its) {
            if (e.how === 'squeak') squeak(s, e, rub, seed * 31 + e.at);
            // Skin on a string before it goes: hardly there, and missed if it is not.
            if (!e.how) { const a = Math.round((e.at - 0.012) * RATE), g = 0.035 * (e.loud ?? 0.5) * (s.wraps ? 1.5 : 1); let y = 0, z = 0; for (let k = Math.max(0, -a); k < 900 && a + k < n; k++) { y += (rnd() * 2 - 1 - y) * 0.3; z += (y - z) * 0.03; touch[a + k] += (y - z) * g * Math.sin(Math.PI * k / 900) ** 2; } }
        }
    });
    if (answers) { const more = new Float32Array(n), drive = new Float32Array(n); strings.forEach((s, i) => { for (let k = 0; k < n; k++) drive[k] = bridge[k] - own[i][k]; answer(s, marks[i], drive, more, 4e-5 * answers); }); for (let k = 0; k < n; k++) bridge[k] += more[k]; }
    // The box: the bridge moves it, and each of its ways of moving is heard more on one side or the other.
    const left = new Float32Array(n), right = new Float32Array(n);
    for (let k = 0; k < n; k++) { const v = bridge[k] * 0.10 + rub[k]; left[k] = v * 0.12 + touch[k]; right[k] = v * 0.12 + touch[k]; bridge[k] += rub[k]; }
    for (const [f, q, a, side] of modes) {
        const w = TAU * f / RATE, al = Math.sin(w) / (2 * q), b0 = al / (1 + al), a1 = 2 * Math.cos(w) / (1 + al), a2 = -(1 - al) / (1 + al), l = a * (1 - side), r = a * (1 + side); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (let k = 0; k < n; k++) { const x = bridge[k], y = b0 * (x - x2) + a1 * y1 + a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; left[k] += y * l; right[k] += y * r; }
    }
    for (let k = Math.max(0, n - 2400); k < n; k++) { const g = (n - k) / 2400; left[k] *= g; right[k] *= g; }
    return { left, right, bridge };
}

const reads = (frets) => { const all = Array.isArray(frets) ? frets : [...frets].map((c) => (c === 'x' ? null : parseInt(c, 10))); if (all.length !== 6 || all.some((f) => Number.isNaN(f))) throw new Error(`pick: '${frets}' is not six strings, low to high ('x32010')`); return all.reverse(); };

/**
 * What two hands do to play chords: events for guitar(). A chord is { at (beats), frets, play, for (beats; until the next), loud }. `time(beat)` is when a beat falls, `loud` how hard all of it is, a number or a function
 * of the beat, `roll` s between two fingers of a chord, `uneven` how human the hands are, `lift` s before a change that the left hand lets go.
 */
export function pick(chords, { time = (b) => b * 0.7, loud = 0.45, roll = 0.022, uneven = 1, lift = 0.07, seed = 1 } = {}) {
    const rnd = dice(seed + 0.71), out = [], hard = typeof loud === 'function' ? loud : () => loud, bell = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
    chords.forEach((c, k) => {
        const held = reads(c.frets), next = chords[k + 1], until = c.at + (c.for ?? (next ? next.at - c.at : 3)), steps = c.play.trim().split(/\s+/), lows = [6, 5, 4].filter((s) => held[s - 1] !== null), chance = held.findLastIndex((f) => f !== null) + 1;
        const on = { p: lows[0] ?? chance, P: lows[1] ?? lows[0] ?? chance, i: 3, m: 2, a: 1 };
        steps.forEach((step, j) => {
            if (step === '.') return;
            const beat = c.at + (until - c.at) * j / steps.length, when = time(beat), together = [...step], fall = (roll * (0.8 + 0.5 * rnd())) * (together.length > 2 ? 1.25 : 0.6);
            // The thumb comes a little before, so that the top of the chord is on the beat.
            const first = together.length > 1 ? -fall * (together.length - 1) * 0.6 : 0, late = 0.007 * uneven * bell();
            together.forEach((ch, q) => {
                const heavy = 'IMA'.includes(ch), finger = ch.toLowerCase(), string = heavy ? on[finger] : on[ch]; if (string === undefined) throw new Error(`pick: '${ch}' in '${c.play}' is not a finger: p, P, i, m, a`);
                const fret = held[string - 1]; if (fret === null) throw new Error(`pick: '${ch}' has no string to pluck in ${c.frets}`);
                out.push({ at: Math.max(0.03, when + first + fall * q + late + 0.003 * uneven * bell()), string, fret, finger, loud: Math.min(1, Math.max(0.05, hard(beat) * (c.loud ?? 1) * (heavy ? 1.3 : 1) * (j === 0 ? 1.08 : finger === 'p' ? 1 : 0.86) * (1 + 0.13 * uneven * bell()))), where: (finger === 'p' ? 0.17 : 0.14) + 0.01 * uneven * bell() });
            });
        });
        if (!next) return;
        const will = reads(next.frets), at = time(next.at);
        for (let s = 1; s <= 6; s++) {
            const a = held[s - 1], b = will[s - 1]; if (a === b || a === null) continue;
            // A finger that only moves along stays down: on a winding that is heard.
            if (a && b && s > 3 && Math.abs(a - b) <= 4) { const over = 0.07 + 0.02 * Math.abs(a - b) + 0.03 * rnd(); out.push({ at: at - over - 0.045, string: s, how: 'stop' }, { at: at - over - 0.03, string: s, how: 'squeak', from: a, to: b, over, loud: Math.min(1, (0.35 + 0.65 * rnd()) * uneven) }); }
            else out.push({ at: at - lift * (a ? 0.7 + 0.6 * rnd() : 0.35), string: s, how: 'stop' });
        }
    });
    return out.sort((a, b) => a.at - b.at);
}
