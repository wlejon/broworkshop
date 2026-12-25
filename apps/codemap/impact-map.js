// impact-map.js — what a change touches as a picture: at the left what is changed, then what comes there,
// at the right the tests to run first, the other repositories and the documents. The colour says how sure it is.
//
// It takes what impactOf() gives and answers a spec for lib/diagram, with the places of its boxes.

import { ramp } from './look.js';
import { lasting } from './times.js';

/** So many boxes of a kind; the rest is one that says how many there are. */
const MOST = { changed: 14, way: 10, tests: 12, repos: 5, docs: 5 };
const RIM = { dark: '#7b8496', light: '#8b94a5' }, STEP = { certain: 0, likely: 1, maybe: 3 };
const fileOf = (at) => at.replace(/:\d+$/, ''), lineOf = (at) => Number(/:(\d+)$/.exec(at)?.[1] || 1), last = (p) => p.split('/').pop();

/** `move` makes of a path of the repository one of the folder that is open. */
export function impactMap(i, { theme = 'dark', move = (p) => p } = {}) {
    const fills = ramp(theme), nodes = [], edges = new Map(), groups = [], places = {}, has = new Set(), seen = new Set(), of = new Map();
    const add = (n, at) => { if (has.has(n.id)) return; has.add(n.id); nodes.push({ max: 240, ...n }); if (at) places[n.id] = { file: move(fileOf(at)), line: lineOf(at) }; }, painted = (level) => { seen.add(level); return { fill: fills[STEP[level]], stroke: RIM[theme], ...(level === 'maybe' ? { dashed: true } : {}) }; };
    const join = (from, to, level) => { if (from === to || !has.has(from) || !has.has(to)) return; const key = `${from}\n${to}`, had = edges.get(key); if (had) had.count++; else edges.set(key, { from, to, count: 1, ...(level === 'maybe' ? { line: 'dashed' } : {}) }); };
    const rest = (group, n, what) => { if (n > 0) add({ id: `more ${group}`, label: `${n} more`, detail: what, tone: 'grey', dashed: true, group }); };

    // What is changed, a group for each file; those that no test reaches first, for they want looking at.
    const changed = [...i.changed].sort((a, b) => !!a.tests.length - !!b.tests.length), shown = changed.slice(0, MOST.changed), files = new Map();
    for (const c of shown) { const f = fileOf(c.at); if (!files.has(f)) files.set(f, []); files.get(f).push(c); }
    groups.push({ id: 'changed', label: 'Changed' });
    for (const [f, list] of files) {
        const own = list.length > 1 ? `in ${f}` : 'changed';
        if (list.length > 1) groups.push({ id: own, label: f, parent: 'changed' });
        for (const c of list) { add({ id: move(c.id), label: `${c.name}${c.kind === 'function' || c.kind === 'method' ? '()' : ''}`, detail: [own === 'changed' ? last(f) : '', c.tests.length ? '' : 'no test known'].filter(Boolean).join(', '), group: own, tone: c.tests.length ? 'solid' : 'red' }, c.at); of.set(c.id, move(c.id)); }
    }
    for (const f of i.files) if (!f.things && !f.idle && !f.test && !f.code && nodes.length < MOST.changed + 4 && f.status !== 'D') add({ id: move(f.path), label: last(f.path), detail: 'no code that is followed', group: 'changed', tone: 'grey' }, `${f.path}:1`);
    for (const c of changed.slice(MOST.changed)) of.set(c.id, 'more changed');
    rest('changed', changed.length - shown.length, 'also changed');

    // The way there: those that come nearest, one for each file but the first two of it.
    const way = [], count = new Map();
    for (const r of i.reached) { if (r.id.startsWith('../') || way.length >= MOST.way) continue; const f = fileOf(r.at), n = count.get(f) || 0; if (n < 2) { count.set(f, n + 1); way.push(r); } }
    if (way.length) groups.push({ id: 'way', label: 'Comes there' });
    const name = (id) => { const [, tail] = /^.*\.\w+\/(.+)$/.exec(id) || [0, last(id)]; return tail.replace(/\//g, '.'); };
    for (const r of way) { add({ id: move(r.id), label: r.id.endsWith('/(top level)') ? 'on loading' : `${name(r.id)}()`, detail: `${last(fileOf(r.at))}${r.distance > 1 ? `, ${r.distance} steps` : ''}`, group: 'way', ...painted(r.sure) }, r.at); of.set(r.id, move(r.id)); }
    for (const r of way) join(of.get(r.via) || of.get(r.of), move(r.id), r.sure);
    rest('way', i.reached.filter((r) => !r.id.startsWith('../')).length - way.length, 'also come there');

    // The tests in the order to run them.
    const tests = i.tests.filter((t) => t.sure !== 'maybe'), some = (tests.length ? tests : i.tests).slice(0, MOST.tests);
    if (some.length) groups.push({ id: 'tests', label: tests.length ? 'Run first, in this order' : 'Tests that may have to do with it' });
    some.forEach((t, k) => {
        const id = `test ${t.repo ? `${t.repo} ` : ''}${t.name}`;
        add({ id, label: `${k + 1}. ${t.name}`, detail: `${lasting(t)}${t.failed ? ', failed the last time' : ''}`, group: 'tests', ...painted(t.sure) }, `${t.file}:1`);
        const from = new Set(i.changed.filter((c) => c.tests.includes(t.name)).map((c) => of.get(c.id)));
        for (const f of from) join(f, id, t.sure);
    });
    rest('tests', (tests.length || i.tests.length) - some.length, tests.length ? 'certain or likely too' : 'as unsure');

    if (i.repos.length) groups.push({ id: 'repos', label: 'Other repositories' });
    for (const r of i.repos.slice(0, MOST.repos)) {
        const id = `repository ${r.name}`;
        add({ id, label: r.name, detail: `${r.of} place${r.of === 1 ? '' : 's'}`, shape: 'pill', group: 'repos', ...painted(r.sure) }, r.rows[0] && r.rows[0].at);
        const from = i.reached.filter((q) => q.id.startsWith(`../${r.name}/`)).map((q) => of.get(q.of));
        for (const f of new Set(from)) join(f, id, r.sure);
    }
    const docs = i.docs.filter((d) => d.sure !== 'maybe' && !/^is (?:new|itself)/.test(d.why)).slice(0, MOST.docs);
    if (docs.length) groups.push({ id: 'docs', label: 'Documents to read again' });
    for (const d of docs) add({ id: move(d.path), label: last(d.path), detail: d.why, group: 'docs', ...painted(d.sure) }, `${d.path}:1`);
    // What no line leads to stands to the right of what is changed all the same.
    if (nodes.some((n) => n.group === 'changed' || n.group.startsWith('in '))) for (const id of ['way', 'tests', 'repos', 'docs']) {
        const own = new Set(nodes.filter((n) => n.group === id).map((n) => n.id));
        if (own.size && ![...edges.values()].some((e) => own.has(e.to))) edges.set(id, { from: 'changed', to: id, count: 1, line: 'dashed' });
    }
    if (!nodes.length) add({ id: 'nothing', label: 'Nothing that is followed here', tone: 'grey' });

    const legend = [{ label: 'changed', fill: 'solid' }, { label: 'changed, and no test is known to reach it', fill: 'red' }].filter((l) => nodes.some((n) => n.tone === l.fill)).concat(['certain', 'likely', 'maybe'].filter((l) => seen.has(l)).map((label) => ({ label, fill: fills[STEP[label]], stroke: RIM[theme] })));
    return { spec: { type: 'flow', direction: 'right', title: `What ${i.what} touches`, nodes, edges: [...edges.values()].map(({ count: n, ...e }) => ({ ...e, count: n, ...(n > 1 ? { width: Math.min(4, 1.3 + n * 0.3) } : {}) })), groups: groups.filter((g) => nodes.some((n) => n.group === g.id) || groups.some((q) => q.parent === g.id)), legend, problems: [], facts: { total: i.changed.length + i.reached.length + i.tests.length } }, places };
}
