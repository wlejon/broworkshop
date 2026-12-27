// sound.js — what is heard by the creek: choir.js's sounds, each from its
// place in the glen, heard from the camera, by the hour and the wind.
import { BOULDERS } from "/app/stones.js";
import { wanderer } from "/lib/nature/wind.js";
import { seasonal } from "/lib/nature/year.js";
import { random, smooth, middle, halfWidth, pastEdge, landAt, soilAt } from "/app/land.js";

// Who sings when: the share of their singing by the sun's elevation, and of
// that in spring, summer, autumn and winter; and the level of one at 10 m.
const SINGERS = {
    willowWarbler: { when: (el) => smooth(4, 12, el), of: [1.2, 0.7, 0, 0], loud: 0.8 },
    chaffinch: { when: (el) => smooth(6, 14, el), of: [1.2, 0.7, 0.1, 0], loud: 0.8 },
    wren: { when: (el) => 0.7 * smooth(0, 8, el), of: [1.1, 0.8, 0.8, 0.4], loud: 0.4 },
    blackbird: { when: (el) => 0.35 * smooth(0, 8, el) + 1.6 * smooth(-6.5, -3, el) * smooth(12, 3, el), of: [1.2, 0.8, 0.1, 0], loud: 1 },
    // (It sings the winter through.)
    robin: { when: (el) => 0.35 * smooth(2, 10, el) + 1.2 * smooth(-7.5, -3, el) * smooth(14, 4, el), of: [0.8, 0.3, 1.2, 0.7], loud: 0.8 },
    owl: { when: (el) => 0.9 * smooth(-5, -9, el), of: [0.7, 0.4, 1.1, 1], loud: 1.4 },
    // (These call from where one is flying.)
    swallow: { when: (el, warm) => (warm > 0.4 ? 0.9 * smooth(1, 4, el) : 0), loud: 0.5, near: 4, flies: true },
    buzzard: { when: (el) => 0.22 * smooth(5, 12, el), loud: 0.5, near: 14, flies: true },
    // (Heard as they take off.)
    dipper: { when: () => 0, loud: 0.45, near: 4 },
    heron: { when: () => 0, loud: 0.5, near: 5 },
    // (From wherever the flock is.)
    goldfinch: { when: (el) => 0.6 * smooth(2, 6, el), loud: 0.35, near: 5 },
    hind: { when: () => 0, loud: 0.7, near: 12 },
    // (As they go over.)
    goose: { when: () => 0, loud: 0.6, near: 30 },
    // (It roars in autumn, as the light goes and in the dark, and hardly by day.)
    stag: { when: (el) => 0.12 * smooth(6, -2, el) + 0.75 * smooth(-12, -4, el) * smooth(12, 3, el), of: [0, 0, 1, 0], loud: 1, near: 16 },
};

