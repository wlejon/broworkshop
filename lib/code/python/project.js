// project.js — the Python files of a folder: which file a module is, what a name in one file is in another, and
// what an expression is as far as the text says: a module, a class, something of a class, a function.

import { nameOfFile } from '../js/refactor.js';
import { folderOf, normal } from '../js/project.js';
import { filesWith, nearest, plannedBy } from '../reader/base.js';
import { readPython } from './read.js';

export const PYTHON = /\.pyi?$/i, isPython = (file) => PYTHON.test(file);
export const plannedPython = plannedBy(readPython);

/** The modules that come with Python. */
export const STANDARD = new Set(('__future__ abc argparse array ast asyncio atexit base64 bdb binascii bisect builtins bz2 calendar cmath cmd code codecs codeop collections colorsys compileall concurrent configparser contextlib contextvars copy copyreg cProfile csv ctypes curses dataclasses datetime dbm decimal difflib dis doctest email encodings ensurepip enum errno '
    + 'faulthandler fcntl filecmp fileinput fnmatch fractions ftplib functools gc getopt getpass gettext glob graphlib grp gzip hashlib heapq hmac html http imaplib importlib inspect io ipaddress itertools json keyword linecache locale logging lzma mailbox marshal math mimetypes mmap modulefinder msvcrt multiprocessing netrc numbers operator optparse os '
    + 'pathlib pdb pickle pickletools pkgutil platform plistlib poplib posix posixpath pprint profile pstats pty pwd py_compile pyclbr pydoc queue quopri random re readline reprlib resource rlcompleter runpy sched secrets select selectors shelve shlex shutil signal site smtplib socket socketserver sqlite3 ssl stat statistics string stringprep struct '
    + 'subprocess symtable sys sysconfig syslog tabnanny tarfile tempfile termios test textwrap threading time timeit tkinter token tokenize tomllib trace traceback tracemalloc tty turtle types typing unicodedata unittest urllib uuid venv warnings wave weakref webbrowser winreg winsound wsgiref xml xmlrpc zipapp zipfile zipimport zlib zoneinfo').split(' '));

/** The file of a module as another file names it, '..a.b' or 'a.b'; '' when it is not here. */
export function moduleFile(project, file, module) {
    const dots = /^\.*/.exec(module)[0].length, rest = module.slice(dots).split('.').filter(Boolean).join('/'), { all, named } = filesWith(project, PYTHON);
    if (dots) {
        let dir = folderOf(normal(file));
        for (let k = 1; k < dots; k++) dir = folderOf(dir);
        const base = rest ? `${dir}/${rest}` : dir, wanted = (rest ? [`${base}.py`, `${base}/__init__.py`, `${base}.pyi`] : [`${base}/__init__.py`]).map((p) => project.key(normal(p)));
        const list = rest ? [...(named.get(`${rest.split('/').pop()}.py`) || []), ...(named.get(`${rest.split('/').pop()}.pyi`) || []), ...(named.get('__init__.py') || [])] : all;
        for (const w of wanted) { const hit = list.find((f) => project.key(normal(f)) === w); if (hit) return hit; }
        return '';
    }
    if (!rest || STANDARD.has(rest.split('/')[0])) return '';
    const last = rest.split('/').pop(), fits = (f, end) => normal(f) === end || normal(f).endsWith(`/${end}`);
    return nearest([...(named.get(`${last}.py`) || []).filter((f) => fits(f, `${rest}.py`)), ...(named.get('__init__.py') || []).filter((f) => fits(f, `${rest}/__init__.py`))], file) || nearest((named.get(`${last}.pyi`) || []).filter((f) => fits(f, `${rest}.pyi`)), file);
}

const isPackage = (file) => /^__init__\.pyi?$/.test(nameOfFile(file));

