// lib/signal/loop.js — a controller run against its plant in time, sample by
// sample, as a machine would run it: held outputs, limits, dead time, noise.
//
//   const run = simulate({ plant: G, controller: new Pid({ kp: 2, ki: 1, dt: 0.01 }), reference: 1, end: 5, dt: 0.01 });
//   run.info;  run.figure();
//
// A plant is a System, or your own: { step(t, x, u, dt) } giving the next state, or
// { slope(t, x, u, dx) } filling it in, with `x0` and `output(x)`. A controller is
// anything with step(reference, measured, t) giving the plant's input. Both may be
// numbers or lists.

import { System } from '/lib/model/control.js';
import { fail, only, say, sayTime } from './common.js';
import { panel, stack } from './plots.js';

const given = (v) => (typeof v === 'function' ? v : () => v);
const list = (v) => (typeof v === 'number' ? [v] : v);

/** The plant's own stepping: { x, y(x), step(t, x, u) } with u held over dt. */
function stepper(plant, dt) {
    if (plant instanceof System) {
        if (plant.dt && Math.abs(plant.dt - dt) > 1e-9 * dt) fail('input', `simulate: the plant is sampled at ${plant.dt} s and the loop at ${dt}`);
        const S = plant.dt ? plant.ss : plant.ss.c2d(dt), { A, B, C, D } = S, n = A.length;
        return {
            x: new Float64Array(n),
            output: (x, u) => C.map((r, i) => { let s = 0; for (let j = 0; j < n; j++) s += r[j] * x[j]; for (let j = 0; j < u.length; j++) s += D[i][j] * u[j]; return s; }),
            step: (t, x, u) => { const y = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0; const a = A[i], b = B[i]; for (let j = 0; j < n; j++) s += a[j] * x[j]; for (let j = 0; j < u.length; j++) s += b[j] * u[j]; y[i] = s; } return y; },
        };
    }
    if (!plant || !plant.x0 || !(plant.step || plant.slope)) fail('input', 'simulate: the plant is a System, or { x0, slope(t, x, u, dx) or step(t, x, u, dt), output(x) }');
    const output = plant.output || ((x) => Array.from(x)), sub = plant.substeps || 4, h = dt / sub;
    return {
        x: Float64Array.from(plant.x0),
        output: (x) => list(output(x)),
        step: plant.step ? (t, x, u) => plant.step(t, x, u, dt) : (t, x, u) => {
            // Runge and Kutta's fourth order, some steps to a sample.
            const n = x.length, k = [0, 1, 2, 3].map(() => new Float64Array(n)), z = new Float64Array(n), y = Float64Array.from(x);
            for (let q = 0; q < sub; q++) {
                const s = t + q * h;
                plant.slope(s, y, u, k[0]);
                for (let i = 0; i < n; i++) z[i] = y[i] + (h / 2) * k[0][i];
                plant.slope(s + h / 2, z, u, k[1]);
                for (let i = 0; i < n; i++) z[i] = y[i] + (h / 2) * k[1][i];
                plant.slope(s + h / 2, z, u, k[2]);
                for (let i = 0; i < n; i++) z[i] = y[i] + h * k[2][i];
                plant.slope(s + h, z, u, k[3]);
                for (let i = 0; i < n; i++) y[i] += (h / 6) * (k[0][i] + 2 * k[1][i] + 2 * k[2][i] + k[3][i]);
            }
            return y;
        },
    };
}

/**
 * The loop from t = 0 to `end`, sampled every `dt`. `reference` and `disturbance`
 * (added to the plant's input) are values or functions of t; `delay` is dead time in seconds;
 * `noise(t, i)` is added to measurement i; `low` and `high` are the actuator's own limits,
 * whatever the controller thinks they are; `stop(x, t)` ends the run when true. Gives { t, y, u, r (a
 * list by time for each output, input and reference), x (the states by time), info }.
 */
