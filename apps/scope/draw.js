// apps/scope/draw.js — the signal over time and its spectrogram, drawn from
// samples for the stretch that is seen; axes all plots here share.

import { fitCanvas } from '/lib/kit/gauges.js';
import { realPlanFor } from '/lib/signal/fft.js';
import { windowOf } from '/lib/signal/index.js';
import { say } from '/lib/signal/common.js';

export const INK = { bg: '#0a0c10', grid: '#1a202c', text: '#8d98aa', line: '#5c9dff', over: '#7fe6a8', mark: '#e6c07f', select: 'rgba(92, 157, 255, 0.16)', head: '#ffffff', bad: '#ff8585' };
/** Room at the left and below for the axes, the same in all three plots so that times stand under each other. */
export const LEFT = 52, FOOT = 18;

/** Round numbers from a to b, about `count`. */
export function ticks(a, b, count) {
    const raw = (b - a) / Math.max(1, count), p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw * 0.999), out = [];
    if (!(raw > 0) || !step) return [a];
    for (let k = Math.ceil(a / step - 1e-9); k * step <= b + 1e-9 * step; k++) out.push(+(k * step).toPrecision(12));
    return out;
}
/** 1, 2 and 5 of each power of ten. */
export function logTicks(a, b) { const out = []; for (let e = Math.floor(Math.log10(a)); e <= Math.log10(b); e++) for (const k of [1, 2, 5]) { const v = k * 10 ** e; if (v >= a && v <= b) out.push(+v.toPrecision(6)); } return out; }
export const hertz = (f) => (f >= 1000 ? `${+(f / 1000).toPrecision(3)}k` : say(f));

/** A canvas made ready: dark, with { ctx, w, h, x0, y1 } of the part inside the axes. */
export function begin(canvas) {
    const { ctx, w, h } = fitCanvas(canvas);
    ctx.fillStyle = INK.bg; ctx.fillRect(0, 0, w, h);
    ctx.font = '11px system-ui'; ctx.lineWidth = 1; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    return { ctx, w, h, x0: LEFT, y1: h - FOOT };
}
/** Lines and numbers: `xs` and `ys` are [[place, label], ...]; labels too near to the last are left out. */
export function axes({ ctx, w, x0, y1, h }, xs, ys) {
    ctx.strokeStyle = INK.grid; ctx.fillStyle = INK.text;
    let last = -Infinity;
    ctx.textAlign = 'center';
    for (const [x, label] of xs) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, y1); ctx.stroke(); if (x - last > 44 && x < w - 14) { ctx.fillText(label, x, (y1 + h) / 2); last = x; } }
    last = Infinity;
    ctx.textAlign = 'right';
    for (const [y, label] of ys) { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(w, y); ctx.stroke(); if (Math.abs(last - y) > 15 && y > 7 && y < y1 - 5) { ctx.fillText(label, x0 - 6, y); last = y; } }
    ctx.textAlign = 'left';
}

/** The least and greatest of any stretch of x, quickly. */
export class Extremes {
    constructor(x) {
        this.x = x; this.block = 256;
        const n = Math.ceil(x.length / 256);
        this.lo = new Float32Array(n); this.hi = new Float32Array(n);
        for (let k = 0; k < n; k++) { let a = Infinity, b = -Infinity; for (let i = k * 256, e = Math.min(x.length, i + 256); i < e; i++) { const v = x[i]; if (v < a) a = v; if (v > b) b = v; } this.lo[k] = a; this.hi[k] = b; }
    }
    of(a, b) {
        const { x, lo, hi } = this;
        let p = Infinity, q = -Infinity, i = a;
        while (i < b) { if (i % 256 === 0 && i + 256 <= b) { const k = i / 256; if (lo[k] < p) p = lo[k]; if (hi[k] > q) q = hi[k]; i += 256; } else { const v = x[i++]; if (v < p) p = v; if (v > q) q = v; } }
        return [p, q];
    }
}

/** Time to and from a plot's pixels. */
export const across = (view, x0, w) => ({ to: (t) => x0 + ((t - view.from) / (view.to - view.from)) * (w - x0), at: (x) => view.from + ((x - x0) / (w - x0)) * (view.to - view.from) });

