// facts.js — what a file declares, each with the code that is its own, so that two versions can be compared by what is in
// them: spaces, comments, quotes and commas at the end of a list are left out, and so is where a thing stands.

import { tokensOf as tokensOfCpp, isLocal as isLocalCpp, readCpp } from '../cpp/read.js';
import { HEADER } from '../cpp/project.js';
import { tokensOf as tokensOfScript } from '../format/tokens.js';
import { readGo } from '../go/read.js';
import { parse } from '../js/parse.js';
import { declared } from '../js/scope.js';
import '../languages/index.js';
import { languageOf } from '../lexer.js';
import { readPython } from '../python/read.js';
import { isLocal } from '../reader/base.js';
import { definitions, skim, SKIMMED } from '../skim.js';
import { kindOf } from '../source.js';

const spaced = (s) => s.replace(/\s+/g, ' ').trim();
const VALUES = /^(?:variable|constant|field|property)$/;
/** Kinds that have others in them. */
export const isType = (kind) => /^(?:class|type|enum|struct|interface|trait|impl)$/.test(kind);

/**
 * What a text says: { how, decls, loose, exports, gives }. `how` is 'js', 'python', 'go', 'cpp', 'names' where only names and lines are
 * known, or '' for a language that is not read. A declaration is { file, name, names, kind, within, line, end, from, to, params, returns, sig,
 * code, exported, abstract }: `sig` and `code` are its tokens before its body and in it, without those of what is declared in it, \x01 for its
 * own name. `loose` is the code that stands in no declaration. `exports` are names that others can have, `gives` with those it only passes on.
 * With `byName` a text is not read as its language, only for its names.
 */
export function factsOf(text, file, byName = false) {
    text = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
    const how = byName ? '' : kindOf(file);
    try { const own = how === 'js' ? script(text) : how === 'python' ? python(text) : how === 'go' ? go(text) : how === 'cpp' ? native(text, file) : null; if (own) return finish(text, file, how, own); } catch { /* by names then */ }
    const lang = languageOf(file);
    return SKIMMED.has(lang.name) ? finish(text, file, 'names', byNames(text, lang)) : { file, how: '', decls: [], loose: [], exports: new Set(), gives: new Set(), lineAt: () => 1 };
}

// ── Each language ───────────────────────────────────────────────────────────

