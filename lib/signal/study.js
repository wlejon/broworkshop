// lib/signal/study.js — a first look at a measured signal, in sentences: faults
// of the sampling, drift and steps, mains hum, tones, resonances, what repeats,
// what stands out. Each has its numbers and a figure.
//
//   const s = study({ t, x }, 'is there mains hum?', { unit: 'V' });
//   print(s.answer);                         // what of it bears on the question
//   print(s.text);                           // all of it
//   for (const f of s.findings) f.figure().save(`${f.kind}.png`);
//
// Data are { t, x } (seconds; any order of gaps), { x, rate }, or a table of
// lib/frame with `time` and `value` naming its columns. Nothing here proves a
// cause; it says what is there, and how large.

import { knockingBand, envelopeSpectrum } from './bands.js';
import { dB, extremes, fail, kurtosis, mean, median, only, plural, quantile, samples, say, sayTime, trend, variance } from './common.js';
import { changePoints, events, noiseSd, outliers, rhythm } from './events.js';
import { lines, named, upright } from './plots.js';
import { spectrum } from './spectrum.js';
import { evenly, period, timeFigure } from './time.js';
import { figure, dot, line } from '/lib/figure/index.js';

// Words of a question, and the kinds of finding they are after.
const ASKED = [
    [/\b(?:sampl|gap|missing|clip|saturat|stuck|quality|trust|sensor|dropout|quanti|alias|sound\??$)/i,['sampling', 'gaps', 'missing', 'clipping', 'stuck', 'coarse', 'spikes', 'folding']],
    [/\b(?:drift|trend|creep|slow|rising|falling|warm|shift|step|jump|change|level)/i,['drift', 'steps', 'wander']],
    [/\b(?:hum\b|humm|mains|50 ?hz|60 ?hz|buzz|interference|ground)/i, ['hum']],
    [/\b(?:tone|frequen|whin|whistl|peak|spectr|vibrat|harmonic)/i, ['tone', 'hum', 'resonance', 'repeats']],
    [/\b(?:resonan|ring|rung|natural|mode\b|modes|damp)/i, ['resonance']],
    [/\b(?:period|repeat|cycle|often|regular|rhythm|rate\b|beat|every\b)/i, ['repeats', 'beat', 'knocks', 'tone']],
    [/\b(?:event|burst|knock|clap|bang|impact|spike|outlier|glitch|fault|bearing|anomal|odd|unusual)/i, ['beat', 'knocks', 'events', 'spikes', 'clipping', 'steps']],
    [/\b(?:nois|hiss)/i, ['noise', 'hum']],
];
/** The kinds of finding a question is after; [] for one that names nothing looked for. */
export const asksFor = (question) => ASKED.filter(([re]) => re.test(question)).flatMap(([, k]) => k);

/** The samples and their times out of whatever `study` takes: { t (seconds, or null), x (what is missing as NaN), rate (or null), name (of a table's column) }. */
export function readSamples(data, { rate, time, value } = {}) {
    if (data && typeof data.columnArray === 'function') {
        const cols = data.schema, date = (c) => c.type === 'date', number = (c) => ['f64', 'f32', 'i32'].includes(c.type), tc = time ? cols.find((c) => c.name === time) : cols.find(date) || cols.find((c) => number(c) && /^(t|time|seconds?|timestamp)\b/i.test(c.name)), vc = value ? cols.find((c) => c.name === value) : cols.find((c) => number(c) && c !== tc);
        if (!vc || (time && !tc)) fail('input', `study: no column ${value || time || 'of numbers'} in the table; there are ${cols.map((c) => c.name).join(', ')}`);
        const x = Float64Array.from(data.columnArray(vc.name), (v) => (vc.type === 'i32' && v === -2147483648 ? NaN : v)), t = tc ? Float64Array.from(data.columnArray(tc.name), (v) => (date(tc) ? v / 1000 : v)) : null;
        return { t, x, rate: tc ? null : rate || 1, name: vc.name };
    }
    if (data && data.x) return { t: data.t ? Float64Array.from(data.t, Number) : null, x: Float64Array.from(data.x, (v) => (v === null ? NaN : v)), rate: data.rate || rate || (data.t ? null : 1) };
    if (data && data.length >= 0) return { t: null, x: Float64Array.from(data, (v) => (v === null ? NaN : v)), rate: rate || 1 };
    return fail('input', 'study: data are { t, x }, { x, rate }, a list of samples with the option `rate`, or a table');
}

