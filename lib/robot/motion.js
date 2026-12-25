// lib/robot/motion.js — motions of an arm within its joints' speed,
// acceleration, jerk and, if asked, torque.
//
//   const m = moveJoints(arm, q0, q1);                   // the quickest straight way of the joints
//   moveThrough(arm, [q0, q1, q2, q3]);                  // smoothly through them, without stopping
//   moveStraight(arm, q0, down([0.5, 0.2, 0.1]));        // the tool in a straight line
//   m.at(0.3);  m.duration;  m.text;  m.figure();        // { q, v, a, j, s }
//
// The path is timed by topp.js, whose acceleration jumps. Its progress along the path is then
// averaged over a short window, which keeps to the path exactly and bounds the jerk; the window is
// the one that ends soonest. For one joint, or joints in a straight line, that is the known
// time-optimal motion of seven phases; along bent paths it is within the limits and near the best.

import { panel, stack } from '/lib/signal/plots.js';
import { approach } from './ik.js';
import { drives, inverseDynamics } from './dynamics.js';
import { between, blend, fail, len, only, plural, poseOf, say, sayTime } from './common.js';
import { Path } from './path.js';
import { topp } from './topp.js';

const OPTIONS = ['speed', 'acceleration', 'jerk', 'torque', 'steps', 'toolSpeed', 'share'];

export class Motion {
    /** `timing(t)` gives [s, s', s'', s'''] along the path. */
    constructor(path, duration, timing, more = {}) { Object.assign(this, { path, duration, timing, held: [], names: null, text: `It takes ${sayTime(duration)}.` }, more); }
    /** Joints, speeds, accelerations and jerks at a time; before the start and after the end it rests. */
    at(t) {
        const [s, r, u, j] = this.timing(Math.max(0, Math.min(this.duration, t))), p = this.path.at(s), on = t >= 0 && t <= this.duration;
        if (!on) { const zero = p.q.map(() => 0); return { q: p.q, v: zero, a: [...zero], j: [...zero], s }; }
        return { q: p.q, v: p.d1.map((d) => d * r), a: p.d1.map((d, k) => d * u + p.d2[k] * r * r), j: p.d1.map((d, k) => d * j + 3 * p.d2[k] * r * u + p.d3[k] * r ** 3), s };
    }
    get start() { return this.at(0).q; }
    get end() { return this.at(this.duration).q; }
    /** Every `dt` seconds: [{ t, q, v, a, j }], the end among them. */
    sample(dt) { const n = Math.max(1, Math.ceil(this.duration / dt - 1e-9)); return Array.from({ length: n + 1 }, (_, k) => { const t = Math.min(this.duration, k * dt); return { t, ...this.at(t) }; }); }
    figure(options = {}) {
        const rows = this.sample(this.duration / 400), t = Float64Array.from(rows, (r) => r.t), names = this.names || rows[0].q.map((_, i) => `joint ${i + 1}`), all = (k) => names.map((name, i) => ({ name, x: t, y: Float64Array.from(rows, (r) => r[k][i]) }));
        return stack([['q', 'Place (rad, m)'], ['v', 'Speed (a second)'], ['a', 'Acceleration'], ['j', 'Jerk']].map(([k, y]) => panel(all(k), { x: 'Time (s)', y })), { height: 780, ...options });
    }
}

/** Motions one after another, each from where the last ended, with `rests` seconds between them (a number, or one for each gap). */
export function inTurn(motions, rests = 0) {
    const starts = [];
    let t = 0;
    motions.forEach((m, i) => {
        if (i) { const a = motions[i - 1].end, off = m.start.reduce((s, v, k) => Math.max(s, Math.abs(v - a[k])), 0); if (off > 1e-6) fail('input', `inTurn: motion ${i + 1} does not begin where the one before it ends (${say(off)} off)`); t += Array.isArray(rests) ? rests[i - 1] : rests; }
        starts.push(t); t += m.duration;
    });
    const which = (s) => { let k = 0; while (k + 1 < starts.length && starts[k + 1] <= s) k++; return k; };
    return { motions, starts, duration: t, which, at: (s) => { const k = which(s); return motions[k].at(s - starts[k]); }, get start() { return motions[0].start; }, get end() { return motions[motions.length - 1].end; }, text: `${plural(motions.length, 'motion')} in ${sayTime(t)}.` };
}

