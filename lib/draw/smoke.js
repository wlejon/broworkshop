// smoke.js — smoke, steam and foam as they are drawn: shapes that are born, curl, tear and go.
//
//   import { createPuffs, createRibbon, drawShapes } from '/lib/draw/smoke.js';
//   const smoke = createPuffs({ from: (t) => [funnelX(t), -300], births: chugs, life: 3, size: 60, drift: [-40, 0], rise: 90 });
//   const steam = createRibbon({ from: () => [0, 0], push: [260, -40], rise: 80, life: 1.6, width: 9 });
//   drawShapes(ctx, smoke.at(t), { fill: '#eee', shade: '#bcd', ink: '#234', width: 4, seed: drawing });
//
// Nothing here is stepped: at(t) is a function of the time alone, so a film may be drawn in any order and cut anywhere. And
// nothing is noise that boils: each puff, and each bit of a ribbon, has its birth, and all that is by chance about it is
// settled then and goes along with it. So a shape in one drawing is the same shape in the next, and the eye can follow it.
//
// Places are [x, y], y down; times are seconds; speeds are lengths a second. at(t) gives { areas, shades, lines }: closed
// outlines (a hole goes round the other way), the parts of them in shadow, and lines drawn within them [{ points, much }].
import { chance, handLine, ink as stroke, waver } from '/lib/draw/line.js';
import { zeroLines } from '/lib/paint/form.js';

const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), soft = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

/**
 * Bodies of circles, each with its own bites taken out, grown together: [{ circles: [[x, y, r]], bites: [[x, y, r]] }]. `round` is
 * how softly circles of one body join, `shade` [dx, dy] how far the light comes in over the edge, from where it comes. { areas, shades }.
 */
export function massOf(bodies, { round = 6, step = 5, shade = null, flat = 1, between = round * 0.5 } = {}) {
    const all = bodies.flatMap((b) => b.circles).filter((c) => c[2] > 0); if (!all.length) return { areas: [], shades: [] };
    // (The grid lies still, so that an edge does not creep along it from drawing to drawing.)
    const m = round + 3 * step, sx = step, sy = step * flat, x0 = Math.floor((Math.min(...all.map((c) => c[0] - c[2])) - m) / sx) * sx, y0 = Math.floor((Math.min(...all.map((c) => c[1] - c[2] * flat)) - m * flat) / sy) * sy;
    const nx = Math.ceil((Math.max(...all.map((c) => c[0] + c[2])) + m - x0) / sx), ny = Math.ceil((Math.max(...all.map((c) => c[1] + c[2] * flat)) + m * flat - y0) / sy), wide = nx + 1, d = new Float32Array(wide * (ny + 1)).fill(1e3), own = new Float32Array(d.length);
    for (const { circles, bites = [] } of bodies) {
        const live = circles.filter((c) => c[2] > 0); if (!live.length) continue;
        const i0 = Math.max(0, Math.floor((Math.min(...live.map((c) => c[0] - c[2])) - m - x0) / sx)), i1 = Math.min(nx, Math.ceil((Math.max(...live.map((c) => c[0] + c[2])) + m - x0) / sx)), j0 = Math.max(0, Math.floor((Math.min(...live.map((c) => c[1] - c[2] * flat)) - m * flat - y0) / sy)), j1 = Math.min(ny, Math.ceil((Math.max(...live.map((c) => c[1] + c[2] * flat)) + m * flat - y0) / sy));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
            const x = x0 + i * sx, y = y0 + j * sy; let v = 1e3;
            for (let k = 0; k < live.length; k++) { const c = live[k], u = x - c[0], w = (y - c[1]) / flat, e = Math.sqrt(u * u + w * w) - c[2]; v = v > 900 ? e : smin(v, e, round); }
            for (let k = 0; k < bites.length; k++) { const c = bites[k]; if (c[2] <= 0) continue; const u = x - c[0], w = (y - c[1]) / flat, e = c[2] - Math.sqrt(u * u + w * w); v = -smin(-v, -e, round); }
            own[j * wide + i] = v;
        }
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const at = j * wide + i; d[at] = d[at] > 900 ? own[at] : smin(d[at], own[at], between); }
    }
    const lines = (q) => zeroLines(q, nx, ny, 0, 0, 1).map((l) => l.map(([x, y]) => [x0 + x * sx, y0 + y * sy])), areas = lines(d); if (!shade) return { areas, shades: [] };
    // In shadow is what is inside, and is not inside the same shape moved away from the light.
    const a = Math.round(shade[0] / sx), b = Math.round(shade[1] / sy); for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const p = i - a, q = j - b, v = p < 0 || q < 0 || p > nx || q > ny ? 1e3 : d[q * wide + p]; own[j * wide + i] = Math.max(d[j * wide + i], -v + step * 0.3); }
    return { areas, shades: lines(own) };
}

