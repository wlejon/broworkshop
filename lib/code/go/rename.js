// rename.js — another name for something in Go, in every file that means it: what a function has by its scope, what a
// package has in its files and in those that import it, and a field or a method by what each place is of. A method
// that makes a type fit an interface is renamed in both. What the text does not tell is left as it is and said.

import { doubt, line, nameOfFile, refuse } from '../js/refactor.js';
import { left } from '../js/modules.js';
import { isLocal, leftIn } from '../reader/base.js';
import { isGo, Meanings, packageFolder, plannedGo } from './project.js';
import { BUILTINS, RESERVED } from './read.js';

// Methods that types of Go's own packages have too, and those its interfaces ask for.
const COMMON = new Set('Add Body Bytes Close Context Copy Count Data Done Err Error Exec Get Header Host ID Index Is Key Kind Len Less Load Lock Method Name New Next Path Pop Print Printf Push Query Read Remove Reset Run Scan Seek Send Set Size Start Status Stop Store String Swap Sync Text Time Type URL Unlock Unwrap Value Wait Write WriteString'.split(' '));
const ASKED = { String: 'fmt.Stringer', Error: 'error', Unwrap: 'errors', Is: 'errors', As: 'errors', Read: 'io.Reader', Write: 'io.Writer', Close: 'io.Closer', Seek: 'io.Seeker', ReadFrom: 'io.ReaderFrom', WriteTo: 'io.WriterTo', ServeHTTP: 'http.Handler', RoundTrip: 'http.RoundTripper', Len: 'sort.Interface', Less: 'sort.Interface', Swap: 'sort.Interface', Push: 'heap.Interface', Pop: 'heap.Interface', MarshalJSON: 'json.Marshaler', UnmarshalJSON: 'json.Unmarshaler', MarshalText: 'encoding.TextMarshaler', UnmarshalText: 'encoding.TextUnmarshaler', Scan: 'sql.Scanner', Value: 'driver.Valuer', Format: 'fmt.Formatter', GoString: 'fmt.GoStringer' };
const isPublic = (name) => /^\p{Lu}/u.test(name);

