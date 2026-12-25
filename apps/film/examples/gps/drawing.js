// drawing.js — the drawing of "How GPS knows where you are": the earth, four satellites on their orbit and the circles on which you
// must be, all to one scale. All by its numbers, 0 to 1 where nothing else is said:
//
//   earth, sats     they are there
//   talk            each satellite sends its time, ring after ring
//   wave            one message on its way from the second satellite to you
//   c1 c2 c3 c4     the circles, each growing from its satellite to the distance that was measured
//   off             thousandths of a second by which your clock is wrong: every circle is too large by the way of light in that time
//   zoom            to where you are, 21 times as near

import { fill, handLine, ink } from '/lib/draw/line.js';
import { EARTH, LIGHT, ORBIT } from './sums.js';

export const SIZE = [1720, 700], NEAR = 21;
/** Pixels a metre, and the middle of the earth. */
export const SCALE = 545 / ORBIT, MIDDLE = [860, 600];
/** Degrees from over your head, seen from the middle of the earth. The light of the second is on its way for 0.070 s. */
export const ANGLES = [-60, -25.4, 24, 63];
const TAU = Math.PI * 2, INK = '#143640', ACCENT = '#b52e6b', COLOURS = ['#2766a8', '#a3521a', '#6a47a8', '#23774f'];
// The first two to come are low at either side, so that the other place where they cross is in the picture.
const ORDER = [['c1', 0], ['c2', 3], ['c3', 1], ['c4', 2]];
const clamp = (u) => Math.max(0, Math.min(1, u)), smooth = (u) => { u = clamp(u); return u * u * (3 - 2 * u); }, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const R = EARTH * SCALE;
export const YOU = [MIDDLE[0], MIDDLE[1] - R];
export const SATELLITES = ANGLES.map((d) => { const a = d * Math.PI / 180; return [MIDDLE[0] + ORBIT * SCALE * Math.sin(a), MIDDLE[1] - ORBIT * SCALE * Math.cos(a)]; });
/** How large a circle is drawn when the clock is `off` thousandths of a second wrong. */
export const radiusOf = (i, off = 0) => dist(SATELLITES[i], YOU) + off * 1e-3 * LIGHT * SCALE;
/** Where the first two circles cross that is not where you are: across the line between their satellites. */
export const OTHER = (() => {
    const [a, b] = [SATELLITES[ORDER[0][1]], SATELLITES[ORDER[1][1]]], d = [b[0] - a[0], b[1] - a[1]], u = ((YOU[0] - a[0]) * d[0] + (YOU[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2);
    return [2 * (a[0] + u * d[0]) - YOU[0], 2 * (a[1] + u * d[1]) - YOU[1]];
})();

/** From lengths of the whole picture to those of what is seen: { k, at(point) }. */
function viewOf(zoom) {
    const k = Math.exp(Math.log(NEAR) * smooth(zoom)), y = 350 + (YOU[1] - 350) * (1 - 1 / k) / (1 - 1 / NEAR);
    return { k, at: ([px, py]) => [860 + (px - 860) * k, 350 + (py - y) * k] };
}

/** As much of a circle as can be seen, about the point of it nearest to `to`: all round when it is small. */
function round(view, centre, r, to) {
    const long = r * view.k, mid = Math.atan2(to[1] - centre[1], to[0] - centre[0]), half = Math.min(Math.PI, 1500 / Math.max(1, long)), n = 90;
    return { whole: half === Math.PI, points: Array.from({ length: n + 1 }, (_, i) => { const a = mid - half + 2 * half * i / n; return view.at([centre[0] + r * Math.cos(a), centre[1] + r * Math.sin(a)]); }) };
}

function earth(ctx, view, show, theme) {
    const alpha = ctx.globalAlpha, { whole, points } = round(view, MIDDLE, R * smooth(show), YOU);
    ctx.globalAlpha = alpha * smooth(show * 2);
    fill(ctx, whole ? points : [...points, [points[90][0], 2600], [points[0][0], 2600]], theme.tones.amber, { seed: 3, loose: 2 });
    handLine(ctx, points, { width: 5, color: INK, seed: 3, wander: 1.2, reach: 500 });
    // Lines of latitude and longitude, as a globe has them.
    const lines = 1 - smooth((view.k - 1) / 3);
    if (lines > 0.02) {
        ctx.globalAlpha = alpha * 0.4 * lines * smooth(show * 2 - 1);
        const at = (x, y) => view.at([MIDDLE[0] + x * R, MIDDLE[1] + y * R]);
        for (const lat of [-0.5, 0, 0.5]) { const w = Math.sqrt(1 - lat * lat); ink(ctx, Array.from({ length: 19 }, (_, i) => { const a = Math.PI * i / 18; return at(-w * Math.cos(a), lat + 0.13 * w * Math.sin(a)); }), { width: 3, color: INK, seed: 5 + lat, wander: 0.4 }); }
        for (const w of [-0.55, 0, 0.55]) ink(ctx, Array.from({ length: 19 }, (_, i) => { const a = Math.PI * (i / 18 - 0.5); return at(w * Math.cos(a), Math.sin(a)); }), { width: 3, color: INK, seed: 8 + w, wander: 0.4 });
    }
    ctx.globalAlpha = alpha;
}

function satellite(ctx, [x, y], angle, colour, show) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle * Math.PI / 180);
    ctx.scale(show, show);
    const box = (cx, cy, w, h) => [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]];
    ink(ctx, [[-62, 0], [62, 0]], { width: 5, color: INK, seed: 2, wander: 0 });
    for (const s of [-1, 1]) {
        const wing = box(s * 47, 0, 46, 26);
        fill(ctx, wing, colour, { seed: 4 + s, loose: 1 });
        handLine(ctx, wing, { closed: true, width: 3.5, color: INK, seed: 4 + s, wander: 0.6 });
        ink(ctx, [[s * 47, -12], [s * 47, 12]], { width: 2.5, color: INK, seed: 1, wander: 0 });
    }
    const body = box(0, 0, 32, 38);
    fill(ctx, body, '#fdfdf8', { seed: 6, loose: 1 });
    handLine(ctx, body, { closed: true, width: 4, color: INK, seed: 6, wander: 0.6 });
    // The horn that it speaks through, towards the earth.
    const horn = [[-5, 20], [5, 20], [12, 33], [-12, 33]];
    fill(ctx, horn, INK, { seed: 2, loose: 0.5 });
    ctx.restore();
}

