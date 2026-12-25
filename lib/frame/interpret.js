// lib/frame/interpret.js — runs the loops compile.js writes where a realm does
// not let text become code (`new Function` refused).
//
// It reads the very text that would have been compiled, so both ways give the
// same answers: the text's names become places in one array of registers, and
// each piece of it a small function of that array. Only what compile.js and
// group.js write is understood; anything else is an error, not a guess.

const TOKEN = /\s*(?:(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|([A-Za-z_$][\w$]*)|'([^']*)'|(===|!==|\*\*|&&|\|\||<=|>=|\+\+|\+=|[-+*/%<>=!?:.,;(){}[\]]))/y;

function tokens(text) {
    const out = [];
    let at = 0;
    while (at < text.length) {
        TOKEN.lastIndex = at;
        const m = TOKEN.exec(text);
        if (!m) { if (!text.slice(at).trim()) break; throw new Error(`frame: cannot interpret "${text.slice(at, at + 30)}"`); }
        if (m[1] !== undefined) out.push({ k: 'num', v: Number(m[1]) });
        else if (m[2] !== undefined) out.push({ k: 'name', v: m[2] });
        else if (m[3] !== undefined) out.push({ k: 'str', v: m[3] });
        else out.push({ k: 'op', v: m[4] });
        at = TOKEN.lastIndex;
    }
    return out;
}

const WORDS = { NaN, Infinity, null: null, undefined, true: true, false: false, Math };
/** How tightly an operator holds; `**` is read apart, since it goes from the right. */
const HOLDS = { '||': 1, '&&': 2, '===': 3, '!==': 3, '<': 4, '<=': 4, '>': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6 };
const JOIN = {
    '||': (a, b) => (r) => a(r) || b(r), '&&': (a, b) => (r) => a(r) && b(r),
    '===': (a, b) => (r) => a(r) === b(r), '!==': (a, b) => (r) => a(r) !== b(r),
    '<': (a, b) => (r) => a(r) < b(r), '<=': (a, b) => (r) => a(r) <= b(r), '>': (a, b) => (r) => a(r) > b(r), '>=': (a, b) => (r) => a(r) >= b(r),
    '+': (a, b) => (r) => a(r) + b(r), '-': (a, b) => (r) => a(r) - b(r), '*': (a, b) => (r) => a(r) * b(r), '/': (a, b) => (r) => a(r) / b(r),
    '%': (a, b) => (r) => a(r) % b(r), '**': (a, b) => (r) => a(r) ** b(r),
};

/**
 * What an expression is read as: a `constant` (its value), a `slot` (a
 * register), an `item` (a place `at` in an array `of`), or `code`, a function
 * of the registers.
 */
class Reader {
    constructor(text, slots, constants) { this.t = tokens(text); this.p = 0; this.slots = slots; this.constants = constants; }

    is(v) { const t = this.t[this.p]; return t !== undefined && t.k === 'op' && t.v === v; }
    eat(v) { if (!this.is(v)) return false; this.p++; return true; }
    need(v) { if (!this.eat(v)) { const t = this.t[this.p]; throw new Error(`frame: interpreting, "${v}" expected before "${t ? t.v : 'the end'}"`); } }
    word(v) { const t = this.t[this.p]; if (!t || t.k !== 'name' || t.v !== v) return false; this.p++; return true; }
    slot(name) { let s = this.slots.get(name); if (s === undefined) { s = this.slots.size; this.slots.set(name, s); } return s; }

    /** The node as a function of the registers. */
    code(x) {
        if (x.k === 'code') return x.f;
        if (x.k === 'constant') { const v = x.v; return () => v; }
        if (x.k === 'slot') { const s = x.s; return (r) => r[s]; }
        const at = this.code(x.at);
        if (x.of.k === 'constant') {
            const a = x.of.v;
            if (x.at.k === 'slot') { const s = x.at.s; return (r) => a[r[s]]; }
            return (r) => a[at(r)];
        }
        const of = this.code(x.of);
        return (r) => of(r)[at(r)];
    }

    // --- expressions ---

