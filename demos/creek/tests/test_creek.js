// Creek: it stands up, every view stands over the ground and the water,
// nothing in a view is blank, the hours go round, and it is heard.
// Run: scripts/validate.sh demos/creek
import { check, test, done, waitFor, frames } from "/lib/kit/test.js";
import { landAt, soilAt, middle, pastEdge, insectsAt } from "/app/land.js";
import { landOf } from "/app/around.js";

waitFor(() => Boolean(globalThis.creek), 'the creek', 120000);
const { scene, look, cam, day, year, weather, clouds, ground, fire, birds, dipper, deer, heron, finches, geese, trees, birches, leaves, life, dragonflies, fireflies, stirs, drips, breeze, sound, groundAt, round, VIEWS, HOURS } = globalThis.creek;

test('the channel holds water and the banks stand over it', () => {
    for (let z = -12; z <= 12; z += 2) {
        check(landAt(middle(z), z) < -0.15, `the bed at ${z}`);
        for (const side of [-1, 1]) {
            let x = middle(z);
            while (pastEdge(x, z) < 2.5) x += side * 0.1;
            check(landAt(x, z) > 0, `the bank at ${z}, side ${side}: ${landAt(x, z)}`);
        }
    }
});

test('the land is the same on the GPU, where the ground, the stones and the grass are laid', () => {
    const at = [];
    for (let i = 0; i < 4000; i++) {
        const z = (i * 0.754877 % 1 - 0.5) * 2 * (i % 2 ? 60 : 800), x = i % 4 < 3 ? middle(z) + (i * 0.56984 % 1 - 0.5) * 14 : (i * 0.56984 % 1 - 0.5) * 1600;
        at.push(Math.fround(x), Math.fround(z));
    }
    const got = landOf(new Float32Array(at));
    let off = 0, soil = 0;
    for (let i = 0; i < 4000; i++) {
        const x = at[2 * i], z = at[2 * i + 1], y = landAt(x, z);
        off = Math.max(off, Math.abs(got[4 * i] - y) / Math.max(1, y / 100));
        soil = Math.max(soil, Math.abs(got[4 * i + 2] - soilAt(x, z)));
    }
    check(off < 0.004, `the land differs by ${off} m`);
    check(soil < 0.01, `the soil by ${soil}`);
});

test('stones, grass and ground are laid wherever the eye goes', () => {
    for (const z of [0, 300, -450]) {
        Object.assign(cam, { eye: [middle(z), 1.6, z], yaw: 0, pitch: -0.3, fov: 55 });
        frames(3);
        check(ground.tiles > 100, `${ground.tiles} tiles at ${z}`);
        check(bro.eye.measure(scene), `measured at ${z}`);
    }
});

for (const name of Object.keys(VIEWS)) {
    test(`view ${name}`, () => {
        look(name);
        check(cam.eye[1] > Math.max(0, groundAt(cam.eye[0], cam.eye[2])) + 0.1, 'the eye is over the ground');
        perf.settle({ maxFrames: 400 });
        frames(3);
        const m = bro.eye.measure(scene);
        check(m, 'measured');
        check(scene.cullStats().renderedNodes > 10, 'nodes drawn');
    });
}

test('the hours go round, and the sun hands over to the moon unseen', () => {
    look('bank');
    for (const [name, hour] of Object.entries(HOURS)) {
        day.apply(hour);
        frames(3);
        check(scene.cullStats().renderedNodes > 10, `drawn by ${name}`);
    }
    check(fireflies.node.visible, 'fireflies by night');
    // Either side of the handover the light meters within a stop or so.
    const metered = [21.62, 21.66].map((hour) => {
        day.apply(hour);
        scene.setExposure({ mode: 'auto', speedUp: 30, speedDown: 30 });
        runFrames(90, { stepMs: 1000 / 60 });
        return scene.cullStats().exposureEv;
    });
    check(Math.abs(metered[0] - metered[1]) < 1.2, `the handover: EV ${metered}`);
    day.apply(HOURS.dusk);
    day.glideTo(HOURS.night);
    for (let i = 0; i < 160 && day.gliding; i++) day.update(0.1);
    check(Math.abs(day.hour - HOURS.night) < 1e-6, `glided to ${day.hour}`);
    day.apply(HOURS.morning);
    frames(1);
    check(!fireflies.node.visible, 'none by day');
});

test('the clouds shade some of the land, and most of it has the sun', () => {
    look('bank');
    day.apply(HOURS.day);
    frames(3);
    const share = clouds.shade.read(), mean = share.reduce((a, b) => a + b, 0) / share.length;
    check(share.every((v) => v > 0.1 && v <= 1), 'each a share of the sun');
    check(mean > 0.6 && mean < 0.98 && share.some((v) => v < 0.35), `${mean.toFixed(2)} of the sun comes down`);
    day.apply(HOURS.morning);
});

