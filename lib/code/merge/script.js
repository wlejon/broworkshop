// script.js — JavaScript, TypeScript and JSON as lists for three.js: statements, members of classes, cases, imports, the keys
// of objects and what is in arrays. By tokens: what these do not tell for sure is one thing, with its text.

import { tokensOf } from '../format/tokens.js';
import { between, lineList, named, nameList, sepList, Tokens } from './items.js';

const MODS = /^(?:export|default|declare|async|abstract)$/, NAMED = /^(?:function|class|interface|enum|namespace|module)$/;
const BLOCKS = /^(?:if|for|while|do|try|switch|with)$/;
const BEGINS = /^(?:import|export|const|let|var|function|class|interface|type|enum|declare|abstract|async|return|if|for|while|do|try|switch|throw|break|continue)$/;
const GOES_ON = /^(?:return|typeof|new|in|of|instanceof|extends|implements|as|from|import|export|const|let|var|type|case|delete|void|await|else|keyof|is|satisfies|default|declare|abstract)$/;
const FOLLOWS = /^(?:in|instanceof|of|as|satisfies|extends|implements|is|from)$/;
const MEMBER = /^(?:public|private|protected|static|readonly|abstract|override|declare|async|get|set|accessor|\*)$/;
const plain = (k) => (k.type === 'string' ? k.value.slice(1, -1) : k.value);
const spaced = (s) => s.replace(/\s+/g, ' ').trim();

export function readScript(text, language) {
    const all = tokensOf(text, language), T = new Tokens(text, all.filter((t) => t.type !== 'comment' && t.type !== 'line'), all.filter((t) => t.type === 'comment' || t.type === 'line')), n = T.t.length;
    if (language === 'json') return lineList(T, 0, text.length, n ? [{ start: T.t[0].start, end: T.t[n - 1].end, kind: 'value', key: 'all', name: '', holes: () => holesIn(T, 0, n) }] : []);
    return lineList(T, 0, text.length, statements(T, 0, n));
}

function statements(T, a, b) {
    const out = [];
    for (let i = a; i < b;) { const e = Math.max(i + 1, Math.min(b, statementEnd(T, i, b))); out.push({ start: T.t[i].start, end: T.t[e - 1].end, ...identity(T, i, e) }); i = e; }
    return out;
}

// ── Where things end ────────────────────────────────────────────────────────

function statementEnd(T, i, b) {
    let k = i;
    while (k + 1 < b && T.word(k) && MODS.test(T.v(k))) k++;
    if (T.v(k) === 'const' && T.v(k + 1) === 'enum') k++;
    const w = T.word(k) ? T.v(k) : '';
    if (NAMED.test(w) && T.type(k + 1) !== 'mark' || w === 'function' || w === 'class') { const body = bodyOf(T, k, b); return body < 0 ? plainEnd(T, k, b) : T.to[body] + 1; }
    if (BLOCKS.test(w) || T.v(k) === '{') return blockEnd(T, k, b);
    if (w && T.v(k + 1) === ':') return statementEnd(T, k + 2, b);
    return plainEnd(T, k, b);
}

/** The bracket that opens the body of a function or a class, or -1. */
function bodyOf(T, k, b) {
    for (let j = k + 1, deep = 0; j < b; j = T.next(j)) {
        const v = T.v(j), p = T.v(j - 1);
        if (v === ';' || (j > k + 1 && T.nl(j) && T.word(j) && NAMED.test(v))) return -1;
        if (v === '<') deep++; else if (v === '>') deep--;
        else if (v === '{' && deep <= 0 && !/^(?:[:|&,<]|=>|is|keyof)$/.test(p)) return j;
    }
    return -1;
}

function blockEnd(T, k, b) {
    const v = T.v(k), after = (j) => (T.v(j) === '(' ? T.next(j) : j);
    if (k >= b) return b;
    if (v === '{') return T.next(k);
    if (v === 'try') {
        let e = T.next(k + 1);
        if (T.v(e) === 'catch') e = T.next(after(e + 1));
        return T.v(e) === 'finally' ? T.next(e + 1) : e;
    }
    if (v === 'do') { const e = statementEnd(T, k + 1, b), z = T.v(e) === 'while' ? after(e + 1) : e; return T.v(z) === ';' ? z + 1 : z; }
    if (v === 'switch') return T.next(after(k + 1));
    let e = statementEnd(T, after(T.v(k + 1) === 'await' ? k + 2 : k + 1), b);
    if (v === 'if' && T.v(e) === 'else' && e < b) e = statementEnd(T, e + 1, b);
    return e;
}

