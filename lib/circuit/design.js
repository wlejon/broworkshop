// lib/circuit/design.js — a circuit as what is in it and what is joined: parts with values, nets by name,
// supplies, and circuits within it. From text or by calls; both make the same Design.
//
//   const d = design(`
//     title 3.3 V with a light
//     supply VIN 5V                 # a net that is fed from outside, and its voltage
//     J1 screw-2     VIN GND        # a name, a part, then its nets in the order of its pins
//     U1 AMS1117-3.3 IN=VIN OUT=3V3 GND=GND     # or by the pins' names or numbers
//     C1 10u         VIN GND  fp=0805 V=16
//     R1 330         3V3 led        # a value alone: R, C and L say what it is
//     D1 LED-red     led GND
//   `);
//   d.add('R2', '4k7', ['3V3', 'sense'], { fp: '0603' });
//
// A circuit within it, whose nets are its own but for its ports, the ground and the supplies said before it is placed:
//
//     sub lowpass in out
//       R1 1k  in out
//       C1 100n out GND
//     end
//     X1 lowpass in=audio out=clean                                          # X1_R1, X1_C1
//
// `PB3=nc` says that a pin is left open on purpose, `nc=*` that all pins not named are.

import { KIND, partNamed, partNames } from './parts.js';
import { mark, show, value } from './units.js';

export class CircuitError extends Error {
    constructor(message, { line = 0, ref = '', net = '' } = {}) { super(message); this.name = 'CircuitError'; this.line = line; this.ref = ref; this.net = net; }
}
const fail = (message, detail) => { throw new CircuitError(message, detail); };

/** Nets that are the ground whatever else is said. */
export const isGround = (net) => /^(0|[ADP]?GND)$/i.test(net);
const netName = (n) => (String(n) === '0' ? 'GND' : String(n));

const OPTIONS = {
    fp: 'the case', V: 'the highest voltage it stands', W: 'the heat it stands', tol: 'the tolerance, 1%', esr: 'a series resistance', at: 'its place on the board, 12,8', turn: '0, 90, 180 or 270',
    side: 'top or bottom', closed: 'whether a button is pressed', wiper: 'where a potentiometer stands, 0 to 1', load: 'the current a chip takes', note: 'for the parts list', maker: "the maker's number",
};

/** One part in a design. */
export class Part {
    constructor(ref, def, options = {}) {
        const { value: v = null, ...rest } = options;
        for (const k in rest) if (!OPTIONS[k]) fail(`${ref}: there is no option '${k}'; there are ${Object.keys(OPTIONS).join(', ')}`, { ref });
        this.ref = ref; this.def = def; this.value = v; this.options = rest;
        this.nets = new Map(); this.open = new Set();
    }
    get kind() { return this.def.kind; }
    get pins() { return this.def.pins; }
    get fp() { return this.options.fp || this.def.fp; }
    /** What stands beside it on a drawing. */
    get label() { return this.def.unit && this.value !== null ? mark(this.value, this.def.unit) : this.def.unit ? '' : this.def.name; }
    /** What it is in a parts list. */
    get text() { return this.def.unit && this.value !== null ? `${show(this.value, this.def.unit)} ${this.def.say}` : `${this.def.name}, ${this.def.say}`; }
    /** The pins of a name or a number. */
    find(name) {
        const byNumber = this.pins.filter((p) => p.n === String(name));
        if (byNumber.length) return byNumber;
        const exact = this.pins.filter((p) => p.name === name);
        return exact.length ? exact : this.pins.filter((p) => p.name.toLowerCase() === String(name).toLowerCase());
    }
    /** The net at a pin, by its name or number; null where nothing is joined. */
    net(name) { const [p] = this.find(name); if (!p) fail(`${this.ref} has no pin '${name}': ${this.pins.map((q) => (q.name === q.n ? q.n : `${q.n} ${q.name}`)).join(', ')}`, { ref: this.ref }); return this.nets.get(p.n) ?? null; }
    get virtual() { return !!this.def.virtual; }
}

export class Design {
    constructor({ title = '' } = {}) { this.title = title; this.parts = new Map(); this.supplies = new Map(); this.subs = new Map(); this.names = new Set(); }

