// What things are given to do: the roles do what they say, for those that have
// them and for who is there.
// Run: scripts/validate.sh demos/valley
import { check, eq, near, test, done } from "/lib/kit/test.js";
import { KINDS, moduleOf } from "/app/make/kinds.js";
import { createActs } from "/app/world/acts.js";
import { ROLES, given, wrongWithDoes } from "/app/world/roles.js";
import { createLand } from "/app/world/land.js";
import { motionsOf } from "/app/sounds/motions.js";
import { footfalls, limbAt, limbsOf, moved } from "/app/world/limbs.js";
import { alongAt, curveOf, laidAt, levelOf, trackOf } from "/app/world/track.js";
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

await test("a clock's hands show the hour, on each of its faces, and it strikes it", async () => {
    await createActs(host)({ do: 'time', hour: 2.9988 }, { at: [0, 0], yaw: 0, gaze: [0, 0, 8] });
    await put('clock tower');
    const heard = new Set(), hear = () => { for (const c of host.world.casts) if (c.spell === 'sound' && c.by === 'clock-tower') { eq(c.what, 'toll'); heard.add(c.id); } };
    await live(m, host, 2, () => null, 0.2);
    eq(heard.size, 0, 'not before it');
    for (let k = 0; k < 60; k++) { await live(m, host, 0.2, () => null, 0.2); hear(); }
    const { parts } = at('clock-tower'), h = host.world.time / 3600 % 24;
    eq([Math.floor(h), heard.size], [3, 3]);
    near(parts.hour.roll, -h / 12 * 2 * Math.PI, 0.01);
    near(parts.minute.roll, -(h % 1) * 2 * Math.PI, 0.01);
    eq([2, 3, 4].map((n) => Math.abs(parts[`hour ${n}`].roll - parts.hour.roll) < 1e-6 && Math.abs(parts[`minute ${n}`].yaw - (n - 1) * Math.PI / 2) < 1e-6), [true, true, true]);
    await host.change({ thing: 'clock-tower', put: null });
});

await test('what goes to and fro is told of once, by its part', async () => {
    await put('swing', { options: { seats: 3 } });
    await live(m, host, 2, () => null, 0.5);
    eq(at('swing').sways, { part: 'swing', far: 0.62, about: 'x', ridden: true });
    eq(Object.keys(host.recipes.swing.parts), ['swing', 'swing 2', 'swing 3']);
    check(wrongWithDoes({ sways: { far: 9 } }) && !wrongWithDoes({ sways: {}, seats: {} }), 'no farther than it can');
    await host.change({ thing: 'swing', put: null });
    // (A clock tower has no pendulum: its door is not one.)
    await put('clock tower', { does: { sways: { part: 'pendulum' } } });
    await live(m, host, 2, () => null, 0.5);
    eq(at('clock-tower').sways, null);
    await host.change({ thing: 'clock-tower', put: null });
});

await test('what turns by itself is told of once, by its part', async () => {
    await put('windmill');
    await live(m, host, 2, () => null, 0.5);
    eq(at('windmill').turns, { part: 'sails', rate: -7, about: 'z', wind: true });
    // Its sails go round clear of the ground.
    const { recipe, box } = { recipe: host.recipes.windmill, box: host.bodies?.windmill };
    const hub = recipe.parts.sails.at, long = Math.max(...recipe.makes.filter((k) => k.part === 'sails' && k.make === 'beam').flatMap((k) => [k.from, k.to].filter(Boolean).map(([x, y]) => Math.hypot(x, y))));
    check(long > 2 && hub[1] - long > 0.5, `sails of ${long} m at ${hub[1]} m ${JSON.stringify(box ?? null)}`);
    check(wrongWithDoes({ turns: { about: 'w' } }) && !wrongWithDoes({ turns: {} }), 'about x, y or z');
    await host.change({ thing: 'windmill', put: null });
});

