// What has an engine: the engine as it is made by its numbers (make/engine.js),
// how it runs and pulls (world/works.js), and what it is heard by (sounds/engines.js).
// Run: bro-headless --no-gpu --grant net,files demos/valley demos/valley/tests/test_works.js
import { check, eq, near, test, throws, done } from "/lib/kit/test.js";
import { createKit, build } from "/app/make/kit.js";
import { sizeOf } from "/app/make/engine.js";
import { stepsOf } from "/app/sounds/machines.js";
import { clank, engine as engineLoop, firings, prop, wheels } from "/app/sounds/engines.js";
import { followed, gearsOf, runs, spins } from "/app/world/works.js";

const made = (look) => { const { kit, recipe } = createKit({ ground: () => 0 }); look(kit); return recipe(); };
const tall = (r) => { let y = -99; for (const { at, data: { positions: p } } of build(r).groups) for (let i = 1; i < p.length; i += 3) y = Math.max(y, p[i] + at[1]); return y; };

await test('engines of every kind can be made, and are as large as their litres', () => {
    for (const o of [{}, { cylinders: 1, litres: 0.3 }, { cylinders: 8 }, { cylinders: 6, layout: 'flat' }, { cylinders: 9, layout: 'radial', litres: 12 }, { fuel: 'diesel', cylinders: 6, litres: 9 }, { fuel: 'steam' }, { fuel: 'electric' }, { fuel: 'jet' }]) {
        const r = made((k) => k.engine(o));
        check(r.makes.length > 2 && r.works.engine.redline > r.works.engine.idle, JSON.stringify(o));
        build(r);
    }
    eq(made((k) => k.engine({ cylinders: 8 })).works.engine.layout, 'vee');
    const [small, large] = [1, 8].map((litres) => sizeOf(made((k) => k.engine({ cylinders: 4, litres })).works.engine));
    near(large.long / small.long, 2, 0.01, 'eight times the litres, twice as long');
    throws(() => made((k) => k.engine({ layout: 'vee', cylinders: 5 })), /even number/);
    throws(() => made((k) => k.engine({ fuel: 'hay' })), /there is no fuel/);
});

await test('a car is shaped by its engine', () => {
    const car = (o) => made((k) => k.car({ style: 'sports', ...o })), small = car({ engine: { cylinders: 4, litres: 1.2 } }), large = car({ engine: { cylinders: 12, litres: 9 } });
    const long = (r) => Math.max(...Object.values(r.parts).map((p) => p.at[2])) - Math.min(...Object.values(r.parts).map((p) => p.at[2]));
    check(long(large) > long(small) + 0.2, `its nose makes room for it: ${long(small).toFixed(2)}, ${long(large).toFixed(2)}`);
    const bare = car({ bonnet: false });
    check(bare.parts.fan && !small.parts.fan, 'without its bonnet its engine is seen');
    eq(car({ engine: { fuel: 'electric' } }).works.engine.fuel, 'electric');
    check(tall(car({})) < 1.5, 'and it is no taller for it');
    check(made((k) => k.plane({})).works.flies && made((k) => k.propeller({})).works.engine, 'a plane has one, and so has whatever has a propeller');
});

const four = made((k) => k.car({})).works;
/** It draws away for `s` seconds with `gas`: what it did by the tenth of a second. */
const drive = (works, s, gas, fast, v = 0) => { const run = {}, all = []; for (let t = 0; t < s; t += 0.02) { v += runs(works, run, 0.02, { v, gas, fast }) * 0.02; all.push({ v, rpm: run.rpm, gear: run.gear }); } return all; };

