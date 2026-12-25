// declare.js — a function of C or C++ in its two places: from its declaration to its definition and
// back, the one made from the other where it is missing, and made to agree with it where they differ.

import { afterLine, doubt, indentAt, line, lineStart, nameOfFile, refuse, Refusal, unitOf } from '../js/refactor.js';
import { CppFiles, HEADER, included, isCpp, partner, plannedCpp, samePath } from './project.js';
import { isLocal } from './read.js';

const FUNCTIONS = new Set(['function', 'method', 'operator']);
const LEADING = new Set('static inline virtual explicit extern friend constexpr consteval typename struct class enum mutable'.split(' '));
const isFunction = (c) => FUNCTIONS.has(c.kind) && !!c.own && !isLocal(c);
const endOf = (m, c) => m.t[Math.min(c.stop, m.t.length - 1)].end;

/** The function that is named at an offset, or is round it. */
function functionAt(d, at) {
    const all = d.m.decls.filter(isFunction), named = all.find((c) => c.token.start <= at && c.token.end >= at);
    return named || all.filter((c) => c.head <= at && endOf(d.m, c) >= at).sort((a, b) => b.head - a.head)[0] || refuse('There is no function here');
}

// How it is called, with ~ or what the operator is.
const called = (m, c) => (c.kind === 'operator' ? m.textOf(c.token.i, c.open).replace(/\s+/g, '') : `${m.v(c.token.i - 1) === '~' ? '~' : ''}${c.name}`);
// Types compared without the spaces and without the namespaces, which one place needs and the other not.
const bare = (type) => type.replace(/\b\w+\s*::\s*/g, '').replace(/\b(?:struct|class|enum|typename)\s+/g, '').replace(/\s+/g, '');
const typesOf = (c) => c.params.map((p) => bare(p.type));
/** What comes after the brackets, as a definition has it. */
const qualsOf = (c) => c.quals.replace(/\b(?:override|final)\b/g, '').replace(/=\s*0\s*$/, '').replace(/\s+/g, ' ').trim();
const differs = (a, b) => typesOf(a).join() !== typesOf(b).join() || bare(a.type) !== bare(b.type) || bare(qualsOf(a)) !== bare(qualsOf(b));

// The other place of a function: { d, c, differs }, or null; `several` when there are some and none fits.
async function otherOf(project, files, d, c) {
    const owner = d.m.ownerOf(c), name = called(d.m, c), out = [], list = new Set([d]);
    for (const f of project.having(c.name)) if (isCpp(f)) list.add(await files.open(f));
    for (const x of list) for (const o of x.m.decls) if (o !== c && o.name === c.name && isFunction(o) && !!o.body !== !!c.body && called(x.m, o) === name && samePath(x.m.ownerOf(o), owner)) out.push({ d: x, c: o, differs: differs(o, c) });
    const exact = out.find((o) => !o.differs) || out.find((o) => typesOf(o.c).join() === typesOf(c).join());
    if (exact) return exact;
    // One that has another place already is another function with this name.
    const free = out.filter((o) => ![...list].some((x) => x.m.decls.some((q) => q !== o.c && q.name === c.name && isFunction(q) && !!q.body === !!c.body && q !== c && samePath(x.m.ownerOf(q), owner) && typesOf(q).join() === typesOf(o.c).join())));
    return free.length === 1 ? free[0] : free.length ? { several: free.length } : null;
}

const placeOf = (d, c) => { const p = doubt(d, c.token.start, ''); return { file: d.file, line: p.line, column: p.column, text: p.text.trim() }; };

/** Where the other place of the function at an offset is: { name, defined, here, other, differs }, `defined` whether this one has the body; `other` null when there is none. */
export async function counterpart(project, file, { at }) {
    const files = new CppFiles(project);
    try {
        const d = await files.open(file), c = functionAt(d, at), o = await otherOf(project, files, d, c);
        if (o && o.several) return { name: c.name, refused: `${o.several} functions called ${c.name} may be the other one` };
        return { name: [...d.m.ownerOf(c), called(d.m, c)].join('::'), defined: !!c.body, here: placeOf(d, c), other: o ? placeOf(o.d, o.c) : null, differs: !!o && o.differs };
    } catch (e) { if (e instanceof Refusal) return { refused: e.message }; throw e; }
}

