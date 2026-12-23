// Being and driving things in the valley as it is drawn (self.js), and the
// panels on the screen (panels.js), in a world of the test's own.
// Run: bro-headless --grant net,files demos/valley demos/valley/tests/test_self.js -- world [shots]
import { check, eq, near, shot, test, done } from "/lib/kit/test.js";
import { KINDS, moduleOf } from "/app/make/kinds.js";
import { openPlace } from "/app/place.js";
import { given } from "/app/world/roles.js";
import { made, soon } from "/app/tests/worlds.js";

const pictures = scriptArgs.includes('shots'), { store, clock } = made(), p = await openPlace({ store, now: () => clock.ms }), { host, land, cam, hands } = p, { self } = hands;
const look = (name) => { if (pictures) { perf.settle({ maxFrames: 120 }); console.log(shot(name)); } };
const key = (k, down) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: k })), press = (k) => { key(k, true); key(k, false); };
/** Hold `held` for `s` seconds, by the page's frames and the world's clock alike, or till each() is true. */
const hold = async (held, s, each = () => {}) => {
    for (const k of held) key(k, true);
    for (let t = 0; t < s; t += 0.05) { clock.ms += 50; runFrames(1, { stepMs: 50 }); if (each() === true) break; if (Math.round(t / 0.05) % 4 === 0) await soon(); }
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

await test('one leaps, and what one drinks changes one for a while', async () => {
    const low = () => cam.eye[1] - Math.max(0, land.landAt(cam.eye[0], cam.eye[2]));
    /** How high one gets, over s seconds, with `held` down. */
    const highest = async (held, s) => { let most = 0; await hold(held, s, () => { most = Math.max(most, low()); }); return most; };
    self.become({ as: null, on: null, how: null, at: [X + 4, Z + 24] });
    cam.yaw = 0; cam.pitch = 0;
    await hold([], 1);
    const up = await highest([' '], 0.2) && await highest([], 1.4);
    check(up > 2.2 && up < 3.2 && Math.abs(low() - 1.6) < 0.1, `a leap: ${up.toFixed(2)}, then ${low().toFixed(2)}`);
    /** One of `kind` is put before one, taken up and drunk of. */
    const drink = async (kind) => {
        const [x, , z] = cam.eye, id = kind.replace(/\W/g, '-');
        await put(id, kind, x, z - 0.8);
        await p.shown();
        await hold([], 0.5);
        press('e');
        eq(self.carries, id);
        await hold([], 0.3);
        check(/F to drink/.test(hands.craft.hint), hands.craft.hint);
        press('f');
        await hold([], 2.5);
        press('e');
        check(!self.carries, 'it is put down');
        await host.change({ thing: id, put: null });
    };
    await drink('potion of giants');
    look('giant');
    check(Math.abs(low() - 9.6) < 0.8, `a giant's eyes are ${low().toFixed(1)} m up`);
    await drink('potion of mice');
    look('mouse');
    check(low() < 0.25, `and a mouse's ${low().toFixed(2)}: one size takes the place of another`);
    eq(Object.keys(self.drunk), ['tiny']);
    await hold([], 61);
    check(Math.abs(low() - 1.6) < 0.1 && !Object.keys(self.drunk).length, `it wears off: ${low().toFixed(2)} ${JSON.stringify(self.drunk)}`);
    await drink('potion of flight');
    await hold([' '], 3);
    check(low() > 10, `one flies: ${low().toFixed(1)}`);
    await hold([], 2);
    check(low() > 10, 'and stays up there');
    await hold([], 58);
    check(Math.abs(low() - 1.6) < 0.1, `till it is over, and one is down: ${low().toFixed(2)}`);
});

await test('a portal takes one to the next, on foot or driving, and one alone nowhere; a sword is taken up by its hilt, and cuts down', async () => {
    const near =(at, x, z, most) => Math.hypot(at[0] - x, at[1] - z) < most, walkTo = (x, z) => { self.become({ as: null, on: null, how: null, at: [x, z + 3] }); cam.yaw = 0; cam.pitch = 0; };
    await put('gate', 'portal', X + 4, Z + 24);
    await p.shown();
    walkTo(X + 4, Z + 24);
    await hold(['w'], 4, () => self.at[1] < Z + 22);
    check(near(self.at, X + 4, Z + 22, 1), `one goes on through: ${self.at}`);
    check(/leads nowhere/.test(document.getElementById('says').textContent), document.getElementById('says').textContent);
    await put('other', 'portal', X + 4, Z + 60, {}, Math.PI / 2);
    await p.shown();
    walkTo(X + 4, Z + 24);
    await hold(['w'], 4, () => self.at[1] > Z + 50);
    check(near(self.at, X + 5.5, Z + 60, 1.2), `one comes out before the other: ${self.at}`);
    check(Math.abs(Math.sin(cam.yaw) - 1) < 0.05, `and looks away from it: ${cam.yaw}`);
    const x = self.at[0];
    await hold(['w'], 1.5);
    check(self.at[0] > x + 1, 'and goes on from it, not back in');
    look('portal');
    self.become({ on: 'horse', at: [X + 4, Z + 28] });
    cam.yaw = 0;
    await hold(['w'], 8, () => self.at[1] > Z + 50);
    check(self.self.on === 'horse' && near(self.at, X + 6.5, Z + 60, 2.5), `on a horse as well: ${self.at}`);
    // (One gets off before the world has heard where to: it is left there all the same.)
    self.become({ at: [X + 12, Z + 70] });
    self.become({ on: null });
    await hold([], 0.5);
    const { horse } = host.world.things;
    check(near([horse.x, horse.z], X + 12, Z + 70, 1.5), `where one got off it: ${horse.x}, ${horse.z}`);
    // (By what it is told to take one to: a place.)
    await host.change({ thing: 'gate', put: { ...host.things.gate, does: { takes: { to: [X - 10, Z + 40] } } } });
    walkTo(X + 4, Z + 24);
    await hold(['w'], 4, () => self.at[0] < X - 5);
    check(near(self.at, X - 10, Z + 40, 1), `where it says: ${self.at}`);
    for (const id of ['gate', 'other']) await host.change({ thing: id, put: null });
    await put('blade', 'sword', X + 4, Z + 24);
    await p.shown();
    self.become({ as: null, on: null, how: null, at: [X + 4, Z + 25.2] });
    cam.yaw = 0;
    await hold([], 10, () => self.near?.id === 'blade');
    press('e');
    eq(self.carries, 'blade');
    await hold([], 0.5);
    const tip = () => self.caster.from, rests = tip();
    check(rests[1] > cam.eye[1] - 0.3 && rests[2] < cam.eye[2] - 0.5, `its point is up and before one: ${rests} from ${cam.eye}`);
    look('sword');
    self.thrust();
    await hold([], 0.1);
    check(tip()[1] < rests[1] - 0.2, `and comes down as one strikes: ${tip()[1]} from ${rests[1]}`);
    press('e');
    await host.change({ thing: 'blade', put: null });
});

await test('one sits down on a horse of the carousel with E, and goes round and up and down with it; and on a bench', async () => {
    const at = () => Math.atan2(cam.eye[0] - (X - 20), cam.eye[2] - (Z + 30)), off = () => Math.hypot(cam.eye[0] - (X - 20), cam.eye[2] - (Z + 30));
    await put('fair', 'carousel', X - 20, Z + 30);
    await p.shown();
    p.look([X - 20 + 5.2, 1.6, Z + 30], [X - 20, 2, Z + 30]);
    await hold([], 0.5);
    check(self.near?.sits && /sit down on the merry-go-round/.test(self.hint), self.hint);
    press('e');
    await hold([], 0.2);
    check(self.self.on === 'fair' && /^horse \d+$/.test(self.self.seat), JSON.stringify(self.self));
    const from = at(), yaw = cam.yaw, highs = [], began = performance.now();
    await hold([], 3, () => highs.push(cam.eye[1]));
    // (5 rounds a minute, by the page's clock.)
    const turned = 2 * Math.PI * 5 / 60 * (performance.now() - began) / 1000;
    near(Math.abs(Math.atan2(Math.sin(at() - from), Math.cos(at() - from))), turned, 0.1, 'as far round as it has turned');
    near(Math.abs(Math.atan2(Math.sin(cam.yaw - yaw), Math.cos(cam.yaw - yaw))), turned, 0.1, 'and one looks the way it goes');
    check(Math.max(...highs) - Math.min(...highs) > 0.2 && off() > 1.5 && off() < 3.7, `${Math.max(...highs) - Math.min(...highs)} ${off()}`);
    look('carousel');
    press('e');
    await hold([], 0.5);
    check(!self.other && off() > 4, `one is down beside it: ${off()}`);
    // The big wheel: one gets into the lowest of its cars, and is taken up by it, looking one way all the while.
    await host.change({ thing: 'fair', put: null });
    await put('wheel', 'ferris wheel', X - 20, Z + 30);
    await p.shown();
    p.look([X - 20, 1.6, Z + 30 + 2.6], [X - 20, 2, Z + 30]);
    await hold([], 0.5);
    press('e');
    await hold([], 0.3);
    const { parts, spots } = host.recipes.wheel, lowest = Math.min(...Object.values(spots).map((s) => s.at[1])), got = spots[self.self.seat];
    check(self.self.on === 'wheel' && /^car \d+$/.test(self.self.seat) && got.at[1] < lowest + 6, JSON.stringify(self.self));
    const hub = parts.round.at[1] + host.world.things.wheel.y, high = cam.eye[1], way = cam.yaw, since = performance.now();
    check(high < hub, 'it is below the middle that one gets in');
    while (performance.now() - since < 4000) await hold([], 0.5);
    check(cam.eye[1] > high + 0.4 && Math.abs(cam.yaw - way) < 0.01, `taken up from ${high} to ${cam.eye[1]}, turned from ${way} to ${cam.yaw}`);
    press('e');
    await hold([], 1);
    check(!self.other, 'and out of it');
    await host.change({ thing: 'wheel', put: null });
    await put('table', 'table', X - 20, Z + 30);
    await p.shown();
    p.look([X - 20 + 1.6, 1.6, Z + 30 + 1], [X - 20, 1, Z + 30]);
    await hold([], 0.5);
    press('e');
    await hold([], 1);
    check(self.self.on === 'table' && cam.eye[1] - host.world.things.table.y < 1.5, `one sits at it: ${JSON.stringify(self.self)} ${cam.eye[1] - host.world.things.table.y}`);
    press('e');
    await host.change({ thing: 'table', put: null });
});

await test('a swing takes whoever sits on it to and fro, higher with W, and only stirs without them', async () => {
    const swung = async (s, keys) => { const z = []; const since = performance.now(); while (performance.now() - since < 1000 * s) await hold(keys, 0.2, () => z.push(cam.eye[2])); return Math.max(...z) - Math.min(...z); };
    await put('swing', 'swing', X - 20, Z + 30);
    await p.shown();
    p.look([X - 20, 1.6, Z + 30 + 1.6], [X - 20, 1, Z + 30]);
    await hold([], 0.5);
    const sway = () => p.things.shown.get('swing').body.parts.get('swing').sway.far;
    check(sway() < 0.1, `it only stirs: ${sway()}`);
    near(p.things.shown.get('swing').body.parts.get('swing').sway.rate, 21, 1.5, 'as often a minute as two metres of rope do');
    press('e');
    await hold([], 0.2);
    eq([self.self.on, self.self.seat], ['swing', 'seat 1']);
    check(/W to swing higher/.test(self.hint), self.hint);
    await swung(4, []);
    const far = await swung(3, []), yaw = cam.yaw;
    check(far > 0.8 && far < 2.6, `to and fro ${far} m`);
    await swung(5, ['w']);
    const more = await swung(3, []);
    check(more > 1.25 * far, `${more} m, from ${far}`);
    check(Math.abs(cam.yaw - yaw) < 1e-6, 'one looks one way all the while');
    press('e');
    await hold([], 0.5);
    check(!self.other && Math.abs(cam.feet - Math.max(0, p.land.landAt(cam.eye[0], cam.eye[2]))) < 0.1, 'and one is down beside it');
    await host.change({ thing: 'swing', put: null });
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
