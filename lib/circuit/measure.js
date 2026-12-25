// lib/circuit/measure.js — what a run or a response says, as numbers.
//
//   const r = b.ac({ input: 'in', from: 1, to: 1e6 });
//   band(r, 'out');                        // { kind, gain, db, low, high, center, q }: where it falls by 3 dB
//   gainAt(r, 'out', 1000).db;
//   const t = b.tran({ end: 20e-3 });
//   wave(t, 'out', { from: 10e-3 });       // { min, max, ripple, mean, rms, ac, period, hertz, duty }
//   edge(t, 'out');                        // { from, to, rise, delay, overshoot, settle }
//   distortion(t, 'out', { hertz: 1000, from: 10e-3 }).thd;

const seriesOf = (run, what) => (typeof what === 'string' ? run.v(what) : what);
const mix = (a, b, s) => a + (b - a) * s;

/** Where a list passes a level between two of its places: { k, s }, from `k0` on by `way`. */
function passes(list, level, k0, way) {
    for (let k = k0; k + way >= 0 && k + way < list.length; k += way) { const a = list[k] - level, b = list[k + way] - level; if ((a >= 0) !== (b >= 0)) return { k, s: a / (a - b), way }; }
    return null;
}

// ---- Over frequency ----

/** The gain at a frequency, between the points calculated: { mag, db, phase }. */
export function gainAt(r, net, hertz) {
    const { f } = r, v = r.v(net), n = f.length;
    if (hertz < f[0] * (1 - 1e-9) || hertz > f[n - 1] * (1 + 1e-9)) throw new RangeError(`circuit: ${hertz} Hz is outside what was calculated, ${f[0]} to ${f[n - 1]} Hz`);
    let k = 0;
    while (k < n - 2 && f[k + 1] < hertz) k++;
    const s = n < 2 ? 0 : Math.min(1, Math.max(0, Math.log(hertz / f[k]) / Math.log(f[k + 1] / f[k]))), j = Math.min(k + 1, n - 1), db = mix(v.db[k], v.db[j], s);
    return { mag: 10 ** (db / 20), db, phase: mix(v.phase[k], v.phase[j], s) };
}

/**
 * Where the response has fallen by `down` dB from its greatest: `low` and `high` in Hz, null where it has not within
 * what was calculated; `kind` lowpass, highpass, bandpass or flat.
 */
export function band(r, net, { down = 20 * Math.log10(Math.SQRT2) } = {}) {
    const { f } = r, { db } = r.v(net);
    let top = 0;
    for (let k = 1; k < db.length; k++) if (db[k] > db[top]) top = k;
    const at = (way) => { const p = passes(db, db[top] - down, top, way); return p ? f[p.k] * (f[p.k + way] / f[p.k]) ** p.s : null; }, low = at(-1), high = at(1);
    const center = low && high ? Math.sqrt(low * high) : null;
    return { kind: low && high ? 'bandpass' : high ? 'lowpass' : low ? 'highpass' : 'flat', gain: 10 ** (db[top] / 20), db: db[top], peak: f[top], low, high, center, q: center ? center / (high - low) : null };
}

/** How steep the response falls or rises between two frequencies, dB for each decade. */
export const slope = (r, net, from, to) => (gainAt(r, net, to).db - gainAt(r, net, from).db) / Math.log10(to / from);

// ---- In time ----

/** The points of a run from one time to another, with its ends between the steps. */
function cut(run, what, from, to) {
    const { t } = run, v = seriesOf(run, what), T = [], X = [], n = t.length, last = Math.min(to, t[n - 1]), at = (x) => { let k = 0; while (k < n - 2 && t[k + 1] < x) k++; return mix(v[k], v[k + 1], (x - t[k]) / (t[k + 1] - t[k])); };
    if (!(last > from)) throw new RangeError(`circuit: nothing was calculated from ${from} to ${to} s; the run ends at ${t[n - 1]} s`);
    T.push(from); X.push(at(from));
    for (let k = 0; k < n; k++) if (t[k] > from && t[k] < last) { T.push(t[k]); X.push(v[k]); }
    T.push(last); X.push(at(last));
    return { T, X };
}
const over = (T, X, f) => { let s = 0; for (let k = 1; k < T.length; k++) s += (T[k] - T[k - 1]) * f(X[k - 1], X[k]); return s / (T[T.length - 1] - T[0]); };