/** Where something is, `a` seconds after it left with `push`, that the air slows (in `slow` s) and carries: `drift`, and `rise` up. */
const carried = (from, push, drift, rise, slow, a) => { const k = slow * (1 - Math.exp(-a / slow)); return [from[0] + drift[0] * a + (push[0] - drift[0]) * k, from[1] + (drift[1] - rise) * a + (push[1] - drift[1] + rise) * k]; };

/**
 * Puffs, as from a chimney. `births` are the times they come, or [time, how large]; `from(t)` where from. A puff swells quickly and
 * then slowly to `size`, its billows roll outward on the side it is on, and from `tears` of its `life` on the air eats into it
 * from behind, till a hook of it is left, and nothing.
 */
export function createPuffs({ from, births, life = 3, size = 50, push = [0, -160], drift = [0, 0], rise = 40, slow = 0.5, billows = 6, roll = 1.6, tears = 0.5, sway = 0.35, seed = 1, step = 5, round = 6, shade = [-0.16, -0.24] }) {
    const list = births.map((b, i) => { const [at, big = 1] = Array.isArray(b) ? b : [b], c = (k) => chance(seed, i, k), side = i % 2 ? 1 : -1; return { at, big, i, side, life: life * (0.82 + 0.36 * c(1)), turn: c(2) * TAU, lobes: Array.from({ length: billows }, (_, k) => ({ a: (k + 0.5 * c(10 + k)) / billows * TAU, r: 0.42 + 0.2 * c(30 + k), out: 0.58 + 0.12 * c(50 + k) })), bites: [0, 1, 2].map((k) => ({ a: (k - 1) * 1.15 + 0.7 * (c(70 + k) - 0.5), late: k === 1 ? 0 : 0.1 + 0.14 * c(80 + k) })) }; });
    /** One puff `a` seconds old. */
    const puff = (p, a) => {
        const u = a / p.life, r = size * p.big * (0.3 + 0.7 * (1 - Math.exp(-a / (0.16 * p.life)))) * (1 + 0.35 * u) * soft(-0.04, 0.05, a), s = from(p.at), c = carried(s, push, drift, rise, slow, a);
        c[0] += p.side * sway * size * p.big * (1 - Math.exp(-a / slow));
        const spin = p.turn + p.side * roll * slow * 2.2 * (1 - Math.exp(-a / (slow * 2.2))), circles = [[c[0], c[1], r * 0.66], ...p.lobes.map((l) => [c[0] + Math.cos(l.a + spin) * l.out * r, c[1] + Math.sin(l.a + spin) * l.out * r, l.r * r])];
        // The air comes in from where it has come from, and a little from both sides.
        const way = Math.atan2(rise - drift[1] * 0.3, -drift[0]), e = soft(tears, 1, u), bites = e <= 0 ? [] : p.bites.map((b) => { const k = clamp((e - b.late) / (1 - b.late)), q = way + b.a + spin * 0.15, big = r * (0.25 + 1.35 * k); return [c[0] + Math.cos(q) * (r * 1.32 + big - 2.3 * r * k), c[1] + Math.sin(q) * (r * 1.32 + big - 2.3 * r * k), k > 0 ? big : 0]; });
        return { circles, bites, u, r, c, p };
    };
    return {
        list,
        at(t) {
            const live = list.filter((p) => t > p.at && t - p.at < p.life).map((p) => puff(p, t - p.at)), out = massOf(live, { round, step, shade: shade && [shade[0] * size, shade[1] * size], between: round }), lines = [];
            // Within them, the edge of a billow that lies before the others: it comes, runs round, and curls in.
            // What came later lies before it, and hides its lines.
            for (const [n, { circles, bites, u, r, p }] of live.entries()) for (const k of [1, 3, 5]) { const c = circles[k]; if (!c || r < size * 0.3) continue; const much = soft(0.03, 0.16, u) * (1 - soft(tears * 0.85, tears + 0.22, u)); if (much <= 0.05) continue; const mid = p.lobes[k - 1].a + p.turn + p.side * u * 2, points = []; for (let i = 0; i <= 22; i++) { const v = i / 22, a = mid + p.side * (v * 2.9 * much - 0.8), q = c[2] * (0.96 - 0.6 * v ** 2.2), at = [c[0] + Math.cos(a) * q, c[1] + Math.sin(a) * q]; if (live.some((l, m) => m > n && Math.hypot(at[0] - l.c[0], at[1] - l.c[1]) < l.r * 1.06)) break; points.push(at); } if (points.length > 6 && !bites.some((b) => b[2] > 0 && Math.hypot(b[0] - c[0], b[1] - c[1]) < b[2] + c[2] * 0.5)) lines.push({ points, much }); }
            return { ...out, lines };
        },
    };
}