test('a shower closes the sky, wets all and passes, and all dries', () => {
    look('bank');
    day.apply(HOURS.morning);
    const sky = () => { const share = clouds.shade.read(); return share.reduce((a, b) => a + b, 0) / share.length; };
    frames(3);
    const open = sky();
    weather.shower(true);
    let first = null;
    for (let t = 0; t < 70; t += 0.1) { weather.update(0.1, cam.eye); if (first === null && weather.rain > 0) first = weather.grey; }
    clouds.update(0, breeze.way, cam.eye);
    frames(3);
    check(first > 0.7, `it rains once the sky has closed: ${first}`);
    check(weather.grey === 1 && weather.rain === 1 && weather.wet > 0.95 && weather.node.visible, `it is on: ${weather.grey}, ${weather.rain}, ${weather.wet}`);
    // (The map's edge is eased back to the open sun.)
    check(sky() < 0.2 && open > 0.5, `${sky().toFixed(2)} of the sun comes down, of ${open.toFixed(2)} before`);
    runFrames(30, { stepMs: 1000 / 60 });
    weather.shower(false);
    let under = 0;
    for (let t = 0; t < 60; t += 0.1) { weather.update(0.1, cam.eye); if (weather.rain > 0.2 && weather.grey < 0.6) under += 0.1; }
    check(under > 5, `the sun comes in under the last of it for ${under.toFixed(0)} s`);
    check(weather.rain === 0 && weather.grey === 0 && !weather.node.visible && weather.wet > 0.5, 'passed, and all still wet');
    for (let t = 0; t < 280; t += 1) weather.update(1, cam.eye);
    check(weather.wet === 0, `dry again: ${weather.wet}`);
});

test('the fire burns by night,flickering, and is out by day', () => {
    day.apply(HOURS.night);
    const seen = new Set();
    for (let i = 0; i < 30; i++) {
        runFrames(1, { stepMs: 1000 / 60 });
        seen.add(fire.light.intensity.toFixed(1));
    }
    check(fire.flames.visible && seen.size > 10, `${seen.size} brightnesses in half a second`);
    runFrames(60, { stepMs: 1000 / 60 });
    check(fire.burn.light > 0.2 && fire.burn.light < 4, `the gas burns: ${fire.burn.light}`);
    // A held clock holds the gas.
    frames(3);
    fire.burn.step(0, 1, [0, 0]);
    runFrames(20, { stepMs: 1000 / 60 });
    check(fire.burn.light > 0.2 && fire.burn.light < 4, `and still does after a held frame: ${fire.burn.light}`);
    let cracks = 0;
    const heard = fire.onCrack;
    fire.onCrack = (hard) => { cracks++; heard(hard); };
    fire.crack(1);
    check(cracks === 1, 'a stick cracks');
    fire.onCrack = heard;
    day.apply(HOURS.day);
    frames(2);
    check(!fire.flames.visible && fire.light.intensity === 0, 'out by day');
});

test('rain puts the fire out, and it is lit again when it has been dry a while', () => {
    day.apply(HOURS.night);
    const live = (s, rain) => { for (let i = 0; i < s * 10; i++) fire.update(0.1, breeze, rain); };
    live(1, 0);
    check(fire.lit > 0.95, `lit: ${fire.lit}`);
    live(5, 1);
    check(fire.hiss > 0.2 && fire.lit < 0.95, `it hisses: ${fire.hiss}, at ${fire.lit}`);
    live(12, 1);
    check(fire.lit === 0 && fire.light.intensity === 0 && !fire.flames.visible, `out: ${fire.lit}`);
    live(20, 0);
    check(fire.lit === 0, 'and for a while after');
    live(40, 0);
    check(fire.lit > 0.95, `lit again: ${fire.lit}`);
    fire.kindle(false);
    live(5, 0);
    check(fire.lit === 0, 'put out by hand');
    day.apply(HOURS.day);
    live(1, 0);
    fire.kindle();
    live(5, 0);
    check(fire.lit === 1, 'and lit by hand at noon');
    fire.kindle();
    live(5, 0);
    check(fire.lit === 0 && fire.asked === null, 'and left to the hour again');
    day.apply(HOURS.morning);
});

test('what flies goes in as a shower comes, before the rain does', () => {
    look('bank');
    const sky = { elevation: 60, dark: 0, grey: 0, rain: 0 }, flocks = Object.values(birds.flocks);
    for (let i = 0; i < 300; i++) birds.update(1 / 30, cam.eye, sky);
    check(flocks.every((f) => f.node.visible), 'all are out');
    for (let i = 0; i < 40 * 30; i++) birds.update(1 / 30, cam.eye, { ...sky, grey: 1, rain: 1 });
    check(flocks.every((f) => !f.node.visible), 'none of them in the rain');
});

