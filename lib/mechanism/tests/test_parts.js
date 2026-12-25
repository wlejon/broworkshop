// Gears, cams, springs, bearings, fasteners and the drawings, by what the books say of them.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import * as M from '/lib/mechanism/index.js';

const { cad } = bro, RAD = Math.PI / 180;
// How long each takes to make and to check is printed.
const sound = (part, what) => {
    const t = performance.now(), s = typeof part === 'function' ? part() : part, made = performance.now(), c = s.check();
    console.log(`       ${what}: ${typeof part === 'function' ? `made in ${(made - t).toFixed(0)} ms, ` : ''}checked in ${(performance.now() - made).toFixed(0)} ms, ${s.faces().length} faces`);
    check(c.ok, `${what}: ${c.problems.join('; ')}`);
    return s;
};

test('a gear has its sizes', () => {
    const g = M.gear(24, { module: 2, width: 10, bore: 12, key: true });
    sound(() => g.solid, 'gear');
    eq([g.radius, g.tip, g.root], [24, 26, 21.5]);
    near(g.solid.bounds.max[0], 26, 1e-3, 'a tooth is on +x');
    // Half of the circle at the pitch radius is tooth.
    let inside = 0;
    for (let i = 0; i < 960; i++) { const a = (i + 0.5) * 2 * Math.PI / 960; if (g.solid.contains([24 * Math.cos(a), 24 * Math.sin(a), 5])) inside++; }
    near(inside / 960, 0.5, 0.03);
    throws(() => M.gear(3), /five or more/);
});

test('few teeth are undercut, and shifting the cutter helps', () => {
    const plain = M.gear(10, { module: 3 }), out = M.gear(10, { module: 3, shift: 0.45 });
    sound(plain.solid, 'ten teeth');
    sound(out.solid, 'ten teeth, shifted');
    near(out.tip - plain.tip, 1.35, 1e-9);
});

test('a pair fits without running into itself', () => {
    const o = { module: 2, width: 6 }, p = M.gearPair(17, 30, o);
    near(p.center, 47, 1e-9);
    near(p.angle, 20, 1e-6);
    check(p.contact > 1.5 && p.contact < 1.7, `teeth in mesh: ${p.contact}`);
    const a = M.gear(17, { ...o, backlash: 0.1 }).solid, b = M.gear(30, { ...o, backlash: 0.1 }).solid;
    for (const turned of [0, 4, 9.5]) {
        const x = a.rotate('z', turned), y = b.rotate('z', p.phase(0, turned)).move(p.center, 0, 0);
        check(x.interference(y).volume < 0.02, `turned ${turned}: they share ${x.interference(y).volume}`);
        check(x.distance(y).distance < 0.12, 'and all but touch');
    }
    const wide = M.gearPair(12, 30, { module: 2, shift: [0.4, 0.2] });
    check(wide.center > 42 && wide.center < 43.2 && wide.angle > 20, `shifted, they stand at ${wide.center}`);
    const f = p.forces(1000);
    near(f.along, 1000 / 17, 1e-9);
    near(f.apart / f.along, Math.tan(20 * RAD), 1e-9);
});

test('a gear in a ring', () => {
    const o = { module: 2, width: 5, backlash: 0.1 }, p = M.gearPair(18, 48, { module: 2, ring: true });
    near(p.center, 30, 1e-9);
    const ring = M.ringGear(48, o), a = M.gear(18, o);
    sound(ring.solid, 'ring');
    for (const turned of [0, 7]) check(a.solid.rotate('z', turned).move(30, 0, 0).interference(ring.solid.rotate('z', p.phase(0, turned))).volume < 0.05, `the planet at ${turned} runs free`);
});

test('a law of motion and its cam', () => {
    for (const name of Object.keys(M.LAWS)) {
        const [f, d, e] = M.LAWS[name], h = 1e-5;
        near(f(0), 0, 1e-12, name);
        near(f(1), 1, 1e-12, name);
        for (const t of [0.05, 0.3, 0.6, 0.95]) {
            near((f(t + h) - f(t - h)) / (2 * h), d(t), 1e-6, `${name}, its speed`);
            near((d(t + h) - d(t - h)) / (2 * h), e(t), 1e-4, `${name}, how that changes`);
        }
    }
    throws(() => M.motionLaw([{ rise: 5, over: 100 }, { over: 260 }]), /ends 5 mm/);
    const law = M.motionLaw([{ rise: 12, over: 100, law: 'cycloidal' }, { over: 60 }, { rise: -12, over: 120, law: 'modified sine' }, { over: 80 }]);
    const c = M.cam(law, { base: 30, roller: 8, width: 10, bore: 12 });
    sound(() => c.solid, 'cam');
    check(c.pressure.most > 10 && c.pressure.most < 35, `pressure ${c.pressure.most}`);
    // The roller put where the law says touches the cam and does not cut it.
    const roller = cad.cylinder(8, 10);
    for (const turned of [0, 40, 77, 130, 200, 250, 300]) {
        const at = roller.move(0, c.height + law.at(turned), 0), cut = c.solid.rotate('z', turned);
        check(cut.interference(at).volume < 0.2, `at ${turned} they share ${cut.interference(at).volume}`);
        near(cut.distance(at).distance, 0, 0.01, `at ${turned}`);
    }
    throws(() => M.cam(M.motionLaw([{ rise: 40, over: 40 }, { rise: -40, over: 320 }]), { base: 12, roller: 14 }), /bends with/);
});

