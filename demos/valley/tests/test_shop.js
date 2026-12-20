// What goes from the chamber to the valley: made and tried there, carried in
// the satchel, and put where it is wanted, tried once more in short; and back.
// And the keeper's own way of it, seen by a page in either room.
// Run: scripts/validate.sh demos/valley
import { check, eq, near, test, done } from "/lib/kit/test.js";
import { createActs } from "/app/world/acts.js";
import { openChamber } from "/app/world/chamber.js";
import { createLand } from "/app/world/land.js";
import { CANAL } from "/app/world/range.js";
import { createShop } from "/app/world/shop.js";
import { drivenAs } from "/app/world/ways.js";
import { openDoor } from "/app/server/door.js";
import { createHub } from "/app/server/hub.js";
import { createKeeper } from "/app/server/keeper.js";
import { joinWorld } from "/app/net/far.js";
import { made, refused, soon } from "/app/tests/worlds.js";

const v = made(), c = made(), s = made(), valley = await v.open(), chamber = await openChamber({ store: c.store, now: () => c.clock.ms, patience: 8000 });
const told = [], open = () => createShop({ valley, chamber, store: s.store, onChange: (list) => told.push(list) }), shop = open();
const there = createActs(valley, { shop }), inside = createActs(chamber, { shop }), me = { at: [25, 20], yaw: 0, gaze: [25, 0, 8] };
const CRATE = "export function look(kit) { kit.box([1, 1, 1], { of: 'oak', at: [0, kit.ground(0, 0) + 0.5, 0] }); }";

await test('what is made in the chamber is carried, and put in the valley', async () => {
    const t = await shop.test('crate', { name: 'the crate', text: CRATE });
    eq(t.wrong, []);
    await t.keep();
    check(chamber.things.crate && !valley.things.crate, 'it is in the chamber alone');
    const { says } = await inside({ do: 'keep', id: 'crate' });
    check(/in the satchel/.test(says), says);
    eq([told.at(-1).length, told.at(-1)[0].name, told.at(-1)[0].version, told.at(-1)[0].text], [1, 'the crate', 1, undefined]);
    const { ids: [id] } = await there({ do: 'place', item: 'crate' }, me);
    eq([id, valley.things.crate.item, valley.things.crate.version, valley.things.crate.text], ['crate', 'crate', 1, CRATE]);
    near(Math.hypot(valley.things.crate.x - 25, valley.things.crate.z - 8), 0, 3, 'where one points');
    const { ids: [other] } = await there({ do: 'place', item: 'crate', x: 34, z: 14 }, me);
    eq([other, valley.things.crate2.x, valley.things.crate2.z], ['crate2', 34, 14]);
});

await test('it is found again by whoever opens it', async () => {
    eq(open().list.map((i) => i.id), ['crate']);
});

await test('what fails is neither carried nor put there', async () => {
    const e = await refused(shop.test('loop', { name: 'the loop', text: `${CRATE}\nexport function step() { for (;;); }` }));
    check(/never came to an end/.test(e.message), e.message);
    check(/no loop in the chamber/.test((await refused(inside({ do: 'keep', id: 'loop' }))).message));
    check(/no loop in the satchel/.test((await refused(there({ do: 'place', item: 'loop' }, me))).message));
    check(/in the valley/.test((await refused(inside({ do: 'place', item: 'crate' }, me))).message), 'nothing is put in the chamber from it');
    const big = await shop.test('slab', { name: 'the slab', text: 'export function look(kit) { for (const x of [-45, 0, 45]) kit.box([50, 1, 5], { at: [x, 0.5, 0] }); }' });
    check(big.wrong.some((w) => /too big/.test(w)), JSON.stringify(big.report.notes));
    big.drop();
});

await test('what goes over water is made at the canal, and each thing has room', async () => {
    eq([shop.spot('raft', true).x, shop.spot('crate').x], [CANAL.x, chamber.things.crate.x]);
    const { x, z } = shop.spot('another');
    check(Math.hypot(x - chamber.things.crate.x, z - chamber.things.crate.z) > 5, `${x}, ${z}`);
});

