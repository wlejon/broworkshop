// shrink.js — the smallest text that still fails: statements, arguments, members and elements are taken out of it, and what is
// left is put in place of what it stood in, for as long as `stillFails` says that it fails. A text is taken apart by what it is: JavaScript and JSON
// by their tree, C, C++, Go, TypeScript and other languages with braces by those, Python by how far its lines are in, anything else by lines and letters.
//
//   const r = await shrink(text, async (t) => fails(t), { file: 'a.js' });     // { text, how, runs, done, from, to }

import { eachChild, isFunction, parse, walk } from '../js/parse.js';
import { kindOf } from '../source.js';
import { fewest } from './fewer.js';
import { closing, wordsOf } from './words.js';

const BRACES = /\.(?:[cm]?ts|[jt]sx|java|cs|rs|kt|swift|glsl|frag|vert|hlsl|bk|php|dart|scala|zig|css|scss)$/i;

// What a reader answers for a text: `lists` are [{ from, to, parts: [text], join }] that things can be taken out of, those that are further out first, and `swaps` are
// [{ from, to, texts: [text] }], shorter texts for a place. Both throw where the text is none of the language, which is what `ok` asks.

// ── JavaScript and JSON ─────────────────────────────────────────────────────

const outer = (n) => n.outer || [n.start, n.end];

// The tree by levels, so that taking something out of a list leaves all before it as it was.
function levels(tree, visit) {
    for (let edge = [tree]; edge.length;) { const next = []; for (const n of edge) { visit(n); eachChild(n, (c) => next.push(c)); } edge = next; }
}

function scriptLists(text, tree) {
    const out = [];
    // Statements, each with the spaces and comments before it; `mark` is what stands before the first.
    const lines = (from, nodes) => { let at = from; const parts = nodes.map((n) => { const p = text.slice(at, n.end); at = n.end; return p; }); if (parts.length) out.push({ from, to: at, parts, join: '' }); };
    const after = (mark, nodes) => { if (nodes.length) lines(text.lastIndexOf(mark, nodes[0].start - 1) + 1, nodes); };
    const commas = (nodes) => { const own = nodes.filter(Boolean); if (own.length) out.push({ from: outer(own[0])[0], to: outer(own[own.length - 1])[1], parts: own.map((n) => text.slice(...outer(n))), join: ', ' }); };
    levels(tree, (n) => {
        switch (n.type) {
            case 'Program': lines(0, n.body); break;
            case 'BlockStatement': lines(n.start + 1, n.body); break;
            case 'StaticBlock': case 'ClassDeclaration': case 'ClassExpression': after('{', n.body); break;
            case 'SwitchStatement': after('{', n.cases); break;
            case 'SwitchCase': after(':', n.consequent); break;
            case 'CallExpression': case 'NewExpression': commas(n.arguments); break;
            case 'ArrayExpression': case 'ArrayPattern': commas(n.elements); break;
            case 'ObjectExpression': case 'ObjectPattern': commas(n.properties); break;
            case 'VariableDeclaration': if (n.declarations.length > 1) commas(n.declarations); break;
            case 'SequenceExpression': commas(n.expressions); break;
            case 'ImportDeclaration': case 'ExportNamedDeclaration': { const own = (n.specifiers || []).filter((s) => s.type === 'ImportSpecifier' || s.type === 'ExportSpecifier'); if (own.length > 1) commas(own); break; }
            default: if (isFunction(n)) commas(n.params);
        }
    });
    return out;
}

