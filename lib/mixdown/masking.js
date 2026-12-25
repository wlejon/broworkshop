// masking.js — who covers whom. Levels in third octaves are those bro.ear.loudness hears;
// a sound covers what lies near it, and more of what lies above than below. A cut is made
// in the one that covers, where it needs that band least, and only when it helps.

import { biquad, responseAt } from './dsp.js';

export const BANDS = 28;
/** The middle of each third octave, 25 Hz to 12.5 kHz. */
export const CENTRES = Array.from({ length: BANDS }, (_, i) => 1000 * 2 ** ((i - 16) / 3));
/** The level a sample of RMS 1 is taken to be heard at: a mix at -20 LUFS is then a good 80 dB. */
const FULL = 102;
const FLOOR = 12, UP = 8, DOWN = 24, UNDER = 5;

/** Places to listen at, `seconds` long, spread evenly: [{from, to}] in seconds. */
export function windowsOf(duration, count, seconds) {
    const n = Math.max(1, Math.min(count || 8, Math.floor(duration / (seconds || 1.5)))), long = Math.min(seconds || 1.5, duration);
    return Array.from({ length: n }, (_, i) => { const mid = (i + 0.5) / n * duration, from = Math.max(0, Math.min(duration - long, mid - long / 2)); return { from, to: from + long }; });
}

/** A sound's levels in decibels, [window][band], as bro.ear hears them. */
export function bandLevels(channels, rate, windows) {
    return windows.map(({ from, to }) => {
        const a = Math.round(from * rate), n = Math.max(0, Math.min(channels[0].length, Math.round(to * rate)) - a), x = new Float32Array(Math.max(n, 1));
        // By power, not by sum: what is on one side only is as loud as it is.
        let peak = 0;
        if (channels.length === 1) x.set(channels[0].subarray(a, a + n)); else for (let i = 0; i < n; i++) x[i] = (channels[0][a + i] + channels[1][a + i]) * Math.SQRT1_2;
        for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(x[i]));
        if (n < rate * 0.1 || peak < 1e-5) return new Array(BANDS).fill(-100);
        return Array.from(bro.ear.loudness({ samples: x, sampleRate: rate }, { fullScaleDbSpl: FULL, events: false }).thirdOctaveDb, (v) => (typeof v === 'number' && isFinite(v) ? Math.max(-100, v) : -100));
    });
}

/** The power a sound's levels cover in each band. */
function covers(levels) {
    const out = new Float64Array(BANDS), top = levels.map((v) => 10 ** ((v - UNDER) / 10));
    for (let b = 0; b < BANDS; b++) { let best = 0; for (let k = 0; k < BANDS; k++) { const p = top[k] * 10 ** (-(k <= b ? (b - k) * UP : (k - b) * DOWN) / 10); if (p > best) best = p; } out[b] = best; }
    return out;
}
/** How much a band matters to a sound that has it: about as loud as it is heard. */
const matter = (v) => (v > FLOOR ? 10 ** ((v - FLOOR) * 0.03) - 1 : 0);
/** The share of a band that is lost under a power. */
const lost = (v, power) => Math.max(0, Math.min(1, (10 * Math.log10(power + 1e-12) - v + 6) / 12));

/**
 * The masking among stems by their levels, [stem][window][band]: { each, whole, table }. `each` is the
 * share of a stem that is lost under the others, 0 to 1; `whole` their mean by `weights`;
 * `table[stem][band]` what each band adds.
 */
export function maskingOf(levels, weights, given) {
    const cover = given || levels.map((s) => s.map(covers)), n = levels.length, each = [], table = [];
    for (let i = 0; i < n; i++) {
        const row = new Float64Array(BANDS);
        let gone = 0, all = 0;
        levels[i].forEach((bands, w) => { for (let b = 0; b < BANDS; b++) { const m = matter(bands[b]); if (!m) continue; let power = 0; for (let j = 0; j < n; j++) if (j !== i) power += cover[j][w][b]; const x = m * lost(bands[b], power); gone += x; all += m; row[b] += x; } });
        each.push(all ? gone / all : 0);
        table.push(Array.from(row, (v) => (all ? v / all : 0)));
    }
    const sum = weights.reduce((a, b) => a + b, 0) || 1;
    return { each, whole: each.reduce((a, v, i) => a + v * weights[i], 0) / sum, table };
}

/** Levels after filters given as [{type, freq, gain, q}]. */
export const equalised = (levels, eq, rate) => { const by = CENTRES.map((f) => eq.reduce((a, x) => a + responseAt(biquad(x.type, x.freq, rate, x.gain, x.q), f, rate), 0)); return levels.map((w) => w.map((v, b) => Math.max(-100, v + by[b]))); };

/**
 * The cuts that free the stems from each other: [{stem, for, freq, gain, q, type, share}]. `weights`
 * say who matters most; `most` cuts in one stem, none deeper than `deepest` decibels.
 */
export function carve(levels, weights, rate, options) {
    const { most = 3, deepest = 4, least = 0.0015, skip = [] } = options || {}, n = levels.length, now = levels.map((s) => s.map((w) => w.slice())), cover = now.map((s) => s.map(covers)), cuts = [], own = now.map((s) => { const row = new Float64Array(BANDS); let all = 0; for (const w of s) w.forEach((v, b) => { row[b] += matter(v); all += matter(v); }); return Array.from(row, (v) => (all ? v / all : 0)); });
    let state = maskingOf(now, weights, cover);
    for (let turn = 0; turn < n * 2; turn++) {
        const wants = [];
        for (let i = 0; i < n; i++) for (let b = 4; b < BANDS; b++) if (state.table[i][b] > 0.01) wants.push({ i, b, worth: state.table[i][b] * weights[i] });
        wants.sort((x, y) => y.worth - x.worth);
        let best = null;
        for (const { i, b } of wants.slice(0, 10)) {
            // Who covers most of it there, and can spare it.
            const by = levels.map((_, j) => (j === i ? 0 : now[i].reduce((a, w, k) => a + (matter(w[b]) ? cover[j][k][b] / (cover.reduce((s, c, q) => s + (q === i ? 0 : c[k][b]), 0) + 1e-12) * matter(w[b]) : 0), 0)));
            const j = by.indexOf(Math.max(...by));
            if (j === i || skip.includes(j) || weights[j] > weights[i] || own[j][b] > 0.2 || cuts.filter((c) => c.stem === j).length >= most || cuts.some((c) => c.stem === j && Math.abs(Math.log2(c.freq / CENTRES[b])) < 0.6)) continue;
            const cut = { stem: j, for: i, type: 'peak', freq: Math.round(CENTRES[b]), gain: -Math.min(deepest, own[j][b] < 0.08 ? deepest : 2.5), q: 1.3 };
            const after = equalised(now[j], [cut], rate), trial = now.slice(), covered = cover.slice();
            trial[j] = after;
            covered[j] = after.map(covers);
            const next = maskingOf(trial, weights, covered), share = state.whole - next.whole;
            if (share > least && (!best || share > best.share)) best = { cut, share, next, after, covered: covered[j] };
        }
        if (!best) break;
        cuts.push(Object.assign(best.cut, { share: best.share }));
        now[best.cut.stem] = best.after;
        cover[best.cut.stem] = best.covered;
        state = best.next;
    }
    return cuts;
}
