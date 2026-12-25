// lib/robot/topp.js — the quickest way to run along a given path from rest to
// rest, with limits on each joint's speed, acceleration and torque.
//
//   const r = topp(path, { speed, acceleration });      r.duration;  r.held;
//
// Along the path only one number is free, how fast one runs: x is the square of the speed
// along it, u the acceleration along it. Every limit is a straight line in x and u at each
// place. Going back from the end, the speeds from which it can still stop in time are found place
// by place; then going forward, the most acceleration that stays among them is taken
// (reachability analysis, after Pham and Pham). It fails only where no way of running exists.

import { inverseDynamics } from './dynamics.js';
import { fail, only } from './common.js';

/** Limits a u + b x <= c at one place, and x between 0 and `top`. */
class Place {
    constructor() { this.a = []; this.b = []; this.c = []; this.why = []; this.top = Infinity; this.low = 0; this.topWhy = null; }
    put(a, b, c, why) {
        if (Math.abs(a) < 1e-12) { if (b > 1e-12) { if (c / b < this.top) { this.top = c / b; this.topWhy = why; } } else if (b < -1e-12) this.low = Math.max(this.low, c / b); else if (c < 0) this.top = -1; return; }
        this.a.push(a); this.b.push(b); this.c.push(c); this.why.push(why);
    }
    cap(x, why) { if (x < this.top) { this.top = x; this.topWhy = why; } }
    /** Between which u may lie at x, by the first `count` limits: [low, high, which low, which high]. */
    range(x) {
        let lo = -Infinity, hi = Infinity, l = -1, h = -1;
        for (let k = 0; k < this.a.length; k++) { const v = (this.c[k] - this.b[k] * x) / this.a[k]; if (this.a[k] > 0) { if (v < hi) { hi = v; h = k; } } else if (v > lo) { lo = v; l = k; } }
        return [lo, hi, l, h];
    }
    /** The greatest x (or the least) for which some u is left; NaN where there is none. The room left is concave in x, so Newton's steps close in from outside. */
    end(greatest) {
        let x = greatest ? this.top : this.low;
        if (!(this.top >= this.low)) return NaN;
        for (let k = 0; k < 100; k++) {
            const [lo, hi, l, h] = this.range(x), room = hi - lo;
            if (room >= -1e-10 * (1 + Math.abs(hi) + Math.abs(lo))) return x;
            const slope = -this.b[h] / this.a[h] + this.b[l] / this.a[l];
            if (greatest ? slope >= 0 : slope <= 0) return NaN;
            x -= room / slope;
            if (greatest ? x < this.low : x > this.top) return NaN;
        }
        return x;
    }
}

/**
 * Options: speed and acceleration (a number for each of the path's), torque (likewise) with `arm`, whose weight and inertia it
 * then moves, caps(place) (the most speed along the path at { s, q, d1 }, for limits of one's own), names, steps (300).
 * Gives { s, t, rate, push, duration, held }: at each of `steps` + 1 places the time, the speed and acceleration along the
 * path until the next; `held` says which limits hold it back and for what share of the time, the most first.
 */
