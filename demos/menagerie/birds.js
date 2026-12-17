// birds.js — flocks about the beasts: starlings and goldfinches. Each feeds
// on the meadow, hopping and pecking, and goes up all together when a beast
// comes near (or one running comes nearer still), wheels over, and comes down
// on open grass by another paddock, out of the way of any beast and of the
// other flocks, when it has fed a while. Starlings fly straight on quick beats
// and glides; goldfinches bound, a burst of beats and a fall with their wings
// shut. (Their ways a goldfinch's on the creek, demos/creek/finches.js; their
// shapes plumage.js's.)
import { hook, Rows } from "/lib/nature/build.js";
import { flier, mix, standing } from "/lib/nature/plumage.js";

const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
function random(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/**
 * A kind of bird: its look standing (plumage.js standing) and flying (flier),
 * how many go together, their size standing, how near a beast may come (and
 * one running), how long they feed (s), and how they fly: `beat` beats a
 * second, `work(t, own)` how hard at time t of a flight (0: wings shut or
 * gliding), `bound` m they rise and fall at `rate` rad/s, and `shut` how far
 * their wings fold when not beating.
 */
const STARLING = (() => {
    // Glossy black, a sheen of green and purple on it, speckled buff; its bill yellow, its legs pink-brown.
    const INK = [0.011, 0.012, 0.013], SHEEN = [0.02, 0.03, 0.022], SPECK = [0.12, 0.105, 0.08], BILL = [0.36, 0.26, 0.03], LEG = [0.13, 0.07, 0.06], K = 1.6;
    // (Black all over in the glance of its sheen, green on its head and purple on its breast, only flecked pale.)
    const GREEN = mix(INK, SHEEN, 0.55), PURPLE = [0.018, 0.012, 0.02], FLECKED = mix(INK, SPECK, 0.22);
    return {
        name: 'starlings', seed: 4271, count: 18, size: 1.25, near: 2.5, nearRunning: 7, feed: [20, 45], gloss: 0.35, thin: 0.2,
        standing: {
            coat: (k) => (k > 9 ? [GREEN, INK] : k > 6 ? [INK, PURPLE] : k > 2 ? [mix(INK, GREEN, 0.4), FLECKED] : [INK, FLECKED]),
            wing: (t, u) => (t > 0.7 && u > 0.5 ? mix(INK, SPECK, 0.6) : t < 0.25 ? GREEN : INK),
            // (Sleek, not round: its bill long and pointed, its legs long enough to walk on as it does, its tail short.)
            bill: BILL, leg: LEG, tail: INK, long: 0.7, beak: 1.7, slim: 0.82, tall: 0.008,
        },
        // (A goldfinch's, made a starling's size.)
        flying: {
            body: [[0.062, 0.0006, 0.0006, 0, BILL, BILL], [0.05, 0.0042, 0.0045, 0.001, BILL, BILL], [0.046, 0.0085, 0.0085, 0.001, INK, INK], [0.037, 0.0115, 0.0115, 0.001, INK, SHEEN], [0.024, 0.0135, 0.0135, 0, SHEEN, SPECK], [0.006, 0.017, 0.0165, -0.001, INK, SPECK], [-0.014, 0.0155, 0.015, -0.001, INK, SPECK], [-0.032, 0.009, 0.009, 0, INK, INK], [-0.042, 0.003, 0.003, 0, INK, INK]]
                .map(([z, a, b, y, c0, c1]) => [z * K, a * K, b * K, y * K, c0, c1]),
            shoulder: 0.013 * K, half: 0.118 * K,
            // (Its wings pointed and triangular.)
            lead: (t) => K * (0.022 + 0.01 * smooth(0, 0.3, t) - 0.07 * Math.max(0, t - 0.35) ** 1.3),
            trail: (t) => K * (-0.026 + 0.02 * t ** 2),
            upper: (t) => (t < 0.15 ? SHEEN : INK), under: () => [0.06, 0.058, 0.055],
            tail: [-0.034 * K, -0.07 * K, 0.012 * K, 0.15, INK, SPECK],
        },
        // (Quick beats, then a glide on spread wings.)
        beat: 12, work: (t, own) => smooth(0.3, -0.2, Math.sin(t * 2.3 + 6.283 * own)), bound: 0.08, rate: 5, shut: 0.2,
    };
})();

const GOLDFINCH = (() => {
    // A red face, a black and white head, tan back and buff flanks; black wings barred gold, an ivory bill.
    const TAN = [0.105, 0.068, 0.042], BUFF = [0.2, 0.145, 0.095], WHITE = [0.36, 0.335, 0.29], INK = [0.012, 0.011, 0.012], CRIMSON = [0.17, 0.016, 0.011], GOLD = [0.42, 0.275, 0.025], IVORY = [0.3, 0.24, 0.19];
    return {
        name: 'goldfinches', seed: 90210, count: 12, size: 0.68, near: 3, nearRunning: 8, feed: [15, 35], gloss: 0.1, thin: 0.3,
        standing: {
            coat: (k) => (k > 10 ? [CRIMSON, CRIMSON] : k > 9 ? [INK, CRIMSON] : k > 6 ? [INK, WHITE] : k > 4 ? [TAN, BUFF] : k > 2 ? [TAN, WHITE] : [WHITE, WHITE]),
            wing: (t, u) => (t > 0.34 && t < 0.56 && u > 0.45 ? GOLD : t < 0.22 ? TAN : t > 0.8 && u > 0.6 ? WHITE : INK),
            bill: IVORY, tail: INK, long: 1.25,
        },
        flying: {
            body: [[0.062, 0.0006, 0.0006, 0, IVORY, IVORY], [0.05, 0.0042, 0.0045, 0.001, IVORY, IVORY], [0.046, 0.0085, 0.0085, 0.001, CRIMSON, CRIMSON], [0.037, 0.0115, 0.0115, 0.001, INK, WHITE], [0.024, 0.0135, 0.0135, 0, TAN, BUFF], [0.006, 0.017, 0.0165, -0.001, TAN, BUFF], [-0.014, 0.0155, 0.015, -0.001, TAN, WHITE], [-0.032, 0.009, 0.009, 0, WHITE, WHITE], [-0.042, 0.003, 0.003, 0, INK, WHITE]],
            shoulder: 0.013, half: 0.118,
            lead: (t) => 0.025 + 0.012 * smooth(0, 0.35, t) - 0.06 * Math.max(0, t - 0.4) ** 1.5,
            trail: (t) => -0.024 - 0.004 * t + 0.03 * t ** 5,
            // (Four vertices to the chord: the bar is the third's, and fades to either side.)
            upper: (t, k) => (k > 0.3 && k < 0.8 && t > 0.25 && t < 0.8 ? mix(INK, GOLD, 0.6) : t < 0.15 ? TAN : INK), under: (t, k) => (k > 0.3 && k < 0.8 && t > 0.25 && t < 0.8 ? [0.17, 0.14, 0.07] : [0.085, 0.078, 0.072]),
            tail: [-0.034, -0.082, 0.012, 0.2, INK, [0.16, 0.15, 0.14]],
        },
        // (Each bounds: some quick beats up, and a fall with its wings shut.)
        beat: 17, work: (t, own) => smooth(0.2, -0.3, Math.sin(t * 7.4 + 6.283 * own - 1.2)), bound: 0.2, rate: 7.4, shut: 1.35,
    };
})();

export const BIRDS = { STARLING, GOLDFINCH };

/**
 * A flock of `kind` among the beasts (`beasts()`: by x and z and speed), over
 * flat ground; `homes` the paddocks' middles; `others()` the other flocks,
 * whose patches of grass it keeps off.
 */
export async function createFlock(scene, kind, beasts, homes, others = () => []) {
    const { count: COUNT, size: SIZE, near: NEAR, nearRunning: NEAR_RUNNING, feed: FEED } = kind;
    const rnd = random(kind.seed), shape = { capacity: COUNT, castsShadow: true };
    const still = scene.createInstancedMesh({ ...shape, name: kind.name, mesh: standing(kind.standing) }), flying = scene.createInstancedMesh({ ...shape, name: `${kind.name} flying`, mesh: flier(kind.flying) });
    await hook(still, 'standing', { tall: 0 });
    await hook(flying, 'bird', { shoulder: kind.flying.shoulder, wrist: 0.05, gloss: kind.gloss, thin: kind.thin });
    for (const node of [still, flying]) { node.cullMargin = 0.2; node.visible = false; node.followInstances = true; }
    const each = Array.from({ length: COUNT }, () => ({
        at: [0, 0, 0], yaw: rnd() * 6.283, wants: 0, path: null, t: 0, wait: 0, beat: rnd() * 6, own: rnd(),
        hop: null, rest: rnd(), dip: 0, look: [0, 0], looks: [0, 0], glance: rnd(),
    }));
    let place = null, left = 10;
    const off = (p, q) => Math.hypot(p[0] - q[0], p[2] - q[2]);

    /** Open grass by one of the paddocks, clear of every beast and other flock (and not where they are). */
    // (Else, of those tried, the one furthest from the beasts.)
    const ground = () => {
        let best = null, room = -1;
        for (let i = 0; i < 40; i++) {
            const h = homes[Math.floor(rnd() * homes.length)], a = rnd() * 6.283, r = 2.5 + 3 * rnd(), at = [h[0] + r * Math.sin(a), 0, h[1] + 3.5 + r * Math.cos(a)];
            if (place && off(at, place.at) < 6) continue;
            if (others().some((o) => o.place && off(at, o.place.at) < 5)) continue;
            const clear = Math.min(...beasts().map((b) => Math.hypot(b.x - at[0], b.z - at[2])));
            if (clear > NEAR_RUNNING) return { at };
            if (clear > room) { best = at; room = clear; }
        }
        return { at: best ?? [0, 0, 6] };
    };
    const spot = (to, i) => { const a = i * 2.4 + rnd(), r = 1.8 * Math.sqrt((i + rnd()) / COUNT); return [to.at[0] + r * Math.cos(a), 0.003, to.at[2] + r * Math.sin(a)]; };
    const go = (to) => {
        const way = [0, 2].map((j) => to.at[j] - flock.at[j]), l = Math.max(1, Math.hypot(...way)), bow = (rnd() - 0.5) * 1.2;
        // Up, wheeling round by one side, and down where they are bound.
        const via = [way[0] * 0.45 - way[1] * bow, 0, way[1] * 0.45 + way[0] * bow], high = 3 + 0.15 * l;
        for (const [i, b] of each.entries()) {
            const end = spot(to, i), o = [0, 1, 2].map(() => (rnd() - 0.5) * 2.2), top = [b.at[0] + via[0] + o[0], high + 0.5 * o[1], b.at[2] + via[2] + o[2]];
            b.path = [b.at, [b.at[0] + 0.25 * via[0] + 0.4 * o[0], 0.8 * high, b.at[2] + 0.25 * via[2] + 0.4 * o[2]], top, end];
            b.whole = (off(b.at, top) + off(top, end) + 0.7 * high) / (9 + 2 * b.own) + 0.5;
            b.t = 0;
            b.wait = 0.4 * rnd() ** 1.5;
            b.hop = null;
        }
        place = to;
        left = FEED[0] + (FEED[1] - FEED[0]) * rnd();
    };
    const along = ([p, q, r, s], t) => {
        const u = Math.min(1, t), k = u * u * (3 - 2 * u) * 0.5 + u * 0.5, m = 1 - k;
        return p.map((v, j) => m * m * m * v + 3 * m * m * k * q[j] + 3 * m * k * k * r[j] + k * k * k * s[j]);
    };
    const flight = (b, t) => {
        const p = along(b.path, t / b.whole), held = smooth(0, 0.8, t) * smooth(b.whole, b.whole - 0.8, t);
        // (A rise and fall as they fly, swinging together.)
        p[1] += held * kind.bound * Math.sin(t * kind.rate + 6.283 * b.own);
        p[0] += held * 0.3 * Math.sin(t * 1.5 + 11 * b.own);
        p[2] += held * 0.3 * Math.cos(t * 1.3 + 17 * b.own);
        return p;
    };
    const flock = {
        kind: kind.name, each, still, flying,
        /** Where they feed, or are bound. */
        get place() { return place; },
        /** The middle of them. */
        get at() { return [0, 1, 2].map((j) => each.reduce((a, b) => a + b.at[j], 0) / COUNT); },
        get aloft() { return each.some((b) => b.path); },
        /** How many times they have gone up. */
        flushed: 0,
        /** Up and off to other grass. */
        leave() { go(ground()); flock.flushed++; },
        /** How many times it has been updated. */
        ticks: 0,
        update(dt) {
            flock.ticks++;
            if (!place) { place = ground(); for (const [i, b] of each.entries()) b.at = spot(place, i); }
            if (!flock.aloft) {
                left -= dt;
                const scared = beasts().some((o) => each.some((b) => Math.hypot(b.at[0] - o.x, b.at[2] - o.z) < (o.speed > 2 ? NEAR_RUNNING : NEAR)));
                if (left < 0 || scared) flock.leave();
            }
            const rows = new Rows(), air = new Rows();
            let afoot = 0;
            for (const b of each) {
                if (b.path && (b.wait -= dt) < 0) {
                    b.t += dt;
                    const p = flight(b, b.t), q = flight(b, b.t + 0.03), d = q.map((v, j) => v - p[j]), l = Math.hypot(...d);
                    b.at = p;
                    if (b.t >= b.whole) {
                        b.at = b.path[3];
                        b.path = null;
                        b.wants = b.yaw;
                        b.rest = 0.3 + rnd();
                    } else {
                        if (l > 1e-5) b.yaw = Math.atan2(d[0], d[2]);
                        // (Hard at it going up and coming down.)
                        const work = Math.max(kind.work(b.t, b.own), smooth(0.7, 0.2, b.t), smooth(b.whole - 0.7, b.whole - 0.3, b.t)), rear = smooth(b.whole - 0.35, b.whole, b.t);
                        b.beat += dt * 2 * Math.PI * kind.beat * (0.15 + 0.85 * work);
                        air.add(b.yaw, (l > 1e-5 ? -Math.asin(d[1] / l) * 0.7 : 0) - 0.8 * rear, 0, 1, ...p, work * (0.15 + 0.9 * Math.sin(b.beat)) + 0.1 * (1 - work), work * 0.4 * Math.sin(b.beat - 1), kind.shut * (1 - work) + 0.3 * rear, 0.1 + 0.7 * rear);
                        rows.none();
                        continue;
                    }
                }
                // On its feet: it hops and pecks at the turf, looks about.
                b.rest -= dt;
                if (b.hop) {
                    b.hop.t += dt / 0.22;
                    const t = Math.min(1, b.hop.t);
                    b.at = b.hop.from.map((v, j) => v + (b.hop.to[j] - v) * t + (j === 1 ? 0.012 * Math.sin(Math.PI * t) : 0));
                    if (t === 1) b.hop = null;
                } else if (b.rest < 0) {
                    if (b.dip === 0 && rnd() < 0.6) { b.dip = 1e-3; b.rest = 0.3 + 0.4 * rnd(); } else {
                        const stray = off(b.at, place.at) > 2.2;
                        b.wants = stray ? Math.atan2(place.at[0] - b.at[0], place.at[2] - b.at[2]) : b.yaw + (rnd() - 0.5) * 1.4;
                        const far = 0.06 + 0.1 * rnd();
                        b.hop = { t: 0, from: b.at, to: [b.at[0] + far * Math.sin(b.wants), 0.003, b.at[2] + far * Math.cos(b.wants)] };
                        b.rest = rnd() < 0.5 ? 0.2 : 0.5 + 1.2 * rnd() ** 2;
                    }
                }
                if (b.dip > 0 && (b.dip += dt / 0.4) >= 1) b.dip = 0;
                b.glance -= dt;
                if (b.glance < 0) { b.looks = [(rnd() - 0.5) * 1.6, (rnd() - 0.6) * 0.3]; b.glance = 0.3 + 1.4 * rnd() ** 1.5; }
                for (const j of [0, 1]) b.look[j] += (b.looks[j] - b.look[j]) * (1 - Math.exp(-dt * 22));
                b.yaw += Math.atan2(Math.sin(b.wants - b.yaw), Math.cos(b.wants - b.yaw)) * (1 - Math.exp(-dt * 12));
                const down = Math.sin(Math.PI * b.dip) ** 0.8;
                rows.add(b.yaw, 0.75 * down, 0, SIZE, ...b.at, 0, b.look[0] * (1 - down), b.look[1] * (1 - down) + 0.6 * down, 0);
                air.none();
                afoot++;
            }
            still.visible = afoot > 0;
            flying.visible = afoot < COUNT;
            if (still.visible) still.setInstances(rows.data);
            if (flying.visible) flying.setInstances(air.data);
        },
    };
    return flock;
}