const listOf = (arm, given, key, share) => arm.joints.map((j, i) => { const v = given === undefined ? j[key] : typeof given === 'number' ? given : given[i]; if (!(v > 0)) fail('input', `${j.name}: ${key} is above zero, not ${v}`); return v * share; });
/** The path timed: the options `speed`, `acceleration`, `jerk` (numbers, or one for each joint; else the joints' own), `share` of all three, `torque` (true, or numbers), `toolSpeed` (m/s). */
export function timed(arm, path, options = {}) {
    only('timed', options, OPTIONS);
    const { share = 1, steps = 300, toolSpeed = Infinity } = options, V = listOf(arm, options.speed, 'speed', share), A = listOf(arm, options.acceleration, 'acceleration', share), J = listOf(arm, options.jerk, 'jerk', share), names = arm.joints.map((j) => j.name);
    const torque = options.torque ? (options.torque === true ? arm.joints.map((j) => j.torque) : options.torque) : null, way = (p) => { const K = arm.jacobian(p.q); return Math.hypot(...[0, 1, 2].map((r) => p.d1.reduce((s, d, k) => s + d * K[r][k], 0))); };
    const caps = toolSpeed < Infinity ? (p) => toolSpeed / Math.max(1e-12, way(p)) : null, r = topp(path, { speed: V, acceleration: A, torque, arm, caps, names, steps }), T = r.duration, N = steps;

    // The sum of s over time, piece by piece a cubic.
    const sum = new Float64Array(N + 1);
    for (let k = 0; k < N; k++) { const h = r.t[k + 1] - r.t[k]; sum[k + 1] = sum[k] + h * (r.s[k] + h * (r.rate[k] / 2 + (h * r.push[k]) / 6)); }
    const raw = (t) => {
        if (t <= 0) return [0, 0, 0, 0];
        if (t >= T) return [sum[N] + (t - T) * path.length, path.length, 0, 0];
        let a = 0, b = N - 1;
        while (a < b) { const m = (a + b + 1) >> 1; if (r.t[m] <= t) a = m; else b = m - 1; }
        const h = t - r.t[a];
        return [sum[a] + h * (r.s[a] + h * (r.rate[a] / 2 + (h * r.push[a]) / 6)), r.s[a] + h * (r.rate[a] + (h * r.push[a]) / 2), r.rate[a] + h * r.push[a], r.push[a]];
    };
    const averaged = (W, k) => (t) => { const p = raw(t / k), q = raw(t / k - W); return [Math.max(0, Math.min(path.length, (p[0] - q[0]) / W)), (p[1] - q[1]) / (W * k), (p[2] - q[2]) / (W * k * k), (p[3] - q[3]) / (W * k ** 3)]; };
    // By how much each window has to be stretched to keep to every limit.
    const stretch = (W, times = Array.from({ length: 301 }, (_, i) => ((T + W) * i) / 300)) => {
        const f = averaged(W, 1);
        let k = 0;
        for (const t of times) {
            const [s, v, u, w] = f(t), p = path.at(s);
            for (let j = 0; j < path.n; j++) {
                k = Math.max(k, Math.abs(p.d1[j] * v) / V[j], Math.sqrt(Math.abs(p.d1[j] * u + p.d2[j] * v * v) / A[j]));
                const c = Math.abs(p.d1[j] * w + 3 * p.d2[j] * v * u + p.d3[j] * v * v * v) / J[j];
                if (c > k * k * k) k = Math.max(k, Math.cbrt(c));
            }
            if (caps) k = Math.max(k, (v * way(p)) / toolSpeed);
        }
        return torque ? Math.max(1, k) : k;
    };
    const whole = (e) => { const W = Math.exp(e); return stretch(W) * (T + W); };
    let best = Math.log(T / 300), least = Infinity;
    const wide = Math.log(300) / 24;
    for (let i = 0; i <= 24; i++) { const e = Math.log(T / 300) + i * wide, v = whole(e); if (v < least) { least = v; best = e; } }
    let a = best - wide, b = best + wide;
    for (let i = 0; i < 22; i++) { const c = b - 0.618034 * (b - a), d = a + 0.618034 * (b - a); if (whole(c) < whole(d)) b = d; else a = c; }
    if (whole((a + b) / 2) < least) best = (a + b) / 2;
    const W = Math.exp(best);
    // The jerk is greatest where something jumps: where the acceleration does, there and a window later, and where the
    // path goes from one piece to the next. Both sides of each such moment are looked at, and the middles between them.
    const f = averaged(W, 1), hair = 1e-9 * (T + W), jumps = [0, T + W];
    for (const t of r.t) jumps.push(t, t + W);
    for (const s of path.knots) { let lo = 0, hi = T + W; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (f(m)[0] < s) lo = m; else hi = m; } jumps.push(hi); }
    jumps.sort((p, q) => p - q);
    let k = stretch(W, jumps.flatMap((t, i) => [t - hair, t + hair, i ? (t + jumps[i - 1]) / 2 : 0]).filter((t) => t >= 0 && t <= T + W)) * 1.0005;
    // Torque does not shrink evenly with time, the weight stays: it is tried.
    if (torque) for (let tries = 0; tries < 200; tries++) {
        const m = new Motion(path, k * (T + W), averaged(W, k));
        let over = 0;
        for (let i = 0; i <= 200; i++) { const p = m.at((m.duration * i) / 200); inverseDynamics(arm, p.q, p.v, p.a).forEach((v, j) => { over = Math.max(over, Math.abs(v) / torque[j]); }); }
        if (over <= 1) break;
        k *= 1.01;
    }
    const duration = k * (T + W), why = r.held[0];
    return new Motion(path, duration, averaged(W, k), { names, held: r.held, fastest: T, text: `It takes ${sayTime(duration)}${duration > 1.01 * T ? ` (${sayTime(T)} if the acceleration could jump)` : ''}.${why ? ` What holds it back most is ${why.why}, ${Math.round(100 * why.share)} % of the time.` : ''}` });
}
/** A motion as fast as the drives bear it, down to a quarter of the joints' limits: { motion, drives }; `motion` is null where they do not bear even that. */
export function borne(arm, motion, toolSpeed) {
    let d = null;
    for (const share of [1, 0.7, 0.5, 0.35, 0.25]) {
        const o = { share, ...(toolSpeed ? { toolSpeed: toolSpeed * share } : {}) }, m = share === 1 ? motion : motion.motions ? inTurn(motion.motions.map((p) => timed(arm, p.path, o))) : timed(arm, motion.path, o);
        d = drives(arm, m, { steps: 200 });
        if (d.ok) return { motion: m, drives: d };
    }
    return { motion: null, drives: d };
}
const weights = (arm) => arm.joints.map((j) => 1 / j.speed);

