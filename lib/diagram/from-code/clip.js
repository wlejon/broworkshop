// lib/diagram/from-code/clip.js — few enough things to read, however many there are.
//
// Things have paths. The folders of the paths make a tree, which is opened from
// the top, the fullest folder first, for as long as what is seen stays under
// `max`; a folder still closed is one node that says how much is in it. Links
// between things become links between what is seen, thicker for more. What
// nearly everything uses says so in words instead of with a line from
// everywhere, and of the lines that are still too many the strongest stay.

class Place {
    constructor(path, up) { this.path = path; this.up = up; this.kids = new Map(); this.item = false; this.size = 0; this.deg = 0; }
}

function treeOf(items, links) {
    const root = new Place('', null), leaf = new Map();
    for (const id of items) {
        let d = root, path = '';
        for (const s of id.split('/')) { path = path ? `${path}/${s}` : s; if (!d.kids.has(s)) d.kids.set(s, new Place(path, d)); d = d.kids.get(s); }
        d.item = true; leaf.set(id, d);
    }
    // A thing that is also a folder stands in that folder.
    for (const [id, d] of leaf) if (d.kids.size) { const own = new Place(id, d); own.item = true; d.item = false; d.kids.set('', own); leaf.set(id, own); }
    for (const l of links) for (const end of [l.from, l.to]) { const d = leaf.get(end); if (d) d.deg++; }
    for (const d of leaf.values()) { const { deg } = d; d.size = 1; for (let u = d.up; u; u = u.up) { u.size++; u.deg += deg; } }
    return { root, leaf };
}

/** Past folders that hold nothing but one folder or thing. */
const real = (d) => { while (d.kids.size === 1) [d] = d.kids.values(); return d; };
const kidsOf = (d) => [...d.kids.values()].map(real);
const isFolder = (d) => d.kids.size > 0;

/** Which places are seen: a Set of folders, things, and `{ rest }` for those left over in a folder. */
function open(top, max, keep) {
    const seen = new Set([top]), all = top.size;
    const swap = (d, by) => { seen.delete(d); d.open = true; for (const k of by) seen.add(k); };
    const part = (d, room) => {
        const kids = kidsOf(d).sort((a, b) => !!b.kept - !!a.kept || b.deg - a.deg || b.size - a.size || (a.path < b.path ? -1 : 1)), n = Math.max(room - 1, kids.filter((k) => k.kept).length);
        if (kids.length <= n + 1) return swap(d, kids);
        const over = kids.slice(n), rest = { rest: over, up: d, path: `${d.path}/*`, size: over.reduce((a, k) => a + k.size, 0), kids: new Map() };
        for (const k of over) k.over = rest;
        swap(d, [...kids.slice(0, n), rest]);
    };
    const fits = (d) => seen.size - 1 + d.kids.size <= max;
    if (isFolder(top)) { if (fits(top)) swap(top, kidsOf(top)); else part(top, max); }
    for (const leaf of keep) for (let guard = 0; guard < 60; guard++) {
        let d = leaf;
        while (d && !seen.has(d)) d = d.up;
        if (!d || !isFolder(d)) break;
        if (fits(d)) swap(d, kidsOf(d)); else part(d, Math.max(4, max - seen.size + 1));
    }
    for (;;) {
        const shut = [...seen].filter(isFolder).sort((a, b) => b.size - a.size), next = shut.find(fits);
        if (next) { swap(next, kidsOf(next)); continue; }
        // None goes in whole. The fullest, if it is much of all there is, shows its best connected.
        if (!shut.length || shut[0].size < all / 4 || max - seen.size < 6) return seen;
        part(shut[0], max - seen.size + 1);
    }
}

/**
 * Clips `items` (paths) and `links` ({ from, to, soft, mark, kind }) to what can be read.
 * `within` looks into one folder, what is outside it being its neighbours; `keep` are things
 * that are seen whatever happens; `among` are the only paths of it that are looked at, as those a "9 more"
 * stood for. From `trunk` lines on, those into one group come in through one place. Gives `cells`
 * { id, path, label, size, group, folder, rest, out, hub }, `groups`, `links` { from, to, count, soft, mark,
 * kinds, trunk }, `of` (thing -> cell) and `notes`.
 */
