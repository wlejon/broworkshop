// lib/diagram/from-code/python.js — what a Python file imports, defines and calls, in the
// shape js.js gives. Blocks are told by how far their lines are indented.
//
// `__init__` is called `constructor` and `self` `this`, as in the other languages, so that
// what follows calls and classes need not know which language it reads.

import { Class, TOP, Unit } from './js.js';
import { scanPython } from './scan.js';
import { isWord, partners, said } from './tokens.js';

const NAME = (s) => (s === '__init__' ? 'constructor' : s);
/** Words that stand before a bracket and call nothing. */
const NOT = new Set(['if', 'elif', 'while', 'for', 'in', 'not', 'and', 'or', 'is', 'return', 'yield', 'assert', 'del', 'lambda', 'print', 'with', 'await', 'async', 'raise', 'except', 'import', 'from', 'as', 'match', 'case', 'else']);

/** The statements as `{ lo, hi, col }`: a line, with those that its brackets go on into. */
function statements(toks, to) {
    const out = [];
    for (let i = 0; i < toks.length;) {
        const lo = i;
        for (i++; i < toks.length; i++) {
            if (to[i - 1] > i - 1) { i = to[i - 1]; continue; }
            // The later lines of a long string are no statements.
            if (toks[i].nl && !(toks[i].k === 'string' && toks[i - 1].k === 'string')) break;
        }
        if (toks[lo].k !== 'string') out.push({ lo, hi: Math.min(i, toks.length), col: toks[lo].col });
    }
    return out;
}

const BLOCK = /^(?:if|elif|else|for|while|with|try|except|finally|def|class|match|case)$/, SIGNS = { and: '&&', or: '||', not: '!', is: '==' };

/**
 * The same with braces and semicolons, as the languages have them that states.js reads:
 * `elif a and b:` is `else if (a && b) {`, `match` is `switch`, whose cases each end with `break`.
 */
export function braced(toks) {
    const to = partners(toks), out = [], stack = [], put = (t, k, like) => out.push({ t, k, line: like.line, col: like.col, nl: false }), last = toks[toks.length - 1];
    const copy = (lo, hi) => { for (let i = lo; i < hi; i++) { const a = toks[i]; if (a.t === 'is' && toks[i + 1]?.t === 'not') { put('!=', 'operator', a); i++; } else if (SIGNS[a.t] && a.k === 'keyword') put(SIGNS[a.t], 'operator', a); else out.push(a); } };
    const find = (lo, hi, t) => { for (let i = lo; i < hi; i++) { if (toks[i].t === t) return i; if (to[i] > i) i = to[i]; } return -1; };
    const simple = (lo, hi) => {
        const eq = find(lo, hi, '='), note = eq < 0 ? -1 : find(lo, eq, ':'), yes = eq < 0 ? -1 : find(eq + 1, hi, 'if'), no = yes < 0 ? -1 : find(yes, hi, 'else');
        // x: T = v is x = v, and v if c else w is c ? v : w.
        if (eq > 0) { copy(lo, note < 0 ? eq : note); out.push(toks[eq]); if (no > 0) { copy(yes + 1, no); put('?', 'operator', toks[yes]); copy(eq + 1, yes); put(':', 'operator', toks[no]); copy(no + 1, hi); } else copy(eq + 1, hi); } else copy(lo, hi);
        if (hi > lo) put(';', 'punctuation', toks[hi - 1]);
    };
    const shut = (col, like) => { while (stack.length && stack[stack.length - 1].col >= col) { const q = stack.pop(); if (q.arm) { put('break', 'control', like); put(';', 'punctuation', like); } else put('}', 'bracket', like); } };
    for (const s of statements(toks, to)) {
        let { lo } = s;
        const { hi, col } = s;
        shut(col, toks[lo]);
        if (toks[lo].t === 'async') lo++;
        const a = toks[lo], word = a.t, colon = BLOCK.test(word) ? find(lo + 1, hi, ':') : -1;
        if (colon < 0 || (word === 'match' && toks[hi - 1].t !== ':')) { simple(lo, hi); continue; }
        if (word === 'case') {
            if (toks[lo + 1].t === '_') put('default', 'control', a); else { put('case', 'control', a); const end = find(lo + 1, colon, 'if'); for (let i = lo + 1; i < (end < 0 ? colon : end); i++) if (toks[i].t === '|') put(',', 'punctuation', toks[i]); else out.push(toks[i]); }
            put(':', 'operator', a);
            stack.push({ col, arm: true });
        } else {
            if (word === 'def') {
                const open = lo + 2, self = /^(?:self|cls)$/.test(toks[open + 1]?.t || '') ? (toks[open + 2].t === ',' ? 3 : 2) : 1;
                put(NAME(toks[lo + 1].t), 'function', a); out.push(toks[open]); copy(open + self, to[open]); out.push(toks[to[open]]);
            } else if (word === 'class') { out.push(a, toks[lo + 1]); } else if (/^(?:else|try|finally)$/.test(word)) out.push(a);
            else {
                if (word === 'elif') put('else', 'control', a);
                put({ elif: 'if', match: 'switch', except: 'catch' }[word] || word, 'control', a);
                put('(', 'bracket', a); copy(lo + 1, colon); put(')', 'bracket', a);
            }
            put('{', 'bracket', a);
            stack.push({ col, arm: false });
        }
        if (colon + 1 < hi) simple(colon + 1, hi);
    }
    if (last) shut(-1, last);
    return out;
}

