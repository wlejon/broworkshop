// lib/circuit/firmware/asm.js — an assembler for the AVR, for small programs where there is no avr-gcc.
//
//   const p = assemble(`
//       .equ LED = 5
//           rjmp start            ; the vectors begin at 0, two words each
//       .org 0x1C                 ; in words
//           reti
//       start:
//           sbi DDRB, LED
//       loop:
//           sbi PINB, LED
//           rjmp loop
//   `, { names: REG });
//   p.bytes;  p.hex;  p.labels.start;
//
// Labels and .org count words, as in Atmel's own; `lpm` wants bytes: low(2 * table). A name from `names` is an address
// in the data space, which in, out, sbi, cbi, sbic and sbis turn into their own. Numbers are 10, 0x1F, 0b101 and 'c';
// low() and high() (or lo8, hi8) take a byte of one. `.db` takes bytes and "text", `.dw` words.

import { writeHex } from './avr.js';

export class AsmError extends Error { constructor(message, line) { super(`Line ${line}: ${message}`); this.name = 'AsmError'; this.line = line; } }

const LEVELS = [['|'], ['^'], ['&'], ['<<', '>>'], ['+', '-'], ['*', '/', '%']], DO = { '|': (a, b) => a | b, '^': (a, b) => a ^ b, '&': (a, b) => a & b, '<<': (a, b) => a * 2 ** b, '>>': (a, b) => Math.floor(a / 2 ** b), '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => Math.trunc(a / b), '%': (a, b) => a % b };

/** The value of an expression; `look(name)` gives that of a name. */
function value(text, look) {
    const t = text.match(/0x[0-9a-f]+|0b[01]+|\d+|'(?:\\.|[^'])'|[A-Za-z_.$]\w*|<<|>>|[-+*/%&|^~()]|\S/gi) || [];
    let i = 0;
    const one = () => {
        const w = t[i++];
        if (w === undefined) throw new Error(`'${text}' ends too soon`);
        if (w === '-') return -one();
        if (w === '+') return one();
        if (w === '~') return ~one();
        if (w === '(') { const v = level(0); if (t[i++] !== ')') throw new Error(`'${text}' has a bracket that is not closed`); return v; }
        if (/^\d/.test(w)) return Number(w);
        if (w[0] === "'" && w.length > 2) return w[1] === '\\' ? { n: 10, r: 13, t: 9, 0: 0 }[w[2]] ?? w.charCodeAt(2) : w.charCodeAt(1);
        if (/^(low|lo8|high|hi8)$/i.test(w) && t[i] === '(') { const v = one(); return /^l/i.test(w) ? v & 255 : (v >> 8) & 255; }
        if (/^[A-Za-z_.$]/.test(w)) return look(w);
        throw new Error(`'${w}' in '${text}' is not understood`);
    };
    const level = (n) => { if (n === LEVELS.length) return one(); let v = level(n + 1); while (LEVELS[n].includes(t[i])) { const f = DO[t[i++]]; v = f(v, level(n + 1)); } return v; };
    const v = level(0);
    if (i < t.length) throw new Error(`'${t[i]}' in '${text}' is one too many`);
    return v;
}

// ---- The instructions: each a function of its operands that gives one word or two ----

