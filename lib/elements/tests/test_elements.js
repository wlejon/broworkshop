// Machine elements against what the books and the standards' tables say. No solid is made here.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import * as E from '/lib/elements/index.js';

const share = (a, b, by, what) => near(a, b, Math.abs(b) * by, what), um = (l) => [Math.round(l.lower * 1000), Math.round(l.upper * 1000)];

test('limits as ISO 286 has them', () => {
    for (const [size, name, lower, upper] of [[25, 'H7', 0, 21], [25, 'g6', -20, -7], [25, 'k6', 2, 15], [25, 'P7', -35, -14], [25, 'K7', -15, 6], [25, 'M7', -21, 0], [25, 'N9', -52, 0], [25, 's6', 35, 48], [50, 'f7', -50, -25], [100, 'S7', -93, -58], [60, 'u6', 87, 106], [6, 'js9', -15, 15], [300, 'M6', -41, -9], [40, 'k11', 0, 160]]) eq(um(E.limits(size, name)), [lower, upper], `${size} ${name}`);
    throws(() => E.limits(25, 'Hh7'), /class|capitals/);
    throws(() => E.limits(600, 'H7'), /500/);
    const f = E.fit(25, 'H7', 'g6');
    eq(f.kind, 'loose'); near(f.least, 0.007, 1e-9); near(f.most, 0.041, 1e-9);
    eq(E.fit(25, 'H7', 'k6').kind, 'either');
    eq(E.fit(25, 'H7', 's6').kind, 'pressed');
});

test('a press fit by Lame', () => {
    // Solid shaft and hub of one steel: p = E d / (2 D) (1 - (D / hub)^2).
    const p = E.pressFit(50, { length: 60, hub: 100, rough: 0, torque: 300000 });
    share(p.pressure[1], 210000 * (0.059 / 50) / 2 * (1 - 0.25), 1e-6, 'the tightest');
    share(p.pressure[0], 210000 * (0.018 / 50) / 2 * (1 - 0.25), 1e-6, 'the loosest');
    share(p.torque, 0.12 * p.pressure[0] * Math.PI * 50 * 60 * 25, 1e-9);
    check(E.pressFit(50, { length: 10, hub: 100, torque: 3e6 }).faults.length > 0, 'too short');
});

test('tolerances together', () => {
    const s = E.stack([{ name: 'a', size: 30, tolerance: 0.1 }, { name: 'b', size: 10, tolerance: 0.1, way: -1 }, { name: 'c', size: 19.8, tolerance: [0, -0.1], way: -1 }], { min: 0 });
    near(s.middle, 0.25, 1e-9); near(s.worst.min, 0, 1e-9); near(s.worst.max, 0.5, 1e-9);
    near(s.chance.spread, Math.hypot(0.1, 0.1, 0.05) / 3, 1e-9);
    check(s.kept && s.ok, s.text);
    near(E.stack([{ name: 'a', size: 0, tolerance: 0.3 }], { max: 0.1 }).outside, 0.15866, 1e-4, 'one spread');
    const t = E.stack([{ name: 'x', size: 30, tolerance: 0.1 }, { name: 'y', size: 40, tolerance: 0.1 }], { of: ({ x, y }) => Math.hypot(x, y) });
    near(t.middle, 50, 1e-9); near(t.worst.max, Math.hypot(30.1, 40.1), 1e-9);
    share(t.chance.spread, 0.1 / 3, 0.03);
    share(t.shares[0].share, 0.64, 1e-3); eq(t.shares[0].name, 'y');
});

test('a spring that is pushed', () => {
    const s = E.compression({ low: [20, 40], high: [60, 30], cycles: 1e6, inside: 8 });
    check(s.ok, s.text);
    share(s.rate, 4, 1e-6); near(s.force(40), 20, 1e-6); near(s.force(30), 60, 1e-6);
    check(s.diameter - s.wire >= 8, 'the room inside');
    const weak = E.compression({ low: [20, 40], high: [60, 30], wire: 0.8, diameter: 10, coils: 3 });
    check(!weak.ok, 'thin wire is told of');
    throws(() => E.compression({ low: [60, 40], high: [20, 30] }), /greater force/);
});

