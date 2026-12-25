// lib/diagram/from-code/modules.js — which file imports which.

import { circles, clip, many, named, near, specOf } from './clip.js';
import { CPP, HEADER, isCode } from './languages.js';
import { Project } from './project.js';

const OUTER = 'from outside/';
const stem = (path) => path.split('/').pop().replace(/\.\w+$/, '').toLowerCase();

/** The sources of C and C++ that write out what a header they include declares, by name: box.cpp and box_win32.cpp for box.h. */
function bodies(links) {
    const out = new Map();
    for (const l of links) {
        if (!CPP.test(l.from) || HEADER.test(l.from) || !HEADER.test(l.to)) continue;
        const own = stem(l.from), h = stem(l.to), had = out.get(l.from);
        if ((own === h || own.startsWith(`${h}_`)) && (!had || h.length > stem(had).length)) out.set(l.from, l.to);
    }
    return out;
}

/**
 * The imports of a Project as facts: `links` { from, to, soft, kind, line, mark }, `missing`, `outer` (a package's
 * name -> the files that use it), and what follows from those: `circles` and `entries`.
 */
export function importsAmong(p, { types = true } = {}) {
    const files = new Set(p.files), links = [], missing = [], outer = new Map();
    for (const path of p.files) {
        const seen = new Map();
        for (const i of p.imports(path)) {
            if (i.kind === 'type' && !types) continue;
            const to = p.resolve(i.from, path);
            if (to.missing) { missing.push({ from: path, to: to.missing, line: i.line + 1 }); continue; }
            if (to.folder) continue;
            if (to.package) { if (!outer.has(to.package)) outer.set(to.package, new Set()); outer.get(to.package).add(path); continue; }
            if (to.file === path || !files.has(to.file) || !isCode(to.file)) continue;
            // One link for a file and another, whatever is imported how often; it is soft while all are.
            // A `mod` line of Rust says that a file is there and uses nothing of it.
            const soft = i.kind === 'lazy' || i.kind === 'worker' || i.kind === 'type' || i.kind === 'mod', had = seen.get(to.file);
            if (had) { if (had.soft && !soft) Object.assign(had, { soft, kind: i.kind, line: i.line + 1 }); continue; }
            const l = { from: path, to: to.file, soft, kind: i.kind, line: i.line + 1 };
            seen.set(to.file, l); links.push(l);
        }
    }
    return follows(p.files, { links, missing, outer });
}
/** The same facts for some of the files alone. */
export function importsWithin(files, g) {
    const some = new Set(files), outer = new Map();
    for (const [name, users] of g.outer) { const own = new Set([...users].filter((u) => some.has(u))); if (own.size) outer.set(name, own); }
    return follows(files, { links: g.links.filter((l) => l.kind !== 'body' && some.has(l.from) && some.has(l.to)).map((l) => ({ ...l })), missing: g.missing.filter((m) => some.has(m.from)), outer });
}
function follows(files, { links, missing, outer }) {
    // What a header of C++ declares is written in the file of its name: whoever includes the one uses the other.
    for (const [path, header] of bodies(links)) links.push({ from: header, to: path, soft: true, kind: 'body', line: 1 });
    const round = circles(files, links.filter((l) => !l.soft)), ring = new Map();
    round.forEach((c, k) => c.forEach((id) => ring.set(id, k)));
    const reached = new Set(), leads = new Set();
    for (const l of links) { l.mark = !l.soft && ring.has(l.from) && ring.get(l.from) === ring.get(l.to); reached.add(l.to); leads.add(l.from); }
    return { links, missing, outer, circles: round, entries: files.filter((f) => !reached.has(f) && leads.has(f)) };
}

/**
 * The imports of a project as a spec. Options: `max` nodes, `within` a folder, `focus` a file
 * with those `depth` links from it (`way`: 'in', 'out', 'both'), `packages` true shows those from
 * outside, `types` false leaves out imports of types only, and Project's `ignore`, `alias`, `tests`.
 * `from` may be a Project, and `known` what importsAmong() gave for it before.
 * `facts` has the circles, all links with their lines, the files nothing imports, and imports that lead nowhere.
 * Among the links of `facts` is one of kind 'body' from a header of C++ to the file that has what it declares; it is not drawn.
 */
export function modules(from, { max = 36, edges, within = '', among = null, focus = null, depth = 1, way = 'both', packages = false, types = true, title, direction = 'right', known = null, ...o } = {}) {
    const p = from instanceof Project ? from : new Project(from, o), { links, missing, outer, circles: round, entries } = known || importsAmong(p, { types }), notes = [...p.notes], drawn = links.filter((l) => l.kind !== 'body');

    let items = p.files, use = drawn, keep = [];
    if (focus) {
        keep = named(p.files, focus, 'file').slice(0, 4);
        const got = near(keep, links, depth, way);
        items = p.files.filter((f) => got.has(f)); use = drawn.filter((l) => got.has(l.from) && got.has(l.to));
    }
    if (packages) {
        const some = new Set(items);
        items = items.slice(); use = use.slice();
        for (const [name, users] of outer) {
            const at = [...users].filter((u) => some.has(u)), id = OUTER + name.replace(/\//g, ' ');
            if (at.length) items.push(id);
            for (const u of at) use.push({ from: u, to: id, kind: 'package' });
        }
    } else if (outer.size) notes.push(`${many(outer.size, ['package', 'packages'])} from outside ${outer.size === 1 ? 'is' : 'are'} not shown: ${[...outer.keys()].slice(0, 6).join(', ')}${outer.size > 6 ? '...' : ''}.`);
    if (missing.length) notes.push(`${many(missing.length, ['import leads', 'imports lead'])} to no file, as "${missing[0].to}" in ${missing[0].from}.`);
    const first = new Set(entries), c = clip(items, use, { max, ...(edges ? { edges } : {}), within, among, keep, hubs: !focus });
    const softs = new Set(drawn.filter((l) => l.soft).map((l) => l.kind)), words = [[['lazy', 'worker'], 'loaded when needed'], [['type'], 'types only'], [['mod'], 'only declares it as its module']].filter(([k]) => k.some((q) => softs.has(q))).map(([, w]) => w);
    return specOf(c, {
        says: { count: 'more imports', soft: words.join(', or '), mark: 'part of a circle of imports', fills: [{ fill: 'green', label: 'nothing imports it' }] },
        direction, notes, focus: keep, title: title ?? `${p.src.name ? `${p.src.name}: ` : ''}${focus ? `imports round ${keep[0].split('/').pop()}` : `imports of ${many(p.files.length, ['file', 'files'])}`}${within ? ` in ${within}` : ''}`,
        node: (q) => (q.path.startsWith(OUTER) ? { shape: 'pill', tone: 'purple' } : { tone: first.has(q.path) ? 'green' : 'plain' }),
        facts: { circles: round, links, entries, missing, packages: new Map([...outer].map(([n, u]) => [n, u.size])) },
    });
}
