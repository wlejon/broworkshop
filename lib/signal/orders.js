// lib/signal/orders.js — machines whose speed changes: how a shaft turned, and
// vibration read by orders (times a turn) in place of hertz, so that what belongs
// to the shaft stays in one place while it speeds up.
//
//   const turning = pulses(tacho, { rate, perTurn: 1 });     // or turnsOf(speed, { rate }), or, without a sensor:
//   const turning = followed(x, { rate, from: 5, to: 60 });  // the strongest line that moves
//   const o = orders(x, { rate, turning, unit: 'g' });
//   o.text;  o.lines;  o.figure();  o.map();
//
// Speeds are turns a second; `turning` is { turns (at each sample), speed, how }.

import { extremes, fail, mean, median, only, plural, rateOf, samples, say, vertex } from './common.js';
import { goodLength, realPlanFor } from './fft.js';
import { mapFigure, named, panel, stack } from './plots.js';
import { resample, runningMedian } from './smooth.js';
import { spectrogram } from './spectrum.js';
import { windowOf } from './windows.js';

/** Speeds from turns, by differences over `width` samples. */
function speedOf(turns, rate, width) {
    const n = turns.length, h = Math.max(1, Math.round(width / 2));
    return turns.map((_, i) => { const a = Math.max(0, i - h), b = Math.min(n - 1, i + h); return ((turns[b] - turns[a]) * rate) / (b - a); });
}
/** Turns never go back. */
const rising = (turns) => { for (let i = 1; i < turns.length; i++) if (!(turns[i] > turns[i - 1])) turns[i] = turns[i - 1] + 1e-9; return turns; };

/** From a speed measured along with the signal: a list as long, or one number and `count` samples. */
export function turnsOf(speed, { rate = 1, count = null } = {}) {
    const v = typeof speed === 'number' ? new Float64Array(count || 0).fill(speed) : samples(speed, 'the speed', 2), turns = new Float64Array(v.length);
    if (!v.length) fail('input', 'turnsOf: with one speed for all, `count` samples are to be given');
    if (extremes(v)[0] < 0) fail('input', 'turnsOf: a speed is no less than 0');
    for (let i = 1; i < v.length; i++) turns[i] = turns[i - 1] + (v[i] + v[i - 1]) / (2 * rate);
    return { turns: rising(turns), speed: v, how: 'the speed that was measured' };
}

/** From a pickup that gives `perTurn` pulses a turn: where each rises through the middle of its range. */
export function pulses(tacho, { rate = 1, perTurn = 1 } = {}) {
    const v = samples(tacho, 'the pulses', 16), [lo, hi] = extremes(v), up = lo + 0.6 * (hi - lo), down = lo + 0.4 * (hi - lo), mid = (up + down) / 2, at = [];
    if (!(hi > lo)) fail('input', 'pulses: the pickup never changes');
    let high = v[0] > mid;
    for (let i = 1; i < v.length; i++) {
        if (high) { if (v[i] < down) high = false; continue; }
        if (v[i] < up) continue;
        high = true;
        let k = i;
        while (k > 1 && v[k - 1] > mid) k--;
        at.push(k - 1 + (v[k] === v[k - 1] ? 1 : Math.max(0, Math.min(1, (mid - v[k - 1]) / (v[k] - v[k - 1])))));
    }
    if (at.length < 4) fail('input', `pulses: ${plural(at.length, 'pulse')} in the record; at least 4 are needed to know a speed`);
    let missing = 0;
    for (let i = 2; i + 1 < at.length; i++) if (at[i] - at[i - 1] > 1.6 * Math.max(at[i - 1] - at[i - 2], at[i + 1] - at[i])) missing++;
    const turns = new Float64Array(v.length), m = at.length;
    // Straight between pulses; at the ends on at the speed there is.
    for (let i = 0, k = 0; i < v.length; i++) { while (k < m - 2 && at[k + 1] <= i) k++; turns[i] = (k + (i - at[k]) / (at[k + 1] - at[k])) / perTurn; }
    return { turns, speed: speedOf(turns, rate, median(Float64Array.from({ length: m - 1 }, (_, i) => at[i + 1] - at[i]))), missing, how: `${plural(m, 'pulse')} of the pickup${missing ? `, of which ${missing} more seem to be missing: the speed is wrong there` : ''}` };
}

