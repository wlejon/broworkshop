// lib/circuit/bench.js — a design on the bench: fed, driven and measured. The parts become the devices of
// lib/model's circuits, which solves them.
//
//   const b = bench(d, { sources: { in: { sin: [0, 1, 1000] } }, loads: { '3V3': 0.1 } });
//   const r = b.op();                  // at rest: r.v('3V3'), r.part('R1').watts, r.feeds.VIN
//   b.ac({ input: 'in', from: 10, to: 1e5 }).v('out').db;
//   b.tran({ end: 5e-3, start: { cap: 0 } }).v('out');
//   b.sweep({ source: 'in', from: 0, to: 5, step: 0.1 }).v('out');
//   b.noise({ output: 'out', input: 'in', from: 20, to: 20e3 }).rms;
//
// `supply` nets of the design are fed with their voltage. `sources` drive a net against the ground: a number of
// volts, or { dc, sin, pulse, pwl, exp, of } as lib/model has them. `loads` take amperes from a net, or
// { ohms }; both go against the ground, or with `to` against a pin, 'J2.2'. With `copper` (extract.js) every pin is at
// its own pad and the board's tracks are between them; a net's voltage is then that at its plug, and spot('U1.3') is
// the node of a pin. What has no model (a microcontroller, a flip-flop) takes its supply current and leaves its other pins
// open; `notes` says so.

import { Circuit } from '/lib/model/circuit/circuit.js';
import { isGround } from './design.js';
import { drain, gate, regulator, timer } from './models.js';

const node = (net) => (isGround(net) ? '0' : net);

export class Bench {
    constructor(d, { sources = {}, loads = {}, temp = 27, copper = null, rails = null } = {}) {
        this.design = d; this.options = { sources, loads, temp, copper }; this.notes = []; this.volts = d.volts(); this.copper = copper; this.home = new Map();
        // A net is measured where it comes to the board: at the plug, the one that brings the supplies before others.
        if (copper) for (const [n, on] of d.nets()) { const fed = ({ part }) => (part.def.connector ? 1 + part.pins.filter((p) => d.supplies.has(part.nets.get(p.n))).length : 0), best = on.filter((o) => !o.part.virtual).reduce((a, b) => (!a || fed(b) > fed(a) ? b : a), null); if (best) this.home.set(n, `${best.part.ref}.${best.pin.n}`); }
        this.rails = rails || new Map();
        for (const [n, v] of Object.entries(sources)) if (typeof v === 'number' && this.volts.has(n)) this.volts.set(n, v);
        const nets = d.nets();
        for (const n of [...Object.keys(sources), ...Object.keys(loads)]) if (!nets.has(n)) throw new RangeError(`circuit: there is no net ${n} to drive or to load: ${[...nets.keys()].join(', ')}`);
        if (![...nets.keys()].some(isGround)) throw new RangeError('circuit: without a ground nothing can be calculated: call one of the nets GND');
        if (!rails) this.findRails();
    }

    // An amplifier's output stops at its supplies; where these are not known at once they are calculated first.
    findRails() {
        const open = new Set();
        for (const p of this.design.parts.values()) if (p.def.model?.amp) for (const u of p.def.units) for (const k of ['up', 'down']) { const n = u.pins[k] && p.nets.get(u.pins[k]); if (n && !this.volts.has(n)) open.add(n); }
        const { sources } = this.options;
        for (const n of Object.keys(sources)) if (typeof sources[n] === 'number') { this.rails.set(n, sources[n]); open.delete(n); }
        if (!open.size) return;
        const first = new Bench(this.design, { ...this.options, rails: new Map(this.rails) }).op();
        for (const n of open) this.rails.set(n, first.v(n));
    }

    /** The node that a pin of a part is on, by the pin's number. */
    at({ ref, nets, virtual }, n) {
        if (!nets.has(n)) return `${ref}.${n}`;
        const net = nets.get(n);
        return this.copper && !virtual ? this.pad(net, `${ref}.${n}`) : node(net);
    }
    pad(net, name) { return name === this.home.get(net) ? node(net) : `${net}~${name}`; }
    /** The node of a net, or of a pin as 'U1.3' or 'U1.OUT', to ask a run or a response for. */
    spot(name) {
        if (this.design.nets().has(name) || isGround(name)) return node(name);
        const [, ref, pin] = /^(\w+)\.(.+)$/.exec(name) || [], part = ref && this.design.parts.get(ref), [p] = part ? part.find(pin) : [];
        if (!p) throw new RangeError(`circuit: '${name}' is neither a net nor a pin`);
        return this.at(part, p.n);
    }