test('the bar sets the hour, the rain, the fire and the place', () => {
    look('bank');
    day.apply(HOURS.morning);
    frames(3);
    const at = (id, t = 0.5) => { const r = document.getElementById(id).getBoundingClientRect(); return [r.left + t * r.width, r.top + r.height / 2]; };
    const press = (id) => { mouseMove(...at(id)); click(...at(id)); frames(2); };
    press('rain');
    check(weather.raining, 'a shower comes');
    press('rain');
    check(!weather.raining, 'and is sent on');
    press('fire');
    check(fire.asked === 1, 'the fire is lit by day');
    press('fire');
    check(fire.asked === 0 || fire.asked === null, 'and put out');
    press('sound');
    check(sound.muted, 'muted');
    press('sound');
    const eye = [...cam.eye];
    press('on');
    check(creek.bar.place === 'waterline' && Math.hypot(...cam.eye.map((v, i) => v - eye[i])) > 1, `at ${creek.bar.place}`);
    press('back');
    const yaw = cam.yaw;
    mouseMove(...at('time', 0.5));
    mouseDown(...at('time', 0.5));
    mouseMove(...at('time', 0.75));
    frames(2);
    check(Math.abs(day.clock - 21) < 0.2 && cam.yaw === yaw, `dragged to ${day.clock} by the clock, the view held`);
    mouseUp(...at('time', 0.75));
    press('flow');
    const from = day.hour;
    runFrames(60, { stepMs: 1000 / 60 });
    check(day.hour > from + 0.01, 'the day runs on');
    press('flow');
    weather.set({ grey: 0, rain: 0, wet: 0 });
    day.apply(HOURS.morning);
});

test('the year goes round: leaves come, turn and fall, and the snow lies and melts', () => {
    const at = (t) => { year.apply(t); return Object.fromEntries(['leaf', 'fresh', 'turned', 'snow', 'ice', 'warm', 'cold', 'falling'].map((k) => [k, year[k]])); };
    const [spring, summer, autumn, winter] = [0, 1, 2, 3].map(at);
    check(spring.fresh > 0.9 && summer.leaf === 1 && autumn.turned > 0.7, 'young, full and turned');
    check(autumn.falling > 0.8 && summer.falling === 0 && winter.falling === 0, 'they fall in autumn');
    check(winter.leaf === 0 && winter.snow === 1 && winter.ice === 1 && winter.cold === 1 && winter.warm === 0, 'bare, white and frozen');
    check([spring, summer, autumn].every((s) => s.snow < 0 && s.ice === 0 && s.cold === 0), 'in no other');
    let most = 0;
    for (let t = 0, was = at(3.99); t < 4; t += 0.01) { const now = at(t); most = Math.max(most, ...Object.keys(now).filter((k) => k !== 'falling').map((k) => Math.abs(now[k] - was[k]))); was = now; }
    check(most < 0.21, `nothing leaps: ${most}`);
    const noon = [1, 3].map((t) => { year.apply(t); day.apply(13); return day.elevation; });
    check(noon[0] > 60 && noon[1] < 40 && noon[1] > 20, `the sun at noon: ${noon}`);
    year.apply(2);
});

test('a key on the bar lets the year run on to its season', () => {
    look('bank');
    const press = (id) => { const r = document.getElementById(id).getBoundingClientRect(), at = [r.left + r.width / 2, r.top + r.height / 2]; mouseMove(...at); click(...at); frames(2); };
    press('winter');
    check(year.gliding && year.season === 'autumn', 'setting off');
    for (let t = 0; t < 20 && year.gliding; t += 0.1) year.update(0.1);
    check(!year.gliding && Math.abs(year.at - 3) < 1e-3, `it comes to rest in winter: ${year.at}`);
    frames(3);
    check(document.getElementById('winter').classList.contains('on') && !document.getElementById('autumn').classList.contains('on'), 'its key is lit');
});

test('in winter it snows, the fire burns on in it, and no insect or swallow is out', () => {
    year.apply(3);
    day.apply(HOURS.day);
    weather.set({ grey: 1, rain: 1, wet: 0 });
    frames(5);
    check(weather.snow === 1 && weather.rain === 0 && weather.flakes.visible && !weather.node.visible && weather.wet === 0, 'flakes, and nothing wetted');
    weather.set({ grey: 0, rain: 0, wet: 0 });
    frames(5);
    check(!life.midges.visible && !life.flutterers.node.visible && !dragonflies.body.visible, 'no insects');
    birds.update(1 / 30, cam.eye, day);
    for (let i = 0; i < 30 * 30; i++) birds.update(1 / 30, cam.eye, day);
    check(!birds.flocks.swallow.node.visible && birds.flocks.buzzard.node.visible, 'the swallows are gone and the buzzards are not');
    for (let i = 0; i < 200; i++) leaves.update(1 / 30, cam.eye, year.falling);
    check(leaves.each.filter((l) => l.how === 'afloat').length <= 48, 'few leaves on the stream');
    day.apply(HOURS.night);
    weather.set({ grey: 1, rain: 1, wet: 0 });
    for (let i = 0; i < 300; i++) fire.update(0.1, breeze, weather.rain);
    check(fire.lit > 0.9 && fireflies.node.visible === false, `the fire burns: ${fire.lit}`);
    weather.set({ grey: 0, rain: 0, wet: 0 });
    year.apply(2);
    day.apply(HOURS.morning);
    frames(5);
});