    expression() {
        const c = this.binary(1);
        if (!this.eat('?')) return c;
        const a = this.expression();
        this.need(':');
        const b = this.expression(), fc = this.code(c), fa = this.code(a), fb = this.code(b);
        return { k: 'code', f: (r) => (fc(r) ? fa(r) : fb(r)) };
    }
    binary(least) {
        let a = this.unary();
        for (;;) {
            const t = this.t[this.p], h = t && t.k === 'op' ? HOLDS[t.v] : undefined;
            if (h === undefined || h < least) return a;
            this.p++;
            const b = this.binary(h + 1);
            a = { k: 'code', f: JOIN[t.v](this.code(a), this.code(b)) };
        }
    }
    unary() {
        if (this.eat('!')) { const f = this.code(this.unary()); return { k: 'code', f: (r) => !f(r) }; }
        if (this.eat('-')) { const x = this.unary(); if (x.k === 'constant') return { k: 'constant', v: -x.v }; const f = this.code(x); return { k: 'code', f: (r) => -f(r) }; }
        const a = this.postfix();
        return this.eat('**') ? { k: 'code', f: JOIN['**'](this.code(a), this.code(this.unary())) } : a;
    }
    postfix() {
        let x = this.atom();
        for (;;) {
            if (this.eat('[')) { const at = this.expression(); this.need(']'); x = { k: 'item', of: x, at }; }
            else if (this.eat('.')) x = this.member(x, this.t[this.p++].v);
            else if (this.eat('++')) {
                const of = x;
                if (of.k === 'slot') { const s = of.s; x = { k: 'code', f: (r) => r[s]++ }; }
                else { const a = this.code(of.of), at = this.code(of.at); x = { k: 'code', f: (r) => a(r)[at(r)]++ }; }
            } else return x;
        }
    }
    member(x, name) {
        if (!this.eat('(')) {
            // Read when it is come to: `null.length` may stand in a branch never taken.
            const f = this.code(x);
            return { k: 'code', f: (r) => f(r)[name] };
        }
        const args = [];
        while (!this.is(')')) { args.push(this.code(this.expression())); if (!this.eat(',')) break; }
        this.need(')');
        const [a, b, c] = args;
        // The functions of Math and of compile.js's H do not ask what they were called on.
        if (x.k === 'constant' && (x.v === Math || x.v === this.constants.H)) {
            const f = x.v[name];
            if (typeof f !== 'function') throw new Error(`frame: interpreting, there is no ${name}()`);
            return { k: 'code', f: args.length === 1 ? (r) => f(a(r)) : args.length === 2 ? (r) => f(a(r), b(r)) : args.length === 3 ? (r) => f(a(r), b(r), c(r)) : (r) => f(...args.map((g) => g(r))) };
        }
        const on = this.code(x);
        return { k: 'code', f: args.length === 0 ? (r) => on(r)[name]() : args.length === 1 ? (r) => on(r)[name](a(r)) : (r) => on(r)[name](...args.map((g) => g(r))) };
    }
    atom() {
        const t = this.t[this.p++];
        if (!t) throw new Error('frame: interpreting, the text ends too soon');
        if (t.k === 'num' || t.k === 'str') return { k: 'constant', v: t.v };
        if (t.k === 'name') {
            if (Object.hasOwn(this.constants, t.v)) return { k: 'constant', v: this.constants[t.v] };
            if (Object.hasOwn(WORDS, t.v)) return { k: 'constant', v: WORDS[t.v] };
            const s = this.slots.get(t.v);
            if (s === undefined) throw new Error(`frame: interpreting, "${t.v}" is nothing known`);
            return { k: 'slot', s };
        }
        if (t.v !== '(') throw new Error(`frame: interpreting, "${t.v}" was not expected`);
        const x = this.expression();
        this.need(')');
        return x;
    }

    // --- statements: functions that answer true where the row is done with ---

    statements(until) {
        const all = [];
        while (this.p < this.t.length && !(until && this.is(until))) { if (this.eat(';')) continue; all.push(this.statement()); }
        if (until) this.need(until);
        return all;
    }
    block(all) {
        if (all.length === 1) return all[0];
        return (r) => { for (let j = 0; j < all.length; j++) if (all[j](r)) return true; return false; };
    }
    statement() {
        if (this.eat('{')) return this.block(this.statements('}'));
        if (this.word('continue')) return () => true;
        if (this.word('if')) {
            this.need('(');
            const c = this.code(this.expression());
            this.need(')');
            const then = this.statement();
            return (r) => (c(r) ? then(r) : false);
        }
        if (this.word('const') || this.word('let')) {
            const name = this.t[this.p++].v;
            this.need('=');
            const f = this.code(this.expression()), s = this.slot(name);
            return (r) => { r[s] = f(r); return false; };
        }
        const x = this.expression();
        if (this.eat('=')) return this.put(x, this.code(this.expression()));
        if (this.eat('+=')) { const v = this.code(this.expression()), was = this.code(x); return this.put(x, (r) => was(r) + v(r)); }
        const f = this.code(x);
        return (r) => { f(r); return false; };
    }
    put(x, v) {
        if (x.k === 'slot') { const s = x.s; return (r) => { r[s] = v(r); return false; }; }
        if (x.k !== 'item') throw new Error('frame: interpreting, only a place can be given a value');
        const of = this.code(x.of), at = this.code(x.at);
        return (r) => { of(r)[at(r)] = v(r); return false; };
    }
}

/** Runs `before`, then `loop` for each row `i` from `lo` to `hi`, and gives back what `ends` says. `params` are p0, p1 … of the text. */
export function interpret({ params, H, before, loop, ends, lo, hi }) {
    const constants = { H, lo, hi }, slots = new Map([['i', 0]]);
    params.forEach((v, j) => { constants['p' + j] = v; });
    const read = (text) => new Reader(text, slots, constants);
    const start = read(before).statements(), a = read(loop), row = a.statements(), n = row.length, end = read(ends), last = end.code(end.expression());
    const r = new Array(slots.size).fill(0);
    for (const s of start) s(r);
    for (let i = lo; i < hi; i++) {
        r[0] = i;
        for (let j = 0; j < n; j++) if (row[j](r)) break;
    }
    return last(r);
}