export function clip(items, links, { max = 36, edges = Math.round(max * 1.7), within = '', among = null, keep = [], nest = 2, hubs = true, trunk = 8 } = {}) {
    const { root, leaf } = treeOf(items, links), notes = [];
    within = within.replace(/^\/+|\/+$/g, '');
    const find = (path) => { let d = root; for (const s of path ? path.split('/') : []) { d = d.kids.get(s); if (!d) throw new Error(`diagram: nothing is in "${path}"`); } return d; };
    let start = find(within);
    if (among) {
        // A folder that is only these; what is in them still knows the folders it is really in.
        const some = new Place(within, null), kids = new Set(among.map((p) => find(p.replace(/\/+$/, ''))));
        for (const k of kids) { some.kids.set(k.path, k); some.size += k.size; some.deg += k.deg; }
        start = some;
    }
    const top = real(start), kept = keep.map((id) => leaf.get(id)).filter(Boolean);
    for (const k of kept) for (let d = k; d; d = d.up) d.kept = true;
    const seen = open(top, max, kept), of = new Map(), cells = new Map(), outside = new Map(), base = within ? within.split('/') : among && among.length ? among.map((p) => p.replace(/\/+$/, '').split('/').slice(0, -1)).reduce((a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return a.slice(0, i); }) : [];
    const cellOf = (d, more) => { const id = d.rest || !isFolder(d) ? d.path : `${d.path}/`; if (!cells.has(id)) cells.set(id, { id, path: d.path, size: d.size, folder: isFolder(d), rest: d.rest ? d.rest.length : 0, place: d, hub: 0, ...more }); return cells.get(id); };
    for (const d of seen) cellOf(d);
    for (const [id, l] of leaf) {
        let d = l, inside = false;
        for (let u = l; u; u = u.up) if (u === start || (among && start.kids.get(u.path) === u)) inside = true;
        if (inside) { while (!seen.has(d) && !d.over) d = d.up; of.set(id, cellOf(d.over && !seen.has(d) ? d.over : d)); continue; }
        // Outside: the folder beside those that lead here.
        const p = id.split('/');
        let i = 0;
        while (i < p.length - 1 && p[i] === base[i]) i++;
        outside.set(id, p.slice(0, i + 1).join('/'));
    }
    if (outside.size) {
        const joins = new Map(), size = new Map();
        for (const p of outside.values()) size.set(p, (size.get(p) || 0) + 1);
        for (const l of links) for (const [a, b] of [[l.from, l.to], [l.to, l.from]]) if (outside.has(a) && of.has(b)) joins.set(outside.get(a), (joins.get(outside.get(a)) || 0) + 1);
        const best = [...joins].sort((a, b) => b[1] - a[1]).map(([p]) => p), shown = new Set(best.slice(0, 8));
        for (const [id, p] of outside) {
            if (!shown.has(p)) continue;
            const folder = !leaf.has(p), cid = folder ? `${p}/` : p;
            if (!cells.has(cid)) cells.set(cid, { id: cid, path: p, size: size.get(p), folder, rest: 0, out: true, hub: 0 });
            outside.set(id, null); of.set(id, cells.get(cid));
        }
        if (best.length > 8) notes.push(`${best.length - 8} more folders outside "${within}" are joined to it.`);
    }
    const groups = grouped([...cells.values()], top, nest), some = [...cells.values()];

    // The links between what is seen.
    let sum = new Map();
    for (const l of links) {
        const a = of.get(l.from), b = of.get(l.to);
        if (!a || !b || a === b || (a.out && b.out)) continue;
        const key = `${a.id}\n${b.id}`, q = sum.get(key) || { from: a.id, to: b.id, count: 0, soft: true, mark: false, kinds: new Map() };
        q.count += l.count || 1; q.soft &&= !!l.soft; q.mark ||= !!l.mark; q.kinds.set(l.kind, (q.kinds.get(l.kind) || 0) + 1);
        sum.set(key, q);
    }
    if (hubs && some.length >= 12) {
        const users = new Map();
        for (const l of sum.values()) users.set(l.to, (users.get(l.to) || 0) + 1);
        const best = some.filter((c) => users.get(c.id) >= Math.max(8, some.length * 0.35) && !(c.place && c.place.kept)).sort((a, b) => users.get(b.id) - users.get(a.id)).slice(0, 4);
        for (const c of best) { c.hub = users.get(c.id); sum = new Map([...sum].filter(([, l]) => l.to !== c.id)); }
    }
    let list = [...sum.values()];
    if (list.length > edges) {
        list.sort((a, b) => b.mark - a.mark || b.count - a.count);
        const stay = new Set(), first = new Set();
        // Each keeps the strongest that leaves it and the strongest that reaches it.
        for (const l of list) if (!first.has(`from ${l.from}`) || !first.has(`to ${l.to}`)) { first.add(`from ${l.from}`).add(`to ${l.to}`); stay.add(l); }
        for (const l of list) { if (stay.size >= edges) break; stay.add(l); }
        notes.push(`${list.length - stay.size} of ${list.length} links are left out, the weakest of those between things that have others.`);
        list = list.filter((l) => stay.has(l));
    }
    if (trunk) {
        const up = new Map(groups.map((g) => [g.id, g.parent])), at = new Map(some.map((c) => [c.id, c.group])), chain = (g) => { const out = []; for (; g; g = up.get(g)) out.push(g); return out; }, into = new Map();
        for (const l of list) { const from = chain(at.get(l.from)), g = chain(at.get(l.to)).filter((q) => !from.includes(q)).pop(); if (g) { if (!into.has(g)) into.set(g, []); into.get(g).push(l); } }
        for (const [g, ls] of into) if (ls.length >= trunk) for (const l of ls) l.trunk = g;
    }
    return { cells: some, groups, links: list, of, notes, top: top.path, total: items.length };
}

