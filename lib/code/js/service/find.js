// find.js — what a name in a file is, where that is from, where else it is used, and another name for it.
//
//   const s = symbolAt(ctx, f, pos);         // ctx: { ws, types, world }
//   definitions(ctx, s)                      // [{ f, start, end }]
//   for (const _ of references(ctx, s, out)) // a generator: it stops between files, so that others get their turn
//   await renamed(ctx, f, pos, to)           // a plan, as js/modules.js makes them
//
// A symbol is { name, node, k }, `k` 'binding' (f, b), 'value' (f, at: what `export default` gives), 'file' (f), 'member'
// (p, of types.js) or 'global'. { unknown: true } is a member of what nobody knows.

import { walk } from '../parse.js';
import { rename } from '../modules.js';
import { checkName, doubt, planned, refuse } from '../refactor.js';
import { isScript, slashes } from './workspace.js';

const called = (n) => n.name ?? String(n.value);

/** The literal text at an offset, or null. */
export function stringAt(f, pos) {
    let hit = null;
    walk(f.m.ast, (n) => { if (n.start > pos || n.end < pos) return false; if (n.type === 'Literal' && typeof n.value === 'string') hit = n; return true; });
    return hit;
}

/** Of { a } both names, the variable and the member; of others the one. */
function memberOf(ctx, f, id) {
    const { types } = ctx, at = f.m.parents.get(id), p = at && at.parent;
    if (p && p.type === 'AssignmentPattern' && at.field === 'left') { const { parent: q } = f.m.parents.get(p); if (q.type === 'Property' && q.shorthand) { const { parent: o } = f.m.parents.get(q), t = o.type === 'ObjectPattern' && types.placed(f, o); return (t && types.find(t, id.name)) || { unknown: true }; } }
    return types.memberAt(f, id);
}

const symbolOf = (r, name, node) => (!r || r.unknown || r.builtin ? null : r.all ? { k: 'file', name, node, f: r.f } : r.b ? { k: 'binding', name: r.b.name, node, f: r.f, b: r.b } : { k: 'value', name, node, f: r.f, at: r.at });

export function symbolAt(ctx, f, pos) {
    const { ws, types, world } = ctx, { m } = f;
    types.begin();
    const hit = m.at(pos);
    if (!hit || !hit.node.name) {
        const s = stringAt(f, pos), r = s && /^(?:\.{0,2}\/|[A-Za-z]:\/)\S*\.\w+$/.test(s.value) ? ws.resolve(f, s.value) : null;
        return r && r.file ? { k: 'path', name: s.value, node: s, path: r.file } : null;
    }
    const { node } = hit, { name } = node, { parent: p, field } = m.parents.get(node);
    if (/^(?:LabeledStatement|BreakStatement|ContinueStatement|MetaProperty)$/.test(p.type)) return null;
    if (p.type === 'ImportSpecifier' && field === 'imported' && !p.alone) { const g = ws.from(f, m.parents.get(p).parent.source.value); return (g && symbolOf(ws.exported(g, name), name, node)) || null; }
    if (p.type === 'ExportSpecifier') {
        const { source } = m.parents.get(p).parent;
        if (source) { const g = ws.from(f, source.value); return (g && symbolOf(ws.exported(g, called(p.local)), name, node)) || null; }
        if (field === 'exported' && !p.alone) return symbolOf(ws.exported(f, name), name, node);
    }
    if (hit.member) { const s = asMember(ctx, types.memberAt(f, node), name, node); s.from = f; return s; }
    if (hit.binding) {
        const { binding: b } = hit;
        if (b.kind !== 'import') return { k: 'binding', name, node, f, b };
        return { ...(symbolOf(ws.imported(f, b), name, node) || { k: 'binding', name, node, f, b }), via: { f, b } };
    }
    return name === 'arguments' || !world.has(name) ? { k: 'global', name, node, unknown: !world.has(name) } : { k: 'global', name, node };
}

function asMember(ctx, p, name, node) {
    if (!p || p.unknown) return { k: 'member', name, node, unknown: true, on: p && p.on };
    if (p.r) return { ...symbolOf(p.r, name, node), node };
    return { k: 'member', name, node, p };
}

export function definitions(ctx, s) {
    if (!s) return [];
    const { ws, world, types } = ctx, there = (path, start) => { const f = ws.file(path); return f ? [{ f, start, end: start }] : []; };
    switch (s.k) {
        case 'path': return there(s.path, 0);
        case 'file': return [{ f: s.f, start: 0, end: 0 }];
        case 'value': return [{ f: s.f, start: s.at.start, end: s.at.start }];
        case 'binding': return s.b.decls.map((d) => ({ f: s.f, start: d.start, end: d.end }));
        case 'member': return s.unknown ? guesses(ctx, s) : s.p.defs.flatMap((d) => (d.f ? [d] : there(d.path, d.start)));
        default: { types.begin(); const e = world.api.find(s.name); return e && e.file ? there(e.file, e.start) : []; }
    }
}