/** What a file is called as a module, from the outermost folder that is a package: 'app.core.log'. */
export function moduleName(project, file) {
    const { named } = filesWith(project, PYTHON), inits = new Set((named.get('__init__.py') || []).map((f) => project.key(folderOf(normal(f))))), path = normal(file);
    const own = isPackage(file) ? [] : [nameOfFile(file).replace(/\.\w+$/, '')];
    let dir = folderOf(path);
    if (inits.has(project.key(dir))) { while (inits.has(project.key(dir)) && dir) { own.unshift(dir.split('/').pop()); dir = folderOf(dir); } return own.join('.'); }
    // Without packages: from the folder that is open, or from src in it.
    const root = project.root && path.startsWith(`${project.root}/`) ? path.slice(project.root.length + 1) : path.split('/').pop();
    return root.replace(/^src\//, '').replace(/\.\w+$/, '').replace(/\/__init__$/, '').split('/').join('.');
}

/** How a file would name another in `from ... import`: with dots where it does so itself with its package. */
export function moduleFor(project, d, target) {
    const to = moduleName(project, target), from = moduleName(project, d.file).split('.'), parts = to.split('.');
    if (!isPackage(d.file)) from.pop();
    // Beside it, and neither in a package: its name alone.
    if (folderOf(normal(d.file)) === folderOf(normal(target)) && !from.length) return parts[parts.length - 1];
    if (!d.m.imports.some((im) => im.module[0] === '.') || from[0] !== parts[0] || !from.length) return to;
    let same = 0;
    while (same < from.length && same < parts.length - (isPackage(target) ? 0 : 1) && from[same] === parts[same]) same++;
    return '.'.repeat(from.length - same + 1) + parts.slice(same).join('.');
}

// Bases that say nothing of what a class has.
const PLAIN = /^(?:object|ABC|Protocol|Generic|NamedTuple|TypedDict|Enum|IntEnum|StrEnum|Flag|IntFlag|Exception|\w+(?:Error|Exception|Warning))$/;

/**
 * What expressions are. Each answer is one of { cls }, the class itself, { of }, something of a class, { fn }, { module: file } or
 * { outside: true }, what is known not to be of these files; null when the text does not say. A class and a function are { d, decl }.
 */
export class Meanings {
    constructor(project, files) { Object.assign(this, { project, files, deep: 0 }); }

    /** What a name at the top of a file is, followed through its imports: { d, decl }, { module } or { outside }; null when it is not there. */
    async top(d, name, seen = new Set()) {
        const mark = `${this.project.key(d.file)}\n${name}`;
        if (seen.has(mark)) return null;
        seen.add(mark);
        const [decl] = d.m.top.names.get(name) || [];
        if (decl) return decl.kind === 'import' ? this.imported(d, decl, seen) : { d, decl };
        for (const im of d.m.imports) if (im.star && im.scope === d.m.top) { const x = await this.files.maybe(moduleFile(this.project, d.file, im.module)), hit = x && await this.top(x, name, seen); if (hit) return hit; }
        return null;
    }
    async imported(d, decl, seen = new Set()) {
        const { item } = decl, { im } = item;
        if (im.whole) { const path = item.as > 0 ? item.name : item.name.split('.')[0], file = moduleFile(this.project, d.file, path); return file ? { module: file } : { outside: true, path: item.as > 0 ? '' : path, from: d.file, more: item.name }; }
        return this.from(d, im.module, item.name, seen);
    }
    /** What `from module import name` gives. */
    async from(d, module, name, seen = new Set()) {
        const file = moduleFile(this.project, d.file, module), x = await this.files.maybe(file), hit = x && await this.top(x, name, seen);
        if (hit) return hit;
        const sub = moduleFile(this.project, d.file, `${module}${/[^.]$/.test(module) ? '.' : ''}${name}`);
        return sub ? { module: sub } : x ? null : { outside: true };
    }

    /** What an expression is whose last token this is. */
    async of(d, i) {
        if (this.deep > 24 || i < 0) return null;
        this.deep++;
        try { return await this.ofToken(d, i); } finally { this.deep--; }
    }
    async ofToken(d, i) {
        const { m } = d, v = m.v(i);
        if (m.type(i) === 'string' || m.type(i) === 'number') return { outside: true };
        if (v === ')') {
            const open = m.close(i), callee = open - 1;
            if (!m.word(callee) && !/^[)\]]$/.test(m.v(callee))) return m.find(open + 1, i, [',']) === i && i - open > 1 ? this.value(d, [open + 1, i]) : { outside: true };
            if (m.v(callee) === 'super') { const cls = this.around(d, i); return cls && { of: { d, decl: cls.decl }, above: true }; }
            if (m.reserved.has(m.v(callee))) return null;
            const r = await this.of(d, callee);
            if (r && r.cls) return { of: r.cls };
            if (r && r.fn) return r.fn.decl.returns ? this.typed(r.fn.d, r.fn.decl.returns, r.fn.self) : null;
            return r && r.outside ? { outside: true } : null;
        }
        if (v === ']' || v === '}') { const open = m.close(i); return m.name(open - 1) || /^[)\]}]$/.test(m.v(open - 1)) ? null : { outside: true }; }
        if (!m.word(i)) return null;
        const q = m.meaning(m.t[i]);
        if (q.how === 'member') {
            const o = await this.of(d, q.object);
            if (!o) return null;
            if (o.module) { const x = await this.files.maybe(o.module), hit = x && await this.top(x, v); if (hit) return this.what(hit); const sub = x && await this.from(x, '.', v); return sub ? this.what(sub) : null; }
            if (o.outside) return this.path(o, v);
            const c = o.of || o.cls, member = c && await this.member(c, v);
            return member ? this.what({ ...member, self: c }) : null;
        }
        const decl = q.decl || (q.how === 'name' ? null : undefined);
        if (decl) return decl.scope === m.top ? this.what(await this.top(d, v) || { d, decl }) : decl.kind === 'import' ? this.what(await this.imported(d, decl)) : this.what({ d, decl });
        if (decl === null) { const hit = await this.top(d, v); return hit ? this.what(hit) : { outside: true }; }
        return null;
    }
    // `import a.b` and then a.b, where a is no package of its own.
    path(o, name) {
        if (!o.path) return { outside: true };
        const path = `${o.path}.${name}`, file = moduleFile(this.project, o.from, path);
        return file ? { module: file } : o.more.startsWith(`${path}.`) ? { outside: true, path, from: o.from, more: o.more } : { outside: true };
    }

    /** The class scope that a token is in, or null. */
    around(d, i) { for (let s = d.m.of[i]; s; s = s.parent) if (s.kind === 'class') return s; return null; }

    // What something that is declared is.
    async what(hit) {
        if (!hit || !hit.decl) return hit;
        const { d, decl } = hit, { m } = d;
        if (decl.kind === 'class') return { cls: { d, decl } };
        if (decl.kind === 'function' || decl.kind === 'method') {
            if (decl.marks.some((x) => /(?:^|\.)(?:property|cached_property)$/.test(x))) return decl.returns ? this.typed(d, decl.returns, hit.self) : null;
            return { fn: { d, decl, self: hit.self } };
        }
        if (decl.kind === 'import') return this.what(await this.imported(d, decl));
        if (decl.kind === 'param') { const self = decl.first && m.selfAt(decl.name, decl.scope); if (self) return self.type ? { cls: { d, decl: self.cls.decl } } : { of: { d, decl: self.cls.decl } }; return decl.type ? this.typed(d, decl.type) : null; }
        // Every place that gives it a value has to agree.
        const all = decl.kind === 'field' ? decl.scope.fields.get(decl.name) || [decl] : decl.scope.names.get(decl.name) || [decl];
        let same = null;
        const typed = all.find((x) => x.type);
        if (typed) return this.typed(d, typed.type);
        for (const x of all) {
            if (m.v(x.value ? x.value[0] : -1) === 'None' && x.value[1] - x.value[0] === 1) continue;
            const r = x.entered ? await this.value(d, x.entered) : x.value && x.only !== false && !x.each ? await this.value(d, x.value) : null;
            if (!r) return null;
            if (same && !(r.outside && same.outside) && !((r.of && same.of && r.of.decl === same.of.decl) || (r.cls && same.cls && r.cls.decl === same.cls.decl))) return null;
            same = r;
        }
        return same;
    }
    // The value of a stretch of tokens: a name with what comes after it, or one thing written out.
    async value(d, [a, b]) {
        const { m } = d;
        let k = a;
        if (m.v(k) === 'await') k++;
        if (m.type(k) === 'string' || m.type(k) === 'number' || /^(?:True|False|None)$/.test(m.v(k))) return { outside: true };
        const first = k;
        k = m.opens(k) ? m.close(k) + 1 : m.word(k) && !m.reserved.has(m.v(k)) ? k + 1 : -1;
        while (k > 0 && k < b) if (m.v(k) === '.' && m.word(k + 1)) k += 2; else if (m.v(k) === '(' || m.v(k) === '[') k = m.close(k) + 1; else break;
        return k === b && k > first ? this.of(d, b - 1) : null;
    }

    /** What something of a type is: 'Foo', Foo | None, Optional[a.Foo]. */
    async typed(d, [a, b], self = null) {
        const { m } = d;
        if (b - a === 1 && m.type(a) === 'string') {
            const path = m.v(a).replace(/^\w*["']+|["']+$/g, '').split('|').map((s) => s.trim()).filter((s) => s !== 'None').join('|').replace(/^(?:typing\.)?Optional\[(.*)\]$/, '$1');
            if (!/^[A-Za-z_][\w.]*$/.test(path)) return null;
            const [first, ...rest] = path.split('.');
            let r = await this.top(d, first);
            for (const p of rest) r = r && r.module ? await this.files.maybe(r.module).then((x) => x && this.top(x, p)) : null;
            r = r && await this.what(r);
            return r && r.cls ? { of: r.cls } : r && r.outside ? r : null;
        }
        const parts = m.parts(a, b, ['|']).filter(([x, y]) => !(y - x === 1 && m.v(x) === 'None'));
        if (parts.length !== 1) return null;
        let [[x, y]] = parts;
        if (m.v(y - 1) === ']' && m.v(m.close(y - 1) - 1) === 'Optional') { y--; x = m.close(y) + 1; return this.typed(d, [x, y], self); }
        if (y - x === 1 && m.v(x) === 'Self') return self ? { of: self } : null;
        if (m.v(y - 1) === ']') { const open = m.close(y - 1); y = open; }
        const r = await this.of(d, y - 1);
        return r && r.cls ? { of: r.cls } : r && r.outside ? { outside: true } : null;
    }

    /** The classes that one comes from, those that are here: [{ d, decl }], and `open` whether there are others that may have anything. */
    async bases(c) {
        const out = [];
        let open = false;
        for (const [, b] of c.decl.bases) { const r = await this.of(c.d, b - 1); if (r && r.cls) out.push(r.cls); else if (!PLAIN.test(c.d.m.v(b - 1))) open = true; }
        return { list: out, open };
    }
    /** What a class or one it comes from has under a name: { d, decl }. */
    async member(c, name, seen = new Set()) {
        if (seen.has(c.decl)) return null;
        seen.add(c.decl);
        const { own } = c.decl, [decl] = own.names.get(name) || own.fields.get(name) || [];
        if (decl) return { d: c.d, decl };
        for (const b of (await this.bases(c)).list) { const hit = await this.member(b, name, seen); if (hit) return hit; }
        return null;
    }
}
