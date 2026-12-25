// lib/model/logic/verilog.js — reads Verilog into a tree; sim.js builds and runs
// it. What of the language is read:
//
//   modules, params, both ways of writing ports, instances by name and by order
//   wire tri supply0 supply1 reg logic integer genvar, vectors, signed, memories
//   assign, gates (and nand or nor xor xnor buf not bufif0 bufif1), with delays
//   always, always_comb, always_ff, always_latch, initial; begin end, if, case,
//   casez, casex, for, while, repeat, forever, wait, #, @, = and <=, functions,
//   tasks, generate if and for; `define `ifdef `ifndef `else `endif `undef
//   $display $write $strobe $monitor $finish $stop $time $random $signed
//   $unsigned $clog2 $bits
//
// Anything else is a ModelError of kind 'parse' that names the line.

import { fail } from "../errors.js";

const KEY = new Set(('module endmodule input output inout wire tri supply0 supply1 reg logic integer genvar parameter localparam assign always always_comb always_ff always_latch initial begin end if else case casez casex endcase default for while repeat forever wait ' +
    'posedge negedge or function endfunction task endtask generate endgenerate signed unsigned automatic and nand nor xor xnor buf not bufif0 bufif1').split(' '));
const REFUSED = new Set('fork join join_any join_none disable real realtime time event specify primitive table force release deassign interface class typedef struct enum always_table import package wand wor triand trior trireg cmos nmos pmos tran'.split(' '));
const GATES = new Set(['and', 'nand', 'or', 'nor', 'xor', 'xnor', 'buf', 'not', 'bufif0', 'bufif1']);
const TOKEN = /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|\(\*[^)][\s\S]*?\*\)|"((?:[^"\\]|\\.)*)"|((?:\d[\d_]*)?\s*'[sS]?[bodhBODH]\s*[0-9a-fA-FxXzZ?_]+|\d[\d_]*(?:\.\d+)?)|([A-Za-z_][\w$]*|\\\S+)|(\$[A-Za-z_]\w*)|(<<<|>>>|===|!==|<<|>>|<=|>=|==|!=|&&|\|\||\*\*|~&|~\||~\^|\^~|\+:|-:|[-+*/%&|^~!<>?:;,.()[\]{}=#@])/y;

/** `define and `ifdef worked out, line for line. */
function prepare(text, defines) {
    const macros = new Map(Object.entries(defines)), on = [], out = [];
    text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).split(/\r?\n/).forEach((line, i) => {
        const m = /^\s*`(\w+)\s*(\w*)\s*(.*?)\s*(?:\/\/.*)?$/.exec(line), live = on.every(Boolean), blank = () => out.push('');
        if (m) {
            switch (m[1]) {
                case 'ifdef': on.push(macros.has(m[2])); return blank();
                case 'ifndef': on.push(!macros.has(m[2])); return blank();
                case 'else': on.push(!on.pop()); return blank();
                case 'endif': on.pop(); return blank();
                case 'define': if (live) { if (m[3][0] === '(' && line.includes(`${m[2]}(`)) fail('parse', `line ${i + 1}: a \`define with arguments is not read`, { line: i + 1 }); macros.set(m[2], m[3]); } return blank();
                case 'undef': if (live) macros.delete(m[2]); return blank();
                case 'timescale': case 'default_nettype': case 'resetall': case 'celldefine': case 'endcelldefine': return blank();
                case 'include': return fail('parse', `line ${i + 1}: no other file is read: put its text in`, { line: i + 1 });
                default:
            }
        }
        if (!live) return blank();
        let s = line;
        for (let n = 0; s.includes('`'); n++) { if (n > 50) fail('parse', `line ${i + 1}: a \`define is made of itself`, { line: i + 1 }); s = s.replace(/`(\w+)/, (_, k) => (macros.has(k) ? macros.get(k) : fail('parse', `line ${i + 1}: \`${k} is not defined`, { line: i + 1 }))); }
        out.push(s);
        return undefined;
    });
    return out.join('\n');
}

