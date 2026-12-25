// world.js — what a script has without importing it: the language, the page and bro, put
// together from what the runtime says it has (runtime.js), what bro's docs say of it (api.js)
// and what the methods of the language give back (std.js).

import { Api, headlessNames } from './api.js';
import { bare, parseDoc, typeText } from './jsdoc.js';
import { describeModule } from './runtime.js';
import { BASES, RETURNS } from './std.js';

export const WORDS = 'async await break case catch class const continue debugger default delete do else export extends false finally for from function if import in instanceof let new null of return static super switch this throw true try typeof undefined var void while yield'.split(' ');

export class World {
    /** `realms` are what describe() said, the page's first. */
    constructor(realms = []) {
        this.api = new Api();
        this.headless = new Set();
        this.modules = new Map();
        this.realms = realms;
        this.globals = Object.assign({}, ...realms.slice().reverse().map((r) => r.globals));
        this.shapes = Object.assign({}, ...realms.slice().reverse().map((r) => r.shapes));
        this.bases = Object.assign({}, BASES, ...realms.slice().reverse().map((r) => r.bases));
        this.of = Object.assign({}, ...realms.slice().reverse().map((r) => r.of));
        if (this.of.performance) this.of.performance = 'Performance';
        this.classes = new Map();
    }

    /** Docs that say more: { file: text }, of docs/*-api.js, headless.md or bro.d.ts. */
    learn(file, text) {
        const name = file.split('/').pop();
        if (name === 'headless.md') this.headless = headlessNames(text);
        else if (name.endsWith('.d.ts')) this.api.addNames(file, text);
        else this.api.add(file, text);
        this.classes.clear();
    }

    /** Whether every script has such a name. */
    has(name) { return name in this.globals || this.api.roots.has(name) || name === 'arguments'; }

    isClass(name) { return this.globals[name] === 'class' || `${name}.prototype` in this.shapes || this.api.classes.has(name) || (RETURNS.has(name) && !(name in this.globals)); }

    base(name) { const e = this.api.classes.get(name); return this.bases[name] || (e && e.base) || ''; }

    /** Whether a class is another or made from it. */
    isA(name, other) { for (let n = name, i = 0; n && i < 12; n = this.base(n), i++) if (n === other) return true; return false; }

    // One member as { name, kind, doc: type tree, std: whether std.js said it, entry, count }.
    one(name, known, entry, type) {
        const isFn = typeof known === 'number' || (entry && entry.kind === 'function'), d = entry && entry.comment ? parseDoc(entry.comment) : null;
        return { name, kind: known === 'class' || (entry && entry.kind === 'class') ? 'class' : isFn ? 'method' : 'property', entry: entry || null, std: !!type, count: typeof known === 'number' ? known : -1, doc: type || (d ? (isFn ? d.returns && d.returns.type : d.type) : null) || (typeof known === 'string' && /^(?:number|string|boolean)$/.test(known) ? { t: 'name', name: known, args: [] } : null) };
    }

    /** The members of what a class makes, with those of its bases: Map name → member. */
    members(name) {
        const there = this.classes.get(name);
        if (there) return there;
        const out = new Map();
        this.classes.set(name, out);
        for (let n = name, i = 0; n && i < 12; n = this.base(n), i++) {
            const shape = this.shapes[`${n}.prototype`] || {}, e = this.api.classes.get(n), types = RETURNS.get(n);
            for (const k of new Set([...Object.keys(shape), ...(e ? e.members.keys() : []), ...(types ? types.keys() : [])])) if (!out.has(k) && k[0] !== '@') out.set(k, { ...this.one(k, shape[k] ?? (types && !e && this.fnLike(n, k) ? 0 : undefined), e && e.members.get(k), types && types.get(k)), of: n });
        }
        return out;
    }

    // Names of the table that the runtime does not have to look at are methods when they say so by a call.
    fnLike(owner, name) { return typeof (this.shapes[`${owner}.prototype`] || {})[name] === 'number'; }

