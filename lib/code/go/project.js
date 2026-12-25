// project.js — the Go files of a folder: which folder an import path is, what a package has, and what an
// expression is as far as the text says: a package, a type, something of a type, a function.

import { folderOf, normal } from '../js/project.js';
import { filesWith, plannedBy, shared } from '../reader/base.js';
import { BUILTINS, readGo } from './read.js';

export const GO = /\.go$/i, isGo = (file) => GO.test(file);
export const plannedGo = plannedBy(readGo);

/** The packages that come with Go, by the names they have in a file. */
export const STANDARD = new Map(('archive/tar archive/zip bufio bytes cmp compress/bzip2 compress/flate compress/gzip compress/zlib container/heap container/list container/ring context crypto crypto/aes crypto/cipher crypto/ecdsa crypto/ed25519 crypto/elliptic crypto/hmac crypto/md5 crypto/rsa crypto/sha1 crypto/sha256 crypto/sha512 crypto/subtle crypto/tls '
    + 'crypto/x509 database/sql database/sql/driver debug/elf embed encoding encoding/ascii85 encoding/base32 encoding/base64 encoding/binary encoding/csv encoding/gob encoding/hex encoding/json encoding/pem encoding/xml errors expvar flag fmt go/ast go/build go/format go/parser go/printer go/token go/types hash hash/adler32 hash/crc32 hash/crc64 hash/fnv '
    + 'hash/maphash html html/template image image/color image/draw image/gif image/jpeg image/png index/suffixarray io io/fs io/ioutil iter log log/slog maps math math/big math/bits math/cmplx math/rand mime mime/multipart net net/http net/http/cookiejar net/http/httptest net/http/httputil net/http/pprof net/mail net/netip net/rpc net/smtp net/textproto net/url os '
    + 'os/exec os/signal os/user path path/filepath plugin reflect regexp regexp/syntax runtime runtime/debug runtime/metrics runtime/pprof runtime/trace slices sort strconv strings sync sync/atomic syscall testing testing/fstest testing/iotest testing/quick text/scanner text/tabwriter text/template time unicode unicode/utf16 unicode/utf8 unique unsafe').split(' ').map((p) => [p, p.split('/').pop()]));

const modules = new WeakMap();
/** The module a file is in: { path, folder }, from the go.mod above it; null without one. */
export async function moduleOf(project, file) {
    let known = modules.get(project);
    if (!known) modules.set(project, known = new Map());
    const root = project.root || '';
    for (let dir = folderOf(normal(file)); ; dir = folderOf(dir)) {
        const k = project.key(dir);
        if (!known.has(k)) { const text = await Promise.resolve(project.read(`${dir}/go.mod`)).catch(() => null), m = typeof text === 'string' && /^\s*module\s+"?([^\s"]+)/m.exec(text); known.set(k, m ? { path: m[1], folder: dir } : null); }
        if (known.get(k)) return known.get(k);
        if (!dir.includes('/') || project.key(dir) === project.key(root)) return null;
    }
}

/** The files of a folder. */
export const filesIn = (project, folder) => filesWith(project, GO).inside.get(project.key(folder)) || [];
/** The folder that an import path means, '' when it is not here. */
export async function packageFolder(project, file, path) {
    if (STANDARD.has(path)) return '';
    const mod = await moduleOf(project, file);
    if (mod && (path === mod.path || path.startsWith(`${mod.path}/`))) { const dir = `${mod.folder}${path.slice(mod.path.length)}`; return filesIn(project, dir).length ? dir : ''; }
    if (mod && !path.split('/')[0].includes('.')) return '';
    // Another module of the same folder, or none is told: by the end of the path.
    const all = [...new Set(filesWith(project, GO).all.map((f) => folderOf(normal(f))))].filter((dir) => dir.endsWith(`/${path}`) || dir === path);
    if (mod) for (const f of filesWith(project, GO).all) { const other = await moduleOf(project, f); if (other && other !== mod && (path === other.path || path.startsWith(`${other.path}/`))) { const dir = `${other.folder}${path.slice(other.path.length)}`; if (filesIn(project, dir).length) return dir; } }
    return mod ? '' : all.sort((a, b) => shared(b, file) - shared(a, file))[0] || '';
}
/** The import path of a folder as a file would write it, '' when that is not known. */
export async function pathOfFolder(project, folder) { const mod = await moduleOf(project, `${folder}/x.go`); return mod && (folder === mod.folder || folder.startsWith(`${mod.folder}/`)) ? mod.path + folder.slice(mod.folder.length) : ''; }