/**
 * A ribbon: steam from a spout, a thread of smoke, the foam a boat leaves. It is let out at `from(t)` between `since` and `until`;
 * each bit of it goes its own way from there and is swung in a circle that grows, `swing` a second, so that it waves, and then curls.
 * It is `width` wide at its fullest (or width(age 0 to 1)), and tears where it was weak from the start: more and more, till it is gone.
 * `scallop` gives its edge arcs [how long, in s of it, how deep]; `lift` is how strong it comes at a time, 0 to 1.
 */
export function createRibbon({ from, push = [0, -120], drift = [0, 0], rise = 30, slow = 0.4, life = 1.6, width = 10, swing = 16, often = 1.3, turn = 3.2, flat = 1, tears = 0.4, weak = 5, since = -1e9, until = 1e9, scallop = null, lift = null, seed = 1, fine = 60, step = 2.5, shade = null }) {
    const side = (b) => (typeof push === 'function' ? push(b) : push);
    const wide = typeof width === 'function' ? width : (u) => width * soft(0, 0.12, u) * (0.55 + 0.75 * u) * (1 - 0.35 * soft(0.75, 1, u));
    return {
        at(t) {
            const pieces = [[]], first = Math.ceil(Math.max(since, t - life) * fine), last = Math.floor(Math.min(until, t) * fine);
            const add = (b) => {
                const a = t - b, u = a / life; if (a < 0 || u > 1) return; const way = carried(from(b), side(b), drift, rise, slow, a), big = swing * a, q = TAU * often * b + turn * a + 1.3 * waver(b * 1.7, seed);
                const p = [way[0] + big * Math.cos(q), way[1] + big * Math.sin(q) * flat], hold = 0.5 + 0.5 * waver(b * weak, seed + 3), torn = soft(-0.02, 0.3, hold + 0.02 - 1.06 * soft(tears, 1, u)), k = wide(u) * torn * (lift ? lift(b) : 1);
                if (k < 0.35) { if (pieces.at(-1).length) pieces.push([]); return; }
                pieces.at(-1).push([p[0], p[1], k, b]);
            };
            // (Its bits are let out at whole moments, so they are the same bits in every drawing; its two ends are where they are.)
            if (t < until) add(t); for (let i = last; i >= first; i--) add(i / fine);
            // As one mass: where it has curled over itself it is one shape with a hole in it, and no line goes through it.
            const bodies = pieces.filter((s) => s.length > 2).map((s) => { const n = s.length, circles = []; s.forEach(([x, y, k, b], i) => { const w = k * 0.5 * Math.sqrt(clamp((Math.min(i, n - 1 - i) + 0.6) / Math.min(8, n / 2))) * (scallop ? 1 + scallop[1] * (Math.abs(Math.sin(Math.PI * b / scallop[0])) - 0.6) : 1), last = circles.at(-1); if (last) { const d = Math.hypot(x - last[0], (y - last[1]) / flat), m = Math.min(12, Math.floor(d / Math.max(1, w * 0.55))); for (let j = 1; j < m; j++) circles.push([last[0] + (x - last[0]) * j / m, last[1] + (y - last[1]) * j / m, last[2] + (w - last[2]) * j / m]); } circles.push([x, y, w]); }); return { circles }; });
            return { ...massOf(bodies, { round: 1.5, step, flat, shade, between: 1.5 }), lines: [] };
        },
    };
}

/** Paints what an at(t) gave: `fill`, `shade` and `ink` colours, any of them null; `width` of the line, `inner` of those within as a share of it. */
export function drawShapes(ctx, { areas, shades = [], lines = [] }, { fill = '#fff', shade = null, ink = '#1f2a3a', width = 4, inner = 0.7, seed = 1, wander = 0.8, least = 0 } = {}) {
    const some = least ? areas.filter((a) => Math.abs(areaOf(a)) > least) : areas, all = (list, color) => { ctx.fillStyle = color; ctx.beginPath(); for (const a of list) { a.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); } ctx.fill(); };
    if (fill) all(some, fill); if (shade) all(shades.filter((a) => Math.abs(areaOf(a)) > width * width * 4), shade); if (!ink) return;
    // A small piece has a thin line: it is going.
    some.forEach((a, i) => { const big = Math.sqrt(Math.abs(areaOf(a))); handLine(ctx, a, { closed: true, width: width * clamp(big / (width * 9), 0.3, 1), color: ink, seed: seed * 17 + i, wander: wander * clamp(big / 60, 0, 1), heavy: 0.3 }); });
    for (const { points, much = 1 } of lines) stroke(ctx, points, { width: width * inner * (0.4 + 0.6 * much), color: ink, seed, wander: wander * 0.5, taper: [0.15, 0.5] });
}

/** An outline's area; below 0 where it goes round the other way. */
export const areaOf = (p) => p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - y * u; }, 0) / 2;