    /** What stands on a thing itself, by its path: 'Math', 'Array', 'bro.app', 'navigator.clipboard'. */
    statics(path) {
        const key = `.${path}`, there = this.classes.get(key);
        if (there) return there;
        const out = new Map(), shape = this.shapes[path] || {}, e = this.api.find(path), types = RETURNS.get(`${path}.`), own = e && (e.kind === 'class' ? e.statics : e.members);
        this.classes.set(key, out);
        for (const k of new Set([...Object.keys(shape), ...(own ? own.keys() : []), ...(types ? types.keys() : [])])) {
            if (k === 'prototype' || k === 'length' || k === 'name') if (e === null || !own || !own.has(k)) continue;
            out.set(k, { ...this.one(k, shape[k], own && own.get(k), types && types.get(k)), path: `${path}.${k}` });
        }
        const kind = this.of[path];
        if (kind) for (const [k, m] of this.members(kind)) if (!out.has(k)) out.set(k, m);
        return out;
    }

    /** The members of one of the runtime's modules. */
    module(name) {
        const there = this.modules.get(name);
        if (there) return there;
        const out = new Map(), shape = describeModule(name) || {}, e = this.api.modules.get(name) || this.api.modules.get(name.replace(/\/promises$/, ''));
        for (const k of new Set([...Object.keys(shape), ...(e ? e.members.keys() : [])])) out.set(k, { ...this.one(k, shape[k], e && e.members.get(k), null), path: `${name}.${k}` });
        if (this.api.ready) this.modules.set(name, out);
        return out;
    }

    /** How something of the docs is called: 'spawn(args, options): boolean'. */
    static signature(entry, name = entry.name) {
        const d = parseDoc(entry.made && entry.kind === 'class' ? entry.made : entry.comment);
        if (!entry.params) return `${name}${d.type ? `: ${typeText(d.type)}` : ''}`;
        const params = entry.params.map((p) => { const at = d.params.find((x) => x.name === p.replace(/^\.\.\.|\s*=.*$/g, '')); return at ? `${p}${at.optional && !p.includes('=') ? '?' : ''}${at.type && at.type.t !== 'object' ? `: ${typeText(at.type)}` : ''}` : p; });
        return `${name}(${params.join(', ')})${d.returns && d.returns.type ? `: ${typeText(d.returns.type)}` : ''}`;
    }
}

// A paragraph is one line, however wide the comment is written; lists, tables, code and what is indented stay as they are.
const flowing = (text) => (text.includes('```') ? text : text.replace(/([^\n|])\n(?![\s*#>|-]|\d+[.)]\s)/g, '$1 '));

/** What a comment says, as Markdown: its text, its parameters, what comes back. */
export function markdown(comment, { short = false } = {}) {
    if (!comment) return '';
    const d = parseDoc(comment), out = [];
    if (comment.startsWith('//')) return flowing(bare(comment).replace(/^→\s*/, 'Gives '));
    if (d.deprecated) out.push(`**Deprecated**${d.deprecated === 'deprecated' ? '' : `: ${d.deprecated}`}`);
    const text = flowing(d.text).replace(/\{@link ([^}|]+)(?:\|([^}]+))?\}/g, (all, a, b) => `\`${b || a}\``);
    if (text) out.push(short ? text.split(/\n\s*\n/)[0] : text.length > 1500 ? `${text.slice(0, text.lastIndexOf(' ', 1500))} …` : text);
    if (short) return out.join('\n\n');
    const params = d.params.filter((p) => p.text || (p.type && p.name.includes('.')));
    if (params.length) out.push(params.map((p) => `- \`${p.name}${p.given ? ` = ${p.given}` : ''}\`${p.type && p.name.includes('.') ? ` *${typeText(p.type)}*` : ''} ${p.text.replace(/\n\s*/g, ' ')}`).join('\n'));
    if (d.returns && d.returns.text) out.push(`Returns ${d.returns.text.replace(/\n\s*/g, ' ')}`);
    if (d.examples.length) out.push(`\`\`\`js\n${d.examples[0].slice(0, 800)}\n\`\`\``);
    return out.join('\n\n');
}
