// texture.js — the look of paint on paper: colours that lie unevenly, washes with a dark rim, the paper's grain.
//
//   const paint = paints(ctx, { keep: ['#fffaf0'] });       // for drawPlay and lib/draw's figures
//   wash(ctx, outline, '#6f9aa8', { seed: 3 });              // a shape in water colour
//   paperOver(ctx, w, h);                                    // at the end, over all
//
// All of it is made once from a seed by the processor, and is the same on every machine. (For pictures that are
// painted by water itself there is lib/paint; a film needs thirty of them a second.)

import { chance, even, waver } from '/lib/draw/line.js';
import { createWashes } from '/lib/draw/wash.js';

// Smooth noise that repeats after `n` cells, 0 to 1.
function field(n, seed) {
    const v = Float32Array.from({ length: n * n }, (_, i) => chance(seed, i));
    return (x, y) => {
        const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g), a = ((i % n) + n) % n, b = (a + 1) % n, c = (((j % n) + n) % n) * n, d = ((((j + 1) % n) + n) % n) * n;
        return (v[c + a] * (1 - u) + v[c + b] * u) * (1 - w) + (v[d + a] * (1 - u) + v[d + b] * u) * w;
    };
}

/** A page painted unevenly in one grey, `w` by `h`: pools, the marks of a wide brush, and grain. It repeats at its edges where they are multiples of 512. */
export function paintedPage(w = 1536, h = 512, { seed = 1, pools = 1, grain = 1 } = {}) {
    const c = new OffscreenCanvas(w, h), ctx = c.getContext('2d'), im = ctx.createImageData(w, h), big = field(8, seed), mid = field(32, seed + 1), long = field(64, seed + 2), fine = field(256, seed + 3);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
        const tooth = fine(x / 2, y / 2) - 0.5, v = 178 + pools * (58 * (big(x / 64, y / 64) - 0.5) + 30 * (mid(x / 16, y / 16) - 0.5) + 18 * (long(x / 32, y / 8) - 0.5)) + grain * (34 * tooth + (tooth > 0.32 ? 26 : 0));
        im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
        im.data[i + 3] = 255;
    }
    ctx.putImageData(im, 0, 0);
    return c;
}

/** Colours as washes of themselves, for a figure's `paint`. `keep` are left flat, `gentle` is as lib/draw/wash.js has it. */
export const paints = (ctx, { seed = 1, keep = [], gentle = {}, grain = 0.5, pool = 0.42 } = {}) => createWashes(ctx, paintedPage(1536, 512, { seed }), { keep, gentle, grain, pool });

let sheets = new Map();
/** The paper's grain over a finished picture: it takes a little light away, and gives a little. */
export function paperOver(ctx, w, h, { strong = 0.5, seed = 5, size = 1 } = {}) {
    let c = sheets.get(seed);
    if (!c) {
        const g = 512, t = field(256, seed), fibre = field(64, seed + 1);
        c = new OffscreenCanvas(g, g);
        const q = c.getContext('2d'), im = q.createImageData(g, g);
        for (let y = 0, i = 0; y < g; y++) for (let x = 0; x < g; x++, i += 4) {
            // Lit from the upper left, as rough paper is.
            const at = (a, b) => t(a / 2, b / 2) + 0.6 * fibre(a / 8, b / 8), k = at(x + 1, y + 1) - at(x - 1, y - 1);
            im.data[i] = im.data[i + 1] = im.data[i + 2] = k > 0 ? 255 : 30;
            im.data[i + 3] = Math.min(255, Math.abs(k) * 130);
        }
        q.putImageData(im, 0, 0);
        sheets.set(seed, c);
    }
    ctx.save();
    ctx.globalAlpha *= strong * 0.6;
    const p = ctx.createPattern(c, 'repeat');
    if (size !== 1) p.setTransform({ a: size, b: 0, c: 0, d: size, e: 0, f: 0 });
    ctx.fillStyle = p;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
}

/** An outline that has run: each point moved out or in, `spread` px at the most, in waves of several lengths. */
export function run(points, spread, seed = 1) {
    const p = even(points, { step: 9, closed: true, smooth: 1 }), n = p.length, laps = Math.max(3, Math.round(n / 9));
    return p.map(([x, y], i) => {
        const [a, b] = [p[(i + n - 1) % n], p[(i + 1) % n]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = i / n, q = Math.min(1, u * 8, (1 - u) * 8), off = spread * q * (0.7 * waver(u * laps, seed) + 0.3 * waver(u * laps * 3.7, seed + 5));
        return [x + (b[1] - a[1]) / l * off, y - (b[0] - a[0]) / l * off];
    });
}

const trace = (ctx, points) => { ctx.beginPath(); points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };

/**
 * A shape in water colour: thin coats that do not quite lie on one another, and a darker rim where the
 * water dried last. `strong` 0 to 1 is how much of the ground it hides; `wet` px how far it strays.
 */
export function wash(ctx, points, colour, { seed = 1, strong = 0.85, wet = 7, coats = 4, rim = 0.3 } = {}) {
    const base = ctx.globalAlpha, each = 1 - (1 - strong) ** (1 / coats);
    ctx.save();
    ctx.fillStyle = ctx.strokeStyle = colour;
    let last = null;
    for (let k = 0; k < coats; k++) {
        last = run(points, wet * (0.35 + 0.65 * k / Math.max(1, coats - 1)), seed * 7 + k);
        ctx.globalAlpha = base * each;
        trace(ctx, last);
        ctx.fill();
    }
    if (rim > 0) {
        ctx.globalCompositeOperation = 'multiply';
        ctx.lineJoin = 'round';
        for (const [wide, k] of [[wet * 0.9, 0.35], [Math.max(1.2, wet * 0.3), 0.7]]) { ctx.lineWidth = wide; ctx.globalAlpha = base * rim * k; trace(ctx, last); ctx.stroke(); }
    }
    ctx.restore();
}

/** Soft patches of a colour about a place, as wet paint in wet paint: clouds, leaves far off, light in rain. */
export function bloom(ctx, x, y, r, colour, { seed = 1, count = 7, strong = 0.35 } = {}) {
    const base = ctx.globalAlpha;
    for (let i = 0; i < count; i++) {
        const a = chance(seed, i, 1) * 7, d = r * 0.7 * Math.sqrt(chance(seed, i, 2)), s = r * (0.35 + 0.5 * chance(seed, i, 3)), px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * 0.6, g = ctx.createRadialGradient(px, py, 0, px, py, s);
        g.addColorStop(0, colour);
        g.addColorStop(1, colour + '00');
        ctx.globalAlpha = base * strong;
        ctx.fillStyle = g;
        ctx.fillRect(px - s, py - s, 2 * s, 2 * s);
    }
    ctx.globalAlpha = base;
}
