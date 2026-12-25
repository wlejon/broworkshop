// lib/diagram/from-code/store.js — what was read of a folder's files, kept on disk, so that
// the next time only files that changed since are read. A file is known by its time and size.
//
//   const src = Sources.folder(root);
//   for (const { done, of } of new Index(src, bro.app.cacheDir).fill()) ...   // a file at each step
//
// Between two steps a page can do something else. After the last one all that Project asks of
// a file is there, and what was new is saved. One line of the index is one file:
// path, time, size and its facts, parted by tabs.

import { Class, Unit } from './js.js';
import { isCode, parseCode } from './languages.js';

/** Another number for another reader: with it all files are read again. */
const VERSION = 1;
/** The files that are counted; of those that are code the facts are kept too. */
export const COUNTED = /\.(?:[mc]?[jt]sx?|c|cc|cpp|cxx|cu|h|hh|hpp|hxx|inl|ipp|mm?|java|cs|go|kt|swift|pyw?|rs)$/i;
const SIGNS = /\b\w*(?:state|phase|mode|status|stage)_?\s*=[^=]|\bcreateMachine\b|\b(?:switch|match)\b[^\n{]*(?:state|phase|mode)/gi;
/** How much of a text speaks of states. */
export const signsOf = (text) => (text.match(SIGNS) || []).length;
export const linesOf = (text) => { if (!text) return 0; let n = text.endsWith('\n') ? 0 : 1; for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) n++; return n; };

// --- facts as plain lists ----------------------------------------------------------------------------

/** What an object has beside some keys, or 0 when that is nothing. */
function beside(o, keys) { let out = 0; for (const k in o) if (!keys.has(k) && o[k] !== undefined) (out ||= {})[k] = o[k]; return out; }
const UNIT = new Set(['name', 'cls', 'line', 'calls', 'own', 'types']), CLASS = new Set(['name', 'kind', 'line', 'base', 'does', 'members', 'fields', 'units']), FACTS = new Set(['imports', 'exports', 'units', 'classes', 'types', 'parts']);
const unit = (u) => [u.name, u.line, u.calls.map((c) => [c.name, c.on, c.line, c.make ? 1 : 0, c.n || 1]), [...u.own], [...u.types], beside(u, UNIT)];
const units = (map) => [...map].map(([k, u]) => [k, unit(u)]);
function unitFrom([name, line, calls, own, types, more], cls) {
    const u = new Unit(name, cls, line);
    u.calls = calls.map(([n, on, at, make, count]) => (count > 1 ? { name: n, on, make: !!make, line: at, n: count } : { name: n, on, make: !!make, line: at }));
    u.own = new Set(own); u.types = new Map(types);
    return more ? Object.assign(u, more) : u;
}

/** The facts of a file as what JSON can hold. To be called before program.js joins them to those of others. */
export const pack = (f) => [f.imports, [...f.exports], units(f.units), [...f.classes].map(([k, c]) => [k, c.name, c.kind, c.line, c.base, c.does, c.members, [...c.fields], units(c.units), beside(c, CLASS)]), [...f.types], f.parts ? f.parts.map((p) => [p.of, p.name, unit(p.unit)]) : 0, beside(f, FACTS)];
export function unpack([imports, exports, own, classes, types, parts, more]) {
    const f = { imports, exports: new Map(exports), units: new Map(own.map(([k, u]) => [k, unitFrom(u, null)])), classes: new Map(), types: new Map(types), ...(parts ? { parts: parts.map(([of, name, u]) => ({ of, name, unit: unitFrom(u, null) })) } : {}), ...(more || {}) };
    for (const [key, name, kind, line, base, does, members, fields, methods, rest] of classes) {
        const c = Object.assign(new Class(name, kind, line), { base, does, members, fields: new Map(fields) }, rest || {});
        for (const [k, u] of methods) c.units.set(k, unitFrom(u, c));
        f.classes.set(key, c);
    }
    return f;
}