/** `made`: the sounds choir.js has made at the rate of `ctx`. */
export function createSound({ scene, day, year, weather, breeze, fire, birds, dipper, heron, finches, geese, deer, stirs, birches }, ctx, made) {
    const goers = { dipper, heron, goldfinch: finches };
    const mouth = (d) => [d.x, d.high + 1.5, d.z];
    const rnd = random(4177);
    const clips = Object.fromEntries(Object.entries(made).map(([name, list]) => [name, list.map((samples) => ctx.createClip(samples, 1))]));
    ctx.setLimiterEnabled(true);
    ctx.setLimiterThreshold(-1);
    ctx.setSpatialPanningModel('HRTF');
    scene.bindAudioListenerToCamera(true);

    ctx.masterGain = 1.6;

    const out = ctx.createBus(), echo = ctx.createBus();
    ctx.setBusConvolutionImpulse(echo, ctx.createClip(made.glen[0], 2));
    ctx.setBusConvolutionMix(echo, 1);
    ctx.setBusConvolutionSpread(echo, 1);
    ctx.setBusConvolutionEnabled(echo, true);

    /** How much of kind's singing there is at this hour and time of the year. */
    const sings = (kind) => { const { when, of = [1, 1, 1, 1] } = SINGERS[kind]; return when(day.elevation, day.warm) * seasonal(of, year.at); };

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
        ctx.seekPlayback(pb, rnd() * 12);  // no two of a loop in step
        return pb;
    };

    // The stream, a tame one: water flowing all along it, thinner spaced as it
    // goes off up and down the glen, and lighter and quicker round the
    // boulders that stand in its way.
    // (It holds its strength: made to swell, it is heard as waves on a beach.)
    const water = [], full = [], run = (id, gain, at, near) => { water.push(loop(id, gain, at, near)); full.push(gain); };
    let iced = 0;
    for (const [side, z, size] of BOULDERS) {
        const x = middle(z) + side;
        if (landAt(x, z) < 0) run(clips.round[water.length % 3], 0.1 + 0.34 * size, [x, 0, z + size], 0.8);
    }
    for (let i = -6; i <= 6; i++) {
        const z = Math.sign(i) * 3.4 * Math.abs(i) ** 1.8 + 1.2, x = middle(z) + 0.5 * halfWidth(z) * (rnd() * 2 - 1);
        run(clips.run[(i + 6) % 4], 0.3 + 0.07 * Math.abs(i), [x, 0, z], 1.1);
    }
    // (Down the glen it is a murmur: the air has its highs, and the hillsides send it back.)
    for (const pb of water) { ctx.setPlaybackSpatialAirAbsorption(pb, true); ctx.setPlaybackSend(pb, echo, 0.08); }

    // The air: in the spruces of either side, dull when it is light and
    // brighter as it freshens, and the grass about the eye. Each stand of
    // trees stirs in its own time besides the breeze's.
    const winds = [-1, 1].flatMap((side) => [-38, 27].map((z, i) => {
        const x = middle(z) + side * (41 + 9 * rnd()), at = [x, landAt(x, z) + 9, z];
        return { pb: loop(clips.dull[i], 0, at, 22), top: loop(clips.bright[i], 0, at, 22), at, gain: 0.23, slow: wanderer(rnd, 11 + 8 * rnd()), quick: wanderer(rnd, 1.6 + rnd()) };
    }));
    const grass = { pb: loop(clips.rustle[0], 0, [0, 0, 0], 1.5), gain: 0.16, quick: wanderer(rnd, 0.7) };

    // The birches' leaves, of the three nearest: one left behind is let go of
    // for one that is nearer.
    const crowns = clips.crowns.map((id, i) => ({ pb: loop(id, 0, [0, -500, 0], 3), drips: loop(clips.dripping[i], 0, [0, -500, 0], 3), tree: null, gain: 0.3, quick: wanderer(rnd, 1.1) }));
    const away = (t, eye) => Math.hypot(t[0] - eye[0], t[2] - eye[2]);

    // The rain, about the ear wherever it goes: its hush from all sides, its
    // patter close to either hand.
    const rains = [[-6, 3, 0.24], [6, -2, 0.24], [-1.6, -1, 0.2], [1.4, 1.2, 0.12], [0.4, -2, 0.12]]
        .map(([x, z, gain], i) => ({ pb: loop(clips.rains[i], 0, [0, 0, 0], Math.hypot(x, z)), x, z, gain }));
    // The roar of it pouring, over the whole glen.
    const pours = [[-5, -4], [5, 4]].map(([x, z], i) => ({ pb: loop(clips.pours[i], 0, [0, 0, 0], Math.hypot(x, z)), x, z }));

    // The fire: its flames, its wood, which is livelier the hotter it burns,
    // and the sticks that crack in it.
    const embers = [(heat) => 0.2 + 0.1 * heat, (heat) => 0.6 + 0.3 * heat, (heat) => 0.7 * smooth(0.25, 1, heat)]
        .map((gain, i) => ({ pb: loop(clips.embers[i], 0, fire.foot, 1), gain }));
    const hiss = loop(clips.hiss[0], 0, fire.foot, 1), any = (list) => list[Math.floor(rnd() * list.length)];
    fire.onCrack = (hard) => place(ctx.playClip(any(clips.cracks), 0.5 * hard, false), fire.foot, 1, 0.03);

    // A trout that rises, the heron's bill and feet.
    stirs.onStir = (at, hard) => place(ctx.playClip(any(clips.plashes),0.3 * hard * hard, false), at, 1.5, 0.03);

    // Crickets in the turf by the stream, each where it sits.
    const crickets = [];
    for (let i = 0; i < 400 && crickets.length < clips.crickets.length; i++) {
        const z = (rnd() - 0.5) * 44, x = middle(z) + (rnd() - 0.5) * 30;
        if (pastEdge(x, z) < 1.5 || soilAt(x, z) < 0.8) continue;
        crickets.push({ pb: loop(clips.crickets[crickets.length], 0, [x, landAt(x, z) + 0.05, z], 1.5), from: 1 - 9 * rnd(), gain: 0.5 + 0.3 * rnd() });
    }

    const songs = Object.fromEntries(Object.keys(SINGERS).map((kind) => [kind, clips[kind]]));
    // Each kind keeps a perch or two of its own, in the trees about the eye.
    const perches = new Map();
    const perch = (kind, eye) => {
        const held = perches.get(kind) ?? [];
        const old = held.find((p) => Math.hypot(p[0] - eye[0], p[2] - eye[2]) < 110);
        if (old && (held.length > 1 && rnd() < 0.5)) return held[1];
        if (old && held.length > 1) return old;
        const a = rnd() * 2 * Math.PI, far = (kind === 'owl' ? 60 : 30) + 60 * rnd(), x = eye[0] + far * Math.cos(a), z = eye[2] + far * Math.sin(a);
        const at = [x, Math.max(0, landAt(x, z)) + 5 + 6 * rnd(), z];
        perches.set(kind, old ? [...held, at] : [at]);
        return at;
    };

    const sung = {};
    let until = 7, muted = false;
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
        /** Let kind sing once, from its perch about `eye`, from where it flies, or from `by`. */
        sing(kind, eye, by) {
            const { loud, near = 10, flies } = SINGERS[kind], flock = flies && birds.flocks[kind].birds;
            if (kind === 'stag') { deer.call(deer.each[0], 4); by = mouth(deer.each[0]); }
            // (Each of its songs in turn, and none of them twice alike.)
            const at = by ?? (flies ? [...flock[Math.floor(rnd() * flock.length)].p] : goers[kind]?.at ?? perch(kind, eye)), id = songs[kind][(sung[kind] = (sung[kind] ?? Math.floor(rnd() * 4)) + 1) % 4];
            // Between here and there are leaves, air, and the sides of the glen that send it back.
            const pb = place(ctx.playClip(id, loud * (0.4 + 0.4 * rnd()), false), at, near, ['owl', 'buzzard', 'stag', 'goose'].includes(kind) ? 0.3 : 0.22);
            ctx.setPlaybackSpatialAirAbsorption(pb, true);
            ctx.setPlaybackRate(pb, 0.95 + 0.1 * rnd());
            sound.last = { kind, at };
        },
        update(dt, eye) {
            const el = day.elevation, strength = (x, y, z) => scene.windAt(x, y, z).speed / 2.5;
            // (It runs the quieter under ice, and snow lying takes up what is heard from afar.)
            const lies = Math.min(1, Math.max(0, year.snow));
            if (Math.abs(year.ice - iced) > 0.02) { iced = year.ice; water.forEach((pb, i) => ctx.setPlaybackGain(pb, full[i] * (1 - 0.45 * iced), 0.4)); }
            for (const { pb, top, at, gain, slow, quick } of winds) {
                // Mostly the breeze over the whole glen, a little of the gust on these trees.
                const s = Math.min(1.8, Math.max(0.03, (0.75 * breeze.strength + 0.25 * strength(...at)) * (1 + 0.35 * slow(dt) + 0.12 * quick(dt)))), k = smooth(0.3, 1.5, s);
                ctx.setPlaybackGain(pb, gain * s * (1 - 0.6 * k), 0.2);
                ctx.setPlaybackGain(top, gain * s * 0.75 * k, 0.2);
            }
            for (const c of crowns) {
                if (!c.tree || away(c.tree, eye) > 50) {
                    const held = crowns.map((o) => o.tree);
                    c.tree = birches.reduce((best, t) => (!held.includes(t) && (!best || away(t, eye) < away(best, eye)) ? t : best), null) ?? c.tree;
                    if (!c.tree) break;
                    ctx.setPlaybackSpatialPosition(c.pb, c.tree[0], c.tree[1] + 0.55 * c.tree[3], c.tree[2]);
                    ctx.setPlaybackSpatialPosition(c.drips, c.tree[0], c.tree[1] + 0.5, c.tree[2]);
                }
                // (They drip on long after the rain, which drowns them.)
                ctx.setPlaybackGain(c.drips, 0.35 * smooth(0.1, 0.9, weather.wet) * (away(c.tree, eye) < 50 ? 1 : 0), 0.4);
                // (Nothing in a lull: it takes a little wind to set them going.)
                const s = Math.min(1.8, (0.6 * breeze.strength + 0.4 * strength(c.tree[0], c.tree[1] + 4, c.tree[2])) * Math.max(0.3, 1 + 0.3 * c.quick(dt)));
                ctx.setPlaybackGain(c.pb, c.gain * Math.min(1, 0.08 + year.leaf) * smooth(0.15, 1.5, s) * (away(c.tree, eye) < 50 ? 1 : 0), 0.25);
            }
            for (const { pb, x, z, gain } of rains) {
                ctx.setPlaybackSpatialPosition(pb, eye[0] + x, eye[1] - 0.6, eye[2] + z);
                ctx.setPlaybackGain(pb, gain * day.rain ** 0.7 * (1 + 0.9 * day.pour), 0.3);
            }
            for (const { pb, x, z } of pours) {
                ctx.setPlaybackSpatialPosition(pb, eye[0] + x, eye[1] + 1, eye[2] + z);
                ctx.setPlaybackGain(pb, 0.5 * day.pour, 0.5);
            }
            // (What sings waits for it to pass.)
            const dry = 1 - 0.9 * smooth(0, 0.5, day.rain + day.snow);
            for (const { pb, gain } of embers) ctx.setPlaybackGain(pb, gain(fire.heat) * fire.lit, 0.3);
            ctx.setPlaybackGain(hiss, 0.35 * fire.hiss, 0.4);
            // The grass is heard where one stands in it.
            const down = Math.max(0, landAt(eye[0], eye[2])), over = Math.max(0.5, eye[1] - down);
            ctx.setPlaybackSpatialPosition(grass.pb, eye[0] + 1, down, eye[2] + 1);
            ctx.setPlaybackGain(grass.pb, grass.gain * (1 - 0.7 * lies) * soilAt(eye[0], eye[2]) * Math.min(2, breeze.strength * strength(eye[0], eye[1], eye[2])) * Math.max(0.2, 1 + 0.35 * grass.quick(dt)) / Math.max(1, over), 0.15);
            for (const c of crickets) ctx.setPlaybackGain(c.pb, c.gain * dry * smooth(0.05, 0.5, day.warm) * smooth(c.from, c.from - 2, el), 0.3);
            until -= dt;
            if (until > 0) return;
            const kinds = Object.keys(SINGERS), share = kinds.map((k) => sings(k) * dry), all = share.reduce((a, b) => a + b, 0);
            let pick = rnd() * all, i = 0;
            while (i < kinds.length - 1 && (pick -= share[i]) > 0) i++;
            if (all > 0.05) sound.sing(kinds[i], eye);
            // The more of them, the sooner the next; but they sing by turns and rest, and no one can tell how long.
            until = kinds[i] !== 'owl' && rnd() < 0.35 ? 1.5 + 4 * rnd() : 9 - 24 * Math.log(1 - 0.95 * rnd()) / Math.max(0.6, all);
        },
    };
    for (const [kind, goer] of Object.entries(goers)) goer.onFlush = () => { if (rnd() < 0.4) sound.sing(kind, goer.at); };  // (Mostly they go without a word.)
    geese.onCall = (at) => sound.sing('goose', null, at);
    deer.onFright =(d) => sound.sing('hind', null, mouth(d));
    sound.voices = { water, winds, crowns, grass, rains, embers, crickets, songs };
    return sound;
}
