// Casting spells in the valley as it is drawn (craft.js, spells.js), and
// carrying what casts them (self.js), in a world of the test's own.
// Run: bro-headless --grant net,files demos/valley demos/valley/tests/test_cast.js -- world [shots]
import { check, eq, shot, test, done } from "/lib/kit/test.js";
import { openPlace } from "/app/place.js";
import { made, soon } from "/app/tests/worlds.js";

const pictures = scriptArgs.includes('shots'), { store, clock } = made(), p = await openPlace({ store, now: () => clock.ms }), { host, cam, hands, spells } = p, { self, craft } = hands;
const look = (name) => { if (pictures) console.log(shot(name)); };
const key = (k, down) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: k })), press = (k) => { key(k, true); key(k, false); };
const wait = async (s, each = () => {}) => { for (let t = 0; t < s; t += 0.05) { clock.ms += 50; runFrames(1, { stepMs: 50 }); each(); if (Math.round(t / 0.05) % 2 === 0) await soon(); } };
/** Waits, up to `s` seconds of the world's time, until `so`. */
const until = async (so, s = 8) => { for (let t = 0; t < s && !so(); t += 0.1) await wait(0.1); return so(); };
const X = 30, Z = 10, put = (id, text, x, z, does = {}) => host.change({ thing: id, put: { name: `the ${id}`, text, x, z, yaw: 0, does } });
const cast = () => host.world.casts ?? [];

await put('crate', 'export function look(kit) { kit.box([1, 1, 1], { at: [0, 0.5, 0], of: "oak" }); }', X, Z);
await put('staff', 'export function look(kit) { kit.beam([0, 0, 0], [0, 1.6, 0], { wide: 0.04, thick: 0.04, round: true, of: "oak" }); kit.spot("tip", [0, 1.65, 0]); }', X + 1, Z + 6, { carried: {}, casts: { spell: 'frost', color: [0.4, 1, 0.6] } });
await p.shown();
/** How high the middle of the crate is. */
const MID = host.world.things.crate.y + 0.5;
/** Stand before the crate and point at it. */
const face = () => { p.look([X, 1.6, Z + 7], [X, MID, Z], 50); p.push(); };
/** Till all that was cast is over, by larger steps. */
const over = async () => { for (let i = 0; i < 400 && spells.going.length; i++) { clock.ms += 400; runFrames(1, { stepMs: 400 }); if (i % 2) await soon(); } return !spells.going.length; };
face();
await wait(0.5);

await test('F with no spell ready opens the book, and one chosen there is cast where one points', async () => {
    press('f');
    check(craft.open, 'the book is open');
    hands.panels.update();
    craft.choose('lift');
    craft.toggle(false);
    press('f');
    check(await until(() => cast().some((c) => c.spell === 'lift' && c.met)), `it is cast: ${JSON.stringify(cast())}`);
    eq(cast().at(-1).met, ['crate']);
    const stood = host.world.things.crate.y, body = () => p.things.shown.get('crate').body.at[1];
    await wait(2);
    look('lifted');
    check(body() > stood + 0.5, `it is drawn ${(body() - stood).toFixed(2)} m up`);
    eq(host.world.things.crate.y, stood);
    check(await over(), 'it is over');
    await wait(0.5);
    check(Math.abs(body() - stood) < 0.05, `it is back: ${(body() - stood).toFixed(2)}`);
});

await test('what one casts flies at once, and is drawn once when the world has it too', async () => {
    face();
    craft.choose('bolt');
    press('f');
    eq(spells.going.length, 1);
    let most = 0;
    await wait(1, () => { most = Math.max(most, spells.going.length); });
    eq(most, 1);
    check(cast().some((c) => c.spell === 'bolt' && c.met?.includes('crate')), `the world has it: ${JSON.stringify(cast())}`);
    await over();
});

await test('a staff is taken up with E, casts its own spell the stronger for being held, and is put down', async () => {
    p.look([X + 1, 1.6, Z + 7.2], [X, MID, Z], 50);
    await wait(0.3);
    eq(self.near?.id, 'staff');
    press('e');
    eq(self.carries, 'staff');
    await wait(0.3);
    const it = self.driven.staff;
    check(it && Math.hypot(it.x - cam.eye[0], it.z - cam.eye[2]) < 1.2, 'it is in hand');
    look('staff');
    key('f', true);
    await wait(1.4);
    look('gathers');
    key('f', false);
    check(await until(() => cast().some((c) => c.spell === 'frost')), 'it casts what it has');
    const c = cast().find((o) => o.spell === 'frost');
    check(c.by === 'staff' && c.power > 1.8, `by the staff, strongly: ${JSON.stringify(c)}`);
    eq(c.color, [0.4, 1, 0.6]);
    press('e');
    eq(self.carries, null);
    await wait(1.5);
    const s = host.world.things.staff;
    check(!self.driven.staff && Math.abs(s.y - Math.max(0, p.land.landAt(s.x, s.z))) < 0.1 && Math.hypot(s.x - cam.eye[0], s.z - cam.eye[2]) < 1.5, `it lies where it was put: ${JSON.stringify(s)}`);
});

await test('every spell is cast and drawn, and leaves nothing behind it', async () => {
    const { SPELLS } = await import('/app/world/spells.js');
    for (const spell of Object.keys(SPELLS)) {
        p.look([X, 1.6, Z + 9], spell === 'stars' ? [X, MID + 20, Z - 10] : [X, MID, Z], 50);
        p.push();
        craft.choose(spell);
        press('f');
        await wait(0.8);
        check(spells.going.some((c) => c.spell === spell), `${spell} is seen`);
    }
    check(await over(), `they are over: ${spells.going.map((c) => c.spell)}`);
    eq(spells.hums, []);
});

host.close();
done('valley: casting');
