// deer.js — a small herd of red deer, a stag and his hinds, in the meadow
// over the stream: they graze a step at a time, look up, drift on, come down
// now and then to drink, and run when one comes near. Every hoof is set down on the land and stays where it
// is set till its next step; the leg over it is bent to reach.
import { hook } from "/lib/nature/build.js";
import { flesh } from "/app/flesh.js";
import { random, smooth, noise, middle, halfWidth, pastEdge, landAt, slopeAt, grassAt } from "/app/land.js";

const mix = (a, b, t) => a + (b - a) * t;

// A deer standing, +Z its way, +X its left, its hooves on 0 (m). Bones: where each turns, and what it hangs from.
const BONES = [
    ['pelvis', [0, 1, -0.5], -1], ['loin', [0, 1, -0.12], 0], ['chest', [0, 0.95, 0.28], 1],
    ['neck0', [0, 1, 0.41], 2], ['neck1', [0, 1.19, 0.57], 3], ['neck2', [0, 1.36, 0.69], 4], ['head', [0, 1.515, 0.79], 5],
    ['ear+', [0.042, 1.565, 0.775], 6], ['ear-', [-0.042, 1.565, 0.775], 6], ['tail', [0, 1.05, -0.75], 0],
];
// A leg's joints, down from the body: the last two its fetlock and its hoof's tip.
const FORE = [[0.1, 0.9, 0.34], [0.112, 0.665, 0.265], [0.1, 0.385, 0.315], [0.1, 0.1, 0.3], [0.1, 0.012, 0.345]];
const HIND = [[0.1, 0.93, -0.55], [0.125, 0.69, -0.42], [0.105, 0.465, -0.7], [0.105, 0.1, -0.655], [0.105, 0.012, -0.61]];
const LEGS = [[HIND, 1], [FORE, 1], [HIND, -1], [FORE, -1]].map(([line, side], i) => {
    const at = line.map(([x, y, z]) => [x * side, y, z]), bone = BONES.length;
    for (let k = 0; k < 4; k++) BONES.push([`leg${i}.${k}`, at[k], -2]);
    return { at, bone, fore: line === FORE, side };
});
const B = Object.fromEntries(BONES.map(([name], i) => [name, i]));
const AT = BONES.map(([, p]) => p);

/** What it is made of, as flesh.js takes it. A stag is deeper in the chest and neck. */
function build(stag) {
    const g = stag ? 1.1 : 1, n = stag ? 1.38 : 1, parts = [];
    const add = (bone, a, b, ra, rb, flat = 1) => parts.push({ bone: B[bone] ?? bone, a, b, ra, rb, flat });
    add('pelvis', [0, 0.975, -0.6], [0, 0.955, -0.42], 0.135, 0.18, 0.78);
    add('pelvis', [0, 0.955, -0.42], [0, 0.93, -0.2], 0.18, 0.205, 0.74);
    add('loin', [0, 0.93, -0.2], [0, 0.91, 0.06], 0.205, 0.225, 0.74);
    add('chest', [0, 0.9, 0.06], [0, 0.89, 0.27], 0.235 * g, 0.235 * g, 0.68);
    add('chest', [0, 0.89, 0.27], [0, 0.95, 0.42], 0.23 * g, 0.15 * g, 0.68);
    add('chest', [0, 1.06, 0.12], [0, 1.09, 0.27], 0.1, 0.09, 0.6);
    add('neck0', [0, 0.98, 0.39], [0, 1.16, 0.55], 0.155 * g, 0.108 * n, 0.68);
    add('neck1', [0, 1.16, 0.55], [0, 1.34, 0.68], 0.108 * n, 0.085 * n, 0.74);
    add('neck2', [0, 1.34, 0.68], [0, 1.48, 0.77], 0.085 * n, 0.068 * (stag ? 1.15 : 1), 0.8);
    add('head', [0, 1.525, 0.8], [0, 1.51, 0.87], 0.062, 0.056, 0.88);
    add('head', [0, 1.505, 0.87], [0, 1.44, 1.02], 0.052, 0.03, 0.8);
    add('head', [0, 1.44, 1.02], [0, 1.418, 1.065], 0.03, 0.026, 0.95);
    add('head', [0, 1.47, 0.84], [0, 1.43, 0.95], 0.045, 0.024, 0.75);
    add('tail', [0, 1.045, -0.75], [0, 0.9, -0.8], 0.026, 0.018);
    for (const { at: [a, b, c, d, e], bone, fore, side } of LEGS) {
        if (fore) {
            add(bone, [a[0] * 0.95, a[1] + 0.06, a[2] + 0.02], b, 0.115, 0.062, 0.62);
            add(bone + 1, b, c, 0.056, 0.03, 0.85);
        } else {
            add(bone, [a[0] * 0.8, a[1], a[2]], b, 0.155, 0.082, 0.66);
            add(bone, [0.1 * side, 0.82, -0.62], [0.115 * side, 0.66, -0.55], 0.09, 0.05, 0.7);
            add(bone + 1, b, c, 0.074, 0.029, 0.72);
            add(bone + 1, [c[0], c[1] + 0.035, c[2] - 0.02], c, 0.02, 0.024);
        }
        add(bone + 2, c, d, 0.0265, 0.0195, 0.9);
        add(bone + 2, d, d, 0.0245, 0.0245);
        add(bone + 3, d, [e[0], e[1] + 0.03, e[2] - 0.02], 0.022, 0.024);
        add(bone + 3, [e[0], e[1] + 0.012, e[2] - 0.03], e, 0.023, 0.012, 1.15);
    }
    return parts;
}

