// Reef: every view is in open water, the net of light gathers and loses none,
// the fish keep off the rock and the eye and go in at night, the large ones
// keep their round, and it is heard.
// Run: scripts/validate.sh demos/reef
import { check, test, done, waitFor, frames } from "/lib/kit/test.js";

waitFor(() => Boolean(globalThis.reef), 'the reef', 120000);
const { scene, look, cam, day, shape, surface, garden, shoals, turtle, manta, eels, jellies, sound, VIEWS, HOURS } = globalThis.reef;
// (In one go: its frames are stepped, and only the first is drawn.)
const run = (s) => advanceTime(1000 * s);
const fishOf = (s) => { const all = s.state[s.turn].read(new Float32Array(16 * s.told.count)); return Array.from({ length: s.told.count }, (_, i) => ({ p: [...all.subarray(16 * i, 16 * i + 3)], v: [...all.subarray(16 * i + 4, 16 * i + 7)], out: all[16 * i + 12] })); };

for (const name of Object.keys(VIEWS)) {
    test(`view ${name}`, () => {
        look(name);
        check(shape.clear(...cam.eye) > 0.25 && cam.eye[1] < -0.5, `the eye is in open water: ${shape.clear(...cam.eye).toFixed(2)} m clear`);
        perf.settle({ maxFrames: 400 });
        frames(3);
        check(bro.eye.measure(scene), 'measured');
    });
}

test('the waves gather the sun and lose none of it', () => {
    run(1);
    const M = 192, all = surface.told.read(new Float32Array(M * M * 16));
    for (const k of [2, 8, 12]) {
        const v = [...all.subarray(k * M * M, (k + 1) * M * M)].sort((a, b) => a - b), mean = v.reduce((a, b) => a + b, 0) / v.length;
        check(Math.abs(mean - 1) < 0.05, `at ${k} all of it comes: ${mean.toFixed(3)}`);
        if (k > 8) check(v[Math.floor(0.99 * v.length)] > 2, `and brightest ${v[Math.floor(0.99 * v.length)].toFixed(2)} times over`);
    }
});

test('every kind of coral has found a place, on the rock', () => {
    const kinds = new Set(garden.colonies.map((c) => c.kind));
    check(kinds.size >= 13 && garden.colonies.length > 2500, `${garden.colonies.length} of ${kinds.size} kinds`);
    check(garden.colonies.every((c) => Math.abs(shape.clear(...c.p)) < 0.25), 'each on it');
});

test('fish keep off the rock, under the surface and out of one\'s way', () => {
    look('channel');
    run(20);
    for (const [name, s] of Object.entries(shoals.kinds)) {
        if (!s.told.out) continue;
        const all = fishOf(s), inside = all.filter((f) => shape.clear(...f.p) < -0.02).length;
        check(all.every((f) => [...f.p, ...f.v].every(Number.isFinite) && f.p[1] < -0.3), `${name} are in the water`);
        check(inside <= 0.02 * all.length, `${name}: ${inside} of ${all.length} in the rock`);
        const near = Math.min(...all.map((f) => Math.hypot(...f.p.map((v, i) => v - cam.eye[i]))));
        check(near > 0.15, `${name} come no nearer than ${near.toFixed(2)} m`);
    }
});

test('a shoal holds together', () => {
    const all = fishOf(shoals.kinds.silverside), near = all.map((f) => Math.min(...all.filter((g) => g !== f).map((g) => Math.hypot(...f.p.map((v, i) => v - g.p[i]))))).sort((a, b) => a - b);
    const half = near[near.length >> 1];
    check(half > 0.03 && half < 0.3, `the next is ${half.toFixed(3)} m off`);
});

