// What goes on wheels and what flies on an engine, in the valley as it is drawn:
// it lies on its wheels, goes, steers, brakes, runs into things, and comes down.
// Run: bro-headless --grant net,files demos/valley demos/valley/tests/test_drive.js -- world [shots]
import { check, eq, near, shot, test, done } from "/lib/kit/test.js";
import { KINDS, moduleOf } from "/app/make/kinds.js";
import { openPlace } from "/app/place.js";
import { aboard, asOf } from "/app/world/aboard.js";
import { placeOn, wheelsOf } from "/app/world/wheels.js";
import { made, soon } from "/app/tests/worlds.js";

const pictures = scriptArgs.includes('shots'), { store, clock } = made(), p = await openPlace({ store, now: () => clock.ms }), { host, land, cam, hands } = p, { self } = hands;
const look = (name) => { if (pictures) { perf.settle({ maxFrames: 60 }); console.log(shot(name)); } };
const key = (k, down) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: k })), press = (k) => { key(k, true); key(k, false); };
const hold = async (held, s, each = () => {}) => {
    for (const k of held) key(k, true);
    for (let t = 0; t < s; t += 0.05) { clock.ms += 50; runFrames(1, { stepMs: 50 }); each(); if (Math.round(t / 0.05) % 4 === 0) await soon(); }
    for (const k of held) key(k, false);
};
const put = (id, kind, x, z, yaw = 0) => host.change({ thing: id, put: { name: KINDS[kind].name, text: moduleOf(kind), x, z, yaw, does: KINDS[kind].does } });
const me = (id) => self.driven[id] ?? host.world.things[id], ground = (x, z) => Math.max(0, land.landAt(x, z));
/** How far the foot of each wheel of `id` is from the ground. */
const feet = (id) => wheelsOf(host.recipes[id]).map((w) => { const [x, y, z] = placeOn(me(id), [w.x, w.low, w.z]); return y - ground(x, z); });

await put('car', 'car', 34, -20, 0);
await put('plane', 'plane', 60, 24, 0);
await put('tower', 'tower', 34, 110);
await p.shown();

await test('a car stands on its wheels, on a slope as on the level', async () => {
    for (const id of ['car', 'plane']) check(feet(id).every((v) => Math.abs(v) < 0.12), `${id}: ${feet(id).map((v) => v.toFixed(2))}, ${JSON.stringify(me(id))} on ground at ${ground(me(id).x, me(id).z).toFixed(2)}`);
});

await test('it is driven from behind it: it draws away, steers, and its wheels go round with it', async () => {
    self.become({ on: 'car' });
    const from = { ...me('car') };
    await hold(['w'], 1);
    const slow = me('car').going;
    await hold(['w'], 4);
    const at = { ...me('car') };
    check(slow > 1.5 && at.going > slow + 2, `it gathers way: ${slow.toFixed(1)}, then ${at.going.toFixed(1)} m/s`);
    check(Math.hypot(at.x - from.x, at.z - from.z) > 15 && Math.abs(at.yaw) < 0.1, `straight on: ${JSON.stringify(at)}`);
    near(Math.hypot(cam.eye[0] - at.x, cam.eye[2] - at.z), 6.5, 2.5, 'seen from behind');
    look('drive-car');
    const shown = document.getElementById('dash');
    check(shown.classList.contains('shown') && Math.abs(Number(document.getElementById('speed').textContent) - 3.6 * at.going) < 6 && /gear [2-5]/.test(document.getElementById('gear').textContent), `its dash: ${shown.textContent}`);
    check(self.engine.run.rpm > 1000 && p.things.shown.get('car').body.run === self.engine.run, 'its engine runs');
    await hold(['w', 'd'], 0.8);
    const right = me('car');
    check(right.yaw < -0.15 && right.steer > 0.05, `to its right: ${right.yaw.toFixed(2)}`);
    check(Math.abs(Math.atan2(Math.sin(cam.yaw - Math.PI + right.yaw), Math.cos(cam.yaw - Math.PI + right.yaw))) < 0.2, 'and the view goes round with it');
    check(Math.max(...feet('car').map(Math.abs)) < 0.35, `on the ground as it goes: ${feet('car').map((v) => v.toFixed(2))}, ${JSON.stringify(self.driven.car)}`);
    await hold([], 0.4);
    near(host.world.things.car.x, me('car').x, 4, 'the world has it there');
});