const LITERALS = /^(?:0|""|null|\[\]|\{\}|true|false)$/;
function scriptSwaps(text, tree, json) {
    const out = [], src = (n) => text.slice(...outer(n)), inside = (n) => (n.type === 'BlockStatement' ? text.slice(n.start + 1, n.end - 1).trim() : src(n));
    const add = (n, texts) => { const [from, to] = outer(n), own = [...new Set(texts)].filter((t) => t !== null && t.length < to - from); if (own.length) out.push({ from, to, texts: own }); };
    walk(tree, (n, parent, field) => {
        const value = !!parent && !json && /^(?:init|argument|arguments|elements|right|left|test|consequent|alternate|object|callee|expression|expressions|body|discriminant|value)$/.test(field);
        switch (n.type) {
            case 'IfStatement': add(n, [inside(n.consequent), n.alternate ? inside(n.alternate) : null, src(n.test), n.alternate ? text.slice(n.start, n.consequent.end) : null]); break;
            case 'WhileStatement': case 'DoWhileStatement': case 'ForOfStatement': case 'ForInStatement': case 'LabeledStatement': add(n, [inside(n.body)]); break;
            case 'ForStatement': add(n, [n.init ? `${src(n.init)};${inside(n.body)}` : null, inside(n.body)]); break;
            case 'TryStatement': add(n, [inside(n.block), n.finalizer ? `${src(n.block)}${inside(n.finalizer)}` : null, n.finalizer && n.handler ? text.slice(n.start, n.handler.end) : null]); break;
            case 'BlockStatement': if (parent && (parent.type === 'BlockStatement' || parent.type === 'Program')) add(n, [inside(n)]); break;
            case 'SwitchStatement': add(n, n.cases.map((c) => c.consequent.map(src).join('\n'))); break;
            case 'ExportNamedDeclaration': case 'ExportDefaultDeclaration': if (n.declaration) add(n, [src(n.declaration)]); break;
            case 'ReturnStatement': case 'ThrowStatement': if (n.argument) add(n, [`${src(n.argument)};`, n.type === 'ReturnStatement' ? 'return;' : null]); break;
            case 'VariableDeclaration': if (n.declarations.length === 1 && n.declarations[0].init && field !== 'init' && field !== 'left') add(n, [`${src(n.declarations[0].init)};`]); break;
            case 'ClassDeclaration': case 'ClassExpression': if (n.superClass) add({ start: text.lastIndexOf('extends', n.superClass.start), end: outer(n.superClass)[1] }, ['']); break;
            case 'Literal':
                if (typeof n.value === 'string' && n.raw.length > 2 && n.raw[0] !== '/' && !/^(?:source|key)$/.test(field)) {
                    const q = n.raw[0], body = n.raw.slice(1, -1), half = body.length >> 1;
                    // Half of a \n is another text: only where there is none.
                    add(n, [q + q, ...(body.includes('\\') || body.length < 2 ? [] : [q + body.slice(0, half) + q, q + body.slice(half) + q, q + body.slice(1) + q, q + body.slice(0, -1) + q])]);
                } else if (typeof n.value === 'number') add(n, ['0', '1', n.raw.slice(0, -1) || null]); else if (n.regex) add(n, ['/a/']);
                break;
            case 'TemplateLiteral': add(n, ['""', ...n.expressions.map(src)]); break;
            case 'CallExpression': case 'NewExpression': add(n, [n.type === 'NewExpression' ? null : src(n.callee), ...n.arguments.filter((a) => a.type !== 'SpreadElement').map(src), n.callee.type === 'MemberExpression' ? src(n.callee.object) : null]); break;
            case 'MemberExpression': add(n, [src(n.object)]); break;
            case 'ChainExpression': case 'AwaitExpression': case 'UnaryExpression': case 'YieldExpression': case 'SpreadElement': if (n.argument || n.expression) add(n, [src(n.argument || n.expression)]); break;
            case 'BinaryExpression': case 'LogicalExpression': case 'AssignmentExpression': case 'AssignmentPattern': add(n, [src(n.left), src(n.right)].filter((t, i) => i === 0 || n.type !== 'AssignmentPattern')); break;
            case 'ConditionalExpression': add(n, [src(n.consequent), src(n.alternate), src(n.test)]); break;
            case 'ObjectExpression': add(n, [...n.properties.filter((p) => p.type === 'Property' && !p.method && !p.shorthand).map((p) => src(p.value)), ...(json ? ['{}', '0'] : [])]); break;
            case 'ArrayExpression': add(n, [...n.elements.filter((e) => e && e.type !== 'SpreadElement').map(src), ...(json ? ['[]', '0'] : [])]); break;
            default:
        }
        if (value && !LITERALS.test(src(n)) && !/Statement$|Declaration$/.test(n.type) && !(field === 'body' && n.type === 'BlockStatement')) add(n, ['0', '""']);
        // What a function does in place of the function; a method is none without its name.
        if (isFunction(n) && !(parent && (parent.type === 'MethodDefinition' || parent.method || /^[gs]et$/.test(parent.kind)))) add(n, [inside(n.body)]);
        if (isFunction(n) && text.startsWith('async ', n.start)) add({ start: n.start, end: n.start + 6 }, ['']);
        return true;
    });
    return out;
}

