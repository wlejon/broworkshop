// sound.js — what is heard on the shore: the surf, each length of the shore
// heard from where it breaks as hard as it does (sea.js's parts), the wash on
// the sand by the ear, each wave as it falls (waves.js), the wind, the rain, and
// the birds.
import { wanderer } from "/lib/nature/wind.js";
import { seasonal } from "/lib/nature/year.js";
import { random, smooth, landAt, soilAt, STACKS } from "/app/land.js";
import { carried, createWaves, FULL } from "/app/waves.js";

// Who calls when: the share of their calling by the sun's elevation, and of
// that in spring, summer, autumn and winter; the level of one at `near` m.
const CALLERS = {
    // (From where one is flying.)
    gull: { when: (el) => 0.9 * smooth(0, 6, el), of: [1.2, 1.1, 0.8, 0.7], loud: 0.45, near: 5 },
    // (From the skerries.)
    oystercatcher: { when: (el) => 0.06 * smooth(-4, 2, el), of: [1.2, 0.9, 0.8, 0.8], loud: 0.5, near: 12 },
    // (As they go up.)
    sanderling: { when: () => 0, loud: 0.3, near: 4 },
    // (From the land behind, most as the light goes.)
    curlew: { when: (el) => 0.5 * smooth(-16, -6, el) * smooth(9, 1, el), of: [1.3, 0.8, 0.8, 0.6], loud: 0.5, near: 16 },
};
/** Lengths of the shore heard each from its own place, of sea.js's parts. */
const LENGTHS = 16;

