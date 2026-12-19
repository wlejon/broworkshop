// The valley as it is drawn (place.js): that its land is the world's on the
// GPU as on the CPU, and that what is drawn follows when the world is changed.
// Given `shots` as well it keeps pictures of each step, to be looked at.
import { check, clickOn, eq, shot, text, waitFor } from "/lib/kit/test.js";
import { openPlace } from "/app/place.js";
import { bed, cellUnder, MEADOW } from "/app/world/land.js";
import { made, DAY } from "/app/tests/worlds.js";

const pictures = bro.app.argv.includes('shots');

/** What `promise` comes to, the page's frames going on till it does. */
const got = (promise, what, s = 30) => {
    let r = null;
    promise.then((value) => { r = { value }; }, (error) => { r = { error }; });
    waitFor(() => r, what, 1000 * s, 16);
    if (r.error) throw r.error;
    return r.value;
};
const until = (pred, what) => waitFor(pred, what, 20000, 16);

const { store, clock } = made();
const p = got(openPlace({ store, now: () => clock.ms }), 'the valley', 90), { host, land } = p;
const look = (name) => { if (pictures) { perf.settle({ maxFrames: 300 }); runFrames(40, { stepMs: 1000 / 60 }); console.log(shot(name)); } };
const pass = (s) => { const to = host.world.time + s; host.skip(s); clock.ms += 200; until(() => host.world.time >= to, `${s} s to go by`); };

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

const z = 4, x0 = land.middle(z);
p.look([x0 - 12, 14, z + 26], [x0 + 3, 0, z - 4], 50);
look('before');

// The stream is moved: the land, its banks and its old bed at once.
got(host.change({ course: [{ z, wide: 22, by: 8 }], says: 'the stream was moved' }), 'the stream to move');
check(Math.abs(land.middle(z) - x0 - 8) < 0.01, 'the land drawn has the stream where it was put');
check(land.landAt(x0 + 8, z) < -0.1 && land.landAt(x0, z) > 0, 'a bed where it runs, and land where it ran');
agree('the stream moved');
pass(60);
until(() => grownAt(x0, z) < 0.1, 'where it ran to be bare');
look('moved');

// Days go by, and the old bed greens over.
pass(12 * DAY);
until(() => grownAt(x0, z) > 0.3, 'grass to come up where it ran');
until(() => astray() < 4, 'the bodies to go where the deer went');
look('twelve_days_on');

// A bad rule, by the page as anybody would: told of, and nothing changed.
clickOn('#rules');
until(() => document.getElementById('editor').classList.contains('shown'), 'the rules to open');
const was = host.rule('deer'), write = (shy) => { document.getElementById('text').value = was.replace('const SHY = 24;', `const SHY = ${shy};`); clickOn('#apply'); };
write('nobody.knows');
until(() => /Line \d+: .*nobody/.test(text('#wrong')), 'the mistake to be told, and its line');
eq(host.rule('deer'), was, 'the rule is as it was');
look('a_bad_rule');
write('60');
until(() => host.changed('deer'), 'a good one to be taken');
clickOn('#shut');

// All of it undone, the last first.
clickOn('#undo');
until(() => !host.changed('deer'), 'the rule to be undone');
until(() => !host.trying, 'it to be done');
clickOn('#undo');
until(() => host.course.length === 0 && !host.trying, 'the stream to be undone');
check(Math.abs(land.middle(z) - bed(z)) < 1e-9, 'it runs in its bed');
agree('the stream put back');
look('undone');

// Taken by the hand, from over it.
p.look([x0, 30, z + 6], [x0, 0, z], 46);
runFrames(3);
clickOn('#move');
const stage = document.getElementById('stage').getBoundingClientRect(), cx = stage.left + stage.width / 2, cy = stage.top + stage.height / 2;
mouseMove(cx, cy);
mouseDown(cx, cy);
for (let i = 1; i <= 8; i++) { mouseMove(cx + 20 * i, cy); runFrames(1); }
look('in_hand');
mouseUp(cx + 160, cy);
until(() => host.course.length === 1 && !host.trying, 'the stream to go where it was drawn');
check(host.course[0].by > 2 && land.middle(host.course[0].z) - bed(host.course[0].z) > 2, 'to the side it was drawn to');
look('drawn_aside');

host.save();
check(JSON.parse(store.text).world.time >= 12 * DAY, 'the world is kept');
host.close();