const dotted = (toks, i, hi) => { let s = ''; while (i < hi && (isWord(toks[i]) || /^\.+$/.test(toks[i].t)) && !/^(?:import|as)$/.test(toks[i].t)) s += toks[i++].t; return [s, i]; };

/** What an import statement brings in, or null for another one. */
function bringing(toks, { lo, hi }, kind) {
    const line = toks[lo].line, out = [];
    if (toks[lo].t === 'import') {
        for (let i = lo + 1; i < hi; i++) {
            const [from, j] = dotted(toks, i, hi), as = toks[j] && j < hi && toks[j].t === 'as' ? toks[j + 1].t : from;
            if (from) out.push({ from, kind, names: [{ name: '*', as }], line });
            i = j;
            while (i < hi && toks[i].t !== ',') i++;
        }
        return out;
    }
    if (toks[lo].t !== 'from') return null;
    const [from, j] = dotted(toks, lo + 1, hi), names = [];
    if (!from || !toks[j] || toks[j].t !== 'import') return null;
    for (let i = j + 1; i < hi; i++) {
        if (toks[i].t === '*') return [{ from, kind: 'export', names: [{ name: '*', as: null }], line }];
        if (!isWord(toks[i])) continue;
        const name = toks[i].t, other = i + 2 < hi && toks[i + 1].t === 'as';
        names.push({ name, as: other ? toks[i + 2].t : name });
        if (other) i += 2;
    }
    return [{ from, kind, names, line }];
}

export const importsOf = (text) => (/\bimport\b/.test(text) ? parseCode(text).imports : []);

