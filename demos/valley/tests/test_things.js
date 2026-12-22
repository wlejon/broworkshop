// Things put in the valley while it goes on: each tried first on a copy, what
// it does told in words, and what does not hold refused with its line.
// Run: scripts/validate.sh demos/valley
import { check, eq, test, done } from "/lib/kit/test.js";
import { kindOf } from "/app/make/bodies.js";
import { WINGS, beastWinging } from "/app/make/wings.js";
import { made, live, refused } from "/app/tests/worlds.js";
import { PROMPT } from "/app/server/prompt.js";
import { createLand } from "/app/world/land.js";

const m = made(), host = await m.open(), land = createLand(host.course);
const at = { x: 14, z: 20, yaw: 0.4 };
const POST = `export function look(kit) {
  kit.box([0.3, 2.2, 0.3], { of: 'oak', at: [0, kit.ground(0, 0) + 1.1, 0] });
  kit.part('lamp', { at: [0, 2.3, 0] }, (k) => { k.ball(0.12, { of: 'glow' }); k.light({ at: [0, 0, 0], reach: 9 }); });
}
export function step(me, world, dt) {
  me.light = world.night > 0.5 ? 1 : 0;
  me.parts = { lamp: { yaw: (world.time * 0.5) % 6.28 } };
}`;
const BEAST = `export function look(kit) { kit.ball([0.4, 0.5, 0.7], { of: 'fur', at: [0, 0.5, 0] }); }
export function start(me) { me.home = [me.x, me.z]; }
export function step(me, world, dt) {
  me.shown = world.night > 0.5;
  if (!me.shown) { me.x = me.home[0]; me.z = me.home[1]; return; }
  if (!me.to || world.walk(me.to, 1, dt)) me.to = [me.home[0] + 12 * (world.chance() - 0.5), me.home[1] + 12 * (world.chance() - 0.5)];
}`;

await test('a lamp post is tried, told of, and put there', async () => {
    const t = await host.try({ thing: 'lamp', put: { name: 'lamp post', text: POST, ...at } });
    eq(t.report.notes, [], 'nothing is wrong with it');
    check(/midnight.*its light at 1/.test(t.report.told.join('\n')) && /noon.*its light out/.test(t.report.told.join('\n')), `its light is told of: ${t.report.told.join(' | ')}`);
    check(!host.things.lamp, 'it is not there yet');
    await t.keep();
    check(host.things.lamp && host.recipes.lamp.makes.length === 2, 'it is there, with what it is made of');
    await live(m, host, 4);
    check(host.world.things.lamp.light === 0 && host.world.things.lamp.parts.lamp.yaw > 0, 'it goes on with the world');
});

await test('a piece that hangs in the air is told of, and one that is held up is not', async () => {
    const tell = async (y) => (await host.try({ thing: 'table', put: { name: 'table', text: `export function look(kit) {\n  for (const x of [-1, 1]) kit.box([0.2, 1.4, 0.2], { at: [x, kit.ground(x, 0) + 0.3, 0] });\n  kit.box([2.4, 0.1, 0.8], { at: [0, ${y}, 0] });\n}`, x: 20, z: 26, yaw: 0 } })).report.notes.map((n) => n.note).join();
    check(/some of it hangs in the air.*box 3, about own 0, 1.6, 0, 1\.\d+ m above/.test(await tell(1.6)), await tell(1.6));
    eq(await tell(0.9), '', 'the top lies on its legs');
});

await test('a house finds its footing on a slope, and all of it holds together', async () => {
    const tell = async (o, step = '') => (await host.try({ thing: 'house', put: { name: 'house', text: `export function look(kit) { kit.house(${JSON.stringify(o)}); }${step}`, x: 27, z: 32, yaw: -0.6 } }));
    for (const o of [{}, { walls: 'plaster', roof: 'thatch', wide: 6.5, pitch: 0.95, windows: [{ side: 'right', along: 1 }, { side: 'left', up: 2.6 }] }, { walls: 'oak', roof: 'oak', wide: 8, deep: 5, high: 3, door: { wide: 2.2, high: 2.4 }, windows: [], chimney: false }]) {
        const { report, recipe } = await tell(o);
        eq(report.notes, [], `nothing is wrong with ${JSON.stringify(o)}`);
        check(recipe.parts.door, 'it has a door');
    }
    const past = await refused(tell({ windows: [{ along: 4 }] }));
    check(/window goes past the end of its front wall, which is 5.0 m long/.test(past.message), past.message);
});

await test('a bridge comes down to both banks and lets the stream by, of stone or timber', async () => {
    for (const z of [4, -16, 30]) for (const o of [{}, { arches: 3 }, { of: 'oak', wide: 1.6 }, { clear: 2.4, long: 18 }]) {
        const { report } = await host.try({ thing: 'span', put: { name: 'bridge', text: `export function look(kit) { kit.bridge(${JSON.stringify(o)}); }`, x: land.middle(z), z, yaw: 0 } });
        eq(report.notes, [], `nothing is wrong with ${JSON.stringify(o)} at ${z}`);
    }
    const dry = await refused(host.try({ thing: 'span', put: { name: 'bridge', text: 'export function look(kit) { kit.bridge(); }', x: 34, z: 4, yaw: 0 } }));
    check(/no water under it/.test(dry.message), dry.message);
});

await test('one that comes out at night does, and walks', async () => {
    const t = await host.try({ thing: 'beast', put: { name: 'night beast', text: BEAST, x: 20, z: -8, yaw: 0 } }), told = t.report.told.join('\n');
    check(/noon: out of sight/.test(told), told);
    check(/midnight: in sight; went [1-9]/.test(told), told);
    check(t.report.looks.some((l) => l.when === 'midnight' && l.world.things.beast.shown), 'with the world as it was then');
    await t.keep();
});

