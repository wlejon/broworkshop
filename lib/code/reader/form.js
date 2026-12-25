// form.js — looking for Python, Go, C and C++ by its form, and putting other code in its place: what js/pattern.js
// does for JavaScript, with the same patterns and the same answers.
//
//   await searchForm(project, 'foo($a, $...rest)', { language: 'python' });
//   await replaceForm(project, 'if $a == None:\n    return $b', 'if $a is None:\n    return $b', { language: 'python' });
//
// It goes by tokens and by which operator binds closer, and not by a tree: $a stands for one expression, for a type or a
// whole statement where one stands, $...rest for a list of them. Spaces, comments, line ends that mean nothing and a
// comma after the last of a list do not matter. A pattern in Python may have several lines, with their indentation.

import { clock } from '../lexer.js';
import { applied, doubt, indentAt, line, lineStart, nameOfFile, refuse } from '../js/refactor.js';
import { CPP } from '../cpp/project.js';
import { RESERVED as CPP_WORDS, tokensOf as cppTokens } from '../cpp/read.js';
import { GO } from '../go/project.js';
import { BUILTINS as GO_NAMES, RESERVED as GO_WORDS, tokensOf as goTokens } from '../go/read.js';
import { PYTHON } from '../python/project.js';
import { BUILTINS as PYTHON_NAMES, RESERVED as PYTHON_WORDS, tokensOf as pythonTokens } from '../python/read.js';
import { plannedBy, ReadFiles } from './base.js';

// ── The languages ───────────────────────────────────────────────────────────

// How close an operator binds; those that take the right side first are in `right`.
const table = (rows) => { const out = new Map(); for (const [n, list] of rows) for (const v of list.split(' ')) out.set(v, n); return out; };
const words = (text) => new Set(text.split(' '));
const SETS = '= += -= *= /= %= &= |= ^= <<= >>=';
const LANGUAGES = {
    python: {
        files: PYTHON, reserved: PYTHON_WORDS, names: PYTHON_NAMES,
        binds: table([[1, `${SETS} //= **= @= := ->`], [2, 'lambda'], [3, 'if else'], [4, 'or'], [5, 'and'], [7, 'in is < > == != <= >= not'], [8, '|'], [9, '^'], [10, '&'], [11, '<< >>'], [12, '+ -'], [13, '* / // % @'], [15, '**']]),
        unary: table([[6, 'not'], [14, '+ - ~'], [16, 'await'], [1, '* **']]), right: words('** lambda if else'), after: words('. ( ['),
        stops: words('assert async break class continue def del elif except finally for from global import nonlocal pass raise return try while with yield'), makes: words('def class'),
    },
    go: {
        files: GO, reserved: GO_WORDS, names: GO_NAMES,
        binds: table([[1, `${SETS} := &^=`], [2, '<-'], [4, '||'], [5, '&&'], [7, '== != < <= > >='], [12, '+ - | ^'], [13, '* / % << >> & &^']]),
        unary: table([[14, '+ - ! ^ * & <-']]), right: words('='), after: words('. ( ['),
        stops: words('break case const continue default defer else fallthrough for go goto if import package return select switch type var'), makes: words('func'),
    },
    cpp: {
        files: CPP, reserved: CPP_WORDS, names: new Set(),
        binds: table([[1, SETS], [2, '? :'], [4, '||'], [5, '&&'], [6, '|'], [7, '^'], [8, '&'], [9, '== !='], [10, '< > <= >='], [11, '<=> << >>'], [12, '+ -'], [13, '* / %'], [15, '.* ->*']]),
        unary: table([[14, '+ - ! ~ * & ++ --']]), right: words('= ? :'), after: words('. -> :: ( ['),
        stops: words('break case catch class continue default do else enum for goto if namespace return struct switch throw try typedef using while co_return'), makes: words('void int bool char float double auto long short unsigned signed'),
    },
};
LANGUAGES.c = LANGUAGES.cpp;
/** The languages that are searched here. */
export const FORMS = Object.keys(LANGUAGES);
/** The language of a file as searchForm takes it, or ''. */
export const formOf = (file) => (PYTHON.test(file) ? 'python' : GO.test(file) ? 'go' : CPP.test(file) ? 'cpp' : '');