// Its coat, red over the back, pale beneath and round the tail, grey down the legs.
const RED = [0.043, 0.0255, 0.0165], FLANK = [0.056, 0.0345, 0.0225], BELLY = [0.088, 0.072, 0.056], RUMP = [0.2, 0.16, 0.11], SHANK = [0.068, 0.05, 0.037];
const MANE = [0.036, 0.023, 0.016], NOSE = [0.009, 0.008, 0.0075], FACE = [0.05, 0.037, 0.028], HOOF = [0.014, 0.012, 0.011], HORN = [0.075, 0.053, 0.036], TIP = [0.3, 0.26, 0.2];
const over = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
function coat([x, y, z], [, ny, nz], stag) {
    let c = over(RED, FLANK, smooth(0.5, -0.3, ny));
    c = over(c, BELLY, smooth(0.86, 0.72, y) * smooth(-0.1, -0.75, ny) * smooth(0.5, 0.35, z));
    c = over(c, SHANK, smooth(0.72, 0.5, y));
    c = over(c, over(c, [0.05, 0.027, 0.017], 0.6), smooth(0.35, 0.9, ny) * smooth(0.06, 0.0, Math.abs(x)) * smooth(0.6, 0.3, z));
    if (z < -0.5) c = over(c, RUMP, smooth(-0.35, -0.75, nz) * smooth(0.74, 0.84, y) * smooth(0.14, 0.1, Math.abs(x)));
    if (z > 0.35 && y > 0.85) {
        if (stag) c = over(c, MANE, smooth(0.4, 0.52, z) * smooth(1.5, 1.38, y) * (0.5 + 0.5 * smooth(0.5, -0.4, ny)));
        const face = smooth(0.8, 0.95, z) * smooth(1.3, 1.36, y);
        c = over(c, FACE, face);
        c = over(c, BELLY, smooth(0.0, -0.7, ny) * smooth(0.8, 0.88, z) * smooth(1.3, 1.36, y) * 0.8);
        c = over(c, NOSE, smooth(1.05, 1.075, z));
        // (Dark about the eye.)
        c = over(c, NOSE, smooth(0.034, 0.016, Math.hypot(Math.abs(x) - 0.05, y - 1.528, z - 0.872)));
    }
    return y < 0.045 ? HOOF : c;
}

