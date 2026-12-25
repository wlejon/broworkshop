// holes.js — which changes to a file no test would notice: the file is changed in one small way after another, a comparison
// turned, a number moved, a call left out, and the tests are asked each time. What they let pass is told as a sentence.
//
//   const all = changesTo(text, 'a.js');                 // [{ from, to, text, line, name, kind, says }]
//   const r = await holes(text, 'a.js', async (t) => 'noticed' | 'passed' | 'broken', { most: 60 });
//
// JavaScript is changed by its tree, C, C++, Python and Go by their words. Some changes make no difference to what the code does: that one
// is let pass is a question, and not always a missing test.

import { factsOf } from '../changes/facts.js';
import { isFunction, parse, walk } from '../js/parse.js';
import { kindOf } from '../source.js';
import { closing, cut, isName, linesOf, many, spaced, usesIn, wordsOf } from './words.js';

const TURNED = { '<': '<=', '<=': '<', '>': '>=', '>=': '>', '===': '!==', '!==': '===', '==': '!=', '!=': '==', '&&': '||', '||': '&&', and: 'or', or: 'and', '+': '-', '-': '+', '*': '/', '/': '*', '++': '--', '--': '++', '+=': '-=', '-=': '+=', true: 'false', false: 'true', True: 'False', False: 'True' };
const SORT = { '<': 'edge', '<=': 'edge', '>': 'edge', '>=': 'edge', '&&': 'condition', '||': 'condition', and: 'condition', or: 'condition', '===': 'condition', '!==': 'condition', '==': 'condition', '!=': 'condition' };
// What only tells somebody something: tests that do not look at it lack nothing.
const TELLS = /^(?:console|log|logger|logging|log\.\w+|fmt\.Print\w*|print|printf|puts|std::cout|std::cerr|debug|assert)\b/;
const quoted = (s) => `\`${cut(spaced(s), 70)}\``;

/** Every small change to a text: [{ from, to, text, line, name, kind, says }], `name` the declaration it is in, `kind` 'edge', 'condition', 'value', 'result' or 'left out', `says` a clause that goes on "nothing notices when ...". */
export function changesTo(text, file) {
    const kind = kindOf(file);
    if (!kind) throw new Error(`${file} is not JavaScript, C, C++, Python or Go`);
    const { decls } = factsOf(text, file), at = linesOf(text), out = [], t = wordsOf(text, file);
    const owner = (pos) => { let best = null; for (const d of decls) if (d.from <= pos && d.to > pos && (!best || d.to - d.from <= best.to - best.from)) best = d; return best; };
    const add = (from, to, next, sort, says) => {
        const d = owner(from);
        out.push({ from, to, text: next, line: at.at(from), name: d ? (d.within ? `${d.within}${kind === 'cpp' ? '::' : '.'}${d.name}` : d.name) : '', kind: sort, says });
    };
    const turned = (from, to, value, whole) => add(from, to, TURNED[value], SORT[value] || 'value', `${quoted(whole)} has ${TURNED[value]} for ${value}`);
    const number = (from, to, raw, whole) => { const n = Number(raw); if (Number.isInteger(n) && /^\d+$/.test(raw)) add(from, to, String(n + 1), 'value', `${raw} is ${n + 1}${whole ? ` in ${quoted(whole)}` : ''}`); };
    if (kind === 'js') script(text, { add, turned, number }); else words(text, t, kind, at, { add, turned, number });
    return out.sort((a, b) => a.from - b.from || a.to - b.to);
}

