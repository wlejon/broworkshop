// lib/diagram/geometry.js — boxes, polylines and curves. A point is [x, y], a
// box { x, y, w, h } with x and y its top left corner.
//
// An edge's way is `{ pts, curve }`: a polyline, or with `curve` cubic pieces
// end to end, [p0, c, c, p1, c, c, p2, ...].

export const mid = (b) => [b.x + b.w / 2, b.y + b.h / 2];
export const grow = (b, d) => ({ x: b.x - d, y: b.y - d, w: b.w + 2 * d, h: b.h + 2 * d });
export const inside = (b, x, y) => x >= b.x && y >= b.y && x <= b.x + b.w && y <= b.y + b.h;
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** How deep two boxes lie in each other: the lesser of the two ways, 0 or less when apart. */
export const depth = (a, b) => Math.min(Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** The box round boxes, or null for none. */
export function around(boxes) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const b of boxes) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
    return x1 >= x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/** The box round points. */
export function boxOf(pts) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The length of the segment a-b that lies inside a box, 0 for none. */
export function through(a, b, box) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    let t0 = 0, t1 = 1;
    for (const [d, lo, hi] of [[dx, box.x - a[0], box.x + box.w - a[0]], [dy, box.y - a[1], box.y + box.h - a[1]]]) {
        if (Math.abs(d) < 1e-9) { if (lo >= 0 || hi <= 0) return 0; continue; }
        const p = lo / d, q = hi / d;
        t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
        if (t0 >= t1) return 0;
    }
    return (t1 - t0) * Math.hypot(dx, dy);
}

/** How much of a polyline lies inside a box. */
export function inBox(poly, box) {
    let sum = 0;
    for (let i = 1; i < poly.length; i++) sum += through(poly[i - 1], poly[i], box);
    return sum;
}

/** Where a-b and c-d cross, their ends not counted, or null. */
export function crossing(a, b, c, d) {
    const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-9) return null;
    const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den, e = 1e-6;
    return t > e && t < 1 - e && u > e && u < 1 - e ? [a[0] + t * rx, a[1] + t * ry] : null;
}

/** The length two segments run along each other nearer than `gap`, 0 when they do not. */
export function alongside(a, b, c, d, gap = 1.5) {
    const l = dist(a, b), m = dist(c, d);
    if (l < 1e-6 || m < 1e-6) return 0;
    const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
    if (Math.abs(ux * (d[1] - c[1]) - uy * (d[0] - c[0])) / m > 0.03) return 0;
    const off = (p) => Math.abs(ux * (p[1] - a[1]) - uy * (p[0] - a[0])), at = (p) => ux * (p[0] - a[0]) + uy * (p[1] - a[1]);
    if (off(c) > gap || off(d) > gap) return 0;
    const p = at(c), q = at(d);
    return Math.max(0, Math.min(l, Math.max(p, q)) - Math.max(0, Math.min(p, q)));
}

export function toSegment(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l, 0, 1) : 0;
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

// --- ways ------------------------------------------------------------------------------------

const cubic = (a, b, c, d, t) => { const s = 1 - t, p = s * s * s, q = 3 * s * s * t, r = 3 * s * t * t, u = t * t * t; return [p * a[0] + q * b[0] + r * c[0] + u * d[0], p * a[1] + q * b[1] + r * c[1] + u * d[1]]; };

/** An edge's way as a polyline, each curve cut in twelve. */
export function flatten({ pts, curve }) {
    if (!curve) return pts;
    const out = [pts[0]];
    for (let i = 0; i + 3 < pts.length; i += 3) for (let k = 1; k <= 12; k++) out.push(cubic(pts[i], pts[i + 1], pts[i + 2], pts[i + 3], k / 12));
    return out;
}

export function lengthOf(poly) {
    let l = 0;
    for (let i = 1; i < poly.length; i++) l += dist(poly[i - 1], poly[i]);
    return l;
}

/** The point `at` px along a polyline and the unit direction there: [x, y, ux, uy]. */
export function alongPoly(poly, at) {
    for (let i = 1; i < poly.length; i++) {
        const l = dist(poly[i - 1], poly[i]);
        if (l < 1e-9) continue;
        if (at <= l || i === poly.length - 1) {
            const [a, b] = [poly[i - 1], poly[i]], t = clamp(at / l, 0, 1);
            return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / l, (b[1] - a[1]) / l];
        }
        at -= l;
    }
    const p = poly[poly.length - 1];
    return [p[0], p[1], 1, 0];
}

