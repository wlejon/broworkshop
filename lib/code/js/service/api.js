// api.js — bro's API as its docs have it: every docs/*-api.js is JavaScript whose declarations
// are the API and whose comments say what it does. This reads them into one tree of names.
//
//   const api = new Api();
//   api.add(file, text);                  // of one docs file
//   api.find('bro.app.spawn')             // an entry
//   api.classes.get('AudioContext')       // an entry with members
//
// An entry is { name, path, kind: 'function' | 'class' | 'property' | 'namespace', params: [text], comment, file, start,
// members: Map, statics: Map, base }. Where only docs/bro.d.ts is there, as in a project that `bro --init` made, it has the names alone.

import { commentBefore, parseDoc } from './jsdoc.js';
import { readLoosely } from './tolerant.js';

const entry = (name, path, kind, more) => ({ name, path, kind, params: null, comment: '', file: '', start: 0, members: new Map(), statics: new Map(), base: '', ...more });

export class Api {
    constructor() { this.roots = new Map(); this.classes = new Map(); this.modules = new Map(); this.typedefs = new Map(); this.files = 0; }

    get ready() { return this.files > 0; }

    /** The entry of a path like 'bro.app.spawn'; null when the docs have none. */
    find(path) {
        const [first, ...rest] = path.split('.');
        let e = this.roots.get(first) || null;
        for (const name of rest) { if (!e) return null; e = e.members.get(name) || e.statics.get(name) || null; }
        return e;
    }

    // The place of a path, made where it is not there.
    place(names, kind) {
        let map = this.roots, e = null, path = '';
        names.forEach((name, i) => {
            path = path ? `${path}.${name}` : name;
            const last = i === names.length - 1;
            // Of a class: what is on its prototype is its members', the rest its own.
            if (e && name === 'prototype' && this.classes.get(e.name) === e) { map = e.members; return; }
            const there = map.get(name) || (i === 0 && this.classes.get(name));
            const own = there || entry(name, path, last ? kind : 'namespace');
            if (!there) map.set(name, own); else if (last && own.kind === 'namespace' && kind !== 'property') own.kind = kind;
            e = own;
            map = e.kind === 'class' ? e.statics : e.members;
        });
        return e;
    }

    add(file, text) {
        const ast = readLoosely(text), modules = new Map();
        this.files++;
        const about = (n) => commentBefore(text, ast.comments, n.start), slice = (n) => text.slice(n.start, n.end);
        const params = (list) => list.map((p) => slice(p).replace(/\s+/g, ' '));
        // The first to say something of a thing is kept, unless it only had its name.
        const say = (e, more) => { if (!e.comment || (!e.params && more.params && !e.file)) Object.assign(e, more, { comment: more.comment || e.comment, file, start: more.start }); else if (!e.params && more.params) e.params = more.params; };
        const path = (n) => { const out = []; for (; n.type === 'MemberExpression' && !n.computed; n = n.object) out.unshift(n.property.name); if (n.type === 'ChainExpression') return null; return n.type === 'Identifier' ? [n.name, ...out] : null; };
        const klass = (n) => {
            if (!n.id) return;
            let e = this.classes.get(n.id.name);
            if (!e) {
                e = this.roots.get(n.id.name);
                if (e) e.kind = 'class'; else e = entry(n.id.name, n.id.name, 'class');
                this.classes.set(e.name, e);
                this.roots.set(e.name, e);
            }
            say(e, { comment: about(n), start: n.id.start });
            if (n.superClass && n.superClass.type === 'Identifier') e.base ||= n.superClass.name;
            for (const m of n.body) {
                if (!m.key || m.computed) continue;
                const name = m.key.name ?? String(m.key.value), fn = m.type === 'MethodDefinition' && m.kind === 'method';
                if (name === 'constructor') { e.params = params(m.value.params); e.made = about(m); continue; }
                const map = m.static ? e.statics : e.members, own = map.get(name) || entry(name, `${e.name}${m.static ? '.' : '#'}${name}`, fn ? 'function' : 'property');
                map.set(name, own);
                if (fn) own.kind = 'function';
                say(own, { params: fn ? params(m.value.params) : null, comment: about(m), start: m.key.start });
            }
        };
        const statement = (n, i, body) => {
            if (n.type === 'ClassDeclaration') { klass(n); return; }
            if (n.type === 'FunctionDeclaration') { say(this.place([n.id.name], 'function'), { params: params(n.params), comment: about(n), start: n.id.start }); return; }
            if (n.type === 'VariableDeclaration') {
                for (const d of n.declarations) {
                    const from = d.init && d.init.type === 'CallExpression' && d.init.callee.name === 'require' && d.init.arguments[0] && d.init.arguments[0].value;
                    if (from && d.id.type === 'Identifier') modules.set(d.id.name, this.module(from)); else if (d.init && d.init.type === 'ClassExpression') klass({ ...d.init, id: d.id, start: n.start });
                }
                return;
            }
            if (n.type !== 'ExpressionStatement') return;
            const e = n.expression, left = e.type === 'AssignmentExpression' && e.operator === '=' ? e.left : e.type === 'CallExpression' ? e.callee : e, names = path(left);
            if (!names || names.length < 2) return;
            const fn = e.type === 'AssignmentExpression' && /Function/.test(e.right.type), called = e.type === 'CallExpression';
            const known = modules.get(names[0]);
            // An example of something else: a call or a value given to what is not the API's.
            if (!known && names[0] !== 'bro' && (called || !(fn || this.roots.has(names[0]) || this.classes.has(names[0]) || /^(?:navigator|document|window|Intl)$/.test(names[0])))) return;
            const next = body[i + 1], line = text.indexOf('\n', n.end), beside = called || !about(n) ? after(text, ast.comments, n.end, line < 0 ? text.length : line, next ? next.start : text.length) : '';
            const own = known ? member(known, names.slice(1), fn || called) : this.place(names, fn || called ? 'function' : 'property');
            if (called && own.params && own.params.length >= e.arguments.length) { own.comment ||= beside; return; }
            say(own, { params: fn ? params(e.right.params) : called ? params(e.arguments) : null, comment: about(n) && !called ? about(n) : beside, start: left.property ? left.property.start : left.start });
            if (e.type === 'AssignmentExpression' && e.right.type === 'ObjectExpression') for (const p of e.right.properties) {
                if (p.type !== 'Property' || p.computed || !p.key.name) continue;
                const f = /Function/.test(p.value.type);
                say(this.place([...names, p.key.name], f ? 'function' : 'property'), { params: f ? params(p.value.params) : null, comment: about(p), start: p.key.start });
            }
        };
        const list = (body) => body.forEach((n, i) => { if (/^Export/.test(n.type)) { if (n.declaration) statement(n.declaration, i, body); } else if (n.type === 'BlockStatement') list(n.body); else if (n.type !== 'Broken') statement(n, i, body); });
        list(ast.body);
        for (const c of ast.comments) if (c.block) { const text_ = text.slice(c.start, c.end); if (text_.includes('@typedef')) for (const t of parseDoc(text_).typedefs) if (!this.typedefs.has(t.name)) this.typedefs.set(t.name, t); }
    }

