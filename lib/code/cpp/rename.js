// rename.js — another name for something in C or C++, in every file that means it. What is
// known only in a function is followed by its scope. For the rest each place is asked what it is of: where
// the text says it, it is changed; where it says something else it is not; and where only a compiler could
// tell, it is left as it is and said.

import { doubt, line, nameOfFile, refuse } from '../js/refactor.js';
import { left } from '../js/modules.js';
import { isCpp, plannedCpp, samePath } from './project.js';
import { isLocal, RESERVED } from './read.js';

// Methods that things of the standard library have too: the name alone says little.
const COMMON = new Set('at back begin c_str capacity clear close contains copy count data emplace emplace_back empty end erase exchange find first flush front get get_id insert join length load lock max min name next open pop pop_back pop_front push push_back push_front read release remove reset resize reserve second seek size sort store str substr swap top try_lock unlock value view wait what write'.split(' '));
const word = (name) => new RegExp(`(?<![\\w$])${name.replace(/\$/g, '\\$&')}(?![\\w$])`, 'g');
const wordsOf = (type) => (type.match(/[A-Za-z_]\w*/g) || []).filter((w) => !RESERVED.has(w));

// Which class comes from which, looked up in the files where they are as it is asked.
class Kin {
    constructor(project, files) { Object.assign(this, { project, files, bases: new Map() }); }
    async of(name) {
        if (this.bases.has(name)) return this.bases.get(name);
        const out = new Set();
        this.bases.set(name, out);
        const from = new Set([...this.files.all.values()].filter((d) => d.m.top.names.size || d.m.scopes.length > 1));
        for (const x of this.project.defined(name).filter((x) => x.kind === 'class' && isCpp(x.file)).slice(0, 8)) from.add(await this.files.open(x.file));
        for (const d of from) for (const c of d.m.decls) if (c.kind === 'class' && c.name === name && c.bases) for (const b of c.bases) out.add(b);
        return out;
    }
    /** Whether a class comes from another, however far. */
    async from(name, base, seen = new Set()) {
        if (seen.has(name) || seen.size > 60) return false;
        seen.add(name);
        for (const b of await this.of(name)) if (b === base || await this.from(b, base, seen)) return true;
        return false;
    }
}

function localRename(plan, d, decl, to) {
    const { m } = d, { scope } = decl, old = decl.name;
    const places = m.t.filter((t) => t.type === 'word' && t.value === old && t.start >= scope.start && t.end <= scope.end && (() => { const x = m.meaning(t); return x.decl === decl; })());
    for (const t of m.t) if (t.type === 'word' && t.value === to && t.start >= scope.start && t.end <= scope.end) { const x = m.meaning(t); if (x.how === 'declares' ? x.decl.scope === scope || places.some((p) => p.start >= x.decl.scope.start && p.end <= x.decl.scope.end) : x.how === 'name' && !(x.decl && x.decl.from >= scope.start)) refuse(`${to} is there already, at line ${line(d, t.start)}`); }
    for (const t of places) d.add(t.start, t.end, to);
    for (const x of m.directives) if (x.start >= scope.start && x.end <= scope.end && word(old).test(x.text)) plan.unsure.push(doubt(d, x.start, `this line of the preprocessor has ${old} in it`));
}

