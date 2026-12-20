// What one does on foot with one's hands, in the valley as it is drawn: climbs
// ladders, touches things with E; and a tank, that is driven and aimed at once.
// Run: bro-headless --grant net,files demos/valley demos/valley/tests/test_touch.js -- world [shots]
import { check, eq, near, shot, test, done } from "/lib/kit/test.js";
import { KINDS, moduleOf } from "/app/make/kinds.js";
import { openPlace } from "/app/place.js";
import { placeOn } from "/app/world/wheels.js";
import { made, soon } from "/app/tests/worlds.js";

const pictures = scriptArgs.includes('shots'), { store, clock } = made(), p = await openPlace({ store, now: () => clock.ms }), { host, land, cam, hands } = p, { self } = hands;
const look = (name) => { if (pictures) { perf.settle({ maxFrames: 60 }); console.log(shot(name)); } };
const key = (k, down) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: k })), press = (k) => { key(k, true); key(k, false); };
/** Hold `held` for `s` seconds at the most, till until() is true; returns whether it came to be. */
const hold = async (held, s, until = () => false) => {
    let is = false;
    for (const k of held) key(k, true);
    for (let t = 0; t < s && !(is = until()); t += 0.05) { clock.ms += 50; runFrames(1, { stepMs: 50 }); if (Math.round(t / 0.05) % 4 === 0) await soon(); }
    for (const k of held) key(k, false);
    return is || until();
};
const put = (id, kind, x, z, text) => host.change({ thing: id, put: { name: KINDS[kind]?.name ?? id, text: text ?? moduleOf(kind), x, z, yaw: 0, does: text ? {} : KINDS[kind].does } });
const thing = (id) => host.world.things[id], ground = (x, z) => Math.max(0, land.landAt(x, z)), X = 34, Z = -20;
/** Stand at x, z, looking north. */
const stand = (x, z) => { self.become({ as: null, on: null, how: null, at: [x, z] }); cam.yaw = 0; cam.pitch = 0; };

await test('one goes up a ladder with W, walks about up there, and comes down it over the edge', async () => {
    await put('house', 'treehouse', X, Z);
    await p.shown();
    const { y } = thing('house'), [l] = host.recipes.house.ladders, low = () => cam.feet - ground(cam.eye[0], cam.eye[2]);
    stand(X + l.from[0], Z + l.from[2] + 1.4);
    check(await hold(['w'], 3, () => low() > 0.6), `one does not climb: ${cam.eye}`);
    const part = cam.feet;
    await hold([], 1);
    near(cam.feet, part, 0.05, 'and holds on');
    check(/Space to let go/.test(self.hint), self.hint);
    check(await hold(['w'], 8, () => Math.abs(cam.feet - y - l.to[1]) < 0.1 && cam.eye[2] < Z + l.to[2] - 0.5), `nor gets up: ${cam.eye}, feet ${cam.feet - y}`);
    look('up');
    await hold([], 0.6);
    near(cam.feet - y, l.to[1], 0.1, 'one stands on the deck');
    cam.yaw = Math.PI;
    check(await hold(['w'], 10, () => low() < 0.1), `nor comes down: ${cam.eye}, ${low()} over the ground`);
    stand(X + l.from[0], Z + l.from[2] + 1.4);
    await hold(['w'], 3, () => low() > 1);
    await hold([' '], 0.2);
    check(await hold([], 3, () => low() < 0.1), 'Space does not let go');
    await host.change({ thing: 'house', put: null });
});

await test('a trampoline throws one up, higher each time one leaps, and less and less when one does not', async () => {
    await put('tramp', 'trampoline', X, Z);
    await p.shown();
    stand(X, Z + 3.8);
    check(await hold(['w'], 6, () => cam.eye[2] < Z + 0.4), `one does not get on to it: ${cam.eye}`);
    const mat = cam.feet, tops = [], heard = new Set();
    let was = mat, up = false;
    const watch = () => { if (up && cam.feet < was) tops.push(was - mat); up = cam.feet > was; was = cam.feet; for (const c of host.world.casts) heard.add(`${c.by} ${c.what}`); return false; };
    check(mat > land.landAt(X, Z) + 0.5, 'one stands on its mat');
    await hold([' '], 8, watch);
    check(tops.length > 3 && tops[2] > tops[0] + 1.5 && Math.max(...tops) < 4.3, `${tops}`);
    check(heard.has('tramp drum'), 'it is not heard');
    tops.length = 0;
    check(await hold([], 20, () => { watch(); return tops.length > 3 && Math.abs(cam.feet - mat) < 0.01 && !up; }) && tops.at(-1) < 0.3 * tops[0], `one comes to rest: ${tops}`);
    await host.change({ thing: 'tramp', put: null });
});