/** What `study` found, the weightiest first: `findings` as { kind, text, weight, numbers, figure() }, `text`, `answer`. */
export class Study {
    constructor(question, found, about) {
        this.question = question; this.about = about;
        this.findings = found.sort((a, b) => b.weight - a.weight);
        const kinds = question ? asksFor(question) : [], bear = this.findings.filter((f) => kinds.includes(f.kind));
        /** The findings the question is about; without a question, or one that names nothing looked for, all of them. */
        this.asked = kinds.length ? bear : this.findings;
        this.answer = !question ? this.text : bear.length ? bear.map((f) => f.text).join(' ') : kinds.length ? `Nothing of that kind stands out. ${about.text}${this.findings.length ? ` What does: ${this.findings.slice(0, 2).map((f) => f.text).join(' ')}` : ''}` : `The question names nothing that is looked for here, so all of it: ${this.text}`;
    }
    get text() { return [this.about.text, ...this.findings.map((f) => f.text), this.findings.length ? '' : 'Nothing stands out: it looks like noise about a steady level.'].filter(Boolean).join(' '); }
    /** The finding of a kind, or undefined. */
    find(kind) { return this.findings.find((f) => f.kind === kind); }
    /** Writes each finding's figure as `<folder>/<kind>.png`; gives the paths. */
    save(folder, options = {}) { return this.findings.filter((f) => f.figure).map((f, i) => f.figure(options).save(`${folder}/${String(i + 1).padStart(2, '0')}-${f.kind}.png`)); }
}

/**
 * Looks at a signal and says what is in it. Options: `rate` (samples a second,
 * where there are no times), `unit`, `mains` (50 or 60; both are looked for), `time` and
 * `value` (columns of a table).
 */
export function study(data, question = '', options = {}) {
    only('study', options, ['rate', 'unit', 'mains', 'time', 'value']);
    const { unit = '', mains = null } = options, raw = readSamples(data, options), found = [], add = (kind, weight, text, numbers, fig) => found.push({ kind, weight, text, numbers, figure: fig }), u = unit ? ` ${unit}` : '';
    if (raw.x.length < 32) fail('input', `study: ${raw.x.length} samples are too few to say anything of`);
    const timed = sampling(raw, add), { x, rate, start, broken } = timed, n = x.length;
    values(raw, timed, add, u);
    const bad = outliers(x, { sure: 8 });
    // Lone samples far out go by themselves; many are not faults but what the signal is like.
    const lone = bad.places.length <= Math.max(3, n / 500) && alone(bad.places) ? strays(x, bad, rate) : [], y = Float64Array.from(x);
    for (const p of lone) y[p] = bad.clean[p];
    if (lone.length) {
        const worst = lone.reduce((a, b) => (Math.abs(x[b] - bad.clean[b]) > Math.abs(x[a] - bad.clean[a]) ? b : a));
        add('spikes', 5, `${plural(lone.length, 'lone sample')} ${lone.length === 1 ? 'does' : 'do'} not belong with ${lone.length === 1 ? 'its' : 'their'} neighbours, the furthest at ${sayTime(start + worst / rate)} (${say(x[worst])}${u} where ${say(bad.clean[worst])}${u} would do); ${lone.length === 1 ? 'it is' : 'they are'} left out of the rest.`, { places: lone, times: lone.map((p) => start + p / rate) }, (o) => around(x, rate, start, worst, { unit, title: 'The furthest of the lone samples', marks: named([{ x: start + worst / rate, y: x[worst], text: 'out of place' }]), ...o }));
    }
    const sd = Math.sqrt(variance(y));
    if (sd > 0) {
        const flat = slow(y, { rate, start, unit, u, sd }, add);
        if (n >= 128) { const lines2 = tones(flat, { rate, unit, u, mains, sd, broken }, add); beats(flat, { rate, start, unit, u, tones: lines2 }, add); }
    }
    const [lo, hi] = extremes(y), about = { samples: raw.x.length, rate, seconds: n / rate, mean: mean(y), sd, low: lo, high: hi };
    about.text = `${raw.x.length} samples over ${sayTime(n / rate)}, ${say(rate)} a second: a mean of ${say(about.mean)}${u}, a spread of ${say(sd)}${u}, from ${say(lo)} to ${say(hi)}${u}.`;
    return new Study(question, found, about);
}

