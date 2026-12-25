// dsp.js — what a mix is made with: filters, a bus compressor, and the peak between
// samples. Sound is Float32Array, one for each channel, and is changed in place.

const db = (power) => (power > 0 ? 10 * Math.log10(power) : -200);

/** A second-order filter as [b0, b1, b2, a1, a2]: 'highpass', 'lowpass', 'peak', 'lowshelf', 'highshelf'. */
export function biquad(type, freq, rate, gain, q) {
    const w = 2 * Math.PI * Math.min(freq, rate * 0.49) / rate, c = Math.cos(w), s = Math.sin(w) / (2 * (q || Math.SQRT1_2)), A = 10 ** ((gain || 0) / 40), r = 2 * Math.sqrt(A) * s;
    let b, a;
    if (type === 'highpass') { b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]; a = [1 + s, -2 * c, 1 - s]; }
    else if (type === 'lowpass') { b = [(1 - c) / 2, 1 - c, (1 - c) / 2]; a = [1 + s, -2 * c, 1 - s]; }
    else if (type === 'peak') { b = [1 + s * A, -2 * c, 1 - s * A]; a = [1 + s / A, -2 * c, 1 - s / A]; }
    else if (type === 'lowshelf') { b = [A * (A + 1 - (A - 1) * c + r), 2 * A * (A - 1 - (A + 1) * c), A * (A + 1 - (A - 1) * c - r)]; a = [A + 1 + (A - 1) * c + r, -2 * (A - 1 + (A + 1) * c), A + 1 + (A - 1) * c - r]; }
    else if (type === 'highshelf') { b = [A * (A + 1 + (A - 1) * c + r), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - r)]; a = [A + 1 - (A - 1) * c + r, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - r]; }
    else throw new RangeError(`lib/mixdown: there is no filter '${type}'`);
    return [b[0] / a[0], b[1] / a[0], b[2] / a[0], a[1] / a[0], a[2] / a[0]];
}

/** A channel through a filter. */
export function filter(x, f) {
    const [b0, b1, b2, a1, a2] = f;
    let p = 0, q = 0;
    for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + p; p = b1 * v - a1 * y + q; q = b2 * v - a2 * y; x[i] = y; }
    return x;
}

/** What a filter does at a frequency, in decibels. */
export function responseAt(f, freq, rate) {
    const w = 2 * Math.PI * freq / rate, c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w), [b0, b1, b2, a1, a2] = f;
    return db(((b0 + b1 * c1 + b2 * c2) ** 2 + (b1 * s1 + b2 * s2) ** 2) / ((1 + a1 * c1 + a2 * c2) ** 2 + (a1 * s1 + a2 * s2) ** 2));
}

/** Levels in decibels of all the channels together, one for each hundredth of a second. */
export function levels(channels, rate) {
    const step = Math.round(rate / 100), n = Math.floor(channels[0].length / step), out = new Float32Array(n);
    for (let i = 0; i < n; i++) { let sum = 0; for (const x of channels) for (let k = i * step; k < (i + 1) * step; k++) sum += x[k] * x[k]; out[i] = db(sum / step / channels.length); }
    return out;
}

/**
 * One gain for all the channels, by their level: `threshold` in decibels, `ratio`, `knee`
 * decibels wide, `attack` and `release` in seconds. Gives { most, mean, time }: the most it
 * turned down, the mean where it did, in decibels, and the share of the time it did.
 */
export function compress(channels, rate, o) {
    const n = channels[0].length, { threshold, ratio, knee = 6, attack = 0.03, release = 0.25 } = o, slope = 1 - 1 / ratio, seen = Math.exp(-1 / (rate * 0.01)), up = Math.exp(-16 / (rate * attack)), down = Math.exp(-16 / (rate * release));
    let power = 0, cut = 0, most = 0, sum = 0, count = 0, blocks = 0, was = 1;
    for (let i = 0; i < n; i += 16) {
        const end = Math.min(n, i + 16);
        for (let k = i; k < end; k++) { let p = 0; for (const x of channels) p += x[k] * x[k]; power = p / channels.length + (power - p / channels.length) * seen; }
        const over = db(power) - threshold, want = over <= -knee / 2 ? 0 : over >= knee / 2 ? over * slope : slope * (over + knee / 2) ** 2 / (2 * knee);
        cut = want + (cut - want) * (want > cut ? up : down);
        const gain = 10 ** (-cut / 20);
        // Straight from one gain to the next, so that it is not heard to step.
        for (let k = i; k < end; k++) { const g = was + (gain - was) * (k - i + 1) / (end - i); for (const x of channels) x[k] *= g; }
        was = gain;
        blocks++;
        if (cut > most) most = cut;
        if (cut > 0.1) { sum += cut; count++; }
    }
    return { most, mean: count ? sum / count : 0, time: blocks ? count / blocks : 0 };
}

// The three places between two samples, by a windowed sinc of 24.
const BETWEEN = [1, 2, 3].map((k) => { const f = k / 4, t = Array.from({ length: 24 }, (_, i) => { const x = i - 11 - f, w = 0.5 + 0.5 * Math.cos(Math.PI * x / 12.5); return Math.sin(Math.PI * x) / (Math.PI * x) * w; }), sum = t.reduce((a, b) => a + b, 0); return Float32Array.from(t, (v) => v / sum); });
/** The greatest value the wave takes, between the samples too. */
export function truePeak(channels) {
    let peak = 0;
    for (const x of channels) for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > peak) peak = v; }
    const near = peak * 0.7;
    for (const x of channels) for (let i = 11; i + 13 < x.length; i++) {
        if (Math.abs(x[i]) < near && Math.abs(x[i + 1]) < near) continue;
        for (const t of BETWEEN) { let v = 0; for (let k = 0; k < 24; k++) v += t[k] * x[i - 11 + k]; if (v < 0) v = -v; if (v > peak) peak = v; }
    }
    return peak;
}
