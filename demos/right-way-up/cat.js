// cat.js — a cat in the round: a back that bends any way, a front and a hind half that can be twisted apart, legs that fold.
import { tube, blob, framesOf, frameAt, turned } from '/lib/draw/form.js';
import { through } from '/lib/draw/engrave.js';

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], mix = (a, b, k) => a + (b - a) * k, deg = Math.PI / 180;
const smooth = (t) => { const q = Math.min(1, Math.max(0, t)); return q * q * (3 - 2 * q); };

/** Points as a path without corners, gone along evenly from 0 to 1. */
function curve(points) {
    const n = points.length - 1, go = (t) => { const k = Math.min(n - 1e-9, Math.max(0, t * n)), i = Math.floor(k), f = k - i, p = (j) => points[Math.min(n, Math.max(0, j))], [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)]; return [0, 1, 2].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * f + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * f * f + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * f * f * f)); };
    const N = 60, p = Array.from({ length: N + 1 }, (_, i) => go(i / N)), far = [0]; for (let i = 1; i <= N; i++) far.push(far[i - 1] + Math.hypot(...[0, 1, 2].map((q) => p[i][q] - p[i - 1][q])));
    return (t) => { const l = t * far[N]; let i = 0; while (i < N - 1 && far[i + 1] < l) i++; const f = (l - far[i]) / (far[i + 1] - far[i] || 1); return [0, 1, 2].map((q) => p[i][q] + (p[i + 1][q] - p[i][q]) * f); };
}

const round = (v, a, b) => Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - v / a) ** 2)) * Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - (1 - v) / b) ** 2));
const body = through([[0, 31], [0.13, 37], [0.32, 35], [0.5, 31.5], [0.68, 36], [0.8, 34], [0.91, 26], [1, 23]]);
const fore = through([[0, 17], [0.2, 16], [0.45, 10], [0.7, 7.6], [0.86, 7.8], [0.93, 9.6], [1, 9]]);
const aft = through([[0, 25], [0.2, 23], [0.42, 13], [0.62, 7.6], [0.84, 7.2], [0.93, 9.4], [1, 9]]);

/** Dark in stripes along v, that waver round it. */
const stripe = (v, a, n, wide) => smooth((Math.sin(v * n * Math.PI * 2 + Math.sin(a * 3) * 0.6) - wide) / 0.4);

/**
 * The cat as things for a form. `turn` radians from right way up about its long line; `bend` radians each half is out of line, `toward`
 * where the bend points, from the belly round; `front` and `hind` radians more for the halves by themselves; `out` how far the
 * front and hind legs reach, 0 to 1, and `reach` how far they stretch to the ground; `look` how far its head is turned on its neck, `nod` how
 * far down; `tail` radians the tail is turned; `size`.
 */