const IN = '\u21e5', OUT = '\u21e4', OPENS = new Set(['(', '[', '{', IN]), SHUT = { ')': '(', ']': '[', '}': '{', [OUT]: IN };
const isEnd = (t) => !t || (t.type === 'mark' && (t.value === ';' || t.value === '\n' || t.value === '}' || t.value === OUT));
const isBreak = (t) => t.type === 'mark' && (t.value === ';' || t.value === '\n');

/** A text as the tokens that count, with the ends of lines and the indentation of Python as marks: { text, t, mate, comments, odd }. */
function readTokens(text, language) {
    const { tokens, comments, lines } = (language === 'python' ? pythonTokens : language === 'go' ? goTokens : cppTokens)(text);
    let all = tokens;
    if (lines) {
        all = [];
        const depth = [], mark = (value, at) => all.push({ type: 'mark', value, start: at, end: at });
        for (const l of lines) {
            const at = tokens[l.from].start, last = tokens[l.to - 1].end;
            if (depth.length && l.indent > depth[depth.length - 1]) { mark(IN, at); depth.push(l.indent); } else if (!depth.length) depth.push(l.indent);
            // A block ends its statement, as the end of a line does another.
            while (depth.length > 1 && l.indent < depth[depth.length - 1]) { const end = all[all.length - 1].end; mark(OUT, end); mark('\n', end); depth.pop(); }
            all.push(...tokens.slice(l.from, l.to));
            mark('\n', last);
        }
        const end = all.length ? all[all.length - 1].end : 0;
        while (depth.length > 1) { mark(OUT, end); mark('\n', end); depth.pop(); }
    }
    const t = [];
    for (const k of all) {
        const last = t[t.length - 1];
        // Nothing comes between the last thing of a list and its bracket.
        if (last && k.type === 'mark' && SHUT[k.value] && k.value !== OUT && last.type === 'mark' && (last.value === ',' || (last.value === ';' && language === 'go'))) t.pop();
        t.push(k);
    }
    const mate = new Map(), open = [];
    let odd = false;
    t.forEach((k, i) => {
        if (k.type !== 'mark') return;
        if (OPENS.has(k.value)) open.push(i);
        else if (SHUT[k.value]) { if (open.length && t[open[open.length - 1]].value === SHUT[k.value]) { mate.set(i, open[open.length - 1]); mate.set(open.pop(), i); } else odd = true; }
    });
    return { text, t, mate, comments, odd: odd || open.length > 0 };
}
const READERS = Object.fromEntries(FORMS.map((language) => [language, (text) => readTokens(text, language)]));

// The kind of quotes matters in all but Python.
const keyOf = (k, python) => { const m = python && k.type === 'string' && /^([A-Za-z]*)(['"])([^'"\\]*)\2$/.exec(k.value); return m ? `${m[1]}"${m[3]}"` : k.value; };

// Whether a mark or a word stands between two things or before one: { n, unary } or null.
function binding(L, t, i) {
    const k = t[i];
    if (!k || k.type === 'string' || k.type === 'number') return null;
    const p = t[i - 1], v = k.value, first = !p || (p.type === 'mark' ? !/^[)\]}]$/.test(p.value) && !((p.value === '++' || p.value === '--')) : p.type === 'word' && L.reserved.has(p.value) && !/^(?:None|True|False|this|nullptr|true|false)$/.test(p.value));
    if (v === 'not' && p && p.value === 'is') return null;
    if (first && L.unary.has(v)) return { n: L.unary.get(v), unary: true };
    if (v === 'not' && t[i + 1] && t[i + 1].value === 'in') return { n: 7, unary: false };
    return !first && L.binds.has(v) ? { n: L.binds.get(v), unary: false } : v === 'lambda' ? { n: 2, unary: true } : null;
}
// The loosest operator from a to b that is in no bracket; 100 where there is none.
function loosest(L, { t, mate }, a, b) { let n = 100; for (let i = a; i < b; i++) { const o = binding(L, t, i); if (o) n = Math.min(n, o.n); if (mate.has(i) && mate.get(i) > i) i = mate.get(i); } return n; }

