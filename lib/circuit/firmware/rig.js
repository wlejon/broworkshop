// lib/circuit/firmware/rig.js — a program running in the microcontroller of a design, with the circuit round it
// calculated as it goes.
//
//   const r = rig(d, { program: hex, peers: [serial({ listen: 'tx', baud: 9600 })] });
//   r.run(0.5);
//   r.v('light');  r.high('light');  r.part('D1').amps;  r.traces().v('light');
//   r.press('SW2');  r.run(0.05);  r.release('SW2');
//   r.peer('U2').screen.text;          // a display, thermometer, shift register or servo of the design
//   r.check();                         // { ok, problems }: pins that give too much, a program that ran away, what is not simulated
//
// The core runs ahead by itself. Only where it meets the circuit, as it switches a pin, reads one, or measures a
// voltage, is the circuit brought to that very cycle; so nothing is a step late, and a program that only counts costs
// next to nothing.

import { bench as benchOf } from '../bench.js';
import { show } from '../units.js';
import { Links, Live } from './live.js';
import { readHex } from './avr.js';
import { kindOf } from './chips.js';
import { realParts } from './real.js';
import { chipOf, clockOf } from './wiring.js';

// The outputs as resistances, from the voltages the data sheet has at 20 mA; the pull-ups are 20 to 50 k.
const HIGH = 1 / 30, LOW = 1 / 25, PULL = 1 / 35e3, RESET = 1 / 50e3;
/** The time over which the current of a pin is averaged: to load a capacitor for some nanoseconds harms nothing. */
const SPAN = 1e-5;

export class Rig {
    /**
     * `program` is a HEX file's text, bytes, or what assemble() gives. `ref` names the chip where there are several,
     * `hertz` its clock (else its crystal's, or 8 MHz from inside). `sources`, `loads`, `copper` and `temp` are bench()'s.
     * Parts of the design that real.js knows are peers by themselves, unless `parts` is false.
     */
    constructor(d, { program, ref = null, hertz = null, peers = [], parts = true, sources, loads, copper, temp, keep, rtol } = {}) {
        const part = this.part_ = chipOf(d, ref), kind = this.kind = kindOf(part);
        this.design = d; this.hertz = hertz || clockOf(d, part).hertz; this.notes = []; this.seen = 0;
        this.real = parts ? realParts(d) : new Map();
        this.peers = peers = [...peers, ...this.real.values()];
        const bench = this.bench = benchOf(d, { ...(sources ? { sources } : {}), ...(loads ? { loads } : {}), ...(copper ? { copper } : {}), ...(temp === undefined ? {} : { temp }) }), pin = (name) => part.pins.find((p) => p.name === name), at = (name) => bench.at(part, pin(name).n);
        this.vcc = at('VCC'); this.gnd = at('GND');
        // Each pin that is joined to something has two links, to the supply and to the ground.
        this.pins = new Map();
        const list = [];
        for (const p of part.pins) {
            if (!part.nets.has(p.n) || ['supply', 'ground'].includes(p.role)) continue;
            const name = p.name === 'RESET' ? kind.reset : p.name;
            this.pins.set(name, { net: part.nets.get(p.n), node: at(p.name), link: list.length, high: false, most: 0, mean: 0, amps: 0, over: 0 });
            list.push([at(p.name), this.vcc], [at(p.name), this.gnd]);
        }
        this.avcc = pin('AVCC') && part.nets.has(pin('AVCC').n) ? at('AVCC') : null;
        const first = peers.map((p) => { const k = list.length; for (const [net, to] of p.links) list.push([bench.spot(net), to === 'VCC' ? this.vcc : this.gnd]); return k; });
        const circuit = bench.circuit(), have = new Set(circuit.devices.flatMap((x) => x.nodes));
        for (const n of new Set([...list.flat(), ...peers.flatMap((p) => p.nets.map((net) => bench.spot(net)))])) if (n !== '0' && !have.has(n)) circuit.R(`leak:${n}`, n, '0', 1e12);
        this.links = new Links('firmware', list);
        circuit.add(this.links);
        this.live = new Live(circuit, { ...(keep ? { keep } : {}), ...(rtol ? { rtol } : {}) });
        const E = this.live.engine;
        this.own = E.device('firmware'); this.iv = E.node(this.vcc); this.ig = E.node(this.gnd);
        for (const p of this.pins.values()) { p.i = E.node(p.node); p.high = this.share(p.i) > 0.45; }
        // Nets on which nothing but the chip and a plug is: what they read is chance, unless a peer is there.
        const nets = d.nets(), held = new Set(peers.flatMap((p) => p.nets));
        this.loose = new Set([...this.pins].filter(([, p]) => !held.has(p.net) && !(sources && p.net in sources) && nets.get(p.net).every((o) => o.part === part || o.part.def.connector || o.part.kind === 'TP')).map(([n]) => n));
        this.chip = kind.make({ hertz: this.hertz, host: { drive: (n, m, c) => this.drive(n, m, c), level: (n, c) => this.level(n, c), volts: (n, c) => this.volts(n, c) } });
        const reset = this.pins.get(kind.reset);
        if (reset) this.set(reset.link, RESET);
        this.live.watchers.push((t) => this.watch(t), ...peers.filter((p) => p.look).map((p) => (t) => p.look(t)));
        this.live.bells.push(...peers.flatMap((p) => p.bells));
        peers.forEach((p, k) => p.attach(this, first[k]));
        this.held = false;
        const bytes = typeof program === 'string' ? readHex(program) : program?.bytes || program;
        if (!bytes?.length) throw new TypeError("firmware: there is no program: give `program` a HEX file's text, bytes, or what assemble() gives");
        this.chip.load(bytes);
        this.guard();
    }

