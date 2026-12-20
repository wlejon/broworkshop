// What is done to the valley at a touch: each act does what it says, at once
// and with nobody thinking about it, and can be undone.
// Run: scripts/validate.sh demos/valley
import { check, eq, near, test, done } from "/lib/kit/test.js";
import { KINDS, moduleOf } from "/app/make/kinds.js";
import { createKit, build } from "/app/make/kit.js";
import { colourable, measuresOf, scaled } from "/app/make/props.js";
import { createActs, downFrom, placeFor, wrongWithAct } from "/app/world/acts.js";
import { createLand } from "/app/world/land.js";
import { arranged } from "/app/world/arrange.js";
import { wrongWithPanel } from "/app/world/roles.js";
import { live, made, refused } from "/app/tests/worlds.js";

const m = made(), host = await m.open(), act = createActs(host), me = { at: [25, 20], yaw: 0, gaze: [25, 0, 8] };
const ids = () => Object.keys(host.things).sort();

await test('a thing is put where one points, made otherwise, turned, moved and copied', async () => {
    const { ids: [id] } = await act({ do: 'put', kind: 'tree' }, me), t = () => host.things[id];
    eq([id, t().kind], ['tree', 'tree']);
    near(t().x, 25, 0.5, 'where one points');
    await act({ do: 'put', id, options: { high: 4 } });
    check(/high: 4/.test(t().text) && t().x === 25, t().text);
    await act({ do: 'size', id, by: 1.5 });
    near(t().options.high, 6, 1e-9, 'half as high again');
    const { yaw } = t();
    await act({ do: 'turn', id, by: 0.5 });
    near(t().yaw, yaw + 0.5, 0.011, 'it is turned');
    await act({ do: 'move', id, x: 30, z: 12 });
    eq([host.world.things[id].x, host.world.things[id].z], [30, 12]);
    const { ids: [other] } = await act({ do: 'copy', id, x: 35, z: 12 });
    eq([other, host.things[other].options.high], ['tree2', 6]);
});

await test('many are taken away at once, and come back at once', async () => {
    await act({ do: 'put', kind: 'horse', x: 40, z: 10 });
    await act({ do: 'put', id: 'cart', kind: 'cart', does: { pulled: { by: 'horse' } } });
    const all = ids(), t0 = Date.now(), { says } = await act({ do: 'remove', ids: all }), ms = Date.now() - t0;
    eq([says, ids(), Object.keys(host.world.things), host.past.at(-1)], [`${all.length} things were taken away`, [], [], says]);
    check(ms < 400, `it took ${ms} ms`);
    await live(m, host, 1, () => [20, 20], 0.5);
    check((await act({ do: 'undo' })).undone, 'undone');
    eq([ids(), Object.keys(host.recipes).sort()], [all, all]);
    await act({ do: 'redo' });
    eq(ids(), []);
    await act({ do: 'undo' });
    // What draws another can go: the other stands.
    await act({ do: 'remove', id: 'horse' });
    await live(m, host, 2, () => [20, 20], 0.5);
    check(host.world.things.cart && !host.world.faults?.length, 'the cart stands there still');
    await act({ do: 'remove', ids: ids() });
});

await test('what was being tried when another was taken away does not bring it back', async () => {
    await act({ do: 'put', kind: 'lantern', x: 30, z: 10 });
    await act({ do: 'put', kind: 'table', x: 36, z: 10 });
    const t = await host.try({ thing: 'table', put: { text: moduleOf('table', { long: 2 }) } }), other = await host.try({ thing: 'lantern', put: { text: moduleOf('lantern', { at: [0, 0], high: 3 }) } });
    await act({ do: 'remove', id: 'lantern' });
    await t.keep();
    eq([ids(), /long: 2/.test(host.things.table.text)], [['table'], true]);
    check(/taken away meanwhile/.test((await refused(other.keep())).message), 'and it is told of');
    eq(ids(), ['table']);
    await act({ do: 'remove', id: 'table' });
});

await test('the stream is made broad, a mountain raised, and both undone', async () => {
    const land = () => createLand(host.course);
    await act({ do: 'stream', width: 9 });
    for (const z of [-200, 0, 200]) near(2 * land().halfWidth(z), 9, 0.9, `at ${z}`);
    await act({ do: 'stream', width: 4 });
    near(2 * land().halfWidth(0), 4, 0.9, 'and narrower: the last word counts');
    await act({ do: 'stream', width: 12, z: 50, along: 30 });
    check(2 * land().halfWidth(50) > 11 && 2 * land().halfWidth(-50) < 5, 'only there');
    await act({ do: 'hill', x: 90, z: 0, high: 60, wide: 80 });
    check(land().landAt(90, 0) > 45, `${land().landAt(90, 0)} m up`);
    await act({ do: 'hill', x: 88, z: 2, high: 0 });
    check(host.course.every((c) => c.high === undefined), 'it is gone');
    for (let i = 0; i < 5; i++) await act({ do: 'undo' });
    eq(host.course, []);
});

