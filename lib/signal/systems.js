// lib/signal/systems.js — linear systems, on lib/model/control.js: what is
// added are dead time told exactly, Nyquist's count, how near a loop comes to
// going unstable, the matched way to sample, and figures of all of it.
//
//   const G = tf([2], [1, 3, 1]), L = G.times(pid(3, 1));
//   margins(L, { delay: 0.1 });         // gain, phase, delay, sensitivity, stable
//   discretize(G, 0.05, 'matched');
//   bodeFigure({ plant: G, loop: L });  nyquist(L).figure();  locusFigure(G);
//
// Frequencies here are in rad/s, as control has them.

import { rootLocus, ss, System, tf, zpk } from '/lib/model/control.js';
import { C } from '/lib/model/num/dense.js';
import { figure, dot, line } from '/lib/figure/index.js';
import { fail, say } from './common.js';
import { level, lines, panel, stack, upright } from './plots.js';

export { KalmanFilter, System, care, dare, kalman, lqr, pid, rootLocus, ss, tf, unreachable, zpk } from '/lib/model/control.js';

/** A dead time as a ratio of polynomials of order n (Pade), where one has to be; margins and nyquist take `delay` as it is. */
export function deadTime(seconds, n = 2) {
    if (seconds === 0) return tf([1]);
    const num = [], den = [];
    for (let k = n; k >= 0; k--) { let c = 1; for (let i = 0; i < k; i++) c *= (n - i) / ((2 * n - i) * (i + 1)); den.push(c * seconds ** k); num.push((k % 2 ? -c : c) * seconds ** k); }
    return tf(num, den);
}

/** Without the poles that a zero lies on (within `tol` of their size): what loops leave behind. */
export function simplest(G, tol = 1e-6) {
    const g = G.tf, z = g.zeros, p = [];
    // Conjugates go as a pair, being each as near.
    for (const a of g.poles) { const i = z.findIndex((b) => C.abs(C.sub(a, b)) <= tol * (1 + C.abs(a))); if (i >= 0) z.splice(i, 1); else p.push(a); }
    return zpk(z, p, g.num[0] / g.den[0], { dt: g.dt });
}

/**
 * Sampled every `dt`: 'zoh' (exact for an input held between samples: a plant),
 * 'tustin' (a controller or filter; `at` rad/s comes out exactly right) or
 * 'matched' (zeros and poles by e^(s dt)).
 */
export function discretize(G, dt, method = 'zoh', { at = 0 } = {}) {
    if (!(dt > 0)) fail('input', `discretize: a step of ${dt}`);
    if (method === 'zoh') return G.c2d(dt, 'zoh');
    if (method === 'tustin') {
        if (at * dt >= Math.PI) fail('input', `discretize: ${say(at)} rad/s is above half the sampling rate`);
        const r = G.c2d(at ? (2 * Math.tan((at * dt) / 2)) / at : dt, 'tustin');
        return ss(r.A, r.B, r.C, r.D, { dt });
    }
    if (method !== 'matched') fail('input', `discretize: no method "${method}"; there are zoh, tustin, matched`);
    if (G.dt) fail('input', 'discretize: it is sampled already');
    const g = G.tf, map = (s) => C.exp([s[0] * dt, s[1] * dt]), z = g.zeros, p = g.poles, more = Math.max(0, p.length - z.length - 1), Z = [...z.map(map), ...new Array(more).fill([-1, 0])], P = p.map(map);
    // The gain is made equal at rest, or close by where rest has none.
    const sizes = [...z, ...p].map(C.abs).filter((v) => v > 1e-9), rest = g.at([0, 0])[0], s = Number.isFinite(rest) && Math.abs(rest) > 1e-12 ? 0 : 1e-4 * Math.min(1 / dt, ...sizes), d = zpk(Z, P, 1, { dt });
    return zpk(Z, P, g.at([s, 0])[0] / d.at([Math.exp(s * dt), 0])[0], { dt });
}

/** L at w rad/s with its dead time. */
export const withDelay = (L, w, delay) => { const g = L.freq(w); return delay ? C.mul(g, [Math.cos(w * delay), -Math.sin(w * delay)]) : g; };
/** Frequencies that show all of a system: from well under its slowest root to well over its fastest. */
export function span(L, delay = 0) {
    const g = L.tf, size = (r) => (g.dt ? Math.hypot(Math.log(C.abs(r) || 1e-9), C.arg(r)) / g.dt : C.abs(r)), all = [...g.poles, ...g.zeros].map(size).filter((v) => v > 1e-9 && Number.isFinite(v));
    if (delay) all.push(1 / delay);
    const top = g.dt ? Math.PI / g.dt : Infinity;
    return all.length ? [Math.min(...all) / 1000, Math.min(top, Math.max(...all) * 1000)] : [1e-3, Math.min(top, 1e3)];
}