await test('what can be carried is set on the table that is there, and stays on it', async () => {
    await put('table', { x: 25, z: 20 });
    await put('potion of flight', { id: 'flask', x: 25.3, z: 20 });
    await put('potion of haste', { id: 'other', x: 25, z: 26 });
    const top = at('flask').y - land.landAt(25.3, 20);
    check(top > 0.5 && top < 1.3, `it stands ${top.toFixed(2)} m up`);
    near(at('other').y, land.landAt(25, 26), 0.05, 'and on the ground where there is none');
    await live(m, host, 3, () => null, 0.5);
    near(at('flask').y - land.landAt(25.3, 20), top, 0.01, 'and is there still');
    for (const id of ['flask', 'other', 'table']) await host.change({ thing: id, put: null });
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

await test('a robot dances while a music box is heard, and what has legs steps as far as it goes', async () => {
    await put('music box', { x: 30, z: 10 });
    await put('robot', { x: 25, z: 10, does: { dances: { rate: 120, to: 'music-box' } } });
    await live(m, host, 2, () => null, 0.5);
    eq([at('robot').dances ?? null, at('music-box').plays ?? null], [null, null], 'the box is shut up yet');
    host.press('music-box', 'touch');
    await live(m, host, 3, () => null, 0.5);
    check(at('music-box').plays && at('robot').dances?.rate === 120, JSON.stringify(at('robot').dances));
    await put('robot', { x: 25, z: 10, does: { dances: { rate: 120 }, patrols: { way: [[25, 40], [25, 0]], speed: 1.2 } } });
    await live(m, host, 4, () => null, 0.5);
    eq([at('robot').dances ?? null, at('robot').stride > 2], [null, true], 'not as it goes');
    // Its feet: one is put back as far as it goes, each is down as often, and arms go with the legs across from them.
    const limbs = limbsOf(host.recipes.robot), state = {}, me = { stride: 0, going: 1.2 }, { long } = limbs['left leg'];
    for (let i = 0; i < 60; i++) moved(limbs, state, me, 1 / 30);
    const foot = (name) => -long * Math.sin(limbAt(limbs[name], state).tilt), first = footfalls(limbs, state);
    // (What was the first of them is down, going through the middle.)
    const down = limbAt(limbs['left leg'], state).y === 0 ? 'left leg' : 'right leg', was = foot(down);
    me.stride += 0.05;
    for (let i = 0; i < 60; i++) moved(limbs, state, me, 1 / 30);
    near(foot(down) - was, -0.05, 0.004, 'it stays where it is while the robot goes on over it');
    near(limbAt(limbs['left leg'], state).tilt / 0.46, limbAt(limbs['right arm'], state).tilt / 0.36, 1e-3);
    near(limbAt(limbs['left leg'], state).tilt, -limbAt(limbs['right leg'], state).tilt, 1e-3);
    me.stride += 2;
    for (let i = 0; i < 90; i++) moved(limbs, state, me, 1 / 30);
    near(footfalls(limbs, state) - first, 2.05 / (2 * long * Math.sin(0.46)), 1.01, 'a foot comes down with each step');
    // Each is heard once, as it comes down: iron on the ground. And one that stands is not heard.
    const { recipes: { robot: recipe } } = host, body = { home: { recipe }, at: [0, 0, 0], box: [0, 0, 0, 1, 1.6, 1], parts: new Map(), limbs, steps: state }, heard = [];
    motionsOf(body, me, null);
    const began = footfalls(limbs, state);
    for (let i = 0; i < 90; i++) { me.stride += 0.04; moved(limbs, state, me, 1 / 30); heard.push(...motionsOf(body, me, null).once); }
    eq([heard.filter((h) => h.voice === 'thud').length, heard.filter((h) => h.voice === 'clank').length], Array(2).fill(footfalls(limbs, state) - began));
    check(heard.length > 8, `${heard.length} in 3.6 m`);
    me.going = 0;
    for (let i = 0; i < 60; i++) moved(limbs, state, me, 1 / 30);
    eq(motionsOf(body, me, null).once, []);
    eq([limbsOf(host.recipes['music-box']), limbsOf({ parts: { harm: { at: [0, 1, 0] }, pegleg: { at: [0, 1, 0] }, armL: { at: [-1, 1, 0] } } })], [null, { armL: { leg: false, side: -1, long: 0.6, half: true } }]);
    for (const id of ['robot', 'music-box']) await host.change({ thing: id, put: null });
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

await test('rails lie no lower than the ground and climb no more than they may', () => {
    for (const [name, line] of [['a ring', [[15, 0], [0, 15], [-15, 0], [0, -15], [15, 0]]], ['a line', [[-30, 0], [0, 4], [30, 0]]]]) {
        const track = curveOf(line), { pts, run } = track, steepest = (high) => Math.max(...high.slice(1).map((y, i) => Math.abs(y - high[i]) / (run[i + 1] - run[i])));
        for (const [what, ground] of [['a hill', (x, z) => 0.14 * x], ['a ditch', (x) => (Math.abs(x) < 4 ? -3 : 0)], ['a mound', (x, z) => 2 * Math.exp(-(x * x + z * z) / 60)]]) {
            const high = levelOf(track, ground), over = high.map((y, i) => y - ground(...pts[i]));
            check(Math.min(...over) > -1e-9, `${name} over ${what} goes ${Math.min(...over)} m under`);
            // (It is evened from point to point, which lie not quite evenly.)
            check(steepest(high) <= 0.056 && Math.max(...over) <= 8, `${name} over ${what} climbs ${steepest(high)}, ${Math.max(...over)} m up`);
            if (name === 'a ring') near(high[0], high.at(-1), 1e-9, 'it closes');
        }
        // (Where it would stand too high it is let climb more; and it keeps over the water.)
        const high = levelOf(track, (x) => 0.9 * x), over = high.map((y, i) => y - 0.9 * pts[i][0]);
        check(Math.max(...over) <= 8 && Math.min(...over) > -1e-9 && steepest(high) > 0.1, `${Math.max(...over)} m up, climbing ${steepest(high)}`);
        check(Math.min(...levelOf(track, () => -2, { least: 0.5 })) >= 0.5 - 1e-9, 'it keeps over the water');
    }
});
await test('a train runs on its rails with all it draws, round and round, or to their end and back', async () => {
    const line = (id, x, options) => put('rails', { id, x, z: -150, options }), off = (t, track) => Math.min(...track.pts.map(([x, z]) => Math.hypot(x - t.x, z - t.z)));
    await line('ring', 0, { wide: 34, deep: 24 });
    await put('train', { id: 'loco', x: 17, z: -150, does: { runs: { on: 'ring', speed: 8 } } });
    await put('carriage', { id: 'coach', x: 17, z: -160, does: { pulled: { by: 'loco' } } });
    const ring = laidAt(trackOf(host.recipes.ring.track), at('ring'));
    let gone = 0, was = null;
    for (let t = 0; t < 24; t += 1) {
        await live(m, host, 1, () => null, 0.25);
        const { loco, coach } = host.world.things, apart = Math.hypot(loco.x - coach.x, loco.z - coach.z);
        check(off(loco, ring) < 0.8 && off(coach, ring) < 0.8, `off the rails: ${off(loco, ring)}, ${off(coach, ring)}`);
        check(Math.abs(loco.y - alongAt(ring, loco.rail.s)[2]) < 0.1, `it is ${loco.y - alongAt(ring, loco.rail.s)[2]} m over its rails`);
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
    const { long } = trackOf(host.recipes.branch.track);
    check(back && most > long - 5 && most < long && least > 2 && at('coach').rail.s > 0, `between ${least} and ${most} of ${long}; ${JSON.stringify(at('coach').rail)}`);
    for (const id of ['coach', 'loco', 'ring', 'branch']) await host.change({ thing: id, put: null });
});

await test('what is wrong with a role is said in words', async () => {
    for (const [does, says] of [[{ flies: {} }, /no role flies/], [{ grazes: { wide: 3 } }, /no option wide/], [{ grazes: {}, follows: {} }, /two ways at once/], [{ pulled: {} }, /say by/], [{ drives: { how: 'swim' } }, /one of walk/]]) check(says.test(wrongWithDoes(does)), wrongWithDoes(does));
});
host.close();
done('valley: the ready-made things');