const between = (v, lo, hi, what) => { if (!(v >= lo && v <= hi) || !Number.isInteger(v)) throw new Error(`${what} is ${v}, and goes from ${lo} to ${hi}`); return v; };
const two = (base) => (o) => { const d = o.reg(0), r = o.reg(1); return base | (d << 4) | (r & 15) | ((r & 16) << 5); };
const same = (base) => (o) => { const d = o.reg(0); return base | (d << 4) | (d & 15) | ((d & 16) << 5); };
const byte = (base, turn = (v) => v) => (o) => { const d = o.reg(0, 16), k = turn(between(o.num(1), -128, 255, 'The number') & 255) & 255; return base | ((d - 16) << 4) | ((k & 0xF0) << 4) | (k & 15); };
const one = (base) => (o) => base | (o.reg(0) << 4);
const pair = (base) => (o) => { const d = o.reg(0, 24); if (d & 1) throw new Error(`r${d} is not the lower one of a pair`); return base | (((d - 24) >> 1) << 4) | ((between(o.num(1), 0, 63, 'The number') & 0x30) << 2) | (o.num(1) & 15); };
const port = (base) => (o) => base | (between(o.io(0), 0, 31, 'The address') << 3) | between(o.num(1), 0, 7, 'The bit');
const bit = (base) => (o) => base | (o.reg(0) << 4) | between(o.num(1), 0, 7, 'The bit');
const plain = (w) => () => w;
const branch = (base, at = 0) => (o) => { const k = o.num(at) - o.pc - 1; if (k < -64 || k > 63) throw new Error(`the branch goes ${k} words, and reaches 64: turn it round over an rjmp`); return base | ((k & 127) << 3); };
const near = (base) => (o) => { const k = o.num(0) - o.pc - 1; if (!(k >= -2048 && k <= 2047)) throw new Error(`the jump goes ${k} words, and reaches 2048: take jmp or call`); return base | (k & 0xFFF); };
const far = (base) => (o) => [base, between(o.num(0), 0, 0xFFFF, 'The address')];
const POINT = { X: 0xC, 'X+': 0xD, '-X': 0xE, Y: 8, 'Y+': 9, '-Y': 0xA, Z: 0, 'Z+': 1, '-Z': 2 };
const through = (at, reg, store) => (o) => {
    const p = o.text(at).replace(/\s+/g, '').toUpperCase(), d = o.reg(reg), s = store ? 0x200 : 0;
    if (p === 'Y' || p === 'Z') return 0x8000 | s | (d << 4) | POINT[p];
    if (!(p in POINT)) throw new Error(`'${o.text(at)}' is no pointer: ${Object.keys(POINT).join(', ')}`);
    return 0x9000 | s | (d << 4) | POINT[p];
};
const offset = (at, reg, store) => (o) => {
    const m = /^\s*([YZ])\s*\+(.+)$/i.exec(o.text(at));
    if (!m) throw new Error(`'${o.text(at)}' is not Y or Z and a number`);
    const q = between(o.value(m[2]), 0, 63, 'The offset');
    return 0x8000 | (store ? 0x200 : 0) | (o.reg(reg) << 4) | (/y/i.test(m[1]) ? 8 : 0) | (q & 7) | ((q & 0x18) << 7) | ((q & 0x20) << 8);
};
const small = (base) => (o) => { const d = o.reg(0, 16), r = o.reg(1, 16); if (d > 23 || r > 23) throw new Error('it takes r16 to r23'); return base | ((d - 16) << 4) | (r - 16); };

