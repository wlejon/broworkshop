// lib/diagram/from-code/sources.js — the files a diagram is made from: a folder on
// disk, read as they are asked for, or texts by their paths.
//
// Of a folder what is built, generated or brought in from elsewhere is left out, by the names of
// its folders and by what git ignores; `leftOut()` says what that was.

const SKIP = /^(?:\..*|node_modules|bower_components|build(?:[-_].*)?|cmake-build.*|dist|out|vendor(?:ed)?|third[-_]?party|3rd[-_]?party|externals?|_deps|vcpkg_installed|site-packages|Pods|DerivedData|coverage|generated|__generated__|_site|doxygen|datasets|__pycache__|venv)$/i;
const TEST = /(?:^|\/)(?:tests?|__tests__|__mocks__|specs?|fixtures|e2e)\/|(?:^|\/)test[-_][^/]*$|[-_.](?:test|tests|spec)\.\w+$/i;
export const isTest = (path) => TEST.test(path);
/** Whether a file is in a folder that is passed over: what is built, brought in from elsewhere, or hidden. */
export const isSkipped = (path) => path.split('/').slice(0, -1).some((s) => SKIP.test(s));
/** What a program made of other sources. It is here for those that import it, and not looked into. */
export const isMade = (path) => /\.(?:min|bundle)\.[mc]?js$/.test(path);
/** More than any source written by hand has; what is larger was made by a program, or is data. */
export const LARGEST = 1e6;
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

/** The rules of a .gitignore that is in the folder `base` ('' or 'a/b/'). */
export function rulesOf(text, base = '') {
    const out = [], said = { '**/': '(?:.*/)?', '/**': '/.*', '**': '.*', '*': '[^/]*', '?': '[^/]' };
    for (const row of text.split(/\r?\n/)) {
        let r = row.trimEnd();
        if (!r || r[0] === '#') continue;
        const not = r[0] === '!';
        if (not || r[0] === '\\') r = r.slice(1);
        const dir = r.endsWith('/');
        if (dir) r = r.slice(0, -1);
        const rooted = r.includes('/'), rule = { base, not, dir, name: '', ends: '', re: null };
        if (!rooted && !/[*?[\\]/.test(r)) rule.name = r;
        else if (!rooted && /^\*[^*?[\\]+$/.test(r)) rule.ends = r.slice(1);
        else {
            const body = r.replace(/^\//, '').replace(/\*\*\/|\/\*\*$|\*\*|\*|\?|\[!?[^\]]+\]|\\?[.+^${}()|[\]\\]/g, (m) => said[m] || (m[0] === '[' && m.length > 1 ? m.replace(/^\[!/, '[^') : `\\${m[m.length - 1]}`));
            try { rule.re = new RegExp(`^${rooted ? '' : '(?:.*/)?'}${body}$`); } catch { continue; }
        }
        out.push(rule);
    }
    return out;
}
/** Whether rules leave a file or folder out: the last one that fits says so. */
export function isIgnored(rules, path, name, folder) {
    let yes = false;
    for (const r of rules) {
        if (yes !== r.not || (r.dir && !folder)) continue;
        if (r.name ? r.name === name : r.ends ? name.endsWith(r.ends) : r.re.test(path.slice(r.base.length))) yes = !r.not;
    }
    return yes;
}

const NONE = [];

export class Sources {
    constructor(name = '') {
        this.name = name; this.files = new Map(); this.kept = new Map(); this.notes = [];
        /** What store.js knows of files whose facts nobody asked for yet, by path; it puts its own in this place. */
        this.packed = new Map();
        this.left = { folders: [], ignored: 0, made: 0, large: 0 };
    }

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
        s._folder(root.replace(/\\/g, '/').replace(/(.)\/+$/, '$1'), null);
        if (!s.files.size) throw new Error('diagram: there are no files to make a diagram from');
        return s;
    }

    _folder(root, skip) {
        const fs = require('fs');
        if (!fs.existsSync(root)) throw new Error(`diagram: there is no folder "${root}"`);
        if (!fs.statSync(root).isDirectory()) { const name = root.split('/').pop(); this.name = name; this.files.set(name, null); this.root = folderOf(root) || '.'; return; }
        this.root = root; this.name = root.split('/').filter((p) => p && p !== '.' && p !== '..').pop() || '';
        this._walk(fs, skip, true);
        // A folder that git ignores all of, as a cache is, was meant all the same.
        if (!this.files.size) { this.left = { folders: [], ignored: 0, made: 0, large: 0 }; this._walk(fs, skip, false); }
    }
    _walk(fs, skip, git) {
        const { root, left } = this, waiting = [['', NONE]];
        while (waiting.length) {
            const [dir, above] = waiting.pop(), at = dir ? `${dir}/` : '';
            let list, rules = above;
            try { list = fs.readdirSync(dir ? `${root}/${dir}` : root, { withFileTypes: true }); } catch { this.notes.push(`The folder "${dir}" could not be read.`); continue; }
            if (git && list.some((e) => e.name === '.gitignore')) try { rules = above.concat(rulesOf(fs.readFileSync(`${root}/${at}.gitignore`, 'utf8'), at)); } catch { /* then it says nothing */ }
            const crate = list.some((e) => e.name === 'Cargo.toml');
            for (const e of list) {
                const { name } = e, path = at + name, folder = e.isDirectory();
                if (skip && skip(path)) continue;
                if (folder) {
                    if (SKIP.test(name) || (crate && name === 'target') || isIgnored(rules, path, name, true)) { if (name[0] !== '.') left.folders.push(path); } else waiting.push([path, rules]);
                } else if (e.isFile()) {
                    if (isIgnored(rules, path, name, false)) { left.ignored++; continue; }
                    if (isMade(path)) left.made++;
                    this.files.set(path, null);
                }
            }
            if (this.files.size > MOST) { this.notes.push(`Only the first ${this.files.size} files were looked at.`); break; }
        }
    }
    /** What of the folder is not looked into, in words, or ''. */
    leftOut() {
        const { folders, ignored, made, large } = this.left, n = (k, one, more) => `${k.toLocaleString('en')} ${k === 1 ? one : more}`, some = folders.slice().sort((a, b) => a.split('/').length - b.split('/').length || (a < b ? -1 : 1));
        const parts = [folders.length ? `${n(folders.length, 'folder', 'folders')} of what is built, generated or brought in (${some.slice(0, 6).join(', ')}${some.length > 6 ? ', ...' : ''})` : '', ignored ? `${n(ignored, 'file', 'files')} that git ignores` : '', made ? n(made, 'minified file', 'minified files') : '', large ? `${n(large, 'file', 'files')} over 1 MB` : ''].filter(Boolean);
        return parts.length ? `Left out: ${parts.join('; ')}.` : '';
    }

    has(path) { return this.files.has(path); }
    /** All paths, sorted. */
    get paths() { if (!this._paths || this._paths.length !== this.files.size) this._paths = [...this.files.keys()].sort(); return this._paths; }
    /** The paths a pattern matches, sorted. */
    list(pattern) { return this.paths.filter((p) => pattern.test(p)); }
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
