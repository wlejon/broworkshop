// track.js — a line of rails as what runs on it has it: a smooth curve through
// the points it was laid by, and where one is so many metres along it.

/** m between two points of a curve. */
const EACH = 0.5;
const wrap = (s, long) => ((s % long) + long) % long;

/** The curve through `line`, [x, z] points; one that ends where it began is a ring. { pts: [[x, z], ...], run: [m along it, ...], long, ring }. */
export function curveOf(line) {
    const ring = line.length > 3 && Math.hypot(line[0][0] - line.at(-1)[0], line[0][1] - line.at(-1)[1]) < 0.5, p = ring ? line.slice(0, -1) : line, n = p.length, pts = [];
    const at = (i) => (ring ? p[wrap(i, n)] : i < 0 ? p[0].map((v, k) => 2 * v - p[1][k]) : i >= n ? p[n - 1].map((v, k) => 2 * v - p[n - 2][k]) : p[i]);
    for (let i = 0; i < (ring ? n : n - 1); i++) {
        const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], far = (u, v) => Math.max(1e-3, Math.hypot(u[0] - v[0], u[1] - v[1]) ** 0.5), [t1, t2, t3] = [far(a, b), far(b, c), far(c, d)];
        // (Evenly by the roots of how far apart they are: so it makes no loops where two are close.)
        const m1 = b.map((v, k) => (c[k] - v) + t2 * ((v - a[k]) / t1 - (c[k] - a[k]) / (t1 + t2))), m2 = b.map((v, k) => (c[k] - v) + t2 * ((d[k] - c[k]) / t3 - (d[k] - v) / (t2 + t3))), many = Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / EACH));
        for (let j = 0; j < many; j++) { const t = j / many, u = t * t, w = u * t; pts.push(b.map((v, k) => (2 * w - 3 * u + 1) * v + (w - 2 * u + t) * m1[k] + (3 * u - 2 * w) * c[k] + (w - u) * m2[k])); }
    }
    pts.push(ring ? [...pts[0]] : [...p[n - 1]]);
    const run = [0];
    for (let i = 1; i < pts.length; i++) run.push(run[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { pts, run, long: run.at(-1), ring };
}

/** The rails `line` goes along, `high` m at each of its curve's points: { pts, run, long, ring, high }. */
export const trackOf = ({ line, high }) => ({ ...curveOf(line), high });

/**
 * How high `track` lies at each of its points, as a railway is laid: no lower
 * than the ground (`ground(x, z)`, over `half` m to either side of it) nor than
 * `least`; climbing no more than `grade` m in one, or so much more that it
 * stands at most `most` m over the ground; and without a bend that would be
 * felt.
 */
export function levelOf({ pts, run, ring }, ground, { half = 0.8, least = -Infinity, grade = 0.05, most = 8 } = {}) {
    const n = pts.length - 1, way = (i) => { const a = pts[ring ? wrap(i - 1, n) : Math.max(0, i - 1)], b = pts[ring ? wrap(i + 1, n) : Math.min(n, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    const under = pts.map(([x, z], i) => { const [dx, dz] = way(i); return Math.max(least, ...[-half, 0, half].map((q) => ground(x + q * dz, z - q * dx))); });
    const near = (of, many, how) => of.map((_, i) => { const all = []; for (let k = -many; k <= many; k++) all.push(of[ring ? wrap(i + k, n) : Math.max(0, Math.min(n, i + k))]); return how(all); });
    const mean = (all) => all.reduce((a, b) => a + b, 0) / all.length, WIDE = 3;
    // (The most there is within twice as far as it is evened over: so evening it takes it nowhere under the ground.)
    const over = near(under, 2 * WIDE, (all) => Math.max(...all));
    for (let g = grade; ; g *= 1.2) {
        const y = [...over], steep = (i, j, d) => { y[i] = Math.max(y[i], y[j] - g * d); };
        for (let lap = 0; lap < (ring ? 2 : 1); lap++) {
            if (ring) y[0] = y[n] = Math.max(y[0], y[n]);
            for (let i = 1; i <= n; i++) steep(i, i - 1, run[i] - run[i - 1]);
            if (ring) y[0] = y[n];
            for (let i = n - 1; i >= 0; i--) steep(i, i + 1, run[i + 1] - run[i]);
            if (ring) y[n] = y[0];
        }
        const even = near(near(y, WIDE, mean), WIDE, mean);
        if (g > 1 || Math.max(...even.map((v, i) => v - under[i])) <= most) return even;
    }
}

/** Where one is `s` m along `track`: [x, z], and how high if it is laid (high). Past the ends of one that is no ring, on as it ends. */
export function alongAt({ pts, run, long, ring, high }, s) {
    if (ring) s = wrap(s, long);
    let a = 0, b = run.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (run[m] <= s) a = m; else b = m; }
    const t = (s - run[a]) / (run[b] - run[a] || 1);
    return [pts[a][0] + t * (pts[b][0] - pts[a][0]), pts[a][1] + t * (pts[b][1] - pts[a][1]), ...(high ? [high[a] + t * (high[b] - high[a])] : [])];
}

/** How far along `track` the place on it is that is nearest to (x, z), m. */
export function nearestOn({ pts, run }, x, z) {
    let best = 0, far = Infinity;
    for (let i = 0; i < pts.length; i++) { const d = (pts[i][0] - x) ** 2 + (pts[i][1] - z) ** 2; if (d < far) { far = d; best = run[i]; } }
    return best;
}

/** `track` as it lies in the valley, its thing being at `me`. */
export function laidAt(track, { x, y, z, yaw }) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return { ...track, pts: track.pts.map(([a, b]) => [x + a * c + b * s, z + b * c - a * s]), high: track.high.map((h) => y + h) };
}

/** `me` stands with its middle `s` m along `track`, on two axles `apart` m from each other. */
export function putOn(me, track, s, apart) {
    const [ax, az, ya] = alongAt(track, s + apart / 2), [bx, bz, yb] = alongAt(track, s - apart / 2);
    Object.assign(me, { x: (ax + bx) / 2, z: (az + bz) / 2, y: (ya + yb) / 2, yaw: Math.atan2(ax - bx, az - bz), tilt: -Math.atan2(ya - yb, apart), roll: 0 });
}
