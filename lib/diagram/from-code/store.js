// lib/diagram/from-code/store.js — what was read of a folder's files, kept on disk, so that
// the next time only files that changed since are read. A file is known by its time and size.
//
//   const src = Sources.folder(root), index = new Index(src, bro.app.cacheDir);
//   for await (const { done, of } of index.read()) ...       // in Workers
//
// Between two steps a page can do something else. After the last one all that Project asks of a
// file is there. The index is a text with a line for each file (packed.js); lines are added to it
// while files are still being read, so that one that is stopped has that much less to do the next
// time, and of two lines for a file the later one holds.
//
// Beside it is a short list, a line for each file without its facts. Where nothing changed that is
// all that is read; the index itself is opened when somebody asks for the facts of a file.

import { hasFacts, Lines, linesOf, pack, rowOf, signsOf, unpack } from './packed.js';
import { isMade, LARGEST } from './sources.js';

export { linesOf, pack, signsOf, unpack };

/** Another number for another reader or form: with it all files are read again. */
const VERSION = 3;
const COUNTED = /\.(?:[mc]?[jt]sx?|c|cc|cpp|cxx|cu|h|hh|hpp|hxx|inl|ipp|mm?|java|cs|go|kt|swift|pyw?|rs)$/i;
/** The files that are counted; of those that are code the facts are kept too. */
export const isCounted = (path) => COUNTED.test(path) && !isMade(path);
/** Files that say what is built and what an import means: a change to one changes what is made of all. */
const SETTINGS = /(?:^|\/)(?:CMakeLists\.txt|package\.json|[jt]sconfig(?:\.base)?\.json|Cargo\.toml)$|\.cmake$/i;

/** So many bytes go to a Worker at once, and it has two such lots so that it never waits. */
const LOT = 250000, FILES = 80;
/** Less than this is read here sooner than a Worker is made. */
const FEW = 300000;
/** Lines are saved when there are so many, or after so many milliseconds. */
const SLICE = 400, EVERY = 1000;
/** A Worker that says nothing for so long is given up. */
const PATIENCE = 20000;

/** A short name for a text, the same every time. */
export function short(s) { let a = 0x811c9dc5, b = 5381; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = (Math.imul(b, 33) + c) | 0; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); }

/** A line without its facts, and at its end whether it had some. */
const brief = (row, facts) => `${row.split('\t', 5).join('\t')}\t${facts ? 1 : 0}`;

export class Index {
    /**
     * `src` is a folder as Sources; `dir` is where the index is kept, '' for nowhere. One of fewer than `least` files is read
     * in no time and not kept; lines are saved by `slice`, and `few` bytes are read without Workers.
     */
    constructor(src, dir, { least = 100, slice = SLICE, few = FEW } = {}) {
        this.src = src; this.least = least; this.slice = slice; this.few = few; this.save = false; this.fresh = 0; this.known = 0; this.path = this.list = this.dir = this.key = '';
        if (dir && src.root) { const root = require('path').resolve(src.root).replace(/\\/g, '/'); this.dir = dir; this.head = `codemap index ${VERSION}\t${root}`; this.name = short(root); this.path = `${dir}/index-${this.name}.txt`; this.list = `${dir}/list-${this.name}.txt`; }
        src.index = this;
    }

    // --- the file ------------------------------------------------------------------------------------

