// lib/signal/bands.js — knocks hidden in noise: the band in which a signal is
// least like noise, and how what is in that band swells and fades. What repeated knocks
// ring (a bearing's fault, a loose part) shows in the envelope's spectrum
// at the rate they come, where the signal's own spectrum only has the ringing.
//
//   const b = knockingBand(x, { rate });        // { from, to, kurtosis }
//   envelopeSpectrum(x, { rate, band: [b.from, b.to] }).peaks();

import { fail, only, rateOf, samples, say } from './common.js';
import { goodLength, planFor, rfft } from './fft.js';
import { spectrum } from './spectrum.js';
import { figure } from '/lib/figure/index.js';

/** What lies from bin a up to bin b of a transform of n samples, as { re, im, rate }: analytic, and with as few samples as hold it. */
function slice(X, n, a, b, rate) {
    const M = goodLength(b - a), re = new Float64Array(M), im = new Float64Array(M), g = (2 * M) / n;
    re.set(X.re.subarray(a, b)); im.set(X.im.subarray(a, b));
    planFor(M).back(re, im);
    for (let i = 0; i < M; i++) { re[i] *= g; im[i] *= g; }
    return { re, im, rate: (M * rate) / n };
}

/**
 * The band, of halves, thirds, quarters and so on of all there is (`depth` 5 times halved), whose
 * envelope is least like that of noise (0 there; a sine has -1): { from, to, kurtosis,
 * bands (all that were tried) }. Knocks stand out in the band in which they ring.
 */
export function knockingBand(x, { rate = 1, depth = 5, from = 0, to = rate / 2 } = {}) {
    const v = samples(x, 'the signal', 256), n = v.length, X = rfft(v), last = n / 2, lo = Math.max(1, Math.round((from * n) / rate)), hi = Math.min(Math.floor(last), Math.round((to * n) / rate)), bands = [];
    rateOf(rate);
    for (let d = 1; d <= depth; d++) for (const parts of d === 1 ? [1, 2, 3] : [2 ** d, 3 * 2 ** (d - 1)]) {
        const wide = (hi - lo) / parts;
        // Too few samples in the band say nothing of its shape.
        if (wide < 64) continue;
        for (let k = 0; k < parts; k++) {
            const a = Math.round(lo + k * wide), b = Math.round(lo + (k + 1) * wide), z = slice(X, n, a, b, rate);
            let two = 0, four = 0;
            for (let i = 0; i < z.re.length; i++) { const p = z.re[i] ** 2 + z.im[i] ** 2; two += p; four += p * p; }
            bands.push({ from: (a * rate) / n, to: (b * rate) / n, parts, kurtosis: two > 0 ? (four * z.re.length) / (two * two) - 2 : 0 });
        }
    }
    if (!bands.length) fail('input', `knockingBand: ${n} samples are too few`);
    const best = bands.reduce((a, b) => (b.kurtosis > a.kurtosis ? b : a));
    return {
        from: best.from, to: best.to, kurtosis: best.kurtosis, bands,
        figure: (o) => figure(bands.map((b) => ({ middle: (b.from + b.to) / 2, kurtosis: b.kurtosis, width: `${say(b.to - b.from)} Hz wide` })), { x: { value: 'middle', label: 'Middle of the band (Hz)' }, y: { value: 'kurtosis', label: 'How unlike noise (0 is noise)' }, color: 'width', mark: 'line', title: `Knocks stand out between ${say(best.from)} and ${say(best.to)} Hz`, ...o }),
    };
}

/** How large what lies in `band` ([from, to] in Hz) is over time: { envelope, rate }, with a lower rate than x where the band is narrow. */
export function bandEnvelope(x, { rate = 1, band = [0, rate / 2] } = {}) {
    const v = samples(x, 'the signal', 32), n = v.length, a = Math.max(1, Math.round((band[0] * n) / rate)), b = Math.min(Math.floor(n / 2), Math.round((band[1] * n) / rate));
    if (b - a < 8) fail('input', `bandEnvelope: between ${say(band[0])} and ${say(band[1])} Hz lie too few frequencies of ${n} samples`);
    const z = slice(rfft(v), n, a, b, rate);
    return { envelope: z.re.map((p, i) => Math.hypot(p, z.im[i])), rate: z.rate };
}

/** The spectrum of that envelope: a Spectrum, whose peaks are how often a second what is in the band comes and goes. */
export function envelopeSpectrum(x, options = {}) {
    only('envelopeSpectrum', options, ['rate', 'band', 'segment', 'unit']);
    const e = bandEnvelope(x, options), s = options.segment ? Math.round((options.segment * e.rate) / (options.rate || 1)) : Math.round(e.envelope.length / 3);
    return spectrum(e.envelope, { rate: e.rate, segment: Math.max(16, Math.min(s, e.envelope.length)), overlap: 0.66, unit: options.unit });
}
