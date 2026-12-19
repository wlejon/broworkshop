// Things put in the valley while it goes on: each tried first on a copy, what
// it does told in words, and what does not hold refused with its line.
// Run: scripts/validate.sh demos/valley
import { check, eq, test, done } from "/lib/kit/test.js";
import { made, live, refused } from "/app/tests/worlds.js";

const m = made(), host = await m.open();
const at = { x: 14, z: 20, yaw: 0.4 };
const POST = `export function look(kit) {
  kit.box([0.3, 2.2, 0.3], { of: 'oak', at: [0, kit.ground(0, 0), 0] });
  kit.part('lamp', { at: [0, 2.4, 0] }, (k) => { k.ball(0.12, { of: 'glow' }); k.light({ at: [0, 0, 0], reach: 9 }); });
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
    ['one with no look', 'export function step(me, world, dt) {}', /no look/],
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

await test('one taken away, and undone, is as it was', async () => {
    await live(m, host, 2);
    await host.change({ thing: 'lamp', put: null });
    check(!host.things.lamp && !host.world.things.lamp, 'gone');
    await host.undo();
    check(host.things.lamp && host.world.things.lamp, 'back');
    eq(host.past, ['lamp post was made', 'night beast was made']);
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
done('valley things');
