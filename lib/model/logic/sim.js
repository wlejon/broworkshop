// lib/model/logic/sim.js — runs a Verilog design (verilog.js says what of the
// language) as the standard orders it: active events, then #0, then <=.
//
//   const m = verilog(`
//     module counter #(parameter W = 4) (input clk, rst, output reg [W-1:0] q);
//       always @(posedge clk) if (rst) q <= 0; else q <= q + 1;
//     endmodule`, { params: { W: 8 } });
//   m.set({ clk: 0, rst: 1 }); m.tick('clk'); m.set('rst', 0); m.tick('clk', 5);
//   m.get('q');             // 5; null while a bit is x or z
//   m.bits('q');            // '00000101'
//   m.run(100); m.time; m.output; m.finished; m.trust;
//   m.record(); ...; m.vcd();
//
// A test bench in Verilog runs the same way: m = verilog(text); m.run(); m.output.

import { fail, only } from "../errors.js";
import { Random } from "../events/random.js";
import { digits, extend, join, mask, unknown } from "./bits.js";
import { Compiler } from "./compile.js";
import { literal, readVerilog } from "./verilog.js";

/** A net or variable. `range` maps an index to its bit; `mem` is there for a memory. */
export class Signal {
    constructor(sim, name, kind, w, signed, msb, lsb, dims) {
        Object.assign(this, { sim, name, kind, w, s: signed, msb, lsb, watch: [], drivers: [], log: null, dir: null, mem: null });
        const v = kind === 'net' ? { a: 0n, b: mask(w) } : unknown(w);
        this.a = v.a; this.b = v.b;
        if (dims) { this.first = Math.min(...dims); this.mem = Array.from({ length: Math.abs(dims[0] - dims[1]) + 1 }, () => unknown(w)); }
    }
    /** The bit an index speaks of, or -1. */
    bit(i) { const k = this.msb >= this.lsb ? i - this.lsb : this.lsb - i; return k >= 0 && k < this.w ? k : -1; }
    changed() { if (this.log) { const L = this.log, t = this.sim.time; if (L.length && L[L.length - 1].t === t) L.pop(); L.push({ t, a: this.a, b: this.b }); } this.sim.recent = this; const W = this.watch; for (let k = 0; k < W.length; k++) W[k](); }
    write(a, b) { if (a === this.a && b === this.b) return; this.a = a; this.b = b; this.changed(); }
    store(i, v) { const m = this.mem[i]; if (!m || (m.a === v.a && m.b === v.b)) return; this.mem[i] = v; this.changed(); }
    listen(f) { this.watch = [...this.watch, f]; }
    unlisten(f) { this.watch = this.watch.filter((g) => g !== f); }
    /** A new source of the net's value: gives put(v, shift, w) for its part. */
    driver() {
        const d = { a: 0n, b: mask(this.w) }, me = this;
        this.drivers.push(d);
        return (v, at, w) => { const off = BigInt(at), m = mask(w) << off; d.a = (d.a & ~m) | (v.a << off); d.b = (d.b & ~m) | (v.b << off); me.resolve(); };
    }
    resolve() {
        let v = this.drivers[0];
        for (let k = 1; k < this.drivers.length; k++) { v = join(v, this.drivers[k], this.w); if (v.fight) this.sim.fights.add(this.name); }
        this.write(v.a, v.b);
    }
}

export class Design {
    constructor(text, { top = null, params = {}, defines = {}, seed = 1, limit = 200000 } = {}) {
        this.modules = readVerilog(text, defines);
        this.time = 0; this.limit = limit; this.output = []; this.line = ''; this.finished = false; this.errors = 0; this.notes = []; this.fights = new Set(); this.signals = new Map(); this.recent = null;
        this.random = new Random(seed); this.active = []; this.idle = []; this.nba = []; this.slots = new Map(); this.times = []; this.ends = []; this.monitor = null; this.recording = null; this.events = 0;
        if (!top) {
            const used = new Set(), walk = (items) => { for (const x of items) { if (x.k === 'instance') used.add(x.type); if (x.k === 'genif') { walk(x.a.items); if (x.b) walk(x.b.items); } if (x.k === 'genfor') walk(x.body.items); } };
            for (const m of this.modules.values()) walk(m.items);
            const free = [...this.modules.keys()].filter((n) => !used.has(n));
            if (free.length !== 1) fail('input', `which module is the top one? { top } may be ${(free.length ? free : [...this.modules.keys()]).join(', ')}`);
            [top] = free;
        }
        const m = this.modules.get(top) || fail('input', `there is no module ${top}; there are ${[...this.modules.keys()].join(', ')}`);
        this.compiler = new Compiler(this);
        this.top = this.compiler.build(m, params);
        this.ports = m.ports.map((n) => this.top.entries.get(n).sig);
        this.settle();
    }

