// Parts whose bending and stress the books have.
import { check, done, near, test, throws } from '/lib/kit/test.js';
import { MATERIALS, principal, strength, vonMises } from '/lib/strength/index.js';
import { find, gridOf, overFaces, stretch } from '/lib/strength/grid.js';
import { forces, solve, system } from '/lib/strength/solve.js';

const { cad } = bro, share = (a, b, part, what) => near(a / b, 1, part, `${what}: ${a} for ${b}`);
const GLASS = { E: 200000, nu: 0, yield: 200, density: 8000 };

test('the grid has the part\'s volume and faces', () => {
    const s = cad.box(40, 20, 10, { name: 'b' }).subtract(cad.cylinder(5, 30, { at: [0, 0, -5], name: 'hole' })), g = gridOf(s, 3);
    share(g.volume, s.volume, 2e-3, 'volume');
    for (const [pick, n] of [['b:top', 1], ['hole:side', 1]]) {
        let area = 0;
        overFaces(g, s.faces(pick).map((f) => f.id), (e, t, p, out, a) => {
            area += a;
            if (t.every((v) => v > -1e-6 && v < 1 + 1e-6)) return;
            // Bricks with next to nothing in them are left out; what surface they had belongs to the one beside.
            const [i, j, k] = [0, 1, 2].map((c) => stretch(g.lines[c], p[c] - out[c] * 1e-6 * g.h));
            check(g.at[(k * g.n[1] + j) * g.n[0] + i] < 0, `a place is in its brick: ${t} at ${p}`);
            check(t.every((v) => v > -0.5 && v < 1.5), `or beside it: ${t} at ${p}`);
        });
        share(area, s.faces(pick).reduce((v, f) => v + f.area, 0), 4e-3 * n, pick);
    }
    check(find(g, [19, 9, 9]) && !find(g, [0, 0, 5]), 'the middle of the hole is no part of it');
});

test('a stiff body\'s movement asks for no force, and the GPU agrees', () => {
    const s = cad.cylinder(8, 20), g = gridOf(s, 4), sys = system(g, { E: 1000, nu: 0.3 }, new Map()), u = new Float64Array(3 * g.nodes);
    for (let i = 0; i < g.nodes; i++) { const x = g.xyz[3 * i], y = g.xyz[3 * i + 1]; u[3 * i] = 1 - 0.01 * y; u[3 * i + 1] = 2 + 0.01 * x; u[3 * i + 2] = 3; }
    check(Math.max(...forces(sys, u).map(Math.abs)) < 1e-9, 'moved and turned');
    if (!bro.kernel.gpu) return;
    const o = { material: GLASS, fix: '<z', loads: [{ on: '>z', force: [0, 0, 100] }], size: 4, check: false }, a = strength(s, { ...o, gpu: true }), b = strength(s, { ...o, gpu: false });
    share(a.displacement.max, b.displacement.max, 1e-6, 'the same movement');
    check(a.residual < 1e-7, `what is left over: ${a.residual}`);
});

test('a bar that is pulled', () => {
    const s = cad.box(10, 10, 100, { name: 'bar' }), r = strength(s, { material: GLASS, fix: 'bar:bottom', loads: [{ on: 'bar:top', force: [0, 0, 5000] }] });
    share(r.displacement.max, 5000 * 100 / (200000 * 100), 2e-3, 'how much longer');
    share(r.stress.max, 50, 2e-3, 'stress');
    share(r.safety, 4, 2e-3, 'safety');
    check(r.settled.ok, r.settled.why);
    near(r.reactions[0].force[2], -5000, 1, 'what holds it pulls back');
    share(r.energy, 5000 * r.displacement.max / 2, 5e-3, 'energy');
    const m = r.at([0, 0, 50]);
    near(m.stress[2], 50, 0.05);
    near(m.move[2], 0.0125, 5e-5);
});

