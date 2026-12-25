// lib/tailor/curve.js — lines on paper: curves with the directions they leave and arrive in, their
// length, places along them, and lines beside them. Points are [x, y] in cm, y going up.

export const add = (a, b) => [a[0] + b[0], a[1] + b[1]], sub = (a, b) => [a[0] - b[0], a[1] - b[1]], mul = (a, k) => [a[0] * k, a[1] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1], cross = (a, b) => a[0] * b[1] - a[1] * b[0], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const unit = (a) => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; }, lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** To the left of the way one goes. */
export const left = (d) => [-d[1], d[0]];
export const turned = (p, degrees, about = [0, 0]) => { const a = degrees * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), d = sub(p, about); return [about[0] + d[0] * c - d[1] * s, about[1] + d[0] * s + d[1] * c]; };

export function bezier(a, b, c, d, n = 32) {
    return Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return [0, 1].map((j) => a[j] * k[0] + b[j] * k[1] + c[j] * k[2] + d[j] * k[3]); });
}
/** From `a`, leaving along `out`, to `b`, arriving along `into`. `k`: how far it keeps to each direction, as a share of the way. */
export function curve(a, out, b, into, k = 0.38, n = 32) {
    const l = dist(a, b), [p, q] = Array.isArray(k) ? k : [k, k];
    return bezier(a, add(a, mul(unit(out), l * p)), sub(b, mul(unit(into), l * q)), b, n);
}
/** Through all of `points`, smooth; `out` and `into` are the directions at its ends. */
export function through(points, { out, into, n = 16 } = {}) {
    const m = points.length, tangent = (i) => (i === 0 ? out || sub(points[1], points[0]) : i === m - 1 ? into || sub(points[m - 1], points[m - 2]) : unit(add(unit(sub(points[i], points[i - 1])), unit(sub(points[i + 1], points[i])))));
    return points.slice(1).flatMap((p, i) => curve(points[i], tangent(i), p, tangent(i + 1), 0.36, n).slice(i ? 1 : 0));
}
/** Part of a circle, degrees from the x axis, against the clock. */
export const arc = (middle, r, from, to, n = Math.max(8, Math.ceil(Math.abs(to - from) * Math.PI / 180 * r / 0.8))) => Array.from({ length: n + 1 }, (_, i) => { const a = (from + (to - from) * i / n) * Math.PI / 180; return [middle[0] + r * Math.cos(a), middle[1] + r * Math.sin(a)]; });

export const lengthOf = (line) => { let n = 0; for (let i = 1; i < line.length; i++) n += dist(line[i - 1], line[i]); return n; };
/** The place `s` cm along a line, and the way it goes there: { p, d }. */
export function along(line, s) {
    let left_ = Math.max(0, s);
    for (let i = 1; i < line.length; i++) {
        const l = dist(line[i - 1], line[i]);
        if (l > 1e-9 && (left_ <= l + 1e-9 || i === line.length - 1)) return { p: lerp(line[i - 1], line[i], Math.min(1, left_ / l)), d: unit(sub(line[i], line[i - 1])) };
        left_ -= l;
    }
    return { p: line[line.length - 1], d: unit(sub(line[line.length - 1], line[0])) };
}
/** The part of a line between two places along it. */
export function part(line, from, to) {
    const out = [along(line, from).p];
    let s = 0;
    for (let i = 1; i < line.length - 1; i++) { s += dist(line[i - 1], line[i]); if (s > from + 1e-6 && s < to - 1e-6) out.push(line[i]); }
    out.push(along(line, to).p);
    return out;
}
/** How far along a line the place nearest to `p` is, and how far off: { s, off }. */
export function nearest(line, p) {
    let best = { s: 0, off: Infinity }, s = 0;
    for (let i = 1; i < line.length; i++) {
        const a = line[i - 1], d = sub(line[i], a), l = Math.hypot(...d), t = l ? Math.max(0, Math.min(1, dot(sub(p, a), d) / (l * l))) : 0, off = dist(p, lerp(a, line[i], t));
        if (off < best.off) best = { s: s + t * l, off };
        s += l;
    }
    return best;
}

/** The area within a ring, above 0 when it goes against the clock. */
export const area = (ring) => { let n = 0; for (let i = 0; i < ring.length; i++) n += cross(ring[i], ring[(i + 1) % ring.length]); return n / 2; };
export function box(points) {
    const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (const p of points) for (const i of [0, 1]) { if (p[i] < lo[i]) lo[i] = p[i]; if (p[i] > hi[i]) hi[i] = p[i]; }
    return { lo, hi, size: [hi[0] - lo[0], hi[1] - lo[1]] };
}
export function inside(ring, [x, y]) {
    let is = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [c, d] = ring[j]; if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) is = !is; }
    return is;
}
/** Where two endless lines meet, each a place and a direction; null when they run side by side. */
export function meet(p, d, q, e) { const c = cross(d, e); return Math.abs(c) < 1e-9 ? null : add(p, mul(d, cross(sub(q, p), e) / c)); }

/** A line `by` cm to the right of the way it goes: outside of a ring that goes against the clock. */
export function beside(line, by) {
    const clean = line.filter((p, i) => i === 0 || dist(p, line[i - 1]) > 1e-7);
    if (!by) return clean;
    const ways = clean.slice(1).map((p, i) => unit(sub(p, clean[i]))), off = (d) => mul(left(d), -by);
    const out = clean.map((p, i) => {
        if (i === 0) return add(p, off(ways[0]));
        if (i === clean.length - 1) return add(p, off(ways[i - 1]));
        const n = unit(add(ways[i - 1], ways[i])), c = Math.max(0.5, dot(n, ways[i]));
        return add(p, mul(off(n), 1 / c));
    });
    // Where it bends in more tightly than `by`, points come out in the wrong order; they are left out.
    return out.filter((p, i) => i === 0 || i === out.length - 1 || dot(sub(out[i + 1], p), ways[i]) > -1e-9 || dot(sub(p, out[i - 1]), ways[i - 1]) > -1e-9);
}

/**
 * The number between `lo` and `hi` at which `f` is `target`; `f` goes one way alone. Outside of what
 * it reaches, the nearer end. This is how a line gets the length of another.
 */
export function solve(f, target, lo, hi, rounds = 60) {
    const up = f(hi) >= f(lo);
    for (let i = 0; i < rounds; i++) { const mid = (lo + hi) / 2; if (f(mid) < target === up) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
}
/** The angle between two ways, in degrees. */
export const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(unit(a), unit(b))))) * 180 / Math.PI;
export const cm = (v) => String(+v.toFixed(1));
