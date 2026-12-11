// finches.js — a charm of goldfinches: they feed on the shingle and the turf
// by it, hopping and pecking, go up all together as one comes near, or when
// it takes them, bound through the air to the top of a spruce, and come down
// again somewhere else when they have sat a while.
import { hook, Rows } from "/lib/nature/build.js";
import { random, smooth, middle, pastEdge, landAt } from "/app/land.js";
import { flier, mix, standing } from "/lib/nature/plumage.js";
import { fair } from "/lib/nature/weather.js";

const TAN = [0.105, 0.068, 0.042], BUFF = [0.2, 0.145, 0.095], WHITE = [0.36, 0.335, 0.29], INK = [0.012, 0.011, 0.012], CRIMSON = [0.17, 0.016, 0.011], GOLD = [0.42, 0.275, 0.025], IVORY = [0.3, 0.24, 0.19];
const COUNT = 13, SIZE = 0.68;
/** m: how near one may come on foot; how far from the eye they feed. */
const NEAR = 6, FEED = [9, 26];

const STANDING = {
    coat: (k) => (k > 10 ? [CRIMSON, CRIMSON] : k > 9 ? [INK, CRIMSON] : k > 6 ? [INK, WHITE] : k > 4 ? [TAN, BUFF] : k > 2 ? [TAN, WHITE] : [WHITE, WHITE]),
    wing: (t, u) => (t > 0.34 && t < 0.56 && u > 0.45 ? GOLD : t < 0.22 ? TAN : t > 0.8 && u > 0.6 ? WHITE : INK),
    bill: IVORY, tail: INK, long: 1.25,
};
const FLYING = {
    body: [[0.062, 0.0006, 0.0006, 0, IVORY, IVORY], [0.05, 0.0042, 0.0045, 0.001, IVORY, IVORY], [0.046, 0.0085, 0.0085, 0.001, CRIMSON, CRIMSON], [0.037, 0.0115, 0.0115, 0.001, INK, WHITE], [0.024, 0.0135, 0.0135, 0, TAN, BUFF], [0.006, 0.017, 0.0165, -0.001, TAN, BUFF], [-0.014, 0.0155, 0.015, -0.001, TAN, WHITE], [-0.032, 0.009, 0.009, 0, WHITE, WHITE], [-0.042, 0.003, 0.003, 0, INK, WHITE]],
    shoulder: 0.013, half: 0.118,
    lead: (t) => 0.025 + 0.012 * smooth(0, 0.35, t) - 0.06 * Math.max(0, t - 0.4) ** 1.5,
    trail: (t) => -0.024 - 0.004 * t + 0.03 * t ** 5,
    // (Four vertices to the chord: the bar is the third's, and fades to either side.)
    upper: (t, k) => (k > 0.3 && k < 0.8 && t > 0.25 && t < 0.8 ? mix(INK, GOLD, 0.6) : t < 0.15 ? TAN : INK), under: (t, k) => (k > 0.3 && k < 0.8 && t > 0.25 && t < 0.8 ? [0.17, 0.14, 0.07] : [0.085, 0.078, 0.072]),
    tail: [-0.034, -0.082, 0.012, 0.2, INK, [0.16, 0.15, 0.14]],
};

