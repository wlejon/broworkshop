// lib/geometry/plane.js: the plane in doubles.
//
// A point is [x, y]. A line is { p, d, a, b, c }: a point on it, a direction, and a x + b y + c = 0 with
// a^2 + b^2 = 1; `ends` are set for a segment, `ray` for a half line. A circle is { o, r }. What does not
// exist (parallel lines that should meet) is null, and so is all that is made from it.

export const TINY = 1e-11;
export const sub = (p, q) => [p[0] - q[0], p[1] - q[1]], plus = (p, q, k = 1) => [p[0] + k * q[0], p[1] + k * q[1]];
export const dot = (u, v) => u[0] * v[0] + u[1] * v[1], cross = (u, v) => u[0] * v[1] - u[1] * v[0];
export const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const finite = (p) => (p && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) < 1e9 && Math.abs(p[1]) < 1e9 ? p : null);

/** The line through p along d. */
export function lineAlong(p, d, more = null) {
    const n = Math.hypot(d[0], d[1]);
    if (!(n > TINY)) return null;
    const a = -d[1] / n, b = d[0] / n;
    return { p, d, a, b, c: -(a * p[0] + b * p[1]), ...more };
}
export const lineThrough = (p, q, more) => lineAlong(p, sub(q, p), more);
const unit = (l) => [l.b, -l.a];   // along it
/** How far p is from a line, with the side as its sign. */
export const offset = (l, p) => l.a * p[0] + l.b * p[1] + l.c;
export const foot = (p, l) => plus(p, [l.a, l.b], -offset(l, p));
export const perpendicular = (p, l) => lineAlong(p, [l.a, l.b]);
export const parallel = (p, l) => lineAlong(p, unit(l));
export const midpoint = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
export function meetLines(l, m) {
    const w = l.a * m.b - l.b * m.a;
    return Math.abs(w) < 1e-10 ? null : finite([(l.b * m.c - l.c * m.b) / w, (l.c * m.a - l.a * m.c) / w]);
}
/** Both places where a line meets a circle, the one further along the line first. */
export function meetLineCircle(l, k) {
    const f = foot(k.o, l), h = k.r * k.r - offset(l, k.o) ** 2;
    if (h < -1e-9 * k.r * k.r) return [null, null];
    const s = Math.sqrt(Math.max(0, h)), u = unit(l);
    return [finite(plus(f, u, s)), finite(plus(f, u, -s))];
}
/** The line of the points that see two circles alike; their common points are on it. */
export function radicalLine(j, k) {
    const d = sub(k.o, j.o), n = dot(d, d);
    if (!(n > TINY)) return null;
    return lineAlong(plus(j.o, d, (n + j.r * j.r - k.r * k.r) / (2 * n)), [-d[1], d[0]]);
}
export const circleAt = (o, r) => (r > TINY && Number.isFinite(r) ? { o, r } : null);
export function circumcenter(p, q, s) {
    const l = lineThrough(p, q), m = lineThrough(q, s);
    return l && m && meetLines(perpendicular(midpoint(p, q), l), perpendicular(midpoint(q, s), m));
}
export function orthocenter(p, q, s) {
    const l = lineThrough(p, q), m = lineThrough(q, s);
    return l && m && meetLines(perpendicular(s, l), perpendicular(p, m));
}
export const centroid = (p, q, s) => [(p[0] + q[0] + s[0]) / 3, (p[1] + q[1] + s[1]) / 3];
export function incenter(p, q, s) {
    const a = dist(q, s), b = dist(p, s), c = dist(p, q), n = a + b + c;
    return n > TINY ? [(a * p[0] + b * q[0] + c * s[0]) / n, (a * p[1] + b * q[1] + c * s[1]) / n] : null;
}
/** The line that halves the angle p q s. */
export function bisector(p, q, s) {
    const u = sub(p, q), v = sub(s, q), m = Math.hypot(...u), n = Math.hypot(...v);
    return m > TINY && n > TINY ? lineAlong(q, [u[0] / m + v[0] / n, u[1] / m + v[1] / n]) : null;
}
export const reflectIn = (p, m) => (Array.isArray(m) ? [2 * m[0] - p[0], 2 * m[1] - p[1]] : plus(p, [m.a, m.b], -2 * offset(m, p)));
export function rotate(p, o, degrees) {
    const t = degrees * Math.PI / 180, v = sub(p, o), c = Math.cos(t), s = Math.sin(t);
    return [o[0] + c * v[0] - s * v[1], o[1] + s * v[0] + c * v[1]];
}
export function invert(p, k) {
    const v = sub(p, k.o), n = dot(v, v);
    return n > TINY ? finite(plus(k.o, v, k.r * k.r / n)) : null;
}
/** The angle p q s in degrees, from 0 to 180. */
export function angle(p, q, s) {
    const u = sub(p, q), v = sub(s, q);
    return Math.hypot(...u) > TINY && Math.hypot(...v) > TINY ? Math.atan2(Math.abs(cross(u, v)), dot(u, v)) * 180 / Math.PI : NaN;
}
export const area = (p, q, s) => cross(sub(q, p), sub(s, p)) / 2;

