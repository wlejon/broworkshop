// lib/signal/examples/bearing.js — a bearing's vibration, made up with a fault,
// and the fault found again: what is struck once for each ball that passes
// rings the housing, too faint to be seen in the signal or its spectrum. The
// envelope of the band that rings shows how often; the bearing's geometry says
// what is struck that often.
//
//   const b = bearing({ fault: 'outer' });  b.text;  b.figure();

import { stack } from '/lib/signal/plots.js';
import { bandEnvelope, envelopeSpectrum, knockingBand } from '/lib/signal/bands.js';
import { say } from '/lib/signal/common.js';
import { spectrum } from '/lib/signal/spectrum.js';
import { Random } from '/lib/frame/random.js';

/** A deep-groove 6205: nine balls of 7.94 mm on a circle of 39.04 mm. */
export const SKF6205 = { balls: 9, ball: 7.94, pitch: 39.04, angle: 0 };

/** How often a second each part is struck when the shaft turns `shaft` times: a spot on the outer race, on the inner, on a ball (by both races), and the cage's own turning. */
export function faultRates({ balls, ball, pitch, angle = 0 }, shaft) {
    const r = (ball / pitch) * Math.cos((angle * Math.PI) / 180);
    return { outer: (balls / 2) * (1 - r) * shaft, inner: (balls / 2) * (1 + r) * shaft, ball: (pitch / ball) * (1 - r * r) * shaft, cage: ((1 - r) / 2) * shaft };
}

/**
 * Vibration in g: knocks at the fault's rate, each ringing the housing at `rings` Hz and slipping a little in
 * time (an inner race's are louder as they pass under the load), the shaft's
 * imbalance, and noise larger than either.
 */
export function vibration({ bearing = SKF6205, shaft = 29.95, fault = 'outer', rate = 12000, seconds = 5, rings = 3400, damping = 0.05, knock = 2.5, noise = 1, seed = 1 } = {}) {
    const n = Math.round(rate * seconds), x = new Float64Array(n), random = new Random(seed), w = 2 * Math.PI * rings, every = fault ? 1 / faultRates(bearing, shaft)[fault] : Infinity;
    for (let i = 0; i < n; i++) x[i] = noise * random.normal() + 0.3 * Math.sin((2 * Math.PI * shaft * i) / rate) + 0.1 * Math.sin((4 * Math.PI * shaft * i) / rate + 1);
    for (let t = every * random.uniform(); t < seconds; t += every * (1 + 0.005 * random.normal())) {
        const size = knock * (fault === 'inner' ? 1 + 0.6 * Math.cos(2 * Math.PI * shaft * t) : 1), first = Math.ceil(t * rate), last = Math.min(n, first + Math.ceil((8 * rate) / (damping * w)));
        for (let i = first; i < last; i++) { const s = i / rate - t; x[i] += size * Math.exp(-damping * w * s) * Math.sin(w * s); }
    }
    return { x, rate, shaft, bearing };
}

/** Which part's rate stands in the envelope's spectrum, by its first multiples: { fault (or null), band, scores, text, figure }. */
export function diagnose({ x, rate, shaft, bearing }) {
    const band = knockingBand(x, { rate, from: 500 }), s = envelopeSpectrum(x, { rate, band: [band.from, band.to], unit: 'g' }), floor = s.floor(), rates = faultRates(bearing, shaft);
    // Rolling parts slip, so the rate is looked for within a hundredth.
    const over = (f) => { let top = 0; for (let k = 1; k < s.f.length; k++) if (Math.abs(s.f[k] - f) <= Math.max(1.5 * s.bandwidth, 0.01 * f)) top = Math.max(top, s.p[k] / floor[k]); return 10 * Math.log10(top || 1); };
    const scores = Object.entries(rates).map(([part, f]) => ({ part, f, first: over(f), all: over(f) + 0.5 * (over(2 * f) + over(3 * f)) })).sort((a, b) => b.all - a.all), best = scores.find((q) => q.first > 10) || null, name = { outer: 'the outer race', inner: 'the inner race', ball: 'a ball', cage: 'the cage' };
    return {
        fault: best && best.part, band, scores, spectrum: s,
        text: best ? `Something is struck ${say(best.f, 4)} times a second, ${say(best.first)} dB clear of the noise, and rings between ${say(band.from)} and ${say(band.to)} Hz: that is how often a spot on ${name[best.part]} is met at ${say(shaft * 60, 4)} turns a minute. Look at ${name[best.part]}.` : 'None of the bearing\'s rates stands out in the envelope: no fault can be told from this record.',
        figure(options) {
            const plain = spectrum(x, { rate, unit: 'g', segment: 4096 }), e = bandEnvelope(x, { rate, band: [band.from, band.to] }), n = Math.floor(0.1 * e.rate), t = Float64Array.from({ length: n }, (_, i) => i / e.rate);
            return stack([
                { data: { t: Float64Array.from({ length: Math.floor(0.1 * rate) }, (_, i) => i / rate), x: x.subarray(0, Math.floor(0.1 * rate)) }, x: { value: 't', label: 'Time (s)' }, y: { value: 'x', label: 'Vibration (g)' }, mark: 'line', title: 'As measured' },
                { data: { f: plain.f.subarray(1), p: plain.p.subarray(1) }, x: { value: 'f', label: 'Frequency (Hz)' }, y: { value: 'p', label: 'Power density (g²/Hz)', type: 'log' }, mark: 'line', title: 'Its spectrum: the hill where it rings' },
                { data: { t, e: e.envelope.subarray(0, n) }, x: { value: 't', label: 'Time (s)' }, y: { value: 'e', label: 'Envelope (g)' }, mark: 'line', title: 'How large it is in that band' },
                { data: { f: s.f.subarray(1), p: s.p.subarray(1) }, x: { value: 'f', label: 'Frequency (Hz)', domain: [0, 500] }, y: { value: 'p', label: 'Of the envelope (g²/Hz)', type: 'log' }, mark: 'line', title: best ? `Its spectrum: ${say(best.f, 4)} Hz and multiples` : 'Its spectrum' },
            ], options);
        },
    };
}

/** Made and found again. */
export function bearing(options) { const v = vibration(options), d = diagnose(v); return { ...v, ...d, figure: d.figure }; }
