// compare.js — two versions of a folder: which files, imports and functions are new,
// gone or moved, and a picture of both at once.

import { circles, clip, near, specOf } from '/lib/diagram/from-code/clip.js';
import { isTest } from '/lib/diagram/from-code/sources.js';

const plain = (t) => t.replace(/\r\n?/g, '\n');
const SOURCE = /\.(?:[mc]?[jt]sx?|c|cc|cpp|cxx|h|hh|hpp|hxx|inl|mm?|java|cs|go|kt|swift|pyw?|rs|sql|ddl|cmake)$|(?:^|\/)CMakeLists\.txt$/i;
/** The lines that say something: a closing bracket is in every file. */
const rowsOf = (t) => new Set(plain(t).split('\n').map((l) => l.trim()).filter((l) => l.length > 3));

/** How much of two sets of lines is the same, 0 to 1. */
function alike(a, b) {
    if (!a.size || !b.size) return 0;
    let same = 0;
    for (const l of a) if (b.has(l)) same++;
    return (2 * same) / (a.size + b.size);
}

/** Which of the things gone are those that came, by `score(gone, came)`, the most alike first: a Map came -> { from, same }. */
function pairs(gone, came, score, least) {
    const all = [], out = new Map(), used = new Set();
    for (const g of gone) for (const c of came) { const s = score(g, c); if (s >= least) all.push([s, g, c]); }
    for (const [s, g, c] of all.sort((a, b) => b[0] - a[0])) if (!used.has(g) && !out.has(c)) { used.add(g); out.set(c, { from: g, same: s }); }
    return out;
}

/** What was moved among many files is looked for by whole text and by name first; the rest only while that is quick. */
function movedFiles(before, after, gone, came) {
    const out = new Map(), text = (src, p) => plain(src.text(p)), byText = new Map();
    for (const p of gone) { const t = text(before.src, p); if (t.length > 20) { if (!byText.has(t)) byText.set(t, []); byText.get(t).push(p); } }
    const used = new Set();
    for (const p of came) { const list = (byText.get(text(after.src, p)) || []).filter((g) => !used.has(g)), g = list.find((q) => q.split('/').pop() === p.split('/').pop()) || list[0]; if (g) { used.add(g); out.set(p, { from: g, same: 1 }); } }
    const g2 = gone.filter((p) => !used.has(p)), c2 = came.filter((p) => !out.has(p)), rows = new Map(), of = (src, p, k) => { if (!rows.has(k + p)) rows.set(k + p, rowsOf(src.text(p))); return rows.get(k + p); }, all = g2.length * c2.length < 40000;
    const score = (g, c) => { const name = g.split('/').pop() === c.split('/').pop(); if (!name && !all) return 0; const s = alike(of(before.src, g, 'a'), of(after.src, c, 'b')); return s < 0.5 ? 0 : Math.min(0.99, s) + (name ? 0.005 : 0); };
    for (const [c, m] of pairs(g2, c2, score, 0.5)) out.set(c, { from: m.from, same: Math.min(0.99, m.same) });
    return out;
}

const sorted = (v) => [...v].sort();

/**
 * What became of `before` (an Atlas) in `after`: `files` { added, gone, changed, moved: [{ from, to, same }] },
 * `links` { added, gone } of imports, `names` { added, gone, moved } of functions, methods and classes, `circles`
 * { made, ended }. A file that was moved is no other file: its imports are compared under its new name.
 */
export function compare(before, after) {
    const take = (a) => a.among('').concat([...a.src.files.keys()].filter((p) => SOURCE.test(p) && (a.tests || !isTest(p)))), A = new Set(take(before)), B = new Set(take(after));
    const gone = sorted([...A].filter((p) => !B.has(p))), came = sorted([...B].filter((p) => !A.has(p))), moves = movedFiles(before, after, gone, came), now = new Map([...moves].map(([to, { from }]) => [from, to])), here = (p) => now.get(p) || p;
    const files = {
        added: came.filter((p) => !moves.has(p)), gone: gone.filter((p) => !now.has(p)),
        changed: sorted([...B].filter((p) => A.has(p) && plain(before.src.text(p)) !== plain(after.src.text(p)))), moved: [...moves].map(([to, m]) => ({ from: m.from, to, same: m.same })).sort((a, b) => (a.to < b.to ? -1 : 1)),
    };
    const key = (l) => `${l.from}\n${l.to}`, was = new Map(before.importing.map((l) => ({ ...l, from: here(l.from), to: here(l.to), old: l })).map((l) => [key(l), l])), is = new Map(after.importing.map((l) => [key(l), l]));
    const links = { added: [...is.values()].filter((l) => !was.has(key(l))), gone: [...was.values()].filter((l) => !is.has(key(l))) };

    // A thing is the same one when it has its name in the same file, wherever that file is now.
    const things = (a, at) => { const m = new Map(); for (const s of a.symbols) if (s.picture === 'calls' || s.picture === 'classes') m.set(`${s.kind}\n${at(s.file)}\n${s.of || ''}\n${s.name}`, s); return m; };
    const t0 = things(before, here), t1 = things(after, (p) => p), lost = [...t0].filter(([k]) => !t1.has(k)).map(([, s]) => s), found = [...t1].filter(([k]) => !t0.has(k)).map(([, s]) => s);
    // One that left a file and turned up in another under its name was moved. Of names that many have only one with the same class counts.
    const byName = new Map();
    for (const s of lost) { const k = `${s.kind}\n${s.name}`; if (!byName.has(k)) byName.set(k, []); byName.get(k).push(s); }
    const moved = [], left = new Set(lost), fresh = [];
    for (const s of found) {
        const list = (byName.get(`${s.kind}\n${s.name}`) || []).filter((g) => left.has(g) && (s.kind !== 'method' || g.of === s.of)), g = list.find((q) => q.of === s.of) || (list.length === 1 ? list[0] : null);
        if (g) { left.delete(g); moved.push({ from: g, to: s }); } else fresh.push(s);
    }
    const ring = (c) => sorted(c.map(here)).join('\n'), c0 = new Set(before.graph.circles.map(ring)), c1 = new Set(after.graph.circles.map(ring));
    return {
        before, after, files, links, names: { added: fresh, gone: [...left], moved },
        circles: { made: [...c1].filter((c) => !c0.has(c)).map((c) => c.split('\n')), ended: [...c0].filter((c) => !c1.has(c)).map((c) => c.split('\n')) },
    };
}

