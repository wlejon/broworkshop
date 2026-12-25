// lib/model/logic/compile.js — a Verilog tree built into signals, and its
// expressions and statements into functions. A statement that never waits is one
// plain function; one that does is a generator that yields what it waits for.

import { ModelError, fail } from "../errors.js";
import { BINARY, X1, both, compare, either, extend, invert, mask, matches, merge, negate, never, pow, reduce, shift, truth, unknown } from "./bits.js";
import { formatted } from "./format.js";

const wrong = (at, message, kind = 'structure') => fail(kind, `line ${at.line}: ${message}`, { line: at.line });
const ARITH = new Set(['+', '-', '*', '/', '%', '&', '|', '^', '~^']), LOOPS = 1e7;

class Scope {
    constructor(name, module, parent, whole) { this.name = name; this.module = module; this.parent = parent; this.whole = whole; this.entries = new Map(); }
    full(n) { return this.name ? `${this.name}.${n}` : n; }
    look(n) { for (let s = this; s; s = s.whole ? null : s.parent) { const e = s.entries.get(n); if (e) return e; } return null; }
    find(path) {
        let e = this.look(path[0]);
        // A path may start at an instance above.
        for (let s = this; !e && path.length > 1 && s; s = s.parent) e = s.entries.get(path[0]) || null;
        for (let k = 1; e && k < path.length; k++) e = e.scope ? e.scope.entries.get(path[k]) : null;
        return e || null;
    }
}

export class Compiler {
    constructor(sim) { this.sim = sim; this.reading = null; this.depth = 0; }

    /** The top module, wholly built, its processes ready to start. */
    build(m, params) {
        this.joins = []; this.bodies = [];
        const given = new Map(Object.entries(params).map(([k, v]) => [k, { w: 32, s: true, a: BigInt.asUintN(32, BigInt(v)), b: 0n }]));
        const top = this.module(m, '', null, given);
        for (const f of this.joins) f();
        for (const f of this.bodies) f();
        return top;
    }

    // --- the hierarchy ------------------------------------------------------------------------

    module(m, name, parent, given) {
        if (++this.depth > 200) wrong(m, `${m.name} is made of itself`);
        const sc = new Scope(name, m.name, parent, true);
        for (const k of given.keys()) if (!m.items.some((x) => x.k === 'param' && !x.local && x.name === k)) fail('input', `module ${m.name} has no param ${k}`, { component: name || m.name });
        this.items(m.items, sc, given);
        for (const p of m.ports) { const e = sc.entries.get(p); if (!e || !e.sig || !e.sig.dir) wrong(m, `the port ${p} of ${m.name} is not declared input, output or inout`); }
        this.depth--;
        return sc;
    }

    items(items, sc, given) {
        for (const x of items) if (x.k === 'function' || x.k === 'task') sc.entries.set(x.name, { routine: x, sc, made: null });
        items.forEach((x, k) => {
            switch (x.k) {
                case 'param': {
                    const own = !x.local && given && given.get(x.name), r = x.range ? this.range(x.range, sc) : null, v = own || this.constant(x.e, sc), w = r ? Math.abs(r[0] - r[1]) + 1 : v.w;
                    sc.entries.set(x.name, { param: { ...extend(v, v.w, v.s, w), w, s: r ? x.signed : v.s || x.signed } });
                    break;
                }
                case 'decl': this.declare(x, sc, true); break;
                case 'assign': this.bodies.push(() => { this.implicit(x.lv, sc); this.drive(x.lv, x.e, sc, x.delay); }); break;
                case 'gate': this.bodies.push(() => this.gate(x, sc)); break;
                case 'always': case 'initial': this.bodies.push(() => this.process(x, sc)); break;
                case 'instance': this.instance(x, sc); break;
                case 'genif': { const g = truth(this.constant(x.c, sc)) === 1 ? x.a : x.b; if (g) this.generate(g, sc, g.name, null); break; }
                case 'genfor': {
                    let v = this.constant(x.from, sc);
                    const label = x.body.name || `gen${k}`;
                    for (let n = 0; ; n++) {
                        if (n > 65536) wrong(x, 'the generate loop does not end');
                        const at = new Scope(sc.name, sc.module, sc, false);
                        at.entries.set(x.v, { param: { w: 32, s: true, a: v.a, b: v.b } });
                        if (truth(this.constant(x.c, at)) !== 1) break;
                        this.generate(x.body, at, `${label}[${Number(v.a)}]`, sc);
                        v = this.constant(x.step, at);
                    }
                    break;
                }
                default:
            }
        });
    }
    generate(g, sc, label, home) {
        const inner = new Scope(label ? sc.full(label) : sc.name, sc.module, sc, false);
        if (label) (home || sc).entries.set(label, { scope: inner });
        this.items(g.items, inner, null);
    }

    range(r, sc) { return [this.whole(r.m, sc), this.whole(r.l, sc)]; }
    /** A constant expression as a number. */
    whole(e, sc) { const v = this.constant(e, sc); if (v.b) wrong(e, 'a constant is wanted here, not x'); return Number(v.s ? BigInt.asIntN(v.w, v.a) : v.a); }
    constant(e, sc) {
        const before = this.reading, reads = this.reading = new Set();
        const { w, s } = this.size(e, sc), v = this.expr(e, sc, w, s)();
        this.reading = before;
        for (const r of reads) wrong(e, `a constant is wanted here, and ${r.name} is not one`);
        return { a: v.a, b: v.b, w, s };
    }