// Of a member of what nobody knows: where the files that this one takes something from, and the file itself, make one of that name.
function guesses({ ws }, s) {
    const out = [];
    const look = (f) => { for (const n of members(f).get(s.name) || []) { const { parent: p, field } = f.m.parents.get(n); if ((p.type === 'MethodDefinition' || p.type === 'PropertyDefinition') && field === 'key') out.push({ f, start: n.start, end: n.end, maybe: true }); } };
    if (!s.from) return out;
    look(s.from);
    for (const source of s.from.facts.sources.slice(0, 40)) { const g = ws.from(s.from, source); if (g && isScript(g.path) && g.text.includes(s.name)) look(g); }
    return out.length <= 8 ? out : [];
}

/** The names of a file that stand for members, by name. */
export function members(f) {
    const { m } = f;
    if (!m.members) {
        m.members = new Map();
        walk(m.ast, (n, p, field) => {
            if (n.type !== 'Identifier' || !p) return;
            const short = p.type === 'Property' && p.shorthand, bare = p.type === 'AssignmentPattern' && field === 'left' && (() => { const { parent: q } = m.parents.get(p); return q.type === 'Property' && q.shorthand; })();
            if (!short && !bare && (p.computed || !((p.type === 'MemberExpression' && field === 'property') || (field === 'key' && /^(?:Property|MethodDefinition|PropertyDefinition)$/.test(p.type))))) return;
            if (m.members.has(n.name)) m.members.get(n.name).push(n); else m.members.set(n.name, [n]);
        });
    }
    return m.members;
}

/** What tells members apart: where the first class or object that has it says so. */
export function rootsOf(types, p, out = new Set(), depth = 0) {
    if (p.all) { for (const q of p.all) rootsOf(types, q, out, depth); return out; }
    if (p.owner && depth < 12) {
        const b = types.base(p.f, p.owner, !p.isStatic), q = b && types.find(b, p.name);
        if (q && q.id !== p.id) return rootsOf(types, q, out, depth + 1);
        if (!b && p.owner.superClass) out.open = true;
    }
    if (p.id) out.add(p.id);
    if (p.w) out.outside = true;
    return out;
}

// The files that something of a file can get to: those that use it, however far away, and all that these use.
function reach(ws, files) {
    const { users } = ws, out = new Set(), next = files.map((f) => f.path);
    while (next.length) { const p = next.pop(), k = ws.key(p); if (out.has(k)) continue; out.add(k); next.push(...(users.get(k) || [])); }
    const down = [...out].map((k) => ws.file(k)).filter(Boolean), all = new Map(down.map((f) => [f.key, f]));
    while (down.length) { const f = down.pop(); for (const s of f.facts.sources) { const r = ws.resolve(f, s); if (r.file && isScript(r.file) && !all.has(ws.key(r.file))) { const g = ws.file(r.file); if (g) { all.set(g.key, g); down.push(g); } } } }
    return [...all.values()];
}

/**
 * Where a symbol is used, put into `out` as [{ f, start, end, decl, write, short, maybe }]: `short` for { a }, `maybe` for a
 * member of that name of what nobody knows. A generator that can be left between two files.
 */
export function* references(ctx, s, out, { most = 5000 } = {}) {
    const { ws, types } = ctx, seen = new Set();
    const put = (f, n, more = {}) => { const k = `${f.key}:${n.start}`; if (seen.has(k)) return; seen.add(k); const at = f.at(n.start); out.push({ f, start: n.start, end: n.end, line: at.line, ...more }); };
    if (!s) return;
    const whole = (f, b, more = {}) => {
        for (const d of b.decls) put(f, d, { decl: true, short: b.shorts && b.shorts.has(d), ...more });
        for (const r of b.refs) put(f, r.node, { write: r.write, short: r.short, ...more });
    };
    if (s.k === 'binding' || s.k === 'value' || s.k === 'file') {
        const is = (r) => !!r && (s.k === 'file' ? r.all && r.f === s.f : r.f === s.f && (s.b ? r.b && r.b.decls[0].start === s.b.decls[0].start && r.b.name === s.b.name : r.at && r.at.start === s.at.start));
        if (s.k === 'binding') whole(s.f, s.b);
        if (s.k === 'binding' && (s.b.scope.parent || s.b.kind === 'import' || !s.f.m.exports.some((e) => e.local))) {
            // A script without imports and exports gives its names to the others of its page: those are not told apart here.
            return;
        }
        for (const g of ws.usersOf(s.f)) {
            yield;
            const { m } = g;
            for (const b of m.top.names.values()) if (b.kind === 'import') {
                const r = ws.imported(g, b), { spec } = b.from;
                if (is(r)) { if (spec.type === 'ImportSpecifier') put(g, spec.imported); whole(g, b); } else if (r && r.all && s.k !== 'file') for (const u of b.refs) { const { parent: e, field } = m.parents.get(u.node); if (e.type === 'MemberExpression' && field === 'object' && !e.computed && e.property.name && is(ws.exported(r.f, e.property.name))) put(g, e.property); }
            }
            for (const e of m.exports) if (e.node.source && e.spec) { const from = ws.from(g, e.node.source.value); if (from && is(ws.exported(from, called(e.spec.local)))) { put(g, e.spec.local); if (e.spec.exported.name === e.spec.local.name) put(g, e.spec.exported); } }
        }
        return;
    }
    if (s.k === 'global') {
        for (const path of ws.scripts) {
            const g = ws.file(path);
            if (!g || !g.text.includes(s.name)) continue;
            yield;
            for (const r of g.m.globals.get(s.name) || []) put(g, r.node, { write: r.write, short: r.short });
            if (out.length > most) return;
        }
        return;
    }
    if (s.k !== 'member' || s.unknown) return;
    const roots = rootsOf(types, s.p), files = roots.outside ? ws.scripts.map((p) => ws.file(p)).filter(Boolean) : reach(ws, s.p.defs.map((d) => d.f).filter(Boolean));
    if (!roots.size) return;
    for (const g of files) {
        if (!g.text.includes(s.name)) continue;
        yield;
        types.begin();
        for (const n of members(g).get(s.name) || []) {
            const p = memberOf(ctx, g, n), { parent, field } = g.m.parents.get(n), short = parent.type === 'AssignmentPattern' || !!parent.shorthand;
            if (!p || p.unknown) { if (!roots.outside) put(g, n, { maybe: true, short }); continue; }
            if (![...rootsOf(types, p)].some((id) => roots.has(id))) continue;
            put(g, n, { decl: field === 'key' && parent.type !== 'Property', short });
        }
        if (out.length > most) return;
    }
}