/** Its mesh and skin. */
function body(stag) {
    const made = flesh(build(stag), 0.0125, 0.011), { positions: p, normals: n, indices } = made, colors = [], uvs = [];
    const weights = [...made.weights], bones = [...made.bones];
    for (let i = 0; i < p.length; i += 3) {
        const at = [p[i], p[i + 1], p[i + 2]];
        colors.push(...coat(at, [n[i], n[i + 1], n[i + 2]], stag), at[1] < 0.045 || at[2] > 1.06 ? 0 : 1);
        uvs.push(at[2] + 0.35 * at[0], at[1]);
    }
    const normals = [...n];
    const vertex = (at, normal, color, hair, bone) => {
        p.push(...at); normals.push(...normal); colors.push(...color, hair); uvs.push(at[2] + 0.35 * at[0], at[1]);
        bones.push(bone, 0, 0, 0); weights.push(1, 0, 0, 0);
        return p.length / 3 - 1;
    };
    const sheet = (rows, flip) => {
        for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < rows[j].length; i++) {
            const [a, b, c, d] = [rows[j][i], rows[j][i + 1], rows[j + 1][i], rows[j + 1][i + 1]];
            indices.push(...(flip ? [a, c, b, b, c, d] : [a, b, c, b, d, c]));
        }
    };
    for (const side of [-1, 1]) {
        // An ear, a leaf curled along its length, open to the front and out.
        const bone = side > 0 ? B['ear+'] : B['ear-'], foot = AT[bone], way = [side * 0.72, 0.64, -0.26], wide = [side * 0.3, 0.05, 0.95];
        const out = [way[1] * wide[2] - way[2] * wide[1], way[2] * wide[0] - way[0] * wide[2], way[0] * wide[1] - way[1] * wide[0]].map((v) => v * side);
        for (const inner of [true, false]) {
            const rows = Array.from({ length: 8 }, (_, j) => {
                const t = j / 7, half = 0.036 * Math.sin(Math.PI * Math.min(1, 0.2 + 0.8 * t)) ** 0.75 * (t === 1 ? 0.05 : 1);
                return [-1, -0.5, 0, 0.5, 1].map((u) => {
                    const cup = 0.028 * (u * u - 1) * (1 - 0.5 * t) + (inner ? 0 : -0.003), at = foot.map((v, i) => v + way[i] * 0.155 * t + wide[i] * half * u - out[i] * cup);
                    const normal = out.map((v, i) => (inner ? 1 : -1) * (v - wide[i] * u * 0.8)), l = Math.hypot(...normal);
                    return vertex(at, normal.map((v) => v / l), inner ? over(BELLY, SHANK, 0.45 * Math.abs(u)) : over(RED, SHANK, 0.6), 1, bone);
                });
            });
            sheet(rows, (side > 0) === inner);
        }
        // An eye.
        const eye = [side * 0.0475, 1.53, 0.872], balls = Array.from({ length: 6 }, (_, j) => Array.from({ length: 9 }, (_, i) => {
            const a = j / 5 * Math.PI, b = i / 8 * 2 * Math.PI, d = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
            return vertex(eye.map((v, k) => v + d[k] * [0.0075, 0.0095, 0.013][k]), d, [0.004, 0.003, 0.003], 0, B.head);
        }));
        sheet(balls, false);
        if (!stag) continue;
        // An antler: a beam swept back, out and up, its tines to the front, and a crown.
        const horn = (line, r0, r1) => {
            const rows = line.map((at, k) => {
                const a = line[Math.max(0, k - 1)], b = line[Math.min(line.length - 1, k + 1)], d = b.map((v, i) => v - a[i]), l = Math.hypot(...d), w = d.map((v) => v / l);
                let e = Math.abs(w[0]) < 0.8 ? [0, -w[2], w[1]] : [w[2], 0, -w[0]];
                const m = Math.hypot(...e); e = e.map((v) => v / m);
                const f = [w[1] * e[2] - w[2] * e[1], w[2] * e[0] - w[0] * e[2], w[0] * e[1] - w[1] * e[0]], t = k / (line.length - 1), r = mix(r0, r1, t);
                return Array.from({ length: 8 }, (_, i) => {
                    const q = i / 7 * 2 * Math.PI, o = e.map((v, j) => v * Math.cos(q) + f[j] * Math.sin(q));
                    return vertex(at.map((v, j) => v + o[j] * r), o, over(HORN, TIP, smooth(0.6, 1, t) * (r1 < 0.005 ? 1 : 0)), 0, B.head);
                });
            });
            sheet(rows, false);
        };
        const curve = (pts) => Array.from({ length: 13 }, (_, k) => {
            const t = k / 12 * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(t)), f = t - i, q = (j, c) => pts[Math.max(0, Math.min(pts.length - 1, j))][c];
            return [0, 1, 2].map((c) => 0.5 * (2 * q(i, c) + (q(i + 1, c) - q(i - 1, c)) * f + (2 * q(i - 1, c) - 5 * q(i, c) + 4 * q(i + 1, c) - q(i + 2, c)) * f * f + (3 * q(i, c) - q(i - 1, c) - 3 * q(i + 1, c) + q(i + 2, c)) * f ** 3) * (c ? 1 : side));
        });
        horn(curve([[0.03, 1.56, 0.83], [0.07, 1.68, 0.77], [0.2, 1.87, 0.66], [0.31, 2.08, 0.63], [0.32, 2.27, 0.71]]), 0.0185, 0.011);
        horn(curve([[0.04, 1.6, 0.82], [0.07, 1.62, 0.95], [0.1, 1.72, 1.05]]), 0.012, 0.003);
        horn(curve([[0.09, 1.71, 0.75], [0.13, 1.74, 0.87], [0.17, 1.83, 0.95]]), 0.011, 0.003);
        horn(curve([[0.24, 1.94, 0.64], [0.29, 1.97, 0.77], [0.33, 2.06, 0.84]]), 0.011, 0.003);
        horn(curve([[0.32, 2.24, 0.69], [0.28, 2.36, 0.73], [0.23, 2.45, 0.75]]), 0.011, 0.003);
        horn(curve([[0.32, 2.25, 0.7], [0.36, 2.35, 0.74], [0.39, 2.46, 0.74]]), 0.01, 0.003);
        horn(curve([[0.32, 2.24, 0.7], [0.32, 2.32, 0.8], [0.31, 2.42, 0.86]]), 0.01, 0.003);
    }
    const inverse = new Float32Array(16 * BONES.length);
    for (const [i, at] of AT.entries()) { for (const d of [0, 5, 10, 15]) inverse[16 * i + d] = 1; for (const j of [0, 1, 2]) inverse[16 * i + 12 + j] = -at[j]; }
    return {
        mesh: new Mesh({ positions: new Float32Array(p), normals: new Float32Array(normals), colors: new Float32Array(colors), uvs: new Float32Array(uvs), indices: new Uint32Array(indices) }),
        skin: new bro.rigging.SkinData({ boneWeights: new Float32Array(weights), boneIndices: new Uint32Array(bones), inverseBindMatrices: inverse, boneCount: BONES.length }),
    };
}

