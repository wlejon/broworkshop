// What the layouts promise, found by looking through their scenes: nothing on
// top of anything, every edge there, and the same picture after a small change.
//
// Run: scripts/validate.sh lib-tests

import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { diagram } from '/lib/diagram/index.js';
import { backEdges, simplex } from '/lib/diagram/rank.js';
import { Order } from '/lib/diagram/order.js';
import { levels } from '/lib/diagram/channel.js';
import { pack } from '/lib/diagram/pack.js';
import { depth, random } from '/lib/diagram/geometry.js';
import { ticks } from '/lib/diagram/timeline.js';

/** No fault worse than a note; `but` names kinds that may be there. */
const clean = (d, name, but = []) => { const f = d.check().filter((q) => q.severity !== 'note' && !but.includes(q.fault)); check(!f.length, `${name}: ${f.slice(0, 4).map((q) => q.fault + ' ' + q.what).join(' | ')}`); };
const mids = (d) => new Map(d.scene.nodes.map((n) => [n.id, [n.x + n.w / 2, n.y + n.h / 2]]));

/** A made-up graph without circles: each node hangs on one or two before it. */
function made(n, seed, more = 0.4) {
    const r = random(seed), edges = [];
    for (let i = 1; i < n; i++) { const a = Math.max(0, i - 1 - Math.floor(r() * 6)); edges.push([`n${a}`, `n${i}`]); if (r() < more) { const b = Math.max(0, i - 1 - Math.floor(r() * 9)); if (b !== a) edges.push([`n${b}`, `n${i}`]); } }
    return { nodes: Array.from({ length: n }, (_, i) => ({ id: `n${i}`, label: ['Load', 'Read the file', 'Check', 'Write to the store'][i % 4] + ` ${i}` })), edges };
}

// --- the parts ----------------------------------------------------------------------------------

test('simplex: a diamond with a long side', () => {
    eq([...simplex(4, [[0, 1, 1, 1], [1, 3, 1, 1], [0, 2, 1, 1], [2, 3, 1, 1]])], [0, 1, 1, 2]);
    eq([...simplex(3, [[0, 1, 1, 1], [0, 2, 3, 1], [1, 2, 1, 5]])], [0, 2, 3], 'the heavier edge is the short one');
});
test('simplex: every edge at least its length, as short as brute force finds', () => {
    const r = random(5);
    for (let k = 0; k < 40; k++) {
        const n = 5, edges = [];
        for (let i = 1; i < n; i++) edges.push([Math.floor(r() * i), i, 1 + Math.floor(r() * 2), 1 + Math.floor(r() * 3)]);
        edges.push([0, 4, 1, 2], [1, 3, 1, 1]);
        const x = simplex(n, edges), cost = (v) => edges.reduce((a, [p, q, , w]) => a + w * (v[q] - v[p]), 0), fits = (v) => edges.every(([p, q, l]) => v[q] - v[p] >= l - 1e-9);
        check(fits(x), 'lengths held');
        let best = Infinity;
        for (let c = 0; c < 1e4; c++) { const v = [0, c % 10, Math.floor(c / 10) % 10, Math.floor(c / 100) % 10, Math.floor(c / 1000)]; if (fits(v)) best = Math.min(best, cost(v)); }
        near(cost(x), best, 1e-6, `graph ${k}`);
    }
});
test('circles are broken by turning few edges', () => {
    eq([...backEdges(3, [[0, 1], [1, 2], [2, 0]])], [0, 0, 1]);
    eq([...backEdges(2, [[0, 1], [1, 0]])], [0, 1]);
});
test('order: a crossing that need not be is taken out', () => {
    const o = new Order({ nodes: [0, 0, 1, 1].map((layer) => ({ layer, band: 0 })), segs: [{ u: 0, v: 3 }, { u: 1, v: 2 }], flats: [] }).run();
    eq(o.crossings(), 0);
});
test('levels: two that overlap run on their own, two apart share one', () => {
    eq(levels([{ top: [0], bottom: [100] }, { top: [20], bottom: [150] }]), 2);
    eq(levels([{ top: [0], bottom: [40] }, { top: [100], bottom: [150] }]), 1);
    eq(levels([{ top: [10], bottom: [10] }]), 0);
});
test('pack: nothing overlaps', () => {
    const r = random(2), b = Array.from({ length: 30 }, () => ({ w: 20 + r() * 90, h: 20 + r() * 40 })), p = pack(b, { gap: 10 }), at = b.map((q, i) => ({ ...q, x: p.at[i][0], y: p.at[i][1] }));
    at.forEach((q, i) => at.slice(i + 1).forEach((z) => check(depth(q, z) <= -9.9, 'apart')));
});
test('ticks are round', () => {
    eq(ticks(0, 10, false, 5).map((t) => t.text), ['0', '2', '4', '6', '8', '10']);
    eq(ticks(Date.UTC(2024, 0, 1), Date.UTC(2024, 5, 30), true, 6).map((t) => t.text), ['2024', 'Feb', 'Mar', 'Apr', 'May', 'Jun']);
});