/** What js/modules.js goes by, from the files as they are here. */
export function projectOf(ws) {
    const read = (file) => { const f = ws.file(file); return f ? f.text : null; }, pathsOf = (set) => [...(set || [])];
    return {
        read, key: (f) => ws.key(slashes(f)), root: ws.root, left: 0,
        files: () => ws.scripts, all: () => ws.list, has: (file) => !!ws.file(file), defined: () => [],
        resolve: (from, source) => { const f = ws.file(from), r = f && ws.resolve(f, source); return (r && r.file) || ''; },
        imports: (file) => { const f = ws.file(file); return f ? f.facts.sources.map((s) => ws.resolve(f, s).file).filter(Boolean) : []; },
        importers: (file) => pathsOf(ws.users.get(ws.key(slashes(file)))),
        having: (word) => ws.scripts.filter((p) => { const f = ws.file(p); return f && f.text.includes(word); }),
        pages: async () => ws.list.filter((p) => /\.html?$/i.test(p)).slice(0, 500),
    };
}

/** Another name for what stands at an offset, in all files: a plan { title, changes, unsure, refused }. `pause` is a promise between files. */
export async function renamed(ctx, f, pos, to, { pause = async () => {} } = {}) {
    const { ws, types } = ctx, project = projectOf(ws), s = symbolAt(ctx, f, pos);
    if (!s || s.k !== 'member') {
        if (s && s.k === 'path') return { title: `Rename ${s.name}`, changes: [], unsure: [], refused: 'This names a file' };
        return rename(project, f.path, { at: pos, to });
    }
    return planned(`Rename ${s.name} to ${to}`, project, async (plan, files) => {
        checkName(to);
        if (to === s.name) refuse(`It is ${to} already`);
        if (s.unknown) refuse(`${s.name} is a member of what cannot be told from the code: which others are the same is not known`);
        const roots = rootsOf(types, s.p);
        if (roots.outside) refuse(`${s.name} is not of this folder: ${s.p.w ? s.p.w.path || s.p.w.of : 'what it is made from'} has it`);
        if (roots.open) refuse(`${s.name} may be of a class that is not of this folder`);
        if (!roots.size) refuse(`Where ${s.name} is from is not known`);
        const owner = s.p.owner && types.members({ k: s.p.isStatic ? 'class' : 'this', f: s.p.f, node: s.p.owner });
        if (owner && owner.has(to)) refuse(`${to} is there already`);
        const uses = [];
        for (const _ of references(ctx, s, uses)) await pause(_);
        // Words in texts and comments that are the same are told of, where the member is used.
        const sure = uses.filter((u) => !u.maybe), touched = new Map(sure.map((u) => [u.f.key, u.f]));
        for (const u of sure) { const d = await files.open(u.f.path); d.add(u.start, u.end, u.short ? `${to}: ${s.name}` : to); }
        const unsure = (g, at, why) => { if (plan.unsure.length < 300) plan.unsure.push(doubt({ file: g.path, text: g.text }, at, why)); };
        for (const u of uses) if (u.maybe) unsure(u.f, u.start, `whose ${s.name} this is cannot be told`);
        for (const g of touched.values()) for (const t of g.m.ast.tokens) if (t.type === 'string' && t.value.slice(1, -1) === s.name) unsure(g, t.start, 'a text is the same word');
    });
}