for (const [what, text, says, line, note] of [
    ['one that does not compile', 'export function look(kit) {\n  kit.box([1, 1, 1);\n}', /SyntaxError/, 2],
    ['one that makes nothing', 'export function look(kit) {}', /made nothing/],
    ['one with neither looks nor doings', 'export function start(me, world) {}', /no look/],
    ['one of no such matter', "export function look(kit) {\n\n  kit.box([1, 1, 1], { of: 'cheese' });\n}", /no matter "cheese"; there are stone/, 3],
    ['one that hangs in the air', 'export function look(kit) { kit.box([1, 1, 1], { at: [0, 6, 0] }); }', null, null, /hangs in the air/],
    ['one that imports', "import fs from 'fs';\nexport function look(kit) { kit.ball(1); }", /imports nothing/, 1],
    ['one that fails by night', `${POST.replace('me.light =', 'if (world.night > 0.5) nobody();\n  me.light =')}`, /nobody is not defined \(.*(dusk|midnight)/, 6],
    ['one that never ends', `${POST.replace('me.light =', 'while (true) {}\n  me.light =')}`, /loop/],
    ['one that loses itself', `${POST.replace('me.light =', 'me.x = NaN;\n  me.light =')}`, /me\.x is NaN/],
    ['one that reaches for files', 'export function look(kit) {\n  kit.ball(require("fs").readdirSync("/").length);\n}', /require/, 2],
]) {
    await test(`${what} is refused`, async () => {
        const was = Object.keys(host.things).join(), tried = host.try({ thing: 'bad', put: { name: 'bad', text, ...at } });
        if (note) {
            const t = await tried;
            check(t.report.notes.some((n) => note.test(n.wrong ?? '')), JSON.stringify(t.report.notes));
            t.drop();
        } else {
            const e = await refused(tried);
            check(says.test(e.message), `it says why: ${e.message}`);
            if (line) eq(e.line, line, `the line: ${e.message}`);
        }
        eq(Object.keys(host.things).join(), was, 'nothing was put there');
        await live(m, host, 1);
    });
}

await test('a bridge that cannot be stepped onto is refused, and one that comes down to its banks is not', async () => {
    const put = (line) => ({ thing: 'ford', put: { name: 'ford', text: `export function look(kit) {\n  const g = (x) => kit.ground(x, 0) + 0.05;\n  kit.box([1, 1.4, 2], { at: [0, 0.1, 0] });\n  kit.paving(${line}, { wide: 2 });\n}`, x: land.middle(4), z: 4, yaw: 0 } });
    const far = 7, high = await host.try(put(`[[-${far}, g(-${far}) + 0.9], [0, g(${far}) + 1.2], [${far}, g(${far}) + 0.9]]`)), low = await host.try(put(`[[-${far}, g(-${far})], [0, 1.2], [${far}, g(${far})]]`));
    const wrong = (t) => t.report.notes.filter((n) => n.wrong).map((n) => n.wrong);
    check(wrong(high).length === 2 && /a drop of (0\.9|1)/.test(wrong(high)[0]), `hanging: ${wrong(high)}`);
    eq(wrong(low), []);
    high.drop();
    low.drop();
});

await test('what dams the stream is told of, and what has an arch in it is not', async () => {
    const put = (outline) => ({ thing: 'weir', put: { name: 'weir', text: `export function look(kit) { kit.wall(${outline}, { thick: 0.6 }); }`, x: land.middle(4), z: 4, yaw: 0 } });
    const dams = async (outline) => { const t = await host.try(put(outline)), notes = t.report.notes.map((n) => n.wrong ?? n.note).join('; '); t.drop(); return /as a dam does/.test(notes); };
    const w = land.halfWidth(4) + 1;
    check(await dams(`[[-${w}, -1.5], [${w}, -1.5], [${w}, 1], [-${w}, 1]]`), 'a wall across it');
    check(!await dams(`[[-${w}, -1.5], ...kit.curve(${2 * w - 0.8}, 2).map(([x, y]) => [x, y - 1.5]), [${w}, -1.5], [${w}, 1.4], [-${w}, 1.4]]`), 'one with an arch');
});

await test('fire and smoke go up from a thing, and it is seen from where nothing is in between', async () => {
    const t = await host.try({ thing: 'pyre', put: { name: 'pyre', text: 'export function look(kit) { kit.box([1, 0.3, 1], { of: "oak", at: [0, 0.15, 0] }); kit.fire({ at: [0, 0.3, 0], wide: 0.8 }); kit.smoke({ at: [0, 1.4, 0], steam: 0.5 }); }', x: 26, z: 20, yaw: 0 } });
    eq(t.report.notes, []);
    eq(t.recipe.airs.map((a) => a.kind), ['fire', 'smoke']);
    check(t.report.looks.every((l) => l.clear.length > 12), 'it stands in the open');
    t.drop();
    check(/fire has no option hot/.test((await refused(host.try({ thing: 'pyre', put: { name: 'pyre', text: 'export function look(kit) { kit.fire({ hot: 1 }); }', x: 26, z: 20, yaw: 0 } }))).message), 'an option it has not');
});

await test('an animal is told by its proportions, and what is wrong with them is said', async () => {
    const put = (o) => ({ thing: 'dog', put: { name: 'dog', text: `export function look(kit) { kit.beast(${JSON.stringify(o)}); }\nexport function step(me, world, dt) { world.walk([me.x + 5, me.z + 5], 1, dt); }`, x: 24, z: 20, yaw: 0 } });
    const t = await host.try(put({ high: 0.5, tail: { long: 0.3 }, tint: [0.5, 0.5, 0.5], colors: { belly: [1, 1, 1] } }));
    eq(t.report.notes, []);
    check(t.report.size[1] > 0.5 && t.report.size[1] < 0.9 && /went [1-9]/.test(t.report.told.join()), `${t.report.size}: ${t.report.told}`);
    const { tint, colors: { belly } } = t.recipe.beast;
    check(tint[0] < 0.25 && belly[0] > 4 * tint[0] && belly[0] < 0.7 && belly[0] === belly[2], `its colours are light as it is reckoned: ${tint}, ${belly}`);
    t.drop();
    for (const [o, says] of [[{}, /how high/], [{ high: 0.5, gills: 2 }, /no option gills/], [{ high: 0.5, colors: { knees: [1, 0, 0] } }, /no knees; it has belly/], [{ high: 40 }, /goes from/]])
        check(says.test((await refused(host.try(put(o)))).message), String(says));
});

await test('a figure goes on two legs, takes its poses, and carries what is in its hands', async () => {
    const put = (o, does) => ({ thing: 'man', put: { name: 'man', text: `export function look(kit) { kit.figure(${JSON.stringify(o)}); kit.part('right hand', (k) => k.beam([0, -0.8, 0], [0, 0.7, 0], { wide: 0.04, round: true })); }\nexport function step(me, world, dt) { ${does} }`, x: 24, z: 20, yaw: 0 } });
    const t = await host.try(put({ high: 1.8, stoop: 0.2, hair: { long: 0.2 }, wears: { coat: [0.3, 0.3, 0.4], boots: [0.2, 0.15, 0.1] } }, 'if (world.night > 0.5) { me.pose = "sit"; me.seat = 0.45; world.stand(dt); } else { me.pose = null; world.walk([me.x + 5, me.z + 5], 1, dt); }'));
    eq(t.report.notes, []);
    check(t.report.size[1] > 1.5 && t.report.size[1] <= 1.81 && t.recipe.beast.upright, String(t.report.size));
    check(/at noon: [^;]*; went/.test(t.report.told.join('\n')) && /at midnight: [^\n]*sitting/.test(t.report.told.join('\n')), t.report.told.join('\n'));
    t.drop();
    // It waves from its seat to one who comes near, and that is told; what it does anyway is not told as an answer.
    for (const [does, says] of [['me.seat = 0.3; me.pose = world.visitor ? "wave" : null; world.stand(dt, world.visitor);', /someone come close[^\n]*: (it turned, )?it was taking the pose wave/], ['me.pose = Math.sin(world.time) > 0 ? "wave" : null; world.stand(dt);', /it took no notice/]]) {
        const s = await host.try(put({ high: 1.2 }, does));
        check(says.test(s.report.told.join('\n')), s.report.told.join('\n'));
        s.drop();
    }
    // Behind a counter as high as it is, its face is not seen, and that is told; behind a low one it is.
    for (const [high, hides] of [[1.6, true], [0.5, false]]) {
        await host.change({ thing: 'counter', put: { name: 'the counter', text: `export function look(kit) { kit.box([3, ${high}, 0.4], { of: 'oak', at: [0, kit.ground(0, 0) + ${high / 2}, 0] }); }`, x: 24, z: 20.8, yaw: 0 } });
        const s = await host.try(put({ high: 1.05 }, 'world.stand(dt);'));
        eq(s.report.notes.some((n) => /face of man[^]*behind the counter \(counter\)/.test(n.note ?? '')), hides, JSON.stringify(s.report.notes));
        s.drop();
        await host.undo();
    }
    for (const [o, does, says] of [[{}, '', /how high/], [{ high: 1.8, wears: { cape: [1, 0, 0] } }, '', /no cape; it has coat/], [{ high: 1.8, hat: { kind: 'bowler' } }, '', /kind must be pointed, crown/], [{ high: 1.8 }, 'me.pose = "dance";', /no pose dance; it has sit/]])
        check(says.test((await refused(host.try(put(o, does)))).message), String(says));
});

await test('a tower stands whole or broken down, and walls that all stand at one place are refused', async () => {
    const put = (look) => ({ thing: 'keep', put: { name: 'keep', text: `export function look(kit) { ${look} }`, x: 26, z: 20, yaw: 0.4 } });
    for (const o of [{}, { square: true, top: 'roof', wide: 4 }, { wide: 14, high: 24 }, { ruin: 0.5, fallen: 1.5 }, { ruin: 1, fallen: 0 }]) {
        const t = await host.try(put(`const t = kit.tower(${JSON.stringify(o)}); if (!(t.top > t.floor && t.radius > 1)) throw new Error(JSON.stringify(t));`));
        eq(t.report.notes, [], JSON.stringify(o));
        check(o.ruin || t.recipe.parts.door, 'a whole one has its door');
        t.drop();
    }
    const ring = (at) => put(`for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; kit.wall([[-1, -0.5], [1, -0.5], [1, 3], [-1, 3]], { at: ${at}, yaw: a, holes: [[[[-0.2, 1], [0.2, 1], [0.2, 2], [-0.2, 2]]]] }); }`);
    const t = await host.try(ring('[0, 0, 2]'));
    check(/8 walls of it all stand through one another at own 0, 0, 2/.test(t.report.notes.map((n) => n.wrong).join()), JSON.stringify(t.report.notes));
    t.drop();
    const round = await host.try(ring('[2 * Math.sin(a), 0, 2 * Math.cos(a)]'));
    eq(round.report.notes.filter((n) => n.wrong), []);
    round.drop();
    // Put on the ground by three numbers it is on a post all the same, and is not hung in the grass.
    for (const o of ['{ at: [1, kit.ground(1, 2) - 0.05, 2], high: 2.2 }', '{ at: [1, kit.ground(1, 2), 2] }']) {
        const t = await host.try(put(`kit.lantern(${o});`));
        check(t.recipe.parts.lantern.at[1] > 1.5, `${o}: its ring is at ${t.recipe.parts.lantern.at}`);
        t.drop();
    }
    check(/hang it higher/.test((await refused(host.try(put("kit.lantern({ on: 'hang', at: [1, kit.ground(1, 2), 2] });")))).message), 'one hung in the grass is refused');
    for (const [o, says] of [[{ tall: 3 }, /no option tall/], [{ top: 'dome' }, /top must be battlements/], [{ door: { side: 1 } }, /door has no side/], [{ walls: 'oak' }, /walls must be stone/]])
        check(says.test((await refused(host.try(put(`kit.tower(${JSON.stringify(o)});`)))).message), String(says));
});

await test('a bird flies where it is sent, over what is in its way, and comes down on a roof', async () => {
    const put = (o, does, more = '') => ({ thing: 'bird', put: { name: 'bird', text: `export function look(kit) { kit.bird(${JSON.stringify(o)}); ${more} }\nexport function step(me, world, dt) { ${does} }`, x: 24, z: 20, yaw: 0 } });
    const round = await host.try(put({ span: 1 }, 'world.circle({ x: 24, z: 20 }, { wide: 15, up: 12, speed: 8 }, dt);'));
    eq(round.report.notes, []);
    check(/at noon: [^\n]*in the air [^\n]* m over the ground/.test(round.report.told.join('\n')), round.report.told.join('\n'));
    const { x, y, z, air } = round.report.looks.find((l) => l.when === 'noon').world.things.bird, high = y - land.landAt(x, z);
    check(air && Math.abs(Math.hypot(x - 24, z - 20) - 15) < 6 && high > 6 && high < 24, `at ${[x, y, z]}, ${high} up`);
    round.drop();
    await host.change({ thing: 'tower', put: { name: 'tower', text: "export function look(kit) { kit.box([2, 6, 2], { of: 'oak', at: [0, 3, 0] }); }", x: 24, z: 32, yaw: 0 } });
    const t = await host.try(put({ span: 1 }, "const to = world.thing('tower'); if (!me.down) me.down = world.alight(to, 8, dt); else world.stand(dt);")), was = t.report.looks.find((l) => l.when === 'noon').world.things;
    check(was.bird.down && !was.bird.air && Math.abs(was.bird.y - was.tower.y - 6) < 0.3, JSON.stringify(was.bird));
    t.drop();
    await host.undo();
    for (const [o, does, more, says] of [[{}, '', '', /say its span/], [{ span: 1, claws: 2 }, '', '', /no option claws/], [{ span: 1, tail: { high: 1 } }, '', '', /tail has no high/], [{ span: 1 }, '', 'kit.bird({ span: 1 });', /one bird/], [{ span: 1 }, 'world.fly({ x: 3 }, 8, dt);', '', /fly: say where to/]])
        check(says.test((await refused(host.try(put(o, does, more)))).message), String(says));
});

await test('a lantern shines, on its post or hung, and a light shut in is told of', async () => {
    const put = (look) => ({ thing: 'lamp', put: { name: 'lamp', text: `export function look(kit) { ${look} }`, x: 26, z: 20, yaw: 0.4 } });
    for (const look of ['kit.lantern();', "kit.lantern({ high: 3, size: 0.6, of: 'iron' }); kit.lantern({ at: [2, 0], yaw: 1 });", "kit.tower(); kit.beam([0, 4, 2.4], [0, 4, 3.4], { wide: 0.1 }); kit.lantern({ at: [0, 3.95, 3.3] });"]) {
        const t = await host.try(put(look));
        eq(t.report.notes, [], look);
        check(t.recipe.lights.length && t.recipe.lights.every((l) => /^lantern/.test(l.part)) && t.recipe.parts.lantern, 'its light is in a part of its own');
        t.drop();
    }
    // (Its glow is the colour of its light, which a recipe holds linear.)
    const green = await host.try(put('kit.lantern({ glow: [0.2, 1, 0.3] });'));
    eq(green.recipe.lights[0].color.map((v) => Math.round(v ** (1 / 2.2) * 10) / 10), [0.2, 1, 0.3]);
    green.drop();
    const box = (wide) => put(`kit.box([0.1, 2, 0.1], { of: 'oak', at: [0, 1, 0] }); for (const s of [-1, 1]) { kit.box([${wide}, 0.4, 0.02], { of: 'glass', at: [0, 2.2, 0.2 * s] }); kit.box([0.02, 0.4, ${wide}], { of: 'glass', at: [0.2 * s, 2.2, 0] }); kit.box([0.44, 0.02, 0.44], { of: 'iron', at: [0, 2.2 + 0.2 * s, 0] }); } kit.ball(0.05, { of: 'glow', at: [0, 2.06, 0] }); kit.light({ at: [0, 2.2, 0] });`);
    const shut = await host.try(box(0.42)), open = await host.try(box(0.06));
    check(/its light 1 \(counted from 1\) is shut in/.test(JSON.stringify(shut.report.notes)), JSON.stringify(shut.report.notes));
    check(!/shut in/.test(JSON.stringify(open.report.notes)), JSON.stringify(open.report.notes));
    shut.drop(); open.drop();
    // Through clear glass it gets out, and out of a chest, whose lid opens.
    const clear = box(0.42);
    clear.put.text = clear.put.text.replaceAll("'glass'", "'pane'");
    for (const look of [clear, put("kit.chest({ glow: [1, 0.7, 0.3] });")]) {
        const t = await host.try(look);
        check(!/shut in/.test(JSON.stringify(t.report.notes)), JSON.stringify(t.report.notes));
        t.drop();
    }
    for (const [o, says] of [[{ tall: 3 }, /no option tall/], [{ on: 'roof' }, /on must be 'post' or 'hang'/]]) check(says.test((await refused(host.try(put(`kit.lantern(${JSON.stringify(o)});`)))).message), String(says));
});

await test('crows sent to one tower come down each on a high place of its own', async () => {
    await host.change({ thing: 'keep', put: { name: 'keep', text: 'export function look(kit) { kit.tower({ ruin: 0.5, fallen: 0 }); }', x: 24, z: 34, yaw: 0 } });
    const crow = "export function look(kit) { kit.bird({ span: 0.9 }); }\nexport function step(me, world, dt) { if (!me.down) me.down = world.alight(world.thing('keep'), 8, dt); else world.stand(dt); }";
    const put = (i) => ({ thing: `crow${i}`, put: { name: 'crow', text: crow, x: 20 + 3 * i, z: 22, yaw: 0 } });
    for (const i of [0, 1]) await host.change(put(i));
    const t = await host.try(put(2)), was = t.report.looks.find((l) => l.when === 'midnight').world.things, at = [0, 1, 2].map((i) => was[`crow${i}`]), low = land.landAt(24, 34);
    check(at.every((c) => c.down && !c.air && c.y > low + 2), JSON.stringify(at));
    for (const [i, c] of at.entries()) for (const d of at.slice(i + 1)) check(Math.hypot(c.x - d.x, c.z - d.z) > 0.5, 'no two in one place');
    t.drop();
    for (let i = 0; i < 3; i++) await host.undo();
});

await test('a beast with wings flies on them, and folds them when it is down', async () => {
    const put = (wings) => ({ thing: 'dragon', put: { name: 'dragon', text: `export function look(kit) { kit.beast({ high: 1.6, long: 2.4, hair: 0, wings: ${JSON.stringify(wings)} }); }\nexport function step(me, world, dt) { world.circle({ x: 24, z: 20 }, { wide: 30, up: 14, speed: 10 }, dt); }`, x: 24, z: 20, yaw: 0 } });
    for (const kind of ['skin', 'feathers']) {
        const t = await host.try(put({ kind, span: 8 })), { beast, parts } = t.recipe, { wings } = beast, now = {};
        eq(t.report.notes, []);
        check(t.report.looks.find((l) => l.when === 'noon').world.things.dragon.air, 'it is in the air');
        eq(Object.keys(parts).sort(), [...WINGS].sort());
        check(WINGS.every((name) => kindOf(beast).carries(beast, name)?.bone === 'chest'), 'they go with its shoulders');
        const down = beastWinging(wings, now, {}, 0.1).parts, up = beastWinging(wings, now, { air: { bank: 0, climb: 0, flap: 1 } }, 0.1).parts;
        eq([down.folded.shown, down['left wing'].shown, up.folded.shown, up['left wing'].shown], [true, false, false, true]);
        t.drop();
    }
    // Lying down is told, its breath goes with its mouth, and all that is wrong with one is said at once.
    const t = await host.try({ thing: 'dragon', put: { name: 'dragon', text: "export function look(kit) { kit.beast({ high: 1.6, hair: 0 }); kit.part('mouth', {}, (k) => k.fire({ wide: 0.2, tall: 4, way: [0, 0, 2] })); }\nexport function step(me, world, dt) { me.lie = true; me.head = 1; me.fire = 0; world.stand(dt); }", x: 24, z: 20, yaw: 0 } });
    check(/lying down/.test(t.report.told.join()), t.report.told.join());
    eq([t.recipe.airs[0].part, t.recipe.airs[0].way], ['mouth', [0, 0, 1]]);
    eq(kindOf(t.recipe.beast).carries(t.recipe.beast, 'mouth').bone, 'head');
    t.drop();
    const many = (await refused(host.try({ thing: 'dragon', put: { name: 'dragon', text: 'export function look(kit) { kit.beast({ high: 1.6, gills: 2, horns: { thick: 3 }, colors: { knees: [1, 0, 0] }, wings: { count: 4 } }); }', x: 24, z: 20, yaw: 0 } }))).message;
    check([/gills/, /thick is 3/, /knees/, /count/].every((r) => r.test(many)), many);
    for (const [wings, says] of [[{ kind: 'paper' }, /'skin' or 'feathers'/], [{ count: 4 }, /wings has no count/]]) check(says.test((await refused(host.try(put(wings)))).message), String(says));
});

await test('a heap lies on the slope, whatever it is of', async () => {
    const put = (o) => ({ thing: 'heap', put: { name: 'heap', text: `export function look(kit) { const { top } = kit.heap(${JSON.stringify(o)}); if (!(top > kit.ground(0, 0))) throw new Error('flat'); }`, x: 26, z: 20, yaw: 0.4 } });
    for (const o of [{}, { kind: 'coins', wide: 3 }, { kind: 'logs', yaw: 1 }, { kind: 'lumps', of: 'paint', tint: [0.8, 0.1, 0.1], size: 0.09, wide: 0.8 }, { kind: 'hay' }, { kind: 'hay', wide: 4, high: 2 }]) {
        const t = await host.try(put(o));
        eq(t.report.notes, [], JSON.stringify(o));
        t.drop();
    }
    for (const [o, says] of [[{ kind: 'soup' }, /'coins', 'lumps', 'logs', 'hay'/], [{ deep: 2 }, /no option deep/]]) check(says.test((await refused(host.try(put(o)))).message), String(says));
});

await test('what is put by the valley\'s places and not its own is refused, and what is carried from afar', async () => {
    const put = (look, x = 12.5, z = 12) => ({ thing: 'inn', put: { name: 'inn', text: `export function look(kit) { ${look} }`, x, z, yaw: 0.3 } });
    const wrong = async (what) => { const t = await host.try(what), notes = t.report.notes.map((n) => n.wrong).filter(Boolean).join('\n'); t.drop(); return notes; };
    const box = (x, z) => `kit.box([1, 1.2, 1], { of: 'oak', at: [${x}, kit.ground(${x}, ${z}) + 0.4, ${z}] });`;
    const told = await wrong(put(`${box(0, 0)} ${box(13, 13)} kit.lantern({ at: [11, 14] });`));
    check(/^[0-9]+ of its pieces/.test(told) && /put by the valley's x and z/.test(told) && /x 12\.5, z 12/.test(told), told);
    check(/put by the valley's/.test(await wrong(put(box(12, 12)))), 'all of it, too');
    // A long wall may go as far as it likes, and a thing near the middle is not judged.
    eq(await wrong(put(Array.from({ length: 9 }, (_, i) => box(1.5 * i, 1.5 * i)).join(' '))), '');
    eq(await wrong(put(`${box(0, 0)} ${box(7, 3)}`)), '');
    const man = (at) => put(`kit.figure({ high: 1.7 }); kit.part('right hand', { at: ${at} }, (k) => k.beam([0, -0.8, 0], [0, 0.6, 0], { wide: 0.04 }));`);
    check(/'right hand' is 0\.9 m from its right hand/.test(await wrong(man('[0.3, 0.85, 0.1]'))));
    eq(await wrong(man('[0, 0, 0]')), '');
});

await test('a path lies on the ground as it is, whatever way its points are told', async () => {
    const put = (call) => ({ thing: 'path', put: { name: 'path', text: `export function look(kit) { ${call} }`, x: 26, z: 20, yaw: 0.4 } });
    for (const call of ['kit.path([[0, 0], [2, 3], [2, 7]]);', 'kit.path([[0, kit.ground(0, 0), 0], [1, kit.ground(1, 5), 5]], { loose: 1, wide: 0.5 });', "kit.path([[0, 0], [4, 0]], { of: 'slate', wide: 2 });"]) {
        const t = await host.try(put(call));
        eq(t.report.notes, [], call);
        check(t.recipe.makes.length >= 5 && t.recipe.makes.every((m) => m.make === 'plate' && Math.abs(m.at[1] - t.recipe.makes[0].at[1]) < 4), call);
        t.drop();
    }
    for (const [call, says] of [['kit.path([[0, 0]]);', /2 to 60 points/], ['kit.path([[0, 0], [1, 1]], { deep: 1 });', /no option deep/], ['kit.path([[0, 0], [90, 0]], { size: 0.12 });', /too many/]]) check(says.test((await refused(host.try(put(call)))).message), String(says));
});

await test('a beast\'s eyes are told in metres or as times the usual', async () => {
    for (const size of [0.02, 0.9, 1.2]) { const t = await host.try({ thing: 'fox', put: { name: 'fox', text: `export function look(kit) { kit.beast({ high: 0.5, eyes: { size: ${size} } }); }`, x: 26, z: 20, yaw: 0 } }); eq(t.report.notes, [], String(size)); t.drop(); }
});

await test('trees, flowers and fences grow and stand where they are put', async () => {
    const put = (call) => ({ thing: 'green', put: { name: 'green', text: `export function look(kit) { ${call} }`, x: 26, z: 20, yaw: 0.4 } });
    for (const call of [...['oak', 'apple', 'birch', 'willow', 'pine', 'bush', 'dead'].map((kind) => `kit.tree({ kind: '${kind}', fruit: [0.8, 0.1, 0.1], blossom: [1, 0.8, 0.9] });`),
        "const { bough } = kit.tree({ kind: 'apple' }); if (!(bough[1] - kit.ground(bough[0], bough[2]) > 1.2)) throw new Error('low: ' + bough); kit.part('swing', { at: bough }, (k) => { k.tube([[0, 0, 0], [0, -1, 0]], 0.02); });",
        'const { spots } = kit.flowers(); if (spots.length < 10) throw new Error(`${spots.length} spots`);', "kit.flowers({ kinds: 'sunflower', round: true, wide: 2 });",
        ...['rails', 'pickets', 'wattle'].map((kind) => `kit.fence([[-3, -2], [3, -2], [3, 2], [-3, 2], [-3, -2]], { kind: '${kind}', gate: [0, 2] });`)]) {
        const t = await host.try(put(call));
        eq(t.report.notes, [], call);
        check(!/fence/.test(call) || t.recipe.parts.gate, `${call}: it has its gate`);
        t.drop();
    }
    for (const [call, says] of [["kit.tree({ kind: 'fig' });", /one of oak, apple/], ["kit.flowers({ kinds: ['thistle'] });", /kinds are of daisy/], ['kit.fence([[0, 0]]);', /2 to 60 points/], ["kit.box([1, 1, 1], { of: 'foliage' });", /no matter/], ["for (let i = 0; i < 12; i++) kit.tree({ at: [i * 3, 0], high: 9 });", /takes [0-9]+: [0-9]+ for its 12 leavess?/]]) { const { message } = await refused(host.try(put(call))); check(says.test(message), `${call}: ${message}`); }
});

await test('a swarm flies by itself, out by day or by night', async () => {
    const put = (call) => ({ thing: 'green', put: { name: 'green', text: `export function look(kit) { ${call} }`, x: 26, z: 20, yaw: 0.4 } });
    for (const [call, name, when] of [['const { spots } = kit.flowers(); kit.swarm({ spots });', 'bees', 'day'], ["kit.swarm({ kind: 'butterflies', many: 5 });", 'butterflies', 'day'], ["kit.swarm({ kind: 'dragonflies', size: 2 });", 'dragonflies', 'day'], ["kit.swarm({ kind: 'fireflies', high: 2 });", 'fireflies', 'night']]) {
        const t = await host.try(put(call));
        eq(t.report.notes, [], call);
        eq(t.recipe.parts[name].when, when, call);
        t.drop();
    }
    for (const [call, says] of [["kit.swarm({ kind: 'wasps' });", /one of bees/], ['kit.swarm({ many: 900 });', /1 to 150/], ["kit.box([1, 1, 1], { of: 'bee' });", /no matter/]]) { const { message } = await refused(host.try(put(call))); check(says.test(message), `${call}: ${message}`); }
});

await test('windows and lanterns that no one sees to are lit by night alone', async () => {
    const put = (more) => ({ thing: 'hut', put: { name: 'hut', text: `export function look(kit) { kit.house(); kit.lantern({ at: [4, 4] }); }\nexport function step(me) { me.n = 1; ${more} }`, x: 26, z: 20, yaw: 0.4 } });
    const told = async (more) => { const t = await host.try(put(more)); t.drop(); check(t.recipe.nightly, 'it is known for one that is lit'); return t.report.told.join('\n'); };
    const own = await told('');
    check(/at noon: .*its light out/.test(own) && /at midnight: .*its light at 1/.test(own), own);
    check(/at noon: .*its light at 0\.5/.test(await told('me.light = 0.5;')), 'and as it is told, if it is');
});

await test('a castle stands whole or in ruins, and is built plainer rather than refused', async () => {
    const put = (o) => ({ thing: 'castle', put: { name: 'castle', text: `export function look(kit) { const c = kit.castle(${JSON.stringify(o)}); if (!(c.top >= c.wall &&c.wall > c.gate)) throw new Error(JSON.stringify(c)); }`, x: 30, z: 22, yaw: 0.3 } });
    for (const o of [{}, { wide: 40, deep: 36, high: 8, towers: { high: 14, top: 'roof' }, banners: [0.6, 0.1, 0.1] }, { ruin: 0.6, keep: false }]) {
        const t = await host.try(put(o));
        // (The widest of them reaches what stands by the stream.)
        eq(t.report.notes.filter((n) => !/runs into lamp post/.test(n.note)), [], JSON.stringify(o));
        check(t.recipe.spots.gate && t.recipe.spots.yard, 'it says where one can stand');
        check(o.ruin || t.recipe.parts['left gate'], 'its gate opens');
        t.drop();
    }
    check(/castle has no moat/.test((await refused(host.try(put({ moat: 3 })))).message), 'what it does not know is said');
});

await test('a table is laid, and who takes a place at it sits there', async () => {
    const put = (name, text) => ({ thing: name, put: { name, text, x: 26, z: 20, yaw: 0.4 } });
    const laid = await host.try(put('table', "export function look(kit) { const t = kit.table({ long: 3 }); kit.heap({ kind: 'lumps', of: 'paint', tint: [0.8, 0.1, 0.1], size: 0.06, wide: 0.3, at: [0, t.top, 0] }); }"));
    eq(laid.report.notes, []);
    await laid.keep();
    const guest = await host.try(put('guest', "export function look(kit) { kit.figure({ high: 1.7 }); }\nexport function step(me, world, dt) { world.ride('table', 'seat 2'); }"));
    eq(guest.report.notes, []);
    await guest.keep();
    await live(m, host, 2);
    const { table, guest: g } = host.world.things, d = Math.hypot(g.x - table.x, g.z - table.z);
    check(g.seat > 0.3 && g.seat < 0.6, `they sit: ${g.seat}`);
    check(d > 0.4 && d < 2, `at the table: ${d}`);
    // Others find a seat of their own, told only of the place or of one that is taken; one who can be on nothing is told of.
    const sits = (name, call) => put(name, `export function look(kit) { kit.figure({ high: 1.6 }); }\nexport function step(me, world, dt) { ${call} }`);
    await host.change(sits('second', "world.ride('table', 'seat 2');"));
    await host.change(sits('third', "world.ride('seat 2', { yaw: 0 });"));
    await live(m, host, 2);
    const at = ['guest', 'second', 'third'].map((n) => host.world.things[n]);
    eq(at.map((a) => a.riding.on), ['table', 'table', 'table']);
    eq(new Set(at.map((a) => a.riding.place)).size, 3);
    // One can stand on it too.
    const up = await host.try(sits('up', "world.ride('table', 'top');"));
    check(!up.report.notes.some((n) => n.wrong) && up.recipe.beast, JSON.stringify(up.report.notes));
    await up.keep();
    await live(m, host, 2);
    const stood = host.world.things.up;
    check(stood.seat === undefined && stood.y - host.world.things.guest.y > 0.5, `on the table, not at it: ${stood.y} over ${host.world.things.guest.y}`);
    await host.undo();
    // One who sits on nothing, with a seat near, is sent to it.
    const airy = await host.try({ thing: 'airy', put: { ...put('airy', "export function look(kit) { kit.figure({ high: 1.6 }); }\nexport function step(me) { me.seat = 0.45; }").put, x: table.x + 4, z: table.z + 3 } });
    check(airy.report.notes.some((n) => /nothing under it.*world\.ride\('table', 'seat'\)/.test(n.wrong)), JSON.stringify(airy.report.notes));
    airy.drop();
    const lost = await host.try(sits('lost', "world.ride('throne', 'top');"));
    check(lost.report.notes.some((n) => /no "throne"/.test(n.wrong)), JSON.stringify(lost.report.notes));
    lost.drop();
    // And a minstrel goes round it, through nobody and no bench.
    const band = await host.try(put('minstrel', "export function look(kit) { kit.figure({ high: 1.75 }); kit.lute(); }\nexport function step(me, world, dt) { me.pose = 'play'; world.round('table', 1.2, dt); }"));
    eq(band.report.notes, []);
    await band.keep();
    const been = new Set();
    for (let k = 0; k < 30; k++) {
        await live(m, host, 1);
        const p = host.world.things.minstrel, x = p.x - table.x, z = p.z - table.z, c2 = Math.cos(0.4), s2 = Math.sin(0.4), own = [x * c2 - z * s2, z * c2 + x * s2];
        if (k > 8) check(Math.abs(own[0]) > 1.5 || Math.abs(own[1]) > 1.3, `it walks in the table: ${own}`);
        if (k > 8) been.add(`${own[0] > 0}${own[1] > 0}`);
    }
    eq(been.size, 4, 'it goes all the way round');
    for (let k = 0; k < 3; k++) await host.undo();
    check(/gruel/.test((await refused(host.try(put('bowl', "export function look(kit) { kit.food('gruel', { at: [0, 1, 0] }); }")))).message), 'a food it has not is said');
    for (let k = 0; k < 2; k++) await host.undo();
});

await test('what is told of a piece in two objects is told of it all the same', async () => {
    const t = await host.try({ thing: 'pile', put: { name: 'pile', text: "export function look(kit) { kit.heap({ kind: 'logs', wide: 1.5 }, { at: [2, 1] }); }", ...at, z: 32 } }), logs = t.recipe.makes.filter((m) => m.make === 'beam');
    t.drop();
    check(logs.length > 3 && logs.every((m) => m.from[0] > 1), `the pile is where it was told: ${logs.map((m) => m.from[0])}`);
});

await test('what goes wrong inside a ready-made piece is told of the line that asked for it', async () => {
    const put = (call) => ({ thing: 'odd', put: { name: 'odd', text: `export function look(kit) {\n  kit.box([1, 1, 1], { at: [0, 0.5, 0] });\n  ${call}\n}`, x: 26, z: 20, yaw: 0 } });
    const deep = await refused(host.try(put('kit.seat({ wide: 0.2, high: 0.3, of: "cheese" });'))), own = await refused(host.try(put("kit.part('a', {}, (k) => k.beam([0, 0, 0], [0, 1, 0], { wide: 9 }));")));
    check(deep.line === 3 && /^\w*:? ?kit\.seat, as it was asked for: .*cheese/.test(deep.message), `${deep.line} ${deep.message}`);
    check(own.line === 3 && /beam's wide/.test(own.message) && !/as it was asked/.test(own.message), `${own.line} ${own.message}`);
    // A lantern as small as a headlamp is one still.
    const lamp = await host.try(put("kit.lantern({ on: 'hang', at: [0, 1.4, 0.5], size: 0.14 });"));
    check(!lamp.report.notes.some((n) => n.wrong), JSON.stringify(lamp.report.notes));
    lamp.drop();
});

await test('a string of lanterns hangs over heads and is lit, and of flags is not; and one is picked of a list', async () => {
    const strung = (o, more = '') => ({ thing: 'strung', put: { name: 'string', text: `export function look(kit) { const s = kit.string(${JSON.stringify(o)}); ${more} }`, ...at, z: 32 } });
    const line = [[-3, 0], [3, 0]], over = "if (s.at.length !== 7 || s.at.some(([x, y, z]) => y - 0.3 < kit.ground(x, z) + 2)) throw new Error('too low: ' + JSON.stringify(s));";
    const lamps = await host.try(strung({ line }, over));
    eq(lamps.report.notes, []);
    eq(lamps.recipe.lights.length, 4);
    lamps.drop();
    const flags = await host.try(strung({ line: [...line, [3, 5]], hang: 'flags' }, "if (!['a', 'b'].includes(kit.pick(['a', 'b']))) throw new Error('picked');"));
    eq(flags.report.notes, []);
    eq(flags.recipe.lights.length, 0);
    flags.drop();
    check(/2 to 12 points/.test((await refused(host.try(strung({ line: [[0, 0]] })))).message), 'one post is no line');
});

await test('a scaled beast has teeth and spines, and a dragon needs little told', async () => {
    const t = await host.try({ thing: 'dragon', put: { name: 'dragon', text: 'export function look(kit) { kit.beast({ scaled: true, high: 1.8, wings: {}, tint: [0.1, 0.4, 0.2] }); }', x: 24, z: 20, yaw: 0 } }), { beast } = t.recipe;
    eq(t.report.notes, []);
    eq([beast.hair, beast.ears.long, beast.spines], [0, 0, 1]);
    check(beast.horns.long > 0.4 && beast.tail.long > 3 && beast.wings.span > 4, JSON.stringify(beast));
    t.drop();
});

await test('a ship lies in the stream, a balloon flies, and what rides on them goes where they go', async () => {
    const put = (name, text, x = 26, z = 20) => ({ thing: name, put: { name, text, x, z, yaw: 0.4 } });
    for (const o of [{}, { long: 14, flag: 'skull', guns: 4, sails: 'torn', band: [0.7, 0.5, 0.1] }, { long: 22, masts: 4, sails: 'furled' }, { long: 4 }, { long: 7, open: true, masts: 1 }]) {
        const t = await host.try(put('ship', `export function look(kit) { const s = kit.ship(${JSON.stringify(o)}); if (!(s.rail > s.deck && s.top >= s.rail)) throw new Error(JSON.stringify(s)); }`));
        eq(t.report.notes, [], JSON.stringify(o));
        check(t.recipe.spots.deck && t.recipe.spots.bow, 'it says where one can stand');
        t.drop();
    }
    check(/no option sail; it has/.test((await refused(host.try(put('ship', 'export function look(kit) { kit.ship({ sail: 1 }); }')))).message), 'what it does not know is said');
    const torn = await host.try(put('rag', 'export function look(kit) { kit.sheet([[[0, 0, 0], [0, 2, 0]], [[1, 0, 0], [1, 2, 0]]], { torn: 0.5 }); }'));
    torn.drop();
    check(/as many places/.test((await refused(host.try(put('rag', 'export function look(kit) { kit.sheet([[[0, 0, 0], [0, 2, 0]], [[1, 0, 0]]]); }')))).message), 'uneven rows are refused');

    // The balloon goes off with a pilot in its basket and a bird on their shoulder.
    await host.change(put('balloon', 'export function look(kit) { kit.balloon({ high: 8 }); }\nexport function step(me, world, dt) { world.fly({ x: 30, z: 60 }, 2, dt, { up: 9 }); }'));
    const pilot = (more) => put('pilot', `export function look(kit) { kit.figure({ high: 1.7 }); }\nexport function step(me, world, dt) { ${more} }`);
    check(/has no place "deck"; it has basket/.test((await refused(host.try(pilot("world.ride('balloon', 'deck');")))).message), 'a place it has not is refused, and those it has told');
    await host.change(pilot("me.there = world.ride('balloon', 'basket'); me.none = world.ride('zeppelin', 'basket');"));
    const bird = await host.try(put('parrot', "export function look(kit) { kit.bird({ span: 0.5 }); }\nexport function step(me, world, dt) { world.ride('pilot', 'shoulder', { yaw: 0.3 }); }"));
    check(/riding on pilot \(pilot\)/.test(bird.report.told.join('\n')), bird.report.told.join('\n'));
    await bird.keep();
    await live(m, host, 12);
    const { balloon, pilot: p, parrot } = host.world.things;
    check(p.there && !p.none, `it rides on what is there, and is told of what is not: ${JSON.stringify(p)}`);
    check(balloon.y > 4, `the balloon is up: ${balloon.y}`);
    check(Math.hypot(p.x - balloon.x, p.z - balloon.z) < 0.01 && Math.abs(p.y - balloon.y - 0.08) < 0.01, 'the pilot is in the basket');
    check(Math.hypot(parrot.x - p.x, parrot.z - p.z) < 0.4 && parrot.y - p.y > 1.2 && parrot.y - p.y < 1.6, `and the bird on their shoulder: ${parrot.y - p.y}`);
    for (let k = 0; k < 3; k++) await host.undo();
});

await test('what only makes something happen has no looks: the deer are called, and come', async () => {
    const t = await host.try({ thing: 'call', put: { name: 'call', text: 'export function step(me, world, dt) { world.callDeer(me, 120); }', x: 12, z: 24, yaw: 0 } });
    eq(t.report.notes, []);
    check(/the deer called to 12, 24: [3-6] of 6 have come/.test(t.report.told.join('\n')), t.report.told.join('\n'));
    t.drop();
});

// (What the keeper is shown how to make, as it is shown it.)
const shown = PROMPT.split('# Examples\n')[1].split('\n# ')[0].split(/\n(?=A \w+ )/).map((t) => ({ about: t.slice(0, t.indexOf('\n')), text: t.slice(t.indexOf('export')) }));
for (const { about, text } of shown) {
    await test(`of the keeper's examples: ${about}`, async () => {
        const t = await host.try({ thing: 'example', put: { name: 'example', text, x: 24, z: 30, yaw: 0 } });
        eq(t.report.notes, [], 'nothing is wrong with it');
        // (A panel is nothing in the valley: it is what it shows.)
        if (/me\.panel/.test(text)) check(/its panel.*?: \{/.test(t.report.told.join('\n')), t.report.told.join('\n'));
        else check(t.report.size.every((v) => v > 0.1), `it has its size: ${t.report.size}`);
        t.drop();
    });
}

await test('one taken away, and undone, is as it was', async () => {
    // (Put by the first tests, where those are run too: BRO_TESTS.)
    if (!host.things.lamp) await host.change({ thing: 'lamp', put: { name: 'lamp post', text: POST, ...at } });
    if (!host.things.beast) await host.change({ thing: 'beast', put: { name: 'night beast', text: BEAST, x: 20, z: -8, yaw: 0 } });
    await live(m, host, 2);
    await host.change({ thing: 'lamp', put: null });
    check(!host.things.lamp && !host.world.things.lamp, 'gone');
    await host.undo();
    check(host.things.lamp && host.world.things.lamp, 'back');
    eq(host.past, ['lamp post was made', 'night beast was made']);
});

await test('what the visitor cannot see from where they stand is told of', async () => {
    const at = (id, text, x, z) => ({ thing: id, put: { name: id, text: `export function look(kit) { ${text} }`, x, z, yaw: 0 } });
    const house = await host.try(at('barn', 'kit.house({ wide: 8, deep: 5 });', 26, 10));
    await house.keep();
    const notes = async (what, from) => { const t = await host.try(what, from); t.drop(); return t.report.notes.map((n) => n.note ?? n.wrong).filter((n) => /can hardly be seen/.test(n)); };
    const tree = "kit.tree({ kind: 'apple' });";
    const behind = await notes(at('tree', tree, 26, 3), [26, 26]);
    check(/26, 26.*lower than 2\.5 m.*behind barn \(barn\)/.test(behind[0] ?? ''), JSON.stringify(behind));
    eq(await notes(at('tree', tree, 34, 12), [26, 26]), [], 'beside it, it is seen');
    eq(await notes(at('tree', tree, 26, 3), null), [], 'and nobody asked for it');
    await host.change({ thing: 'barn', put: null });
});


await test('snow that is asked for falls, lies, and the world is kept with it', async () => {
    await host.weather('snow', 600);
    await live(m, host, 120);
    const { snow, lying, rain } = host.world.sky;
    check(snow > 0.9 && rain === 0 && lying > 0.3, `it snows: ${JSON.stringify(host.world.sky)}`);
    host.close();
    const again = await m.open();
    eq(Object.keys(again.things).sort(), ['beast', 'lamp']);
    check(again.world.sky.lying > 0.3 && again.recipes.lamp, 'as it was left');
    again.close();
});

await test('what only stands within the bounds of another, filling none of its room, does not run into it', async () => {
    const ARCH = `export function look(kit) { for (const x of [-3, 3]) kit.box([0.3, 4, 0.3], { at: [x, 2, 0] }); kit.box([6.3, 0.3, 0.3], { at: [0, 4, 0] }); }`;
    const BLOCK = `export function look(kit) { kit.box([1, 1.5, 1], { at: [0, 0.75, 0] }); }`;
    const host = await m.open();
    await host.change({ thing: 'arch', put: { name: 'arch', text: ARCH, x: -20, z: 30, yaw: 0 } });
    const runs = async (x) => { const t = await host.try({ thing: 'block', put: { name: 'block', text: BLOCK, x, z: 30, yaw: 0 } }); t.drop(); return t.report.notes.filter((n) => /runs into/.test(n.note)).length; };
    eq([await runs(-20), await runs(-23)], [0, 1], 'under it, and on its post');
});
done('valley things');