await test('a thing of the valley is brought to the chamber, and taken out of the satchel', async () => {
    await there({ do: 'put', kind: 'lantern', x: 30, z: 20 });
    const got = await there({ do: 'fetch', id: 'lantern' });
    check(chamber.things[got.fetched].kind === 'lantern' && valley.things.lantern, 'it is in both');
    await inside({ do: 'discard', item: 'crate' });
    eq([shop.list.length, Boolean(valley.things.crate)], [0, true], 'what stands stays');
});

await test('what is changed in the chamber is changed wherever it stands in the valley, at once', async () => {
    const t = await shop.test('post', { name: 'the post', text: CRATE, does: { opens: { part: 'lid' } } }).catch((e) => e);
    check(t instanceof Error || t.wrong.length, 'a part it has not got opens nothing');
    t.drop?.();
    const put = async (text) => { const p = await shop.test('post', { name: 'the post', text }); eq(p.wrong, []); await p.keep(); };
    await put(CRATE);
    await shop.keep('post');
    for (const [x, z] of [[40, 30], [46, 30]]) await there({ do: 'place', item: 'post', x, z }, me);
    const tall = CRATE.replace('[1, 1, 1]', '[0.4, 3, 0.4]').replace('0.5,', '1.5,'), both = () => ['post', 'post2'].map((id) => valley.things[id].text === tall);
    await put(tall);
    eq(both(), [false, false], 'till then they stay');
    const { says } = await inside({ do: 'renew', id: 'post' });
    check(/in 2 places/.test(says), says);
    eq([both(), shop.item('post').version, valley.things.post.version, valley.things.post.x], [[true, true], 2, 2, 40]);
    await there({ do: 'undo' });
    eq(both(), [false, false], 'both at once');
    await there({ do: 'renew', id: 'post2' });
    eq(both(), [false, true], 'one by itself, as the satchel has it');
});

await test('what was put straight into the valley, and bettered in the chamber, is changed where it stands', async () => {
    // (Another lantern is in the chamber already, which has nothing to do with it.)
    await inside({ do: 'put', kind: 'lantern', id: 'lamp', x: 30, z: 30 });
    await there({ do: 'put', kind: 'lantern', id: 'lamp', x: 36, z: 22 });
    const { fetched } = await there({ do: 'fetch', id: 'lamp' });
    eq(fetched, 'lamp2');
    await inside({ do: 'put', id: fetched, options: { tint: [0.1, 0.4, 0.1] } });
    await inside({ do: 'renew', id: fetched });
    eq([valley.things.lamp.options.tint, valley.things.lamp.item, valley.things.lantern.item], [[0.1, 0.4, 0.1], 'lamp2', undefined]);
    eq((await there({ do: 'fetch', id: 'lamp' })).fetched, 'lamp2', 'and it is the same one when it is brought again');
});