    module(name) {
        name = name.replace(/^node:/, '');
        if (!this.modules.has(name)) this.modules.set(name, entry(name, name, 'namespace'));
        return this.modules.get(name);
    }

    /** The names of docs/bro.d.ts, for what nothing else told of. */
    addNames(file, text) {
        const lines = text.split('\n');
        let pos = 0, space = null, klass = null;
        this.files++;
        for (const line of lines) {
            let m;
            const start = pos;
            pos += line.length + 1;
            if ((m = /^ {2}export const (\w+): (\{)?/.exec(line))) { space = m[2] ? ['bro', m[1]] : null; this.place(['bro', m[1]], 'namespace'); } else if ((m = /^ {2}export function (\w+)/.exec(line))) this.place(['bro', m[1]], 'function');
            else if ((m = /^declare class (\w+)/.exec(line))) {
                klass = this.classes.get(m[1]) || entry(m[1], m[1], 'class', { file, start });
                this.classes.set(m[1], klass);
                if (!this.roots.has(m[1])) this.roots.set(m[1], klass);
            } else if ((m = /^declare function (\w+)\(([^)]*)\)/.exec(line))) Object.assign(this.place([m[1]], 'function'), { params: m[2] ? m[2].split(/,\s*/).map((p) => p.replace(/\??:.*/, '')) : [], file, start });
            else if (klass && (m = /^ {2}(\w+)\(/.exec(line)) && m[1] !== 'constructor') { if (!klass.members.has(m[1])) klass.members.set(m[1], entry(m[1], `${klass.name}#${m[1]}`, 'function')); } else if (space && (m = /^ {4}(\w+): any;/.exec(line))) this.place([...space, m[1]], /^[A-Z]/.test(m[1]) ? 'class' : 'property');
            else if (/^\}/.test(line)) klass = null;
        }
    }
}

const member = (e, names, fn) => { for (const name of names) { if (!e.members.has(name)) e.members.set(name, entry(name, `${e.path}.${name}`, fn ? 'function' : 'property')); e = e.members.get(name); } return e; };

// The comment beside a line, with those right below that go on with it.
function after(text, comments, from, line, next) {
    const list = comments.filter((c) => c.start >= from && c.start < next && !c.block);
    if (!list.length || list[0].start > line) return '';
    const column = list[0].start - text.lastIndexOf('\n', list[0].start - 1);
    let out = text.slice(list[0].start, list[0].end), last = list[0].end;
    for (const c of list.slice(1)) {
        if (!/^\n[ \t]+$/.test(text.slice(last, c.start)) || c.start - text.lastIndexOf('\n', c.start - 1) < column) break;
        out += `\n${text.slice(c.start, c.end)}`;
        last = c.end;
    }
    return out;
}

/** The names that docs/headless.md says a script run by bro-headless has. */
export function headlessNames(text) {
    const out = new Set(['perf', '__host']);
    for (const m of text.matchAll(/^\|[^|]*?`([A-Za-z_$][\w$]*)\(/gm)) out.add(m[1]);
    for (const m of text.matchAll(/^\| (`[^|]*)\|/gm)) for (const n of m[1].matchAll(/`([A-Za-z_$][\w$]*)\(/g)) out.add(n[1]);
    return out;
}