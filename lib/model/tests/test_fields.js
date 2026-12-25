// Meshes and finite elements.
import { check, done, eq, near, test, throws } from "/lib/kit/test.js";
import { circle, mesh, path, polygon, rectangle } from "/lib/model/fem/mesh.js";
import { elasticity, electrostatic, heat, heating, magnetostatic, refined } from "/lib/model/fem/solve.js";

const area = (m) => { let s = 0; for (let t = 0; t < m.count; t++) s += m.area(t); return s; };

test('meshes fill their outline, with no thin triangles', () => {
    const m = mesh({ outline: rectangle(0, 0, 2, 1), holes: [circle(1, 0.5, 0.2, 'hole')], size: 0.1 });
    // The triangles' sides are straight, so their hole is a polygon of 16 sides.
    near(area(m), 2 - 8 * 0.04 * Math.sin(Math.PI / 8), 1e-9); check(m.trust.smallestAngle > 20 && m.trust.thin === 0, `angle ${m.trust.smallestAngle}`); eq(m.names.sort(), ['bottom', 'hole', 'left', 'right', 'top']);
    const g = mesh({ outline: polygon([[0, 0], [4, 0], [4, 1], [1, 1], [1, 3], [0, 3]]), size: (x, y) => 0.03 + 0.2 * Math.hypot(x - 1, y - 1) });
    near(area(g), 6, 1e-9); check(g.trust.smallestAngle > 20, `graded ${g.trust.smallestAngle}`);
    const s = mesh({ outline: polygon([[0, 0], [5, 0], [5, 0.5]]), size: 0.3 });
    near(area(s), 1.25, 1e-9);
    const r = mesh({ outline: rectangle(0, 0, 1, 1), regions: { core: rectangle(0.25, 0.25, 0.5, 0.5, 'inner') }, size: 0.1 });
    let core = 0;
    r.region.forEach((n, t) => { if (n === 'core') core += r.area(t); });
    near(core, 0.25, 1e-9);
});
test('heat through a wall is exact, and adds up', () => {
    const m = mesh({ outline: rectangle(0, 0, 2, 1), size: 0.3 }), t = heat({ mesh: m, k: 4, value: { left: 100 }, convection: { right: { h: 8, T: 20 } } });
    // In series: 2/4 and 1/8.
    near(t.through.left, 80 / 0.625, 1e-7); near(t.at(1, 0.4), 100 - 32, 1e-8); near(t.flux(1, 0.5)[0], 128, 1e-6); check(t.trust.balance < 1e-10 && t.trust.error < 1e-6, 'trust');
    const q = heat({ mesh: m, k: 2, source: 10, value: { left: 0, right: 0 } });
    near(q.at(1, 0.5), (10 * 1) / (2 * 2), 1e-9); near(q.through.left + q.through.right, -20, 1e-8);
});
test('round things: a pipe wall, a coaxial cable, a turned cylinder', () => {
    const ring = mesh({ outline: circle(0, 0, 2, 'outer'), holes: [circle(0, 0, 1, 'inner')], size: 0.25 }), t = heat({ mesh: ring, value: { inner: 1, outer: 0 } });
    near(t.at(1.5, 0), Math.log(2 / 1.5) / Math.log(2), 1e-4); near(t.through.inner, (2 * Math.PI) / Math.log(2), 2e-3);
    near(electrostatic({ mesh: ring, volts: { inner: 1, outer: 0 } }).through.inner / ((2 * Math.PI * 8.8541878128e-12) / Math.log(2)), 1, 3e-4);
    const a = heat({ mesh: mesh({ outline: rectangle(1, 0, 1, 0.5), size: 0.1 }), value: { left: 1, right: 0 }, axis: true });
    near(a.through.left, (2 * Math.PI * 0.5) / Math.log(2), 1e-4);
});
test('a current in iron and air', () => {
    // Around a round wire of current I, B = mu0 I / (2 pi r) outside it.
    const m = mesh({ outline: circle(0, 0, 1, 'far'), regions: { wire: circle(0, 0, 0.2, 'skin') }, size: 0.08 }), f = magnetostatic({ mesh: m, current: { wire: 1 / (Math.PI * 0.04), body: 0 }, zero: ['far'] });
    near(Math.hypot(...f.b(0.5, 0.01)) / (1.25663706212e-6 / (2 * Math.PI * 0.5)), 1, 0.02);
});
test('heat in time dies away as it should', () => {
    const r = heating({ mesh: mesh({ outline: rectangle(0, 0, 1, 0.2), size: 0.1 }), k: 1, capacity: 1, start: (x) => Math.cos(Math.PI * x), end: 0.1, steps: 40 });
    near(r.at(0, 0.1), Math.exp(-(Math.PI ** 2) * 0.1), 1e-3); check(r.trust.time < 1e-2, 'time error');
});
test('a pulled plate, a heated one, a thick pipe', () => {
    const m = mesh({ outline: rectangle(0, 0, 2, 1), size: 0.3 }), p = elasticity({ mesh: m, E: 200e9, nu: 0.3, fixed: { left: { x: 0 }, bottom: { y: 0 } }, load: { right: [1e6, 0] } });
    near(p.at(2, 1)[0], 1e-5, 1e-12); near(p.at(2, 1)[1], -1.5e-6, 1e-13); near(p.stress(1, 0.5).mises, 1e6, 1); near(p.reaction.left[0], -1e6, 1e-3); check(p.trust.balance < 1e-9, 'balance');
    const h = elasticity({ mesh: m, E: 200e9, nu: 0.3, fixed: { left: { x: 0 }, right: { x: 0 }, bottom: { y: 0 } }, thermal: { alpha: 1e-5, dT: 50 } });
    near(h.stress(1, 0.5).xx, -1e8, 1e2);
    const q = mesh({ outline: path([1, 0], [2, 0, 'bottom'], { arc: [0, 0], to: [0, 2], name: 'outer' }, [0, 1, 'left'], { arc: [0, 0], to: [1, 0], turn: -1, name: 'inner' }), size: 0.2 }), c = elasticity({ mesh: q, E: 1, nu: 0.3, strain: true, fixed: { bottom: { y: 0 }, left: { x: 0 } }, load: { inner: { pressure: 1 } } });
    near(c.at(1, 0)[0], (1.3 / 3) * 4.4, 1e-3); near(c.stress(1.5, 0).yy, (1 / 3) * (1 + 4 / 2.25), 0.02);
});
test('a cantilever bends as beam theory says', () => {
    const b = elasticity({ mesh: mesh({ outline: rectangle(0, 0, 10, 1), size: 0.4 }), E: 1e7, nu: 0, fixed: { left: true }, load: { right: [0, -10] } }), I = 1 / 12;
    near(b.at(10, 0.5)[1] / -((10 * 1000) / (3 * 1e7 * I) + (10 * 10) / ((5 / 6) * 5e6)), 1, 0.01);
});
test('refining at a corner brings the error down', () => {
    const f = refined((m) => heat({ mesh: m, source: 1, value: { edge: 0 } }), { outline: polygon([[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]]), size: 0.4 }, { error: 0.01 });
    check(f.trust.error < 0.01 && f.trust.rounds.length > 1, JSON.stringify(f.trust.rounds));
});
test('what is missing is said', () => {
    const m = mesh({ outline: rectangle(0, 0, 1, 1), size: 0.3 });
    throws(() => heat({ mesh: m, flux: { left: 1 } }), /fixed nowhere/);
    throws(() => heat({ mesh: m, value: { west: 1 } }), /no edge is called "west"; there are bottom/);
    throws(() => elasticity({ mesh: m, E: 1, load: { right: [1, 0] } }), /still move or turn/);
    throws(() => mesh({ outline: polygon([[0, 0], [1, 1], [1, 0], [0, 1]]), size: 0.1 }), /cross|encloses nothing/);
});
done('fields');