// ── Patterns ────────────────────────────────────────────────────────────────

const ONE = '\u01c2v_', LIST = '\u01c2l_';
const metaOf = (k) => (k.type !== 'word' || k.value[0] !== '\u01c2' ? null : { name: k.value.slice(3), list: k.value.startsWith(LIST) });

/** A pattern read: { text, t, mate, metas, names: Map name → whether it is a list, words, n, whole }. */
export function readForm(pattern, language) {
    const L = LANGUAGES[language];
    if (!L) throw new Error(`${language} cannot be searched by form: ${FORMS.join(', ')}`);
    let text = String(pattern).replace(/^\s*\n|\s+$/g, '');
    if (!text.trim()) throw new Error('The pattern is empty');
    // As far in as its first line is, the others are too.
    const lead = /^[ \t]*/.exec(text)[0];
    text = text.split('\n').map((l) => (l.startsWith(lead) ? l.slice(lead.length) : l)).join('\n').replace(/\$\.\.\.([A-Za-z_]\w*)/g, `${LIST}$1`).replace(/\$([A-Za-z_]\w*)/g, `${ONE}$1`);
    const p = READERS[language](text), { t } = p;
    if (p.odd) throw new Error('The pattern has a bracket too many or too few');
    for (const k of t) if (k.type === 'string') k.value = k.value.replaceAll(LIST, '$...').replaceAll(ONE, '$');
    while (t.length && t[t.length - 1].type === 'mark' && (t[t.length - 1].value === '\n' || (t[t.length - 1].value === ';' && t[t.length - 1].start === t[t.length - 1].end))) t.pop();
    if (!t.length) throw new Error('The pattern is only a comment');
    const names = new Map(), known = new Set(), metas = t.map((k, i) => {
        const m = metaOf(k);
        if (!m) { if (k.type === 'word' && !L.reserved.has(k.value) && !L.names.has(k.value)) known.add(k.value); return null; }
        if (names.has(m.name) && names.get(m.name) !== m.list) throw new Error(`${m.name} is one thing and a list`);
        names.set(m.name, m.list);
        // Alone in its place, it stands for a statement.
        const before = t[i - 1], after = t[i + 1];
        return { ...m, wide: t.length > 1 && (!before || isBreak(before) || before.value === '{' || before.value === IN) && isEnd(after) };
    });
    let whole = L.stops.has(t[0].value), n = 100;
    for (let i = 0; i < t.length; i++) { if (isBreak(t[i])) whole = true; const o = binding(L, t, i); if (o) n = Math.min(n, o.n); if (p.mate.get(i) > i) i = p.mate.get(i); }
    if (n === 1 && t.some((k, i) => L.binds.get(k.value) === 1 && (language !== 'python' || k.value !== ':=') && binding(L, t, i))) whole = true;
    if (language === 'python' && t.some((k) => k.value === IN)) whole = true;
    if (metas.every((m) => m)) throw new Error('This pattern fits everything');
    return { ...p, metas, names, words: known, n, whole };
}

// ── Finding ─────────────────────────────────────────────────────────────────

class Fitting {
    constructor(L, pat, d) { Object.assign(this, { L, pat, d }); const python = L === LANGUAGES.python; this.keys = d.t.map((k) => keyOf(k, python)); this.wanted = pat.t.map((k) => keyOf(k, python)); }