    /** The lib/model circuit of it; `ac` is the net whose source has a size of 1 for small signals. */
    circuit({ ac = null } = {}) {
        const { design: d, options: { sources, loads, temp } } = this, c = new Circuit({ temp });
        this.notes = [];
        const fed = new Set();
        const feed = (net, given) => { const { to = null, ...wave } = typeof given === 'object' ? given : typeof given === 'function' ? { of: given } : { dc: given }; fed.add(net); c.V(`feed:${net}`, node(net), to ? this.spot(to) : '0', ac === net ? { ...wave, ac: 1 } : wave); };
        for (const [n, v] of Object.entries(sources)) feed(n, v);
        const byPart = new Set([...d.parts.values()].filter((p) => p.kind === 'V').map((p) => p.nets.get('1')));
        for (const [n, v] of d.supplies) if (!fed.has(n) && !byPart.has(n) && d.nets().has(n)) feed(n, v);
        if (ac && !fed.has(ac)) feed(ac, 0);
        for (const [n, v] of Object.entries(loads)) if (typeof v === 'object') c.R(`load:${n}`, node(n), v.to ? this.spot(v.to) : '0', v.ohms); else c.add(drain(`load:${n}`, [node(n), '0'], v));
        for (const p of d.parts.values()) this.put(c, p);
        if (this.copper) for (const [net, list] of this.copper.nets) list.forEach(({ a, b, ohms }, i) => c.R(`copper:${net}:${i}`, this.pad(net, a), this.pad(net, b), ohms));
        // What hangs on nothing at rest is held by next to nothing, so that it has a voltage at all.
        for (const n of new Set(c.devices.flatMap((x) => x.nodes))) if (n !== '0') c.R(`leak:${n}`, n, '0', 1e12);
        return c;
    }

    put(c, p) {
        const { ref, def, value, options: o } = p, m = def.model || {}, at = (n) => this.at(p, n), [a, b] = p.pins.map((q) => at(q.n)), esr = (inner) => { if (!o.esr) return inner; c.R(`${ref}.esr`, a, `${ref}.in`, o.esr); return `${ref}.in`; };
        const note = (what) => { if (!this.notes.includes(what)) this.notes.push(what); };
        switch (p.kind) {
            case 'R': c.R(ref, a, b, Math.max(value, 1e-3)); return;
            case 'C': c.C(ref, esr(a), b, value); return;
            case 'L': c.L(ref, esr(a), b, value); return;
            case 'RV': { const w = Math.min(1, Math.max(0, o.wiper ?? 0.5)), wiper = at('2'); c.R(`${ref}.a`, at('1'), wiper, Math.max(value * w, 1)); c.R(`${ref}.b`, wiper, at('3'), Math.max(value * (1 - w), 1)); return; }
            case 'V': c.V(ref, a, b, value); return;
            case 'I': c.I(ref, a, b, value); return;
            case 'SW': c.R(ref, a, b, o.closed ? 0.05 : 1e9); return;
            case 'F': case 'FB': c.R(ref, a, b, m.ohms); return;
            case 'Y': c.C(ref, a, b, m.farads); note(`${ref} is a capacitance alone: whether it swings is not calculated`); return;
            case 'D': c.D(ref, a, b, m); return;
            case 'Q': c.Q(ref, a, b, at(p.pins[2].n), m); return;
            case 'M': { const s = at(p.pins[2].n); c.M(ref, a, b, s, s, m); return; }
            case 'J': case 'TP': return;
            default:
        }
        const named = (name) => at(p.pins.find((q) => q.name === name).n), supply = p.pins.filter((q) => q.role === 'supply'), ground = p.pins.find((q) => q.role === 'ground'), low = ground ? at(ground.n) : '0';
        if (m.regulator) { c.add(regulator(ref, [at(supply[0].n), at(p.pins.find((q) => q.role === 'source').n), low, ...(p.pins.some((q) => q.name === 'EN') ? [named('EN')] : [])], m.regulator)); return; }
        if (m.timer) { c.add(timer(ref, ['GND', 'TRIG', 'OUT', 'RESET', 'CTRL', 'THRES', 'DISCH', 'VCC'].map(named))); return; }
        if (m.amp) {
            const { up, down, idle, ...amp } = m.amp, first = def.units[0].pins, rail = (n, or) => { const net = p.nets.get(n), v = this.volts.get(net) ?? this.rails.get(net); if (v === undefined) note(`The supply of ${ref} is not known, and taken to be ${or} V`); return v ?? or; }, hi = rail(first.up, 15), lo = rail(first.down, -15);
            if (hi - lo < up + down + 0.1) { note(`${ref} has no supply to speak of, and is left out`); return; }
            for (const u of def.units) if (p.nets.has(u.pins.out)) c.opamp(`${ref}.${u.name}`, at(u.pins.plus), at(u.pins.minus), at(u.pins.out), { ...amp, vmax: hi - up, vmin: lo + down });
            c.add(drain(`${ref}.idle`, [at(first.up), at(first.down)], idle));
            return;
        }
        if (m.logic) { for (const u of def.units) if (u.pins.out && p.nets.has(u.pins.out)) c.add(gate(`${ref}.${u.name}`, [u.pins.a, ...(u.pins.b ? [u.pins.b] : []), u.pins.out].map(at).concat(at('14'), at('7')), m.logic)); return; }
        const nets = [...new Set(supply.map((q) => at(q.n)))], amps = o.load ?? m.load;
        if (amps) nets.forEach((n, i) => c.add(drain(`${ref}.load${i || ''}`, [n, low], amps / nets.length)));
        note(`${ref} (${def.name}) is not calculated but for ${amps ? `the ${amps * 1000} mA it takes` : 'nothing'}: its other pins are left open`);
    }

