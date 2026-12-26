// begun.js — the one mark that is on a page when one turns to it: a line somebody left, of no particular thing, so that the next is an answer.
import { chance } from '/lib/draw/line.js';

const TAU = Math.PI * 2, along = (f, n = 40) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
// Each in a box about 1 across, its middle at 0, 0; `r(k)` is a number 0 to 1 of this page's own.
const MARKS = [
    /** A long way over and a curl at the end. */
    (r) => along((t) => { const u = Math.max(0, t - 0.6) / 0.4, a = -0.4 + u * (4.2 + r(1)), q = 0.17 * (1 - 0.55 * u); return t < 0.6 ? [-0.62 + t * 1.35, 0.16 - Math.sin(t * 2.6) * 0.3] : [0.19 + Math.sin(a + 0.4) * q, -0.14 - 0.17 + Math.cos(a + 0.4) * q + 0.17]; }),
    /** Two humps, the second lower. */
    (r) => along((t) => [-0.6 + t * 1.2, 0.18 - (t < 0.52 ? 0.42 * Math.sin(t / 0.52 * Math.PI) : (0.2 + 0.12 * r(1)) * Math.sin((t - 0.52) / 0.48 * Math.PI))]),
    /** Round, and past where it began. */
    (r) => along((t) => { const a = -2 + t * (TAU + 0.55), q = 0.34 + 0.05 * Math.sin(a * 2 + r(1) * 6) - 0.05 * t; return [Math.cos(a) * q * (1.1 + 0.3 * r(2)), Math.sin(a) * q]; }),
    /** To and fro, less each time. */
    (r) => along((t) => { const n = 7, k = t * n, i = Math.floor(k), f = k - i, side = i % 2 ? 1 - f : f, big = 0.36 * (1 - t * 0.7); return [-0.55 + t * 1.05 + 0.03 * r(i), (side * 2 - 1) * big]; }, 56),
    /** A slow bend and a slow bend back. */
    (r) => along((t) => [-0.6 + t * 1.2, (0.28 + 0.1 * r(1)) * Math.sin(t * TAU * 0.92 + 0.3) * (0.6 + 0.5 * t)]),
    /** Straight down, and off sideways. */
    (r) => [[-0.2, -0.5], [-0.17 - 0.05 * r(1), -0.1], [-0.2, 0.27], [0.1, 0.3], [0.58, 0.2 + 0.1 * r(2)]],
    /** On its way, once round itself, and on. */
    (r) => along((t) => { const u = Math.min(1, Math.max(0, (t - 0.35) / 0.35)), a = Math.PI / 2 - u * TAU; return [-0.6 + t * 1.05 + 0.03 + Math.cos(a) * 0.2 * (u > 0 && u < 1 ? 1 : 0), 0.14 - 0.25 * (t - 0.5) - (u > 0 && u < 1 ? 0.2 - Math.sin(a) * 0.2 : 0) + 0.04 * Math.sin(t * 5 + r(1) * 3)]; }, 60),
    /** Half round something that is not there. */
    (r) => along((t) => { const a = -2.3 + t * (3 + 0.8 * r(1)); return [Math.cos(a) * 0.4 - 0.1, Math.sin(a) * 0.5]; }),
    /** Up in steps. */
    (r) => [[-0.55, 0.38], [-0.27, 0.36], [-0.26, 0.12 + 0.05 * r(1)], [0.02, 0.1], [0.03, -0.14], [0.33, -0.17], [0.34, -0.42]],
];

/** What is on page `n` of a book: { line, tool: 'black' | 'red' | 'white' } for a sheet of this size. */
export function begun(n, { width, height, book = 1 }) {
    const r = (k) => chance(n, book, k), kind = Math.floor((n * 4 + book * 2) % MARKS.length), size = height * (0.42 + 0.2 * r(11)), turn = (r(12) - 0.5) * 0.9, flip = r(13) < 0.5 ? -1 : 1, c = Math.cos(turn) * size, s = Math.sin(turn) * size;
    const line = MARKS[kind](r).map(([x, y]) => [x * flip * c - y * s, x * flip * s + y * c]), xs = line.map((p) => p[0]), ys = line.map((p) => p[1]), m = 60;
    const put = (v, all, t) => { const a = Math.min(...v), b = Math.max(...v), room = Math.max(0, all - 2 * m - (b - a)); return m + room * (0.2 + 0.6 * t) - a; }, dx = put(xs, width, r(14)), dy = put(ys, height, r(15));
    return { line: line.map(([x, y]) => [x + dx, y + dy]), tool: ['red', 'black', 'white', 'red', 'black'][n % 5], corners: line.length < 12 };
}