export function parseCode(text) {
    const toks = scanPython(text), to = partners(toks), out = { imports: [], exports: new Map(), units: new Map(), classes: new Map(), types: new Map() };
    const unit = (name, line) => { if (!out.units.has(name)) out.units.set(name, new Unit(name, null, line)); return out.units.get(name); }, top = unit(TOP, 0), stack = [], is = (i, t) => !!toks[i] && toks[i].t === t;
    const typeAt = (i, hi) => { let q = i; while (q < hi && !isWord(toks[q])) q++; return q < hi ? toks[q].t : null; };

    /** What stands before the name at i: '' for nothing, 'this', 'this.x', 'super', a dotted name, or '?'. */
    const owner = (i) => {
        if (!is(i - 1, '.')) return '';
        const chain = [];
        let j = i - 1;
        while (is(j, '.') && isWord(toks[j - 1])) { chain.unshift(toks[j - 1].t); j -= 2; }
        if (is(j, '.')) return !chain.length && is(j - 1, ')') && is(to[j - 1] - 1, 'super') ? 'super' : '?';
        if (chain[0] !== 'self' && chain[0] !== 'cls') return chain.join('.');
        return chain.length === 1 ? 'this' : chain.length === 2 ? `this.${chain[1]}` : '?';
    };
    const body = (u, lo, hi) => {
        // x = Thing(...), self.x: Thing = ..., for x in ..., with a as x
        const eq = (() => { for (let i = lo; i < hi; i++) { if (is(i, '=')) return i; if (to[i] > i) i = to[i]; } return -1; })(), colon = isWord(toks[lo]) ? [lo + 1, lo + 3].find((i) => i < hi && is(i, ':')) : undefined;
        const made = eq > 0 && isWord(toks[eq + 1]) && is(eq + 2, '(') && /^[A-Z]/.test(toks[eq + 1].t) ? toks[eq + 1].t : null, type = made || (colon && (eq < 0 || colon < eq) && colon + 1 < hi && toks[colon - 1].k !== 'control' ? typeAt(colon + 1, hi) : null);
        if (is(lo, 'self') && is(lo + 1, '.') && isWord(toks[lo + 2]) && u.cls && (eq === lo + 3 || colon === lo + 3)) {
            const given = type || (isWord(toks[eq + 1]) && eq + 2 >= hi ? u.types.get(toks[eq + 1].t) : null);
            if (u.name === 'constructor' || given) u.cls.member({ name: toks[lo + 2].t, kind: 'field', static: false, hidden: toks[lo + 2].t[0] === '_', type: given || null });
        } else if (isWord(toks[lo]) && toks[lo].k !== 'keyword' && toks[lo].k !== 'control' && (eq === lo + 1 || colon === lo + 1)) { if (u !== top) u.own.add(toks[lo].t); if (type) (u === top ? out.types : u.types).set(toks[lo].t, type); }
        for (let i = lo; i < hi; i++) {
            const a = toks[i];
            if ((a.t === 'for' || a.t === 'as' || a.t === 'lambda') && u !== top) for (let j = i + 1; j < hi && !/^(?:in|:|=)$/.test(toks[j].t); j++) if (isWord(toks[j]) && !is(j - 1, '.')) u.own.add(toks[j].t);
            if (!isWord(a) || !is(i + 1, '(') || NOT.has(a.t)) continue;
            const on = owner(i);
            if (a.t !== 'super') u.calls.push({ name: NAME(a.t), on, make: !on && /^[A-Z]/.test(a.t), line: a.line });
        }
    };
    /** The parameters between lo and hi: names, types, and the text of them. */
    const takes = (u, lo, hi) => {
        for (let i = lo; i < hi; i++) {
            if (isWord(toks[i]) && (i === lo || /^(?:,|\*+|\()$/.test(toks[i - 1].t))) { u.own.add(toks[i].t); if (is(i + 1, ':')) { const t = typeAt(i + 2, hi); if (t) u.types.set(toks[i].t, t); } }
            if (to[i] > i) i = to[i];
        }
        const skip = /^(?:self|cls)$/.test(toks[lo]?.t || '') ? (is(lo + 1, ',') ? lo + 2 : lo + 1) : lo;
        return said(toks, skip, hi, 18);
    };

    for (const s of statements(toks, to)) {
        while (stack.length && s.col <= stack[stack.length - 1].col) stack.pop();
        const at = stack[stack.length - 1] || null, u = at && at.unit, cls = at && !u && at.cls, { hi } = s;
        let { lo } = s;
        if (is(lo, 'async')) lo++;
        const a = toks[lo];
        if (a.t === 'def' && isWord(toks[lo + 1])) {
            const open = lo + 2, close = is(open, '(') ? Math.min(to[open], hi) : open, name = NAME(toks[lo + 1].t);
            if (u) { u.own.add(toks[lo + 1].t); takes(u, open + 1, close); body(u, close + 1, hi); stack.push({ col: s.col, unit: u }); continue; }
            const f = cls ? cls.unit(name, a.line) : unit(name, a.line), text2 = takes(f, open + 1, close);
            let end = close + 1;
            while (end < hi && !is(end, ':')) end = to[end] > end ? to[end] + 1 : end + 1;
            if (cls && name !== 'constructor') { const back = toks.slice(close + 1, end).findIndex(isWord); cls.member({ name, kind: 'method', static: false, hidden: name[0] === '_', takes: text2, type: back < 0 ? null : said(toks, close + 1 + back, end, 18) }); } else if (!cls) out.exports.set(name, name);
            body(f, end + 1, hi);
            stack.push({ col: s.col, unit: f });
            continue;
        }
        if (a.t === 'class' && isWord(toks[lo + 1])) {
            const c = new Class(toks[lo + 1].t, 'class', a.line);
            if (is(lo + 2, '(')) for (let i = lo + 3, e = Math.min(to[lo + 2], hi); i < e; i++) { if (to[i] > i) { i = to[i]; continue; } if (isWord(toks[i]) && !is(i + 1, '.') && !is(i + 1, '=') && !is(i - 1, '=')) c.base.push(toks[i].t); }
            if (c.base.some((b) => /Enum$|^(?:Int)?Flag$/.test(b))) c.kind = 'enum'; else if (c.base.some((b) => b === 'Protocol' || b === 'ABC')) c.kind = 'interface';
            // One in a function or a class is that one's own.
            if (!at) { out.classes.set(c.name, c); out.exports.set(c.name, c.name); }
            stack.push({ col: s.col, unit: null, cls: c });
            continue;
        }
        if (/^if$/.test(a.t) && toks.slice(lo, hi).some((t) => t.t === 'TYPE_CHECKING')) { stack.push({ col: s.col, unit: u, cls, types: true }); continue; }
        const got = bringing(toks, { lo, hi }, stack.some((q) => q.types) ? 'type' : u ? 'lazy' : 'static');
        if (got) {
            out.imports.push(...got);
            // What a module imports others can have from it, as a package's __init__.py means it.
            if (!u) for (const i of got) for (const n of i.names) if (n.as && !out.exports.has(n.as)) out.exports.set(n.as, n.as);
            continue;
        }
        if (cls && isWord(a) && (is(lo + 1, '=') || is(lo + 1, ':'))) {
            const eq = toks.slice(lo, hi).findIndex((t) => t.t === '='), end = eq < 0 ? hi : lo + eq;
            cls.member({ name: a.t, kind: cls.kind === 'enum' ? 'value' : 'field', static: true, hidden: a.t[0] === '_', type: is(lo + 1, ':') ? said(toks, lo + 2, end, 22) : null });
            if (eq > 0) body(cls.unit('constructor', a.line), end + 1, hi);
            continue;
        }
        body(u || (cls ? cls.unit('constructor', a.line) : top), lo, hi);
    }
    // A constructor there was no call in, made only to hold what fields begin as, says nothing.
    for (const c of out.classes.values()) { const k = c.units.get('constructor'); if (k && !k.calls.length && !k.own.size) c.units.delete('constructor'); }
    return out;
}