/**
 * The locus of L fed back, and what it says: { w, re, im, turns (times it goes
 * round -1, counted against the clock from w = 0 to all w), openUnstable, unstable (poles of the
 * closed loop on the wrong side), stable, nearest: { distance, w } }. Works with dead time.
 */
export function nyquist(L, { delay = 0, points = 1200 } = {}) {
    const g = L.tf, edge = (p) => (g.dt ? C.abs(p) - 1 : p[0]), size = (p) => (g.dt ? C.abs(C.sub(p, [1, 0])) : C.abs(p)), eps = g.dt ? 1e-7 : 1e-9, atRest = g.poles.filter((p) => size(p) < eps).length, open = g.poles.filter((p) => size(p) >= eps && edge(p) > 0).length;
    if (g.poles.some((p) => size(p) >= eps && Math.abs(edge(p)) < 1e-10)) fail('input', 'nyquist: a pole on the edge of stability away from rest; the locus goes to infinity there');
    if (!g.dt && g.num.length > g.den.length) fail('input', 'nyquist: more zeros than poles');
    const [a, b] = span(L, delay), w = [], re = [], im = [];
    let turned = 0, last = null, near = Infinity, nearAt = 0;
    const F = (v) => withDelay(g, v, delay), arg = (p, q) => { const d = C.div([1 + q[0], q[1]], [1 + p[0], p[1]]); return Math.atan2(d[1], d[0]); };
    // Where it turns fast about -1 it is looked at more closely.
    const go = (u, p, v, q, depth) => {
        const d = arg(p, q), far = C.abs(C.sub(q, p)) > 0.25 * Math.min(C.abs([1 + p[0], p[1]]), C.abs([1 + q[0], q[1]]));
        if (depth < 14 && (Math.abs(d) > 0.4 || (far && depth < 6))) { const m = Math.sqrt(u * v), r = F(m); go(u, p, m, r, depth + 1); go(m, r, v, q, depth + 1); return; }
        turned += d; w.push(v); re.push(q[0]); im.push(q[1]);
        const s = Math.hypot(1 + q[0], q[1]);
        if (s < near) { near = s; nearAt = v; }
    };
    for (let k = 0; k < points; k++) { const v = a * (b / a) ** (k / (points - 1)), q = F(v); if (last) go(last.v, last.q, v, q, 0); else { w.push(v); re.push(q[0]); im.push(q[1]); } last = { v, q }; }
    // Half of the whole contour, whose way round a pole at rest is a quarter turn for each.
    const unstable = Math.round(open + atRest / 2 - turned / Math.PI);
    return {
        w: Float64Array.from(w), re: Float64Array.from(re), im: Float64Array.from(im), turns: turned / (2 * Math.PI), openUnstable: open, unstable, stable: unstable === 0, nearest: { distance: near, w: nearAt },
        figure(options = {}) {
            const rows = [], keep = 4;
            for (let i = 0; i < w.length; i++) if (Math.hypot(re[i], im[i]) < keep) { rows.push({ re: re[i], im: im[i], way: 'w above 0' }); }
            const back = rows.map((r) => ({ ...r, im: -r.im, way: 'w below 0' })), round = Array.from({ length: 61 }, (_, i) => ({ re: Math.cos((i * Math.PI) / 30), im: Math.sin((i * Math.PI) / 30), way: 'unit circle' }));
            return figure([...rows, ...back, ...round], { x: { value: 're', label: 'Real part' }, y: { value: 'im', label: 'Imaginary part' }, color: 'way', equal: true, title: 'Nyquist', width: 560, height: 520, marks: [line({ sort: false }), dot([{ re: -1, im: 0 }], { x: 're', y: 'im', color: 'red', r: 4 })], ...options });
        },
    };
}

/**
 * How much a loop bears: { gain, gainDb, gainAt, phase (degrees), phaseAt, delay
 * (seconds more), sensitivity (the greatest |1 / (1 + L)|: 1.4 is calm, 2 is lively), sensitivityAt,
 * bandwidth (where |L| last leaves 1), stable, text }.
 */
