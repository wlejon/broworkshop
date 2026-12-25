// lib/model/circuit/circuit.js — circuits, from a SPICE netlist or by calls.
//
//   const c = circuit(`
//     low pass
//     V1 in 0 dc 0 ac 1 pulse(0 5 1m 1u 1u 5m 10m)
//     R1 in out 1k
//     C1 out 0 1u
//   `);
//   c.op().v('out');  c.op().trust;                       // { kcl, worst, way, condition }
//   c.ac({ from: 1, to: 1e5 }).v('out').db;               // along .f
//   const run = c.tran({ end: 20e-3 });
//   run.t; run.v('out'); run.i('R1'); run.at(3e-3).v('out'); run.trust.energy;
//
//   const d = new Circuit().V('V1', 'a', 0, 5).R('R1', 'a', 'k', 1000).D('D1', 'k', 0, { is: 1e-14 });
//   d.dc({ source: 'V1', from: 0, to: 5, step: 0.1 }).v('k');
//
// Volts, amperes, ohms, farads, henries, seconds. Node 0 (or gnd) is ground. A
// positive current goes into a device's first node, so a battery's is negative.

import { fail, only } from "../errors.js";
import { Engine } from "./analysis.js";
import { Bipolar, Capacitor, Controlled, Coupling, CurrentSource, Diode, Inductor, Line, Mosfet, OpAmp, Resistor, Switch, VoltageSource } from "./devices.js";
import { read } from "./netlist.js";

const MODELS = {
    D: ['is', 'n', 'rs', 'cjo', 'vj', 'm', 'tt', 'bv', 'ibv', 'eg', 'xti', 'kf', 'af', 'fc'],
    Q: ['is', 'bf', 'br', 'nf', 'nr', 'vaf', 'var', 'ikf', 'ikr', 'ise', 'ne', 'isc', 'nc', 'rb', 'rc', 're', 'cje', 'vje', 'mje', 'cjc', 'vjc', 'mjc', 'tf', 'tr', 'eg', 'xti', 'xtb', 'kf', 'af', 'fc'],
    M: ['vto', 'kp', 'gamma', 'phi', 'lambda', 'is', 'rd', 'rs', 'tox', 'cox', 'cgso', 'cgdo', 'cgbo', 'cbd', 'cbs', 'pb', 'mj', 'ld', 'kf', 'af', 'fc'],
    S: ['vt', 'vh', 'ron', 'roff'],
    A: ['a0', 'gbw', 'rin', 'rout', 'vmax', 'vmin', 'sr', 'en', 'in'],
};

/** Which params a model of each device takes. */
export const modelParams = (kind) => MODELS[kind];

export class Circuit {
    constructor({ temp = 27, tnom = 27, gmin = 1e-12 } = {}) { this.devices = []; this.names = new Set(); this.temp = temp; this.tnom = tnom; this.gmin = gmin; this.notes = []; this.analyses = []; this.title = ''; this.ic = {}; this.uic = false; }

    add(device) {
        if (this.names.has(device.name)) fail('input', `there are two devices called ${device.name}`, { component: device.name });
        if (device.nodes.some((n) => n === undefined || n === null || n === '')) fail('input', `${device.name}: a node is missing`, { component: device.name });
        device.nodes = device.nodes.map(String);
        this.names.add(device.name); this.devices.push(device);
        return this;
    }
    /** Puts a resistance of the model between a node and the device's inside, where it has any. */
    lead(name, node, what, r) { if (!r) return node; const inside = `${name}.${what}`; this.add(new Resistor(inside, node, inside, r)); return inside; }