await test('it brakes, and goes back', async () => {
    const v = me('car').going;
    await hold(['s'], 1);
    check(me('car').going < Math.max(0.5, v - 5), `${v.toFixed(1)} to ${me('car').going.toFixed(1)}`);
    await hold(['s'], 2.5);
    check(me('car').going < -0.5 && me('car').going > -5, `back: ${me('car').going.toFixed(1)}`);
    await hold([' '], 2);
    eq(me('car').going, 0);
    const { x, z } = me('car');
    await hold([], 2);
    check(Math.hypot(me('car').x - x, me('car').z - z) < 0.1, 'it stands where it was stopped');
    press('c');
    await hold([], 1);
    const [ex, ey, ez] = cam.eye, at = me('car');
    check(Math.hypot(ex - at.x, ez - at.z) < 1.4 && ey - at.y > 0.8 && ey - at.y < 1.4, 'from its seat one sees out of it');
    check(p.things.shown.get('car').body.parts.get('glass').node.visible === false, 'through its glass');
    look('drive-within');
    press('e');
    await hold([], 1);
    check(!self.other && p.things.shown.get('car').body.parts.get('glass').node.visible, 'and off it, it has its glass');
    check(feet('car').every((v) => Math.abs(v) < 0.2), 'left there, it lies as the ground does');
});

await test('what is in its way stops it', async () => {
    const { x, z, yaw } = host.world.things.tower;
    self.become({ on: 'car', at: [x, z - 16] });
    const it = me('car');
    it.yaw = 0;
    let least = 99;
    self.become({ on: 'car' });
    cam.yaw = Math.PI;
    await hold(['w'], 4, () => { least = Math.min(least, Math.hypot(me('car').x - x, me('car').z - z)); });
    check(least > 2.5, `it came within ${least.toFixed(1)} m of the middle of the tower (${yaw})`);
    press('e');
});

await test('a plane takes a run, flies, and left in the air comes down by itself', async () => {
    self.become({ on: 'plane', at: [34, -100] });
    await hold([' '], 1);
    check(!me('plane').air, 'it does not go straight up');
    let ran = 0;
    cam.pitch = 0;
    for (let i = 0; i < 24 && !me('plane').air; i++) { await hold(['w', ' '], 0.5); ran += 0.5; }
    check(me('plane').air && ran > 1 && ran < 12, `off the ground after ${ran} s`);
    await hold(['w', ' '], 3);
    look('drive-plane');
    const up = me('plane').y - ground(me('plane').x, me('plane').z);
    check(up > 8, `${up.toFixed(1)} m up`);
    await hold([], 2);
    check(me('plane').going > 8, 'it keeps going with no key held');
    press('e');
    await hold([], 40);
    const { plane } = host.world.things;
    check(!plane.air && !plane.going && plane.y - ground(plane.x, plane.z) < 1.2, `it is down: ${JSON.stringify(plane)}`);
    check(feet('plane').every((v) => Math.abs(v) < 0.25), `on its wheels: ${feet('plane').map((v) => v.toFixed(2))}`);
});
await test('a motorbike steers by its fork, leans into its bends, and stands up straight', async () => {
    // (Clear of the car, which is in its way if it has not been driven off.)
    await put('bike', 'motorbike', 34, -100, 0);
    await p.shown();
    self.become({ on: 'bike' });
    cam.yaw = Math.PI;
    await hold(['w'], 4);
    check(me('bike').going > 6 && Math.abs(me('bike').roll) < 0.15, `straight on it is upright: ${JSON.stringify(me('bike'))}`);
    await hold(['w', 'd'], 1);
    const { roll, yaw, parts } = me('bike'), [x] = placeOn({ x: 0, y: 0, z: 0, yaw: 0, roll }, [0, 1, 0]);
    look('drive-bike');
    check(yaw < -0.15 && x < -0.12, `to its right, leaning to it: yaw ${yaw.toFixed(2)}, its top ${x.toFixed(2)} m over`);
    const body = p.things.shown.get('bike').body.parts, fork = body.get('fork'), front = body.get('wheel 2');
    check(fork.now.yaw < -0.02 && Math.abs(front.now.yaw - fork.now.yaw) < 1e-6 && front.now.x < 0, `its wheel goes round with its fork: ${JSON.stringify([fork.now, front.now, parts])}`);
    await hold([' '], 3);
    check(Math.abs(me('bike').roll) < 0.15 && me('bike').going === 0, 'stopped, it stands');
    press('e');
});

