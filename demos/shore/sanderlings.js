// sanderlings.js — a flock of sanderlings at the edge of the wash: they run
// down after each wave as it draws back, picking at the wet sand, and up
// again before the next, on legs too quick to see. They run from one who
// comes near, and go up all together from one who comes nearer, low over the
// surf and in again further along. By night and in the rain they are off
// round the head.
import { hook, Rows } from "/lib/nature/build.js";
import { flier, mix, standing } from "/lib/nature/plumage.js";
import { fair } from "/lib/nature/weather.js";
import { random, smooth } from "/lib/nature/noise.js";

const ASH = [0.17, 0.163, 0.152], SLATE = [0.065, 0.06, 0.055], WHITE = [0.62, 0.61, 0.59], INK = [0.014, 0.013, 0.013];
const COUNT = 17, SIZE = 1.08, TALL = 0.017;
/** m: how near one may come before they run, and before they go up; how far along the beach they keep. */
const WARY = 6.5, NEAR = 2.8, BEACH = [-40, 34];
const ROOST = [150, 3, -190];

const STANDING = {
    coat: (k) => (k > 9 ? [mix(ASH, WHITE, 0.25), WHITE] : k > 6 ? [ASH, WHITE] : k > 3 ? [mix(ASH, SLATE, 0.3), WHITE] : [SLATE, WHITE]),
    wing: (t, u) => (u < 0.2 ? SLATE : mix(mix(ASH, WHITE, 0.3 * (0.5 + 0.5 * Math.sin(u * 11 + t * 17))), SLATE, smooth(0.6, 0.95, t))),
    bill: INK, leg: INK, tail: SLATE, long: 0.85, beak: 1.75, tall: TALL,
};
const FLYING = {
    body: [[0.118, 0.001, 0.001, -0.004, INK, INK], [0.09, 0.0035, 0.0035, 0, INK, INK], [0.084, 0.012, 0.0125, 0.002, ASH, WHITE], [0.068, 0.0175, 0.018, 0.002, ASH, WHITE], [0.045, 0.022, 0.022, 0, ASH, WHITE], [0.012, 0.03, 0.0295, -0.002, ASH, WHITE], [-0.02, 0.027, 0.026, -0.002, SLATE, WHITE], [-0.05, 0.014, 0.013, 0, SLATE, WHITE], [-0.066, 0.004, 0.004, 0, SLATE, WHITE]],
    shoulder: 0.02, half: 0.205,
    lead: (t) => 0.034 + 0.02 * smooth(0, 0.35, t) - 0.12 * Math.max(0, t - 0.35) ** 1.5,
    trail: (t) => -0.032 - 0.006 * t - 0.03 * t * t + 0.02 * t ** 6,
    // (The white bar down the wing that flickers as they turn.)
    upper: (t, k) => (k > 0.3 && k < 0.8 && t > 0.15 ? WHITE : t > 0.45 || k > 0.8 ? SLATE : ASH), under: () => [0.55, 0.54, 0.52],
    tail: [-0.05, -0.1, 0.018, 0.05, SLATE, WHITE],
};

