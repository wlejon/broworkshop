// lib/sheetmetal/difference.js — what is left of an outline when something is cut from it,
// with its lines and arcs still lines and arcs.

import { areaOf, endOf, lengthOf, reversed, startOf, turned } from './rings.js';

const NEAR = 1e-6;      // places nearer than this are one
const TAU = 2 * Math.PI;
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const wrap = (a) => ((a % TAU) + TAU) % TAU;

function at(s, t) {
    if (s.k === 0) return [s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t];
    const f = Math.atan2(s.a[1] - s.c[1], s.a[0] - s.c[0]) + s.sweep * t, r = far(s.a, s.c);
    return [s.c[0] + r * Math.cos(f), s.c[1] + r * Math.sin(f)];
}

// How much of a piece comes before the place on it that is nearest to `p`, or -1 when that is not near.
function shareOf(s, p) {
    let t;
    if (s.k === 0) {
        const d = [s.b[0] - s.a[0], s.b[1] - s.a[1]];
        t = Math.min(1, Math.max(0, ((p[0] - s.a[0]) * d[0] + (p[1] - s.a[1]) * d[1]) / (d[0] * d[0] + d[1] * d[1])));
    } else {
        const f = (Math.atan2(p[1] - s.c[1], p[0] - s.c[0]) - Math.atan2(s.a[1] - s.c[1], s.a[0] - s.c[0])) * Math.sign(s.sweep), all = Math.abs(s.sweep), g = wrap(f);
        // Past its end: the nearer one of the two.
        t = g <= all ? g / all : g - all < TAU - g ? 1 : 0;
    }
    return far(at(s, t), p) < NEAR ? t : -1;
}

// Places where the lines or circles of two pieces meet.
function meetings(s, q) {
    if (s.k === 1 && q.k === 0) return meetings(q, s);
    if (s.k === 0) {
        const u = [s.b[0] - s.a[0], s.b[1] - s.a[1]], l = Math.hypot(...u), d = [u[0] / l, u[1] / l];
        if (q.k === 0) {
            const v = [q.b[0] - q.a[0], q.b[1] - q.a[1]], det = d[0] * v[1] - d[1] * v[0];
            if (Math.abs(det) < 1e-9 * Math.hypot(...v)) return [];
            const t = ((q.a[0] - s.a[0]) * v[1] - (q.a[1] - s.a[1]) * v[0]) / det;
            return [[s.a[0] + d[0] * t, s.a[1] + d[1] * t]];
        }
        const w = [q.c[0] - s.a[0], q.c[1] - s.a[1]], m = w[0] * d[0] + w[1] * d[1], off = w[0] * d[1] - w[1] * d[0], h = far(q.a, q.c) ** 2 - off * off;
        return h < 0 ? [] : [m - Math.sqrt(h), m + Math.sqrt(h)].map((t) => [s.a[0] + d[0] * t, s.a[1] + d[1] * t]);
    }
    const l = far(s.c, q.c), r = far(s.a, s.c), R = far(q.a, q.c);
    if (l < NEAR || l > r + R || l < Math.abs(r - R)) return [];
    const d = [(q.c[0] - s.c[0]) / l, (q.c[1] - s.c[1]) / l], m = (l * l + r * r - R * R) / (2 * l), h = Math.sqrt(Math.max(0, r * r - m * m));
    return [h, -h].map((k) => [s.c[0] + d[0] * m - d[1] * k, s.c[1] + d[1] * m + d[0] * k]);
}

// A spline is not cut: as lines, for finding out that it would have to be.
const straight = (s) => (s.k === 2 ? s.p.slice(1).map((b, i) => ({ k: 0, a: s.p[i], b })) : [s]);