/** What a package may be called, told by its path alone: 'gopkg.in/yaml.v3' is yaml, '.../v2' what stands before it. */
export function guessed(path) {
    const parts = path.split('/'), last = /^v\d+$/.test(parts[parts.length - 1]) && parts.length > 1 ? parts[parts.length - 2] : parts[parts.length - 1], plain = last.replace(/\.v\d+$/, '');
    return [...new Set([plain, plain.replace(/^go-/, ''), plain.replace(/[-.]go$/, ''), plain.replace(/-/g, ''), plain.replace(/-/g, '_'), plain.split('-').pop()])];
}

/**
 * What expressions are. Each answer is one of { pkg: folder }, '' for one that is not here, { type }, a type itself, { of: { d, a, b } }, something of the
 * type written there, { fn }, or { plain: true }, what has nothing of these files; null when the text does not say. A type and a function are { d, decl }.
 */
export class Meanings {
    constructor(project, files) { Object.assign(this, { project, files, deep: 0, packages: new Map() }); }

    folder(d) { return folderOf(normal(d.file)); }
    /** The files of a package, read: those of a folder with one name after `package`. */
    async filesOf(folder, name) {
        const k = this.project.key(folder);
        if (!this.packages.has(k)) { const list = []; for (const f of filesIn(this.project, folder)) { const x = await this.files.maybe(f); if (x) list.push(x); } this.packages.set(k, list); }
        const all = this.packages.get(k);
        return name === undefined ? all.filter((x) => !/_test$/.test(x.m.pkg)) : all.filter((x) => x.m.pkg === name);
    }
    /** The files that know each other's names with this one. */
    async beside(d) { const all = await this.filesOf(this.folder(d), d.m.pkg); return all.includes(d) ? all : [d, ...all]; }

    /** What a name is in the files of a package: { d, decl }. */
    among(list, name) { for (const x of list) { const hit = (x.m.top.names.get(name) || []).find((c) => c.kind !== 'import'); if (hit) return { d: x, decl: hit }; } return null; }

    /** What a name of an import is: the import, or null. */
    async importOf(d, name) {
        for (const im of d.m.imports) {
            if (im.as ? im.as === name : false) return im;
            if (im.as) continue;
            if (STANDARD.has(im.path)) { if (STANDARD.get(im.path) === name) return im; continue; }
            const dir = await packageFolder(this.project, d.file, im.path), [x] = dir ? await this.filesOf(dir) : [];
            if (x ? x.m.pkg === name : guessed(im.path).includes(name)) return im;
        }
        return null;
    }
    async named(d, decl, name) {
        if (decl && decl.kind !== 'import') return { d, decl };
        const im = decl ? decl.item : null, hit = im ? null : this.among(await this.beside(d), name);
        if (hit) return hit;
        const by = im || await this.importOf(d, name);
        if (by) return { pkg: await packageFolder(this.project, d.file, by.path) };
        for (const im of d.m.imports) if (im.as === '.') { const dir = await packageFolder(this.project, d.file, im.path), r = dir && this.among(await this.filesOf(dir), name); if (r) return r; }
        return BUILTINS.has(name) ? { plain: true } : null;
    }

