// sound.js — what is heard in the valley, each from its place and by the hour
// and the weather: the stream, the air, the rain, birds, crickets and an owl;
// and of what has been made here, its fires, its birds, whoever plays, and its
// machines (machines.js).
// The sounds are lib/nature's (choir.js) and tunes.js's, made while the valley
// already goes on: it is silent for its first seconds.
import { rehearse } from "/lib/nature/choir.js";
import { random, smooth } from "/lib/nature/noise.js";
import { wanderer } from "/lib/nature/wind.js";
import { createMachines } from "/app/sounds/machines.js";
import { motionsOf } from "/app/sounds/motions.js";
import { NOISES } from "/app/world/spells.js";

const CRICKETS = 5, TUNES = { lute: 3, fiddle: 2, drum: 1, organ: 2, band: 2, piano: 1, musicbox: 1 };
/** Who sings, how much at the hour `h` (0 to 24), and how loud one is. */
const SINGERS = {
    willowWarbler: { when: (h) => smooth(7, 9, h) * smooth(18, 15, h), loud: 0.8 },
    chaffinch: { when: (h) => smooth(6.5, 8, h) * smooth(19, 16, h), loud: 0.8 },
    wren: { when: (h) => 0.7 * smooth(5.5, 6.5, h) * smooth(20, 18, h), loud: 0.8 },
    blackbird: { when: (h) => smooth(4.5, 5.3, h) * smooth(9, 7, h) + 1.4 * smooth(17, 19, h) * smooth(21.3, 20.3, h), loud: 1 },
    robin: { when: (h) => 0.8 * smooth(4.6, 5.5, h) * smooth(9, 7, h) + smooth(17.5, 19.5, h) * smooth(21.5, 20.5, h), loud: 0.8 },
    owl: { when: (h) => 0.8 * Math.max(smooth(21, 22, h), smooth(4.5, 3.5, h)), loud: 1.3 },
};
const SOUNDS = {
    run: [['flow', 13, { seconds: 17 }], ['flow', 14, { seconds: 13, low: 450, high: 2800 }]],
    dull: [['air', 21, { seconds: 19, low: 160, high: 620 }]],
    bright: [['air', 24, { seconds: 21, low: 320, high: 1700 }]],
    rustle: [['air', 23, { low: 1800, high: 5200 }]],
    rains: [['hush', 31], ['patter', 33]],
    pours: [['patter', 36, { seconds: 11, drops: 14000, most: 1.1, soft: 0.005, bright: 0.2 }]],
    blaze: [['blaze', 61, { seconds: 23 }]],
    crackle: [['crackle', 63, { seconds: 27, ticks: 15 }]],
    breath: [['breath', 1]],
    crickets: Array.from({ length: CRICKETS }, (_, i) => ['cricket', 300 + i, { hz: 4200 + 150 * i, chirps: 1.9 + 0.17 * i }]),
    ...Object.fromEntries([...Object.keys(SINGERS), 'jackdaw', 'gull'].map((kind, k) => [kind, [1, 2, 3].map((i) => ['song', kind, 50 * k + i])])),
    ...Object.fromEntries([...new Set(['cast', 'thunder', 'stars', 'rise', ...Object.keys(NOISES)])].map((voice) => [voice, [1, 2].map((i) => [voice, i])])),
    hum: [['hum', 1]],
    ...Object.fromEntries(Object.entries(TUNES).map(([kind, many]) => [kind, Array.from({ length: many }, (_, i) => ['tune', kind, i + 1])])),
};