/** The point of a line or circle for a number: along p + t d, or at so many degrees. */
export const pointOn = (k, t) => (k.o ? [k.o[0] + k.r * Math.cos(t * Math.PI / 180), k.o[1] + k.r * Math.sin(t * Math.PI / 180)] : plus(k.p, k.d, t));
/** The number that puts pointOn nearest to p. */
export function numberFor(k, p) {
    if (k.o) return (Math.atan2(p[1] - k.o[1], p[0] - k.o[0]) * 180 / Math.PI + 360) % 360;
    const t = dot(sub(p, k.p), k.d) / dot(k.d, k.d);
    return k.ends ? Math.min(1, Math.max(0, t)) : k.ray ? Math.max(0, t) : t;
}

/**
 * What a row of points lies on: { kind: 'line' | 'circle' | 'ellipse' | 'parabola' | 'hyperbola', how close }, or null. Seen, not
 * proved: the conic through five of them is held against the rest.
 */
export function shapeOf(points) {
    if (points.length < 12) return null;
    // A path that runs off to infinity is looked at where most of it is.
    const half = (list) => list.slice().sort((a, b) => a - b)[list.length >> 1], o = [half(points.map((p) => p[0])), half(points.map((p) => p[1]))], away = points.map((p) => dist(p, o)), reach = 4 * half(away);
    points = points.filter((_, i) => away[i] <= reach);
    if (points.length < 12) return null;
    const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (const p of points) for (const i of [0, 1]) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); }
    const size = Math.max(hi[0] - lo[0], hi[1] - lo[1]) || 1, all = points.map((p) => [(p[0] - lo[0]) / size - 0.5, (p[1] - lo[1]) / size - 0.5]);
    if (size < 1e-9) return { kind: 'point' };
    const fits = (columns) => {
        const rows = Array.from({ length: columns.length - 1 }, (_, i) => columns.map((f) => f(...all[Math.floor((i + 0.3) * all.length / (columns.length - 1))]))), v = nullVector(rows);
        if (!v) return null;
        const n = Math.hypot(...v);
        return all.every((p) => Math.abs(columns.reduce((s, f, i) => s + v[i] * f(...p), 0)) < 1e-6 * n) ? v : null;
    };
    const one = () => 1, x = (a) => a, y = (a, b) => b;
    if (fits([x, y, one])) return { kind: 'line' };
    if (fits([(a, b) => a * a + b * b, x, y, one])) return { kind: 'circle' };
    const c = fits([(a) => a * a, (a, b) => a * b, (a, b) => b * b, x, y, one]);
    if (!c) return null;
    const d = c[1] * c[1] - 4 * c[0] * c[2], s = c[0] ** 2 + c[1] ** 2 + c[2] ** 2;
    return { kind: Math.abs(d) < 1e-5 * s ? 'parabola' : d < 0 ? 'ellipse' : 'hyperbola' };
}
/** v with rows v = 0, one row fewer than columns; null when there is more than one. */
function nullVector(rows) {
    const n = rows.length + 1, m = rows.map((r) => r.slice()), at = [];
    let r = 0;
    for (let c = 0; c < n && r < m.length; c++) {
        let best = r;
        for (let i = r; i < m.length; i++) if (Math.abs(m[i][c]) > Math.abs(m[best][c])) best = i;
        if (Math.abs(m[best][c]) < 1e-10) continue;
        [m[r], m[best]] = [m[best], m[r]];
        for (let i = 0; i < m.length; i++) { if (i === r) continue; const k = m[i][c] / m[r][c]; for (let j = c; j < n; j++) m[i][j] -= k * m[r][j]; }
        at.push(c); r++;
    }
    if (r < n - 1) return null;
    const free = Array.from({ length: n }, (_, c) => c).find((c) => !at.includes(c)), v = new Array(n).fill(0);
    v[free] = 1;
    at.forEach((c, i) => { v[c] = -m[i][free] / m[i][c]; });
    return v;
}
