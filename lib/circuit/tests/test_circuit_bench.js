// Circuits calculated, against what is known in closed form.
//
// Run: bash scripts/validate.sh --tests lib/circuit
import { check, done, eq, near, test } from '/lib/kit/test.js';
import { band, bench, design, distortion, edge, gainAt, slope, wave } from '/lib/circuit/index.js';
import { EXAMPLES } from '/lib/circuit/examples/circuits.js';

const TAU = 2 * Math.PI, part = (a, b, share, what) => near(a, b, Math.abs(b) * share, what);

test('a divider, and where its power goes', () => {
    const r = bench(design('supply V 10V\nR1 1k V a\nR2 3k a GND')).op();
    part(r.v('a'), 7.5, 1e-6);
    part(r.part('R1').watts, 2.5 ** 2 / 1000, 1e-6);
    part(r.feeds.V, 2.5e-3, 1e-6);
    part(Object.values(r.parts).reduce((s, p) => s + p.watts, 0), 10 * r.feeds.V, 1e-6, 'all that is given is turned to heat');
});

test('a diode by its own law', () => {
    const r = bench(design('supply V 5V\nR1 1k V a\nD1 1N4148 a GND')).op(), { is, n, rs } = { is: 4e-9, n: 1.9, rs: 0.6 }, vt = 1.380649e-23 * 300.15 / 1.602176634e-19;
    let i = 4e-3;
    for (let k = 0; k < 200; k++) i = (5 - n * vt * Math.log(i / is + 1)) / (1000 + rs);
    part(r.part('D1').amps, i, 1e-4);
    part(r.v('a'), 5 - 1000 * i, 1e-4);
});

test('LEDs have the voltage they are said to have', () => {
    for (const [color, volts] of [['red', 1.9], ['blue', 3]]) { const r = bench(design(`supply V 9V\nI1 20m V a\nD1 LED-${color} a GND`)).op(); part(r.v('a'), volts, 0.01, color); }
});

test('a low pass: its corner, its slope and its step', () => {
    const d = design('R1 1k in out\nC1 100n out GND'), rc = 1e-4, a = bench(d).ac({ input: 'in', from: 1, to: 1e6 }), b = band(a, 'out');
    eq(b.kind, 'lowpass');
    part(b.high, 1 / (TAU * rc), 2e-3, 'corner');
    near(b.gain, 1, 1e-4);
    near(gainAt(a, 'out', 1 / (TAU * rc)).phase, -45, 0.1);
    near(slope(a, 'out', 1e5, 1e6), -20, 0.05, '20 dB a decade');
    const t = bench(d, { sources: { in: { pulse: [0, 1, 1e-5, 1e-9, 1e-9, 1, 2] } } }).tran({ end: 1.5e-3, maxStep: 3e-6 });
    near(t.at(1e-5 + rc).v('out'), 1 - Math.exp(-1), 1e-3);
    part(edge(t, 'out').rise, Math.log(9) * rc, 0.01, 'rise time');
});

test('a resonant circuit', () => {
    const a = bench(design('L1 1m in x\nC1 100n x out\nR1 10 out GND')).ac({ input: 'in', from: 5e3, to: 5e4, points: 400 }), b = band(a, 'out'), f0 = 1 / (TAU * Math.sqrt(1e-10));
    eq(b.kind, 'bandpass');
    part(b.center, f0, 2e-3);
    part(b.q, Math.sqrt(1e-3 / 1e-7) / 10, 0.01, 'q');
});

test('a regulator holds its output until its input is too low', () => {
    const d = design(EXAMPLES.supply.text), r = bench(d, { loads: { '3V3': 0.2 } }).op();
    near(r.v('3V3'), 3.3, 0.03);
    part(r.part('U1').watts, (5 - 3.3) * 0.2, 0.15, 'heat');
    // Its own 20 milliohms lose 4 mV at this load, so the light has a little less than 3.3 V before its resistor.
    near(r.v('3V3'), 3.2996 - 0.02 * (0.2 + r.part('R1').amps), 2e-4, 'its resistance');
    near(r.part('R1').amps, (r.v('3V3') - r.v('led')) / 330, 1e-9);
    const s = bench(d, { loads: { '3V3': 0.2 } }).sweep({ source: 'VIN', from: 2, to: 6, step: 0.25 }), out = s.v('3V3');
    near(out[4], 3 - 1.1, 0.05, 'at 3 V it follows its input');
    near(out[out.length - 1], 3.3, 0.03, 'at 6 V it holds');
});

test('amplifiers: gain, bandwidth and rails', () => {
    const d = design('supply V 5V\nU1 MCP6001 +=in -=fb OUT=out V+=V V-=GND\nR1 9k1 out fb\nR2 1k fb GND\nC1 100n V GND'), g = 10.1;
    near(bench(d, { sources: { in: 0.2 } }).op().v('out'), 0.2 * g, 2e-3);
    near(bench(d, { sources: { in: 1 } }).op().v('out'), 4.95, 0.05, 'it stops at its supply');
    const a = bench(d, { sources: { in: 0.2 } }).ac({ input: 'in', from: 10, to: 1e7 }), b = band(a, 'out');
    part(b.gain, g, 1e-3);
    part(b.high, 1e6 / g, 0.02, 'gain times bandwidth stays');
});

