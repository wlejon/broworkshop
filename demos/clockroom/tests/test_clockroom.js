// Clockroom: the clocks tell the hour, each beats in its own time and strikes
// it once, the open train's wheels turn as their teeth have it, the lamps come
// on at dusk, a shower comes and goes, one keeps within the walls, and it is heard.
// Run: scripts/validate.sh demos/clockroom
import { check, test, done, waitFor, frames } from "/lib/kit/test.js";

waitFor(() => Boolean(globalThis.clockroom), 'the room', 120000);
const { scene, look, cam, day, works, clocks, bench, sound, weather, go, VIEWS, HOURS } = globalThis.clockroom;
// (In one go: its frames are stepped, and only the first is drawn.)
const run = (s) => advanceTime(1000 * s);
/** How far round clockwise a hand has gone, 0 to 1. */
const round = (node) => ((-node.rotation / (2 * Math.PI)) % 1 + 1) % 1;
const apart = (a, b) => { const d = Math.abs(a - b) % 1; return Math.min(d, 1 - d); };

for (const name of Object.keys(VIEWS)) {
    test(`view ${name}`, () => {
        look(name);
        perf.settle({ maxFrames: 400 });
        frames(3);
        check(bro.eye.measure(scene), 'measured');
    });
}

test('every clock tells the hour, but for what it is out by', () => {
    day.apply(15.4);
    run(0.1);
    for (const c of works.clocks) {
        const h = day.clock + (c.off ?? 0) / 3600;
        check(apart(round(c.hour), h / 12) < 0.002 && apart(round(c.minute), h) < 0.004, `${c.name}: ${(round(c.hour) * 12).toFixed(2)} h, ${(round(c.minute) * 60).toFixed(1)} min`);
    }
});

test('the hours go on by themselves, at the rate of hours', () => {
    // (By the clock: the light's own hour goes quicker or slower with the time of the year.)
    const from = day.clock;
    run(6);
    check(Math.abs((day.clock - from) * 3600 - 6) < 0.2, `${((day.clock - from) * 3600).toFixed(2)} s in six`);
});

test('each beats in its own time', () => {
    const beats = new Map(), was = works.onBeat;
    works.onBeat = (c) => beats.set(c, (beats.get(c) ?? 0) + 1);
    run(12);
    works.onBeat = was;
    for (const c of works.clocks) check(Math.abs(beats.get(c) - 12 / c.beat) <= 1.01, `${c.name}: ${beats.get(c)} beats in 12 s`);
});