/** The path through a spectrogram on which the lines stand highest, by dynamic programming. */
function ridge(v, rate, size, from, to) {
    const S = spectrogram(v, { rate, segment: size }), d = S.f[1], a = Math.max(2, Math.ceil((from ?? 3 * d) / d)), b = Math.min(S.f.length - 2, Math.floor((to ?? rate / 5) / d)), wide = b - a + 1, T = S.p.length;
    if (wide < 4 || T < 6) return null;
    const L = S.p.map((r) => Float64Array.from({ length: wide }, (_, k) => Math.log(r[a + k] + 1e-300))), usual = Float64Array.from({ length: wide }, (_, k) => median(Float64Array.from(L, (r) => r[k]))), floor = runningMedian(usual, 31), came = [];
    // What stands at one frequency all along (hum, a resonance) counts for less than what moves.
    const score = (t, k) => L[t][k] - floor[k] - 0.5 * Math.max(0, usual[k] - floor[k]);
    let best = Float64Array.from({ length: wide }, (_, k) => score(0, k));
    for (let t = 1; t < T; t++) {
        const next = new Float64Array(wide), c = new Int32Array(wide);
        for (let k = 0; k < wide; k++) { let top = -Infinity; for (let q = Math.max(0, k - 3); q <= Math.min(wide - 1, k + 3); q++) { const s = best[q] - 0.5 * (q - k) ** 2; if (s > top) { top = s; c[k] = q; } } next[k] = top + score(t, k); }
        best = next; came.push(c);
    }
    let k = 0;
    for (let i = 1; i < wide; i++) if (best[i] > best[k]) k = i;
    const height = best[k] / T, f = new Float64Array(T);
    for (let t = T - 1; t >= 0; t--) { const r = L[t]; f[t] = (a + k + (k > 0 && k < wide - 1 ? vertex(r[k - 1], r[k], r[k + 1])[0] : 0)) * d; if (t) k = came[t - 1][k]; }
    return { t: S.t, f, height, size };
}

/** Turns made to run with a line at `order` in v: its phase beside them is their error. */
function trued(v, turns, order, width) {
    const n = v.length, c = new Float64Array(n), s = new Float64Array(n), w = 2 * Math.PI * order;
    for (let i = 0; i < n; i++) { c[i] = v[i] * Math.cos(w * turns[i]); s[i] = -v[i] * Math.sin(w * turns[i]); }
    const box = (q) => { const S = new Float64Array(n + 1), h = width >> 1; for (let i = 0; i < n; i++) S[i + 1] = S[i] + q[i]; return q.map((_, i) => { const a = Math.max(0, i - h), b = Math.min(n, i + h + 1); return (S[b] - S[a]) / (b - a); }); };
    const re = box(box(c)), im = box(box(s)), size = re.map((q, i) => Math.hypot(q, im[i])), least = 0.2 * median(size), off = new Float64Array(n);
    // Where the line is faint its phase means nothing, and is drawn straight across.
    let last = -1;
    for (let i = 0; i < n; i++) {
        if (size[i] < least) continue;
        let p = Math.atan2(im[i], re[i]);
        if (last >= 0) p += 2 * Math.PI * Math.round((off[last] - p) / (2 * Math.PI));
        off[i] = p;
        for (let j = last + 1; j < i; j++) off[j] = last < 0 ? p : off[last] + ((p - off[last]) * (j - last)) / (i - last);
        last = i;
    }
    for (let j = last + 1; j < n; j++) off[j] = last < 0 ? 0 : off[last];
    return rising(turns.map((q, i) => q + off[i] / w));
}

