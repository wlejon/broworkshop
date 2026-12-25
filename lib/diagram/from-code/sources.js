// lib/diagram/from-code/sources.js — the files a diagram is made from: a folder on
// disk, read as they are asked for, or texts by their paths.

const SKIP = /^(?:\..*|node_modules|bower_components|build(?:[-_].*)?|cmake-build.*|dist|out|vendor|third[-_]?party|_deps|coverage|__pycache__|venv)$/i;
const TEST = /(?:^|\/)(?:tests?|__tests__|__mocks__|specs?|fixtures|e2e)\/|(?:^|\/)test[-_][^/]*$|[-_.](?:test|tests|spec)\.\w+$/i;
export const isTest = (path) => TEST.test(path);
/** Whether a file is in a folder that is passed over: what is built, brought in from elsewhere, or hidden. */
export const isSkipped = (path) => path.split('/').slice(0, -1).some((s) => SKIP.test(s));
/** More than any source written by hand has; what is larger was made by a program. */
export const LARGEST = 1.5e6;
const MOST = 60000;

/** A path without `.`, `..` and doubled slashes; null when it leaves the root. */
export function normal(path) {
    const out = [];
    for (const s of String(path).replace(/\\/g, '/').split('/')) {
        if (!s || s === '.') continue;
        if (s === '..') { if (!out.length) return null; out.pop(); } else out.push(s);
    }
    return out.join('/');
}
export const folderOf = (path) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
export const join = (dir, path) => normal(dir ? `${dir}/${path}` : path);

export class Sources {
    constructor(name = '') { this.name = name; this.files = new Map(); this.kept = new Map(); this.notes = []; }

    /**
     * From a folder's path, `{ path: text }`, a list of `{ path, text }`, or one text,
     * which is then the file `as`. `ignore` is a name, a pattern or a list of them.
     */
    static of(from, { ignore = [], as = 'code.js' } = {}) {
        if (from instanceof Sources) return from;
        const s = new Sources(), not = [ignore].flat(), skip = (path) => not.some((r) => (r instanceof RegExp ? r.test(path) : path === r || path.startsWith(r + '/') || path.split('/').includes(r)));
        if (typeof from === 'string') {
            if (/[\n;{(]/.test(from)) s.files.set(as, from);
            else s._folder(from.replace(/\\/g, '/').replace(/(.)\/+$/, '$1'), skip);
        } else for (const [path, text] of Array.isArray(from) ? from.map((f) => (Array.isArray(f) ? f : [f.path, f.text])) : Object.entries(from)) { const p = normal(path); if (!skip(p)) s.files.set(p, String(text)); }
        if (!s.files.size) throw new Error('diagram: there are no files to make a diagram from');
        return s;
    }

    /** From a folder's path, whatever letters are in it: of() takes one with a bracket for a text. */
    static folder(root) {
        const s = new Sources();
        s._folder(root.replace(/\\/g, '/').replace(/(.)\/+$/, '$1'), () => false);
        if (!s.files.size) throw new Error('diagram: there are no files to make a diagram from');
        return s;
    }

    _folder(root, skip) {
        const fs = require('fs');
        if (!fs.existsSync(root)) throw new Error(`diagram: there is no folder "${root}"`);
        if (!fs.statSync(root).isDirectory()) { const name = root.split('/').pop(); this.name = name; this.files.set(name, null); this.root = folderOf(root) || '.'; return; }
        this.root = root; this.name = root.split('/').filter((p) => p && p !== '.' && p !== '..').pop() || '';
        const waiting = [''];
        while (waiting.length) {
            const dir = waiting.pop();
            let list;
            try { list = fs.readdirSync(dir ? `${root}/${dir}` : root, { withFileTypes: true }); } catch { this.notes.push(`The folder "${dir}" could not be read.`); continue; }
            for (const e of list) {
                const path = dir ? `${dir}/${e.name}` : e.name;
                if (skip(path)) continue;
                if (e.isDirectory()) { if (!SKIP.test(e.name)) waiting.push(path); } else if (e.isFile()) this.files.set(path, null);
            }
            if (this.files.size > MOST) { this.notes.push(`Only the first ${this.files.size} files were looked at.`); break; }
        }
    }

    has(path) { return this.files.has(path); }
    /** The paths a pattern matches, sorted. */
    list(pattern) { return [...this.files.keys()].filter((p) => pattern.test(p)).sort(); }
    text(path) {
        let t = this.files.get(path);
        if (t === null) {
            const fs = require('fs'), full = `${this.root}/${path}`;
            try { t = fs.statSync(full).size > LARGEST ? '' : fs.readFileSync(full, 'utf8'); } catch { t = ''; this.notes.push(`"${path}" could not be read.`); }
            if (t.charCodeAt(0) === 0xfeff) t = t.slice(1);
            this.files.set(path, t);
        }
        return t || '';
    }
    /** What `make` gives for a file, made once. */
    keep(kind, path, make) {
        const key = `${kind}\n${path}`;
        if (!this.kept.has(key)) this.kept.set(key, make());
        return this.kept.get(key);
    }
}