    // Where what a name stands for may end, the nearest first.
    * ends(j, i) {
        const { L, pat, d: { t, mate } } = this, { list, wide } = pat.metas[j], first = t[i];
        if (!first) return;
        if (!list && !wide && ((first.type === 'mark' && !OPENS.has(first.value) && !binding(L, t, i)?.unary) || first.value === IN)) return;
        let choice = 0;
        for (let k = i; k < t.length;) {
            const { type, value } = t[k];
            if (type === 'mark') {
                if (SHUT[value] || (value === IN && !wide) || (!wide && isBreak(t[k])) || (value === ',' && !list && !wide) || (wide && !list && isBreak(t[k]))) return;
                if (!list && !wide && (L.binds.get(value) === 1 && !(value.length < 3 && binding(L, t, k)?.unary))) return;
                if (!list && !wide && value === ':' && !choice--) return;
                if (value === '?') choice++;
            } else if (type === 'word' && !wide) { if (L.stops.has(value)) return; if (value === 'lambda') choice++; }
            k = mate.has(k) ? mate.get(k) + 1 : k + 1;
            const last = t[k - 1], done = last.type !== 'mark' || SHUT[last.value] || /^(?:\+\+|--|\.\.\.)$/.test(last.value) || (wide && isEnd(t[k]));
            if (last.type === 'word' && L.binds.has(last.value)) continue;
            if (!done || (wide && !isEnd(t[k])) || (list && !wide && t[k] && t[k].value !== ',' && !SHUT[t[k].value] && !isEnd(t[k]) && t[k].value !== IN && t[k].value !== '{' && t[k].value !== ':')) continue;
            yield k;
        }
    }
    // Whether what a name stands for holds together beside the operators of the pattern.
    holds(j, i, k) {
        const { L, pat, d } = this;
        if (pat.metas[j].list || pat.metas[j].wide) return true;
        const n = loosest(L, d, i, k), before = binding(L, pat.t, j - 1), after = pat.t[j + 1] && binding(L, pat.t, j + 1);
        if (pat.t[j + 1] && pat.t[j + 1].type === 'mark' && L.after.has(pat.t[j + 1].value) && n < 100) return false;
        if (pat.t[j - 1] && /^(?:\.|->|::)$/.test(pat.t[j - 1].value) && (k - i > 1 || d.t[i].type !== 'word')) return false;
        if (before && before.n > 1 && (before.unary || L.right.has(pat.t[j - 1].value) ? n < before.n : n <= before.n)) return false;
        return !(after && after.n > 1 && !after.unary && (L.right.has(pat.t[j + 1].value) ? n <= after.n : n < after.n));
    }

    // The pattern from its token j on at token i: { end, env } or null; `env` is Map name → [from, to), `spots` every place of a name.
    fit(j, i, env, spots) {
        const { pat, d } = this;
        for (;;) {
            if (j === pat.t.length) return { end: i, env, spots };
            const meta = pat.metas[j];
            if (meta) {
                const next = pat.t[j + 1], sep = next && next.type === 'mark' && /^[,;\n]$/.test(next.value);
                if (meta.list) { const r = this.bound(meta, i, i, env) && this.fit(j + (sep ? 2 : 1), i, new Map(env).set(meta.name, [i, i]), spots); if (r) return r; }
                for (const k of this.ends(j, i)) {
                    if (!this.holds(j, i, k) || !this.bound(meta, i, k, env)) continue;
                    const r = this.fit(j + 1, k, meta.name === '_' ? env : new Map(env).set(meta.name, env.get(meta.name) || [i, k]), [...spots, { name: meta.name, at: [i, k] }]);
                    if (r) return r;
                }
                return null;
            }
            if (i < d.t.length && this.keys[i] === this.wanted[j] && (d.t[i].type === pat.t[j].type)) { i++; j++; continue; }
            // `, $...rest` where there is no more.
            const after = pat.metas[j + 1];
            if (pat.t[j].type === 'mark' && /^[,;\n]$/.test(pat.t[j].value) && after && after.list && this.bound(after, i, i, env)) { env = new Map(env).set(after.name, [i, i]); j += 2; continue; }
            return null;
        }
    }
    // Whether a name that stood for something before stands for the same now.
    bound({ name }, a, b, env) {
        const had = name !== '_' && env.get(name);
        if (!had) return true;
        if (had[1] - had[0] !== b - a) return false;
        for (let k = 0; k < b - a; k++) if (this.keys[had[0] + k] !== this.keys[a + k]) return false;
        return true;
    }

