// The valley as it is drawn (place.js): that its land is the world's on the
// GPU as on the CPU, that what is drawn follows when the world is changed, and
// that one walks on what is built in it. Run by itself it has a world of its
// own (`world` keeps main.js from opening the one that is saved).
// Run: bro-headless --grant net,files demos/valley demos/valley/tests/test_place.js -- world [shots]
import { check, eq, shot } from "/lib/kit/test.js";
import { openPlace } from "/app/place.js";
import { bed, cellUnder, MEADOW } from "/app/world/land.js";
import { made, soon, DAY } from "/app/tests/worlds.js";

const pictures = scriptArgs.includes('shots');
const until = async (pred, what, s = 20) => { for (const t0 = Date.now(); Date.now() - t0 < 1000 * s;) { if (pred()) return; await soon(15); } throw new Error(`waited in vain for ${what}`); };

const { store, clock } = made(), p = await openPlace({ store, now: () => clock.ms }), { host, land } = p;
const look = (name) => { if (pictures) { perf.settle({ maxFrames: 120 }); runFrames(20, { stepMs: 1000 / 60 }); console.log(shot(name)); } };
const pass = async (s) => { const to = host.world.time + s; host.skip(s); clock.ms += 200; await until(() => host.world.time >= to, `${s} s to go by`); };

/** The most the GPU's land is off the CPU's, in height (m) and in soil, over the stream and its banks and the hills' feet. */
const off = () => {
    const at = [];
    for (let i = 0; i < 4000; i++) { const z = -130 + i * 0.065; at.push(land.middle(z) + (i * 7.31 % 60) - 30, z); }
    const there = p.country.laying.landOf(new Float32Array(at)), most = [0, 0];
    for (let i = 0; i < 4000; i++) {
        const [x, z] = [Math.fround(at[2 * i]), Math.fround(at[2 * i + 1])];
        most[0] = Math.max(most[0], Math.abs(there[4 * i] - land.landAt(x, z)));
        most[1] = Math.max(most[1], Math.abs(there[4 * i + 2] - land.soilAt(x, z)));
    }
    return most;
};
const agree = (when) => { const [y, soil] = off(); check(y < 0.01 && soil < 0.02, `one land on both, ${when}: off by ${y.toFixed(4)} m, soil ${soil.toFixed(4)}`); };
/** How far the bodies are from the deer they are of, at most. */
const astray = () => Math.max(...host.world.herd.each.map((d) => { const b = p.herd.bodies.get(d.name); return Math.hypot(b.x - d.x, b.z - d.z); }));
/** How much of what it can bear has grown at (x, z). */
const grownAt = (x, z) => { const all = new Float32Array(MEADOW.along * (MEADOW.across + 1)); p.country.grown.read(all); return all[MEADOW.along + cellUnder(x, z)]; };

agree('as it lies');
check(astray() < 1, 'each deer has its body');
look('deer');

// The stream is moved: the land, its banks and its old bed at once; and back.
const z = 4, x0 = land.middle(z);
p.look([x0 - 12, 14, z + 26], [x0 + 3, 0, z - 4], 50);
await host.change({ course: [{ z, wide: 22, by: 8 }], says: 'the stream was moved' });
check(Math.abs(land.middle(z) - x0 - 8) < 0.01, 'the land drawn has the stream where it was put');
check(land.landAt(x0 + 8, z) < -0.1 && land.landAt(x0, z) > 0, 'a bed where it runs, and land where it ran');
agree('the stream moved');
await pass(60);
await until(() => grownAt(x0, z) < 0.1, 'where it ran to be bare');
look('moved');
await pass(12 * DAY);
await until(() => grownAt(x0, z) > 0.3, 'grass to come up where it ran');
await until(() => astray() < 4, 'the bodies to go where the deer went');
await host.undo();
check(Math.abs(land.middle(z) - bed(z)) < 1e-9, 'it runs in its bed');
agree('the stream put back');

