// names.js — an index of the names in many files: where each is defined, where it is
// used, and who calls it with what. It is built between frames, a few milliseconds at
// a time, and kept up to date by being told which files changed.
//
//   const names = new Names({ read: (file) => text });     // null when it cannot be read
//   names.setFiles(files);
//   await names.whole();
//   names.find('ldImg');                    // definitions, by a few letters
//   await names.uses('loadImage');
//   await names.calls('loadImage(null)');   // or 'loadImage(_, null)', 'loadImage(..., null)'
//
// What is kept of a file is its definitions and the words in it; a question about
// uses reads again the files that have the word. It goes by names and not by types:
// two things of one name are not told apart. Where a language server runs, that knows better.

import { Emitter } from './document.js';
import './languages/index.js';
import { clock, languageOf } from './lexer.js';
import { definitions, givenIn, isGiven, ownerOf, parseCall, sites, skim, SKIMMED } from './skim.js';

const LONGEST = 1024 * 1024, KEPT = 80;
// How long it works at once and rests between, with nobody waiting for it and with somebody.
const JS = new Set(['javascript', 'typescript', 'tsx']);
/** What a JavaScript text imports, by the names written there; a comment may have one too. */
export const sourcesIn = (text) => [...new Set([...text.matchAll(/\b(?:from|import|require)\s*\(?\s*(["'])([^"'\n]+)\1/g)].map((m) => m[2]))];
const CALM = { work: 5, rest: 12 }, HURRY = { work: 30, rest: 0 };

/** Events: 'progress' { done, total } as files are read, 'change' when all that was asked is. */
export class Names extends Emitter {
    /** `read(file)` gives a text or null, or a promise of it; `key(file)` one form for all spellings of a path. */
    constructor({ read, key = (file) => file, most = 30000 }) {
        super();
        Object.assign(this, { read, key, most, files: new Map(), words: new Map(), queue: new Set(), kept: new Map(), waiting: [], total: 0, left: 0 });
    }

    /** All the files there are: new ones are read, those that are gone are forgotten. */
    setFiles(list) {
        const now = new Set();
        this.left = 0;
        for (const file of list) {
            const lang = languageOf(file);
            if (!SKIMMED.has(lang.name)) continue;
            if (now.size >= this.most) { this.left++; continue; }
            const k = this.key(file);
            now.add(k);
            if (this.files.has(k)) continue;
            this.files.set(k, { file, lang, defs: [], words: [], sources: [], read: false, changes: 0 });
            this.queue.add(k);
        }
        for (const [k, e] of this.files) if (!now.has(k)) { this.forget(e); this.files.delete(k); this.queue.delete(k); this.kept.delete(k); this.found = null; }
        this.start();
    }

    /** These files have another text now; those that are not of the index are passed over. */
    touch(list) {
        for (const file of list) {
            const k = this.key(file);
            const e = this.files.get(k);
            if (e) { e.changes++; this.queue.add(k); this.kept.delete(k); }
        }
        this.start();
    }

    get ready() { return !this.working && !this.queue.size; }

    /** A promise of the index being up to date; while somebody waits it is built faster. */
    whole() { return this.ready ? Promise.resolve(this) : new Promise((resolve) => { this.waiting.push(resolve); }); }

    // ── Building ────────────────────────────────────────────────────────────

    async start() {
        if (this.working || this.gone || !this.queue.size) return;
        this.working = true;
        this.total = this.queue.size;
        let done = 0;
        this.until = clock() + this.pace.work;
        while (this.queue.size && !this.gone) {
            const [k] = this.queue, e = this.files.get(k);
            this.queue.delete(k);
            try { await this.index(k, e); } catch (error) { this.emit('error', error); }
            done++;
            this.total = done + this.queue.size;
            if ((done & 63) === 0) this.emit('progress', { done, total: this.total });
        }
        this.working = false;
        this.found = null;
        const all = this.waiting;
        this.waiting = [];
        for (const resolve of all) resolve(this);
        this.emit('change');
    }

    get pace() { return this.waiting.length ? HURRY : CALM; }

    // Let the page go on when the time of this slice is used up.
    async rest() {
        if (clock() < this.until) return;
        await new Promise((r) => { setTimeout(r, this.pace.rest); });
        this.until = clock() + this.pace.work;
    }

    // Run one of skim.js's generators to its end.
    async run(generator) {
        for (;;) {
            const r = generator.next();
            if (r.done) return r.value;
            await this.rest();
        }
    }

    async index(k, e) {
        let text = null;
        try { text = await this.read(e.file); } catch { /* as one that is not there */ }
        await this.rest();
        if (this.files.get(k) !== e) return;
        if (typeof text !== 'string' || text.length > LONGEST) { this.forget(e); return; }
        const s = await this.run(skim(plain(text), e.lang.name)), defs = await this.run(definitions(s, e.lang));
        // Gone, or changed again, while it was read.
        if (this.files.get(k) !== e || this.queue.has(k)) return;
        this.forget(e);
        const words = new Set();
        for (let i = 0; i < s.at.length; i++) if (!s.kind[i]) words.add(s.text.slice(s.at[i], s.end[i]));
        for (const word of words) {
            const there = this.words.get(word);
            if (there) there.push(e); else this.words.set(word, [e]);
        }
        Object.assign(e, { defs, words: [...words], sources: JS.has(e.lang.name) ? sourcesIn(s.text) : [], read: true });
        await this.rest();
    }

    forget(e) {
        for (const word of e.words) {
            const there = this.words.get(word), i = there ? there.indexOf(e) : -1;
            if (i < 0) continue;
            if (there.length === 1) { this.words.delete(word); continue; }
            there[i] = there[there.length - 1];
            there.pop();
        }
        Object.assign(e, { defs: [], words: [], sources: [], read: false });
    }

    dispose() { this.gone = true; this.queue.clear(); this.files.clear(); this.words.clear(); this.kept.clear(); }

    // ── Definitions ─────────────────────────────────────────────────────────

    // name → [{ file, d }], made once after each change.
    get defined() {
        if (this.found) return this.found;
        const map = new Map();
        for (const e of this.files.values()) for (const d of e.defs) { const list = map.get(d.name); if (list) list.push({ file: e.file, d }); else map.set(d.name, [{ file: e.file, d }]); }
        if (!this.working) this.found = map;
        return map;
    }

    /** Where a name is defined: [{ name, kind, file, line, column, end, within }], lines and columns from 1. */
    definitions(name) { return (this.defined.get(name) || []).map(({ file, d }) => said(file, d)); }

    /** Definitions whose names a few letters fit, the best first. */
    find(query, { limit = 100, kind = '' } = {}) {
        const { defined } = this, all = [...defined.keys()];
        const names = !query ? all.slice(0, limit) : globalThis.bro && bro.search ? bro.search.fuzzy(query, all, { limit }).map((r) => r.item) : all.filter((n) => n.toLowerCase().includes(query.toLowerCase())).slice(0, limit);
        const out = [];
        for (const name of names) for (const { file, d } of defined.get(name)) if ((!kind || d.kind === kind) && out.length < limit) out.push(said(file, d));
        return out;
    }

    /** The files that have a word as code. */
    having(word) { return (this.words.get(word) || []).map((e) => e.file); }

    /** What a file defines, in its order. */
    outline(file) { const e = this.files.get(this.key(file)); return e ? e.defs.map((d) => said(e.file, d)) : []; }

    // ── Uses ────────────────────────────────────────────────────────────────

    // A file skimmed again. The last ones are kept: the next question is often of the same files.
    async skimmed(e) {
        const k = this.key(e.file), { changes } = e;
        let s = this.kept.get(k);
        if (s) return s;
        const text = await Promise.resolve(this.read(e.file)).catch(() => null);
        if (typeof text !== 'string' || text.length > LONGEST) return null;
        const generator = skim(plain(text), e.lang.name);
        for (let r = generator.next(), until = clock() + 15; ; r = generator.next()) {
            if (r.done) { s = r.value; break; }
            if (clock() < until) continue;
            await new Promise((go) => { setTimeout(go, 0); });
            until = clock() + 15;
        }
        if (this.kept.size >= KEPT) this.kept.delete(this.kept.keys().next().value);
        if (e.changes === changes) this.kept.set(k, s);
        return s;
    }

    // Each file that has a word, with the places in it, until `visit` answers false.
    async each(name, visit) {
        const list = (this.words.get(name) || []).slice().sort((a, b) => (a.file < b.file ? -1 : 1));
        for (const e of list) {
            const s = await this.skimmed(e);
            if (s && visit(e, sites(s, name, e.defs), s) === false) return;
        }
    }

    /**
     * Where a name is used: { places: [{ file, line, column, length, text, kind, in, member }],
     * more }, `kind` 'definition', 'call', 'import', 'write' or 'read', `in` what it is in,
     * `more` whether `limit` cut it off.
     */
    async uses(name, { limit = 2000, kind = '', file = '' } = {}) {
        const places = [], only = file && this.key(file);
        let more = false;
        await this.each(name, (e, list) => {
            if (only && this.key(e.file) !== only) return true;
            for (const p of list) if (!kind || p.kind === kind) { if (places.length < limit) places.push(placeOf(e, p, name)); else more = true; }
            return !more;
        });
        return { places, more };
    }

    /**
     * The calls of a function: { places: [{ file, line, column, length, text, in, args, given, why }], more }.
     * `call` is a name, or a call as it would be written: `load(null)` for null as the first
     * thing it is given, `load(_, null)` as the second, `load(..., null)` as any. null stands
     * for undefined, nullptr, None and nil too. `given` is 'yes', or 'maybe' where the call has
     * a choice, a variable that was given the value above it, or leaves the argument out; `why` says so.
     */
    async calls(call, { limit = 2000 } = {}) {
        const asked = typeof call === 'string' ? parseCall(call) || { name: call.trim(), args: [], anywhere: false } : call;
        const places = [];
        let more = false;
        await this.each(asked.name, (e, list, s) => {
            let rows = null;
            for (const p of list) {
                if (p.kind !== 'call') continue;
                const owner = ownerOf(e.defs, p.line);
                const above = () => { rows ||= s.text.split('\n'); return { from: owner ? owner.line : Math.max(0, p.line - 200), rows }; };
                const fits = matches(asked, p, above, e.lang.name === 'python');
                if (!fits) continue;
                if (places.length >= limit) { more = true; return false; }
                places.push({ ...placeOf(e, p, asked.name), args: p.args, ...fits });
            }
            return true;
        });
        places.sort((a, b) => (a.given === b.given ? 0 : a.given === 'yes' ? -1 : 1));
        return { places, more };
    }
}

const plain = (text) => (text.indexOf('\r') >= 0 ? text.replace(/\r\n?/g, '\n') : text);
const said = (file, d) => ({ name: d.name, kind: d.kind, file, line: d.line + 1, column: d.col + 1, end: d.end + 1, within: d.within });

function placeOf(e, p, name) {
    const owner = ownerOf(e.defs, p.line), own = owner && owner.line === p.line && owner.col === p.col;
    return { file: e.file, line: p.line + 1, column: p.col + 1, length: name.length, text: p.text, kind: p.kind, in: owner && !own ? `${owner.within ? owner.within + '.' : ''}${owner.name}` : own ? owner.within : '', member: p.member };
}

// Whether a call gives what is asked for: { given, why }, or null.
function matches({ args, anywhere }, p, above, python) {
    const wanted = args.filter((a) => a !== '_');
    if (!wanted.length) return { given: 'yes', why: '' };
    const one = (arg, want) => {
        const given = isGiven(arg, want);
        if (given) return { given, why: given === 'yes' ? '' : `one side of ${arg}` };
        if (!/^[A-Za-z_$][\w$]*$/.test(arg)) return null;
        const { from, rows } = above(), at = givenIn(rows.slice(from, p.line + 1), arg, want);
        return at < 0 ? null : { given: 'maybe', why: `${arg} is given it at line ${from + at + 1}` };
    };
    const better = (a, b) => (!a ? b : !b ? a : a.given === 'yes' ? a : b);
    if (anywhere) {
        let all = { given: 'yes', why: '' };
        for (const want of wanted) {
            const best = p.args.map((a) => one(a, want)).reduce(better, null);
            if (!best) return null;
            if (best.given !== 'yes') all = best;
        }
        return all;
    }
    let all = { given: 'yes', why: '' };
    for (let i = 0; i < args.length; i++) {
        if (args[i] === '_') continue;
        let r = null;
        const spread = p.args.findIndex((a) => a.startsWith('...') || (python && a[0] === '*'));
        if (spread >= 0 && spread <= i) r = { given: 'maybe', why: `it may be in ${p.args[spread]}` };
        else if (i < p.args.length) r = one(p.args[i], args[i]);
        else if (isGiven('undefined', args[i])) r = { given: 'maybe', why: 'it is left out' };
        if (!r) return null;
        if (r.given !== 'yes') all = r;
    }
    return all;
}