// --- the index -----------------------------------------------------------------------------------------------

/** A short name for a path, the same every time. */
function short(s) { let a = 0x811c9dc5, b = 5381; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = (Math.imul(b, 33) + c) | 0; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); }

export class Index {
    /** `src` is a folder as Sources; `dir` is where the index is kept, '' for nowhere. One of fewer than `least` files is read in no time and not kept. */
    constructor(src, dir, { least = 100 } = {}) {
        this.src = src; this.least = least; this.fresh = 0; this.known = 0; this.path = '';
        if (dir && src.root) { const root = require('path').resolve(src.root).replace(/\\/g, '/'); this.dir = dir; this.head = `codemap index ${VERSION}\t${root}`; this.path = `${dir}/index-${short(root)}.txt`; }
    }

    _saved() {
        const out = new Map(), fs = require('fs');
        if (!this.path || !fs.existsSync(this.path)) return out;
        try {
            const rows = fs.readFileSync(this.path, 'utf8').split('\n');
            if (rows[0] !== this.head) return out;
            for (let i = 1; i < rows.length; i++) { const r = rows[i], a = r.indexOf('\t'); if (a > 0) out.set(r.slice(0, a), r); }
        } catch { return new Map(); }
        return out;
    }

    /** Reads what has to be read, `{ done, of, path }` after each file, and saves. */
    * fill() {
        const { src } = this, fs = require('fs'), files = src.list(COUNTED), rows = src.root ? this._saved() : new Map(), out = [this.head];
        let done = 0;
        for (const path of files) {
            let mark = '';
            if (src.root) try { const s = fs.statSync(`${src.root}/${path}`); mark = `${path}\t${s.mtimeMs}\t${s.size}\t`; } catch { mark = ''; }
            const had = rows.get(path);
            let got = null;
            if (mark && had && had.startsWith(mark)) try { got = JSON.parse(had.slice(mark.length)); } catch { got = null; }
            if (got) {
                this._keep(path, got[0], got[1], got[2] ? unpack(got[2]) : null);
                this.known++; out.push(had);
            } else {
                const text = src.text(path), lines = linesOf(text), signs = signsOf(text);
                let facts = null;
                if (isCode(path)) try { facts = parseCode(text, path); } catch (e) { facts = parseCode('', path); src.notes.push(`"${path}" could not be read: ${e.message}`); }
                // Before others can add to them.
                if (mark && this.path && !/[\t\n]/.test(path)) out.push(mark + JSON.stringify([lines, signs, facts ? pack(facts) : 0]));
                this._keep(path, lines, signs, facts);
                // The text is on the disk; thousands of them need not be here too.
                if (src.root) src.files.set(path, null);
                this.fresh++;
            }
            yield { done: ++done, of: files.length, path };
        }
        if (this.path && files.length >= this.least && (this.fresh || rows.size !== files.length)) this._save(out);
    }
    _keep(path, lines, signs, facts) {
        const { kept } = this.src;
        kept.set(`lines\n${path}`, lines); kept.set(`signs\n${path}`, signs);
        if (facts && !kept.has(`raw\n${path}`)) kept.set(`raw\n${path}`, facts);
    }
    /** Beside it first, then in its place, so that no half of one is ever read. */
    _save(rows) {
        const fs = require('fs'), part = `${this.path}.${Date.now().toString(36)}.part`;
        try { fs.mkdirSync(this.dir, { recursive: true }); fs.writeFileSync(part, `${rows.join('\n')}\n`); fs.renameSync(part, this.path); } catch (e) {
            try { fs.rmSync(part, { force: true }); } catch { /* it was not made */ }
            this.src.notes.push(`What was read could not be saved for the next time: ${e.message}`);
        }
    }
    /** All at once, for a program that has no page. */
    all() { for (const _ of this.fill()); return this; }
}