/** Whether nothing differs that is looked at. */
export const same = (c) => !c.files.added.length && !c.files.gone.length && !c.files.changed.length && !c.files.moved.length;

/**
 * Both versions as one spec of modules: new files green, gone ones red, moved purple, changed amber, and with
 * them the files they are joined to; imports that are new green, those gone red and dashed. `within`, `among`, `max` as in the
 * other pictures; `all` true shows what did not change too.
 */
export function comparison(c, { within = '', among = null, max = 36, all = false } = {}) {
    const state = new Map(), moves = new Map(c.files.moved.map((m) => [m.to, m]));
    for (const [list, s] of [[c.files.changed, 'changed'], [c.files.added, 'added'], [c.files.gone, 'gone'], [c.files.moved.map((m) => m.to), 'moved']]) for (const p of list) state.set(p, s);
    const fresh = new Set(c.links.added), links = [...c.after.importing.map((l) => ({ from: l.from, to: l.to, kind: fresh.has(l) ? 'added' : 'same', soft: l.soft })), ...c.links.gone.map((l) => ({ from: l.from, to: l.to, kind: 'gone', soft: l.soft }))];
    let items = [...new Set([...(c.after.project ? c.after.project.files : []), ...state.keys(), ...links.flatMap((l) => [l.from, l.to])])];
    const ends = links.filter((l) => l.kind !== 'same').flatMap((l) => [l.from, l.to]), core = new Set([...state.keys(), ...ends]);
    if (!all && core.size) { const round = core.size <= max / 3 ? near(core, links) : core; items = items.filter((p) => round.has(p)); }
    if (!items.length) throw new Error('codemap: there is no code in either version');
    const some = new Set(items), use = links.filter((l) => some.has(l.from) && some.has(l.to)), inside = within && !items.some((p) => p === within || p.startsWith(`${within}/`)) ? '' : within;
    // The changed ones first: of what does not fit they are what stays.
    const cl = clip(items, use, { max, within: inside, among, keep: core.size <= max / 2 ? [...core] : [], hubs: false }), sums = new Map(cl.cells.map((q) => [q.id, { added: 0, gone: 0, changed: 0, moved: 0 }]));
    for (const [p, s] of state) { const q = cl.of.get(p); if (q) sums.get(q.id)[s]++; }
    const TONE = { added: 'green', gone: 'red', moved: 'purple', changed: 'amber' }, WORD = { added: 'new', gone: 'gone', moved: 'moved', changed: 'changed' };
    const spec = specOf(cl, {
        title: `${c.before.src.name} -> ${c.after.src.name}`, says: { count: 'more imports' },
        node: (q) => { const s = state.get(q.path), m = moves.get(q.path); return { tone: TONE[s] || 'plain', ...(s === 'gone' ? { dashed: true } : {}), detail: m ? `was ${m.from}${m.same < 1 ? `, ${Math.round(m.same * 100)}% the same` : ''}` : WORD[s] || '' }; },
        edge: (l) => { const only = l.kinds.size === 1 ? [...l.kinds.keys()][0] : ''; return only === 'added' ? { tone: 'green', line: 'solid' } : only === 'gone' ? { tone: 'red', line: 'dashed' } : { line: 'solid' }; },
        facts: { state },
    });
    // A folder says how many of each are in it, and takes the colour when they are all alike.
    spec.nodes = spec.nodes.map((n) => {
        const q = sums.get(n.id), kinds = Object.keys(q).filter((k) => q[k]);
        if (!kinds.length || !(n.id.endsWith('/') || n.rest)) return n;
        const n2 = { ...n, detail: [n.detail, kinds.map((k) => `${q[k]} ${WORD[k]}`).join(', ')].filter(Boolean).join(': ') };
        return kinds.length === 1 && q[kinds[0]] === n.holds ? { ...n2, tone: TONE[kinds[0]] } : n2;
    });
    const has = (t) => spec.nodes.some((n) => n.tone === t);
    spec.legend = [...['added', 'gone', 'moved', 'changed'].filter((k) => has(TONE[k])).map((k) => ({ label: WORD[k], fill: TONE[k] })), ...(spec.edges.some((e) => e.tone === 'green') ? [{ label: 'new import', tone: 'green' }] : []), ...(spec.edges.some((e) => e.tone === 'red') ? [{ label: 'import that is gone', tone: 'red', line: 'dashed' }] : []), ...spec.legend.filter((l) => /^(?:thicker|a number)/.test(l.label))];
    const rounds = circles(items, use.filter((l) => l.kind !== 'gone' && !l.soft)).length;
    if (c.circles.made.length || c.circles.ended.length) spec.problems.push({ what: `${c.circles.made.length} circles of imports are new and ${c.circles.ended.length} are gone; ${rounds} are among these files.`, remedy: '', severity: 'note' });
    return spec;
}