    /** At rest. */
    op() { return new Rest(this, this.circuit().op()); }
    /** { source: a net that is driven or fed, or the name of a V, and from, to, step or values }: along `.value`. */
    sweep({ source, ...o }) { const c = this.circuit(); return c.dc({ source: c.names.has(source) ? source : `feed:${source}`, ...o }); }
    /** Small signals from the net `input`: { input, from, to, points }. Its .v(net) has mag, db and phase along .f. */
    ac({ input, points = 40, ...o }) { return this.circuit({ ac: input }).ac(o.f ? o : { points, ...o }); }
    /** Its noise at `output`, and as if it came in at `input`: { output, input, from, to }. */
    noise({ output, input, ...o }) { return this.circuit({ ac: input }).noise({ output: node(output), input: `feed:${input}`, ...o }); }
    /**
     * In time: { end, start, maxStep, rtol }. It begins at rest, but for the voltages of nets in `start`. What
     * swings by itself (a timer, a gate with an RC) wants one, since at rest it may stand in balance.
     */
    tran({ start = {}, ...o }) { const ic = Object.fromEntries(Object.entries(start).map(([n, v]) => [node(n), v])); return this.circuit().tran({ ...o, ic }); }

    /** What each part turns to heat on the average of a run, W: { R1: 0.02, ... }. */
    watts(run, { from = run.t[0], to = run.t[run.length - 1] } = {}) {
        const sum = {}, parts = [...this.design.parts.keys()];
        let was = null, t0 = 0, span = 0;
        for (let k = 0; k < run.length; k++) {
            if (run.t[k] < from || run.t[k] > to) continue;
            const r = new Rest(this, run.point(k)), now = parts.map((p) => r.part(p)?.watts || 0);
            if (was) { const h = run.t[k] - t0; span += h; now.forEach((w, i) => { sum[parts[i]] = (sum[parts[i]] || 0) + h * (w + was[i]) / 2; }); }
            was = now; t0 = run.t[k];
        }
        for (const p in sum) sum[p] /= span || 1;
        return sum;
    }
}

/** The state of a design at rest, or at a moment of a run. */
export class Rest {
    constructor(bench, point) { this.bench = bench; this.point = point; this.trust = point.trust; this.names = point.engine.devices.map((d) => d.name); }
    /** The voltage of a net, or between two. */
    v(a, b = 'GND') { return this.point.v(this.bench.spot(a), this.bench.spot(b)); }
    get nets() { return Object.fromEntries([...this.bench.design.nets().keys()].map((n) => [n, this.v(n)])); }
    /** What each supply gives, in amperes. */
    get feeds() { return Object.fromEntries(this.names.filter((n) => n.startsWith('feed:')).map((n) => [n.slice(5), -this.point.i(n)])); }
    /** { volts, amps, watts } of a part: from its first pin to its second, or collector to emitter, or what a regulator gives. Null for what is not calculated. */
    part(ref) {
        const p = this.bench.design.part(ref), own = this.names.filter((n) => n === ref || n.startsWith(`${ref}.`));
        if (!own.length) return null;
        const info = new Map(own.map((n) => [n, this.point.device(n)])), main = info.get(ref), net = (q) => (p.nets.has(q) ? this.point.v(this.bench.at(p, q)) : 0);
        let watts = 0;
        for (const [n, i] of info) {
            if (i.vd === undefined) { watts += i.p; continue; }
            // An amplifier heats by what is between its output and the supply that the current comes from.
            const u = p.def.units[0].pins, rail = net(i.i < 0 ? u.up : u.down);
            watts += Math.abs(i.i * (rail - i.v));
        }
        const out = { volts: 0, amps: 0, watts };
        if (p.def.gives) { const q = p.pins.find((k) => k.role === 'source').n, g = p.pins.find((k) => k.role === 'ground').n; out.gives = out.volts = net(q) - net(g); out.amps = -main.currents[1]; out.short = out.gives < 0.97 * p.def.gives; } else if (p.kind === 'Q') { out.volts = main.vce; out.amps = main.ic; out.region = main.region; } else if (p.kind === 'M') { out.volts = main.vds; out.amps = main.id; out.gate = main.vgs; out.region = main.region; } else if (p.pins.length === 2) { out.volts = net(p.pins[0].n) - net(p.pins[1].n); out.amps = main ? main.i : info.get(own[0]).i; } else if (p.def.model?.amp) { const o = [...info.values()].find((i) => i.vd !== undefined); if (o) { out.volts = o.v; out.amps = -o.i; out.region = o.region; } }
        return out;
    }
    /** Every part that is calculated: { ref: { volts, amps, watts } }. */
    get parts() { return Object.fromEntries([...this.bench.design.parts.keys()].map((r) => [r, this.part(r)]).filter(([, v]) => v)); }
}

/** Puts a design on the bench. */
export const bench = (d, options) => new Bench(d, options);