/** The sound of `place` (place.js), or of nothing until it is made: { update(dt), hush(level), mute(), muted, heard }. */
export function createSound(place) {
    let here = place;
    const { scene } = place, ctx = new AudioContext(), rnd = random(4177), any = (list) => list[Math.floor(rnd() * list.length)];
    const out = ctx.createBus();
    let clips = null, muted = false, hushed = 1, until = 3, water = [], air = null, rains = [], crickets = [];
    const wide = wanderer(rnd, 9), quick = wanderer(rnd, 1.3);
    ctx.setLimiterEnabled(true);
    ctx.setLimiterThreshold(-1);
    ctx.setSpatialPanningModel('HRTF');
    scene.bindAudioListenerToCamera(true);
    ctx.setBusGain(out, 0);

    const at3 = (pb, [x, y, z]) => ctx.setPlaybackSpatialPosition(pb, x, y, z);
    /** A clip played from a place; `near` is how close, m, it is at its full level. */
    const from = (id, gain, at, near, loops) => {
        const pb = ctx.playClip(id, gain, loops);
        ctx.setPlaybackBus(pb, out);
        ctx.setPlaybackSpatialEnabled(pb, true);
        at3(pb, at);
        ctx.setPlaybackSpatialRefDistance(pb, near);
        ctx.setPlaybackSpatialMaxDistance(pb, 600);
        ctx.setPlaybackSpatialRolloff(pb, 1);
        // (No two of a loop in step.)
        if (loops) ctx.seekPlayback(pb, rnd() * 8);
        return pb;
    };
    const loop = (id, at, near) => ({ pb: from(id, 0, at, near, true), gain: 0 });
    /** Its gain, told only when it is another. */
    const to = (voice, gain, s = 0.3) => { if (Math.abs(gain - voice.gain) > 0.004 || (gain === 0) !== (voice.gain === 0)) ctx.setPlaybackGain(voice.pb, voice.gain = gain, s); };

    /** What a thing made here is heard by: { key: [its clip, how near, its gain, where, seconds to come or go] }, of those there now. */
    const heardOf = (body, me) => {
        const found = {}, { beast } = body.home.recipe;
        body.airs.forEach((a, i) => {
            if (a.kind === 'veil' && a.burns > 0.02) found[`veil${i}`] = [clips.hum[0], 1.5, 0.35 * a.burns, a.foot, 0.4, 0.6];
            if (a.kind === 'water' && a.burns > 0.02) found[`water${i}`] = [clips.run[i % 2], 1 + a.wide, Math.min(0.8, 0.25 + 0.5 * a.tall) * a.burns, a.foot, 0.4];
            if (a.kind !== 'fire' || a.burns < 0.02) return;
            const size = Math.sqrt(a.wide * a.tall);
            if (a.way) found[`breath${i}`] = [clips.breath[0], 3 + size, 1.1 * a.burns, a.foot, 0.12];
            else if (size > 0.06) {
                found[`blaze${i}`] = [clips.blaze[0], 0.7 + 0.6 * size, Math.min(1.2, 0.55 * size) * a.burns, a.foot, 0.3];
                found[`crackle${i}`] = [clips.crackle[0], 1, Math.min(0.9, 0.9 * size) * a.burns, a.foot, 0.3];
            }
        });
        for (const [key, { clip, near, gain, at, s, rate }] of Object.entries(machines.of(body, me))) found[key] = [clip, near, gain, at, s, rate];
        // (One player keeps to one tune, by its name.)
        const plays = me?.plays?.tune ?? (beast?.plays && me?.pose === 'play' ? beast.plays : null);
        if (plays) { const all = clips[plays], high = me.plays ? 0.5 * (body.box?.[4] ?? 2) : 1.1; found.tune = [all[[...body.home.id].reduce((s, c) => s + c.charCodeAt(0), 0) % all.length], me.plays ? 4 : 3, 0.55 * (me.plays?.loud ?? 1), [body.at[0], body.at[1] + high, body.at[2]], 0.4]; }
        return found;
    };
    const made = new Map();
    const follow = (states) => {
        const now = new Set();
        for (const [id, { body }] of here.things.shown) {
            const me = states[id];
            if (!body || !me || me.shown === false) continue;
            for (const { clip, gain, at, rate } of machines.hit(body, me)) ctx.setPlaybackRate(from(clip, gain, at, 2.5, false), rate);
            const moves = motionsOf(body, me, here.land), found = heardOf(body, me);
            for (const { voice, near, gain, at, rate } of moves.once) ctx.setPlaybackRate(from(any(clips[voice]), gain, at, near, false), rate * (0.97 + 0.06 * rnd()));
            for (const [key, { voice, near, gain, at, s, rate }] of Object.entries(moves.loops)) found[key] = [voice === 'drips' ? clips.rains[1] : clips[voice][0], near, gain, at, s, rate];
            for (const [key, [clip, near, gain, at, s, rate]] of Object.entries(found)) {
                const own = `${id} ${key}`;
                now.add(own);
                if (!made.has(own)) made.set(own, { ...loop(clip, at, near), s });
                const v = made.get(own);
                at3(v.pb, at);
                to(v, gain, v.s);
                if (rate && Math.abs(rate - (v.rate ?? 1)) > 0.002) ctx.setPlaybackRate(v.pb, v.rate = rate);
            }
            // A bird calls now and then, the large ones as crows and gulls do.
            if (body.home.recipe.bird && (body.calls = (body.calls ?? 4 + 20 * rnd()) - last) < 0) {
                const { span } = body.home.recipe.bird;
                body.calls = 9 + 30 * rnd();
                from(any(clips[span > 1.1 ? 'gull' : span > 0.5 ? 'jackdaw' : 'chaffinch']), 0.7, body.at, 6, false);
            }
        }
        // Spells, each once, and what holds or shields as long as it does.
        for (const { voice, at, gain, near, rate } of here.spells?.heard() ?? []) { const pb = from(any(clips[voice]), gain, at, near, false); ctx.setPlaybackRate(pb, rate * (0.94 + 0.12 * rnd())); }
        for (const { id, at, gain, rate } of here.spells?.hums ?? []) {
            now.add(id);
            if (!made.has(id)) { const v = { ...loop(clips.hum[0], at, 2.5), s: 0.2 }; ctx.setPlaybackRate(v.pb, rate); made.set(id, v); }
            at3(made.get(id).pb, at);
            to(made.get(id), gain, 0.2);
        }
        // What oneself slides down on: the chute under one, or the wheel on its wire; and the air.
        const slides = here.hands?.self.slides;
        if (slides) for (const [key, clip, gain, rate] of [['slid air', clips.bright[0], 0.5 * (slides.fast / 12) ** 1.5, 0.8 + 0.02 * slides.fast], ['slid on', clips[slides.wire ? 'hum' : 'dull'][0], Math.min(0.8, 0.1 + 0.06 * slides.fast), slides.wire ? 1.2 + 0.08 * slides.fast : 1.4]]) {
            const at = [here.cam.eye[0], here.cam.eye[1] - 0.5, here.cam.eye[2]];
            now.add(key);
            if (!made.has(key)) made.set(key, { ...loop(clip, at, 2), s: 0.15 });
            at3(made.get(key).pb, at);
            to(made.get(key), gain, 0.15);
            ctx.setPlaybackRate(made.get(key).pb, rate);
        }
        // (What is heard no more is let go of once it has died away.)
        for (const [own, v] of made) if (!now.has(own)) { to(v, 0, v.s); if ((v.gone = (v.gone ?? 0) + last) > 2) { ctx.stopPlayback(v.pb); made.delete(own); } } else v.gone = 0;
    };
    let last = 0;

    const begin = (made) => {
        clips = Object.fromEntries(Object.entries(made).map(([name, list]) => [name, list.map((samples) => ctx.createClip(samples, 1))]));
        const far = [0, -500, 0];
        water = Array.from({ length: 7 }, (_, i) => loop(clips.run[i % 2], far, 1.4));
        air = { dull: loop(clips.dull[0], far, 20), bright: loop(clips.bright[0], far, 20), grass: loop(clips.rustle[0], far, 1.5) };
        rains = [[clips.rains[0], -6, 3, 0.3], [clips.rains[1], 1.6, -1, 0.24], [clips.pours[0], 4, 4, 0]].map(([id, x, z, gain]) => ({ ...loop(id, far, Math.hypot(x, z)), x, z, full: gain }));
        crickets = clips.crickets.map((id) => ({ ...loop(id, far, 1.5), at: null }));
        ctx.setBusGain(out, muted ? 0 : 2.4 * hushed, 2);
    };
    const singer = new URL('./singer.js', import.meta.url), machines = createMachines(ctx, singer);
    const ready = rehearse(ctx.sampleRate, SOUNDS, { singer, workers: 2 }).then(begin).then(() => machines.begin());

    return {
        ctx, ready, machines,
        get muted() { return muted; },
        /** What made things are heard by now, by the thing and which of its sounds. */
        get heard() { return [...made].filter(([, v]) => v.gain > 0).map(([own]) => own); },
        mute(on = !muted) { muted = on; ctx.setBusGain(out, muted || !clips ? 0 : 2.4 * hushed, 0.4); },
        /** Quieter, to `level` of what it is, while somebody speaks or is listened to. */
        hush(level) { if (level === hushed) return; hushed = level; if (!muted && clips) ctx.setBusGain(out, 2.4 * level, 0.25); },
        /** dt s on in `at`, the valley or its chamber: `world` as it is now, its `things` as they are drawn, the breeze `strength` about 0 to 2. */
        update(dt, world, strength, at = place) {
            if (at !== here) { here.scene.bindAudioListenerToCamera(false); at.scene.bindAudioListenerToCamera(true); here = at; }
            if (!clips) return;
            last = dt;
            if (here.chamber) {
                // (Of all the valley's own only the rain, if it was asked for, so that what is made is heard by itself.)
                const { eye } = here.cam, { rain = 0, pour = 0 } = world.sky;
                for (const v of [...water, ...crickets, ...Object.values(air)]) to(v, 0);
                rains.forEach((v, i) => { at3(v.pb, [eye[0] + v.x, eye[1] - 0.4, eye[2] + v.z]); to(v, i < 2 ? v.full * Math.min(1, rain) ** 0.7 : 0.5 * pour); });
                follow(world.things);
                return;
            }
            const { land, cam: { eye } } = place, h = world.time / 3600 % 24, { rain = 0, pour = 0, snow = 0, lying = 0, cold = 0 } = world.sky, down = Math.max(0, land.landAt(eye[0], eye[2]));
            // The stream, from along it: nearest where one stands, farther apart up and down it.
            water.forEach((v, i) => { const k = i - 3, z = eye[2] + Math.sign(k) * 4.5 * Math.abs(k) ** 1.7, x = land.middle(z); at3(v.pb, [x, 0, z]); to(v, 0.3 + 0.12 * Math.abs(k)); });
            const s = Math.min(1.8, Math.max(0.05, strength * (1 + 0.35 * wide(dt) + 0.12 * quick(dt)))), k = smooth(0.4, 1.5, s);
            for (const [v, gain] of [[air.dull, 0.3 * s * (1 - 0.5 * k)], [air.bright, 0.22 * s * k]]) { at3(v.pb, [eye[0] + 14, down + 9, eye[2] - 14]); to(v, gain, 0.2); }
            at3(air.grass.pb, [eye[0] + 1, down, eye[2] + 1]);
            to(air.grass, 0.14 * s * (1 - 0.7 * lying) / Math.max(1, eye[1] - down), 0.2);
            rains.forEach((v, i) => { at3(v.pb, [eye[0] + v.x, eye[1] - 0.4, eye[2] + v.z]); to(v, i < 2 ? v.full * Math.min(1, rain) ** 0.7 * (1 + 0.8 * pour) : 0.5 * pour); });
            // Crickets in the grass about one, on warm nights; one left behind is let go of.
            const dry = 1 - 0.9 * smooth(0, 0.5, rain + snow), dusk = Math.max(smooth(18.5, 20.5, h), smooth(5.5, 4, h)) * (1 - cold);
            for (const c of crickets) {
                if (!c.at || Math.hypot(c.at[0] - eye[0], c.at[2] - eye[2]) > 25) { const a = TAU * rnd(), r = 4 + 12 * rnd(), x = eye[0] + r * Math.cos(a), z = eye[2] + r * Math.sin(a); c.at = [x, Math.max(0, land.landAt(x, z)) + 0.05, z]; at3(c.pb, c.at); }
                to(c, 0.4 * dry * dusk);
            }
            follow(world.things);
            // Birds, one after another, from somewhere about.
            if ((until -= dt) > 0) return;
            const kinds = Object.keys(SINGERS), share = kinds.map((kind) => SINGERS[kind].when(h) * dry * (1 - 0.8 * cold)), all = share.reduce((a, b) => a + b, 0);
            let pick = rnd() * all, i = 0;
            while (i < kinds.length - 1 && (pick -= share[i]) > 0) i++;
            if (all > 0.05) { const a = TAU * rnd(), r = 18 + 35 * rnd(), x = eye[0] + r * Math.cos(a), z = eye[2] + r * Math.sin(a); from(any(clips[kinds[i]]), SINGERS[kinds[i]].loud * (0.7 + 0.3 * rnd()), [x, Math.max(0, land.landAt(x, z)) + 4, z], 9, false); }
            until = 2.5 + (6 + 10 * rnd()) / Math.max(0.5, all);
        },
    };
}
const TAU = 2 * Math.PI;