    declare(x, sc, inModule) {
        if (x.kind === 'genvar') return null;
        const old = sc.entries.get(x.name);
        // A port may be declared twice: input or output, then its kind.
        if (old && !(old.sig && old.sig.dir && !x.dir && inModule)) wrong(x, `${x.name} is declared twice`);
        const [m, l] = x.range ? this.range(x.range, sc) : x.kind === 'integer' ? [31, 0] : old ? [old.sig.msb, old.sig.lsb] : [0, 0], dims = x.dims ? this.range(x.dims, sc) : null, kind = x.kind === 'reg' || x.kind === 'integer' ? 'reg' : x.kind === 'logic' && x.dir !== 'input' && x.dir !== 'inout' ? 'logic' : 'net';
        const sig = this.sim.signal(sc.full(x.name), kind, Math.abs(m - l) + 1, x.signed || !!(old && old.sig.s), m, l, dims);
        sig.dir = x.dir || (old ? old.sig.dir : null);
        sc.entries.set(x.name, { sig });
        if (x.kind === 'supply0' || x.kind === 'supply1') sig.driver()({ a: x.kind === 'supply1' ? mask(sig.w) : 0n, b: 0n }, 0, sig.w);
        if (x.init && inModule) { if (kind === 'net') this.bodies.push(() => this.drive({ k: 'id', path: [x.name], line: x.line }, x.init, sc, null)); else this.bodies.unshift(() => { const v = this.assigned(x.init, sc, sig.w)(); sig.write(v.a, v.b); }); }
        return sig;
    }
    /** A plain name not declared, where a net is meant, is a wire of one bit. */
    implicit(e, sc) {
        if (!e || e.k !== 'id' || e.path.length > 1 || sc.look(e.path[0])) return;
        let home = sc;
        while (!home.whole) home = home.parent;
        this.sim.notes.push(`line ${e.line}: ${e.path[0]} is not declared; taken as a wire of one bit`);
        home.entries.set(e.path[0], { sig: this.sim.signal(home.full(e.path[0]), 'net', 1, false, 0, 0, null) });
    }

    instance(x, sc) {
        const m = this.sim.modules.get(x.type) || wrong(x, `there is no module ${x.type}`), open = m.items.filter((p) => p.k === 'param' && !p.local), given = new Map();
        x.params.forEach((p, k) => { const n = p.name || (open[k] || wrong(x, `${m.name} has ${open.length} params`)).name; if (p.e) given.set(n, this.constant(p.e, sc)); });
        const name = sc.full(x.name), inner = this.module(m, name, sc, given), named = x.ports.some((p) => p.name || p.all), wires = new Map();
        if (sc.entries.has(x.name)) wrong(x, `${x.name} is declared twice`);
        sc.entries.set(x.name, { scope: inner });
        if (!named && x.ports.length > m.ports.length) wrong(x, `${x.name} is given ${x.ports.length} ports; ${m.name} has ${m.ports.length}`);
        x.ports.forEach((p, k) => { if (p.all) { for (const n of m.ports) if (!wires.has(n)) wires.set(n, { k: 'id', path: [n], line: x.line }); return; } const n = p.name || m.ports[k]; if (!m.ports.includes(n)) wrong(x, `${m.name} has no port ${n}; there are ${m.ports.join(', ')}`); wires.set(n, p.e); });
        for (const n of m.ports) {
            const e = wires.get(n), sig = inner.entries.get(n).sig;
            if (!e) { if (sig.dir === 'input') this.sim.notes.push(`${name}: its input ${n} is not connected`); continue; }
            if (sig.dir === 'inout') {
                this.joins.push(() => {
                    this.implicit(e, sc);
                    const o = e.k === 'id' ? sc.find(e.path) : null;
                    if (!o || !o.sig || o.sig.w !== sig.w) wrong(x, `the inout ${n} of ${name} must be joined to a whole net as wide as it is`);
                    inner.entries.set(n, { sig: o.sig }); this.sim.signals.set(sig.name, o.sig);
                });
                continue;
            }
            this.bodies.push(() => {
                this.implicit(e, sc);
                const w = this.size(e, sc).w;
                if (w !== sig.w && e.k !== 'num') this.sim.notes.push(`${name}: its port ${n} has ${sig.w} bits and is joined to ${w}`);
                if (sig.dir === 'input') this.tie(this.sink({ k: 'sig', sig }), this.assigned(e, sc, sig.w), sig.w, this.readsOf(() => this.assigned(e, sc, sig.w)), null);
                else { const put = this.target(e, sc), W = Math.max(w, sig.w); this.tie(put, () => extend(sig, sig.w, sig.s, W), w, new Set([sig]), null); }
            });
        }
    }

    // --- nets --------------------------------------------------------------------------------------

    readsOf(f) { const before = this.reading, reads = this.reading = new Set(); f(); this.reading = before; if (before) for (const r of reads) before.add(r); return reads; }