await test('a helicopter rises once its rotor is up to it, stands in the air, goes where it is sent, and comes down', async () => {
    await put('copter', 'helicopter', -30, -60, 0);
    await p.shown();
    self.become({ on: 'copter' });
    cam.yaw = Math.PI; cam.pitch = 0;
    await hold([], 1);
    const it = () => me('copter'), from = { ...it() }, over = () => it().y - p.land.landAt(it().x, it().z);
    check(!it().air, 'it goes up by itself');
    await hold([' '], 0.3);
    check(!it().air, 'it wants no time to be up to it');
    await hold([' '], 5);
    check(it().air && over() > 5, `it has not risen: ${over()}`);
    await hold([], 3);
    const { y } = it();
    await hold([], 3);
    check(Math.abs(it().y - y) < 0.3 && Math.hypot(it().x - from.x, it().z - from.z) < 0.5, `it does not stand: ${it().y - y}, ${it().x - from.x}, ${it().z - from.z}`);
    await hold(['w'], 4);
    look('drive-copter');
    check(it().going > 8 && it().z > from.z + 15 && it().air.climb < -0.05, `on: ${JSON.stringify(it())}`);
    const x = it().x;
    await hold(['d'], 4);
    check(Math.abs(it().going) < 3 && it().x < x - 5 && it().air.bank < 0, `to its right: ${JSON.stringify(it())}`);
    await hold(['s'], 2);
    const { spun } = p.things.shown.get('copter').body.parts.get('rotor');
    check(spun > 0, 'its rotor turns');
    let down = 0;
    for (; down < 40 && it().air; down++) await hold(['x'], 0.5);
    check(!it().air && Math.abs(over()) < 1 && it().going === 0, `down after ${down / 2} s: ${JSON.stringify(it())}`);
    // Left in the air it comes down by itself, where it is.
    await hold([' '], 5);
    press('e');
    const left = { ...host.world.things.copter };
    await hold([], 20);
    const lies = host.world.things.copter;
    check(!lies.air && Math.hypot(lies.x - left.x, lies.z - left.z) < 3 && Math.abs(lies.y - p.land.landAt(lies.x, lies.z)) < 1, `left: ${JSON.stringify(lies)}`);
});

await test('an airship floats: up at once, slow to go and to turn, and it stands in the air', async () => {
    await put('airship', 'airship', -30, -100, 0);
    await p.shown();
    self.become({ on: 'airship' });
    cam.yaw = Math.PI; cam.pitch = 0;
    const it = () => me('airship'), over = () => it().y - p.land.landAt(it().x, it().z);
    await hold([], 0.5);
    check(!it().air && /Space to rise/.test(self.hint), self.hint);
    await hold([' '], 5);
    check(it().air && over() > 5 && it().air.climb > 0.1, `up: ${over()} ${JSON.stringify(it())}`);
    await hold([], 4);
    const { x, y, z } = it();
    await hold([], 3);
    check(Math.abs(it().y - y) < 0.3 && Math.hypot(it().x - x, it().z - z) < 0.5, 'it stands');
    await hold(['w'], 1);
    const slow = it().going;
    await hold(['w'], 5);
    check(slow > 0.3 && slow < 3 && it().going > 5 && it().going <= 7.1, `it gathers way slowly: ${slow}, ${it().going}`);
    const { yaw } = it();
    cam.yaw -= 1;
    await hold(['w'], 1);
    const turned = Math.abs(it().yaw - yaw);
    check(turned > 0.02 && turned < 0.45, `it comes round slowly: ${turned}`);
    let down = 0;
    for (; down < 60 && it().air; down++) await hold(['x'], 0.5);
    check(!it().air && Math.abs(over()) < 1, `down after ${down / 2} s`);
    press('e');
    await host.change({ thing: 'airship', put: null });
});

await test('a jet takes off, and its wheels go up into it', async () => {
    await put('jet', 'jet', 34, -140, Math.PI);
    await p.shown();
    self.become({ on: 'jet' });
    cam.yaw = 0; cam.pitch = 0;
    const wheel = () => p.things.shown.get('jet').body.parts.get('wheel 1').node.visible;
    await hold([], 0.5);
    check(wheel(), 'it has no wheels');
    let ran = 0;
    for (; ran < 30 && !me('jet').air; ran += 0.5) await hold(['w', ' '], 0.5);
    check(me('jet').air, `it has not left the ground in ${ran} s`);
    await hold(['w', ' '], 3);
    look('drive-jet');
    check(me('jet').going > 15 && !wheel(), `it goes ${me('jet').going} m/s, its wheels ${wheel() ? 'down' : 'up'}`);
    press('e');
});