    // Whether what fits stands there as one thing.
    stands(i, end) {
        const { L, pat, d: { t } } = this, p = t[i - 1], q = t[end], last = pat.t[pat.t.length - 1];
        if (pat.whole) return (isEnd(p) || p.value === '{' || p.value === IN || p.value === ':' || p.value === 'else' || (p.value === ')' && L === LANGUAGES.cpp)) && (last.value === ':' || last.value === '{' || isBreak(last) || last.value === OUT || isEnd(q));
        if (p) {
            if (p.type === 'word' && (L.makes.has(p.value) || !L.reserved.has(p.value))) return false;
            if (t[i].type === 'word' && p.type === 'mark' && /^(?:\.|->|::)$/.test(p.value)) return false;
            if (/^[([]$/.test(t[i].value) && t[i].type === 'mark' && ((p.type === 'word' && !L.reserved.has(p.value)) || /^[)\]]$/.test(p.value))) return false;
            const o = binding(L, t, i - 1);
            if (o && pat.n < 100 && o.n >= pat.n && !(o.n === pat.n && L.right.has(p.value))) return false;
        }
        if (q && pat.n < 100) { if (q.type === 'mark' && L.after.has(q.value)) return false; const o = binding(L, t, end); if (o && !o.unary && o.n > pat.n) return false; }
        return true;
    }

    * all() {
        const { pat, d: { t } } = this, first = pat.metas[0] ? null : this.wanted[0];
        for (let i = 0; i < t.length; i++) {
            if (first !== null && this.keys[i] !== first) continue;
            let r = this.fit(0, i, new Map(), []);
            // The last name may have to stand for more: try those that end further.
            if (r && !this.stands(i, r.end)) r = this.further(i);
            if (r && r.end > i) yield { a: i, b: r.end, env: r.env, spots: r.spots };
        }
    }
    further(i) {
        const { pat } = this, { length } = pat.t;
        if (!pat.metas[length - 1]) return null;
        // The same search, that goes on until what fits stands.
        let found = null;
        const on = (j, at, env, spots) => {
            if (j === length) { if (this.stands(i, at)) found = { end: at, env, spots }; return; }
            const m = pat.metas[j];
            if (!m) { if (at < this.d.t.length && this.keys[at] === this.wanted[j]) on(j + 1, at + 1, env, spots); return; }
            for (const k of this.ends(j, at)) { if (found) return; if (this.holds(j, at, k) && this.bound(m, at, k, env)) on(j + 1, k, m.name === '_' ? env : new Map(env).set(m.name, env.get(m.name) || [at, k]), [...spots, { name: m.name, at: [at, k] }]); }
        };
        on(0, i, new Map(), []);
        return found;
    }
}

const KINDS = {
    string: ({ t }, a, b) => { for (let i = a; i < b; i++) if (t[i].type !== 'string') return false; return b > a; },
    number: ({ t }, a, b) => b - a === 1 ? t[a].type === 'number' : b - a === 2 && t[a].value === '-' && t[a + 1].type === 'number',
    literal: (d, a, b) => KINDS.string(d, a, b) || KINDS.number(d, a, b) || (b - a === 1 && /^(?:True|False|None|true|false|nil|nullptr|NULL)$/.test(d.t[a].value)),
    name: ({ t }, a, b) => b - a === 1 && t[a].type === 'word',
    member: ({ t }, a, b, L) => b - a > 2 && t[b - 1].type === 'word' && /^(?:\.|->|::)$/.test(t[b - 2].value) && loosest(L, { t, mate: new Map() }, a, b) === 100,
    call: ({ t, mate }, a, b, L) => { if (t[b - 1].value !== ')' || !(mate.get(b - 1) > a) || loosest(L, { t, mate }, a, b) < 100) return false; return t[mate.get(b - 1) - 1].type === 'word' || /^[)\]>]$/.test(t[mate.get(b - 1) - 1].value); },
};
function holds(test, [a, b], d, L) {
    if (Array.isArray(test)) return test.some((x) => holds(x, [a, b], d, L));
    const text = textAt(d, a, b);
    if (typeof test === 'function') return !!test({ text, type: '', count: countOf(d, a, b), nodes: [] });
    if (test instanceof RegExp) { test.lastIndex = 0; return test.test(text); }
    if (typeof test === 'number') return countOf(d, a, b) === test;
    const not = String(test)[0] === '!', kind = KINDS[not ? test.slice(1) : test];
    if (!kind) throw new Error(`${JSON.stringify(test)} is not a condition: a function, a RegExp, a number of things, or one of ${Object.keys(KINDS).join(', ')}, with ! before it for the opposite`);
    return b > a && !!kind(d, a, b, L) !== not;
}
const textAt = (d, a, b) => (b > a ? d.text.slice(d.t[a].start, d.t[b - 1].end) : '');
function countOf({ t, mate }, a, b) { if (a === b) return 0; let n = 1; for (let i = a; i < b; i++) { if (t[i].value === ',' && t[i].type === 'mark') n++; if (mate.get(i) > i) i = mate.get(i); } return n; }

