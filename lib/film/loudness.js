// loudness.js — how loud a stereo sound is, as ITU-R BS.1770 and EBU R 128 measure it,
// and bringing it to a target.

/** A power as LUFS, and back. */
export const lufs = (power) => (power > 0 ? -0.691 + 10 * Math.log10(power) : -Infinity);
const powerOf = (l) => 10 ** ((l + 0.691) / 10);

export const gainOf = (db) => 10 ** (db / 20);
export const dbOf = (gain) => (gain > 0 ? 20 * Math.log10(gain) : -Infinity);

// The two filters of K-weighting at any rate: a shelf for the head, a high-pass.
function weighting(rate) {
    let K = Math.tan(Math.PI * 1681.974450955533 / rate), Q = 0.7071752369554196;
    const vh = 10 ** (3.999843853973347 / 20), vb = vh ** 0.4996667741545416;
    let a0 = 1 + K / Q + K * K;
    const shelf = [(vh + vb * K / Q + K * K) / a0, 2 * (K * K - vh) / a0, (vh - vb * K / Q + K * K) / a0, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0];
    K = Math.tan(Math.PI * 38.13547087602444 / rate);
    Q = 0.5003270373238773;
    a0 = 1 + K / Q + K * K;
    return [shelf, [1, -2, 1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]];
}

/** Weighted power summed over the channels, one number for each tenth of a second. */
export function powers(channels, rate) {
    const step = Math.round(rate / 10), n = Math.ceil(channels[0].length / step), out = new Float64Array(n), [s, p] = weighting(rate);
    for (const x of channels) {
        let a1 = 0, a2 = 0, b1 = 0, b2 = 0;
        for (let i = 0, at = 0; i < n; i++) {
            let sum = 0;
            const end = Math.min(x.length, at + step);
            for (; at < end; at++) {
                const v = x[at], y = s[0] * v + a1;
                a1 = s[1] * v - s[3] * y + a2;
                a2 = s[2] * v - s[4] * y;
                const z = p[0] * y + b1;
                b1 = p[1] * y - p[3] * z + b2;
                b2 = p[2] * y - p[4] * z;
                sum += z * z;
            }
            out[i] += sum / step;
        }
    }
    return out;
}

// Means of `width` tenths of a second, one for each tenth, ending there.
function running(p, width) {
    const out = new Float64Array(p.length);
    let sum = 0;
    for (let i = 0; i < p.length; i++) {
        sum += p[i] - (i >= width ? p[i - width] : 0);
        out[i] = Math.max(0, sum) / Math.min(width, i + 1);
    }
    return out;
}

/**
 * { integrated, range, momentary, shortTerm, peak }: LUFS, LU, two lists of LUFS (0.4 s
 * and 3 s) for each tenth of a second, and the greatest sample.
 */
export function measureLoudness(channels, rate) {
    const p = powers(channels, rate), m = running(p, 4), s = running(p, 30);
    const gated = (blocks, first, below) => {
        const loud = blocks.filter((x) => x > powerOf(first));
        if (!loud.length) return [];
        const mean = loud.reduce((a, x) => a + x, 0) / loud.length;
        return loud.filter((x) => x > mean * 10 ** (below / 10));
    };
    const blocks = gated(p.length < 4 ? m : m.slice(3), -70, -10), wide = gated(p.length < 30 ? s : s.slice(29), -70, -20).sort((a, b) => a - b);
    let peak = 0;
    for (const x of channels) for (let i = 0; i < x.length; i++) { const v = x[i] < 0 ? -x[i] : x[i]; if (v > peak) peak = v; }
    return {
        integrated: blocks.length ? lufs(blocks.reduce((a, x) => a + x, 0) / blocks.length) : -Infinity,
        range: wide.length > 1 ? lufs(wide[Math.floor((wide.length - 1) * 0.95)]) - lufs(wide[Math.floor((wide.length - 1) * 0.1)]) : 0,
        momentary: Array.from(m, lufs), shortTerm: Array.from(s, lufs), peak,
    };
}

/** Hold the channels, in place, under a ceiling (a gain, 0..1), turning down 5 ms ahead of what is too loud. Gives the most it turned down, in dB. */
export function limit(channels, rate, ceiling) {
    const n = channels[0].length, W = Math.max(2, Math.round(rate * 0.005)), need = new Float32Array(n);
    let least = 1;
    for (let i = 0; i < n; i++) {
        let v = 0;
        for (const x of channels) { const a = x[i] < 0 ? -x[i] : x[i]; if (a > v) v = a; }
        need[i] = v > ceiling ? ceiling / v : 1;
        if (need[i] < least) least = need[i];
    }
    if (least === 1) return 0;
    // The least of the W from here on, let go slowly, then the mean of the last W of those: never above what is needed.
    const queue = new Int32Array(n), hold = new Float32Array(n), back = Math.exp(-1 / (rate * 0.08));
    let head = 0, tail = 0, g = 1;
    for (let i = -W + 1; i < n; i++) {
        const j = i + W - 1;
        if (j < n) {
            while (tail > head && need[queue[tail - 1]] >= need[j]) tail--;
            queue[tail++] = j;
        }
        if (i < 0) continue;
        while (queue[head] < i) head++;
        const want = need[queue[head]];
        g = want < g ? want : Math.min(want, 1 - (1 - g) * back);
        hold[i] = g;
    }
    let sum = hold[0] * W;
    for (let i = 0; i < n; i++) {
        sum += hold[i] - (i >= W ? hold[i - W] : hold[0]);
        const k = Math.min(1, sum / W);
        for (const x of channels) x[i] *= k;
    }
    // What rounding left.
    for (const x of channels) for (let i = 0; i < n; i++) if (x[i] > ceiling) x[i] = ceiling; else if (x[i] < -ceiling) x[i] = -ceiling;
    return -dbOf(least);
}