/** Groups for the opened folders that hold two or more of what is seen, `nest` deep; also names the cells. */
function grouped(cells, top, nest) {
    const chain = (d) => { const out = []; for (let u = d; u && u !== top; u = u.up) if (u.open) out.unshift(u); return out; }, holds = new Map(), groups = new Map();
    for (const c of cells) if (c.place) { c.chain = chain(c.place); for (const u of c.chain) holds.set(u, (holds.get(u) || 0) + 1); }
    const below = (path, dir) => (dir && path.startsWith(`${dir}/`) ? path.slice(dir.length + 1) : path);
    for (const c of cells) {
        let at = null, deep = 0;
        for (const u of c.chain || []) {
            if (deep >= nest || holds.get(u) < 2 || (at && holds.get(at) === holds.get(u))) continue;
            if (!groups.has(u)) groups.set(u, { id: `${u.path}/`, label: below(u.path, at ? at.path : top.path), parent: at ? `${at.path}/` : null });
            at = u; deep++;
        }
        c.group = at ? `${at.path}/` : null;
        c.label = c.out ? c.path : below(c.path, at ? at.path : top.path);
        delete c.chain;
    }
    return [...groups.values()];
}

/** Those within `depth` links of some: `way` is 'out', 'in' or 'both'. */
export function near(ids, links, depth = 1, way = 'both') {
    const next = new Map(), add = (a, b) => { if (!next.has(a)) next.set(a, []); next.get(a).push(b); }, got = new Set(ids);
    for (const l of links) { if (way !== 'in') add(l.from, l.to); if (way !== 'out') add(l.to, l.from); }
    let edge = [...ids];
    for (let k = 0; k < depth; k++) { const more = []; for (const a of edge) for (const b of next.get(a) || []) if (!got.has(b)) { got.add(b); more.push(b); } edge = more; }
    return got;
}

/** The ids a name means: itself, what ends with it, or what it is in; an error that names a few when it is none. */
export function named(ids, what, noun) {
    const list = [...ids], low = String(what).toLowerCase();
    for (const fits of [(id) => id === what, (id) => id.endsWith(`/${what}`), (id) => id.split('/').pop().replace(/\.\w+$/, '') === what, (id) => id.toLowerCase().includes(low)]) { const got = list.filter(fits); if (got.length) return got; }
    throw new Error(`diagram: there is no ${noun} "${what}"; there are ${list.slice(0, 8).join(', ')}${list.length > 8 ? ` and ${list.length - 8} more` : ''}`);
}

/** The circles of a graph: lists of ids that all lead to one another. */
export function circles(ids, links) {
    const next = new Map(ids.map((id) => [id, []])), at = new Map(), low = new Map(), on = new Set(), stack = [], out = [];
    for (const l of links) if (next.has(l.from) && next.has(l.to)) next.get(l.from).push(l.to);
    for (const s of ids) {
        if (at.has(s)) continue;
        const work = [[s, 0]];
        while (work.length) {
            const top = work[work.length - 1], [v, i] = top;
            if (!i) { at.set(v, at.size); low.set(v, at.get(v)); stack.push(v); on.add(v); }
            const w = next.get(v)[i];
            if (w !== undefined) { top[1]++; if (!at.has(w)) work.push([w, 0]); else if (on.has(w)) low.set(v, Math.min(low.get(v), at.get(w))); continue; }
            work.pop();
            if (work.length) { const [u] = work[work.length - 1]; low.set(u, Math.min(low.get(u), low.get(v))); }
            if (low.get(v) !== at.get(v)) continue;
            const c = stack.splice(stack.indexOf(v));
            c.forEach((q) => on.delete(q));
            if (c.length > 1) out.push(c);
        }
    }
    return out;
}