await test('one rides along on a train, whose rods go with its wheels', async () => {
    await put('line', 'rails', 0, -150, 0);
    for (const [id, kind, does] of [['loco', 'train', { runs: { on: 'line', speed: 5 }, drives: { how: 'roll' } }], ['coach', 'carriage', { pulled: { by: 'loco' }, drives: { how: 'roll' } }]]) await host.change({ thing: id, put: { name: kind, text: moduleOf(kind), x: 17, z: -150, yaw: 0, does } });
    await p.shown();
    await hold([], 6);
    const coach = me('coach');
    self.become({ at: [coach.x + 1.5, coach.z] });
    await hold([], 0.1);
    press('e');
    await hold([], 4);
    look('drive-train');
    check(/^(loco|coach)$/.test(self.other ? 'coach' : '') && Math.hypot(cam.eye[0] - me('coach').x, cam.eye[2] - me('coach').z) < 9, `one is aboard, and goes with it: ${JSON.stringify([cam.eye, me('coach')])}`);
    const parts = p.things.shown.get('loco').body.parts;
    for (const side of ['left', 'right']) {
        const { wheel, r, turn } = host.recipes.loco.parts[`${side} rod`].crank, { tilt } = parts.get(wheel).now, { y, z } = parts.get(`${side} rod`).now;
        check(Math.abs(tilt) > 3 && Math.hypot(y - r * Math.cos(tilt + turn), z - r * Math.sin(tilt + turn)) < 1e-6, `the ${side} rod is where its pin is: ${JSON.stringify([y, z, tilt])}`);
    }
    press('e');
});
await test("a traction engine is driven from its bench, its piston on its crank and its flywheel geared to its wheels; a steam roller's yoke goes with its roll", async () => {
    await put('steam', 'traction engine', 34, -60);
    await put('roller', 'steam roller', 44, -60);
    await p.shown();
    self.become({ on: 'steam' });
    await hold(['w'], 4);
    look('drive-steam');
    check(me('steam').going > 1 && me('steam').going < 5, `it goes ${me('steam').going} m/s`);
    const of = host.recipes.steam.parts, now = (n) => p.things.shown.get('steam').body.parts.get(n).now, { far, r, gear, wheel } = of['great rod'].crank, a = gear * now(wheel).tilt;
    near(now('flywheel').tilt, a, 1e-6);
    // (The end of its great rod is on the crank's pin.)
    const { z, tilt } = now('great rod'), end = [of['great rod'].at[1] + far * Math.sin(tilt), of['great rod'].at[2] + z - far * Math.cos(tilt)], pin = [of.crank.at[1] + r * Math.cos(a), of.crank.at[2] + r * Math.sin(a)];
    check(Math.hypot(end[0] - pin[0], end[1] - pin[1]) < 0.12 * r, `the rod ends at ${end}, the pin is at ${pin}`);
    self.become({ on: 'roller' });
    await hold(['w', 'd'], 2);
    look('drive-roller');
    const { parts } = p.things.shown.get('roller').body, [yoke, roll] = ['fork', 'wheel front'].map((n) => parts.get(n).now);
    check(Math.abs(yoke.yaw) > 0.2 && Math.abs(yoke.yaw - roll.yaw) < 1e-6, JSON.stringify([yoke, roll]));
    press('e');
    for (const id of ['steam', 'roller']) await host.change({ thing: id, put: null });
});
/** The keys `held` are down till `until()`, for s at the most. */
const till = async (held, s, until) => { for (let t = 0; t < s && !until(); t += 0.25) await hold(held, 0.25); check(until(), `${held} for ${s} s: ${until}`); };
const work = (id) => me(id).work ?? {};
await test('a crane lifts a car from where it stands and sets it down where the jib has gone to, and it stays there', async () => {
    await put('crane', 'crane', 80, -60);
    await put('load', 'car', 80, -50.2, 0.4);
    await p.shown();
    self.become({ on: 'crane' });
    await hold([], 0.3);
    check(/under the hook/.test(self.hint), self.hint);
    press('f');
    await till(['x'], 20, () => /take hold/.test(self.hint));
    const from = { ...me('load') };
    press('f');
    await till([' '], 20, () => me('load').y > from.y + 3);
    await till(['d'], 20, () => work('crane').turn < -0.6);
    const hook = me('crane'), { x, z, y } = me('load');
    look('drive-crane');
    // (It goes round with the jib, as far from the mast as it was, and hangs under the hook.)
    near(Math.hypot(x - hook.x, z - hook.z), Math.hypot(from.x - hook.x, from.z - hook.z), 0.8);
    check(Math.hypot(x - from.x, z - from.z) > 4 && y > from.y + 1, JSON.stringify([from, me('load')]));
    // (One sits on the jib.)
    check(Math.hypot(cam.eye[0] - hook.x, cam.eye[2] - hook.z) < 3 && cam.eye[1] > hook.y + 18, `one is at ${cam.eye}`);
    press('f');
    await till([], 10, () => Math.hypot(host.things.load.x - from.x, host.things.load.z - from.z) > 4);
    await hold([], 1);
    near(me('load').y, ground(me('load').x, me('load').z), 0.1);
    check(!work('crane').held, 'it still has it');
    press('e');
    for (const id of ['crane', 'load']) await host.change({ thing: id, put: null });
});
await test('a digger goes on its tracks, digs, and tips the earth out in a heap that grows', async () => {
    await put('digger', 'digger', 80, -60);
    await p.shown();
    self.become({ on: 'digger' });
    const { z } = me('digger'), heap = () => Object.values(host.things).find((t) => t.kind === 'earth heap');
    await till(['w'], 8, () => me('digger').z > z + 1);
    press('r');
    await hold([], 1);
    const stood = me('digger').z, rest = { ...work('digger') };
    press('f');
    await till([], 8, () => work('digger').grip < 0.05);
    for (const wide of [1.3, 1.3 * 1.13]) {
        let last = NaN;
        await till(['x'], 14, () => { const was = last; last = work('digger').raise; return was === last; });
        check(work('digger').raise < rest.raise && work('digger').raise > 0.02, `the ground stops it: ${JSON.stringify(work('digger'))}`);
        press('f');
        await till([], 8, () => work('digger').grip > 0.9);
        check(work('digger').load, 'it has come up empty');
        check(p.things.shown.get('digger').body.parts.get('earth').node.visible, 'its earth is not seen');
        await till([' '], 8, () => work('digger').raise > 0.6);
        if (wide === 1.3) await till(['a'], 20, () => work('digger').turn > 1);
        press('f');
        await till([], 10, () => Math.abs((heap()?.options?.wide ?? (heap() ? 1.3 : 0)) - wide) < 0.02);
        check(!work('digger').load, 'its bucket is still full');
    }
    look('drive-digger');
    near(me('digger').z, stood, 0.05);
    // (Its rams point at each other, whatever it does.)
    const parts = p.things.shown.get('digger').body.parts, of = host.recipes.digger.parts;
    for (const n of [1, 2, 3]) { const [a, b] = [parts.get(`ram ${n}`), parts.get(`rod ${n}`)].map((q) => q.now.tilt); near(Math.sin(a - b), 0, 1e-3); check(of[`ram ${n}`].lever.aims, 'it aims at nothing'); }
    press('r');
    await till(['w'], 8, () => me('digger').z > stood + 0.5);
    press('e');
});
await test('a cannon and a catapult are laid, fired, and hit where the ring lies', async () => {
    const far = () => self.engine?.laid?.far ?? 0, met = (spell) => host.world.casts.find((c) => c.spell === spell && c.met), part = (n) => p.things.shown.get('gun').body.parts.get(n);
    await put('gun', 'cannon', 80, -60);
    await put('mark', 'target', 80, -36);
    await p.shown();
    self.become({ on: 'gun' });
    await hold([], 0.3);
    check(/F to fire/.test(self.hint) && /W and S up and down/.test(self.hint), self.hint);
    const low = far();
    await till(['w'], 20, () => far() > low + 8);
    eq(document.getElementById('unit').textContent, 'm off');
    const ring = self.engine.laid.at;
    press('f');
    await hold([], 0.1);
    check(work('gun').kick > 0.3 && part('carriage').now.z < -0.1, `it does not kick: ${JSON.stringify(work('gun'))}`);
    press('f');
    await hold([], 0.1);
    check(/being loaded/.test(document.getElementById('says').textContent), document.getElementById('says').textContent);
    await till([], 12, () => met('shot'));
    near(Math.hypot(met('shot').at[0] - ring[0], met('shot').at[2] - ring[2]), 0, 0.3, 'it came down elsewhere');
    await till([], 5, () => far() && self.engine.laid.ready === 1 && !(work('gun').kick > 0.01));
    press('e');
    await host.change({ thing: 'gun', put: null });

    await put('gun', 'catapult', 80, -60);
    await p.shown();
    self.become({ on: 'gun' });
    await till([], 3, () => work('gun').load && part('stone').node.visible);
    const near_ = far();
    await till(['w'], 8, () => far() > near_ + 4);
    press('f');
    await till([], 4, () => !work('gun').load);
    check(!part('stone').node.visible || work('gun').grip > 0.5, 'its stone is there still');
    await till([], 8, () => met('stone'));
    await till([], 8, () => work('gun').load && work('gun').grip < 0.05);
    press('e');
    for (const id of ['gun', 'mark']) await host.change({ thing: id, put: null });

    // A ballista: its string is drawn and its spear is in it but for while it is loaded again; the spear stays where it sticks.
    await put('gun', 'ballista', 80, -60);
    await p.shown();
    self.become({ on: 'gun' });
    await till([], 3, () => part('drawn').node.visible && part('spear').node.visible && !part('loosed').node.visible);
    press('f');
    await till([], 2, () => !part('drawn').node.visible && !part('spear').node.visible && part('loosed').node.visible);
    await till([], 5, () => part('drawn').node.visible && !part('loosed').node.visible);
    await till([], 8, () => met('spear'));
    await hold([], 3);
    check(p.spells.going.some((c) => c.spell === 'spear'), 'the spear is there no more');
    press('e');
    await host.change({ thing: 'gun', put: null });
});
await test('a fork lift lifts a crate on to a truck, that drives off with it; and without the truck it is on the ground', async () => {
    const near0 = (a, b) => near(Math.hypot(...a.map((v, i) => v - b[i])), 0, 0.02, `${a} and ${b}`);
    for (const its of [{ x: 3, y: 1, z: -2, yaw: 0.7 }, { x: 3, y: 1, z: -2, yaw: 2, tilt: 0.3, roll: -0.2 }]) {
        const m = { riding: { at: [0.4, 1.1, -1.5], yaw: 0.5, lies: true } };
        aboard(m, its);
        near0(asOf(its, [m.x, m.y, m.z], 0).at, [0.4, 1.1, -1.5]);
        check(!its.tilt || Math.abs(m.tilt) + Math.abs(m.roll) > 0.1, 'it does not lean as that does');
    }
    // (The car stands there.)
    await host.change({ thing: 'car', put: null });
    await put('lift', 'fork lift', 34, -20);
    await put('crate', 'crate', 34, -15.8, 0.2);
    await put('truck', 'truck', 35.5, -10.5, Math.PI / 2);
    await p.shown();
    self.become({ on: 'lift' });
    await till(['w'], 8, () => /take up the crate/.test(self.hint));
    await till(['s'], 3, () => Math.abs(me('lift').going) < 0.3);
    press('f');
    await till([' '], 8, () => work('lift').raise > 0.42);
    check(me('crate').y > ground(me('crate').x, me('crate').z) + 0.9, `it is not lifted: ${JSON.stringify(me('crate'))}`);
    const z = me('lift').z;
    await till(['w'], 10, () => me('crate').z > -11.2);
    check(me('lift').z > z + 1, 'it does not drive as it lifts');
    check(/set the crate down/.test(self.hint), self.hint);
    press('f');
    await till([], 6, () => host.things.crate.does?.sits?.on === 'truck' && host.world.things.crate.riding);
    press('e');
    self.become({ on: 'truck' });
    await till(['w'], 8, () => Math.hypot(me('truck').x - 35.5, me('truck').z + 10.5) > 8);
    const shown = p.things.shown.get('crate').body.at, { at } = host.things.crate.does.sits;
    // (It is drawn where the truck is drawn, not where the world had it.)
    near0(asOf(me('truck'), shown, 0).at, at);
    press('e');
    await host.change({ thing: 'truck', put: null });
    await till([], 6, () => Math.abs(me('crate').y - ground(me('crate').x, me('crate').z)) < 0.05);
    for (const id of ['lift', 'crate']) await host.change({ thing: id, put: null });
});
host.close();
done('valley: driving');