    /**
     * Adds a part: `what` is a part's name, a value ('4k7', 4700), or a circuit defined here. `nets` is a list in the
     * order of the pins (null for none) or { pin: net }, with 'nc' for a pin left open on purpose.
     */
    add(ref, what, nets = [], options = {}) {
        if (!/^[A-Za-z]\w*$/.test(ref)) fail(`'${ref}' is not a name for a part: letters, then a number, as R1`, { ref });
        if (this.parts.has(ref) || [...this.parts.keys()].some((k) => k.startsWith(`${ref}_`) && this.subs.has(what))) fail(`There are two parts called ${ref}`, { ref });
        if (this.subs.has(what)) return this.place(ref, what, nets);
        const { type, ...rest } = options, letters = /^[A-Za-z]+/.exec(ref.split('_').pop())[0].toUpperCase(), usual = KIND[letters];
        let def = type ? partNamed(type) : partNamed(what), v = rest.value === undefined ? null : value(rest.value);
        if (type && !def) fail(`${ref}: there is no part called '${type}'`, { ref });
        if (!def || type) {
            v = value(what);
            if (Number.isNaN(v) || (!def && !usual)) fail(`${ref}: '${what}' is ${Number.isNaN(v) ? `neither a value nor a part: ${this.like(what)}` : `a value, and ${letters} does not say of what: name the part, or give type=`}`, { ref });
            def = def || partNamed(usual);
        }
        if (def.unit && v === null && def.kind !== 'F') fail(`${ref} needs a value in ${def.unit}`, { ref });
        if (v !== null && Number.isNaN(v)) fail(`${ref}: '${rest.value}' is no value`, { ref });
        if (v !== null && v < 0 && !def.virtual) fail(`${ref}: a value below nothing`, { ref });
        const p = new Part(ref, def, { ...rest, value: v });
        for (const k of ['V', 'W', 'esr', 'load', 'wiper']) if (p.options[k] !== undefined) { p.options[k] = value(p.options[k]); if (!Number.isFinite(p.options[k])) fail(`${ref}: ${k} is no number`, { ref }); }
        if (typeof p.options.at === 'string') p.options.at = p.options.at.split(',').map(Number);
        if (p.options.at && !(p.options.at.length === 2 && p.options.at.every(Number.isFinite))) fail(`${ref}: its place is two numbers in mm, as 12,8`, { ref });
        if (p.options.turn !== undefined) { p.options.turn = ((Number(p.options.turn) % 360) + 360) % 360; if (p.options.turn % 90) fail(`${ref}: parts are turned by 0, 90, 180 or 270 degrees`, { ref }); }
        if (p.options.side && !['top', 'bottom'].includes(p.options.side)) fail(`${ref}: a side is top or bottom`, { ref });
        this.parts.set(ref, p);
        this.join(ref, nets);
        return this;
    }

    like(what) {
        const w = String(what).toLowerCase(), near = partNames().filter((n) => { const k = n.toLowerCase(); return k.startsWith(w.slice(0, 3)) || k.includes(w) || w.includes(k); }).slice(0, 8);
        return near.length ? `is it one of ${near.join(', ')}?` : 'partNames() has the table, addPart() adds to it';
    }

