// bowed.js — a violin, viola, cello or bass, bowed: strings that stick to the hair and slip, not tables of harmonics.
//
//   import { bowed } from '/lib/orchestra/bowed.js';
//   const x = bowed('cello', notes, { seconds: 4, seed: 1 });      // notes as player.js's line() takes them; line() comes here by itself
//
// A string is two waves, one between bow and nut, one between bow and bridge. Under the bow it is dragged along
// until the waves tear it loose, slips back, and is caught again, once a turn: that is the whole sound, and why it is never
// twice the same. How it speaks, how a bow turns, what is left ringing, that loud is bright, come of it and are nowhere written.
// What is written is what a player does: how fast the bow goes, how near the bridge, how heavily, on which string, and where
// the finger is. The weight is told as a part of the most a string will take at that speed and place: with too
// little it whistles, with more than all it croaks; so he listens, and leans in or eases until it slips once a turn.
import { fft } from './fft.js';
import { WOOD } from './wood.js';

const TAU = 2 * Math.PI, RATE = 48000, OVER = 2, SIZE = 8192, MASK = SIZE - 1, BLOCK = 64;
export const FAST = RATE * OVER;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), hzOf = (key) => 440 * 2 ** ((key - 69) / 12), amp = (dB) => 10 ** (dB / 20), smooth = (u) => { const v = clamp(u, 0, 1); return v * v * (3 - 2 * v); };
const dice = (seed) => { let s = (seed * 69621 + 11) | 1; for (let i = 0; i < 4; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; } return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s / 2147483648; }; };

/** Rosin: how hard it holds, how hard it drags when it slips fast, and at what speed (m/s) it is halfway between. */
export const ROSIN = { hold: 0.8, drag: 0.3, at: 0.1 };

/** One string, still. `dull` 0 to 1 how much of the top each turn loses, `twist` how much it gives by rolling under the hair. */
export function string({ dull = 0.3, twist = 0.4, seed = 1 } = {}) {
    return { nut: new Float64Array(SIZE), bridge: new Float64Array(SIZE), v: new Float64Array(8), w: 0, dull, twist, r: (seed * 48271) | 1 };
}
/**
 * `n` samples (at FAST) of a string into `out` from `i0`. From `a` to `b`, each { turn: samples of one turn, beta: the bow's place, 0 the bridge and 1 the nut,
 * speed: m/s, weight: weigh()'s, 0 the bow is off it, keep: what is left after a turn }. Gives how often it slipped.
 */
export function rub(s, out, i0, n, a, b, rough = 0.1) {
    // A short string goes round so often that it can lose less each time, or it would have no top at all.
    const { nut, bridge, v, twist } = s, dull = Math.min(s.dull, 0.3 * b.turn / 145), { hold, drag, at } = ROSIN, Y = 1 + twist, A = hold - drag, late = dull / (1 - dull), open = 1 - dull;
    let { w, r } = s, ln = v[0], lb = v[1], slips = v[2], hiss = v[3], wound = v[4], turn = a.turn, beta = a.beta, speed = a.speed, k = a.weight, keep = a.keep, times = 0;
    const unwind = Math.min(1, 6 / a.turn), d1 = (b.turn - a.turn) / n, d2 = (b.beta - a.beta) / n, d3 = (b.speed - a.speed) / n, d4 = (b.weight - a.weight) / n, d5 = (b.keep - a.keep) / n;
    for (let i = 0; i < n; i++) {
        const long = turn * (1 - beta) - 1, short = turn * beta - 1 - late;
        let j = long | 0, f = long - j, p = (w - j) & MASK, g = f + 1, h = f - 1, q = f - 2;
        // Between four samples: the place moves, and nothing clicks.
        const back = -f * h * q / 6 * nut[(p + 1) & MASK] + g * h * q / 2 * nut[p] - g * f * q / 2 * nut[(p - 1) & MASK] + g * f * h / 6 * nut[(p - 2) & MASK];
        j = short | 0; f = short - j; p = (w - j) & MASK; g = f + 1; h = f - 1; q = f - 2;
        const come = -f * h * q / 6 * bridge[(p + 1) & MASK] + g * h * q / 2 * bridge[p] - g * f * q / 2 * bridge[(p - 1) & MASK] + g * f * h / 6 * bridge[(p - 2) & MASK];
        ln = -back * keep; lb = lb * dull - come * open;
        const free = ln + lb; let pull = 0;
        if (k > 1e-7) {
            const D0 = speed - free + twist * wound, sign = D0 < 0 ? -1 : 1, D = D0 * sign; r ^= r << 13; r ^= r >>> 17; r ^= r << 5; hiss += (r / 2147483648 - hiss) * 0.5; const m = k * (1 + rough * hiss), most = m * hold;
            let held = !slips && D <= Y * most;
            if (!held) { const c = Y * m * drag - D, B = at + c, C = at * (c + Y * m * A), disc = B * B - 4 * C, d = disc > 0 ? (Math.sqrt(disc) - B) / 2 : -1; if (d > 0) { pull = m * (drag + A * at / (at + d)); if (!slips) times++; slips = 1; } else held = true; }
            if (held) { pull = Math.min(D / Y, most); slips = 0; } pull *= sign;
        } else slips = 0;
        // Rolled under the hair it winds up, and will be rolled no further.
        wound += (pull - wound) * unwind;
        w = (w + 1) & MASK; nut[w] = lb + pull; const go = ln + pull; bridge[w] = go; out[i0 + i] += go;
        turn += d1; beta += d2; speed += d3; k += d4; keep += d5;
    }
    s.w = w; s.r = r; v[0] = ln; v[1] = lb; v[2] = slips; v[3] = hiss; v[4] = wound; return times;
}
/** The weight that is `press` of the most a string takes with the bow so fast and there. */
export const weigh = (press, speed, beta) => press * speed / (beta * (ROSIN.hold - ROSIN.drag));

