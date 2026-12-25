// lib/signal/two.js — two signals sampled together: what they share, how much
// later the second comes, and what is done to the first on the way.
//
//   const b = between(left, right, { rate: 48000, speed: 343, spacing: 0.2 });
//   b.text;  b.delay;  b.figure();
//
// The delay is where the phases of all frequencies the two share agree, each counted by its
// coherence (Hannan and Thomson), so a loud hum in one alone does not mislead it.

import { fail, median, only, rateOf, samples, say, sayTime, variance } from './common.js';
import { realPlanFor } from './fft.js';
import { lagBetween } from './identify.js';
import { level, lines as plotted, panel, stack, upright } from './plots.js';
import { cross } from './spectrum.js';

/** Coherence that no bin of m passes by chance, once in a hundred times. */
const surely = (c) => 1 - (0.01 / c.f.length) ** (Math.log(1 - c.floor) / Math.log(0.05));

/** The lag (samples) at which the phases agree, near 0: { samples, sign, error, rival: { samples, share }, lags, values }, or null where nothing is shared. */
function agreement(c, n, sure) {
    const N = 2 * n, P = realPlanFor(N), re = new Float64Array(P.bins), im = new Float64Array(P.bins), y = new Float64Array(N), use = [];
    let all = 0, told = 0;
    for (let k = 1; k < c.f.length; k++) {
        if (!(c.coherence[k] > sure)) continue;
        const w = Math.min(100, c.coherence[k] / Math.max(1e-9, 1 - c.coherence[k])), a = Math.atan2(c.im[k], c.re[k]), o = (2 * Math.PI * k) / n;
        use.push({ w, a, o }); all += w; re[k] = w * Math.cos(a); im[k] = w * Math.sin(a);
        // Neighbouring bins of a Hann window tell half the same.
        told += (o * o) / (1.5 * Math.max(1e-10, c.error[k] ** 2));
    }
    if (!use.length) return null;
    P.back(re, im, y);
    // y is by half samples; what lies in the second half comes before.
    const reach = n / 2, at = (j) => y[((j % N) + N) % N];
    let up = 0, down = 0;
    for (let j = -reach; j <= reach; j++) { if (at(j) > at(up)) up = j; if (at(j) < at(down)) down = j; }
    const sign = at(up) >= 0.95 * -at(down) ? 1 : -1, top = sign > 0 ? up : down, value = (d) => { let s = 0; for (const q of use) s += q.w * Math.cos(q.a + q.o * d); return (sign * s) / all; };
    let a = top / 2 - 0.5, b = top / 2 + 0.5;
    const g = (Math.sqrt(5) - 1) / 2;
    for (let i = 0; i < 40; i++) { const p = b - g * (b - a), q = a + g * (b - a); if (value(p) > value(q)) b = q; else a = p; }
    // The next best, beyond where the hill about the best comes down to nothing.
    let left = top, right = top, rival = null;
    while (left > -reach && at(left) * sign > 0) left--;
    while (right < reach && at(right) * sign > 0) right++;
    for (let j = -reach; j <= reach; j++) if ((j < left || j > right) && at(j) * sign > 0 && (rival === null || at(j) * sign > at(rival) * sign)) rival = j;
    const lags = Float64Array.from({ length: 2 * reach + 1 }, (_, i) => (i - reach) / 2);
    return { samples: (a + b) / 2, sign, strength: value((a + b) / 2), error: 1 / Math.sqrt(told), rival: rival === null ? null : { samples: rival / 2, share: at(rival) / at(top) }, lags, values: lags.map((d) => at(2 * d) / (Math.abs(at(top)) || 1)) };
}

/** Stretches of frequency where a test holds, small holes bridged: [{ from, to }], the widest first. */
function stretches(f, holds) {
    const out = [];
    for (let k = 1; k < f.length; k++) if (holds(k)) { const last = out[out.length - 1]; if (last && k - last.b <= 3) last.b = k; else out.push({ a: k, b: k }); }
    return out.sort((p, q) => q.b - q.a - (p.b - p.a)).map(({ a, b }) => ({ from: f[a], to: f[b] }));
}