function tokens(text) {
    const out = [];
    let line = 1;
    TOKEN.lastIndex = 0;
    while (TOKEN.lastIndex < text.length) {
        const at = TOKEN.lastIndex, m = TOKEN.exec(text);
        if (!m) fail('parse', `line ${line}: cannot read "${text.slice(at, at + 20).split('\n')[0]}"`, { line });
        const [, str, number, name, sys, op] = m;
        if (str !== undefined) out.push({ k: 'str', v: str.replace(/\\(n|t|"|\\)/g, (_, c) => ({ n: '\n', t: '\t' })[c] || c), line }); else if (number) out.push({ k: 'num', v: number, line }); else if (name) out.push({ k: KEY.has(name) ? 'key' : 'name', v: name[0] === '\\' ? name.slice(1) : name, line }); else if (sys) out.push({ k: 'sys', v: sys, line }); else if (op) out.push({ k: 'op', v: op, line });
        for (const c of m[0]) if (c === '\n') line++;
    }
    out.push({ k: 'end', v: 'the end', line });
    return out;
}

/** 8'hf0 and 42 as { k: 'num', w, s, a, b }: two bits of a and b for each bit, 0: 00, 1: 10, z: 01, x: 11. */
export function literal(text) {
    const m = /^\s*(\d[\d_]*)?\s*'([sS]?)([bodhBODH])\s*([0-9a-fA-FxXzZ?_]+)$/.exec(text);
    if (!m) { if (!/^\d[\d_]*$/.test(text)) fail('parse', `"${text}" is no whole number`); return { k: 'num', w: 32, s: true, a: BigInt.asUintN(32, BigInt(text.replace(/_/g, ''))), b: 0n }; }
    const w = m[1] ? Number(m[1].replace(/_/g, '')) : 32, digits = m[4].replace(/_/g, '').toLowerCase().replace(/\?/g, 'z'), base = m[3].toLowerCase(), mask = (1n << BigInt(w)) - 1n;
    let a = 0n, b = 0n;
    if (base === 'd') { if (digits === 'x') return { k: 'num', w, s: !!m[2], a: mask, b: mask }; if (digits === 'z') return { k: 'num', w, s: !!m[2], a: 0n, b: mask }; if (!/^\d+$/.test(digits)) fail('parse', `"${text}" is no number`); a = BigInt(digits); } else {
        const n = { b: 1n, o: 3n, h: 4n }[base], full = (1n << n) - 1n;
        for (const d of digits) {
            a <<= n; b <<= n;
            if (d === 'x') { a |= full; b |= full; } else if (d === 'z') b |= full; else { const v = parseInt(d, 16); if (BigInt(v) > full) fail('parse', `"${text}": ${d} is no digit there`); a |= BigInt(v); }
        }
        // A leading x or z fills what is left of the width.
        const have = n * BigInt(digits.length);
        if ('xz'.includes(digits[0]) && have < BigInt(w)) { const more = mask & ~((1n << have) - 1n); b |= more; if (digits[0] === 'x') a |= more; }
    }
    return { k: 'num', w, s: !!m[2], a: a & mask, b: b & mask };
}

const RANK = { '||': 1, '&&': 2, '|': 3, '^': 4, '~^': 4, '^~': 4, '&': 5, '==': 6, '!=': 6, '===': 6, '!==': 6, '<': 7, '<=': 7, '>': 7, '>=': 7, '<<': 8, '>>': 8, '<<<': 8, '>>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10, '**': 11 };

/** Every module of the text: Map name to { name, params, ports, items, line }. */
export function readVerilog(text, defines = {}) {
    const T = tokens(prepare(text, defines)), modules = new Map();
    let i = 0;
    const now = () => T[i], line = () => T[i].line, is = (...v) => (T[i].k === 'op' || T[i].k === 'key') && v.includes(T[i].v), next = () => T[i++];
    const wrong = (want) => { const t = T[i]; return fail('parse', `line ${t.line}: ${REFUSED.has(t.v) && t.k === 'name' ? `"${t.v}" is not among what is read` : `${want} is wanted, not "${t.v}"`}`, { line: t.line }); };
    const take = (v) => (is(v) ? next() : wrong(`"${v}"`)), may = (v) => (is(v) ? (i++, true) : false);
    const name = () => (T[i].k === 'name' && !REFUSED.has(T[i].v) ? next().v : wrong('a name'));
    const list = (f) => { const out = [f()]; while (may(',')) out.push(f()); return out; };

    // --- expressions ---
    const expr = () => { const l = line(), c = binary(1); if (!may('?')) return c; const a = expr(); take(':'); return { k: 'cond', c, a, b: expr(), line: l }; };
    const binary = (least) => { let a = unary(); for (;;) { const t = now(), r = t.k === 'op' ? RANK[t.v] : 0; if (!r || r < least) return a; i++; a = { k: 'bin', op: t.v === '^~' ? '~^' : t.v, a, b: binary(r + 1), line: t.line }; } };
    const unary = () => { const t = now(); if (t.k === 'op' && ['+', '-', '!', '~', '&', '|', '^', '~&', '~|', '~^', '^~'].includes(t.v)) { i++; return { k: 'un', op: t.v === '^~' ? '~^' : t.v, a: unary(), line: t.line }; } return primary(); };
    const primary = () => {
        const t = now();
        if (t.k === 'num') { i++; try { return { ...literal(t.v), line: t.line }; } catch (e) { return fail('parse', `line ${t.line}: ${e.message}`, { line: t.line }); } }
        if (t.k === 'str') { i++; return { k: 'str', text: t.v, line: t.line }; }
        if (t.k === 'sys') { i++; const args = may('(') ? (is(')') ? [] : list(expr)) : null; if (args) take(')'); return { k: 'sys', name: t.v, args: args || [], line: t.line }; }
        if (may('(')) { const e = expr(); take(')'); return e; }
        if (may('{')) {
            const first = expr();
            if (may('{')) { const l = list(expr); take('}'); take('}'); return { k: 'rep', n: first, list: l, line: t.line }; }
            const l = [first];
            while (may(',')) l.push(expr());
            take('}');
            return { k: 'cat', list: l, line: t.line };
        }
        const path = [name()];
        if (is('(')) { i++; const args = is(')') ? [] : list(expr); take(')'); return { k: 'call', name: path[0], args, line: t.line }; }
        return target(path, t.line);
    };
    const target = (path, l) => {
        let e = { k: 'id', path, line: l };
        for (;;) {
            if (is('.') && e.k === 'id') { i++; path.push(name()); continue; }
            // gen[2].q reaches into a generate block.
            if (is('[') && e.k === 'id' && T[i + 1].k === 'num' && T[i + 2].v === ']' && T[i + 3]?.v === '.') { path[path.length - 1] += `[${T[i + 1].v}]`; i += 3; continue; }
            if (!may('[')) return e;
            const a = expr();
            if (may(':')) e = { k: 'part', of: e, m: a, l: expr(), line: l }; else if (is('+:', '-:')) { const up = next().v === '+:'; e = { k: 'run', of: e, i: a, w: expr(), up, line: l }; } else e = { k: 'sel', of: e, i: a, line: l };
            take(']');
        }
    };
    const lvalue = () => { const l = line(); if (may('{')) { const out = list(lvalue); take('}'); return { k: 'cat', list: out, line: l }; } return target([name()], l); };

    // --- statements ---
    const delay = () => { take('#'); if (may('(')) { const e = expr(); while (may(',')) expr(); take(')'); return e; } return primary(); };
    const events = () => {
        take('@');
        if (may('*')) return null;
        if (!is('(')) return [{ edge: null, e: target([name()], line()) }];
        i++;
        if (may('*')) { take(')'); return null; }
        const out = [];
        do { const edge = is('posedge', 'negedge') ? next().v : null; out.push({ edge, e: expr() }); } while (may(',') || may('or'));
        take(')');
        return out;
    };
    const assignment = (end = true) => {
        const l = line(), lv = lvalue(), nb = is('<=');
        if (!nb && !is('=')) return wrong('"=" or "<="');
        i++;
        const d = is('#') ? delay() : null, on = is('@') ? events() : null, e = expr();
        if (end) take(';');
        return { k: 'set', lv, e, nb, delay: d, on, line: l };
    };
    const statement = () => {
        const t = now(), l = t.line;
        if (may(';')) return { k: 'none', line: l };
        if (t.k === 'sys') { const e = primary(); take(';'); return { ...e, k: 'do' }; }
        if (t.k === 'key') switch (t.v) {
            case 'begin': { i++; const label = may(':') ? name() : null, decls = [], out = []; while (is('reg', 'integer', 'logic')) decls.push(...declaration()); while (!is('end')) out.push(statement()); i++; if (may(':')) name(); return { k: 'block', name: label, decls, list: out, line: l }; }
            case 'if': { i++; take('('); const c = expr(); take(')'); const a = statement(); return { k: 'if', c, a, b: may('else') ? statement() : null, line: l }; }
            case 'case': case 'casez': case 'casex': {
                i++; take('('); const e = expr(), items = []; take(')');
                while (!is('endcase')) { if (may('default')) { may(':'); items.push({ on: null, body: statement() }); } else { const on = list(expr); take(':'); items.push({ on, body: statement() }); } }
                i++;
                return { k: 'case', kind: t.v, e, items, line: l };
            }
            case 'for': { i++; take('('); const decls = is('integer') ? (i++, [{ name: now().v, kind: 'integer', range: null, signed: true, dims: null, line: l }]) : []; const a = assignment(false); take(';'); const c = expr(); take(';'); const b = assignment(false); take(')'); const loop = { k: 'for', a, c, b, body: statement(), line: l }; return decls.length ? { k: 'block', name: null, decls, list: [loop], line: l } : loop; }
            case 'while': case 'repeat': { i++; take('('); const c = expr(); take(')'); return { k: t.v, c, body: statement(), line: l }; }
            case 'forever': i++; return { k: 'forever', body: statement(), line: l };
            case 'wait': { i++; take('('); const c = expr(); take(')'); return { k: 'wait', c, body: statement(), line: l }; }
            default: return wrong('a statement');
        }
        if (is('#')) return { k: 'delay', d: delay(), body: statement(), line: l };
        if (is('@')) return { k: 'at', on: events(), body: statement(), line: l };
        if (t.k === 'name' && (T[i + 1].v === '(' || T[i + 1].v === ';')) { const called = name(), args = may('(') ? (is(')') ? [] : list(expr)) : null; if (args) take(')'); take(';'); return { k: 'task', name: called, args: args || [], line: l }; }
        return assignment();
    };

    // --- declarations ---
    const range = () => { if (!may('[')) return null; const m = expr(); take(':'); const l = expr(); take(']'); return { m, l }; };
    /** wire signed [7:0] a, b = c, mem [0:3]; as one record each. */
    const declaration = (end = true) => {
        const l = line();
        let dir = null, kind = null, signed = false;
        while (is('input', 'output', 'inout', 'wire', 'tri', 'supply0', 'supply1', 'reg', 'logic', 'integer', 'genvar', 'signed', 'unsigned')) { const v = next().v; if (['input', 'output', 'inout'].includes(v)) dir = v; else if (v === 'signed') signed = true; else if (v !== 'unsigned') kind = v; }
        if (kind === 'integer') signed = true;
        const r = range(), one = () => { const at = line(), n = name(), dims = range(); if (is('[')) fail('parse', `line ${at}: ${n}: a memory of more than one index is not read`, { line: at }); return { name: n, dir, kind: kind || 'wire', signed, range: r, dims, init: may('=') ? expr() : null, line: at }; };
        if (!end) return [one()];
        const out = list(one);
        take(';');
        return out.length ? out : fail('parse', `line ${l}: nothing is declared`);
    };
    const parameters = (local) => { may('integer'); const signed = may('signed'), r = range(); return list(() => { const l = line(), n = name(); take('='); return { name: n, e: expr(), range: r, signed, local, line: l }; }); };

    const connections = () => {
        take('(');
        if (may(')')) return [];
        const out = is('.') ? list(() => { take('.'); if (may('*')) return { all: true }; const n = name(); if (!may('(')) return { name: n, e: { k: 'id', path: [n], line: line() } }; const e = is(')') ? null : expr(); take(')'); return { name: n, e }; }) : list(() => ({ e: is(',', ')') ? null : expr() }));
        take(')');
        return out;
    };

    const routine = (kind) => {
        const l = line(), out = { k: kind, line: l, args: [], decls: [] };
        may('automatic');
        const whole = kind === 'function' && may('integer'), signed = may('signed') || whole;
        out.range = whole ? { m: literal('31'), l: literal('0') } : kind === 'function' ? range() : null;
        out.name = name(); out.signed = signed;
        if (may('(')) { let last = null; if (!is(')')) do { const [d] = is('input', 'output', 'inout', 'reg', 'logic', 'integer', 'signed') || !last ? declaration(false) : [{ ...last, name: name(), line: line() }]; d.dir = d.dir || (last ? last.dir : 'input'); last = d; out.args.push(d); } while (may(',')); take(')'); }
        take(';');
        while (is('input', 'output', 'inout', 'reg', 'integer', 'logic')) for (const d of declaration()) (d.dir ? out.args : out.decls).push(d);
        out.body = { k: 'block', name: null, decls: [], list: [], line: l };
        while (!is(`end${kind}`)) out.body.list.push(statement());
        i++;
        if (may(':')) name();
        return out;
    };

    const item = () => {
        const t = now(), l = t.line;
        if (may(';')) return [];
        if (t.k === 'key') {
            if (is('input', 'output', 'inout', 'wire', 'tri', 'supply0', 'supply1', 'reg', 'logic', 'integer', 'genvar')) return declaration().map((d) => ({ k: 'decl', ...d }));
            if (is('parameter', 'localparam')) { const p = parameters(next().v === 'localparam'); take(';'); return p.map((x) => ({ k: 'param', ...x })); }
            if (may('assign')) { const d = is('#') ? delay() : null, out = list(() => { const lv = lvalue(); take('='); return { k: 'assign', lv, e: expr(), delay: d, line: l }; }); take(';'); return out; }
            if (is('always', 'always_comb', 'always_ff', 'always_latch')) { i++; return [{ k: 'always', comb: t.v === 'always_comb' || t.v === 'always_latch', body: statement(), line: l }]; }
            if (may('initial')) return [{ k: 'initial', body: statement(), line: l }];
            if (is('function', 'task')) return [routine(next().v)];
            if (may('generate')) { const out = []; while (!is('endgenerate')) out.push(...item()); i++; return out; }
            if (may('for')) { take('('); may('genvar'); const v = name(); take('='); const from = expr(); take(';'); const c = expr(); take(';'); if (name() !== v) fail('parse', `line ${l}: the generate loop must step its own ${v}`, { line: l }); take('='); const step = expr(); take(')'); return [{ k: 'genfor', v, from, c, step, body: generated(), line: l }]; }
            if (may('if')) { take('('); const c = expr(); take(')'); const a = generated(); return [{ k: 'genif', c, a, b: may('else') ? generated() : null, line: l }]; }
            if (GATES.has(t.v)) {
                i++;
                const d = is('#') ? delay() : null, out = list(() => { const n = now().k === 'name' ? name() : null, args = connections().map((x) => x.e); return { k: 'gate', gate: t.v, name: n, args, delay: d, line: l }; });
                take(';');
                return out;
            }
            return wrong('a declaration, an assign, an always or an instance');
        }
        const type = name(), params = may('#') ? connections() : [], out = list(() => ({ k: 'instance', type, params, name: name(), ports: connections(), line: l }));
        take(';');
        return out;
    };
    /** What a generate if or for makes: { name, items }. */
    const generated = () => { if (!may('begin')) return { name: null, items: item() }; const n = may(':') ? name() : null, out = []; while (!is('end')) out.push(...item()); i++; if (may(':')) name(); return { name: n, items: out }; };

    while (now().k !== 'end') {
        const l = line();
        take('module');
        const m = { name: name(), params: [], ports: [], items: [], line: l };
        if (may('#')) { take('('); if (!is(')')) do { may('parameter'); const signed = (may('integer'), may('signed')), r = range(), at = line(), n = name(); take('='); m.items.push({ k: 'param', name: n, e: expr(), range: r, signed, local: false, line: at }); } while (may(',')); take(')'); }
        if (may('(')) {
            let last = null;
            if (!is(')')) do {
                if (now().k === 'key' || !last || !last.dir) {
                    if (now().k === 'name') { m.ports.push(name()); continue; }
                    [last] = declaration(false);
                } else last = { ...last, name: name(), init: null, line: line() };
                m.ports.push(last.name); m.items.push({ k: 'decl', ...last });
            } while (may(','));
            take(')');
        }
        take(';');
        while (!is('endmodule')) { if (now().k === 'end') fail('parse', `line ${line()}: module ${m.name} has no endmodule`, { line: line() }); m.items.push(...item()); }
        i++;
        if (may(':')) name();
        if (modules.has(m.name)) fail('parse', `line ${l}: there are two modules ${m.name}`, { line: l });
        modules.set(m.name, m);
    }
    if (!modules.size) fail('parse', 'there is no module in the text');
    return modules;
}
