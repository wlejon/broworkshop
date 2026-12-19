// The valley's world, with nothing drawn: it goes on, its stream is moved, it
// is found again a day later, and the stream is put back.
// Run: scripts/validate.sh demos/valley
import { check, eq, near, test, done } from "/lib/kit/test.js";
import { createLand, cellUnder, wrongWith, shiftOf, bed } from "/app/world/land.js";
import { made, live, refused, names, DAY } from "/app/tests/worlds.js";

const m = made(), host = await m.open();

await test('it goes on: the deer graze and the clock runs', async () => {
    const was = host.world.herd.each, t0 = host.world.time;
    await live(m, host, 60);
    near(host.world.time - t0, 60, 0.2, 'the clock');
    const went = host.world.herd.each.map((d, i) => Math.hypot(d.x - was[i].x, d.z - was[i].z));
    check(went.some((r) => r > 0.3), `nobody moved: ${went}`);
    check(host.world.herd.each.some((d) => d.eaten > 0), 'nobody ate');
});

await test('the same world goes on the same way', async () => {
    const run = async () => { const a = made(), h = await a.open(); await live(a, h, 20); const got = JSON.stringify(h.world.herd); h.close(); return got; };
    eq(await run(), await run());
});

await test('the stream is moved, and the grass and the deer go by it', async () => {
    const land = createLand(), { home } = host.world.herd, z = Math.round(home[1]), side = Math.sign(home[0] - land.middle(z));
    const course = [{ z, wide: 26, by: 11 * side }], moved = createLand(course), old = cellUnder(land.middle(z), z), fresh = cellUnder(moved.middle(z), z);
    eq(host.world.grass[old], 0, 'nothing grows in the stream');
    await host.change({ course });
    eq(host.world.grass[fresh], 0, 'nor where it is now');
    await live(m, host, 60);
    for (const d of host.world.herd.each) check(moved.pastEdge(d.x, d.z) > -0.5, `${d.name} is ${moved.pastEdge(d.x, d.z).toFixed(1)} m past the water`);
    check(moved.pastEdge(...host.world.herd.home) > 3, 'their pasture is dry');
    host.skip(3 * DAY);
    await live(m, host, 2);
    check(host.world.grass[old] > 0.1, `the old bed greens over: ${host.world.grass[old]}`);
    eq(host.world.grass[fresh], 0);
    // They drink from it where it is now.
    let drank = null;
    for (let t = 0; t < 5000 && !drank; t += 20) {
        await live(m, host, 20, () => null, 20);
        drank = host.world.herd.each.find((d) => d.down === 1 && moved.pastEdge(d.x, d.z) < 1);
    }
    check(drank, 'one of them drinks');
});

await test('it is closed, and found the same a day later; then the stream is put back', async () => {
    const before = host.world, course = host.course;
    host.close();
    const b = made(m.store.text);
    b.clock.ms = m.clock.ms + DAY * 1000;
    const again = await b.open(), { since, world } = again;
    near(since.seconds, DAY, 3, 'how long it was');
    near(world.time - before.time, DAY, 3, 'it went by in the world');
    eq(again.course, course, 'the stream is where it was put');
    eq(world.herd.each.map((d) => [d.name, d.stag, d.tone]), before.herd.each.map((d) => [d.name, d.stag, d.tone]), 'the same deer');
    check(world.herd.each.every((d, i) => d.eaten > before.herd.each[i].eaten), 'they have eaten');
    check(world.herd.drinks > before.herd.drinks, 'and drunk');
    console.log('       ' + (since.tale.map((t) => t.says).join(' ') || '(nothing to tell)'));
    while (again.course.length) await again.undo();
    const a = createLand(), c = createLand(again.course);
    for (let z = -60; z < 60; z += 0.7) eq(c.landAt(bed(z) + 3, z), a.landAt(bed(z) + 3, z), 'the land is as it was');
    await live(b, again, 40);
    check(again.world.herd.each.every((d) => a.pastEdge(d.x, d.z) > -2), 'the deer are out of it');
    await again.redo();
    eq(again.course, course, 'and it can be done again');
    again.close();
});

await test('a month, and a year, go by in good time', async () => {
    const a = made(), h = await a.open();
    for (const days of [30, 365]) {
        const t = perf.now();
        h.skip(days * DAY);
        await live(a, h, 2);
        const { grass } = h.world, mean = grass.reduce((s, g) => s + g, 0) / grass.length;
        console.log(`       ${days} days in ${(perf.now() - t).toFixed(0)} ms, the grass ${mean.toFixed(2)} thick, ${h.world.herd.drinks} drinks`);
        check(mean > 0.15, 'the deer have not eaten the valley bare');
    }
    h.close();
});

await test('a world saved with a rule that fails now opens all the same', async () => {
    const a = made(), h = await a.open();
    await live(a, h, 4);
    h.close();
    const record = JSON.parse(a.store.text);
    record.rules.deer = 'export default { begin() { nobody(); }, step() {}, pass() {} };';
    const again = await made(JSON.stringify(record)).open();
    check(!again.changed('deer'), 'the rule as it came is back');
    check(/nobody/.test(again.since.mended[0]), `it says so: ${again.since.mended}`);
    eq(names(again), names(h));
    again.close();
});

await test('a record that cannot be read is put aside, not lost', async () => {
    const a = made('{"course": ['), h = await a.open();
    eq([a.store.put, h.since.spoilt], ['{"course": [', true]);
    h.close();
});

await test('a course the stream cannot take is refused', async () => {
    const a = made(), h = await a.open();
    for (const course of [[{ z: 0, wide: 10, by: 9 }], [{ z: 0, wide: 60, by: 14 }], [{ z: NaN, wide: 30, by: 2 }], 'north', [{ z: 0, wide: 40, by: 8 }, { z: 4, wide: 40, by: 8 }]]) {
        check(wrongWith(course), 'it is wrong');
        await refused(h.change({ course }));
    }
    eq(h.course, []);
    near(shiftOf([{ z: 0, wide: 40, by: 8 }], 0), 8, 1e-9, 'a move is as far as it says');
    h.close();
});

done('valley: the world');