test('a beam held at one end', () => {
    const l = 100, b = 8, h = 10, F = 300, s = cad.box(l, b, h, { at: [l / 2, 0, 0], name: 'beam' });
    const r = strength(s, { material: 'S355', fix: '<x', loads: [{ on: '>x', force: [0, 0, -F] }] }), I = b * h ** 3 / 12, { E, nu } = MATERIALS.S355;
    const bend = F * l ** 3 / (3 * E * I), shear = F * l * (12 + 11 * nu) / (10 * (1 + nu)) * 2 * (1 + nu) / (E * b * h);
    share(Math.abs(r.at([l, 0, h / 2]).move[2]), bend + shear, 0.01, 'the end goes down');
    // Half way along, clear of both ends.
    share(r.at([l / 2, 0, h]).stress[0], F * (l / 2) * (h / 2) / I, 0.01, 'the top is pulled');
    share(r.at([l / 2, 0, 0]).stress[0], -F * (l / 2) * (h / 2) / I, 0.01, 'the bottom is pushed');
    share(Math.abs(r.at([l / 2, 0, h / 2]).stress[5]), 1.5 * F / (b * h), 0.06, 'shear in the middle');
    check(r.settled.displacement < 0.01, 'the movement has settled');
});

test('a short post of wood is crushed, one of what only breaks when pulled is not', () => {
    const post = cad.box(90, 90, 200, { name: 'post' }), of = (material) => strength(post, { material, fix: ['post:bottom'], loads: [{ on: 'post:top', force: [0, 0, -1e5] }], solver: 'tetrahedra', size: 30, check: false, buckling: false }).safety;
    share(of('pine'), (MATERIALS.pine.crush * 90 * 90) / 1e5, 0.2, 'pine'); check(of('acrylic') > 20, 'acrylic is weighed by its pull alone');
});

test('a board that rests on its two ends, free to slide along itself', () => {
    const F = 300, ends = ['<x', '>x'].map((on) => ({ on, along: 'yz' })), { E, nu, yield: stands } = MATERIALS.pine;
    // Bricks come to no answer for a board so thin, so they get a stouter one.
    for (const [solver, l, b, h, size] of [['tetrahedra', 800, 250, 18, 16], ...(bro.kernel.gpu ? [['bricks', 300, 30, 30, 10]] : [])]) {
        const s = cad.box(l, b, h, { name: 'board' }), stress = (F * l / 8) / (b * h * h / 6), shear = (F * l / 8) * 1.2 * 2 * (1 + nu) / (E * b * h), sag = 5 * F * l ** 3 / (384 * E * b * h ** 3 / 12) + shear;
        const r = strength(s, { material: 'pine', fix: ends, loads: [{ on: 'board:top', force: [0, 0, -F] }], solver, size, check: false });
        // A wide board bends a little less than a narrow beam.
        share(r.displacement.max, sag, 0.05, `${solver}: the sag`);
        share(r.at([0, 0, 0]).stress[0], stress, 0.05, `${solver}: the stress in the middle`);
        share(r.safety, stands / stress, 0.1, `${solver}: safety`);
        near(r.reactions.reduce((v, q) => v + q.force[2], 0), F, 1, 'its ends bear it');
        throws(() => strength(s, { material: 'pine', fix: ends, loads: [{ on: 'board:top', force: [5, 0, -F] }], solver, size: 20, check: false }), /lets it slide/);
    }
});

test('a shaft that is twisted', () => {
    const d = 12, l = 60, T = 20000, s = cad.cylinder(d / 2, l, { name: 'shaft' }), r = strength(s, { material: 'C45', fix: 'shaft:bottom', loads: [{ on: 'shaft:top', torque: T, axis: { origin: [0, 0, 0], axis: 'z' } }] });
    const J = Math.PI * d ** 4 / 32, G = 210000 / 2.6;
    share(r.displacement.max / (d / 2), T * l / (G * J), 0.015, 'the turn');
    share(r.at([d / 2 - 1e-6, 0, l / 2]).vonMises, Math.sqrt(3) * T * (d / 2) / J, 0.03, 'stress at the skin');
});

