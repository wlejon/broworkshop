// stale.js — who still uses what a change took away, called something else, put in another file or made ask for something
// else. `sure` is what the text shows to be wrong; the rest goes by names and is to be looked at.

import { readGo } from '../go/read.js';
import { folderOf, normal, projectOf } from '../js/project.js';
import { analyse } from '../js/scope.js';
import { moduleFile } from '../python/project.js';
import { BUILTINS, readPython } from '../python/read.js';
import { kindOf } from '../source.js';

const plain = (text) => text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
const cut = (row) => row.trim().slice(0, 200);
const FEW = 40;

/** Questions to the files as they are after the change. `names` is their index (names.js), or null; then nothing is known. */
export class After {
    constructor(names, root = '') { Object.assign(this, { names, project: names ? projectOf(names, { root }) : null, kept: new Map(), from: new Map() }); }

    /** { text, rows, m } of a file, `m` how its language reads it, or null. */
    async open(file) {
        const k = this.names.key(file);
        if (this.kept.has(k)) return this.kept.get(k);
        const text = await Promise.resolve(this.names.read(file)).catch(() => null), how = kindOf(file);
        let own = null;
        if (typeof text === 'string') {
            own = { file, how, text: plain(text), m: null };
            try { own.m = how === 'js' ? analyse(own.text) : how === 'python' ? readPython(own.text) : how === 'go' ? readGo(own.text) : null; } catch { /* its names alone */ }
        }
        this.kept.set(k, own);
        return own;
    }
    at(d, pos) { const line = d.text.slice(0, pos).split('\n').length; return { file: d.file, line, text: cut(d.text.split('\n')[line - 1]) }; }

    /** Where a file itself uses a name that nothing in it declares or imports. */
    async undeclared(file, name) {
        const d = await this.open(file);
        if (!d || !d.m) return [];
        if (d.how === 'js') return (d.m.globals.get(name) || []).map((r) => this.at(d, r.node.start));
        if (d.how === 'python' && !BUILTINS.has(name) && !d.m.imports.some((im) => im.star)) return d.m.t.filter((t) => t.type === 'word' && t.value === name).filter((t) => { const x = d.m.meaning(t); return x.how === 'name' && !x.decl; }).map((t) => this.at(d, t.start));
        return [];
    }

