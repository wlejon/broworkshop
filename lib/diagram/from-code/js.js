// lib/diagram/from-code/js.js — what a JavaScript or TypeScript file brings in, gives
// out, defines and calls, read off its tokens. A file that is broken, or written in
// a way not known here, says less; it does not stop the reading.

import { scanJs } from './scan.js';
import { isMade } from './sources.js';
import { isWord, partners, quoted, said } from './tokens.js';

/** `<` begins an element everywhere but in plain TypeScript, where it may be a type. */
const tokensOf = (text, path, last) => { const ts = /\.[mc]?tsx?$/.test(path); return scanJs(text, { ts, jsx: !ts || path.endsWith('x') }, last); };

export const CODE = /\.(?:[mc]?[jt]s|[jt]sx)$/;
const DECLARATION = /\.d\.[mc]?ts$/;
export const isCode = (path) => CODE.test(path) && !DECLARATION.test(path) && !isMade(path);

// --- what is brought in ------------------------------------------------------------------------

const HINT = /\bfrom\s*['"]|\bimport\b|\brequire\s*\(|\bWorker\s*\(/g;

/** `[{ from, kind, names: [{ name, as }], line }]`; only as much of the text is lexed as has any. */
export function importsOf(text, path) {
    let end = -1;
    for (const m of text.matchAll(HINT)) end = m.index;
    if (end < 0) return [];
    let last = 3;
    for (let i = text.indexOf('\n'); i >= 0 && i < end; i = text.indexOf('\n', i + 1)) last++;
    const toks = tokensOf(text, path, last);
    return bringing(toks, partners(toks));
}

/** The names between { and }, `a as b` or `a: b`. */
function listed(toks, lo, hi) {
    const out = [];
    for (let i = lo; i < hi; i++) {
        if (toks[i].t === 'type' && isWord(toks[i + 1]) && toks[i + 1].t !== 'as') i++;
        const name = toks[i].k === 'string' ? quoted(toks[i]) : toks[i].t;
        if (!isWord(toks[i]) && toks[i].k !== 'string') continue;
        const other = i + 2 < hi && (toks[i + 1].t === 'as' || toks[i + 1].t === ':') && isWord(toks[i + 2]);
        out.push({ name, as: other ? toks[i + 2].t : name });
        while (i < hi && toks[i].t !== ',') i++;
    }
    return out;
}

/** The names that what ends before token i is given to: `const { a } = await`, `x =`. */
function given(toks, to, i) {
    while (i > 0 && (toks[i].t === 'await' || toks[i].t === '(')) i--;
    if (!toks[i] || toks[i].t !== '=' || !toks[i - 1]) return [];
    if (toks[i - 1].t === '}' && to[i - 1] >= 0) return listed(toks, to[i - 1] + 1, i - 1);
    return isWord(toks[i - 1]) && toks[i - 1].k !== 'property' ? [{ name: '*', as: toks[i - 1].t }] : [];
}

function bringing(toks, to) {
    const out = [], is = (i, t) => toks[i] && toks[i].t === t, text = (i) => toks[i] && toks[i].k === 'string';
    const clause = (i) => {
        const names = [], type = is(i, 'type') && !is(i + 1, 'from') && !is(i + 1, ',');
        for (let j = type ? i + 1 : i; j < toks.length && j < i + 4000; j++) {
            const { t } = toks[j];
            if (t === 'from' && text(j + 1)) return { from: quoted(toks[j + 1]), names, type, end: j + 1 };
            if (t === '{') { names.push(...listed(toks, j + 1, to[j])); j = to[j]; } else if (t === '*') { const as = is(j + 1, 'as') ? toks[j + 2].t : null; names.push({ name: '*', as }); if (as) j += 2; } else if (isWord(toks[j]) && toks[j].k !== 'control') names.push({ name: 'default', as: t });
            else if (t !== ',') return null;
        }
        return null;
    };
    for (let i = 0; i < toks.length - 1; i++) {
        const a = toks[i], { line } = a;
        if (a.k === 'string' || a.k === 'property' || is(i - 1, '.') || is(i - 1, '?.')) continue;
        if (a.t === 'import' && !is(i + 1, '.')) {
            if (is(i + 1, '(')) { if (text(i + 2) && (is(i + 3, ')') || is(i + 3, ','))) out.push({ from: quoted(toks[i + 2]), kind: 'lazy', names: given(toks, to, i - 1), line }); continue; }
            if (text(i + 1)) { out.push({ from: quoted(toks[i + 1]), kind: 'static', names: [], line }); continue; }
            const c = clause(i + 1);
            if (c) { out.push({ from: c.from, kind: c.type ? 'type' : 'static', names: c.names, line }); i = c.end; }
        } else if (a.t === 'export' && (is(i + 1, '*') || is(i + 1, '{') || (is(i + 1, 'type') && (is(i + 2, '{') || is(i + 2, '*'))))) {
            const c = clause(i + 1);
            if (c) { out.push({ from: c.from, kind: 'export', names: c.names, line }); i = c.end; }
        } else if (a.t === 'require' && is(i + 1, '(') && text(i + 2) && is(i + 3, ')')) out.push({ from: quoted(toks[i + 2]), kind: 'static', names: given(toks, to, i - 1), line });
        else if (/^(?:Shared)?Worker$/.test(a.t) && is(i - 1, 'new') && is(i + 1, '(')) {
            const at = text(i + 2) ? i + 2 : is(i + 3, 'URL') && text(i + 5) ? i + 5 : 0;
            if (at) out.push({ from: quoted(toks[at]), kind: 'worker', names: [], line });
        }
    }
    return out;
}

// --- what is in it -------------------------------------------------------------------------------

export const TOP = '(top level)';
const MODIFIERS = new Set(['static', 'async', 'get', 'set', 'public', 'private', 'protected', 'readonly', 'override', 'abstract', 'declare', 'accessor', '*']);
const OPENS = new Set(['(', '[', '{']);

/** A function: what it calls, the names that are its own, and the types it says of them. */
export class Unit {
    constructor(name, cls, line, calls = [], own = new Set(), types = new Map()) { this.name = name; this.cls = cls; this.line = line; this.calls = calls; this.own = own; this.types = types; }
    /** The calls whose name or what they are on `fits` takes. */
    some(fits) { return this.calls.filter((c) => fits(c.name, c.on)); }
}
/** What a type is made of when it is one thing or many of it: `Set<Part>` and `&mut Vec<Part>` are Part. */
const MANY = /^(?:(?:(?:Array|Set|Box|Rc|Arc|Option|Optional|Vec|RefCell|Cell|Mutex|RwLock|List|list|Sequence|readonly|mut|dyn)\b|&)[<\[ ]*)*([\w$.]+)[\s\S]*$/;
export class Class {
    constructor(name, kind, line) { this.name = name; this.kind = kind; this.line = line; this.base = []; this.does = []; this.members = []; this.fields = new Map(); this.units = new Map(); }
    unit(name, line) { if (!this.units.has(name)) this.units.set(name, new Unit(name, this, line)); return this.units.get(name); }
    member(m) { const had = this.members.find((q) => q.name === m.name && q.static === m.static); if (had) { if (!had.type) had.type = m.type; } else this.members.push(m); if (m.type && !this.fields.has(m.name) && m.kind !== 'method') this.fields.set(m.name, m.type.replace(MANY, '$1')); }
}

/**
 * A file's `imports`, `exports` (name given out -> name here), `units` (functions, and
 * constants made of functions, with what they call), `classes`, and `types` of its constants.
 */
export function parseCode(text, path) {
    const toks = tokensOf(text, path);
    return new Reader(toks, partners(toks)).read();
}

class Reader {
    constructor(toks, to) { this.toks = toks; this.to = to; this.out = { imports: bringing(toks, to), exports: new Map(), units: new Map(), classes: new Map(), types: new Map() }; }
    is(i, t) { return !!this.toks[i] && this.toks[i].t === t; }
    end(i) { return this.to[i] < 0 ? this.toks.length : this.to[i]; }
    dotted(i) { return this.is(i - 1, '.') || this.is(i - 1, '?.'); }

    unit(name, line) { const { units } = this.out; if (!units.has(name)) units.set(name, new Unit(name, null, line)); return units.get(name); }

    read() {
        const { toks, out } = this, top = this.unit(TOP, 0);
        let from = 0, gives = '';
        const flush = (i) => { this.body(top, from, i); }, give = (name) => { if (gives) out.exports.set(gives === 'default' ? 'default' : name, name); gives = ''; };
        for (let i = 0; i < toks.length; i++) {
            const a = toks[i];
            if (a.k === 'string' || a.k === 'property' || this.dotted(i)) continue;
            if (a.t === 'export') {
                if (this.is(i + 1, '{')) { const e = this.end(i + 1); if (!this.is(e + 1, 'from')) for (const n of listed(toks, i + 2, e)) out.exports.set(n.as, n.name); flush(i); i = e; from = e + 1; continue; }
                if (this.is(i + 1, '*')) continue;
                gives = this.is(i + 1, 'default') ? 'default' : 'name';
                if (gives === 'default') { i++; if (isWord(toks[i + 1]) && !['function', 'class', 'async', 'abstract', 'new', 'await'].includes(toks[i + 1].t) && !OPENS.has(toks[i + 2]?.t) && !this.is(i + 2, '=>')) { out.exports.set('default', toks[i + 1].t); gives = ''; } }
                continue;
            }
            if (a.t === 'module' && this.is(i + 1, '.') && this.is(i + 2, 'exports') && this.is(i + 3, '=')) { this.common(i + 4); continue; }
            if (a.t === 'exports' && this.is(i + 1, '.') && this.is(i + 3, '=')) { const n = toks[i + 2].t, value = toks[i + 4]; if (isWord(value) && value.t !== 'function' && value.t !== 'async' && !OPENS.has(toks[i + 5]?.t)) out.exports.set(n, value.t); else { out.exports.set(n, n); const e = this.stop(i + 4, toks.length); flush(i); this.body(this.unit(n, a.line), i + 4, e); from = e; i = e - 1; } continue; }
            if (a.t === 'class' && a.k === 'keyword') { flush(i); const [c, e] = this.klass(i, gives === 'default' ? 'default' : ''); if (c) give(c.name); gives = ''; i = e; from = e + 1; continue; }
            if ((a.t === 'interface' || a.t === 'enum') && a.k === 'keyword' && isWord(toks[i + 1])) { flush(i); const [c, e] = this.klass(i, ''); if (c) give(c.name); i = e; from = e + 1; continue; }
            if (a.t === 'type' && isWord(toks[i + 1]) && (this.is(i + 2, '=') || this.is(i + 2, '<'))) { flush(i); let j = i + 2; if (this.is(j, '<')) j = this.angles(j); from = this.alias(i, j + 1, give); i = from - 1; continue; }
            if (a.t === 'function') {
                let j = i + 1;
                if (this.is(j, '*')) j++;
                const name = isWord(toks[j]) ? toks[j++].t : gives === 'default' ? 'default' : '';
                if (!name) continue;
                flush(i); give(name);
                const u = this.unit(name, a.line);
                i = this.func(u, j); from = i + 1; continue;
            }
            if (a.t === 'const' || a.t === 'let' || a.t === 'var') {
                let j = i + 1;
                const giving = gives;
                while (isWord(toks[j])) {
                    const name = toks[j].t, { line } = toks[j];
                    let k = j + 1;
                    gives = giving; give(name);
                    if (this.is(k, ':')) { const e = this.type(k + 1, toks.length); out.types.set(name, toks[k + 1].t); k = e; }
                    if (!this.is(k, '=')) { j = k; break; }
                    const e = this.stop(k + 1, toks.length);
                    if (this.is(k + 1, 'class')) { flush(i); from = this.klass(k + 1, name)[1] + 1; } else if (this.makes(k + 1, e)) { flush(i); this.body(this.unit(name, line), k + 1, e); from = e; } else if (this.is(k + 1, 'new') && isWord(toks[k + 2])) out.types.set(name, toks[k + 2].t);
                    j = e;
                    if (!this.is(e, ',')) break;
                    j++;
                }
                // What ended the last one may already begin the next statement.
                i = Math.max(i, j - 1); gives = '';
                continue;
            }
            // `export default` of a value: what it is made of is the file's own.
            if (gives === 'default' && a.t !== 'async' && a.t !== 'abstract') { const e = this.stop(i, toks.length); out.exports.set('default', 'default'); if (this.makes(i, e)) { flush(i); this.body(this.unit('default', a.line), i, e); from = e; i = Math.max(i, e - 1); } gives = ''; }
        }
        flush(toks.length);
        return out;
    }

    /** module.exports = something. */
    common(i) {
        const { toks, out } = this;
        if (this.is(i, '{')) for (const n of listed(toks, i + 1, this.end(i))) out.exports.set(n.name, n.as);
        else if (isWord(toks[i])) out.exports.set('default', toks[i].t);
    }
    /** `type A = { ... }` is as good as an interface; other types only have a name. */
    alias(i, j, give) {
        const { toks } = this, name = toks[i + 1].t, c = new Class(name, 'type', toks[i].line);
        give(name); this.out.classes.set(name, c);
        for (; j < toks.length; j++) {
            if (this.is(j, '{')) { this.members(c, j + 1, this.end(j)); j = this.end(j); } else if (OPENS.has(toks[j].t)) j = this.end(j); else if (isWord(toks[j]) && toks[j].k === 'type' && this.is(j + 1, '&')) c.base.push(toks[j].t);
            if (this.is(j, ';')) return j;
            if (toks[j + 1] && toks[j + 1].nl && !/^[|&=<,]/.test(toks[j + 1].t) && !/^[|&=<,]/.test(toks[j].t)) return j + 1;
        }
        return j;
    }

    /** Whether an expression makes a function somewhere. */
    makes(lo, hi) { for (let i = lo; i < hi; i++) if (this.is(i, '=>') || (this.is(i, 'function') && !this.dotted(i)) || (this.is(i, ')') && this.is(i + 1, '{'))) return true; return false; }

    /** Where an expression ends: at a comma, semicolon or closing bracket, or where a new line begins something else. */
    stop(i, hi) {
        const { toks } = this;
        for (let j = i; j < hi; j++) {
            const { t, k, nl } = toks[j], p = toks[j - 1];
            if (t === ';' || t === ',' || t === ')' || t === ']' || t === '}') return j;
            if (nl && j > i && !(t === '{' && p.t === ')') && k !== 'operator' && k !== 'punctuation' && k !== 'tag' && p.k !== 'operator' && p.k !== 'punctuation' && p.k !== 'keyword' && p.k !== 'control') return j;
            if (OPENS.has(t)) j = this.end(j);
        }
        return hi;
    }
    /** Where a type ends: before a body, a value, or the next member. */
    type(i, hi) {
        const { toks } = this;
        for (let j = i, deep = 0; j < hi; j++) {
            const { t, nl } = toks[j], open = j === i || /^(?:[|&:<,?]|=>|extends|keyof|readonly)$/.test(toks[j - 1].t);
            if (t === '<') deep++; else if (t === '>') deep--;
            if (!deep && (t === ';' || t === ',' || t === '=' || t === ')' || t === '}')) return j;
            if (!deep && nl && !open && !/^[|&]$/.test(t)) return j;
            if (t === '{' && !open && !deep) return j;
            if (OPENS.has(t)) j = this.end(j);
        }
        return hi;
    }
    angles(i) { let deep = 0; for (let j = i; j < this.toks.length; j++) { if (this.is(j, '<')) deep++; else if (this.is(j, '>') && !--deep) return j + 1; else if (this.is(j, ';')) break; else if (OPENS.has(this.toks[j].t)) j = this.end(j); } return i + 1; }

    /** From a function's `(` or `<`: its parameters and body go to a unit. Answers where it ends. */
    func(u, i) {
        if (this.is(i, '<')) i = this.angles(i);
        if (!this.is(i, '(')) return i;
        let j = this.end(i);
        this.takes(u, i, j); this.body(u, i + 1, j); j++;
        if (this.is(j, ':')) j = this.type(j + 1, this.toks.length);
        if (!this.is(j, '{')) return j - 1;
        this.body(u, j + 1, this.end(j));
        return this.end(j);
    }
    /** The names of parameters are the function's own; a type given to one says what it is. */
    takes(u, lo, hi) {
        const { toks } = this;
        for (let i = lo + 1; i < hi; i++) {
            const p = toks[i - 1].t, held = /^(?:private|public|protected|readonly)$/.test(p);
            if (!isWord(toks[i]) || !(held || /^(?:[(,{[]|\.\.\.)$/.test(p)) || (/^(?:private|public|protected|readonly)$/.test(toks[i].t) && isWord(toks[i + 1]))) continue;
            u.own.add(toks[i].t);
            const j = this.is(i + 1, '?') ? i + 2 : i + 1, type = this.is(j, ':') && isWord(toks[j + 1]) ? toks[j + 1].t : null;
            if (type) u.types.set(toks[i].t, type);
            if (held && u.cls) u.cls.member({ name: toks[i].t, kind: 'field', static: false, hidden: p === 'private' || p === 'protected', type });
        }
    }

    /** What a stretch of code calls. */
    body(u, lo, hi) {
        const { toks } = this;
        for (let i = lo; i < hi; i++) {
            const a = toks[i], n = toks[i + 1];
            if (a.k === 'string' || a.k === 'number') continue;
            if (a.t === '=>') { if (this.is(i - 1, ')')) { if (this.to[i - 1] >= 0) this.takes(u, this.to[i - 1], i - 1); } else if (isWord(toks[i - 1])) u.own.add(toks[i - 1].t); continue; }
            if (a.t === 'function' && !this.dotted(i)) { const j = isWord(n) ? i + 1 : i; if (j > i && u.name !== TOP) u.own.add(n.t); if (this.is(j + 1, '(')) this.takes(u, j + 1, this.end(j + 1)); i = j; continue; }
            if ((a.t === 'const' || a.t === 'let' || a.t === 'var') && n && u.name !== TOP) {
                if (n.t === '{' || n.t === '[') { const e = this.end(i + 1), v = this.is(e + 2, 'await') ? e + 3 : e + 2; if (!this.is(v, 'require') && !this.is(v, 'import')) for (const q of listed(toks, i + 2, e)) u.own.add(q.as); i = e; continue; }
                u.own.add(n.t);
                const at = this.is(i + 2, '=') ? i + 3 : 0;
                if (at && this.is(at, 'new') && isWord(toks[at + 1])) u.types.set(n.t, toks[at + 1].t);
                else if (this.is(i + 2, ':') && isWord(toks[i + 3])) u.types.set(n.t, toks[i + 3].t);
                else if (at && (this.is(at, 'require') || (this.is(at, 'await') && this.is(at + 1, 'import')))) u.own.delete(n.t);
                i++; continue;
            }
            if (a.t === 'this' && u.cls && this.is(i + 1, '.') && isWord(toks[i + 2]) && this.is(i + 3, '=')) {
                const type = this.is(i + 4, 'new') && isWord(toks[i + 5]) ? toks[i + 5].t : isWord(toks[i + 4]) ? u.types.get(toks[i + 4].t) || null : null;
                if (u.name === 'constructor' || type) u.cls.member({ name: toks[i + 2].t, kind: 'field', static: false, hidden: /^[#_]/.test(toks[i + 2].t), type });
                i += 3; continue;
            }
            if (a.k === 'tag') { if (a.t === '<' && n && n.k === 'type') u.calls.push({ name: n.t, on: '', make: true, line: n.line }); continue; }
            if (!isWord(a) || a.k === 'keyword' || a.k === 'control' || !n || n.t !== '(') continue;
            const e = this.end(i + 1), p = toks[i - 1];
            // A method written in an object is no call.
            if (this.is(e + 1, '{') || (this.is(e + 1, ':') && p && (p.t === '{' || p.t === ','))) { this.takes(u, i + 1, e); continue; }
            if (a.t === 'super') { u.calls.push({ name: 'constructor', on: 'super', make: false, line: a.line }); continue; }
            if (this.dotted(i)) {
                const r = toks[i - 2], far = this.is(i - 3, '.') || this.is(i - 3, '?.');
                u.calls.push({ name: a.t, on: !isWord(r) ? '?' : !far ? r.t : this.is(i - 4, 'this') ? `this.${r.t}` : '?', make: false, line: a.line });
            } else u.calls.push({ name: a.t, on: '', make: !!p && p.t === 'new', line: a.line });
        }
    }

    /** A class, interface or enum from its word on: [the Class or null, where it ends]. */
    klass(i, name) {
        const { toks, out } = this, kind = toks[i].t, { line } = toks[i];
        let j = i + 1;
        if (isWord(toks[j]) && toks[j].t !== 'extends' && toks[j].t !== 'implements') name = toks[j++].t;
        const c = new Class(name, kind, line), list = (into) => {
            for (j++; j < toks.length && !this.is(j, '{') && !this.is(j, 'implements'); j++) {
                if (this.is(j, '<')) { j = this.angles(j) - 1; continue; }
                if (isWord(toks[j]) && !this.is(j + 1, '.') && !this.is(j + 1, '(')) into.push(toks[j].t);
            }
        };
        if (this.is(j, '<')) j = this.angles(j);
        if (this.is(j, 'extends')) list(c.base);
        if (this.is(j, 'implements')) list(c.does);
        if (!this.is(j, '{')) return [null, i];
        if (name) out.classes.set(name, c);
        const e = this.end(j);
        if (kind === 'enum') { for (const n of listed(toks, j + 1, e)) c.members.push({ name: n.name, kind: 'value', static: false, hidden: false, type: null }); } else this.members(c, j + 1, e);
        return [name ? c : null, Math.min(e, toks.length - 1)];
    }

    members(c, lo, hi) {
        const { toks } = this;
        for (let i = lo; i < hi;) {
            const words = new Set();
            while (i < hi && MODIFIERS.has(toks[i].t) && toks[i + 1] && !/^(?:[(=;:?,}]|<)$/.test(toks[i + 1].t)) words.add(toks[i++].t);
            const a = toks[i];
            if (!a || i >= hi) return;
            if (a.t === '(' || a.t === '[') { i = this.end(i) + 1; if (a.t === '(') continue; }
            else if (a.t === '{') { this.body(c.unit('constructor', a.line), i + 1, this.end(i)); i = this.end(i) + 1; continue; }
            else if (!isWord(a) && a.k !== 'string') { i++; continue; } else i++;
            const name = a.t === '[' ? '' : a.k === 'string' ? quoted(a) : a.t, m = { name, kind: 'field', static: words.has('static'), hidden: words.has('private') || words.has('protected') || /^[#_]/.test(name), type: null };
            while (this.is(i, '?') || this.is(i, '!')) i++;
            if (this.is(i, '<')) i = this.angles(i);
            if (this.is(i, '(')) {
                const q = this.end(i), u = name && c.kind === 'class' ? c.unit(name, a.line) : new Unit(name, c, a.line);
                m.kind = words.has('get') || words.has('set') ? 'field' : 'method';
                m.takes = said(toks, i + 1, q, 18);
                if (this.is(q + 1, ':')) { const e = this.type(q + 2, hi); m.type = said(toks, q + 2, e, 18); }
                i = this.func(u, i) + 1;
            } else {
                if (this.is(i, ':')) { const e = this.type(i + 1, hi); m.type = said(toks, i + 1, e, 22); i = e; }
                if (this.is(i, '=')) {
                    const e = this.stop(i + 1, hi), made = this.makes(i + 1, e);
                    if (made) m.kind = 'method'; else if (this.is(i + 1, 'new') && isWord(toks[i + 2])) m.type ||= toks[i + 2].t;
                    this.body(c.unit(made ? name : 'constructor', a.line), i + 1, e); i = e;
                }
            }
            if (name && name !== 'constructor') c.member(m);
        }
    }
}
