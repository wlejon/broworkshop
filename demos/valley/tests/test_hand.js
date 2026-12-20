// What one does with one's own hands: a touch takes a thing in hand, keys and
// the card change it, a panel's buttons and sliders are acts, and a place is
// touched for what wants one. There is no keeper here at all, and none of it
// asks for one.
// Run: bro-headless --grant net,files demos/valley demos/valley/tests/test_hand.js -- world [shots]
import { check, eq, near, shot, test, done } from "/lib/kit/test.js";
import { GROUPS, KINDS, moduleOf } from "/app/make/kinds.js";
import { openPlace } from "/app/place.js";
import { made, soon } from "/app/tests/worlds.js";

const pictures = scriptArgs.includes('shots'), { store, clock } = made(), p = await openPlace({ store, now: () => clock.ms }), { host, land, scene, canvas, hands } = p, { hand } = hands;
const go = async (n = 1) => { for (let i = 0; i < n; i++) { clock.ms += 50; runFrames(1, { stepMs: 50 }); await soon(); } };
const until = async (pred, what, s = 15) => { for (const t0 = Date.now(); Date.now() - t0 < 1000 * s;) { if (pred()) return; await go(); } throw new Error(`waited in vain for ${what}`); };
const put = (id, kind, x, z, more = {}) => host.change({ thing: id, put: { name: more.name ?? KINDS[kind].name, text: moduleOf(kind, more.options), kind, options: more.options ?? {}, x, z, yaw: 0, does: more.does ?? KINDS[kind].does } });
/** Where on the page (x, y, z) is seen. */
const seen = (at) => { const [x, y] = Object.values(scene.projectLocal(...at)), r = canvas.getBoundingClientRect(); return { clientX: r.left + x, clientY: r.top + y }; };
const mouse = (kind, at, more = {}) => canvas.dispatchEvent(new MouseEvent(kind, { bubbles: true, cancelable: true, button: 0, ...at, ...more }));
const touch = (at, more) => { const e = seen(at); mouse('mousemove', e, more); mouse('mousedown', e, { buttons: 1, ...more }); mouse('mouseup', e, more); };
const key = (k, more = {}) => { for (const kind of ['keydown', 'keyup']) dispatchEvent(new KeyboardEvent(kind, { key: k, bubbles: true, ...more })); };
const middle = (id) => { const { x, y, z } = host.world.things[id], b = p.things.shown.get(id).body.box; return [x, y + (b[1] + b[4]) / 2, z]; };
const all = (root, name) => [...document.querySelectorAll(`${root} .${name}`)], button = (label) => { const b = [...all('#right', 'button'), ...all('#left', 'button')].find((x) => x.textContent === label); if (!b) throw new Error(`no button ${label}; there are ${[...all('#right', 'button'), ...all('#left', 'button')].map((x) => x.textContent).join(', ')}`); b.click(); };
const ground = (x, z) => Math.max(0, land.landAt(x, z));

await put('car', 'car', 40, 10);
await put('tree', 'tree', 46, 14, { options: { high: 5 } });
await put('tower', 'tower', 34, -2);
await p.shown();
hands.self.at[0] = 40; hands.self.at[1] = 24;
p.look([40, 6, 24], [40, ground(40, 8) + 1, 8]);
await go(6);

await test('a touch takes a thing in hand, and the card tells of it', async () => {
    touch(middle('car'));
    await go(4);
    eq([...hand.hand], ['car']);
    check(/Car/.test(document.getElementById('right').textContent) && /Delete/.test(document.getElementById('right').textContent), document.getElementById('right').textContent);
    eq([hands.where.on, hands.where.hand], ['car', ['car']], 'which is what "this" means when one speaks');
    if (pictures) { perf.settle({ maxFrames: 60 }); console.log(shot('hand')); }
    // A drag is a look round, not a touch; and a touch of nothing lets go.
    const e = seen(middle('tower'));
    mouse('mousedown', e); mouse('mouseup', { clientX: e.clientX + 40, clientY: e.clientY });
    eq([...hand.hand], ['car']);
    touch([44, ground(44, 18), 18]);
    eq([...hand.hand], []);
});

await test('the cursor, and not the middle of the view, is where "here" is', async () => {
    for (const [x, z] of [[36, 16], [45, 18]]) {
        mouse('mousemove', seen([x, ground(x, z), z]));
        await until(() => hands.where.gaze && Math.hypot(hands.where.gaze[0] - x, hands.where.gaze[2] - z) < 0.4, `"here" to be ${x}, ${z}; it is ${hands.where.gaze}`, 4);
    }
});

await test('a slider of the card, a colour and a turn change it', async () => {
    touch(middle('tree'));
    await go(4);
    const bar = document.querySelector('#right .range');
    check(bar, 'the tree has sliders');
    bar.value = 9;
    bar.oninput?.();
    bar.onchange();
    await until(() => host.things.tree.options.high === 9, 'the tree to be 9 m high');
    touch(middle('car'));
    await go(4);
    const was = host.things.car.text;
    document.querySelector('#right .colour').click();
    await until(() => host.things.car.text !== was, 'the car to be painted');
    await go(4);
    button('Turn left');
    await until(() => Math.abs(host.things.car.yaw - Math.PI / 12) < 0.02, 'the car to be turned');
});

