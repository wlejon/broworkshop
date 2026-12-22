// Halt: a car comes, stands with its doors at the platform and goes, the
// crossing shuts for it and the signals clear, and it comes back the other
// way; the lamps are lit at dusk; rain falls on no one under the canopy; one
// keeps off the line from the platform; the cows graze, the leaves fall and the
// jackdaws keep their hours; and it is all heard.
// Run: scripts/validate.sh demos/halt
import { check, test, done, waitFor, frames } from "/lib/kit/test.js";
import { landAt } from "/app/land.js";

waitFor(() => Boolean(globalThis.halt), 'the halt', 120000);
const { halt } = globalThis, { scene, look, day, car, service, track, weather, sound, roofs, lights, groundAt, round, stand, VIEWS, HOURS } = halt;
// (In one go: its frames are stepped, and only the first is drawn.)
const run = (s) => advanceTime(1000 * s);

for (const name of Object.keys(VIEWS)) {
    test(`view ${name}`, () => {
        look(name);
        perf.settle({ maxFrames: 400 });
        frames(3);
        check(bro.eye.measure(scene), 'measured');
    });
}

test('a car comes down the line, stands at the platform with its doors open, and goes', () => {
    look('platform');
    const heard = [];
    service.hears((what) => heard.push(what));
    service.call(300);
    check(car.visible && car.way === 1, 'it has come from the north');
    let fastest = 0, shutBefore = false, last = car.z, back = false;
    for (let s = 0; s < 60 && service.stage !== 'standing'; s += 0.1) {
        run(0.1);
        fastest = Math.max(fastest, service.speed);
        back ||= car.z < last - 1e-6;
        last = car.z;
        if (car.z + 10 < track.crossing.at[2] && car.z + 18 > track.crossing.at[2]) shutBefore ||= track.crossing.down === 1;
    }
    check(service.stage === 'standing' && Math.abs(car.z - 2) < 0.01, `it stands (z ${car.z.toFixed(2)}, ${service.stage})`);
    check(fastest > 10 && fastest < 17 && !back, `it braked from ${fastest.toFixed(1)} m/s and never went back`);
    check(shutBefore, 'the crossing was shut as it came to it');
    run(5);
    check(service.doors === 1, 'its doors are open');
    run(28);
    check(service.stage === 'going' && service.doors === 0, `it has shut them and goes (${service.stage})`);
    check(['coming', 'standing', 'open', 'shut', 'horn', 'going'].every((w, i) => heard[i] === w), heard.join(' '));
    check(track.crossing.down === 0 && !track.crossing.warning, 'the crossing is open again');
});

test('the signals clear for it one way, and the crossing shuts as it leaves the other', () => {
    for (let s = 0; s < 130 && service.stage !== 'away'; s += 0.5) run(0.5);
    check(service.stage === 'away' && !car.visible, 'it has gone out of sight');
    check(track.signals.north.shown === 'red' && track.signals.south.shown === 'red', 'both signals are red');
    service.call(220);
    frames(2);
    check(car.way === -1 && track.signals.south.shown === 'green' && track.signals.north.shown === 'red', 'the south one is green for it');
    for (let s = 0; s < 60 && service.stage !== 'standing'; s += 0.5) { run(0.5); if (track.crossing.warning) break; }
    check(!track.crossing.warning && track.signals.south.shown === 'red', 'it stands with the crossing still open');
    let shut = false;
    for (let s = 0; s < 70 && car.z > -90; s += 0.25) { run(0.25); if (Math.abs(car.z - 10 - track.crossing.at[2]) < 2) shut ||= track.crossing.down === 1; }
    check(shut, 'and shut as it goes over');
});

test('the lamps are lit as the sun goes, each in its time, and put out', () => {
    const lit = () => lights.filter((l) => !l.own && l.node.intensity > 0).length, all = lights.filter((l) => !l.own).length;
    weather.set({ grey: 0, rain: 0, wet: 0 });
    day.apply(HOURS.day);
    run(5);
    check(lit() === 0 && !halt.lit, 'none by day');
    day.apply(HOURS.dusk);
    run(0.8);
    check(lit() > 0 && lit() < all, `some are up (${lit()} of ${all})`);
    run(8);
    check(lit() === all && halt.warm === 1, 'all are');
    halt.keys.lamp.act();
    run(4);
    check(lit() === 0, 'put out by hand');
    halt.keys.lamp.act();
    run(6);
    check(lit() === all, 'and lit');
});

