// plane.js: the plane geometry the rest stands on. Points are [x, y] in metres, rings run
// counter-clockwise with their inside on the left, and are not closed by their first point again.

export const RAD = Math.PI / 180;
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
export const len = (a) => Math.hypot(a[0], a[1]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const left = (d) => [-d[1], d[0]];
export const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const round = (v, step = 0.001) => Math.round(v / step) * step;
export const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
export const turned = (degrees) => { const s = Math.sin(degrees * RAD), c = Math.cos(degrees * RAD); return [Math.abs(c) < 1e-12 ? 0 : c, Math.abs(s) < 1e-12 ? 0 : s]; };

/** Twice nothing for a line, above nothing for a ring that runs counter-clockwise. */
export function areaOf(ring) {
    let sum = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) sum += cross(ring[j], ring[i]);
    return sum / 2;
}
export const perimeterOf = (ring) => ring.reduce((n, p, i) => n + dist(p, ring[(i + 1) % ring.length]), 0);
export const edgesOf = (ring) => ring.map((a, i) => [a, ring[(i + 1) % ring.length]]);
export const forward = (ring) => (areaOf(ring) < 0 ? ring.slice().reverse() : ring);

export function centroidOf(ring) {
    let x = 0, y = 0, sum = 0;
    for (const [a, b] of edgesOf(ring)) { const k = cross(a, b); x += (a[0] + b[0]) * k; y += (a[1] + b[1]) * k; sum += k; }
    return Math.abs(sum) < 1e-12 ? ring[0] : [x / sum / 3, y / sum / 3];
}

export function boxOf(points) {
    const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (const p of points) for (const k of [0, 1]) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
    return { lo, hi, size: [hi[0] - lo[0], hi[1] - lo[1]], middle: mid(lo, hi) };
}

export function inside(p, ring) {
    let odd = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i], b = ring[j];
        if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) odd = !odd;
    }
    return odd;
}
/** Within the outer ring and in none of the holes. */
export const within = (p, ring, holes = []) => inside(p, ring) && !holes.some((h) => inside(p, h));

/** How far a point is from a stretch of line. */
export function offSegment(p, a, b) {
    const x = b[0] - a[0], y = b[1] - a[1], l = x * x + y * y, t = l ? clamp(((p[0] - a[0]) * x + (p[1] - a[1]) * y) / l, 0, 1) : 0;
    return Math.hypot(p[0] - (a[0] + x * t), p[1] - (a[1] + y * t));
}
export function offRing(p, ring) {
    let off = Infinity;
    for (let i = 0, n = ring.length; i < n; i++) off = Math.min(off, offSegment(p, ring[i], ring[i + 1 < n ? i + 1 : 0]));
    return off;
}

/** Where the line through p along d meets the one through q along e: how far along d, or null when they are parallel. */
export function meet(p, d, q, e) {
    const k = cross(d, e);
    return Math.abs(k) < 1e-9 * len(d) * len(e) ? null : cross(sub(q, p), e) / k;
}

/** Without doubled points, points on a straight line, and lines that go out and back. */
export function tidy(ring, eps = 1e-6) {
    const out = ring.slice();
    for (let again = true; again && out.length > 2;) {
        again = false;
        for (let i = 0; i < out.length && out.length > 2; i++) {
            const u = sub(out[i], out[(i + out.length - 1) % out.length]), v = sub(out[(i + 1) % out.length], out[i]);
            if (Math.abs(cross(u, v)) > eps * Math.max(len(u), len(v)) && len(u) > eps && len(v) > eps) continue;
            out.splice(i--, 1);
            again = true;
        }
    }
    return out;
}

/** What of a ring lies where a x + b y + c is above nothing. */
export function clip(ring, [a, b, c]) {
    const out = [], high = (p) => a * p[0] + b * p[1] + c;
    for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[(i + 1) % ring.length], s = high(p), t = high(q);
        if (s >= 0) out.push(p);
        if ((s > 0 && t < 0) || (s < 0 && t > 0)) out.push(add(p, sub(q, p), s / (s - t)));
    }
    return out;
}
/** The half plane left of the line from a to b, for `clip`. */
export const leftOf = (a, b) => { const n = left(unit(sub(b, a))); return [n[0], n[1], -dot(n, a)]; };
/** A ring cut to a convex one. */
export function clipTo(ring, convex) {
    let out = ring;
    for (const [a, b] of edgesOf(convex)) { if (out.length < 3) break; out = clip(out, leftOf(a, b)); }
    return out.length < 3 ? [] : out;
}
/** A convex ring without another, as convex rings. */
export function minus(ring, other, least = 1e-6) {
    if (areaOf(clipTo(ring, other)) < least) return [ring];
    const out = [];
    let rest = ring;
    for (const [a, b] of edgesOf(other)) {
        const [x, y, c] = leftOf(a, b), beyond = clip(rest, [-x, -y, -c]);
        if (beyond.length > 2 && areaOf(beyond) > least) out.push(tidy(beyond));
        rest = clip(rest, [x, y, c]);
        if (rest.length < 3) break;
    }
    return out;
}

/** The stretches of the line p + s d (d of length one) within rings, holes being rings too: [[from, to], ...]. */
export function chords(rings, p, d) {
    const n = left(d), at = [];
    for (const ring of rings) for (const [a, b] of edgesOf(ring)) {
        const s = dot(sub(a, p), n), t = dot(sub(b, p), n);
        if ((s > 0) !== (t > 0)) at.push(dot(sub(add(a, sub(b, a), s / (s - t)), p), d));
    }
    at.sort((a, b) => a - b);
    const out = [];
    for (let i = 0; i + 1 < at.length; i += 2) if (at[i + 1] - at[i] > 1e-6) out.push([at[i], at[i + 1]]);
    return out;
}