// When each leg lifts, of a round of steps: one after another at a walk, crosswise together at a trot.
const WALK = [0, 0.25, 0.5, 0.75], TROT = [0, 0.5, 0.5, 0];
const angle = (a, b) => Math.atan2(b[2] - a[2], b[1] - a[1]);

/** One deer's place, its steps and its pose. */
class Deer {
    constructor(node, stag, rnd, x, z) {
        Object.assign(this, { node, stag, rnd, x, z, yaw: rnd() * 6.283, speed: 0, going: 0, pitch: 0, high: landAt(x, z), round: rnd(), trot: 0, head: 1, down: 1, look: 0, gaze: 0, left: 2 + 9 * rnd(), t: 100 * rnd(), to: null, turn: 0, calling: 0, cry: 0 });
        this.feet = LEGS.map((leg) => ({ at: this.under(leg, 0), from: null, lift: 0, fold: 0 }));
        this.pose = new Float32Array(16 * BONES.length);
    }
    /** Where a leg's hoof stands when the body is `ahead` m on. */
    under({ at }, ahead) {
        const s = Math.sin(this.yaw), c = Math.cos(this.yaw), lx = at[3][0], lz = at[3][2] + ahead, x = this.x + lx * c + lz * s, z = this.z - lx * s + lz * c;
        return [x, landAt(x, z), z];
    }
    /** Stand it at (x, z), at once. */
    put(x, z) {
        Object.assign(this, { x, z, high: landAt(x, z), speed: 0, to: null, way: null, face: null, run: false });
        for (const [i, f] of this.feet.entries()) { f.at = this.under(LEGS[i], 0); f.from = null; }
    }
    /** Go on dt s at this.going m/s, turning by this.turn rad/s. */
    step(dt) {
        this.t += dt;
        this.speed += Math.max(-3.5 * dt, Math.min(3.5 * dt, this.going - this.speed));
        this.yaw += this.turn * dt;
        const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
        this.x += this.speed * s * dt; this.z += this.speed * c * dt;
        this.trot += (smooth(1.6, 2.4, this.speed) - this.trot) * Math.min(1, 4 * dt);
        const astray = Math.max(...LEGS.map((leg, i) => { const u = this.under(leg, 0); return Math.hypot(u[0] - this.feet[i].at[0], u[2] - this.feet[i].at[2]); }));
        const rate = this.speed > 0.08 ? Math.max(0.5, this.speed / mix(1.25 + 0.15 * this.speed, 1.2 + 0.32 * this.speed, this.trot)) : astray > 0.1 || this.feet.some((f) => f.from) ? 0.6 : 0;
        this.round = (this.round + rate * dt) % 1;
        const duty = mix(0.66, 0.45, this.trot);
        for (const [i, foot] of this.feet.entries()) {
            const u = (this.round + mix(WALK[i], TROT[i], this.trot > 0.5 ? 1 : 0)) % 1;
            if (u < duty || rate === 0) { if (foot.from) { foot.from = null; foot.at[1] = landAt(foot.at[0], foot.at[2]); } foot.lift = 0; foot.fold *= Math.max(0, 1 - 14 * dt); continue; }
            const t = (u - duty) / (1 - duty), togo = (1 - t) * (1 - duty) / rate;
            foot.from ??= [...foot.at];
            const to = this.under(LEGS[i], this.speed * (togo + 0.5 * duty / rate)), k = smooth(0.05, 0.95, t), up = Math.sin(Math.PI * t);
            foot.at = foot.from.map((v, j) => mix(v, to[j], k));
            foot.lift = up * mix(0.07, 0.16, this.trot);
            foot.fold = Math.sin(Math.PI * Math.min(1, t * 1.25)) * mix(0.75, 1.25, this.trot);
        }
        const fore = landAt(this.x + 0.32 * s, this.z + 0.32 * c), hind = landAt(this.x - 0.55 * s, this.z - 0.55 * c), ease = Math.min(1, 7 * dt);
        this.pitch += (-Math.atan2(fore - hind, 0.87) * 0.9 - this.pitch) * ease;
        // (A step down is reached by the whole of it sinking.)
        this.high += (mix(hind, fore, 0.63) - 0.012 - this.high) * ease;
        this.head += (this.down - this.head) * Math.min(1, 1.6 * dt);
        this.gaze += (this.look - this.gaze) * Math.min(1, 3 * dt);
        this.calling -= dt;
        this.cry += ((this.calling > 0 ? 1 : 0) - this.cry) * Math.min(1, 3.5 * dt);
    }
    /** Bend its bones to where it is, and draw it there. */
    set() {
        const { pose, pitch, t, trot } = this, h = this.head, busy = Math.min(1, this.speed);
        const local = [];   // each bone's turn about x and then y, and its place, before the body's own turn
        const put = (i, p, ax, ay = 0) => { local[i] = [p, ax, ay]; };
        const bob = 0.022 * trot * Math.cos(4 * Math.PI * this.round) + 0.006 * busy * Math.cos(4 * Math.PI * this.round) - 0.025 * h;
        const breath = 0.004 * Math.sin(t * 1.9);
        const hang = (i, ax, ay = 0) => {
            const from = BONES[i][2], [p, a, y] = local[from], o = AT[i].map((v, j) => v - AT[from][j]);
            const cy = o[1] * Math.cos(a) - o[2] * Math.sin(a), cz = o[1] * Math.sin(a) + o[2] * Math.cos(a), s = Math.sin(y), c = Math.cos(y);
            put(i, [p[0] + o[0] * c + cz * s, p[1] + cy, p[2] - o[0] * s + cz * c], a + ax, y + ay);
        };
        put(B.pelvis, [0, AT[0][1] + bob, AT[0][2]], 0.02 * h);
        hang(B.loin, 0.02 * h);
        hang(B.chest, 0.05 * h + breath);
        const nod = 0.05 * busy * Math.sin(4 * Math.PI * this.round + 1), crop = h * 0.07 * Math.sin(t * 2.3) * smooth(0.8, 1, h), g = this.gaze * (1 - h);
        // Its neck: up and a little forward, or let down till its lips are in the grass.
        // (Calling, it stretches its neck out and lays its head back.)
        const cry = this.cry * (1 - h);
        hang(B.neck0, mix(0.16 + 0.2 * trot, 1.02, h) + 0.3 * cry + nod, 0.25 * g + 0.12 * h * Math.sin(t * 0.31));
        hang(B.neck1, mix(0.04, 0.58, h), 0.3 * g + 0.1 * h * Math.sin(t * 0.31));
        hang(B.neck2, mix(0, 0.3, h), 0.25 * g);
        hang(B.head, mix(-0.12 - 0.25 * trot, -1.12, h) - 0.75 * cry + crop - nod, 0.2 * g + 0.15 * h * Math.sin(t * 0.8));
        const flick = (o) => Math.max(0, Math.sin(t * 0.9 + o) * Math.sin(t * 2.3 + 2 * o) - 0.55) * Math.sin(t * 21);
        hang(B['ear+'], 0.2 * flick(0), 0.9 * flick(0) - 0.2 * h); hang(B['ear-'], 0.2 * flick(2), -0.9 * flick(2) + 0.2 * h);
        hang(B.tail, -0.5 * Math.max(0, flick(4)) * 2, 1.2 * flick(4));
        const cosp = Math.cos(pitch), sinp = Math.sin(pitch), cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
        for (const [i, leg] of LEGS.entries()) {
            const { at: J, bone, fore } = leg, foot = this.feet[i];
            // The hoof from the body, turned as the body is.
            const dx = foot.at[0] - this.x, dy = foot.at[1] + foot.lift - this.high, dz = foot.at[2] - this.z, lx = dx * cy - dz * sy, lz = dx * sy + dz * cy;
            let D = [J[3][0], dy * cosp + lz * sinp + J[3][1] * cosp, -dy * sinp + lz * cosp + J[3][1] * sinp];
            const [top, turn] = local[fore ? B.chest : B.pelvis], from = AT[fore ? B.chest : B.pelvis], o = [0, J[0][1] - from[1], J[0][2] - from[2]];
            const A = [J[0][0], top[1] + o[1] * Math.cos(turn) - o[2] * Math.sin(turn), top[2] + o[1] * Math.sin(turn) + o[2] * Math.cos(turn)];
            // The cannon leans as the leg does, and folds as it is lifted: a fore one back, a hind one on.
            const lean = (angle(D, A) - angle(J[3], J[0])) * (fore ? 1 : 0.8) + foot.fold * (fore ? 1 : -0.35);
            const up = [J[2][1] - J[3][1], J[2][2] - J[3][2]], C = [J[2][0], D[1] + up[0] * Math.cos(lean) - up[1] * Math.sin(lean), D[2] + up[0] * Math.sin(lean) + up[1] * Math.cos(lean)];
            const l1 = Math.hypot(J[1][1] - J[0][1], J[1][2] - J[0][2]), l2 = Math.hypot(J[2][1] - J[1][1], J[2][2] - J[1][2]);
            const far = Math.hypot(C[1] - A[1], C[2] - A[2]), d = Math.max(Math.abs(l1 - l2) + 0.02, Math.min(l1 + l2 - 0.004, far)), way = [(C[1] - A[1]) / far, (C[2] - A[2]) / far];
            for (const j of [0, 1]) { const past = way[j] * (far - d); C[j + 1] -= past; D[j + 1] -= past; }
            const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), b = Math.sqrt(Math.max(0, l1 * l1 - a * a)) * (fore ? -1 : 1);
            // (Bent back at the elbow, and on at the stifle.)
            const E = [J[1][0], A[1] + way[0] * a + way[1] * b, A[2] + way[1] * a - way[0] * b], spread = lx - J[3][0];
            put(bone, A, angle(A, E) - angle(J[0], J[1]));
            put(bone + 1, [E[0] + 0.3 * spread, E[1], E[2]], angle(E, C) - angle(J[1], J[2]));
            put(bone + 2, [C[0] + 0.7 * spread, C[1], C[2]], angle(C, D) - angle(J[2], J[3]));
            put(bone + 3, [D[0] + spread, D[1], D[2]], -pitch * 0.9 + foot.fold * 0.9);
        }
        for (const [i, [p, ax, ay]] of local.entries()) {
            // The body's turn (yaw after pitch) on the bone's (its y after its x), less where it lay.
            const ca = Math.cos(ax), sa = Math.sin(ax), cb = Math.cos(ay), sb = Math.sin(ay);
            const R = [[cb, sb * sa, sb * ca], [0, ca, -sa], [-sb, cb * sa, cb * ca]], W = [[cy, sy * sinp, sy * cosp], [0, cosp, -sinp], [-sy, cy * sinp, cy * cosp]];
            for (const r of [0, 1, 2]) {
                let moved = W[r][0] * p[0] + W[r][1] * p[1] + W[r][2] * p[2];
                for (const c of [0, 1, 2]) {
                    const m = W[r][0] * R[0][c] + W[r][1] * R[1][c] + W[r][2] * R[2][c];
                    pose[16 * i + 4 * c + r] = m;
                    moved -= m * AT[i][c];
                }
                pose[16 * i + 12 + r] = moved;
            }
            pose[16 * i + 15] = 1;
        }
        this.node.position = [this.x, this.high, this.z];
        this.node.setSkinningMatrices(pose);
    }
}