// The keeper, with its lines written for it, and a page in each room.
const log = [], lines = [], said = (text) => ({ role: 'assistant', content: [{ type: 'text', text }], usage: { input: 100, output: 10 }, stopReason: 'stop', timestamp: 0 });
const does = (name, args) => ({ role: 'assistant', content: [{ type: 'toolCall', id: `c${Math.random()}`, name, arguments: args }], usage: { input: 100, output: 10 }, stopReason: 'toolUse', timestamp: 0 });
const asked = [], stream = async (context, opts, emit) => { asked.push(structuredClone(context.messages)); await soon(); const line = lines.shift() ?? said('I have no more lines.'); return typeof line === 'function' ? line(emit) : line; };
const ticking = setInterval(() => { v.clock.ms += 100; c.clock.ms += 100; }, 20), door = openDoor({ port: 0 }), hubs = {};
let keeper = null;
const tell = (m, room) => { for (const [name, hub] of Object.entries(hubs)) if (!room || room === name) hub.tell(m); }, hubOf = (who) => Object.values(hubs).find((h) => h.has(who)) ?? hubs.valley;
for (const [room, world] of Object.entries({ valley, chamber })) hubs[room] = createHub(world, { door, room, act: createActs(world, { shop }), greet: () => ({ satchel: shop.list }), onSay: (text, _, who) => keeper.hear(text, who), onStop: () => keeper.stop() });
shop.onChange = (satchel) => tell({ satchel });
keeper = createKeeper(valley, { stream, shop, land: (w) => createLand(w.course), visitor: (who) => hubOf(who).visitorOf(who), become: (who, self) => hubOf(who).tellOne(who, { self }), paint: async () => null, tell, log: (e) => log.push(e) });
const url = `ws://127.0.0.1:${door.port}`, pages = { valley: await joinWorld(url), chamber: await joinWorld(url, { room: 'chamber' }) }, heard = { valley: [], chamber: [] };
for (const [room, page] of Object.entries(pages)) page.onHear = (x) => heard[room].push(x);
const until = async (pred, what) => { for (let i = 0; i < 3000; i++) { if (pred()) return; await soon(5); } throw new Error(`waited in vain for ${what}; ${JSON.stringify(log.slice(-3))}`); };
const serve = async (room, text, ...todo) => {
    heard.valley.length = heard.chamber.length = asked.length = 0;
    lines.push(said('DO: So be it.'), ...todo, said('DONE'));
    pages[room].say(text);
    await until(() => heard[room].some((x) => x.idle), 'the keeper to be done');
    return asked.at(-1).filter((x) => x.role === 'toolResult').map((x) => x.content[0].text).at(-1);
};

await test('what is asked for in the valley is made in the chamber, and comes to stand there', async () => {
    pages.valley.here({ at: [25, 20], yaw: 0, gaze: [38, 0, 22] });
    await until(() => hubs.valley.visitor, 'the visitor to be known');
    const call = { id: 'stool', name: 'the stool', x: 38, z: 22, yaw: 0, code: CRATE };
    const says = await serve('valley', 'Make a stool', async (emit) => { emit({ type: 'writing', call: { name: 'make', arguments: { ...call, x: '38', z: '22', yaw: '0' } }, partial: said('') }); await until(() => heard.chamber.some((x) => x.sketch), 'a sketch'); return does('make', call); });
    check(/the stool \(stool\) is in the valley now/.test(says), says);
    check(chamber.things.stool && valley.things.stool.item === 'stool' && shop.item('stool'), 'it is in the chamber, the satchel and the valley');
    const at = heard.chamber.find((x) => x.sketch).sketch, here = heard.valley.find((x) => x.sketch).sketch;
    check(Math.hypot(at.x, at.z) < 60 && here.x === 38, 'its sketch is on the bench in the one, and where it is to stand in the other');
    const board = heard.valley.filter((x) => x.making).at(-1).making;
    eq([board.title, board.done, board.rows.map(([k]) => k)], ['The stool', true, ['Written', 'Trial', 'Size', 'Triangles', 'Satchel', 'Valley']]);
    await until(() => pages.valley.satchel.some((i) => i.id === 'stool'), 'the page to carry it');
});

await test('well made and with no room for it there, it is carried, and only its place is asked for', async () => {
    // (It will not stand where the ground falls to its east.)
    const land = createLand(valley.course), falls = (x, z) => land.landAt(x + 2, z) - land.landAt(x, z) < -0.1, find = (wants) => { for (let x = 30; x < 120; x += 3) for (let z = -60; z < 60; z += 3) if (falls(x, z) === wants) return { x, z }; return null; };
    const code = CRATE.replace('{ kit', "{ if (kit.ground(2, 0) < -0.05) throw new Error('it wants higher ground to its east'); kit"), good = find(false);
    const says = await serve('valley', 'A plinth', does('make', { id: 'plinth', name: 'the plinth', ...find(true), yaw: 0, code }), does('edit', { id: 'plinth', ...good }));
    const first = asked.at(-1).filter((x) => x.role === 'toolResult').map((x) => x.content[0].text).at(-2);
    check(/in the satchel, but cannot stand there/.test(first), first);
    check(/is in the valley now/.test(says) && valley.things.plinth.x === good.x, says);
    eq(shop.item('plinth').version, 1, 'it was made once');
});