test('birds fly by day and none by night, over the land and off the eye', () => {
    look('bank');
    for (const [hour, kinds] of [[HOURS.day, ['swallow', 'buzzard']], [HOURS.night, []]]) {
        day.apply(hour);
        const about = {}, step = 1 / 30;
        for (let i = 0; i < 900; i++) {
            birds.update(step, cam.eye, day);
            for (const kind of kinds) {
                for (const { p } of birds.flocks[kind].birds) {
                    const over = p[1] - Math.max(0, landAt(p[0], p[2])), off = Math.hypot(p[0] - cam.eye[0], p[1] - cam.eye[1], p[2] - cam.eye[2]);
                    const s = about[kind] ??= { over: 1e9, off: 1e9, far: 0 };
                    s.over = Math.min(s.over, over); s.off = Math.min(s.off, off); s.far = Math.max(s.far, off);
                }
            }
        }
        for (const [name, f] of Object.entries(birds.flocks)) check(f.node.visible === kinds.includes(name), `${name} at ${hour}`);
        for (const [kind, s] of Object.entries(about)) check(s.over > 0.1 && s.off > 0.6 && s.far < 420, `${kind}: ${s.over.toFixed(2)} m over the land, ${s.off.toFixed(2)} to ${s.far.toFixed(0)} m off`);
    }
    day.apply(HOURS.morning);
});

test('the dipper goes when one comes near, over the water to another stone', () => {
    day.apply(HOURS.day);
    for (let i = 0; i < 300 && dipper.aloft; i++) dipper.update(1 / 30, [0, 60, 0], day);
    const was = [...dipper.at], eye = [was[0] + 0.5, was[1] + 0.5, was[2]];
    let low = 1e9, flew = false;
    for (let i = 0; i < 400 && (dipper.aloft || !flew); i++) {
        dipper.update(1 / 30, eye, day);
        flew ||= dipper.aloft;
        const [x, y, z] = dipper.at;
        if (dipper.aloft) low = Math.min(low, y - Math.max(0, landAt(x, z)));
    }
    check(flew && !dipper.aloft && Math.hypot(...dipper.at.map((v, i) => v - was[i])) > 1, `from ${was} to ${dipper.at}`);
    check(low > 0, `${low} m over the water at its lowest`);
});

test('the deer graze with their hooves on the land, and run from one who comes near', () => {
    const far = [deer.home[0] + 60, 0, deer.home[1]], first = deer.each.map((d) => [d.x, d.z]);
    let worst = 0, slid = 0, close = 1e9, hoof = 0, worstHoof = '';
    const live = (seconds, eye) => {
        for (let i = 0; i < seconds * 30; i++) {
            const was = deer.each.map((d) => d.feet.map((f) => (f.lifted ? null : [...f.at])));
            deer.update(1 / 30, eye, day);
            for (const [k, d] of deer.each.entries()) {
                for (const [j, f] of d.feet.entries()) {
                    if (f.lifted) continue;
                    worst = Math.max(worst, Math.abs(f.at[1] - landAt(f.at[0], f.at[2])));
                    if (was[k][j]) slid = Math.max(slid, Math.hypot(f.at[0] - was[k][j][0], f.at[2] - was[k][j][2]));
                    // (And at a walk, the fetlock over it at its height: the leg reaches it.)
                    if (d.speed > 1.2) continue;
                    const m = d.creature.boneWorld(`leg${j}.3`), rest = d.frame.at[d.frame.of[`leg${j}.3`]][1];
                    const off = Math.abs(m[13] - rest - landAt(m[12], m[14]));
                    if (off > hoof) { hoof = off; worstHoof = `leg ${j} at ${d.speed.toFixed(2)} m/s, pitched ${d.creature.pitch.toFixed(2)}, its foot ${(f.at[1] - d.high).toFixed(2)} m under its body's ground, ${d.feet.filter((g) => g.lifted).length} lifted`; }
                }
                for (const s of trees.stands) close = Math.min(close, Math.hypot(s[0] - d.x, s[2] - d.z));
            }
        }
    };
    live(60, far);
    check(!deer.fleeing && deer.each.some((d, i) => Math.hypot(d.x - first[i][0], d.z - first[i][1]) > 0.3), `they graze on${deer.fleeing ? ', and do not flee' : ''}, from ${first.map((p) => p.map((v) => v.toFixed(1)))} to ${deer.each.map((d) => `${d.x.toFixed(1)},${d.z.toFixed(1)}`)}`);
    check(worst < 0.1 && slid < 0.02, `a planted hoof ${worst} m off the land, slid ${slid} m`);
    check(hoof < 0.1, `a planted hoof's leg reaches it: the fetlock ${hoof.toFixed(3)} m from its height over the land (${worstHoof})`);
    const eye = [deer.each[0].x + 10, 0, deer.each[0].z];
    live(15, eye);
    const off = Math.min(...deer.each.map((d) => Math.hypot(d.x - eye[0], d.z - eye[2])));
    check(off > 24, `the nearest is ${off} m off`);
    check(close > 0.8, `${close} m from a trunk at the least`);
});

