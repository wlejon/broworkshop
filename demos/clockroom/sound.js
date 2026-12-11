// sound.js — what is heard in the room: every clock beating where it stands,
// in its own time and its own case; the hours struck, no two clocks quite
// together; and the lane through the glass.
import { random, smooth } from "/lib/nature/noise.js";
import { wanderer } from "/lib/nature/wind.js";
import { ROOM, WINDOW } from "/app/shell.js";

/** How loud each kind beats, and between one stroke of the hour and the next (s), how loud they are. */
const BEATS = { great: 0.55, deep: 0.30, plain: 0.22, light: 0.18, stone: 0.16, skeleton: 0.2, watch: 0.05 };
const STRIKES = { bell: { every: 2.1, loud: 0.65 }, gong: { every: 1.7, loud: 0.5 }, cuckoo: { every: 1.1, loud: 0.4 } };

/** `made`: the sounds choir.js has made at the rate of `ctx`. */
export function createSound({ scene, day, works }, ctx, made) {
    const rnd = random(5040), clips = Object.fromEntries(Object.entries(made).map(([name, list]) => [name, list.map((samples) => ctx.createClip(samples, 1))]));
    ctx.setLimiterEnabled(true);
    ctx.setLimiterThreshold(-1);
    ctx.setSpatialPanningModel('HRTF');
    scene.bindAudioListenerToCamera(true);
    ctx.masterGain = 2;

    const out = ctx.createBus(), echo = ctx.createBus();
    ctx.setBusConvolutionImpulse(echo, clips.chamber[0]);
    ctx.setBusConvolutionMix(echo, 1);
    ctx.setBusConvolutionEnabled(echo, true);

    /** One sound at a place in the room: `near` is how close (m) it is at its full level. */
    const place = (pb, [x, y, z], near, sent) => {
        ctx.setPlaybackBus(pb, out);
        ctx.setPlaybackSpatialEnabled(pb, true);
        ctx.setPlaybackSpatialPosition(pb, x, y, z);
        ctx.setPlaybackSpatialRefDistance(pb, near);
        ctx.setPlaybackSpatialMaxDistance(pb, 60);
        ctx.setPlaybackSpatialRolloff(pb, 1);
        if (sent) ctx.setPlaybackSend(pb, echo, sent);
        return pb;
    };
    const some = (list) => list[Math.floor(rnd() * list.length)];
    // (What ticks five times a second goes round by itself.)
    for (const [i, c] of works.clocks.filter((c) => c.voice === 'watch').entries()) {
        const pb = place(ctx.playClip(clips.watch[i % clips.watch.length], BEATS.watch, true), c.at, 0.3, 0.03);
        ctx.seekPlayback(pb, c.phase * 0.4);
    }
    const pane = [(WINDOW.x0 + WINDOW.x1) / 2, 1.6, ROOM.front], lane = { pb: place(ctx.playClip(clips.lane[0], 0, true), pane, 1.6, 0), slow: wanderer(rnd, 9) };

    /** What is still to be struck: { clock, left, wait (s to the next) }. */
    const striking = [];
    works.onBeat = (c, odd) => {
        if (c.voice === 'watch' || !clips[c.voice]) return;
        const list = clips[c.voice], k = 2 * Math.floor(rnd() * list.length / 2) + (odd ? 1 : 0);
        place(ctx.playClip(list[k], BEATS[c.voice] * (0.9 + 0.2 * rnd()), false), c.at, 1.0, 0.16);
    };
    works.onStrike = (clock, n) => { striking.push({ clock, left: n, wait: 0.35 }); clock.call?.(n); };

    let muted = false, bird = 6, creak = 40;
    const sound = {
        ctx, out, striking,
        /** The last to be struck or to sound: { kind, at }. */
        last: null,
        get muted() { return muted; },
        mute(on = !muted) { muted = on; ctx.setBusGain(out, muted ? 0 : 1, 0.4); ctx.setBusGain(echo, muted ? 0 : 1, 0.4); },
        update(dt) {
            for (let i = striking.length - 1; i >= 0; i--) {
                const s = striking[i];
                s.wait -= dt;
                if (s.wait > 0) continue;
                const { every, loud } = STRIKES[s.clock.chime];
                place(ctx.playClip(some(clips[s.clock.chime]), loud, false), s.clock.at, 0.9, 0.22);
                sound.last = { kind: s.clock.chime, at: s.clock.at };
                s.wait += every;
                if (--s.left === 0) striking.splice(i, 1);
            }
            const light = smooth(-3, 6, day.elevation);
            ctx.setPlaybackGain(lane.pb, (0.035 + 0.05 * light) * (1 + 0.3 * lane.slow(dt)), 0.4);
            // By day a bird in the lane; and once in a while the wood of the room gives.
            bird -= dt * light;
            if (bird <= 0) { bird = 9 + 26 * rnd(); place(ctx.playClip(some(clips.bird), 0.10 * (0.6 + 0.4 * rnd()), false), [pane[0] + 6 * (rnd() - 0.5), 4, ROOM.front - 7], 3, 0.02); }
            creak -= dt;
            if (creak <= 0) { creak = 50 + 110 * rnd(); place(ctx.playClip(some(clips.creak), 0.10, false), [(rnd() - 0.5) * 2 * ROOM.x, rnd() < 0.5 ? 0.1 : ROOM.high, (rnd() - 0.5) * 3], 0.8, 0.2); }
        },
    };
    return sound;
}
