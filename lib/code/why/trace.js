// trace.js — what a call of a JavaScript function did, line by line: the function in a copy of its file with looks at its
// values (js/scratch.js), the call at the end of that, and what came of it folded so that a loop of a thousand turns is one line.
//
//   const p = traceOf(text, "load('a')");                  // { text, from, to, into, fn }: what to run, for prepare() with `into`
//   const r = readTrace(p, { events, error, places });     // { lines: [{ line, text, values, ran }], result, ... }

import { isFunction, parse, walk } from '../js/parse.js';
import { cut, linesOf, many } from './words.js';

/** The functions of a text with a name, 'load' or 'Pile.add': [{ name, within, start, end, line, last }], `start` and `end` those of the function itself. */
export function functionsNamed(text, what) {
    const parts = what.replace(/\.prototype\b/, '').split('.'), name = parts.pop(), within = parts.pop() || '', at = linesOf(text), out = [];
    const nameOf = (n) => (!n ? '' : n.type === 'Identifier' ? n.name : n.type === 'Literal' ? String(n.value) : n.type === 'MemberExpression' && !n.computed ? n.property.name : '');
    const parents = new Map();
    walk(parse(text), (n, parent, field) => {
        parents.set(n, parent);
        if (!isFunction(n)) return true;
        let own = nameOf(n.id), owner = '', whole = n;
        if (parent && field === 'value' && /^(?:MethodDefinition|PropertyDefinition|Property)$/.test(parent.type)) {
            whole = parent;
            own = nameOf(parent.key);
            const up = parents.get(parent), named = up && parents.get(up);
            owner = up ? nameOf(up.id) || (named && (named.type === 'VariableDeclarator' ? nameOf(named.id) : '')) || '' : '';
        } else if (parent && parent.type === 'VariableDeclarator' && field === 'init') { own = nameOf(parent.id); whole = parent; } else if (parent && parent.type === 'AssignmentExpression' && field === 'right') { own = nameOf(parent.left); whole = parent; owner = parent.left.type === 'MemberExpression' ? nameOf(parent.left.object) : ''; }
        if (own === name && (!within || owner === within)) out.push({ name: own, within: owner, start: n.start, end: n.end, line: at.at(whole.start), last: at.at(n.end - 1) });
        return true;
    });
    return out;
}

/** The function that a call is of, by what is called last in it: 'add' for `new Pile().add(1)`, 'Pile' for `new Pile()`; '' when it calls nothing. */
export function calledBy(call) {
    const { body } = parse(call), last = body[body.length - 1];
    let e = last && (last.expression || (last.declarations && last.declarations[last.declarations.length - 1].init));
    while (e && (e.type === 'AwaitExpression' || e.type === 'ChainExpression')) e = e.argument || e.expression;
    if (!e || (e.type !== 'CallExpression' && e.type !== 'NewExpression')) return '';
    return e.callee.type === 'Identifier' ? (e.type === 'NewExpression' ? `${e.callee.name}.constructor` : e.callee.name) : e.callee.type === 'MemberExpression' && !e.callee.computed ? e.callee.property.name : '';
}

/** What to run to see a call in `of`, by default the function it calls: the text with the call at its end, where that is, and which function is looked into. */
export function traceOf(text, call, { of = '', line = 0 } = {}) {
    text = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
    const name = of || calledBy(call);
    if (!name) throw new Error('This is not the call of a function: give { of: name } for the one to look into');
    const all = functionsNamed(text, name), fit = line ? all.filter((f) => f.line <= line && f.last >= line) : all;
    if (!fit.length) throw new Error(`There is no function ${name}${line ? ` at line ${line}` : ''} in this file`);
    if (fit.length > 1) throw new Error(`There is more than one ${name}, at lines ${fit.map((f) => f.line).join(', ')}: give { line }, or { of: 'Class.name' }`);
    const [fn] = fit, body = `${text}\n`;
    return { text: body + call, own: text, from: body.length, to: body.length + call.length, into: [fn.start, fn.end], fn, call };
}