// Where a pattern fits in a text that is read: [{ a, b, env, spots }], tokens, in the order of the text.
function matchesIn(d, pat, { where = {}, inside = null, outside = null }, language) {
    const L = LANGUAGES[language], ranges = (p) => [...new Fitting(L, readForm(p, language), d).all()].map((h) => [h.a, h.b]), around = inside ? ranges(inside) : null, not = outside ? ranges(outside) : null;
    const within = (h, [a, b]) => h.a >= a && h.b <= b && b - a > h.b - h.a;
    return [...new Fitting(L, pat, d).all()].filter((h) => Object.entries(where).every(([name, test]) => holds(test, h.env.get(name) || [h.a, h.a], d, L)) && (!around || around.some((r) => within(h, r))) && (!not || !not.some((r) => within(h, r))));
}

const checkWhere = (pat, { where = {} }) => { for (const name of Object.keys(where)) if (!pat.names.has(name) || name === '_') throw new Error(`The pattern has no $${name}`); };

async function each(project, files, pat, only, L, visit, unread) {
    let list = (only || project.all()).filter((f) => L.files.test(f));
    if (!project.alone && pat.words.size) { const sets = [...pat.words].map((w) => new Set(project.having(w).map((f) => project.key(f)))); list = list.filter((f) => !project.has(f) || sets.every((s) => s.has(project.key(f)))); }
    let until = clock() + 25;
    for (const file of list.slice().sort()) {
        const d = await files.maybe(file);
        if (!d) { unread(file, `${nameOfFile(file)} cannot be read`); continue; }
        visit(d);
        if (clock() > until) { await new Promise((r) => { setTimeout(r, 0); }); until = clock() + 25; }
    }
}

/** What search() of js/pattern.js does, for one of FORMS: { places: [{ file, line, column, end, text, names }], unread, more }. There is no `from`. */
export async function searchForm(project, pattern, { language, files: only = null, limit = 1000, ...options } = {}) {
    const pat = readForm(pattern, language), places = [], unread = [];
    let more = false;
    checkWhere(pat, options);
    await each(project, new ReadFiles(project, READERS[language]), pat, only, LANGUAGES[language], (d) => {
        for (const h of matchesIn(d.m, pat, options, language)) {
            if (places.length >= limit) { more = true; return; }
            const { t } = d.m, p = doubt(d, t[h.a].start, ''), names = {};
            for (const [name, [a, b]] of h.env) names[name] = textAt(d.m, a, b);
            places.push({ file: d.file, line: p.line, column: p.column, end: line(d, t[h.b - 1].end), text: textAt(d.m, h.a, h.b), names });
        }
    }, (file, why) => unread.push({ file, why }));
    return { places, unread, more };
}

// ── Replacing ───────────────────────────────────────────────────────────────