const CODE = {
    nop: plain(0), ret: plain(0x9508), reti: plain(0x9518), sleep: plain(0x9588), wdr: plain(0x95A8), break: plain(0x9598), ijmp: plain(0x9409), icall: plain(0x9509), spm: plain(0x95E8),
    cpc: two(0x0400), sbc: two(0x0800), add: two(0x0C00), cpse: two(0x1000), cp: two(0x1400), sub: two(0x1800), adc: two(0x1C00), and: two(0x2000), eor: two(0x2400), or: two(0x2800), mov: two(0x2C00), mul: two(0x9C00),
    tst: same(0x2000), clr: same(0x2400), lsl: same(0x0C00), rol: same(0x1C00),
    cpi: byte(0x3000), sbci: byte(0x4000), subi: byte(0x5000), ori: byte(0x6000), sbr: byte(0x6000), andi: byte(0x7000), cbr: byte(0x7000, (k) => ~k), ldi: byte(0xE000), ser: (o) => 0xEF0F | ((o.reg(0, 16) - 16) << 4),
    movw: (o) => { const d = o.reg(0), r = o.reg(1); if ((d | r) & 1) throw new Error('movw takes the lower ones of two pairs'); return 0x0100 | ((d >> 1) << 4) | (r >> 1); },
    muls: (o) => 0x0200 | ((o.reg(0, 16) - 16) << 4) | (o.reg(1, 16) - 16), mulsu: small(0x0300), fmul: small(0x0308), fmuls: small(0x0380), fmulsu: small(0x0388),
    com: one(0x9400), neg: one(0x9401), swap: one(0x9402), inc: one(0x9403), asr: one(0x9405), lsr: one(0x9406), ror: one(0x9407), dec: one(0x940A), push: one(0x920F), pop: one(0x900F),
    adiw: pair(0x9600), sbiw: pair(0x9700), cbi: port(0x9800), sbic: port(0x9900), sbi: port(0x9A00), sbis: port(0x9B00), bld: bit(0xF800), bst: bit(0xFA00), sbrc: bit(0xFC00), sbrs: bit(0xFE00),
    in: (o) => { const a = between(o.io(1), 0, 63, 'The address'); return 0xB000 | (o.reg(0) << 4) | ((a & 0x30) << 5) | (a & 15); }, out: (o) => { const a = between(o.io(0), 0, 63, 'The address'); return 0xB800 | (o.reg(1) << 4) | ((a & 0x30) << 5) | (a & 15); },
    lds: (o) => [0x9000 | (o.reg(0) << 4), between(o.num(1), 0, 0xFFFF, 'The address')], sts: (o) => [0x9200 | (o.reg(1) << 4), between(o.num(0), 0, 0xFFFF, 'The address')],
    ld: through(1, 0, false), st: through(0, 1, true), ldd: offset(1, 0, false), std: offset(0, 1, true),
    lpm: (o) => { if (!o.count) return 0x95C8; const p = o.text(1).replace(/\s+/g, '').toUpperCase(); if (p !== 'Z' && p !== 'Z+') throw new Error('lpm reads through Z or Z+'); return 0x9000 | (o.reg(0) << 4) | (p === 'Z' ? 4 : 5); },
    rjmp: near(0xC000), rcall: near(0xD000), jmp: far(0x940C), call: far(0x940E),
    bset: (o) => 0x9408 | (between(o.num(0), 0, 7, 'The bit') << 4), bclr: (o) => 0x9488 | (between(o.num(0), 0, 7, 'The bit') << 4),
    brbs: (o) => branch(0xF000, 1)(o) | between(o.num(0), 0, 7, 'The bit'), brbc: (o) => branch(0xF400, 1)(o) | between(o.num(0), 0, 7, 'The bit'),
};
'cznvshti'.split('').forEach((f, i) => { CODE[`se${f}`] = plain(0x9408 | (i << 4)); CODE[`cl${f}`] = plain(0x9488 | (i << 4)); });
for (const [i, [on, off]] of [[['brcs', 'brlo'], ['brcc', 'brsh']], [['breq'], ['brne']], [['brmi'], ['brpl']], [['brvs'], ['brvc']], [['brlt'], ['brge']], [['brhs'], ['brhc']], [['brts'], ['brtc']], [['brie'], ['brid']]].entries()) { for (const n of on) CODE[n] = branch(0xF000 | i); for (const n of off) CODE[n] = branch(0xF400 | i); }
const COUNT = { ld: 2, st: 2, ldd: 2, std: 2, lds: 2, sts: 2, in: 2, out: 2 }, LONG = new Set(['lds', 'sts', 'jmp', 'call']);