function stretch(ctx, X, y0, y1, view, w) {
    if (view.select) { ctx.fillStyle = INK.select; const a = Math.max(LEFT, X.to(view.select[0])), b = Math.min(w, X.to(view.select[1])); if (b > a) ctx.fillRect(a, y0, b - a, y1 - y0); }
    if (view.head !== null && view.head >= view.from && view.head <= view.to) { ctx.strokeStyle = INK.head; ctx.beginPath(); ctx.moveTo(X.to(view.head), y0); ctx.lineTo(X.to(view.head), y1); ctx.stroke(); }
}
/** One line or, where many samples fall on a pixel, the band they fill. `off` is where x begins, in samples. */
function wave(ctx, extremes, off, rate, view, X, Y, color, w) {
    const { x } = extremes, a = Math.max(0, Math.floor(view.from * rate) - off - 1), b = Math.min(x.length, Math.ceil(view.to * rate) - off + 2), each = ((view.to - view.from) * rate) / (w - LEFT);
    if (b <= a) return;
    if (each < 3) { ctx.strokeStyle = color; ctx.lineWidth = 1.2; ctx.beginPath(); for (let i = a; i < b; i++) { const px = X.to((i + off) / rate), py = Y(x[i]); if (i === a) ctx.moveTo(px, py); else ctx.lineTo(px, py); } ctx.stroke(); ctx.lineWidth = 1; return; }
    ctx.fillStyle = color;
    for (let px = LEFT; px < w; px++) { const i = Math.floor(X.at(px) * rate) - off, j = Math.ceil(X.at(px + 1) * rate) - off; if (j <= 0 || i >= x.length) continue; const [lo, hi] = extremes.of(Math.max(0, i), Math.min(x.length, Math.max(i + 1, j))); if (hi >= lo) { const top = Y(hi); ctx.fillRect(px, top, 1, Math.max(1, Y(lo) - top)); } }
}

/** The signal, and over it what the filter makes of it (`filtered` { extremes, from }). `view` is { from, to, select, head, marks }. */
export function drawTrace(canvas, rec, extremes, filtered, view) {
    const P = begin(canvas), { ctx, w, x0, y1 } = P, X = across(view, x0, w), n = rec.x.length;
    let [lo, hi] = extremes.of(Math.max(0, Math.min(n - 1, Math.floor(view.from * rec.rate))), Math.max(1, Math.min(n, Math.ceil(view.to * rec.rate))));
    if (rec.sound) { hi = Math.max(-lo, hi, 1e-4); lo = -hi; }
    const room = 0.06 * (hi - lo || 1), Y = (v) => y1 - ((v - lo + room) / (hi - lo + 2 * room)) * y1;
    axes(P, ticks(view.from, view.to, (w - x0) / 90).map((t) => [X.to(t), `${+t.toPrecision(7)} s`]), ticks(lo - room, hi + room, y1 / 34).map((v) => [Y(v), say(v)]));
    ctx.save(); ctx.beginPath(); ctx.rect(x0, 0, w - x0, y1); ctx.clip();
    wave(ctx, extremes, 0, rec.rate, view, X, Y, filtered ? 'rgba(92, 157, 255, 0.45)' : INK.line, w);
    if (filtered) wave(ctx, filtered.extremes, filtered.from, rec.rate, view, X, Y, INK.over, w);
    ctx.strokeStyle = INK.mark;
    for (const t of view.marks || []) if (t >= view.from && t <= view.to) { ctx.beginPath(); ctx.moveTo(X.to(t), 0); ctx.lineTo(X.to(t), 9); ctx.stroke(); }
    stretch(ctx, X, 0, y1, view, w);
    ctx.restore();
}

// Viridis at nine places, straight between.
const COLORS = [[68, 1, 84], [71, 44, 122], [59, 81, 139], [44, 113, 142], [33, 144, 141], [39, 173, 129], [92, 200, 99], [170, 220, 50], [253, 231, 37]], SHADES = new Uint8Array(1024);
for (let i = 0; i < 256; i++) { const p = (i / 255) * 8, k = Math.min(7, Math.floor(p)), u = p - k; for (let c = 0; c < 3; c++) SHADES[4 * i + c] = COLORS[k][c] + u * (COLORS[k + 1][c] - COLORS[k][c]); SHADES[4 * i + 3] = 255; }

/** Where a frequency stands among those shown: from 0 at the least to 1 at the greatest; and back. */
export function scaleOf(rate, log) {
    const top = rate / 2, low = log ? top / 1000 : 0;
    return { low, top, log, to: (f) => (log ? Math.log(Math.max(f, 1e-12 * top) / low) / Math.log(top / low) : f / top), at: (u) => (log ? low * (top / low) ** u : u * top) };
}