export function margins(L, { delay = 0 } = {}) {
    const N = nyquist(L, { delay, points: 3000 }), g = L.tf, F = (w) => withDelay(g, w, delay), M = N.w.length;
    const mid = (a, b, f) => { const up = f(a) > 0; for (let k = 0; k < 60; k++) { const m = Math.sqrt(a * b); if (f(m) > 0 === up) a = m; else b = m; } return Math.sqrt(a * b); };
    let gain = Infinity, gainAt = null, phase = Infinity, phaseAt = null, bandwidth = null, spare = Infinity;
    for (let k = 1; k < M; k++) {
        if (N.im[k] > 0 !== N.im[k - 1] > 0 && N.re[k] < 0 && N.re[k - 1] < 0) { const w = mid(N.w[k - 1], N.w[k], (v) => F(v)[1]), m = -1 / F(w)[0]; if (Math.abs(Math.log(m)) < Math.abs(Math.log(gain))) { gain = m; gainAt = w; } }
        const a = Math.hypot(N.re[k - 1], N.im[k - 1]) - 1, b = Math.hypot(N.re[k], N.im[k]) - 1;
        if (a > 0 !== b > 0) {
            const w = mid(N.w[k - 1], N.w[k], (v) => C.abs(F(v)) - 1), p0 = (C.arg(F(w)) * 180) / Math.PI + 180, p = p0 > 180 ? p0 - 360 : p0;
            if (Math.abs(p) < Math.abs(phase)) { phase = p; phaseAt = w; }
            spare = Math.min(spare, ((p0 % 360) * Math.PI) / 180 / w);
            bandwidth = w;
        }
    }
    if (g.dt) { const w = Math.PI / g.dt, m = -1 / F(w)[0]; if (Math.abs(F(w)[1]) < 1e-6 * Math.abs(F(w)[0]) && m > 0 && Math.abs(Math.log(m)) < Math.abs(Math.log(gain))) { gain = m; gainAt = w; } }
    const sensitivity = 1 / N.nearest.distance, { stable } = N;
    return {
        gain, gainDb: 20 * Math.log10(gain), gainAt, phase, phaseAt, delay: stable ? spare : 0, sensitivity, sensitivityAt: N.nearest.w, bandwidth, stable, unstable: N.unstable,
        text: stable ? `Stable. ${gain === Infinity ? 'No gain makes it swing' : `The gain may ${gain > 1 ? `rise ${say(gain)} times` : `fall to ${say(gain)} of what it is`}`}${phase === Infinity ? '' : `, ${say(phase)} degrees are to spare at ${say(phaseAt)} rad/s, or ${say(spare)} s more of dead time`}. Sensitivity rises to ${say(sensitivity)}.` : `Unstable: the closed loop has ${N.unstable} pole${N.unstable === 1 ? '' : 's'} on the wrong side.`,
    };
}

const several = (s) => (s instanceof System ? { system: s } : s);
/** Gain and phase of one system or several: `bodeFigure({ plant: G, loop: L })`; `delay` counts for all. */
export function bodeFigure(systems, { delay = 0, from, to, ...options } = {}) {
    const all = Object.entries(several(systems)).map(([name, G]) => { const b = G.bode({ from, to }); if (delay) b.phase = b.phase.map((p, k) => p - (b.w[k] * delay * 180) / Math.PI); return { name, b }; });
    return stack([
        panel(all.map(({ name, b }) => ({ name, x: b.w, y: b.db })), { x: 'Frequency (rad/s)', y: 'Gain (dB)', logX: true, title: 'Bode', marks: [level(0)] }),
        panel(all.map(({ name, b }) => ({ name, x: b.w, y: b.phase })), { x: 'Frequency (rad/s)', y: 'Phase (degrees)', logX: true, marks: [level(-180)] }),
    ], options);
}
/** Answers to a step, of one system or several. */
export function stepFigure(systems, { end, ...options } = {}) {
    const all = Object.entries(several(systems)), stop = end || Math.max(...all.map(([, G]) => G.span()));
    return lines(all.map(([name, G]) => { const r = G.step(stop); return { name, x: r.t, y: r.y }; }), { x: 'Time (s)', y: 'Answer to a step', title: 'Step' }, options);
}
/** Where the closed loop's poles go as the gain grows from nothing: crosses mark where they begin, rings the zeros. */
export function locusFigure(G, { most = null, ...options } = {}) {
    const r = rootLocus(G, most ? { most } : {}), rows = r.branches.flatMap((b, i) => b.map((p) => ({ re: p[0], im: p[1], branch: `pole ${i + 1}` }))), size = 3 * Math.max(1e-9, ...[...r.poles, ...r.zeros, ...r.crossings.map((c) => c.pole)].map(C.abs)), near = rows.filter((p) => Math.hypot(p.re, p.im) < size);
    const marks = [line({ sort: false }), dot(r.poles.map((p) => ({ re: p[0], im: p[1], kind: 'pole' })), { x: 're', y: 'im', color: 'black', r: 4 })];
    if (r.zeros.length) marks.push(dot(r.zeros.map((p) => ({ re: p[0], im: p[1], kind: 'zero' })), { x: 're', y: 'im', color: 'black', hollow: true, r: 5 }));
    if (!G.dt) marks.push(upright(0));
    return figure(near, { x: { value: 're', label: 'Real part (1/s)' }, y: { value: 'im', label: 'Imaginary part (rad/s)' }, color: 'branch', legend: false, labels: false, title: 'Root locus', ...(r.crossings.length ? { caption: r.crossings.map((c) => `${c.to} from a gain of ${say(c.gain)}, at ${say(c.frequency)} rad/s`).join('; ') } : {}), marks, ...options });
}
