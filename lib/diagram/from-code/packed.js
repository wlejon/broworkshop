// lib/diagram/from-code/packed.js — what was read of a file as one line of text, which can be
// kept on disk, sent from a Worker, and taken apart when somebody asks for it:
//
//   path, time, size, lines, how much of it speaks of states, imports, the other facts
//
// parted by tabs. Imports stand alone because a picture of modules needs nothing else.

import { Class, Unit } from './js.js';
import { isCode, parseCode } from './languages.js';
import { LARGEST } from './sources.js';

const SIGNS = /(?:state|phase|mode|status|stage)_?\s*=[^=]|\bcreateMachine\b|\b(?:switch|match)\b[^\n{]*(?:state|phase|mode)/gi;
/** How much of a text speaks of states. */
export const signsOf = (text) => (text.match(SIGNS) || []).length;
export const linesOf = (text) => { if (!text) return 0; let n = text.endsWith('\n') ? 0 : 1; for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) n++; return n; };

// --- facts as plain lists ----------------------------------------------------------------------------

/** What an object has beside some keys, or 0 when that is nothing. */
function beside(o, keys) { let out = 0; for (const k in o) if (!keys.has(k) && o[k] !== undefined) (out ||= {})[k] = o[k]; return out; }
const UNIT = new Set(['name', 'cls', 'line', 'calls', 'own', 'types', '_list', '_calls', '_own', '_types']), CLASS = new Set(['name', 'kind', 'line', 'base', 'does', 'members', 'fields', 'units']), FACTS = new Set(['imports', 'exports', 'units', 'classes', 'types', 'parts']);
const unit = (u) => [u.name, u.line, u.calls.map((c) => [c.name, c.on, c.line, c.make ? 1 : 0, c.n || 1]), [...u.own], [...u.types], beside(u, UNIT)];
const units = (map) => [...map].map(([k, u]) => [k, unit(u)]);
const call = ([name, on, line, make, n]) => (n > 1 ? { name, on, make: !!make, line, n } : { name, on, make: !!make, line });

/** A Unit made of its list only where it is asked: of most functions of a large folder nobody asks what they call. */
class Kept extends Unit {
    constructor(list, cls) { super(list[0], cls, list[1], null, null, null); this._list = list; if (list[5]) Object.assign(this, list[5]); }
    get calls() { return this._calls ||= this._list[2].map(call); }
    set calls(v) { this._calls = v; }
    get own() { return this._own ||= new Set(this._list[3]); }
    set own(v) { this._own = v; }
    get types() { return this._types ||= new Map(this._list[4]); }
    set types(v) { this._types = v; }
    some(fits) { return this._calls ? super.some(fits) : this._list[2].filter((c) => fits(c[0], c[1])).map(call); }
}

/** The facts of a file as what JSON can hold. To be called before program.js joins them to those of others. */
export const pack = (f) => [f.imports, [...f.exports], units(f.units), [...f.classes].map(([k, c]) => [k, c.name, c.kind, c.line, c.base, c.does, c.members, [...c.fields], units(c.units), beside(c, CLASS)]), [...f.types], f.parts ? f.parts.map((p) => [p.of, p.name, unit(p.unit)]) : 0, beside(f, FACTS)];
export function unpack([imports, exports, own, classes, types, parts, more]) {
    const f = { imports, exports: new Map(exports), units: new Map(), classes: new Map(), types: new Map(types), ...(more || {}) };
    for (const [k, u] of own) f.units.set(k, new Kept(u, null));
    if (parts) f.parts = parts.map(([of, name, u]) => ({ of, name, unit: new Kept(u, null) }));
    for (const [key, name, kind, line, base, does, members, fields, methods, rest] of classes) {
        const c = Object.assign(new Class(name, kind, line), { base, does, members, fields: new Map(fields) }, rest || {});
        for (const [k, u] of methods) c.units.set(k, new Kept(u, c));
        f.classes.set(key, c);
    }
    return f;
}

// --- a file as a line ------------------------------------------------------------------------------------

/** The line of a file: `{ row, problem }`, `problem` in words when its reader failed. A file that is too large has no facts. */
export function rowOf(path, text, time = 0, size = 0) {
    if (size > LARGEST) return { row: noRow(path, time, size), problem: '' };
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    let problem = '', imports = '0', rest = '0';
    if (isCode(path)) {
        let facts;
        try { facts = parseCode(text, path); } catch (e) { facts = parseCode('', path); problem = `"${path}" could not be read: ${e.message}`; }
        const [first, ...others] = pack(facts);
        imports = JSON.stringify(first); rest = JSON.stringify(others);
    }
    return { row: `${path}\t${time}\t${size}\t${linesOf(text)}\t${signsOf(text)}\t${imports}\t${rest}`, problem };
}
/** The line of a file that cannot be read: it is not tried again until its time or size is another. */
export const noRow = (path, time, size) => `${path}\t${time}\t${size}\t0\t0\t0\t0`;
/** Whether a line has facts, and not only numbers. */
export const hasFacts = (row) => !row.endsWith('\t0');

/** The lines of files by path: some are here, the others in a file on the disk that is read when one of them is asked for. */
export class Lines {
    /** `path` is the file, '' where there is none. */
    constructor(path = '') { this.here = new Map(); this.kept = new Map(); this.path = path; this.text = ''; this.at = null; this.count = 0; }
    /** A line is on the disk: `mark` is what it has to begin with, its path, time and size. */
    keep(path, mark) { this.kept.set(path, mark); }
    set(path, row) { this.here.set(path, row); }
    has(path) { return this.here.has(path) || this.kept.has(path); }
    get(path) {
        const row = this.here.get(path);
        if (row !== undefined || !this.kept.has(path)) return row;
        if (!this.at) this._load();
        const at = this.at.get(path), mark = this.kept.get(path);
        return at && this.text.startsWith(mark, at[0]) ? this.text.slice(at[0], at[1]) : undefined;
    }
    _load() { let text = ''; try { text = require('fs').readFileSync(this.path, 'utf8'); } catch { /* the files themselves are read then */ } this.read(text); }
    /** Finds the lines in the text of the file; the first says whose it is, and of two for a path the later one holds. */
    read(text) {
        this.text = text; this.at = new Map(); this.count = 0;
        for (let a = text.indexOf('\n') + 1, b = text.indexOf('\n', a); a > 0 && b >= 0; a = b + 1, b = text.indexOf('\n', a)) { const t = text.indexOf('\t', a); if (t > a && t < b) { this.at.set(text.slice(a, t), [a, b]); this.count++; } }
    }
}
// Lines that say nothing, or were spoilt on the disk, give null: the file itself is read then.
const parsed = (row, make) => { if (!row) return null; try { return make(row.split('\t')); } catch { return null; } };
export const factsFrom = (row) => parsed(row, (c) => unpack([JSON.parse(c[5]), ...JSON.parse(c[6])]));
export const importsFrom = (row) => parsed(row, (c) => JSON.parse(c[5]));