// --- layered --------------------------------------------------------------------------------------

test('a chain runs straight in its direction', () => {
    const d = diagram({ direction: 'right', edges: ['a -> b -> c'] }), [a, b, c] = ['a', 'b', 'c'].map((id) => d.box(id));
    check(a.x < b.x && b.x < c.x, 'to the right'); near(a.y, c.y, 0.5, 'on a line');
    for (const e of d.scene.edges) eq(e.pts.length, 2, 'no bend');
    const up = diagram({ direction: 'up', edges: ['a -> b'] });
    check(up.box('a').y > up.box('b').y, 'up');
});
for (const routing of ['ortho', 'spline', 'straight']) for (const direction of ['down', 'right']) {
    test(`flow, ${routing}, ${direction}: labels, a circle, a loop, parallel edges`, () => {
        const d = diagram({ routing, direction, nodes: [{ id: 'q', label: 'Is it valid?', shape: 'diamond' }, { id: 'db', label: 'Orders', shape: 'cylinder' }], edges: ['start -> q: input', 'q -> save: yes', 'q -> ask: no', 'ask -> q: again', 'save -> db', 'save -> db: twice', 'db -> db: compact', 'save -> done', 'start -> done'] });
        eq(d.scene.edges.filter((e) => e.pts.length > 1).length, 9, 'every edge drawn');
        eq(d.scene.edges.flatMap((e) => e.labels).length, 6, 'every label');
        clean(d, routing);
    });
}
test('made-up graphs of 12 to 60 nodes come out clean', () => {
    for (const [n, seed] of [[12, 1], [20, 2], [30, 3], [45, 4], [60, 5]]) for (const direction of ['down', 'right']) clean(diagram({ ...made(n, seed), direction }), `${n} nodes, ${direction}`, ['tangle']);
});
test('curves keep off nodes', () => { for (const seed of [6, 7, 8]) clean(diagram({ ...made(24, seed), routing: 'spline' }), `seed ${seed}`, ['tangle']); });
test('three hundred nodes in a few seconds', () => {
    // performance.now() stands still between frames in a headless run.
    const t = Date.now(), d = diagram(made(300, 9, 0.25)), ms = Date.now() - t;
    eq(d.scene.nodes.length, 300); console.log(`    300 nodes: ${ms.toFixed(0)} ms`); check(ms < 8000, `${ms.toFixed(0)} ms`);
});
test('groups hold theirs and nothing else, nested, with edges to groups', () => {
    const d = diagram({
        groups: [{ id: 'cloud', label: 'Cloud', groups: [{ id: 'data', label: 'Data', nodes: ['db', 'cache'] }], nodes: ['api', 'worker'] }, { id: 'edge', label: 'At the edge', direction: 'right', nodes: ['cdn', 'waf'] }],
        edges: ['user -> cdn -> waf', 'waf -> api', 'api -> cache', 'api -> db: reads', 'worker -> db', 'api -> worker', 'user -> data: backup', 'worker -> mail'],
    }), inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
    for (const [id, g] of [['db', 'data'], ['cache', 'data'], ['data', 'cloud'], ['api', 'cloud'], ['cdn', 'edge']]) check(inside(d.box(id), d.box(g)), `${id} in ${g}`);
    near(d.box('cdn').y + d.box('cdn').h / 2, d.box('waf').y + d.box('waf').h / 2, 1, 'the group runs its own way');
    clean(d, 'groups');
});
test('what nothing is joined to stands under the rest, in a group too', () => {
    for (const direction of ['right', 'left', 'down']) {
        const d = diagram({ direction, nodes: ['alone', 'too', 'a'], edges: ['a -> b -> c', 'a -> d', 'd -> c'] }), low = Math.max(...['a', 'b', 'c', 'd'].map((id) => d.box(id).y + d.box(id).h));
        for (const id of ['alone', 'too']) check(d.box(id).y >= low, `${id}, ${direction}`);
        clean(d, direction);
    }
    for (const direction of ['right', 'left']) {
        const g = diagram({ direction, groups: [{ id: 'g', nodes: ['one', 'x', 'y'] }], edges: ['in -> x', 'x -> y', 'y -> out'] });
        check(g.box('one').y >= Math.max(g.box('x').y + g.box('x').h, g.box('y').y + g.box('y').h), `under what leads through, ${direction}`); clean(g, `group ${direction}`);
        for (const e of g.scene.edges) eq(e.pts.length > 1, true, e.id);
    }
});
test('a trunk: many edges enter a group at one place, with their number', () => {
    const from = Array.from({ length: 9 }, (_, i) => `s${i}`), to = ['x', 'y', 'z'], d = diagram({ direction: 'right', legend: [{ label: 'needed only now and then', line: 'dashed' }, { label: 'begins it', fill: 'green' }], groups: [{ id: 'g', label: 'Inside', nodes: to }], edges: from.map((s, i) => ({ from: s, to: to[i % 3], trunk: 'g' })) }), g = d.box('g');
    const at = d.scene.edges.map((e) => { const i = e.pts.findIndex(([x]) => x > g.x + 1); return Math.round(e.pts[i][1] === e.pts[i - 1][1] ? e.pts[i][1] : -1); });
    eq(new Set(at).size, 1, `one place, not ${at}`); check(at[0] > g.y && at[0] < g.y + g.h, 'in its side');
    check(d.scene.marks.some((k) => k.k === 'text' && k.trunk === 'g' && k.block.lines[0] === '9'), 'nine');
    clean(d, 'trunk');
    const words = d.scene.marks.filter((k) => k.role === 'legend' && k.k === 'text');
    eq(words.length, 2); check(words.every((k) => k.y > Math.max(...d.scene.nodes.map((n) => n.y + n.h))), 'the legend is under everything');
    check(/legend dashed: needed only/.test(d.describe()), 'and is told');
});
test('ports: an edge ends at the side and the row it names', () => {
    const d = diagram({ type: 'entity', nodes: [{ id: 'order', rows: ['id int pk', 'customer int fk'] }, { id: 'customer', rows: ['id int pk', 'name text'] }], edges: [{ from: 'order.customer', to: 'customer.id', head: 'one', tail: 'any' }] });
    const e = d.scene.edges[0], o = d.box('order'), n = d.scene.nodes.find((q) => q.id === 'order').n;
    near(e.pts[0][0], o.x + o.w, 0.6, 'at the right side'); near(e.pts[0][1], o.y + n.headH + 1.5 * n.rowH + 1, 1, 'at the second row');
    clean(d, 'entity');
    const s = diagram({ edges: ['a:right -> b'] }), p = s.scene.edges[0].pts[0], a = s.box('a');
    near(p[0], a.x + a.w, 0.6, 'the right side'); clean(s, 'side');
});
test('nodes on one layer where that is asked', () => { const d = diagram({ edges: ['a -> b', 'b -> c', 'a -> x'], same: [['c', 'x']] }); near(d.box('c').y, d.box('x').y, 1); });
test('lanes: each node in its own, lanes side by side', () => {
    const d = diagram({ type: 'lanes', lanes: [{ id: 'Customer', nodes: ['order', 'pay'] }, { id: 'Shop', nodes: ['check', 'pack'] }, { id: 'Courier', nodes: ['bring'] }], edges: ['order -> check -> pay -> pack -> bring'] });
    const bands = d.scene.marks.filter((k) => k.role === 'lane');
    eq(bands.length, 3);
    for (const [id, k] of [['order', 0], ['pay', 0], ['check', 1], ['bring', 2]]) { const b = d.box(id); check(b.y > bands[k].y && b.y + b.h < bands[k].y + bands[k].h, id); }
    clean(d, 'lanes');
});