function script(text, { add, turned, number }) {
    const ast = parse(text), src = (n) => text.slice(n.start, n.end), outer = (n) => n.outer || [n.start, n.end], wordy = (n) => (n.type === 'Literal' && typeof n.value === 'string') || n.type === 'TemplateLiteral' || (n.type === 'BinaryExpression' && n.operator === '+' && (wordy(n.left) || wordy(n.right)));
    const statementOf = [];
    walk(ast, (n, parent, field) => {
        if (/Statement$|Declaration$/.test(n.type)) statementOf.push(n);
        const near = () => { for (let i = statementOf.length - 1; i >= 0; i--) if (statementOf[i].start <= n.start && statementOf[i].end >= n.end) return src(statementOf[i]).split('\n')[0]; return src(n); };
        switch (n.type) {
            case 'ImportDeclaration': case 'ExportAllDeclaration': return false;
            // What an error says is not what tests are for.
            case 'ThrowStatement': add(n.start, n.end, ';', 'left out', `${quoted(src(n))} is left out`); return false;
            case 'BinaryExpression': case 'LogicalExpression':
                if (TURNED[n.operator] && !(/^[+]$/.test(n.operator) && wordy(n)) && n.operator !== '??') { const l = outer(n.left)[1], i = text.indexOf(n.operator, l); turned(i, i + n.operator.length, n.operator, src(n)); }
                break;
            case 'AssignmentExpression': if (/^[+-]=$/.test(n.operator) && !wordy(n.right)) { const i = text.indexOf(n.operator, n.left.end); turned(i, i + 2, n.operator, src(n)); } break;
            case 'UpdateExpression': { if (parent && parent.type === 'ForStatement') break; const i = n.prefix ? n.start : n.end - 2; turned(i, i + 2, n.operator, src(n)); break; }
            case 'UnaryExpression': if (n.operator === '!') add(n.start, n.start + 1, '', 'condition', `${quoted(src(n))} has no !`); break;
            case 'Literal': if (typeof n.value === 'boolean') turned(n.start, n.end, n.raw, near()); else if (typeof n.value === 'number' && field !== 'key') number(n.start, n.end, n.raw, near()); break;
            case 'IfStatement': case 'ConditionalExpression': {
                const [a, b] = outer(n.test), brackets = n.type === 'IfStatement';
                const inner = brackets && text[a] === '(' ? [a + 1, b - 1] : [a, b];
                add(...inner, 'true', 'condition', `${quoted(src(n.test))} is taken as true`);
                add(...inner, 'false', 'condition', `${quoted(src(n.test))} is taken as false`);
                break;
            }
            case 'ReturnStatement': if (n.argument && !/^(?:undefined|null|true|false)$/.test(src(n.argument))) add(...outer(n.argument), `${/\s/.test(text[outer(n.argument)[0] - 1]) ? '' : ' '}${isFunction(n.argument) ? '() => {}' : 'undefined'}`, 'result', `it answers undefined and not ${quoted(src(n.argument))}`); break;
            case 'ExpressionStatement': {
                const e = n.expression.type === 'AwaitExpression' ? n.expression.argument : n.expression;
                if (/^(?:CallExpression|AssignmentExpression|ChainExpression|NewExpression)$/.test(e.type) && !TELLS.test(src(e))) add(n.start, n.end, ';', 'left out', `${quoted(src(n).replace(/;$/, ''))} is left out`);
                if (TELLS.test(src(e))) return false;
                break;
            }
            default:
        }
        return true;
    });
}

