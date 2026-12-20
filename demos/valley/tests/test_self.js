// Being and driving things in the valley as it is drawn (self.js), and the
// panels on the screen (panels.js), in a world of the test's own.
// Run: bro-headless --grant net,files demos/valley demos/valley/tests/test_self.js -- world [shots]
import { check, eq, shot, test, done } from "/lib/kit/test.js";
import { KINDS, moduleOf } from "/app/make/kinds.js";
import { openPlace } from "/app/place.js";
import { given } from "/app/world/roles.js";
import { made, soon } from "/app/tests/worlds.js";

const pictures = scriptArgs.includes('shots'), { store, clock } = made(), p = await openPlace({ store, now: () => clock.ms }), { host, land, cam, hands } = p, { self } = hands;
const look = (name) => { if (pictures) { perf.settle({ maxFrames: 120 }); console.log(shot(name)); } };
const key = (k, down) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: k })), press = (k) => { key(k, true); key(k, false); };
/** Hold `held` for `s` seconds, by the page's frames and the world's clock alike. */
const hold = async (held, s, each = () => {}) => {
    for (const k of held) key(k, true);
    for (let t = 0; t < s; t += 0.05) { clock.ms += 50; runFrames(1, { stepMs: 50 }); each(); if (Math.round(t / 0.05) % 4 === 0) await soon(); }
    for (const k of held) key(k, false);
};
const put = (id, kind, x, z, does = {}, yaw = 0) => host.change({ thing: id, put: { name: KINDS[kind].name, text: moduleOf(kind), x, z, yaw, does: given(KINDS[kind].does, does) } });
const X = 30, Z = 10, me = (id) => self.driven[id] ?? host.world.things[id], far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

await put('horse', 'horse', X, Z);
await put('cart', 'cart', X, Z - 3, { pulled: { by: 'horse' } });
await put('dragon', 'dragon', X + 14, Z + 6);
await put('map', 'panel', 0, 0);
await put('herd', 'panel', 0, 0, { shows: { what: 'deer', side: 'left' } });
await p.shown();

await test('one gets on the cart with E, and drives the horse that draws it', async () => {
    await hold([], 0.5);
    const cart = host.world.things.cart;
    p.look([cart.x + 2.2, 1.6, cart.z], [cart.x, 1, cart.z]);
    eq(self.near?.id, 'cart');
    press('e');
    eq(self.self.on, 'cart');
    cam.yaw = Math.PI;
    const from = { ...me('horse') };
    await hold(['w'], 6);
    const horse = me('horse'), it = me('cart');
    check(far(from, horse) > 6 && Math.abs(far(horse, it) - 2.8) < 0.8, `the horse went ${far(from, horse).toFixed(1)} m, the cart ${far(horse, it).toFixed(2)} m behind it`);
    check(Math.hypot(cam.eye[0] - it.x, cam.eye[2] - it.z) < 1.5 && cam.eye[1] - it.y > 1.4, `one sits on it: ${cam.eye} ${JSON.stringify(it)}`);
    await hold([], 0.5);
    check(far(host.world.things.horse, me('horse')) < 1, 'the world has it there');
    look('driving');
    press('c');
    await hold([], 1.5);
    check(Math.hypot(cam.eye[0] - it.x, cam.eye[2] - it.z) > 3, 'and from behind it is seen');
    look('driven');
    press('e');
    check(!self.other && Math.abs(cam.eye[1] - 1.6 - Math.max(0, land.landAt(cam.eye[0], cam.eye[2]))) < 0.5, 'off it, one stands on the ground');
});

await test('one is a dragon, flies, and comes down', async () => {
    self.become({ as: 'dragon', on: null });
    await hold(['w'], 2);
    check(!me('dragon').air, 'it walks');
    cam.pitch = 0;
    const low = me('dragon').y;
    await hold([' ', 'w'], 4);
    const { x, y, z, air } = me('dragon');
    check(air && y > low + 8, `it is up: ${y.toFixed(1)}`);
    check(Math.hypot(cam.eye[0] - x, cam.eye[2] - z) < 4 && cam.eye[1] > y, 'one sees out of its eyes');
    look('dragon-eyes');
    press('c');
    await hold(['w'], 2);
    look('dragon');
    await hold(['x'], 14);
    check(!me('dragon').air && Math.abs(me('dragon').y - Math.max(0, land.landAt(me('dragon').x, me('dragon').z))) < 0.6, `it is down: ${JSON.stringify(me('dragon'))}`);
    self.become({ as: null });
});

await test('one flies oneself, and is put elsewhere', async () => {
    self.become({ how: 'fly', at: [X, Z + 20] });
    check(Math.hypot(cam.eye[0] - X, cam.eye[2] - Z - 20) < 0.1, 'there');
    await hold([' '], 2);
    check(cam.eye[1] > land.landAt(X, Z + 20) + 6, `up: ${cam.eye[1]}`);
    self.become({ how: null });
    await hold([], 1.5);
    check(cam.eye[1] < land.landAt(X, Z + 20) + 2.2, 'and down');
});

await test('panels show what they are to', async () => {
    await hold([], 1);
    const [left, right] = ['left', 'right'].map((id) => document.getElementById(id));
    eq([left.querySelectorAll('.row').length, left.querySelector('.title').textContent, right.querySelectorAll('canvas').length], [6, 'deer', 1]);
    await host.change({ thing: 'count', put: { name: 'a counter', x: 0, z: 0, yaw: 0, text: "export function step(me, world, dt) {\n  if (me.pressed) me.n = (me.n ?? 0) + 1;\n  me.panel = { title: 'Count', text: String(me.n ?? 0), compass: true, bars: [['Full', 0.4]], buttons: [['More', null]] };\n}" } });
    await hold([], 1);
    right.querySelector('.button').click();
    await hold([], 1);
    eq(right.querySelector('.text').textContent, '1');
    look('panels');
    await host.change({ thing: 'count', put: null });
    await hold([], 1);
    eq(right.querySelectorAll('.panel').length, 1, 'what is taken away is gone from the screen');
});
host.close();
done('valley: being and driving things');
