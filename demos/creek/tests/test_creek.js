// Creek: it stands up, every view stands over the ground and the water,
// nothing in a view is blank, the hours go round, and it is heard.
// Run: scripts/validate.sh demos/creek
import { check, test, done, waitFor, frames } from "/lib/kit/test.js";
import { landAt, middle, pastEdge } from "/app/land.js";

waitFor(() => Boolean(globalThis.creek), 'the creek', 120000);
const { scene, look, cam, day, sound, groundAt, VIEWS, HOURS } = globalThis.creek;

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
    check(day.flies.visible, 'fireflies by night');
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
    check(!day.flies.visible, 'none by day');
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