test('a hole in a plate that is pulled', () => {
    const w = 60, d = 12, t = 4, S = 100, s = cad.box(160, w, t, { name: 'plate' }).subtract(cad.cylinder(d / 2, 20, { at: [0, 0, -5], name: 'hole' }));
    const r = strength(s, { material: 'S355', fix: '<x', loads: [{ on: '>x', force: [S * w * t, 0, 0] }], size: 1.6, check: false });
    // By what is left beside the hole (Heywood), and the share of it that a thick plate adds.
    const k = (2 + (1 - d / w) ** 3) / (1 - d / w);
    const at = Math.max(...[1, 2, 3].flatMap((z) => [-1, 1].map((y) => r.at([0, y * (d / 2 + 0.001), z]).stress[0])));
    share(at / S, k, 0.06, 'the stress at its side');
});

test('pressure, weight and a face to slide on', () => {
    const s = cad.box(30, 30, 40, { name: 'block' }), m = { E: 10000, nu: 0.3, yield: 50, density: 2000 };
    const r = strength(s, { material: m, fix: [{ on: 'block:bottom', slide: true }, { on: '<x', slide: true }, { on: '<y', slide: true }], loads: [{ on: 'block:top', pressure: 10 }], check: false });
    const c = r.at([15, 15, 40]);
    near(c.move[2], -10 / 10000 * 40, 2e-4);
    near(c.move[0], 0.3 * 10 / 10000 * 30, 1e-4, 'it is free to grow wider');
    near(vonMises(r.at([0, 0, 20]).stress), 10, 0.02);
    const own = strength(s, { material: m, fix: 'block:bottom', loads: [{ gravity: [0, 0, -9.81] }], check: false });
    share(own.reactions[0].force[2], 30 * 30 * 40 * 2000e-9 * 9.81, 1e-4, 'it is held by its weight');
});

test('a pin in a lug', () => {
    const lug = cad.extrude(cad.slot(40, 12), 8, { name: 'lug' }).hole({ on: 'lug:top', at: [[20, 0]], diameter: 10, name: 'eye' }).hole({ on: 'lug:top', at: [[-20, 0]], diameter: 10, name: 'root' });
    const r = strength(lug, { material: '42CrMo4', fix: 'root', loads: [{ on: 'eye', force: [8000, 0, 0], bearing: true }] });
    near(r.reactions[0].force[0], -8000, 20);
    near(r.applied[1], 0, 20, 'the push is even about its way');
    check(r.stress.max > 8000 / (8 * 14) && r.stress.max < 8 * 8000 / (8 * 14), `stress ${r.stress.max}`);
    const m = r.mesh();
    check(m.positions.length / 3 === m.colors.length / 4 && m.exaggerated > 1, 'a picture of it');
    check(/N\/mm2/.test(r.describe()), r.describe());
});

test('what cannot be answered says why', () => {
    const s = cad.box(10, 10, 10, { name: 'b' }), loads = [{ on: 'b:top', force: [0, 0, 1] }];
    throws(() => strength(s, { fix: { on: 'b:bottom', slide: true }, loads }), /lets it slide along x/);
    throws(() => strength(s, { loads }), /nothing holds/);
    throws(() => strength(s, { fix: 'b:bottom', loads: [{ on: 'b:top' }] }), /load 1 is/);
    throws(() => strength(s, { fix: 'b:bottom', loads, material: 'cheese' }), /not one of/);
    const p = principal([50, 0, 0, 0, 0, 0]);
    near(p[0], 50, 1e-9);
    near(p[2], 0, 1e-9);
    near(principal([0, 0, 0, 30, 0, 0])[0], 30, 1e-9);
});

test('left over by nothing', () => {
    const g = gridOf(cad.box(10, 10, 10), 5);
    check(solve(system(g, { E: 1, nu: 0.3 }, new Map()), new Float64Array(3 * g.nodes)).steps === 0, 'no load, no steps');
});

done('strength');
