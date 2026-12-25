// lib/robot/follow.js — driving along a way, and round what turns up on it.
//
//   const f = new Follower(points, { speed: 0.4, radius: 0.18 });
//   const { speed, turning, done } = f.step(at, map);      // each time the place is known anew
//   avoid(map, at, { speed: 0.3, turning: 0 }, goal, limits);
//
// Pure pursuit steers along the circle that leads to a point of the way some
// distance ahead. With a map, what it wants is held against what the cart could do next, and the nearest thing to it that
// stays clear is done instead (a dynamic window, after Fox, Burgard and Thrun).

import { clamp, only, wrap } from './common.js';
import { arc, then } from './plane.js';

/**
 * The circle to the point of the way `ahead` metres on: { curvature (1/m, to the left), target, bearing, off (metres from the way), left (metres of it to go), from (which piece it is on) }.
 * `from` is the piece to begin looking at, so that a way that crosses itself is followed in its order.
 */
export function purePursuit(points, at, ahead, from = 0) {
    let best = Infinity, piece = from, part = 0;
    // The nearest place within a few metres of where it was last.
    for (let i = from, gone = 0; i + 1 < points.length && gone < 4 * ahead + 1; i++) {
        const [a, b] = [points[i], points[i + 1]], u = [b[0] - a[0], b[1] - a[1]], l2 = u[0] * u[0] + u[1] * u[1], t = l2 > 0 ? clamp(((at[0] - a[0]) * u[0] + (at[1] - a[1]) * u[1]) / l2, 0, 1) : 0, d = Math.hypot(a[0] + t * u[0] - at[0], a[1] + t * u[1] - at[1]);
        if (d < best - 1e-9) { best = d; piece = i; part = t; }
        // Of the piece it is on, only what still lies ahead.
        gone += (i === from ? 1 - t : 1) * Math.sqrt(l2);
    }
    const last = points[points.length - 1], long = (i) => Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
    let left = (1 - part) * long(piece), togo = ahead, i = piece, t = part, target = last;
    for (let k = piece + 1; k + 1 < points.length; k++) left += long(k);
    for (; i + 1 < points.length; i++, t = 0) { const l = long(i), rest = (1 - t) * l; if (rest >= togo && l > 0) { const s = t + togo / l; target = [0, 1].map((k) => points[i][k] + s * (points[i + 1][k] - points[i][k])); break; } togo -= rest; }
    const x = target[0] - at[0], y = target[1] - at[1], c = Math.cos(at[2]), s = Math.sin(at[2]), side = -s * x + c * y, d2 = x * x + y * y;
    return { curvature: d2 > 1e-12 ? (2 * side) / d2 : 0, target, bearing: wrap(Math.atan2(y, x) - at[2]), off: best, left, from: piece };
}

const LIMITS = { speed: 0.5, turning: 1.8, acceleration: 0.8, twist: 5, radius: 0.18, margin: 0.03, horizon: 1.2 };
/**
 * What to do for the next `dt` seconds, near what is `wanted` ({ speed, turning }): of all that can be reached from `now` in that time, the one nearest to
 * it that comes no closer than radius + margin to anything while braking stays possible. { speed, turning, left (m, the clearance on the way), kept }; `kept` is false where another than the wanted one was taken.
 */
