// review.js — a change read as somebody who reviews it would: which functions it changes, who
// calls them, which tests use them, and what in it is worth a second look.
//
//   const r = await review({ file, before, after, names });      // names.js, or null
//   // { file, functions: [{ name, line, how, callers, tests, ... }], risks: [{ line, side, kind, why, text }] }
//
// It goes by names and by how lines look. A risk is a question and not a fault, and that there is
// none does not say that the change is right.

import { diffLines } from './diff.js';
import './languages/index.js';
import { languageOf } from './lexer.js';
import { closing, definitions, ownerOf, skim, SKIMMED, tokenAt } from './skim.js';

/** Whether a file is one of tests, by its name and where it is. */
export const isTestFile = (file) => /(?:^|[\\/])(?:tests?|__tests__|specs?)[\\/]|[._-](?:test|spec)s?\.\w+$|(?:^|[\\/])test_[^\\/]*$/i.test(file);

const FUNCTIONS = new Set(['function', 'method']);
const all = (generator) => { for (;;) { const r = generator.next(); if (r.done) return r.value; } };
const plain = (text) => text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
const tidy = (line) => line.trim().replace(/\s+/g, ' ');
const short = (text, most = 80) => (text.length > most ? `${text.slice(0, most - 3)}...` : text);
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

// A text with its names, where it is of a language that can be skimmed.
function readOne(text, lang) {
    const rows = text.split('\n');
    if (!SKIMMED.has(lang.name)) return { text, rows, s: null, defs: [], starts: [] };
    const s = all(skim(text, lang.name)), starts = [0];
    for (const r of rows) starts.push(starts[starts.length - 1] + r.length + 1);
    return { text, rows, s, defs: all(definitions(s, lang)), starts };
}