/** Another name for what the word at an offset means, in every file of the project. A plan, as in js/refactor.js. */
export function renameGo(project, file, { at, to }) {
    return plannedGo(`Rename to ${to}`, project, async (plan, files) => {
        if (!/^[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*$/.test(to || '') || to === '_') refuse(`${JSON.stringify(to || '')} is not a name`);
        if (RESERVED.has(to)) refuse(`${to} is a word of the language`);
        const d = await files.open(file), t = d.m.at(at);
        if (!t || RESERVED.has(t.value)) refuse('There is no name here');
        if (t.value === to) refuse(`It is ${to} already`);
        plan.title = `Rename ${t.value} to ${to}`;
        const work = new Renaming(plan, project, files, t.value, to), target = await work.target(d, t);
        await work[target.how](target);
        for (const x of files.all.values()) if (x.edits.length) leftIn(plan, x, t.value, { strings: false });
        left(plan, project);
    });
}

class Renaming {
    constructor(plan, project, files, old, to) { Object.assign(this, { plan, project, files, old, to, means: new Meanings(project, files) }); }

    async others(d) { const out = [d]; for (const f of this.project.having(this.old)) if (isGo(f)) { const x = await this.files.open(f); if (x !== d) out.push(x); } return out; }
    words(d, value = this.old) { return d.m.t.filter((t) => t.type === 'word' && t.value === value); }
    edit(d, t) { d.add(t.start, t.end, this.to); }
    doubt(d, t, why) { if (this.plan.unsure.length < 300) this.plan.unsure.push(doubt(d, t.start, why)); }

    async target(d, t) {
        const { old, means } = this, q = d.m.meaning(t), gone = () => refuse(`${old} is not declared in a file that is here`);
        if (q.how === 'label') return refuse(`${old} is a label`);
        if (q.how === 'path') return refuse(`${old} is the name of a package: it is that of its folder`);
        if (q.how === 'key' || q.how === 'member') {
            const o = q.how === 'key' ? await means.literal(d, q.brace) : await means.of(d, q.object);
            if (o && o.pkg !== undefined) { const hit = o.pkg && means.among(await means.filesOf(o.pkg), old); return hit ? { how: 'top', ...hit } : gone(); }
            const type = o && (o.of ? await means.base(o.of) : o.type), hit = type && await means.member(type, old);
            if (hit) return this.membered(hit);
            // The key of a map is a name like any other.
            if (q.how === 'key' && !(type && type.decl)) { const r = await means.named(d, d.m.lookup(old, d.m.of[t.i], t.start), old); if (r && r.decl) return this.placed(r); }
            if (o && (o.plain || (type && type.plain))) return gone();
            const all = [];
            for (const x of await this.others(d)) for (const c of x.m.decls) if (c.name === old && (c.kind === 'field' || c.kind === 'method')) all.push({ d: x, decl: c });
            if (!all.length) return gone();
            if (all.length > 1) return refuse(`${old} may be of ${[...new Set(all.map((x) => x.decl.owner || x.decl.scope.name || 'a struct'))].slice(0, 6).join(' or ')}: ask at the place where it is declared`);
            return { how: 'member', ...all[0] };
        }
        if (q.decl && q.decl.kind === 'import') return { how: 'local', d, decl: q.decl };
        if (q.decl) return this.placed({ d, decl: q.decl });
        const r = await means.named(d, null, old);
        return r && r.decl ? this.placed(r) : r && r.pkg !== undefined ? refuse(`${old} is a package: give it a name of its own in the import`) : refuse(`Nothing here declares ${old}`);
    }
    placed({ d, decl }) { return decl.kind === 'field' || decl.kind === 'method' ? this.membered({ d, decl }) : { how: isLocal(decl) ? 'local' : 'top', d, decl }; }
    // An embedded type has the name of the type.
    membered({ d, decl }) { return decl.embedded ? refuse(`${this.old} is there by the type ${this.old}: rename that`) : { how: 'member', d, decl }; }

    // Whether a name would now mean something else where it is to stand.
    taken(d, t) {
        const x = d.m.lookup(this.to, d.m.of[t.i], t.start);
        if (x) refuse(`${this.to} means something else in ${nameOfFile(d.file)}, line ${line(d, t.start)}: it is declared at line ${line(d, x.token.start)}`);
    }

    local({ d, decl }) {
        const { m } = d, { scope } = decl, { old, to } = this, list = scope.names.get(old) || [decl];
        // := may declare a name again further in: each is another.
        const mine = this.words(d).filter((t) => { const q = m.meaning(t); return q.decl && (q.decl === decl || (q.decl.scope === scope && list.includes(q.decl))); });
        const there = scope.names.get(to);
        if (there) refuse(`${to} is there already, at line ${line(d, there[0].token.start)}`);
        for (const t of mine) this.taken(d, t);
        const set = new Set(mine.map((t) => t.start)), inside = (s) => { for (; s; s = s.parent) if (s === scope) return true; return false; };
        for (const t of this.words(d, to)) { const q = m.meaning(t); if (q.how === 'name' && inside(m.of[t.i]) && t.start >= decl.from && !(q.decl && q.decl.scope !== scope && inside(q.decl.scope))) refuse(`${to} is used at line ${line(d, t.start)}, and would then mean this`); }
        for (const t of this.words(d)) if (set.has(t.start)) this.edit(d, t);
        // `switch v := x.(type)` and a map's keys.
        for (const t of this.words(d)) { const q = m.meaning(t); if (q.how === 'key' && m.lookup(old, m.of[t.i], t.start) === decl) this.keys = [...(this.keys || []), t]; }
        return this.keyed(d);
    }
    // Keys that are names of the function: those of a map or an array, not the fields of a struct.
    async keyed(d) {
        for (const t of this.keys || []) {
            const { brace } = d.m.meaning(t), o = await this.means.literal(d, brace), type = o && o.of && await this.means.base(o.of);
            if (o && o.of && /^(?:\[|map)$/.test(d === o.of.d ? d.m.v(o.of.a) : '')) this.edit(d, t); else if (!type) this.doubt(d, t, `whether this ${this.old} is a field or a key is not said here`); else if (type.decl && !(await this.means.member(type, this.old))) this.edit(d, t);
        }
    }

    // ── What a package has ──────────────────────────────────────────────────

    async top({ d, decl }) {
        const { old, to, means, project } = this, own = await means.beside(d), home = means.folder(d), isType = decl.kind === 'type', list = await this.others(d);
        if (decl.kind === 'function' && (old === 'main' || old === 'init') && decl.scope === d.m.top) refuse(`${old} is what Go itself calls`);
        const there = means.among(own, to);
        if (there) refuse(`${to} is there already, in ${nameOfFile(there.d.file)}, line ${line(there.d, there.decl.token.start)}`);
        for (const x of own) { if (x.m.imports.some((im) => im.as === to)) refuse(`${to} is an import of ${nameOfFile(x.file)}`); if (BUILTINS.has(to)) for (const t of this.words(x, to)) { const q = x.m.meaning(t); if (q.how === 'name' && !q.decl) refuse(`${to} is used in ${nameOfFile(x.file)}, line ${line(x, t.start)}, and would then mean this`); } }
        for (const x of list) {
            const { m } = x, inside = own.includes(x), dot = !inside && (await Promise.all(m.imports.filter((im) => im.as === '.').map((im) => packageFolder(project, x.file, im.path)))).some((f) => f && project.key(f) === project.key(home));
            for (const t of this.words(x)) {
                const q = m.meaning(t);
                if (q.how === 'declares') { if (inside && q.decl.scope === m.top && !isMember(q.decl) && q.decl.kind !== 'import') this.edit(x, t); continue; }
                if (q.how === 'name') {
                    if (q.decl ? q.decl.scope !== m.top || q.decl.kind === 'import' : !(inside || dot)) continue;
                    if (!inside && !dot) continue;
                    if (dot && !isPublic(to)) this.hidden(x, t);
                    this.taken(x, t);
                    this.edit(x, t);
                    continue;
                }
                if (q.how === 'member') {
                    const o = await means.of(x, q.object);
                    if (o && o.pkg !== undefined) { if (o.pkg && project.key(o.pkg) === project.key(home) && !inside) { if (!isPublic(to)) this.hidden(x, t); this.edit(x, t); } continue; }
                    // What embeds a type has it under the name of the type.
                    if (isType) await this.embedded(x, t, o, decl);
                } else if (q.how === 'key') {
                    const o = await means.literal(x, q.brace), type = o && o.of && await means.base(o.of), hit = type && type.decl && await means.member(type, old);
                    if (hit) { if (isType) await this.embedded(x, t, o, decl); } else if (inside && !(m.lookup(old, m.of[t.i], t.start) || { scope: m.top }).scope.parent) { if (o) this.edit(x, t); else this.doubt(x, t, `whether this ${old} is a field or a key is not said here`); }
                }
            }
        }
    }
    hidden(x, t) { refuse(`${this.old} is used in ${nameOfFile(x.file)}, line ${line(x, t.start)}, which is another package: ${this.to} would not be seen there`); }
    async embedded(x, t, o, decl) {
        const { means, old } = this, type = o && (o.of ? await means.base(o.of) : o.type), hit = type && type.decl && await means.member(type, old);
        if (!hit || !hit.decl.embedded) return;
        const base = await means.base({ d: hit.d, a: hit.decl.type[0], b: hit.decl.type[1] });
        if (base && base.decl === decl) this.edit(x, t);
    }

    // ── Fields and methods ──────────────────────────────────────────────────

    async member({ d, decl }) {
        const { old, to, means, project } = this, method = decl.kind === 'method', list = await this.others(d);
        // Each type that has it, with where its declaration is: { d, decl, type }.
        const homeOf = async (x, c) => (c.owner ? means.among(await means.beside(x), c.owner) : c.scope.decl ? { d: x, decl: c.scope.decl } : { d: x, decl: c.scope }), all = [];
        for (const x of list) for (const c of x.m.decls) if (c.name === old && isMember(c) && !c.embedded) { const type = await homeOf(x, c); if (type) all.push({ d: x, decl: c, type }); }
        const own = all.find((x) => x.decl === decl);
        if (!own) refuse(`What ${old} is of is not known`);
        const family = new Set([own.type.decl]), kept = all.filter((x) => x.decl.kind === 'method');
        if (method) {
            // A type that has all that an interface asks for fits it, whether it is used so or not.
            const asks = async (type, seen = new Set()) => { const out = []; if (!type.decl.own || seen.has(type.decl)) return out; seen.add(type.decl); for (const n of type.decl.own.names.keys()) out.push(n); for (const [a, b] of type.decl.own.embeds) { const base = await means.base({ d: type.d, a, b }); if (base && base.decl) out.push(...await asks(base, seen)); } return out; };
            const faces = kept.filter((x) => x.decl.abstract && x.type.decl.kind === 'type'), types = kept.filter((x) => !x.decl.abstract), pairs = [];
            for (const f of faces) {
                const wanted = await asks(f.type);
                for (const x of [...types, ...faces.filter((g) => g !== f)]) { let fits = true; for (const n of wanted) if (!await means.member(x.type, n)) { fits = false; break; } if (fits) pairs.push([f.type.decl, x.type.decl]); }
            }
            for (let grown = true; grown;) { grown = false; for (const [a, b] of pairs) if (family.has(a) !== family.has(b)) { family.add(a); family.add(b); grown = true; } }
            if (ASKED[old]) this.doubt(d, decl.token, `${ASKED[old]} asks for ${old}: what is used as one no longer fits`);
        }
        for (const x of all) if (family.has(x.type.decl)) {
            const hit = x.type.decl.kind === 'type' ? await means.member(x.type, to) : null;
            if (hit && hit.owner.decl === x.type.decl) refuse(`${x.type.decl.name} has ${to} already, in ${nameOfFile(hit.d.file)}, line ${line(hit.d, hit.decl.token.start)}`);
            if (!method && x.decl.tag < 0 && isPublic(old) && x.d.m.imports.some((im) => /^encoding\/(?:json|xml|gob)$/.test(im.path))) this.doubt(x.d, x.decl.token, `without a tag the name of ${old} in what is encoded changes`);
        }
        const only = all.every((x) => family.has(x.type.decl)) && !COMMON.has(old), homes = new Set(all.filter((x) => family.has(x.type.decl)).map((x) => project.key(means.folder(x.d))));
        for (const x of list) for (const t of this.words(x)) {
            const { m } = x, q = m.meaning(t);
            if (q.how === 'declares') { const mine = all.find((y) => y.decl === q.decl); if (mine && family.has(mine.type.decl)) this.edit(x, t); continue; }
            if (q.how !== 'member' && q.how !== 'key') continue;
            const o = q.how === 'key' ? await means.literal(x, q.brace) : await means.of(x, q.object);
            if (o && o.pkg !== undefined) continue;
            const type = o && (o.of ? await means.base(o.of) : o.type), hit = type && type.decl && await means.member(type, old);
            if (hit) { const mine = all.find((y) => y.decl === hit.decl); if (mine && family.has(mine.type.decl)) { if (!isPublic(to) && !homes.has(project.key(means.folder(x)))) this.hidden(x, t); this.edit(x, t); } continue; }
            if (o && (o.plain || (type && (type.plain || type.decl)))) continue;
            // A key that is a name of the function is none of a struct.
            if (q.how === 'key' && (!only || m.lookup(old, m.of[t.i], t.start))) { this.doubt(x, t, `whether this ${old} is a field is not said here`); continue; }
            if (only) { if (!isPublic(to) && !homes.has(project.key(means.folder(x)))) this.hidden(x, t); this.edit(x, t); } else this.doubt(x, t, `what this ${old} is of is not said here`);
        }
    }
}

const isMember = (c) => c.kind === 'field' || c.kind === 'method';