    /** The files, and the short lines there are of them: [paths, Map]. */
    _begin() {
        const { src } = this, files = src.paths.filter((p) => isCounted(p) || SETTINGS.test(p)), rows = new Map();
        this.fresh = this.known = 0; this.marks = []; this.waiting = []; this.saved = Date.now(); this.lines = 0; this.whole = this.listed = false;
        this.save = !!this.path && files.length >= this.least; src.packed = new Lines(this.path);
        if (this.save && require('fs').existsSync(this.path)) try { this.listed = this._listed(rows); if (!this.listed) this._looked(rows); } catch { rows.clear(); src.packed = new Lines(this.path); this.lines = 0; this.whole = this.listed = false; }
        return [files, rows];
    }
    /** Takes them from the list; false when that is not of the index as it is, as after a reading that was stopped. */
    _listed(rows) {
        const fs = require('fs');
        if (!fs.existsSync(this.list)) return false;
        const text = fs.readFileSync(this.list, 'utf8'), all = text.split('\n'), first = all[0];
        if (!first.startsWith(`${this.head}\t`)) return false;
        const [size, lines] = first.slice(this.head.length + 1).split('\t').map(Number);
        if (size !== fs.statSync(this.path).size) return false;
        for (let i = 1; i < all.length; i++) if (all[i]) rows.set(all[i].slice(0, all[i].indexOf('\t')), all[i]);
        this.lines = lines; this.whole = true;
        return true;
    }
    /** Takes them from the index itself. */
    _looked(rows) {
        const fs = require('fs'), { packed } = this.src, text = fs.readFileSync(this.path, 'utf8');
        if (text.slice(0, text.indexOf('\n')) !== this.head) return;
        // What follows the last end of a line is one that was cut off: it is taken away, or it would be the beginning of the next line.
        if (!text.endsWith('\n')) fs.writeFileSync(this.path, text.slice(0, text.lastIndexOf('\n') + 1));
        packed.read(text);
        for (const [path, [a, b]] of packed.at) { const row = text.slice(a, b); rows.set(path, brief(row, hasFacts(row))); }
        this.lines = packed.count; this.whole = true;
    }
    /** Takes a file's line in: all of it when it is `fresh`, else the short one. */
    _take(row, fresh) {
        const { src } = this, [path, time, size, lines, signs, last] = row.split('\t', 6), facts = fresh ? hasFacts(row) : last === '1';
        src.kept.set(`lines\n${path}`, Number(lines)); src.kept.set(`signs\n${path}`, Number(signs));
        if (facts) { if (fresh) src.packed.set(path, row); else src.packed.keep(path, `${path}\t${time}\t${size}\t`); }
        if (Number(size) > LARGEST) src.left.large++;
        this.marks.push(fresh ? brief(row, facts) : row);
        if (fresh) this.fresh++; else this.known++;
        if (fresh && this.save && !/\n/.test(path)) { this.waiting.push(row); if (this.waiting.length >= this.slice || Date.now() - this.saved > EVERY) this._add(); }
    }
    /** Adds the lines that are waiting to the file. */
    _add() {
        const fs = require('fs'), rows = this.waiting;
        this.saved = Date.now();
        if (!rows.length || !this.save) return;
        this.waiting = []; this.lines += rows.length;
        const text = `${rows.join('\n')}\n`;
        try {
            if (this.whole) fs.appendFileSync(this.path, text);
            else { fs.mkdirSync(this.dir, { recursive: true }); fs.writeFileSync(this.path, `${this.head}\n${text}`); }
            this.whole = true;
        } catch (e) { this._unsaved(e); }
    }
    _unsaved(e) { this.save = false; this.src.notes.push(`What was read could not be saved for the next time: ${e.message}`); }
    /** All is read: the file is written anew where much of it is of files that are gone or were changed. */
    _end() {
        const { src } = this, marks = this.marks.sort();
        this._add();
        if (this.save && this.lines > marks.length * 1.25 + 50) {
            const all = new Lines(this.path), rows = [];
            for (const m of marks) { const c = m.split('\t', 3); all.keep(c[0], `${c.join('\t')}\t`); const row = all.get(c[0]); if (row) rows.push(row); }
            if (this._write(this.path, [this.head, ...rows])) this.lines = rows.length;
        }
        if (this.save && (this.fresh || !this.listed)) this._write(this.list, [`${this.head}\t${require('fs').statSync(this.path).size}\t${this.lines}`, ...marks.filter((m) => !m.includes('\n'))]);
        /** Another one whenever a file is new, gone or changed, or read in another way. */
        this.key = src.root ? short(`${VERSION}\n${marks.join('\n')}\n\n${src.paths.join('\n')}`) : '';
        this.marks = [];
    }
    /** Writes a file beside its place first, then puts it there, so that no half of one is ever read. */
    _write(path, rows) {
        const fs = require('fs'), part = `${path}.${Date.now().toString(36)}.part`;
        try { fs.writeFileSync(part, `${rows.join('\n')}\n`); fs.renameSync(part, path); return true; } catch (e) {
            try { fs.rmSync(part, { force: true }); } catch { /* it was not made */ }
            this._unsaved(e);
            return false;
        }
    }
    _here(path, time, size) {
        const { src } = this, { row, problem } = rowOf(path, size > LARGEST ? '' : src.text(path), time, size);
        if (problem) src.notes.push(problem);
        // The text is on the disk; thousands of them need not be here too.
        if (src.root) src.files.set(path, null);
        this._take(row, true);
    }

    // --- reading ---------------------------------------------------------------------------------------

