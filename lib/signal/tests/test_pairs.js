// Two signals compared, and machines that change their speed, against what was put in.
//
// Run: bash scripts/validate.sh --tests lib/signal
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { Random } from '/lib/frame/random.js';
import { between, followed, orders, pulses, resample, turnsOf } from '/lib/signal/index.js';
import { runup } from '/lib/signal/examples/runup.js';

const r = new Random(31), noise = (n, sd = 1) => Float64Array.from({ length: n }, () => sd * r.normal()), rate = 8000, n = 24000;
/** Noise, and the same `late` samples later, tenths of one as well. */
function pair(late) { const fine = resample(noise(n + 7000), 10, 1), at = (i) => fine[60000 + Math.round(10 * i)]; return [Float64Array.from({ length: n }, (_, i) => at(i)), Float64Array.from({ length: n }, (_, i) => at(i - late))]; }

test('a delay between samples, its size and its side', () => {
    const [x, y] = pair(37.3), b = between(x, y.map((v) => 0.5 * v + 0.1 * r.normal()), { rate, names: ['left', 'right'] });
    check(b.shared && !b.turned, b.text); near(b.delay * rate, 37.3, 0.02, b.text); near(b.gain, 0.5, 0.02); check(b.error * rate < 0.02, `error ${b.error * rate}`); check(/Right comes 4\.66 ms later/.test(b.text), b.text); check(b.figure() && b.delayFigure(), 'drawn');
    near(between(y, x, { rate }).delay * rate, -37.3, 0.02);
    const far = pair(5000), c = between(far[0], far[1].map((v) => -v + r.normal()), { rate, most: 1 }); near(c.delay * rate, 5000, 0.1, c.text); check(c.turned && /upside down/.test(c.text), c.text);
});
test('microphones: the way and the side it comes from', () => {
    const late = 8, [x, y] = pair(late), way = (343 * late) / rate, b = between(x, y, { rate, names: ['left', 'right'], speed: 343, spacing: 2 * way });
    near(b.angle, 30, 0.2, b.text); check(/side of left/.test(b.text), b.text); check(/more than/.test(between(x, y, { rate, speed: 343, spacing: way / 2 }).text), 'too far');
});
test('nothing shared, and a narrow band', () => {
    const b = between(noise(n), noise(n), { rate }); check(!b.shared && /Nothing/.test(b.text), b.text); check(b.figure(), 'drawn'); throws(() => between(noise(n), new Float64Array(n), { rate }), /never changes/);
    const wave = (late) => Float64Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * 440 * (i - late)) / rate) + 0.1 * r.normal()), t = between(wave(0), wave(3), { rate }); check(t.rival !== null, `a tone says its delay but for whole periods: ${t.text}`);
});
test('turns from pulses and from a speed', () => {
    const m = runup(), p = pulses(m.tacho, { rate: m.rate }), s = turnsOf(m.speed, { rate: m.rate }), k = m.x.length >> 1;
    near(p.turns[k] - p.turns[1000], s.turns[k] - s.turns[1000], 0.03); near(p.speed[k], m.speed[k], 0.02 * m.speed[k]); eq(p.missing, 0); throws(() => pulses(new Float64Array(100), { rate }), /never changes/);
});
test('orders of a machine that speeds up, and what rings', () => {
    const m = runup(), o = orders(m.x, { rate: m.rate, turning: pulses(m.tacho, { rate: m.rate }), unit: 'g' }), line = (k) => { const l = o.lines.find((q) => Math.abs(q.order - k) < 0.04); check(l, `no order ${k} in ${o.text}`); return l; };
    near(line(1).amplitude, 0.5, 0.04); near(line(2).amplitude, 0.2, 0.03); near(line(5.4).most.f, 130, 8); near(o.rings, 130, 8, o.text); check(line(5.4).most.amplitude > 0.7, o.text); eq(o.lines.length, 3, o.text); check(o.figure() && o.map(), 'drawn');
});
test('the speed found in the vibration itself', () => {
    const m = runup(), t = followed(m.x, { rate: m.rate, from: 5, to: 60 });
    for (const s of [0.2, 0.4, 0.6, 0.8]) { const i = Math.floor(s * m.x.length); near(t.speed[i], m.speed[i], 0.02 * m.speed[i], `speed at ${s}`); }
    const o = orders(m.x, { rate: m.rate, turning: t }); check(o.lines.some((l) => Math.abs(l.order - 5.4) < 0.05) && o.lines.some((l) => Math.abs(l.order - 2) < 0.05), o.text);
    throws(() => followed(noise(n), { rate, from: 20, to: 400 }), /no line stands out/);
});

done('signal: pairs and orders');
