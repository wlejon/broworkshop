// waves.js — the waves that are heard one by one, over the surf of sound.js:
// each length of a wave where and when it comes down, and by the ear the wash
// as it runs up the sand. (Drawing back, it sinks in and is hardly heard.)
import { smooth } from "/app/land.js";
import { createFalls } from "/app/falls.js";

/** The gain of the buses all of it goes through. */
export const FULL = 1.8;
/** What sand and the low air over it keep of a sound on its way from `at` to the ear, beside its spreading out: nothing within 20 m. */
export const carried = (eye, [x, , z]) => (20 / Math.max(20, Math.hypot(x - eye[0], z - eye[2]))) ** 0.9;

/** The washes, m along the shore from the ear; how many lengths of wave are heard at once; how loud it all is beside the surf. */
const WASHES = [-9, 0.5, 10], MOST = 26, LOUD = 1.12;

/** `clips`: heavy and light (falls), fizz, cove; `rnd`: the sound's. Gives { fallen, update(dt, eye), mute(on) }. */
export function createWaves(ctx, clips, sea, rnd) {
    const out = ctx.createBus(), echo = ctx.createBus();
    ctx.setBusConvolutionImpulse(echo, clips.cove[0]);
    ctx.setBusConvolutionMix(echo, 1);
    ctx.setBusConvolutionSpread(echo, 1);
    ctx.setBusConvolutionEnabled(echo, true);
    for (const bus of [out, echo]) ctx.setBusGain(bus, FULL);
    // (A fall is heavy, but it is no thunder.)
    for (const bus of [out, echo]) for (const [hz, q, gain] of [[70, 0.6, -12], [140, 1, -5]]) {
        const slot = ctx.allocateBusFilterSlot(bus);
        ctx.setBusFilterType(bus, slot, 'peaking');
        ctx.setBusFilterFrequency(bus, slot, hz);
        ctx.setBusFilterQ(bus, slot, q);
        ctx.setBusFilterGain(bus, slot, gain);
        ctx.setBusFilterEnabled(bus, slot, true);
    }
    // At a place, through the air between; `near` is how close (m) it is at its full level.
    const place = (pb, [x, y, z], near, rolloff, sent) => {
        ctx.setPlaybackBus(pb, out);
        ctx.setPlaybackSpatialEnabled(pb, true);
        ctx.setPlaybackSpatialPosition(pb, x, y, z);
        ctx.setPlaybackSpatialRefDistance(pb, near);
        ctx.setPlaybackSpatialMaxDistance(pb, 900);
        ctx.setPlaybackSpatialRolloff(pb, rolloff);
        ctx.setPlaybackSpatialAirAbsorption(pb, true);
        if (sent) ctx.setPlaybackSend(pb, echo, sent);
        return pb;
    };
    const loop = (id, at, near, sent) => {
        const pb = place(ctx.playClip(id, 0, true), at, near, 1, sent);
        ctx.seekPlayback(pb, rnd() * 10);  // no two of a loop in step
        return pb;
    };
    const washes = WASHES.map((off, i) => ({ off, run: loop(clips.fizz[i % 3], [off, 0.05, 0], 2.2, 0.03), edge: NaN, up: 0 }));
    const gather = createFalls(), falling = [], played = new Map();
    let time = 0, ear = [0, 0, 0];
    const waves = {
        /** Lengths of wave heard to fall so far. */
        fallen: 0,
        mute(on) { for (const bus of [out, echo]) ctx.setBusGain(bus, on ? 0 : FULL, 0.4); },
        /** A length of wave comes down: { x, z, tall, wide }. */
        fall({ x, z, tall, wide }) {
            while (falling.length && !ctx.isClipPlaying(falling[0])) falling.shift();
            if (falling.length >= MOST && tall < 0.7) return;
            const heavy = smooth(0.45, 1.05, tall), kind = heavy > 0.35 + 0.3 * rnd() ? clips.heavy : clips.light;
            // (The one heard longest ago, or nearly: one over itself a moment later rings hollow.)
            const rested = [...kind].sort((a, b) => (played.get(a) ?? -1) - (played.get(b) ?? -1)), clip = rested[Math.floor(rnd() * Math.min(2, rested.length))];
            if (time - (played.get(clip) ?? -9) < 0.6) return;
            played.set(clip, time);
            const at = [x, 0.3, z], loud = LOUD * 7 * tall ** 2.2 * (0.5 + 0.5 * wide) * (0.75 + 0.5 * rnd()) * carried(ear, at);
            const pb = place(ctx.playClip(clip, loud, false), at, 5, 1.1, 0.26);
            ctx.setPlaybackSpatialPropagationDelay(pb, true);
            ctx.setPlaybackRate(pb, (1.2 - 0.28 * heavy) * (0.92 + 0.16 * rnd()));
            falling.push(pb);
            waves.fallen++;
        },
        update(dt, eye) {
            const ease = (t) => 1 - Math.exp(-dt / t), shut = (v) => v * smooth(0.03, 0.5, v);
            time += dt; ear = eye;
            for (const w of gather(time, sea.fallen())) waves.fall(w);
            for (const w of washes) {
                const x = eye[0] + w.off, edge = sea.edgeAt(x);
                if (Number.isNaN(w.edge)) w.edge = edge;
                const was = w.edge; w.edge += (edge - w.edge) * ease(0.3);
                const pace = (w.edge - was) / Math.max(dt, 1e-3);
                w.up += (Math.min(1.4, Math.max(0, pace) * 0.75) - w.up) * ease(pace > 0 ? 0.2 : 0.7);
                ctx.setPlaybackSpatialPosition(w.run, x, 0.05, w.edge - 0.4);
                ctx.setPlaybackGain(w.run, LOUD * 0.4 * shut(w.up), 0.15);
            }
        },
    };
    return waves;
}