// --- the others ----------------------------------------------------------------------------------------

test('trees: children under their parent, subtrees apart', () => {
    const text = 'root\n  a\n    a1\n    a2\n    a3\n  b\n  c\n    c1\n      c11\n    c2', d = diagram({ type: 'tree', root: text });
    eq(d.scene.nodes.length, 10); eq(d.scene.edges.length, 9);
    near(d.box('a').x + d.box('a').w / 2, d.box('a2').x + d.box('a2').w / 2, 0.6, 'over the middle one'); clean(d, 'tree');
    for (const type of ['mindmap', 'radial']) clean(diagram({ type, root: text }), type);
    const m = diagram({ type: 'mindmap', root: text }), x = m.box('root').x;
    check(m.scene.nodes.some((n) => n.x < x) && m.scene.nodes.some((n) => n.x > x), 'both sides');
});
for (const type of ['network', 'force', 'circle', 'pack']) test(`${type}: nothing on anything`, () => {
    clean(diagram({ type, ...made(18, 3, 0.2) }), type, ['tangle', 'edges-merge', 'label-overlap', 'line-through-label']);
});
test('sequence: rows go down, columns make room for what is said', () => {
    const d = diagram({ type: 'sequence', participants: [{ id: 'u', label: 'User', shape: 'person' }, 'app', 'db'], steps: ['u -> app: a rather long sentence that asks for its room', { from: 'app', to: 'db', label: 'query', activate: true }, { alt: [{ label: 'found', steps: [{ from: 'db', to: 'app', label: 'row', line: 'dashed', deactivate: true }] }, { label: 'else', steps: ['db -> app: nothing'] }] }, { note: 'kept for an hour', over: ['app', 'db'] }, 'app -> app: render', 'app --> u: page'] });
    const y = d.scene.edges.map((e) => e.pts[0][1]);
    check(y.every((v, i) => !i || v > y[i - 1]), 'in order'); eq(d.scene.edges.length, 6); eq(d.scene.marks.filter((k) => k.role === 'activation').length, 1); clean(d, 'sequence');
});
test('timeline and tasks', () => {
    const d = diagram({ type: 'timeline', events: [{ at: 1957, label: 'Sputnik' }, { at: 1961, label: 'Gagarin' }, { at: 1969, label: 'Apollo 11', detail: 'The first steps on the Moon' }, { at: 1971, label: 'Salyut 1' }], spans: [{ from: 1961, to: 1972, label: 'Apollo' }] });
    check(d.box('Sputnik').x < d.box('Apollo 11').x, 'in order'); clean(d, 'timeline');
    const g = diagram({ type: 'gantt', tasks: [{ id: 'a', label: 'Design', start: '2024-03-01', duration: '5d', section: 'One' }, { id: 'b', label: 'Build', after: 'a', duration: '10d', section: 'One' }, { id: 'c', label: 'Release', after: ['b'], milestone: true, section: 'Two' }] });
    near(g.box('b').x, g.box('a').x + g.box('a').w, 0.6, 'one after the other'); near(g.box('b').w, 2 * g.box('a').w, 1, 'twice as long'); clean(g, 'gantt');
});