/** The flock among `stands` of trees ([x, y, z, height]): update(dt, eye, day), and onFlush as they go up. */
export async function createFinches(scene, { stands, groundAt }) {
    const rnd = random(90210), shape = { capacity: COUNT, castsShadow: true };
    const still = scene.createInstancedMesh({ ...shape, name: 'finches', mesh: standing(STANDING) }), flying = scene.createInstancedMesh({ ...shape, name: 'finches flying', mesh: flier(FLYING) });
    await hook(still, 'standing', { tall: 0 });
    await hook(flying, 'bird', { shoulder: FLYING.shoulder, wrist: 0.05, gloss: 0.1, thin: 0.3 });
    for (const node of [still, flying]) { node.cullMargin = 0.2; node.visible = false; node.followInstances = true; }
    const each = Array.from({ length: COUNT }, () => ({
        at: [0, 0, 0], yaw: rnd() * 6.283, wants: 0, path: null, t: 0, wait: 0, beat: rnd() * 6, own: rnd(),
        hop: null, rest: rnd(), dip: 0, look: [0, 0], looks: [0, 0], glance: rnd(), lead: 0,
    }));
    let place = null, left = 8;

    const off = (p, q) => Math.hypot(p[0] - q[0], p[2] - q[2]);
    /** The open ground by the water where they might feed, off from the eye. */
    const ground = (eye) => {
        for (let i = 0; i < 40; i++) {
            const z = eye[2] + (rnd() < 0.5 ? -1 : 1) * (6 + (FEED[1] - 6) * rnd()), side = rnd() < 0.5 ? -1 : 1, want = 0.6 + 2.6 * rnd();
            let x = middle(z);
            while (pastEdge(x, z) < want) x += side * 0.2;
            const at = [x, groundAt(x, z), z], d = off(at, eye);
            if (d > FEED[0] && d < FEED[1] && Math.abs(landAt(x + 0.5, z) - landAt(x - 0.5, z)) < 0.35) return { kind: 'ground', at };
        }
        return null;
    };
    /** A tall tree not far off. */
    const tree = (eye) => {
        // (Of those, the nearest the water, which stand clear of the rest.)
        const near = stands.filter((s) => s[3] > 6 && off(s, eye) > 12 && off(s, eye) < 60).sort((a, b) => pastEdge(a[0], a[2]) - pastEdge(b[0], b[2])).slice(0, 7), pool = near.length ? near : stands.filter((s) => off(s, eye) < 160);
        const [x, y, z, h] = pool[Math.floor(rnd() * pool.length)];
        return { kind: 'tree', at: [x, y + 0.85 * h, z], foot: y, h };
    };
    /** Where bird i of them is to be there: spread over the ground, or on the outer boughs high up. */
    const spot = (to, i) => {
        const a = i * 2.4 + rnd(), r = Math.sqrt((i + rnd()) / COUNT);
        if (to.kind === 'ground') {
            const z = to.at[2] + 1.5 * r * Math.sin(a), side = Math.sign(to.at[0] - middle(to.at[2]));
            let x = to.at[0] + 1.5 * r * Math.cos(a);
            while (pastEdge(x, z) < 0.15) x += 0.1 * side;
            return [x, stood(x, z), z];
        }
        const f = i === 0 ? 1 : 0.7 + 0.27 * rnd(), out = i === 0 ? 0 : 0.04 + to.h * 0.15 * (1 - f);
        return [to.at[0] + out * Math.cos(a), to.foot - 0.1 + to.h * 0.99 * f, to.at[2] + out * Math.sin(a)];
    };
    // (On the pebbles, not the soil they lie on.)
    const stood = (x, z) => Math.max(groundAt(x, z) + 0.022, 0.01);
    const go = (to) => {
        const way = [0, 2].map((j) => to.at[j] - flock.at[j]), l = Math.max(1, Math.hypot(...way)), bow = (rnd() - 0.5) * 0.8;
        // Up from where they are, round by one side, and down on where they are bound.
        const via = [way[0] * 0.45 - way[1] * bow, 0, way[1] * 0.45 + way[0] * bow];
        const high = Math.max(flock.at[1], to.at[1], landAt(flock.at[0] + via[0], flock.at[2] + via[2])) + 2 + 0.1 * l;
        for (const [i, b] of each.entries()) {
            const end = spot(to, i), o = [0, 1, 2].map(() => (rnd() - 0.5) * 2.6), top = [b.at[0] + via[0] + o[0], high + 0.5 * o[1], b.at[2] + via[2] + o[2]];
            b.path = [b.at, [b.at[0] + 0.25 * via[0] + 0.4 * o[0], b.at[1] + 0.8 * (high - b.at[1]), b.at[2] + 0.25 * via[2] + 0.4 * o[2]], top, end];
            b.whole = (off(b.at, top) + off(top, end) + 0.7 * Math.abs(high - end[1])) / (7.6 + 1.6 * b.own) + 0.5;
            b.t = 0;
            b.wait = 0.55 * rnd() ** 1.5;
            b.hop = null;
        }
        place = to;
        left = to.kind === 'ground' ? 25 + 50 * rnd() : 14 + 30 * rnd();
    };
    const along = ([p, q, r, s], t) => {
        const u = Math.min(1, t), k = u * u * (3 - 2 * u) * 0.5 + u * 0.5, m = 1 - k;
        return p.map((v, j) => m * m * m * v + 3 * m * m * k * q[j] + 3 * m * k * k * r[j] + k * k * k * s[j]);
    };
    const flight = (b, t) => {
        const p = along(b.path, t / b.whole), held = smooth(0, 0.8, t) * smooth(b.whole, b.whole - 0.8, t);
        // Each bounds: some quick beats up, and a fall with its wings shut.
        p[1] += held * 0.2 * Math.sin(t * 7.4 + 6.283 * b.own);
        p[0] += held * 0.35 * Math.sin(t * 1.9 + 11 * b.own);
        p[2] += held * 0.35 * Math.cos(t * 1.6 + 17 * b.own);
        return p;
    };
    const flock = {
        each, still, flying,
        /** The middle of them. */
        get at() { return [0, 1, 2].map((j) => each.reduce((a, b) => a + b.at[j], 0) / COUNT); },
        get aloft() { return each.some((b) => b.path); },
        /** 'ground' or 'tree': where they are, or are bound. */
        get place() { return place?.kind; },
        onFlush: null,
        /** Up and off: to the trees, or down to the ground by the water. */
        leave(eye, to = place.kind === 'tree' ? ground(eye) ?? tree(eye) : tree(eye)) { go(to); flock.onFlush?.(); },
        /** At once to where they might be about `eye`. */
        settle(eye, kind = 'ground') {
            place = (kind === 'ground' && ground(eye)) || tree(eye);
            for (const [i, b] of each.entries()) { b.at = spot(place, i); b.path = b.hop = null; }
            left = 12 + 20 * rnd();
        },
        update(dt, eye, day) {
            const { elevation } = day, out = elevation > 1 && fair(day);
            if (!place || off(flock.at, eye) > 95) flock.settle(eye, out ? 'ground' : 'tree');
            if (!flock.aloft) {
                left -= dt;
                const near = Math.min(...each.map((b) => Math.hypot(...b.at.map((v, j) => v - eye[j]))));
                if (place.kind === 'ground' ? !out || left < 0 || near < NEAR : out && left < 0) flock.leave(eye);
            }
            // (In the thick of a tree by night they are not to be seen.)
            const roost = elevation < -2 && !flock.aloft && place.kind === 'tree', rows = new Rows(), air = new Rows();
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
                        const work = Math.max(smooth(0.2, -0.3, Math.sin(b.t * 7.4 + 6.283 * b.own - 1.2)), smooth(0.7, 0.2, b.t), smooth(b.whole - 0.7, b.whole - 0.3, b.t)), rear = smooth(b.whole - 0.35, b.whole, b.t);
                        b.beat += dt * 2 * Math.PI * 17 * (0.2 + 0.8 * work);
                        air.add(b.yaw, (l > 1e-5 ? -Math.asin(d[1] / l) * 0.7 : 0) - 0.8 * rear, 0, 1, ...p, work * (0.15 + 0.9 * Math.sin(b.beat)) - 0.25 * (1 - work), work * 0.4 * Math.sin(b.beat - 1), 1.35 - 1.2 * work, 0.1 + 0.7 * rear);
                        rows.none();
                        continue;
                    }
                }
                // On its feet: it looks about, pecks, hops on a little.
                const fed = place.kind === 'ground' && !b.path;
                b.rest -= dt;
                if (b.hop) {
                    b.hop.t += dt / 0.13;
                    const t = Math.min(1, b.hop.t);
                    b.at = b.hop.from.map((v, j) => v + (b.hop.to[j] - v) * t + (j === 1 ? 0.06 * t * (1 - t) * 4 * 0.4 : 0));
                    if (t === 1) b.hop = null;
                } else if (b.rest < 0 && fed) {
                    if (b.dip === 0 && rnd() < 0.55) { b.dip = 1e-3; b.rest = 0.35 + 0.5 * rnd(); } else {
                        const stray = Math.hypot(b.at[0] - place.at[0], b.at[2] - place.at[2]) > 1.9;
                        b.wants = stray ? Math.atan2(place.at[0] - b.at[0], place.at[2] - b.at[2]) : b.yaw + (rnd() - 0.5) * 1.6;
                        const far = 0.05 + 0.09 * rnd(), x = b.at[0] + far * Math.sin(b.wants), z = b.at[2] + far * Math.cos(b.wants);
                        if (pastEdge(x, z) > 0.1) b.hop = { t: 0, from: b.at, to: [x, stood(x, z), z] };
                        b.rest = rnd() < 0.5 ? 0.16 : 0.5 + 1.6 * rnd() ** 2;
                    }
                }
                if (b.dip > 0 && (b.dip += dt / 0.36) >= 1) b.dip = 0;
                b.glance -= dt;
                if (b.glance < 0) {
                    b.looks = [(rnd() - 0.5) * 1.9, (rnd() - 0.6) * 0.3];
                    b.glance = 0.25 + 1.6 * rnd() ** 1.5;
                    if (!fed && rnd() < 0.15) b.wants = b.yaw + (rnd() - 0.5) * 2.6;
                }
                for (const j of [0, 1]) b.look[j] += (b.looks[j] - b.look[j]) * (1 - Math.exp(-dt * 26));
                b.yaw += Math.atan2(Math.sin(b.wants - b.yaw), Math.cos(b.wants - b.yaw)) * (1 - Math.exp(-dt * 14));
                const down = Math.sin(Math.PI * b.dip) ** 0.8;
                rows.add(b.yaw, 0.75 * down, 0, SIZE, ...b.at, 0, b.look[0] * (1 - down), b.look[1] * (1 - down) + 0.6 * down, 0);
                air.none();
                afoot++;
            }
            still.visible = !roost && afoot > 0;
            flying.visible = afoot < COUNT;
            if (still.visible) still.setInstances(rows.data);
            if (flying.visible) flying.setInstances(air.data);
        },
    };
    return flock;
}
