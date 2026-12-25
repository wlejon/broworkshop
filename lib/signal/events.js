// lib/signal/events.js — where something happens: changes of level, spread or
// slope, samples that do not belong, events above the noise, and whether
// events keep a beat.
//
//   changePoints(x).segments;                    // [{ from, to, level, sd }]
//   outliers(x).places;
//   const e = events(x, { rate });  rhythm(e.times);   // { period, spread, chance, ... } or null
//   const w = new Watch({ level: 5, sd: 0.2, shift: 0.3 });  w.next(v);   // 1, 0 or -1, sample by sample

import { normal } from '/lib/frame/distributions.js';
import { fail, mean, median, robustSd, samples, say, sayTime, variance } from './common.js';
import { timeFigure } from './time.js';
import { upright } from './plots.js';

/** The spread of what is quick in x, whatever its level does: from the differences of neighbours. */
export function noiseSd(x) { const d = new Float64Array(Math.max(1, x.length - 1)); for (let i = 1; i < x.length; i++) d[i - 1] = x[i] - x[i - 1]; return robustSd(d, 0) / Math.SQRT2; }

/**
 * The samples from which x is another: of its level ('level'), its level and
 * spread ('both'), or the slope of straight pieces ('slope'), the best division of all (PELT, exact) at
 * a `price` for each change. Noise that wanders by itself makes changes that are none;
 * `price` above its 1 has fewer. The work grows with the square of the longest stretch without a
 * change, so past some ten thousand samples give means of blocks (levels() has them). Gives { places, segments: [{ from, to, level, sd, slope }], figure }.
 */
export function changePoints(x, { kind = 'level', price = 1, least = null, sd = null, rate = 1 } = {}) {
    const v = samples(x, 'the signal', 4), n = v.length, m = mean(v), kinds = { level: 1, both: 2, slope: 2 };
    if (!kinds[kind]) fail('input', `changePoints: 'level', 'both' or 'slope', not ${kind}`);
    const short = Math.max(least ?? 2, kind === 'both' ? 3 : kind === 'slope' ? 3 : 1), s = sd ?? (noiseSd(v) || Math.sqrt(variance(v)) || 1), S = new Float64Array(n + 1), Q = new Float64Array(n + 1), T = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) { const a = v[i] - m; S[i + 1] = S[i] + a; Q[i + 1] = Q[i] + a * a; T[i + 1] = T[i] + a * i; }
    const about = (a, b) => { const k = b - a, t = S[b] - S[a]; return Math.max(0, Q[b] - Q[a] - (t * t) / k); };
    const about2 = (a, b) => { const k = b - a, c = (a + b - 1) / 2, d = T[b] - T[a] - c * (S[b] - S[a]), w = (k * (k * k - 1)) / 12; return Math.max(0, about(a, b) - (w ? (d * d) / w : 0)); };
    // Under a hundredth of the noise a segment's spread is not believed, or a flat stretch would cost nothing.
    const cost = kind === 'level' ? (a, b) => about(a, b) / (s * s) : kind === 'slope' ? (a, b) => about2(a, b) / (s * s) : (a, b) => (b - a) * Math.log(Math.max(about(a, b) / (b - a), 1e-4 * s * s));
    const beta = price * (kinds[kind] + 2) * Math.log(n), F = new Float64Array(n + 1).fill(Infinity), from = new Int32Array(n + 1);
    F[0] = -beta;
    let live = [0];
    for (let b = short; b <= n; b++) {
        if (b >= 2 * short) live.push(b - short);
        let best = Infinity, at = 0;
        const c = new Float64Array(live.length);
        for (let i = 0; i < live.length; i++) { c[i] = F[live[i]] + cost(live[i], b); if (c[i] < best) { best = c[i]; at = live[i]; } }
        F[b] = best + beta; from[b] = at;
        // A beginning that is already worse by the price never comes back.
        live = live.filter((_, i) => c[i] <= F[b]);
    }
    const places = [];
    for (let b = from[n]; b > 0; b = from[b]) places.push(b);
    places.reverse();
    const ends = [0, ...places, n], segments = places.concat(n).map((b, i) => { const a = ends[i], part = v.subarray(a, b), k = b - a, c = (a + b - 1) / 2, w = (k * (k * k - 1)) / 12; return { from: a, to: b, level: mean(part), sd: Math.sqrt(variance(part)), slope: w ? ((T[b] - T[a] - c * (S[b] - S[a])) / w) * rate : 0 }; });
    return { places, times: places.map((p) => p / rate), segments, figure: (o = {}) => timeFigure(v, { rate, title: `${places.length} change${places.length === 1 ? '' : 's'}`, marks: places.slice(0, 40).map((p) => upright(p / rate)), ...o }) };
}

/**
 * Samples that lie further from the median of the `width` about them than `sure`
 * times the spread, that of these few or of the whole record about its running median, whichever is larger (a handful
 * alone is often close together by chance): { places, clean (x with the median in their stead), sure }. Unless
 * given, `sure` is what noise as long as x would pass once in a thousand records, and at least 5.
 */
export function outliers(x, { width = 11, sure = null } = {}) {
    const v = samples(x, 'the signal', 3), n = v.length, h = Math.floor(width / 2), clean = Float64Array.from(v), places = [], middle = new Float64Array(n), near = new Float64Array(n), most = sure ?? Math.max(5, normal().beyond(0.0005 / n));
    for (let i = 0; i < n; i++) { const w = v.subarray(Math.max(0, i - h), Math.min(n, i + h + 1)); middle[i] = median(w); near[i] = robustSd(w, middle[i]); }
    // Where most samples are their own median the few that are not make the spread.
    const left = v.map((a, i) => a - middle[i]), whole = robustSd(left, 0) || Math.sqrt(variance(left));
    for (let i = 0; i < n; i++) if (Math.abs(left[i]) > most * Math.max(near[i], whole)) { places.push(i); clean[i] = middle[i]; }
    return { places, clean, sure: most };
}

