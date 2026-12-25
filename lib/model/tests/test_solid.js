// Finite elements in solid bodies.
import { check, done, eq, near, test, throws } from "/lib/kit/test.js";
import { circle, mesh, rectangle } from "/lib/model/fem/mesh.js";
import { elasticity3, extrude, heat3, solid } from "/lib/model/fem/solid.js";
import { loaded } from "/lib/model/demo/bracket.js";

const block = (w, h, d, size) => solid(extrude(mesh({ outline: rectangle(0, 0, w, h), size: 2 * size }), d), { size });

test('a block keeps its size and the names of its sides', () => {
    const b = block(2, 1, 1, 0.5);
    near(b.trust.volume, 2, 1e-9); eq([...b.names].sort(), ['back', 'bottom', 'front', 'left', 'right', 'top']);
    near(b.area('front'), 2, 1e-9); near(b.area('left'), 1, 1e-9);
    for (const i of b.nodes('front')) near(b.positions[3 * i + 2], 1, 1e-9, 'front');
    const c = solid(extrude(mesh({ outline: rectangle(0, 0, 2, 1), size: 1 }), 1), { size: 0.5, faces: { corner: (x, y, z, nx, ny) => ny > 0.9 && x > 1 } });
    check(c.names.includes('corner') && c.names.includes('top'), c.names.join());
});
test('heat through a wall is exact, and adds up', () => {
    const b = block(2, 1, 1, 0.5), t = heat3({ mesh: b, k: 4, value: { left: 100 }, convection: { right: { h: 8, T: 20 } } });
    near(t.through.left, 128, 1e-7); near(t.through.right, -128, 1e-7); near(t.at(1, 0.4, 0.3), 68, 1e-8); near(t.flux(1, 0.5, 0.5)[0], 128, 1e-6);
    check(t.trust.balance < 1e-10 && t.trust.error < 1e-6, JSON.stringify(t.trust));
    const q = heat3({ mesh: b, k: 2, source: 10, value: { left: 0, right: 0 } });
    near(q.at(1, 0.5, 0.5), 2.5, 1e-9); near(q.through.left + q.through.right, -20, 1e-8);
    near(heat3({ mesh: b, k: 2, value: { left: 0 }, flux: { right: 6 } }).at(2, 0.5, 0.5), 6, 1e-9);
});
test('heat through the wall of a pipe', () => {
    const m = mesh({ outline: circle(0, 0, 2, 'outer'), holes: [circle(0, 0, 1, 'inner')], size: 0.2 }), t = heat3({ mesh: solid(extrude(m, 0.5), { size: 0.35, error: 0.01 }), value: { inner: 1, outer: 0 } });
    near(t.at(1.5, 0, 0.25), Math.log(2 / 1.5) / Math.log(2), 0.01); near(t.through.inner / (Math.PI / Math.log(2)), 1, 0.02);
});
test('a pulled block, a heated one, a pressed one', () => {
    const b = block(2, 1, 1, 0.5), sides = { left: { x: 0 }, bottom: { y: 0 }, back: { z: 0 } }, p = elasticity3({ mesh: b, E: 200e9, nu: 0.3, fixed: sides, load: { right: [1e6, 0, 0] } }), end = p.at(2, 1, 1);
    near(end[0], 1e-5, 1e-12); near(end[1], -1.5e-6, 1e-13); near(end[2], -1.5e-6, 1e-13);
    near(p.stress(1, 0.5, 0.5).mises, 1e6, 1); near(p.reaction.left[0], -1e6, 1e-3); near(p.energy, 5, 1e-6);
    check(p.trust.balance < 1e-9 && p.trust.error < 1e-6, JSON.stringify(p.trust));
    near(elasticity3({ mesh: b, E: 200e9, nu: 0.3, fixed: sides, load: { right: { force: [1e6, 0, 0] } } }).at(2, 1, 1)[0], 1e-5, 1e-12);
    near(elasticity3({ mesh: b, E: 200e9, nu: 0.3, fixed: { ...sides, right: { x: 0 } }, thermal: { alpha: 1e-5, dT: 50 } }).stress(1, 0.5, 0.5).xx, -1e8, 1e2);
    // Under the same pressure on every side: 3 (1 - 2 nu) p / E in volume.
    const d = elasticity3({ mesh: b, E: 200e9, nu: 0.3, fixed: sides, load: { right: { pressure: 1e6 }, top: { pressure: 1e6 }, front: { pressure: 1e6 } } }), s = d.stress(1, 0.5, 0.5);
    near(d.at(2, 1, 1)[1], (-0.4 * 1e6) / 200e9, 1e-13); near(s.zz, -1e6, 1); near(s.mises, 0, 1);
    // Hanging by its top end, a column of weight 1 a cubic metre: E u = x L - x^2 / 2.
    near(elasticity3({ mesh: b, E: 1000, nu: 0, fixed: sides, gravity: [1, 0, 0] }).at(2, 0.5, 0.5)[0], 2e-3, 1e-10);
});
test('a cantilever bends as beam theory says, and twists under a load off its middle', () => {
    const b = block(10, 1, 1, 0.6), I = 1 / 12, s = elasticity3({ mesh: b, E: 1e7, nu: 0, fixed: { left: true }, load: { right: { force: [0, -10, 0] } } });
    near(s.at(10, 0.5, 0.5)[1] / -((10 * 1000) / (3 * 1e7 * I) + (10 * 10) / ((5 / 6) * 5e6)), 1, 0.01, JSON.stringify(s.trust));
    near(s.stress(5, 1, 0.5).xx / ((10 * 5 * 0.5) / I), 1, 0.05, 'the stress half way');
    // A pure twist by shears about the middle of the end: T L / (G J), J = 0.1406 of the side to the fourth.
    const T = 1 / 6, t = elasticity3({ mesh: b, E: 1e7, nu: 0, fixed: { left: true }, load: { right: (x, y, z) => [0, z - 0.5, 0.5 - y] } });
    // (Between two places away from the ends: the held one cannot warp, which makes the bar stiffer near it.)
    const turned = (x) => t.at(x, 0.5, 0)[1] - t.at(x, 0.5, 1)[1];
    near((turned(7.5) - turned(3)) / ((-T * 4.5) / (5e6 * 0.1406)), 1, 0.02, 'twist');
});
test('the bracket of the demo', () => {
    const s = loaded(0.008, 2000), w = s.worst, held = [0, 1, 2].map((k) => s.reaction.bolts[k] + s.reaction.back[k]);
    near(held[1], 2000, 1e-3); near(held[0], 0, 1e-3); check(s.trust.balance < 1e-7, JSON.stringify(s.trust));
    check(s.at(0.099, 0.004, 0.055)[1] < s.at(0.099, 0.004, 0.005)[1], 'it gives more on the side of the load');
    check(w.mises > 5e7 && w.mises < 2e9, `greatest stress ${w.mises} at ${w.x}, ${w.y}, ${w.z}; ${s.mesh.count} elements, ${JSON.stringify(s.trust)}`);
});
test('what is missing is said', () => {
    const b = block(1, 1, 1, 0.5);
    throws(() => heat3({ mesh: b, flux: { left: 1 } }), /fixed nowhere/);
    throws(() => heat3({ mesh: b, value: { west: 1 } }), /no face is called "west"/);
    throws(() => elasticity3({ mesh: b, E: 1, load: { right: [1, 0, 0] } }), /still move or turn/);
    throws(() => elasticity3({ mesh: b, E: 1, fixed: { left: { x: 0 } } }), /still move or turn/);
    throws(() => heat3({ mesh: b, value: { left: 1 } }).at(2, 2, 2), /outside the body/);
    throws(() => solid({ positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] }), /solid:/);
    throws(() => solid(extrude(mesh({ outline: rectangle(0, 0, 1, 1), size: 1 }), 1), { faces: { lid: (x) => x > 5 } }), /fits the face "lid"/);
});
done('solid');