await test('it is moved to where one touches, and a copy put', async () => {
    key('g');
    check(hand.placing, 'a place is wanted');
    const to = [37, ground(37, 16), 16];
    mouse('mousemove', seen(to));
    await go(4);
    touch(to);
    check(!hand.placing);
    near(p.hands.hand.among(host.world.things).car.x, 37, 0.4, 'it is seen there at once');
    await until(() => Math.hypot(host.things.car.x - 37, host.things.car.z - 16) < 0.5, 'the car to be there');
    await go(4);
    button('Copy');
    touch([43, ground(43, 17), 17]);
    await until(() => Object.values(host.things).filter((t) => t.kind === 'car').length === 2, 'another car');
    key('g');
    key('Escape');
    check(!hand.placing, 'Esc leaves it where it is');
});

await test('Delete takes away all that is in hand, and it can be undone', async () => {
    await until(() => Object.keys(host.things).every((id) => p.things.shown.has(id)), 'all to be seen');
    const { x, y, z } = host.world.things.tree;
    touch([x, y + 1, z]);
    touch(middle('tower'), { shiftKey: true });
    eq([...hand.hand].sort(), ['tower', 'tree']);
    key('Delete');
    await until(() => !host.things.tree && !host.things.tower, 'them to be gone');
    await until(() => ![...hand.hand].length, 'nothing to be in hand');
    key('z', { ctrlKey: true });
    await until(() => host.things.tree && host.things.tower, 'both to be back at once');
});

await test('what the keeper made a panel for is done by its buttons and sliders alone', async () => {
    await host.change({ thing: 'tools', put: { name: 'the tools', x: 40, z: 30, yaw: 0, text: "export function step(me) { me.panel = { title: 'Tools', side: 'left', sliders: [['Stream', 3, 1, 18, { do: 'stream', width: '$' }]], buttons: [['No tower', { do: 'remove', id: 'tower' }], ['Horse', { do: 'put', kind: 'horse', at: 'pick' }], ['Clear away', { do: 'remove', ids: ['in hand'] }]] }; }" } });
    await until(() => all('#left', 'button').length === 3, 'the panel');
    button('No tower');
    await until(() => !host.things.tower, 'the tower to be gone');
    const bar = document.querySelector('#left .range');
    bar.value = 11;
    bar.onchange();
    await until(() => Math.abs(2 * land.halfWidth(10) - 11) < 2, `the stream to be broad; it is ${2 * land.halfWidth(10)}`);
    button('Horse');
    touch([45, ground(45, 19), 19]);
    await until(() => Object.values(host.things).some((t) => t.kind === 'horse' && Math.hypot(t.x - 45, t.z - 19) < 1), 'a horse where it was touched');
    await go(4);
    button('Clear away');
    await until(() => !Object.values(host.things).some((t) => t.kind === 'horse'), 'what was in hand to be gone');
});

await test('N opens what is ready-made, by its pictures, and one touched is put where one touches next', async () => {
    const sheet = JSON.parse(require('fs').readFileSync(`${bro.app.dir}/pictures/kinds.json`, 'utf8')), grouped = Object.values(GROUPS).flat();
    eq(grouped.slice().sort(), Object.keys(KINDS).filter((k) => k !== 'panel').sort(), 'every kind is in one group');
    eq(grouped.filter((k) => !sheet.kinds.includes(k)), [], 'and has its picture (make/portraits.js)');
    key('n');
    await until(() => all('#left', 'picture').some((e) => /kinds\.jpg/.test(e.style.backgroundImage)), 'the pictures');
    eq([all('#left', 'tab').length, all('#left', 'tile').length], [Object.keys(GROUPS).length, 12]);
    if (pictures) { perf.settle({ maxFrames: 60 }); console.log(shot('catalogue')); }
    const tap = async (name, label) => { all('#left', name).find((x) => x.textContent === label).click(); await go(4); };
    await tap('tab', 'On wheels');
    if (pictures) { perf.settle({ maxFrames: 60 }); console.log(shot('catalogue2')); }
    await tap('tile', 'Jeep');
    check(hand.placing, 'a place is wanted for it');
    touch([45, ground(45, 12), 12]);
    await until(() => Object.values(host.things).some((t) => t.kind === 'jeep' && Math.hypot(t.x - 45, t.z - 12) < 1), 'a jeep where it was touched');
    await until(() => hand.hand.size === 1 && host.things[[...hand.hand][0]].kind === 'jeep', 'it to be in hand, to be changed');
    key('n');
    await until(() => !all('#left', 'tile').length, 'it to be shut');
});

host.close();
done('valley: by hand');