const alone = (places) => { let runs = 0; for (let i = 1; i < places.length; i++) if (places[i] - places[i - 1] < 3) runs++; return runs <= places.length / 4; };
/**
 * Of the samples far out, those that are no part of what the signal does. Where something knocks at a beat and
 * they come at whole numbers of it from each other, they are its louder knocks, all but any
 * three times as high as the rest. Nor is one that begins or ends a burst.
 */
function strays(x, { places, clean }, rate) {
    if (x.length < 128) return places;
    if (places.length < 5) return quiet(x, places);
    const height = (p) => Math.abs(x[p] - clean[p]), usual = median(Float64Array.from(places, height)), far = places.filter((p) => height(p) > 3 * usual), rest = places.filter((p) => !far.includes(p)), z = Float64Array.from(x), found = [];
    for (const p of far) z[p] = clean[p];
    const t = trend(z), mid = (x.length - 1) / 2;
    for (let i = 0; i < z.length; i++) z[i] -= t.at + t.slope * (i - mid);
    beats(z, { rate, start: 0, unit: '', u: '', tones: [] }, (kind, weight, text, numbers) => { if (kind === 'beat' || kind === 'knocks') found.push(numbers.period * rate); });
    for (const period of found) {
        // Several samples of one knock count once; over many beats a beat that slips is lost.
        const first = rest.filter((p, i) => !i || p - rest[i - 1] > period / 4);
        let c = 0, s = 0, n = 0;
        for (let i = 1; i < first.length; i++) { const k = (first[i] - first[i - 1]) / period; if (k < 40) { c += Math.cos(2 * Math.PI * k); s += Math.sin(2 * Math.PI * k); n++; } }
        if (n >= 4 && Math.hypot(c, s) > Math.max(0.5 * n, Math.sqrt(5 * n))) return far;
    }
    return quiet(x, places, far);
}
/** The places without those in a burst: where the signal about them is much livelier than it mostly is, as in a clap. `far` stay. */
function quiet(x, places, far = []) {
    const step = Float64Array.from(x, (v, i) => (i ? Math.abs(v - x[i - 1]) : 0)), still = median(step);
    const lively = (a, b) => b - a > 8 && median(step.subarray(a, b)) > 2.5 * still;
    const burst = (p) => still > 0 && (lively(Math.min(x.length, p + 3), Math.min(x.length, p + 33)) || lively(Math.max(1, p - 32), Math.max(1, p - 2)));
    return places.filter((p) => far.includes(p) || !burst(p));
}
const around = (x, rate, start, at, { half = 60, marks, ...o }) => { const a = Math.max(0, at - half), b = Math.min(x.length, at + half + 1); return timeFigure(x.subarray(a, b), { rate, start: start + a / rate, marks, ...o }); };

/** Times: uneven, missing, backwards. Gives the signal on an even grid. */
function sampling({ t, x, rate }, add) {
    // The signal as it was mended, with a line at each of the samples named.
    const bad = [], marked = (places, title) => (o) => timeFigure(e.x, { rate: e.rate, start: e.start, title, marks: places.map((i) => T[i]).filter(Number.isFinite).slice(0, 40).map((s) => upright(s)), ...o });
    for (let i = 0; i < x.length; i++) if (!Number.isFinite(x[i]) || (t && !Number.isFinite(t[i]))) bad.push(i);
    if (bad.length) add('missing', 7, `${plural(bad.length, 'sample')} of ${x.length} ${bad.length === 1 ? 'is' : 'are'} missing or not a number; straight lines stand in for ${bad.length === 1 ? 'it' : 'them'}.`, { places: bad }, marked(bad, 'What is missing'));
    if (bad.length > x.length / 2) fail('input', 'study: most of the samples are missing');
    const T = t || Float64Array.from(x, (_, i) => i / rate), back = [];
    let last = -Infinity;
    for (let i = 0; i < T.length; i++) { if (T[i] <= last) back.push(i); else if (Number.isFinite(T[i])) last = T[i]; }
    if (back.length) add('sampling', 8, `${plural(back.length, 'time')} ${back.length === 1 ? 'is' : 'are'} not later than the one before (first at sample ${back[0]}); those samples are left out.`, { places: back }, marked(back, 'Times that go backwards'));
    const e = evenly(T, x, rate ? { rate } : {}), steps = [], at = [];
    last = NaN;
    for (let i = 0; i < T.length; i++) if (Number.isFinite(T[i]) && !(T[i] <= last)) { if (last === last) { steps.push(T[i] - last); at.push(T[i]); } last = T[i]; }
    const seen = (o) => figure({ t: at, step: steps.map((s) => s * 1000) }, { x: { value: 't', label: 'Time (s)' }, y: { value: 'step', label: 'Time to the sample before (ms)' }, title: 'The clock of the samples', marks: [dot({ r: 2 })], ...o });
    const gaps = t ? e.gaps : [];
    if (gaps.length) { const lost = gaps.reduce((s, g) => s + g.to - g.from, 0), most = gaps.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a)); add('gaps', 7, `There ${gaps.length === 1 ? 'is a gap' : `are ${gaps.length} gaps`} in the record, ${sayTime(lost)} in all, the longest of ${sayTime(most.to - most.from)} from ${sayTime(most.from)}.`, { gaps, lost }, seen); }
    if (t) {
        const plain = steps.filter((s) => s <= 3 * e.step), jitter = Math.sqrt(variance(Float64Array.from(plain))) / e.step;
        if (jitter > 0.01) add('sampling', jitter > 0.1 ? 6 : 2, `The samples are not evenly spaced: steps vary by ${say(100 * jitter, 2)}% about ${sayTime(e.step)}, which blurs what is above ${say(0.1 / (jitter * e.step * 2 * Math.PI))} Hz or so.`, { jitter, step: e.step }, seen);
    }
    return { x: e.x, rate: e.rate, start: e.start, broken: gaps.length > 0 };
}