await test('asked for in the chamber, it is there and in the satchel, and the valley is as it was', async () => {
    pages.chamber.here({ at: [0, 9], yaw: 0, gaze: [0, 0, 0], room: 'chamber' });
    await until(() => hubs.chamber.visitor, 'the visitor to be in it');
    const was = Object.keys(valley.things).join(), says = await serve('chamber', 'A box here', does('make', { id: 'box', name: 'the box', x: 6, z: 9, yaw: 0, code: CRATE }));
    check(/in the chamber now, and in the satchel/.test(says), says);
    check(/The visitor is in the chamber now/.test(asked[0].at(-2).content), asked[0].at(-2).content);
    eq([Object.keys(valley.things).join(), chamber.things.box.x, shop.item('box').name], [was, 6, 'the box']);
    const back = await serve('valley', 'Put the box there', does('put', { id: 'box', x: 50, z: 24 }));
    check(/from the satchel/.test(back) && valley.things.box.x === 50, back);
});

await test('a ready-made thing is put in the chamber, clear of the one before it, and is in the satchel; and is had from there by its name, whatever its kind is said to be', async () => {
    for (const id of ['snowman', 'mushroom']) {
        const says = await serve('chamber', `A ${id}`, does('put', { id, kind: id, x: 6, z: 30 }));
        check(/in the chamber now, and in the satchel/.test(says) && shop.item(id), says);
    }
    const { snowman: a, mushroom: b } = chamber.things;
    check(Math.hypot(a.x - b.x, a.z - b.z) > 1, `they stand in each other: ${a.x}, ${a.z} and ${b.x}, ${b.z}`);
    const says = await serve('valley', 'Read the snowman', does('read', { id: 'snowman' }));
    check(/in the satchel, and not in the valley yet: put \{id: 'snowman'/.test(says), says);
    const there = await serve('valley', 'Bring the box', does('put', { id: 'snowman', kind: 'snow giant', x: 44, z: 24, does: null, options: null }));
    check(/from the satchel/.test(there) && valley.things.snowman.x === 44, there);
    await chamber.change({ things: { snowman: null, mushroom: null }, says: 'gone' });
    await valley.change({ thing: 'snowman', put: null });
});

await test('a machine made in the chamber stands clear of what is there, and is driven though nobody said so', async () => {
    const lift = (more) => `export function look(kit) { kit.box([1, 1, 2], { at: [0, 0.9, 0], of: 'enamel' }); ${more} kit.spot('driver', [0, 1.4, 0], { seat: 0.3 }); }`;
    const arm = "kit.part('arm', { at: [0, 1.4, 1], by: 'raise', y: [0, 1.5] }, (k) => k.box([0.8, 0.1, 1], { at: [0, 0, 0.5], of: 'steel' }));", wheels = 'for (const x of [-0.6, 0.6]) for (const z of [-0.7, 0.7]) kit.wheel({ at: [x, 0.33, z] });';
    const { x, z } = chamber.things.box;
    await serve('chamber', 'A lift here', does('make', { id: 'lift', name: 'the lift', x, z, yaw: 0, code: lift("kit.box([1, 0.5, 1], { at: [0, 0.25, 0], of: 'steel' }); " + arm) }));
    check(Math.hypot(chamber.things.lift.x - x, chamber.things.lift.z - z) > 3, `it is at ${chamber.things.lift.x}, ${chamber.things.lift.z}, and the box at ${x}, ${z}`);
    eq(chamber.things.lift.does, { drives: { how: 'work', seat: 'driver' } });
    eq(shop.item('lift').does, chamber.things.lift.does, 'and so it is carried');
    await serve('valley', 'A truck with a lift', does('make', { id: 'truck', name: 'the truck', x: 60, z: 30, yaw: 0, code: lift(wheels + arm) }));
    eq(valley.things.truck.does, { drives: { how: 'roll', seat: 'driver' } });
    // (How fast it goes was said, and is kept.)
    eq(drivenAs(valley.recipes.truck, { drives: { speed: 4 } }), { drives: { how: 'roll', seat: 'driver', speed: 4 } });
    eq([drivenAs(valley.recipes.truck, { drives: { how: 'walk' } }), drivenAs(chamber.recipes.box, null)], [null, null]);
    // (A fork lift said to stand where it is rolls; a gun on wheels said to roll stands.)
    const of = async (maker) => { const t = await shop.test('one', { name: 'one', text: `export function look(kit) { kit.${maker}({}); }` }); t.drop(); eq(t.wrong, [], maker); return t.recipe; };
    eq([drivenAs(await of('walker'), null), drivenAs(await of('robot'), null)], [{ drives: { how: 'walk', seat: 'driver' } }, null], 'on its legs, if it has a place for who drives it');
    eq(drivenAs(await of('forklift'), { drives: { how: 'work', speed: 3 } }), { drives: { how: 'roll', seat: 'driver', speed: 3 } });
    eq(drivenAs(await of('cannon'), { drives: { how: 'roll' } }), { drives: { how: 'work', seat: 'driver' } });
    eq(drivenAs(await of('digger'), { drives: { how: 'roll' } }), null);
    await of('catapult');
});

await test('a gun whose barrel does not turn, or that shoots from beside it, is sent back with what to do; and a place told inside a part is on it', async () => {
    const gun = (barrel, spot, more = '') => `export function look(kit) { kit.box([1, 1, 1], { at: [0, 0.5, 0], of: 'oak' }); kit.seat({ at: [0, 1, -0.8], name: 'gunner' }); kit.box([0.5, 1, 0.5], { at: [0, 0.5, -0.8], of: 'oak' });
        kit.part('mount', { at: [0, 1, 0], by: 'turn', yaw: [0, 6] }, (k) => k.box([0.6, 0.3, 0.6], { at: [0, 0.15, 0], of: 'oak' }));
        kit.part('barrel', { at: [0, 1.4, 0], by: 'raise', tilt: [0.1, -0.6]${barrel} }, (k) => { k.tube([[0, 0, -0.6], [0, 0, 1.6]], 0.12, { of: 'iron' }); ${more} }); ${spot} }`;
    const make = (id, code) => serve('chamber', 'A gun here', does('make', { id, name: `the ${id}`, x: 0, z: -40, yaw: 0, code }));
    for (const [barrel, spot, more, says] of [
        ["", '', "k.spot('muzzle', [0, 0, 1.6], { shoots: 'shot' });", /on: 'mount' of 'barrel'/],
        [", on: 'mount'", "kit.spot('muzzle', [0, 0, 1.6], { part: 'mount', shoots: 'shot' });", '', /tell it inside 'barrel'/],
        [", on: 'mount'", "kit.spot('muzzle', [0, 0, 1.6], { part: 'barrel', shoots: 'shot' });", '', /m from the part 'barrel', whose front end is about -?0(\.1)?, 1\.[345], 1\.6 of/],
    ]) {
        const t = await shop.test('bad', { name: 'bad', text: gun(barrel, spot, more) });
        t.drop();
        check(says.test(t.wrong.join()), `${says}: ${t.wrong}`);
    }
    await make('gun', gun(", on: 'mount'", '', "k.spot('muzzle', [0, 0, 1.6], { shoots: 'shot' });"));
    eq(chamber.things.gun.does, { drives: { how: 'work', seat: 'gunner' } });
    const { at, part } = chamber.recipes.gun.spots.muzzle;
    eq([at, part], [[0, 1.4, 1.6], 'barrel']);
});

clearInterval(ticking);
for (const page of Object.values(pages)) page.close();
for (const hub of Object.values(hubs)) hub.close();
door.close();
valley.close();
chamber.close();
done('valley: from the chamber to the valley');