test('a spring that is pulled', () => {
    const s = E.extension({ low: [10, 60], high: [40, 90] });
    check(s.ok, s.text);
    near(s.force(60), 10, 0.05); near(s.force(90), 40, 0.2);
});

test('a spring that is turned', () => {
    const s = E.torsion({ low: [100, 0], high: [500, 90], arm: 30 });
    check(s.ok, s.text);
    share(s.rate, 400 / 90, 1e-6);
});

test('teeth by Lewis', () => {
    // The books' table, for teeth of 20 degrees loaded at the tip.
    for (const [z, y] of [[17, 0.303], [20, 0.322], [30, 0.359], [50, 0.409], [100, 0.447]]) share(E.lewis(z).form, y, 0.12, `${z} teeth`);
    // Shigley: 16 teeth of 8 to the inch at 1200 turns, cut.
    near(E.QUALITY.cut(3.19), 1.523, 0.001);
});

test('a pair of gears holds or not', () => {
    const o = { module: 3, width: 30, torque: 40000, rpm: 1000, materials: ['42CrMo4', 'C45'], quality: 'cut', shock: 1, spread: 1 }, g = E.gearStrength(20, 60, o);
    share(g.load, 40000 / 30, 1e-9); near(g.speed, Math.PI, 1e-3);
    // Hertz, written out as the books do.
    const cp = Math.sqrt(1 / (Math.PI * 2 * (1 - 0.09) / 210000)), kv = (6.1 + Math.PI) / 6.1, i = Math.cos(20 * Math.PI / 180) * Math.sin(20 * Math.PI / 180) / 2 * 3 / 4;
    share(g.pressure, cp * Math.sqrt(g.load * kv / (30 * 60 * i)), 1e-3);
    const bad = E.gearStrength(20, 60, { ...o, torque: 400000 });
    check(!bad.ok && bad.faults.length >= 2, bad.text);
    check(E.gearStrength(20, 60, { ...o, helix: 20 }).pressure < g.pressure, 'slanted teeth are easier on the flanks');
    const found = E.gearsFor(20, 60, { torque: 40000, rpm: 1000 });
    check(found.ok && !E.gearStrength(20, 60, { torque: 40000, rpm: 1000, module: E.MODULES[E.MODULES.indexOf(found.module) - 1], width: 10 * E.MODULES[E.MODULES.indexOf(found.module) - 1] }).ok, 'the least module');
});

test('pairs of helical and bevel gears', () => {
    const h = E.helicalPair(17, 30, { module: 2, helix: 20 }), p = E.bevelPair(18, 27, { module: 2, width: 8, torque: 5000 });
    near(h.center, 47 / Math.cos(20 * Math.PI / 180), 1e-9);
    near(h.forces(1000).thrust / h.forces(1000).along, Math.tan(20 * Math.PI / 180), 1e-9);
    near(p.cones[0] + p.cones[1], 90, 1e-9); near(Math.tan(p.cones[0] * Math.PI / 180), 18 / 27, 1e-9);
    const f = p.forces(5000);
    near(f.first.radial, f.second.thrust, 1e-9, 'what pushes the one apart pushes the other along');
});

test('belts and chains', () => {
    const l = E.loop(20, 20, 100);
    near(l.length, 200 + 40 * Math.PI, 1e-9); near(E.centerFor(20, 40, E.loop(20, 40, 150).length), 150, 1e-6);
    const b = E.toothedBelt({ teeth: [20, 60], belt: 'HTD 5M', center: 150, power: 200, rpm: 1500 });
    check(b.ok, b.text);
    share(b.pull, 200 / (2 * Math.PI * 25) / (20 * 5 / (2 * Math.PI) / 1000), 1e-9);
    near(b.count, Math.round(b.count), 0); near(b.tight - b.slack, b.pull, 1e-9);
    const v = E.veeBelt({ diameters: [100, 250], belt: 'SPZ', center: 400, power: 1500, rpm: 1450 });
    check(v.ok, v.text); share((v.tight - v.slack) * v.count, 1500 * 1.3 / v.speed, 1e-9);
    const c = E.chain({ teeth: [17, 51], chain: '08B', center: 500, power: 1000, rpm: 500 });
    check(c.ok, c.text); eq(c.links % 2, 0);
    share(c.radii[0], 34.56, 1e-3, 'as ISO 606 has it');
});

