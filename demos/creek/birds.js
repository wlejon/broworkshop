// birds.js — what flies over the creek: swallows hawking along the stream by
// day, a buzzard in circles over the glen, bats in the swallows' place from
// dusk, and none under rain. Each steers itself, leaning into its turns as far
// as they are tight, and keeps off the land, the trees and the eye.
import { hook, Rows } from "/app/build.js";
import { random, smooth, middle, landAt } from "/app/land.js";
import { fair } from "/app/weather.js";

export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** Vertices and triangles as they are added, two-sided things as two skins. */
export class Shape {
    constructor() { this.p = []; this.uv = []; this.c = []; this.i = []; }
    vertex(p, color, wing = 0, uv = [0, 0]) {
        this.p.push(...p); this.uv.push(...uv); this.c.push(...color, wing);
        return this.p.length / 3 - 1;
    }
    /** Rows of vertices joined into a sheet; `flip` turns its face over. */
    sheet(rows, flip = false) {
        for (let j = 0; j + 1 < rows.length; j++) {
            for (let i = 0; i + 1 < rows[j].length; i++) {
                const [a, b, c, d] = [rows[j][i], rows[j][i + 1], rows[j + 1][i], rows[j + 1][i + 1]];
                this.i.push(...(flip ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
            }
        }
    }
    /** `seamless`: vertices in one place share their normals, so a sheet closed on itself shows no seam. */
    mesh(seamless = false) {
        const parts = { positions: new Float32Array(this.p), uvs: new Float32Array(this.uv), colors: new Float32Array(this.c), indices: new Uint32Array(this.i) };
        const mesh = new Mesh(parts);
        mesh.computeNormals();
        if (!seamless) return mesh;
        const n = new Float32Array(mesh.normals), at = new Map();
        for (let i = 0; i < n.length / 3; i++) {
            const k = [0, 1, 2].map((j) => Math.round(this.p[3 * i + j] * 1e6)).join();
            at.set(k, [...(at.get(k) ?? []), i]);
        }
        for (const same of at.values()) {
            const sum = [0, 1, 2].map((j) => same.reduce((a, i) => a + n[3 * i + j], 0)), l = Math.hypot(...sum);
            // (The two skins of a fin face apart: each keeps its own.)
            if (l > 0.2) for (const i of same) for (const j of [0, 1, 2]) n[3 * i + j] = sum[j] / l;
        }
        return new Mesh({ ...parts, normals: n });
    }
}

/**
 * A flier, +Z its way, +Y up, +X its left. body: rings [z, half width, half
 * height, lift, back colour, belly colour]; wing: lead(s) and trail(s), the
 * edges' z at s (0 the shoulder, 1 the tip); tail: [from z, to z, half
 * width, how deep it is forked, back, belly].
 */
export function flier({ body, shoulder, half, lead, trail, upper, under, tail, spans = 14 }) {
    const s = new Shape(), SIDES = 12;
    s.sheet(body.map(([z, w, h, y, back, belly]) => Array.from({ length: SIDES + 1 }, (_, i) => {
        const a = i / SIDES * 2 * Math.PI, up = Math.cos(a);
        return s.vertex([w * Math.sin(a), y + h * up, z], mix(belly, back, smooth(-0.35, 0.15, up)));
    })), true);
    for (const side of [-1, 1]) {
        for (const top of [true, false]) {
            const rows = [];
            for (let j = 0; j <= spans; j++) {
                const t = j / spans, x = shoulder + (half - shoulder) * t, a = lead(t), b = trail(t);
                rows.push([0, 0.2, 0.55, 1].map((k) => {
                    // Cambered, and as thick as an arm in front.
                    const y = (a - b) * 0.12 * Math.sin(Math.PI * Math.sqrt(k)) + (top ? 1 : -1) * half * 0.006 * (1 - k) * (1 - t);
                    return s.vertex([side * x, y, a + (b - a) * k], (top ? upper : under)(t, k), 1);
                }));
            }
            s.sheet(rows, (side > 0) === top);
        }
    }
    const [z0, z1, wide, fork, back, belly] = tail;
    for (const top of [true, false]) {
        const rows = [0, 0.5, 1].map((k) => Array.from({ length: 9 }, (_, i) => {
            const u = i / 4 - 1, reach = (z1 - z0) * (1 - fork * (1 - Math.abs(u) ** 2.2));
            return s.vertex([u * wide * (0.45 + 0.55 * k), top ? 0.0015 : 0, z0 + reach * k], top ? back : belly, 0, [0, k * k]);
        }));
        s.sheet(rows, !top);
    }
    return s.mesh();
}

const INK = [0.01, 0.013, 0.026], SOOT = [0.02, 0.019, 0.02], RUST = [0.24, 0.05, 0.02], CREAM = [0.5, 0.42, 0.32];
const SWALLOW = {
    body: [[0.082, 0.001, 0.001, 0, INK, INK], [0.072, 0.0035, 0.003, 0.001, INK, SOOT], [0.064, 0.012, 0.011, 0.002, INK, RUST], [0.05, 0.0155, 0.0155, 0.002, INK, RUST], [0.035, 0.016, 0.016, 0, INK, INK], [0.015, 0.0185, 0.0185, -0.001, INK, CREAM], [-0.015, 0.0165, 0.0165, -0.001, INK, CREAM], [-0.045, 0.009, 0.009, 0, INK, CREAM], [-0.062, 0.002, 0.002, 0, INK, CREAM]],
    shoulder: 0.013, half: 0.165,
    lead: (t) => 0.034 + 0.016 * smooth(0, 0.35, t) - 0.1 * Math.max(0, t - 0.3) ** 1.35,
    trail: (t) => -0.022 + 0.004 * t - 0.04 * t ** 2 + 0.03 * t ** 6,
    upper: (t, k) => mix(INK, SOOT, smooth(0.35, 0.8, k)), under: (t, k) => mix([0.28, 0.23, 0.18], [0.045, 0.04, 0.042], Math.max(smooth(0.1, 0.5, k), smooth(0.35, 0.7, t))),
    tail: [-0.05, -0.145, 0.014, 0.62, INK, SOOT],
};
const UMBER = [0.065, 0.04, 0.024], STRAW = [0.2, 0.14, 0.085], PALE = [0.36, 0.3, 0.23], DARK = [0.035, 0.024, 0.018];
const BUZZARD = {
    body: [[0.27, 0.004, 0.004, -0.015, DARK, DARK], [0.25, 0.014, 0.016, -0.005, UMBER, UMBER], [0.215, 0.036, 0.038, 0, UMBER, STRAW], [0.17, 0.045, 0.047, 0, UMBER, UMBER], [0.08, 0.072, 0.07, -0.005, UMBER, UMBER], [-0.02, 0.07, 0.068, -0.005, UMBER, STRAW], [-0.13, 0.04, 0.04, 0, UMBER, STRAW], [-0.2, 0.012, 0.012, 0, UMBER, STRAW]],
    shoulder: 0.05, half: 0.62,
    lead: (t) => 0.12 + 0.055 * smooth(0, 0.42, t) - 0.24 * Math.max(0, t - 0.5) ** 2,
    // (Its tip is slotted: the five long feathers stand apart.)
    trail: (t) => -0.13 - 0.03 * Math.sin(t * 3) + (t > 0.72 ? 0.13 * smooth(0.72, 1, t) + 0.07 * (0.5 + 0.5 * Math.cos((t - 0.72) * 112)) : 0),
    upper: (t, k) => mix(UMBER, DARK, smooth(0.5, 0.9, k)),
    under: (t, k) => mix(k < 0.4 ? UMBER : mix(STRAW, PALE, smooth(0.2, 0.7, t)), DARK, Math.max(smooth(0.86, 1, k), smooth(0.8, 0.9, t))),
    tail: [-0.16, -0.36, 0.11, -0.12, UMBER, STRAW], spans: 40,
};
const FUR = [0.04, 0.026, 0.017], SKIN = [0.03, 0.02, 0.016];
const BAT = {
    body: [[0.034, 0.002, 0.002, 0, SKIN, SKIN], [0.029, 0.007, 0.007, 0.001, FUR, FUR], [0.018, 0.009, 0.0095, 0.003, FUR, FUR], [0, 0.011, 0.011, 0, FUR, STRAW], [-0.02, 0.008, 0.008, 0, FUR, STRAW], [-0.034, 0.002, 0.002, 0, FUR, FUR]],
    shoulder: 0.008, half: 0.115,
    lead: (t) => 0.014 + 0.022 * smooth(0, 0.4, t) - 0.07 * Math.max(0, t - 0.4) ** 1.4,
    // (Skin between its fingers, drawn in from tip to tip.)
    trail: (t) => -0.03 + 0.013 * Math.abs(Math.sin(t * 3 * Math.PI)) + 0.006 * t,
    upper: () => SKIN, under: () => SKIN,
    tail: [-0.02, -0.042, 0.018, -0.2, SKIN, SKIN],
};

// How each goes: how many, m/s, how hard it turns (rad/s), where it heads
// next (from the eye and its own chances), and how it works its wings.
const KINDS = {
    swallow: {
        shape: SWALLOW, count: 7, speed: [8, 12], turn: 3.4, quick: 5, wrist: 0.06, gloss: 0.75, thin: 0.15, floor: 0.3, lean: 1.25,
        when: ({ elevation }) => elevation > 3,
        next: (eye, rnd) => {
            // Low along the water, then up and round for another go.
            const z = eye[2] + (rnd() - 0.5) * 70, low = rnd() < 0.55, x = middle(z) + (rnd() - 0.5) * (low ? 1.6 : 15);
            return [x, low ? 0.32 + 0.5 * rnd() : Math.max(0, landAt(x, z)) + 2.5 + 9 * rnd(), z];
        },
        wings: (b, dt, rnd) => {
            // Some quick strokes and a glide, its hands back; always strokes to climb.
            b.bout -= dt;
            if (b.bout < 0) { b.stroking = !b.stroking; b.bout = b.stroking ? 0.5 + 0.9 * rnd() : 0.25 + 0.8 * rnd(); }
            const work = b.stroking || b.v[1] > 1.5 ? 1 : 0;
            b.work += (work - b.work) * Math.min(1, dt * 9);
            b.beat += dt * 2 * Math.PI * 7.5 * (0.35 + 0.65 * b.work);
            return [0.08 + 0.75 * b.work * Math.sin(b.beat), -0.06 + 0.5 * b.work * Math.sin(b.beat - 1.1), 0.75 - 0.5 * b.work, 2.5 * Math.min(1, b.hard)];
        },
    },
    buzzard: {
        shape: BUZZARD, count: 2, wrist: 0.28, gloss: 0.25, thin: 0.3,
        when: ({ elevation }) => elevation > 5,
        wings: (b, dt, rnd) => {
            // Wings up in a shallow V, a few slow beats now and then.
            b.bout -= dt;
            if (b.bout < 0) { b.stroking = !b.stroking; b.bout = b.stroking ? 1.5 + 1.5 * rnd() : 9 + 16 * rnd(); }
            b.work += ((b.stroking ? 1 : 0) - b.work) * Math.min(1, dt * 3);
            b.beat += dt * 2 * Math.PI * 2.6;
            return [0.16 + 0.4 * b.work * Math.sin(b.beat), 0.06 + 0.3 * b.work * Math.sin(b.beat - 0.9), 0.06 + 0.1 * b.work, 0.1];
        },
    },
    bat: {
        shape: BAT, count: 6, speed: [4, 6.5], turn: 7, quick: 9, wrist: 0.045, gloss: 0.1, thin: 0.35, floor: 0.5, lean: 0.8,
        when: ({ elevation }) => elevation < 1,
        next: (eye, rnd) => {
            const z = eye[2] + (rnd() - 0.5) * 34, x = middle(z) + (rnd() - 0.5) * 9;
            return [x, Math.max(0, landAt(x, z)) + 0.8 + 3.4 * rnd() ** 1.5, z];
        },
        wings: (b, dt) => {
            b.beat += dt * 2 * Math.PI * 10.5;
            return [0.15 + 0.85 * Math.sin(b.beat), -0.1 + 0.6 * Math.sin(b.beat - 1), 0.25 - 0.25 * Math.cos(b.beat), 0];
        },
    },
};

/** How far off (m) a buzzard going home is out of sight. */
const GONE = 360;

/** Steer b for dt s towards where it is bound, off the land and the eye. */
function fly(kind, b, dt, eye, rnd) {
    b.left -= dt;
    let to = b.to.map((v, i) => v - b.p[i]), far = Math.hypot(...to);
    if (far < 2.5 || b.left < 0) {
        b.to = kind.next(eye, rnd);
        b.left = 2 + 4 * rnd();
        b.pace = kind.speed[0] + (kind.speed[1] - kind.speed[0]) * rnd();
        to = b.to.map((v, i) => v - b.p[i]);
        far = Math.hypot(...to);
    }
    const want = to.map((v) => v / far);
    // Over what the land will be a third of a second on.
    const ahead = [0, 0.18, 0.4].map((t) => Math.max(0, landAt(b.p[0] + b.v[0] * t, b.p[2] + b.v[2] * t)));
    const room = b.p[1] - Math.max(...ahead) - kind.floor;
    if (room < 1) want[1] += 1.6 * (1 - Math.max(-1, room));
    // Past the eye, not through it.
    const off = b.p.map((v, i) => v - eye[i]), near = Math.hypot(...off);
    if (near < 4) for (let i = 0; i < 3; i++) want[i] += off[i] / near * (4 - near) * 0.9;
    const speed = Math.hypot(...b.v), way = b.v.map((v) => v / speed), n = Math.hypot(...want);
    // It turns as hard as it can, and no harder at once.
    let side = want.map((v, i) => v / n - way[i]);
    const hard = Math.hypot(...side), most = Math.min(kind.turn, hard * 4);
    side = side.map((v) => v / Math.max(hard, 1e-4) * most);
    for (let i = 0; i < 3; i++) b.a[i] += (side[i] - b.a[i]) * Math.min(1, dt * kind.quick);
    const pace = b.pace - 0.25 * b.v[1], next = speed + (pace - speed) * Math.min(1, dt * 1.5);
    const turned = way.map((v, i) => v + b.a[i] * dt), m = Math.hypot(...turned);
    for (let i = 0; i < 3; i++) { b.v[i] = turned[i] / m * next; b.p[i] += b.v[i] * dt; }
    b.p[1] = Math.max(b.p[1], Math.max(0, landAt(b.p[0], b.p[2])) + 0.6 * kind.floor);
    b.yaw = Math.atan2(b.v[0], b.v[2]);
    b.tilt = -Math.asin(b.v[1] / next) * 0.9;
    // Leant as a thing held up by its wings leans to turn so.
    const round = (b.a[0] * Math.cos(b.yaw) - b.a[2] * Math.sin(b.yaw)) * next;
    const lean = Math.max(-kind.lean, Math.min(kind.lean, -Math.atan2(round, 9.8)));
    b.roll += (lean - b.roll) * Math.min(1, dt * 10);
    b.hard = Math.abs(round) / 14;
}

/** Round and round, its circles wandering over the glen, or, as it is `going`, away along it. */
function soar(b, dt, eye, own, going) {
    b.t += dt;
    const r = 34 + 9 * Math.sin(b.t * 0.05 + own), w = 9.5 / r * (own % 2 ? -1 : 1);
    b.a0 += w * dt;
    // (One up the glen and one down it, in the sky between its sides.)
    const cz = eye[2] + (own % 2 ? 1 : -1) * (going ? GONE + 100 : 150 + 30 * Math.sin(b.t * 0.011 + 2.4 * own)), cx = middle(cz) + 24 * Math.sin(b.t * 0.017 + 1.3 + 2 * own);
    // (Its circles follow the eye at a glider's leisure; home it goes straighter.)
    b.mid ??= [cx, cz];
    const fast = (going ? 15 : 4) * dt;
    for (const [i, c] of [cx, cz].entries()) b.mid[i] += Math.max(-fast, Math.min(fast, c - b.mid[i]));
    const x = b.mid[0] + r * Math.cos(b.a0), z = b.mid[1] + r * Math.sin(b.a0), up = Math.max(36 + 4 * own + 9 * Math.sin(b.t * 0.03 + own), landAt(x, z) + 18);
    b.high = (b.high ?? up) + Math.max(-2 * dt, Math.min(2 * dt, up - (b.high ?? up)));
    b.p = [x, b.high, z];
    b.yaw = Math.atan2(-Math.sin(b.a0) * w, Math.cos(b.a0) * w);
    b.tilt = 0.02;
    b.roll = 0.28 * Math.sign(w);
}

export async function createBirds(scene) {
    const rnd = random(5150), flocks = {};
    for (const [name, kind] of Object.entries(KINDS)) {
        const birds = Array.from({ length: kind.count }, () => ({
            p: [0, 5, 0], v: [0, 0, 8], a: [0, 0, 0], to: [0, 5, 0], left: -1, pace: 8, yaw: 0, tilt: 0, roll: 0, hard: 0,
            beat: rnd() * 6, work: 0, bout: rnd(), stroking: false, a0: rnd() * 6.283, t: rnd() * 100,
        }));
        const node = scene.createInstancedMesh({ name, mesh: flier(kind.shape), capacity: kind.count, castsShadow: false });
        node.cullMargin = 0.7;
        node.visible = false;
        await hook(node, 'bird', { shoulder: kind.shape.shoulder, wrist: kind.wrist, gloss: kind.gloss, thin: kind.thin });
        flocks[name] = { node, birds, kind };
    }
    return {
        flocks,
        /** Fly them on dt s about the eye, those of the hour. */
        update(dt, eye, day) {
            for (const { node, birds, kind } of Object.values(flocks)) {
                const out = kind.when(day) && fair(day);
                if (out && (!node.visible || (kind.next && Math.hypot(birds[0].p[0] - eye[0], birds[0].p[2] - eye[2]) > 160))) {
                    // Come in from up and down the stream.
                    for (const b of birds) if (kind.next) { b.p = kind.next([eye[0], eye[1], eye[2] + (rnd() < 0.5 ? -50 : 50)], rnd); b.v = [0, 0, b.p[2] > eye[2] ? -8 : 8]; b.left = -1; }
                }
                // What was about goes off down the stream before it is gone.
                // (Out of the light a swallow is lost to sight a good deal sooner.)
                const lost = kind.next ? 120 - 70 * (day.dark ?? 0) : GONE;
                const going = !out && node.visible && birds.some((b) => Math.hypot(b.p[0] - eye[0], b.p[2] - eye[2]) < lost);
                node.visible = out || going;
                if (!node.visible) continue;
                const rows = new Rows();
                for (const [i, b] of birds.entries()) {
                    if (going && kind.next) { b.to = [middle(eye[2] + 190), 12, eye[2] + 190]; b.left = 9; b.pace = 1.4 * kind.speed[1]; }
                    if (kind.next) fly(kind, b, dt, eye, rnd); else soar(b, dt, eye, i, going);
                    rows.add(b.yaw, b.tilt, b.roll, 1, ...b.p, ...kind.wings(b, dt, rnd));
                }
                node.setInstances(rows.data);
            }
        },
    };
}