test('the deer come down to drink, of themselves, and go back up', () => {
    const far = [deer.home[0] + 70, 0, deer.home[1]], drank = [];
    const told = deer.onDrink;
    deer.onDrink = (d) => drank.push([d.x, d.z]);
    let steps = 0;
    for (; steps < 900 * 30 && drank.length < 4; steps++) deer.update(1 / 30, far, day);
    deer.onDrink = told;
    check(drank.length >= 4 && drank.every(([x, z]) => pastEdge(x, z) < 1.6), `${drank.length} drank in ${steps / 30} s, at ${drank.map(([x, z]) => pastEdge(x, z).toFixed(2))} m from the water`);
    // (Each on its own time: one may be down again before the last is up.)
    const back = deer.each.map(() => false);
    for (let i = 0; i < 150 * 30 && back.includes(false); i++) { deer.update(1 / 30, far, day); deer.each.forEach((d, k) => { back[k] ||= pastEdge(d.x, d.z) > 2; }); }
    check(!back.includes(false), `back up: ${deer.each.map((d) => pastEdge(d.x, d.z).toFixed(1))}`);
});

test('the heron fishes the shallows with its feet on the bed, and flies from one who comes near', () => {
    for (let i = 0; i < 900 && (i < 60 || heron.aloft); i++) heron.update(1 / 30, [heron.at[0] + 50, 1, heron.at[2]], day);
    const at = heron.at, far = [at[0] + 50, 1, at[2]], seen = new Set();
    let worst = 0, slid = 0, dry = -1, flew = 0;
    for (let i = 0; i < 480 * 30; i++) {
        const was = heron.feet.map((f) => [...f]), up = heron.aloft;
        heron.update(1 / 30, far, day);
        if (heron.aloft) { flew += up ? 0 : 1; continue; }
        if (up) continue;
        seen.add(heron.doing);
        // (One foot is always down.)
        const moved = heron.feet.map((f, k) => Math.hypot(f[0] - was[k][0], f[2] - was[k][2]));
        slid = Math.max(slid, Math.min(...moved));
        for (const [k, f] of heron.feet.entries()) if (moved[k] === 0) worst = Math.max(worst, Math.abs(f[1] - landAt(f[0], f[2])));
        dry = Math.max(dry, pastEdge(heron.at[0], heron.at[2]));
    }
    for (const what of ['watch', 'step', 'strike']) check(seen.has(what), `it will ${what}: ${[...seen]}`);
    check(flew >= 1, `it went to another place of itself ${flew} times`);
    for (let i = 0; i < 900 && heron.aloft; i++) heron.update(1 / 30, far, day);
    check(worst < 0.02 && slid < 1e-6 && dry < 0.1, `a foot ${worst} m off the bed, slid ${slid}, ${dry} m past the edge`);
    const from = heron.at, eye = [from[0], 1.5, from[2] + 8];
    let low = 1e9;
    heron.update(1 / 30, eye, day);
    check(heron.aloft, 'it goes up');
    for (let i = 0; i < 900 && heron.aloft; i++) {
        heron.update(1 / 30, eye, day);
        const [x, y, z] = heron.at;
        low = Math.min(low, y - landAt(x, z));
    }
    check(!heron.aloft && Math.abs(heron.at[2] - from[2]) > 35 && low > -0.1, `from ${from} to ${heron.at}, ${low} m over the land at its lowest`);
});

