// Machine elements as solids: whole, of the right size, and running together.
import { check, done, near, test } from '/lib/kit/test.js';
import * as E from '/lib/elements/index.js';

// How long each takes to make and to check is printed.
const sound = (make, what) => {
    const t = performance.now(), s = make(), made = performance.now(), c = s.check();
    console.log(`       ${what}: made in ${(made - t).toFixed(0)} ms, checked in ${(performance.now() - made).toFixed(0)} ms, ${s.faces().length} faces`);
    check(c.ok, `${what}: ${c.problems.join('; ')}`);
    return s;
};

test('seals and a shaft', () => {
    sound(() => E.lipSeal(20).solid, 'lip seal');
    sound(() => E.oring({ bore: 40 }).solid, 'O-ring');
    const steps = [{ diameter: 17, length: 14, round: 0.6 }, { diameter: 22, length: 40, round: 0.6, key: { length: 28 } }, { diameter: 17, length: 14 }];
    sound(() => E.shaft(steps, { bearings: [7, 61], loads: [{ at: 34, force: [0, 500] }] }).solid, 'shaft with rounds');
});

test('a belt on its wheels, and a sprocket', () => {
    const b = E.toothedBelt({ teeth: [20, 60], belt: 'HTD 5M', center: 150, power: 200, rpm: 1500 });
    sound(() => b.solid, 'belt');
    const w = sound(() => b.wheels({ bore: 8 })[0].solid, 'pulley');
    check(w.interference(E.band(...b.radii, b.center, { inner: -0.571, outer: 1, width: 5, offset: 3 })).volume < 3, 'the belt lies on it, but for the facets');
    sound(() => E.sprocket(17, { bore: 16 }).solid, 'sprocket');
});

test('springs', () => {
    const p = E.extension({ low: [35, 36.5], high: [80, 41.35], wire: 2, diameter: 14, coils: 6 }), b = sound(() => p.solid, 'pulled spring').bounds;
    near(b.min[2], -p.wire, 0.1 * p.wire, 'the loop hangs on z = 0');
    near(b.max[2], p.free + p.wire, 0.1 * p.wire);
    sound(() => E.torsion({ low: [0, 0], high: [1085, 90], arm: 30, wire: 2, diameter: 16, coils: 4 }).solid, 'turned spring');
});

test('bevel gears run together', () => {
    const o = { module: 2, width: 8, backlash: 0.1 }, a = E.bevel(18, { ...o, mate: 27, bore: 8 }), b = E.bevel(27, { ...o, mate: 18, bore: 10 }), at = E.bevelPair(18, 27, { module: 2, width: 8 }).place(a, b);
    sound(() => a.solid, 'bevel gear'); sound(() => b.solid, 'its mate');
    const other = b.solid.rotate('z', at.turn).rotate(...at.rotate).move(...at.at), shared = a.solid.interference(other).volume;
    check(shared < 0.3, `they share ${shared}`);
    check(a.solid.distance(other).distance < 0.15, 'and all but touch');
});

test('helical gears run together', () => {
    const o = { module: 2, width: 8, backlash: 0.1 }, p = E.helicalPair(17, 20, { module: 2, helix: 20 });
    const a = sound(() => E.helical(17, { ...o, helix: 20 }).solid, 'helical gear'), b = E.helical(20, { ...o, helix: -20 }).solid, shared = a.interference(b.rotate('z', p.phase(0, 0)).move(p.center, 0, 0)).volume;
    check(shared < 0.05, `they share ${shared}`);
    sound(() => E.helical(17, { ...o, helix: 25, double: true, bore: 10 }).solid, 'double');
});

done('elements as solids');
