// lib/diagram/from-code/classes.js — classes and interfaces: what they have, what
// they come from, and which has which.

import { clip, many, named, near, specOf } from './clip.js';
import { Project } from './project.js';

const PLAIN = /^(?:string|number|boolean|any|unknown|void|never|object|null|undefined|Map|Set|WeakMap|Array|Promise|Function|Date|RegExp|Error|str|int|float|bool|dict|list|tuple|bytes|String|Option|Result|Vec|HashMap|Uint8Array|Float32Array|Float64Array)$/;

/**
 * The classes in a Project as facts: `all`, id -> { path, c }, and `links` { from, to, kind, count, label } between them;
 * `uses` false leaves out which has which, `wanted(name)` says which names are followed, and `only(path)` the classes of which files.
 */
export function classesAmong(p, { uses = true, wanted = null, only = null } = {}) {
    const all = new Map(), links = [], files = p.files.filter((f) => p.isRead(f) || /\b(?:class|interface|enum|type|struct|trait|impl)\b/.test(p.src.text(f)));
    for (const path of files) for (const [name, c] of p.parsed(path).classes) if (c.kind !== 'type' || c.members.length) all.set(`${path}/${name}`, { path, c });
    for (const [id, { path, c }] of all) {
        if (only && !only(path)) continue;
        const to = (name) => { const at = p.classOf(path, name, c.full), q = at && `${at.path}/${at.name}`; return q && q !== id && all.has(q) ? q : null; }, done = new Set(), tried = new Set();
        const link = (name, kind, count, label) => { if (!name || tried.has(name) || PLAIN.test(name) || (wanted && !wanted(name))) return; tried.add(name); const q = to(name); if (!q || done.has(q)) return; done.add(q); links.push({ from: id, to: q, kind, count, label }); };
        for (const b of c.base) link(b, 'extends', 4);
        for (const b of c.does) link(b, 'implements', 3);
        if (uses) for (const m of c.members) if (m.type && m.kind !== 'method') for (const t of [c.fields.get(m.name), ...(m.type.match(/[A-Za-z_$][\w$]*/g) || [])]) link(t, 'has', 1, m.name);
    }
    return { all, links };
}

/**
 * The classes of a project as a spec. Options: `members` rows of each (0 for names alone), `hidden` true
 * shows private ones, `uses` false leaves out which has which, `within` a folder or file, `focus` a class with
 * those `depth` links from it, `max`, and Project's `ignore`, `alias`, `tests`.
 */
export function classes(from, { max = 24, edges, members = 7, hidden = false, uses = true, within = '', among = null, focus = null, depth = 1, title, direction = 'right', ...o } = {}) {
    const p = from instanceof Project ? from : new Project(from, o), { all, links } = classesAmong(p, { uses });
    if (!all.size) throw new Error('diagram: there are no classes here');
    let items = [...all.keys()], keep = [], use = links;
    if (focus) { keep = named(items, focus, 'class').slice(0, 4); const got = near(keep, links, depth); items = items.filter((i) => got.has(i)); use = links.filter((l) => got.has(l.from) && got.has(l.to)); }
    const c = clip(items, use, { max, ...(edges ? { edges } : {}), within, among, keep, hubs: false, trunk: 0 }), of = new Map(use.map((l) => [`${l.from}\n${l.to}`, l]));
    const rows = (k) => {
        const list = k.members.filter((m) => hidden || !m.hidden), fields = list.filter((m) => m.kind !== 'method'), methods = list.filter((m) => m.kind === 'method');
        // Both kinds get their share, and what one does not need goes to the other.
        const f = fields.slice(0, Math.max(Math.floor(members / 2), members - methods.length)), m = methods.slice(0, members - f.length), out = [];
        for (const q of f) out.push({ id: q.name, cells: [`${q.name}${q.type ? `: ${q.type}` : ''}`] });
        for (const [i, q] of m.entries()) out.push({ id: q.name, cells: [`${q.name}(${q.takes || ''})${q.type ? `: ${q.type}` : ''}`], ...(i === 0 && f.length ? { rule: true } : {}) });
        const over = list.length - f.length - m.length;
        if (over > 0) out.push({ id: '…', cells: [`and ${over} more`] });
        return out;
    };
    return specOf(c, {
        direction, focus: keep, notes: p.notes, noun: ['class', 'classes'], title: title ?? `${p.src.name ? `${p.src.name}: ` : ''}${focus ? `round ${keep[0].split('/').pop()}` : many(all.size, ['class', 'classes'])}${within ? ` in ${within}` : ''}`,
        node: (q) => {
            const { c: k } = all.get(q.path), kind = k.kind === 'class' ? '' : k.kind;
            // The class alone names it; its file is the group, or stands beside it where there is none.
            const file = q.label.includes('/') ? q.label.slice(0, q.label.lastIndexOf('/')) : '';
            return { label: k.name, tone: k.kind === 'class' ? 'blue' : k.kind === 'enum' ? 'amber' : 'teal', detail: [kind, file].filter(Boolean).join(', '), ...(members ? { rows: rows(k) } : {}) };
        },
        edge: (l) => {
            const one = of.get(`${l.from}\n${l.to}`), kind = one ? one.kind : l.kinds.has('extends') ? 'extends' : l.kinds.has('implements') ? 'implements' : 'has';
            if (kind === 'has') return { head: 'open', ...(one ? { label: one.label, width: undefined } : {}) };
            return { head: 'triangle', line: kind === 'implements' ? 'dashed' : 'solid', width: undefined };
        },
        facts: factsOf({ all, links }),
    });
}
/** Classes and their links as other pages take them. */
export const factsOf = ({ all, links }) => ({ classes: [...all].map(([id, { path, c }]) => ({ id, name: c.name, kind: c.kind, file: path, line: c.line + 1, base: c.base, members: c.members.length })), links: links.map(({ from, to, kind }) => ({ from, to, kind })) });
