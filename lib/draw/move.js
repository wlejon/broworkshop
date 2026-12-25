// move.js — how a drawn thing moves: poses held and left, and what trails after.
//
//   import { keys, createTrail } from '/lib/draw/move.js';
//   const yaw = keys([[0, 0], [0.8, -0.2, 'soft'], [1.4, 3.1, 'snap'], [2.2, 3.1]]);
//   yaw(1.1);                                         // its value at a time
//   const tail = createTrail({ lengths: [30, 30, 24], stiff: 0.12, drag: 0.1 });
//   tail.step(anchor, [0, 1, 0], 1 / 24);             // follow the anchor, wanting to hang that way
//   tail.points;                                      // [[x, y, z], ...] from the anchor out

const EASE = {
    line: (t) => t,
    soft: (t) => t * t * (3 - 2 * t),
    out: (t) => 1 - (1 - t) ** 3,
    in: (t) => t * t * t,
    /** Slow to leave, quick through the middle, slow to arrive. */
    snap: (t) => (t < 0.5 ? 8 * t ** 4 : 1 - 8 * (1 - t) ** 4),
    /** Past it, and back. */
    over: (t) => { const u = t - 1; return 1 + 2.4 * u * u * u + 1.4 * u * u; },
    hold: (t) => (t < 1 ? 0 : 1),
};

/** A value that runs through [time, value] and stops at none of them, as something on its way does; it rests at the first and the last. */
export function glide(list) {
    const n = list.length, many = Array.isArray(list[0][1]), of = (i, e) => (many ? list[i][1][e] : list[i][1]);
    const slope = (i, e) => (i === 0 || i === n - 1 ? 0 : ((of(i + 1, e) - of(i, e)) / (list[i + 1][0] - list[i][0]) * (list[i][0] - list[i - 1][0]) + (of(i, e) - of(i - 1, e)) / (list[i][0] - list[i - 1][0]) * (list[i + 1][0] - list[i][0])) / (list[i + 1][0] - list[i - 1][0]));
    return (t) => {
        if (t <= list[0][0]) return list[0][1]; if (t >= list[n - 1][0]) return list[n - 1][1];
        let i = 1; while (t >= list[i][0]) i++; const long = list[i][0] - list[i - 1][0], u = (t - list[i - 1][0]) / long, v = 1 - u;
        const one = (e) => of(i - 1, e) * (1 + 2 * u) * v * v + of(i, e) * (3 - 2 * u) * u * u + long * (slope(i - 1, e) * u * v * v - slope(i, e) * u * u * v);
        return many ? list[0][1].map((_, e) => one(e)) : one(0);
    };
}

/** A value over time through [time, value, how it is come to]; values may be numbers or lists of them. */
export function keys(list) {
    return (t) => {
        if (t <= list[0][0]) return list[0][1];
        for (let i = 1; i < list.length; i++) if (t < list[i][0]) {
            const [t0, a] = list[i - 1], [t1, b, ease = 'soft'] = list[i], k = EASE[ease]((t - t0) / (t1 - t0));
            return Array.isArray(a) ? a.map((v, e) => v + (b[e] - v) * k) : a + (b - a) * k;
        }
        return list[list.length - 1][1];
    };
}

/**
 * A tail, a scarf's end, a plait: joints on a string that follow what they hang
 * from, late. `stiff` 0 to 1 how much it keeps the way it is asked to lie, `drag` how
 * soon it comes to rest, `weight` how it falls (lengths a second a second).
 * `keepOut(p)` may push a point out of a body, by changing it.
 */
export function createTrail({ lengths, stiff = 0.1, drag = 0.08, weight = 900, keepOut = null }) {
    let points = null, before = null;
    const SUB = 1 / 240;
    return {
        get points() { return points; },
        step(anchor, way, dt, wind = [0, 0, 0]) {
            const l = Math.hypot(...way) || 1, dir = way.map((v) => v / l);
            if (!points) {
                points = [[...anchor]];
                for (const n of lengths) points.push(points[points.length - 1].map((v, e) => v + dir[e] * n));
                before = points.map((p) => [...p]);
            }
            const from = [...points[0]], n = Math.max(1, Math.round(dt / SUB)), h = dt / n, rate = h / SUB;
            for (let s = 1; s <= n; s++) {
                points[0] = from.map((v, e) => v + (anchor[e] - v) * s / n);
                for (let i = 1; i < points.length; i++) {
                    const p = points[i], q = before[i], still = Math.max(0, 1 - drag * 0.25 * rate);
                    const next = p.map((v, e) => v + (v - q[e]) * still + (wind[e] + (e === 1 ? weight : 0)) * h * h);
                    before[i] = p;
                    // Toward where it lies when it is at rest, more so near what holds it.
                    const rest = points[i - 1], k = stiff * 0.2 * rate / i;
                    points[i] = next.map((v, e) => v + (rest[e] + dir[e] * lengths[i - 1] - v) * k);
                }
                for (let k = 0; k < 4; k++) for (let i = 1; i < points.length; i++) {
                    const a = points[i - 1], b = points[i], d = b.map((v, e) => v - a[e]), len = Math.hypot(...d) || 1e-6, off = (len - lengths[i - 1]) / len;
                    const share = i === 1 ? 1 : 0.5;
                    points[i] = b.map((v, e) => v - d[e] * off * share);
                    if (i > 1) points[i - 1] = a.map((v, e) => v + d[e] * off * 0.5);
                    if (keepOut) keepOut(points[i]);
                }
            }
            return points;
        },
    };
}