await test('E touches what heeds it: music stops and starts, a rocket flies off and comes back, and code hears of it', async () => {
    await put('box', 'jukebox', X, Z);
    await put('rocket', 'rocket', X + 14, Z);
    await put('door', 'door', X - 8, Z, "export function look(kit) { kit.box([1, 2, 0.2], { at: [0, 1 + kit.ground(0, 0), 0] }); }\nexport function step(me) { if (me.pressed === 'touch') me.times = (me.times ?? 0) + 1; }");
    await put('wall', 'wall', X - 14, Z, 'export function look(kit) { kit.box([1, 2, 0.2], { at: [0, 1 + kit.ground(0, 0), 0] }); }');
    await p.shown();
    stand(X, Z + 14);
    await hold([], 0.6);
    check(!thing('box').plays, 'it plays to nobody');
    stand(X, Z + 1.2);
    check(await hold([], 2, () => thing('box').plays?.tune === 'band'), 'it does not play to who is near');
    check(/E to start or stop/.test(self.hint), self.hint);
    press('e');
    check(!self.other && await hold([], 2, () => !thing('box').plays), 'it does not stop');
    press('e');
    check(await hold([], 2, () => Boolean(thing('box').plays)), 'nor go on again');
    await host.change({ thing: 'box', put: null });
    await put('box', 'music box', X, Z);
    await p.shown();
    await hold([], 0.6);
    check(!thing('box').plays && !thing('box').turns, 'a music box does not wait for a touch');
    press('e');
    check(await hold([], 2, () => thing('box').plays?.tune === 'musicbox' && thing('box').turns?.part === 'dancer'), 'its dancer does not dance');
    stand(X - 8, Z + 1);
    await hold([], 0.3);
    press('e');
    check(await hold([], 2, () => thing('door').times === 1), 'its code does not hear of it');
    stand(X - 14, Z + 1);
    await hold([], 0.3);
    eq(self.near, null, 'what heeds no touch is not touched');
    const it = thing('rocket'), [bx, , bz] = placeOn(it, host.recipes.rocket.spots.button.at), up = () => thing('rocket').parts?.rocket?.y ?? 0;
    stand(bx, bz + 0.3);
    await hold([], 0.3);
    eq(self.hint.match(/E to launch the rocket/)?.length, 1, self.hint);
    press('e');
    check(await hold([], 6, () => up() > 3 && thing('rocket').fire === 1), `it does not go up: ${up()}`);
    look('rocket');
    check(await hold([], 12, () => up() > 300), 'nor out of sight');
    press('e');
    check(await hold([], 40, () => up() === 0 && thing('rocket').fire === 0), `nor come back down: ${up()}`);
    for (const id of ['box', 'rocket', 'door', 'wall']) await host.change({ thing: id, put: null });
});

await test('a tank is driven one way while its gun is laid another, by looking, and fires where the ring lies', async () => {
    const x = 80, z = -60, met = () => host.world.casts.find((c) => c.spell === 'shot' && c.met), work = () => self.driven.tank?.work ?? {};
    await put('tank', 'tank', x, z);
    await p.shown();
    self.become({ on: 'tank' });
    await hold([], 0.4);
    check(/Look where the gun is to point, F to fire/.test(self.hint), self.hint);
    const front = cam.yaw;
    cam.yaw = front + 1;
    cam.pitch = 0.02;
    check(await hold(['w'], 8, () => Math.abs(Math.abs(work().turn ?? 0) - 1) < 0.1), `its turret does not come round: ${JSON.stringify(work())}`);
    near(cam.yaw - front, 1, 0.05, 'what one looks at is left to one');
    check(self.driven.tank.z - z > 2 && Math.abs(self.driven.tank.x - x) < 1, `and it goes ahead: ${self.driven.tank.x - x}, ${self.driven.tank.z - z}`);
    await hold(['s'], 4, () => Math.abs(self.driven.tank.going) < 0.05);
    await hold([], 2);
    const ring = self.engine?.aim?.at;
    check(/gun \d+ m off/.test(document.getElementById('gear').textContent), document.getElementById('gear').textContent);
    look('tank');
    press('f');
    await hold([], 0.1);
    check(work().kick > 0.2, `it does not kick: ${JSON.stringify(work())}`);
    check(await hold([], 15, met), 'and nothing comes down');
    check(Math.hypot(met().at[0] - ring[0], met().at[2] - ring[2]) < 2, `elsewhere than its ring: ${met().at} and ${ring}`);
    self.become({ on: null });
    await host.change({ thing: 'tank', put: null });
});

