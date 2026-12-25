// Components at ports, and circuits.
import { check, done, eq, near, test, throws } from "/lib/kit/test.js";
import { component } from "/lib/model/acausal/component.js";
import { compile } from "/lib/model/acausal/model.js";
import * as P from "/lib/model/acausal/parts.js";
import { Circuit, circuit } from "/lib/model/circuit/circuit.js";

const rig = (parts, connect) => compile(component('Rig', { parts, connect })());

// --- components ---
test('a capacitor charges, and the energy adds up', () => {
    const m = rig({ s: P.VoltageSource({ V: 5 }), r: P.Resistor({ R: 1000 }), c: P.Capacitor({ C: 1e-6, v: 0 }), g: P.Ground() }, [['s.p', 'r.p'], ['r.n', 'c.p'], ['c.n', 's.n', 'g.p']]), run = m.simulate(1e-2, { rtol: 1e-8, atol: 1e-10 });
    near(run.at('c.v', 1e-3), 5 * (1 - Math.exp(-1)), 1e-6); near(run.at('r.i', 1e-3), 5e-3 * Math.exp(-1), 1e-8);
    const e = run.energy();
    near(e.supplied, 25e-6, 1e-8); near(e.lost, 12.5e-6, 1e-8); check(e.relative < 1e-5, `gap ${e.relative}`);
    const l = m.linearize({ inputs: ['s.V'], outputs: ['c.v'] });
    near(l.A[0][0], -1000, 1e-3); near(l.B[0][0], 1000, 1e-3);
    m.set('r.R', 2000); near(m.simulate(1e-2).at('c.v', 2e-3), 5 * (1 - Math.exp(-1)), 1e-4);
});
test('two inertias through a gear are one', () => {
    const run = rig({ t: P.Torque({ T: 1 }), a: P.Inertia({ J: 1 }), g: P.Gear({ ratio: 2 }), b: P.Inertia({ J: 4 }) }, [['t.a', 'a.a'], ['a.b', 'g.a'], ['g.b', 'b.a']]).simulate(3);
    near(run.at('a.w', 3), 1.5, 1e-6); near(run.at('b.w', 3), 0.75, 1e-6); near(run.at('g.a.tau', 1), 0.5, 1e-6);
});
test('a pendulum in x and y: index 3, held to its circle', () => {
    const m = compile(component('Pendulum', { vars: { x: 1, y: 0, vx: 0, vy: 0, T: 0 }, equations: ['der(x) = vx', 'der(y) = vy', 'der(vx) = -T*x', 'der(vy) = -T*y - 9.81', 'x^2 + y^2 = 1'] })({ x: 1, y: 0 }));
    check(m.about.index === 3, `index ${m.about.index}`);
    const period = 4 * Math.sqrt(1 / 9.81) * 1.8540746773013719, run = m.simulate(period, { rtol: 1e-8, atol: 1e-10 });
    near(run.at('x', period), 1, 1e-5); near(run.at('x', period / 4), 0, 1e-4); near(run.at('x', 0.4) ** 2 + run.at('y', 0.4) ** 2, 1, 1e-6);
});
test('a ball bounces', () => {
    const run = compile(component('Ball', { vars: { h: 0, v: 0 }, equations: ['der(h) = v', 'der(v) = -9.81'], when: [{ if: 'h < 0', set: { v: '-0.8*v' }, name: 'bounce' }] })({ h: 1, v: 0 })).simulate(0.9);
    const t = Math.sqrt(2 / 9.81), u = 0.8 * Math.sqrt(2 * 9.81), d = 0.9 - t;
    near(run.events[0].t, t, 1e-7); near(run.at('h', 0.9), u * d - 4.905 * d * d, 1e-6);
});
test('heat, liquid and a motor come to rest where they should', () => {
    near(rig({ q: P.HeatFlow({ Q: 10 }), c: P.HeatCapacity({ C: 5 }), w: P.Conductor({ G: 2 }), o: P.Temperature() }, [['q.a', 'c.a', 'w.a'], ['w.b', 'o.a']]).steady().at('c.T'), 298.15, 1e-6);
    const tank = rig({ t: P.Tank({ A: 2, h: 3 }), p: P.Pipe({ R: 1e6 }), o: P.Reservoir() }, [['t.a', 'p.a'], ['p.b', 'o.a']]).simulate(100);
    near(tank.at('t.h', 100), 3 * Math.exp((-100 * 9806.65) / 2e6), 1e-4);
    const m = rig({ s: P.VoltageSource({ V: 12 }), m: P.Motor({ R: 1, L: 1e-3, k: 0.1 }), j: P.Inertia({ J: 0.01 }), d: P.RotaryDamper({ d: 0.01 }), f: P.FixedShaft(), g: P.Ground() }, [['s.p', 'm.p'], ['s.n', 'm.n', 'g.p'], ['m.shaft', 'j.a'], ['j.b', 'd.a'], ['d.b', 'f.a']]).simulate(20);
    near(m.at('j.w', 20), 60, 1e-3); check(m.energy().relative < 1e-3, `gap ${m.energy().relative}`);
});
test('a rectifier switches', () => {
    const run = rig({ s: P.SignalVoltage(), w: P.Sine({ amplitude: 10, f: 50 }), d: P.IdealDiode(), r: P.Resistor({ R: 100 }), g: P.Ground() }, [['w.y', 's.u'], ['s.p', 'd.p'], ['d.n', 'r.p'], ['r.n', 's.n', 'g.p']]).simulate(0.02);
    near(run.at('r.v', 0.005), 10, 1e-3); near(run.at('r.v', 0.015), 0, 1e-4);
});
test('faults name the component', () => {
    throws(() => rig({ r: P.Resistor() }, []), /nothing determines r\..*r \(Resistor\)/);
    throws(() => compile(component('Lamp', { vars: { x: 0 }, discrete: { on: 0 }, equations: ['x = on'], when: [{ if: 'time > 1', set: { on: 1 } }] })()).simulate(2), /Lamp.*nothing differentiated/);
    throws(() => rig({ r: P.Resistor(), m: P.Mass() }, [['r.p', 'm.a']]), /electrical and m\.a is translational/);
    throws(() => rig({ a: P.VoltageSource({ V: 1 }), b: P.VoltageSource({ V: 2 }), g: P.Ground() }, [['a.p', 'b.p'], ['a.n', 'b.n', 'g.p']]), /cannot hold/);
    throws(() => rig({ r: P.Resistor({ ohms: 3 }) }, []), /nothing called "ohms"/);
});