/** The flock at the edge of `sea`, over groundAt: update(dt, eye, day), and onFlush as they go up. */
export async function createSanderlings(scene, { sea, groundAt }) {
    const rnd = random(6021), shape = { capacity: COUNT, castsShadow: true };
    const still = scene.createInstancedMesh({ ...shape, name: 'sanderlings', mesh: standing(STANDING) }), flying = scene.createInstancedMesh({ ...shape, name: 'sanderlings flying', mesh: flier(FLYING) });
    await hook(still, 'standing', { tall: TALL });
    await hook(flying, 'bird', { shoulder: FLYING.shoulder, wrist: 0.085, gloss: 0.15, thin: 0.35 });
    for (const node of [still, flying]) { node.cullMargin = 0.25; node.visible = false; }
    const each = Array.from({ length: COUNT }, (_, i) => ({
        at: [0, 0, 0], off: (i - COUNT / 2 + 0.7 * rnd()) * 0.42, gap: 0.5, gaps: 0, yaw: 3.1, speed: 0, runs: false, late: 0, stride: rnd(),
        peck: 0, pecks: 0, rest: rnd(), look: 0, looks: 0, path: null, t: 0, wait: 0, beat: rnd() * 6, own: rnd(),
    }));
    let x = -3, to = -3, left = 6, placed = false, home = false, bold = 1;
    const clampX = (v) => Math.max(BEACH[0], Math.min(BEACH[1], v));
    /** Where one of them would stand: so far up from the water at its own place along it. */
    const spot = (b, x0, up = 0) => { const bx = clampX(x0 + b.off); return [bx, 0, sea.edgeAt(bx) + b.gap + up]; };
    /** Where they go by night and in the rain: out round the head, out of sight. */
    const roost = (b) => [ROOST[0] + 6 * b.off, ROOST[1] + b.own, ROOST[2] + 5 * b.own];
    /** All up together, each to its endOf(b), swinging `out` m over the water. */
    const fly = (endOf, out) => {
        for (const b of each) {
            const end = endOf(b), mid = (b.at[0] + end[0]) / 2, o = () => (rnd() - 0.5) * 1.4;
            b.path = [b.at, [b.at[0] + 0.15 * (end[0] - b.at[0]) + o(), 1.3 + o() * 0.4, b.at[2] - out + o()], [mid + 0.3 * (end[0] - b.at[0]) + o(), 1 + o() * 0.4, end[2] - out + o()], end];
            b.whole = (Math.hypot(end[0] - b.at[0], end[2] - b.at[2]) + out) / (9 + 1.2 * b.own) + 0.4;
            b.t = 0;
            b.wait = 0.4 * rnd() ** 1.5;
        }
        left = 10 + 10 * rnd();
        flock.onFlush?.(flock.at);
    };
    const flock = {
        each, still, flying, onFlush: null,
        /** The middle of them. */
        get at() { return [0, 1, 2].map((j) => each.reduce((a, b) => a + b.at[j], 0) / COUNT); },
        get aloft() { return each.some((b) => b.path); },
        /** Up and off, to come in again further along, off from `eye`. */
        leave(eye) {
            const away = x < eye[0] ? -1 : 1, far = 22 + 14 * rnd(), on = x + away * far;
            const next = on > BEACH[0] + 4 && on < BEACH[1] - 4 ? on : x - away * far;
            x = to = next;
            fly((b) => spot(b, next, 0.8), 5 + 5 * rnd());
        },
        update(dt, eye, day) {
            if (!sea.parts[3]) return;
            const out = day.elevation > -3 && fair(day);
            if (!placed) { placed = true; home = !out; for (const b of each) { b.at = home ? roost(b) : spot(b, x); b.yaw = rnd() * 6.283; } }
            if (out === home) { home = !out; fly(home ? roost : (b) => spot(b, x, 0.8), 12); }
            still.visible = flying.visible = !home || flock.aloft;
            if (!still.visible) return;
            const near = Math.min(...each.map((b) => (b.path ? 99 : Math.hypot(b.at[0] - eye[0], b.at[2] - eye[2], (eye[1] - b.at[1]) * 0.7))));
            if (near < NEAR && !flock.aloft) flock.leave(eye);
            left -= dt;
            if (left < 0) { left = 5 + 12 * rnd(); to = Math.max(BEACH[0] + 4, Math.min(BEACH[1] - 4, x + (rnd() - 0.5) * 14)); bold = 0.6 + 0.8 * rnd(); }
            if (near < WARY) to = Math.max(BEACH[0] + 4, Math.min(BEACH[1] - 4, x + (x < eye[0] ? -5 : 5)));
            x += Math.max(-0.8 * dt, Math.min(0.8 * dt, to - x));
            const rows = new Rows(), air = new Rows();
            for (const b of each) {
                if (b.path) {
                    if ((b.wait -= dt) < 0) b.t += dt;
                    const along = (t) => { const u = Math.min(1, t / b.whole), k = 0.5 * u + 0.5 * u * u * (3 - 2 * u), m = 1 - k; return [0, 1, 2].map((j) => m * m * m * b.path[0][j] + 3 * m * m * k * b.path[1][j] + 3 * m * k * k * b.path[2][j] + k * k * k * b.path[3][j]); };
                    if (b.wait > 0) { rows.add(b.yaw, 0, 0, SIZE, ...b.at, 0.6, 0, 0, 0); continue; }
                    const p = along(b.t), q = along(b.t + 0.03), d = q.map((v, j) => v - p[j]), l = Math.hypot(...d);
                    if (b.t >= b.whole) { b.path = null; b.runs = true; b.speed = 1.5; }
                    p[1] = Math.max(p[1], groundAt(p[0], p[2]) + 0.06);
                    b.at = p;
                    const turned = l > 1e-5 ? Math.atan2(d[0], d[2]) : b.yaw, swing = Math.atan2(Math.sin(turned - b.yaw), Math.cos(turned - b.yaw));
                    b.yaw = turned;
                    b.beat += dt * 2 * Math.PI * 9.5;
                    const rear = smooth(0.9, 1, b.t / b.whole);
                    air.add(b.yaw, (l > 1e-5 ? -Math.asin(d[1] / l) * 0.7 : 0) - 0.7 * rear, Math.max(-1, Math.min(1, -swing * 0.5 / Math.max(dt, 1e-3) * 0.6)), SIZE, ...p, 0.1 + 0.75 * Math.sin(b.beat), 0.4 * Math.sin(b.beat - 1), 0.2, 0.1 + 0.7 * rear);
                    continue;
                }
                if (home) continue;
                // Each picks how near the water it dares, anew now and then.
                if ((b.gaps -= dt) < 0) { b.gaps = 1.5 + 4 * rnd(); b.gap = (0.25 + 1.3 * rnd() ** 1.5) * bold; }
                const want = spot(b, x), d = [want[0] - b.at[0], want[2] - b.at[2]], l = Math.hypot(...d), chased = d[1] > 0.1 && l > 0.15;
                // (Moved on by a wave, it goes at once; going down after one, when it has seen to it.)
                if (!b.runs && l > (chased ? 0.35 : 0.65)) { if ((b.late -= dt) < 0) b.runs = true; } else if (!b.runs) b.late = chased ? 0.05 : 0.1 + 0.5 * b.own;
                if (b.runs && l < 0.07) { b.runs = false; b.rest = 0.1 + 0.3 * rnd(); }
                const pace = b.runs ? Math.min(chased ? 2.5 : 1.7, 0.35 + 3.5 * l) : 0;
                b.speed += (pace - b.speed) * Math.min(1, dt * 14);
                if (b.runs) {
                    const a = Math.atan2(d[0], d[1]), turn = Math.atan2(Math.sin(a - b.yaw), Math.cos(a - b.yaw));
                    b.yaw += turn * Math.min(1, dt * 13);
                    const step = Math.min(l, b.speed * dt);
                    b.at = [b.at[0] + d[0] / l * step, 0, b.at[2] + d[1] / l * step];
                    b.stride = (b.stride + step / 0.17) % 1;
                    b.peck += (0 - b.peck) * Math.min(1, dt * 15);
                    b.look += (0 - b.look) * Math.min(1, dt * 12);
                } else {
                    // A few quick jabs at the sand, a look about, a few more.
                    if ((b.rest -= dt) < 0) { b.pecks = b.pecks > 0 ? b.pecks - 1 : 2 + Math.floor(5 * rnd()); b.rest = b.pecks > 0 ? 0.16 + 0.1 * rnd() : 0.4 + 1.2 * rnd(); b.looks = b.pecks > 0 ? 0 : (rnd() - 0.5) * 2; if (rnd() < 0.2) b.yaw += (rnd() - 0.5) * 1.2; }
                    const down = b.pecks > 0 ? (b.rest > 0.1 ? 1 : 0.45) : 0;
                    b.peck += (down - b.peck) * Math.min(1, dt * 22);
                    b.look += (b.looks - b.look) * Math.min(1, dt * 18);
                }
                b.at[1] = groundAt(b.at[0], b.at[2]);
                rows.add(b.yaw, 0.62 * b.peck + 0.1 * Math.min(1, b.speed), 0, SIZE, ...b.at, 0, b.look, 0.55 * b.peck, b.runs && b.speed > 0.1 ? 0.001 + 0.998 * b.stride : 0);
            }
            still.setInstances(rows.data);
            flying.setInstances(air.data);
        },
    };
    return flock;
}