/** The numbers themselves: cut off, stuck, or in coarse steps. */
function values({ x: raw }, { x, rate, start }, add, u) {
    const v = raw.filter(Number.isFinite), n = v.length, [lo, hi] = extremes(v), size = hi - lo;
    if (size === 0) { add('stuck', 10, `It never changes: every sample is ${say(lo)}${u}.`, { value: lo }, (o) => timeFigure(x, { rate, start, title: 'It never changes', ...o })); return; }
    const near = 1e-9 * size, level = (at) => { let held = 0, runs = 0; for (let i = 0; i < n; i++) if (Math.abs(v[i] - at) <= near) { held++; if (i && Math.abs(v[i - 1] - at) <= near) runs++; } return { held, runs }; }, ends = [['top', hi], ['bottom', lo]].map(([end, at]) => ({ end, at, ...level(at) })), kinds = new Set(v).size;
    // Runs at the very end of the range, where a signal of many values would be only for a moment.
    const cut = ends.filter((e) => e.runs >= 3 && e.runs > 0.3 * e.held && e.held > 4 && kinds > 20);
    const both = cut.length && kinds > 20 ? cut : [];
    if (both.length) add('clipping', 9, `It is cut off at the ${both.map((e) => `${e.end} (${say(e.at)}${u}, ${plural(e.held, 'sample')})`).join(' and the ')}: the sensor or its amplifier ran out of range, so peaks are too low and harmonics are made up.`, { ends: both }, (o) => { const at = x.findIndex((a) => Math.abs(a - both[0].at) <= near); return around(x, rate, start, Math.max(0, at), { half: 150, title: 'Where it is cut off', ...o }); });
    let run = 0, longest = 0, from = 0;
    for (let i = 1; i < n; i++) { run = v[i] === v[i - 1] ? run + 1 : 0; if (run > longest) { longest = run; from = i - run; } }
    let same = 0;
    for (let i = 1; i < n; i++) if (v[i] === v[i - 1]) same++;
    const usual = Math.log(n) / -Math.log(Math.min(0.999, Math.max(1e-6, same / n)));
    if (longest + 1 > Math.max(10, 4 * usual) && !both.some((e) => Math.abs(v[from] - e.at) <= near)) add('stuck', 7, `It stands still at ${say(v[from])}${u} for ${plural(longest + 1, 'sample')} from ${sayTime(start + from / rate)}, as when a sensor has dropped out.`, { from, count: longest + 1, value: v[from] }, (o) => around(x, rate, start, Math.min(x.length - 1, from + (longest >> 1)), { half: Math.max(60, longest), title: 'Where it stands still', ...o }));
    if (kinds < 200 && kinds < n / 5) {
        const s = Float64Array.from(new Set(v)).sort(), gaps = Float64Array.from({ length: s.length - 1 }, (_, i) => s[i + 1] - s[i]), step = quantile(gaps, 0.1), sd = Math.sqrt(variance(v));
        if (step > sd / 20) add('coarse', step > sd / 2 ? 5 : 2, `It comes in steps of ${say(step)}${u}${step > sd / 2 ? ', as large as what is measured: finer detail is lost' : `, which adds a noise of ${say(step / Math.sqrt(12))}${u}`}.`, { step, values: kinds }, (o) => figure({ value: v }, { x: { value: 'value', label: `Value${u ? ` (${u.trim()})` : ''}` }, mark: 'histogram', title: 'The values there are', ...o }));
    }
}