// It is made broader from end to end, and a mountain raised beside it.
const narrow = land.halfWidth(z);
p.look([x0 - 30, 12, z + 60], [x0 + 30, 12, z - 40], 60);
await host.change({ course: [{ z: 0, wide: 2000, by: 0, broad: 3 }, { x: x0 + 70, z: z - 40, wide: 60, high: 50 }], says: 'a broad stream and a mountain' });
check(Math.abs(land.halfWidth(z) - narrow - 3) < 0.01 && land.landAt(x0 + 4, z) < -0.1, `${2 * land.halfWidth(z)} m of water`);
check(land.landAt(x0 + 70, z - 40) > 35, `the mountain is ${land.landAt(x0 + 70, z - 40)} m up`);
agree('broader, with a mountain');
look('mountain');
await host.undo();
agree('and as it was');

// A footbridge is put there: it is seen, and one walks over it, not through its rail's post.
const DECK = `export function look(kit) {
  kit.box([7, 0.2, 2], { of: 'oak', at: [0, 1, 0] });
  for (const x of [-3.3, 3.3]) kit.box([0.5, 0.45, 2], { of: 'oak', at: [x, 0.675, 0] });
  for (const x of [-3.9, 3.9]) kit.box([0.8, 0.6, 2], { of: 'stone', at: [x, 0.3, 0] });
  kit.box([0.4, 1.5, 0.4], { of: 'stone', at: [2, 1.85, 0] });
}`;
// (While it is made it is seen as far as it has come, and is in nobody's way.)
const plank = { makes: [{ make: 'box', of: 'oak', at: [0, 1, 0], size: [7, 0.2, 2], ease: 0.01 }], lights: [], parts: {} }, { things: { shown }, sketches } = p;
p.look([x0 + 5, 2.4, z + 7], [x0, 0.8, z]);
sketches.gather([x0, 0.1, z]);
runFrames(90, { stepMs: 16 });
look('motes');
for (const id of ['deck', 'raft']) sketches.show({ id, x: x0, y: 0, z: id === 'deck' ? z : z + 6, yaw: 0, recipe: plank });
for (let i = 0; i < 400 && !(shown.get('~deck')?.body && shown.get('~raft')?.body); i++) await new Promise((r) => setTimeout(r, 10));
runFrames(10, { stepMs: 16 });
check(shown.get('~deck')?.body.root.visible && shown.get('~raft')?.body.root.visible && !p.things.solids.length, 'sketches are seen, as many as there are');
await host.change({ thing: 'deck', put: { name: 'the footbridge', text: DECK, x: x0, z, yaw: 0 } });
await p.shown();
check(!shown.has('~deck') && shown.get('deck').body && shown.has('~raft'), 'and it is there in its place, and the other still being made');
sketches.clear();
check(!shown.has('~raft'), 'and what came to nothing is gone');
check(p.things.solids.length === 1, 'it is there to be walked on');
check(!p.country.cover(p.things.solids) && p.country.cover([]) && p.country.cover(p.things.solids), 'and no grass grows through its foot');
const walk = (x, to, s) => { p.look([x, 1.6, z], [to, 1.6, z]); Object.assign(p.cam, { feet: 1.1 }); dispatchEvent(new KeyboardEvent('keydown', { key: 'w' })); for (let t = 0; t < s; t += 0.05) p.hands.walk(0.05, (a, b) => land.landAt(a, b)); dispatchEvent(new KeyboardEvent('keyup', { key: 'w' })); return p.cam; };
const on = walk(x0 - 1.5, x0 + 1, 0.9);
check(Math.abs(on.feet - 1.1) < 0.05 && on.eye[0] > x0 - 0.5, `one stands on its deck: ${on.feet.toFixed(2)} at ${(on.eye[0] - x0).toFixed(2)}`);
const met = walk(x0, x0 + 3, 4);
check(met.eye[0] < x0 + 1.9, `and not through its post: ${(met.eye[0] - x0).toFixed(2)}`);
look('footbridge');

// Snow, and what one says with nobody there.
await host.weather('snow', 7200);
await pass(400);
check(p.day.white > 0.6 && p.weather.snow > 0.9, `it lies white: ${p.day.white.toFixed(2)}, falling ${p.weather.snow.toFixed(2)}`);
look('snow');
p.hands.speak('a castle, please');
eq(document.getElementById('heard').textContent, '“a castle, please”');
check(/nobody/.test(document.getElementById('says').textContent), 'it says that nobody is there');

host.save();
check(JSON.parse(store.text).world.time >= 12 * DAY, 'the world is kept');
host.close();
console.log('valley, as it is drawn: passed');
