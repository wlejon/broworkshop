// split.js — a file taken apart: which of what it declares belongs together, and several
// new files made of it at once, with what each has to import. What one moveSymbol() after the other would
// refuse, a variable and all that change it say, goes here as long as they go together.

import { declared, doing, functionOf } from './scope.js';
import { afterLine, applied, doubt, Files, line, lineStart, nameOfFile, planned, refuse, Refusal } from './refactor.js';
import { direct, exportsOf, leadOf, left, Lists, sourceFor } from './modules.js';
import { folderOf, relativeSource } from './project.js';
import { walk } from './parse.js';

const inner = (s) => (s.type === 'ExportNamedDeclaration' && s.declaration ? s.declaration : s);
const inside = (n, s) => n.start >= s.start && n.end <= s.end;

// What a file declares at its top: [{ s, names, bindings, from, end, lines }], and a way from a node to it.
function piecesOf(d) {
    const { m, text } = d, all = [];
    for (const s of m.ast.body) {
        const what = inner(s), names = /^(?:Function|Class|Variable)Declaration$/.test(what.type) ? declared(what).map((n) => n.name) : [];
        if (!names.length) continue;
        const from = leadOf(d, s), end = afterLine(text, s.end);
        all.push({ s, names, bindings: names.map((n) => m.top.names.get(n)), from, end, lines: text.slice(from, end).split('\n').length });
    }
    return all;
}