/**
 * What each is, beside what player.js says of it: its open `strings`; `dull` of the thickest and the thinnest; `reach` keys up a string
 * a hand would rather not go; `turn` s its bow takes to turn round, soft and loud.
 */
export const BOWED = {
    violin: { strings: [55, 62, 69, 76], dull: [0.55, 0.3], reach: 9, turn: [0.075, 0.035], hair: 0.1 },
    viola:  { strings: [48, 55, 62, 69], dull: [0.62, 0.38], reach: 9, turn: [0.085, 0.040], hair: 0.1 },
    cello:  { strings: [36, 43, 50, 57], dull: [0.72, 0.5], reach: 12, turn: [0.095, 0.045], hair: 0.1 },
    bass:   { strings: [28, 33, 38, 43], dull: [0.8, 0.62], reach: 12, turn: [0.11, 0.055], hair: 0.1 },
};

/** Which string each note is played on: a slur stays on one if it can, a hand does not leap, and an open string, which cannot tremble, is for short notes. */
export function fingering(name, notes) {
    const { strings, reach } = BOWED[name], N = strings.length, cost = [], from = [];
    notes.forEach((q, i) => {
        const long = q.end - q.at, before = notes[i - 1]; cost.push(new Float64Array(N).fill(1e9)); from.push(new Int8Array(N));
        for (let s = 0; s < N; s++) {
            const up = q.key - strings[s]; if (up < -0.5 || (up > 31 && s < N - 1)) continue;
            const own = Math.max(0, up - reach) * 0.35 + up * 0.03 + (up < 0.5 && long > 0.3 ? 2.5 : 0);
            for (let p = 0; p < N; p++) { const was = i ? cost[i - 1][p] : 0; if (was > 1e8) continue; const joined = i && q.slur, hand = i ? Math.abs((q.key - strings[s]) - (before.key - strings[p])) : 0, c = was + own + (p === s ? 0 : (joined ? 1.1 : 0.2) + 0.25 * Math.abs(p - s)) + 0.05 * Math.max(0, hand - 4); if (c < cost[i][s]) { cost[i][s] = c; from[i][s] = p; } }
        }
    });
    const out = []; let s = notes.length ? cost.at(-1).indexOf(Math.min(...cost.at(-1))) : 0; for (let i = notes.length - 1; i >= 0; i--) { out[i] = s; s = from[i][s]; } return out;
}