export function simulate(options) {
    only('simulate', options, ['plant', 'controller', 'reference', 'disturbance', 'noise', 'end', 'dt', 'delay', 'low', 'high', 'x0', 'stop']);
    const { plant, controller, reference = 1, disturbance = 0, noise = null, end, dt, delay = 0, low = -Infinity, high = Infinity, stop = null } = options;
    if (!(dt > 0 && end > dt)) fail('input', `simulate: from 0 to ${end} by ${dt}`);
    if (!controller || typeof controller.step !== 'function') fail('input', 'simulate: the controller has a step(reference, measured, t)');
    const P = stepper(plant, dt), N = Math.floor(end / dt + 1e-9) + 1, late = Math.round(delay / dt), waiting = [], R = given(reference), W = given(disturbance), T = [], Y = [], U = [], RR = [], X = [];
    if (Math.abs(late * dt - delay) > 0.25 * dt) fail('input', `simulate: a dead time of ${sayTime(delay)} is no whole number of steps of ${sayTime(dt)}`);
    let x = options.x0 ? Float64Array.from(options.x0) : P.x, acting = null, inputs = 0;
    for (let k = 0; k < N; k++) {
        const t = k * dt, r = list(R(t)), y = P.output(x, acting || [0]), seen = noise ? y.map((v, i) => v + noise(t, i)) : y, u = list(controller.step(r.length === 1 ? r[0] : r, seen.length === 1 ? seen[0] : seen, t)), w = list(W(t));
        inputs = u.length;
        const real = Array.from(u, (v) => Math.min(high, Math.max(low, v)));
        waiting.push(real);
        const now = waiting.length > late ? waiting.shift() : new Array(inputs).fill(0);
        acting = now.map((v, i) => v + (w[i] ?? w[0]));
        T.push(t); Y.push(y); U.push(real); RR.push(r); X.push(x);
        if (!y.every(Number.isFinite) || (stop && stop(x, t))) break;
        x = P.step(t, x, acting);
    }
    const turned = (rows, n) => Array.from({ length: n }, (_, i) => Float64Array.from(rows, (q) => q[i] ?? q[0])), t = Float64Array.from(T), y = turned(Y, Y[0].length), u = turned(U, inputs), r = turned(RR, RR[0].length);
    return {
        t, y, u, r, x: X, info: stepInfo(t, y[0], r[0], u[0], { low, high }),
        /** `names`: { y: [...], u: [...] }; `yLabel`, `uLabel` for the axes. */
        figure({ names = {}, yLabel = 'Output', uLabel = 'Input', title = 'The loop', ...more } = {}) {
            return stack([
                panel([...y.map((v, i) => ({ name: (names.y && names.y[i]) || (y.length > 1 ? `output ${i + 1}` : 'output'), x: t, y: v })), ...r.slice(0, y.length).map((v, i) => ({ name: r.length > 1 ? `wanted ${i + 1}` : 'wanted', x: t, y: v }))], { x: 'Time (s)', y: yLabel, title }),
                panel(u.map((v, i) => ({ name: (names.u && names.u[i]) || (u.length > 1 ? `input ${i + 1}` : 'input'), x: t, y: v })), { x: 'Time (s)', y: uLabel, curve: 'step' }),
            ], more);
        },
    };
}

/**
 * What one asks of an answer to a step of the reference, from t = 0: { final, rise (10 to
 * 90%), settle (last outside 2% of the step), overshoot (a part of the step), error (left at the end), absolute
 * (the integral of |r - y|), limited (the share of the time at a limit) }.
 */
export function stepInfo(t, y, r, u = null, { low = -Infinity, high = Infinity } = {}) {
    const n = t.length, goal = r[n - 1], from = y[0], size = goal - from, dt = n > 1 ? t[1] - t[0] : 0, info = { final: y[n - 1], rise: null, settle: null, overshoot: 0, error: goal - y[n - 1], absolute: 0, limited: 0 };
    for (let k = 0; k < n; k++) { info.absolute += Math.abs(r[k] - y[k]) * dt; if (u && (u[k] <= low || u[k] >= high)) info.limited += 1 / n; }
    if (Math.abs(size) < 1e-12) return info;
    const part = (k) => (y[k] - from) / size, at = (p) => { for (let k = 1; k < n; k++) if (part(k) >= p) return t[k - 1] + (dt * (p - part(k - 1))) / (part(k) - part(k - 1) || 1); return null; }, a = at(0.1), b = at(0.9);
    if (a !== null && b !== null) info.rise = b - a;
    let k = n - 1, top = 0;
    while (k >= 0 && Math.abs(part(k) - 1) <= 0.02) k--;
    if (k < n - 1) info.settle = t[k + 1];
    for (let i = 0; i < n; i++) top = Math.max(top, part(i));
    info.overshoot = Math.max(0, top - 1);
    return info;
}
export const sayInfo = (i) => `${i.rise === null ? 'It does not get there' : `It rises in ${sayTime(i.rise)}`}, ${i.settle === null ? 'is not settled at the end' : `is settled after ${sayTime(i.settle)}`} and overshoots by ${say(100 * i.overshoot, 2)}%${i.limited > 0.005 ? `; the input is at its limit for ${say(100 * i.limited, 2)}% of the time` : ''}.`;