/**
 * The spectrogram of a stretch as pixels, W by H: at each column the strongest of up to three spectra that fall on it, 80 dB
 * from the strongest down. Gives { data, W, H, size (samples to a spectrum) }.
 */
export function mapOf(x, rate, from, to, W, H, scale) {
    const n = Math.max(1, (to - from) * rate), size = Math.min(4096, Math.max(64, 2 ** Math.round(Math.log2(2 * Math.sqrt(n))))), P = realPlanFor(size), win = windowOf('hann', size), y = new Float64Array(size), re = new Float64Array(P.bins), im = new Float64Array(P.bins), power = new Float64Array(P.bins), all = new Float32Array(W * H), rows = Array.from({ length: H }, (_, r) => { const a = (scale.at(1 - (r + 1) / H) * size) / rate, b = (scale.at(1 - r / H) * size) / rate; return [a, b]; });
    let top = 1e-30;
    for (let c = 0; c < W; c++) {
        const wide = n / W, times = Math.max(1, Math.min(3, Math.floor((2 * wide) / size)));
        power.fill(0);
        for (let q = 0; q < times; q++) {
            const mid = Math.round(from * rate + (c + (q + 0.5) / times) * wide), a = mid - (size >> 1);
            let mean = 0, had = 0;
            for (let i = 0; i < size; i++) { const v = x[a + i]; if (v === undefined) y[i] = NaN; else { y[i] = v; mean += v; had++; } }
            mean /= had || 1;
            for (let i = 0; i < size; i++) y[i] = y[i] === y[i] ? (y[i] - mean) * win[i] : 0;
            P.run(y, re, im);
            for (let k = 0; k < P.bins; k++) { const p = re[k] * re[k] + im[k] * im[k]; if (p > power[k]) power[k] = p; }
        }
        for (let r = 0; r < H; r++) {
            const [a, b] = rows[r];
            let v = 0;
            // Between bins straight, over several the strongest.
            if (b - a < 1) { const m = (a + b) / 2, k = Math.min(P.bins - 2, Math.floor(m)); v = power[k] + (m - k) * (power[k + 1] - power[k]); } else for (let k = Math.ceil(a); k <= b && k < P.bins; k++) if (power[k] > v) v = power[k];
            all[r * W + c] = v;
            if (v > top) top = v;
        }
    }
    const data = new Uint8ClampedArray(4 * W * H);
    for (let i = 0; i < all.length; i++) { const s = 4 * Math.round(255 * Math.max(0, 1 + (10 * Math.log10(all[i] / top + 1e-30)) / 80)); data[4 * i] = SHADES[s]; data[4 * i + 1] = SHADES[s + 1]; data[4 * i + 2] = SHADES[s + 2]; data[4 * i + 3] = 255; }
    return { data, W, H, size };
}

const held = document.createElement('canvas');
let holds = null;
/** The spectrogram; `band` is a list of frequencies to rule across. The picture is worked out again only when `key` is another. */
export function drawMap(canvas, rec, view, scale, key, band = []) {
    const P = begin(canvas), { ctx, w, x0, y1 } = P, X = across(view, x0, w), W = Math.max(1, Math.floor(w - x0)), H = Math.max(1, Math.floor(y1)), Y = (f) => y1 - scale.to(f) * y1, id = `${key} ${view.from} ${view.to} ${W} ${H} ${scale.log}`;
    if (id !== holds) {
        const m = mapOf(rec.x, rec.rate, view.from, view.to, W, H, scale), c = held.getContext('2d');
        held.width = W; held.height = H;
        const image = c.createImageData(W, H);
        image.data.set(m.data); c.putImageData(image, 0, 0); holds = id;
    }
    axes(P, ticks(view.from, view.to, (w - x0) / 90).map((t) => [X.to(t), `${+t.toPrecision(7)} s`]), (scale.log ? logTicks(scale.low, scale.top) : ticks(0, scale.top, y1 / 40)).map((f) => [Y(f), hertz(f)]));
    ctx.drawImage(held, x0, 0, W, H);
    ctx.save(); ctx.beginPath(); ctx.rect(x0, 0, w - x0, y1); ctx.clip();
    ctx.strokeStyle = INK.over; ctx.setLineDash([5, 4]);
    for (const f of band) { ctx.beginPath(); ctx.moveTo(x0, Y(f)); ctx.lineTo(w, Y(f)); ctx.stroke(); }
    ctx.setLineDash([]);
    stretch(ctx, X, 0, y1, view, w);
    ctx.restore();
}