test('the goldfinches feed on dry ground, go up from one who comes near to a tree, and come down again', () => {
    const eye = VIEWS.bank.eye, noon = { elevation: 40, rain: 0 }, step = (n, at, sky = noon) => { for (let i = 0; i < n; i++) finches.update(1 / 30, at, sky); };
    finches.settle(eye);
    check(finches.place === 'ground', 'they are down');
    let wet = 9, sunk = 9;
    for (let i = 0; i < 200; i++) {
        step(1, eye);
        if (finches.place !== 'ground') break;
        for (const b of finches.each) { wet = Math.min(wet, pastEdge(b.at[0], b.at[2])); sunk = Math.min(sunk, b.at[1] - groundAt(b.at[0], b.at[2])); }
    }
    check(wet > 0 && sunk > 0.005, `${wet} m from the water, ${sunk} m over the soil`);
    const from = finches.at, close = [from[0] + 3, from[1] + 1.5, from[2]];
    step(1, close);
    check(finches.aloft && finches.place === 'tree', 'up they go');
    let low = 9;
    for (let i = 0; i < 900 && finches.aloft; i++) { step(1, close); for (const b of finches.each) low = Math.min(low, b.at[1] - landAt(b.at[0], b.at[2])); }
    check(!finches.aloft && finches.each.every((b) => trees.stands.some((s) => Math.hypot(s[0] - b.at[0], s[2] - b.at[2]) < 2.5 && b.at[1] > s[1] + 3)), 'each in a tree');
    check(low > 0, `never under the land: ${low}`);
    for (let i = 0; i < 1800 && finches.place === 'tree'; i++) step(1, eye);
    check(finches.place === 'ground', 'and down again');
    step(600, eye);
    step(1, eye, { elevation: 40, rain: 1 });
    check(finches.place === 'tree', 'out of the rain');
});

test('trout keep to the water, butterflies to the air, and moths to the fire', () => {
    const eye = VIEWS.bank.eye, live = (hour, seconds, each) => {
        day.apply(hour);
        frames(2);
        for (let i = 0; i < seconds * 30; i++) { life.update(1 / 30, eye, day); each(i / 30); }
    };
    let wet = true, least = 1e9, rested = 0, home = 0;
    live(HOURS.day, 40, () => {
        for (const { p } of life.trout.each) wet &&= landAt(p[0], p[2]) < -0.06;
        for (const b of life.flutterers.each) if (!b.lost) { least = Math.min(least, b.p[1] - Math.max(0, landAt(b.p[0], b.p[2]))); rested += b.rest > 0 ? 1 : 0; }
    });
    check(wet, 'the trout are over the bed');
    check(least > 0.05 && rested > 100, `butterflies ${least} m up at the least, at rest ${rested} times`);
    live(HOURS.night, 20, (t) => { if (t > 15) home = Math.max(home, ...life.flutterers.each.slice(0, 3).map(({ p }) => Math.hypot(p[0] - fire.foot[0], p[2] - fire.foot[2]))); });
    check(home < 3, `moths ${home} m from the fire at the most`);
    day.apply(HOURS.morning);
});

test('dragonflies fly low over the stream by day, settle on boughs and stones, and are in when it rains', () => {
    const eye = VIEWS.bank.eye, day = { elevation: 45, rain: 0 };
    check(dragonflies.perches.every((p) => insectsAt(p[0], p[2])) && life.midges.columns.every((c) => insectsAt(c[0], c[2])), 'all well away from where one starts');
    let low = 1e9, high = 0, off = 0, sat = 0, flew = 0, fast = 0;
    for (let i = 0; i < 90 * 30; i++) {
        const before = dragonflies.each.map((d) => [...d.p]);
        dragonflies.update(1 / 30, eye, day);
        for (const [k, d] of dragonflies.each.entries()) {
            if (d.rest > 0) { sat++; continue; }
            flew++;
            // (One coming down to settle comes lower.)
            if (d.perch < 0) low = Math.min(low, d.p[1] - Math.max(0, landAt(d.p[0], d.p[2])));
            high = Math.max(high, d.p[1]);
            off = Math.max(off, Math.abs(d.p[0] - middle(d.p[2])));
            if (i) fast = Math.max(fast, Math.hypot(...d.p.map((v, j) => v - before[k][j])) * 30);
        }
    }
    check(low > 0.03 && high < 2.5 && off < 6, `${low} m up at the least, ${high} at the most, ${off} m from midstream`);
    check(sat > 2000 && flew > 2000 && fast < 5, `at rest ${sat} times, flying ${flew}, ${fast} m/s at the most`);
    for (let i = 0; i < 13 * 30; i++) dragonflies.update(1 / 30, eye, { elevation: 45, rain: 1 });
    check(!dragonflies.body.visible && !dragonflies.wings.visible, 'in from the rain');
});