    /** Keeps put() supplied with f() as what it reads changes. */
    tie(put, f, w, reads, delay) {
        const { sim } = this;
        let due = false, turn = 0;
        const cut = () => { const v = f(); return { a: v.a & mask(w), b: v.b & mask(w) }; };
        const go = () => { due = false; if (!delay) { put(cut()); return; } const v = cut(), mine = ++turn; sim.later(delay, () => { if (mine === turn) put(v); }); };
        const wake = () => { if (!due) { due = true; sim.active.push(go); } };
        for (const r of reads) r.listen(wake);
        wake();
    }
    drive(lv, e, sc, delay) {
        const put = this.target(lv, sc), w = this.width(lv, sc), W = Math.max(w, this.size(e, sc).w);
        let f = null;
        const reads = this.readsOf(() => { f = this.assigned(e, sc, W); });
        this.tie(put, f, w, reads, delay ? this.whole(delay, sc) : 0);
    }
    /** put(v) of a net, a part of one, or several in { }. */
    target(lv, sc) {
        if (lv.k === 'cat') { const parts = lv.list.map((x) => ({ put: this.target(x, sc), w: this.width(x, sc) })); return (v) => { let at = 0n; for (let k = parts.length - 1; k >= 0; k--) { const p = parts[k]; p.put({ a: (v.a >> at) & mask(p.w), b: (v.b >> at) & mask(p.w) }); at += BigInt(p.w); } }; }
        const { sig, at, w } = this.fixed(lv, sc);
        if (sig.kind === 'reg') wrong(lv, `${sig.name} is a reg: a continuous assignment or an output needs a wire`);
        return this.sink({ k: 'sig', sig }, at, w);
    }
    sink({ sig }, at = 0, w = sig.w) { const put = sig.driver(); return (v) => put(v, at, w); }
    /** A part of a net whose place is known beforehand. */
    fixed(lv, sc) {
        const base = lv.k === 'id' ? lv : lv.of;
        if (!base || base.k !== 'id') wrong(lv, 'this cannot be driven');
        const sig = this.sig(base, sc);
        if (sig.mem) wrong(lv, `${sig.name} is a memory; only always and initial can write it`);
        if (lv.k === 'id') return { sig, at: 0, w: sig.w };
        const [i, w] = this.span(lv, sc, sig);
        return { sig, at: i, w };
    }
    /** A fixed selection as [lowest bit, width]. */
    span(e, sc, sig) {
        const bit = (n) => { const k = sig.bit(n); return k < 0 ? wrong(e, `${sig.name}[${n}] is outside [${sig.msb}:${sig.lsb}]`) : k; };
        if (e.k === 'sel') return [bit(this.whole(e.i, sc)), 1];
        if (e.k === 'part') { const p = bit(this.whole(e.m, sc)), q = bit(this.whole(e.l, sc)); if (p < q) wrong(e, `${sig.name}: the part is written the wrong way round`); return [q, p - q + 1]; }
        const w = this.whole(e.w, sc), i = this.whole(e.i, sc), p = bit(i), q = bit(e.up ? i + w - 1 : i - w + 1);
        return [Math.min(p, q), w];
    }

    gate(x, sc) {
        x.args.forEach((e) => this.implicit(e, sc));
        const g = x.gate, one = (e) => { const { w, s } = this.size(e, sc); return this.expr(e, sc, w, s); }, many = g === 'buf' || g === 'not', outs = many ? x.args.slice(0, -1) : x.args.slice(0, 1), ins = many ? x.args.slice(-1) : x.args.slice(1);
        if (!outs.length || !ins.length) wrong(x, `the ${g} wants an output and its inputs`);
        let fs = null;
        const reads = this.readsOf(() => { fs = ins.map(one); }), bit = (v) => ({ a: v.a & 1n, b: v.b & 1n }), op = { and: '&', nand: '&', or: '|', nor: '|', xor: '^', xnor: '^' }[g], flip = ['nand', 'nor', 'xnor', 'not'].includes(g);
        const clean = (v) => (v.b ? X1 : v);
        const f = op ? () => { let v = clean(bit(fs[0]())); for (let k = 1; k < fs.length; k++) v = BINARY[op](v, bit(fs[k]()), 1); return flip ? invert(v, 1) : v; }
            : many ? () => { const v = clean(bit(fs[0]())); return flip ? invert(v, 1) : v; }
                : () => { const on = truth(bit(fs[1]())), want = g === 'bufif1' ? 1 : 0; return on === 2 ? X1 : on === want ? clean(bit(fs[0]())) : { a: 0n, b: 1n }; };
        const d = x.delay ? this.whole(x.delay, sc) : 0;
        for (const o of outs) this.tie(this.target(o, sc), f, this.width(o, sc), reads, d);
    }

    // --- expressions -----------------------------------------------------------------------------------