export function avoid(map, at, now, wanted, limits = {}, dt = 0.1) {
    only('avoid', limits, Object.keys(LIMITS));
    const L = { ...LIMITS, ...limits }, safe = L.radius + L.margin, here = map.offAt(at[0], at[1])[0];
    const clear = (v, w) => {
        let q = at, least = Infinity;
        const stop = v / L.acceleration, time = Math.max(0.3, Math.min(L.horizon, stop + 0.4)), n = Math.max(3, Math.ceil((time * Math.max(v, 0.15)) / 0.04)), d = arc((v * time) / n, (w * time) / n);
        for (let k = 0; k < n; k++) { q = then(q, d); least = Math.min(least, map.offAt(q[0], q[1])[0]); }
        return least;
    };
    const reach = (x, x0, a, lo, hi) => clamp(clamp(x, x0 - a * dt, x0 + a * dt), lo, hi), V = reach(wanted.speed, now.speed, L.acceleration, 0, L.speed), W = reach(wanted.turning, now.turning, L.twist, -L.turning, L.turning), first = clear(V, W);
    if (first >= safe) return { speed: V, turning: W, left: first, kept: true };
    let best = { speed: reach(0, now.speed, 4 * L.acceleration, 0, L.speed), turning: W, left: here, kept: false }, cost = Infinity;
    const v0 = Math.max(0, now.speed - 2 * L.acceleration * dt), v1 = Math.min(L.speed, now.speed + L.acceleration * dt), w0 = Math.max(-L.turning, now.turning - L.twist * dt), w1 = Math.min(L.turning, now.turning + L.twist * dt);
    for (let i = 0; i <= 5; i++) for (let j = 0; j <= 12; j++) {
        const v = v0 + ((v1 - v0) * i) / 5, w = w0 + ((w1 - w0) * j) / 12, left = clear(v, w);
        // Where it already stands too near, what leads away is allowed.
        if (left < safe && !(here < safe && left >= here - 0.004)) continue;
        const c = Math.abs(v - wanted.speed) / L.speed + (0.5 * Math.abs(w - wanted.turning)) / L.turning - 0.5 * Math.min(left - safe, 0.1);
        if (c < cost) { cost = c; best = { speed: v, turning: w, left, kept: false }; }
    }
    return best;
}

export class Follower {
    /** `points` are the way; options are avoid()'s limits, and ahead (m, looked ahead at full speed), near (m from the end at which it is there). */
    constructor(points, options = {}) {
        only('Follower', options, [...Object.keys(LIMITS), 'ahead', 'near']);
        const { ahead = 0.35, near = 0.05, ...limits } = options;
        Object.assign(this, { points, ahead, near, limits: { ...LIMITS, ...limits }, from: 0, now: { speed: 0, turning: 0 }, off: 0, stuck: 0 });
    }
    /** What to do now, from a place [x, y, heading]: { speed, turning, done, off }. With a map it keeps clear of what stands there. */
    step(at, map = null, dt = 0.1) {
        const { limits: L, points } = this, ahead = Math.max(0.12, this.ahead * Math.min(1, 0.4 + this.now.speed / L.speed)), p = purePursuit(points, at, ahead, this.from), end = points[points.length - 1], gone = Math.hypot(end[0] - at[0], end[1] - at[1]);
        this.from = p.from; this.off = p.off;
        if (gone < this.near) { this.now = { speed: 0, turning: 0 }; return { ...this.now, done: true, off: p.off }; }
        // Slower into bends, and so that it can stop at the end; on the spot where the way leads off sideways.
        const bend = Math.abs(p.curvature), top = Math.min(L.speed, Math.sqrt(2 * 0.6 * L.acceleration * Math.max(0, p.left)) + 0.03, L.turning / Math.max(1e-6, bend)), aside = Math.abs(p.bearing) > 1;
        const wanted = aside ? { speed: 0, turning: clamp(2.5 * p.bearing, -L.turning, L.turning) } : { speed: top * Math.cos(p.bearing), turning: clamp(top * p.curvature, -L.turning, L.turning) };
        const reach = (x, x0, a) => clamp(x, x0 - a * dt, x0 + a * dt), next = map ? avoid(map, at, this.now, wanted, L, dt) : { speed: reach(wanted.speed, this.now.speed, L.acceleration), turning: reach(wanted.turning, this.now.turning, L.twist) };
        this.stuck = next.speed < 0.02 && Math.abs(next.turning) < 0.1 ? this.stuck + dt : 0;
        this.now = { speed: next.speed, turning: next.turning };
        return { ...this.now, done: false, off: p.off };
    }
}
