// rename.js — another name for something in Python, in every file that means it. What is known only in a
// function is followed by its scope, a parameter also to the calls that say its name; what is at the top of a file
// through the imports of the others; and for what a class has each place is asked what it is of. Where only
// running it could tell, it is left as it is and said.

import { doubt, line, nameOfFile, refuse } from '../js/refactor.js';
import { left } from '../js/modules.js';
import { isLocal, leftIn } from '../reader/base.js';
import { isPython, Meanings, plannedPython } from './project.js';
import { RESERVED } from './read.js';

// What strings, lists, dicts, files and arrays have too: the name alone says little.
const COMMON = new Set('add all any append as_posix astype cancel capitalize clear close copy count data decode difference dtype encode endswith exists extend fileno filter find flush format fromkeys get group groups index insert intersection is_dir is_file isalnum isalpha isdigit isoformat issubset items iterdir join keys kwargs args lower lstrip match max mean min mkdir mro name names now open parent parse partition path pop popitem put read read_text readline readlines remove replace reshape reverse rfind rsplit rstrip run save search seek send set setdefault shape size sort split splitlines start stat stem stop strip strftime sub suffix sum tell timestamp title tolist transpose type union update upper value values wait write write_text writelines zfill'.split(' '));

/** Another name for what the word at an offset means, in every file of the project. A plan, as in js/refactor.js. */
export function renamePython(project, file, { at, to }) {
    return plannedPython(`Rename to ${to}`, project, async (plan, files) => {
        if (!/^[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*$/.test(to || '')) refuse(`${JSON.stringify(to || '')} is not a name`);
        if (RESERVED.has(to)) refuse(`${to} is a word of the language`);
        const d = await files.open(file), t = d.m.at(at);
        if (!t || RESERVED.has(t.value)) refuse('There is no name here');
        if (t.value === to) refuse(`It is ${to} already`);
        plan.title = `Rename ${t.value} to ${to}`;
        const work = new Renaming(plan, project, files, t.value, to), target = await work.target(d, t);
        if (target.how === 'local') await work.local(target.d, target.decl); else if (target.how === 'member') await work.member(target); else await work.top(target.d, target.decl);
        for (const x of files.all.values()) if (x.edits.length) leftIn(plan, x, t.value);
        left(plan, project);
    });
}

class Renaming {
    constructor(plan, project, files, old, to) { Object.assign(this, { plan, project, files, old, to, means: new Meanings(project, files) }); }

    async others(d) { const out = [d]; for (const f of this.project.having(this.old)) if (isPython(f)) { const x = await this.files.open(f); if (x !== d) out.push(x); } return out; }
    doubt(d, t, why) { if (this.plan.unsure.length < 300) this.plan.unsure.push(doubt(d, t.start, why)); }
    words(d, value = this.old) { return d.m.t.filter((t) => t.type === 'word' && t.value === value); }

    // What is to have another name: { how: 'local' | 'top' | 'member', d, decl }.
    async target(d, t) {
        const { old } = this, q = d.m.meaning(t), module = () => refuse(`${old} is a module: its name is that of its file`), outside = () => refuse(`${old} is not declared in a file that is here`);
        const of = (r) => { if (!r) return outside(); if (r.module) return module(); if (r.outside || !r.decl) return outside(); return this.placed(r); };
        if (q.how === 'module') return module();
        if (q.how === 'imported') return of(await this.means.from(d, q.item.im.module, old));
        if (q.how === 'keyword') {
            const r = await this.means.of(d, q.call), hit = r && await this.param(r, old);
            return hit ? { how: 'local', ...hit } : refuse(`Which function ${old} is given to is not known`);
        }
        if (q.how === 'member') {
            const o = await this.means.of(d, q.object);
            if (o && o.module) { const x = await this.files.maybe(o.module); return of(x && (await this.means.top(x, old) || await this.means.from(x, '.', old))); }
            const c = o && (o.of || o.cls), hit = c && await this.means.member(c, old);
            if (hit) return this.placed(hit);
            if (o && o.outside) return outside();
            const all = (await this.others(d)).flatMap((x) => x.m.decls.filter((c) => c.name === old && c.scope.kind === 'class').map((decl) => ({ d: x, decl }))), classes = [...new Set(all.map((x) => x.decl.scope))];
            if (!classes.length) return outside();
            return classes.length === 1 ? this.placed(all[0]) : refuse(`${old} may be of ${classes.slice(0, 6).map((s) => s.name).join(' or ')}: ask at the place where it is declared`);
        }
        const { decl } = q;
        if (!decl) { const hit = await this.means.top(d, old); return hit ? of(hit) : refuse(`Nothing here declares ${old}`); }
        if (decl.kind === 'import') {
            // Another name after `as`, and what comes from outside, is only of this file.
            const { item } = decl;
            if (item.as > 0 || item.im.whole) return item.as > 0 ? { how: 'top', d, decl, own: true } : module();
            const r = await this.means.imported(d, decl);
            return r && r.decl ? this.placed(r) : { how: 'top', d, decl, own: true };
        }
        return this.placed({ d, decl });
    }
    placed({ d, decl }) { return { how: decl.scope.kind === 'class' ? 'member' : isLocal(decl) ? 'local' : 'top', d, decl }; }

    // The parameter of a function, or of what makes something of a class: { d, decl }.
    async param(r, name) {
        let fn = r.fn;
        if (r.cls) { const hit = await this.means.member(r.cls, '__init__') || await this.means.member(r.cls, '__new__'); fn = hit && hit.decl.params ? hit : null; }
        const p = fn && fn.decl.params && fn.decl.params.find((x) => x.name === name && !x.star);
        return p ? { d: fn.d, decl: p.decl } : null;
    }

    taken(d, t, scope = d.m.of[t.i]) {
        const x = d.m.lookup(this.to, scope);
        if (x) refuse(`${this.to} means something else in ${nameOfFile(d.file)}, line ${line(d, t.start)}: it is declared at line ${line(d, x.token.start)}`);
    }

    // ── In a function ───────────────────────────────────────────────────────

    async local(d, decl) {
        const { m } = d, { scope } = decl, own = scope.names.get(this.old), inside = (s) => { for (; s; s = s.parent) if (s === scope) return true; return false; };
        const mine = this.words(d).filter((t) => { const q = m.meaning(t); return q.decl && own.includes(q.decl); });
        if (scope.names.has(this.to)) refuse(`${this.to} is there already, at line ${line(d, scope.names.get(this.to)[0].token.start)}`);
        for (const t of this.words(d, this.to)) { const q = m.meaning(t); if (q.how === 'name' && inside(m.of[t.i]) && !(q.decl && q.decl.scope !== scope && inside(q.decl.scope))) refuse(`${this.to} is used at line ${line(d, t.start)}, and would then mean this`); }
        for (const t of mine) { const x = m.lookup(this.to, m.of[t.i]); if (x && x.scope !== scope && inside(x.scope)) this.taken(d, t); }
        for (const t of mine) this.edit(d, t);
        if (decl.kind === 'param' && !decl.param.star && scope.decl) await this.given(d, decl, scope.decl);
    }
    edit(d, t) { d.add(t.start, t.end, this.to); }

    // Calls that say the name of a parameter.
    async given(d, decl, fn) {
        const called = /^__(?:init|new)__$/.test(fn.name) ? fn.scope.name : fn.name;
        for (const x of await this.others(d)) for (const t of this.words(x)) {
            const q = x.m.meaning(t);
            if (q.how !== 'keyword') continue;
            const r = await this.means.of(x, q.call), hit = r && await this.param(r, this.old);
            if (hit) { if (hit.decl === decl) this.edit(x, t); continue; }
            if (!r && x.m.v(q.call) === called) this.doubt(x, t, `whether this ${called} is the same is not known`);
        }
        if (fn.scope.kind === 'class' && fn.params.some((p) => p.star === '**')) this.doubt(d, decl.token, 'it may also be handed on by **');
    }

    // ── At the top of a file ────────────────────────────────────────────────

    async top(d, decl) {
        const { old, to } = this, home = decl.scope, list = decl.kind === 'import' && home !== d.m.top ? [d] : await this.others(d), same = (r) => !!r && !!r.decl && r.d === d && r.decl.scope === home && r.decl.name === old;
        const own = decl.kind === 'import';
        if (home.names.has(to)) refuse(`${to} is there already, in ${nameOfFile(d.file)}, line ${line(d, home.names.get(to)[0].token.start)}`);
        for (const t of this.words(d, to)) { const q = d.m.meaning(t); if (q.how === 'name' && !q.decl) refuse(`${to} is used in ${nameOfFile(d.file)}, line ${line(d, t.start)}, and would then mean this`); }
        const isIt = async (x, name) => (own ? x === d && (d.m.top.names.get(name) || []).includes(decl) : same(await this.means.top(x, name)));
        for (const x of list) {
            const { m } = x, away = [], bound = new Map();
            for (const t of this.words(x)) {
                const q = m.meaning(t);
                if (q.how === 'member') {
                    const o = own ? null : await this.means.of(x, q.object), y = o && o.module ? await this.files.maybe(o.module) : null;
                    if (y && await isIt(y, old)) this.edit(x, t);
                    continue;
                }
                if (q.how === 'imported') { if (!own && same(await this.means.from(x, q.item.im.module, old))) this.edit(x, t); continue; }
                if (q.how !== 'name' && q.how !== 'declares') continue;
                if (!q.decl) { if (x !== d && await isIt(x, old)) { this.taken(x, t); this.edit(x, t); } continue; }
                if (q.decl.scope.kind === 'class' || (isLocal(q.decl) && q.decl.kind !== 'import')) continue;
                if (x === d && q.decl.scope === home) { if (q.how === 'name') this.taken(x, t); if (q.how === 'declares' && q.decl.item && q.decl.item.as < 0) x.add(t.start, t.end, `${old} as ${to}`); else this.edit(x, t); continue; }
                if (q.decl.kind !== 'import' || own) continue;
                // A name that came by an import: the same everywhere in this scope.
                const first = q.decl.scope;
                if (!bound.has(first)) { const { item } = q.decl; bound.set(first, item.as < 0 && !item.im.whole && same(await this.means.from(x, item.im.module, item.name))); }
                if (bound.get(first)) away.push({ t, q });
            }
            // Where the new name is something else it comes in under the old one.
            const clash = away.some(({ t }) => m.lookup(to, m.of[t.i])) || (away.length > 0 && this.words(x, to).some((t) => { const q = m.meaning(t); return q.how === 'name' && !q.decl; }));
            for (const { t, q } of away) if (!clash) this.edit(x, t); else if (q.how === 'declares') x.add(t.start, t.end, `${to} as ${old}`);
            // `__all__` names what the file gives.
            if (!clash) for (const k of m.all) { const t = m.t[k], quote = /^\w*(["'])/.exec(t.value); if (quote && t.value.endsWith(`${quote[1]}`) && t.value.slice(quote[0].length, -1) === old && await isIt(x, old)) x.add(t.start + quote[0].length, t.end - 1, to); }
            // Types that are written as strings.
            for (const t of m.t) if (t.type === 'string' && m.noted(t.i)) for (const w of t.value.matchAll(new RegExp(`(?<![\\w.])${old}(?!\\w)`, 'g'))) if (!clash && await isIt(x, old)) x.add(t.start + w.index, t.start + w.index + old.length, to);
        }
    }

    // ── What a class has ────────────────────────────────────────────────────

    async member({ d, decl }) {
        const { old, to, means } = this, first = decl.scope.decl;
        if (/^__\w+__$/.test(old)) refuse(`${old} is a name that Python calls by itself`);
        // The class it is of, those above it that have it too, and all that come from these.
        const list = await this.others(d), family = new Set([first]), homes = new Map([[first, d]]);
        const asked = new Set(), up = async (c) => { if (asked.has(c.decl)) return; asked.add(c.decl); const { list: bases, open } = await means.bases(c); if (open) this.open = c; for (const b of bases) { homes.set(b.decl, b.d); if (await means.member(b, old)) family.add(b.decl); await up(b); } };
        await up({ d, decl: first });
        for (const f of new Set(this.project.having(first.name).concat([...family].flatMap((c) => this.project.having(c.name))))) if (isPython(f)) await this.files.maybe(f);
        for (let grown = true; grown;) {
            grown = false;
            for (const x of [...this.files.all.values()]) for (const c of x.m.decls) {
                if (c.kind !== 'class' || family.has(c)) continue;
                for (const b of (await means.bases({ d: x, decl: c })).list) if (family.has(b.decl)) {
                    family.add(c);
                    homes.set(c, x);
                    grown = true;
                    for (const f of this.project.having(c.name)) if (isPython(f)) await this.files.maybe(f);
                    await up({ d: x, decl: c });
                    break;
                }
            }
        }
        for (const c of family) { const there = c.own.names.get(to) || c.own.fields.get(to); if (there) refuse(`${c.name} has ${to} already, in ${nameOfFile(homes.get(c).file)}, line ${line(homes.get(c), there[0].token.start)}`); }
        if (this.open && this.open.d) this.doubt(this.open.d, this.open.decl.token, `a class that ${this.open.decl.name} comes from is not here: ${old} may be of that one`);
        const rivals = list.some((x) => x.m.decls.some((c) => c.name === old && c.scope.kind === 'class' && !family.has(c.scope.decl))), only = !rivals && !COMMON.has(old);
        for (const x of list) for (const t of this.words(x)) {
            const { m } = x, q = m.meaning(t);
            if (q.how === 'declares' || (q.how === 'name' && q.decl)) { if (q.decl.scope.kind === 'class' && family.has(q.decl.scope.decl)) this.edit(x, t); continue; }
            if (q.how === 'keyword') {
                // What a dataclass has is given to it by name.
                const r = await means.of(x, q.call), c = r && r.cls;
                if (c && family.has(c.decl) && !c.decl.own.names.has('__init__')) this.edit(x, t);
                continue;
            }
            if (q.how !== 'member') continue;
            const o = await means.of(x, q.object), c = o && (o.of || o.cls);
            if (c) {
                if (family.has(c.decl)) this.edit(x, t); else if (!await means.member(c, old) && (await means.bases(c)).open) this.doubt(x, t, `what ${c.decl.name} has from a class that is not here is not known`);
                continue;
            }
            if (o) continue;
            if (only) this.edit(x, t); else this.doubt(x, t, `what this ${old} is of is not said here`);
        }
    }
}
