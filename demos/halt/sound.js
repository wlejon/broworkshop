// sound.js — what is heard at the halt: the rain in the open, on the canopy
// and off its edge; the wind in the grass and the wires; the crossing's bell;
// and the car, from far down the line to the stop of its doors.
import { random, smooth } from "/lib/nature/noise.js";
import { wanderer } from "/lib/nature/wind.js";
import { ROOM } from "/app/platform.js";
import { PLATFORM, lineAt, soilAt } from "/app/land.js";
import { floorAt } from "/app/walls.js";

/** The rails are this long (m), and the pair of wheels on a bogie this far apart; its bogies are this far from its middle. */
const RAIL = 18.3, PAIR = 2.04, BOGIE = 6.35;
/** Who is heard when: by the sun's elevation, how loud, and how near (m) that is. */
const CALLERS = {
    robin: { when: (el) => 0.9 * smooth(-7, 0, el) * smooth(45, 20, el), loud: 0.4, near: 6 },
    blackbird: { when: (el) => 0.8 * smooth(-7, -2, el) * smooth(25, 8, el), loud: 0.4, near: 8 },
    wren: { when: (el) => 0.5 * smooth(0, 6, el), loud: 0.4, near: 5 },
    owl: { when: (el) => 0.5 * smooth(-8, -13, el), loud: 0.3, near: 12 },
    // (From where they are, if they are about; a cow lows in the wet as well.)
    jackdaw: { when: (el) => 0.9 * smooth(1, 5, el), loud: 0.4, near: 12, from: ({ birds }) => { const { node, birds: all } = birds.flocks.jackdaw; return node.visible ? all.map((b) => b.p) : []; } },
    cow: { when: (el) => 0.3 * smooth(-4, 2, el), loud: 0.5, near: 9, wet: true, from: ({ cattle }) => cattle.each.filter((c) => c.node.visible && c.down < 0.5).map((c) => [c.x, 1.4 + c.node.position[1], c.z]) },
};