// The parameters of one place for the other: the types of `c`, the names of `names`, the defaults of `defaults`.
function paramsFor(d, c, { names = null, defaults = null, dd = null } = {}) {
    const { m, text } = d, cut = (a, b) => text.slice(a, b);
    return c.params.map((p, i) => {
        const start = m.t[p.from].start, stop = m.t[p.stop - 1].end, own = p.at >= 0 ? m.t[p.at] : null, name = (names && names.params[i] && names.params[i].name) || p.name;
        const body = own ? cut(start, own.start) + name + cut(own.end, stop) : `${cut(start, stop)}${name ? ` ${name}` : ''}`, q = defaults && defaults.params[i], value = q && q.stop < q.to ? ` = ${dd.m.textOf(q.stop + 1, q.to)}` : '';
        return body.trim() + value;
    }).join(', ');
}

// A return type for outside the class: what the class declares needs its name before it.
function outwards(d, c, qualifier) {
    const inside = c.scope.kind === 'class' ? c.scope.names : null;
    if (!inside || !qualifier) return c.type;
    return c.type.replace(/(::\s*)?\b([A-Za-z_]\w*)\b(?=(\s*::)?)/g, (all, before, name) => (!before && inside.has(name) && inside.get(name).some((x) => /^(?:class|enum|type)$/.test(x.kind)) ? `${qualifier}::${name}` : all));
}
const inwards = (type, owner) => (owner ? type.replace(new RegExp(`\\b(?:\\w+::)*${owner}::`, 'g'), '') : type);

// The tokens of a return type: from the first that says something of it.
function typeRange({ m }, c) { let i = m.t.findIndex((t) => t.start >= c.head); while (i < c.start && (m.v(i) === 'template' || LEADING.has(m.v(i)))) { if (m.v(i) === 'template') i = m.angles(i + 1, c.start); else i++; } return [i < c.start ? m.t[i].start : m.t[c.start].start, m.t[c.start].start]; }

// Make `to` say what `from` says.
function agree(plan, from, to, toDefinition) {
    const { d, c } = from, { d: x, c: o } = to, owner = x.m.ownerOf(o).pop() || '', { t } = x.m;
    if (typesOf(c).join() !== typesOf(o).join() || c.params.length !== o.params.length) {
        const lost = o.params.slice(c.params.length).filter((p) => p.name), text = paramsFor(d, c, toDefinition ? { names: o } : { defaults: o, dd: x });
        x.add(t[o.open].end, t[o.close].start, text);
        if (toDefinition) for (const p of lost) { const use = t.find((w) => w.value === p.name && w.start > t[o.body[0]].start && w.end < endOf(x.m, o)); if (use) plan.unsure.push(doubt(x, use.start, `${p.name} is no longer given`)); }
        if (toDefinition) c.params.forEach((p, i) => { const was = o.params[i]; if (was && was.name && p.name && was.name !== p.name) plan.unsure.push(doubt(x, o.token.start, `the parameter ${p.name} of the declaration is called ${was.name} here`)); });
        plan.unsure.push(doubt(x, o.token.start, 'who calls it is not changed'));
    }
    if (bare(c.type) !== bare(o.type)) { const [a, b] = typeRange(x, o), type = toDefinition ? outwards(d, c, o.qualifier || '') : inwards(c.type, owner); x.add(a, b, type ? `${type} ` : ''); }
    if (bare(qualsOf(c)) !== bare(qualsOf(o))) {
        const stop = o.init || (o.body ? o.body[0] : o.stop), kept = toDefinition ? '' : (o.quals.match(/\b(?:override|final)\b/g) || []).join(' '), quals = [qualsOf(c), kept].filter(Boolean).join(' ');
        x.add(t[o.close].end, t[stop].start, `${quals ? ` ${quals}` : ''}${o.body ? ' ' : ''}`);
    }
}

// The functions beside one in its class or namespace, in the order of their file.
const besides = (d, c) => { const own = d.m.ownerOf(c).join('::'); return d.m.decls.filter((o) => isFunction(o) && d.m.ownerOf(o).join('::') === own).sort((a, b) => a.head - b.head); };

// The line where something begins, with the comments right above it.
function leadOf({ text, m }, pos) {
    let at = lineStart(text, pos);
    for (const c of m.comments.slice().reverse()) if (c.end <= at) { if (!/^[ \t]*\n$/.test(text.slice(c.end, at)) || text.slice(lineStart(text, c.start), c.start).trim()) break; at = lineStart(text, c.start); }
    return at;
}