test('a bearing by its life', () => {
    const b = E.bearingFor({ bore: 20, radial: 1350, rpm: 1000, hours: 10000, shock: 1 });
    check(b.ok && b.life >= 10000, b.text); eq(b.size, '6204');
    check(!E.bearingFor({ bore: 20, radial: 9000, rpm: 3000, hours: 20000 }).ok, 'none is strong enough');
});

test('a place of a shaft that tires', () => {
    // Shigley, example 7-1: 1.62 by Goodman.
    const s = E.section({ diameter: 27.94, wide: 41.91, round: 2.794, bending: 142360, torque: 124300, material: { from: 'C45', tensile: 724, yield: 565, endurance: { stress: 362, cycles: 1e6, forever: true } } });
    share(s.tires, 1.62, 0.04); near(s.raised[0], 1.58, 0.05); near(s.raised[1], 1.39, 0.05);
});

test('a shaft on two bearings', () => {
    // An even one with a load in the middle: F l^3 / 48 E I, and F l^2 / 16 E I at its ends.
    const I = Math.PI * 20 ** 4 / 64, s = E.shaft([{ diameter: 20, length: 200 }], { bearings: [0, 200], loads: [{ at: 100, force: [0, -1000] }] });
    share(s.bends.most, 1000 * 200 ** 3 / (48 * 210000 * I), 1e-4); near(s.bends.at, 100, 1e-9);
    share(s.bends.slopes[0], 1000 * 200 ** 2 / (16 * 210000 * I), 1e-4);
    near(s.carry[0].radial, 500, 1e-6);
    // Whirling by its own weight: (pi / l)^2 sqrt(E I / m).
    share(s.critical, (Math.PI / 0.2) ** 2 * Math.sqrt(210e9 * I * 1e-12 / (7850 * Math.PI * 1e-4)) * 30 / Math.PI, 0.01);
    // A thrust beside the axis is held by a couple.
    const t = E.shaft([{ diameter: 20, length: 200 }], { bearings: [0, 200], loads: [{ at: 50, thrust: 400, radius: 30 }] });
    near(t.carry[0].radial, 60, 1e-6); near(t.carry[1].radial, 60, 1e-6); near(t.carry[0].thrust, 400, 1e-9);
    const steps = [{ diameter: 17, length: 14, round: 0.6 }, { diameter: 22, length: 40, round: 0.6, key: { length: 28 } }, { diameter: 17, length: 14 }, { diameter: 14, length: 30, key: { length: 20 } }], r = E.shaft(steps, { bearings: [7, 61], rpm: 700, loads: [{ name: 'gear', at: 34, force: [900, 330], torque: 20000 }, { name: 'pulley', at: 83, force: [-200, 0], torque: -20000 }] });
    eq(r.places.length, 6);
    check(r.places.some((p) => p.where.includes('keyway on 14')), r.text);
    throws(() => E.shaft(steps, { bearings: [7, 61], loads: [{ at: 34, torque: 5 }] }), /nowhere out/);
});

test('seals', () => {
    const l = E.lipSeal(20, { rpm: 1500 });
    check(l.ok, l.text);
    check(!E.lipSeal(50, { rpm: 9000 }).ok, 'too fast');
    const o = E.oring({ bore: 40, moving: true });
    check(o.ok, o.text); near(o.groove.diameter + 2 * o.groove.depth, 40, 1e-9);
    check(o.fill < 0.85 && o.stretch < 0.05, 'room and stretch');
});

done('elements');