    /** Joins pins of a part to nets. */
    join(ref, nets) {
        const p = this.part(ref);
        if (Array.isArray(nets)) {
            if (nets.length > p.pins.length) fail(`${ref} has ${p.pins.length} pins and is given ${nets.length} nets`, { ref });
            nets.forEach((n, i) => { if (n !== null && n !== undefined) this.set(p, p.pins[i], n); });
            return this;
        }
        // What is left open comes last: `nc=*` is about the pins that nothing else names.
        const last = (k) => (k === 'nc' ? 1 : 0);
        for (const [name, n] of Object.entries(nets).sort((a, b) => last(a[0]) - last(b[0]))) {
            if (name === 'nc') { for (const s of [n].flat()) for (const q of s === '*' ? p.pins.filter((k) => !p.nets.has(k.n)) : this.pinsOf(p, s)) this.set(p, q, 'nc'); continue; }
            for (const q of this.pinsOf(p, name)) this.set(p, q, n);
        }
        return this;
    }
    pinsOf(p, name) { const list = p.find(name); if (!list.length) p.net(name); return list; }
    set(p, q, n) {
        const net = netName(n);
        p.nets.delete(q.n); p.open.delete(q.n);
        if (/^nc$/i.test(net)) { p.open.add(q.n); return; }
        if (!/^[^\s,=#]+$/.test(net)) fail(`${p.ref}: '${net}' is not a name for a net`, { ref: p.ref });
        p.nets.set(q.n, net);
    }

    /** Says that a net is fed from outside with so many volts. */
    supply(net, volts) { const v = value(volts); if (!Number.isFinite(v)) fail(`The supply ${net}: '${volts}' is no voltage`, { net }); this.supplies.set(netName(net), v); return this; }

    /** Defines a circuit to be placed several times: its ports, and its text or a function (d) that adds to a Design. */
    sub(name, ports, body) {
        const inner = new Design({ title: name });
        for (const [k, v] of this.subs) inner.subs.set(k, v);
        if (typeof body === 'function') body(inner); else read(body, inner);
        const have = inner.nets();
        for (const p of ports) if (!have.has(p)) fail(`The circuit ${name} has a port '${p}' that nothing in it is joined to`, { net: p });
        this.subs.set(name, { ports, inner });
        return this;
    }
    place(ref, name, nets) {
        const { ports, inner } = this.subs.get(name), to = new Map();
        if (Array.isArray(nets)) { if (nets.length !== ports.length) fail(`${ref}: ${name} has the ports ${ports.join(', ')}, and is given ${nets.length} nets`, { ref }); ports.forEach((p, i) => to.set(p, nets[i])); } else {
            for (const [p, n] of Object.entries(nets)) { if (!ports.includes(p)) fail(`${ref}: ${name} has no port '${p}': ${ports.join(', ')}`, { ref }); to.set(p, n); }
            const left = ports.filter((p) => !to.has(p));
            if (left.length) fail(`${ref}: the port ${left.join(', ')} of ${name} is joined to nothing`, { ref });
        }
        const outside = (n) => (to.has(n) ? netName(to.get(n)) : isGround(n) || inner.supplies.has(n) || this.supplies.has(n) ? n : `${ref}.${n}`);
        for (const [n, v] of inner.supplies) if (!to.has(n) && !this.supplies.has(n)) this.supplies.set(n, v);
        for (const p of inner.parts.values()) {
            const q = new Part(`${ref}_${p.ref}`, p.def, { ...p.options, value: p.value });
            if (this.parts.has(q.ref)) fail(`There are two parts called ${q.ref}`, { ref });
            for (const [n, net] of p.nets) q.nets.set(n, outside(net));
            q.open = new Set(p.open);
            this.parts.set(q.ref, q);
        }
        return this;
    }

    part(ref) { return this.parts.get(ref) || fail(`There is no part called ${ref}: ${[...this.parts.keys()].slice(0, 30).join(', ')}`, { ref }); }
    /** Every net with what is on it: Map of name to [{ part, pin }]. */
    nets() {
        const out = new Map();
        for (const part of this.parts.values()) for (const pin of part.pins) { const n = part.nets.get(pin.n); if (n === undefined) continue; if (!out.has(n)) out.set(n, []); out.get(n).push({ part, pin }); }
        return out;
    }
    /** The voltages that are known without a calculation: the ground, the supplies, and what regulators give. */
    volts() {
        const out = new Map(this.supplies);
        for (const n of this.nets().keys()) if (isGround(n)) out.set(n, 0);
        for (const p of this.parts.values()) {
            if (p.def.gives) { const q = p.pins.find((k) => k.role === 'source'), n = p.nets.get(q.n); if (n && !out.has(n)) out.set(n, p.def.gives); }
            if (p.kind === 'V' && typeof p.value === 'number') { const [a, b] = p.pins.map((k) => p.nets.get(k.n)); if (b && isGround(b) && a && !out.has(a)) out.set(a, p.value); }
        }
        return out;
    }
    /** Whether a net is drawn with the sign of a supply or of the ground, not with wires. */
    get rails() { const v = this.volts(); return { has: (n) => v.has(n), volts: (n) => v.get(n) }; }

    /** The same circuit as text that design() reads. Circuits within it are written out. */
    toText() {
        const out = this.title ? [`title ${this.title}`] : [];
        for (const [n, v] of this.supplies) out.push(`supply ${n} ${v}V`);
        for (const p of this.parts.values()) {
            const words = [p.ref, p.def.unit && p.value !== null ? String(p.value) : p.def.name];
            if (p.def.unit && p.value !== null && partNamed(KIND[/^[A-Za-z]+/.exec(p.ref.split('_').pop())[0].toUpperCase()] || '') !== p.def) words.push(`type=${p.def.name}`);
            for (const q of p.pins) if (p.nets.has(q.n)) words.push(`${q.n}=${p.nets.get(q.n)}`); else if (p.open.has(q.n)) words.push(`${q.n}=nc`);
            for (const [k, v] of Object.entries(p.options)) words.push(/\s/.test(v) ? `${k}="${v}"` : `${k}=${v}`);
            out.push(words.join(' '));
        }
        return `${out.join('\n')}\n`;
    }
    /** What is in it, in a few words for each net: for reading what was joined. */
    describe() {
        const out = [`${this.title || 'A circuit'}: ${this.parts.size} parts, ${this.nets().size} nets`], v = this.volts();
        for (const [n, on] of this.nets()) out.push(`${n}${v.has(n) ? ` (${show(v.get(n), 'V')})` : ''}: ${on.map(({ part, pin }) => `${part.ref}.${pin.name}`).join(', ')}`);
        return out.join('\n');
    }
}

// ---- The text ----

const WORD = /(?:[^\s"]|"[^"]*")+/g;
const YES = { true: true, yes: true, no: false, false: false };

function read(text, d) {
    const lines = String(text).split(/\r?\n/).map((raw, i) => ({ n: i + 1, raw, words: (raw.replace(/(^|\s)#.*$/, '').match(WORD) || []) })).filter((l) => l.words.length);
    const at = (l, f) => { try { return f(); } catch (e) { if (e instanceof CircuitError && !e.line) { e.message = `Line ${l.n}, "${l.raw.trim()}": ${e.message}`; e.line = l.n; } throw e; } };
    for (let i = 0; i < lines.length; i++) {
        const l = lines[i], [first, ...w] = l.words;
        at(l, () => {
            if (first === 'title') { d.title = l.raw.trim().slice(5).trim(); return; }
            if (first === 'supply') { if (w.length !== 2) fail('supply wants a net and its voltage'); d.supply(w[0], w[1]); return; }
            if (first === 'end') fail('an end without its sub');
            if (first === 'sub') {
                let deep = 1, k = i + 1;
                while (k < lines.length && deep) { if (lines[k].words[0] === 'sub') deep++; if (lines[k].words[0] === 'end') deep--; k++; }
                if (deep) fail(`the circuit ${w[0]} has no end`);
                if (!w.length) fail('sub wants a name and its ports');
                // Blank lines before it, so that a fault within names the line where it stands.
                d.sub(w[0], w.slice(1), `${'\n'.repeat(l.n)}${text.split(/\r?\n/).slice(l.n, lines[k - 1].n - 1).join('\n')}`);
                i = k - 1;
                return;
            }
            if (!w.length) fail(`${first} is given no part`);
            const list = [], named = {}, options = {}, sub = d.subs.has(w[0]);
            for (const s of w.slice(1)) {
                const k = s.indexOf('=');
                if (k < 1) { list.push(s); continue; }
                const key = s.slice(0, k), v = s.slice(k + 1).replace(/^"|"$/g, '');
                if (!sub && (OPTIONS[key] || key === 'type' || key === 'value')) options[key] = key in { closed: 1 } ? YES[v] ?? fail(`${key} is yes or no`) : v; else named[key] = key === 'nc' ? v.split(',') : v;
            }
            if (sub && list.length && Object.keys(named).length) fail('give the ports in order or by name, not both');
            d.add(first, w[0], list.length || sub && !Object.keys(named).length ? list : named, options);
            if (!sub && list.length && Object.keys(named).length) d.join(first, named);
        });
    }
    return d;
}

/** A design from its text; or an empty one, to add to. */
export function design(text = '', options = {}) { return read(text, new Design(options)); }