// What a function takes: [{ name, text, value, rest, inner: Map name → default }], or null when that cannot be seen.
function paramsOf({ s, starts, text }, d) {
    const t = tokenAt(s, starts[d.line] + d.col);
    let open = t + 1;
    while (open < s.kind.length && s.kind[open] !== 40 && open < t + 4) open++;
    if (s.kind[open] !== 40 || !/^\s*(?::[^=()]*)?(?:=\s*(?:async\s*)?(?:function\s*\*?\s*[\w$]*\s*)?)?(?:<[^()]*>)?\s*$/.test(text.slice(s.end[t], s.at[open]))) return null;
    const cuts = [s.end[open]], close = closing(s, open, (k) => cuts.push(s.end[k]));
    if (close < 0) return null;
    cuts.push(s.end[close]);
    return cuts.slice(0, -1).map((a, i) => text.slice(a, cuts[i + 1] - 1).trim()).filter((p) => p && p !== 'void' && p !== 'self' && p !== 'cls').map((p) => {
        const m = /^([\s\S]*?[^=!<>])=(?![=>])\s*([\s\S]+)$/.exec(p), pattern = /^[{[]/.test(p), left = (m && !pattern ? m[1] : p).replace(/:[^:]*$/, '').trim(), inner = new Map();
        if (pattern) for (const [, name, value] of p.matchAll(/([\w$]+)\s*=(?![=>])\s*([^,{}]+)/g)) inner.set(name, value.trim());
        return { name: pattern ? tidy(p) : (/([\w$]+)\W*$/.exec(left) || [])[1] || left, text: tidy(p), value: pattern ? (/\}\s*=\s*\{?/.test(p) ? '{}' : undefined) : m ? m[2].trim() : /\?\s*(?::|$)/.test(p) ? 'undefined' : undefined, rest: /^(?:\.\.\.|\*|params\b)/.test(p) || p.endsWith('...'), inner };
    });
}

// ── What lines look like ────────────────────────────────────────────────────

const EXIT = /\b(?:return|throw|raise|continue|break|goto|abort|exit|panic!?)\b/;
const IF = /^\s*(?:\}\s*)?(?:else\s+)?(?:el)?if\s*(?:constexpr\s*)?(?:\(([\s\S]*)\)|([^({][\s\S]*?):)?/;
const ASSERT = /(?:^|[\s;{(])(?:\w+[.!])*(?:assert\w*!?|check|expect|ensure|invariant|require|eq|throws|D?CHECK\w*|ASSERT\w*|EXPECT\w*)\s*[( ]/;
const COMMENT = /^\s*(?:\/\/|#(?!\s*(?:if|else|endif|define|include|pragma|undef))|\*|\/\*|$)/;

// The condition of an `if` on a line: the text between its brackets, which what follows may have more of.
function conditionOf(row) {
    const m = IF.exec(row);
    if (!m) return null;
    if (m[2]) return m[2].trim();
    const open = row.indexOf('(', row.search(/\bif\b/));
    let depth = 0;
    for (let i = open; i >= 0 && i < row.length; i++) if (row[i] === '(') depth++; else if (row[i] === ')' && !--depth) return row.slice(open + 1, i).trim();
    return open < 0 ? null : row.slice(open + 1).trim();
}
const deep = (row) => /^\s*/.exec(row)[0].length;
const terms =(condition) => condition.split(/\s*(?:&&|\|\||\band\b|\bor\b)\s*/).map((t) => tidy(t.replace(/^[(\s]+|[)\s]+$/g, ''))).filter(Boolean);

const VALUES = /(?<![\w$.])(?:-?\d[\w.]*|true|false|null|undefined|nullptr|None|True|False)(?![\w$])/g;
const MARKS = /===?|!==?|<=|>=|(?<![-=<])>(?!>)|<(?!<)|&&|\|\||\band\b|\bor\b/g;
// Two lines that are the same but for what `re` finds: [[old, new]], or null.
function apart(a, b, re) {
    if (a.replace(re, '\0') !== b.replace(re, '\0')) return null;
    const x = a.match(re) || [], y = b.match(re) || [], out = x.map((v, i) => [v, y[i]]).filter(([p, q]) => p !== q);
    return out.length ? out : null;
}

/** What in a change is worth a second look, by its lines alone: [{ line, side, kind, why, text }], lines from 1, `side` 'new' or 'old'. */
export function risksIn(before, after, { file = '', language = languageOf(file) } = {}) {
    const a = readOne(plain(before), language), b = readOne(plain(after), language);
    return risksOf(a, b, diffLines(a.rows, b.rows), file, language.name === 'python');
}

function risksOf(a, b, hunks, file, python) {
    const out = [], add = (side, line, kind, why) => out.push({ side, line: line + 1, kind, why, text: tidy((side === 'new' ? b : a).rows[line] || '').slice(0, 300) });
    const added = new Set(), test = isTestFile(file), what = test ? 'The test asks less' : 'A check is gone';
    for (const h of hunks) for (let l = h.b0; l < h.b1; l++) added.add(tidy(b.rows[l]));
    for (const h of hunks) {
        const old = a.rows.slice(h.a0, h.a1), now = b.rows.slice(h.b0, h.b1), used = new Set();
        old.forEach((row, i) => {
            const line = h.a0 + i;
            // What only stands elsewhere now is not gone.
            if (COMMENT.test(row) || added.has(tidy(row))) return;
            const k = now.findIndex((r, n) => !used.has(n) && (apart(row.trim(), r.trim(), VALUES) || apart(row.trim(), r.trim(), MARKS) || tidy(row).replace(/\bawait /g, '') === tidy(r)));
            if (k >= 0) {
                used.add(k);
                const values = apart(row.trim(), now[k].trim(), VALUES), marks = values ? null : apart(row.trim(), now[k].trim(), MARKS);
                if (values) add('new', h.b0 + k, 'value', `${values.map(([p, q]) => `${p} became ${q}`).join(', ')}`);
                else if (marks) add('new', h.b0 + k, 'condition', `${marks.map(([p, q]) => `${p} became ${q}`).join(', ')}`);
                else add('new', h.b0 + k, 'await', 'It is no longer waited for: what fails in it is not caught here');
                return;
            }
            const condition = conditionOf(row);
            if (condition !== null) {
                const wanted = terms(condition), next = now.map(conditionOf), best = next.findIndex((c) => c !== null && terms(c).some((t) => wanted.includes(t)));
                if (best >= 0) { const have = terms(next[best]), lost = wanted.filter((t) => !have.includes(t)); if (lost.length) add('new', h.b0 + best, 'check', `It no longer asks ${short(lost.join(', '))}`); } else if (EXIT.test(row.slice(row.indexOf(condition) + condition.length)) || (deep(a.rows[line + 1] || '') > deep(row) && EXIT.test(a.rows[line + 1]))) add('old', line, 'check', `${what}: ${short(tidy(row))}`);
            } else if (ASSERT.test(row) && !/^\s*(?:import|from|const|let|var|function|def|class|return|#include)\b/.test(row) && !now.some((r) => ASSERT.test(r))) add('old', line, 'check', `${what}: ${short(tidy(row))}`);
            else if (/^\s*(?:throw|raise)\b/.test(row) && !now.some((r) => /\b(?:throw|raise)\b/.test(r)) && !(i && conditionOf(old[i - 1]) !== null)) add('old', line, 'check', `It no longer fails here: ${short(tidy(row))}`);
        });
        now.forEach((row, i) => {
            const line = h.b0 + i;
            if (COMMENT.test(row)) return;
            if (/\b(?:describe|it|test)\.only\s*\(|\bfit\s*\(/.test(row)) add('new', line, 'test', 'Only this test would run');
            else if (/\b(?:describe|it|test)\.(?:skip|todo)\s*\(|\bx(?:it|describe)\s*\(|@(?:pytest\.mark|unittest)\.skip|#\[ignore|\bt\.Skip\(|\bGTEST_SKIP\b/.test(row)) add('new', line, 'test', 'A test is turned off');
            else if (/^\s*debugger\b|\bbreakpoint\(\)|\bpdb\.set_trace\(/.test(row)) add('new', line, 'left', 'This stops in a debugger');
            else if (/(?:@ts-ignore|@ts-nocheck|eslint-disable|# type: ignore|# noqa|\bas any\b)/.test(row)) add('new', line, 'left', 'A tool is told not to look here');
        });
    }
    if (b.s) swallowed(a, b, hunks, python, add);
    return out.sort((x, y) => x.line - y.line);
}

// Errors that are caught and not looked at, where a line of that is new.
function swallowed(a, b, hunks, python, add) {
    const { s, text, starts } = b, fresh = (from, to) => hunks.some((h) => from < h.b1 && to >= h.b0), had = new Set(a.rows.map(tidy));
    let line = 0;
    for (let i = 0; i < s.at.length; i++) {
        while (starts[line + 1] <= s.at[i]) line++;
        const word = s.kind[i] ? '' : text.slice(s.at[i], s.end[i]);
        if (word === 'except' && python) {
            let to = line + 1;
            while (to < b.rows.length && !b.rows[to].trim()) to++;
            if (fresh(line, to) && (/:\s*pass\s*(?:#.*)?$/.test(b.rows[line]) || /^\s*(?:pass|\.\.\.)\s*(?:#.*)?$/.test(b.rows[to] || ''))) add('new', line, 'error', 'What goes wrong is not said to anybody');
            continue;
        }
        if (word !== 'catch') continue;
        let open = i + 1, end = -1;
        if (text[s.at[i] - 1] === '.') {
            // .catch(() => {}), .catch(() => null)
            end = s.kind[open] === 40 ? closing(s, open) : -1;
            if (end < 0) continue;
            const given = text.slice(s.end[open], s.at[end]).trim(), to = lineOf(starts, s.at[end], line);
            if (fresh(line, to) && !(had.has(tidy(b.rows[line])) && line === to) && /^(?:\(\s*[\w$]*\s*\)|[\w$]+)\s*=>\s*(?:\{\s*(?:\/\*[\s\S]*?\*\/\s*)?\}|null|undefined|false|''|""|\[\]|\(\{\}\))$|^(?:noop|console\.log)$/.test(given)) add('new', line, 'error', `What goes wrong becomes ${/\{\s*(?:\/\*[\s\S]*)?\}$/.test(given) ? 'nothing' : short(given.replace(/^[\s\S]*=>\s*/, ''), 30)}`);
            continue;
        }
        let name = '';
        if (s.kind[open] === 40) { const close = closing(s, open); if (close < 0) continue; name = (/([\w$]+)\s*$/.exec(text.slice(s.end[open], s.at[close])) || [])[1] || ''; open = close + 1; }
        if (s.kind[open] !== 123 || (end = closing(s, open)) < 0) continue;
        const to = lineOf(starts, s.at[end], line);
        if (!fresh(line, to) || (line === to && had.has(tidy(b.rows[line])))) continue;
        const inside = [];
        for (let k = open + 1; k < end; k++) if (!s.kind[k]) inside.push(text.slice(s.at[k], s.end[k]));
        if (!inside.length) add('new', line, 'error', `What goes wrong here is not said to anybody${/\/[/*]/.test(text.slice(s.end[open], s.at[end])) ? ', and a comment says why' : ''}`);
        else if (name && !inside.includes(name) && !inside.some((w) => /^(?:throw|reject|raise|rethrow)$/.test(w))) add('new', line, 'error', `What went wrong, ${name}, is not looked at`);
    }
}
const lineOf = (starts, pos, line) => { while (starts[line + 1] <= pos) line++; return line; };

// ── The functions ───────────────────────────────────────────────────────────

/**
 * Read the change of one file. `names` is the index of the files as they are now, or null. Each function has
 * { name, kind, within, line, old, how, takes, callers: { count, places, more }, tests: [{ file, places }], same }: `how` 'new', 'changed',
 * 'removed' or 'comment' where no code of it differs; `line` in the new text and `old` in the old one, 0 for none; `takes`
 * { before, after } where its parameters differ; `same` how many others have its name, which callers and tests are then of too.
 */
export async function review({ file, before, after, names = null, tests = isTestFile, most = 200 }) {
    const lang = languageOf(file), a = readOne(plain(before || ''), lang), b = readOne(plain(after || ''), lang), hunks = diffLines(a.rows, b.rows);
    const risks = risksOf(a, b, hunks, file, lang.name === 'python'), risk = (side, line, kind, why) => risks.push({ side, line, kind, why, text: tidy((side === 'new' ? b : a).rows[line - 1] || '').slice(0, 300) });
    const touched = new Map(), id = (d) => `${d.within}\0${d.name}`, inB = new Map(), inA = new Map();
    // Two of one name in one file, those of tests say, are told apart by their order.
    for (const [defs, map] of [[a.defs, inA], [b.defs, inB]]) for (const d of defs) { let k = id(d); for (let n = 2; map.has(k); n++) k = `${id(d)}\0${n}`; map.set(k, d); d.key = k; }
    const touch = (defs, line, quiet) => { const d = ownerOf(defs, line); if (!d) return; const t = touched.get(d.key) || { quiet: true }; if (!quiet) t.quiet = false; touched.set(d.key, t); };
    for (const h of hunks) {
        const old = a.rows.slice(h.a0, h.a1), now = b.rows.slice(h.b0, h.b1), same = old.filter((r) => !COMMENT.test(r)).map(tidy).join(' ') === now.filter((r) => !COMMENT.test(r)).map(tidy).join(' ');
        // Which of two closing brackets is the new one, comparing cannot tell.
        const says = (row) => !/^[\s})\];,]+$/.test(row);
        for (let l = h.a0; l < h.a1; l++) if (says(a.rows[l])) touch(a.defs, l, same || COMMENT.test(a.rows[l]));
        for (let l = h.b0; l < h.b1; l++) if (says(b.rows[l])) touch(b.defs, l, same || COMMENT.test(b.rows[l]));
    }
    const functions = [];
    for (const [key, { quiet }] of touched) {
        const x = inA.get(key), y = inB.get(key), d = y || x;
        if (!FUNCTIONS.has(d.kind) && y) continue;
        const f = { name: d.name, kind: d.kind, within: d.within, line: y ? y.line + 1 : 0, old: x ? x.line + 1 : 0, how: !x ? 'new' : !y ? 'removed' : quiet ? 'comment' : 'changed', takes: null, callers: { count: 0, places: [], more: false }, tests: [], same: 0 };
        functions.push(f);
        const p = x && FUNCTIONS.has(x.kind) ? paramsOf(a, x) : null, q = y && FUNCTIONS.has(y.kind) ? paramsOf(b, y) : null;
        const others = p && q && p.map((v) => v.text).join() !== q.map((v) => v.text).join();
        if (others) f.takes = { before: p.map((v) => v.text).join(', '), after: q.map((v) => v.text).join(', ') };
        if (names) {
            const { places, more } = await names.uses(d.name, { limit: 2000 }), by = new Map(), mine = (u) => names.key(u.file) === names.key(file) && u.kind === 'definition' && u.line === f.line;
            for (const u of places) if (tests(u.file) && u.kind !== 'definition' && u.kind !== 'import') { if (by.has(u.file)) by.get(u.file).push(u); else by.set(u.file, [u]); }
            f.tests = [...by].map(([name, list]) => ({ file: name, places: list.slice(0, 50) }));
            const calls = places.filter((u) => u.kind === 'call' && !tests(u.file));
            f.callers = { count: calls.length, places: calls.slice(0, most), more: more || calls.length > most };
            f.same = places.filter((u) => u.kind === 'definition' && !mine(u)).length;
        }
        const by = f.same ? `, though ${many(f.same, 'other thing', 'other things')} ${f.same === 1 ? 'has' : 'have'} this name` : '';
        const left = f.callers.count + f.tests.reduce((n, t) => n + t.places.length, 0);
        if (!y && left) risk('old', f.old, 'removed', `${d.name} is gone and still called or used in ${many(left, 'place')}${by}`);
        if (!others) continue;
        // Defaults: who leaves it out gets something else now.
        for (const v of q) {
            const w = p.find((o) => o.name === v.name || (o.inner.size && v.inner.size));
            if (!w) continue;
            if (w.name === v.name && w.value !== v.value && w.value !== undefined && w.inner.size + v.inner.size === 0) risk('new', f.line, 'default', v.value === undefined ? `${v.name} no longer has a default: it was ${short(w.value, 40)}` : `The default of ${v.name} was ${short(w.value, 40)} and is ${short(v.value, 40)}: it changes for every caller that leaves it out`);
            for (const [name, value] of w.inner) if (v.inner.has(name) && v.inner.get(name) !== value) risk('new', f.line, 'default', `The default of ${name} was ${short(value, 40)} and is ${short(v.inner.get(name), 40)}: it changes for every caller that leaves it out`);
        }
        if (!names) continue;
        const least = q.reduce((n, v, i) => (v.value === undefined && !v.rest ? i + 1 : n), 0), limit = q.some((v) => v.rest) ? Infinity : q.length;
        const moved = p.some((v, i) => { const k = q.findIndex((w) => w.name === v.name); return k >= 0 && k !== i; });
        const calls = (await names.calls(d.name)).places.filter((c) => !c.args.some((g) => /^\.\.\.|^\*/.test(g)));
        const wrong = calls.filter((c) => c.args.length < least || c.args.length > limit);
        if (wrong.length) risk('new', f.line, 'callers', `${many(wrong.length, 'call')} of ${d.name} give${wrong.length === 1 ? 's' : ''} fewer or more than it takes: ${wrong.slice(0, 5).map((c) => `${c.file.split(/[\\/]/).pop()}:${c.line}`).join(', ')}${by}`);
        else if (moved && calls.length) risk('new', f.line, 'callers', `What ${d.name} takes is in another order: ${many(calls.length, 'call')} to look at${by}`);
    }
    // A line that is a default is not also a value that changed.
    const seen = new Set(risks.filter((r) => r.kind === 'default').map((r) => r.line));
    return { file, functions: functions.sort((x, y) => (x.line || x.old) - (y.line || y.old)), risks: risks.filter((r) => r.kind !== 'value' || !seen.has(r.line)).sort((x, y) => x.line - y.line) };
}