    // ---- What the chip asks for ----

    sync(cycle) { this.live.advance(cycle / this.hertz); }
    set(link, g) { if (this.links.g[link] !== g) { this.links.g[link] = g; this.live.kick(); this.asked = -1; } }
    /** A voltage as a share of the chip's supply. */
    share(i) { const { x } = this.live.engine; return (x[i] - x[this.ig]) / Math.max(0.1, x[this.iv] - x[this.ig]); }
    node(net) { return this.live.node(this.bench.spot(net)); }
    drive(name, mode, cycle) {
        const p = this.pins.get(name);
        if (!p) return;
        this.sync(cycle);
        this.set(p.link, mode === 'hi' ? HIGH : mode === 'up' ? PULL : 0); this.set(p.link + 1, mode === 'lo' ? LOW : 0);
    }
    level(name, cycle) {
        const p = this.pins.get(name), mode = this.chip.ports.was.get(name);
        if (!p) return mode === 'hi' || mode === 'up';
        // A whole port is read at once, pin by pin.
        if (cycle !== this.asked) { if (!this.live.still(cycle / this.hertz)) this.sync(cycle); this.asked = cycle; }
        // Between 0.3 and 0.6 of the supply it reads as it did before.
        const u = this.share(p.i);
        if (u > 0.6) p.high = true; else if (u < 0.3) p.high = false;
        return p.high;
    }
    volts(name, cycle) {
        this.sync(cycle);
        const { x } = this.live.engine, low = x[this.ig];
        if (name === 'VCC') return x[this.iv] - low;
        if (name === 'AVCC') return this.avcc ? this.live.v(this.avcc) - low : 0;
        const p = this.pins.get(name);
        if (!p) { this.note(`The converter reads ${name}, which is joined to nothing`); return 0; }
        return x[p.i] - low;
    }
    note(text) { if (!this.notes.includes(text)) this.notes.push(text); }

    /** After every step of the circuit: what each pin gives, at its most. */
    watch(t) {
        const E = this.live.engine, { x } = E, u = x[this.iv], part = 1 - Math.exp((this.seen - t) / SPAN);
        this.seen = t;
        for (const p of this.pins.values()) {
            p.amps = -this.own.amps(E, p.link) - this.own.amps(E, p.link + 1);
            p.mean += (p.amps - p.mean) * part;
            if (Math.abs(p.mean) > Math.abs(p.most)) p.most = p.mean;
            const over = Math.max(x[p.i] - u, x[this.ig] - x[p.i]);
            if (over > p.over) p.over = over;
        }
    }
    /** Holds the chip while its pin RESET is low. */
    guard() {
        const p = this.pins.get(this.kind.reset), low = p && this.share(p.i) < 0.3;
        if (low && !this.held) this.chip.reset(this.t ? 'pin' : 'power');
        this.held = !!low;
    }

    // ---- What is done with it ----

    /** Goes on for some seconds. */
    run(seconds) {
        const { chip } = this, end = chip.cycles + seconds * this.hertz;
        while (chip.cycles < end - 0.5 && !chip.fault) {
            const to = Math.min(end, chip.cycles + 1e-3 * this.hertz);
            if (this.held) chip.cycles = Math.ceil(to); else chip.run(to);
            this.sync(chip.cycles);
            this.guard();
        }
        return this;
    }
    /** Goes on until `done(rig)`, looked at every millisecond, for `most` seconds. The time it took, or null. */
    until(done, { most = 1 } = {}) { const from = this.t; while (!done(this)) { if (this.t - from >= most || this.chip.fault) return null; this.run(1e-3); } return this.t - from; }
    get t() { return this.chip.cycles / this.hertz; }
    /** The peer that stands for a part of the design. */
    peer(ref) { const p = this.real.get(ref); if (!p) throw new RangeError(`firmware: ${ref} is not simulated by what it does: ${this.real.size ? `${[...this.real.keys()].join(', ')} are` : 'no part of the design is'}`); return p; }
    /** Presses a button of the design, or lets go of it. */
    press(ref, down = true) { const p = this.design.part(ref); if (p.kind !== 'SW') throw new RangeError(`firmware: ${ref} is no button`); this.live.engine.device(ref).R = down ? 0.05 : 1e9; this.live.kick(); return this; }
    release(ref) { return this.press(ref, false); }
    /** Turns a potentiometer, 0 to 1. */
    turn(ref, share) { const p = this.design.part(ref), E = this.live.engine; if (p.kind !== 'RV') throw new RangeError(`firmware: ${ref} is no potentiometer`); E.device(`${ref}.a`).R = Math.max(1, p.value * share); E.device(`${ref}.b`).R = Math.max(1, p.value * (1 - share)); this.live.kick(); return this; }
    /** Gives a net that is a supply or one of `sources` another voltage. */
    feed(net, volts) { const s = this.live.engine.device(`feed:${net}`); s.w = { ...s.w, dc: volts, of: null }; this.live.kick(); return this; }

