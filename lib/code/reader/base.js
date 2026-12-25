// base.js — what the readers of Python and Go have in common: tokens with their brackets, scopes over stretches of
// them, what is declared in each, and plans in the form of js/refactor.js made from such files.

import { doubt, Files, nameOfFile, planned, refuse } from '../js/refactor.js';
import { folderOf, normal } from '../js/project.js';

const OPEN = new Set(['(', '[', '{']), SHUT = { ')': '(', ']': '[', '}': '{' };

/** Tokens are { type: 'word' | 'string' | 'number' | 'mark', value, start, end, i }; everything else goes by their numbers. */
export class Reader {
    constructor(text, tokens, comments, reserved) {
        Object.assign(this, { text, t: tokens, comments, reserved, scopes: [], decls: [], mate: new Map(), byToken: new Map(), fills: [], round: new Array(tokens.length).fill(-1) });
        const open = [];
        tokens.forEach((k, i) => {
            k.i = i;
            if (k.type === 'mark' && SHUT[k.value]) {
                // One that closes nothing is passed over.
                for (let n = open.length - 1; n >= 0; n--) if (tokens[open[n]].value === SHUT[k.value]) { this.mate.set(open[n], i); this.mate.set(i, open[n]); if (n < open.length - 1) this.odd = true; open.length = n; break; }
                if (!this.mate.has(i)) this.odd = true;
            }
            this.round[i] = open.length ? open[open.length - 1] : -1;
            if (k.type === 'mark' && OPEN.has(k.value)) open.push(i);
        });
        this.odd = !!this.odd || open.length > 0;
    }

    v(i) { const k = this.t[i]; return k ? k.value : ''; }
    type(i) { const k = this.t[i]; return k ? k.type : ''; }
    /** What a string of the language says, '' for any other token. */
    word(i) { return this.type(i) === 'word'; }
    name(i) { return this.word(i) && !this.reserved.has(this.t[i].value); }
    close(i) { return this.mate.has(i) ? this.mate.get(i) : this.t.length; }
    opens(i) { return this.type(i) === 'mark' && OPEN.has(this.t[i].value); }
    textOf(a, b) { return b > a && this.t[a] ? this.text.slice(this.t[a].start, this.t[Math.min(b, this.t.length) - 1].end) : ''; }
    lineOf(pos) { return this.text.slice(0, pos).split('\n').length; }

    /** The first of some marks or words from a to b that is in no bracket opened there; b when there is none. */
    find(a, b, values) { for (let k = a; k < b; k++) { if (this.type(k) !== 'string' && values.includes(this.v(k))) return k; if (this.opens(k)) k = this.close(k); } return b; }
    /** The stretches [a, b) between commas, or what else is given. */
    parts(a, b, at = [',']) { const out = []; for (let from = a; from < b;) { const k = this.find(from, b, at); if (k > from) out.push([from, k]); from = k + 1; } return out; }

    /** A scope over the tokens a to b, both in it. */
    scope(kind, parent, a, b, more = {}) { const s = { kind, parent, a, b, names: new Map(), name: '', ...more }; this.scopes.push(s); this.fill(a, b + 1, s); return s; }
    /** Tokens that are read in another scope than the one round them. */
    fill(a, b, scope) { this.fills.push([a, b, scope]); }
    declare(scope, i, kind, more = {}) {
        const token = this.t[i], d = { name: token.value, kind, scope, token, from: token.start, params: null, body: null, type: null, value: null, ...more };
        this.decls.push(d);
        this.byToken.set(i, d);
        if (scope.names.has(d.name)) scope.names.get(d.name).push(d); else scope.names.set(d.name, [d]);
        return d;
    }
    /** To be called when all is read. */
    settled() {
        this.of = new Array(this.t.length).fill(this.top);
        // Outer ones were made first.
        for (const [a, b, s] of this.fills) for (let i = a; i < b && i < this.of.length; i++) this.of[i] = s;
        return this;
    }

    /** The word at an offset, or null. */
    at(pos) { return this.t.find((x) => x.start <= pos && x.end >= pos && x.type === 'word') || null; }
    /** The names round a declaration: those of the classes and functions it is in. */
    ownerOf(d) { const out = d.owner ? [d.owner] : []; for (let s = d.scope; s; s = s.parent) if (s.name) out.unshift(s.name); return out; }
}