const HERD = 6, SHY = 24, RUN = 5.2;
/** s between one time they come down to the stream to drink and the next. */
const DRINKS = [150, 320];

/** The herd; `stands` are the trees it goes round (x, y, z, height). */
export async function createDeer(scene, stands) {
    const rnd = random(1812), kinds = [body(true), body(false)], each = [];
    // (The trees by cells of 8 m, so a place is asked of only those by it.)
    const CELL = 8, trees = new Map(), keyOf = (i, j) => i * 100003 + j;
    for (const s of stands) { const k = keyOf(Math.floor(s[0] / CELL), Math.floor(s[2] / CELL)); if (trees.has(k)) trees.get(k).push(s); else trees.set(k, [s]); }
    /** Whether no tree stands within r (8 at the most) m of it. */
    const clear = (x, z, r) => {
        for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++)
            for (const s of trees.get(keyOf(i, j)) ?? []) if (Math.abs(s[0] - x) <= r && Math.abs(s[2] - z) <= r) return false;
        return true;
    };
    const fit = (x, z) => { const e = pastEdge(x, z); return e > 5 && e < 60 && landAt(x, z) < 26 && slopeAt(x, z, 0.8) < 0.42; };
    /** Good grazing from `least` to `most` m off the eye, on from where they are. */
    const pasture = (eye, least, most, from) => {
        let best = null, good = -1e9;
        for (let i = 0; i < 160; i++) {
            const a = rnd() * 6.283, r = mix(least, most, rnd()), x = eye[0] + r * Math.sin(a), z = eye[2] + r * Math.cos(a);
            if (!clear(x, z, 5) || !fit(x, z)) continue;
            const worth = 2 * grassAt(x, z) + noise(x / 20, 4, z / 20) - 0.12 * Math.abs(pastEdge(x, z) - 14) - (from ? 0.03 * Math.hypot(x - from[0], z - from[1]) : 0);
            if (worth > good) { good = worth; best = [x, z]; }
        }
        return best;
    };
    // (To begin with, in sight from the bank.)
    let home = pasture([13, 0, -27], 0, 12) ?? [20, -40], near = [], count = 0, fled = 0, stay = 60, thirst = 45;
    /** Where the bank by them lets them down to the stream, well off the eye: the foot of the way down, and which side of the stream it is. */
    const ford = (eye) => {
        const side = Math.sign(home[0] - middle(home[1]));
        let best = null, good = 1e9;
        for (let i = 0; i < 120; i++) {
            const z = home[1] + 60 * (rnd() - 0.5), x = (e) => middle(z) + side * (halfWidth(z) + e);
            if (Math.hypot(x(1) - eye[0], z - eye[2]) < 1.3 * SHY) continue;
            let steep = 0;
            for (let e = 0; e < 8; e += 0.5) steep = Math.max(steep, Math.abs(landAt(x(e + 0.5), z) - landAt(x(e), z)));
            if (steep > 0.24 || ![2, 4, 6].every((e) => clear(x(e), z, 3))) continue;
            const worth = Math.abs(z - home[1]) + 60 * steep;
            if (worth < good) { good = worth; best = { z, side }; }
        }
        return best;
    };
    /** A place for one of them, within r m of home, off the trees and the others. */
    const spot = (r) => {
        for (let i = 0; i < 40; i++) {
            const a = rnd() * 6.283, q = r * Math.sqrt(rnd()), x = home[0] + q * Math.cos(a), z = home[1] + q * Math.sin(a);
            if (fit(x, z) && clear(x, z, 3.2) && each.every((d) => Math.hypot((d.to?.[0] ?? d.x) - x, (d.to?.[1] ?? d.z) - z) > 2)) return [x, z];
        }
        return home;
    };
    for (let i = 0; i < HERD; i++) {
        const { mesh, skin } = kinds[i ? 1 : 0], node = scene.createSkinnedMesh({ name: `deer ${i}`, mesh, skin, castsShadow: true });
        node.castsShadow = true;
        await hook(node, 'deer', { tone: 0.86 + 0.28 * rnd(), own: i * 7.3 });
        each.push(new Deer(node, i === 0, rnd, ...spot(9)));
        each[i].set();
    }
    const herd = {
        each,
        get home() { return home; },
        get fleeing() { return fled > 0; },
        /** Called with the one that barks as they take fright. */
        onFright: null,
        /** Called with one as it lets its head down to drink. */
        onDrink: null,
        /** Let one lift its head and call for s seconds. */
        call(d, s) { if (!d.run) Object.assign(d, { calling: s, down: 0, look: 0, to: null, left: s + 1.5 }); },
        update(dt, eye, { dark }) {
            if (dt <= 0) return;
            const off = each.map((d) => Math.hypot(d.x - eye[0], d.z - eye[2])), least = Math.min(...off);
            if (least > 150) {
                // Others, farther on.
                home = pasture(eye, 80, 125) ?? home;
                for (const d of each) d.put(...spot(9));
                count = 0;
            }
            fled -= dt;
            if (least < SHY * (1 - 0.3 * dark) && fled <= 0) {
                home = pasture(eye, 52, 80, [each[0].x, each[0].z]) ?? home;
                for (const d of each) { d.to = spot(8); d.run = true; d.left = 0.5 * rnd(); d.down = 0; d.way = null; }
                fled = 9;
                herd.onFright?.(each[off.indexOf(least)]);
            }
            if ((thirst -= dt) < 0 && fled <= 0) {
                // They come down to drink, two or three of them at a time, the rest close behind.
                const at = ford(eye);
                thirst = at ? DRINKS[0] + (DRINKS[1] - DRINKS[0]) * rnd() : 20;
                if (at) {
                    const by = (e, z) => [middle(z) + at.side * (halfWidth(z) + e), z], first = each.map((_, i) => i).sort(() => rnd() - 0.5).slice(0, 2 + Math.round(rnd()));
                    home = by(9, at.z);
                    stay = 75;
                    for (const [k, i] of first.entries()) {
                        const z = at.z + (k - (first.length - 1) / 2) * 2.6;
                        Object.assign(each[i], { way: [by(3.5, z), by(0.25 + 0.2 * rnd(), z)], to: by(7, z), run: false, down: 0, look: 0, left: 60 });
                    }
                }
            }
            if ((stay -= dt) < 0) { home = pasture([home[0], 0, home[1]], 8, 22) ?? home; stay = 50 + 60 * rnd(); }
            // (The trees about them, looked up now and then.)
            if (count++ % 30 === 0) {
                let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
                for (const { x, z } of each) { x0 = Math.min(x0, x - 9); x1 = Math.max(x1, x + 9); z0 = Math.min(z0, z - 9); z1 = Math.max(z1, z + 9); }
                near = stands.filter(([x, , z]) => x > x0 && x < x1 && z > z0 && z < z1);
            }
            for (const [i, d] of each.entries()) {
                d.left -= dt;
                const alert = off[i] < 2 * SHY;
                if (d.left < 0 && !d.run) {
                    // Graze on a step or two, look up, or come along with the rest.
                    d.way = null;
                    const strayed = Math.hypot(d.x - home[0], d.z - home[1]) > 11, roll = rnd();
                    if (strayed) { d.to = spot(8); d.down = 0.1; d.left = 30; }
                    else if (roll < (alert ? 0.6 : 0.3)) { d.down = 0; d.to = null; d.left = 4 + 7 * rnd(); d.look = (rnd() - 0.5) * 2; }
                    else { const a = d.yaw + (rnd() - 0.5) * 1.6, r = 0.4 + 1.1 * rnd(), x = d.x + r * Math.sin(a), z = d.z + r * Math.cos(a); d.to = fit(x, z) ? [x, z] : null; d.down = 1; d.left = 5 + 9 * rnd(); }
                }
                if (alert && d.down < 0.5) {
                    // It looks at what comes.
                    const a = Math.atan2(eye[0] - d.x, eye[2] - d.z) - d.yaw;
                    d.look = Math.max(-1.3, Math.min(1.3, Math.atan2(Math.sin(a), Math.cos(a))));
                }
                d.going = 0; d.turn = 0;
                if (d.to) d.face = null;
                if (d.face) {
                    // Come to the water, it turns to it, and lets its head down.
                    const a = d.face - d.yaw, bend = Math.atan2(Math.sin(a), Math.cos(a));
                    d.turn = Math.max(-0.8, Math.min(0.8, 2.5 * bend));
                    if (Math.abs(bend) < 0.12) { d.face = null; d.down = 1; d.left = 12 + 9 * rnd(); herd.onDrink?.(d); }
                }
                if (d.to && !(d.run && d.left > 0)) {
                    let wx = d.to[0] - d.x, wz = d.to[1] - d.z;
                    const far = Math.hypot(wx, wz);
                    if (d.way && far < (d.way.length ? 1 : 0.25)) {
                        // Down the bank by way of each place, and at the last its lips are in the water.
                        d.to = d.way.shift() ?? null;
                        if (!d.to) { d.way = null; d.face = d.x < middle(d.z) ? Math.PI / 2 : -Math.PI / 2; d.left = 20; }
                    }
                    else if (far < (d.run ? 1.5 : 0.25)) { d.to = null; d.run = false; d.left = 1 + 5 * rnd(); }
                    else {
                        wx /= far; wz /= far;
                        const keep = (x, z, r, hard) => { const ox = d.x - x, oz = d.z - z, o = Math.hypot(ox, oz); if (o < r && o > 1e-3) { const k = hard * (1 - o / r) / o; wx += ox * k; wz += oz * k; } };
                        for (const s of near) keep(s[0], s[2], 3.4, 2.4);
                        for (const other of each) if (other !== d) keep(other.x, other.z, 2.4, 1.6);
                        const a = Math.atan2(wx, wz) - d.yaw, bend = Math.atan2(Math.sin(a), Math.cos(a)), most = d.run ? 2.2 : 0.8;
                        d.turn = Math.max(-most, Math.min(most, 2.5 * bend));
                        const pace = d.run ? RUN * (0.85 + 0.05 * i) * smooth(0, 7, far + 1.5) + 0.8 : d.down > 0.5 ? 0.35 : 0.95;
                        d.going = pace * smooth(2, 0.6, Math.abs(bend));
                        if (d.run) d.look = 0;
                    }
                }
                d.step(dt);
                // (At a run it cannot always turn in time: it goes by a trunk, never through it.)
                for (const s of near) {
                    const ox = d.x - s[0], oz = d.z - s[2], o = Math.hypot(ox, oz);
                    if (o < 0.95 && o > 1e-3) { d.x = s[0] + ox / o * 0.95; d.z = s[2] + oz / o * 0.95; }
                }
                d.set();
            }
        },
    };
    return herd;
}