    /** Reads what has to be read, here, `{ done, of, path }` after each file. */
    * fill() {
        const { src } = this, fs = require('fs'), [files, rows] = this._begin(), of = files.length;
        let done = 0;
        for (const path of files) {
            let time = 0, size = 0;
            if (src.root) try { const s = fs.statSync(`${src.root}/${path}`); time = s.mtimeMs; size = s.size; } catch { /* text() says so */ }
            const had = rows.get(path);
            if (had && had.startsWith(`${path}\t${time}\t${size}\t`)) this._take(had, false); else this._here(path, time, size);
            yield { done: ++done, of, path };
        }
        this._end();
    }
    /** All at once, for a program that has no page and few files. */
    all() { for (const _ of this.fill()); return this; }

    /** The same in Workers, as many as there are processors but two; `workers` 0 reads here. */
    async * read({ workers = null } = {}) {
        const { src } = this;
        if (!src.root) { yield* this.fill(); return; }
        const fs = require('fs'), [files, rows] = this._begin(), of = files.length, work = [];
        let done = 0, bytes = 0;
        yield { done, of, path: '' };
        // Asked for one by one: thousands of promises take longer than the disk.
        for (let i = 0; i < of; i++) {
            const path = files[i], had = rows.get(path);
            let time = 0, size = 0;
            try { const s = fs.statSync(`${src.root}/${path}`); time = s.mtimeMs; size = s.size; } catch { /* it is gone meanwhile; whoever reads it says so */ }
            if (had && had.startsWith(`${path}\t${time}\t${size}\t`)) { this._take(had, false); done++; } else { work.push([path, time, size]); bytes += Math.min(size, LARGEST); }
            if (i % 500 === 499) yield { done, of, path };
        }
        rows.clear();
        // Where nothing changed this is the last step, and says that all is there.
        yield { done, of, path: '' };
        const most = workers ?? Math.max(1, Math.min(require('os').cpus().length - 2, Math.ceil(bytes / 1e6)));
        let left = work;
        if (most > 0 && bytes > this.few) {
            left = [];
            for await (const lot of this._workers(work, most, left)) { for (const row of lot.rows) this._take(row, true); src.notes.push(...lot.problems); done += lot.files; yield { done, of, path: '' }; }
        }
        for (const [path, time, size] of left) { this._here(path, time, size); yield { done: ++done, of, path }; }
        this._end();
    }

    /** Gives files to Workers and what they answer; those of a Worker that fails go to `left`. */
    async * _workers(work, most, left) {
        const { root } = this.src, lots = [], team = new Set(), came = [];
        // The largest first, so that no Worker is left alone with one at the end.
        let lot = [], bytes = 0, wake = null;
        for (const f of work.slice().sort((a, b) => b[2] - a[2])) { lot.push(f); bytes += f[2]; if (bytes > LOT || lot.length >= FILES) { lots.push(lot); lot = []; bytes = 0; } }
        if (lot.length) lots.push(lot);
        lots.reverse();
        const tell = (w, answer, error) => { came.push([w, answer, error]); if (wake) wake(); }, give = (w) => { const l = lots.pop(); if (l) { w.has.push(l); w.worker.postMessage({ root, batch: l }); } }, drop = (w) => { team.delete(w); left.push(...w.has.flat()); w.has = []; w.worker.terminate(); };
        try {
            for (let i = Math.min(most, lots.length); i > 0; i--) {
                const w = { worker: null, has: [] };
                // Where there can be no Worker, or no more of them, what is left is read here.
                try { w.worker = new Worker(new URL('./reading.js', import.meta.url), { type: 'module', name: 'codemap reading' }); } catch (e) { this.src.notes.push(`Files were read with ${team.size} Workers: ${e.message}`); break; }
                w.worker.onmessage = (e) => tell(w, e.data, '');
                w.worker.onerror = (e) => { if (e.preventDefault) e.preventDefault(); tell(w, null, e.message || 'it failed'); };
                team.add(w); give(w); give(w);
            }
            while ([...team].some((w) => w.has.length)) {
                if (!came.length) {
                    let timer = 0;
                    const heard = await new Promise((r) => { wake = () => r(true); timer = setTimeout(() => r(false), PATIENCE); });
                    clearTimeout(timer); wake = null;
                    if (!heard) { this.src.notes.push('Workers did not answer; the files were read without them.'); for (const w of [...team]) drop(w); break; }
                }
                for (const [w, answer, error] of came.splice(0)) {
                    if (!team.has(w)) continue;
                    if (error) { this.src.notes.push(`A Worker that read files ended: ${error}`); drop(w); continue; }
                    w.has.shift(); give(w);
                    yield answer;
                }
            }
            left.push(...lots.flat());
            // They end by themselves, all at once: terminate() waits for each until it has.
        } finally { for (const w of team) w.worker.postMessage({ end: true }); }
    }
}