function words(text, t, kind, at, { add, turned, number }) {
    const row = (pos) => text.slice(at.start(at.at(pos)), at.end(at.at(pos))), seen = new Set(), value = (x) => !!x && (x.type === 'number' || x.type === 'string' || /^[)\]]$/.test(x.value) || isName(x));
    for (let i = 0; i < t.length; i++) {
        const { type, value: v, start, end } = t[i], line = at.at(start), whole = row(start), before = t[i - 1], after = t[i + 1];
        if (/^\s*(?:import|from|package|using|#)\b/.test(whole) || (kind === 'go' && /^\s*(?:_ )?"[^"]*"\s*$/.test(whole)) || /^\s*(?:raise|panic\(|throw\b)/.test(whole)) continue;
        const spacedRound = /\s/.test(text[start - 1] || '') && /\s/.test(text[end] || '');
        if (type === 'mark' || v === 'and' || v === 'or') {
            // < and > of a template stand close; a * or & before a name is a pointer.
            const two = value(before) && after && !(/^[-+*\/]/.test(v) && (before.type === 'string' || after.type === 'string'));
            if (TURNED[v] && two && (/^(?:==|!=|&&|\|\||\+\+|--|\+=|-=|and|or)$/.test(v) || spacedRound) && !(kind === 'cpp' && /^[*&]/.test(v) && !spacedRound)) turned(start, end, v, whole);
            else if ((v === '++' || v === '--') && value(before) && !/\bfor\b/.test(whole)) turned(start, end, v, whole);
            else if (v === '!' && kind !== 'python' && after && /^[(\w]/.test(after.value)) add(start, end, '', 'condition', `${quoted(whole)} has no !`);
        } else if (type === 'word' && /^(?:true|false|True|False)$/.test(v)) turned(start, end, v, whole);
        else if (type === 'number') number(start, end, v, whole);
        else if (v === 'not' && kind === 'python' && !(after && after.value === 'in') && !(before && before.value === 'is')) add(start, after.start, '', 'condition', `${quoted(whole)} has no not`);
        else if (/^(?:if|elif)$/.test(v) && (kind === 'go' || (kind === 'python' && !text.slice(at.start(line), start).trim()))) {
            // Python and Go have no brackets: up to the : or the {.
            const stop = kind === 'python' ? ':' : '{';
            let k = i + 1, from = i + 1;
            for (; k < t.length && t[k].value !== stop; k++) { if (/^[([{]$/.test(t[k].value)) k = closing(t, k); if (t[k].value === ';') from = k + 1; if (at.at(t[k].start) > line + 10) break; }
            if (t[k] && t[k].value === stop && k > from && t[from]) {
                const cond = text.slice(t[from].start, t[k - 1].end);
                // In Go a variable that nothing uses is an error: the condition stays, beside what it is taken for.
                const as = (what) => (kind === 'go' ? (what ? `true || (${cond})` : `false && (${cond})`) : what ? 'True' : 'False');
                for (const what of [true, false]) add(t[from].start, t[k - 1].end, as(what), 'condition', `${quoted(cond)} is taken as ${what}`);
            }
        } else if (v === 'if' && after && after.value === '(') {
            const last = closing(t, i + 1), cond = text.slice(after.end, t[last].start);
            if (cond.trim() && !cond.includes(';') && !/^\s*(?:const |auto |\w+[*&]* \w+ =)/.test(cond)) for (const what of [true, false]) add(after.end, t[last].start, `${what} ${what ? '||' : '&&'} (${cond})`, 'condition', `${quoted(cond)} is taken as ${what}`);
        } else if (v === 'return' && kind === 'python' && after && at.at(after.start) === line && !/^(?:None|True|False)$/.test(after.value)) {
            // To the end of the statement, over brackets.
            let k = i + 1;
            for (; ; k++) { if (t[k].type === 'mark' && /^[([{]$/.test(t[k].value)) k = closing(t, k); if (!t[k + 1] || at.at(t[k + 1].start) > at.at(t[k].end)) break; }
            add(after.start, t[k].end, 'None', 'result', `it answers None and not ${quoted(text.slice(after.start, t[k].end))}`);
        }
        // A call that stands alone in its line.
        if (type === 'word' && !seen.has(line) && !text.slice(at.start(line), start).trim() && isName(t[i]) && owns(text, t, i, kind, at)) {
            seen.add(line);
            const [use] = usesIn(text, t, i, i + 1).filter((u) => u.how === 'call').slice(-1), last = use ? closing(t, use.open) : -1;
            if (last > 0 && !TELLS.test(text.slice(start))) { const semi = t[last + 1] && t[last + 1].value === ';' ? 1 : 0; add(start, t[last + semi].end, kind === 'python' ? 'pass' : kind === 'cpp' ? ';' : '', 'left out', `${quoted(text.slice(start, t[last].end))} is left out`); }
        }
    }
}
// Whether the words from one that begins a line are a call and nothing else.
function owns(text, t, i, kind, at) {
    const [use] = usesIn(text, t, i, i + 1).filter((u) => u.how === 'call').slice(-1);
    if (!use) return false;
    const last = closing(t, use.open), next = t[last + 1];
    return !next || next.value === ';' || (kind !== 'cpp' && at.at(next.start) > at.at(t[last].end)) || (next.value === '}' && kind === 'go');
}

const reads = (text, file) => { if (kindOf(file) !== 'js') return true; try { parse(text); return true; } catch { return false; } };

const FIRST = { condition: 0, edge: 1, 'left out': 2, result: 3, value: 4 };
/** Of all changes `most`, so that every declaration gets some and what decides comes first; in the order of the text. */
export function pickChanges(all, most) {
    if (all.length <= most) return all;
    const by = new Map();
    for (const c of all) { if (!by.has(c.name)) by.set(c.name, []); by.get(c.name).push(c); }
    for (const list of by.values()) list.sort((a, b) => FIRST[a.kind] - FIRST[b.kind] || a.from - b.from);
    const out = [];
    for (let i = 0; out.length < most; i++) for (const list of by.values()) if (list[i] && out.length < most) out.push(list[i]);
    return out.sort((a, b) => a.from - b.from);
}

/**
 * Ask the tests about small changes to a file. `ask(text)` answers a promise of 'noticed', 'passed', or 'broken' for a text that cannot be built, which says nothing. `lines` [from, to] or `name`
 * keep to a part of the file.
 * Answers { holes: [{ line, name, kind, says, was, now }], tried, noticed, broken, left, untested: [name], by: [{ name, tried, noticed }], done }: `left` were not asked about, `untested` are
 * declarations of which nothing was noticed.
 */
export async function holes(text, file, ask, { most = 60, lines = null, name = '', signal = null, said = null } = {}) {
    text = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
    const all = changesTo(text, file).filter((c) => (!lines || (c.line >= lines[0] && c.line <= lines[1])) && (!name || c.name === name || c.name.split(/::|\./).pop() === name));
    if (!all.length) throw new Error(`There is nothing to change in ${name || (lines ? `lines ${lines[0]} to ${lines[1]}` : file)}`);
    const chosen = pickChanges(all, most), out = { holes: [], tried: 0, noticed: 0, broken: 0, left: all.length - chosen.length, untested: [], by: [], done: true }, by = new Map();
    for (const c of chosen) {
        if (signal && signal.aborted) { out.left += chosen.length - out.tried; out.done = false; break; }
        const next = text.slice(0, c.from) + c.text + text.slice(c.to), how = reads(next, file) ? await ask(next) : 'broken';
        out.tried++;
        if (said) said(`${out.tried} of ${chosen.length}: line ${c.line}, ${how}\n`);
        if (how === 'broken') { out.broken++; continue; }
        if (!by.has(c.name)) by.set(c.name, { name: c.name, tried: 0, noticed: 0 });
        const own = by.get(c.name);
        own.tried++;
        if (how === 'noticed') { out.noticed++; own.noticed++; } else out.holes.push({ line: c.line, name: c.name, kind: c.kind, says: c.says, was: text.slice(c.from, c.to), now: c.text });
    }
    out.by = [...by.values()];
    out.untested = out.by.filter((x) => x.name && x.tried > 1 && !x.noticed).map((x) => x.name);
    return out;
}

/** The answer of holes() in sentences. */
export function sayHoles(r, file) {
    const out = [], real = r.tried - r.broken;
    out.push(!r.holes.length ? `The tests noticed ${real === 1 ? 'the one change' : `all ${real} changes`} to ${file}.` : `The tests let ${r.holes.length} of ${many(real, 'change')} to ${file} pass.`);
    const none = new Set(r.untested);
    if (none.size) out.push('', `Of ${[...none].join(', ')} they noticed nothing: ${none.size === 1 ? 'it is' : 'these are'} not tested, or ${none.size === 1 ? 'its' : 'their'} answers are not looked at.`);
    const rest = r.holes.filter((h) => !none.has(h.name));
    if (rest.length) out.push('', 'No test notices when');
    for (const h of rest) out.push(`  ${h.name || 'outside of functions'}, line ${h.line}: ${h.says}`);
    const end = [r.left ? `${many(r.left, 'more change')} ${r.left === 1 ? 'was' : 'were'} not tried.` : '', r.broken ? `${r.broken} could not be built and ${r.broken === 1 ? 'says' : 'say'} nothing.` : ''].filter(Boolean);
    if (end.length) out.push('', end.join(' '));
    return `${out.join('\n')}\n`;
}
