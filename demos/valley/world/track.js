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

/** Where one is `s` m along `track`: [x, z]. Past the ends of one that is no ring, on as it ends. */
export function alongAt({ pts, run, long, ring }, s) {
    if (ring) s = wrap(s, long);
    let a = 0, b = run.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (run[m] <= s) a = m; else b = m; }
    const t = (s - run[a]) / (run[b] - run[a] || 1);
    return [pts[a][0] + t * (pts[b][0] - pts[a][0]), pts[a][1] + t * (pts[b][1] - pts[a][1])];
}

/** How far along `track` the place on it is that is nearest to (x, z), m. */
export function nearestOn({ pts, run }, x, z) {
    let best = 0, far = Infinity;
    for (let i = 0; i < pts.length; i++) { const d = (pts[i][0] - x) ** 2 + (pts[i][1] - z) ** 2; if (d < far) { far = d; best = run[i]; } }
    return best;
}

/** `track` as it lies in the valley, its thing being at `me`. */
export function laidAt(track, { x, z, yaw }) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return { ...track, pts: track.pts.map(([a, b]) => [x + a * c + b * s, z + b * c - a * s]) };
}

/** `me` stands with its middle `s` m along `track`, on two axles `apart` m from each other; `ground(x, z)` is how high that is. */
export function putOn(me, track, s, apart, ground) {
    const [ax, az] = alongAt(track, s + apart / 2), [bx, bz] = alongAt(track, s - apart / 2), [ya, yb] = [ground(ax, az), ground(bx, bz)];
    Object.assign(me, { x: (ax + bx) / 2, z: (az + bz) / 2, y: (ya + yb) / 2, yaw: Math.atan2(ax - bx, az - bz), tilt: -Math.atan2(ya - yb, apart), roll: 0 });
}