export function topp(path, options) {
    only('topp', options, ['speed', 'acceleration', 'torque', 'arm', 'caps', 'names', 'steps']);
    const { speed, acceleration, torque = null, arm = null, caps = null, steps: N = 300 } = options, n = path.n, D = path.length / N, names = options.names || Array.from({ length: n }, (_, i) => `joint ${i + 1}`);
    if (torque && !arm) fail('input', 'topp: limits of torque need the arm');
    const top = Array.from({ length: N + 1 }, () => Infinity).map(() => new Place()), quiet = { gravity: [0, 0, 0], friction: false };
    top.forEach((P, i) => {
        const p = path.at(i * D);
        // At the very places where pieces meet, both sides' bends agree, so one is enough.
        for (let k = 0; k < n; k++) {
            if (Math.abs(p.d1[k]) > 1e-12) P.cap((speed[k] / p.d1[k]) ** 2, `${names[k]}'s speed`);
            if (acceleration[k] < Infinity) for (const s of [1, -1]) P.put(s * p.d1[k], s * p.d2[k], acceleration[k], `${names[k]}'s acceleration`);
        }
        if (caps) P.cap(caps({ s: i * D, ...p }) ** 2, 'the tool\'s speed');
        if (torque) {
            const m = inverseDynamics(arm, p.q, null, p.d1, quiet), c = inverseDynamics(arm, p.q, p.d1, p.d2, quiet), g = inverseDynamics(arm, p.q);
            for (let k = 0; k < n; k++) {
                const j = arm.joints[k], left = torque[k] - j.coulomb - j.viscous * speed[k];
                if (!(torque[k] < Infinity)) continue;
                if (left < Math.abs(g[k])) fail('infeasible', `${names[k]} cannot hold the arm up ${(100 * i) / N} % of the way along: it takes ${Math.abs(g[k]).toFixed(1)} Nm beside its friction, and ${Math.max(0, left).toFixed(1)} are left`, { component: names[k], s: i * D });
                for (const s of [1, -1]) P.put(s * m[k], s * c[k], left - s * g[k], `${names[k]}'s torque`);
            }
        }
    });
    // Back from rest at the end: between which x it must be at each place.
    const lo = new Float64Array(N + 1), hi = new Float64Array(N + 1), brakes = new Array(N + 1).fill(null);
    for (let i = N - 1; i >= 0; i--) {
        const P = top[i], a = P.a.length;
        P.put(2 * D, 1, hi[i + 1], brakes[i + 1]); P.put(-2 * D, -1, -lo[i + 1], null);
        hi[i] = P.end(true); lo[i] = P.end(false);
        // What keeps it from being faster here: its own ceiling, or the limit that it brakes by.
        if (hi[i] >= P.top * (1 - 1e-9)) brakes[i] = P.topWhy; else { const l = P.range(hi[i])[2]; brakes[i] = (l >= 0 && P.why[l]) || brakes[i + 1]; }
        if (!(hi[i] >= lo[i])) fail('infeasible', `there is no way to run along the path past ${((100 * i) / N).toFixed(0)} % of it within the limits`, { s: i * D, limits: a });
    }
    if (lo[0] > 1e-9) fail('infeasible', 'the path cannot be begun from rest within the limits', { s: 0 });
    const x = new Float64Array(N + 1), u = new Float64Array(N + 1), s = Float64Array.from({ length: N + 1 }, (_, i) => i * D), t = new Float64Array(N + 1), held = new Map();
    for (let i = 0; i < N; i++) {
        const P = top[i], [a, b, , h] = P.range(x[i]);
        let push = Math.max(a, b);
        if (push > 1e12) push = 1e12;
        const next = Math.max(0, Math.min(hi[i + 1], x[i] + 2 * D * push));
        x[i + 1] = next; u[i] = (next - x[i]) / (2 * D);
        const sum = Math.sqrt(x[i]) + Math.sqrt(next);
        if (!(sum > 0)) fail('infeasible', `the path comes to a stop ${((100 * i) / N).toFixed(0)} % along and cannot go on`, { s: i * D });
        t[i + 1] = t[i] + (2 * D) / sum;
        // Where the next place's own ceiling is what stops it, that is the reason.
        const why = next >= hi[i + 1] * (1 - 1e-9) && next >= top[i + 1].top * (1 - 1e-6) ? top[i + 1].topWhy : h >= 0 ? P.why[h] : null;
        if (why) held.set(why, (held.get(why) || 0) + t[i + 1] - t[i]);
    }
    return { s, t, rate: x.map(Math.sqrt), push: u, duration: t[N], held: [...held].map(([why, time]) => ({ why, share: time / t[N] })).sort((a, b) => b.share - a.share) };
}