await test('a well glitters at a touch, a snowman waves to who is near, and one sits down by a campfire', async () => {
    await put('well', 'well', X, Z);
    await put('snowman', 'snowman', X + 12, Z);
    await put('camp', 'campfire', X - 14, Z);
    await p.shown();
    stand(X, Z + 1.4);
    await hold([], 0.6);
    check(/E to touch/.test(self.hint), self.hint);
    press('e');
    check(await hold([], 2, () => host.world.casts.some((c) => c.spell === 'charm')), 'nothing glitters');
    check(!thing('snowman').sways, 'he waves to nobody');
    stand(X + 12, Z + 3);
    check(await hold([], 2, () => thing('snowman').sways?.part === 'arm'), 'he does not wave');
    stand(X - 14, Z + 2.6);
    await hold([], 0.6);
    check(/E to sit down/.test(self.hint), self.hint);
    press('e');
    check(await hold([], 2, () => self.self.on === 'camp' && /^seat \d/.test(self.self.seat)), JSON.stringify(self.self));
    press('e');
    for (const id of ['well', 'snowman', 'camp']) await host.change({ thing: id, put: null });
});

for (const [kind, deep, fast] of [['slide', 2, 2], ['helter-skelter', 6, 3], ['zip wire', 1.5, 3]]) await test(`one climbs the ${kind} and slides down it`, async () => {
    await put('it', kind, X, Z + 40);
    await p.shown();
    const { x, z } = thing('it'), r = host.recipes.it, [l] = r.ladders, { line } = r.slides[0], foot = line.at(-1);
    stand(x + l.from[0], z + l.from[2] - 0.7);
    Object.assign(cam, { yaw: Math.PI, pitch: 0.2 });
    const high = thing('it').y + l.to[1];
    // (Who keeps W down goes straight on from the ladder of a small one on to its slide.)
    check(await hold(['w'], 25, () => cam.feet > high - 0.05 && (self.slides || !/let go/.test(self.hint))), `not up: ${cam.feet} of ${high}`);
    if (!self.slides) await hold([], 0.3);
    // (On toward its top, as one would look and go there.)
    let most = 0;
    const toward = () => { cam.yaw = Math.PI - Math.atan2(x + line[0][0] - cam.eye[0], z + line[0][2] - cam.eye[2]); return Boolean(self.slides); };
    check(await hold(['w'], 6, toward), `one does not come on to it, at ${cam.eye.map((v, i) => v - [x, thing('it').y, z][i])}`);
    const began = cam.feet;
    check(/let go/.test(self.hint), self.hint);
    check(await hold([], 30, () => { most = Math.max(most, self.slides?.fast ?? 0); return !self.slides; }), 'it has no end');
    check(Math.hypot(cam.eye[0] - x - foot[0], cam.eye[2] - z - foot[2]) < 1, 'and off it at its foot');
    check(began - cam.feet > deep && most > fast, `down ${began - cam.feet} m, ${most} m/s at the most`);
    await hold([], 0.8);
    const stood = cam.feet;
    await hold([], 0.3);
    check(Math.abs(cam.feet - stood) < 0.01 && stood < thing('it').y + foot[1] + 0.1, `one stands at its foot: ${stood}, then ${cam.feet}, and that is at ${thing('it').y + foot[1]}`);
    await host.change({ thing: 'it', put: null });
});

await test('a hovercraft goes over the stream as over the land', async () => {
    const z = 2, mid = land.middle(z), me = () => self.driven.hover;
    await host.change({ thing: 'hover', put: { name: 'hover', text: moduleOf('hovercraft'), x: mid + 13, z, yaw: -Math.PI / 2, does: KINDS.hovercraft.does } });
    await p.shown();
    self.become({ on: 'hover' });
    await hold([], 0.3);
    check(!/take off/.test(self.hint), self.hint);
    let low = 9, wet = 0;
    check(await hold(['w'], 20, () => { const it = me(); if (land.landAt(it.x, it.z) < -0.1) { wet++; low = Math.min(low, it.y); } return it.x < mid - 9; }), `it does not get across: ${me().x - mid}`);
    check(wet > 3 && low > -0.15, `nor over the water, ${low} at its lowest`);
    self.become({ on: null });
    await host.change({ thing: 'hover', put: null });
});

host.close();
done('valley: climbing, touching and a tank');