    signal(name, ...rest) { const s = new Signal(this, name, ...rest); this.signals.set(name, s); return s; }

    // --- time ---------------------------------------------------------------------------

    /** f at `dt` from now, among the active events or those of <=. */
    later(dt, f, region = 'active') {
        if (dt === 0) { (region === 'nba' ? this.nba : this.idle).push(f); return; }
        const t = this.time + dt;
        let s = this.slots.get(t);
        if (!s) { s = { active: [], nba: [] }; this.slots.set(t, s); const H = this.times; let i = H.push(t) - 1; while (i) { const p = (i - 1) >> 1; if (H[p] <= t) break; H[i] = H[p]; i = p; } H[i] = t; }
        s[region].push(f);
    }
    /** Lets everything due now happen. */
    settle() {
        let n = 0;
        for (;;) {
            if (!this.active.length) {
                if (this.idle.length) { this.active = this.idle; this.idle = []; } else if (this.nba.length) { this.active = this.nba; this.nba = []; } else break;
            }
            const now = this.active;
            this.active = [];
            for (let k = 0; k < now.length; k++) {
                if (this.finished) return this;
                if (++n > this.limit) { const s = this.recent; this.active = []; fail('diverged', `at time ${this.time} the design does not settle: ${this.limit} events and more to come, the last of ${s ? s.name : '?'}. It feeds back on itself with no delay`, { component: s && s.name, time: this.time }); }
                now[k]();
            }
            this.events += now.length;
        }
        const ends = this.ends;
        this.ends = [];
        for (const f of ends) f();
        if (this.monitor) { const s = this.monitor(); if (s !== this.monitored) { this.monitored = s; this.print(`${s}\n`); } }
        return this;
    }
    /** Runs `dt` on, or without it till nothing more is to come or $finish. */
    run(dt = Infinity) {
        const end = this.time + dt;
        this.settle();
        while (!this.finished && this.times.length && this.times[0] <= end) {
            const H = this.times, t = H[0], last = H.pop();
            if (H.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1] < H[c]) c++; if (H[c] >= last) break; H[i] = H[c]; i = c; } H[i] = last; }
            const s = this.slots.get(t);
            this.slots.delete(t);
            this.time = t; this.active = s.active; this.nba = s.nba;
            this.settle();
        }
        if (dt < Infinity && !this.finished) this.time = end;
        return this;
    }

    // --- from outside -----------------------------------------------------------------------

    find(name) { const m = /^(.*)\[(\d+)\]$/.exec(name), s = this.signals.get(name) || (m && this.signals.get(m[1])); return s ? { s, i: m && !this.signals.has(name) ? Number(m[2]) : null } : fail('input', `there is no signal "${name}"; there are ${[...this.signals.keys()].filter((k) => !k.includes('.')).join(', ')}`); }
    value(name) {
        const { s, i } = this.find(name);
        if (s.mem) { if (i === null) fail('input', `${name} is a memory: ask for ${name}[0]`); return { v: s.mem[i - s.first] || unknown(s.w), w: s.w, s: s.s }; }
        if (i === null) return { v: s, w: s.w, s: s.s };
        const k = s.bit(i);
        return { v: k < 0 ? unknown(1) : { a: (s.a >> BigInt(k)) & 1n, b: (s.b >> BigInt(k)) & 1n }, w: 1, s: false };
    }
    /** A number (a BigInt beyond 53 bits), or null while any bit is x or z. */
    get(name) { const { v, w, s } = this.value(name); if (v.b) return null; const n = s ? BigInt.asIntN(w, v.a) : v.a; return n <= 9007199254740991n && n >= -9007199254740991n ? Number(n) : n; }
    bits(name) { const { v, w } = this.value(name); return digits(v, w); }

    /** set('a', 5), set('a', "4'b1x0z") or set({ a: 5, b: 1 }): on an input or a variable; then all settles. */
    set(name, value) {
        for (const [n, x] of typeof name === 'object' ? Object.entries(name) : [[name, value]]) {
            const { s, i } = this.find(n);
            if (s.kind === 'net' && s.drivers.length) fail('input', `${n} is driven by the design itself`, { component: n });
            const v = typeof x === 'string' ? literal(x) : typeof x === 'bigint' || Number.isInteger(x) ? { a: BigInt.asUintN(s.w, BigInt(x)), b: 0n } : typeof x === 'boolean' ? { a: x ? 1n : 0n, b: 0n } : fail('input', `${n} cannot be ${x}`), t = extend(v, v.w || s.w, v.s, s.w);
            if (s.mem) s.store((i ?? fail('input', `${n} is a memory: name a word of it`)) - s.first, { a: t.a, b: t.b }); else if (i !== null) { const k = s.bit(i); if (k < 0) fail('input', `${n} is outside its range`); const m = 1n << BigInt(k); s.write((s.a & ~m) | (t.a & 1n ? m : 0n), (s.b & ~m) | (t.b & 1n ? m : 0n)); } else s.write(t.a, t.b);
        }
        return this.settle();
    }
    /** n whole periods of a clock: high for half, low for half. Inputs set before it are seen by its rising edge. */
    tick(clock = 'clk', n = 1, period = 2) { for (let k = 0; k < n && !this.finished; k++) { this.set(clock, 1); this.run(period / 2); this.set(clock, 0); this.run(period / 2); } return this; }

    print(s) { this.line += s; const at = this.line.lastIndexOf('\n'); if (at >= 0) { this.output.push(...this.line.slice(0, at).split('\n')); this.line = this.line.slice(at + 1); } }

    // --- waves ---------------------------------------------------------------------------------

    /** Keeps the changes of these signals from now on; without names, of all but memories. */
    record(names = null) { this.recording = (names ? names.map((n) => this.find(n).s) : [...this.signals.values()]).filter((s) => !s.mem); for (const s of this.recording) s.log = [{ t: this.time, a: s.a, b: s.b }]; return this; }
    /** [{ t, value, bits }] of a recorded signal. */
    wave(name) { const { s } = this.find(name); if (!s.log) fail('input', `${name} was not recorded`); return s.log.map(({ t, a, b }) => ({ t, value: b ? null : Number(s.s ? BigInt.asIntN(s.w, a) : a), bits: digits({ a, b }, s.w) })); }
    /** What was recorded, as the text of a VCD file. */
    vcd({ timescale = '1ns' } = {}) {
        const list = this.recording || fail('input', 'vcd: nothing was recorded; call record() first'), id = (k) => { let s = ''; do { s += String.fromCharCode(33 + (k % 94)); k = Math.floor(k / 94); } while (k); return s; }, out = [`$timescale ${timescale} $end`], tree = {};
        list.forEach((s, k) => { const path = s.name.split('.'), leaf = path.pop(); let at = tree; for (const p of path) at = at[`${p}/`] = at[`${p}/`] || {}; at[leaf] = { s, k }; });
        const walk = (node, name) => { out.push(`$scope module ${name} $end`); for (const n in node) if (n.endsWith('/')) walk(node[n], n.slice(0, -1)); else out.push(`$var wire ${node[n].s.w} ${id(node[n].k)} ${n}${node[n].s.w > 1 ? ` [${node[n].s.msb}:${node[n].s.lsb}]` : ''} $end`); out.push('$upscope $end'); };
        walk(tree, this.top.module);
        out.push('$enddefinitions $end');
        const all = list.flatMap((s, k) => s.log.map((e) => ({ t: e.t, text: s.w > 1 ? `b${digits(e, s.w)} ${id(k)}` : `${digits(e, 1)}${id(k)}` }))).sort((p, q) => p.t - q.t);
        let t = null;
        for (const e of all) { if (e.t !== t) { t = e.t; out.push(`#${t}`); } out.push(e.text); }
        return `${out.join('\n')}\n`;
    }

    /** unknown: signals of the top module with an x or z in them; undriven: nets that are read and that nothing drives; fights: nets whose drivers have disagreed. */
    get trust() {
        const all = [...this.signals.values()];
        return { unknown: all.filter((s) => !s.name.includes('.') && !s.mem && s.b !== 0n).map((s) => s.name), undriven: all.filter((s) => s.kind === 'net' && !s.drivers.length && s.watch.length && !(this.ports.includes(s) && s.dir !== 'output')).map((s) => s.name), fights: [...this.fights], errors: this.errors, notes: this.notes, events: this.events };
    }
}

/** Reads and builds a design, at time 0 with everything settled. */
export function verilog(text, options = {}) { only('verilog', options, ['top', 'params', 'defines', 'seed', 'limit']); return new Design(text, options); }

/** Every combination of the inputs (at most 16 bits together) and what the outputs come to: rows { a, b, y }. */
export function truthTable(design, inputs, outputs) {
    const sizes = inputs.map((n) => design.find(n).s.w), total = sizes.reduce((a, b) => a + b, 0);
    if (total > 16) fail('input', `a truth table of ${total} input bits is too long`);
    return Array.from({ length: 1 << total }, (_, code) => { const row = {}; let at = total; inputs.forEach((n, i) => { at -= sizes[i]; row[n] = (code >> at) & ((1 << sizes[i]) - 1); }); design.set(row); for (const n of outputs) row[n] = design.get(n); return row; });
}