test('a trout that rises sends rings down the stream', () => {
    const eye = VIEWS.bank.eye, f = life.trout.each[2], ring = () => stirs.rings.reduce((a, r) => (r.age < a.age ? r : a));
    for (let i = 0; i < 200; i++) stirs.update(1 / 30);
    life.trout.rise(f);
    for (let i = 0; i < 18; i++) { life.trout.update(1 / 30, eye); stirs.update(1 / 30); }
    const r = ring(), z = r.z;
    check(r.age < 0.3 && Math.hypot(r.x - f.p[0], r.z - f.p[2]) < 0.4, `rings ${r.age} s old over it`);
    for (let i = 0; i < 60; i++) stirs.update(1 / 30);
    check(r.z > z + 0.1, `carried ${r.z - z} m`);
    for (let i = 0; i < 120; i++) stirs.update(1 / 30);
    check(stirs.rings.every((q) => q.age >= 5), 'and spent');
});

test('geese go over the glen in a skein, calling, and are gone', () => {
    const eye = VIEWS.bank.eye, on = geese.onCall;
    let least = 1e9, near = 1e9, calls = 0, s = 0;
    geese.onCall = () => { calls++; };
    geese.pass(eye);
    for (; geese.aloft && s < 200; s += 1 / 15) {
        geese.update(1 / 15, eye, { dark: 0, rain: 0, elevation: 30 });
        if (!geese.aloft) break;
        least = Math.min(least, geese.room);
        near = Math.min(near, Math.hypot(...geese.each[0].p.map((v, i) => v - eye[i])));
    }
    geese.onCall = on;
    check(least > 25 && near < 140 && calls > 30, `${least} m over the land, ${near} m off at the nearest, ${calls} calls`);
    check(s > 40 && s < 120 && !geese.node.visible, `gone after ${s} s`);
});

test('the log drips in the stream while it is wet', () => {
    const on = drips.onDrop, fallen = (wet) => {
        let n = 0;
        drips.onDrop = ([x, , z]) => { n++; check(landAt(x, z) < 0, 'in the water'); };
        for (let i = 0; i < 1800; i++) drips.update(1 / 60, VIEWS.bank.eye, wet);
        return n;
    };
    const wet = fallen(1), damp = fallen(0.3), dry = fallen(0);
    drips.onDrop = on;
    check(wet > 20 && damp < wet / 2 && dry <= drips.each.length && !drips.node.visible, `${wet} drops in half a minute wet, ${damp} damp, ${dry} dry`);
});

test('wet trees by the eye let drops go, and none once they are dry', () => {
    const t = birches[0], eye = [t[0] + 3, t[1] + 1.6, t[2]], on = drips.onDrop;
    drips.onDrop = null;
    let most = 0, worst = 0;
    for (let i = 0; i < 1200; i++) {
        drips.update(1 / 60, eye, 1);
        const out = drips.loose.filter((d) => d.falls);
        most = Math.max(most, out.length);
        for (const d of out) worst = Math.max(worst, Math.hypot(d.at[0] - eye[0], d.at[2] - eye[2]));
    }
    for (let i = 0; i < 300; i++) drips.update(1 / 60, eye, 0);
    drips.onDrop = on;
    check(most > 10 && worst < 22, `${most} at once, ${worst} m off at the farthest`);
    check(drips.loose.every((d) => !d.falls), 'none once dry');
});

test('a shower comes on to pour by spells, and eases between them', () => {
    weather.shower(true);
    const pours = [];
    let on = 0, off = 0;
    for (let k = 0; k < 4; k++) {
        weather.shower(true);
        for (let t = 0; t < 120; t += 0.1) {
            weather.update(0.1, cam.eye);
            if (weather.rain < 1) continue;
            pours.push(weather.pour);
            if (weather.pour > 0.3) on++; else if (weather.pour === 0) off++;
        }
    }
    check(Math.max(...pours) > 0.5 && on > 100 && off > 300, `hardest ${Math.max(...pours)}, ${on / 10} s pouring and ${off / 10} s not`);
    weather.set({ grey: 0, rain: 0, wet: 0 });
    weather.update(0.1, cam.eye);
    check(weather.pour === 0, 'and not once it has passed');
});

test('the fire smokes as it goes out and a while after', () => {
    fire.doused = 0;
    fire.kindle(true);
    for (let i = 0; i < 300; i++) fire.update(1 / 30, breeze);
    for (let i = 0; i < 4000; i++) fire.update(1 / 30, breeze);
    check(fire.lit === 1 && !fire.plume.visible, `burning it does not: ${fire.smoke}`);
    for (let i = 0; i < 150; i++) fire.update(1 / 30, breeze, 1);
    check(fire.steam > 0.3, `it steams in the rain: ${fire.steam}`);
    for (let i = 0; i < 600; i++) fire.update(1 / 30, breeze, 1);
    check(fire.lit === 0 && fire.smoke > 0.4 && fire.plume.visible, `out, and smoking: ${fire.smoke}`);
    for (let i = 0; i < 6000; i++) fire.update(1 / 30, breeze, 1);
    check(!fire.plume.visible, `cold: ${fire.smoke}`);
    fire.kindle(false);
    fire.doused = 0;
});

