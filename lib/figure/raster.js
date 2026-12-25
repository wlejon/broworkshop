// lib/figure/raster.js — what is drawn as pixels, at whatever scale the output
// has: clouds of very many dots, grids of numbers; and long lines thinned to
// what the pixels can show.

import { parse } from "./color.js";
import { cloud, large } from "./gpu.js";

/** A picture item that is made once for each scale it is asked for at. */
export function picture(box, smooth, draw) {
    const made = new Map();
    return {
        k: 'image', x: box.x, y: box.y, w: box.w, h: box.h, smooth,
        make(scale) {
            const s = Math.max(0.5, Math.min(8, scale)), key = s.toFixed(3);
            if (!made.has(key)) {
                const c = document.createElement('canvas');
                draw(c, s);
                if (made.size > 3) made.clear();
                made.set(key, c);
            }
            return made.get(key);
        },
    };
}

/** The colours of a layer's rows as places in a short list: `{ codes, rgb }`. */
export function paintOf(values, map) {
    const codes = new Int32Array(values.length), rgb = [], of = new Map(), at = new Map();
    for (let i = 0; i < values.length; i++) {
        let k = of.get(values[i]);
        if (k === undefined) {
            const css = map(values[i]);
            k = at.get(css);
            if (k === undefined) { k = rgb.length; at.set(css, k); rgb.push(parse(css) || [128, 128, 128, 1]); }
            // A column of categories is looked up by value; one of a million numbers is not worth keeping.
            if (of.size < 4096) of.set(values[i], k);
        }
        codes[i] = k;
    }
    return { codes, rgb };
}

/**
 * Dots as a density: each pixel's opacity goes with the logarithm of how many
 * dots are on it, its colour the mean of theirs. `x` and `y` are what gpu.js
 * takes, `paint` paintOf()'s or null for one `color`. `layer` is what the
 * GPU's copy of the columns is kept for.
 */
export function dotCloud(layer, box, x, y, paint, color, theme) {
    const n = x.values.length, item = picture(box, true, (c, s) => {
        const w = Math.max(1, Math.round(box.w * s)), h = Math.max(1, Math.round(box.h * s)), dot = Math.max(1, Math.round(s * (n > 200000 ? 1 : 1.5)));
        const how = { box, w, h, dot, low: theme.dark ? 0.3 : 0.22, one: parse(color) }, img = new ImageData(w, h);
        c.width = w; c.height = h;
        if (large(n)) img.data.set(cloud(layer, x, y, paint, how)); else counted(img.data, x.px(), y.px(), paint, how);
        c.getContext('2d').putImageData(img, 0, 0);
    });
    item.cloud = true;
    return item;
}

function counted(d, xs, ys, paint, { box, w, h, dot, low, one }) {
    const n = xs.length, count = new Float32Array(w * h), sx = w / box.w, sy = h / box.h, at = (dot - 1) >> 1, sum = paint ? [new Float32Array(w * h), new Float32Array(w * h), new Float32Array(w * h)] : null;
    for (let i = 0; i < n; i++) {
        const u = Math.floor((xs[i] - box.x) * sx) - at, v = Math.floor((ys[i] - box.y) * sy) - at, q = paint ? paint.rgb[paint.codes[i]] : null;
        for (let b = Math.max(0, v); b < Math.min(h, v + dot); b++) for (let a = Math.max(0, u); a < Math.min(w, u + dot); a++) {
            const k = b * w + a;
            count[k]++;
            if (q) { sum[0][k] += q[0]; sum[1][k] += q[1]; sum[2][k] += q[2]; }
        }
    }
    let top = 0;
    for (let k = 0; k < count.length; k++) if (count[k] > top) top = count[k];
    const scale = 1 / Math.log1p(top || 1);
    for (let k = 0; k < count.length; k++) {
        const m = count[k];
        if (!m) continue;
        const o = 4 * k;
        for (let j = 0; j < 3; j++) d[o + j] = sum ? sum[j][k] / m : one[j];
        d[o + 3] = 255 * (low + (1 - low) * Math.log1p(m) * scale);
    }
}

/** A grid of numbers through a colour scale; its cells stay square-edged unless `smooth`. */
export function gridImage(g, scale, box, smooth) {
    return picture(box, !!smooth, (c) => {
        const { width: w, height: h, values } = g, img = new ImageData(w, h), d = img.data, seen = new Map();
        c.width = w; c.height = h;
        const lut = scale.lut ? scale.lut.map(parse) : null, none = parse(scale.unknown || '#808080');
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
            const v = values[(box.flipY ? h - 1 - j : j) * w + (box.flipX ? w - 1 - i : i)], o = 4 * (j * w + i);
            let q;
            if (v !== v || v == null) q = none;
            else if (lut) { const u = scale.pos(v); q = u === u ? lut[Math.max(0, Math.min(255, Math.round(u * 255)))] : none; }
            else { const s = scale.map(v); q = seen.get(s); if (!q) seen.set(s, q = parse(s)); }
            d[o] = q[0]; d[o + 1] = q[1]; d[o + 2] = q[2]; d[o + 3] = 255;
        }
        c.getContext('2d').putImageData(img, 0, 0);
    });
}

/** For each half pixel along x: the first, least, greatest and last point there. */
export function decimate(x, y, idx, box) {
    const out = [];
    let col = NaN, first = -1, lo = -1, hi = -1, last = -1;
    const flush = () => {
        if (first < 0) return;
        const some = [...new Set([first, lo, hi, last])].sort((a, b) => a - b);
        for (const k of some) out.push(x[idx[k]], y[idx[k]]);
        first = -1;
    };
    for (let k = 0; k < idx.length; k++) {
        const i = idx[k], u = x[i], v = y[i];
        if (u !== u || v !== v) { flush(); if (out.length && out[out.length - 1] === out[out.length - 1]) out.push(NaN, NaN); continue; }
        if (u < box.x - box.w || u > box.x + 2 * box.w) continue;
        const c = Math.floor(u * 2);
        if (c !== col || first < 0) { flush(); col = c; first = lo = hi = last = k; continue; }
        if (v < y[idx[lo]]) lo = k;
        if (v > y[idx[hi]]) hi = k;
        last = k;
    }
    flush();
    return Float64Array.from(out);
}
