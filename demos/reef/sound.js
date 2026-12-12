// sound.js — what is heard under the water of the reef: the waves from below,
// the crackle of shrimps from every part of the rock, parrotfish at the
// corals by day, fish grumbling in their holes by night, and now and then a
// whale a long way off.
import { random, smooth } from "/lib/nature/noise.js";
import { wanderer } from "/lib/nature/wind.js";

/** Where the shrimps are heard from: the middles of the great rocks. */
const ROCKS = [[-10, -5, 6], [-10, -5, -7], [11, -5, 6], [11, -5, -4], [2.6, -5, -19]];

/** `made`: the sounds choir.js has made at the rate of `ctx`. */
export function createSound({ scene, day, garden, shoals, weather }, ctx, made) {
    const rnd = random(2718), clips = Object.fromEntries(Object.entries(made).map(([name, list]) => [name, list.map((samples) => ctx.createClip(samples, 1))]));
    ctx.setLimiterEnabled(true);
    ctx.setLimiterThreshold(-1);
    ctx.setSpatialPanningModel('HRTF');
    scene.bindAudioListenerToCamera(true);
    ctx.masterGain = 2;

    const out = ctx.createBus(), echo = ctx.createBus();
    ctx.setBusConvolutionImpulse(echo, clips.fathom[0]);
    ctx.setBusConvolutionMix(echo, 1);
    ctx.setBusConvolutionEnabled(echo, true);

    // One sound at a place: `near` is how close (m) it is at its full level. (Sound carries further in water, and from no one side so surely.)
    const place = (pb, [x, y, z], near, sent) => {
        ctx.setPlaybackBus(pb, out);
        ctx.setPlaybackSpatialEnabled(pb, true);
        ctx.setPlaybackSpatialPosition(pb, x, y, z);
        ctx.setPlaybackSpatialRefDistance(pb, near);
        ctx.setPlaybackSpatialMaxDistance(pb, 900);
        ctx.setPlaybackSpatialRolloff(pb, 0.8);
        if (sent) ctx.setPlaybackSend(pb, echo, sent);
        return pb;
    };
    const loop = (id, at, near, sent = 0) => { const pb = place(ctx.playClip(id, 0, true), at, near, sent); ctx.seekPlayback(pb, rnd() * 10); return pb; };
    const deeps = clips.deep.map((id, i) => ({ pb: loop(id, [0, 0, 0], 8), side: i ? 1 : -1, slow: wanderer(rnd, 11) }));
    const laps = [[-3, -2], [3, 1], [0, 4]].map(([x, z], i) => ({ pb: loop(clips.overhead[i % clips.overhead.length], [x, 0, z], 3), x, z, slow: wanderer(rnd, 6) }));
    const shrimps = ROCKS.map((at, i) => ({ pb: loop(clips.snaps[i % clips.snaps.length], at, 5, 0.03), slow: wanderer(rnd, 14) }));
    // (A shower is over all of the surface: heard from over the eye, both ways.)
    const rains = clips.rains.map((id, i) => loop(id, [0, 0, 0], 4));
    const wash = { pb: ctx.playClip(clips.wash[0], 0, true), quick: 0 };
    ctx.setPlaybackBus(wash.pb, out);

    const grazed = garden.colonies.filter((c) => c.kind === 'boulder' || c.kind === 'lumps'), holes = shoals.kinds.soldier?.homes ?? [];
    /** What calls: the share of it by the hour, how long between (s), from where, how loud. */
    const CALLS = {
        crunch: { when: () => smooth(-1, 12, day.elevation), every: [7, 22], near: 1.6, loud: 0.3, sent: 0.03, from: (eye) => close(grazed.map((c) => c.p), eye, 2.5, 11) },
        grunts: { when: () => smooth(2, -6, day.elevation), every: [5, 17], near: 1.8, loud: 0.5, sent: 0.06, from: (eye) => close(holes, eye, 1, 14) },
        moan: { when: () => 0.35 + 0.65 * day.dark, every: [50, 130], near: 120, loud: 0.3, sent: 0.3, from: (eye) => { const a = (rnd() - 0.5) * 2.2; return [eye[0] + 260 * Math.sin(a), -20, eye[2] - 260 * Math.cos(a)]; } },
    };
    const close = (places, eye, least, most) => { const by = places.filter((p) => { const d = Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]); return d > least && d < most; }); return by[Math.floor(rnd() * by.length)]; };
    const next = Object.fromEntries(Object.entries(CALLS).map(([k, c]) => [k, c.every[0] * (0.4 + rnd())]));

    let muted = false, was = null;
    const sound = {
        ctx, out, deeps,
        /** The last to call: { kind, at }. */
        last: null,
        get muted() { return muted; },
        mute(on = !muted) { muted = on; ctx.setBusGain(out, muted ? 0 : 1, 0.4); ctx.setBusGain(echo, muted ? 0 : 1, 0.4); },
        /** Let kind call once, from somewhere it might be. */
        call(kind, eye) {
            const { near, loud, sent, from } = CALLS[kind], at = from(eye), list = clips[kind];
            if (!at) return;
            place(ctx.playClip(list[Math.floor(rnd() * list.length)], loud * (0.6 + 0.4 * rnd()), false), at, near, sent);
            sound.last = { kind, at: [...at] };
        },
        update(dt, eye) {
            const high = smooth(-9, -1, eye[1]);
            for (const { pb, side, slow } of deeps) {
                ctx.setPlaybackSpatialPosition(pb, eye[0] + 5 * side, eye[1] - 3, eye[2]);
                ctx.setPlaybackGain(pb, 0.28 * (1 + 0.3 * slow(dt)), 0.3);
            }
            for (const { pb, x, z, slow } of laps) {
                ctx.setPlaybackSpatialPosition(pb, eye[0] + x, 0, eye[2] + z);
                ctx.setPlaybackGain(pb, (0.16 + 0.4 * high) * Math.max(0.3, 1 + 0.4 * slow(dt)), 0.2);
            }
            // (They are at their loudest as the light goes.)
            const busy = 0.65 + 0.25 * smooth(8, -4, day.elevation) - 0.2 * smooth(-12, -25, day.elevation);
            for (const { pb, slow } of shrimps) ctx.setPlaybackGain(pb, 0.35 * busy * (1 + 0.25 * slow(dt)), 0.3);
            // The nearer the surface, the more of it.
            rains.forEach((pb, i) => {
                ctx.setPlaybackSpatialPosition(pb, eye[0] + (i ? 3 : -3), 0, eye[2] + (i ? -2 : 2));
                ctx.setPlaybackGain(pb, (i ? weather.pour * weather.rain : weather.rain ** 0.7) * (0.5 + 0.5 * high) * 0.7, 0.4);
            });
            // One's own way through it.
            const quick = was && dt > 0 ? Math.min(2, Math.hypot(...eye.map((v, i) => v - was[i])) / dt) : 0;
            was = [...eye];
            wash.quick += (quick - wash.quick) * (1 - Math.exp(-dt / 0.5));
            ctx.setPlaybackGain(wash.pb, 0.5 * Math.min(1, wash.quick) ** 1.5, 0.15);
            for (const [kind, c] of Object.entries(CALLS)) {
                next[kind] -= dt * c.when();
                if (next[kind] > 0) continue;
                next[kind] = c.every[0] + (c.every[1] - c.every[0]) * rnd();
                sound.call(kind, eye);
            }
        },
    };
    return sound;
}