    sig(e, sc) { const n = sc.find(e.path); if (!n) wrong(e, `${e.path.join('.')} is not declared`); return n.sig || wrong(e, `${e.path.join('.')} is not a signal`); }
    /** The word a selection is made in: { w, s, msb, lsb-aware bit(), read() } */
    base(e, sc) {
        if (e.k === 'id') {
            const n = sc.find(e.path);
            if (n && n.param) { const p = n.param; return { w: p.w, name: e.path.join('.'), msb: p.w - 1, lsb: 0, bit: (i) => (i >= 0 && i < p.w ? i : -1), read: () => p }; }
            const sig = this.sig(e, sc);
            if (sig.mem) wrong(e, `${sig.name} is a memory: a word of it is wanted, ${sig.name}[i]`);
            if (this.reading) this.reading.add(sig);
            return { w: sig.w, name: sig.name, msb: sig.msb, lsb: sig.lsb, bit: (i) => sig.bit(i), read: () => sig };
        }
        const mem = e.k === 'sel' && this.memory(e, sc);
        if (!mem) wrong(e, 'a selection from a selection is only for memories');
        if (this.reading) this.reading.add(mem);
        const at = this.index(e.i, sc), none = unknown(mem.w);
        return { w: mem.w, name: mem.name, msb: mem.msb, lsb: mem.lsb, bit: (i) => mem.bit(i), read: () => { const i = at(); return (i === null ? null : mem.mem[i - mem.first]) || none; } };
    }
    memory(e, sc) { if (e.of.k !== 'id') return null; const n = sc.find(e.of.path); return n && n.sig && n.sig.mem ? n.sig : null; }
    /** An index as a number, null where it is not known. */
    index(e, sc) { const { w, s } = this.size(e, sc), f = this.expr(e, sc, w, s); return () => { const v = f(); return v.b ? null : Number(s ? BigInt.asIntN(w, v.a) : v.a); }; }

    size(e, sc) {
        switch (e.k) {
            case 'num': return e;
            case 'str': return { w: Math.max(8, 8 * e.text.length), s: false };
            case 'id': { const n = sc.find(e.path) || wrong(e, `${e.path.join('.')} is not declared`); if (n.param) return n.param; return this.sig(e, sc); }
            case 'sel': { const m = this.memory(e, sc); return m ? { w: m.w, s: m.s } : { w: 1, s: false }; }
            case 'part': return { w: Math.abs(this.whole(e.m, sc) - this.whole(e.l, sc)) + 1, s: false };
            case 'run': return { w: this.whole(e.w, sc), s: false };
            case 'un': return e.op === '+' || e.op === '-' || e.op === '~' ? this.size(e.a, sc) : { w: 1, s: false };
            case 'bin': { if (ARITH.has(e.op)) { const a = this.size(e.a, sc), b = this.size(e.b, sc); return { w: Math.max(a.w, b.w), s: a.s && b.s }; } if (['<<', '>>', '<<<', '>>>', '**'].includes(e.op)) return this.size(e.a, sc); return { w: 1, s: false }; }
            case 'cond': { const a = this.size(e.a, sc), b = this.size(e.b, sc); return { w: Math.max(a.w, b.w), s: a.s && b.s }; }
            case 'cat': return { w: e.list.reduce((w, x) => w + this.size(x, sc).w, 0), s: false };
            case 'rep': return { w: this.whole(e.n, sc) * e.list.reduce((w, x) => w + this.size(x, sc).w, 0), s: false };
            case 'call': { const f = this.routine(e, sc, 'function'); return { w: f.out.w, s: f.out.s }; }
            case 'sys': switch (e.name) {
                case '$signed': return { w: this.size(this.arg(e), sc).w, s: true };
                case '$unsigned': return { w: this.size(this.arg(e), sc).w, s: false };
                case '$time': case '$stime': case '$realtime': return { w: 64, s: false };
                case '$urandom': case '$urandom_range': return { w: 32, s: false };
                case '$random': case '$clog2': case '$bits': return { w: 32, s: true };
                default: return wrong(e, `there is no function ${e.name}`, 'parse');
            }
            default: return wrong(e, 'this is no value');
        }
    }
    arg(e) { return e.args.length === 1 ? e.args[0] : wrong(e, `${e.name} takes one argument`); }
    width(lv, sc) { return lv.k === 'cat' ? lv.list.reduce((w, x) => w + this.width(x, sc), 0) : this.size(lv, sc).w; }
    /** e as it is assigned to something w wide: worked out at the wider of the two. */
    assigned(e, sc, w) { const z = this.size(e, sc); return this.expr(e, sc, Math.max(w, z.w), z.s); }