/** All joints straight from one stand to another, starting and stopping together. */
export function moveJoints(arm, from, to, options = {}) { return timed(arm, Path.through([arm.take(from), arm.take(to)], weights(arm)), options); }
/** Smoothly through sets of joints; with `corner`, along straight lines that are rounded within that part of a second's way of the corners. */
export function moveThrough(arm, points, { corner = 0, ...options } = {}) {
    if (!(points.length >= 2)) fail('input', 'moveThrough: two sets of joints at least');
    points.forEach((q) => arm.take(q));
    const path = corner ? Path.rounded(points, corner, weights(arm)) : Path.through(points, weights(arm)), out = [];
    // A spline may swing past its points, and past a limit.
    for (const q of path.points(200)) arm.joints.forEach((j, i) => { if (q[i] < j.low - 1e-6 || q[i] > j.high + 1e-6) out.push(j.name); });
    if (out.length) fail('infeasible', `between the points ${out[0]} swings past its limit; give a point more there, or a corner`, { component: out[0] });
    return timed(arm, path, options);
}
/** The tool in a straight line, turning evenly, from the joints `from` to a pose (or from pose to pose with `near`). */
export function moveStraight(arm, from, to, { points = 0, ...options } = {}) {
    const A = arm.fk(from), B = poseOf(to, 'the end', A), [d, r] = between(A, B), n = points || Math.max(12, Math.ceil(len(d) / 0.02), Math.ceil(len(r) / 0.05)), list = [Array.from(from)];
    if (len(d) < 1e-9 && len(r) < 1e-9) fail('input', 'moveStraight: the tool is there already');
    for (let k = 1; k <= n; k++) {
        const got = approach(arm, blend(A, B, k / n), list[k - 1], { tol: 1e-9 }), jump = got.q.reduce((s, v, i) => Math.max(s, Math.abs(v - list[k - 1][i])), 0);
        if (got.off > 1e-6 || len(got.error.slice(3)) > 1e-6) { const l = arm.toLimit(got.q); fail('infeasible', `the tool cannot go straight there: ${Math.round((100 * k) / n)} % along ${l.left < 1e-6 ? `${l.joint} is at its limit` : 'it is out of reach'}`, { at: k / n, component: l.joint }); }
        if (jump > 0.8) fail('infeasible', `the tool cannot go straight there without the joints turning over ${Math.round((100 * k) / n)} % along: ${arm.singular(list[k - 1]).text}`, { at: k / n });
        list.push(got.q);
    }
    return timed(arm, Path.through(list, weights(arm)), options);
}