/**
 * Where x stands out: from passing `high` until it is back under `low`, for no
 * less than `least` seconds, gaps up to `gap` seconds bridged. Without `high` it is `sure` (6) spreads above the
 * median, and `low` half way down. Gives { events: [{ from, to, top, height, area }] in seconds, times (of the tops), high, low }.
 */
export function events(x, { rate = 1, high = null, low = null, sure = 6, least = 0, gap = 0 } = {}) {
    const v = samples(x), m = median(v), s = robustSd(v, m), up = high ?? m + sure * (s || Math.sqrt(variance(v)) || 1), down = low ?? (up + m) / 2, raw = [];
    if (down > up) fail('input', `events: low (${say(down)}) is above high (${say(up)})`);
    for (let i = 0; i < v.length; i++) {
        if (!(v[i] >= up)) continue;
        let a = i, b = i, top = i;
        while (a > 0 && v[a - 1] > down) a--;
        while (b + 1 < v.length && v[b + 1] > down) { b++; if (v[b] > v[top]) top = b; }
        const last = raw[raw.length - 1];
        if (last && (a - last.b) / rate <= gap) { last.b = b; if (v[top] > v[last.top]) last.top = top; } else raw.push({ a, b, top });
        i = b;
    }
    const kept = raw.filter((e) => (e.b - e.a + 1) / rate >= least).map((e) => { let area = 0; for (let i = e.a; i <= e.b; i++) area += (v[i] - m) / rate; return { from: e.a / rate, to: (e.b + 1) / rate, top: e.top / rate, height: v[e.top], area }; });
    return { events: kept, times: kept.map((e) => e.top), high: up, low: down };
}

/**
 * The beat that times keep, some of them missing or extra: { period, start,
 * spread (how far they lie off it, s), kept (the share on it), missed (beats without
 * one), chance (that times without any beat lie so near one) }, or null.
 */
export function rhythm(times, { least = 4 } = {}) {
    const t = Float64Array.from(times).sort(), n = t.length;
    if (n < least) return null;
    const gaps = Float64Array.from({ length: n - 1 }, (_, i) => t[i + 1] - t[i]).filter((g) => g > 0), wide = t[n - 1] - t[0];
    if (!gaps.length) return null;
    const mid = median(gaps), fit = (p0) => {
        // Beats counted from each event to the next, then a line through them, twice.
        let p = p0, s = t[0], use = Array.from(t, (_, i) => i);
        const k = new Float64Array(n);
        for (let i = 1; i < n; i++) k[i] = k[i - 1] + Math.round((t[i] - t[i - 1]) / p);
        for (let pass = 0; pass < 4; pass++) {
            const km = mean(use.map((i) => k[i])), tm = mean(use.map((i) => t[i]));
            let a = 0, b = 0;
            for (const i of use) { a += (k[i] - km) * (t[i] - tm); b += (k[i] - km) ** 2; }
            if (!(b > 0)) return null;
            p = a / b; s = tm - p * km;
            if (!(p > 0)) return null;
            for (let i = 0; i < n; i++) k[i] = Math.round((t[i] - s) / p);
            use = Array.from(t, (_, i) => i).filter((i) => Math.abs(t[i] - s - k[i] * p) < 0.2 * p);
            if (use.length < least) return null;
        }
        const off = Math.sqrt(use.reduce((q, i) => q + (t[i] - s - k[i] * p) ** 2, 0) / use.length), beats = new Set(use.map((i) => k[i])).size, all = Math.round(wide / p) + 1;
        // Rayleigh's test: how far the phases, as arrows, go one way.
        let c = 0, d = 0;
        for (let i = 0; i < n; i++) { const a = (2 * Math.PI * (t[i] - s)) / p; c += Math.cos(a); d += Math.sin(a); }
        return { period: p, start: s, spread: off, kept: use.length / n, missed: Math.max(0, all - beats), chance: Math.min(1, 10 * Math.exp(-(c * c + d * d) / n)), score: Math.hypot(c, d) / n - 0.3 * Math.max(0, 1 - beats / all) };
    };
    const tries = [mid, mid / 2, mean(gaps), Math.min(...gaps)].map((p) => fit(p)).filter(Boolean).sort((a, b) => b.score - a.score);
    if (!tries.length || tries[0].chance > 0.01) return null;
    const { score, ...best } = tries[0];
    return { ...best, text: `one every ${sayTime(best.period)}, within ${sayTime(best.spread)}${best.missed ? `, ${best.missed} missing` : ''}` };
}

/**
 * Watches a level as samples come (CUSUM, both ways): next(v) gives 1 or -1 when the level has
 * risen or fallen by about `shift` (half of it is let pass), else 0. `limit` spreads (8) of
 * evidence are asked: fewer are quicker and err more.
 */
export class Watch {
    constructor({ level, sd, shift = sd, limit = 8 }) { if (!(sd > 0) || !Number.isFinite(level)) fail('input', 'Watch: the level and its spread, sd, are needed'); Object.assign(this, { level, sd, shift, limit }); this.reset(); }
    reset() { this.up = 0; this.down = 0; this.count = 0; this.since = null; return this; }
    next(v) {
        const z = (v - this.level) / this.sd, k = this.shift / this.sd / 2;
        this.up = Math.max(0, this.up + z - k); this.down = Math.max(0, this.down - z - k);
        if (this.up === 0 && this.down === 0) this.since = null; else if (this.since === null) this.since = this.count;
        this.count++;
        return this.up > this.limit ? 1 : this.down > this.limit ? -1 : 0;
    }
}