// --- changes ------------------------------------------------------------------------------------------------

test('one node more leaves the rest in their order', () => {
    for (const type of ['flow', 'network']) {
        const d = diagram({ type, ...made(16, 11, 0.3) }), was = mids(d);
        d.add({ nodes: [{ id: 'new', label: 'New' }], edges: ['n5 -> new'] });
        const now = mids(d);
        eq(now.size, 17);
        if (type === 'flow') { for (const [a, p] of was) for (const [b, q] of was) if (Math.abs(p[1] - q[1]) < 1 && p[0] < q[0] - 1 && Math.abs(now.get(a)[1] - now.get(b)[1]) < 1) check(now.get(a)[0] < now.get(b)[0], `${a} stays left of ${b}`); continue; }
        const by = [...was].map(([id, p]) => [now.get(id)[0] - p[0], now.get(id)[1] - p[1]]), m = [0, 1].map((k) => by.map((v) => v[k]).sort((a, b) => a - b)[8]);
        const far = by.map((v) => Math.hypot(v[0] - m[0], v[1] - m[1])).sort((a, b) => a - b);
        check(far[12] < 60, `most hardly move: ${far.map((v) => v.toFixed(0))}`);
    }
});
test('add, update, remove', () => {
    const d = diagram({ groups: [{ id: 'g', nodes: ['b', 'c'] }], edges: ['a -> b', 'b -> c'] });
    d.update('b', { label: 'Bee', tone: 'red' }).update('a->b', { label: 'why' });
    eq(d.scene.nodes.find((n) => n.id === 'b').n.label, 'Bee'); eq(d.scene.edges[0].labels.length, 1); check(d.within(['g']).includes('b'), 'still in its group');
    d.remove('a'); eq(d.scene.nodes.map((n) => n.id).sort(), ['b', 'c']); eq(d.scene.edges.length, 1);
    d.remove('g'); eq(d.scene.groups.length, 0); eq(d.scene.nodes.length, 2, 'what was in it stays');
    d.remove('b->c'); eq([d.scene.nodes.length, d.scene.edges.length], [2, 0]);
    throws(() => d.update('zz', {}), /nothing here/);
});
test('a moved node stays where it is put, its edges follow round the others', () => {
    const d = diagram({ edges: ['a -> b', 'b -> c', 'a -> d'] }), was = d.box('d'), b = d.box('b');
    d.move('d', 160, 30);
    near(d.box('d').x - d.box('b').x, was.x - b.x + 160, 0.6); clean(d, 'moved');
    d.add({ edges: ['c -> e'] });
    near(d.box('d').x - d.box('b').x, was.x - b.x + 160, 40, 'and after a new layout');
    d.relayout(); check(!d.scene.nodes.some((n) => n.pinned), 'until relayout');
});