export const many = (n, [one, more]) => `${n} ${n === 1 ? one : more}`;
/** A long path without its first folders. */
export const short = (s, most = 34) => { while (s.length > most && /^(?:…\/)?[^/…]+\/./.test(s.replace(/\/$/, ''))) s = '…/' + s.replace(/^(?:…\/)?[^/…]+\//, ''); return s; };

/**
 * The spec of a clipped graph. `node(cell)` and `edge(link)` give the look of what stands
 * for one thing, `noun` its name for one and for many; `focus` are the things asked about. `says` are the
 * words of the legend: `count` for a thick line, `soft` for a dashed one, `mark` for one in a circle (without
 * it circles are not spoken of), `fills` a list of `{ fill, label }`; only what the picture has is explained.
 */
export function specOf(c, { type = 'flow', direction = 'right', title = '', noun = ['file', 'files'], node = () => ({}), edge = () => ({}), focus = [], notes = [], facts = {}, says = {} } = {}) {
    const asked = new Set(focus.map((id) => c.of.get(id)).filter(Boolean)), name = (p) => { const s = p.replace(/\/$/, '').split('/').pop(); return s === '*' ? 'the rest' : s; };
    const nodes = c.cells.map((q) => {
        // A folder's name ends with a slash, a file's that holds things does not.
        const closed = q.folder || q.rest, label = q.rest ? `${q.rest} more` : short(q.label + (q.folder && !/\.\w+$/.test(q.label) ? '/' : '')), own = closed ? { shape: 'rect', tone: 'grey', dashed: !!q.rest } : node(q);
        const more = q.rest ? q.place.rest.slice().sort((a, b) => b.size - a.size || b.deg - a.deg) : [];
        const detail = [closed && (!q.rest || q.size > q.rest) ? many(q.size, noun) : own.detail, q.hub ? `used by ${q.hub} of these` : '', more.length ? `${more.slice(0, 3).map((k) => name(k.path)).join(', ')}${more.length > 3 ? ' ...' : ''}` : ''].filter(Boolean).join(', ');
        return { id: q.id, label, max: 240, ...(q.group ? { group: q.group } : {}), ...own, ...(q.hub ? { tone: 'amber' } : {}), ...(q.out ? { tone: 'plain', dashed: true } : {}), ...(asked.has(q) ? { tone: 'solid' } : {}), ...(detail ? { detail } : {}), holds: q.size, ...(q.rest ? { rest: more.map((k) => k.path) } : {}) };
    });
    const edges = c.links.map((l) => ({ from: l.from, to: l.to, weight: Math.min(8, l.count), count: l.count, ...(l.count > 1 ? { width: 1.3 + Math.min(2.7, Math.log2(l.count) * 0.45) } : {}), ...(l.soft ? { line: 'dashed' } : {}), ...(l.mark ? { tone: 'red' } : {}), ...(l.trunk ? { trunk: l.trunk } : {}), ...edge(l) }));
    // A circle of folders need not be one of files; where it is not, that is said, for the lines are not red.
    if (says.mark) {
        const ids = nodes.map((n) => n.id), own = (ring) => { const r = new Set(ring); return c.links.filter((l) => r.has(l.from) && r.has(l.to)); }, hard = circles(ids, c.links.filter((l) => !l.soft)), names = (ring) => `${ring.slice(0, 4).map(name).join(', ')}${ring.length > 4 ? ` and ${ring.length - 4} more` : ''}`;
        for (const ring of hard) if (!own(ring).some((l) => l.mark)) notes.push(`${names(ring)} lead to one another, but through different ${noun[1]}: no circle of ${noun[1]} is among them.`);
        for (const ring of circles(ids, c.links)) if (!hard.some((h) => h.every((id) => ring.includes(id)))) notes.push(`${names(ring)} lead to one another only over dashed lines${says.soft ? ` (${says.soft})` : ''}.`);
    }
    const legend = [], width = Math.max(0, ...edges.map((e) => e.width || 0));
    if (says.count && width > 2) legend.push({ label: `thicker: ${says.count}`, width: 3 });
    if (says.soft && edges.some((e) => e.line === 'dashed')) legend.push({ label: says.soft, line: 'dashed' });
    if (says.mark && edges.some((e) => e.tone === 'red')) legend.push({ label: says.mark, tone: 'red' });
    if (c.links.some((l) => l.trunk)) legend.push({ label: 'a number where lines enter a group: so many come in there together' });
    for (const f of says.fills || []) if (nodes.some((n) => n.tone === f.fill)) legend.push(f);
    return { type, direction, title, nodes, edges, legend, groups: c.groups.map(({ parent, ...g }) => (parent ? { ...g, parent } : g)), problems: [...notes, ...c.notes].map((what) => ({ what, remedy: '', severity: 'note' })), facts: { total: c.total, shown: nodes.length, ...facts } };
}