/** The sound of a line of notes, mono at 48 kHz: `I` is what player.js says of the instrument. A note's `lift` true takes the bow off the string after it. */
export function bowed(name, notes, { seconds, seed = 1, I } = {}) {
    const W = BOWED[name], rnd = dice(seed * 7919 + name.length), last = notes.reduce((m, q) => Math.max(m, q.end), 0), blocks = Math.ceil((seconds ?? last + 1) * RATE / BLOCK), n = BLOCK * OVER, x = new Float32Array(blocks * n), dt = BLOCK / RATE;
    const on = fingering(name, notes), strings = W.strings.map((open, s) => ({ s: string({ dull: W.dull[0] + (W.dull[1] - W.dull[0]) * s / (W.strings.length - 1), seed: seed * 7 + s }), open, key: open, share: 0, loud: 0, was: null }));
    const middle = (I.low + I.high) / 2, vibHz = I.vib.hz * (1 + 0.07 * rnd());
    // One bow's length of notes: from where it turns to where it turns again. A gap too short to lift it in is none.
    const joins = notes.map((q, i) => i > 0 && (q.slur || (q.at - notes[i - 1].end < 0.14 && !notes[i - 1].lift)));
    // One stroke is one arc: it comes in, and gives way before it turns; no two alike.
    const strokes = []; notes.forEach((q, i) => { if (i && q.slur) { strokes[i] = strokes[i - 1]; strokes[i].to = q.end; } else strokes[i] = { from: q.at, to: q.end, in: 7.5 + 3 * rnd(), out: 9.5 + 3 * rnd(), top: 0.42 + 0.2 * rnd() }; });
    const arc = (s, t) => { const l = s.to - s.from; if (l < 0.35) return 0; const u = clamp((t - s.from) / l, 0, 1), much = clamp((l - 0.35) / 0.9, 0, 1); return much * (u < s.top ? -s.in * (1 - smooth(u / s.top)) ** 1.3 : -s.out * smooth((u - s.top) / (1 - s.top)) ** 1.6) + 3 * much; };
    const hair = { r: (seed * 69621) | 1, lo: 0, hi: 0, was: 0 }; let arm = 0, shake = 0;
    let k = -1, y1 = 0, y = 0, way = 1, sign = 1, press = 0.5, heard = 1, slid = 0, cents = 0, off = 0, drift = 0, slow = 0, sway = 0, tremble = 0, vp = Math.abs(rnd()), depth = 0, now = null, still = 0;
    for (let b = 0; b < blocks; b++) {
        const t = b * dt;
        while (k + 1 < notes.length && notes[k + 1].at <= t) {
            const q = notes[++k], fresh = !joins[k], to = strings[on[k]];
            if (fresh) { cents = -I.scoop * (0.5 + 0.8 * Math.abs(rnd())); depth *= 0.3; sign = -sign; way = sign; heard = 1; press = 0; } else cents = to === now ? (to.key - q.key) * 100 + cents : q.slide ? -Math.min(300, 40 + 60 * Math.abs(q.key - notes[k - 1].key)) * Math.sign(q.key - notes[k - 1].key) : rnd() * 5;
            if (!q.slur && !fresh) sign = Math.sign(way) || 1; now = to; now.key = q.key; off = rnd() * 6; slid = t;
        }
        const q = notes[k]; if (!q) continue;
        // The bow turns half before the note and half after.
        const next = notes[k + 1], round = W.turn[0] + (W.turn[1] - W.turn[0]) * q.loud, turning = Math.min(round, 0.35 * (q.end - q.at)), on2 = joins[k + 1] === true;
        if (on2 && !next.slur && next.at - t < turning / 2 && sign === Math.sign(way)) sign = -sign;
        way += clamp(sign - way, -2 * dt / turning, 2 * dt / turning);
        const end = on2 ? next.at : q.end, going = t < end, u = clamp((t - q.at) / (q.end - q.at), 0, 1), since = t - q.at, bite = q.bite ?? 0.3;
        // How loud, as line() has it; from it how near the bridge and how fast.
        let dB = -I.span * (1 - q.loud) + (q.swell ?? 0) * (Math.sin(Math.PI * u ** 0.8) - 0.4) - (q.fade ?? 0) * u ** 1.6 + I.climb * (q.key - middle) / 12; if (!q.slur && bite > 0.5) dB += (bite - 0.5) * 7 * Math.exp(-since / 0.09);
        // No arm is steady.
        arm += (rnd() * 18 - arm) * 0.022; shake += (rnd() * 26 - shake) * 0.006; dB += arc(strokes[k], t) + arm + shake;
        const goal = going ? amp(dB) : 0, rise = (I.rise[0] + (I.rise[1] - I.rise[0]) * clamp(q.loud * 0.7 + bite * 0.5, 0, 1)) / 2.6, tau = goal > y ? (joins[k] ? 0.05 : rise) : going ? 0.05 : I.fall / 2.5, g = 1 - Math.exp(-dt / tau); y1 += (goal - y1) * g; y += (y1 - y) * g;
        still = going ? 0 : still + dt;
        drift += (rnd() * 30 - drift) * 0.004; slow += (rnd() * 14 - slow) * 0.0012; sway += (rnd() * 9 - sway) * 0.012; tremble += (rnd() * 1.9 - tremble) * 0.35; cents += -cents * (1 - Math.exp(-dt / (joins[k] ? q.slide ?? I.join : 0.028)));
        // Vibrato is no part of a note: it is what becomes of one that lasts. The longer it will be, the later it may come.
        const long = q.end - q.at, wait = I.vib.after + 0.22 * clamp(long - 0.5, 0, 1.6), want = now.open === Math.round(q.key) ? 0 : (q.vib ?? 1) * clamp((since - wait) / 0.45, q.slur ? 0.35 : 0, 1) * (going ? 1 : 0.6) * (0.8 + 0.35 * u); depth += (want - depth) * 0.012; vp += vibHz * (1 + 0.012 * drift + 0.06 * (depth - 0.7)) * dt;
        const v = Math.sin(TAU * vp) + 0.12 * Math.sin(2 * TAU * vp), cent = cents + off + 0.6 * drift + slow + tremble * I.rough * 0.25 + (q.cents ?? 0) + v * I.vib.cents * 1.25 * depth;
        const loud = clamp(1 + 20 * Math.log10(y + 1e-5) / I.span, 0, 1.1), turn = FAST / (hzOf(q.key) * 2 ** (cent / 1200)), beta = Math.max(0.100 - 0.040 * loud + 0.004 * sway, Math.min(0.15, 8.5 / turn)), fast = 0.36 * y * beta / 0.06 * (1 + 0.05 * sway), speed = fast * way, ease = clamp(0.52 * (turn / 300) ** 0.9, 0.12, 0.52);
        // He hears whether it slips once a turn, and leans in or eases.
        if (!press) press = ease; if (going && Math.abs(way) > 0.95 && since > 0.03) press = clamp(press * (heard > 1.2 ? 1.012 : heard < 0.85 ? 0.985 : 1) + (ease - press) * 0.004, ease * 0.4, ease * 1.7);
        const lean = press * (1 + 0.15 * sway) * (going ? 1 : Math.exp(-still / 0.03)), weight = weigh(lean, Math.max(fast * (0.35 + 0.65 * Math.abs(way)), going ? 0.012 : 0), beta);
        for (const o of strings) {
            const mine = o === now, share = clamp(o.share + (mine ? dt : -dt) / 0.028, 0, 1); if (!mine && share === 0 && o.loud < 1e-6) { o.was = null; o.share = 0; continue; }
            // The finger stays a little on a string the bow has left; then it is open, or a hand lies on it.
            const long = mine ? turn : o.was?.turn ?? FAST / hzOf(o.open), rings = o.key - o.open < 0.5 ? 1.8 : mine ? 0.55 : 0.4, to = { turn: long, beta, speed, weight: k < 0 ? 0 : weight * smooth(share), keep: 0.001 ** (long / FAST / rings) * (mine && joins[k] && t - slid < 0.008 && cents ? 0.97 : 1) };
            const times = rub(o.s, x, b * n, n, o.was ?? { ...to, weight: 0 }, to, 0.12); o.was = to; o.share = share; if (mine) heard += (times * long / n - heard) * Math.min(1, n / long / 5);
            o.loud = 0; for (let i = 0; i < n; i += 16) o.loud = Math.max(o.loud, Math.abs(x[b * n + i]));
        }
        brush(hair, x, b * n, n, (Math.abs(speed) + (going ? 0.012 : 0)) / beta * W.hair * (going ? 1 : Math.exp(-still / 0.03)));
    }
    return wood(name, halved(x), amp(I.level - 100) * 0.58);
}
// The hair itself, drawn over a string: a breath of noise, heard most when little else is.
function brush(s, out, i0, n, to) { let { r, lo, hi, was } = s; const d = (to - was) / n; for (let i = 0; i < n; i++) { r ^= r << 13; r ^= r >>> 17; r ^= r << 5; const v = r / 2147483648; hi += (v - hi) * 0.4; lo += (hi - lo) * 0.05; out[i0 + i] += (hi - lo) * was; was += d; } s.r = r; s.lo = lo; s.hi = hi; s.was = to; }
// Every other sample, once nothing is left over what they can hold.
const HALF = Array.from({ length: 12 }, (_, i) => { const m = 2 * i + 1; return Math.sin(Math.PI * m / 2) / (Math.PI * m) * (0.42 + 0.5 * Math.cos(Math.PI * m / 24) + 0.08 * Math.cos(TAU * m / 24)); });
function halved(x) { const n = x.length / 2, y = new Float32Array(n), at = (i) => (i < 0 || i >= x.length ? 0 : x[i]); for (let i = 0; i < n; i++) { let s = 0.5 * x[2 * i]; if (i > 12 && i < n - 12) for (let j = 0; j < 12; j++) s += HALF[j] * (x[2 * i - 2 * j - 1] + x[2 * i + 2 * j + 1]); else for (let j = 0; j < 12; j++) s += HALF[j] * (at(2 * i - 2 * j - 1) + at(2 * i + 2 * j + 1)); y[i] = s; } return y; }