/** Points without the ones that repeat or lie on a straight line between their neighbours. */
export function tidy(pts) {
    const out = [];
    for (const p of pts) {
        while (out.length) {
            const q = out[out.length - 1];
            if (dist(p, q) < 0.05) { out.pop(); continue; }
            const o = out[out.length - 2];
            if (!o) break;
            const a = [q[0] - o[0], q[1] - o[1]], b = [p[0] - q[0], p[1] - q[1]];
            if (Math.abs(a[0] * b[1] - a[1] * b[0]) < 0.02 * Math.hypot(...a) * Math.hypot(...b) && a[0] * b[0] + a[1] * b[1] > 0) { out.pop(); continue; }
            break;
        }
        out.push(p);
    }
    return out.length > 1 ? out : [pts[0], pts[pts.length - 1]];
}

/** The way with `cut` px taken off its end, for an arrowhead to stand there. */
export function shorten({ pts, curve }, cut) {
    if (!(cut > 0)) return { pts, curve };
    if (!curve) {
        const out = pts.slice();
        while (out.length > 1) {
            const a = out[out.length - 2], b = out[out.length - 1], l = dist(a, b);
            if (l > cut || out.length === 2) { const t = Math.max(0.02, (l - cut) / (l || 1)); out[out.length - 1] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; break; }
            cut -= l; out.pop();
        }
        return { pts: out, curve };
    }
    const n = pts.length, [a, b, c, d] = pts.slice(n - 4);
    let t = 1, left = cut, last = d;
    for (let k = 23; k > 0; k--) {
        const p = cubic(a, b, c, d, k / 24), l = dist(p, last);
        if (l >= left) { t = (k + 1 - left / l) / 24; break; }
        left -= l; last = p; t = k / 24;
    }
    const mix = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], ab = mix(a, b), bc = mix(b, c), cd = mix(c, d), e = mix(ab, bc), f = mix(bc, cd);
    return { pts: [...pts.slice(0, n - 3), ab, e, mix(e, f)], curve };
}

export const reversed = ({ pts, curve }) => ({ pts: pts.slice().reverse(), curve });

const n2 = (v) => { const s = (Math.round(v * 100) / 100).toString(); return s === '-0' ? '0' : s; };
export const num = n2;

/** The way as an SVG path's data, a polyline's corners rounded by `r`. */
export function pathData({ pts, curve }, r = 0) {
    let d = `M${n2(pts[0][0])} ${n2(pts[0][1])}`;
    if (curve) {
        for (let i = 1; i + 2 < pts.length; i += 3) d += `C${n2(pts[i][0])} ${n2(pts[i][1])} ${n2(pts[i + 1][0])} ${n2(pts[i + 1][1])} ${n2(pts[i + 2][0])} ${n2(pts[i + 2][1])}`;
        return d;
    }
    for (let i = 1; i < pts.length; i++) {
        const b = pts[i], a = pts[i - 1], c = pts[i + 1];
        if (!c || !r) { d += `L${n2(b[0])} ${n2(b[1])}`; continue; }
        const l = dist(a, b), m = dist(b, c), q = Math.min(r, l / 2, m / 2);
        if (q < 0.5) { d += `L${n2(b[0])} ${n2(b[1])}`; continue; }
        d += `L${n2(b[0] + ((a[0] - b[0]) * q) / l)} ${n2(b[1] + ((a[1] - b[1]) * q) / l)}Q${n2(b[0])} ${n2(b[1])} ${n2(b[0] + ((c[0] - b[0]) * q) / m)} ${n2(b[1] + ((c[1] - b[1]) * q) / m)}`;
    }
    return d;
}

/** Whether a point is in a polygon. */
export function inPolygon(poly, x, y) {
    let is = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) is = !is;
    }
    return is;
}

/** Where a ray from p along u first meets a polygon's outline, as a distance, or null. */
export function rayTo(poly, p, u) {
    let best = null;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[j], b = poly[i], sx = b[0] - a[0], sy = b[1] - a[1], den = u[0] * sy - u[1] * sx;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((a[0] - p[0]) * sy - (a[1] - p[1]) * sx) / den, v = ((a[0] - p[0]) * u[1] - (a[1] - p[1]) * u[0]) / den;
        if (t >= -1e-6 && v >= -1e-6 && v <= 1 + 1e-6 && (best === null || t < best)) best = t;
    }
    return best;
}

/** Numbers in 0..1, the same for the same seed. */
export function random(seed = 1) {
    let s = seed >>> 0;
    return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
