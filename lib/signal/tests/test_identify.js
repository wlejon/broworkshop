// Models from data made by a known plant, and events put where they are to be found.
//
// Run: bash scripts/validate.sh --tests lib/signal
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { Random } from '/lib/frame/random.js';
import * as S from '/lib/signal/index.js';

// y(t) = 1.5 y(t-1) - 0.7 y(t-2) + u(t-3) + 0.5 u(t-4), the plant of many a textbook, with two more samples of dead time.
const made = (n, { equation = 0, measured = 0, seed = 2 } = {}) => {
    const r = new Random(seed), u = Float64Array.from({ length: n }, () => (r.uniform() < 0.5 ? -1 : 1)), y = new Float64Array(n), at = (x, i) => (i < 0 ? 0 : x[i]);
    for (let t = 0; t < n; t++) y[t] = 1.5 * at(y, t - 1) - 0.7 * at(y, t - 2) + at(u, t - 3) + 0.5 * at(u, t - 4) + equation * r.normal();
    return { u, y: y.map((v) => v + 10 + measured * r.normal()) };
}, right = (m, eps) => { near(m.a[1], -1.5, eps); near(m.a[2], 0.7, eps); near(m.b[0], 1, 3 * eps); near(m.b[1], 0.5, 3 * eps); };

test('ARX: exact without noise, within its errors with it', () => {
    const d = made(500), m = S.arx(d.u, d.y, { na: 2, nb: 2, delay: 3 });
    right(m, 1e-9); near(m.gain, 7.5, 1e-7); check(m.check(d.u, d.y).fit > 99.99, 'it fits');
    let out = 0, all = 0;
    for (let seed = 0; seed < 20; seed++) { const e = made(1000, { equation: 0.5, seed }), q = S.arx(e.u, e.y, { na: 2, nb: 2, delay: 3 }).coefficients; [-1.5, 0.7, 1, 0.5].forEach((v, i) => { all++; if (Math.abs(q[i].value - v) > 2 * q[i].error) out++; }); }
    check(out <= 10, `${out} of ${all} lie outside two standard errors`);
});
test('output error: right where the noise is the sensor\'s', () => {
    const d = made(3000, { measured: 1 }), a = S.arx(d.u, d.y, { na: 2, nb: 2, delay: 3 }), o = S.outputError(d.u, d.y, { nf: 2, nb: 2, delay: 3 });
    right(o, 0.03); check(Math.abs(a.a[1] + 1.5) > 5 * Math.abs(o.a[1] + 1.5), `ARX ${a.a[1]}, output error ${o.a[1]}`);
    near(Math.sqrt(o.variance), 1, 0.05);
});
test('subspace: the poles and the answer, for two inputs and outputs too', () => {
    const d = made(2000, { measured: 0.1 }), m = S.subspace(d.u, d.y, { order: 4 }), p = m.system.poles.filter((q) => Math.hypot(...q) > 0.6);
    eq(p.length, 2); near(p[0][0], 0.75, 0.02); near(Math.abs(p[0][1]), Math.sqrt(0.7 - 0.5625), 0.02); check(m.check(d.u, d.y).fit > 95, m.check(d.u, d.y).text);
    const r = new Random(8), n = 1500, u = [0, 1].map(() => Float64Array.from({ length: n }, () => r.normal())), G = S.ss([[0.8, 0.1], [0, 0.5]], [[1, 0], [0.3, 1]], [[1, 0], [0, 1]], [[0, 0], [0, 0]], { dt: 1 }), y = G.respond((t) => [u[0][Math.round(t)], u[1][Math.round(t)]], { end: n - 1 }).y, two = S.subspace(u, y, { order: 2 }), q = two.system.poles.map((z) => z[0]).sort();
    near(q[0], 0.5, 1e-6); near(q[1], 0.8, 1e-6);
});
test('dead time, and the lag between two sensors', () => {
    const d = made(1500, { measured: 0.3 });
    eq(S.deadTimeOf(d.u, d.y).samples, 3);
    const r = new Random(5), x = S.design({ rate: 100, pass: 10, stop: 20 }).run(Float64Array.from({ length: 4000 }, () => r.normal())), l = S.lagBetween(x.subarray(50), x.subarray(38, 3988), { rate: 100, most: 1 });
    near(l.seconds, 0.12, 1e-3); check(l.strength > 0.95, 'alike');
});
test('identify finds it by itself, and a wrong model is found out', () => {
    const d = made(1500, { measured: 0.5 }), i = S.identify(d.u, d.y, { dt: 1 });
    eq(i.delay, 3); near(i.best.gain, 7.5, 0.3); check(i.check.fit > 80 && i.check.whole, i.text);
    const poor = S.arx(d.u, d.y, { na: 1, nb: 1, delay: 1 }).check(d.u, d.y);
    check(!poor.whole && poor.problems.length > 0, poor.text);
    throws(() => S.arx(new Float64Array(100).fill(1), d.y.subarray(0, 100)), /never changes/);
});
test('changes, outliers, a beat', () => {
    const r = new Random(6), level = [0, 3, 1], x = Float64Array.from({ length: 600 }, (_, i) => level[Math.floor(i / 200)] + 0.5 * r.normal()), c = S.changePoints(x);
    eq(c.places.length, 2); near(c.places[0], 200, 3); near(c.places[1], 400, 4);
    eq(S.changePoints(Float64Array.from({ length: 600 }, () => r.normal())).places.length, 0);
    const sd = S.changePoints(Float64Array.from({ length: 600 }, (_, i) => (i < 300 ? 0.3 : 2) * r.normal()), { kind: 'both' });
    eq(sd.places.length, 1); near(sd.places[0], 300, 12);
    const bent = S.changePoints(Float64Array.from({ length: 400 }, (_, i) => (i < 250 ? 0.1 * i : 25 - 0.05 * (i - 250)) + 0.3 * r.normal()), { kind: 'slope' });
    eq(bent.places.length, 1); near(bent.places[0], 250, 8); near(bent.segments[0].slope, 0.1, 0.01);
    const y = x.slice(); y[77] = 30; y[333] = -20;
    eq(S.outliers(y, { sure: 8 }).places.join(), '77,333');
    const times = Array.from({ length: 40 }, (_, i) => 2 + 0.8 * i + 0.01 * r.normal()).filter((_, i) => i % 9 !== 4), b = S.rhythm(times);
    near(b.period, 0.8, 1e-3); eq(b.missed, 4); eq(S.rhythm(Array.from({ length: 30 }, () => 100 * r.uniform())), null);
    const w = new S.Watch({ level: 0, sd: 1, shift: 1 });
    let at = -1;
    for (let i = 0; i < 400 && at < 0; i++) if (w.next((i < 200 ? 0 : 1.5) + r.normal())) at = i;
    check(at > 200 && at < 225, `seen at ${at}`);
});

done('signal: identification and events');