export function cat({ turn = 0, bend = 0, toward = 0, front = 0, hind = 0, out = [0.8, 0.8], look = 0, nod = 0, tail = 0, size = 1, reach = 0 } = {}) {
    const X = [1, 0, 0], back = turned([0, -1, 0], X, turn), to = turned(turned([0, 1, 0], X, turn), X, toward);
    // Its back, from the rump to the head.
    const LONG = 88, from = -1, till = 1.28, n = 56, steps = 160, spine = [], things = []; let p = [0, 0, 0];
    for (let i = 0; i <= steps; i++) { const a = bend * Math.tanh(mix(from, till, i / steps) / 0.3); spine.push(p); p = add(p, add([Math.cos(a), 0, 0], to, Math.sin(a)), LONG * (till - from) / steps); }
    // It hangs from the middle of its weight, not from the middle of its back.
    const mean = (0 - from) / (till - from), at0 = Math.round(mean * steps), half = Math.round(0.5 / (till - from) * steps), c = [0, 1, 2].map((q) => (spine[at0 - half][q] + spine[at0 + half][q]) / 2);
    const base = (v) => { const k = Math.min(steps - 1e-9, Math.max(0, v * steps)), i = Math.floor(k), f = k - i; return [0, 1, 2].map((q) => mix(spine[i][q], spine[i + 1][q], f) - c[q]); };
    const twist = (v) => mix(hind, front, smooth((v - mean + 0.16) / 0.32)), plain = framesOf(base, { n, up: back, from: mean, twist });
    // The neck lifts the head toward the back.
    const lift = framesOf((v) => { const f = frameAt(plain, v); return add(f.p, f.up, 24 * smooth((v - 0.7) / 0.32) ** 1.2); }, { n, up: back, from: mean, twist });
    const sized = (f) => (t) => f(t).map((q) => q * size), S = (q) => q * size, under = (a) => Math.abs(Math.PI - a) / Math.PI;      // 0 at the belly, 1 at the back
    things.push(tube({
        frames: lift.map((f) => ({ ...f, p: f.p.map(S) })), nu: 44, nv: 64, lines: 78, radius: (v, a) => S(body(v) * round(v, 0.14, 0.02) * (1 + 0.06 * Math.cos(a) ** 2)), line: (v) => (v > 0.95 ? 0 : 1.7),
        tint: (u) => 1.5 + Math.max(-0.5, Math.min(0.5, 8 * (0.34 - under(u * 2 * Math.PI)))), tone: (u, v) => { const k = under(u * 2 * Math.PI); return k < 0.34 ? -0.14 : 0.5 * stripe(v, k * 3, 8.5, 0.3) * smooth((k - 0.38) / 0.14) + 0.34 * smooth((k - 0.93) / 0.03); },
    }));

    // Legs: each a chain in the plane of the back and the belly, a little to its side. They grow out of it without a line.
    const limb = (v, side, wide, angles, lengths, shape, seed) => {
        const f = frameAt(lift, v), down = f.up.map((q) => -q); let q = add(add(f.p, down, 9), f.side, side * wide); const points = [q];
        angles.forEach((a, i) => { const d = add([0, 0, 0].map((_, k) => down[k] * Math.cos(a * deg)), f.along, Math.sin(a * deg)); q = add(add(q, d, lengths[i]), f.side, side * (i ? -1.5 : 1)); points.push(q); });
        things.push(tube({ path: sized(curve(points)), up: f.along, nu: 22, nv: 44, lines: 46, radius: (w) => S(shape(w) * round(w, 0.12, 0.075)), line: (w) => 1.6 * smooth((w - 0.2) / 0.12), tint: (_, w) => (w > 0.85 ? 2 : 1), tone: (_, w) => (w > 0.84 ? (w > 0.95 ? -1 : -0.2) : 0.42 * stripe(w, seed, 6.5, 0.35) * smooth((w - 0.12) / 0.1)) }));
    };
    const [fo, ho] = out;
    for (const side of [-1, 1]) {
        limb(0.76, side, 15, [mix(-36, -16 + 30 * reach, fo), mix(84, 14 + 12 * reach, fo), mix(104, 52, fo)], [40, 44, 13], fore, side);
        limb(0.14, side, 14, [mix(62, 34 - 26 * reach, ho), mix(-72, -42 - 4 * reach, ho), mix(62, 4, ho), mix(84, 64, ho)], [42, 40, 24, 13], aft, side);
    }

    // The tail, ringed.
    const r = frameAt(lift, 0.03), away = r.along.map((q) => -q), up = turned(r.up, away, tail); let q = add(r.p, r.up, 14); const t = [q]; for (let i = 0; i < 7; i++) { const a = (4 + 66 * smooth(i / 4) - 74 * smooth((i - 3) / 3)) * deg; q = add(add(q, away, Math.cos(a) * 23), up, Math.sin(a) * 23); t.push(q); }
    things.push(tube({ path: sized(curve(t)), up: r.side, nu: 18, nv: 60, lines: 58, radius: (v) => S(mix(8.6, 6.4, v) * round(v, 0.03, 0.045)), line: (v) => 1.6 * smooth((v - 0.02) / 0.05), tone: (_, v) => 0.5 * stripe(v, 0, 6.5, 0.1) + 0.4 * smooth((v - 0.92) / 0.02) }));

    // The head, on its own frame.
    const h = frameAt(lift, 0.99), f0 = turned(h.along, h.side, nod), top0 = turned(h.up, h.side, nod), top = turned(top0, f0, look), beside = turned(h.side, f0, look), spot = (a, b, d) => add(add(add(h.p, f0, a), top, b), beside, d), sizes = (...l) => l.map(S);
    const part = (a, b, d, size3, more) => things.push(blob({ at: spot(a, b, d).map(S), size: sizes(...size3), along: f0, up: top, ...more }));
    // Its lines go over it from the nose to the nape: how far forward, up and to a side each place on it looks.
    const looks = (u, v) => { const a = u * 2 * Math.PI, w = Math.sin(v * Math.PI); return [-Math.sin(a) * w, Math.cos(a) * w, -Math.cos(v * Math.PI)]; }, head = cat.head ??= { tint: (u, v) => { const [f, t, s] = looks(u, v); return 1.5 + Math.max(-0.5, Math.min(0.5, 4 * Math.max(Math.min(f - 0.45, 0.02 - 0.5 * Math.abs(s) + 0.35 * (f - 0.8) - t), -0.75 - t))); }, tone: (u, v) => { const [f, t, s] = looks(u, v); return 0.55 * smooth((t - 0.5) / 0.12) * smooth((Math.cos(s * 19) - 0.35) / 0.4) + 0.45 * smooth((Math.abs(s) - 0.72) / 0.08) * smooth((Math.sin(t * 15) - 0.2) / 0.4) * (f > -0.2 ? 1 : 0); } };
    things.push(blob({ at: spot(16, 5, 0).map(S), size: sizes(33, 29.5, 31), along: beside, up: top, nu: 40, nv: 32, lines: 34, ...head }));
    for (const side of [-1, 1]) part(39, -6.5, side * 6, [10, 8.5, 9.5], { nu: 18, nv: 12, lines: 7, tint: () => 2, tone: () => -0.16, line: 1.1 });
    part(37, -13, 0, [8, 6, 8], { nu: 16, nv: 10, lines: 0, tint: () => 2, line: 1.1 });
    part(47.5, -1.5, 0, [3, 2.6, 4.2], { nu: 14, nv: 8, lines: 0, tint: () => 5, line: 1 });
    for (const side of [-1, 1]) {
        part(38.6, 9.5, side * 13.5, [7.6, 8, 8], { nu: 20, nv: 16, lines: 0, tint: () => 4, line: 1.9 });
        things.push(blob({ at: spot(44.9, 9.6, side * 14.9).map(S), size: sizes(1.7, 5, 1.6), along: add(f0, beside, side * 0.4), up: top, nu: 14, nv: 10, lines: 0, tint: () => 3, line: 0.4 }));
        const ear = framesOf((v) => add(add(add(spot(11, 24, side * 18), top, v * 31), beside, side * v * 8), f0, v * 3).map(S), { n: 8, up: beside });
        things.push(tube({ frames: ear, nu: 22, nv: 12, lines: 10, radius: (v, a) => S(15 * (1 - v) ** 0.75 * Math.hypot(Math.cos(a), 0.42 * Math.sin(a))), line: (v) => 1.5 * smooth(v / 0.2), tint: (u, v) => (Math.sin(u * 2 * Math.PI) < -0.45 && v > 0.1 && v < 0.8 ? 5 : 1), tone: () => 0.06 }));
    }
    return things;
}

/** What it is printed in: fur, its paler side, ink, eyes, nose and ears. */
export const PALETTE = [null, '#dcab7c', '#fbf3e4', '#2b2320', '#cfca6a', '#d98f7e'];
