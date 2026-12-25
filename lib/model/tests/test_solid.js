// Finite elements in solid bodies.
import { check, done, eq, near, test, throws } from "/lib/kit/test.js";
import { circle, mesh, polygon, rectangle } from "/lib/model/fem/mesh.js";
import { buckling3, elasticity3, modes3 } from "/lib/model/fem/elastic3.js";
import { heat3, heating3 } from "/lib/model/fem/heat3.js";
import { extrude, layered, solid } from "/lib/model/fem/solid.js";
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
    // The cross-section warps by a polynomial of the fourth degree, x^3 y - x y^3, which wants more elements across than
    // bending does: held flat altogether the bar would be 1/6 / 0.1406, or 19 %, too stiff.
    const T = 1 / 6, t = elasticity3({ mesh: block(6, 1, 1, 0.3), E: 1e7, nu: 0, fixed: { left: true }, load: { right: (x, y, z) => [0, z - 0.5, 0.5 - y] } });
    // (Between two places away from the ends: the held one cannot warp, which makes the bar stiffer near it.)
    const turned = (x) => t.at(x, 0.5, 0)[1] - t.at(x, 0.5, 1)[1];
    near((turned(4.5) - turned(2)) / ((-T * 2.5) / (5e6 * 0.1406)), 1, 0.01, `twist; ${JSON.stringify(t.trust)}`);
});
test('several materials: layers, a flat mesh with regions, and regions by place', () => {
    const flat = mesh({ outline: rectangle(0, 0, 1, 1), size: 0.5 }), b = layered(flat, [{ depth: 0.5, region: 'steel' }, { depth: 1, count: 2, region: 'cork' }]);
    near(b.trust.volume, 1.5, 1e-12); near(b.area('front'), 1, 1e-12); near(b.area('left'), 1.5, 1e-12); eq([...b.regions].sort(), ['cork', 'steel']);
    // In series: 0.5 / 50 and 1 / 0.04.
    const t = heat3({ mesh: b, k: { steel: 50, cork: 0.04 }, value: { back: 100, front: 0 } }), q = 100 / 25.01;
    near(t.through.back, q, 1e-8); near(t.at(0.3, 0.6, 0.5), 100 - 0.01 * q, 1e-8); near(t.flux(0.4, 0.4, 0.5)[2], q, 1e-7); check(t.trust.error < 1e-5, JSON.stringify(t.trust));
    const s = elasticity3({ mesh: b, E: { steel: 200, cork: 10 }, nu: 0, fixed: { back: true }, load: { front: [0, 0, 1] } });
    near(s.at(0.5, 0.5, 1.5)[2], 0.5 / 200 + 1 / 10, 1e-10);
    // Side by side they share the load by their stiffness.
    const outline = polygon([[0, 0], [1, 0], [2, 0], [2, 1], [1, 1], [0, 1]], ['bottom', 'bottom', 'right', 'top', 'top', 'left']), two = layered(mesh({ outline, regions: { hard: rectangle(0, 0, 1, 1, 'between') }, size: 0.5 }), [{ depth: 1, count: 2 }]);
    const p = elasticity3({ mesh: two, E: { hard: 30, body: 10 }, nu: 0, fixed: { back: { z: 0 }, left: { x: 0 }, bottom: { y: 0 }, front: { z: 0.1 } } });
    near(p.reaction.front[2], 4, 1e-9); near(p.stress(0.5, 0.5, 0.5).zz, 3, 1e-8); near(p.stress(1.5, 0.5, 0.5).zz, 1, 1e-8); near(p.worst.mises, 3, 1e-8);
    const c = solid(extrude(mesh({ outline: rectangle(0, 0, 2, 1), size: 1 }), 1), { size: 0.3, regions: { core: (x) => x < 1 } });
    check(c.regions.length === 2, c.regions.join());
    throws(() => heat3({ mesh: c, k: { core: 1 }, value: { left: 1 } }), /not given for the region "body"/);
});
test('heat in time dies away as it should', () => {
    const r = heating3({ mesh: block(1, 0.4, 0.4, 0.2), k: 2, capacity: 2, start: (x) => Math.cos(Math.PI * x), end: 0.1, save: [0.05], check: true });
    near(r.at(0, 0.2, 0.2), Math.exp(-(Math.PI ** 2) * 0.1), 1e-3); near(r.when(0.05).at(0, 0.2, 0.2), Math.exp(-(Math.PI ** 2) * 0.05), 1e-3); check(r.trust.time < 1e-3, JSON.stringify(r.trust));
    // Long after, it is at rest, here with a jump in material.
    const b = layered(mesh({ outline: rectangle(0, 0, 1, 1), size: 0.5 }), [{ depth: 1, count: 2, region: 'a' }, { depth: 1, count: 2, region: 'b' }]);
    near(heating3({ mesh: b, k: { a: 1, b: 3 }, capacity: 1, start: 7, end: 60, value: { back: 0 }, convection: { front: { h: 3, T: 10 } } }).at(0.5, 0.5, 1), 6, 1e-3);
});
test('natural frequencies: a bar that stretches, a beam that bends, a body held nowhere', () => {
    const b = block(2, 1, 1, 0.5), m = modes3({ mesh: b, E: 4, nu: 0, density: 1, fixed: { left: { x: 0 }, bottom: { y: 0 }, back: { z: 0 } }, count: 2 });
    // A quarter of a wave in 2 metres, at a speed of 2.
    near(m.frequencies[0], 0.25, 2.5e-4, JSON.stringify(m.trust)); near(m.mass, 2, 1e-9); near(m.modes[0].share[0], 8 / Math.PI ** 2, 1e-3); near(m.modes[0].at(1, 0.5, 0.5)[0] / m.modes[0].at(2, 0.5, 0.5)[0], Math.SQRT1_2, 1e-3);
    const beam = modes3({ mesh: block(20, 1, 1, 0.9), E: 1e6, nu: 0, density: 1, fixed: { left: true }, count: 3 }), first = ((1.8751040687 ** 2 / 400) * Math.sqrt(1e6 / 12)) / (2 * Math.PI);
    near(beam.frequencies[0] / first, 1, 0.01); near(beam.frequencies[1] / first, 1, 0.01); check(beam.frequencies[2] > 5 * first, 'the third is the second way of bending');
    const free = modes3({ mesh: b, E: 4, nu: 0.3, density: 1, count: 8 });
    check(free.modes.filter((q) => q.rigid).length === 6 && free.frequencies[6] > 0.1, free.frequencies.join());
});
test('buckling: a column by Euler, and nothing under a pull', () => {
    const b = block(20, 1, 1, 0.9), column = { mesh: b, E: 1e6, nu: 0, fixed: { left: true } }, euler = (Math.PI ** 2 * 1e6) / 12 / 1600;
    const r = buckling3({ ...column, load: { right: { force: [-1, 0, 0] } }, count: 2 });
    near(r.factor / euler, 1, 0.01, JSON.stringify(r.trust)); near(r.factors[1] / euler, 1, 0.01); check(Math.abs(r.shapes[0].at(20, 0.5, 0.5)[0]) < 0.05, 'it goes sideways');
    const pulled = buckling3({ ...column, load: { right: { force: [1, 0, 0] } } });
    check(pulled.factor === null || pulled.factor > 20 * euler, `pulled: ${pulled.factor}`);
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
