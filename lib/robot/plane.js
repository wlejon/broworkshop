// lib/robot/plane.js — places on a floor as [x, y, heading], and what the
// turning of two wheels says of them.
//
//   then([1, 0, 0], [0.5, 0, 0.2]);                  // a step, seen from where one stands
//   const o = new Odometry({ wheel: 0.05, track: 0.3 });
//   o.turned(dLeft, dRight);   o.at;   o.spread;     // radians of each wheel; the place, and how unsure it is

import { mul, transpose, zeros } from '/lib/model/num/dense.js';
import { fail, only, wrap } from './common.js';

/** The place that step b leads to from place a. */
export const then = (a, b) => { const c = Math.cos(a[2]), s = Math.sin(a[2]); return [a[0] + c * b[0] - s * b[1], a[1] + s * b[0] + c * b[1], wrap(a[2] + b[2])]; };
/** The step from a to b, as seen from a. */
export const undo = (a, b) => { const c = Math.cos(a[2]), s = Math.sin(a[2]), x = b[0] - a[0], y = b[1] - a[1]; return [c * x + s * y, -s * x + c * y, wrap(b[2] - a[2])]; };
/** The step of going `far` along an arc while turning by `angle`. */
export const arc = (far, angle) => { if (Math.abs(angle) < 1e-6) return [far * (1 - angle * angle / 6), (far * angle) / 2, angle]; const r = far / angle; return [r * Math.sin(angle), r * (1 - Math.cos(angle)), angle]; };
/** A symmetric 3 by 3 after a step: F P F' + G Q G', with the slopes of `then` by the place and by the step. */
export function carried(P, at, step, Q) {
    const c = Math.cos(at[2]), s = Math.sin(at[2]), F = [Float64Array.of(1, 0, -s * step[0] - c * step[1]), Float64Array.of(0, 1, c * step[0] - s * step[1]), Float64Array.of(0, 0, 1)], G = [Float64Array.of(c, -s, 0), Float64Array.of(s, c, 0), Float64Array.of(0, 0, 1)];
    const A = mul(mul(F, P), transpose(F)), B = mul(mul(G, Q), transpose(G));
    return A.map((r, i) => r.map((v, j) => v + B[i][j]));
}

/** Where a cart with two driven wheels is by their turning alone, and how unsure that gets. */
export class Odometry {
    /** `wheel` (radius) and `track` (between the wheels) in metres; `slip` is the standard deviation of each wheel's way over a metre of it. */
    constructor(options) {
        only('Odometry', options, ['wheel', 'track', 'slip', 'at']);
        const { wheel, track, slip = 0.02, at = [0, 0, 0] } = options;
        if (!(wheel > 0 && track > 0)) fail('input', 'Odometry: wheel and track are metres, above zero');
        Object.assign(this, { wheel, track, slip, at: Array.from(at), spread: zeros(3) });
    }
    /** The step that turning the wheels by these angles makes, and its covariance. */
    step(left, right) {
        const l = left * this.wheel, r = right * this.wheel, far = (l + r) / 2, angle = (r - l) / this.track, d = arc(far, angle), k = this.slip * this.slip, vl = k * Math.abs(l), vr = k * Math.abs(r), Q = zeros(3);
        // How the step's place and heading go with the way and the turn.
        const c = Math.cos(angle / 2), s = Math.sin(angle / 2), J = [[c, -far * s / 2], [s, far * c / 2], [0, 1]], way = (vl + vr) / 4, turn = (vl + vr) / this.track ** 2, both = (vr - vl) / (2 * this.track);
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) Q[i][j] = J[i][0] * J[j][0] * way + J[i][1] * J[j][1] * turn + (J[i][0] * J[j][1] + J[i][1] * J[j][0]) * both;
        return { step: d, spread: Q };
    }
    turned(left, right) { const { step, spread } = this.step(left, right); this.spread = carried(this.spread, this.at, step, spread); this.at = then(this.at, step); return this.at; }
    /** What the wheels are to turn at (rad/s) for a speed (m/s) and a turning (rad/s): [left, right]. */
    wheels(speed, turning) { return [(speed - (turning * this.track) / 2) / this.wheel, (speed + (turning * this.track) / 2) / this.wheel]; }
}