const script = {
    ok(text) { try { parse(text); return true; } catch { return false; } },
    lists: (text) => scriptLists(text, parse(text)),
    swaps: (text) => scriptSwaps(text, parse(text), false),
};
const moved = (list) => list.map((x) => ({ ...x, from: x.from - 1, to: x.to - 1 }));
const json = {
    ok(text) { try { JSON.parse(text); return true; } catch { return false; } },
    lists(text) { const own = `(${text}\n)`; return moved(scriptLists(own, parse(own)).filter((l) => l.join)); },
    swaps(text) { const own = `(${text}\n)`; return moved(scriptSwaps(own, parse(own).body[0].expression, true)); },
};
// The brackets round the whole are not of the text.
const bare = (reader) => ({ ...reader, swaps: (text) => reader.swaps(text).map((s) => ({ ...s, from: Math.max(0, s.from), to: Math.min(text.length, s.to) })) });

// ── Languages with braces ───────────────────────────────────────────────────

const GOES_ON = /^(?:else|catch|finally|while|until)$/;
// Where the end of a line can be that of a statement, and what says that it is not.
const LINED = /\.(?:go|kt|swift|scala|[cm]?[jt]sx?)$/i, OPEN_END = /^(?:[-+*\/%&|=<>?:,.]|&&|\|\||:=|=>|->|[-+*\/]=)$/, CONTINUES = /^(?:[)\]}.,?:]|&&|\|\||->|\?\.|else|catch|finally)$/;
const braces = (file) => ({
    ok: () => true,
    lists(text) {
        const t = wordsOf(text, file), out = [];
        // Directives and what stands before the first token go with what follows them, each line of theirs a thing by itself.
        const loose = (from, to) => { const own = text.slice(from, to), cuts = [...own.matchAll(/^[ \t]*#(?:[^\n\\]|\\[^])*\n?/gm)], parts = []; let at = 0; for (const m of cuts) { const end = m.index + m[0].length; parts.push(own.slice(at, end)); at = end; } return { parts, rest: from + at }; };
        const statements = (a, b, from, to) => {
            const parts = [], deeper = [];
            let at = from, begin = a;
            const end = (k) => { const { parts: heads, rest } = loose(at, t[begin].start); parts.push(...heads, text.slice(rest, t[k].end)); at = t[k].end; begin = k + 1; };
            for (let k = a; k < b; k++) {
                const { type, value } = t[k];
                let done = type === 'mark' && value === ';';
                if (type === 'mark' && /^[([{]$/.test(value)) {
                    const last = closing(t, k), after = last + 1 < b ? t[last + 1].value : '';
                    deeper.push([value, k, last]);
                    k = last;
                    done = value === '{' && !GOES_ON.test(after) && !/^(?:;|,|\)|=|\.|\(|->)$/.test(after);
                }
                if (!done && LINED.test(file) && k + 1 < b && text.slice(t[k].end, t[k + 1].start).includes('\n')) done = !OPEN_END.test(t[k].value) && !CONTINUES.test(t[k + 1].value);
                if (done) end(k);
            }
            if (begin < b) end(b - 1);
            const { parts: heads, rest } = loose(at, to);
            if (heads.length) { parts.push(...heads); at = rest; }
            if (parts.length) out.push({ from, to: at, parts, join: '' });
            return deeper;
        };
        const commas = (k, last) => {
            const parts = [], deeper = [];
            let from = k + 1;
            for (let i = k + 1; i <= last; i++) {
                if (i === last || (t[i].type === 'mark' && t[i].value === ',')) { if (i > from) parts.push([t[from].start, t[i - 1].end]); from = i + 1; } else if (t[i].type === 'mark' && /^[([{]$/.test(t[i].value)) { const e = closing(t, i); deeper.push([t[i].value, i, e]); i = e; }
            }
            if (parts.length) out.push({ from: parts[0][0], to: parts[parts.length - 1][1], parts: parts.map(([x, y]) => text.slice(x, y)), join: ', ' });
            return deeper;
        };
        let edge = statements(0, t.length, 0, text.length);
        while (edge.length) {
            const next = [];
            for (const [value, k, last] of edge) {
                if (last <= k + 1) continue;
                // { 1, 2, 3 } is a list of values, { a; b; } one of statements.
                let list = value !== '{';
                if (!list) { list = true; for (let i = k + 1, deep = 0; i < last && list; i++) if (t[i].type === 'mark') { if (/^[([{]$/.test(t[i].value)) deep++; else if (/^[)\]}]$/.test(t[i].value)) deep--; else if (!deep && t[i].value === ';') list = false; } else if (!deep && /^(?:if|for|while|return|func|fn|function|class|struct)$/.test(t[i].value)) list = false; }
                next.push(...(list ? commas(k, last) : statements(k + 1, last, t[k].end, t[last].start)));
            }
            edge = next;
        }
        return out;
    },
    swaps(text) {
        const t = wordsOf(text, file), out = [];
        for (let i = 0; i < t.length; i++) {
            const { type, value, start, end } = t[i];
            if (type === 'string' && value.length > 2 && value[0] === '"') out.push({ from: start, to: end, texts: ['""'] });
            else if (type === 'number' && value.length > 1) out.push({ from: start, to: end, texts: ['0', '1'] });
            else if (type === 'word' && /^(?:if|for|while|do|try|else|switch|namespace)$/.test(value)) {
                let k = i + 1;
                while (k < t.length && t[k].value !== '{' && t[k].value !== ';') k = t[k].value === '(' ? closing(t, k) + 1 : k + 1;
                if (k < t.length && t[k].value === '{') { const last = closing(t, k); out.push({ from: start, to: t[last].end, texts: [text.slice(t[k].end, t[last].start).trim(), ...(value === 'else' ? [''] : [])] }); }
            }
        }
        return out;
    },
});

// ── Python ──────────────────────────────────────────────────────────────────

const python = {
    ok: () => true,
    lists(text) {
        const rows = text.split('\n'), depth = rows.map((r) => (r.trim() ? /^[ \t]*/.exec(r)[0].replace(/\t/g, '        ').length : -1)), out = [], starts = [0];
        for (const r of rows) starts.push(starts[starts.length - 1] + r.length + 1);
        // The lines a..b as things: a line with all that is further in than it.
        const blocks = (a, b) => {
            const things = [];
            for (let i = a; i < b;) { if (depth[i] < 0 && !things.length) { i++; continue; } let k = i + 1; while (k < b && (depth[k] < 0 || depth[k] > depth[i] || /^\s*[)\]}]/.test(rows[k]))) k++; things.push([i, k]); i = k; }
            return things;
        };
        let edge = [[0, rows.length]];
        while (edge.length) {
            const next = [];
            for (const [a, b] of edge) {
                const things = blocks(a, b);
                if (!things.length) continue;
                const from = starts[things[0][0]], to = Math.min(text.length, starts[things[things.length - 1][1]]), pad = /^[ \t]*/.exec(rows[things[0][0]])[0];
                out.push({ from, to, parts: things.map(([x, y]) => text.slice(starts[x], Math.min(text.length, starts[y]))), join: '', none: a ? `${pad}pass\n` : '' });
                for (const [x, y] of things) if (y > x + 1) next.push([x + 1, y]);
            }
            edge = next;
        }
        return out;
    },
    swaps(text) {
        const rows = text.split('\n'), out = [], starts = [0];
        for (const r of rows) starts.push(starts[starts.length - 1] + r.length + 1);
        rows.forEach((r, i) => {
            if (!/^\s*(?:if|elif|else|for|while|with|try|except|finally)\b.*:\s*(?:#.*)?$/.test(r)) return;
            const own = /^[ \t]*/.exec(r)[0];
            let k = i + 1;
            while (k < rows.length && (!rows[k].trim() || /^[ \t]*/.exec(rows[k])[0].length > own.length)) k++;
            const body = rows.slice(i + 1, k), first = body.find((x) => x.trim());
            if (first) { const pad = /^[ \t]*/.exec(first)[0]; out.push({ from: starts[i], to: Math.min(text.length, starts[k]), texts: [`${body.map((x) => (x.startsWith(pad) ? own + x.slice(pad.length) : x)).join('\n')}${k < rows.length ? '\n' : ''}`] }); }
        });
        for (const x of wordsOf(text, 'x.py')) if (x.type === 'string' && x.value.length > 2 && /^["'](?!["'])/.test(x.value)) out.push({ from: x.start, to: x.end, texts: [x.value[0] + x.value[0]] }); else if (x.type === 'number' && x.value.length > 1) out.push({ from: x.start, to: x.end, texts: ['0', '1'] });
        return out;
    },
};

// ── Any text ────────────────────────────────────────────────────────────────

// By lines, and what is short by then by words; `letters` too, but not in a program, whose names would become others.
const plain = (letters, ok = () => true) => ({
    ok,
    lists(text) {
        const whole = (parts) => ({ from: 0, to: text.length, parts: parts || [], join: '' });
        return [whole(text.match(/[^\n]*\n|[^\n]+$/g)), ...(text.length <= 400 ? [whole(text.match(/\w+|[^\w]/g)), ...(letters ? [whole([...text])] : [])] : [])];
    },
    swaps: () => [],
});

function readerOf(text, file, how) {
    const kind = kindOf(file);
    if (how === 'json' || (!how && (/\.json$/i.test(file) || !file || !kind) && /^\s*[[{"]/.test(text) && json.ok(text))) return ['json', bare(json)];
    if (how === 'js' || (!how && (kind === 'js' || !file) && script.ok(text) && (kind === 'js' || /[;{(]/.test(text)))) return ['js', script];
    if (how === 'python' || (!how && kind === 'python')) return ['python', python];
    if (how === 'braces' || (!how && (kind === 'cpp' || kind === 'go' || kind === 'js' || BRACES.test(file)))) return ['braces', braces(file || 'x.cpp')];
    return ['lines', plain(true)];
}

/**
 * Make a text smaller for as long as `stillFails(text)`, a promise of true or false, stays true. `file` is what it would be called, which says its language, or `how` does: 'json', 'js',
 * 'braces', 'python', 'lines'. After `most` runs it answers the best there is so far, with done: false. Throws when the text does not fail as it is.
 * Answers { text, how, runs, done, from: { lines, characters }, to }.
 */
export async function shrink(input, stillFails, { file = '', how = '', most = 1000, signal = null, said = null } = {}) {
    const size = (t) => ({ lines: t ? t.replace(/\n$/, '').split('\n').length : 0, characters: t.length });
    let text = input.replace(/\r\n?/g, '\n'), runs = 1, out = false;
    if (!await stillFails(text)) throw new Error('It does not fail as it is: stillFails answers no for the whole of it');
    const [name, first] = readerOf(text, file, how);
    let reader = first;
    const tried = new Set([text]);
    // Whether a text will do in place of this one: shorter, still of its language, not asked before, and still failing.
    const will = async (next) => {
        if (next.length >= text.length || tried.has(next) || !reader.ok(next)) return false;
        if (runs >= most || (signal && signal.aborted)) { out = true; return false; }
        tried.add(next);
        runs++;
        if (!await stillFails(next)) return false;
        text = next;
        if (said) said(`${text.length} of ${input.length} characters after ${runs} runs\n`);
        return true;
    };
    // Read again only when the text is another.
    let read = { text: null, of: null, lists: null, swaps: null };
    const now = (what) => { if (read.text !== text || read.of !== reader) read = { text, of: reader, lists: null, swaps: null }; return read[what] ||= reader[what](text); };
    const lists = async () => {
        for (let i = 0; !out; i++) {
            const list = now('lists')[i];
            if (!list) break;
            const { from, to, parts, join, none = '' } = list, head = text.slice(0, from), tail = text.slice(to);
            await fewest(parts, (kept) => will(head + (kept.length ? kept.join(join) : none) + tail));
        }
    };
    const swaps = async () => {
        for (let i = 0; !out; i++) {
            const s = now('swaps')[i];
            if (!s) break;
            for (const t of s.texts) if (await will(text.slice(0, s.from) + t + text.slice(s.to))) { i--; break; }
        }
    };
    const whole = async () => { for (let before = ''; before !== text && !out;) { before = text; await lists(); await swaps(); } };
    await whole();
    // What is left of a program may lose what its tree does not let go: a comment, a keyword, a line end.
    if (name !== 'lines' && name !== 'json' && !out) { reader = plain(false, first.ok); await whole(); }
    return { text, how: name, runs, done: !out, from: size(input), to: size(text) };
}