// --- faults --------------------------------------------------------------------------------------------------

test('check finds what is wrong', () => {
    const d = diagram({ edges: ['a -> b', 'b -> c'] });
    check(d.check().ok, d.check().text);
    const b = d.box('b'), a = d.box('a');
    d.move('a', b.x - a.x + 10, b.y - a.y + 5);
    const f = d.check();
    check(!f.ok && f[0].severity === 'error' && f.some((q) => q.fault === 'node-overlap' && q.ids.includes('a') && q.ids.includes('b')), f.text);
    const odd = diagram({ nodes: [{ id: 'x', fill: '#777777', ink: '#888888' }], edges: ['x -> typo'] }).check();
    check(odd.some((q) => q.fault === 'contrast') && odd.some((q) => q.fault === 'spec' && /typo/.test(q.what)), odd.text);
    const slip = diagram({ nodes: [{ id: 'server' }, { id: 'n1' }], edges: ['n1 -> sever', 'n1 -> n2'] }).check();
    eq(slip.filter((q) => q.fault === 'spec').map((q) => q.severity), ['warning', 'note'], 'a slip of the pen is told apart from a node not described');
    // An edge drawn straight through a node, put there by hand.
    const e = diagram({ edges: ['a -> b', 'b -> c', 'a -> c'] }), q = e.box('b'), s = e.scene.edges.find((v) => v.id === 'a->c');
    s.pts = [[q.x - 30, q.y + q.h / 2], [q.x + q.w + 30, q.y + q.h / 2]]; s.curve = false;
    check(e.check().some((v) => v.fault === 'edge-through-node' && v.ids.includes('b')), 'through b');
});
test('what cannot mean anything is said plainly', () => {
    throws(() => diagram({ type: 'flwo', edges: ['a -> b'] }), /no type "flwo"/);
    throws(() => diagram({ nodes: [{ id: 'a', shape: 'blob' }] }), /no shape "blob"/);
    throws(() => diagram({ edges: ['a b'] }), /is no edge/);
    throws(() => diagram({ nodes: [{ id: 'a', tone: 'mauve' }], edges: [] }).svg(), /no tone "mauve"/);
});

done('lib/diagram layout');