/** What is left of [from, to] without other stretches. */
export function without(from, to, taken) {
    let out = [[from, to]];
    for (const [a, b] of taken) out = out.flatMap(([p, q]) => (b <= p || a >= q ? [[p, q]] : [[p, a], [b, q]].filter(([s, t]) => t - s > 1e-6)));
    return out;
}
/** Stretches joined where they touch. */
export function joined(list, gap = 1e-6) {
    const out = [];
    for (const [a, b] of list.slice().sort((p, q) => p[0] - q[0])) { const last = out[out.length - 1]; if (last && a <= last[1] + gap) last[1] = Math.max(last[1], b); else out.push([a, b]); }
    return out;
}

/** A ring grown by a distance (or made smaller by one below nothing), its corners staying corners. */
export function offsetRing(ring, by) {
    const list = tidy(ring), n = list.length;
    return list.map((p, i) => {
        const d = unit(sub(p, list[(i + n - 1) % n])), e = unit(sub(list[(i + 1) % n], p));
        const a = add(p, left(d), -by), b = add(p, left(e), -by), t = meet(a, d, b, e);
        return t === null ? a : add(a, d, t);
    });
}

// Whether an edge of a convex ring has all of another on its outer side.
function parted(ring, other, hair) {
    for (let i = 0, n = ring.length; i < n; i++) {
        const p = ring[i], q = ring[i + 1 < n ? i + 1 : 0], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, x = -dy / l, y = dx / l, c = -(x * p[0] + y * p[1]);
        let k = 0;
        while (k < other.length && x * other[k][0] + y * other[k][1] + c < hair) k++;
        if (k === other.length) return true;
    }
    return false;
}
/** Whether two convex rings overlap by more than a hair. */
export const overlap = (a, b, hair = 1e-4) => !parted(a, b, hair) && !parted(b, a, hair);
/** A rectangle about a middle, `d` the direction of its width. */
export function rectAt(middle, d, width, depth) {
    const [mx, my] = middle, x = d[0] * (width / 2), y = d[1] * (width / 2), u = -d[1] * (depth / 2), v = d[0] * (depth / 2);
    return [[mx - x - u, my - y - v], [mx + x - u, my + y - v], [mx + x + u, my + y + v], [mx - x + u, my - y + v]];
}

/** The place within a ring that is furthest from its edges: { at, off }. */
export function roomiest(ring, holes = [], steps = 24) {
    const { lo, size } = boxOf(ring), all = [ring, ...holes];
    let best = { at: centroidOf(ring), off: -1 };
    for (let i = 1; i < steps; i++) for (let j = 1; j < steps; j++) {
        const at = [lo[0] + size[0] * i / steps, lo[1] + size[1] * j / steps];
        if (!within(at, ring, holes)) continue;
        const off = Math.min(...all.map((r) => offRing(at, r)));
        if (off > best.off + 1e-9) best = { at, off };
    }
    return best;
}

const properly = (a, b, c, d) => {
    const s = (p, q, r) => { const k = cross(sub(q, p), sub(r, p)); return Math.abs(k) < 1e-10 ? 0 : Math.sign(k); };
    return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0;
};
/** A ring with holes as triangles: { points, triangles: [[i, j, k], ...] }, counter-clockwise. */
export function triangulate(outer, holes = []) {
    let ring = tidy(forward(outer));
    const inner = holes.map((h) => tidy(forward(h)).slice().reverse()).sort((a, b) => boxOf(b).hi[0] - boxOf(a).hi[0]);
    for (const h of inner) {
        // A cut from the hole's furthest point to the nearest corner that is seen from it.
        let k = 0;
        h.forEach((p, i) => { if (p[0] > h[k][0]) k = i; });
        const walls = [ring, ...inner].flatMap(edgesOf), p = h[k];
        const near = ring.map((_, i) => i).sort((i, j) => dist(ring[i], p) - dist(ring[j], p));
        const to = near.find((i) => !walls.some(([a, b]) => properly(p, ring[i], a, b)));
        const i = to === undefined ? near[0] : to;
        ring = [...ring.slice(0, i + 1), ...h.slice(k), ...h.slice(0, k + 1), ...ring.slice(i)];
    }
    const points = ring, left_ = ring.map((_, i) => i), triangles = [];
    const turn = (a, b, c) => cross(sub(points[b], points[a]), sub(points[c], points[b]));
    const same = (a, b) => dist(points[a], points[b]) < 1e-9;
    while (left_.length > 3) {
        const n = left_.length;
        let ear = -1, flat = 0, least = Infinity;
        for (let i = 0; i < n && ear < 0; i++) {
            const a = left_[(i + n - 1) % n], b = left_[i], c = left_[(i + 1) % n], t = turn(a, b, c);
            if (Math.abs(t) < least) { least = Math.abs(t); flat = i; }
            if (t <= 1e-12) continue;
            const blocked = left_.some((k) => k !== a && k !== b && k !== c && !same(k, a) && !same(k, b) && !same(k, c)
                && turn(a, b, k) >= 0 && turn(b, c, k) >= 0 && turn(c, a, k) >= 0);
            if (!blocked) ear = i;
        }
        const i = ear < 0 ? flat : ear;
        if (ear >= 0) triangles.push([left_[(i + n - 1) % n], left_[i], left_[(i + 1) % n]]);
        left_.splice(i, 1);
    }
    if (left_.length === 3 && turn(...left_) > 1e-12) triangles.push(left_.slice());
    return { points, triangles };
}
