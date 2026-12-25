// lib/signal/examples/pendulum.js — a pendulum held upright on a cart that is
// pushed: the plant as it is, not linear, a controller made from it made linear,
// and how far it may lean before the cart cannot catch it.
//
//   const p = pendulum();  p.text;  p.run.figure();

import { ss } from '/lib/model/control.js';
import { say, sayTime } from '/lib/signal/common.js';
import { simulate } from '/lib/signal/loop.js';
import { StateController } from '/lib/signal/state.js';
import { Random } from '/lib/frame/random.js';

/** The cart (kg), the pendulum (kg, kg m², m to its middle) and the cart's friction (N s/m): the figures many courses use. */
export const CART = { M: 0.5, m: 0.2, b: 0.1, I: 0.006, l: 0.3, g: 9.8 };

/** The states are the cart's place and speed, the lean from upright (rad) and its speed. The whole plant, for simulate. */
export function plant({ M, m, b, I, l, g } = CART, x0 = [0, 0, 0, 0]) {
    const J = I + m * l * l, k = m * l;
    return {
        x0, output: (x) => [x[0], x[2]],
        slope(t, x, u, dx) {
            // Both equations of motion, solved for the two accelerations.
            const c = Math.cos(x[2]), s = Math.sin(x[2]), force = u[0] - b * x[1] - k * x[3] * x[3] * s, D = (M + m) * J - (k * c) ** 2;
            dx[0] = x[1]; dx[1] = (J * force + k * k * g * s * c) / D;
            dx[2] = x[3]; dx[3] = (k * c * force + (M + m) * k * g * s) / D;
        },
    };
}
/** The same near upright, as a System. */
export function linear({ M, m, b, I, l, g } = CART) {
    const J = I + m * l * l, k = m * l, D = (M + m) * J - k * k;
    return ss([[0, 1, 0, 0], [0, (-J * b) / D, (k * k * g) / D, 0], [0, 0, 0, 1], [0, (-k * b) / D, ((M + m) * k * g) / D, 0]], [0, J / D, 0, k / D], [[1, 0, 0, 0], [0, 0, 1, 0]]);
}

/** From a lean of `lean` rad to rest upright, then the cart asked to go 0.3 m, with place and angle measured by encoders and the push no more than `most` N. */
export function pendulum({ lean = 0.1, most = 10, dt = 0.01, end = 8, seed = 3, cart = CART } = {}) {
    const make = () => new StateController({ plant: linear(cart), dt, Q: [100, 1, 100, 1], R: 1, W: [1e-7, 1e-4, 1e-7, 1e-3], V: 1e-6, low: -most, high: most }), fallen = (x) => Math.abs(x[2]) > Math.PI / 2, go = (a, stop, wanted = 0, noise = null) => simulate({ plant: plant(cart, [0, 0, a, 0]), controller: make(), reference: wanted, end: stop, dt, low: -most, high: most, noise, stop: fallen });
    const random = new Random(seed), run = go(lean, end, (t) => (t >= 3 ? 0.3 : 0), () => 5e-4 * random.normal()), held = (a) => { const r = go(a, 5), last = r.x[r.x.length - 1]; return r.t.length >= Math.floor(5 / dt) && Math.abs(last[2]) < 0.05; };
    // The greatest lean it comes back from, by halving.
    let a = 0, b = Math.PI / 2;
    for (let k = 0; k < 12; k++) { const m = (a + b) / 2; if (held(m)) a = m; else b = m; }
    const y = run.y[1], n = y.length, stands = n > end / dt && Math.abs(y[n - 1]) < 0.02;
    let quiet = n - 1;
    while (quiet > 0 && (run.t[quiet] >= 3 || Math.abs(y[quiet]) < 0.01)) quiet--;
    const controller = make(), degrees = (v) => say((v * 180) / Math.PI);
    return {
        run, controller, stands, limit: a, plant: linear(cart),
        text: `Left alone it falls: any lean doubles in ${sayTime(Math.LN2 / Math.max(...linear(cart).poles.map((p) => p[0])))}.${stands ? `Held, a lean of ${degrees(lean)} degrees is gone after ${sayTime(run.t[quiet])}, and the cart then ends ${say(run.y[0][n - 1])} m along, with 0.3 m asked` : 'With this controller it falls'}. It comes back from up to ${degrees(a)} degrees with ${say(most)} N to push with.`,
        figure: (o) => run.figure({ names: { y: ['cart (m)', 'lean (rad)'], u: ['push'] }, yLabel: 'Place and lean', uLabel: 'Push (N)', title: 'A pendulum held upright', ...o }),
    };
}
