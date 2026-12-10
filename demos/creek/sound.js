// sound.js — what is heard by the creek: voices.js's sounds, each from its
// place in the glen, heard from the camera, by the hour and the wind.
import { BOULDERS } from "/app/stones.js";
import { brook, air, song, cricket, glen } from "/app/voices.js";
import { random, smooth, middle, halfWidth, pastEdge, landAt, soilAt } from "/app/land.js";

// Who sings when: the share of their singing by the sun's elevation, and the
// level of one at 10 m.
const SINGERS = {
    willowWarbler: { when: (el) => smooth(4, 12, el), loud: 0.8 },
    chaffinch: { when: (el) => smooth(6, 14, el), loud: 0.8 },
    wren: { when: (el) => 0.7 * smooth(0, 8, el), loud: 0.8 },
    blackbird: { when: (el) => 0.35 * smooth(0, 8, el) + 1.6 * smooth(-6.5, -3, el) * smooth(12, 3, el), loud: 1 },
    robin: { when: (el) => 1.2 * smooth(-7.5, -3, el) * smooth(14, 4, el), loud: 0.8 },
    owl: { when: (el) => 0.9 * smooth(-5, -9, el), loud: 1.4 },
};

export function createSound(scene, day) {
    const ctx = new AudioContext(), sr = ctx.sampleRate, rnd = random(4177);
    const clip = (samples) => ctx.createClip(samples, 1);
    ctx.setLimiterEnabled(true);
    ctx.setLimiterThreshold(-1);
    ctx.setSpatialPanningModel('HRTF');
    scene.bindAudioListenerToCamera(true);

    ctx.masterGain = 1.6;

    const out = ctx.createBus(), echo = ctx.createBus();
    ctx.setBusConvolutionImpulse(echo, clip(glen(sr, 5)));
    ctx.setBusConvolutionMix(echo, 1);
    ctx.setBusConvolutionEnabled(echo, true);

    // One sound at a place: `near` is how close (m) it is at its full level.
    const place = (pb, [x, y, z], near, sent) => {
        ctx.setPlaybackBus(pb, out);
        ctx.setPlaybackSpatialEnabled(pb, true);
        ctx.setPlaybackSpatialPosition(pb, x, y, z);
        ctx.setPlaybackSpatialRefDistance(pb, near);
        ctx.setPlaybackSpatialMaxDistance(pb, 600);
        ctx.setPlaybackSpatialRolloff(pb, 1);
        if (sent) ctx.setPlaybackSend(pb, echo, sent);
        return pb;
    };
    const loop = (id, gain, at, near) => {
        const pb = place(ctx.playClip(id, gain, true), at, near, 0);
        ctx.seekPlayback(pb, rnd() * 10);   // no two of a loop in step
        return pb;
    };

    // The stream: chuckling where it parts round a boulder, rippling between,
    // thinner spaced as it goes off up and down the glen.
    const chuckle = [clip(brook(sr, 11, { rate: 110, small: 1, large: 8, clump: 6, pour: 0.3, hiss: 0.08, gurgle: 0.8 })), clip(brook(sr, 12, { rate: 160, small: 0.9, large: 7.5, clump: 8, pour: 0.35, hiss: 0.08, gurgle: 0.8 }))];
    const ripple = [clip(brook(sr, 13, { rate: 600, small: 0.7, large: 6, clump: 14, pour: 0.5, hiss: 0.15, gurgle: 0.6 })), clip(brook(sr, 14, { rate: 300, small: 0.8, large: 7, clump: 10, pour: 0.4, hiss: 0.1, gurgle: 0.7 }))];
    const water = [];
    for (const [side, z, size] of BOULDERS) {
        const x = middle(z) + side;
        if (landAt(x, z) < 0) water.push(loop(chuckle[water.length % 2], 0.55 + 0.9 * size, [x, 0, z + size], 0.8));
    }
    for (let i = -9; i <= 9; i++) {
        const z = Math.sign(i) * 2.6 * Math.abs(i) ** 1.7 + 1.2, x = middle(z) + 0.5 * halfWidth(z) * (rnd() * 2 - 1);
        water.push(loop(ripple[(i + 9) % 2], 0.4 + 0.18 * Math.abs(i), [x, 0, z], 0.8));
    }

    // The air: in the spruces of either side, and the grass about the eye.
    const sough = [clip(air(sr, 21, { low: 220, high: 1100 })), clip(air(sr, 22, { low: 280, high: 1500 }))], rustle = clip(air(sr, 23, { low: 1800, high: 5200, flutter: 0.5 }));
    const winds = [-1, 1].flatMap((side) => [-35, 30].map((z, i) => {
        const x = middle(z) + side * 45, at = [x, landAt(x, z) + 9, z];
        return { pb: loop(sough[i], 0, at, 22), at, gain: 0.24 };
    }));
    const grass = { pb: loop(rustle, 0, [0, 0, 0], 1.5), gain: 0.16 };

    // Crickets in the turf by the stream, each where it sits.
    const crickets = [];
    for (let i = 0; i < 400 && crickets.length < 9; i++) {
        const z = (rnd() - 0.5) * 44, x = middle(z) + (rnd() - 0.5) * 30;
        if (pastEdge(x, z) < 1.5 || soilAt(x, z) < 0.8) continue;
        const id = clip(cricket(sr, 300 + i, { hz: 4200 + 700 * rnd(), chirps: 1.9 + 0.8 * rnd() }));
        crickets.push({ pb: loop(id, 0, [x, landAt(x, z) + 0.05, z], 1.5), from: 1 - 9 * rnd(), gain: 0.5 + 0.3 * rnd() });
    }

    const songs = Object.fromEntries(Object.keys(SINGERS).map((kind, k) => [kind, [0, 1, 2, 3].map((i) => clip(song(sr, kind, 50 * k + i + 1)))]));
    // Each kind keeps a perch or two of its own, in the trees about the eye.
    const perches = new Map();
    const perch = (kind, eye) => {
        const held = perches.get(kind) ?? [];
        const old = held.find((p) => Math.hypot(p[0] - eye[0], p[2] - eye[2]) < 110);
        if (old && (held.length > 1 && rnd() < 0.5)) return held[1];
        if (old && held.length > 1) return old;
        const a = rnd() * 2 * Math.PI, far = (kind === 'owl' ? 60 : 22) + 45 * rnd(), x = eye[0] + far * Math.cos(a), z = eye[2] + far * Math.sin(a);
        const at = [x, Math.max(0, landAt(x, z)) + 5 + 6 * rnd(), z];
        perches.set(kind, old ? [...held, at] : [at]);
        return at;
    };

    let until = 1.5, muted = false;
    const sound = {
        ctx, out,
        /** The last to sing: { kind, at }. */
        last: null,
        get muted() { return muted; },
        mute(on = !muted) {
            muted = on;
            ctx.setBusGain(out, muted ? 0 : 1, 0.4);
            ctx.setBusGain(echo, muted ? 0 : 1, 0.4);
        },
        /** Let kind sing once, from its perch about `eye`. */
        sing(kind, eye) {
            const at = perch(kind, eye), id = songs[kind][Math.floor(rnd() * 4)];
            place(ctx.playClip(id, SINGERS[kind].loud * (0.75 + 0.25 * rnd()), false), at, 10, kind === 'owl' ? 0.14 : 0.05);
            sound.last = { kind, at };
        },
        update(dt, eye) {
            const el = day.elevation, strength = (x, y, z) => scene.windAt(x, y, z).speed / 2.5;
            for (const { pb, at, gain } of winds) ctx.setPlaybackGain(pb, gain * Math.min(2, strength(...at) ** 1.5), 0.15);
            // The grass is heard where one stands in it.
            const down = Math.max(0, landAt(eye[0], eye[2])), over = Math.max(0.5, eye[1] - down);
            ctx.setPlaybackSpatialPosition(grass.pb, eye[0] + 1, down, eye[2] + 1);
            ctx.setPlaybackGain(grass.pb, grass.gain * soilAt(eye[0], eye[2]) * Math.min(2, strength(eye[0], eye[1], eye[2]) ** 2) / Math.max(1, over), 0.15);
            for (const c of crickets) ctx.setPlaybackGain(c.pb, c.gain * smooth(c.from, c.from - 2, el), 0.3);
            until -= dt;
            if (until > 0) return;
            const kinds = Object.keys(SINGERS), share = kinds.map((k) => SINGERS[k].when(el)), all = share.reduce((a, b) => a + b, 0);
            let pick = rnd() * all, i = 0;
            while (i < kinds.length - 1 && (pick -= share[i]) > 0) i++;
            if (all > 0.05) sound.sing(kinds[i], eye);
            // The more of them, the sooner the next.
            until = (kinds[i] === 'owl' ? 9 : 2.2) + (6 + 10 * rnd()) / Math.max(0.6, all);
        },
    };
    sound.voices = { water, winds, crickets, songs };
    return sound;
}