/** Slow things: a trend, steps of the level, wandering. Gives the signal without them. */
function slow(y, { rate, start, unit, u, sd }, add) {
    const n = y.length, parts = Math.min(400, Math.floor(n / 8)), w = n / parts, b = Float64Array.from({ length: parts }, (_, k) => mean(y.subarray(Math.floor(k * w), Math.floor((k + 1) * w)))), line1 = trend(b), rise = line1.slope * parts, left = b.map((v, i) => v - line1.at - line1.slope * (i - (parts - 1) / 2)), all = variance(b) * parts, rest = variance(left) * parts;
    const own = noiseSd(b) || 1e-300, cp = changePoints(b, { price: 3, sd: own, least: 3 }), steps = cp.segments.reduce((s, g) => s + g.sd ** 2 * (g.to - g.from), 0), k = cp.places.length, jumps = cp.places.map((p, i) => ({ at: start + (p * w) / rate, from: cp.segments[i].level, to: cp.segments[i + 1].level })), over = (i) => start + ((i + 0.5) * w) / rate;
    const T = Float64Array.from(b, (_, i) => over(i)), show = (other, name, title) => (o) => lines([{ name: 'mean of each block', x: T, y: b }, { name, x: T, y: other }], { x: 'Time (s)', y: unit ? `Level (${unit})` : 'Level', title }, o);
    const stepped = Float64Array.from(b), drawn = y.map((v) => v);
    cp.segments.forEach((g) => stepped.fill(g.level, g.from, g.to));
    // Neighbours that go together make a slope look surer than it is: what is left over is counted by its own memory.
    let r1 = 0;
    for (let i = 1; i < parts; i++) r1 += left[i] * left[i - 1];
    r1 = rest > 0 ? Math.max(0, Math.min(0.99, r1 / rest)) : 0;
    const eff = Math.max(3, (parts * (1 - r1)) / (1 + r1)), t = rest > 0 ? Math.sqrt((Math.max(0, all - rest) / rest) * Math.max(1, eff - 2)) : Infinity;
    const share = (q) => (all > 0 ? 1 - q / all : 0), clear = k > 0 && k <= 8 && share(steps) > 0.6 && jumps.some((j) => Math.abs(j.to - j.from) > 0.3 * sd && Math.abs(j.to - j.from) > 5 * own), straight = t > 5 && share(rest) > 0.4 && Math.abs(rise) > 0.2 * sd;
    if (clear && steps < rest * 0.5) {
        const big = jumps.reduce((a, c) => (Math.abs(c.to - c.from) > Math.abs(a.to - a.from) ? c : a));
        add('steps', 8, `Its level changes ${k === 1 ? 'once' : `${k} times`}: ${k === 1 ? '' : 'most '}at ${sayTime(big.at)}, from ${say(big.from)} to ${say(big.to)}${u}.`, { jumps }, show(stepped, 'level', 'Steps of the level'));
        for (let i = 0; i < n; i++) drawn[i] -= stepped[Math.min(parts - 1, Math.floor(i / w))];
        return drawn;
    }
    if (straight) {
        const perSecond = (rise / n) * rate, [per, word] = Math.abs(perSecond) * 3600 < 100 * sd && n / rate > 600 ? [perSecond * 3600, 'an hour'] : n / rate > 180 ? [perSecond * 60, 'a minute'] : [perSecond, 'a second'];
        add('drift', Math.min(8, 3 + (3 * Math.abs(rise)) / sd), `It drifts ${rise > 0 ? 'up' : 'down'} by ${say(Math.abs(per))}${u} ${word}, ${say(Math.abs(rise))}${u} over the record${share(rest) < 0.8 ? ', though not in a straight line' : ''}.`, { perSecond, total: rise, t }, show(b.map((_, i) => line1.at + line1.slope * (i - (parts - 1) / 2)), 'trend', 'Drift'));
    } else {
        // Slow wandering: blocks far apart differ by much more than neighbours do.
        const wide = Math.sqrt(variance(b));
        if (wide > 6 * own && wide > 0.4 * sd && !period(b, { least: 0.5 })) add('wander', 4, `Its level wanders by ${say(wide)}${u} without a direction, much more than from one ${sayTime(w / rate)} to the next.`, { spread: wide }, show(b.map((_, i) => mean(b.subarray(Math.max(0, i - 10), Math.min(parts, i + 11)))), 'smoothed', 'Wandering of the level'));
    }
    const all2 = trend(y);
    for (let i = 0; i < n; i++) drawn[i] -= all2.at + all2.slope * (i - (n - 1) / 2);
    return drawn;
}

