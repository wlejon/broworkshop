// starlings.js — a flock of starlings about the beasts: they feed on the
// meadow, hopping and pecking, and go up all together when a beast comes near
// them (or one running comes nearer still), wheel over, and come down on open
// grass by another paddock, out of the way of any beast, when they have fed a
// while. (Their ways a goldfinch's on the creek, demos/creek/finches.js; their
// shapes plumage.js's, a starling's size and colours.)
import { hook, Rows } from "/lib/nature/build.js";
import { flier, mix, standing } from "/lib/nature/plumage.js";

const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
function random(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// Glossy black, a sheen of green and purple on it, speckled buff; its bill yellow, its legs pink-brown.
const INK = [0.011, 0.012, 0.013], SHEEN = [0.02, 0.03, 0.022], SPECK = [0.12, 0.105, 0.08], BILL = [0.36, 0.26, 0.03], LEG = [0.13, 0.07, 0.06];
const COUNT = 18, SIZE = 1.25, K = 1.6;
/** m: how near a beast may come, and one running; how long they feed (s). */
const NEAR = 2.5, NEAR_RUNNING = 7, FEED = [20, 45];

const STANDING = {
    coat: (k) => (k > 9 ? [INK, SHEEN] : k > 4 ? [SHEEN, SPECK] : [INK, SPECK]),
    wing: (t, u) => (t > 0.7 && u > 0.5 ? SPECK : t < 0.25 ? SHEEN : INK),
    bill: BILL, leg: LEG, tail: INK, long: 0.8, beak: 1.5,
};
// (A goldfinch's, made a starling's size.)
const FLYING = {
    body: [[0.062, 0.0006, 0.0006, 0, BILL, BILL], [0.05, 0.0042, 0.0045, 0.001, BILL, BILL], [0.046, 0.0085, 0.0085, 0.001, INK, INK], [0.037, 0.0115, 0.0115, 0.001, INK, SHEEN], [0.024, 0.0135, 0.0135, 0, SHEEN, SPECK], [0.006, 0.017, 0.0165, -0.001, INK, SPECK], [-0.014, 0.0155, 0.015, -0.001, INK, SPECK], [-0.032, 0.009, 0.009, 0, INK, INK], [-0.042, 0.003, 0.003, 0, INK, INK]]
        .map(([z, a, b, y, c0, c1]) => [z * K, a * K, b * K, y * K, c0, c1]),
    shoulder: 0.013 * K, half: 0.118 * K,
    // (Its wings pointed and triangular.)
    lead: (t) => K * (0.022 + 0.01 * smooth(0, 0.3, t) - 0.07 * Math.max(0, t - 0.35) ** 1.3),
    trail: (t) => K * (-0.026 + 0.02 * t ** 2),
    upper: (t) => (t < 0.15 ? SHEEN : INK), under: () => [0.06, 0.058, 0.055],
    tail: [-0.034 * K, -0.07 * K, 0.012 * K, 0.15, INK, SPECK],
};

/** The flock among `each` (the beasts, by x and z and speed), over flat ground; homes the paddocks' middles. */
export async function createStarlings(scene, beasts, homes) {
    const rnd = random(4271), shape = { capacity: COUNT, castsShadow: true };
    const still = scene.createInstancedMesh({ ...shape, name: 'starlings', mesh: standing(STANDING) }), flying = scene.createInstancedMesh({ ...shape, name: 'starlings flying', mesh: flier(FLYING) });
    await hook(still, 'standing', { tall: 0 });
    await hook(flying, 'bird', { shoulder: FLYING.shoulder, wrist: 0.05, gloss: 0.35, thin: 0.2 });
    for (const node of [still, flying]) { node.cullMargin = 0.2; node.visible = false; node.followInstances = true; }
    const each = Array.from({ length: COUNT }, () => ({
        at: [0, 0, 0], yaw: rnd() * 6.283, wants: 0, path: null, t: 0, wait: 0, beat: rnd() * 6, own: rnd(),
        hop: null, rest: rnd(), dip: 0, look: [0, 0], looks: [0, 0], glance: rnd(),
    }));
    let place = null, left = 10;
    const off = (p, q) => Math.hypot(p[0] - q[0], p[2] - q[2]);

    /** Open grass by one of the paddocks, clear of every beast (and not where they are). */
    // (Else, of those tried, the one furthest from them.)
    const ground = () => {
        let best = null, room = -1;
        for (let i = 0; i < 40; i++) {
            const h = homes[Math.floor(rnd() * homes.length)], a = rnd() * 6.283, r = 2.5 + 3 * rnd(), at = [h[0] + r * Math.sin(a), 0, h[1] + 3.5 + r * Math.cos(a)];
            if (place && off(at, place.at) < 6) continue;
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
        // (They fly straight and fast, a little rise and fall, swinging together.)
        p[1] += held * 0.08 * Math.sin(t * 5 + 6.283 * b.own);
        p[0] += held * 0.3 * Math.sin(t * 1.5 + 11 * b.own);
        p[2] += held * 0.3 * Math.cos(t * 1.3 + 17 * b.own);
        return p;
    };
    const flock = {
        each, still, flying,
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
                        // (Quick beats, then a glide on spread wings, as starlings fly.)
                        const work = Math.max(smooth(0.3, -0.2, Math.sin(b.t * 2.3 + 6.283 * b.own)), smooth(0.7, 0.2, b.t), smooth(b.whole - 0.7, b.whole - 0.3, b.t)), rear = smooth(b.whole - 0.35, b.whole, b.t);
                        b.beat += dt * 2 * Math.PI * 12 * (0.15 + 0.85 * work);
                        air.add(b.yaw, (l > 1e-5 ? -Math.asin(d[1] / l) * 0.7 : 0) - 0.8 * rear, 0, 1, ...p, work * (0.15 + 0.9 * Math.sin(b.beat)) + 0.1 * (1 - work), work * 0.4 * Math.sin(b.beat - 1), 0.2 * (1 - work) + 0.3 * rear, 0.1 + 0.7 * rear);
                        rows.none();
                        continue;
                    }
                }
                // On its feet: it walks and probes the turf, looks about.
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