await test('it goes up through its gears to as fast as it was made to go', () => {
    const all = drive(four, 40, 1, 24), shifts = all.filter((a, i) => i && a.gear !== all[i - 1].gear);
    eq(shifts.map((a) => a.gear), [2, 3, 4, 5]);
    near(all.at(-1).v, 24, 0.8, 'its most');
    check(all.every(({ rpm }) => rpm >= four.engine.idle - 1 && rpm <= four.engine.redline), 'within its revs');
    const before = all.findIndex((a) => a.gear === 2), dropped = Math.min(...all.slice(before, before + 25).map((a) => a.rpm));
    check(dropped < 0.85 * all[before].rpm, `its revs fall as it changes: ${Math.round(all[before].rpm)} to ${Math.round(dropped)}`);
    check(gearsOf(four, 24).every((v, i, a) => !i || v > a[i - 1]), 'each gear is for faster');
});
await test('more engine pulls harder, and gently driven it changes early', () => {
    const big = { ...four, engine: { ...four.engine, power: 3 * four.engine.power } };
    const to = (works) => drive(works, 20, 1, 24).findIndex((a) => a.v > 15);
    check(to(big) < to(four), `${to(big)} of ${to(four)}`);
    const at = (gas) => drive(four, 30, gas, 24).find((a) => a.gear === 2).rpm;
    check(at(0.4) < 0.8 * at(1), 'early');
});
await test('what others drive runs by how it goes, and is stopped once it has stood', () => {
    const run = {};
    for (let i = 0; i < 100; i++) followed(four, run, 0.05, { v: Math.min(12, i * 0.2) });
    check(run.rpm > 1500 && run.gear > 1, JSON.stringify(run));
    for (let i = 0; i < 200; i++) followed(four, run, 0.05, { v: 0 });
    check(run.still > 5, 'it stands');
    const air = {}, plane = made((k) => k.plane({})).works;
    for (let i = 0; i < 200; i++) spins(plane, air, 0.05, 1);
    near(air.rpm, plane.engine.redline, 5);
});

const sr = 12000, level = (x) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);
/** How much of `hz` there is in `x`. */
const at = (x, hz) => { let a = 0, b = 0; for (let i = 0; i < x.length; i++) { const w = 2 * Math.PI * hz * i / sr; a += x[i] * Math.cos(w); b += x[i] * Math.sin(w); } return 2 * Math.hypot(a, b) / x.length; };
await test('each is heard by its own firing, in a loop without a seam', () => {
    for (const o of [{ cylinders: 4 }, { cylinders: 8 }, { cylinders: 2, layout: 'vee' }, { cylinders: 7, layout: 'radial', litres: 9 }, { fuel: 'diesel' }, { fuel: 'steam' }, { fuel: 'electric' }, { fuel: 'jet' }]) {
        const { engine } = made((k) => k.engine(o)).works, steps = stepsOf(engine);
        check(steps[0] === engine.idle && steps.at(-1) === engine.redline && steps.every((v, i) => !i || v / steps[i - 1] < 1.5 || steps.length === 9), `${steps}`);
        for (const [rpm, load] of [[steps[1], 0.1], [steps.at(-2), 1]]) {
            const x = engineLoop(sr, 1, { engine, rpm, load });
            let most = 0;
            for (let i = 1; i < x.length; i++) most = Math.max(most, Math.abs(x[i] - x[i - 1]));
            check(x.every(Number.isFinite) && level(x) > 0.03 && level(x) < 0.2 && Math.abs(x[0] - x.at(-1)) <= most, `${JSON.stringify(o)} at ${rpm}: ${level(x).toFixed(3)}`);
        }
    }
    const { engine } = four, x = engineLoop(sr, 1, { engine, rpm: 3000, load: 1 });
    check(at(x, 100) + at(x, 200) > 5 * (at(x, 83) + at(x, 171)), 'a four at 3000 turns fires a hundred times a second');
    const cross = firings({ cylinders: 8, layout: 'vee' }), gaps = cross.filter((f) => f.bank === 0).map((f) => f.at);
    check(new Set(gaps.map((g, i) => Math.round(8 * ((gaps[(i + 1) % gaps.length] - g + 1) % 1)))).size > 1, 'the banks of an eight fire unevenly: its burble');
    for (const s of [prop(sr, 1, { blades: 3, r: 1.2, rpm: 1500 }), wheels(sr, 1, { kind: 'tyre' }), wheels(sr, 1, { kind: 'wood' }), wheels(sr, 1, { kind: 'slide' }), ...['shift', 'start', 'thud', 'crash'].map((k) => clank(sr, 1, k))]) check(s.every(Number.isFinite) && level(s) > 0.01, 'and the rest');
});
done('valley: engines');
