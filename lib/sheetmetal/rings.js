// lib/sheetmetal/rings.js — closed rings of lines, arcs and splines in a plane: which way
// they go round, points along them, and whether they cross. The pieces are those of a
// CadOutline: { k: 0, a, b }, { k: 1, a, b, c, sweep }, { k: 2, p }.

/** A length on a grid of 2^-30 mm, on which sums of lengths come out the same whichever way they are made. */
export const snap = (v) => Math.round(v * 1073741824) / 1073741824 || 0;
export const snapped = (p) => p.map(snap);

export const startOf = (s) => (s.k === 2 ? s.p[0] : s.a);
export const endOf = (s) => (s.k === 2 ? s.p[s.p.length - 1] : s.b);

export function reversed(ring) {
    return ring.map((s) => (s.k === 2 ? { ...s, p: s.p.slice().reverse() } : { ...s, a: s.b, b: s.a, ...(s.k === 1 ? { sweep: -s.sweep } : {}) })).reverse();
}

/** Each point through `f`; `flip` when f mirrors. */
export function mapped(ring, f, flip = false) {
    return ring.map((s) => (s.k === 2 ? { ...s, p: s.p.map(f) } : { ...s, a: f(s.a), b: f(s.b), ...(s.k === 1 ? { c: f(s.c), sweep: flip ? -s.sweep : s.sweep } : {}) }));
}

/** Points along a ring, its end left out. */
export function pointsOf(ring, turn = 0.1) {
    const out = [];
    for (const s of ring) {
        if (s.k === 0) out.push(s.a);
        else if (s.k === 2) out.push(...s.p.slice(0, -1));
        else {
            const n = Math.max(1, Math.ceil(Math.abs(s.sweep) / turn)), r = Math.hypot(s.a[0] - s.c[0], s.a[1] - s.c[1]), from = Math.atan2(s.a[1] - s.c[1], s.a[0] - s.c[0]);
            for (let i = 0; i < n; i++) out.push(i ? [s.c[0] + r * Math.cos(from + s.sweep * i / n), s.c[1] + r * Math.sin(from + s.sweep * i / n)] : s.a);
        }
    }
    return out;
}

/** The area within, above nothing when it goes round counterclockwise. Exact but for splines. */
export function areaOf(ring) {
    let sum = 0;
    for (const s of ring) {
        const pts = s.k === 2 ? s.p : [s.a, s.b];
        for (let i = 0; i + 1 < pts.length; i++) sum += (pts[i][0] * pts[i + 1][1] - pts[i][1] * pts[i + 1][0]) / 2;
        if (s.k === 1) sum += ((s.a[0] - s.c[0]) ** 2 + (s.a[1] - s.c[1]) ** 2) * (s.sweep - Math.sin(s.sweep)) / 2;
    }
    return sum;
}

export function lengthOf(ring) {
    return ring.reduce((n, s) => n + (s.k === 1 ? Math.abs(s.sweep) * Math.hypot(s.a[0] - s.c[0], s.a[1] - s.c[1]) : (s.k === 2 ? s.p : [s.a, s.b]).reduce((m, p, i, l) => (i ? m + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0)), 0);
}

/** Round counterclockwise, or with `hole` the other way. */
export const turned = (ring, hole = false) => (areaOf(ring) > 0 === !hole ? ring : reversed(ring));

export function boxOf(points) {
    const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (const p of points) for (let k = 0; k < 2; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
    return { lo, hi };
}

export function within(p, points) {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const a = points[i], b = points[j];
        if (a[1] > p[1] !== b[1] > p[1] && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside;
}

const side = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);

/** Where two closed lines of points cross (touching is not crossing), or null. With one and the same, where it crosses itself. */
export function crossing(P, Q, far = 1e-7) {
    const same = P === Q;
    for (let i = 0; i < P.length; i++) {
        const a = P[i], b = P[(i + 1) % P.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (l < far) continue;
        for (let j = same ? i + 1 : 0; j < Q.length; j++) {
            const c = Q[j], d = Q[(j + 1) % Q.length];
            if (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) < Math.min(a[0], b[0]) || Math.max(a[1], b[1]) < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) < Math.min(a[1], b[1])) continue;
            const m = Math.hypot(d[0] - c[0], d[1] - c[1]);
            if (m < far) continue;
            const s0 = side(a, b, c) / l, s1 = side(a, b, d) / l, t0 = side(c, d, a) / m, t1 = side(c, d, b) / m;
            if ((s0 > far && s1 < -far || s0 < -far && s1 > far) && (t0 > far && t1 < -far || t0 < -far && t1 > far)) return [a[0] + (b[0] - a[0]) * t0 / (t0 - t1), a[1] + (b[1] - a[1]) * t0 / (t0 - t1)];
        }
    }
    return null;
}

/** How far a point is from the stretch between two others. */
export function offLine(p, a, b) {
    const d = [b[0] - a[0], b[1] - a[1]], l = d[0] * d[0] + d[1] * d[1], t = l > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l)) : 0;
    return Math.hypot(a[0] + d[0] * t - p[0], a[1] + d[1] * t - p[1]);
}

/** Without pieces of no length, and with lines that go straight on made one. */
export function joined(ring) {
    const out = [];
    for (const s of ring) {
        if (s.k === 0 && Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) < 1e-6) continue;
        const last = out[out.length - 1];
        if (last && straightOn(last, s)) out[out.length - 1] = { ...last, b: s.b };
        else out.push(s.k === 2 ? { ...s, p: s.p.slice() } : { ...s });
    }
    if (out.length > 3 && straightOn(out[out.length - 1], out[0])) out[0] = { ...out[0], a: out.pop().a };
    // Pieces that were left out may have been a little long.
    out.forEach((s, i) => { const next = out[(i + 1) % out.length], p = startOf(next); if (s.k === 2) s.p[s.p.length - 1] = p; else s.b = p; });
    return out;
}
function straightOn(s, t) {
    if (s.k !== 0 || t.k !== 0) return false;
    const u = [s.b[0] - s.a[0], s.b[1] - s.a[1]], v = [t.b[0] - t.a[0], t.b[1] - t.a[1]], l = Math.hypot(...u) * Math.hypot(...v);
    return u[0] * v[0] + u[1] * v[1] > 0 && Math.abs(u[0] * v[1] - u[1] * v[0]) < 1e-9 * l;
}

/** Where two lines, each a point and a way, meet; null when they are parallel. */
export function meet(a, u, b, v) {
    const det = u[0] * v[1] - u[1] * v[0];
    if (Math.abs(det) < 1e-9) return null;
    const t = ((b[0] - a[0]) * v[1] - (b[1] - a[1]) * v[0]) / det;
    return [a[0] + u[0] * t, a[1] + u[1] * t];
}