/** A plan that puts `to` wherever a pattern fits; the options are those of searchForm(). '' for `to` takes statements out. */
export async function replaceForm(project, pattern, to, { language, files: only = null, ...options } = {}) {
    const L = LANGUAGES[language], pat = readForm(pattern, language), rep = String(to).trim() ? readForm2(to, language) : null;
    checkWhere(pat, options);
    if (rep) for (const [name, list] of rep.names) { if (!pat.names.has(name) || name === '_') throw new Error(`What replaces it has $${name}, which the pattern has not`); if (pat.names.get(name) !== list) throw new Error(`$${list ? '...' : ''}${name} is not the same in both`); }
    return plannedBy(READERS[language])(`${pattern} becomes ${to || 'nothing'}`, project, async (plan, files) => {
        let count = 0;
        await each(project, files, pat, only, L, (d) => {
            const { m } = d, all = matchesIn(m, pat, options, language), say = (h, why) => plan.unsure.push(doubt(d, m.t[h.a].start, why));
            // The outer ones of some, those that lie over each other left out.
            const outer = (list) => { const out = []; for (const h of list.slice().sort((x, y) => x.a - y.a || y.b - x.b)) if (!out.length || h.a >= out[out.length - 1].b) out.push(h); return out; };
            const work = (h) => {
                const r = written(d, h, pat, rep, L, (a, b) => {
                    const text = m.text.slice(m.t[a].start, m.t[b - 1].end), from = m.t[a].start, edits = outer(all.filter((x) => x !== h && x.a >= a && x.b <= b && !(x.a === h.a && x.b === h.b))).flatMap((x) => { const e = work(x); return e ? [{ ...e, from: e.from - from, to: e.to - from }] : []; });
                    return applied(text, edits.filter((e) => e.from >= 0 && e.to <= text.length));
                });
                if (r.why) say(h, r.why);
                if (r.edit) count++;
                return r.edit;
            };
            for (const h of outer(all)) { const e = work(h); if (e) d.add(e.from, e.to, e.text); }
            if (rep && d.edits.length) for (const w of rep.words) if (!pat.words.has(w) && !m.t.some((k) => k.type === 'word' && k.value === w)) say(all[0], `${w} is not known in this file: it may need an import`);
        }, (file, why) => plan.unsure.push({ file, line: 1, column: 1, text: '', why: `not looked at: ${why}` }));
        if (!count) refuse(plan.unsure.length ? `Nothing was changed; ${plan.unsure[0].why}` : 'Nothing fits this pattern');
        plan.title = `${pattern} becomes ${to || 'nothing'}, ${count} times`;
        if (project.left) plan.unsure.push({ file: '', line: 0, column: 0, text: '', why: `${project.left} files are not in the index` });
    });
}
// What replaces may be a name alone.
function readForm2(to, language) { try { return readForm(to, language); } catch (e) { if (!/fits everything/.test(e.message)) throw e; const p = readForm(`${to.trim()} ${language === 'python' ? 'is' : '=='} 0`, language), t = p.t.slice(0, -2); return { ...p, t, metas: p.metas.slice(0, -2), text: p.text.slice(0, t[t.length - 1].end), n: 100, whole: false }; } }