/** The values that one place had, in few words: [{ text, n }], `n` how often it had been passed by then. */
export function foldValues(list) {
    const total = list.length ? list[list.length - 1].n : 0, groups = [];
    for (const { text } of list) { const last = groups[groups.length - 1]; if (last && last.text === text) last.count++; else groups.push({ text, count: 1 }); }
    const all = total > 1 ? ` (${total} times)` : '';
    if (groups.length === 1) return groups[0].text + all;
    // 0, 1, 2 ... 9
    const whole = groups.map((g) => (g.count === 1 && /^-?\d+$/.test(g.text) ? Number(g.text) : NaN)), step = whole[1] - whole[0];
    if (groups.length > 4 && total === list.length && step && whole.every((v, i) => !i || v - whole[i - 1] === step)) return `${groups[0].text}, ${groups[1].text}, ${groups[2].text} ... ${groups[groups.length - 1].text}${all}`;
    const say = (g) => cut(g.text, 80) + (g.count > 1 && total === list.length ? ` (${g.count} times)` : ''), skipped = total > list.length || groups.length > 8;
    return skipped ? `${groups.slice(0, 5).map(say).join(', ')} ... ${say(groups[groups.length - 1])}${all}` : groups.map(say).join(', ');
}

/**
 * What a run of traceOf() says: { result, failed, calls, given, lines: [{ line, text, values: [{ name, value, times }], ran, error }], printed }. `result` is what the call answered as text, `calls` how often
 * the function was entered. Of a line `ran` is true, false, or null where nothing in it is looked at.
 */
export function readTrace(p, { events, error = null, places }) {
    const rows = p.own.split('\n'), by = new Map(), after = rows.length;
    const inside = (e) => e.line >= p.fn.line && e.line <= p.fn.last && e.kind !== 'printed';
    for (const e of events) if (inside(e)) { const key = `${e.line} ${e.kind} ${e.name}`; if (!by.has(key)) by.set(key, { line: e.line, kind: e.kind, name: e.name, list: [] }); const { list } = by.get(key); list.push(e.kind === 'said' ? { text: e.text, n: list.length + 1 } : e); }
    const enters = [...by.values()].find((x) => x.kind === 'enters'), watched = new Set(places.filter((x) => inside(x)).map((x) => x.line)), lines = [];
    for (let line = p.fn.line; line <= p.fn.last; line++) {
        const own = [...by.values()].filter((x) => x.line === line), values = [];
        for (const x of own) {
            const n = x.list[x.list.length - 1].n, value = foldValues(x.list);
            if (x.kind === 'step' && x.list.every((e) => e.text === 'undefined')) { if (n > 1) values.push({ name: '', value: `${n} times`, times: n }); continue; }
            values.push({ name: x.kind === 'value' ? x.name : x.kind === 'enters' ? 'given' : x.kind === 'said' ? 'prints' : '', value, times: n });
        }
        lines.push({ line, text: rows[line - 1], values, ran: own.length ? true : watched.has(line) ? false : null, ...(error && error.line === line ? { error: error.message.split('\n')[0] } : {}) });
    }
    const last = events.filter((e) => e.line > after && (e.kind === 'does' || e.kind === 'value')).pop();
    return { result: error ? '' : last ? last.text : 'undefined', failed: error ? error.message : '', calls: enters ? enters.list[enters.list.length - 1].n : 0, given: enters ? foldValues(enters.list) : '', lines, printed: events.filter((e) => e.kind === 'printed' || (e.kind === 'said' && !inside(e))).map((e) => e.text) };
}

/** The answer of readTrace() as text: the function with what its lines held beside them. */
export function sayTrace(r, p) {
    const name = p.fn.within ? `${p.fn.within}.${p.fn.name}` : p.fn.name, width = Math.min(60, Math.max(...r.lines.map((l) => l.text.length)));
    const out = [r.failed ? `${p.call} fails: ${r.failed.split('\n')[0]}` : `${p.call} is ${r.result}`];
    if (r.calls !== 1) out.push(r.calls ? `${name} was called ${many(r.calls, 'time')}` : `${name} was not called`);
    out.push('');
    for (const l of r.lines) {
        const beside = [...l.values.map((v) => (v.name === 'given' ? `given ${v.value}` : v.name === 'return' || v.name === 'if' || v.name === 'prints' ? `${v.name === 'return' ? 'returns' : v.name} ${v.value}` : v.name ? `${v.name} = ${v.value}` : v.value)), l.error ? `fails: ${l.error}` : '', l.ran === false && r.calls ? 'never ran' : ''].filter(Boolean).join('; ');
        out.push(`${String(l.line).padStart(5)}  ${beside ? `${cut(l.text, 100).padEnd(width)}  | ${beside}` : l.text}`.trimEnd());
    }
    if (r.printed.length) out.push('', 'Printed elsewhere:', ...r.printed.slice(0, 20).map((t) => `  ${cut(t, 200)}`), ...(r.printed.length > 20 ? [`  and ${r.printed.length - 20} more`] : []));
    return `${out.join('\n')}\n`;
}
