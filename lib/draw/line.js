// line.js — a line as a hand draws it: it swells and thins, wanders a little,
// lifts and is taken up again, and is never the same twice.
//
//   import { ink, handLine } from '/lib/draw/line.js';
//   ink(ctx, [[10, 10], [200, 40], [380, 20]], { width: 4, seed: 3 });       // one stroke
//   handLine(ctx, outline, { closed: true, width: 4, seed: drawing });       // round a shape, in several
//
// The same seed draws the same line. A held drawing traced again under a new
// seed every two or three frames is what keeps it alive on the screen.

const TAU = Math.PI * 2;

/** A number 0 to 1 from any numbers, always the same. */
export function chance(...of) {
    let h = 2166136261;
    for (const v of of) { h = Math.imul(h ^ Math.round(v * 4096), 16777619); h ^= h >>> 13; }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

// chance() of two numbers, without an array for them.
const stir = (h, v) => { h = Math.imul(h ^ Math.round(v * 4096), 16777619); return h ^ (h >>> 13); };
const pair = (a, b) => { let h = stir(stir(2166136261, a), b); h = Math.imul(h ^ (h >>> 16), 2246822507); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

/** Smooth noise along a length, -1 to 1. */
export function waver(x, seed = 0) {
    const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
    return (pair(i, seed) * (1 - u) + pair(i + 1, seed) * u) * 2 - 1;
}

/** Points along a line at even steps, its corners eased `smooth` times. */
export function even(points, { step = 4, closed = false, smooth = 1 } = {}) {
    let p = closed ? [...points, points[0]] : points;
    const out = [[p[0][0], p[0][1]]];
    let owed = step;
    for (let i = 0; i + 1 < p.length; i++) {
        const [ax, ay] = p[i], [bx, by] = p[i + 1], l = Math.hypot(bx - ax, by - ay);
        let at = owed;
        for (; at <= l; at += step) out.push([ax + (bx - ax) * at / l, ay + (by - ay) * at / l]);
        owed = at - l;
    }
    const end = p[p.length - 1];
    if (closed) { if (out.length > 3 && Math.hypot(out[out.length - 1][0] - out[0][0], out[out.length - 1][1] - out[0][1]) < step * 0.6) out.pop(); } else if (Math.hypot(end[0] - out[out.length - 1][0], end[1] - out[out.length - 1][1]) > 0.01) out.push([end[0], end[1]]);
    p = out;
    const n = p.length;
    for (let k = 0; k < smooth; k++) {
        p = p.map((q, i) => {
            if (!closed && (i === 0 || i === n - 1)) return q;
            const a = p[(i + n - 1) % n], b = p[(i + 1) % n];
            return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4];
        });
    }
    return p;
}

/**
 * One stroke of a brush or a soft pencil along points. `width` (px) at its
 * fullest; `taper` how much of each end it thins over (0 to 0.5, or [start, end]);
 * `wander` how far it strays (px); `heavy` how much thicker it is on the underside
 * and the side away from the light; `press(t)` 0 to 1 along it, if more is wanted;
 * `fine` under 1 follows the points in smaller steps, for something small.
 */
export function ink(ctx, points, { width = 4, taper = 0.25, wander = 1, heavy = 0, color = null, seed = 1, press = null, light = [-0.5, -0.86], outward = 1, fine = 1 } = {}) {
    const step = Math.max(2, width * 0.6) * fine, p = even(points, { step, smooth: 2 }), n = p.length;
    if (n < 2) return;
    const all = n * step, [t0, t1] = Array.isArray(taper) ? taper : [taper, taper];
    const left = [], right = [];
    // A short stroke has no room to stray in.
    const stray = wander * Math.min(1, all / 60);
    for (let i = 0; i < n; i++) {
        const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l, s = i * step, t = i / (n - 1);
        const ends = Math.min(1, t0 > 0 ? t / t0 : 1, t1 > 0 ? (1 - t) / t1 : 1);
        const shade = heavy * -(nx * light[0] + ny * light[1]) * outward;
        let w = width * 0.5 * (0.18 + 0.82 * Math.sqrt(Math.max(0, ends))) * (1 + shade) * (1 + 0.22 * waver(s / 37, seed + 5));
        if (press) w *= press(t);
        const off = stray * (waver(s / 70, seed) + 0.3 * waver(s / 17, seed + 9));
        const x = p[i][0] + nx * off, y = p[i][1] + ny * off;
        w = Math.max(w, 0.25);
        left.push([x + nx * w, y + ny * w]);
        right.push([x - nx * w, y - ny * w]);
    }
    if (color) ctx.fillStyle = color;
    ctx.beginPath();
    left.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
    ctx.closePath();
    ctx.fill();
}

/**
 * A long line, or the line round a shape, drawn as a hand draws one: in several
 * strokes, about `reach` px each, that begin just before the last one ended.
 * `show(x, y, i)` says where there is a line at all. Options as for ink().
 */
export function handLine(ctx, points, { closed = false, reach = 260, show = null, seed = 1, ...how } = {}) {
    // Round a small thing in smaller steps: easing its corners at the usual ones would draw the line inside it.
    const round = closed ? points.reduce((s, [x, y], i) => { const [u, v] = points[(i + 1) % points.length]; return s + Math.hypot(u - x, v - y); }, 0) : Infinity, small = Math.min(1, round / 160);
    if (!(round > 0)) return;
    if (small < 1) how = { fine: small, ...how };
    const p = even(points, { step: 4 * small, closed, smooth: 2 }), n = p.length;
    if (n < 3) return;
    const seen = p.map(([x, y], i) => !show || show(x, y, i));
    if (!seen.includes(true)) return;
    let runs = [];
    if (closed && !seen.includes(false)) {
        // Taken up where it shows least, low down.
        const from = p.reduce((b, q, i) => (q[1] > p[b][1] ? i : b), 0);
        runs = [Array.from({ length: n + 3 }, (_, k) => p[(from + k) % n])];
    } else {
        const from = closed ? seen.findIndex((s, i) => !s && seen[(i + 1) % n]) + 1 : 0;
        let run = [];
        for (let k = 0; k < n; k++) {
            const i = (from + k) % n;
            if (seen[i]) run.push(p[i]); else if (run.length) { runs.push(run); run = []; }
        }
        if (run.length) runs.push(run);
    }
    const area = p.reduce((s, [x, y], i) => s + x * p[(i + 1) % n][1] - y * p[(i + 1) % n][0], 0), outward = area > 0 ? 1 : -1;
    runs.forEach((run, r) => {
        const parts = Math.max(1, Math.round(run.length * 4 * small / reach));
        let at = 0;
        for (let k = 0; k < parts; k++) {
            const to = k === parts - 1 ? run.length : Math.round(run.length * (k + 1 + (chance(seed, r, k) - 0.5) * 0.35) / parts);
            const piece = run.slice(Math.max(0, at - (k ? 4 : 0)), to);
            if (piece.length > 1) ink(ctx, piece, { taper: Math.min(0.3, 12 / piece.length), outward, ...how, seed: seed * 31 + r * 7 + k });
            at = to;
        }
    });
}

/** A shape filled, its edge a little out of true: `loose` px. */
export function fill(ctx, points, color, { seed = 1, loose = 0.8 } = {}) {
    ctx.fillStyle = color;
    ctx.beginPath();
    points.forEach(([x, y], i) => {
        const a = i / points.length * TAU, u = loose * waver(4 + 3 * Math.cos(a), seed), v = loose * waver(4 + 3 * Math.sin(a), seed + 3);
        if (i) ctx.lineTo(x + u, y + v); else ctx.moveTo(x + u, y + v);
    });
    ctx.closePath();
    ctx.fill();
}