// Its own names of a type: that of a class in it, a function's parameters as { name, plain, text, type, value, rest }.
function script(text) {
    const ast = parse(text), decls = [], skip = [], exports = new Set(), gives = new Set(), src = (n) => spaced(text.slice(n.start, n.end));
    const isFn = (n) => !!n && /^(?:FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(n.type);
    const paramsOf = (f) => f.params.map((p) => {
        const rest = p.type === 'RestElement', own = p.type === 'AssignmentPattern' ? p.left : rest ? p.argument : p, plain = own.type === 'Identifier';
        return { name: plain ? own.name : src(own), plain, text: src(p), type: '', value: p.type === 'AssignmentPattern' ? src(p.right) : undefined, rest };
    });
    const add = (name, kind, within, from, to, fn = null, more = {}) => { const d = { name, kind, within, from, to, body: fn ? fn.body.start ?? -1 : -1, params: fn ? paramsOf(fn) : null, returns: '', ...more }; decls.push(d); return d; };
    const cls = (n, name, from, to, more) => {
        add(name, 'class', '', from, to, null, more);
        for (const e of n.body) {
            if (e.type === 'StaticBlock') continue;
            const key = src(e.key), fn = e.type === 'MethodDefinition' ? e.value : isFn(e.value) ? e.value : null;
            add(key, fn ? 'method' : 'field', name, e.start, e.end, fn, { mark: e.kind === 'get' || e.kind === 'set' ? e.kind : '', hidden: key[0] === '#' });
        }
    };
    const one = (n, from, more = {}) => {
        if (n.type === 'FunctionDeclaration') add(n.id ? n.id.name : 'default', 'function', '', from, n.end, n, more);
        else if (n.type === 'ClassDeclaration') cls(n, n.id ? n.id.name : 'default', from, n.end, more);
        else if (n.type === 'VariableDeclaration') n.declarations.forEach((d, i) => {
            const names = declared({ type: 'VariableDeclaration', declarations: [d] }).map((x) => x.name), a = i ? d.start : from, b = i + 1 < n.declarations.length ? n.declarations[i + 1].start : n.end;
            if (d.init && d.init.type === 'ClassExpression' && names.length === 1) cls(d.init, names[0], a, b, more); else add(names[0] || src(d.id), isFn(d.init) ? 'function' : 'variable', '', a, b, isFn(d.init) ? d.init : null, { names, ...more });
        }); else return false;
        return true;
    };
    for (const s of ast.body) {
        if (s.type === 'ImportDeclaration') { skip.push([s.start, s.end]); for (const x of s.specifiers) gives.add(x.local.name); continue; }
        if (s.type === 'ExportAllDeclaration') { skip.push([s.start, s.end]); exports.add(s.exported ? s.exported.name ?? s.exported.value : `* from ${s.source.value}`); continue; }
        if (s.type === 'ExportNamedDeclaration') {
            if (!s.declaration) { skip.push([s.start, s.end]); for (const x of s.specifiers) exports.add(x.exported.name ?? x.exported.value); continue; }
            for (const id of declared(s.declaration)) exports.add(id.name);
            skip.push([s.start, s.declaration.start]);
            one(s.declaration, s.declaration.start);
            continue;
        }
        if (s.type === 'ExportDefaultDeclaration') { exports.add('default'); skip.push([s.start, s.declaration.start]); if (!one(s.declaration, s.declaration.start)) add('default', isFn(s.declaration) ? 'function' : 'variable', '', s.declaration.start, s.end, isFn(s.declaration) ? s.declaration : null); continue; }
        if (one(s, s.start)) continue;
        // module.exports = { a, b }, exports.a = ...
        const x = s.type === 'ExpressionStatement' && s.expression.type === 'AssignmentExpression' ? s.expression : null, left = x ? src(x.left) : '';
        if (left === 'module.exports' && x.right.type === 'ObjectExpression') for (const p of x.right.properties) { if (p.type === 'Property' && !p.computed) exports.add(p.key.name ?? String(p.key.value)); } else if (/^(?:module\.)?exports\.[\w$]+$/.test(left)) exports.add(left.replace(/^.*\./, ''));
    }
    return { tokens: ast.tokens, quotes: true, decls, skip, exports, gives, loose: true };
}

const paramOf = (m, p, value) => ({ name: p.name, plain: !!p.name, text: spaced(m.textOf(p.a, p.b)), type: p.type ? spaced(m.textOf(...p.type)) : '', value, rest: !!p.star });

function python(text) {
    const m = readPython(text), decls = [], skip = m.imports.filter((im) => im.scope === m.top).map((im) => [m.t[im.a].start, m.t[im.b - 1].end]), marks = [], stack = [0];
    for (const d of m.decls) {
        if (isLocal(d) || d.kind === 'import' || d.kind === 'param' || d.kind === 'field' || d.head === undefined || d.again) continue;
        const fn = d.kind === 'function' || d.kind === 'method', last = d.body ? d.body[1] : d.value ? d.value[1] : d.type ? d.type[1] : d.token.i + 1;
        // self is no matter of who calls it.
        const params = fn ? d.params.filter((p, i) => !(d.kind === 'method' && !i && !p.star && !d.marks.includes('staticmethod'))).map((p) => paramOf(m, p, p.value ? spaced(m.textOf(...p.value)) : undefined)) : null;
        decls.push({ name: d.name, kind: d.kind, within: m.ownerOf(d).join('.'), from: m.t[d.head].start, to: m.t[Math.min(last, m.t.length) - 1].end, body: fn && m.t[d.colon] ? m.t[d.colon].start : -1, params, returns: d.returns ? spaced(m.textOf(...d.returns)) : '', hidden: /^_[^_]|^__\w*[^_]$/.test(d.name) });
    }
    // How far a line is in is part of what it says; a string that stands alone is a comment.
    const alone = new Set();
    for (const { from, to, indent } of m.lines) {
        if (to <= from) continue;
        while (indent < stack[stack.length - 1]) stack.pop();
        if (indent > stack[stack.length - 1]) stack.push(indent);
        if (to === from + 1 && m.type(from) === 'string') alone.add(from); else marks.push({ type: 'line', value: '', start: m.t[from].start, end: m.t[from].start, level: stack.length - 1 });
    }
    const tokens = [...marks, ...m.t.filter((t) => !alone.has(t.i))].sort((a, b) => a.start - b.start || (a.type === 'line' ? -1 : b.type === 'line' ? 1 : 0)), top = [...m.top.names.keys()];
    const said = m.all.map((i) => m.v(i).replace(/^[A-Za-z]*(["'])([\s\S]*)\1$/, '$2'));
    return { tokens, quotes: true, decls, skip, exports: new Set(said.length ? said : decls.filter((d) => !d.within && !d.hidden).map((d) => d.name)), gives: new Set(top), loose: true };
}

function go(text) {
    const m = readGo(text), decls = [], big = (name) => /^\p{Lu}/u.test(name);
    for (const d of m.decls) {
        if (d.kind === 'import' || d.kind === 'param' || isLocal(d) || d.scope.kind === 'generic') continue;
        const fn = !!d.params, last = fn ? (d.body ? d.body[1] + 1 : d.tail) : d.body ? d.body[1] : d.tag > 0 ? d.tag + 1 : d.value ? d.value[1] : d.type ? d.type[1] : d.token.i + 1, head = d.head ?? (d.type ? d.type[0] : d.token.i);
        decls.push({ name: d.name, kind: d.kind, within: m.ownerOf(d).join('.'), from: m.t[head].start, to: m.t[Math.min(last, m.t.length) - 1].end, body: fn && d.body ? m.t[d.body[0]].start : -1, params: fn ? d.params.map((p) => paramOf(m, p)) : null, returns: fn ? d.results.map((r) => spaced(m.textOf(...r.type))).join(', ') : '', hidden: !big(d.name), abstract: !!d.abstract });
    }
    const out = new Set(decls.filter((d) => !d.within && !d.hidden).map((d) => d.name));
    return { tokens: m.t.filter((t) => !t.auto), decls, skip: [], exports: out, gives: out, loose: false };
}

function native(text, file) {
    const m = readCpp(text), decls = [], header = HEADER.test(file);
    for (const d of m.decls) {
        if (/^(?:param|namespace|alias|enumerator)$/.test(d.kind) || isLocalCpp(d) || d.forward) continue;
        const within = m.ownerOf(d).join('::');
        if (d.kind === 'macro') { const x = m.directives.find((k) => k.start <= d.token.start && k.end >= d.token.end); if (x) decls.push({ name: d.name, kind: 'macro', within: '', from: x.start, to: x.end, body: -1, params: null, returns: '', said: spaced(x.text) }); continue; }
        const fn = !!d.params && d.open !== undefined;
        let last = fn ? d.stop : d.body ? d.body[1] : d.token.i;
        if (!fn && !d.body) while (last < m.t.length - 1 && m.v(last) !== ';') last = /^[([{]$/.test(m.v(last)) ? m.close(last) + 1 : last + 1;
        const end = m.t[Math.min(last, m.t.length - 1)].end, params = fn ? d.params.map((p) => ({ name: p.name, plain: !!p.name, text: spaced(m.textOf(p.from, p.to)), type: p.type, value: p.stop < p.to ? spaced(m.textOf(p.stop + 1, p.to)) : undefined, rest: p.type === '...' })) : null;
        // `struct A { } a;` begins with the struct.
        const from = !fn && !d.body && m.decls.some((x) => x.body && x.head === d.head && x !== d) ? d.token.start : d.head ?? d.token.start;
        decls.push({ name: d.name, kind: d.kind, within, from, to: end, body: fn && d.body ? m.t[d.init || d.body[0]].start : -1, params, returns: fn ? spaced(d.type || '') : '', abstract: fn && !d.body, hidden: !header });
    }
    const out = new Set(header ? decls.filter((d) => d.kind !== 'field' && d.kind !== 'method' && d.kind !== 'operator').map((d) => d.name) : []);
    return { tokens: m.t, decls, skip: [], exports: out, gives: out, loose: false };
}

// By the patterns of names.js: a thing goes from its line to the end of its last one.
function byNames(text, lang) {
    const run = (g) => { for (;;) { const r = g.next(); if (r.done) return r.value; } }, defs = run(definitions(run(skim(text, lang.name)), lang)), starts = [0];
    for (const row of text.split('\n')) starts.push(starts[starts.length - 1] + row.length + 1);
    let tokens;
    try { tokens = tokensOfScript(text, 'typescript').filter((t) => t.type !== 'comment' && t.type !== 'line'); if (!/^(?:typescript|tsx|javascript)$/.test(lang.name)) throw new Error('another language'); } catch { tokens = tokensOfCpp(text).tokens; }
    const fns = defs.filter((d) => d.kind === 'function' || d.kind === 'method');
    const decls = defs.filter((d) => !fns.some((f) => f !== d && f.line <= d.line && f.end >= d.end && !(f.line === d.line && f.end === d.end))).map((d) => ({ name: d.name, kind: d.kind, within: d.within, from: starts[d.line], to: Math.min(text.length, starts[d.end + 1] - 1), body: -1, params: null, returns: '' }));
    const out = new Set([...text.matchAll(/^\s*export\s+(?:default\s+|declare\s+|abstract\s+|async\s+)*(?:function\s*\*?|class|const|let|var|interface|type|enum)\s+([\w$]+)/gm)].map((m) => m[1]));
    return { tokens, quotes: true, decls, skip: [], exports: out, gives: out, loose: true };
}

// ── All of them ─────────────────────────────────────────────────────────────

function finish(text, file, how, { tokens, quotes = false, decls, skip, exports, gives, loose }) {
    const starts = [0];
    for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
    const lineAt = (pos) => { let a = 0, b = starts.length; while (b - a > 1) { const mid = (a + b) >> 1; if (starts[mid] <= pos) a = mid; else b = mid; } return a + 1; };
    // Several names of one declaration are one thing.
    const all = [];
    for (const d of decls.sort((a, b) => a.from - b.from || b.to - a.to)) {
        const last = all[all.length - 1];
        if (last && last.from === d.from && last.within === d.within && VALUES.test(last.kind) && VALUES.test(d.kind)) { last.names.push(...(d.names || [d.name])); last.to = Math.max(last.to, d.to); continue; }
        all.push({ hidden: false, abstract: false, mark: '', ...d, names: d.names && d.names.length ? d.names : [d.name] });
    }
    const top = [], stack = [], seen = new Map();
    for (const d of all) {
        Object.assign(d, { file, how, sig: d.said ? [d.said] : [], code: [], text: text.slice(d.from, d.to), line: lineAt(d.from), end: lineAt(Math.max(d.from, d.to - 1)), level: -1, exported: !d.within && d.names.some((n) => exports.has(n)) });
        const id = `${d.within}\0${d.name}\0${d.mark}`, n = seen.get(id) || 0;
        seen.set(id, n + 1);
        d.id = n ? `${id}\0${n}` : id;
    }
    let next = 0, cut = 0;
    for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i];
        while (next < all.length && all[next].from <= t.start) stack.push(all[next++]);
        while (stack.length && stack[stack.length - 1].to <= t.start) stack.pop();
        // One that ended inside of another that goes on.
        for (let k = stack.length - 1; k >= 0; k--) if (stack[k].to <= t.start) stack.splice(k, 1);
        while (cut < skip.length && skip[cut][1] <= t.start) cut++;
        if (cut < skip.length && skip[cut][0] <= t.start) continue;
        const after = tokens[i + 1], mark = t.type === 'mark', d = stack[stack.length - 1];
        if (mark && (t.value === ';' || (t.value === ',' && after && after.type === 'mark' && /^[)\]}]$/.test(after.value)))) continue;
        if (d && d.said) continue;
        let v = t.value;
        if (t.type === 'line') { if (d && d.level < 0) d.level = t.level; v = `\n${t.level - (d ? d.level : 0)}`; } else if (quotes && t.type === 'string') v = v.replace(/^'([^'"\\]*)'$/, '"$1"'); else if (d && d.names.length === 1 && v === d.name) v = '\x01';
        (!d ? top : d.body < 0 && !d.params ? d.code : d.body < 0 || t.start < d.body ? d.sig : d.code).push(v);
    }
    return { file, how, decls: all, loose: loose ? top : [], exports, gives: new Set([...gives, ...exports, ...all.filter((d) => !d.within).flatMap((d) => d.names)]), lineAt };
}
