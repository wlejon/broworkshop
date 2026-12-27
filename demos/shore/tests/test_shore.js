// Shore: the cove is the same on the GPU, every view stands over its ground,
// the sea comes in and breaks and stays a sea, the birds keep their hours and
// their places, and it is heard.
// Run: scripts/validate.sh demos/shore
import { check, test, done, waitFor, frames } from "/lib/kit/test.js";
import { landAt, soilAt, inland } from "/app/land.js";
import { landOf } from "/app/around.js";

waitFor(() => Boolean(globalThis.shore), 'the shore', 120000);
const { scene, look, cam, day, year, weather, ground, sea, gulls, sanderlings, sound, groundAt, VIEWS, HOURS } = globalThis.shore;
// (In one go: its frames are stepped, and only the first is drawn.)
const run = (s) => advanceTime(1000 * s);

test('the land is the same on the GPU', () => {
    const at = [], N = 4000;
    for (let i = 0; i < N; i++) {
        const wide = i % 2 ? 120 : 900;
        at.push(Math.fround((i * 0.754877 % 1 - 0.5) * 2 * wide), Math.fround((i * 0.56984 % 1 - 0.5) * 2 * wide));
    }
    const got = landOf(new Float32Array(at)), off = [], soil = [];
    for (let i = 0; i < N; i++) {
        const x = at[2 * i], z = at[2 * i + 1], y = landAt(x, z);
        off.push(Math.abs(got[4 * i] - y) / Math.max(1, Math.abs(y) / 100));
        soil.push(Math.abs(got[4 * i + 2] - soilAt(x, z)));
    }
    check(Math.max(...off) < 0.02, `the land differs by ${Math.max(...off)} m`);
    check(Math.max(...soil) < 0.03, `the soil by ${Math.max(...soil)}`);
});

for (const name of Object.keys(VIEWS)) {
    test(`view ${name}`, () => {
        look(name);
        check(cam.eye[1] > Math.max(0, groundAt(cam.eye[0], cam.eye[2])) + 0.1, 'the eye is over the ground');
        perf.settle({ maxFrames: 400 });
        frames(3);
        check(ground.tiles > 60 && sea.node.tiles > 60, `${ground.tiles} tiles of ground and ${sea.node.tiles} of sea`);
        check(bro.eye.measure(scene), 'measured');
    });
}

test('waves break along the beach, and the water runs up it and back', () => {
    look('beach');
    const lo = [], hi = [];
    let most = 0, least = 1e9;
    for (let t = 0; t < 30; t += 0.25) {
        run(0.25);
        check(sea.parts.every(Number.isFinite), 'the sea is finite');
        let all = 0;
        // (Over the middle of the beach.)
        for (let i = 24; i < 40; i++) {
            const z = sea.parts[4 * i + 3];
            lo[i] = Math.min(lo[i] ?? 1e9, z); hi[i] = Math.max(hi[i] ?? -1e9, z);
            all += sea.parts[4 * i];
        }
        most = Math.max(most, all); least = Math.min(least, all);
    }
    check(most > 80 && most > 1.4 * least, `broken water over the beach from ${least.toFixed(0)} to ${most.toFixed(0)} m²`);
    const run_ = lo.map((v, i) => hi[i] - v).filter(Number.isFinite), reach = hi.map((z, i) => inland(sea.partAt(i), z)).filter(Number.isFinite);
    check(run_.reduce((a, b) => a + b, 0) / run_.length > 1, `it runs ${run_.map((v) => v.toFixed(1))} m`);
    check(Math.max(...reach) < 26, `and no further up than the dunes: ${Math.max(...reach).toFixed(1)} m`);
});

test('the hours go round', () => {
    look('beach');
    for (const hour of Object.values(HOURS)) {
        day.apply(hour);
        frames(3);
        check(scene.cullStats().renderedNodes > 5, `drawn at ${hour}`);
    }
    day.apply(HOURS.day);
});

test('gulls fly by day over the land and the sea, and none by night or in rain', () => {
    const { node, birds } = gulls.flocks.gull, sky = { elevation: 40, dark: 0, grey: 0, rain: 0 };
    let low = 1e9, near = 1e9;
    for (let i = 0; i < 1800; i++) {
        gulls.update(1 / 30, cam.eye, sky);
        for (const { p } of birds) {
            low = Math.min(low, p[1] - Math.max(0, landAt(p[0], p[2])));
            near = Math.min(near, Math.hypot(...p.map((v, k) => v - cam.eye[k])));
        }
    }
    check(node.visible && low > 0.8 && near > 1, `${low.toFixed(1)} m over it, ${near.toFixed(1)} m off`);
    for (const gone of [{ ...sky, elevation: -12, dark: 1 }, { ...sky, grey: 1, rain: 1 }]) {
        for (let i = 0; i < 90 * 30 && node.visible; i++) gulls.update(1 / 30, cam.eye, gone);
        check(!node.visible, 'they go off');
        for (let i = 0; i < 30; i++) gulls.update(1 / 30, cam.eye, sky);
        check(node.visible, 'and come in again');
    }
});

