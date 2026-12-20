// The chamber's world, with nothing drawn: level ground and no deer, things
// made, tried and driven in it as in the valley, and nothing of it in the
// valley's.
// Run: scripts/validate.sh demos/valley
import { check, eq, near, test, done } from "/lib/kit/test.js";
import { createLand } from "/app/world/land.js";
import { CANAL, FLOOR, RAMP } from "/app/world/range.js";
import { createActs } from "/app/world/acts.js";
import { openChamber } from "/app/world/chamber.js";
import { made, live, refused } from "/app/tests/worlds.js";

const m = made(), open = () => openChamber({ store: m.store, now: () => m.clock.ms, patience: 8000 }), host = await open(), land = createLand(host.course), act = createActs(host);

await test('its ground is level, with a canal, a ramp and bumps', async () => {
    for (const [x, z] of [[0, 0], [8, -30], [-8, 200], [CANAL.x, 200]]) near(land.landAt(x, z), FLOOR, 1e-9, `${x}, ${z}`);
    near(land.landAt(CANAL.x, 0), -CANAL.deep, 1e-6, 'the canal');
    check(land.landAt(RAMP.x, RAMP.z - 0.49 * RAMP.long) > 2, 'the ramp');
    check(!host.world.herd && !host.world.grass, 'there are deer, or grass');
});

await test('time goes by in it, and weather only when it is asked for', async () => {
    const t0 = host.world.time;
    await live(m, host, 20);
    near(host.world.time - t0, 20, 0.2, 'the clock');
    host.skip(5 * 86400);
    await live(m, host, 4);
    eq(host.world.sky.grey, 0);
    await act({ do: 'weather', fall: 'rain', hours: 1 });
    await live(m, host, 10);
    eq(host.world.sky.rain, 1);
    await act({ do: 'weather', fall: 'natural' });
    await live(m, host, 10);
    eq(host.world.sky.rain, 0);
});

await test('ready-made things stand, go and lie across the canal there', async () => {
    const car = await act({ do: 'put', kind: 'car', x: 0, z: 0 }), bridge = await act({ do: 'put', kind: 'bridge', x: -20, z: 0 });
    near(host.things[bridge.ids[0]].x, CANAL.x, 0.1, 'the bridge over the canal');
    await live(m, host, 4);
    near(host.world.things[car.ids[0]].y, FLOOR, 0.1, 'the car on the floor');
});

await test('what stands on its wheels is not in the air, though they are parts that move; the same with none is', async () => {
    const wrongOf = async (look) => { const t = await host.try({ thing: 'jet', put: { name: 'the jet', text: `export function look(kit) { ${look} }`, x: 8, z: -30, yaw: -0.79 } }); t.drop(); return t.report.notes.flatMap((n) => n.wrong ?? []).join('; '); };
    eq(await wrongOf("kit.plane({ style: 'jet', fins: 2, long: 14, span: 9 });"), '');
    const high = await wrongOf("kit.box([1, 0.4, 4], { at: [0, 1.6, 0] }); kit.part('wheel 1', { at: [0, 1.2, 0] }, (k) => k.ball(0.3, { at: [0, 0, 0] }));");
    check(/hangs in the air: its lowest is 0\.9 m/.test(high), high);
});

await test('what is written is tried there, and refused there', async () => {
    const good = await host.try({ thing: 'lamp', put: { name: 'the lamp', text: "export function look(kit) { kit.box([0.3, 2, 0.3], { at: [0, 1, 0] }); }\nexport function step(me, world) { me.light = world.deer.length ? 0 : 1; world.callDeer({ x: 0, z: 0 }); }", x: 6, z: 6, yaw: 0 } });
    check(good.report.told.length > 3, JSON.stringify(good.report));
    await good.keep();
    check(host.things.lamp, 'it is not there');
    const e = await refused(host.try({ thing: 'bad', put: { name: 'bad', text: 'export function look(kit) { kit.box([1, 1, 1], { at: [0, 0.5, 0] }); }\nexport function step() { for (;;); }', x: 0, z: 9, yaw: 0 } }));
    check(/never came to an end/.test(e.message), e.message);
});

await test('a row of things to cast at is set up there, heeds what is cast, and is taken away again', async () => {
    await act({ do: 'butts' });
    const of = (kind) => Object.keys(host.things).filter((id) => /^butt-/.test(id) && host.things[id].kind === kind), [chest] = of('chest'), targets = of('target');
    eq([of('cart').length, targets.length], [1, 2]);
    await live(m, host, 1);
    await act({ do: 'cast', spell: 'lightning', on: targets[0] });
    await act({ do: 'cast', spell: 'lightning', on: chest });
    await live(m, host, 1);
    const { parts } = host.world.things[targets[0]], lid = host.world.things[chest].parts;
    check(Object.values(parts).some((p) => p.tilt < -1) && Object.keys(lid ?? {}).length, JSON.stringify([parts, lid]));
    check(!Object.values(host.world.things[targets[1]].parts ?? {}).some((p) => p.tilt), 'the other stands');
    await act({ do: 'butts' });
    check(!Object.keys(host.things).some((id) => /^butt-/.test(id)), 'they are still there');
});

await test('its ground stays as it is', async () => {
    const e = await refused(act({ do: 'hill', x: 0, z: 0, high: 10, wide: 30 }));
    check(/chamber/.test(e.message), e.message);
});

await test('it is found again as it was left', async () => {
    host.close();
    m.clock.ms += 60000;
    const again = await open();
    check(again.things.lamp && again.course[0].range, 'it is another');
    near(again.world.sky.grey, 0, 1e-9);
    again.close();
});

done();