/** `made`: the sounds choir.js has made at the rate of `ctx`. */
export function createSound({ scene, day, year, breeze, sea, gulls, sanderlings }, ctx, made) {
    const rnd = random(4177), { parts, partAt } = sea, each = parts.length / 4 / LENGTHS;
    const clips = Object.fromEntries(Object.entries(made).map(([name, list]) => [name, list.map((samples) => ctx.createClip(samples, name === 'cove' ? 2 : 1))]));
    ctx.setLimiterEnabled(true);
    ctx.setLimiterThreshold(-1);
    ctx.setSpatialPanningModel('HRTF');
    scene.bindAudioListenerToCamera(true);
    ctx.masterGain = 2;

    const out = ctx.createBus(), echo = ctx.createBus();
    ctx.setBusConvolutionImpulse(echo, ctx.createClip(made.glen[0], 2));
    ctx.setBusConvolutionMix(echo, 1);
    ctx.setBusConvolutionSpread(echo, 1);
    ctx.setBusConvolutionEnabled(echo, true);
    for (const bus of [out, echo]) ctx.setBusGain(bus, FULL);

    const waves = createWaves(ctx, clips, sea, random(911));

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
    const loop = (id, at, near, sent = 0) => {
        const pb = place(ctx.playClip(id, 0, true), at, near, sent);
        ctx.seekPlayback(pb, rnd() * 10);  // no two of a loop in step
        return pb;
    };

    const lengths = Array.from({ length: LENGTHS }, (_, i) => {
        const at = [partAt((i + 0.5) * each - 0.5), 0.3, -10];
        return { at, roll: loop(clips.roll[i % 3], at, 9, 0.1), crash: loop(clips.crash[(i + 1) % 3], at, 6, 0.12), wash: loop(clips.wash[i % 3], [at[0], 0.05, 0], 2.2), hard: 0, late: 1, runs: 0, was: 0, struck: 0 };
    });
    const far = [[-60, -70], [60, -70]].map(([x, z], i) => ({ pb: loop(clips.far[i], [x, 2, z], 60), slow: wanderer(rnd, 9) }));
    const airs = [-1, 1].map((side, i) => ({ pb: loop(clips.air[i], [0, 0, 0], 5), side, slow: wanderer(rnd, 10), quick: wanderer(rnd, 1.4) }));
    const grass = { pb: loop(clips.rustle[0], [0, 0, 0], 1.5), quick: wanderer(rnd, 0.7) };
    const rains = [[-6, 3, 0.2], [6, -2, 0.2], [-1.6, -1, 0.16], [1.4, 1.2, 0.08]].map(([x, z, gain], i) => ({ pb: loop(clips.rains[i], [0, 0, 0], Math.hypot(x, z)), x, z, gain }));
    const pours = [[-5, -4], [5, 4]].map(([x, z], i) => ({ pb: loop(clips.pours[i], [0, 0, 0], Math.hypot(x, z)), x, z }));

    const from = {
        // (One off over the water or the land, not the one overhead.)
        gull: (eye) => { const off = ({ p }) => Math.hypot(p[0] - eye[0], p[2] - eye[2]), far = [...gulls.flocks.gull.birds].sort((a, b) => off(b) - off(a)); return far[Math.floor(rnd() * 0.6 * far.length)].p; },
        oystercatcher: () => { const [x, z] = STACKS[2 + Math.floor(rnd() * 3)]; return [x, 1.2, z]; },
        sanderling: () => sanderlings.at,
        curlew: (eye) => { const a = (rnd() - 0.5) * 2.4, x = eye[0] + 90 * Math.sin(a), z = Math.max(60, eye[2] + 40) + 60 * Math.cos(a); return [x, landAt(x, z) + 6, z]; },
    };

    let until = 9, calls = 0, muted = false;
    const sound = {
        ctx, out, lengths, waves,
        /** The last to call: { kind, at }. */
        last: null,
        get muted() { return muted; },
        mute(on = !muted) {
            muted = on;
            for (const bus of [out, echo]) ctx.setBusGain(bus, muted ? 0 : FULL, 0.4);
            waves.mute(muted);
        },
        /** Let kind call once, from where it is. */
        sing(kind, eye) {
            const { loud, near } = CALLERS[kind], at = [...from[kind](eye)];
            const pb = place(ctx.playClip(clips[kind][calls++ % 4], loud * (0.5 + 0.5 * rnd()), false), at, near, kind === 'sanderling' ? 0.02 : 0.3);
            ctx.setPlaybackSpatialAirAbsorption(pb, true);
            ctx.setPlaybackRate(pb, 0.93 + 0.14 * rnd());
            sound.last = { kind, at };
        },
        update(dt, eye) {
            const ease = (t) => 1 - Math.exp(-dt / t);
            for (const [i, l] of lengths.entries()) {
                let roll = 0, wash = 0, z = 0, edge = 0;
                for (let k = 0; k < each; k++) {
                    const p = 4 * (i * each + k);
                    roll += parts[p]; wash += parts[p + 1]; z += parts[p] * parts[p + 2]; edge += parts[p + 3] / each;
                }
                // Broken water roars by the m² of it that is being thrown over; as
                // more of it breaks than did of late a wave is falling, and crashes.
                const hard = Math.min(1.3, roll / 55);
                l.hard += (hard - l.hard) * ease(0.25);
                l.late += (hard - l.late) * ease(3.5);
                l.struck += (Math.min(1, 3.2 * Math.max(0, l.hard - l.late)) - l.struck) * ease(l.hard - l.late > 0 ? 0.2 : 1.1);
                // The wash hisses as its edge runs up, and less as it draws back.
                l.was += (edge - l.was) * ease(0.35);
                const pace = (l.was - edge) / 0.35;
                l.runs += (Math.min(1, Math.max(0, -pace, 0.5 * pace) * 0.55 + wash / 25) - l.runs) * ease(0.4);
                if (roll > 0.5) l.at = [l.at[0], 0.3, l.at[2] + (z / roll - l.at[2]) * ease(0.25)];
                ctx.setPlaybackSpatialPosition(l.roll, ...l.at);
                ctx.setPlaybackSpatialPosition(l.crash, ...l.at);
                ctx.setPlaybackSpatialPosition(l.wash, l.at[0], 0.05, edge - 0.7);
                const here = carried(eye, l.at);
                ctx.setPlaybackGain(l.roll, here * (0.35 * l.hard ** 2 + 1.1 * l.struck), 0.08);
                // (The farther off, the more of its highs the air has had.)
                ctx.setPlaybackGain(l.crash, here ** 1.4 * (0.16 * l.hard ** 2 + 1.5 * l.struck ** 1.3), 0.06);
                ctx.setPlaybackGain(l.wash, 0.55 * l.runs, 0.12);
            }
            waves.update(dt, eye);
            for (const { pb, slow } of far) ctx.setPlaybackGain(pb, 0.2 * sea.fullness * (1 + 0.15 * slow(dt)), 0.3);
            const blows = breeze.strength, over = Math.max(0.5, eye[1] - Math.max(0, landAt(eye[0], eye[2])));
            for (const { pb, side, slow, quick } of airs) {
                ctx.setPlaybackSpatialPosition(pb, eye[0] + 4 * side, eye[1] + 1, eye[2] - 3);
                ctx.setPlaybackGain(pb, 0.045 * blows * Math.max(0.2, 1 + 0.35 * slow(dt) + 0.15 * quick(dt)), 0.2);
            }
            ctx.setPlaybackSpatialPosition(grass.pb, eye[0] + 1, eye[1] - Math.min(1.5, over), eye[2] + 1);
            ctx.setPlaybackGain(grass.pb, 0.12 * soilAt(eye[0], eye[2]) * Math.min(2, blows) * Math.max(0.2, 1 + 0.35 * grass.quick(dt)) / Math.max(1, over), 0.15);
            for (const { pb, x, z, gain } of rains) {
                ctx.setPlaybackSpatialPosition(pb, eye[0] + x, eye[1] - 0.6, eye[2] + z);
                ctx.setPlaybackGain(pb, gain * day.rain ** 0.7 * (1 + 0.9 * day.pour), 0.3);
            }
            for (const { pb, x, z } of pours) {
                ctx.setPlaybackSpatialPosition(pb, eye[0] + x, eye[1] + 1, eye[2] + z);
                ctx.setPlaybackGain(pb, 0.45 * day.pour, 0.5);
            }
            until -= dt;
            if (until > 0) return;
            // (What calls waits for a shower to pass.)
            const dry = 1 - 0.9 * smooth(0, 0.5, day.rain + day.snow), kinds = Object.keys(CALLERS);
            const share = kinds.map((k) => { const { when, of = [1, 1, 1, 1] } = CALLERS[k]; return when(day.elevation) * seasonal(of, year.at) * dry; }), all = share.reduce((a, b) => a + b, 0);
            let pick = rnd() * all, i = 0;
            while (i < kinds.length - 1 && (pick -= share[i]) > 0) i++;
            if (all > 0.05) sound.sing(kinds[i], eye);
            // (One is often answered; then there is none for a good while, no telling how long.)
            until = rnd() < 0.3 ? 0.7 + 2.6 * rnd() : 12 - 45 * Math.log(1 - 0.95 * rnd()) / Math.max(0.5, all);
        },
    };
    sanderlings.onFlush = () => sound.sing('sanderling');
    return sound;
}