await test('a zip wire is turned down the hill it stands on', () => {
    const slope = createLand([]), ends = (x, z, yaw, long) => slope.landAt(x + long * Math.sin(yaw), z + long * Math.cos(yaw)), at = placeFor(host, slope, { at: [50, -14], yaw: 0, gaze: [60, 0, -20] }, 'zip wire');
    check(ends(at.x, at.z, at.yaw, 30) < slope.landAt(at.x, at.z) - 2, `from ${slope.landAt(at.x, at.z)} to ${ends(at.x, at.z, at.yaw, 30)}`);
    // (One told a way that will do is left so, and one told to go up is not.)
    eq(downFrom(slope, at.x, at.z, 30, at.yaw + 0.2), at.yaw + 0.2);
    near(downFrom(slope, at.x, at.z, 30, at.yaw + Math.PI), at.yaw, 1e-9);
    // (Nor does it run into what stands below.)
    const below = { x: at.x + 20 * Math.sin(at.yaw), z: at.z + 20 * Math.cos(at.yaw) }, other = downFrom(slope, at.x, at.z, 30, at.yaw, [below]);
    check(Math.abs(Math.sin((other - at.yaw) / 2)) > 0.05, `${other} and ${at.yaw}`);
});

await test('things are set out in a ring, a row and a grid, none in another', () => {
    const items = [['a', 10], ['b', 2], ['c', 4], ['d', 3], ['e', 6]].map(([id, room], i) => ({ id, room, x: i * 3, z: 0 }));
    const apart = (to) => items.every((p, i) => items.every((q, j) => j <= i || Math.hypot(to[p.id].x - to[q.id].x, to[p.id].z - to[q.id].z) >= (p.room + q.room) / 2 - 0.05));
    for (const shape of ['ring', 'row', 'grid']) check(apart(arranged(items, { shape, gap: 1 })), `${shape}: ${JSON.stringify(arranged(items, { shape, gap: 1 }))}`);
    const ring = arranged(items, { shape: 'ring', x: 5, z: 5, radius: 20 });
    check(items.every((p) => Math.abs(Math.hypot(ring[p.id].x - 5, ring[p.id].z - 5) - 20) < 0.02), 'as big as it is told');
    const row = arranged(items, { shape: 'row', yaw: Math.PI / 2, x: 0, z: 7, facing: [0, 20] });
    check(items.every((p) => Math.abs(row[p.id].z - 7) < 0.01 && Math.abs(Math.sin(row[p.id].yaw - Math.atan2(-row[p.id].x, 13))) < 0.01), JSON.stringify(row));
    eq(arranged([], { shape: 'ring' }), {});
});

await test('time and weather', async () => {
    const t = (async () => { for (let i = 0; i < 400; i++) { m.clock.ms += 100; host.go([20, 20]); await new Promise((yes) => setTimeout(yes, 5)); } })();
    await act({ do: 'time', hour: 22 });
    near(host.world.time / 3600 % 24, 22, 0.1, 'it is ten');
    await act({ do: 'weather', fall: 'snow' });
    eq(host.world.sky.asked.fall, 'snow');
    await act({ do: 'weather', fall: 'natural' });
    await t;
});

await test('what cannot be done is said in words, and nothing comes of it', async () => {
    for (const [a, says] of [[{ do: 'burn' }, /no act burn/], [{ do: 'remove' }, /say id/], [{ do: 'move', id: 'x' }, /say x/], [{ do: 'put', kind: 'ufo' }, /no kind ufo/], [{ do: 'time', hour: 30 }, /0 to 24/], [{ do: 'hill', x: 1, z: 1, high: 999 }, /0 to 150/], [{ do: 'turn', id: 'x', by: 1, at: 'pick' }, /takes no at/]]) check(says.test(wrongWithAct(a)), wrongWithAct(a));
    eq([wrongWithAct({ do: 'put', kind: 'tree', at: 'pick' }, { pick: true }), wrongWithAct({ do: 'time', hour: '$' }, { slides: true })], [null, null]);
    check(/no kind ufo/.test(wrongWithPanel({ buttons: [['Go', { do: 'put', kind: 'ufo', at: 'pick' }]] })) && wrongWithPanel({ buttons: [['Go', { do: 'remove', id: 'a' }], ['Say', 'a word']], sliders: [['Hour', 1, 0, 24, { do: 'time', hour: '$' }]] }) === null, 'a panel is looked over');
    await refused(act({ do: 'remove', id: 'nothing' }));
    await refused(act({ do: 'put', kind: 'tree', options: { high: 900 } }));
    eq(ids(), []);
});

await test('each kind can be had from its least to its most, and in another colour', () => {
    const wrong = [], flat = { ground: () => 0 }, wet = { ground: (x) => (Math.abs(x) < 2 ? -0.5 : 0.4) };
    const build1 = (kind, options) => { const { kit, recipe } = createKit(KINDS[kind].wet ? wet : flat); new Function('kit', `${moduleOf(kind, options).replace('export ', '')}; look(kit);`)(kit); return recipe(); };
    for (const kind of Object.keys(KINDS)) {
        if (!KINDS[kind].make) continue;
        for (const { key, least, most } of measuresOf(kind)) for (const v of [least, most]) { try { build1(kind, { [key]: v }); } catch (e) { wrong.push(`${kind}, ${key} ${v}: ${e.message}`); } }
        for (const by of [0.8, 1.25, 10]) { const options = scaled(kind, {}, by); try { build1(kind, options); } catch (e) { wrong.push(`${kind}, ${by} times: ${e.message}`); } }
        if (colourable(kind)) build1(kind, { tint: [0.1, 0.3, 0.6] });
    }
    check(!wrong.length, wrong.join('\n'));
    // (And the machines have meshes, of no more than a thing may.)
    for (const kind of ['car', 'truck', 'plane']) { const { triangles } = build(build1(kind, {})); check(triangles > 5000 && triangles < 200000, `${kind}: ${triangles}`); }
});
host.close();
done('valley: what is done at a touch');
