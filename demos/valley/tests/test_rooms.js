// The valley and the chamber on a page of its own: gone between, a thing taken
// from the one into the satchel and put from that in the other, and only the
// one that is seen drawn.
// Run: bro-headless demos/valley demos/valley/tests/test_rooms.js -- world
import { check, eq, near, shot, test, done } from "/lib/kit/test.js";
import { openPlace } from "/app/place.js";
import { createRooms } from "/app/rooms.js";
import { besides } from "/app/world/pair.js";
import { made } from "/app/tests/worlds.js";

const a = made(), b = made(), s = made(), soon = (ms) => new Promise((r) => setTimeout(r, ms));
const valley = await openPlace({ store: a.store, now: () => a.clock.ms }), rooms = createRooms(valley, besides(valley, { now: () => b.clock.ms, stores: { chamber: b.store, satchel: s.store } }));
const until = async (pred, what) => { for (let i = 0; i < 2500; i++) { if (pred()) return; runFrames(1, { stepMs: 16 }); await soon(2); } throw new Error(`waited in vain for ${what}`); };
const press = (key) => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
const button = (label) => [...document.querySelectorAll('#left .button, #right .button')].find((e) => e.textContent.trim() === label);
const tap = async (label) => { await until(() => button(label), `a button "${label}"`); button(label).click(); };

await test('B goes to the chamber, and only that is drawn', async () => {
    const leads = () => document.getElementById('room').textContent;
    eq([rooms.here === valley, valley.scene.attached, leads()], [true, true, 'To the chamber  B']);
    valley.park(true);
    eq(valley.scene.attached, false, 'valley.park(true) detaches its scene');
    valley.park(false);
    eq(valley.scene.attached, true, 'valley.park(false) reattaches its scene');
    press('b');
    await until(() => rooms.here !== valley, 'the chamber');
    eq(leads(), 'To the valley  B');
    eq([valley.resting, valley.scene.attached, rooms.here.resting, rooms.here.scene.attached], [true, false, false, true]);
    await until(() => button('By night'), 'its own panel');
});

await test('a thing made there goes into the satchel, and from that to the valley', async () => {
    const chamber = rooms.here, { ids: [id] } = await chamber.host.act({ do: 'put', kind: 'lantern', x: 0, z: 0 });
    await chamber.shown();
    chamber.hands.hand.take(id);
    await tap('Into the satchel');
    await until(() => chamber.host.satchel.length === 1, 'it to be in the satchel');
    press('i');
    await tap('Lantern');
    // (It is put in the valley: one is there with it.)
    await until(() => rooms.here === valley, 'the valley');
    eq([valley.scene.attached, chamber.scene.attached, Object.keys(valley.host.things).length], [true, false, 0]);
    await valley.host.act({ do: 'place', item: id, x: 24, z: 12 });
    near(valley.host.things[id].x, 24, 1e-6);
    check(chamber.host.things[id], 'and stays in the chamber');
});

await test('a thing of the valley is brought to the chamber, and one goes with it', async () => {
    await valley.host.act({ do: 'put', kind: 'cart', x: 28, z: 14 });
    await valley.shown();
    valley.hands.hand.take('cart');
    await tap('To the chamber');
    await until(() => rooms.here !== valley && rooms.here.host.things.cart, 'it to be there');
    check(valley.host.things.cart, 'it stands in the valley as before');
    const chamber = rooms.here;
    await chamber.host.act({ do: 'put', id: 'cart', options: { wheels: 4 } });
    await chamber.shown();
    await until(() => /^Cart/.test(document.getElementById('right').textContent.trim()) && button('Change the one in the valley'), 'it to be in hand, and its card there');
    if (scriptArgs.includes('shots')) console.log(shot('rooms-renew'));
    await tap('Change the one in the valley');
    await until(() => valley.host.things.cart.options?.wheels === 4, 'that in the valley to be as it is made here');
    eq([valley.host.things.cart.x, valley.host.past.at(-1)], [28, 'the cart was changed']);
    await until(() => /changed where it stands/.test(document.getElementById('told').textContent), 'it to be said');
    await until(() => !button('Change the one in the valley'), 'it to be no more to be done');
    press('b');
    await until(() => rooms.here === valley, 'the valley');
});
done('valley: its two rooms');