/** A net's voltage over a stretch of time. `ripple` is from its least to its most; the period is by passing the middle upwards. */
export function wave(run, net, { from = 0, to = Infinity } = {}) {
    const { T, X } = cut(run, net, from, to), min = X.reduce((a, b) => Math.min(a, b)), max = X.reduce((a, b) => Math.max(a, b)), mean = over(T, X, (a, b) => (a + b) / 2), square = over(T, X, (a, b) => (a * a + a * b + b * b) / 3), middle = (min + max) / 2, ups = [], downs = [];
    // Noise about the middle is not a period: it has to have gone well below before it counts again.
    let armed = X[0] < middle, high = X[0] > middle;
    const back = (max - min) * 0.1;
    for (let k = 1; k < T.length && max - min > 1e-9; k++) {
        const s = (middle - X[k - 1]) / (X[k] - X[k - 1] || 1), t = mix(T[k - 1], T[k], s);
        if (X[k] < middle - back) armed = true;
        if (X[k] > middle + back) high = true;
        if (armed && X[k - 1] < middle && X[k] >= middle) { ups.push(t); armed = false; }
        if (high && X[k - 1] > middle && X[k] <= middle) { downs.push(t); high = false; }
    }
    const period = ups.length > 1 ? (ups[ups.length - 1] - ups[0]) / (ups.length - 1) : null, first = period && ups[0], fall = period && downs.find((t) => t > first);
    return { min, max, ripple: max - min, mean, rms: Math.sqrt(square), ac: Math.sqrt(Math.max(0, square - mean * mean)), period, hertz: period ? 1 / period : null, duty: fall ? Math.min(1, (fall - first) / period) : null };
}

/**
 * A step from one level to another: `rise` from 10 to 90 percent, `delay` from `at` to the middle, `overshoot` as a
 * share of the step, `settle` until it stays within `within` of it.
 */
export function edge(run, net, { from = 0, to = Infinity, at = from, within = 0.01 } = {}) {
    const { T, X } = cut(run, net, from, to), a = X[0], b = X[X.length - 1], d = b - a;
    if (Math.abs(d) < 1e-9) return { from: a, to: b, rise: null, delay: null, overshoot: 0, settle: 0 };
    const y = X.map((x) => (x - a) / d), time = (level) => { const p = passes(y, level, 0, 1); return p ? mix(T[p.k], T[p.k + 1], p.s) : null; };
    let k = y.length - 1;
    while (k > 0 && Math.abs(y[k - 1] - 1) <= within) k--;
    return { from: a, to: b, rise: time(0.9) - time(0.1), delay: time(0.5) - at, overshoot: Math.max(0, y.reduce((p, q) => Math.max(p, q)) - 1), settle: T[k] - at };
}

/** The parts of a wave at a frequency and its multiples over whole periods: { first, harmonics, thd }. */
export function distortion(run, net, { hertz, from = 0, to = Infinity, count = 9 } = {}) {
    const end = Math.min(to, run.t[run.t.length - 1]), periods = Math.floor((end - from) * hertz + 1e-6);
    if (periods < 1) throw new RangeError('circuit: the run is shorter than one period');
    // Evenly spaced, so that the sums over whole periods are exact.
    const n = 64 * count, size = [];
    const list = Array.from({ length: n * periods }, (_, k) => run.at(from + k / (n * hertz)).v(net));
    for (let h = 1; h <= count; h++) { let re = 0, im = 0; list.forEach((v, k) => { const w = 2 * Math.PI * h * (k % n) / n; re += v * Math.cos(w); im += v * Math.sin(w); }); size.push(2 * Math.hypot(re, im) / list.length); }
    return { first: size[0], harmonics: size.slice(1), thd: Math.hypot(...size.slice(1)) / size[0] };
}