/**
 * How it turned, from the vibration alone: the line that stands highest between `from` and `to` (Hz,
 * of the line) is followed, and is taken to come `order` times a turn (1). Nothing in the
 * signal says which order it is; that has to be known.
 */
export function followed(x, options = {}) {
    only('followed', options, ['rate', 'from', 'to', 'order', 'segment']);
    const { rate = 1, from = null, to = null, order = 1, segment = null } = options, v = samples(x, 'the signal', 512), n = v.length, base = 2 ** Math.round(Math.log2(2 * Math.sqrt(n)));
    if (!(order > 0)) fail('input', `followed: an order of ${order}`);
    // How long to look at once depends on how fast it speeds up: the length that shows the line best.
    const tried = (segment ? [segment] : [1, 2, 4, 8].map((k) => k * base).filter((s) => s <= n / 6)).map((s) => ridge(v, rate, s, from, to)).filter(Boolean).sort((a, b) => b.height - a.height), r = tried[0];
    if (!r) fail('input', `followed: from ${from} to ${to} Hz there are too few frequencies to follow a line through`);
    if (r.height < 2.5) fail('unclear', 'followed: no line stands out enough to be followed; give pulses, the speed, or a narrower range from `from` to `to`');
    let turns = new Float64Array(n), k = 0;
    const speed = (i) => { const s = i / rate; while (k < r.t.length - 2 && r.t[k + 1] < s) k++; const u = Math.max(0, Math.min(1, (s - r.t[k]) / (r.t[k + 1] - r.t[k]))); return (r.f[k] + u * (r.f[k + 1] - r.f[k])) / order; };
    for (let i = 1, was = speed(0); i < n; i++) { const now = speed(i); turns[i] = turns[i - 1] + (was + now) / (2 * rate); was = now; }
    turns = trued(v, trued(v, turns, order, r.size >> 1), order, r.size >> 1);
    return { turns, speed: speedOf(turns, rate, r.size / 4), height: r.height, how: `the strongest line that moves, taken to come ${order === 1 ? 'once' : `${say(order, 4)} times`} a turn` };
}

/**
 * x by orders. Options: `rate`, `turning` (of pulses, turnsOf or followed), `unit`, `most` (the
 * highest order, 20), `block` (turns to a spectrum: orders are told apart by one over it). Gives { orders,
 * amplitude (of a sine, its root mean square over all blocks), blocks: [{ t, speed, amplitude }], lines: [{ order, amplitude,
 * over (dB above what is about it), most: { amplitude, speed, f } }], rings (Hz at which a
 * line swells, or null), cut(order), text, figure, map }.
 */