/** Where a frequency shows that lies above half the rate. */
export const folded = (f, rate) => Math.abs(f - rate * Math.round(f / rate));

/** The spectrum: mains, other tones and their multiples, resonances, the noise under them. */
function tones(y, { rate, unit, u, mains, sd, broken }, add) {
    const n = y.length, fine = spectrum(y, { rate, unit, segment: Math.max(64, Math.min(2 ** 17, Math.floor(n / 3.5))) }), list = fine.peaks({ count: 24, over: 13 }).filter((p) => p.sharp && p.f > 3 * fine.bandwidth && p.amplitude > 0.005 * sd), used = new Set(), near = (p, f) => Math.abs(p.f - f) < Math.max(0.6 * fine.bandwidth, 0.0012 * f), show = (peaks, title, from, to) => (o) => fine.figure({ peaks, title, from, to, ...o });
    const hum = (mains ? [mains] : [50, 60]).map((f0) => { const parts = []; for (let k = 1; k <= 12; k++) for (const p of list) if (near(p, k * f0 < rate / 2 ? k * f0 : -1)) parts.push({ ...p, k }); if (!parts.length && f0 > rate / 2) for (const p of list) if (near(p, folded(f0, rate))) parts.push({ ...p, k: 1, folded: true }); return { f0, parts, power: parts.reduce((s, p) => s + p.amplitude ** 2, 0) }; }).sort((a, b) => b.power - a.power)[0];
    // The mains' own frequency or its double has to be there; a lone 150 Hz may be anything.
    if (hum.parts.some((p) => p.k <= 2)) {
        const first = hum.parts.reduce((a, b) => (b.amplitude > a.amplitude ? b : a)), size = Math.sqrt(hum.power / 2), more = hum.parts.filter((p) => p.k > 1).map((p) => p.k);
        for (const p of list) if (hum.parts.some((q) => q.f === p.f)) used.add(p);
        if (first.folded) add('hum', 4, `There is a line at ${say(first.f)} Hz of ${say(first.amplitude)}${u}, just where ${hum.f0} Hz mains hum shows when it is sampled only ${say(rate)} times a second.`, { f: first.f, mains: hum.f0, amplitude: first.amplitude, folded: true }, show([{ ...first, text: `${hum.f0} Hz, folded` }], 'Mains hum, folded down'));
        else add('hum', 4 + Math.min(5, (6 * size) / sd), `There is ${hum.f0} Hz mains hum of ${say(size)}${u} (root mean square)${more.length ? `, with ${more.length === 1 ? 'its multiple' : 'its multiples'} ${more.slice(0, 5).map((k) => k * hum.f0).join(', ')} Hz` : ''}: ${say((100 * size * size) / (sd * sd), 2)}% of all the power.`, { mains: hum.f0, rms: size, parts: hum.parts.map(({ f, amplitude, k }) => ({ f, amplitude, k })) }, show(hum.parts.map((p) => ({ ...p, text: `${p.k * hum.f0} Hz` })), 'Mains hum', 0, Math.min(rate / 2, 1.3 * Math.max(...hum.parts.map((p) => p.f)))));
    }
    // Lines that are multiples of one: the lowest that explains the most.
    const free = list.filter((p) => !used.has(p)), family = (p) => free.filter((q) => { const k = Math.round(q.f / p.f); return k >= 1 && Math.abs(q.f - k * p.f) < Math.max(0.6 * fine.bandwidth, k * 0.3 * fine.bandwidth); }), sets = [];
    let left = free.slice();
    while (left.length && sets.length < 4) {
        const best = left.map((p) => ({ p, all: family(p).filter((q) => left.includes(q)) })).sort((a, b) => b.all.length - a.all.length || b.p.amplitude - a.p.amplitude)[0], strong = left.reduce((a, b) => (b.amplitude > a.amplitude ? b : a)), g = best.all.length >= 3 ? best : { p: strong, all: [strong] };
        sets.push(g); left = left.filter((q) => !g.all.includes(q));
    }
    for (const { p, all } of sets) {
        const size = Math.sqrt(all.reduce((s, q) => s + q.amplitude ** 2, 0) / 2);
        add('tone', 3 + Math.min(5, (6 * size) / sd), all.length > 1 ? `A tone of ${say(p.f, 4)} Hz with ${all.length - 1} of its multiples up to ${say(Math.max(...all.map((q) => q.f)), 4)} Hz, ${say(size)}${u} in all: something repeats ${p.f >= 1 ? `${say(p.f, 4)} times a second` : `every ${sayTime(1 / p.f)}`}.` : `A steady tone at ${say(p.f, 4)} Hz, ${say(p.amplitude)}${u} high (${sayTime(1 / p.f)} to a turn).`, { f: p.f, amplitude: p.amplitude, rms: size, multiples: all.map((q) => q.f) }, show(all, 'Tones', 0, Math.min(rate / 2, 2 * Math.max(...all.map((q) => q.f)))));
    }
    // Hills wider than a tone would be: on a coarser spectrum with more averages.
    const seg = Math.max(64, Math.min(8192, 2 ** Math.floor(Math.log2(n / 12)))), s = n / seg >= 6 ? spectrum(y, { rate, unit, segment: seg }) : null, hills = !s ? [] : s.peaks({ count: 6, over: 5, floor: s.floor(rate / 4) }).filter((p) => p.width > 2 * s.bandwidth && p.f > 2 * p.width / 3 && p.width < rate / 8 && !list.some((q) => Math.abs(q.f - p.f) < p.width && q.amplitude > Math.sqrt(2 * p.p * p.width)));
    for (const p of hills.slice(0, 4)) {
        const q = p.f / p.width;
        add('resonance', 3 + Math.min(3, p.over / 6), `A resonance near ${say(p.f)} Hz, ${say(p.width)} Hz wide: damping of about ${say(100 / (2 * q), 2)}%, so a knock would ring for ${sayTime(q / (Math.PI * p.f) * 3)} or so.`, { f: p.f, width: p.width, damping: 1 / (2 * q), over: p.over }, (o) => s.figure({ peaks: hills.slice(0, 4), title: 'Resonances', ...o }));
    }
    const top = [...list, ...hills].find((p) => p.f > 0.85 * (rate / 2));
    if (top) add('folding', 3, `There is something at ${say(top.f)} Hz, close to half the rate: it may be of a higher frequency folded down, unless a filter came before the sampling.`, { f: top.f }, (o) => fine.figure({ peaks: [top], title: 'Close to half the rate', ...o }));
    if (s) {
        const f = s.floor(), a = [], b = [];
        for (let k = 3; k < 0.9 * s.f.length; k++) { a.push(Math.log10(s.f[k])); b.push(Math.log10(f[k])); }
        // Evenly by the logarithm, else the high end is all that counts.
        const x = Float64Array.from({ length: 40 }, (_, i) => a[0] + ((a[a.length - 1] - a[0]) * i) / 39), z = x.map((v) => b[a.findIndex((c) => c >= v - 1e-12)]), g = trend(z), slope = g.slope / (x[1] - x[0]), word = slope > -0.4 ? (slope < 0.4 ? 'even over all frequencies (white)' : 'stronger towards high frequencies') : slope > -1.4 ? 'stronger towards low frequencies, about as 1/f' : 'much stronger towards low frequencies, as of something that wanders or is smoothed';
        add('noise', 1, `The noise under it all is ${word}, ${say(Math.sqrt(median(f)))}${u ? `${u}/√Hz` : ' a root hertz'} in the middle${broken ? ' (the gaps, bridged by straight lines, lower it)' : ''}.`, { slope, density: Math.sqrt(median(f)) }, (o) => figure({ f: s.f.subarray(1), p: s.p.subarray(1) }, { x: { value: 'f', label: 'Frequency (Hz)', type: 'log' }, y: { value: 'p', label: `Power density (${s.unit})`, type: 'log' }, marks: [line()], title: 'The noise', ...o }));
    }
    return [...sets.map((g) => ({ f: g.p.f })), ...hum.parts.map((p) => ({ f: p.f }))];
}