/** Another name for what the word at an offset means, in every file of the project. A plan, as in js/refactor.js. */
export function renameCpp(project, file, { at, to }) {
    return plannedCpp(`Rename to ${to}`, project, async (plan, files) => {
        if (!/^[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*$/.test(to || '')) refuse(`${JSON.stringify(to || '')} is not a name`);
        if (RESERVED.has(to)) refuse(`${to} is a word of the language`);
        const d = await files.open(file), t = d.m.at(at);
        if (!t || RESERVED.has(t.value)) refuse('There is no name here');
        const old = t.value, here = d.m.meaning(t);
        plan.title = `Rename ${old} to ${to}`;
        if (old === to) refuse(`It is ${to} already`);
        if (here.decl && isLocal(here.decl)) { localRename(plan, d, here.decl, to); return; }

        // Every file that has the word.
        const list = [d];
        for (const f of project.having(old)) if (isCpp(f)) { const x = await files.open(f); if (x !== d) list.push(x); }
        const all = list.flatMap((x) => x.m.decls.filter((c) => c.name === old && !isLocal(c)).map((c) => ({ d: x, c, owner: x.m.ownerOf(c) })));
        if (!all.length) refuse(`Nothing here declares ${old}`);
        const target = await meant(project, files, d, t, here, all);
        const { owner, c } = target, isType = c.kind === 'class' || c.kind === 'enum' || c.kind === 'type', path = [...owner, old].join('::');
        const kin = new Kin(project, files), own = owner[owner.length - 1] || '';
        const same = all.filter((x) => samePath(x.owner, owner)), member = same.some((x) => x.c.scope.kind === 'class') || (c.kind === 'method' && project.defined(own).some((x) => x.kind === 'class')), hidden = c.scope.hidden || (/\bstatic\b/.test(d.text.slice(c.head ?? 0, c.token.start)) && c.kind !== 'method' && c.kind !== 'field');

        // A method that another class has again is the same one in both.
        const family = new Set([own]);
        if (member && c.kind === 'method') {
            for (let grown = true; grown;) {
                grown = false;
                for (const x of all) { const other = x.owner[x.owner.length - 1]; if (x.c.kind !== 'method' || !other || family.has(other)) continue; for (const f of [...family]) if (await kin.from(other, f) || await kin.from(f, other)) { family.add(other); grown = true; break; } }
            }
            const over = same.find((x) => /\boverride\b/.test(x.c.quals || ''));
            if (over && family.size === 1) refuse(`${path} overrides a method of a class that is not in this folder`);
        }
        const rivals = all.filter((x) => (x.c.kind === 'method' || x.c.kind === 'field') && !samePath(x.owner, owner) && !family.has(x.owner[x.owner.length - 1]) && x.owner[x.owner.length - 1] !== old), only = !rivals.length && !COMMON.has(old);
        const mine = async (name) => { if (family.has(name)) return true; if (member) for (const f of family) if (await kin.from(name, f)) return true; return false; };

        // What a word is of: true, false, or why it cannot be told.
        const judge = async (x, w) => {
            const { m } = x, q = m.meaning(w), around = m.pathOf(m.scopeAt(w.start));
            if (q.how === 'declares') {
                if (isLocal(q.decl)) return false;
                const o = m.ownerOf(q.decl);
                // A constructor and a destructor have the name of their class.
                if (isType && q.decl.kind === 'method' && o[o.length - 1] === old) return samePath(o.slice(0, -1), owner);
                return samePath(o, owner) || (member && q.decl.kind === 'method' && c.kind === 'method' && family.has(o[o.length - 1]));
            }
            if (q.how === 'member') {
                if (!member) return false;
                if (only) return true;
                if (!q.object) return `what this ${old} is of is not said here`;
                const name = q.object.value;
                if (name === 'this') { for (const a of around) if (await mine(a)) return true; return false; }
                const known = q.plain ? m.lookup(name, q.object.start) : null, fields = known ? [known] : [...files.all.values()].flatMap((y) => y.m.decls.filter((f) => f.name === name && f.kind === 'field' && (!q.plain || around.includes(f.scope.name))));
                const words = wordsOf((fields[0] || {}).type || '');
                if (!words.length || words.includes('auto') || (!known && fields.length > 1)) return `the type of ${name} is not said here`;
                for (const k of words) if (await mine(k)) return !q.arrow && fields[0].type.includes('<') ? `${name} is a ${fields[0].type}: whether this ${old} is its own is not known` : true;
                const known2 = words[words.length - 1];
                return project.defined(known2).length || [...files.all.values()].some((y) => y.m.decls.some((k) => k.name === known2 && k.kind === 'class')) ||/\bstd\b/.test(fields[0].type) ? false : `what a ${known2} is is not known`;
            }
            if (q.how === 'qualified') {
                const last = q.path[q.path.length - 1];
                if (!last) return !owner.length;
                if (last === own || (member && await mine(last))) return true;
                const alias = m.lookup(last, w.start);
                return !!alias && (alias.kind === 'type' || alias.kind === 'alias') && wordsOf(alias.type || '').includes(own);
            }
            if (q.decl) { if (isLocal(q.decl)) return false; if (q.decl.kind === 'macro' && c.kind !== 'macro') return `a macro of the file is called ${old}`; if (isType && q.decl.kind === 'method' && q.decl.name === old) return samePath(m.ownerOf(q.decl).slice(0, -1), owner); if (samePath(m.ownerOf(q.decl), owner) || (member && family.has(m.ownerOf(q.decl).pop()))) return true; }
            if (member) { for (const a of around) if (await mine(a)) return true; return q.decl ? false : around.length ? `this ${old} may be of another class` : false; }
            if (q.decl) return false;
            if (!owner.length || around.some((a, i) => samePath(around.slice(0, i + 1), owner)) || m.usings.some((u) => (u.whole ? u.path.split('::').pop() === own : u.path.split('::').pop() === old))) return !all.some((y) => !samePath(y.owner, owner) && samePath(y.owner, around) && !(isType && y.owner[y.owner.length - 1] === old)) || `there is another ${old} in ${around.join('::')}`;
            return `this ${old} may be another than ${path}`;
        };

        for (const x of list) {
            const { m, text } = x, seen = new Set(), spans = [...m.comments, ...m.t.filter((k) => k.type === 'string')];
            for (const w of m.t) {
                if (w.type !== 'word' || w.value !== old) continue;
                seen.add(w.start);
                if (hidden && x !== d) continue;
                const is = c.kind === 'macro' ? true : await judge(x, w);
                if (typeof is === 'string') { plan.unsure.push(doubt(x, w.start, is)); continue; }
                if (!is) continue;
                const q = m.meaning(w), other = q.how === 'name' ? m.lookup(to, w.start) : null;
                if (other) refuse(`${to} means something else in ${nameOfFile(x.file)}, line ${line(x, w.start)}: it is declared at line ${line(x, other.token.start)}`);
                x.add(w.start, w.end, to);
            }
            for (const y of m.decls) if (y.name === to && !isLocal(y) && samePath(m.ownerOf(y), owner) && x.edits.length) refuse(`There is a ${[...owner, to].join('::')} already, in ${nameOfFile(x.file)}, line ${line(x, y.token.start)}`);
            if (hidden && x !== d) continue;
            for (const q of text.matchAll(word(old))) {
                if (seen.has(q.index) || plan.unsure.length > 300) continue;
                const inside = (s) => q.index >= s.start && q.index < s.end, dir = m.directives.find(inside);
                if (dir) { if (c.kind === 'macro' && dir.word !== 'include') x.add(q.index, q.index + old.length, to); else if (dir.word !== 'include') plan.unsure.push(doubt(x, q.index, 'a line of the preprocessor has it')); continue; }
                const span = spans.find(inside);
                if (span && m.comments.includes(span)) { if (x.edits.length) plan.unsure.push(doubt(x, q.index, 'a comment names it')); } else if (!span) plan.unsure.push(doubt(x, q.index, 'the other side of an #if has it, which was not read'));
            }
        }
        if (![...files.all.values()].some((x) => x.edits.length)) refuse(`No place of ${old} could be told for sure`);
        left(plan, project);
    });
}

// Which of the things with one name a word means: { d, c, owner }; refused when it cannot be told.
async function meant(project, files, d, t, here, all) {
    const { m } = d, own = here.decl && all.find((x) => x.d === d && x.c === here.decl);
    // `Foo::Foo()` is the class.
    if (own) { const o = own.owner; return own.c.kind === 'method' && o[o.length - 1] === t.value ? all.find((x) => x.c.kind === 'class' && samePath(x.owner, o.slice(0, -1))) || own : own; }
    const paths = [...new Map(all.map((x) => [x.owner.join('::'), x])).values()].filter((x) => x.owner[x.owner.length - 1] !== t.value);
    if (here.how === 'qualified') { const last = here.path[here.path.length - 1], hits = paths.filter((x) => (last ? x.owner[x.owner.length - 1] === last : !x.owner.length)); if (hits.length) return hits[0]; }
    if (here.how === 'member' && here.object) {
        const decl = here.object.value === 'this' ? null : m.lookup(here.object.value, here.object.start), words = decl ? wordsOf(decl.type) : m.pathOf(m.scopeAt(t.start)), hits = paths.filter((x) => words.includes(x.owner[x.owner.length - 1]));
        if (hits.length) return hits[0];
    }
    const around = m.pathOf(m.scopeAt(t.start)), hits = here.how === 'name' ? paths.filter((x) => x.owner.length && around.join('::').includes(x.owner.join('::'))).sort((a, b) => b.owner.length - a.owner.length) : [];
    if (hits.length) return hits[0];
    if (paths.length === 1) return paths[0];
    return refuse(`${t.value} may be ${paths.slice(0, 6).map((x) => [...x.owner, t.value].join('::')).join(' or ')}: ask at the place where it is declared`);
}