// Where a new one goes in a file: after the one that is before it in the other file, before the one that is after it, else at the end of its namespace.
async function spotFor(project, files, d, c, x, space) {
    const all = besides(d, c), i = all.indexOf(c), there = async (o) => { const other = await otherOf(project, files, d, o); return other && !other.several && other.d === x ? other.c : null; };
    for (let k = i - 1; k >= 0; k--) { const o = await there(all[k]); if (o) return { after: o, at: afterLine(x.text, endOf(x.m, o)) }; }
    for (let k = i + 1; k < all.length; k++) { const o = await there(all[k]); if (o) return { before: o, at: leadOf(x, o.head) }; }
    const own = space.length ? x.m.scopes.filter((s) => s.kind === 'namespace' && x.m.pathOf(s).join('::') === space.join('::')).pop() : null;
    return own ? { end: own, at: own.end - 1 } : { at: x.text.trimEnd().length };
}

/**
 * From a declaration to its definition: one that is missing is made in the source file, with the body when it stands in the
 * class, and one that differs is changed to agree. `to` is the file it goes to when none is told by the others.
 */
export function toDefinition(project, file, { at, to = '' }) {
    return plannedCpp('Define', project, async (plan, files) => {
        const d = await files.open(file), c = functionAt(d, at), { m, text } = d, name = called(m, c), owner = m.ownerOf(c);
        plan.title = `Define ${[...owner, name].join('::')}`;
        if (c.body && c.scope.kind !== 'class') refuse('This is the definition');
        if (/=\s*(?:0|default|delete)\s*$/.test(c.quals)) refuse(`${name} is ${/=\s*0/.test(c.quals) ? 'left to other classes' : 'not written by hand'}`);
        if (c.template || (c.scope.decl && c.scope.decl.template)) refuse('A template has to be defined where it is seen: in the header');
        if (/\b(?:constexpr|consteval)\b/.test(text.slice(c.head, c.token.start))) refuse('What is constexpr has to be defined where it is seen');
        const other = c.body ? null : await otherOf(project, files, d, c);
        if (other && other.several) refuse(`${other.several} functions called ${name} may be its definition`);
        if (other) { if (!other.differs) refuse(`It is defined already, in ${nameOfFile(other.d.file)}, line ${line(other.d, other.c.token.start)}, and says the same`); plan.title = `Make the definition of ${name} agree`; agree(plan, { d, c }, other, true); return; }

        // Where the others of its class are, else the source of this header.
        let target = to;
        if (!target) for (const o of besides(d, c)) if (o !== c && !o.body) { const x = await otherOf(project, files, d, o); if (x && !x.several && !HEADER.test(x.d.file)) { target = x.d.file; break; } }
        target ||= HEADER.test(d.file) ? partner(project, d.file) : d.file;
        if (!target) refuse(`Which file it goes to is not known: there is no source beside ${nameOfFile(file)}`);
        const x = await files.open(target), space = m.pathOf(c.scope).slice(0, c.scope.kind === 'class' ? -1 : undefined), spot = await spotFor(project, files, d, c, x, space);
        const around = spot.after || spot.before ? null : spot.end ? space : [], near = spot.after || spot.before;
        let qual = near ? near.qualifier : owner.slice(around.length).join('::');
        if (!near) for (const u of x.m.usings) if (u.whole && qual.startsWith(`${u.path}::`)) { qual = qual.slice(u.path.length + 2); break; }
        const type = outwards(d, c, qual), quals = qualsOf(c), base = indentAt(text, c.head), unindent = (s) => s.split('\n').map((l, i) => (i && l.startsWith(base) ? l.slice(base.length) : l)).join('\n');
        const from = c.body ? c.init || c.body[0] : 0, body = c.body ? unindent(text.slice(m.t[from].start, m.t[c.body[1]].end)) : '{\n}';
        const code = `${type ? `${type} ` : ''}${qual ? `${qual}::` : ''}${name}(${paramsFor(d, c)})${quals ? ` ${quals}` : ''} ${body}`;
        x.add(spot.at, spot.at, spot.before || spot.end ? `${code}\n\n` : `${x.text.trim() ? '\n\n' : ''}${code}${spot.after || x.text.endsWith('\n') ? '' : '\n'}`);
        if (c.body) d.add(m.t[from - 1].end, m.t[c.body[1]].end, ';'); else if (type && !/^void\b(?!\s*\*)/.test(type)) plan.unsure.push(doubt(d, c.token.start, 'its body is empty and has nothing to return yet'));
        if (x !== d && !x.m.includes.some((i) => { const g = included(project, x.file, i.source); return g && project.key(g) === project.key(d.file); })) plan.unsure.push(doubt(x, 0, `${nameOfFile(x.file)} does not include ${nameOfFile(d.file)} itself`));
    });
}