export function orders(x, options = {}) {
    only('orders', options, ['rate', 'turning', 'unit', 'most', 'block']);
    const { rate = 1, turning, unit = '' } = options, v = samples(x, 'the signal', 256), n = v.length, u = unit ? ` ${unit}` : '';
    rateOf(rate);
    if (!turning || !turning.turns || turning.turns.length !== n) fail('input', `orders: \`turning\` comes from pulses(), turnsOf() or followed(), with as many samples as the signal (${n})`);
    const { turns, speed } = turning, fast = extremes(speed)[1], least = Math.max(extremes(speed)[0], fast / 20), first = turns[0], all = turns[n - 1] - first, B = options.block || Math.max(4, Math.min(20, Math.round(all / 20)));
    if (!(all >= 2 * B)) fail('input', `orders: ${say(all)} turns in the record; ${2 * B} are needed for spectra of ${B}`);
    const most = Math.min(options.most || 20, rate / 2 / least), N = goodLength(Math.ceil((B * rate) / least)), K = Math.min(N >> 1, Math.floor(most * B)), P = realPlanFor(N), win = windowOf('hann', N), gain = 2 / win.reduce((s, a) => s + a, 0), re = new Float64Array(P.bins), im = new Float64Array(P.bins), y = new Float64Array(N), fine = resample(v, 2, 1), hop = Math.max(B / 4, (all - B) / 400), blocks = [];
    // Between the samples of twice the rate by the cubic through the four about it.
    const at = (p) => { const i = Math.max(1, Math.min(fine.length - 3, Math.floor(p))), t = p - i, a = fine[i - 1], b = fine[i], c = fine[i + 1], d = fine[i + 2]; return b + t * ((c - a / 3 - b / 2 - d / 6) + t * ((a + c) / 2 - b + t * ((d - a) / 6 + (b - c) / 2))); };
    let from = 0;
    for (let q = first; q + B <= turns[n - 1]; q += hop) {
        while (from < n - 2 && turns[from + 1] <= q) from++;
        let k = from, slow = false, m = 0;
        for (let i = 0; i < N; i++) { const g = q + (i * B) / N; while (k < n - 2 && turns[k + 1] <= g) { k++; if (speed[k] < least) slow = true; } y[i] = at(2 * (k + Math.min(1, (g - turns[k]) / (turns[k + 1] - turns[k])))); m += y[i] / N; }
        // Nearly at rest a turn takes for ever.
        if (slow) continue;
        for (let i = 0; i < N; i++) y[i] = (y[i] - m) * win[i];
        P.run(y, re, im);
        blocks.push({ t: (from + k) / 2 / rate, speed: (B * rate) / Math.max(1, k - from), amplitude: Float64Array.from({ length: K + 1 }, (_, j) => gain * Math.hypot(re[j], im[j])) });
    }
    if (!blocks.length) fail('input', `orders: nowhere are there ${B} turns above a twentieth of the highest speed`);
    const list = Float64Array.from({ length: K + 1 }, (_, j) => j / B), power = list.map((_, j) => mean(Float64Array.from(blocks, (b) => b.amplitude[j] ** 2))), dbs = power.map((p) => 10 * Math.log10(p + 1e-300)), floor = runningMedian(dbs, 2 * Math.min(K >> 1, 2 * B) + 1), need = blocks.length < 12 ? 10 : 6, lines = [];
    // What stands at one frequency (hum) passes through many orders and lingers where the speed does; a line of the shaft is there in most blocks.
    const often = list.map((_, j) => 20 * Math.log10(median(Float64Array.from(blocks, (b) => b.amplitude[j])) + 1e-300)), under = runningMedian(often, 2 * Math.min(K >> 1, 2 * B) + 1);
    // A Hann window lays a line over some five values, whose squares add up to one and a half of its own.
    const whole = (a, j) => { let s = 0; for (let i = Math.max(0, j - 2); i <= Math.min(K, j + 2); i++) s += a(i); return Math.sqrt(s / 1.5); }, cut = (order) => { const j = Math.round(order * B); if (!(j >= 0 && j <= K)) fail('input', `orders: ${order} is not among those up to ${say(most)}`); return { speed: Float64Array.from(blocks, (b) => b.speed), t: Float64Array.from(blocks, (b) => b.t), amplitude: Float64Array.from(blocks, (b) => whole((i) => b.amplitude[i] ** 2, j)) }; };
    for (let j = 2; j < K; j++) {
        if (!(dbs[j] >= dbs[j - 1] && dbs[j] > dbs[j + 1] && dbs[j] - floor[j] > need && often[j] - under[j] > need / 2) || (j > 2 && dbs[j - 2] > dbs[j]) || (j + 2 <= K && dbs[j + 2] > dbs[j])) continue;
        const order = (j + vertex(dbs[j - 1], dbs[j], dbs[j + 1])[0]) / B, c = cut(j / B), i = c.amplitude.indexOf(extremes(c.amplitude)[1]);
        lines.push({ order, amplitude: whole((q) => power[q], j), over: dbs[j] - floor[j], swells: c.amplitude[i] / median(c.amplitude), most: { amplitude: c.amplitude[i], speed: c.speed[i], t: c.t[i], f: order * c.speed[i] } });
    }
    lines.sort((a, b) => b.amplitude - a.amplitude);
    lines.splice(12);
    // One line that swells at some speed says that something rings; others that do so at the same frequency confirm it.
    const [slowest, fastest] = extremes(Float64Array.from(blocks, (b) => b.speed)), inside = lines.filter((l) => l.swells > 1.8 && l.most.speed > 1.03 * slowest && l.most.speed < 0.97 * fastest), loud = inside.sort((a, b) => b.most.amplitude - a.most.amplitude)[0], also = loud ? lines.filter((l) => l !== loud && inside.includes(l) && Math.abs(l.most.f / loud.most.f - 1) < 0.06) : [], rings = loud ? loud.most.f : null, minute = (s) => `${say(60 * s, 4)}`;
    const text = [`It turned at ${fastest / slowest < 1.02 ? `about ${minute(slowest)}` : `${minute(slowest)} to ${minute(fastest)}`} turns a minute, by ${turning.how}.`, lines.length ? `What stands out comes ${lines.slice(0, 6).map((l) => `${say(l.order, 3)} times a turn (${say(l.amplitude)}${u})`).join(', ')}.` : 'Nothing stands out at any order: what there is does not go with the shaft.', loud ? `Order ${say(loud.order)} swells to ${say(loud.most.amplitude)}${u} at ${minute(loud.most.speed)} turns a minute, where it is ${say(loud.most.f)} Hz${also.length ? `, and so ${also.length === 1 ? 'does' : 'do'} order ${also.map((l) => say(l.order)).join(', ')} at the same frequency` : ''}: something rings near there.` : ''].filter(Boolean).join(' ');
    return {
        orders: list, amplitude: power.map(Math.sqrt), blocks, lines, rings, cut, block: B, text,
        /** All orders at once, and the strongest ones by speed. */
        figure(more = {}) {
            const a = power.map(Math.sqrt), label = `Amplitude${unit ? ` (${unit})` : ''}`, top = lines.slice(0, 4);
            return stack([
                panel([{ name: 'amplitude', x: list.subarray(1), y: a.subarray(1).map((q) => Math.max(q, 1e-12)) }], { x: 'Order (times a turn)', y: label, logY: true, title: 'By orders', marks: named(lines.slice(0, 6).map((l) => ({ x: l.order, y: a[Math.round(l.order * B)], text: say(l.order) }))) }),
                ...(top.length ? [panel(top.map((l) => { const c = cut(l.order), s = Array.from(c.speed.keys()).sort((p, q) => c.speed[p] - c.speed[q]); return { name: `order ${say(l.order)}`, x: Float64Array.from(s, (i) => 60 * c.speed[i]), y: Float64Array.from(s, (i) => c.amplitude[i]) }; }), { x: 'Turns a minute', y: label, title: 'The strongest by speed' })] : []),
                panel([{ name: 'speed', x: Float64Array.from(blocks, (b) => b.t), y: Float64Array.from(blocks, (b) => 60 * b.speed) }], { x: 'Time (s)', y: 'Turns a minute', title: 'How it turned' }),
            ], more);
        },
        /** Orders over time as colours. */
        map({ floor: depth = 60, ...more } = {}) {
            const W = 240, a = blocks[0].t, b = blocks[blocks.length - 1].t, t = Float64Array.from({ length: W }, (_, i) => a + ((b - a) * i) / (W - 1));
            let k = 0, top = 0;
            for (const q of blocks) top = Math.max(top, extremes(q.amplitude)[1]);
            const low = 20 * Math.log10(top) - depth;
            return mapFigure({ t, f: list, values: Array.from(t, (s) => { while (k < blocks.length - 1 && Math.abs(blocks[k + 1].t - s) <= Math.abs(blocks[k].t - s)) k++; return blocks[k].amplitude.map((q) => Math.max(low, 20 * Math.log10(q + 1e-300))); }), label: `dB of ${unit || '1'}`, yLabel: 'Order (times a turn)' }, { title: 'Orders over time', ...more });
        },
    };
}