/**
 * What y has to do with x. Options: `rate`, `names` and `units` of the two, `most` (the longest delay looked
 * for, s; a quarter of the record), `segment` (samples), and for two microphones `speed` (m/s) of what
 * travels and `spacing` (m) between them. Gives { shared, delay (s, positive when y is later) and its `error` (one
 * standard deviation), turned (y is upside down), gain, bands (where they go together), angle, transfer (`cross` with the delay
 * taken out, its phase from -180 to 180), text, figure }.
 */
export function between(x, y, options = {}) {
    only('between', options, ['rate', 'segment', 'most', 'names', 'units', 'speed', 'spacing']);
    const { rate = 1, names = ['the first', 'the second'], units = ['', ''], speed = null, spacing = null } = options, u = samples(x, names[0], 256), v = samples(y, names[1], 256), N = u.length;
    rateOf(rate);
    if (v.length !== N) fail('input', `between: ${N} samples of ${names[0]} and ${v.length} of ${names[1]}`);
    for (const [q, name] of [[u, names[0]], [v, names[1]]]) if (!(variance(q) > 0)) fail('input', `between: ${name} never changes`);
    const most = options.most ? Math.min(N >> 1, Math.ceil(options.most * rate)) : N >> 2, n = options.segment || Math.max(64, Math.min(8192, 2 ** Math.floor(Math.log2(N / 16)))), clamp = (d) => Math.max(-most, Math.min(most, Math.round(d)));
    let shift = clamp(lagBetween(u, v, { rate, most: most / rate }).samples), c, sure, best;
    // Laid on each other first, for what comes later than a segment is long looks like nothing shared.
    for (let i = 0; ; i++) {
        c = cross(shift >= 0 ? u.subarray(0, N - shift) : u.subarray(-shift), shift >= 0 ? v.subarray(shift) : v.subarray(0, N + shift), { rate, segment: n, units });
        sure = surely(c); best = agreement(c, n, sure);
        if (!best || i === 2 || Math.abs(best.samples) <= n / 16) break;
        shift = clamp(shift + best.samples);
    }
    const f = c.f, bands = stretches(f, (k) => c.coherence[k] > Math.max(0.5, sure));
    if (!best) return { shared: false, delay: null, error: null, turned: false, gain: null, bands: [], angle: null, transfer: c, text: `Nothing in ${names[1]} goes with ${names[0]}: at no frequency are they more alike than chance makes them.`, figure: (o) => c.figure(o) };
    const delay = (shift + best.samples) / rate, error = best.error / rate, phase = f.map((q, k) => { const a = Math.atan2(c.im[k], c.re[k]) * (180 / Math.PI) + (360 * k * best.samples) / n; return a - 360 * Math.round(a / 360); }), good = Array.from(f.keys()).filter((k) => k && c.coherence[k] > Math.max(0.5, sure)), used = good.length ? good : Array.from(f.keys()).filter((k) => k && c.coherence[k] > sure), gain = median(Float64Array.from(used, (k) => c.gain[k])), peak = used.reduce((a, k) => (c.gain[k] > c.gain[a] ? k : a), used[0]), per = units[0] !== units[1] ? ` ${units[1] || '1'} for each ${units[0] || '1'}` : ' times';
    const middle = median(Float64Array.from(used, (k) => c.coherence[k])), doubt = best.rival && best.rival.share > 0.9, say1 = [];
    say1.push(bands.length ? `${names[1]} goes with ${names[0]} ${bands.slice(0, 3).map((b) => (b.to > b.from ? `from ${say(b.from)} to ${say(b.to)} Hz` : `at ${say(b.from)} Hz`)).join(', ')}${bands.length > 3 ? ' and in narrower bands' : ''} (coherence ${say(middle, 2)} in the middle of it).` : `${names[1]} has a little to do with ${names[0]}, but nowhere is half of it explained (coherence ${say(middle, 2)} where it is more than chance).`);
    say1.push(Math.abs(delay) < 2 * error ? `They come at the same time, within ${sayTime(2 * error)}` : `${names[delay > 0 ? 1 : 0]} comes ${sayTime(Math.abs(delay))} later, give or take ${sayTime(2 * error)}`);
    if (best.sign < 0) say1[1] += `, and ${names[1]} is upside down`;
    say1[1] += '.';
    if (doubt) say1.push(`What they share is so narrow in frequency that a delay of ${sayTime((shift + best.rival.samples) / rate)} would fit almost as well.`);
    say1.push(`Where they go together ${names[1]} has ${say(gain)}${per} what ${names[0]} has${c.gain[peak] > 2 * gain && used.length > 8 ? `, and most at ${say(f[peak])} Hz, ${say(c.gain[peak])}${per}` : ''}.`);
    let angle = null;
    if (speed) {
        const way = speed * Math.abs(delay);
        say1.push(`At ${say(speed)} m/s that is ${say(way)} m more of way to ${names[delay > 0 ? 1 : 0]}.`);
        if (spacing) {
            if (way <= 1.03 * spacing) { angle = (Math.asin(Math.min(1, way / spacing)) * 180) / Math.PI * Math.sign(delay); say1.push(`With ${say(spacing)} m between them it comes from ${say(Math.abs(angle))} degrees off straight ahead${Math.abs(angle) > 0.5 ? `, on the side of ${names[delay > 0 ? 0 : 1]}` : ''}.`); } else say1.push(`That is more than the ${say(spacing)} m between them: it is an echo, or the delay is not of the way alone.`);
        }
    }
    const text = say1.map((s) => s[0].toUpperCase() + s.slice(1)).join(' ');
    return {
        shared: true, delay, error, turned: best.sign < 0, gain, bands, angle, text, rival: doubt ? (shift + best.rival.samples) / rate : null, transfer: { ...c, phase },
        /** Coherence, gain, phase without the delay, and how well each delay would do. */
        figure(more = {}) {
            const F = f.subarray(1), cut = (q) => q.subarray(1), near = Array.from(best.lags.keys()).filter((i) => Math.abs(best.lags[i] - best.samples) < Math.max(24, n / 16)), unit = 1000;
            return stack([
                panel([{ name: 'coherence', x: F, y: cut(c.coherence) }], { x: 'Frequency (Hz)', y: 'Coherence', domainY: [0, 1], title: 'What the two share', marks: [level(c.floor, 'by chance')] }),
                panel([{ name: 'gain', x: F, y: cut(c.gain).map((q) => Math.max(q, 1e-12)) }], { x: 'Frequency (Hz)', y: 'Gain', logY: true, title: `${names[1]} for each of ${names[0]}` }),
                panel([{ name: 'phase', x: F, y: cut(phase) }], { x: 'Frequency (Hz)', y: 'Phase (degrees)', domainY: [-180, 180], title: `Phase, ${sayTime(delay)} taken out` }),
                panel([{ name: 'agreement', x: Float64Array.from(near, (i) => ((shift + best.lags[i]) / rate) * unit), y: Float64Array.from(near, (i) => best.values[i]) }], { x: 'Delay (ms)', y: 'Agreement', title: 'How well each delay fits', marks: [upright(delay * unit)] }),
            ], more);
        },
        /** The delay alone. */
        delayFigure: (more) => plotted([{ name: 'agreement', x: best.lags.map((d) => ((shift + d) / rate) * 1000), y: best.values }], { x: 'Delay (ms)', y: 'Agreement', title: 'How well each delay fits', marks: [upright(delay * 1000)] }, more),
    };
}
