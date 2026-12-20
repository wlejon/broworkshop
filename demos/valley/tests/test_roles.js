// What things are given to do: the roles do what they say, for those that have
// them and for who is there.
// Run: scripts/validate.sh demos/valley
import { check, eq, test, done } from "/lib/kit/test.js";
import { KINDS, moduleOf } from "/app/make/kinds.js";
import { ROLES, given, wrongWithDoes } from "/app/world/roles.js";
import { createLand } from "/app/world/land.js";
import { curveOf, laidAt } from "/app/world/track.js";
import { live, made, refused, soon } from "/app/tests/worlds.js";

const m = made(), host = await m.open(), land = createLand([]);
const put = (kind, { id = kind.replace(/\W/g, '-'), x = 25, z = 10, yaw = 0, options = {}, does } = {}) => host.change({ thing: id, put: { name: KINDS[kind].name, text: moduleOf(kind, options), x, z, yaw, does: given(KINDS[kind].does, does) } });
const at = (id) => host.world.things[id], far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

await test('what is given it comes over what it did, and one way to go about over another', async () => {
    eq(given({ grazes: {}, drives: { how: 'walk', speed: 2 } }, { follows: { near: 3 }, drives: { speed: 5 } }), { drives: { how: 'walk', speed: 5 }, follows: { near: 3 } });
    eq(given({ grazes: {}, opens: {} }, { grazes: null }), { opens: {} });
    eq(given(null, { opens: {} }), { opens: {} });
});

await test('a cart is drawn along by its horse, its wheels turning', async () => {
    await put('horse', { does: { patrols: { way: [[25, 30], [25, 0]], speed: 1.5 } } });
    await put('cart', { does: { pulled: { by: 'horse' } } });
    await live(m, host, 8, () => null, 0.5);
    const from = { ...at('cart') };
    await live(m, host, 8, () => null, 0.5);
    const horse = at('horse'), cart = at('cart');
    check(far(from, cart) > 6, `it went ${far(from, cart)} m`);
    check(far(horse, cart) > 2 && far(horse, cart) < 3.5, `it is ${far(horse, cart)} m behind`);
    check(cart.parts['wheel 1'].tilt > 10, 'its wheels have turned');
    // With the horse gone it stands where it is, and is there still.
    await host.change({ thing: 'horse', put: null });
    const stood = { ...at('cart') };
    await live(m, host, 4, () => null, 0.5);
    eq([at('cart').x, at('cart').z], [stood.x, stood.z]);
    await host.change({ thing: 'cart', put: null });
});

await test('a dog comes after the visitor, and a door opens for them', async () => {
    await put('dog', { x: 25, z: 10 });
    await put('house', { x: 40, z: 10 });
    await live(m, host, 14, () => [25, 24], 0.5);
    check(far(at('dog'), { x: 25, z: 24 }) < 5, `it is ${far(at('dog'), { x: 25, z: 24 })} m off`);
    eq(at('house').parts.door.yaw, 0, 'shut');
    await live(m, host, 2, () => [40, 14], 0.5);
    check(at('house').parts.door.yaw > 1, 'open');
    for (const id of ['dog', 'house']) await host.change({ thing: id, put: null });
});

await test('what a visitor is or drives is where they have it, and goes on from there', async () => {
    await put('horse');
    const go = async (driven, n = 12) => { for (let i = 0; i < n; i++) { m.clock.ms += 100; const t = host.world.time; host.go([20, 20], driven); for (let k = 0; k < 200 && host.world.time <= t; k++) await soon(); } };
    await go({ horse: { x: 45, y: land.landAt(45, 30), z: 30, yaw: 7, going: 4 } });
    const { x, z, yaw, going } = at('horse');
    eq([x, z, going], [45, 30, 4]);
    check(Math.abs(yaw - (7 - 2 * Math.PI)) < 1e-6, `its yaw is kept within a turn: ${yaw}`);
    await go({}, 300);
    check(far(at('horse'), { x: 45, z: 30 }) < 22, 'it grazes where it was let go');
    // Put elsewhere, it is there.
    await host.change({ thing: 'horse', put: { x: 10, z: 40 } });
    check(far(at('horse'), { x: 10, z: 40 }) < 3, JSON.stringify(at('horse')));
    await host.change({ thing: 'horse', put: null });
});