/** Splits operands at commas that are not within quotes or brackets. */
function parts(text) {
    const out = [];
    let was = '', deep = 0, quote = '';
    for (const c of text) {
        if (quote) { was += c; if (c === quote) quote = ''; continue; }
        if (c === '"' || c === "'") quote = c;
        if (c === '(') deep++;
        if (c === ')') deep--;
        if (c === ',' && !deep) { out.push(was.trim()); was = ''; } else was += c;
    }
    if (was.trim() || out.length) out.push(was.trim());
    return out;
}
/** A line without its comment, which begins with ; or //. */
function bare(line) { let quote = ''; for (let i = 0; i < line.length; i++) { const c = line[i]; if (quote) { if (c === quote) quote = ''; } else if (c === '"' || (c === "'" && /^'(\\.|[^'])'/.test(line.slice(i)))) quote = c; else if (c === ';' || (c === '/' && line[i + 1] === '/')) return line.slice(0, i); } return line; }

/** A program from its text: { bytes, hex, labels }. `names` are numbers known beforehand, the registers of a chip. */
export function assemble(text, { names = {} } = {}) {
    const labels = {}, equal = new Map(), items = [];
    let pc = 0, now = 0;
    const guard = (n, f) => { try { return f(); } catch (e) { if (e instanceof AsmError) throw e; throw new AsmError(e.message, n); } };
    const look = (at) => (name) => {
        if (name === '$' || name === '.') return at;
        if (name in labels) return labels[name];
        if (equal.has(name)) { const e = equal.get(name); if (e.busy) throw new Error(`${name} is said by itself`); e.busy = true; try { return value(e.text, look(e.at)); } finally { e.busy = false; } }
        if (name in names) return names[name];
        throw new Error(`there is no name '${name}'`);
    };
    const bytesOf = (list, at) => list.flatMap((s) => (/^".*"$/.test(s) ? [...s.slice(1, -1).replace(/\\n/g, '\n').replace(/\\r/g, '\r')].map((c) => c.charCodeAt(0)) : [between(value(s, look(at)), -128, 255, 'The byte') & 255]));
    // First every label's place, then the words.
    String(text).split(/\r?\n/).forEach((raw, k) => guard(now = k + 1, () => {
        let l = bare(raw).trim();
        for (let m; (m = /^([A-Za-z_]\w*):\s*/.exec(l)); l = l.slice(m[0].length)) { if (m[1] in labels || equal.has(m[1])) throw new Error(`${m[1]} is there twice`); labels[m[1]] = pc; }
        if (!l) return;
        const set = /^(?:\.equ\s+)?([A-Za-z_]\w*)\s*=\s*(.+)$/i.exec(l);
        if (set) { equal.set(set[1], { text: set[2], at: pc }); return; }
        const [, op, rest] = /^(\S+)\s*(.*)$/.exec(l), name = op.toLowerCase(), list = parts(rest);
        if (name === '.org') { const at = value(rest, look(pc)); if (at < pc) throw new Error(`.org goes back from ${pc} to ${at}`); pc = at; return; }
        if (name === '.db') { const size = list.reduce((s, t) => s + (/^".*"$/.test(t) ? t.slice(1, -1).replace(/\\[nr]/g, ' ').length : 1), 0); items.push({ n: now, at: pc, make: (at) => { const b = bytesOf(list, at); if (b.length & 1) b.push(0); return Array.from({ length: b.length / 2 }, (_, i) => b[2 * i] | (b[2 * i + 1] << 8)); } }); pc += (size + 1) >> 1; return; }
        if (name === '.dw') { items.push({ n: now, at: pc, make: (at) => list.map((t) => between(value(t, look(at)), -32768, 65535, 'The word') & 0xFFFF) }); pc += list.length; return; }
        const code = Object.hasOwn(CODE, name) ? CODE[name] : null;
        if (!code) throw new Error(`'${op}' is no instruction`);
        if (COUNT[name] && list.length !== COUNT[name]) throw new Error(`${name} takes ${COUNT[name]} operands and is given ${list.length}`);
        items.push({ n: now, at: pc, make: (at) => {
            const need = (i) => { if (list[i] === undefined || list[i] === '') throw new Error(`${name} wants ${i + 1} operand${i ? 's' : ''}`); return list[i]; };
            return [code({
                pc: at, count: list.length, text: need, value: (t) => value(t, look(at)), num: (i) => value(need(i), look(at)),
                reg: (i, low = 0) => { const m = /^r(\d+)$/i.exec(need(i)), v = m ? Number(m[1]) : { XL: 26, XH: 27, YL: 28, YH: 29, ZL: 30, ZH: 31 }[need(i).toUpperCase()]; if (!(v <= 31)) throw new Error(`'${list[i]}' is no register`); if (v < low) throw new Error(`${name} takes r${low} to r31, not r${v}`); return v; },
                io: (i) => (need(i) in names ? names[list[i]] - 0x20 : value(list[i], look(at))),
            })].flat();
        } });
        pc += LONG.has(name) ? 2 : 1;
    }));
    const words = [];
    for (const { n, at, make } of items) guard(n, () => { while (words.length < at) words.push(0xFFFF); words.push(...make(at)); });
    const bytes = Uint8Array.from(words.flatMap((w) => [w & 255, w >> 8]));
    return { bytes, labels, hex: writeHex(bytes) };
}