// What is to stand where a pattern fits: { edit: { from, to, text }, why }. `textOf(a, b)` is the text of some tokens with what was changed in them.
function written(d, h, pat, rep, L, textOf) {
    const { text, t, comments, mate } = d.m, p = t[h.a - 1], q = t[h.b], from = t[h.a].start, to = t[h.b - 1].end, start = lineStart(text, from), base = indentAt(text, from), first = start + base.length === from;
    const free = (isEnd(p) || p.value === '{' || p.value === IN || p.value === ':') && isEnd(q);
    const kept = (c) => h.spots.some(({ at: [a, b] }) => b > a && c.start >= t[a].start && c.end <= t[b - 1].end), lost = comments.filter((c) => c.start >= from && c.end <= to && !kept(c));
    if (!rep) {
        if (!pat.whole && !free) return { edit: null, why: 'left as it is: something has to stand here' };
        // The only thing in its block.
        if (p && p.value === IN && q && q.value === '\n' && t[h.b + 1] && t[h.b + 1].value === OUT) return { edit: { from, to, text: 'pass' }, why: '' };
        const end = q && q.value === ';' && q.end > q.start ? q.end : to, nl = text.indexOf('\n', end), stop = nl < 0 ? text.length : nl;
        return { edit: first && !text.slice(end, stop).trim() ? { from: start, to: Math.min(text.length, stop + 1), text: '' } : { from, to: end, text: '' }, why: '' };
    }
    if (rep.whole && !pat.whole && !free) return { edit: null, why: 'left as it is: a statement cannot stand here' };
    let out = '', at = rep.t[0].start;
    const upTo = (end) => { if (end > at) out += rep.text.slice(at, end).replace(/\n(?=[^\n])/g, `\n${base}`); at = Math.max(at, end); };
    for (let j = 0; j < rep.t.length; j++) {
        const meta = rep.metas[j], k = rep.t[j], next = rep.t[j + 1];
        if (!meta) continue;
        const [a, b] = h.env.get(meta.name) || [0, 0];
        if (a === b) {
            // A list without anything goes with a comma beside it, or with its line.
            const sep = (x) => x && x.type === 'mark' && /^[,;\n]$/.test(x.value);
            if (sep(next) && rep.t[j + 2]) { upTo(k.start); at = rep.t[j + 2].start; } else if (sep(rep.t[j - 1])) { upTo(rep.t[j - 1].start); at = k.end; } else { upTo(k.start); at = k.end; }
            continue;
        }
        upTo(k.start);
        at = k.end;
        const n = loosest(L, d.m, a, b), before = j ? binding(L, rep.t, j - 1) : null, after = next && binding(L, rep.t, j + 1);
        const tight = !meta.list && !meta.wide && n < 100 && ((next && next.type === 'mark' && L.after.has(next.value)) || (before && before.n > 1 && (before.unary || L.right.has(rep.t[j - 1].value) ? n < before.n : n <= before.n)) || (after && after.n > 1 && !after.unary && (L.right.has(next.value) ? n <= after.n : n < after.n)));
        let own = textOf(a, b);
        // Lines that stand further in or out than they did.
        if (own.includes('\n')) { const was = indentAt(text, t[a].start), col = lineStart(rep.text, k.start), now = base + /^[ \t]*/.exec(rep.text.slice(col))[0]; if (was !== now && !text.slice(lineStart(text, t[a].start), t[a].start).trim()) own = shifted(own, was, now, d.m, L); }
        out += tight ? `(${own})` : own;
    }
    upTo(rep.t[rep.t.length - 1].end);
    if (!pat.whole && !free) {
        const n = rep.t.length === 1 && rep.metas[0] ? loosest(L, d.m, ...h.env.get(rep.metas[0].name)) : rep.n, l = binding(L, t, h.a - 1), r = q && binding(L, t, h.b);
        if (n < 100 && ((q && q.type === 'mark' && L.after.has(q.value)) || (l && l.n > 1 && (l.unary ? n < l.n : n <= l.n)) || (r && !r.unary && r.n > 1 && n < r.n)) && !(mate.get(h.a - 1) === h.b)) out = `(${out})`;
    }
    if (!lost.length) return { edit: { from, to, text: out }, why: '' };
    const said = lost.map((c) => text.slice(c.start, c.end));
    return first && free ? { edit: { from, to, text: `${said.join(`\n${base}`)}\n${base}${out}` }, why: 'a comment stood between what was changed: it is before it now' } : { edit: { from, to, text: out }, why: `a comment that stood in it is gone: ${said.join(' ').slice(0, 100)}` };
}

// Lines moved from one indentation to another; those inside a string stay.
function shifted(text, was, now, m, L) {
    const { t } = readTokens(text, L === LANGUAGES.python ? 'python' : L === LANGUAGES.go ? 'go' : 'cpp'), spans = t.filter((k) => k.type === 'string' && k.value.includes('\n'));
    let pos = 0;
    return text.split('\n').map((l, i) => { const at = pos; pos += l.length + 1; return !i || !l.startsWith(was) || !l.trim() || spans.some((k) => at > k.start && at < k.end) ? l : now + l.slice(was.length); }).join('\n');
}