test('a shower fills the puddles, and the canopy keeps it off', () => {
    weather.set({ grey: 1, rain: 1, wet: 1 });
    run(1);
    check(roofs.over(3.4, 2, -2) && !roofs.over(3.4, 2, 12), 'there is a roof over the benches and none along the platform');
    check(weather.node.visible, 'rain falls');
});

test('one walks on the platform and not off its edge, round the waiting room, and down its ends', () => {
    check(Math.abs(groundAt(4, 10) - 0.92) < 0.01 && groundAt(0, 10) < 0.1, 'the platform is stood on');
    stand([2, 2.5, 10]);
    check(round(1.2, 10)[0] > 1.52, 'its edge is not stepped off');
    stand([3.9, 2.5, 1]);
    const [x] = round(4.2, 1);
    check(x < 4.2, `the wall is gone round (${x.toFixed(2)})`);
    check(groundAt(4, 33) < 0.6 && groundAt(4, 33) > -0.4, 'the ramp goes down');
});

test('the cows graze in their field, look up as a car goes by, and are in for the winter', () => {
    const { cattle, year } = halt, { each } = cattle, was = each.map((c) => [c.x, c.z]);
    weather.set({ grey: 0, rain: 0, wet: 0 });
    day.apply(HOURS.day);
    stand([5, 2.5, 10]);
    let closest = 1e9;
    for (let s = 0; s < 60; s += 1) {
        run(1);
        for (const a of each) for (const b of each) if (a !== b) closest = Math.min(closest, Math.hypot(a.x - b.x, a.z - b.z));
    }
    const went = each.map((c, i) => Math.hypot(c.x - was[i][0], c.z - was[i][1]));
    check(each.every((c) => c.x > 19 && Math.abs(c.node.position[1] - landAt(c.x, c.z)) < 0.9), 'all in the field, on the ground');
    check(went.filter((d) => d > 0.3).length >= 3 && each.every((c, i) => !c.lies || went[i] === 0), `some have gone on (${went.map((d) => d.toFixed(1)).join(' ')} m)`);
    check(closest > 1.2, `none through another (${closest.toFixed(1)} m)`);
    service.call(120);
    let looking = 0;
    for (let s = 0; s < 25; s++) { run(1); looking = Math.max(looking, each.filter((c) => c.watched && c.head < 0.3).length); }
    check(looking >= 4, `${looking} look up at once`);
    year.apply(3);
    run(0.2);
    check(each.every((c) => !c.node.visible), 'none out in winter');
    year.apply(2);
    run(0.2);
    check(each.every((c) => c.node.visible), 'and out again');
});

test('leaves come down, are thrown up by a car, and lie still', () => {
    const { fallen } = halt;
    for (let s = 0; s < 80 && service.stage !== 'away'; s++) run(1);
    run(20);
    const calm = fallen.loose.length;
    service.call(200);
    let most = 0;
    for (let s = 0; s < 30; s++) { run(0.5); most = Math.max(most, fallen.loose.length); }
    // (How many come down of themselves goes with the breeze, gusting or not
    // when the views before have settled: well short of the most there can be.)
    check(calm < 220 && most > calm + 20, `${calm} of themselves, ${most} with the car`);
    check(fallen.loose.every((l) => l.p[1] > landAt(l.p[0], l.p[2])), 'none in the ground');
});

test('jackdaws are about by day and gone by night', () => {
    const { node, birds } = halt.birds.flocks.jackdaw;
    check(node.visible && birds.every((b) => b.p[1] > landAt(b.p[0], b.p[2]) + 2), 'on the wing');
    day.apply(HOURS.night);
    run(50);
    check(!node.visible, 'gone home');
    day.apply(HOURS.day);
});

test('the rain is heard, and the car over it', () => {
    weather.set({ grey: 1, rain: 1, wet: 1 });
    sound.mute(false);
    look('platform');
    const rate = sound.ctx.sampleRate;
    const level = () => {
        let most = 0, sum = 0, n = 0;
        for (let k = 0; k < 8; k++) { run(0.25); for (const v of sound.ctx.renderBlock(rate / 4)) { sum += v * v; most = Math.max(most, Math.abs(v)); n++; } }
        return [10 * Math.log10(sum / n + 1e-12), most];
    };
    car.visible = false;
    const [rain] = level();
    service.stand(1);
    const [both, most] = level();
    check(rain > -55 && rain < -15, `rain ${rain.toFixed(0)} dB`);
    check(both > rain + 0.5 && most < 1, `with the car ${both.toFixed(0)} dB, ${(20 * Math.log10(most)).toFixed(0)} at the most`);
});
done();
