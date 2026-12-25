// A diagram that was laid out in a Worker: the same as one laid out on the page, and as much alive.
//
// Run: scripts/validate.sh lib-tests

import { check, done, eq, near, test, waitRealtime } from '/lib/kit/test.js';
import { workerClient } from '/lib/kit/worker-rpc.js';
import { diagram } from '/lib/diagram/index.js';

const rpc = workerClient(new URL('./laying.js', import.meta.url), { type: 'module', name: 'laying' });
const lay = (spec, options = {}) => { let got = null, error = null; rpc.request({ type: 'lay', spec, options }).then((m) => { got = m.it; }, (e) => { error = e; }); waitRealtime(() => got || error, 'the Worker'); if (error) throw error; return got; };

const SHOP = {
    title: 'A shop', nodes: [{ id: 'db', label: 'Orders and customers of the shop', shape: 'cylinder', tone: 'blue' }, { id: 't', rows: ['id int pk', 'name text'] }], groups: [{ id: 'back', label: 'Back office', nodes: ['api', 'db'] }],
    edges: ['shop -> api: buy something', 'api -> db', 'shop ..> mail: event', 'mail -> mail: again', 'db -> t', 't -> shop'], legend: [{ label: 'an event', line: 'dotted' }],
};
const SPECS = {
    flow: SHOP, spline: { ...SHOP, routing: 'spline' }, lanes: { type: 'lanes', lanes: [{ id: 'a', nodes: ['x', 'y'] }, { id: 'b', nodes: ['z'] }], edges: ['x -> z: go', 'z -> y'] }, mindmap: { type: 'mindmap', root: 'Trip\n  Food\n    Bread\n  Tent' },
    network: { type: 'network', edges: ['a -- b', 'b -- c', 'c -- a', 'c -- d'] }, sequence: { type: 'sequence', steps: ['a -> b: ask', 'b --> a: answer'] }, gantt: { type: 'gantt', tasks: [{ id: 'a', label: 'Dig', start: '2024-03-05', duration: '3d' }, { id: 'b', label: 'Pour', after: 'a', duration: '2d' }] },
};

for (const [name, spec] of Object.entries(SPECS)) test(`${name}: the same picture from the Worker as from the page`, () => {
    const here = diagram(spec, { theme: 'dark' }), there = diagram(lay(spec, { theme: 'dark' }));
    eq(there.describe(), here.describe(), 'every node and edge in its place'); eq(there.svg() === here.svg(), true, 'and all that is drawn');
    eq(there.check().text, here.check().text); eq([there.movable, there.theme.dark, there.model.problems.length], [here.movable, true, here.model.problems.length]);
});
test('it can be changed like any other', () => {
    const d = diagram(lay(SHOP)), box = d.box('mail');
    d.move('mail', 60, 20); check(d.scene.nodes.find((n) => n.id === 'mail').pinned, 'moved'); d.relayout(); eq(d.box('mail'), box, 'and back');
    d.focus('api'); check(d.focused.has('back') && !d.focused.has('mail'), 'what it is joined to, and the group round it'); d.within(['back']).forEach((id) => check(['api', 'db'].includes(id), id));
    d.remove('mail'); eq(d.box('mail'), null); d.update('api', { label: 'Interface' }).add({ edges: ['api -> log'] }); check(d.box('log') && /Interface/.test(d.describe()), 'added to');
});
test('one takes the place of another, near to where things are', () => {
    const d = diagram(lay(SHOP)), page = diagram(SHOP), red = { ...SHOP, nodes: [...SHOP.nodes, { id: 'shop', tone: 'red' }] };
    for (const q of [d, page]) { q.move('mail', 60, 20); q.select('api'); }
    d.set(lay(red, { near: d.standing() })); page.set(red);
    eq(d.describe(), page.describe(), 'as when the page lays it out'); check(/moved by hand/.test(d.describe()), 'what was put somewhere stays there'); eq([...d.chosen], ['api']); eq(d.model.nodes.get('shop').tone, 'red');
    // Moved on while the Worker was at it.
    const next = lay(SHOP, { near: d.standing() }), apart = () => { const p = d.box('mail'), q = d.box('t'); return [p.x - q.x, p.y - q.y]; };
    d.move('mail', 25, 0); d.move('t', 0, 40);
    const was = apart(); d.set(next); near(apart()[0], was[0], 1, 'where they are by now'); near(apart()[1], was[1], 1, 'where they are by now'); eq(d.pins.size, 2);
});
test('what cannot be laid out is said', () => { let no = ''; try { lay({ type: 'nothing' }); } catch (e) { no = e.message; } check(/no type "nothing"/.test(no), no); });

rpc.terminate();
done('lib/diagram laid out in a Worker');