    R(name, a, b, ohms, o = {}) { only(name, o, ['tc1', 'tc2']); return this.add(new Resistor(name, a, b, ohms, o)); }
    /** With `ic` its voltage at the start of a tran(). */
    C(name, a, b, farads, o = {}) { only(name, o, ['ic']); return this.add(new Capacitor(name, a, b, farads, o)); }
    L(name, a, b, henries, o = {}) { only(name, o, ['ic']); return this.add(new Inductor(name, a, b, henries, o)); }
    /** Couples two inductors, k from -1 to 1. */
    K(name, l1, l2, k) { return this.add(new Coupling(name, l1, l2, k)); }
    /** A number, or { dc, ac: size or [size, degrees], pulse | sin | exp | pwl | of } (see waveform in devices.js). */
    V(name, plus, minus, value = 0) { return this.add(new VoltageSource(name, plus, minus, source(name, value))); }
    /** Its current goes from `from` through the source to `to`. */
    I(name, from, to, value = 0) { return this.add(new CurrentSource(name, from, to, source(name, value))); }
    E(name, a, b, c, d, gain) { return this.add(new Controlled(name, 'E', a, b, [c, d], gain)); }
    G(name, a, b, c, d, siemens) { return this.add(new Controlled(name, 'G', a, b, [c, d], siemens)); }
    /** By the current of the voltage source `by`. */
    F(name, a, b, by, gain) { return this.add(new Controlled(name, 'F', a, b, by, gain)); }
    H(name, a, b, by, ohms) { return this.add(new Controlled(name, 'H', a, b, by, ohms)); }
    S(name, a, b, c, d, model = {}) { only(name, model, MODELS.S); return this.add(new Switch(name, a, b, c, d, model)); }
    D(name, anode, cathode, model = {}, area = 1) { only(name, model, MODELS.D); return this.add(new Diode(name, this.lead(name, anode, 'rs', (model.rs || 0) / area), cathode, model, area)); }
    /** `model.type` is 'npn' or 'pnp'. */
    Q(name, c, b, e, { type = 'npn', ...model } = {}, area = 1) {
        only(name, model, MODELS.Q);
        if (type !== 'npn' && type !== 'pnp') fail('input', `${name}: a transistor of type "${type}"; there are npn and pnp`, { component: name });
        const at = (n, w, r) => this.lead(name, n, w, (r || 0) / area);
        return this.add(new Bipolar(name, at(c, 'rc', model.rc), at(b, 'rb', model.rb), at(e, 're', model.re), type === 'npn' ? 1 : -1, model, area));
    }
    /** `model.type` is 'nmos' or 'pmos' (whose vto is negative); size { w, l, m } in metres. */
    M(name, d, g, s, b, { type = 'nmos', ...model } = {}, size = {}) {
        only(name, model, MODELS.M); only(name, size, ['w', 'l', 'm']);
        if (type !== 'nmos' && type !== 'pmos') fail('input', `${name}: a transistor of type "${type}"; there are nmos and pmos`, { component: name });
        return this.add(new Mosfet(name, this.lead(name, d, 'rd', model.rd), g, this.lead(name, s, 'rs', model.rs), b, type === 'nmos' ? 1 : -1, model, size));
    }
    opamp(name, plus, minus, out, model = {}) { only(name, model, MODELS.A); return this.add(new OpAmp(name, plus, minus, out, model)); }
    /** A line without loss: impedance z0, delay td. */
    T(name, a1, b1, a2, b2, { z0 = 50, td }) { return this.add(new Line(name, a1, b1, a2, b2, z0, td)); }

    /** Changes the chief value of a device: a resistance, a source's value or waveform, a gain. */
    set(name, value) {
        const d = this.devices.find((x) => x.name === name) || this.devices.find((x) => x.name === name.toLowerCase()) || fail('input', `there is no "${name}" in the circuit`), i = this.devices.indexOf(d), make = { r: Resistor, c: Capacitor, l: Inductor };
        for (const k in make) if (d instanceof make[k]) { this.devices[i] = Object.assign(Object.create(Object.getPrototypeOf(d)), d, { [k]: value }); return this; }
        if (d.w && !(d instanceof Mosfet)) this.devices[i] = d instanceof VoltageSource ? new VoltageSource(d.name, ...d.nodes, source(name, value)) : new CurrentSource(d.name, ...d.nodes, source(name, value));
        else if (d instanceof Controlled) this.devices[i] = Object.assign(Object.create(Object.getPrototypeOf(d)), d, { gain: value });
        else fail('input', `${name} has no one value to set`, { component: name });
        return this;
    }

    engine() { return new Engine(this); }

    /** The point of rest. */
    op() { return this.engine().op(); }
    /** { source, from, to, step } or { source, values }; with `second` another such, a list, one for each of its values. */
    dc(o) { only('dc', o, ['source', 'from', 'to', 'step', 'values', 'second']); return this.engine().sweep(o); }
    /** { from, to, points, scale } or { f }. */
    ac(o) { return this.engine().ac(o); }
    /** { end, maxStep, rtol, vtol, itol, uic, ic: { node: volts }, maxSteps, stop(point) }; with uic, capacitors and inductors without an ic start empty. */
    tran(o) { only('tran', o, ['end', 'maxStep', 'rtol', 'vtol', 'itol', 'uic', 'ic', 'maxSteps', 'stop']); return this.engine().tran({ uic: this.uic, ...o, ic: { ...this.ic, ...o.ic } }); }
    /** { output, input, from, to, points, scale }: densities in V per root hertz, and who makes them. */
    noise(o) { return this.engine().noise(o); }

    /** Runs what the netlist asked for: [{ kind, options, result }]. */
    run() { return this.analyses.map(({ kind, options }) => ({ kind, options, result: this[kind](options) })); }
}

function source(name, value) { if (value && typeof value === 'object') { only(name, value, ['dc', 'ac', 'pulse', 'sin', 'exp', 'pwl', 'of', 'corners', 'wave']); } else if (typeof value !== 'function' && !Number.isFinite(value)) fail('input', `${name}: a value of ${value}`, { component: name }); return value; }

/** A circuit from a SPICE netlist. What was passed over is said in `.notes`; its .op, .ac and so on are in `.analyses`, for run(). */
export function circuit(text, options) { return read(text, new Circuit(options), modelParams); }