    /** Where other files import a name from a file, by { name, a, b... } of the import or through `import * as m`. */
    async importing(file, name) {
        const out = [], { project, names } = this, gone = !project.has(file), is = (f) => !!f && names.key(f) === names.key(file);
        // A file that is gone is what nothing else is, by its path.
        const whole = normal(file), bare = names.key(whole.replace(/\.\w+$/, '')), fits = (end) => bare === names.key(end) || bare.endsWith(names.key(`/${end}`));
        const leads = (f, source) => { const hit = project.resolve(f, source); if (hit || !gone) return is(hit); source = source.replace(/\.[mc]?js$/, ''); return /^\.\.?\//.test(source) ? names.key(normal(`${folderOf(f)}/${source}`)) === bare : source[0] === '/' && fits(source.slice(1)); };
        const module = (f, name) => { const hit = moduleFile(project, f, name); if (hit || !gone) return is(hit); const dots = /^\.*/.exec(name)[0].length, rest = name.slice(dots).split('.').filter(Boolean).join('/'); return !!rest && (dots ? names.key(normal(`${folderOf(f)}/${'../'.repeat(dots - 1)}${rest}`)) === bare : fits(rest)); };
        if (kindOf(file) === 'js') {
            // Asked for each name of a file: who imports it is looked for once.
            const k = names.key(file);
            if (!this.from.has(k)) this.from.set(k, [...names.files.values()].filter((e) => kindOf(e.file) === 'js' && e.sources.some((s) => leads(e.file, s))).map((e) => e.file));
            for (const f of this.from.get(k)) {
                const d = await this.open(f);
                if (!d || !d.m) continue;
                const { m } = d, nameOf = (n) => n.name ?? n.value;
                for (const im of m.imports) {
                    if (!leads(f, im.source.value)) continue;
                    for (const s of im.specifiers) {
                        if (s.type === 'ImportSpecifier' ? nameOf(s.imported) === name : s.type === 'ImportDefaultSpecifier' && name === 'default') out.push(this.at(d, s.start));
                        else if (s.type === 'ImportNamespaceSpecifier') for (const r of m.bindingOf(s.local).refs) { const { parent, field } = m.parents.get(r.node) || {}; if (parent && parent.type === 'MemberExpression' && field === 'object' && !parent.computed && parent.property.name === name) out.push(this.at(d, r.node.start)); }
                    }
                }
                for (const e of m.exports) if (e.spec && e.node.source && leads(f, e.node.source.value) &&nameOf(e.spec.local) === name) out.push(this.at(d, e.spec.start));
            }
        } else if (kindOf(file) === 'python') {
            for (const f of names.having(name)) {
                if (kindOf(f) !== 'python' || is(f)) continue;
                const d = await this.open(f);
                if (!d || !d.m) continue;
                for (const im of d.m.imports) {
                    if (!im.whole) { if (module(f, im.module)) for (const x of im.names) if (x.name === name) out.push(this.at(d, d.m.t[x.at].start)); }
                    // `import a.b` and `from a import b`, then b.name.
                    for (const x of im.names) {
                        if (!module(f, im.whole ? x.name : `${im.module}${/\.$/.test(im.module) ? '' : '.'}${x.name}`)) continue;
                        const said = im.whole && x.as < 0 ? x.name.split('.') : [x.decl.name], { t } = d.m;
                        for (let i = 2 * said.length; i < t.length; i++) if (t[i].type === 'word' && t[i].value === name && said.every((w, k) => t[i - 2 * (said.length - k)].value === w && t[i - 2 * (said.length - k) + 1].value === '.') && (t[i - 2 * said.length - 1] || {}).value !== '.') out.push(this.at(d, t[i].start));
                    }
                }
            }
        }
        return out;
    }

    /** Whether something of this name is still defined anywhere. */
    defined(name) { return this.names.definitions(name).length > 0; }

    /** Every use of a name in files of one language, by its name alone. */
    async named(name, how) {
        const { places } = await this.names.uses(name, { limit: 2000 });
        return places.filter((u) => u.kind !== 'definition' && kindOf(u.file) === how).map((u) => ({ file: u.file, line: u.line, text: cut(u.text), member: u.member, kind: u.kind }));
    }

    /**
     * Who still uses a declaration as it was: { places: [{ file, line, text }], sure }. `d` is the old one, `there` whether its file still
     * gives its name.
     */
    async left(d, there) {
        if (!this.names) return { places: [], sure: false };
        const { how, name, within, file } = d;
        if (!within && (how === 'js' || how === 'python')) {
            const places = there ? [] : [...await this.undeclared(file, name), ...await this.importing(file, name)];
            return { places: once(places), sure: true };
        }
        if (name === 'default' || this.defined(name)) return { places: [], sure: false };
        const all = await this.named(name, how === 'names' ? kindOf(file) : how);
        // A method's name may be that of something that is not of these files.
        return { places: once(within ? all.filter((u) => u.member || how === 'cpp') : all), sure: !within && (how === 'go' || how === 'cpp') && all.length > 0 };
    }

    /**
     * The calls of a function that asks for something else now: { count, wrong: [{ file, line, text }], sure }, `wrong` those that give fewer
     * or more than it takes, or by a name that it does not have. `sure` when nothing else has its name.
     */
    async calls(old, now) {
        if (!this.names || now.name === 'default') return { count: 0, wrong: [], sure: false };
        const name = /^(?:constructor|__init__)$/.test(now.name) ? now.within.split('.').pop() : now.name, { params } = now;
        const { places } = await this.names.calls(name, { limit: 2000 }), rest = params.some((p) => p.rest), least = params.reduce((n, p, i) => (p.value === undefined && !p.rest && !/^[*/]$/.test(p.text) && !/\?\s*:/.test(p.text) ? (now.how === 'python' ? n + 1 : i + 1) : n), 0), most = rest ? Infinity : params.filter((p) => !/^[*/]$/.test(p.text)).length, known = new Set(params.map((p) => p.name));
        const mine = places.filter((c) => kindOf(c.file) === kindOf(now.file)), open = params.some((p) => p.text.startsWith('**'));
        const wrong = mine.filter((c) => {
            if (c.args.some((a) => /^(?:\.\.\.|\*)|\.\.\.$/.test(a))) return false;
            // f(g()) in Go gives all that g returns.
            if (now.how === 'go' && c.args.length === 1 && /\)$/.test(c.args[0])) return false;
            if (c.args.length < least || c.args.length > most) return true;
            return now.how === 'python' && !open && c.args.some((a) => { const m = /^(\w+)\s*=(?!=)/.exec(a); return m && !known.has(m[1]); });
        });
        const same = this.names.definitions(name).filter((x) => kindOf(x.file) === kindOf(now.file));
        return { count: mine.length, wrong: once(wrong.map((c) => ({ file: c.file, line: c.line, text: cut(c.text) }))), sure: same.length <= 1 || (now.how === 'cpp' && !same.some((x) => x.within !== same[0].within)) };
    }

    /** The files of tests that have a name. */
    testing(name, isTest) { return this.names ? this.names.having(name).filter(isTest) : []; }
}

function once(places) {
    const had = new Set(), out = [];
    for (const { file, line, text } of places) { const k = `${file}\n${line}`; if (!had.has(k)) { had.add(k); out.push({ file, line, text }); } }
    out.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line));
    const more = Math.max(0, out.length - FEW);
    return Object.assign(out.slice(0, FEW), more ? { more } : {});
}