/** `made`: the sounds choir.js has made at the rate of `ctx`. */
export function createSound({ scene, day, breeze, track, car, service, birches, birds, cattle, roofs }, ctx, made) {
    const rnd = random(5311), clips = Object.fromEntries(Object.entries(made).map(([name, list]) => [name, list.map((samples) => ctx.createClip(samples, 1))]));
    ctx.setLimiterEnabled(true);
    ctx.setLimiterThreshold(-1);
    ctx.setSpatialPanningModel('HRTF');
    scene.bindAudioListenerToCamera(true);
    ctx.masterGain = 2.2;

    const out = ctx.createBus(), echo = ctx.createBus();
    ctx.setBusConvolutionImpulse(echo, ctx.createClip(made.glen[0], 2));
    ctx.setBusConvolutionMix(echo, 1);
    ctx.setBusConvolutionSpread(echo, 1);
    ctx.setBusConvolutionEnabled(echo, true);
    /** One sound at a place: `near` is how close (m) it is at its full level; `far`: it comes through so much air as to be dulled by it. */
    const place = (pb, [x, y, z], near, sent = 0, far = false) => {
        ctx.setPlaybackBus(pb, out);
        ctx.setPlaybackSpatialEnabled(pb, true);
        ctx.setPlaybackSpatialPosition(pb, x, y, z);
        ctx.setPlaybackSpatialRefDistance(pb, near);
        ctx.setPlaybackSpatialMaxDistance(pb, 900);
        ctx.setPlaybackSpatialRolloff(pb, 1);
        if (far) ctx.setPlaybackSpatialAirAbsorption(pb, true);
        if (sent) ctx.setPlaybackSend(pb, echo, sent);
        return pb;
    };
    const loop = (id, at, near, sent, far) => { const pb = place(ctx.playClip(id, 0, true), at, near, sent, far); ctx.seekPlayback(pb, rnd() * 5); return pb; };
    const some = (list) => list[Math.floor(rnd() * list.length)];

    // What is about the ear, and goes with it.
    const airs = [-1, 1].map((side, i) => ({ pb: loop(clips.air[i], [0, 0, 0], 5), side, slow: wanderer(rnd, 10), quick: wanderer(rnd, 1.4) }));
    const grass = { pb: loop(clips.rustle[0], [0, 0, 0], 1.5), quick: wanderer(rnd, 0.7) };
    const rains = [[-6, 3, 0.12], [6, -2, 0.12], [-1.6, -1, 0.15], [1.4, 1.2, 0.10]].map(([x, z, gain], i) => ({ pb: loop(clips.rains[i], [0, 0, 0], Math.hypot(x, z)), x, z, gain }));
    const pours = [[-5, -4], [5, 4]].map(([x, z], i) => ({ pb: loop(clips.pours[i], [0, 0, 0], Math.hypot(x, z)), x, z }));
    // What stays where it is: the waiting room's roofs, its gutter and its eaves; wires, lamps, birches.
    const high = PLATFORM.high + ROOM.tall, front = ROOM.x - ROOM.canopy;
    const tin = [-2, 2].map((z, i) => loop(clips.drum[i], [front + 1, high, ROOM.z + z], 3.2)), slates = loop(clips.slates[0], [ROOM.x + 1.2, high + 0.5, ROOM.z], 2.4);
    const gutter = loop(clips.gutter[0], [ROOM.x - 0.1, PLATFORM.high + 0.2, ROOM.z - ROOM.long / 2 - 0.1], 1.2, 0.05), eaves = [-3, 2.5].map((z, i) => loop(clips.eaves[i], [front, PLATFORM.high, ROOM.z + z], 2, 0.05));
    const wires = track.poles.filter(([, , z]) => Math.abs(z) < 90).map(([x, y, z]) => ({ pb: loop(clips.wires[0], [x, y + 3, z], 2.2), slow: wanderer(rnd, 6) }));
    const hums = [[6.2, PLATFORM.high + 2.6, 8.5], [6.2, PLATFORM.high + 2.6, 17.5]].map((at) => loop(clips.hum[0], at, 0.5));
    const crowns = [[13, 4, 14], [-14, 4, -13]].map((at, i) => ({ pb: loop(clips.crowns[i], at, 5), slow: wanderer(rnd, 3) }));

    // The car: its engine under it, its wheels at either bogie, its brakes.
    const idle = loop(clips.idle[0], [0, 0, 0], 7, 0.05, true), pull = loop(clips.pull[0], [0, 0, 0], 8, 0.06, true), rolls = clips.roll.map((id) => loop(id, [0, 0, 0], 6, 0.03, true)), brakes = loop(clips.brakes[0], [0, 0, 0], 4, 0.05, true);
    const mids = [idle, pull, brakes];
    let revs = 0, load = 0, rub = 0, joints = 0, muted = false, until = 8, second = 0;
    const atCar = (along, y = 0.6) => { const z = car.z + along; return [lineAt(z), y, z]; };
    const once = (clip, gain, at, near, sent = 0.05, far = true) => place(ctx.playClip(clip, gain, false), at, near, sent, far);

    const sound = {
        ctx, out,
        /** The last to be heard once: { kind, at }. */
        last: null,
        get muted() { return muted; },
        mute(on = !muted) { muted = on; ctx.setBusGain(out, muted ? 0 : 1, 0.4); ctx.setBusGain(echo, muted ? 0 : 1, 0.4); },
        update(dt, eye) {
            const ease = (t) => 1 - Math.exp(-dt / t), under = roofs.over(...eye) ? 1 : 0, indoors = under && eye[0] > ROOM.x ? 1 : 0;
            const blows = breeze.strength, over = Math.max(0.5, eye[1] - floorAt(eye[0], eye[2]));
            for (const { pb, side, slow, quick } of airs) {
                ctx.setPlaybackSpatialPosition(pb, eye[0] + 4 * side, eye[1] + 1, eye[2] - 3);
                ctx.setPlaybackGain(pb, 0.045 * blows * (1 - 0.7 * indoors) * Math.max(0.2, 1 + 0.35 * slow(dt) + 0.15 * quick(dt)), 0.2);
            }
            ctx.setPlaybackSpatialPosition(grass.pb, eye[0] + 1, eye[1] - Math.min(1.5, over), eye[2] + 1);
            ctx.setPlaybackGain(grass.pb, 0.10 * soilAt(eye[0], eye[2]) * Math.min(2, blows) * Math.max(0.2, 1 + 0.35 * grass.quick(dt)) / Math.max(1, over), 0.15);
            const { rain, pour } = day;
            for (const [i, { pb, x, z, gain }] of rains.entries()) {
                // (Under a roof what falls close by is out beyond its edge.)
                ctx.setPlaybackSpatialPosition(pb, eye[0] + x * (1 + under), eye[1] - 0.6, eye[2] + z * (1 + under));
                ctx.setPlaybackGain(pb, gain * (under && i > 1 ? 0.15 : 1) * (1 - 0.65 * indoors) * rain ** 0.7 * (0.8 + 0.3 * pour), 0.3);
            }
            for (const { pb, x, z } of pours) {
                ctx.setPlaybackSpatialPosition(pb, eye[0] + x, eye[1] + 1, eye[2] + z);
                // (No more than leaves the car to be heard through it.)
                ctx.setPlaybackGain(pb, 0.16 * pour * (1 - 0.35 * under) * (1 - 0.5 * indoors), 0.5);
            }
            for (const pb of tin) ctx.setPlaybackGain(pb, 0.42 * rain * (0.7 + 0.4 * pour) * (0.65 + 0.35 * under), 0.3);
            ctx.setPlaybackGain(slates, 0.25 * rain * (0.7 + 0.8 * pour) * (0.4 + 0.6 * indoors), 0.3);
            ctx.setPlaybackGain(gutter, 0.35 * rain * (0.5 + pour), 0.6);
            // (A gust shakes more off the edge at once.)
            for (const pb of eaves) ctx.setPlaybackGain(pb, 0.42 * smooth(0.1, 0.8, day.grey) * (0.4 + 0.6 * rain) * (0.7 + 0.5 * Math.min(1.8, blows)), 0.4);
            for (const { pb, slow } of wires) ctx.setPlaybackGain(pb, 0.05 * Math.max(0, blows - 0.3) * Math.max(0, 1 + 0.6 * slow(dt)), 0.4);
            for (const { pb, slow } of crowns) ctx.setPlaybackGain(pb, 0.09 * blows * Math.max(0.2, 1 + 0.4 * slow(dt)), 0.3);
            for (const pb of hums) ctx.setPlaybackGain(pb, 0.10 * smooth(LAMPS, LAMPS - 1, day.elevation), 0.5);
            second += dt;
            if (second > 1) { second -= 1; once(clips.step[Math.floor(day.hour * 3600) & 1], 0.10, [ROOM.x - 0.6, PLATFORM.high + 2.2, ROOM.z], 0.8, 0, false); }

            // The engine turns over as it idles; as it pulls it is heard through it. It is run down before it is stood.
            const here = car.visible ? 1 : 0, v = service.speed, pulls = Math.max(0, service.pull);
            revs += ((0.92 + 0.10 * Math.min(1, v / 3) + 0.9 * pulls * smooth(0, 9, v) + 0.25 * smooth(4, 16, v) * (service.stage === 'coming' ? 1 : 0)) - revs) * ease(0.5);
            load += ((here ? 0.12 + pulls : 0) - load) * ease(0.6);
            for (const pb of mids) ctx.setPlaybackSpatialPosition(pb, ...atCar(pb === brakes ? -5 * car.way : 0.5));
            for (const [i, pb] of rolls.entries()) { ctx.setPlaybackSpatialPosition(pb, ...atCar(i ? BOGIE : -BOGIE, 0.3)); ctx.setPlaybackGain(pb, here * 0.9 * smooth(0, 16, v) ** 1.1, 0.15); ctx.setPlaybackRate(pb, 0.5 + 0.045 * v); }
            ctx.setPlaybackRate(idle, revs);
            ctx.setPlaybackRate(pull, 0.62 * revs);
            ctx.setPlaybackGain(idle, here * 0.55 * (1 - 0.5 * Math.min(1, load)), 0.2);
            ctx.setPlaybackGain(pull, here * 0.75 * Math.max(0, load - 0.1), 0.2);
            // (The blocks cry out only at the last.)
            rub += ((here && service.pull < 0 ? 0.12 + 0.88 * smooth(6, 2.2, v) * smooth(0, 0.5, v) : 0) - rub) * ease(0.15);
            ctx.setPlaybackGain(brakes, 0.30 * rub, 0.08);
            ctx.setPlaybackRate(brakes, 0.94 + 0.02 * v);
            if (here && v > 0.4) for (const b of [-BOGIE, BOGIE]) {
                const was = Math.floor((car.z + b - car.way * v * dt) / RAIL), now = Math.floor((car.z + b) / RAIL);
                if (was === now) continue;
                // (Both pairs go over it, the sooner after one another the faster they go.)
                const gain = 0.5 * smooth(0, 14, v) ** 0.7 + 0.06, at = atCar(b, 0.2);
                once(clips.joint[joints % clips.joint.length], gain, at, 5);
                place(ctx.playClip(clips.joint[(joints + 3) % clips.joint.length], gain * 0.85, false, ctx.currentTime + PAIR / v), at, 5, 0.04, true);
                joints++;
            }
            until -= dt;
            if (until > 0) return;
            const kinds = Object.keys(CALLERS), dry = 1 - smooth(0, 0.4, rain + day.snow), share = kinds.map((k) => CALLERS[k].when(day.elevation) * (CALLERS[k].wet ? 1 : dry)), all = share.reduce((a, b) => a + b, 0);
            if (all > 0.05) {
                let pick = rnd() * all, i = 0;
                while (i < kinds.length - 1 && (pick -= share[i]) > 0) i++;
                sound.sing(kinds[i], eye);
            }
            until = 4 + (6 + 16 * rnd()) / Math.max(0.5, all);
        },
        /** Let kind call once, from where one of them is, or from a birch near the eye. */
        sing(kind, eye) {
            const { from } = CALLERS[kind], own = from?.({ birds, cattle });
            if (own) {
                if (!own.length) return;
                const at = [...some(own)];
                once(some(clips[kind]), CALLERS[kind].loud * (0.6 + 0.4 * rnd()), at, CALLERS[kind].near, 0.12);
                sound.last = { kind, at };
                return;
            }
            const near =birches.stands.filter(([x, , z]) => { const d = Math.hypot(x - eye[0], z - eye[2]); return d > 6 && d < (kind === 'owl' ? 160 : 45); });
            if (!near.length) return;
            const [x, y, z, h] = some(near), { loud, near: full } = CALLERS[kind], at = [x, y + 0.7 * h, z];
            once(some(clips[kind]), loud * (0.6 + 0.4 * rnd()), at, full, 0.1, false);
            sound.last = { kind, at };
        },
    };
    track.crossing.onBeat = () => once(clips.ding[0], 0.5, track.crossing.at, 4, 0.06);
    const doorAt = (along) => [lineAt(car.z) + 1.4, 2, car.z + along];
    service.hears((what) => {
        if (what === 'open' || what === 'shut') for (const along of [-5.15, 5.15]) once(clips[what][0], 0.5, doorAt(along), 2.4, 0.04);
        if (what === 'standing') once(clips.sigh[1], 0.35, atCar(-4), 3);
        if (what === 'going') once(clips.sigh[0], 0.4, atCar(4), 3);
        if (what === 'horn') once(clips.horn[0], 0.5, atCar(9 * car.way, 2), 9, 0.25);
    });
    return sound;
}
const LAMPS = 3;