// --- circuits ---
test('dc: a divider, a loaded diode, and what KCL says', () => {
    const p = circuit('divider\nV1 a 0 10\nR1 a b 1k\nR2 b 0 3k\n.end').op();
    near(p.v('b'), 7.5, 1e-9); near(p.i('V1'), -2.5e-3, 1e-12); check(p.trust.kcl < 1e-6, 'kcl');
    const d = new Circuit().V('V1', 'a', 0, 5).R('R1', 'a', 'k', 1000).D('D1', 'k', 0, { is: 1e-14 }).op(), v = d.v('k'), vt = (1.380649e-23 * 300.15) / 1.602176634e-19;
    near((5 - v) / 1000, 1e-14 * (Math.exp(v / vt) - 1), 1e-8); check(v > 0.6 && v < 0.75, `${v}`);
});
test('dc: transistors', () => {
    const m = circuit('mos\n.model n nmos(vto=1 kp=100u lambda=0)\nVd d 0 5\nVg g 0 2\nM1 d g 0 0 n w=10u l=1u').op();
    near(m.device('M1').id, 0.5e-3, 1e-9); eq(m.device('m1').region, 'saturated');
    const q = circuit('bjt\n.model q npn(is=1e-15 bf=100)\nVcc c 0 10\nIb 0 b 10u\nQ1 c b 0 q').op().device('Q1');
    near(q.ic, 1e-3, 1e-8); near(q.gm, 1e-3 / ((1.380649e-23 * 300.15) / 1.602176634e-19), 1e-5);
    const s = new Circuit().V('V1', 'd', 0, 5).V('Vg', 'g', 0, 0).M('M1', 'd', 'g', 0, 0, { vto: 1, kp: 1e-4 }, { w: 1e-5, l: 1e-6 }).dc({ source: 'Vg', from: 0, to: 3, step: 0.5 });
    near(s.i('M1')[6], 2e-3, 1e-8); near(s.i('M1')[1], 0, 1e-9);
});
test('ac: a low pass, a resonance', () => {
    const f0 = 1 / (2 * Math.PI * 1e-3), r = circuit('rc\nV1 a 0 ac 1\nR1 a b 1k\nC1 b 0 1u').ac({ f: [f0, 100 * f0] }).v('b');
    near(r.db[0], -10 * Math.log10(2), 1e-9); near(r.phase[0], -45, 1e-9); near(r.mag[1], 1 / Math.hypot(1, 100), 1e-12);
    const w0 = 1 / Math.sqrt(1e-3 * 1e-9), z = circuit('rlc\nV1 a 0 ac 1\nR1 a b 10\nL1 b c 1m\nC1 c 0 1n').ac({ f: [w0 / (2 * Math.PI)] });
    near(z.v('c').mag[0], (w0 * 1e-3) / 10, 1e-6); near(z.i('R1').mag[0], 0.1, 1e-9);
});
test('tran: a step into RC, with its energy', () => {
    const r = circuit('rc\nV1 a 0 pulse(0 5 1m 1n 1n 20m 40m)\nR1 a b 1k\nC1 b 0 1u').tran({ end: 6e-3 });
    near(r.at(2e-3).v('b'), 5 * (1 - Math.exp(-1)), 2e-3); near(r.end.v('b'), 5 * (1 - Math.exp(-5)), 2e-3); check(r.trust.energy.relative < 5e-3, `gap ${r.trust.energy.relative}`);
    near(r.at(2e-3).i('C1'), 5e-3 * Math.exp(-1), 2e-5);
});
test('tran: an LC tank keeps its swing, from its given start', () => {
    const w = 1 / Math.sqrt(1e-3 * 1e-6), T = (2 * Math.PI) / w, r = new Circuit().L('L1', 'a', 0, 1e-3).C('C1', 'a', 0, 1e-6, { ic: 1 }).R('R1', 'a', 0, 1e9).tran({ end: 5 * T, rtol: 1e-6, uic: true });
    near(r.end.v('a'), 1, 0.01); near(r.at(2.5 * T).v('a'), -1, 0.01);
});
test('tran: a line delays, and an open end doubles', () => {
    const c = (load) => circuit(`line\nV1 s 0 pulse(0 1 0 1p 1p 1 2)\nR1 s a 50\nT1 a 0 b 0 z0=50 td=1n\nR2 b 0 ${load}`).tran({ end: 4e-9 });
    const m = c('50'), o = c('1g');
    near(m.at(0.9e-9).v('b'), 0, 1e-3); near(m.at(1.5e-9).v('b'), 0.5, 1e-3); near(o.at(1.5e-9).v('b'), 1, 1e-3); near(o.at(1.5e-9).v('a'), 0.5, 1e-3); near(o.at(2.5e-9).v('a'), 1, 1e-3);
});
test('noise: a resistor, and kT/C', () => {
    const n = circuit('kt\nV1 a 0 0 ac 1\nR1 a b 1k\nC1 b 0 1p').noise({ output: 'b', input: 'V1', from: 1, to: 1e13 });
    near(n.output[0], Math.sqrt(4 * 1.380649e-23 * 300.15 * 1000), 1e-13); near(n.rms / Math.sqrt((1.380649e-23 * 300.15) / 1e-12), 1, 5e-3); near(n.input[0], n.output[0], 1e-14); eq(n.by[0].name, 'r1');
});
test('an amplifier: its gain, its bandwidth, its rails', () => {
    const c = (v) => new Circuit().V('V1', 'i', 0, { dc: v, ac: 1 }).R('R1', 'i', 'n', 1e3).R('R2', 'n', 'o', 1e4).opamp('U1', 0, 'n', 'o', { a0: 1e5, gbw: 1e6, vmax: 12, vmin: -12 });
    near(c(0.1).op().v('o'), -1, 2e-4); near(c(5).op().v('o'), -12, 0.2); near(c(0).ac({ f: [1e6 / 11] }).v('o').mag[0], 10 / Math.SQRT2, 0.01);
});
test('subcircuits, params, suffixes', () => {
    const c = circuit('nested\n.param r0=2k\n.subckt half in out params: r=1k\nRa in out {r}\nRb out 0 {r}\n.ends\nV1 a 0 8\nX1 a b half r={r0/2}\nX2 b c half r=1meg\n.op'), p = c.run()[0].result;
    near(p.v('c'), 2, 0.01); near(p.i('x1.ra'), 4e-3, 1e-5);
});
test('what a circuit lacks is said of the node', () => {
    throws(() => circuit('x\nV1 a 0 1\nC1 a mid 1u\nC2 mid 0 1u').op(), /node mid.*c1, c2/);
    throws(() => circuit('x\nV1 a 0 1\nV2 a 0 2').op(), /loop of voltage sources/);
    throws(() => circuit('x\nV1 a b 1\nR1 a b 1').op(), /no ground/);
    throws(() => circuit('title\nR1 a 0 1k\nR2 a 0 lots'), /line 3.*"lots" is no value/);
    throws(() => circuit('title\nV1 a 0 1\nQ1 a a 0 missing'), /no \.model missing/);
});
done('systems');