const RULE = /^(?:\/\/|\/\*+)[ \t]*[─━═=*#-]{2,}[ \t]*([^\n]*?)[ \t]*[─━═=*#-]*[ \t]*(?:\*\/)?$/;

// Comments that head a part of the file, as `// ── Name ──` does: [{ title, start, end }].
const headings = ({ m, text }) => m.ast.comments.map((c) => ({ title: (RULE.exec(text.slice(c.start, c.end)) || [])[1], start: c.start, end: c.end })).filter((c) => c.title && !text.slice(lineStart(text, c.start), c.start).trim());

/**
 * What belongs together in a file: { groups: [{ title, to, names, lines, uses }], by }, `to` a file it could go to, `uses` the titles of
 * the groups it needs, `by` 'headings' where comments part the file, else 'use': what only one thing uses is with it, and what is changed is with
 * all that change it. Or { refused }.
 */
export async function groupsOf(project, file, { most = 6 } = {}) {
    let d;
    try { d = await new Files(project).open(file); } catch (e) { if (e instanceof Refusal) return { refused: e.message, groups: [] }; throw e; }
    const { m } = d, pieces = piecesOf(d), heads = headings(d), at = new Map(), of = (n) => pieces.find((p) => inside(n, p.s));
    // Which piece uses which.
    const links = [];
    for (const p of pieces) for (const v of p.bindings) for (const r of v.refs) { const q = of(r.node); if (q && q !== p) links.push({ from: q, to: p, write: r.write }); }
    let sets, by = 'use';
    if (heads.length > 1) {
        by = 'headings';
        sets = [{ title: '', own: pieces.filter((p) => p.s.start < heads[0].start) }, ...heads.map((h, i) => ({ title: h.title, own: pieces.filter((p) => p.s.start > h.start && (!heads[i + 1] || p.s.start < heads[i + 1].start)) }))].filter((g) => g.own.length);
    } else {
        for (const p of pieces) at.set(p, { title: '', own: [p] });
        const join = (a, b) => { const x = at.get(a), y = at.get(b); if (x === y) return; x.own.push(...y.own); for (const p of y.own) at.set(p, x); };
        for (const l of links) if (l.write) join(l.from, l.to);
        for (const p of pieces) { const users = new Set(links.filter((l) => l.to === p).map((l) => l.from)); if (users.size === 1 && !p.bindings.some((v) => exportsOf(m, v).length)) join([...users][0], p); }
        const size = (g) => g.own.reduce((n, p) => n + p.lines, 0), between = (a, b) => links.filter((l) => (a.own.includes(l.from) && b.own.includes(l.to)) || (b.own.includes(l.from) && a.own.includes(l.to))).length;
        for (;;) {
            sets = [...new Set(at.values())].sort((a, b) => size(a) - size(b));
            if (sets.length <= Math.max(1, most)) break;
            const [small, ...rest] = sets, near = rest.map((g) => [between(small, g), g]).sort((a, b) => b[0] - a[0])[0][1];
            join(near.own[0], small.own[0]);
        }
    }
    for (const g of sets) g.own.sort((a, b) => a.s.start - b.s.start);
    sets.sort((a, b) => a.own[0].s.start - b.own[0].s.start);
    const taken = new Set([nameOfFile(file)]), group = new Map(sets.flatMap((g) => g.own.map((p) => [p, g])));
    for (const g of sets) {
        const shown = g.own.filter((p) => p.bindings.some((v) => exportsOf(m, v).length)), main = (shown.length ? shown : g.own).slice().sort((a, b) => b.lines - a.lines)[0];
        g.title ||= main.names[0];
        const base = g.title.replace(/([a-z\d])([A-Z])/g, '$1-$2').toLowerCase().replace(/[^a-z\d]+/g, '-').replace(/^-|-$/g, '').split('-').slice(0, 4).join('-') || 'part';
        for (let k = 1; !g.to || taken.has(g.to) || project.has(`${folderOf(file)}/${g.to}`); k++) g.to = `${base}${k > 1 ? k : ''}.js`;
        taken.add(g.to);
    }
    return { by, groups: sets.map((g) => ({ title: g.title, to: `${folderOf(file)}/${g.to}`, names: g.own.flatMap((p) => p.names), lines: g.own.reduce((n, p) => n + p.lines, 0), uses: [...new Set(links.filter((l) => group.get(l.from) === g && group.get(l.to) !== g).map((l) => group.get(l.to).title))] })) };
}

const STAYS = -1;

/**
 * Put parts of a file into new ones: `parts` [{ to, names }]. What each needs is imported there, and who imports
 * the file is changed; with `keep` they are left alone, and the file gives on what went.
 */
export function splitFile(project, file, { parts, keep = false }) {
    return planned(`Split ${nameOfFile(file)}`, project, async (plan, files) => {
        const d = await files.open(file), { m, text } = d, pieces = piecesOf(d), key = (f) => project.key(f), home = new Map();
        if (!m.imports.length && !m.exports.length && !m.stars.length) refuse(`${nameOfFile(file)} imports and exports nothing: its names may be those of a whole page`);
        if (!parts.length) refuse('Into which files?');
        keep ||= !!project.alone;
        const made = parts.map((p) => ({ to: p.to, own: [], imports: new Map() }));
        for (const [i, p] of parts.entries()) {
            if (!/\.m?js$/.test(p.to)) refuse(`${nameOfFile(p.to)} is not a JavaScript file`);
            if (project.has(p.to) || parts.some((q) => q !== p && key(q.to) === key(p.to)) || typeof await Promise.resolve(project.read(p.to)).catch(() => null) === 'string') refuse(`${nameOfFile(p.to)} is there already`);
            for (const name of p.names) {
                const own = pieces.find((x) => x.names.includes(name));
                if (!own) refuse(`${nameOfFile(file)} does not declare ${name} at its top${m.top.names.has(name) ? ' as a statement of its own' : ''}`);
                if (home.has(own) && home.get(own) !== i) refuse(`${name} is to go to two files, or is declared together with something that goes to another`);
                if (own.bindings.some((v) => v.decls.length > 1)) refuse(`${name} is declared more than once`);
                home.set(own, i);
            }
        }
        for (const p of pieces) if (home.has(p)) made[home.get(p)].own.push(p);
        const homeOf = (n) => { const p = pieces.find((x) => inside(n, x.s)); return p && home.has(p) ? home.get(p) : STAYS; }, fileOf = (i) => (i === STAYS ? d.file : made[i].to);

        const lists = new Map(), of = (x) => { if (!lists.has(x)) lists.set(x, new Lists(x, project)); return lists.get(x); };
        const wanted = new Set(), edges = [], opened = new Set(), own = of(d);
        // A name that a file takes from another one, once.
        const take = (i, spec, source, how = 'names') => {
            if (i === STAYS) { const k = `${spec} ${source}`; if (!opened.has(k)) { opened.add(k); own.add(spec, source); } return; }
            const all = made[i].imports;
            if (!all.has(source)) all.set(source, { names: new Set(), first: '', whole: '' });
            const e = all.get(source);
            if (how === 'names') e.names.add(spec); else e[how] = spec;
        };

        // What was imported goes along to where it is used.
        for (const v of m.top.names.values()) {
            if (v.kind !== 'import') continue;
            const { node, spec } = v.from, source = node.source.value, target = project.resolve(d.file, source), users = new Set(v.refs.map((r) => homeOf(r.node)));
            if (users.size && !users.has(STAYS)) own.remove(node, spec);
            for (const i of users) if (i !== STAYS) {
                if (!target && /^[./]/.test(source)) refuse(`${source}, which ${v.name} is from, was not found`);
                const next = target ? sourceFor(project, made[i].to, target, source, target) : source;
                if (spec.type === 'ImportSpecifier') take(i, text.slice(spec.start, spec.end), next); else take(i, v.name, next, spec.type === 'ImportDefaultSpecifier' ? 'first' : 'whole');
            }
        }

        // What one part uses of another, and of what stays.
        for (const p of pieces) for (const v of p.bindings) {
            const from = home.has(p) ? home.get(p) : STAYS;
            for (const r of v.refs) {
                const to = homeOf(r.node);
                if (to === from) continue;
                if (r.spec && r.spec.exported && (r.spec.exported.name ?? r.spec.exported.value) === v.name) continue;       // given on below
                if (r.write) refuse(`Line ${line(d, r.node.start)} changes ${v.name}, which would be in ${nameOfFile(fileOf(from))}: they have to go together`);
                edges.push({ from: to, to: from, load: !r.spec && functionOf(r.scope).kind === 'module', node: r.node, name: v.name });
                const other = from === STAYS ? exportsOf(m, v).find((e) => e.name !== 'default') : null;
                take(to, other && other.name !== v.name ? `${other.name} as ${v.name}` : v.name, from === STAYS ? sourceFor(project, made[to].to, d.file) : sourceFor(project, fileOf(to), made[from].to));
                if (!other) wanted.add(v);
            }
        }
        for (const p of pieces) if (!home.has(p) && p.bindings.some((v) => wanted.has(v))) { if (p.s.type === 'ExportDefaultDeclaration') refuse(`${p.names[0]} cannot be exported by its name`); if (p.s === inner(p.s)) d.add(p.s.start, p.s.start, 'export '); }

        // Files that need each other are fine until one needs the other while it is loaded.
        const reaches = (a, b) => { const seen = new Set([a]), queue = [a]; while (queue.length) { const x = queue.pop(); for (const e of edges) if (e.from === x && !seen.has(e.to)) { if (e.to === b) return true; seen.add(e.to); queue.push(e.to); } } return false; };
        const bad = edges.find((e) => e.load && reaches(e.to, e.from)), ring = edges.find((e) => reaches(e.to, e.from));
        if (bad) refuse(`${nameOfFile(fileOf(bad.from))} and ${nameOfFile(fileOf(bad.to))} would need each other while they are loaded: line ${line(d, bad.node.start)} uses ${bad.name}`);
        if (ring) plan.unsure.push(doubt(d, ring.node.start, `${nameOfFile(fileOf(ring.from))} and ${nameOfFile(fileOf(ring.to))} then import each other`));

        // Who takes it from here takes it from there.
        for (const [i, part] of made.entries()) for (const p of part.own) for (const v of p.bindings) {
            const was = exportsOf(m, v).filter((e) => e.name === v.name);
            if (!was.length) continue;
            wanted.add(v);
            for (const e of was) if (e.spec) own.remove(e.node, e.spec);
            let given = keep;
            for (const u of keep ? [] : await direct(plan, project, files, d.file, v.name)) {
                const x = u.d;
                if (u.kind === 'member' || u.kind === 'star') { given = true; continue; }
                of(x).remove(u.node, u.spec);
                of(x).add(x.text.slice(u.spec.start, u.spec.end), sourceFor(project, x.file, part.to, u.node.source.value, d.file), u.kind === 'import' ? 'import' : 'export');
                if (u.kind === 'import' && m.ast.body.some((n) => n.type === 'ExpressionStatement') && !of(x).of(u.node).specs.length) plan.unsure.push(doubt(x, u.node.start, `this no longer loads ${nameOfFile(file)}, which does something when it is loaded`));
            }
            if (given) own.add(v.name, sourceFor(project, d.file, made[i].to), 'export');
        }

        // The new files.
        const gone = [];
        for (const part of made) {
            let code = '', last = null;
            for (const p of part.own) {
                const edits = [], put = (a, b, t) => edits.push({ from: a - p.from, to: b - p.from, text: t }), out = p.bindings.some((v) => wanted.has(v)), what = inner(p.s);
                if (what !== p.s && !out) put(p.s.start, what.start, ''); else if (what === p.s && out) put(p.s.start, p.s.start, 'export ');
                walk(p.s, (n) => {
                    if (n.type === 'MetaProperty' && n.meta === 'import') refuse(`${p.names[0]} uses import.meta, which is another in another file`);
                    if (n.type !== 'ImportExpression') return;
                    const target = n.source && n.source.type === 'Literal' && project.resolve(d.file, n.source.value);
                    if (!n.source || n.source.type !== 'Literal' || (!target && /^\./.test(n.source.value))) refuse(`${p.names[0]} loads a file while it runs, and which one is not known`);
                    if (target && n.source.value[0] === '.' && folderOf(d.file) !== folderOf(part.to)) put(n.source.start, n.source.end, `'${relativeSource(part.to, target)}'`);
                });
                if (what.type === 'VariableDeclaration' && doing(m, what).acts.length) plan.unsure.push(doubt(d, p.s.start, `this then runs when ${nameOfFile(part.to)} is loaded`));
                code += (last ? (text.slice(last.end, p.from) === '\n' ? '\n' : '\n\n') : '') + applied(text.slice(p.from, p.end), edits);
                last = p;
                gone.push([p.from, p.end + (text[p.end] === '\n' ? 1 : 0)]);
            }
            const head = [...part.imports].flatMap(([source, { names, first, whole }]) => [...(whole ? [`import * as ${whole} from '${source}';`] : []), ...(names.size || first ? [`import ${[first, names.size ? `{ ${[...names].join(', ')} }` : ''].filter(Boolean).join(', ')} from '${source}';`] : [])]);
            files.create(part.to).add(0, 0, `${head.length ? `${head.join('\n')}\n\n` : ''}${code}\n`);
        }
        // Headings with nothing left under them.
        const heads = headings(d), here = m.ast.body.filter((s) => s.type !== 'ImportDeclaration' && !pieces.some((p) => p.s === s && home.has(p)));
        heads.forEach((h, i) => {
            const stop = heads[i + 1] ? heads[i + 1].start : text.length;
            if (here.some((s) => s.start > h.start && s.start < stop) || !pieces.some((p) => p.s.start > h.start && p.s.start < stop)) return;
            gone.push([lineStart(text, h.start), Math.min(afterLine(text, h.end) + 1, text.length)]);
        });
        const cuts = [];
        for (const [a, b] of gone.sort((x, y) => x[0] - y[0])) { const last = cuts[cuts.length - 1]; if (last && !text.slice(last[1], a).trim()) last[1] = Math.max(last[1], b); else cuts.push([a, b]); }
        // One empty line where there were two, before it and after.
        for (const c of cuts) if ((!c[0] || text.slice(c[0] - 2, c[0]) === '\n\n') && text[c[1]] === '\n') c[1]++;
        const end = cuts[cuts.length - 1];
        if (end && end[1] >= text.length && end[0] > 1 && text.slice(end[0] - 2, end[0]) === '\n\n') end[0]--;
        for (const [a, b] of cuts) d.add(a, b, '');
        for (const l of lists.values()) l.done();
        left(plan, project);
        plan.title = `Split ${nameOfFile(file)}: ${made.map((p) => nameOfFile(p.to)).join(', ')}`;
    });
}