test('a spring', () => {
    const s = M.spring({ wire: 2, diameter: 16, coils: 6, free: 45 });
    near(s.rate, 81500 * 16 / (8 * 4096 * 6), 1e-9);
    near(s.force(35), 10 * s.rate, 1e-9);
    sound(() => s.solid, 'spring');
    const long = Math.PI * 16 * 8;
    near(s.solid.volume, Math.PI * long, Math.PI * long * 0.03, 'as much as its wire');
    near(s.solid.bounds.size[2], 45, 0.2);
    throws(() => M.spring({ wire: 2, diameter: 16, coils: 6, free: 15 }), /coils touch/);
});

test('what is bought', () => {
    for (const size of Object.keys(M.SCREWS)) for (const head of ['cap', 'hex']) sound(() => M.screw(size, 20, { head }).solid, `${size} ${head}`);
    const s = M.screw('M8', 30);
    near(s.area, 36.6, 0.1);
    near(s.torque / 1000, 26.4, 0.5, 'N m to tighten an M8 8.8');
    eq(s.solid.threads[0].length, 28);
    sound(M.nut('M6').solid, 'nut');
    sound(M.washer('M6').solid, 'washer');
    for (const size of Object.keys(M.BEARINGS)) sound(() => M.bearing(size).solid, `bearing ${size}`);
    const open = M.bearing(6204, { open: true });
    check(open.balls.length >= 7, 'balls');
    check(open.inner.interference(open.balls[0]).volume < 1e-3 && open.outer.interference(open.balls[0]).volume < 1e-3, 'the balls run in the grooves');
    const life = M.bearingLife(6204, { radial: 1350, rpm: 1000 });
    near(life.turns, 1e9, 1);
    near(life.hours, 1e9 / 60000, 1e-3);
    check(M.bearingLife(6204, { radial: 1350, axial: 1000 }).load > 1350, 'thrust counts');
});

test('a shaft, its key and a wheel go together', () => {
    const s = M.shaft([{ diameter: 17, length: 14 }, { diameter: 20, length: 30, key: { length: 20 } }, { diameter: 17, length: 14 }]), k = M.key(20, 20), g = M.gear(30, { module: 2, width: 20, bore: 20, key: true });
    sound(s.solid, 'shaft');
    near(s.solid.bounds.size[2], 58, 1e-6);
    eq(s.solid.faces({ type: 'cylinder', radius: 8.5 }).length, 2);
    // The bore has the shaft's size: what they share is no more than the facets' sag.
    check(s.solid.interference(g.solid.move(0, 0, 19)).volume < 1, 'the wheel is on its seat');
    check(k.solid.move(0, 0, 19).interference(g.solid.move(0, 0, 19)).volume < 1e-3, 'the key is in its way');
});

test('taken apart, and drawn', () => {
    const plate = cad.box(60, 60, 10, { name: 'plate' }).hole({ on: 'plate:top', clears: 'M8', name: 'hole' }), lid = cad.box(50, 50, 6, { name: 'lid' }).hole({ on: 'lid:top', clears: 'M8', name: 'hole' }), w = M.washer('M8');
    const m = M.machine('stack').part('plate', plate).part('lid', lid, { at: [0, 0, 10] }).part('washer', w, { at: [0, 0, 16] }).part('screw', M.screw('M8', 25), { at: [0, 0, 17.6] });
    m.coincident(['plate', 'plate:top'], ['lid', 'lid:bottom']).coincident(['lid', 'lid:top'], ['washer', 'washer:bottom']).coincident(['washer', 'washer:top'], ['screw', 'head:bottom']);
    m.concentric(['plate', 'z'], ['lid', 'z']).concentric(['plate', 'z'], ['washer', 'z']).concentric(['plate', 'z'], ['screw', 'z']);
    const shift = M.explode(m, { gap: 5 });
    eq(shift.plate, [0, 0, 0]);
    near(shift.lid[2], 5, 1e-6);
    check(shift.washer[2] > shift.lid[2] && shift.screw[2] >= shift.washer[2] + 25, 'each goes past what is below it');
    const parts = M.apart(m, shift);
    for (let i = 0; i < 4; i++) for (let k = i + 1; k < 4; k++) eq(parts[i].solid.interference(parts[k].solid).volume, 0);
    const svg = M.explodedView(m).svg();
    check(svg.includes('M8x25 ISO 4762 8.8') && svg.includes('stack'), 'the list and the title are on it');
    const steps = M.assemblySteps(m);
    eq(steps.length, 3);
    check(steps[2].svg().includes('step 3 of 3'), 'the last step');
    eq(M.partsList(m).map((r) => r.count), [1, 1, 1, 1]);
});

done('standard parts');