test('the open clock\'s wheels turn as their teeth have it', () => {
    const { steps } = clocks.skeleton, turns = steps.map(() => 0), last = steps.map((s) => round(s.node));
    // (Looked at each frame as it is stepped, before any wheel has gone half round.)
    let watching = true;
    const watch = () => {
        steps.forEach((s, k) => { const at = round(s.node); let d = at - last[k]; d -= Math.round(d); turns[k] += d; last[k] = at; });
        if (watching) requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
    run(20);
    watching = false;
    watch();
    // Escape wheel of 30 and its pinion of 6 in a third wheel of 72; a pinion of 8 in a centre wheel of 80; one of 12 in a great wheel of 96.
    check(Math.abs(Math.abs(turns[0]) - 20 / 30) < 0.02, `the escape wheel: ${turns[0].toFixed(3)} turns in 20 s`);
    for (const [k, ratio] of [[1, 12], [2, 10], [3, 8]]) check(Math.abs(turns[k - 1] / turns[k] + ratio) < 0.35, `${ratio} to 1, the other way: ${(turns[k - 1] / turns[k]).toFixed(2)}`);
});

test('the hour is struck once, by those that strike, and not while it is being turned', () => {
    const told = [], was = works.onStrike;
    works.onStrike = (c, n, half) => told.push([c.name, n, half]);
    day.apply(day.hourOf(9.5));
    run(0.2);
    told.length = 0;
    day.apply(day.hourOf(16 - 150 / 3600));
    run(0.1);
    told.length = 0;
    run(310);
    works.onStrike = was;
    for (const name of ['longcase', 'cuckoo', 'mantel']) check(told.filter(([c, n, half]) => c === name && n === 4 && !half).length === 1, `${name}: ${JSON.stringify(told.filter(([c]) => c === name))}`);
    check(told.length === 3, `${told.length} in all`);
});

test('those that strike give warning some minutes before, once, and strike nothing then', () => {
    const warned = [], struck = [], was = [works.onWarn, works.onStrike];
    works.onWarn = (c, half) => warned.push([c.name, half]);
    works.onStrike = (c) => struck.push(c.name);
    day.apply(day.hourOf(16 - 270 / 3600));
    run(0.1);
    warned.length = 0;
    // (The mantel clock is a minute and a half slow; the long case twenty seconds fast.)
    run(150);
    [works.onWarn, works.onStrike] = was;
    for (const name of ['longcase', 'cuckoo', 'mantel']) check(warned.filter(([c, half]) => c === name && !half).length === 1, `${name}: ${JSON.stringify(warned.filter(([c]) => c === name))}`);
    check(warned.length === 3 && struck.length === 0, `${warned.length} warnings, ${struck.length} struck`);
});

test('the lamps are lit at dusk, and as one asks', () => {
    day.apply(HOURS.day);
    run(4);
    check(bench.lights.every((l) => l.node.intensity < 1), 'out by day');
    day.asked(true);
    run(4);
    check(bench.lights.every((l) => l.node.intensity > 0.9 * l.full), 'lit when asked for');
    day.asked(false);
    day.apply(HOURS.night);
    run(4);
    check(day.lit && bench.lights.every((l) => l.node.intensity > 0.9 * l.full), 'and by night');
});

test('a shower comes over, wets the glass and darkens the room, and passes', () => {
    const cold = day.cold;
    day.cold = 0;
    day.apply(HOURS.day);
    // (Showers come of themselves: one may be over the lane already.)
    weather.shower(false);
    weather.set({ grey: 0, rain: 0, wet: 0, beads: 0 });
    run(2);
    const sun = day.sunny;
    weather.shower(true);
    run(60);
    check(weather.rain > 0.95 && weather.beads > 0.95 && weather.wet > 0.9 && weather.node.visible, `rain ${weather.rain.toFixed(2)}, on the glass ${weather.beads.toFixed(2)}`);
    check(day.sunny < 0.05 * sun && day.through > 0.2, 'no sun comes in');
    weather.shower(false);
    run(130);
    check(weather.rain === 0 && weather.beads === 0 && weather.grey === 0 && !weather.node.visible && Math.abs(day.sunny - sun) < 1e-6, 'and it is fair again');
    day.cold = cold;
});

test('in the winter months it snows in the lane instead, and the snow lies there a while after', () => {
    const cold = day.cold;
    day.cold = 1;
    weather.shower(true);
    run(150);
    check(weather.snow > 0.95 && weather.rain === 0 && weather.beads === 0 && weather.lying > 0.5 && weather.node.visible, `snow ${weather.snow.toFixed(2)}, lying ${weather.lying.toFixed(2)}, on the glass ${weather.beads.toFixed(2)}`);
    weather.shower(false);
    run(90);
    check(weather.snow === 0 && weather.lying > 0.4 && !weather.node.visible, `it has stopped and lies ${weather.lying.toFixed(2)}`);
    weather.set({ lying: 0 });
    day.cold = cold;
});

test('on a winter night frost grows on the panes, and the late morning takes it off; in a mild month there is none', () => {
    const cold = day.cold;
    day.cold = 1;
    day.apply(23);
    run(150);
    check(weather.frost > 0.9, `at night ${weather.frost.toFixed(2)}`);
    day.apply(13);
    run(60);
    check(weather.frost === 0, `at one ${weather.frost.toFixed(2)}`);
    day.cold = 0;
    day.apply(23);
    run(30);
    check(weather.frost === 0, `mild ${weather.frost.toFixed(2)}`);
    day.cold = cold;
});

test('the stove is kept in by day and made up for the evening, and the cat sleeps on', () => {
    const { stove, cat } = globalThis.clockroom;
    day.apply(HOURS.day);
    stove.settle();
    const low = stove.heat;
    day.apply(HOURS.night);
    stove.settle();
    check(low > 0.3 && low < 0.6 && stove.heat > 0.9, `${low.toFixed(2)} by day, ${stove.heat.toFixed(2)} by night`);
    const breaths = [];
    for (let i = 0; i < 60; i++) { run(0.125); breaths.push(cat.breath); }
    check(Math.min(...breaths) < 0.05 && Math.max(...breaths) > 0.95, `it breathes: ${Math.min(...breaths).toFixed(2)} to ${Math.max(...breaths).toFixed(2)}`);
});

test('one keeps within the walls, and out of the bench', () => {
    look('room');
    for (let k = 0; k < 8; k++) {
        Object.assign(cam, { yaw: k * Math.PI / 4, pitch: -0.1 });
        for (let i = 0; i < 480; i++) go(cam, 1, 0.2, 1 / 60);
        const [x, y, z] = cam.eye;
        check(Math.abs(x) < 2.25 && z > -1.85 && z < 2.05 && y > 0.3 && y < 2.2 && !(y < 0.85 && x > -1.8 && x < 1.1 && z < -1.35), `at ${cam.eye.map((v) => v.toFixed(2))}`);
    }
    look('room');
});

test('it is heard', () => {
    sound.mute(false);
    const rate = sound.ctx.sampleRate;
    let most = 0, sum = 0, n = 0;
    for (let k = 0; k < 8; k++) { run(0.25); for (const v of sound.ctx.renderBlock(rate / 4)) { sum += v * v; most = Math.max(most, Math.abs(v)); n++; } }
    const db = 10 * Math.log10(sum / n + 1e-12);
    check(db > -62 && db < -20 && most < 1, `${db.toFixed(0)} dB, ${(20 * Math.log10(most)).toFixed(0)} at the most`);
    for (const c of [clocks.longcase, clocks.mantel, clocks.cuckoo]) {
        sound.last = null;
        works.onStrike(c, 1, false);
        run(0.6);
        check(sound.last?.kind === c.chime && !sound.striking.length, `${c.name} strikes its ${c.chime}`);
    }
});

done();