/** What comes again: a shape that repeats, events that stand out and their beat, knocks hidden in noise. */
function beats(y, { rate, start, unit, u, tones: known }, add) {
    const n = y.length, r = period(y, { rate, least: 0.5 });
    if (r && !known.some((k) => Math.abs(k.f * r.period - 1) < 0.03)) add('repeats', 2 + 4 * r.strength, `It repeats itself every ${sayTime(r.period)} (${say(100 * r.strength, 2)}% alike from one turn to the next).`, r, (o) => timeFigure(y, { rate, start, unit, to: 6 * r.period, title: `It repeats every ${sayTime(r.period)}`, marks: [1, 2, 3, 4, 5].map((k) => upright(start + k * r.period)), ...o }));
    const flat = kurtosis(y), size = y.map(Math.abs), wide = Math.max(1, Math.round(0.002 * n)), e = events(size, { rate, sure: 8, gap: wide / rate });
    let said = false;
    if (flat > 4.5 && e.events.length && e.events.length < n / 20) {
        const b = rhythm(e.times), tops = e.events.map((q) => q.height), marks = (list) => list.slice(0, 40).map((t) => upright(start + t));
        said = !!b;
        if (b) add('beat', 8, `Events stand out ${b.text}: ${plural(e.events.length, 'event')}, ${say(median(tops))}${u} high as a rule.`, { ...b, times: e.times.map((t) => start + t) }, (o) => timeFigure(y, { rate, start, unit, to: Math.min(n / rate, 12 * b.period), title: `Events ${b.text}`, marks: marks(e.times.filter((t) => t < 12 * b.period)), ...o }));
        else add('events', 5, `${plural(e.events.length, 'event')} ${e.events.length === 1 ? 'stands' : 'stand'} out, ${e.events.length === 1 ? 'at' : 'the largest at'} ${sayTime(start + e.events.reduce((a, c) => (c.height > a.height ? c : a)).top)}${e.events.length > 3 ? ', at no regular beat' : ''}.`, { times: e.times.map((t) => start + t), heights: tops }, (o) => timeFigure(y, { rate, start, unit, title: 'What stands out', marks: marks(e.times), ...o }));
    }
    if (said || n < 4096) return;
    const band = knockingBand(y, { rate });
    // Noise by itself reaches a little above 0, the more the fewer samples the band holds.
    const held = ((band.to - band.from) * n) / rate, chance = 6 * Math.sqrt(20 / held);
    if (band.kurtosis < Math.max(0.5, chance)) return;
    const s = envelopeSpectrum(y, { rate, band: [band.from, band.to], unit }), found = s.peaks({ count: 8, over: 13, from: 4 * s.bandwidth }), lowest = found.filter((p) => found.filter((q) => { const k = Math.round(q.f / p.f); return Math.abs(q.f - k * p.f) < s.bandwidth; }).length >= 2).sort((a, b) => a.f - b.f)[0] || found[0];
    if (!lowest) return;
    // Knocks go on: what swells so in a part of the time only is a note, or a voice.
    const part = Math.floor(n / 6), wide2 = 6 * s.bandwidth, goesOn = part * (band.to - band.from) / rate < 200 ? 6 : [0, 1, 2, 3, 4, 5].filter((k) => envelopeSpectrum(y.subarray(k * part, (k + 1) * part), { rate, band: [band.from, band.to] }).peaks({ count: 12, over: 8 }).some((p) => Math.abs(p.f - lowest.f) < wide2)).length;
    if (goesOn < 4) return;
    add('knocks', 7, `Between ${say(band.from)} and ${say(band.to)} Hz it swells and fades ${say(lowest.f, 4)} times a second (${say(dB(lowest.p / s.floor()[lowest.k]))} dB clear), as when something is struck that often and rings there.`, { f: lowest.f, period: 1 / lowest.f, band: [band.from, band.to], kurtosis: band.kurtosis }, (o) => s.figure({ peaks: found.slice(0, 5), title: `The envelope between ${say(band.from)} and ${say(band.to)} Hz`, from: 0, to: Math.min(s.rate / 2, 8 * lowest.f), ...o }));
}