/** From a definition to its declaration: one that is missing is made in the class or the header, and one that differs is changed to agree. */
export function toDeclaration(project, file, { at, to = '' }) {
    return plannedCpp('Declare', project, async (plan, files) => {
        const d = await files.open(file), c = functionAt(d, at), { m, text } = d, name = called(m, c), owner = m.ownerOf(c);
        plan.title = `Declare ${[...owner, name].join('::')}`;
        if (!c.body) refuse('This is the declaration');
        if (c.scope.kind === 'class') refuse('It is defined in its class, which declares it');
        const other = await otherOf(project, files, d, c);
        if (other && other.several) refuse(`${other.several} functions called ${name} may be its declaration`);
        if (other) { if (!other.differs) refuse(`It is declared already, in ${nameOfFile(other.d.file)}, line ${line(other.d, other.c.token.start)}, and says the same`); plan.title = `Make the declaration of ${name} agree`; agree(plan, { d, c }, other, false); return; }

        // The class that it is said to be of.
        const last = owner[owner.length - 1];
        let x = null, own = null;
        if (c.qualifier) for (const f of new Set([d.file, ...project.having(last).filter(isCpp)])) { const y = await files.open(f), hit = y.m.decls.find((k) => k.kind === 'class' && k.own && k.name === last && samePath([...y.m.ownerOf(k), k.name], owner)); if (hit) { x = y; own = hit.own; break; } }
        const signature = `${inwards(c.type, own ? last : '')}${c.type ? ' ' : ''}${name}(${paramsFor(d, c)})${qualsOf(c) ? ` ${qualsOf(c)}` : ''};`;
        if (own) {
            const spot = await spotFor(project, files, d, c, x, []);
            if (spot.after || spot.before) {
                const o = spot.after || spot.before, ind = indentAt(x.text, o.head);
                x.add(spot.at, spot.at, spot.after ? `\n${ind}${signature}` : `${ind}${signature}\n`);
            } else {
                const shut = own.end - 1, ind = indentAt(x.text, shut), row = `${ind}${unitOf(x.text)}${signature}\n`, start = lineStart(x.text, shut), alone = !x.text.slice(start, shut).trim();
                x.add(alone ? start : shut, alone ? start : shut, alone ? row : `\n${row}${ind}`);
                plan.unsure.push(doubt(x, shut, `it is ${own.access} there, as the last of the class`));
            }
            return;
        }
        if (c.qualifier && !m.scopes.some((s) => s.kind === 'namespace' && s.name === last) && !project.defined(last).some((k) => k.kind === 'namespace')) refuse(`${owner.join('::')} was not found`);
        if (c.scope.hidden || /\bstatic\b/.test(text.slice(c.head, c.token.start))) refuse(`${name} is only for this file`);
        const target = to || partner(project, d.file);
        if (!target) refuse(`There is no header beside ${nameOfFile(file)}`);
        x = await files.open(target);
        const spot = await spotFor(project, files, d, c, x, owner);
        if (spot.after) x.add(spot.at, spot.at, `\n${signature}`);
        else if (spot.before || spot.end) x.add(spot.at, spot.at, `${signature}\n${spot.end ? '\n' : ''}`);
        else {
            // Before the #endif of a guard.
            const { directives: all } = x.m, last1 = all[all.length - 1], guard = all[0] && all[0].word === 'ifndef' && last1.word === 'endif' && !x.m.t.some((k) => k.start > last1.start), at1 = guard ? last1.start : x.text.trimEnd().length;
            const put = owner.length ? `namespace ${owner.join('::')} {\n${signature}\n}` : signature;
            x.add(at1, at1, guard ? `${put}\n\n` : `${x.text.trim() ? '\n\n' : ''}${put}${x.text.endsWith('\n') ? '' : '\n'}`);
        }
    });
}