test('the speech filter against its formula', () => {
    const a = bench(design(EXAMPLES.filter.text), { sources: { in: 0 } }).ac({ input: 'in', from: 1, to: 1e5 }), R = 7500, C2 = 10e-9, C3 = 4.7e-9;
    // Two poles of Sallen and Key at unity gain; the capacitor at the input and the 100 ohms at the output change little.
    const ideal = (f) => { const w = TAU * f; return 1 / Math.hypot(1 - w * w * R * R * C2 * C3, w * 2 * R * C3); };
    for (const f of [300, 1000, 3000, 6000, 20000]) part(gainAt(a, 'out', f).mag, ideal(f), 0.02, `${f} Hz`);
    const b = band(a, 'out');
    check(b.kind === 'bandpass' && b.low < 5 && b.high > 2800 && b.high < 3500, `${b.low} to ${b.high} Hz`);
});

test('a transistor as a switch, and a MOSFET', () => {
    const q = bench(design('supply V 5V\nR1 4k7 V b\nQ1 2N3904 c b GND\nR2 1k V c')).op().part('Q1');
    check(q.region === 'saturated' && q.volts < 0.2, `${q.volts} V, ${q.region}`);
    const m = bench(design('supply V 5V\nM1 BSS138 d V GND\nR1 100 V d')).op().part('M1');
    check(m.volts < 0.1 && m.amps > 0.048, `${m.volts} V, ${m.amps} A`);
});

test('a timer that swings', () => {
    const d = design('supply V 5V\nU1 NE555 GND=GND TRIG=t OUT=out RESET=V CTRL=c THRES=t DISCH=d VCC=V\nR1 10k V d\nR2 47k d t\nC1 10n t GND\nC2 10n c GND\nC3 100n V GND\nR3 10k out GND');
    const w = wave(bench(d).tran({ end: 6e-3, start: { t: 0 } }), 'out', { from: 1.5e-3 }), period = Math.LN2 * (10e3 + 2 * 47e3) * 10e-9;
    part(w.period, period, 0.02, 'period');
    part(w.duty, 57 / 104, 0.02, 'duty');
});

test('gates by their table', () => {
    for (const [name, f] of [['74HC00', (a, b) => 1 - a * b], ['74HC08', (a, b) => a * b], ['74HC32', (a, b) => a | b], ['74HC86', (a, b) => a ^ b]]) for (const a of [0, 1]) for (const b of [0, 1]) {
        const r = bench(design(`supply V 5V\nU1 ${name} 1A=a 1B=b 1Y=y VCC=V GND=GND nc=*\nR1 10k y GND`), { sources: { a: 5 * a, b: 5 * b } }).op();
        near(r.v('y') / 5, f(a, b), 0.02, `${name} ${a} ${b}`);
    }
});

test('a rectifier: ripple and what each part turns to heat', () => {
    const b = bench(design('D1 1N4007 in out\nC1 100u out GND type=CP\nR1 1k out GND'), { sources: { in: { sin: [0, 10, 50] } } }), t = b.tran({ end: 0.1 }), w = wave(t, 'out', { from: 0.06, to: 0.1 });
    // From one crest to the next the load takes less than V / (R f C).
    check(w.ripple > 0.7 * (w.max / 1000 / 50 / 1e-4) && w.ripple < w.max / 1000 / 50 / 1e-4, `ripple ${w.ripple}`);
    part(b.watts(t, { from: 0.06, to: 0.1 }).R1, w.rms ** 2 / 1000, 0.01, 'heat of the load');
});

test('a clean sine has no harmonics, and a clipped one does', () => {
    const d = design('supply V 5V\nU1 MCP6001 +=in -=out OUT=out V+=V V-=GND\nC1 100n V GND'), run = (size) => distortion(bench(d, { sources: { in: { sin: [2.5, size, 1000] } } }).tran({ end: 4e-3, rtol: 1e-5 }), 'out', { hertz: 1000, from: 2e-3 });
    const small = run(1), large = run(3.5);
    near(small.first, 1, 0.01);
    check(small.thd < 0.005 && large.thd > 0.05, `${small.thd} and ${large.thd}`);
});

test('noise of a resistor on a capacitor is kT/C, whatever the resistor', () => {
    for (const r of ['1k', '100k']) { const n = bench(design(`R1 ${r} in out\nC1 1n out GND`)).noise({ output: 'out', input: 'in', from: 0.1, to: 1e9 }); part(n.rms, Math.sqrt(1.380649e-23 * 300.15 / 1e-9), 0.01, r); }
});

test('what has no model is said', () => {
    const b = bench(design(EXAMPLES.micro.text)), r = b.op();
    check(b.notes.some((s) => /U1 \(ATmega328P\) is not calculated/.test(s)), b.notes.join('; '));
    near(r.feeds.VCC, 0.01, 1e-3, 'but takes its current');
});

done('lib/circuit bench');
