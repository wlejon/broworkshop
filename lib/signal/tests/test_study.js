// What study() says of signals whose faults were put there, and the three examples.
//
// Run: bash scripts/validate.sh --tests lib/signal
import { check, done, eq, near, test } from '/lib/kit/test.js';
import { Random } from '/lib/frame/random.js';
import { design, study } from '/lib/signal/index.js';
import { bearing, faultRates, SKF6205 } from '/lib/signal/examples/bearing.js';
import { pendulum } from '/lib/signal/examples/pendulum.js';
import { room } from '/lib/signal/examples/room.js';

const r = new Random(21), n = 20000, rate = 1000, from = (f) => Float64Array.from({ length: n }, (_, i) => f(i / rate, i)), kinds = (s) => s.findings.map((f) => f.kind), has = (s, kind) => { const f = s.find(kind); check(f, `no ${kind} in: ${s.text}`); return f; };

test('noise is only noise', () => {
    const s = study({ x: from(() => r.normal()), rate });
    eq(kinds(s).filter((k) => k !== 'noise').join(), ''); near(has(s, 'noise').numbers.slope, 0, 0.3);
});
test('hum, drift and a resonance', () => {
    const ring = design({ rate, pass: [175, 185], order: 1, method: 'butterworth', type: 'bandpass' }).run(from(() => 3 * r.normal())), x = from((t, i) => 0.05 * t + 0.4 * Math.sin(2 * Math.PI * 50 * t) + 0.15 * Math.sin(2 * Math.PI * 150 * t) + 0.3 * r.normal() + ring[i]), s = study({ x, rate }, 'is there mains hum?', { unit: 'V' });
    const h = has(s, 'hum').numbers;
    eq(h.mains, 50); near(h.rms, Math.hypot(0.4, 0.15) / Math.SQRT2, 0.03); check(/50 Hz mains hum/.test(s.answer), s.answer);
    near(has(s, 'drift').numbers.perSecond, 0.05, 0.005); near(has(s, 'resonance').numbers.f, 180, 3);
    for (const f of s.findings) check(!f.figure || f.figure(), `${f.kind} is drawn`);
});
test('faults of the record', () => {
    const wave = (t) => 2 * Math.sin(2 * Math.PI * 3.3 * t) + 0.05 * r.normal();
    has(study({ x: from((t) => Math.min(1.5, wave(t))), rate }), 'clipping');
    has(study({ x: from((t, i) => (i > 5000 && i < 5600 ? 0.77 : wave(t))), rate }), 'stuck');
    const t = [], x = [];
    for (let i = 0; i < 4000; i++) { if (i > 1000 && i < 1400) continue; t.push(i / 100); x.push(wave(i / 100)); }
    near(has(study({ t, x }), 'gaps').numbers.lost, 4, 0.02);
    const lone = from(() => r.normal()); lone[7000] = 60;
    eq(has(study({ x: lone, rate }), 'spikes').numbers.places.join(), '7000');
    has(study({ x: from((q) => (q < 8 ? 1 : 4) + 0.5 * r.normal()), rate }), 'steps');
    eq(study({ x: new Float64Array(100).fill(3), rate }).findings[0].kind, 'stuck');
});
test('claps now and then are no strays', () => {
    const at = [0.31, 0.94, 1.38, 2.21, 2.77, 3.02, 4.4, 5.13], fast = 8000, x = Float64Array.from({ length: 6 * fast }, (_, i) => 0.003 * r.normal() + at.reduce((s, a) => { const t = i / fast - a; return s + (t >= 0 && t < 0.2 ? 0.3 * r.normal() * Math.exp(-t / 0.02) : 0); }, 0));
    check(!study({ x, rate: fast }).find('spikes'), study({ x, rate: fast }).text);
});
test('a beat in the open, and tones', () => {
    const s = study({ x: from((t) => { const p = (t + 0.3) % 0.8; return 0.1 * r.normal() + 3 * Math.exp(-(((p - 0.4) / 0.004) ** 2)); }), rate }, 'how often does it beat?');
    near(has(s, 'beat').numbers.period, 0.8, 2e-3); check(/800|0\.8/.test(s.answer), s.answer);
    near(has(study({ x: from((t) => Math.sin(2 * Math.PI * 87.3 * t) + r.normal()), rate }), 'tone').numbers.f, 87.3, 0.05);
});
test('the bearing: struck as often as its geometry says', () => {
    const f = faultRates(SKF6205, 1);
    near(f.outer, 3.5848, 2e-4); near(f.inner, 5.4152, 2e-4); near(f.cage, 0.39828, 2e-4); near(f.ball, 4.7135, 2e-3);
    for (const fault of ['outer', 'inner']) { const b = bearing({ fault }); eq(b.fault, fault, b.text); check(b.band.from < 3500 && b.band.to > 3300, b.text); }
    eq(bearing({ fault: null }).fault, null);
    const b = bearing(), s = study({ x: b.x, rate: b.rate }, 'any fault?'), k = has(s, 'knocks');
    near(k.numbers.f, faultRates(SKF6205, 29.95).outer, 2); check(!s.find('spikes'), `the knocks are no strays: ${s.text}`);
    const x = Float64Array.from(b.x); x[30000] = 60; eq(has(study({ x, rate: b.rate }), 'spikes').numbers.places.join(), '30000');
});
test('a melody over hum is no knocking, and the hum is told once', () => {
    const fast = 22050, x = new Float64Array(6 * fast);
    [196, 247, 294, 392, 330, 294, 247, 220, 196, 247, 294, 392].forEach((f, k) => { for (let i = Math.floor(k * 0.5 * fast); i < x.length; i++) { const t = i / fast - k * 0.5; for (let h = 1; h <= 8; h++) x[i] += 0.16 * Math.sin(2 * Math.PI * f * h * t) * Math.exp(-t * (1.5 + h)) / h; } });
    for (let i = 0; i < x.length; i++) x[i] += 0.05 * Math.sin(2 * Math.PI * 50 * i / fast) + 0.025 * Math.sin(2 * Math.PI * 150 * i / fast) + 0.012 * r.normal();
    const s = study({ x, rate: fast }); has(s, 'hum'); check(!s.find('knocks') && !s.find('repeats'), s.text);
});
test('the pendulum stands', () => {
    const p = pendulum();
    check(p.stands, p.text); near(p.run.y[0][p.run.t.length - 1], 0.3, 0.02); check(p.limit > 0.2 && p.limit < 1.2, p.text); check(p.figure(), 'drawn');
});
test('the room is warm in time', () => {
    const q = room(), { PI, predictive } = q.runs, wound = q.runs['PI, integral let run'];
    check(q.identified.check.fit > 85, q.identified.text); check(predictive.cold < 0.6 * PI.cold, q.text); check(PI.over <= wound.over + 0.05, q.text);
    for (const run of Object.values(q.runs)) check(run.u[0].every((v) => v >= 0 && v <= 3), 'within the heater');
    check(q.figure() && q.identified.figure(), 'drawn');
});

done('signal: study and examples');