    /** A function giving e's value at width W, signed as its surroundings are. */
    expr(e, sc, W, S) {
        const own = (x) => { const z = this.size(x, sc); return this.expr(x, sc, z.w, z.s); };
        switch (e.k) {
            case 'num': { const v = extend(e, e.w, S, W); return () => v; }
            case 'str': { let a = 0n; for (const c of e.text) a = (a << 8n) | BigInt(c.charCodeAt(0) & 255); const v = { a: a & mask(W), b: 0n }; return () => v; }
            case 'id': {
                const n = sc.find(e.path);
                if (n && n.param) { const v = extend(n.param, n.param.w, S, W); return () => v; }
                const { w, read } = this.base(e, sc);
                return W === w ? read : () => extend(read(), w, S, W);
            }
            case 'sel': {
                if (this.memory(e, sc)) { const m = this.base(e, sc); return W === m.w ? m.read : () => extend(m.read(), m.w, S, W); }
                const b = this.base(e.of, sc), i = this.index(e.i, sc);
                return () => { const n = i(), k = n === null ? -1 : b.bit(n); if (k < 0) return X1; const v = b.read(), at = BigInt(k); return { a: (v.a >> at) & 1n, b: (v.b >> at) & 1n }; };
            }
            case 'part': { const b = this.base(e.of, sc), [at, w] = this.span(e, sc, b), k = BigInt(at), m = mask(w); return () => { const v = b.read(); return { a: (v.a >> k) & m, b: (v.b >> k) & m }; }; }
            case 'run': {
                const b = this.base(e.of, sc), i = this.index(e.i, sc), w = this.whole(e.w, sc), m = mask(w), none = unknown(w);
                return () => { const n = i(); if (n === null) return none; const p = b.bit(n), q = b.bit(e.up ? n + w - 1 : n - w + 1); if (p < 0 || q < 0) return none; const k = BigInt(Math.min(p, q)), v = b.read(); return { a: (v.a >> k) & m, b: (v.b >> k) & m }; };
            }
            case 'un': {
                if (e.op === '+' || e.op === '-' || e.op === '~') { const f = this.expr(e.a, sc, W, S); return e.op === '+' ? f : e.op === '-' ? () => negate(f(), W) : () => invert(f(), W); }
                const f = own(e.a), { w } = this.size(e.a, sc);
                return e.op === '!' ? () => never(f()) : () => reduce(e.op, f(), w);
            }
            case 'bin': {
                const op = e.op;
                if (ARITH.has(op)) { const f = this.expr(e.a, sc, W, S), g = this.expr(e.b, sc, W, S), h = BINARY[op]; return () => h(f(), g(), W, S); }
                if (op === '&&' || op === '||') { const f = own(e.a), g = own(e.b); return op === '&&' ? () => both(f(), g()) : () => either(f(), g()); }
                if (op === '**') { const f = this.expr(e.a, sc, W, S), g = own(e.b), z = this.size(e.b, sc); return () => pow(f(), g(), W, S, z.s, z.w); }
                if (['<<', '>>', '<<<', '>>>'].includes(op)) { const f = this.expr(e.a, sc, W, S), g = own(e.b); return () => shift(op, f(), g(), W, S); }
                const a = this.size(e.a, sc), b = this.size(e.b, sc), w = Math.max(a.w, b.w), s = a.s && b.s, f = this.expr(e.a, sc, w, s), g = this.expr(e.b, sc, w, s);
                return () => compare(op, f(), g(), w, s);
            }
            case 'cond': { const c = own(e.c), f = this.expr(e.a, sc, W, S), g = this.expr(e.b, sc, W, S); return () => { const t = truth(c()); return t === 1 ? f() : t === 0 ? g() : merge(f(), g(), W); }; }
            case 'cat': case 'rep': {
                const parts = e.list.map((x) => ({ f: own(x), w: BigInt(this.size(x, sc).w) })), n = e.k === 'rep' ? this.whole(e.n, sc) : 1;
                return () => { let a = 0n, b = 0n; for (const p of parts) { const v = p.f(); a = (a << p.w) | v.a; b = (b << p.w) | v.b; } if (n !== 1) { let w = 0n, A = 0n, B = 0n; for (const p of parts) w += p.w; for (let k = 0; k < n; k++) { A = (A << w) | a; B = (B << w) | b; } return { a: A, b: B }; } return { a, b }; };
            }
            case 'call': { const run = this.call(e, sc, 'function'), f = this.routine(e, sc, 'function').out; return () => { run(); return extend(f, f.w, S, W); }; }
            case 'sys': return this.system(e, sc, W, S);
            default: return wrong(e, 'this is no value');
        }
    }
    system(e, sc, W, S) {
        const { sim } = this, num = (f, w, s) => () => extend({ a: BigInt.asUintN(w, BigInt(f())), b: 0n }, w, s && S, W);
        switch (e.name) {
            case '$signed': case '$unsigned': { const x = this.arg(e), z = this.size(x, sc), f = this.expr(x, sc, z.w, z.s); return () => extend(f(), z.w, S, W); }
            case '$random': return num(() => sim.random.rng.uint32() | 0, 32, true);
            case '$urandom': return num(() => sim.random.rng.uint32(), 32, false);
            case '$urandom_range': { const f = e.args.map((x) => this.index(x, sc)); return num(() => { const a = f[0](), b = f[1] ? f[1]() : 0; return sim.random.whole(Math.min(a, b), Math.max(a, b)); }, 32, false); }
            case '$clog2': { const f = this.index(this.arg(e), sc); return num(() => { const n = f(); let k = 0; while (2 ** k < n) k++; return k; }, 32, true); }
            case '$bits': { const { w } = this.size(this.arg(e), sc); return num(() => w, 32, true); }
            case '$time': case '$stime': case '$realtime': return num(() => sim.time, 64, false);
            default: return wrong(e, `there is no function ${e.name}`, 'parse');
        }
    }

    // --- functions and tasks ------------------------------------------------------------------------------