/** Whether something is known only inside a function. */
export const isLocal = (d) => { for (let s = d.scope; s; s = s.parent) if (s.kind === 'function' || s.kind === 'block' || s.kind === 'comprehension') return true; return false; };

/** The files a plan is made from, read by `read(text)`. */
export class ReadFiles extends Files {
    constructor(project, reader) { super(project); this.reader = reader; }
    async open(file) {
        const k = this.key(file), had = this.all.get(k);
        if (had) return had;
        const got = await Promise.resolve(this.read(file)).catch(() => null);
        if (typeof got !== 'string') refuse(`${nameOfFile(file)} cannot be read`);
        const text = got.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
        return this.all.get(k) || this.put(k, file, text, this.reader(text));
    }
    /** The same, but null for one that cannot be read. */
    async maybe(file) { try { return file ? await this.open(file) : null; } catch { return null; } }
}

/** planned() of js/refactor.js for files with a reader: refused when brackets would no longer fit together. */
export const plannedBy = (reader) => (title, project, fn) => planned(title, project, fn, { files: new ReadFiles(project, reader), again: (text, d) => { if (reader(text).odd && !d.m.odd) refuse(`${nameOfFile(d.file)} would have a bracket too many or too few`); } });

const lists = new WeakMap();
/** The files of a project with one ending, by the last part of their paths and by their folders: { all, named, inside }. */
export function filesWith(project, ending) {
    let own = lists.get(project);
    if (!own) lists.set(project, own = new Map());
    let found = own.get(ending.source);
    if (found) return found;
    own.set(ending.source, found = { all: [], named: new Map(), inside: new Map() });
    const put = (map, key, file) => { if (map.has(key)) map.get(key).push(file); else map.set(key, [file]); };
    for (const file of project.all()) if (ending.test(file)) { found.all.push(file); put(found.named, nameOfFile(file), file); put(found.inside, project.key(folderOf(normal(file))), file); }
    return found;
}

/** How many folders two paths have in common from the start. */
export const shared = (a, b) => { const x = normal(a).split('/'), y = normal(b).split('/'); let n = 0; while (n < x.length && x[n] === y[n]) n++; return n; };
export const nearest = (list, file) => list.slice().sort((a, b) => shared(b, file) - shared(a, file) || a.length - b.length)[0] || '';

export const wordIn = (name) => new RegExp(`(?<![\\w$])${name.replace(/\$/g, '\\$&')}(?![\\w$])`, 'g');

/** Say where comments, and strings that are nothing but it, still have a name in a file that was changed. */
export function leftIn(plan, d, old, { strings = true } = {}) {
    const { m, text } = d;
    for (const c of m.comments) for (const q of text.slice(c.start, c.end).matchAll(wordIn(old))) if (plan.unsure.length < 300) plan.unsure.push(doubt(d, c.start + q.index, 'a comment names it'));
    if (strings) for (const t of m.t) if (t.type === 'string' && t.value.length < old.length + 8 && t.value.replace(/^[A-Za-z]*(["'`])([\s\S]*)\1$/, '$2') === old && !d.edits.some((e) => e.from >= t.start && e.to <= t.end) && plan.unsure.length < 300) plan.unsure.push(doubt(d, t.start, 'a string says it'));
}

/** Take out whole lines, given as [from, to) offsets, and the empty line that would then be there twice. */
export function cutLines(d, ranges) {
    const { text } = d, all = [];
    for (const [a, b] of ranges.slice().sort((x, y) => x[0] - y[0])) { const last = all[all.length - 1]; if (last && (a < last[1] || (a === last[1] && !d.edits.some((e) => e.from === a)))) last[1] = Math.max(last[1], b); else all.push([a, b]); }
    for (const [a, b] of all) {
        const above = !a || text.slice(0, a).endsWith('\n\n'), below = text[b] === '\n', free = !d.edits.some((e) => e.from >= a && e.from <= b + 1);
        d.add(a, above && below && free ? b + 1 : b, '');
    }
}