test('by night those of the day are in, and the soldierfish out', () => {
    day.apply(HOURS.night);
    run(45);
    const out = (name) => { const all = fishOf(shoals.kinds[name]); return all.filter((f) => f.out > 0.5).length / all.length; };
    for (const name of ['fusilier', 'anthias', 'chromis', 'parrot']) check(out(name) < 0.1, `${name}: ${out(name).toFixed(2)} out`);
    check(out('soldier') > 0.8, `soldierfish: ${out('soldier').toFixed(2)} out`);
    check(eels.out === 0 && jellies.out === 1 && jellies.node.visible, `the eels in (${eels.out}), the jellies up (${jellies.out})`);
    for (const j of jellies.all) check(j.p.every(Number.isFinite) && shape.clear(...j.p) > 0 && j.p[1] < -0.5, `a jelly in open water: ${j.p.map((v) => v.toFixed(1))}`);
    day.apply(HOURS.day);
    run(30);
    check(eels.out === 1 && !jellies.node.visible, `by day the eels out (${eels.out}), the jellies gone`);
    check(out('anthias') > 0.8 && out('soldier') < 0.1, 'and they change about again');
});

test('the turtle and the manta go their rounds clear of the rock', () => {
    for (const [name, one, keeps, step] of [['turtle', turtle, 0.3, 0.1], ['manta', manta, 0.5, 0.1]]) {
        let least = 9, quick = 0, high = -9, was = [...one.pose.p];
        for (let t = 0; t < 240; t += step) {
            one.update(step);
            const p = one.pose.p;
            least = Math.min(least, shape.clear(...p)); high = Math.max(high, p[1]);
            quick = Math.max(quick, Math.hypot(...p.map((v, i) => v - was[i])) / step);
            was = [...p];
        }
        check(least > keeps && high < -0.5 && quick < 2, `${name}: ${least.toFixed(2)} m clear, ${high.toFixed(1)} at the highest, ${quick.toFixed(2)} m/s at the most`);
    }
});

test('a swimmer is kept out of the rock and under the water', () => {
    look('channel');
    const { go } = globalThis.reef;
    for (const [yaw, pitch] of [[1.5, 0], [-1.5, 0.2], [0, 1.2], [0, -1.2]]) {
        Object.assign(cam, { yaw, pitch });
        for (let i = 0; i < 900; i++) go(cam, 1, 0, 1 / 60);
        check(shape.clear(...cam.eye) > 0.3 && cam.eye[1] < -0.7, `${shape.clear(...cam.eye).toFixed(2)} m clear at ${cam.eye.map((v) => v.toFixed(1))}`);
    }
    look('channel');
});

test('the morays are in holes in the rock, out into open water', () => {
    const { morays } = globalThis.reef;
    check(morays.count >= 3, `${morays.count} of them`);
    for (const { p, n } of morays.at) check(Math.abs(shape.clear(...p)) < 0.05 && shape.clear(...p.map((v, i) => v + 0.9 * n[i])) > 0.5, `one at ${p.map((v) => v.toFixed(1))}`);
});

test('a shower comes over: the net of light goes flat, and it passes', () => {
    const { weather, sun } = globalThis.reef, net = () => { const v = surface.told.read(new Float32Array(192 * 192)); let s = 0; for (const x of v) s += (x - 1) ** 2; return Math.sqrt(s / v.length); };
    day.apply(HOURS.day);
    run(1);
    const fair = net(), full = sun.intensity;
    weather.shower(true);
    run(70);
    check(weather.rain > 0.95 && day.grey > 0.95, `rain ${weather.rain.toFixed(2)}, sky ${day.grey.toFixed(2)}`);
    check(net() < 0.15 * fair && sun.intensity < 0.05 * full, `the net ${fair.toFixed(2)} -> ${net().toFixed(3)}, the sun ${(sun.intensity / full).toFixed(3)} of itself`);
    weather.shower(false);
    run(90);
    check(weather.rain === 0 && day.grey === 0 && Math.abs(net() - fair) < 0.3 * fair, 'and it is fair again');
});

test('it is heard', () => {
    sound.mute(false);
    run(2);
    let sum = 0, n = 0;
    for (const v of sound.ctx.renderBlock(sound.ctx.sampleRate)) { sum += v * v; n++; }
    check(10 * Math.log10(sum / n + 1e-12) > -55, `${(10 * Math.log10(sum / n + 1e-12)).toFixed(0)} dB`);
    for (const kind of ['crunch', 'grunts', 'moan']) {
        sound.last = null;
        sound.call(kind, cam.eye);
        check(sound.last?.kind === kind && sound.last.at.every(Number.isFinite), `${kind} at ${sound.last?.at}`);
    }
});

done();