    /** Built at its first use: { scope, args, out, reads, run, waits }. */
    routine(e, sc, kind) {
        const n = sc.find([e.name]);
        if (!n || !n.routine || n.routine.k !== kind) wrong(e, `there is no ${kind} ${e.name}`);
        if (n.made) return n.made;
        const r = n.routine, inner = new Scope(n.sc.full(r.name), n.sc.module, n.sc, false), made = n.made = { args: [], out: null, reads: new Set(), run: null, waits: false, busy: false };
        if (kind === 'function') { const [m, l] = r.range ? this.range(r.range, n.sc) : [0, 0]; made.out = this.sim.signal(inner.full(r.name), 'reg', Math.abs(m - l) + 1, r.signed, m, l, null); inner.entries.set(r.name, { sig: made.out }); }
        const locals = new Set(made.out ? [made.out] : []);
        for (const a of r.args) { const sig = this.declare({ ...a, kind: a.kind === 'integer' ? 'integer' : 'reg', dir: null }, inner, false); locals.add(sig); made.args.push({ sig, dir: a.dir }); }
        for (const d of r.decls) locals.add(this.declare(d, inner, false));
        made.waits = this.waits(r.body, inner);
        if (kind === 'function' && made.waits) wrong(r, `the function ${r.name} waits; only a task can`);
        const before = this.reading;
        this.reading = made.reads;
        made.run = made.waits ? this.slow(r.body, inner) : this.fast(r.body, inner);
        this.reading = before;
        for (const s of locals) made.reads.delete(s);
        return made;
    }
    call(e, sc, kind) {
        const r = this.routine(e, sc, kind);
        if (e.args.length !== r.args.length) wrong(e, `${e.name} takes ${r.args.length} arguments, not ${e.args.length}`);
        const ins = [], outs = [];
        r.args.forEach(({ sig, dir }, k) => { if (dir !== 'output') ins.push({ sig, f: this.assigned(e.args[k], sc, sig.w) }); if (dir === 'output' || dir === 'inout') outs.push({ sig, w: this.width(e.args[k], sc), aim: this.aim(e.args[k], sc) }); });
        if (this.reading) for (const s of r.reads) this.reading.add(s);
        const enter = () => { if (r.busy) wrong(e, `${e.name} calls itself, or is called while it runs, which is not supported`); const v = ins.map((x) => x.f()); ins.forEach((x, k) => x.sig.write(v[k].a & mask(x.sig.w), v[k].b & mask(x.sig.w))); r.busy = true; }, leave = () => { r.busy = false; for (const o of outs) o.aim()(extend(o.sig, o.sig.w, o.sig.s, Math.max(o.w, o.sig.w))); };
        if (!r.waits) return () => { enter(); r.run(); leave(); };
        return function* () { enter(); yield* r.run(); leave(); };
    }

    // --- statements -------------------------------------------------------------------------------------------

    /** Where an assignment goes: aim() fixes the indices and gives put(v). */
    aim(lv, sc) {
        if (lv.k === 'cat') {
            const parts = lv.list.map((x) => ({ aim: this.aim(x, sc), w: this.width(x, sc) }));
            return () => { const puts = parts.map((p) => p.aim()); return (v) => { let at = 0n; for (let k = parts.length - 1; k >= 0; k--) { const m = mask(parts[k].w); puts[k]({ a: (v.a >> at) & m, b: (v.b >> at) & m }); at += BigInt(parts[k].w); } }; };
        }
        const variable = (sig) => (sig.kind === 'net' ? wrong(lv, `${sig.name} is a wire: only a reg can be assigned in always, initial and tasks`) : sig);
        if (lv.k === 'id') { const sig = variable(this.sig(lv, sc)), m = mask(sig.w); if (sig.mem) wrong(lv, `${sig.name} is a memory: one word of it at a time`); const put = (v) => sig.write(v.a & m, v.b & m); return () => put; }
        const into = lv.of, word = into.k === 'sel' ? this.memory(into, sc) : null, sig = variable(word || this.sig(into, sc)), nothing = () => {};
        if (lv.k === 'sel' && sig.mem && !word) { const i = this.index(lv.i, sc), m = mask(sig.w); return () => { const n = i(); return n === null ? nothing : (v) => sig.store(n - sig.first, { a: v.a & m, b: v.b & m }); }; }
        if (sig.mem && !word) wrong(lv, `${sig.name} is a memory: one word of it at a time`);
        const row = word ? this.index(into.i, sc) : null, w = this.width(lv, sc);
        let place;
        if (lv.k === 'sel') { const i = this.index(lv.i, sc); place = () => { const n = i(); return n === null ? -1 : sig.bit(n); }; } else if (lv.k === 'part') { const [at] = this.span(lv, sc, sig); place = () => at; } else { const i = this.index(lv.i, sc); place = () => { const n = i(); if (n === null) return -1; const p = sig.bit(n), q = sig.bit(lv.up ? n + w - 1 : n - w + 1); return p < 0 || q < 0 ? -1 : Math.min(p, q); }; }
        return () => {
            const k = place(), r = row ? row() : 0;
            if (k < 0 || r === null) return nothing;
            const at = BigInt(k), m = mask(w) << at;
            return (v) => { const old = word ? sig.mem[r - sig.first] : sig; if (!old) return; const a = (old.a & ~m) | ((v.a << at) & m), b = (old.b & ~m) | ((v.b << at) & m); if (word) sig.store(r - sig.first, { a, b }); else sig.write(a, b); };
        };
    }

    waits(s, sc) {
        if (!s) return false;
        switch (s.k) {
            case 'delay': case 'at': case 'wait': return true;
            case 'set': return !s.nb && (!!s.delay || !!s.on);
            case 'block': return s.list.some((x) => this.waits(x, sc));
            case 'if': return this.waits(s.a, sc) || this.waits(s.b, sc);
            case 'case': return s.items.some((x) => this.waits(x.body, sc));
            case 'for': case 'while': case 'repeat': return this.waits(s.body, sc);
            case 'forever': if (!this.waits(s.body, sc)) wrong(s, 'this forever never waits: put a # or an @ in it'); return true;
            case 'task': return this.routine(s, sc, 'task').waits;
            default: return false;
        }
    }
    /** The scope of a block's own variables. */
    inside(s, sc) { if (!s.decls.length) return sc; const n = `${s.name || 'block'}@${s.line}`, inner = new Scope(sc.full(n), sc.module, sc, false); for (const d of s.decls) { const sig = this.declare(d, inner, false); if (d.init) { const v = this.assigned(d.init, sc, sig.w)(); sig.write(v.a & mask(sig.w), v.b & mask(sig.w)); } } return inner; }
    test(e, sc) { const { w, s } = this.size(e, sc), f = this.expr(e, sc, w, s); return () => truth(f()) === 1; }