test('the sanderlings keep to the edge of the wash, and fly from one who comes near', () => {
    look('beach');
    cam.eye = [20, 2, 30];
    // (They may be off yet, if it has been night.)
    run(45);
    const off = () => sanderlings.each.map((b) => b.at[2] - sea.edgeAt(b.at[0]));
    let far = 0, n = 0, least = 99;
    for (let i = 0; i < 40; i++) { run(0.25); for (const d of off()) { far += d; least = Math.min(least, d); n++; } }
    check(far / n < 5 && least > 0.2, `${(far / n).toFixed(2)} m from the edge, one with another, and ${least.toFixed(2)} at the least`);
    for (const b of sanderlings.each) check(Math.abs(b.at[1] - groundAt(b.at[0], b.at[2])) < 0.02, 'on the sand');
    let flushed = 0;
    const heard = sanderlings.onFlush;
    sanderlings.onFlush = () => { flushed++; heard(); };
    const was = sanderlings.at;
    cam.eye = [was[0], was[1] + 1.5, was[2] + 1];
    run(0.3);
    check(flushed === 1 && sanderlings.aloft, 'up they go');
    run(12);
    check(!sanderlings.aloft && Math.abs(sanderlings.at[0] - was[0]) > 12, `and down again ${Math.abs(sanderlings.at[0] - was[0]).toFixed(0)} m along`);
    look('beach');
    day.apply(1);
    run(45);
    check(!sanderlings.still.visible && !sanderlings.flying.visible, 'none by night');
    day.apply(HOURS.day);
    run(45);
    check(sanderlings.still.visible && !sanderlings.aloft && Math.abs(sanderlings.at[2] - sea.edgeAt(sanderlings.at[0])) < 7, 'and back by day');
});

test('the water by the shore keeps its level however the frames fall', () => {
    // (Frames whose lengths come round and round can push it as one pushes a swing.)
    for (const every of [6, 7]) for (let i = 0; i < 4000; i++) { sea.update((1 + 0.5 * Math.sin(2 * Math.PI * i / every)) / 125, shore.breeze); if (i % 60 === 0) flush(); }
    const { buffer, width, height, layers } = sea.shore.textures.surf, all = new Float32Array(width * height * 4 * layers);
    buffer.read(all);
    let sum = 0, n = 0, top = -9;
    for (let i = 0; i < width * height; i++) if (all[4 * i + 1] > 2.5) { sum += all[4 * i]; n++; top = Math.max(top, all[4 * i]); }
    check(Math.abs(sum / n) < 0.15 && top < 2.2, `${(sum / n).toFixed(3)} m, ${top.toFixed(2)} at the highest`);
});

test('it is heard, each wave as it falls', () => {
    sound.mute(false);
    const level = [];
    for (let t = 0; t < 24; t += 0.5) {
        for (let i = 0; i < 5; i++) { run(0.1); }
        let sum = 0, n = 0;
        for (const v of sound.ctx.renderBlock(Math.round(sound.ctx.sampleRate / 4))) { sum += v * v; n++; }
        level.push(10 * Math.log10(sum / n + 1e-12));
    }
    const late = level.slice(6).sort((a, b) => a - b);
    check(late[0] > -60, `never silent: ${late[0].toFixed(0)} dB`);
    check(late.at(-3) - late[2] > 3, `from ${late[2].toFixed(0)} to ${late.at(-3).toFixed(0)} dB`);
    check(sound.waves.fallen > 20, `${sound.waves.fallen} lengths of wave heard to fall`);
    for (const kind of ['gull', 'oystercatcher', 'sanderling', 'curlew']) {
        sound.sing(kind, cam.eye);
        check(sound.last.kind === kind && sound.last.at.every(Number.isFinite), `${kind} at ${sound.last.at}`);
    }
});

test('it rains and it snows on it, and the year goes round', () => {
    for (const at of [0, 1, 2, 3]) { year.apply(at); frames(3); }
    weather.set({ grey: 1, rain: 1, wet: 1 });
    frames(5);
    check(day.snow > 0.5 && weather.flakes.visible, `snow in winter: ${day.snow}`);
    year.apply(1);
    weather.set({ grey: 1, rain: 1, wet: 1 });
    frames(5);
    check(day.rain > 0.5 && weather.node.visible, `rain in summer: ${day.rain}`);
    weather.set({ grey: 0, rain: 0, wet: 0 });
});

done();