await test('a panel shows what it is to, and what is pressed on it is told', async () => {
    await put('panel', { does: { shows: { what: 'deer', title: 'The herd' } } });
    await host.change({ thing: 'count', put: { name: 'a counter', x: 0, z: 0, yaw: 0, text: "export function step(me, world, dt) {\n  if (me.pressed) me.n = (me.n ?? 0) + 1;\n  me.panel = { title: 'Count', text: String(me.n ?? 0), buttons: [['More', null]] };\n}" } });
    await host.change({ thing: 'rain', put: { name: 'a button', x: 0, z: 0, yaw: 0, text: "export function step(me) { me.panel = { title: 'Sky', buttons: [['Let it rain', null], ['Snow', 'make it snow']] }; }" } });
    await live(m, host, 1, () => [20, 20], 0.5);
    eq([at('rain').panel.buttons, at('count').panel.buttons], [[['Let it rain', 'Let it rain'], ['Snow', 'make it snow']], [['More', null]]], 'what its code does not heed is said');
    host.press('count', 'More');
    await live(m, host, 2, () => [20, 20], 0.5);
    eq([at('panel').panel.title, at('panel').panel.rows.length, at('count').panel.text], ['The herd', 6, '1']);
    for (const what of ROLES.shows.has.what('x').replace('one of ', '').split(', ')) { await put('panel', { does: { shows: { what } } }); await live(m, host, 1, () => [20, 20], 0.5); check(at('panel').panel.title === what, what); }
    await put('panel', { does: { shows: { what: 'clock and compass' } } });
    await live(m, host, 1, () => [20, 20], 0.5);
    check(/^\d\d:\d\d/.test(at('panel').panel.text) && at('panel').panel.compass === true, JSON.stringify(at('panel').panel));
    const e = await refused(host.change({ thing: 'bad', put: { name: 'bad', x: 0, z: 0, yaw: 0, text: 'export function step(me) { me.panel = { table: [] }; }' } }));
    check(/me\.panel has no table/.test(e.message), e.message);
});

await test('a train runs on its rails with all it draws, round and round, or to their end and back', async () => {
    const line = (id, x, options) => put('rails', { id, x, z: -150, options }), off = (t, track) => Math.min(...track.pts.map(([x, z]) => Math.hypot(x - t.x, z - t.z)));
    await line('ring', 0, { wide: 34, deep: 24 });
    await put('train', { id: 'loco', x: 17, z: -150, does: { runs: { on: 'ring', speed: 8 } } });
    await put('carriage', { id: 'coach', x: 17, z: -160, does: { pulled: { by: 'loco' } } });
    const ring = laidAt(curveOf(host.recipes.ring.track), at('ring'));
    let gone = 0, was = null;
    for (let t = 0; t < 24; t += 1) {
        await live(m, host, 1, () => null, 0.25);
        const { loco, coach } = host.world.things, apart = Math.hypot(loco.x - coach.x, loco.z - coach.z);
        check(off(loco, ring) < 0.8 && off(coach, ring) < 0.8, `off the rails: ${off(loco, ring)}, ${off(coach, ring)}`);
        check(apart > 5 && apart < 10.5, `${apart} m from each other`);
        if (was) gone += Math.hypot(loco.x - was.x, loco.z - was.z);
        was = { ...loco };
    }
    check(gone > 1.2 * ring.long, `it went ${gone} m of a ring of ${ring.long}`);
    // On rails that end.
    await line('branch', 60, { line: [[0, -30], [4, 0], [0, 30]] });
    await host.change({ thing: 'loco', put: { ...host.things.loco, x: 60, z: -150, does: { runs: { on: 'branch', speed: 8, waits: 1 } } } });
    let least = 99, most = 0, back = false;
    for (let t = 0; t < 40; t += 1) { await live(m, host, 1, () => null, 0.25); const { s } = at('loco').rail; least = Math.min(least, s); most = Math.max(most, s); back ||= at('loco').going < -1; }
    const { long } = curveOf(host.recipes.branch.track);
    check(back && most > long - 5 && most < long && least > 2 && at('coach').rail.s > 0, `between ${least} and ${most} of ${long}; ${JSON.stringify(at('coach').rail)}`);
    for (const id of ['coach', 'loco', 'ring', 'branch']) await host.change({ thing: id, put: null });
});

await test('what is wrong with a role is said in words', async () => {
    for (const [does, says] of [[{ flies: {} }, /no role flies/], [{ grazes: { wide: 3 } }, /no option wide/], [{ grazes: {}, follows: {} }, /two ways at once/], [{ pulled: {} }, /say by/], [{ drives: { how: 'swim' } }, /one of walk/]]) check(says.test(wrongWithDoes(does)), wrongWithDoes(does));
});
host.close();
done('valley: the ready-made things');
