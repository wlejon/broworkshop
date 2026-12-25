// cause.js — which values of the line that failed could be the cause, and where each came from: its last assignment before
// that line, or the caller that gave it, frame after frame. It goes by the text and by what the message says, and runs nothing.

import { factsOf, isType } from '../changes/facts.js';
import { kindOf } from '../source.js';
import { between, canBeNothing, closing, cut, isName, joins, linesOf, spaced, usesIn, wordsOf } from './words.js';

const ASSIGNS = /^(?::=|=|\+=|-=|\*=|\/=|\|\|=|&&=|\?\?=)$/, SELF = /^(?:this|self)$/;
const lastName = (name) => name.replace(/<[^<>]*>/g, '').replace(/\(.*$/, '').split(/[.:#/]+/).filter(Boolean).pop() || '';

/** A file as this reads it: { file, text, kind, t, lines, decls }. */
export function sourceOf(file, text) {
    text = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
    return { file, text, kind: kindOf(file) || (/\.(?:[cm]?ts|[jt]sx)$/i.test(file) ? 'js' : ''), t: wordsOf(text, file), lines: linesOf(text), decls: factsOf(text, file).decls };
}
export const textAt = (s, line) => s.text.slice(s.lines.start(line), s.lines.end(line));

/** The declaration that a line is in: the narrowest, or null. */
export function declarationAt(s, line) {
    let best = null;
    for (const d of s.decls) if (d.line <= line && d.end >= line && (!best || d.end - d.line < best.end - best.line || (d.end - d.line === best.end - best.line && d.within))) best = d;
    return best;
}

/** Where a frame is in the file as it is now: { decl, line, moved }. A stack of an older version has a line that is in something else: then `moved`, and the line is that of the declaration it names. */
export function placeOfFrame(s, frame) {
    const decl = frame.line <= s.lines.count ? declarationAt(s, frame.line) : null, name = lastName(frame.name);
    if (decl && (!name || decl.names.includes(name) || decl.text.includes(name))) return { decl, line: frame.line, moved: false };
    const named = name && !/^(?:<\w+>|anonymous|\?\?|module|main)$/.test(name) ? s.decls.filter((d) => d.names.includes(name) && !isType(d.kind)) : [];
    if (named.length === 1 && !(named[0].line <= frame.line && named[0].end >= frame.line)) return { decl: named[0], line: named[0].line, moved: true };
    return { decl, line: Math.min(frame.line, s.lines.count), moved: frame.line > s.lines.count };
}

// The tokens that begin in some lines: [from, to).
function range(s, from, to) {
    const a = s.lines.start(from), b = s.lines.end(to);
    let i = 0;
    while (i < s.t.length && s.t[i].start < a) i++;
    let k = i;
    while (k < s.t.length && s.t[k].start < b) k++;
    return [i, k];
}

/**
 * The values of a line that fit what went wrong: [{ expr, names, why }]. `why` goes on with "expr is ...". Where the message does not say which, all
 * that could be are there, those nearest to `column` first.
 */
export function suspectsOf(s, line, problem, column = 0) {
    const [from, to] = range(s, line, line), uses = usesIn(s.text, s.t, from, to), out = [], seen = new Set();
    const add = (expr, names, why, start = 0) => { if (!expr || seen.has(expr) || /^(?:[\d.]+|["'`].*)$/.test(expr)) return; seen.add(expr); out.push({ expr, names, why, start }); };
    const named = (expr) => (/^[\w$#]+(?:(?:\.|->|::|\?\.)[\w$#]+)*$/.test(expr) ? expr.split(/\?\.|->|::|\./) : null);
    const { how, prop, value } = problem, want = problem.expr.replace(/\s/g, ''), is = value ? `is ${value}` : '';
    if (how === 'name') { add(want, named(want), is); return out; }
    if (want) {
        const hit = uses.find((u) => u.expr.replace(/\s/g, '') === want);
        add(hit ? hit.expr : want, hit ? hit.names : named(want), is || 'is nothing');
        // `a.b is not a function` can as well be the wrong a.
        if (how === 'call' && named(want) && named(want).length > 1) add(want.replace(/(?:\.|->|::|\?\.)[^.>:]+$/, ''), named(want).slice(0, -1), `has no ${lastName(want)}`);
        return out;
    }
    if (how === 'member') {
        const all = uses.filter((u) => u.how === 'member' && !u.optional), fit = prop ? all.filter((u) => u.prop === prop) : all.filter((u) => s.kind !== 'cpp' || /->$/.test(s.text.slice(0, s.text.indexOf(u.prop, u.start + u.expr.length)).trimEnd()));
        for (const u of fit.length ? fit : all) add(u.expr, u.names, `${is}, and .${u.prop} is asked of it`, u.start);
        if (s.kind === 'cpp' || s.kind === 'go') {
            for (const u of uses) if (u.how === 'index') add(u.expr, u.names, is, u.start);
            for (let i = from; i < to; i++) if (s.t[i].value === '*' && isName(s.t[i + 1]) && (i === 0 || !/^(?:word|number)$/.test(s.t[i - 1].type) || /^(?:return|else)$/.test(s.t[i - 1].value)) && !/^[)\]]$/.test((s.t[i - 1] || {}).value)) add(s.t[i + 1].value, [s.t[i + 1].value], is, s.t[i].start);
        }
    } else if (how === 'call') for (const u of uses.filter((x) => x.how === 'call')) add(u.expr, u.names, is, u.start);
    else if (how === 'index') for (const u of uses.filter((x) => x.how === 'index')) { add(u.expr, u.names, `${is}, and [${u.inner}] is asked of it`, u.start); if (named(u.inner)) add(u.inner, named(u.inner), `is the place that is asked for in ${u.expr}`, u.start); }
    else if (how === 'divide') { for (let i = from; i < to; i++) if (/^(?:\/|%|\/\/|\/=|%=)$/.test(s.t[i].value) && s.t[i].type === 'mark') { const u = uses.filter((x) => s.t[i + 1] && x.start >= s.t[i + 1].start && !s.text.slice(s.t[i].end, x.start).replace(/[(\s]/g, '')); if (u.length) add(u[u.length - 1].expr, u[u.length - 1].names, is, s.t[i].start); } } else if (how === 'iterate') for (let i = from; i < to; i++) { if (/^(?:of|in|\.\.\.|\*)$/.test(s.t[i].value)) { const u = uses.find((x) => s.t[i + 1] && x.start === s.t[i + 1].start); if (u) add(u.expr, u.names, is, s.t[i].start); } }
    // Nothing that is known: every name that is read there.
    if (!out.length && !how) for (const u of uses) if (u.how !== 'call' || !u.names) add(u.names ? u.names.join('.') : u.expr, u.names, 'is read there', u.start);
    const at = s.lines.start(line) + Math.max(0, column - 1);
    if (column) out.sort((a, b) => Math.abs(a.start - at) - Math.abs(b.start - at));
    // `this` is nothing only where the message says so.
    return (prop ? out : out.filter((x) => !/^(?:this|self|super)$/.test(x.expr))).slice(0, 5);
}

// What stands after an = or in a bracket, to its end: at a ; or, where a line can end it, at the end of the line.
function valueAfter(s, i, stop = /^(?:;|,)$/) {
    const { t } = s;
    let k = i;
    for (; k < t.length; k++) {
        if (t[k].type === 'mark') { if (stop.test(t[k].value) || /^[)\]}]$/.test(t[k].value)) break; if (/^[([{]$/.test(t[k].value)) k = closing(t, k); }
        if (s.kind !== 'cpp' && t[k + 1] && s.text.slice(t[k].end, t[k + 1].start).includes('\n') && !joins(t[k + 1]) && !/^(?:[-+*\/%&|?:=<>]|&&|\|\||\?\?|=>)$/.test(t[k].value) && !/^(?:[-+*\/%?:]|&&|\|\||\?\?|[=!]==?)$/.test(t[k + 1].value)) { k++; break; }
    }
    return k > i ? spaced(s.text.slice(t[i].start, t[Math.min(k, t.length) - 1].end)) : '';
}

/**
 * Where a name got its value, looked for upwards from a line: { line, how, value, nothing, param } or null. `how` 'assigned', 'each' (one of what a loop goes
 * through), 'taken' (out of an object), 'given' (a parameter, `param` its place), 'handed' (a parameter of a callback), 'imported' or 'declared'.
 */
export function originOf(s, names, line) {
    const { t } = s, name = names[names.length - 1], member = names.length > 1, decl = declarationAt(s, line), fn = decl && decl.params ? decl : null, end = s.lines.start(line);
    const own = (i) => t[i].type === 'word' && t[i].value === name && (member ? joins(t[i - 1]) && (!t[i - 2] || t[i - 2].value === names[names.length - 2]) : !joins(t[i - 1]));
    // The bracket that a token is in, or -1.
    const opener = (i) => { let depth = 0; for (let k = i - 1; k >= 0; k--) if (t[k].type === 'mark') { if (/^[)\]}]$/.test(t[k].value)) depth++; else if (/^[([{]$/.test(t[k].value) && depth-- === 0) return k; } return -1; };
    const found = (i) => {
        const at = s.lines.at(t[i].start), next = t[i + 1] ? t[i + 1].value : '';
        const told = (how, value) => ({ line: at, how, value: cut(value), nothing: how === 'assigned' ? canBeNothing(value, s.kind) : '' });
        // f(a=1) in Python gives a value to f and to nothing here.
        if (s.kind === 'python' && opener(i) >= 0 && t[opener(i)].value === '(') return null;
        if (s.kind === 'cpp' && next === ';' && !member && t[i - 1] && (t[i - 1].value === '*' || isName(t[i - 1]) || /^(?:int|char|bool|float|double|long|unsigned)$/.test(t[i - 1].value))) return { line: at, how: 'bare', value: '', nothing: 'and has no value there' };
        if (ASSIGNS.test(next)) return next === '=' || next === ':=' ? told('assigned', valueAfter(s, i + 2)) : told('assigned', `${name} ${next} ${valueAfter(s, i + 2)}`);
        if (member) return null;
        // for (const x of list), for x in list, for i, x := range list
        let k = i + 1;
        while (t[k] && (t[k].value === ',' || isName(t[k]) || t[k].value === ')')) k++;
        if (t[k] && /^(?:of|in)$/.test(t[k].value) && /\bfor\b/.test(s.text.slice(s.lines.start(at), t[i].start))) return told('each', valueAfter(s, k + 1, /^[;:]$/));
        if (t[k] && t[k].value === ':=' && t[k + 1]) return t[k + 1].value === 'range' ? told('each', valueAfter(s, k + 2, /^[;{]$/)) : { ...told('assigned', valueAfter(s, k + 1)), ...(/\b_\s*:?=/.test(s.text.slice(t[i].start, t[k].end)) ? { nothing: 'and the error beside it is not looked at' } : {}) };
        if (t[k] && t[k].value === ':' && s.kind === 'cpp' && /\bfor\b/.test(s.text.slice(s.lines.start(at), t[i].start))) return told('each', valueAfter(s, k + 1));
        // a, b = f() and { a, b } = o
        if (t[k] && t[k].value === '=' && (s.kind === 'python' || s.kind === 'go') && next === ',') return told('assigned', valueAfter(s, k + 1));
        if (s.kind === 'js') {
            // (a, b) => and a =>
            let p = i + 1;
            while (t[p] && !/^[)=;{]$/.test(t[p].value) && t[p].value !== '=>') p++;
            if (t[p] && (t[p].value === '=>' ? p === i + 1 : t[p].value === ')' && t[p + 1] && t[p + 1].value === '=>')) {
                let open = i;
                if (t[p].value === ')') { while (open > 0 && t[open].value !== '(') open--; }
                if (t[open - 1] && t[open - 1].value === '(') { let q = open - 2; while (q >= 0 && (joins(t[q]) || t[q].type === 'word')) q--; const by = spaced(s.text.slice(t[q + 1].start, t[open - 1].start)); if (by) return told('handed', by); }
                return null;
            }
            let depth = 0;
            for (p = i + 1; t[p] && t[p].value !== ';'; p++) { if (/^[{[(]$/.test(t[p].value)) depth++; else if (/^[}\])]$/.test(t[p].value) && --depth < 0) break; }
            // list[a] = 1 only reads a.
            const by = t[opener(i) - 1];
            if (t[p] && /^[}\]]$/.test(t[p].value) && t[p + 1] && t[p + 1].value === '=' && !(by && (isName(by) || /^[)\]]$/.test(by.value)))) return told('taken', valueAfter(s, p + 2));
        }
        return null;
    };
    const scan = (from, to) => { for (let i = to - 1; i >= from; i--) if (own(i)) { const r = found(i); if (r) return r; } return null; };
    const before = (pos) => { let k = 0; while (k < t.length && t[k].start < pos) k++; return k; };
    if (!member) {
        // Behind the parameters: their defaults are no assignments.
        const from = fn ? before(Math.max(fn.from, fn.body)) : 0, hit = scan(from, before(end)) || (fn ? null : scan(0, before(end)));
        if (hit) return hit;
        if (fn) {
            const n = fn.params.findIndex((p) => p.name === name || (!p.plain && new RegExp(`(?<![\\w$])${name.replace(/\$/g, '\\$&')}(?![\\w$])`).test(p.name)));
            if (n >= 0) return { line: fn.line, how: 'given', value: fn.params[n].text, nothing: '', param: n, plain: fn.params[n].plain, rest: !!fn.params[n].rest, ...(fn.params[n].value !== undefined ? { default: fn.params[n].value } : {}) };
        }
        const d = s.decls.find((x) => !x.within && x.names.includes(name));
        if (d) return { line: d.line, how: 'declared', value: cut(spaced(d.text)), nothing: '' };
        const imported = s.text.split('\n').findIndex((l) => /^\s*(?:import|from|\}\s*from)\b/.test(l) && new RegExp(`(?<![\\w$])${name.replace(/\$/g, '\\$&')}(?![\\w$])`).test(l));
        if (imported >= 0) return { line: imported + 1, how: 'imported', value: cut(spaced(textAt(s, imported + 1))), nothing: '' };
        return null;
    }
    // A member: the last place before the line that sets it, else the first in the file.
    const hit = scan(0, before(end));
    if (hit) return hit;
    for (let i = before(end); i < t.length; i++) if (own(i)) { const r = found(i); if (r) return r; }
    return null;
}

/** The last line of the same function, before this one or in it, that asks something of a name; 0 when none does. */
export function checkedAt(s, expr, line) {
    const d = declarationAt(s, line), safe = expr.replace(/[^\w]/g, '\\$&'), re = new RegExp(`\\b(?:if|elif|while|unless|assert\\w*|switch|require)\\b.*(?<![\\w$.])${safe}(?![\\w$])|(?<![\\w$.])${safe}\\s*(?:&&|\\?\\.|\\?\\?|[!=]==?\\s*(?:null|undefined|nil|None|nullptr))`);
    for (let l = line; l >= (d ? d.line : 1); l--) if (re.test(textAt(s, l))) return l;
    return 0;
}

/** What a caller gives a function at a place in its list, seen from the line of its frame: { value, names, line, nothing, missing } or null. */
export function givenBy(s, line, name, param, rest = false) {
    const [from] = range(s, line, line), last = range(s, line, Math.min(line + 12, s.lines.count))[1], own = lastName(name);
    for (let i = from; i < last; i++) {
        if (s.t[i].value !== own || s.t[i].type !== 'word' || !s.t[i + 1]) continue;
        const open = s.t[i + 1].value === '(' ? i + 1 : s.t[i + 1].value === '?.' && s.t[i + 2] && s.t[i + 2].value === '(' ? i + 2 : -1;
        if (open < 0) continue;
        const args = between(s.t, open), at = s.lines.at(s.t[i].start);
        if (rest && args.length > param + 1) return null;
        if (args.slice(0, param + 1).some(([a]) => s.t[a].value === '...' || (s.kind === 'python' && s.t[a].value === '*'))) return null;
        if (!args[param]) return { value: '', names: null, line: at, nothing: '', missing: true };
        const [a, b] = args[param], value = spaced(s.text.slice(s.t[a].start, s.t[b - 1].end)), names = /^[\w$#]+(?:(?:\.|->|::)[\w$#]+)*$/.test(value) && isName(s.t[a]) ? value.split(/->|::|\./) : null;
        return { value: cut(value), names, line: at, nothing: canBeNothing(value, s.kind), missing: false };
    }
    return null;
}

/**
 * Where a value came from, over the frames: [{ file, line, how, value, nothing, name }], the nearest first. `frames` are { source, line, name } from the one that
 * failed on, `source` null for one that is not of the folder.
 */
export function trailOf(frames, names, most = 6) {
    const out = [];
    let at = 0, line = frames[0].line;
    while (out.length < most && names) {
        const { source: s, name: called } = frames[at], o = originOf(s, names, line);
        if (!o) {
            // this.a.b: where a is set may say it.
            if (names.length > 1 && !(names.length === 2 && SELF.test(names[0]))) { names = names.slice(0, -1); continue; }
            break;
        }
        out.push({ file: s.file, name: names.join('.'), ...o });
        if (o.nothing) break;
        if (o.how === 'given') {
            const caller = frames[at + 1], d = declarationAt(s, line), fn = d && d.name === 'constructor' || d && d.name === '__init__' ? d.within : d ? d.name : called;
            if (!caller || !caller.source || !o.plain) break;
            const g = givenBy(caller.source, caller.line, fn, o.param, o.rest);
            if (!g) break;
            out.push({ file: caller.source.file, name: names.join('.'), how: g.missing ? 'missing' : 'gives', line: g.line, value: g.value, nothing: g.missing ? (o.default === undefined ? 'so that it is nothing' : `so that it is ${o.default}`) : g.nothing });
            if (g.nothing || g.missing || !g.names) break;
            [at, line, names] = [at + 1, g.line, g.names];
            continue;
        }
        // b = a: on with a.
        if (o.how === 'assigned' && /^[\w$#]+(?:(?:\.|->)[\w$#]+)*$/.test(o.value) && o.value !== names.join('.') && !/^\d/.test(o.value)) { names = o.value.split(/->|\./); line = o.line; continue; }
        break;
    }
    return out;
}

/** A step of a trail as words, without its place. */
export function sayStep(p) {
    switch (p.how) {
        case 'given': return `${p.name} is a parameter${p.default !== undefined ? `, ${p.default} when it is not given` : ''}`;
        case 'gives': return `the caller gives ${p.value} for ${p.name}${p.nothing ? `, ${p.nothing}` : ''}`;
        case 'missing': return `the caller gives nothing for ${p.name}, ${p.nothing}`;
        case 'each': return `${p.name} is each of ${p.value}`;
        case 'taken': return `${p.name} is taken out of ${p.value}`;
        case 'handed': return `${p.name} is what ${p.value} hands to its callback`;
        case 'imported': return `${p.name} comes from another file: ${p.value}`;
        case 'bare': return `${p.name} is declared there ${p.nothing}`;
        case 'declared':return `${p.name} is declared: ${p.value}`;
        default: return `${p.name} = ${p.value.replace(/;$/, '')}${p.nothing ? `, ${p.nothing}` : ''}`;
    }
}