export function draw(ctx, { t, v, theme }) {
    const view = viewOf(v.zoom), alpha = ctx.globalAlpha, far = 1 - smooth((view.k - 1) / 4), line = (points, colour, width, a = 1, more = {}) => { ctx.globalAlpha = alpha * a; handLine(ctx, points, { width, color: colour, seed: 7, wander: 1, reach: 500, ...more }); ctx.globalAlpha = alpha; };
    ctx.save();
    // Between the title and what is said.
    ctx.beginPath();
    ctx.rect(-90, -8, 1900, 745);
    ctx.clip();

    // The orbit, in dashes.
    if (v.sats > 0.01 && far > 0.02) {
        ctx.globalAlpha = alpha * 0.45 * smooth(v.sats) * far;
        const r = ORBIT * SCALE;
        for (let a = -100; a < 100; a += 4) { const on = (d) => view.at([MIDDLE[0] + r * Math.sin(d * Math.PI / 180), MIDDLE[1] - r * Math.cos(d * Math.PI / 180)]); ink(ctx, [on(a), on(a + 1), on(a + 2)], { width: 3, color: INK, seed: a, wander: 0 }); }
        ctx.globalAlpha = alpha;
    }
    if (v.earth > 0.01) earth(ctx, view, v.earth, theme);

    // What each of them says, over and over.
    if (v.talk > 0.01 && far > 0.02) SATELLITES.forEach((s, i) => {
        for (let k = 0; k < 4; k++) { const u = ((t * 0.32 + k + i * 0.23) % 4) / 4, r = 40 + 380 * u; line(round(view, s, r, YOU).points, COLOURS[i], 4, 0.5 * smooth(v.talk) * far * (1 - u) * smooth(u * 8), { seed: i + k, wander: 0.5 }); }
    });

    ORDER.forEach(([name, i]) => {
        const come = smooth(v[name]);
        if (come < 0.01) return;
        const { points } = round(view, SATELLITES[i], radiusOf(i, v.off) * come, YOU);
        line(points, COLOURS[i], 7, 1, { seed: 11 + i });
    });

    if (v.wave > 0.005) {
        const s = SATELLITES[1], u = clamp(v.wave), front = [s[0] + (YOU[0] - s[0]) * u, s[1] + (YOU[1] - s[1]) * u], r = dist(s, front), way = Math.atan2(YOU[1] - s[1], YOU[0] - s[0]);
        for (let k = 0; k < 4; k++) if (r - k * 16 > 30) line(Array.from({ length: 13 }, (_, i) => { const a = way + (i / 12 - 0.5) * 0.34; return view.at([s[0] + (r - k * 16) * Math.cos(a), s[1] + (r - k * 16) * Math.sin(a)]); }), ACCENT, 6, 1 - k * 0.24, { seed: k, wander: 0.4 });
        ctx.globalAlpha = alpha * 0.6;
        for (let q = 46; q < r - 70; q += 24) ink(ctx, [0, 6, 12].map((d) => view.at([s[0] + (q + d) * Math.cos(way), s[1] + (q + d) * Math.sin(way)])), { width: 4, color: ACCENT, seed: q, wander: 0 });
        ctx.globalAlpha = alpha;
    }

    if (v.sats > 0.01 && far > 0.02) { ctx.globalAlpha = alpha * far; SATELLITES.forEach((s, i) => satellite(ctx, view.at(s), ANGLES[i], COLOURS[i], smooth(v.sats * 2 - i * 0.3))); ctx.globalAlpha = alpha; }

    // Where you may be: at two places while there are two circles, and at one where all of them meet.
    const spot = (p, r, a, solid) => {
        if (a < 0.02) return;
        const [x, y] = view.at(p), ring = (q) => Array.from({ length: 25 }, (_, i) => [x + q * Math.cos(i / 24 * TAU), y + q * Math.sin(i / 24 * TAU)]);
        ctx.globalAlpha = alpha * a;
        if (solid) fill(ctx, ring(r), ACCENT, { seed: 2, loose: 0.6 });
        handLine(ctx, ring(solid ? r + 9 + 5 * ((t * 0.8) % 1) : r + 8), { width: 4.5, color: ACCENT, seed: 3, wander: 0.4 });
        ctx.globalAlpha = alpha;
    };
    const two = smooth(v.c2 * 5 - 4), three = smooth(v.c3 * 5 - 4), sure = smooth(1 - 20 * Math.abs(v.off));
    if (v.c2 > 0) { spot(OTHER, 12, two * (1 - three) * far); spot(YOU, 12, two * (1 - three) * sure); spot(YOU, 13, three * sure, true); } else spot(YOU, 10, smooth(v.earth * 3 - 2) * (1 - smooth(v.c1 * 3)), true);
    ctx.restore();
}

/** Where labels go. */
export const places = {
    you: (v) => { const [x, y] = viewOf(v.zoom).at(YOU); return [x, y + 74 + 26 * smooth(v.zoom)]; },
    says: () => [295, 78], way: () => [945, 280],
};