// Each piece as those that the places on it part it into.
function parted(pieces, others) {
    return pieces.flatMap((s) => {
        const on = new Set();
        for (const one of straight(s)) for (const q of others.flatMap(straight)) {
            for (const p of [...meetings(one, q), q.a, q.b]) {
                const t = shareOf(one, p);
                if (t < 0 || shareOf(q, p) < 0) continue;
                const before = t * lengthOf([one]);
                if (s.k !== 2 && (before < NEAR || lengthOf([one]) - before < NEAR)) continue;
                if (s.k === 2) throw new RangeError('sheetmetal: a cut goes through a spline of the outline; it can cross lines and arcs');
                on.add(t);
            }
        }
        const ts = [...on].sort((a, b) => a - b).filter((t, i, l) => !i || (t - l[i - 1]) * lengthOf([s]) > NEAR);
        if (!ts.length) return [s];
        const ps = [startOf(s), ...ts.map((t) => at(s, t)), endOf(s)], T = [0, ...ts, 1];
        return ps.slice(1).map((b, i) => ({ ...s, a: ps[i], b, ...(s.k === 1 ? { sweep: s.sweep * (T[i + 1] - T[i]) } : {}) }));
    });
}

const middle = (s) => (s.k === 2 ? s.p[s.p.length >> 1] : at(s, 0.5));

// How often rings go round a place that is not on them.
function round(p, pieces) {
    const x = p[0] + 1.7e-9, y = p[1] + 0.9e-9;
    let n = 0;
    for (const s of pieces) {
        for (const { a, b } of straight(s)) {
            if (a[1] > y === b[1] > y) continue;
            const left = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
            if (b[1] > a[1] ? left > 0 : left < 0) n += b[1] > a[1] ? 1 : -1;
        }
        if (s.k !== 1 || Math.hypot(x - s.c[0], y - s.c[1]) >= far(s.a, s.c)) continue;
        // Between an arc and the line across it.
        const left = (s.b[0] - s.a[0]) * (y - s.a[1]) - (s.b[1] - s.a[1]) * (x - s.a[0]), whole = Math.abs(s.sweep) > TAU - 1e-9;
        if (whole || (s.sweep > 0 ? left < 0 : left > 0)) n += Math.sign(s.sweep);
    }
    return n;
}

// Which way a piece goes in its middle.
function wayOf(s) {
    if (s.k !== 1) { const [a, b] = s.k === 2 ? [s.p[(s.p.length >> 1) - 1], s.p[s.p.length >> 1]] : [s.a, s.b]; return [b[0] - a[0], b[1] - a[1]]; }
    const p = at(s, 0.5), k = Math.sign(s.sweep);
    return [-(p[1] - s.c[1]) * k, (p[0] - s.c[0]) * k];
}

/** `rings` (outlines counterclockwise, holes the other way) without what is within the ring `cut`. Pieces keep what else they carry. */
export function less(rings, cut) {
    const hole = turned(cut), all = rings.flat(), mine = parted(all, hole), its = parted(hole, all);
    if (!rings.length) return [];
    const along = (p, list) => list.find((s) => straight(s).some((q) => shareOf(q, p) >= 0));
    const keep = mine.filter((s) => {
        const p = middle(s), on = along(p, its);
        if (!on) return round(p, hole) === 0;
        // Along the border of the cut: what is on the other side of it stays.
        const u = wayOf(s), v = wayOf(on);
        return u[0] * v[0] + u[1] * v[1] < 0;
    });
    if (keep.length === all.length && its.length === hole.length && round(middle(hole[0]), all) === 0) return rings;
    keep.push(...reversed(its.filter((s) => { const p = middle(s); return !along(p, mine) && round(p, all) !== 0; })));
    const out = [];
    while (keep.length) {
        const ring = [{ ...keep.shift() }];
        for (;;) {
            const end = endOf(ring[ring.length - 1]);
            if (far(end, startOf(ring[0])) < 5 * NEAR && (ring.length > 1 || ring[0].k !== 0)) break;
            const i = keep.findIndex((s) => far(startOf(s), end) < 5 * NEAR);
            if (i < 0) throw new RangeError(`sheetmetal: a cut touches the outline at ${end.map((v) => +v.toFixed(3)).join(', ')} without going through it`);
            const next = { ...keep.splice(i, 1)[0] };
            if (next.k === 2) next.p = [end, ...next.p.slice(1)]; else next.a = end;
            ring.push(next);
        }
        const first = ring[0], last = ring[ring.length - 1];
        if (last.k === 2) last.p = [...last.p.slice(0, -1), startOf(first)]; else last.b = startOf(first);
        if (Math.abs(areaOf(ring)) > 1e-9) out.push(ring);
    }
    return out;
}
