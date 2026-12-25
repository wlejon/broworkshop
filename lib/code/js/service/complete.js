// complete.js — what can stand at a place: members after a dot, names in reach, files and exports in an
// import, the keys an object is to have; and names of other files, which come with their import. And the
// mending of problems: that same import, one that is not used taken out.
//
//   complete(ctx, f, pos)      // { items: [{ label, kind, sort, about(), more, from, insert }], partial }
//   actions(ctx, f, problems)  // [{ title, edits: [{ from, to, text }], problem }]

import { walk } from '../parse.js';
import { aboutBinding, aboutGlobal, aboutMember } from './describe.js';
import { ELSEWHERE } from './std.js';
import { isScript, sourceTo } from './workspace.js';
import { WORDS } from './world.js';

const NAME = /[\w$\u0080-\uffff]*$/;
const KIND = { let: 'variable', const: 'constant', var: 'variable', param: 'variable', catch: 'variable', self: 'function', using: 'variable', function: 'function', class: 'class' };

export function complete(ctx, f, pos) {
    const { ws, types } = ctx, { text, m } = f, line = text.slice(text.lastIndexOf('\n', pos - 1) + 1, pos);
    types.begin();
    const path = /(?:\bfrom|\bimport|\bimport\s*\(|\brequire\s*\(|\bnew\s+(?:Shared)?Worker\s*\(|\bURL\s*\(|\baddModule\s*\(|[(,=:[]|^)\s*(['"])((?:\.{0,2}\/|(?=\w*$))[^'"]*)$/.exec(line), imported = /\b(?:from|import|require)\s*\(?\s*['"][^'"]*$/.test(line);
    if (path && (imported || /\//.test(path[2])) && !commented(f, pos)) return paths(ws, f, path[2], pos, imported);
    if (commented(f, pos) || quoted(f, pos)) return null;
    const word = NAME.exec(text.slice(Math.max(0, pos - 200), pos))[0], from = pos - word.length, before = text.slice(Math.max(0, from - 200), from);
    if (/^\d/.test(word)) return null;

    // import { … } from './a.js'
    const open = /\b(?:import|export)\s+(?:[\w$]+\s*,\s*)?\{([^{}'"]*)$/.exec(text.slice(Math.max(0, pos - 3000), from)), close = open && /^[^{}'";]*\}\s*from\s*(['"])([^'"\n]+)\1/.exec(text.slice(pos, pos + 3000));
    if (open) { if (/\bas\s+$/.test(before)) return null; return close ? exportsOf(ctx, f, close[2], new Set([...`${open[1]} ${text.slice(pos, pos + close[0].indexOf('}'))}`.matchAll(/[\w$]+/g)].map((x) => x[0]))) : null; }

    let hit = null;
    // With nothing after the dot, what stands on the next line was taken for the name.
    walk(m.ast, (n) => { if (n.start > from || n.end < from) return false; if (n.type === 'MemberExpression' && !n.computed && n.object.end < from && (n.property.start === from || (!word && n.property.start > from && !text.slice(from, n.property.start).trim()))) hit = n; return true; });
    if (/(?:^|[^.])\??\.\s*#?$/.test(before) && !/\d\.$/.test(before)) return hit ? membersOf(ctx, f, types.of(f, hit.object), hit, pos, from) : null;
    if (/(?:^|[^\w$.])(?:function\*?|class|const|let|var|catch\s*\(|import|enum)\s+$/.test(before) || /\bcatch\s*\($/.test(before)) return null;

    const at = m.at(pos), up = at && at.node.start === from ? m.parents.get(at.node) : null;
    // A name that is being given.
    if (up && at.binding && at.binding.decls.includes(at.node) && !(up.parent.type === 'Property' || up.parent.type === 'AssignmentPattern')) return null;
    const keys = keysAt(ctx, f, pos, from);
    if (keys && keys.only) return keys;
    const all = names(ctx, f, pos, from, word);
    if (keys) all.items.unshift(...keys.items);
    return all;
}

const holds = (list, pos) => { let a = 0, b = list.length - 1; while (a <= b) { const i = (a + b) >> 1, n = list[i]; if (n.end < pos) a = i + 1; else if (n.start >= pos) b = i - 1; else return n; } return null; };
const commented = (f, pos) => { const c = holds(f.m.ast.comments, pos); return !!c && (!c.block || pos < c.end); };
function quoted(f, pos) {
    const t = holds(f.m.ast.tokens, pos);
    if (!t || (t.type !== 'string' && t.type !== 'template' && t.type !== 'regexp')) return false;
    if (t.type !== 'template') return pos < t.end;
    // What stands in ${ } is code.
    let inside = false;
    walk(f.m.ast, (n) => { if (n.start > pos || n.end < pos) return false; if (n.type === 'TemplateLiteral') inside = !(n.expressions || []).some((e) => e.start <= pos && e.end >= pos); return true; });
    return inside;
}

const kindOf = (p) => (p.kind === 'method' ? 'method' : p.kind);

function membersOf(ctx, f, t, node, pos, from) {
    const { types } = ctx;
    if (!t || t.k === 'nil') return { items: [] };
    const own = [], hash = f.text[from - 1] === '#', inClass = t.k === 'this' || t.k === 'class';
    let i = 0;
    for (const [name, p] of types.members(t)) {
        if (p.at && p.at.type === 'Placeholder') continue;
        const secret = name[0] === '#';
        if ((secret && node.object.type !== 'ThisExpression' && !inClass) || (hash && !secret) || !/^#?[\w$\u0080-\uffff]+$/.test(name)) continue;
        // The name that is being written is no member yet.
        if (p.defs && p.defs.length === 1 && p.defs[0].f === f && p.defs[0].start === from) continue;
        own.push({ label: name, kind: kindOf(p), sort: `${name[0] === '_' ? 1 : 0}${p.w && p.w.of && t.k === 'inst' && p.w.of !== t.name ? 1 : 0}${String(i++).padStart(4, '0')}`, about: () => aboutMember(types, p, { short: true }), ...(secret ? { from: hash ? from - 1 : from, insert: name, filter: name.slice(1) } : {}) });
    }
    return { items: own };
}

// The keys that an object is to have, where one is written; and those of what is taken apart.
function keysAt(ctx, f, pos, from) {
    const { types } = ctx, { m, text } = f;
    let o = null;
    walk(m.ast, (n) => { if (n.start > pos || n.end < pos) return false; if (n.start < from && (n.type === 'ObjectExpression' || n.type === 'ObjectPattern')) o = n; else if (n.start < from && n.type === 'BlockStatement') o = null; return true; });
    if (!o) return null;
    const before = text.slice(o.start, from).trimEnd();
    if (!/[{,]$/.test(before) || o.properties.some((p) => p.type === 'Property' && p.value && p.key !== p.value && p.value.type !== 'AssignmentPattern' && p.value.start < from && p.value.end > from)) return null;
    const t = o.type === 'ObjectPattern' ? types.placed(f, o) : types.expected(f, o), had = new Set(o.properties.filter((p) => p.key && p.key.start !== from).map((p) => p.key.name));
    if (!t) return o.type === 'ObjectPattern' ? { items: [], only: true } : null;
    const items = [...types.members(t)].filter(([name, p]) => !had.has(name) && /^[\w$]+$/.test(name) && !(p.w && p.w.kind === 'method' && t.k === 'inst')).map(([name, p], i) => ({ label: name, kind: 'property', sort: `0${String(i).padStart(4, '0')}`, about: () => aboutMember(types, p, { short: true }), ...(o.type === 'ObjectExpression' && !/^\s*:/.test(text.slice(pos)) ? { insert: `${name}: ` } : {}) }));
    return { items, only: o.type === 'ObjectPattern' };
}

/** The innermost scope at an offset. */
export function scopeAt(m, pos) {
    let best = m.top;
    for (const s of m.scopes) if (s.node.start <= pos && s.node.end >= pos && s.node.end - s.node.start <= best.node.end - best.node.start && (s.kind !== 'function' || !s.node.params || pos > s.node.start)) best = s;
    return best;
}

function names(ctx, f, pos, from, word) {
    const { ws, types, world } = ctx, { m } = f, seen = new Set(), items = [], app = ws.app(f.path);
    let depth = 0;
    for (let s = scopeAt(m, pos); s; s = s.parent, depth++) for (const b of s.names.values()) {
        if (seen.has(b.name) || !b.name || (b.decls.length === 1 && b.decls[0].start === from)) continue;
        seen.add(b.name);
        const kind = b.kind === 'import' ? imported(ws, f, b) : KIND[b.kind] || 'variable';
        items.push({ label: b.name, kind, sort: `1${String(Math.min(depth, 99)).padStart(2, '0')}`, about: () => { const r = b.kind === 'import' ? ws.imported(f, b) : null; return r && r.b ? aboutBinding(types, r.f, r.b, { short: true }) : aboutBinding(types, f, b, { short: true }); } });
    }
    for (const w of WORDS) if (!seen.has(w)) items.push({ label: w, kind: 'keyword', sort: '4' });
    const outside = new Set([...Object.keys(world.globals), ...world.api.roots.keys(), ...(app ? [] : ELSEWHERE)]);
    // There are more than a thousand of them: those that begin so.
    const start = word.slice(0, 2).toLowerCase();
    if (word) for (const name of outside) if (!seen.has(name) && /^[\w$]+$/.test(name) && name.toLowerCase().startsWith(start)) { seen.add(name); items.push({ label: name, kind: world.isClass(name) ? 'class' : world.globals[name] === 'function' ? 'function' : 'variable', sort: name === 'bro' || name === 'document' || name === 'console' || name === 'Math' ? '2' : '5', about: () => aboutGlobal(types, name, { short: true }) }); }
    // Names of other files, with the import that they need.
    if (word.length > 1 && (m.imports.length || m.exports.length || app)) {
        const low = word.toLowerCase();
        let n = 0;
        for (const [name, files] of ws.names) {
            if (n > 200 || seen.has(name) || !name.toLowerCase().startsWith(low[0]) || !name.toLowerCase().includes(low.slice(0, 2))) continue;
            for (const path of nearby(ws, f, files, app).slice(0, 3)) {
                const source = sourceFor(ws, f, path);
                if (!source) continue;
                n++;
                items.push({ label: name, kind: /^[A-Z][a-z]/.test(name) ? 'class' : 'function', sort: `6${source.length > 99 ? 99 : String(source.length).padStart(2, '0')}`, detail: source, more: () => addImport(f, name, source), about: () => { const g = ws.file(path), r = g && ws.exported(g, name); return r && r.b ? aboutBinding(types, r.f, r.b, { short: true }) : ''; } });
            }
        }
    }
    return { items, partial: word.length < 2 || !ws.known };
}

const imported = (ws, f, b) => { const r = ws.imported(f, b); return !r ? 'variable' : r.all || r.builtin ? 'module' : r.b ? KIND[r.b.kind] || 'variable' : 'variable'; };

// Of files that export a name, those that a file could take it from: of its own app or library.
function nearby(ws, f, files, app) {
    const key = ws.key(f.path), roots = app ? [app.dir, app.lib, ...Object.values(app.mounts)] : [ws.root], library = !app && ws.root ? ws.root : '';
    return [...files].filter((p) => ws.key(p) !== key && !/(?:^|\/)tests?\//.test(p) && (roots.some((r) => r && ws.key(p).startsWith(`${ws.key(r)}/`)) || (library && ws.key(p).startsWith(`${ws.key(library)}/`)))).sort((a, b) => near(f.path, b) - near(f.path, a) || a.length - b.length);
}
const near = (a, b) => { const x = a.split('/'), y = b.split('/'); let n = 0; while (n < x.length && x[n] === y[n]) n++; return n; };

/** What an import of a file is to say, as the file's other imports do: './a.js', '/lib/a.js', or '' when it cannot be reached. */
export function sourceFor(ws, f, path) {
    const app = ws.app(f.path), inside = (dir, p) => !!dir && ws.key(p).startsWith(`${ws.key(dir)}/`), rel = sourceTo(f.path, path);
    if (app && inside(app.dir, path) && inside(app.dir, f.path)) return f.facts.sources.some((s) => s.startsWith('/app/')) && rel.startsWith('../') ? `/app/${path.slice(app.dir.length + 1)}` : rel;
    if (app && inside(app.lib, path)) return `/lib/${path.slice(app.lib.length + 1)}`;
    if (app) for (const [name, dir] of Object.entries(app.mounts)) if (inside(dir, path)) return `/${name}/${path.slice(dir.length + 1)}`;
    if (app) return '';
    // In a library: from the same part of it by the way there, from others from the top, as `/lib/…` is found by the folders above.
    const top = f.facts.sources.find((s) => /^\/[\w-]+\//.test(s)), mount = top && top.split('/')[1], at = mount && f.path.lastIndexOf(`/${mount}/`);
    if (at >= 0 && mount && path.startsWith(`${f.path.slice(0, at)}/${mount}/`) && (rel.startsWith('../../') || rel.split('/').length > 4 || path.slice(at).split('/')[2] !== f.path.slice(at).split('/')[2])) return path.slice(at);
    return rel;
}

/** The edits that import a name: into an import of that file, or as a new line after the last one. */
export function addImport(f, name, source) {
    const { m, text } = f, there = m.imports.find((n) => n.source.value === source && n.specifiers.some((s) => s.type === 'ImportSpecifier'));
    if (there) {
        const specs = there.specifiers.filter((s) => s.type === 'ImportSpecifier'), called = (s) => s.imported.name ?? s.imported.value;
        const sorted = specs.every((s, i) => !i || called(specs[i - 1]).toLowerCase() <= called(s).toLowerCase()), next = sorted ? specs.find((s) => called(s).toLowerCase() > name.toLowerCase()) : null;
        if (next) return [{ from: next.start, to: next.start, text: `${name}, ` }];
        const { end } = specs[specs.length - 1];
        return [{ from: end, to: end, text: `, ${name}` }];
    }
    const { imports } = m, mark = imports.length && text[imports[0].source.start] === '"' ? '"' : "'", semi = !imports.length || text[imports[0].end - 1] === ';' ? ';' : '', line = `import { ${name} } from ${mark}${source}${mark}${semi}`;
    if (imports.length) { const { end } = imports[imports.length - 1]; return [{ from: end, to: end, text: `\n${line}` }]; }
    // After what the file says of itself.
    let at = text.startsWith('#!') ? text.indexOf('\n') + 1 : 0;
    const [first] = m.ast.body, c = m.ast.comments[0];
    if (c && c.start <= at + 1 && (!first || c.start < first.start)) {
        let { end } = c;
        for (const next of m.ast.comments.slice(1)) if (/^\n?[ \t]*$/.test(text.slice(end, next.start)) && !c.block && (!first || next.start < first.start)) ({ end } = next); else break;
        if (!first || /\n\s*\n/.test(text.slice(end, first.start))) return [{ from: end, to: end, text: `\n\n${line}` }];
        at = 0;
    }
    return [{ from: at, to: at, text: `${line}\n${/^\s*\n/.test(text.slice(at)) ? '' : '\n'}` }];
}

function exportsOf(ctx, f, source, had) {
    const { ws, types } = ctx, r = ws.resolve(f, source);
    if (r.builtin) return { items: [...types.members({ k: 'mod', name: r.builtin })].filter(([n]) => !had.has(n)).map(([label, p]) => ({ label, kind: kindOf(p), about: () => aboutMember(types, p, { short: true }) })) };
    const g = r.file && ws.file(r.file);
    if (!g) return { items: [] };
    return { items: [...ws.allExports(g).keys()].filter((n) => !had.has(n) && n !== 'default').map((label) => { const e = ws.exported(g, label); return { label, kind: e && e.b ? KIND[e.b.kind] || 'variable' : 'variable', about: () => (e && e.b ? aboutBinding(types, e.f, e.b, { short: true }) : '') }; }) };
}

function paths(ws, f, typed, pos, imported) {
    const cut = typed.lastIndexOf('/') + 1, dir = typed.slice(0, cut), part = typed.slice(cut), app = ws.app(f.path), word = NAME.exec(part)[0], items = [];
    const add = (label, kind, sort) => { if (label.toLowerCase().startsWith(part.toLowerCase())) items.push({ label, kind, sort, from: pos - part.length, insert: label, filter: label.slice(part.length - word.length) }); };
    if (!dir) { if (imported) { for (const b of ws.builtins) if (!b.startsWith('node:')) add(b, 'module', '3'); for (const s of ['./', '../', ...(app ? ['/app/', '/lib/'] : [])]) add(s, 'folder', '1'); } return { items, partial: true }; }
    if (dir === '/') { if (app) for (const name of ['app', ...(app.lib ? ['lib'] : []), ...Object.keys(app.mounts)]) add(`${name}/`, 'folder', '1'); return { items, partial: true }; }
    const probe = ws.resolve(f, `${dir}\0`), to = probe.missing || probe.file || '', at = to.endsWith('/\0') ? to.slice(0, -1) : '', key = ws.key(at), seen = new Set();
    if (at) for (const p of ws.list) {
        if (!ws.key(p).startsWith(key) || p === f.path) continue;
        const rest = p.slice(at.length), i = rest.indexOf('/'), label = i < 0 ? rest : `${rest.slice(0, i)}/`;
        if (seen.has(label) || (i < 0 && imported && !isScript(label))) continue;
        seen.add(label);
        add(label, i < 0 ? 'file' : 'folder', i < 0 ? '1' : '2');
    }
    return { items, partial: true };
}

// ── Mending ─────────────────────────────────────────────────────────────────

export function actions(ctx, f, problems) {
    const { ws } = ctx, out = [], app = ws.app(f.path);
    for (const d of problems) {
        if (d.code === 'no-name' && d.data) {
            const files = ws.names.get(d.data.name);
            const own = files ? nearby(ws, f, files, app).slice(0, 5).map((p) => sourceFor(ws, f, p)).filter(Boolean) : [];
            for (const s of new Set(own)) out.push({ title: `Import ${d.data.name} from ${s}`, edits: addImport(f, d.data.name, s), problem: d });
        } else if (d.code === 'unused-import' && d.data) out.push({ title: d.data.names.length === 1 ? `Take out the import of ${d.data.names[0]}` : 'Take out this import', edits: dropImport(f, d.data.names, d.start), problem: d });
        else if ((d.code === 'no-export' || d.code === 'no-file') && d.data && d.data.near) out.push({ title: `Change it to ${d.data.near}`, edits: [d.code === 'no-file' ? { from: d.start + 1, to: d.end - 1, text: d.data.near } : { from: d.start, to: d.end, text: d.data.near }], problem: d });
    }
    const spare = problems.length ? f.m.imports.filter((n) => n.specifiers.length).map((n) => ({ n, names: n.specifiers.filter((s) => { const b = f.m.bindingOf(s.local); return b && !b.refs.length; }).map((s) => s.local.name) })).filter((x) => x.names.length) : [];
    if (spare.length > 1 && problems.some((d) => d.code === 'unused-import')) out.push({ title: 'Take out all imports that are not used', edits: spare.flatMap((x) => dropImport(f, x.names, x.n.start)) });
    return out;
}

/** The edits that leave some names out of the import at an offset, and the whole line when none is left. */
export function dropImport(f, names, at) {
    const { text, m } = f, n = m.imports.find((x) => x.start <= at && x.end >= at), out = new Set(names);
    if (!n) return [];
    const left = n.specifiers.filter((s) => !out.has(s.local.name));
    if (!left.length) { let { end } = n; if (text[end] === '\n') end++; return [{ from: n.start, to: end, text: '' }]; }
    const plain = left.filter((s) => s.type !== 'ImportSpecifier'), braced = left.filter((s) => s.type === 'ImportSpecifier'), first = n.specifiers.filter((s) => s.type === 'ImportSpecifier');
    // Only what goes is touched, so that lines stay as they are.
    if (braced.length && plain.length === n.specifiers.length - first.length) return first.filter((s) => out.has(s.local.name)).map((s) => { const i = first.indexOf(s), next = first[i + 1], kept = first.slice(0, i).reverse().find((x) => !out.has(x.local.name)); return next ? { from: s.start, to: next.start, text: '' } : { from: kept ? kept.end : s.start, to: s.end, text: '' }; }).reduce(joined, []);
    const parts = [...plain.map((s) => text.slice(s.start, s.end)), ...(braced.length ? [`{ ${braced.map((s) => text.slice(s.start, s.end)).join(', ')} }`] : [])];
    return [{ from: n.specifiers[0].type === 'ImportSpecifier' ? text.indexOf('{', n.start) : n.specifiers[0].start, to: text.lastIndexOf('from', n.source.start), text: `${parts.join(', ')} ` }];
}
// Two that touch or lie over another are one.
const joined = (list, e) => { const last = list[list.length - 1]; if (last && e.from <= last.to) { last.to = Math.max(last.to, e.to); last.from = Math.min(last.from, e.from); } else list.push(e); return list; };
