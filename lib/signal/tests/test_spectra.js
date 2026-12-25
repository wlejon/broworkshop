// Transforms, spectra and what is read from them, against closed forms.
//
// Run: bash scripts/validate.sh --tests lib/signal
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { Random } from '/lib/frame/random.js';
import * as S from '/lib/signal/index.js';

const random = new Random(11), noise = (n, sd = 1) => Float64Array.from({ length: n }, () => sd * random.normal()), wave = (n, rate, f, a = 1, p = 0) => Float64Array.from({ length: n }, (_, i) => a * Math.cos((2 * Math.PI * f * i) / rate + p)), plus = (...xs) => xs[0].map((_, i) => xs.reduce((s, x) => s + x[i], 0));
const off = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };

test('the transform of any length is the sum it stands for', () => {
    for (const n of [1, 2, 3, 4, 5, 7, 8, 12, 15, 17, 30, 31, 49, 64, 97, 100, 121, 210]) {
        const re = noise(n), im = noise(n), X = S.fft(re, im), a = new Float64Array(n), b = new Float64Array(n);
        for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) { const w = (-2 * Math.PI * ((k * i) % n)) / n; a[k] += re[i] * Math.cos(w) - im[i] * Math.sin(w); b[k] += re[i] * Math.sin(w) + im[i] * Math.cos(w); }
        check(off(X.re, a) < 1e-11 * n && off(X.im, b) < 1e-11 * n, `${n}: off by ${off(X.re, a)}`);
        const back = S.ifft(X.re, X.im);
        check(off(back.re, re) < 1e-12 && off(back.im, im) < 1e-12, `${n}: and back, off by ${off(back.re, re)}`);
    }
});
test('real signals, and a plane', () => {
    for (const n of [2, 5, 16, 45, 101, 1000]) {
        const x = noise(n), X = S.rfft(x), Y = S.fft(x);
        eq(X.re.length, Math.floor(n / 2) + 1); check(off(X.re, Y.re) < 1e-11 && off(X.im, Y.im) < 1e-11, `${n}: real and complex differ`);
        check(off(S.irfft(X, n), x) < 1e-12, `${n}: and back`);
    }
    const rows = 6, cols = 10, re = Float64Array.from({ length: 60 }, (_, i) => Math.cos(2 * Math.PI * ((2 * Math.floor(i / cols)) / rows + (3 * (i % cols)) / cols))), P = S.fft2(re, null, rows, cols);
    near(P.re[2 * cols + 3], 30, 1e-10); near(P.re[4 * cols + 7], 30, 1e-10); near(P.re[0], 0, 1e-10);
    check(off(S.ifft2(P.re, P.im, rows, cols).re, re) < 1e-12, 'a plane and back');
});
test('convolution and correlation', () => {
    const a = noise(300), b = noise(41), c = S.convolve(a, b), d = new Float64Array(340);
    a.forEach((v, i) => b.forEach((w, j) => { d[i + j] += v * w; }));
    check(off(c, d) < 1e-11, 'the long way'); eq(S.convolve(a, b, 'same').length, 300); eq(S.convolve(a, b, 'valid').length, 260);
    const x = noise(2000), y = Float64Array.from(x, (_, i) => (i >= 37 ? x[i - 37] : 0)), r = S.correlate(x, y);
    eq(r.lags[r.values.indexOf(Math.max(...r.values))], 37);
});
test('Slepian tapers are orthonormal and keep to their band', () => {
    const { tapers, shares } = S.dpss(128, 4, 7);
    tapers.forEach((t, i) => tapers.forEach((u, j) => near(t.reduce((s, v, k) => s + v * u[k], 0), +(i === j), 1e-8, `${i}, ${j}`)));
    check(shares[0] > 0.9999999 && shares[6] > 0.7 && shares.every((v, i) => !i || v <= shares[i - 1] + 1e-9), `shares ${Array.from(shares)}`);
});
test('density in units: noise and a tone', () => {
    const rate = 1000, x = noise(200000, 2), s = S.spectrum(x, { rate, segment: 1000, unit: 'V' });
    eq(s.unit, 'V²/Hz'); near(s.power(100, 400) / 300, 0.008, 2e-4, 'white noise is 2 s² / rate'); near(s.power(), 4, 0.06);
    let out = 0;
    for (let k = 5; k < 495; k++) if (s.low[k] > 0.008 || s.high[k] < 0.008) out++;
    check(out > 5 && out < 50, `${out} of 490 intervals of 95% miss`);
    for (const method of ['welch', 'multitaper']) {
        const p = S.spectrum(plus(wave(8000, rate, 123.4, 3), noise(8000, 0.5)), { rate, segment: 2000, method }).peaks({ count: 1 })[0];
        near(p.f, 123.4, 0.1, method); near(p.amplitude, 3, 0.15, method);
    }
    const t = S.tone(wave(1000, rate, 50.123, 2, 0.7), { rate });
    near(t.f, 50.123, 1e-4); near(t.amplitude, 2, 1e-3); near(t.phase, 0.7, 1e-3);
});
test('coherence says what one signal owes the other', () => {
    const x = noise(100000), y = Float64Array.from(x, (v, i) => 0.5 * (i > 2 ? x[i - 3] : 0)), n = noise(100000, 0.5), c = S.cross(x, plus(y, n), { rate: 1000, segment: 500 });
    near(c.gain[100], 0.5, 0.05); near(c.coherence.reduce((s, v) => s + v, 0) / c.coherence.length, 0.5, 0.03);
    near(c.phase[50], (-360 * 3 * c.f[50]) / 1000, 6, 'three samples late');
});
test('uneven times: the period all the same', () => {
    const t = Float64Array.from({ length: 200 }, () => 100 * random.uniform()).sort(), l = S.lombScargle(t, t.map((v) => 5 + 2 * Math.sin((2 * Math.PI * v) / 7.3) + 0.3 * random.normal()), { to: 2 });
    near(l.best.period, 7.3, 0.05); near(l.best.amplitude, 2, 0.15); check(l.best.chance < 1e-10, 'sure');
    check(S.lombScargle(t, noise(200), { to: 2 }).best.chance > 1e-3, 'noise has no period');
});
test('envelope, period, wavelets', () => {
    const n = 4000, rate = 1000, x = Float64Array.from({ length: n }, (_, i) => (1 + 0.5 * Math.cos((2 * Math.PI * 2 * i) / rate)) * Math.cos((2 * Math.PI * 100 * i) / rate)), e = S.envelope(x, { rate });
    for (const i of [0, 1000, 1250, 2125]) near(e.envelope[i], 1 + 0.5 * Math.cos((2 * Math.PI * 2 * i) / rate), 1e-6);
    near(e.frequency[1500], 100, 1e-6);
    // A tone whose own frequency is missing still repeats at it.
    near(S.period(plus(wave(3000, rate, 200), wave(3000, rate, 300, 1, 1), noise(3000, 0.2)), { rate }).period, 0.01, 2e-5);
    eq(S.period(noise(3000)), null);
    const w = S.wavelets(wave(n, rate, 40, 2), { rate, from: 10, to: 160, voices: 8 }), k = w.f.findIndex((f) => Math.abs(f - 40) < 1e-6);
    near(w.amplitude[k][2000], 2, 0.01); check(w.amplitude[0][2000] < 1e-3, 'nothing at 10 Hz');
});
test('figures are drawn', () => {
    const x = noise(4096);
    for (const f of [S.spectrum(x).figure(), S.spectrogram(x).figure(), S.wavelets(x.subarray(0, 512), { from: 0.02, to: 0.3 }).figure(), S.timeFigure(x)]) check(f, 'a figure');
});
test('what makes no sense is refused', () => {
    throws(() => S.spectrum([1, 2, NaN, 4, 5, 6, 7, 8, 9]), /./); throws(() => S.spectrum(noise(100), { rate: -1 }), /rate/); throws(() => S.spectrum(noise(100), { segmnt: 3 }), /segmnt/);
});

done('signal: spectra');
