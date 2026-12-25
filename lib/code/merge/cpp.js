// cpp.js — C and C++ as lists for three.js: includes, what namespaces and classes have in them, enumerators and cases.

import { readCpp } from '../cpp/read.js';
import { lineList, named, nameList, Tokens } from './items.js';
import { arrayList, cases } from './script.js';

const spaced = (s) => s.replace(/\s+/g, ' ').trim();

export function readNative(text) {
    const m = readCpp(text);
    if (m.odd) throw new Error('a bracket is not closed');
    const T = new Tokens(text, m.t, m.comments);
    T.directives = m.directives;
    // What is declared, by where that begins: the first name of it.
    T.heads = new Map();
    for (const d of m.decls) if (d.head !== undefined && !T.heads.has(d.head)) T.heads.set(d.head, d);
    return outer(T, 0, text.length, 0, T.t.length, 'decl');
}

function outer(T, from, to, a, b, kind) {
    const nodes = [];
    for (let i = a; i < b;) {
        const first = i;
        let e;
        if (/^(?:public|private|protected|signals|slots)$/.test(T.v(i)) && (T.v(i + 1) === ':' || T.v(i + 2) === ':')) {
            e = i + (T.v(i + 1) === ':' ? 2 : 3);
            const key = spaced(T.slice(i, e - 1));
            nodes.push({ start: T.t[i].start, end: T.t[e - 1].end, kind: 'label', key, name: key });
        } else {
            e = Math.min(b, Math.max(i + 1, endOf(T, i, b)));
            const d = T.heads.get(T.t[i].start), said = T.slice(i, e), last = e, own = d ? { kind, key: (d.qualifier ? `${d.qualifier}::` : '') + d.name, id: d.name, name: `${d.kind} ${d.name}` } : { kind: 'statement', key: spaced(said), name: named(said), weak: true };
            // A name that is only announced is not the thing.
            if (d && d.forward) own.key = `${d.name};`;
            // namespace { ... } and extern "C" { ... }
            const open = T.v(i) === 'namespace' ? i + 1 : T.v(i) === 'extern' && T.type(i + 1) === 'string' ? i + 2 : -1;
            if (!d && T.v(open) === '{') Object.assign(own, { kind, key: T.v(i), name: T.v(i), weak: false });
            nodes.push({ start: T.t[i].start, end: T.t[e - 1].end, ...own, holes: () => holesIn(T, first, last) });
        }
        i = e;
    }
    // What stands between them for the preprocessor.
    const lines = T.directives.filter((x) => x.start >= from && x.end <= to && !nodes.some((n) => n.start < x.start && n.end > x.start)).map((x) => {
        const said = spaced(x.text), define = /^# ?define (\w+)/.exec(said), include = /^# ?include (.+)/.exec(said);
        return { start: x.start, end: x.end, name: named(said), ...(define ? { kind: 'define', key: define[1], id: define[1] } : include ? { kind: 'import', key: include[1] } : { kind: 'directive', key: said, weak: true }) };
    });
    return lineList(T, from, to, [...nodes, ...lines].sort((p, q) => p.start - q.start));
}

// The token after a declaration that begins at one.
function endOf(T, i, b) {
    let called = false, value = false, tag = false, list = false;
    for (let j = i; j < b; j = T.next(j)) {
        const v = T.v(j);
        if (v === ';') return j + 1;
        // After a macro on a line of its own.
        if (j > i && T.nl(j) && /^(?:public|private|protected)$/.test(v) && T.v(j + 1) === ':') return j;
        if (v === '(') called = true;
        else if (v === '=' && T.v(j - 1) !== 'operator') value = true;
        else if (/^(?:class|struct|union|enum)$/.test(v) && !called) tag = true;
        else if (v === ':' && called) list = true;
        else if (v === '{') {
            const e = T.next(j);
            if (T.v(i) === 'namespace' || (T.v(i) === 'extern' && T.type(i + 1) === 'string') || (T.v(i) === 'inline' && T.v(i + 1) === 'namespace')) return e;
            if (value || (tag && !called) || !called) continue;
            // In `: a{1}, b{2} {` only the last is the body.
            if (list && /^[,{]$/.test(T.v(e)) && e < b) continue;
            return T.v(e) === ';' && e < b ? e + 1 : e;
        }
    }
    return b;
}

function holesIn(T, a, e) {
    const out = [];
    let j = a, called = false;
    const go = (key, open, list) => { if (!list) return false; out.push({ key, from: T.t[open].end, to: T.t[T.to[open]].start, list }); j = T.to[open]; return true; };
    for (; j < e; j++) {
        const v = T.v(j);
        if (v === '(') called = true;
        if (/^(?:namespace|class|struct|union|enum)$/.test(v) && (!called || T.word(j + 1))) {
            let open = j + 1;
            while (open < e && !/^[{;()=]$/.test(T.v(open))) open++;
            if (T.v(open) !== '{' || open >= e) continue;
            const key = called ? `${v} ${T.v(j + 1)}` : 'body', from = T.t[open].end, to = T.t[T.to[open]].start;
            if (go(key, open, v === 'enum' ? nameList(T, open) : outer(T, from, to, open + 1, T.to[open], v === 'namespace' ? 'decl' : 'member'))) continue;
        }
        if (v === 'extern' && T.type(j + 1) === 'string' && T.v(j + 2) === '{' && j === a) { const open = j + 2; if (go('body', open, outer(T, T.t[open].end, T.t[T.to[open]].start, open + 1, T.to[open], 'decl'))) continue; }
        if (v === 'switch' && T.v(j + 1) === '(') { const open = T.next(j + 1); if (T.v(open) === '{' && go(`switch ${spaced(T.slice(j + 1, open))}`, open, cases(T, open, holesIn))) continue; }
        // `Type names[] = { ... }`
        if (v === '{' && (j === a || T.v(j - 1) === '=')) {
            let k = j - 1;
            while (k > a && j - k < 8 && !/^[;{}(,]$/.test(T.v(k - 1))) k--;
            if (go(j === a ? '{' : called ? `{ ${spaced(T.slice(k, j))}` : '{ =', j, arrayList(T, j, holesIn, firstText))) continue;
        }
    }
    return out;
}

// `{ "name", ... }` is known by its first text.
const firstText = (T, a) => (T.v(a) === '{' && T.type(a + 1) === 'string' ? T.t[a + 1].value.slice(1, -1) : '');
