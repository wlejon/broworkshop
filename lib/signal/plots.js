// lib/signal/plots.js — the figures of this library, each from plain lists by
// lib/figure. Every function takes lib/figure's own options last (size, theme,
// width, height, title, ...), which go before its own.

import { figure, dot, heatmap, line, ribbon, rule, text } from '/lib/figure/index.js';

/** Several series as rows of one table: [{ name, x, y }] to columns x, y and which. */
export function long(series) {
    const n = series.reduce((s, q) => s + q.x.length, 0), x = new Float64Array(n), y = new Float64Array(n), which = new Array(n);
    let k = 0;
    for (const s of series) for (let i = 0; i < s.x.length; i++, k++) { x[k] = s.x[i]; y[k] = s.y[i]; which[k] = s.name; }
    return { x, y, which };
}

/** Lines over one x: `lines([{ name, x, y }], { x: 'Time (s)', y: 'Level (V)', title, logX, logY, marks }, options)`. */
export function lines(series, say, options = {}) { return figure(long(series), { ...panel(series, say), data: undefined, ...options }); }
/** The same as a panel, for a figure of several. */
export function panel(series, { x = 'x', y = 'y', title, logX = false, logY = false, domainX, domainY, marks = [], curve, caption } = {}) {
    const axis = (value, label, log, domain) => ({ value, label, ...(log ? { type: 'log' } : {}), ...(domain ? { domain } : {}) });
    return { data: long(series), x: axis('x', x, logX, domainX), y: axis('y', y, logY, domainY), ...(series.length > 1 ? { color: 'which' } : {}), ...(title ? { title } : {}), ...(caption ? { caption } : {}), marks: [line(curve ? { curve } : {}), ...marks] };
}
/** Panels under each other. */
export const stack = (panels, options = {}) => figure({ columns: 1, width: 760, height: 230 * panels.length, panels, ...options });

/** Dots with a name each: [{ x, y, text }]. */
export const named = (rows) => (rows.length ? [dot(rows, { x: 'x', y: 'y', r: 3.5 }), text(rows, { x: 'x', y: 'y', text: 'text' })] : []);
export const level = (y, label) => rule({ y, ...(label ? { label } : {}) });
export const upright = (x, label) => rule({ x, ...(label ? { label } : {}) });

/** A density with its interval and its peaks named. */
export function spectrumFigure(s, { peaks = [], from = 0, to = Infinity, log = true, ...options } = {}) {
    const keep = [];
    for (let i = 0; i < s.f.length; i++) if (s.f[i] >= from && s.f[i] <= to && (!log || (s.f[i] > 0 && s.p[i] > 0))) keep.push(i);
    const get = (v) => Float64Array.from(keep, (i) => v[i]), rows = { f: get(s.f), p: get(s.p), ...(s.low ? { low: get(s.low), high: get(s.high) } : {}) };
    return figure(rows, {
        x: { value: 'f', label: 'Frequency (Hz)' }, y: { value: 'p', label: `${s.what || 'Power density'} (${s.unit})`, ...(log ? { type: 'log' } : {}) }, title: 'Spectrum',
        marks: [...(s.low ? [ribbon({ x: 'f', y1: 'low', y2: 'high' })] : []), line(), ...named(peaks.map((q) => ({ x: q.f, y: q.p, text: q.text || `${+q.f.toPrecision(4)} Hz` })))], ...options,
    });
}

/** A map of time across and frequency (or scale) up: `values[k]` is a list by frequency for time k. `rising` f; `log` f is laid out evenly by its logarithm. */
export function mapFigure({ t, f, values, label = 'Level (dB)', yLabel = 'Frequency (Hz)', log = false, smooth = false }, options = {}) {
    // No more cells than can be seen.
    const W = Math.min(t.length, 700), H = Math.min(f.length, 400), v = new Float64Array(W * H);
    for (let r = 0; r < H; r++) {
        const row = H === 1 ? 0 : Math.round(((H - 1 - r) * (f.length - 1)) / (H - 1));
        for (let c = 0; c < W; c++) {
            const a = Math.floor((c * t.length) / W), b = Math.max(a + 1, Math.floor(((c + 1) * t.length) / W));
            let top = -Infinity;
            for (let k = a; k < b; k++) if (values[k][row] > top) top = values[k][row];
            v[r * W + c] = top;
        }
    }
    const hT = t.length > 1 ? (t[1] - t[0]) / 2 : 0.5, top = f[f.length - 1], low = f[0], hF = log ? 0 : f.length > 1 ? (f[1] - f[0]) / 2 : 0.5;
    const y = log ? [Math.log2(low), Math.log2(top)] : [low - hF, top + hF];
    return figure([], { x: { label: 'Time (s)' }, y: { label: yLabel, ...(log ? { format: (u) => String(+(2 ** u).toPrecision(3)) } : {}) }, color: { label, scheme: 'viridis' }, marks: [heatmap({ values: v, width: W, height: H, x: [t[0] - hT, t[t.length - 1] + hT], y, xLabel: 'Time (s)', yLabel, label, smooth })], ...options });
}