    /** The voltage of a net or a pin ('U1.PB5') as it stands, or between two. */
    v(a, b = 'GND') { return this.live.v(this.bench.spot(a), this.bench.spot(b)); }
    /** Whether it is above half of the supply. */
    high(net) { return this.share(this.node(net)) > 0.5; }
    /** What there is on a part as it stands: { volts, amps } from its first pin to its second. */
    part(ref) { const p = this.design.part(ref), E = this.live.engine, [a, b] = p.pins.map((q) => this.live.v(this.bench.at(p, q.n))), info = p.pins.length === 2 && E.byName.has(ref) ? E.device(ref).info(E) : null; return { volts: a - (b ?? 0), amps: info ? info.i : null }; }
    /** The voltages that were, for wave(), edge() and .at(t). */
    traces() { return this.live.traces(); }
    /** Each pin that is joined to something: { pin, net, mode, volts, amps, most }, amperes out of the pin; `most` is the most over 10 us. */
    get table() { return [...this.pins].map(([pin, p]) => ({ pin, net: p.net, mode: this.chip.ports.was.get(pin) || 'z', volts: this.live.engine.x[p.i], amps: p.amps, most: p.most })); }

    /** What went wrong, and what is not simulated: { ok, problems, notes }. */
    check() {
        const wrong = [], doubt = [], ref = this.part_.ref, { chip } = this, { x } = this.live.engine, u = x[this.iv] - x[this.ig];
        if (chip.fault) wrong.push(`The program stopped. ${chip.fault}.`);
        if (chip.bites) wrong.push(`The watchdog started the program anew ${chip.bites === 1 ? 'once' : `${chip.bites} times`}. It hangs somewhere, or calls wdt_reset() too seldom; after such a start the watchdog is on until MCUSR is cleared and it is turned off.`);
        const least = this.hertz > 10e6 ? 2.7 + ((this.hertz - 10e6) / 10e6) * 1.8 : 1.8 + (Math.max(0, this.hertz - 4e6) / 6e6) * 0.9;
        if (u < least - 0.01) wrong.push(`${ref} has ${show(u, 'V')} and needs ${show(least, 'V')} to run at ${show(this.hertz, 'Hz')}. Take a slower clock or a higher supply.`);
        for (const [name, p] of this.pins) {
            const i = Math.abs(p.most), say = `${name} of ${ref} (${p.net}) ${p.most > 0 ? 'gives' : 'takes'} ${show(i, 'A')}`;
            if (i > 0.04) wrong.push(`${say}, and stands 40 mA. Put a resistor in series, or a transistor between.`); else if (i > 0.02) doubt.push(`${say}; above 20 mA its voltages are not kept. Take less current.`);
            if (p.over > 0.6) wrong.push(`${name} of ${ref} (${p.net}) goes ${show(p.over, 'V')} beyond its supply. Limit it by a divider or a diode.`);
            if (this.loose.has(name) && name !== this.kind.reset && chip.ports.was.get(name) === 'z' && /^P/.test(name)) doubt.push(`${name} of ${ref} (${p.net}) is an input that nothing holds: a plug alone is on it. Turn on its pull-up, or give it a peer.`);
        }
        for (const p of this.peers) doubt.push(...[...(p.problems || []), ...(p.screen?.problems || [])].map((s) => `${p.ref ? `${p.ref}: ` : ''}${s}${s.endsWith('.') ? '' : '.'}`));
        const free = this.kind.ram - chip.deepest;
        if (free < 64) doubt.push(`The stack came to within ${free} bytes of the end of the RAM.`);
        const out = [ref, ...this.real.keys()].map((r) => `${r} `), notes = [...chip.notes, ...this.notes, ...this.bench.notes.filter((n) => !out.some((r) => n.startsWith(r)))];
        return { ok: !wrong.length, problems: [...wrong, ...doubt], notes };
    }
}

/** A design with a program in its microcontroller, ready to run. */
export const rig = (d, options) => new Rig(d, options);