    choice(s, sc) {
        const all = [s.e, ...s.items.flatMap((x) => x.on || [])].map((e) => this.size(e, sc)), w = Math.max(...all.map((z) => z.w)), signed = all.every((z) => z.s), f = this.expr(s.e, sc, w, signed), rows = s.items.map((x) => (x.on ? x.on.map((e) => this.expr(e, sc, w, signed)) : null)), other = rows.indexOf(null);
        return () => { const v = f(); for (let k = 0; k < rows.length; k++) if (rows[k]) for (const g of rows[k]) if (matches(s.kind, v, g())) return k; return other; };
    }

    /** A statement that never waits, as a function. */
    fast(s, sc) {
        const { sim } = this;
        if (!s) return () => {};
        switch (s.k) {
            case 'none': return () => {};
            case 'block': { const inner = this.inside(s, sc), list = s.list.map((x) => this.fast(x, inner)), n = list.length; return n === 1 ? list[0] : () => { for (let k = 0; k < n; k++) list[k](); }; }
            case 'set': {
                const aim = this.aim(s.lv, sc), f = this.assigned(s.e, sc, this.width(s.lv, sc));
                if (!s.nb) return () => { const v = f(); aim()({ a: v.a, b: v.b }); };
                if (s.on) wrong(s, 'an event within a <= is not read');
                const d = s.delay ? this.whole(s.delay, sc) : 0;
                return () => { const v = f(), put = aim(), held = { a: v.a, b: v.b }; if (d) sim.later(d, () => put(held), 'nba'); else sim.nba.push(() => put(held)); };
            }
            case 'if': { const c = this.test(s.c, sc), a = this.fast(s.a, sc), b = this.fast(s.b, sc); return () => { if (c()) a(); else b(); }; }
            case 'case': { const which = this.choice(s, sc), list = s.items.map((x) => this.fast(x.body, sc)); return () => { const k = which(); if (k >= 0) list[k](); }; }
            case 'for': { const a = this.fast(s.a, sc), c = this.test(s.c, sc), b = this.fast(s.b, sc), body = this.fast(s.body, sc); return () => { let n = 0; for (a(); c(); b()) { if (++n > LOOPS) wrong(s, 'this loop does not end', 'diverged'); body(); } }; }
            case 'while': { const c = this.test(s.c, sc), body = this.fast(s.body, sc); return () => { let n = 0; while (c()) { if (++n > LOOPS) wrong(s, 'this loop does not end', 'diverged'); body(); } }; }
            case 'repeat': { const c = this.index(s.c, sc), body = this.fast(s.body, sc); return () => { for (let k = c() || 0; k > 0; k--) body(); }; }
            case 'task': return this.call(s, sc, 'task');
            case 'do': return this.command(s, sc);
            default: return wrong(s, 'this cannot stand here');
        }
    }

    /** A statement that waits, as a generator: it yields { dt } or { on: [events] } or { until: condition, reads }. */
    slow(s, sc) {
        if (!this.waits(s, sc)) { const f = this.fast(s, sc); return function* () { f(); }; }
        switch (s.k) {
            case 'block': { const inner = this.inside(s, sc), list = s.list.map((x) => (this.waits(x, inner) ? { g: this.slow(x, inner) } : { f: this.fast(x, inner) })); return function* () { for (const x of list) if (x.f) x.f(); else yield* x.g(); }; }
            case 'delay': { const d = this.index(s.d, sc), g = this.slow(s.body, sc); return function* () { yield { dt: d() || 0 }; yield* g(); }; }
            case 'at': {
                let g = null, on;
                if (s.on) { on = this.events(s.on, sc); g = this.slow(s.body, sc); } else { const reads = this.readsOf(() => { g = this.slow(s.body, sc); }); on = [...reads].map((r) => ({ edge: null, reads: [r], f: null })); if (!on.length) wrong(s, 'this @* reads nothing, so it never runs'); }
                return function* () { yield { on }; yield* g(); };
            }
            case 'wait': { let c = null; const reads = this.readsOf(() => { c = this.test(s.c, sc); }), g = this.slow(s.body, sc); return function* () { while (!c()) yield { on: [...reads].map((r) => ({ edge: null, reads: [r], f: null })) }; yield* g(); }; }
            case 'set': { const aim = this.aim(s.lv, sc), f = this.assigned(s.e, sc, this.width(s.lv, sc)), d = s.delay ? this.index(s.delay, sc) : null, on = s.on ? this.events(s.on, sc) : null; return function* () { const v = f(), held = { a: v.a, b: v.b }; yield on ? { on } : { dt: d() || 0 }; aim()(held); }; }
            case 'if': { const c = this.test(s.c, sc), a = this.slow(s.a, sc), b = s.b ? this.slow(s.b, sc) : null; return function* () { if (c()) yield* a(); else if (b) yield* b(); }; }
            case 'case': { const which = this.choice(s, sc), list = s.items.map((x) => this.slow(x.body, sc)); return function* () { const k = which(); if (k >= 0) yield* list[k](); }; }
            case 'for': { const a = this.fast(s.a, sc), c = this.test(s.c, sc), b = this.fast(s.b, sc), g = this.slow(s.body, sc); return function* () { for (a(); c(); b()) yield* g(); }; }
            case 'while': { const c = this.test(s.c, sc), g = this.slow(s.body, sc); return function* () { while (c()) yield* g(); }; }
            case 'repeat': { const c = this.index(s.c, sc), g = this.slow(s.body, sc); return function* () { for (let k = c() || 0; k > 0; k--) yield* g(); }; }
            case 'forever': { const g = this.slow(s.body, sc); return function* () { for (;;) yield* g(); }; }
            case 'task': return this.call(s, sc, 'task');
            default: return wrong(s, 'this cannot stand here');
        }
    }