    async of(d, i) {
        if (this.deep > 24 || i < 0) return null;
        this.deep++;
        try { return await this.ofToken(d, i); } finally { this.deep--; }
    }
    async ofToken(d, i) {
        const { m } = d, v = m.v(i);
        if (m.type(i) === 'string' || m.type(i) === 'number') return { plain: true };
        if (v === ')') {
            const open = m.close(i), c = open - 1;
            // x.(T)
            if (m.v(c) === '.') return { of: { d, a: open + 1, b: i } };
            if (!m.word(c) && !/^[)\]}]$/.test(m.v(c))) return i - open > 1 ? this.value(d, [open + 1, i]) : null;
            if (m.v(c) === 'func' || m.reserved.has(m.v(c))) return null;
            if (m.v(c) === 'new' && !m.lookup('new', m.of[c])) return { of: { d, a: open + 1, b: i } };
            if (m.v(c) === 'make') return { of: { d, a: open + 1, b: m.find(open + 1, i, [',']) } };
            const r = await this.of(d, c);
            if (r && r.fn) return this.result(r.fn, 0);
            return r && r.type ? { of: this.naming(r.type) } : r && r.of ? null : r && (r.plain || r.pkg === '') ? { plain: r.plain, pkg: r.pkg } : null;
        }
        if (v === '}') {
            const open = m.close(i), a = this.typeBefore(m, open);
            return a < open ? { of: { d, a, b: open } } : null;
        }
        if (v === ']') { const r = await this.of(d, m.close(i) - 1); return r && r.of ? this.element(r.of) : r && (r.fn || r.type) ? r : null; }
        if (!m.word(i)) return null;
        const q = m.meaning(m.t[i]);
        if (q.how === 'member') {
            const o = await this.of(d, q.object);
            if (!o) return null;
            if (o.pkg !== undefined) { if (!o.pkg) return { plain: true }; const hit = this.among(await this.filesOf(o.pkg), v); return hit ? this.what(hit) : null; }
            const hit = o.of ? await this.member(await this.base(o.of), v) : o.type ? await this.member(o.type, v) : null;
            return hit ? this.what(hit) : o.plain ? o : null;
        }
        if (q.how !== 'name' && q.how !== 'declares') return null;
        const r = await this.named(d, q.decl, v);
        return r && r.decl ? this.what(r) : r;
    }
    /** The type of a value that is written out, by its {: also of one that leaves it out in a list or a map. */
    async literal(d, open) {
        const { m } = d, a = this.typeBefore(m, open), r = m.round[open];
        if (a < open) return { of: { d, a, b: open } };
        if (r < 0 || m.v(r) !== '{' || m.blocks.has(r) || !/^[{,:&]$/.test(m.v(open - 1))) return null;
        const outer = await this.literal(d, r);
        return outer && this.element(outer.of);
    }
    // The first token of the type before the { of a value.
    typeBefore(m, open) {
        let a = open;
        if (m.v(a - 1) === ']' && m.name(m.close(a - 1) - 1)) a = m.close(a - 1);
        while (m.name(a - 1) || (m.v(a - 1) === '.' && m.name(a - 2)) || /^(?:map|chan)$/.test(m.v(a - 1))) { a--; if (m.v(a) !== '.' && m.v(a - 1) !== '.') break; }
        if (m.v(a - 1) === '}' && /^(?:struct|interface)$/.test(m.v(m.close(a - 1) - 1))) a = m.close(a - 1) - 1;
        while (a > 0 && (m.v(a - 1) === ']' || m.v(a - 1) === '*')) { if (m.v(a - 1) === '*') { a--; continue; } const p = m.close(a - 1); if (m.name(p - 1)) break; a = m.v(p - 1) === 'map' ? p - 1 : p; }
        return a;
    }

    naming({ d, decl }) { return { d, a: decl.token.i, b: decl.token.i + 1 }; }
    // What a function gives, the nth.
    result({ d, decl }, n) { const r = decl.results && decl.results[n]; return r ? { of: { d, a: r.type[0], b: r.type[1] } } : null; }

    async what({ d, decl }) {
        const { m } = d;
        if (decl.kind === 'type') return { type: { d, decl } };
        if (decl.kind === 'function' || decl.kind === 'method') return { fn: { d, decl } };
        if (decl.type) return decl.many ? { of: { d, a: decl.type[0], b: decl.type[1], many: true } } : { of: { d, a: decl.type[0], b: decl.type[1] } };
        if (decl.each) { const r = decl.nth === 1 && await this.value(d, decl.each); return r && r.of ? this.element(r.of) : null; }
        if (!decl.value) return null;
        if (decl.nth) { const [, b] = decl.value; if (m.v(b - 1) !== ')') return null; const c = m.close(b - 1) - 1, r = m.v(c) === '.' ? null : await this.of(d, m.v(c) === ']' ? m.close(c) - 1 : c); return r && r.fn ? this.result(r.fn, decl.nth) : r && r.plain ? r : null; }
        return this.value(d, decl.value);
    }
    // The value of a stretch of tokens: a name or a value written out, with what comes after it.
    async value(d, [a, b]) {
        const { m } = d;
        let k = a;
        while (m.v(k) === '&' || m.v(k) === '*') k++;
        if (m.v(k) === '<-') { const r = await this.value(d, [k + 1, b]); return r && r.of ? this.element(r.of) : null; }
        if (m.type(k) === 'string' || m.type(k) === 'number') return { plain: true };
        // A type before a brace.
        const brace = m.find(k, b, ['{']);
        if (brace < b && m.close(brace) === b - 1 && m.v(k) !== 'func') return this.of(d, b - 1);
        if (m.v(k) === '(') k = m.close(k) + 1; else if (m.name(k)) k++; else return m.v(k) === '[' ? { of: { d, a: k, b: m.find(k, b, ['(']) } } : null;
        while (k < b) if (m.v(k) === '.' && m.word(k + 1)) k += 2; else if (m.v(k) === '.' && m.v(k + 1) === '(') k++; else if (/^[([{]$/.test(m.v(k))) { if (m.v(k) === '[' && m.find(k + 1, m.close(k), [':']) < m.close(k) && m.close(k) === b - 1) return this.value(d, [a, k]); k = m.close(k) + 1; } else return null;
        return this.of(d, b - 1);
    }

    /** What is in a slice, an array, a map or a channel of a type. */
    async element(t, seen = 0) {
        const { d, a, b } = t, { m } = d;
        if (t.many) return { of: { d, a, b } };
        let k = a;
        while (m.v(k) === '*' || m.v(k) === '<-') k++;
        if (m.v(k) === '[') return { of: { d, a: m.close(k) + 1, b } };
        if (m.v(k) === 'map') return { of: { d, a: m.close(k + 1) + 1, b } };
        if (m.v(k) === 'chan') return { of: { d, a: m.v(k + 1) === '<-' ? k + 2 : k + 1, b } };
        const base = seen < 4 ? await this.base(t) : null;
        return base && base.decl && base.decl.type ? this.element({ d: base.d, a: base.decl.type[0], b: base.decl.type[1] }, seen + 1) : null;
    }
    /** The type that a type written somewhere names: { d, decl }, { plain: true } for one that is not of these files, or null. */
    async base({ d, a, b, many }) {
        const { m } = d;
        let k = a;
        if (many) return { plain: true };
        while (m.v(k) === '*' || m.v(k) === '(') k++;
        if (!m.name(k)) return /^(?:struct|interface)$/.test(m.v(k)) ? null : { plain: true };
        const e = m.v(k + 1) === '.' && k + 2 < b ? k + 2 : k, own = m.byToken.get(e);
        const r = own && own.kind === 'type' ? { type: { d, decl: own } } : await this.of(d, e);
        if (!r) return null;
        if (!r.type) return r.plain || r.pkg === '' ? { plain: true } : null;
        // A type of a [T any] may be anything.
        if (r.type.decl.param || !r.type.decl.type) return null;
        if (r.type.decl.alias && r.type.decl.type) return this.base({ d: r.type.d, a: r.type.decl.type[0], b: r.type.decl.type[1] });
        return r.type;
    }

    /** What a type, or one that is embedded in it, has under a name: { d, decl, owner }, `owner` the type it is of. */
    async member(type, name, seen = new Set()) {
        if (!type || !type.decl || seen.has(type.decl)) return null;
        seen.add(type.decl);
        const { d, decl } = type;
        if (decl.own) { const [hit] = decl.own.names.get(name) || []; if (hit) return { d, decl: hit, owner: type }; }
        if (decl.scope === d.m.top) for (const x of await this.beside(d)) { const hit = x.m.decls.find((c) => c.kind === 'method' && c.owner === decl.name && c.name === name); if (hit) return { d: x, decl: hit, owner: type }; }
        for (const [a, b] of decl.own ? decl.own.embeds : []) { const hit = await this.member(await this.base({ d, a, b }), name, seen); if (hit) return hit; }
        // `type A B` has the fields of B.
        if (!decl.own && decl.type && !decl.alias) { const under = await this.base({ d, a: decl.type[0], b: decl.type[1] }), hit = under && under.decl && d.m.name(decl.type[0]) ? await this.member(under, name, seen) : null; if (hit && hit.decl.kind === 'field') return hit; }
        return null;
    }
}