// ---- What the box makes of what the strings do to the bridge: WOOD, dB every third of an octave, as early as can be (minimum phase).
const N = 4096, F = fft(N), TAPS = 1536, kept = new Map();
function answer(name) {
    if (kept.has(name)) return kept.get(name); const re = new Float32Array(N), im = new Float32Array(N), { from, per, dB } = WOOD[name];
    for (let k = 0; k <= N / 2; k++) { const at = clamp(Math.log2(Math.max(20, k * RATE / N) / from) * per, 0, dB.length - 1), a = Math.min(dB.length - 2, at | 0), low = Math.min(0, Math.log2(Math.max(20, k * RATE / N) / from)) * 14; re[k] = re[(N - k) % N] = (dB[a] + (dB[a + 1] - dB[a]) * (at - a) + low) * Math.LN10 / 20; }
    F(re, im); for (let k = 0; k < N; k++) { const g = (k === 0 || k === N / 2 ? 1 : k < N / 2 ? 2 : 0) / N; re[k] *= g; im[k] *= g; }
    F(re, im); for (let k = 0; k < N; k++) { const e = Math.exp(re[k]), p = im[k]; re[k] = e * Math.cos(p); im[k] = e * Math.sin(p); }
    F(im, re); const hr = new Float32Array(N), hi = new Float32Array(N); for (let i = 0; i < TAPS; i++) hr[i] = re[i] / N * (i > TAPS - 256 ? (TAPS - i) / 256 : 1);
    F(hr, hi); kept.set(name, [hr, hi]); return [hr, hi];
}
function wood(name, x, gain) {
    const [hr, hi] = answer(name), out = new Float32Array(x.length), step = N - TAPS;
    for (let a = 0; a < x.length; a += 2 * step) {
        const re = new Float32Array(N), im = new Float32Array(N); re.set(x.subarray(a, a + step)); if (a + step < x.length) im.set(x.subarray(a + step, a + 2 * step)); F(re, im);
        for (let k = 0; k < N; k++) { const p = re[k] * hr[k] - im[k] * hi[k]; im[k] = re[k] * hi[k] + im[k] * hr[k]; re[k] = p; }
        F(im, re); for (let i = 0; i < N; i++) { if (a + i < out.length) out[a + i] += re[i] * gain / N; if (a + step + i < out.length) out[a + step + i] += im[i] * gain / N; }
    }
    return out;
}