    events(list, sc) { return list.map(({ edge, e }) => { let f = null; const { w, s } = this.size(e, sc), reads = this.readsOf(() => { f = this.expr(e, sc, w, s); }); if (!reads.size) wrong(e, 'this event reads nothing, so it never comes'); return { edge, reads: [...reads], f }; }); }

    /** Calls fire() when one of the events comes; gives back how to stop. `busy()` true makes it look away. */
    heed(on, fire, busy = null) {
        const offs = [];
        for (const { edge, reads, f } of on) {
            const now = () => { const v = f(); return edge ? ((v.b & 1n) ? 2 : Number(v.a & 1n)) : { a: v.a, b: v.b }; };
            let old = f ? now() : null;
            const look = () => {
                if (f) {
                    const v = now(), was = old;
                    old = v;
                    if (edge === 'posedge' ? !((was === 0 && v !== 0) || (was === 2 && v === 1)) : edge === 'negedge' ? !((was === 1 && v !== 1) || (was === 2 && v === 0)) : v.a === was.a && v.b === was.b) return;
                }
                if (!busy || !busy()) fire();
            };
            for (const r of reads) { r.listen(look); offs.push(() => r.unlisten(look)); }
        }
        return () => { for (const f of offs) f(); };
    }

    process(x, sc) {
        const { sim } = this, s = x.body;
        if (x.k === 'initial') { this.spawn(this.slow(s, sc)); return; }
        const star = x.comb || (s.k === 'at' && !s.on), body = x.comb ? s : s.k === 'at' ? s.body : null;
        if (body && !this.waits(body, sc)) {
            // The common kind: it only waits at its top, so it is one function called by its events.
            let run = null, on = null;
            if (star) { const reads = this.readsOf(() => { run = this.fast(body, sc); }); on = [...reads].map((r) => ({ edge: null, reads: [r], f: null })); } else { on = this.events(s.on, sc); run = this.fast(body, sc); }
            let due = false, busy = false;
            const go = () => { due = false; busy = true; try { run(); } finally { busy = false; } }, fire = () => { if (!due) { due = true; sim.active.push(go); } };
            this.heed(on, fire, () => busy);
            if (x.comb) fire();
            return;
        }
        if (x.comb) wrong(x, 'an always_comb cannot wait');
        if (!this.waits(s, sc)) wrong(x, 'this always never waits: give it an @( ) or a #');
        const g = this.slow(s, sc);
        this.spawn(function* () { for (;;) yield* g(); });
    }
    spawn(body) {
        const { sim } = this, g = body();
        const step = () => {
            const r = g.next();
            if (r.done) return;
            if (r.value.on) { let off = null, gone = false; off = this.heed(r.value.on, () => { if (gone) return; gone = true; off(); sim.active.push(step); }); } else sim.later(r.value.dt, step);
        };
        sim.active.push(step);
    }

    /** $display and the like. */
    command(s, sc) {
        const { sim } = this, args = () => s.args.map((e) => { if (e.k === 'str') return () => ({ text: e.text }); const { w, s: signed } = this.size(e, sc), f = this.expr(e, sc, w, signed); return () => ({ v: f(), w, s: signed }); });
        const before = this.reading;
        // What is only shown does not wake an @*.
        this.reading = null;
        try {
            switch (s.name) {
                case '$display': case '$write': case '$strobe': case '$monitor': case '$error': case '$fatal': {
                    const list = args(), text = () => formatted(list.map((f) => f()), sc, sim.time);
                    if (s.name === '$strobe') return () => { sim.ends.push(() => sim.print(`${text()}\n`)); };
                    if (s.name === '$monitor') return () => { sim.monitor = text; sim.monitored = null; };
                    if (s.name === '$write') return () => sim.print(text());
                    if (s.name === '$display') return () => sim.print(`${text()}\n`);
                    return () => { sim.errors++; sim.print(`ERROR at ${sim.time}: ${text()}\n`); if (s.name === '$fatal') sim.finished = true; };
                }
                case '$finish': case '$stop': return () => { sim.finished = true; };
                case '$dumpfile': case '$dumpvars': case '$timeformat': return () => {};
                default: return wrong(s, `there is no task ${s.name}`, 'parse');
            }
        } catch (e) { if (e instanceof ModelError && !e.component) e.component = sc.name || sc.module; throw e; } finally { this.reading = before; }
    }
}
