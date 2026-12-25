// Filters against published coefficients and against what was asked of them.
//
// Run: bash scripts/validate.sh --tests lib/signal
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { Random } from '/lib/frame/random.js';
import { bessel } from '/lib/signal/iir.js';
import { equiripple } from '/lib/signal/fir.js';
import * as S from '/lib/signal/index.js';

const wave = (n, rate, f, a = 1) => Float64Array.from({ length: n }, (_, i) => a * Math.sin((2 * Math.PI * f * i) / rate)), times = (a, b) => { const c = new Array(a.length + b.length - 1).fill(0); a.forEach((v, i) => b.forEach((w, j) => { c[i + j] += v * w; })); return c; };
const whole = (f) => ({ b: f.sos.reduce((p, s) => times(p, Array.from(s.slice(0, 3))), [1]), a: f.sos.reduce((p, s) => times(p, Array.from(s.slice(3))), [1]) });

test('Butterworth as in the tables', () => {
    const two = whole(S.design({ rate: 2, pass: 0.5, order: 2, method: 'butterworth' }));
    [0.29289322, 0.58578644, 0.29289322].forEach((v, i) => near(two.b[i], v, 1e-7)); [1, 0, 0.17157288].forEach((v, i) => near(two.a[i], v, 1e-7));
    const four = whole(S.design({ rate: 2, pass: 0.2, order: 4, method: 'butterworth' }));
    near(four.b[0], 0.00482434, 1e-7); [1, -2.36951301, 2.31398841, -1.05466541, 0.18737949].forEach((v, i) => near(four.a[i], v, 1e-7));
});
test('Bessel poles, 3 dB down at 1', () => {
    const p = bessel(3).p.slice().sort((a, b) => a[0] - b[0]);
    near(p[0][0], -1.3226758, 1e-6); near(p[1][0], -1.04740916, 1e-6); near(Math.abs(p[1][1]), 0.99926444, 1e-6);
});
test('every method does what is asked, in every shape', () => {
    const shapes = [{ pass: 100, stop: 150 }, { pass: 150, stop: 100 }, { pass: [150, 250], stop: [100, 300] }, { pass: [100, 300], stop: [150, 250] }];
    for (const method of ['butterworth', 'chebyshev1', 'chebyshev2', 'elliptic', 'equiripple', 'least squares', 'kaiser']) for (const s of shapes) {
        const f = S.design({ rate: 1000, ripple: 0.5, attenuation: 50, method, ...s }), c = f.check();
        check(c.ok, `${method} ${JSON.stringify(s)}: ${c.text}`);
    }
    const order = (method) => S.design({ rate: 1000, pass: 100, stop: 150, method }).order;
    check(order('elliptic') < order('chebyshev1') && order('chebyshev1') < order('butterworth'), 'the elliptic is the least');
});
test('a steady level is left as it was, whatever the ripple', () => {
    for (const method of ['chebyshev1', 'elliptic', 'equiripple']) for (const spec of [{ pass: 40, stop: 60 }, { pass: 40, stop: 80 }, { pass: [40, 200], stop: [70, 150] }]) {
        const f = S.design({ rate: 1000, method, ...spec }), y = f.both(new Float64Array(400).fill(20));
        near(f.gain(0), 0, 1e-9, method); near(y[200], 20, 1e-6, method); check(f.check().ok, `${method}: ${f.check().text}`);
    }
    for (const order of [4, 5]) near(S.design({ rate: 1000, pass: 40, order, method: 'elliptic' }).gain(0), 0, 1e-9);
});
test('Parks and McClellan: as many equal ripples as there have to be', () => {
    const n = 31, r = equiripple(n, [{ from: 0, to: 0.1, gain: 1, weight: 1 }, { from: 0.15, to: 0.5, gain: 0, weight: 1 }]), m = (n - 1) / 2;
    let count = 0, sign = 0;
    for (let i = 0; i <= 20000; i++) {
        const f = i / 40000;
        if (f > 0.1 && f < 0.15) continue;
        let a = r.h[m];
        for (let k = 1; k <= m; k++) a += 2 * r.h[m + k] * Math.cos(2 * Math.PI * f * k);
        const e = a - (f <= 0.1 ? 1 : 0);
        check(Math.abs(e) < r.ripple * 1.01, `${e} at ${f}, where ${r.ripple} is the most`);
        if (Math.abs(e) > 0.98 * r.ripple && Math.sign(e) !== sign) { count++; sign = Math.sign(e); }
    }
    check(count >= m + 2, `${count} of ${m + 2}`);
});
test('run, both, stream', () => {
    const rate = 1000, x = wave(2000, rate, 20).map((v, i) => v + Math.sin((2 * Math.PI * 200 * i) / rate)), f = S.design({ rate, pass: 40, stop: 80 }), z = f.both(x), clean = wave(2000, rate, 20), one = f.stream(x[0]), run = f.run(x);
    for (let i = 300; i < 1700; i++) near(z[i], clean[i], 0.13, `at ${i}`);
    for (let i = 0; i < 200; i++) near(one.next(x[i]), run[i], 1e-10);
    const g = S.design({ rate, pass: 40, stop: 80, method: 'equiripple' }), d = g.delay(10);
    near(d, (g.b.length - 1) / 2 / rate, 1e-12);
    for (let i = 300; i < 1700; i++) near(g.both(x)[i], clean[i], 0.07);
});
test('a notch and a comb', () => {
    const n = S.notch(50, { rate: 1000, q: 30 }), c = S.comb(50, { rate: 1000, q: 30 });
    check(n.gain(50) < -100 && n.gain(45) > -0.5, `${n.gain(50)}, ${n.gain(45)}`); check(c.gain(150) < -100 && c.gain(75) > -0.5, `${c.gain(150)}, ${c.gain(75)}`);
});
test('smoothing and other rates', () => {
    // A parabola goes through a filter of order 2 unchanged, and so does its slope.
    const x = Float64Array.from({ length: 50 }, (_, i) => 3 + 2 * i - 0.1 * i * i), y = S.savitzkyGolay(x, { width: 7, order: 2 }), d = S.savitzkyGolay(x, { width: 7, order: 2, derivative: 1 });
    for (let i = 0; i < 50; i++) { near(y[i], x[i], 1e-9); near(d[i], 2 - 0.2 * i, 1e-9); }
    const r = new Random(4), v = Float64Array.from({ length: 200 }, () => r.normal()), m = S.runningMedian(v, 7);
    for (let i = 3; i < 197; i++) eq(m[i], Array.from(v.slice(i - 3, i + 4)).sort((a, b) => a - b)[3]);
    const to = S.resampleTo(wave(4410, 44100, 1000), 44100, 48000);
    near(to.rate, 48000, 1e-6); near(to.x.length, 4800, 1);
    for (let i = 400; i < 4400; i++) near(to.x[i], Math.sin((2 * Math.PI * 1000 * i) / 48000), 1e-3);
});
test('what cannot be is refused', () => {
    throws(() => S.design({ rate: 100, pass: 60, stop: 70 }), /rise/); throws(() => S.design({ rate: 100, pass: 10 }), /order/); throws(() => S.design({ rate: 100, pass: 10, stop: 20, method: 'magic' }), /magic/);
});

done('signal: filters');