// Whether a line end before a token ends what was there.
function endsBefore(T, j) {
    const p = T.t[j - 1], c = T.t[j], pv = T.v(j - 1), v = T.v(j), begins = T.word(j) && BEGINS.test(v);
    if (p.type === 'mark' && !/^(?:[)\]}]|\+\+|--)$/.test(pv) && !(begins && /^[>!]$/.test(pv))) return false;
    if (T.word(j - 1) && GOES_ON.test(pv) && T.v(j - 2) !== '.') return false;
    if (c.type === 'template') return false;
    return c.type === 'mark' ? /^(?:[@{}]|\+\+|--)$/.test(v) : !(T.word(j) && FOLLOWS.test(v));
}

function plainEnd(T, k, b) {
    for (let j = k; j < b; j = T.next(j)) { if (T.v(j) === ';') return j + 1; if (j > k && T.nl(j) && endsBefore(T, j)) return j; }
    return b;
}

// ── What they are ───────────────────────────────────────────────────────────

const holed = (key, T, open, list) => (list ? [{ key, from: T.t[open].end, to: T.t[T.to[open]].start, list }] : []);

function identity(T, a, e) {
    let k = a;
    while (k + 1 < e && T.word(k) && MODS.test(T.v(k))) k++;
    const w = T.word(k) ? T.v(k) : '', first = T.v(a), text = T.slice(a, e), holes = () => holesIn(T, a, e);
    if (first === 'import' && T.v(a + 1) !== '(' && T.v(a + 1) !== '.') {
        const source = T.t.slice(a, e).filter((t) => t.type === 'string').pop(), from = source ? plain(source) : '';
        let open = a;
        while (open < e && T.v(open) !== '{') open++;
        const form = open < e && T.v(open - 1) !== 'with' ? '{}' : T.t[a + 1].type === 'string' ? '' : T.v(a + 1) === '*' ? '*' : 'one';
        return { kind: 'import', key: `import ${form} ${T.v(a + 1) === 'type' ? 'type ' : ''}${from}`, name: `import from '${from}'`, holes: () => (form === '{}' ? holed('names', T, open, nameList(T, open)) : []) };
    }
    if (first === 'export' && (T.v(a + 1) === '{' || (T.v(a + 1) === 'type' && T.v(a + 2) === '{'))) {
        const open = T.v(a + 1) === '{' ? a + 1 : a + 2, shut = T.to[open], from = T.type(shut + 2) === 'string' && shut + 2 < e ? plain(T.t[shut + 2]) : '';
        return { kind: 'import', key: `export {} ${from}`, name: from ? `export from '${from}'` : 'export', holes: () => holed('names', T, open, nameList(T, open)) };
    }
    if (NAMED.test(w) || (w === 'type' && T.word(k + 1) && /^[=<]$/.test(T.v(k + 2)))) {
        const n = T.v(k + 1) === '*' ? k + 2 : k + 1, id = n < e && (T.word(n) || T.type(n) === 'string') ? plain(T.t[n]) : 'default';
        if (T.v(k) !== 'function' || id !== 'default' || first === 'export') return { kind: 'decl', key: id, id, name: `${w} ${id}`, holes };
    }
    if (/^(?:const|let|var)$/.test(w)) {
        if (T.v(k + 1) === 'enum') return { kind: 'decl', key: T.v(k + 2), id: T.v(k + 2), name: `enum ${T.v(k + 2)}`, holes };
        const names = [];
        for (let j = k + 1; j < e; j = T.next(j)) if ((j === k + 1 || T.v(j - 1) === ',') && (T.word(j) ? /^(?:[=:;,!]|)$/.test(T.v(j + 1)) || j + 1 >= e || T.nl(j + 1) : /^[[{]$/.test(T.v(j)))) names.push(T.word(j) ? T.v(j) : spaced(T.slice(j, T.next(j))));
        if (names.length) return { kind: 'decl', key: names.join(', '), id: names[0], name: `${w} ${named(names.join(', '))}`, holes };
    }
    if (first === 'export' && T.v(a + 1) === 'default') return { kind: 'decl', key: 'default', id: 'default', name: 'export default', holes };
    if (T.word(k) && !BEGINS.test(w)) {
        for (let j = k; j < e; j = T.next(j)) {
            const v = T.v(j);
            if (v === '=') { const to = spaced(T.slice(k, j)); return { kind: 'statement', key: `${to} =`, id: T.v(j - 1), name: named(to), holes }; }
            if (v !== '(') continue;
            const what = spaced(T.slice(k, j)), said = T.type(j + 1) === 'string' ? T.t[j + 1].value : '';
            if (T.next(j) >= e || T.v(T.next(j)) === ';') return { kind: 'statement', key: said ? `${what}(${said}` : spaced(text), name: named(said ? `${what}(${said})` : text), weak: true, holes };
            break;
        }
    }
    return { kind: 'statement', key: spaced(text), name: named(text), weak: true, holes };
}

// ── Members ─────────────────────────────────────────────────────────────────

function members(T, open) {
    const b = T.to[open], out = [];
    for (let i = open + 1; i < b;) {
        if (T.v(i) === ';') { i++; continue; }
        let k = i;
        // @a and @a.b(c) before it.
        while (k < b && (T.v(k)[0] === '@')) { k += T.v(k) === '@' ? 2 : 1; while (T.v(k) === '.') k += 2; if (T.v(k) === '(') k = T.next(k); }
        let had = '';
        while (k + 1 < b && MEMBER.test(T.v(k)) && !/^(?:[(=;:?!,<}]|)$/.test(T.type(k + 1) === 'string' ? 'x' : T.v(k + 1))) { if (/^(?:static|get|set)$/.test(T.v(k))) had += `${T.v(k)} `; k++; }
        const e = Math.min(b, memberEnd(T, k, b)), at = T.v(k) === '[' ? T.next(k) : k + 1, name = T.v(k) === '{' ? 'block' : T.type(k) === 'string' ? plain(T.t[k]) : spaced(T.slice(k, at)), from = i;
        out.push({ start: T.t[i].start, end: T.t[e - 1].end, kind: 'member', key: had + name, id: name, name: had + name, holes: () => holesIn(T, from, e) });
        i = e;
    }
    return lineList(T, T.t[open].end, T.t[b].start, out);
}

function memberEnd(T, k, b) {
    if (T.v(k) === '{') return T.next(k);
    let called = false, value = false, deep = 0;
    for (let j = k; j < b; j = T.next(j)) {
        const v = T.v(j);
        if (!value) { if (v === '<') deep++; else if (v === '>') deep--; }
        if (v === ';' || (v === ',' && !value && deep <= 0)) return j + 1;
        if (j > k && T.nl(j) && v !== '{' && endsBefore(T, j)) return j;
        if (v === '(' && !value) called = true;
        if (v === '=') value = true;
        if (v === '{' && called && !value && !/^(?:[:|&,<]|=>|is|keyof)$/.test(T.v(j - 1))) return T.next(j);
    }
    return b;
}

// ── Lists in the middle of code ─────────────────────────────────────────────

const VALUE = /^(?:[=(,[?:]|=>|return|default|throw|yield|await|\|\||&&|\?\?|\|\|=|&&=|\?\?=|\.\.\.|const|let|var|of|in|new)$/;

/** The outermost lists between two tokens: classes, switches, objects and arrays, each with a key that says whose it is. */
export function holesIn(T, a, e) {
    const out = [], stack = [];
    let j = a, head = a;
    while (head + 1 < e && T.word(head) && (MODS.test(T.v(head)) || (T.v(head) === 'const' && T.v(head + 1) === 'enum'))) head++;
    const go = (key, open, list) => { if (!list) return false; out.push(...holed(key, T, open, list)); j = T.to[open]; return true; };
    for (; j < e; j++) {
        while (stack.length && T.to[stack[stack.length - 1]] <= j) stack.pop();
        const v = T.v(j), dotted = /^\??\.$/.test(T.v(j - 1));
        if (T.word(j) && !dotted && T.v(j + 1) !== ':') {
            if (/^(?:class|interface|enum|namespace|module)$/.test(v) && (T.word(j + 1) || (v === 'class' && T.v(j + 1) === '{'))) {
                // That of the thing itself has no name in its key: it may be another in one version.
                const open = bodyOf(T, j, e), key = j === head ? 'body' : `${v} ${T.v(j + 1)}`;
                if (open > 0 && go(key, open, v === 'enum' ? nameList(T, open) : /^(?:class|interface)$/.test(v) ? members(T, open) : lineList(T, T.t[open].end, T.t[T.to[open]].start, statements(T, open + 1, T.to[open])))) continue;
            }
            if (v === 'switch' && T.v(j + 1) === '(') { const open = T.next(j + 1); if (T.v(open) === '{' && go(`switch ${spaced(T.slice(j + 1, open))}`, open, cases(T, open, holesIn))) continue; }
        }
        if (v !== '{' && v !== '[' && v !== '(') continue;
        const p = T.v(j - 1);
        if (v !== '(' && (!j || (VALUE.test(p) && !(v === '{' && p === '=>')))) { const key = j === a ? v : !stack.length && (p === '=' || p === ':') ? `${v} ${p}` : `${v} ${ownerOf(T, j, a, stack)}`; if (go(key, j, v === '{' ? objectList(T, j) : arrayList(T, j))) continue; }
        stack.push(j);
    }
    return out;
}

// What a value is of: the name before = or :, or the call that it is given to and as which.
function ownerOf(T, j, a, stack) {
    const p = T.v(j - 1);
    if (p === '=' || p === ':') { let k = j - 1; while (k > a && j - k < 8 && !/^[;{}(,]$/.test(T.v(k - 1))) k--; return `${p} ${spaced(T.slice(k, j - 1))}`; }
    if (/^(?:const|let|var)$/.test(p)) { const e = T.next(j) + 1; return `${p} ${spaced(T.slice(e, Math.min(e + 4, T.t.length)))}`; }
    const open = stack[stack.length - 1];
    if (open === undefined || (T.v(open) !== '(' && T.v(open) !== '[')) return p;
    let k = open, n = 0;
    while (k > a && open - k < 6 && (T.word(k - 1) || T.v(k - 1) === '.')) k--;
    for (let i = open + 1; i < j; i = T.next(i)) if (T.v(i) === ',') n++;
    return `${spaced(T.slice(k, open))}(${T.type(open + 1) === 'string' ? T.t[open + 1].value : ''} ${n}`;
}

function objectList(T, open) {
    const ranges = between(T, open + 1, T.to[open]), nodes = [];
    if (!ranges) return null;
    for (const [a, b] of ranges) {
        for (let i = a; i < b; i = T.next(i)) if (T.v(i) === ';') return null;
        const start = T.t[a].start, end = T.t[b - 1].end, holes = () => holesIn(T, a, b);
        if (T.v(a) === '...') { nodes.push({ start, end, kind: 'key', key: spaced(T.slice(a, b)), name: named(T.slice(a, b)), weak: true, holes }); continue; }
        let k = a, had = '';
        while (k + 1 < b && /^(?:get|set|async|\*)$/.test(T.v(k)) && !/^[:(,=]$/.test(T.v(k + 1))) { if (/^[gs]et$/.test(T.v(k))) had = `${T.v(k)} `; k++; }
        const n = T.v(k) === '[' ? T.next(k) : k + 1;
        if (T.v(k) !== '[' && !T.word(k) && T.type(k) !== 'string' && T.type(k) !== 'number') return null;
        if (n < b && !/^[:(=<?]$/.test(T.v(n))) return null;
        const key = T.v(k) === '[' ? spaced(T.slice(k, n)) : plain(T.t[k]);
        nodes.push({ start, end, kind: 'key', key: had + key, id: key, name: had + key, holes });
    }
    return sepList(T, T.t[open].end, T.t[T.to[open]].start, nodes);
}

const TELLS = /^(?:id|name|key|title|path|file|label)$/;
/** What is in an array; not one of numbers, which is one value. `idOf` gives the key of an element that has one. */
export function arrayList(T, open, holes = holesIn, idOf = keyed) {
    const ranges = between(T, open + 1, T.to[open]);
    if (!ranges || ranges.some(([a]) => T.type(a) === 'number' || /^[-+]$/.test(T.v(a)))) return null;
    return sepList(T, T.t[open].end, T.t[T.to[open]].start, ranges.map(([a, b]) => {
        const text = T.slice(a, b), id = idOf(T, a);
        return { start: T.t[a].start, end: T.t[b - 1].end, kind: 'element', key: id || spaced(text), id, name: id || named(text), weak: !id, holes: () => holes(T, a, b) };
    }));
}
function keyed(T, a) {
    if (T.v(a) !== '{') return '';
    for (let i = a + 1; i < T.to[a]; i = T.next(i)) if ((i === a + 1 || T.v(i - 1) === ',') && T.v(i + 1) === ':' && T.type(i + 2) === 'string' && TELLS.test(plain(T.t[i]))) return plain(T.t[i + 2]);
    return '';
}

/** The cases of a switch; those that go on into the next are one with it. */
export function cases(T, open, holes) {
    const b = T.to[open], starts = [], out = [];
    for (let i = open + 1; i < b; i = T.next(i)) {
        if (T.v(i) !== 'case' && !(T.v(i) === 'default' && T.v(i + 1) === ':')) continue;
        // The colon of it, not those of a ? in it.
        let k = i + 1, deep = 0;
        for (; k < b; k = T.next(k)) { const v = T.v(k); if (v === '?') deep++; else if (v === ':' && !deep--) break; }
        starts.push([i, k]);
        i = k;
    }
    if (starts.length && starts[0][0] !== open + 1) return null;
    for (let n = 0; n < starts.length; n++) {
        const [a, label] = starts[n], ends = () => (n + 1 < starts.length ? starts[n + 1][0] : b), leaves = (from) => { for (let i = from; i < ends(); i++) if (/^(?:break|return|throw|continue|goto|co_return)$/.test(T.v(i))) return true; return false; };
        while (n + 1 < starts.length && !leaves(starts[n][1] + 1)) n++;
        const e = ends(), key = spaced(T.slice(a, label));
        out.push({ start: T.t[a].start, end: T.t[e - 1].end, kind: 'case', key, name: key, holes: () => holes(T, label + 1, e) });
    }
    return lineList(T, T.t[open].end, T.t[b].start, out);
}
