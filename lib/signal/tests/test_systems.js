// Loops and controllers, against closed forms and the figures of textbooks.
//
// Run: bash scripts/validate.sh --tests lib/signal
import { check, done, near, test, throws } from '/lib/kit/test.js';
import * as S from '/lib/signal/index.js';
import { linear } from '/lib/signal/examples/pendulum.js';

const third = S.tf([1], [1, 3, 3, 1]);

test('margins and the count of Nyquist', () => {
    const m = S.margins(third.times(4));
    near(m.gain, 2, 1e-6); near(m.gainAt, Math.sqrt(3), 1e-6); check(m.stable, 'stable');
    const bad = S.nyquist(third.times(10));
    near(bad.unstable, 2, 0); check(!bad.stable, 'two poles over');
    // 1 / (s - 1) needs a gain above 1.
    check(S.nyquist(S.tf([2], [1, -1])).stable && !S.nyquist(S.tf([0.5], [1, -1])).stable, 'an unstable plant held');
    check(S.nyquist(S.tf([1], [1, 1, 0])).stable, 'an integrator');
    // k e^(-s) / s is stable up to pi / 2.
    check(S.margins(S.tf([1.5], [1, 0]), { delay: 1 }).stable && !S.margins(S.tf([1.65], [1, 0]), { delay: 1 }).stable, 'dead time');
    near(S.margins(S.tf([1], [1, 0]), { delay: 1 }).gain, Math.PI / 2, 1e-5);
});
test('sampled', () => {
    const G = S.tf([1], [1, 1]), dt = 0.1, z = S.discretize(G, dt).tf, m = S.discretize(G, dt, 'matched').tf;
    near(z.num[z.num.length - 1], 1 - Math.exp(-dt), 1e-12); near(z.poles[0][0], Math.exp(-dt), 1e-12); near(m.poles[0][0], Math.exp(-dt), 1e-12); near(m.dcGain, 1, 1e-10);
    const w = 5, t = S.discretize(G, dt, 'tustin', { at: w }), a = t.freq(w), b = G.freq(w);
    near(a[0], b[0], 1e-10); near(a[1], b[1], 1e-10);
    const p = S.deadTime(0.5, 3).freq(1);
    near(p[0], Math.cos(0.5), 1e-6); near(p[1], -Math.sin(0.5), 1e-6);
});
test('PID by the rules', () => {
    const u = S.ultimate(third);
    near(u.gain, 8, 1e-5); near(u.period, (2 * Math.PI) / Math.sqrt(3), 1e-5);
    const z = S.rules({ gain: 1, tau: 10, delay: 2 })['ziegler-nichols'];
    near(z.kp, 6, 1e-12); near(z.ti, 4, 1e-12); near(z.td, 1, 1e-12);
    const s = S.rules({ ultimate: u })['ziegler-nichols swing'];
    near(s.kp, 4.8, 1e-4); near(s.ti, u.period / 2, 1e-9);
    const t = Float64Array.from({ length: 400 }, (_, i) => i * 0.1), f = S.firstOrder(t, t.map((v) => 1 + (v > 2 ? 3 * (1 - Math.exp(-(v - 2) / 5)) : 0)));
    near(f.gain, 3, 1e-3); near(f.tau, 5, 1e-2); near(f.delay, 2, 1e-2);
});
test('a PID at its limits does not wind up', () => {
    const G = S.tf([1], [10, 1]), go = (track) => S.simulate({ plant: G, controller: new S.Pid({ kp: 5, ti: 3, dt: 0.05, low: 0, high: 1.2, ...track }), reference: 1, end: 80, dt: 0.05 }).info, held = go({}), wound = go({ track: 1e12 });
    check(held.overshoot < 0.6 * wound.overshoot, `${held.overshoot} beside ${wound.overshoot}`); near(held.final, 1, 1e-3);
    const c = new S.Pid({ kp: 1, dt: 0.1, rate: 2 });
    c.step(0, 0); near(c.step(10, 0), 0.2, 1e-12);
});
test('a PID tuned to what is asked', () => {
    const best = S.tunePid(S.tf([2], [5, 6, 1]), { delay: 0.5, overshoot: 0.05, sensitivity: 1.6, low: -3, high: 3 });
    check(best.met, best.text); check(best.margins.stable && best.margins.sensitivity < 1.75, best.margins.text);
    const i = best.run.info;
    near(best.run.y[0][Math.floor(best.run.t.length / 2) - 1], 1, 0.02); check(i.limited < 0.2, 'not at its limits');
});
test('gains by poles and by weights', () => {
    const A = [[0, 1], [0, 0]], B = [0, 1], p = S.place(A, B, [-1, -1]);
    near(p.K[0][0], 1, 1e-10); near(p.K[0][1], 2, 1e-10);
    const l = S.lqr(A, B, [1, 0], 1);
    near(l.K[0][0], 1, 1e-9); near(l.K[0][1], Math.SQRT2, 1e-9);
    near(S.lqr(A, B, 1, 1).K[0][1], Math.sqrt(3), 1e-9);
    const o = S.placeObserver(A, [1, 0], [-3, -4]);
    near(o.L[0][0], 7, 1e-9); near(o.L[1][0], 12, 1e-9);
    throws(() => S.place([[1, 0], [0, 2]], [1, 0], [-1, -2]), /does not move/);
    // The pendulum on a cart of the control tutorials of Michigan.
    const G = linear(), poles = G.poles.map((q) => q[0]).sort((a, b) => a - b);
    [-5.6041, -0.1428, 0, 5.5651].forEach((v, i) => near(poles[i], v, 1e-3));
    const K = S.lqr(G.A, G.B, [1, 0, 1, 0], 1).K[0];
    [-1, -1.6567, 18.6854, 3.4594].forEach((v, i) => near(K[i], v, 2e-3));
});
test('an integral leaves no error, whatever pushes', () => {
    const c = new S.StateController({ plant: S.tf([1], [1, 0.5, 0]), dt: 0.05, Q: 1, R: 0.1, integral: 2, low: -5, high: 5 }), r = S.simulate({ plant: S.tf([1], [1, 0.5, 0]), controller: c, reference: 1, disturbance: 0.7, end: 30, dt: 0.05 });
    near(r.y[0][r.t.length - 1], 1, 1e-3);
});
test('predictive control keeps its limits and leaves no error', () => {
    const G = S.tf([1], [1, 1.2, 1]), dt = 0.1, make = (more) => new S.Predictive({ plant: G, dt, horizon: 30, moves: 6, move: 0.02, ...more }), go = (c, push = 0) => S.simulate({ plant: G, controller: c, reference: 1, disturbance: push, end: 15, dt });
    const free = go(make({ low: -100, high: 100 }), 0.3), tight = go(make({ low: 0, high: 1.3, rate: 2 }));
    near(free.y[0][free.t.length - 1], 1, 1e-3); near(tight.y[0][tight.t.length - 1], 1, 2e-3);
    tight.u[0].forEach((v, i) => { check(v <= 1.3 + 1e-9 && v >= -1e-9, `u ${v}`); if (i) check(Math.abs(v - tight.u[0][i - 1]) <= 0.2 + 1e-9, 'its rate'); });
    const under = go(make({ low: -20, high: 20, most: 1.005 }));
    check(Math.max(...under.y[0]) < 1.02, `the output reaches ${Math.max(...under.y[0])}`);
    check(make({}).poles.every((p) => Math.hypot(...p) < 1), 'its loop is stable');
});

done('signal: systems');
