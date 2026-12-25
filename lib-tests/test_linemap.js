// lib/linemap: a map in eight directions that keeps the city's order, names that stand clear, and one that moves little when a line is added.
import { crossed, even, flat, ways } from '/lib/linemap/graph.js';
import { linemap } from '/lib/linemap/linemap.js';
import { fit, flatten, laid, morph, plan } from '/lib/linemap/morph.js';
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';

const at = (name, x, y) => ({ name, x, y });
const TOWN = {
    stations: { a: at('Alder End', 0, 1), b: at('Birch Hill', 9, 3), c: at('Cross Street', 20, 9), d: at('Dale', 33, 12), e: at('Elder Gate', 47, 10), n: at('North Road', 18, -14), m: at('Middle Lane', 21, -3), s: at('Southfield', 24, 22), t: at('Thorn Quay', 22, 36), w: at('Willow', 36, 25), v: at('Vale', 40, -6) },
    lines: [{ id: 'red', colour: '#c33', stops: ['a', 'b', 'c', 'd', 'e'] }, { id: 'blue', colour: '#36c', stops: ['n', 'm', 'c', 's', 't'] }, { id: 'green', colour: '#393', stops: ['m', 'c', 'd', 'w', 's'] }],
    water: [{ id: 'brook', name: 'Brook', points: [[-12, 17], [20, 16], [45, 19], [62, 17]] }],
};
const MORE = { ...TOWN, lines: [...TOWN.lines, { id: 'gold', colour: '#db2', stops: ['v', 'd', 's', 't'] }] };
const O = { measure: (t) => t.length * 7 }, map = linemap(TOWN, O), next = linemap(MORE, { ...O, before: map });

await test('where tracks cross without a station there is a knot, and nothing changes sides as it is evened', () => {
    const g = flat({ stations: { a: at('a', 0, 0), b: at('b', 10, 10), c: at('c', 0, 10), d: at('d', 10, 0) }, lines: [{ id: 'x', stops: ['a', 'b'] }, { id: 'y', stops: ['c', 'd'] }] }); eq(g.crossings, 1); eq(g.links.length, 4);
    const t = flat(TOWN), { places } = even(t); check(!crossed(t, places), 'nothing crosses that did not'); eq(ways(t).ways.filter((w) => !w.water && w.stations.length).length > 0, true, 'plain stops lie on their ways');
    throws(() => flat({ stations: {}, lines: [{ id: 'x', stops: ['p', 'q'] }] }), /which is no station/); throws(() => flat({ stations: { a: at('a', 0, 0) }, lines: [{ id: 'x', stops: ['a'] }] }), /fewer than two/);
});

const straight = (m) => { for (const l of m.lines) for (let k = 1; k < l.corners.length; k++) { const a = l.corners[k - 1], b = l.corners[k], x = Math.abs(a.x - b.x), y = Math.abs(a.y - b.y); if (Math.hypot(x, y) > m.pitch * 4) check(x < 0.01 || y < 0.01 || Math.abs(x - y) < 0.01, `${l.id} goes ${x.toFixed(1)}, ${y.toFixed(1)}`); } };
const clear = (m) => { const all = Object.values(m.stations); for (const s of all) for (const o of all) if (s.id < o.id) { const a = s.label.box, b = o.label.box; check(!(a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0), `${s.name} lies on ${o.name}`); } for (const l of m.lines) for (const [x, y] of flatten(l.corners, l.ring)) for (const s of all) { const b = s.label.box; check(!(x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1), `${l.id} runs through ${s.name}`); } };
for (const [name, m, net] of [['a first map', map, TOWN], ['one with a line more', next, MORE]]) await test(`${name}: eight directions, all there, every name clear`, () => {
    eq(m.faults, 0); eq(m.touching.length, 0); eq(Object.keys(m.stations).length, new Set(net.lines.flatMap((l) => l.stops)).size); straight(m); clear(m);
    // Every line passes through its own stops, in their order.
    const s = laid(m); for (const l of m.lines) l.stops.forEach((id, i) => { const p = i ? s.lines[l.id][i - 1].at(-1) : s.lines[l.id][0][0], q = s.stations[id].spots[l.id]; check(Math.hypot(p[0] - q[0], p[1] - q[1]) < m.pitch, `${l.id} misses ${id} by ${Math.hypot(p[0] - q[0], p[1] - q[1]).toFixed(1)}`); });
});

await test('what stood stays where it stood', () => {
    let still = 0, n = 0; for (const id in map.stations) { const p = map.at.get(id), q = next.at.get(id), a = map.grid.off, b = next.grid.off; n++; if (Math.hypot(p[0] - a[0] - q[0] + b[0], p[1] - a[1] - q[1] + b[1]) < 1) still++; } check(still >= n - 2, `${still} of ${n}`);
    const again = linemap(TOWN, O); eq(JSON.stringify(again.lines), JSON.stringify(map.lines), 'the same city gives the same map');
});

await test('from the city to the map, point for point', () => {
    const p = plan(TOWN, map), l = laid(map), m = morph(p, l), on = fit(TOWN, map); eq(JSON.stringify(m(1).stations.c), JSON.stringify(l.stations.c)); const [x, y] = on.to(20, 9); near(m(0).stations.c.x, x, 1e-6); near(m(0).stations.c.y, y, 1e-6);
    // A line that is only on the second map hangs on its stations all the way there.
    const n = laid(next), way = morph(l, n); for (const t of [0, 0.3, 0.8, 1]) { const s = way(t); MORE.lines[3].stops.forEach((id, i) => { const p = i ? s.lines.gold[i - 1].at(-1) : s.lines.gold[0][0], q = s.stations[id].spots.gold; near(Math.hypot(p[0] - q[0], p[1] - q[1]), 0, next.pitch, `gold at ${id}, ${t}`); }); }
    for (const id in l.lines) { eq(p.lines[id].length, l.lines[id].length); for (const s of [p, l]) for (let k = 1; k < s.lines[id].length; k++) { const a = s.lines[id][k - 1].at(-1), b = s.lines[id][k][0]; near(Math.hypot(a[0] - b[0], a[1] - b[1]), 0, 0.5, `${id} hangs together at its stop ${k}`); } } near(m(0.5).water.brook.length, l.water.brook.length, 0);
});
await test('lines that share a bridge lie on it in the same order in the city as on the map', () => {
    const S = { a: at('a', 0, 0), b: at('b', 20, 0), p: at('p', 10, 10), q: at('q', 11, 30), c: at('c', 0, 40), d: at('d', 22, 40) }; for (const lines of [[['a', 'p', 'q', 'c'], ['b', 'p', 'q', 'd']], [['d', 'q', 'p', 'b'], ['a', 'p', 'q', 'c']]]) {
        const net = { stations: S, lines: lines.map((stops, i) => ({ id: `l${i}`, colour: '#000', stops })), water: [{ id: 'w', points: [[-20, 20], [40, 21]] }] }, m = linemap(net, O), side = (s) => { const mid = (id) => { const l = net.lines.find((o) => o.id === id), p = s.lines[id][l.stops.indexOf('q') > l.stops.indexOf('p') ? l.stops.indexOf('p') : l.stops.indexOf('q')]; return p[p.length >> 1][0]; }; return Math.sign(mid('l0') - mid('l1')); };
        check(side(laid(m)) !== 0, 'side by side'); eq(side(plan(net, m)), side(laid(m)));
    }
});
done();