test('leaves go down the stream, keep to it, and come down in a gust', () => {
    const eye = VIEWS.bank.eye, afloat = () => leaves.each.filter((l) => l.how === 'afloat');
    const on = afloat().filter((l) => Math.abs(l.p[2] - eye[2]) < 15), was = on.map((l) => l.p[2]);
    for (let i = 0; i < 90; i++) leaves.update(1 / 30, eye);
    const gone = on.map((l, i) => l.p[2] - was[i]).sort((a, b) => a - b);
    check(gone[gone.length >> 1] > 0.6 && gone[gone.length >> 1] < 2.8, `${gone[gone.length >> 1]} m in 3 s`);
    for (let i = 0; i < 1800; i++) leaves.update(1 / 30, eye);
    check(afloat().every((l) => pastEdge(l.p[0], l.p[2]) < 0.1), 'they keep to the water');
    const blow = breeze.strength;
    breeze.strength = 1.6;
    let most = 0;
    for (let i = 0; i < 240; i++) { leaves.update(1 / 30, eye); most = Math.max(most, leaves.each.filter((l) => l.how === 'aloft').length); }
    breeze.strength = blow;
    check(most > 8, `${most} in the air at the most`);

    // A birch's come down out of its crown, and near it.
    const birch = leaves.birches[0], under = [birch[0] + 2, birch[1] + 1.6, birch[2] + 2];
    breeze.strength = 1.6;
    let high = 0;
    for (let i = 0; i < 900; i++) { leaves.update(1 / 30, under); for (const l of leaves.each) if (l.birch && l.how === 'aloft') high = Math.max(high, l.p[1] - birch[1]); }
    breeze.strength = blow;
    check(high > 0.4 * birch[3], `from ${high} m up a birch of ${birch[3]} m`);
});

test('the breeze comes and goes without a beat', () => {
    const at = [];
    for (let i = 0; i < 6000; i++) { breeze.update(0.1); at.push(breeze.strength); }
    const mean = at.reduce((a, b) => a + b, 0) / at.length;
    check(Math.min(...at) < 0.2 && Math.max(...at) > 1, `from ${Math.min(...at)} to ${Math.max(...at)}`);
    // Set against itself some time later, it never falls into step.
    const like = (lag) => { let a = 0, b = 0; for (let i = 0; i + lag < at.length; i++) { a += (at[i] - mean) * (at[i + lag] - mean); b += (at[i] - mean) ** 2; } return a / b; };
    let most = 0;
    for (let lag = 1500; lag < 4000; lag += 10) most = Math.max(most, like(lag));
    check(most < 0.5, `most like itself: ${most}`);
});

test('one walks round a tree, not through it', () => {
    const [x, , z, h] = trees.spruces[0], off = (p) => Math.hypot(p[0] - x, p[1] - z);
    check(off(round(x + 0.1, z)) > 0.1 * h, `out of the boughs: ${off(round(x + 0.1, z))} m from the stem of one of ${h} m`);
    const [bx, , bz] = birches[0], by = round(bx + 0.2, bz);
    check(Math.hypot(by[0] - bx, by[1] - bz) > 0.39, 'and off a birch by its stem');
    const open = [VIEWS.bank.eye[0], VIEWS.bank.eye[2]];
    check(round(...open).every((v, i) => v === open[i]), 'in the open, where one goes');
});

test('the creek is heard, and each singer, and nothing when muted', () => {
    const loudness = (seconds) => {
        let sum = 0, n = 0;
        for (let i = 0; i < seconds * 10; i++) {
            for (const v of sound.ctx.renderBlock(Math.round(sound.ctx.sampleRate / 10))) { sum += v * v; n++; }
        }
        return Math.sqrt(sum / n);
    };
    sound.update(0.1, cam.eye);
    const water = loudness(1);
    check(water > 0.005 && water < 0.3, `the water: ${water}`);
    // The three birches nearest rustle, and as one goes off others do.
    const heard = () => sound.voices.crowns.map((c) => c.tree), here = heard();
    check(new Set(here).size === 3, 'three birches, each its own');
    const last = birches.reduce((a, b) => (Math.abs(b[2]) > Math.abs(a[2]) ? b : a));
    sound.update(0.1, [last[0], last[1] + 1.7, last[2]]);
    check(heard().includes(last) && !heard().some((t) => here.includes(t)), 'by another grove, its own');
    sound.update(0.1, cam.eye);
    for (const kind of Object.keys(sound.voices.songs)) {
        sound.sing(kind, cam.eye);
        check(sound.last.kind === kind && sound.last.at.every(Number.isFinite), `${kind} at ${sound.last.at}`);
    }
    check(Number.isFinite(loudness(1)), 'with all of them singing');
    sound.mute(true);
    loudness(1);
    check(loudness(1) < 1e-4, 'muted');
    sound.mute(false);
});

done('creek');
