// beast.js — a hooved animal: its flesh (flesh.js) over its bones, ears and
// eyes, and how it goes. Every hoof is set down on the land and stays where it
// is set till its next step; the leg over it is bent to reach.
import { flesh } from "/lib/nature/flesh.js";
import { smooth } from "/lib/nature/noise.js";

const mix = (a, b, t) => a + (b - a) * t;

/**
 * Its frame, standing: +Z its way, +X its left, its hooves on 0 (m). `spine`
 * are bones [name, where it turns, which it hangs from (-1: none)], of which
 * there are pelvis, loin, chest, neck0, neck1, neck2, head, ear+, ear- and
 * tail; `fore` and `hind` a leg's joints on its left, down from the body, the
 * last two its fetlock and its hoof's tip. `neck` is how far neck0, 1, 2 and
 * the head are bent (radians) with its head `up` and with its lips in the
 * grass (`down`); `stride` how long a step it takes for a deer's.
 */
export function frameOf({ spine, fore, hind, neck, stride = 1 }) {
    const bones = spine.map((b) => [...b]);
    const legs = [[hind, 1], [fore, 1], [hind, -1], [fore, -1]].map(([line, side], i) => {
        const at = line.map(([x, y, z]) => [x * side, y, z]), bone = bones.length;
        for (let k = 0; k < 4; k++) bones.push([`leg${i}.${k}`, at[k], -2]);
        return { at, bone, fore: line === fore, side };
    });
    return { bones, legs, neck, stride, of: Object.fromEntries(bones.map(([name], i) => [name, i])), at: bones.map(([, p]) => p), stands: [fore[3][2] + 0.02, hind[3][2] + 0.1] };
}

/**
 * Its mesh and skin, over `parts` (flesh.js's). `coat(at, normal)` is the
 * colour of a place on it and how hairy it is, 0 to 1. `more(tools)` adds to
 * it: vertex(at, normal, color, hair, bone) gives its number, sheet(rows of
 * them, flip) joins them, ear({ side, way, wide, long, half, cup, inner(u),
 * outer }) is a leaf curled along its length on the ear's bone, its colours
 * [r, g, b], and ball(at, radii, color) an eye on the head.
 */
export function skinned(frame, parts, { cell = 0.0125, melt = 0.011, share, coat, more }) {
    const made = flesh(parts, cell, melt, share), { positions: p, normals: n, indices } = made, colors = [], uvs = [], { of, at: AT } = frame;
    const weights = [...made.weights], bones = [...made.bones];
    for (let i = 0; i < p.length; i += 3) {
        const at = [p[i], p[i + 1], p[i + 2]];
        colors.push(...coat(at, [n[i], n[i + 1], n[i + 2]]));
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
    const ear = ({ side, way, wide, long, half: most, cup: deep, inner: within, outer }) => {
        const bone = side > 0 ? of['ear+'] : of['ear-'], foot = AT[bone];
        const out = [way[1] * wide[2] - way[2] * wide[1], way[2] * wide[0] - way[0] * wide[2], way[0] * wide[1] - way[1] * wide[0]].map((v) => v * side);
        for (const inner of [true, false]) {
            const rows = Array.from({ length: 8 }, (_, j) => {
                const t = j / 7, half = most * Math.sin(Math.PI * Math.min(1, 0.2 + 0.8 * t)) ** 0.75 * (t === 1 ? 0.05 : 1);
                return [-1, -0.5, 0, 0.5, 1].map((u) => {
                    const cup = deep * (u * u - 1) * (1 - 0.5 * t) + (inner ? 0 : -0.003), at = foot.map((v, i) => v + way[i] * long * t + wide[i] * half * u - out[i] * cup);
                    const normal = out.map((v, i) => (inner ? 1 : -1) * (v - wide[i] * u * 0.8)), l = Math.hypot(...normal);
                    return vertex(at, normal.map((v) => v / l), inner ? within(u) : outer, 1, bone);
                });
            });
            sheet(rows, (side > 0) === inner);
        }
    };
    const ball = (at, radii, color) => sheet(Array.from({ length: 6 }, (_, j) => Array.from({ length: 9 }, (_, i) => {
        const a = j / 5 * Math.PI, b = i / 8 * 2 * Math.PI, d = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
        return vertex(at.map((v, k) => v + d[k] * radii[k]), d, color, 0, of.head);
    })), false);
    more?.({ vertex, sheet, ear, ball });
    const inverse = new Float32Array(16 * AT.length);
    for (const [i, at] of AT.entries()) { for (const d of [0, 5, 10, 15]) inverse[16 * i + d] = 1; for (const j of [0, 1, 2]) inverse[16 * i + 12 + j] = -at[j]; }
    return {
        mesh: new Mesh({ positions: new Float32Array(p), normals: new Float32Array(normals), colors: new Float32Array(colors), uvs: new Float32Array(uvs), indices: new Uint32Array(indices) }),
        skin: new bro.rigging.SkinData({ boneWeights: new Float32Array(weights), boneIndices: new Uint32Array(bones), inverseBindMatrices: inverse, boneCount: AT.length }),
    };
}

// When each leg lifts, of a round of steps: one after another at a walk, crosswise together at a trot.
const WALK = [0, 0.25, 0.5, 0.75], TROT = [0, 0.5, 0.5, 0];
const angle = (a, b) => Math.atan2(b[2] - a[2], b[1] - a[1]);

/**
 * One's place on the land (`landAt`), its steps and its pose. Whoever drives
 * it sets `going` (m/s), `turn` (rad/s), `down` (its head, 0 up to 1 in the
 * grass), `look` (radians to its left) and `calling` (s), then step(dt) and
 * set(); the rest of its fields are theirs: to, way, face, run, left.
 */
export class Beast {
    constructor(node, frame, landAt, rnd, x, z) {
        Object.assign(this, { node, frame, landAt, rnd, x, z, yaw: rnd() * 6.283, speed: 0, going: 0, pitch: 0, high: landAt(x, z), round: rnd(), trot: 0, head: 1, down: 1, look: 0, gaze: 0, left: 2 + 9 * rnd(), t: 100 * rnd(), to: null, turn: 0, calling: 0, cry: 0 });
        this.feet = frame.legs.map((leg) => ({ at: this.under(leg, 0), from: null, lift: 0, fold: 0 }));
        this.pose = new Float32Array(16 * frame.at.length);
    }
    /** Where a leg's hoof stands when the body is `ahead` m on. */
    under({ at }, ahead) {
        const s = Math.sin(this.yaw), c = Math.cos(this.yaw), lx = at[3][0], lz = at[3][2] + ahead, x = this.x + lx * c + lz * s, z = this.z - lx * s + lz * c;
        return [x, this.landAt(x, z), z];
    }
    /** Stand it at (x, z), at once. */
    put(x, z) {
        Object.assign(this, { x, z, high: this.landAt(x, z), speed: 0, to: null, way: null, face: null, run: false });
        for (const [i, f] of this.feet.entries()) { f.at = this.under(this.frame.legs[i], 0); f.from = null; }
    }
    /** Go on dt s at this.going m/s, turning by this.turn rad/s. */
    step(dt) {
        const { landAt, frame: { legs, stride, stands: [front, rear] } } = this;
        this.t += dt;
        this.speed += Math.max(-3.5 * dt, Math.min(3.5 * dt, this.going - this.speed));
        this.yaw += this.turn * dt;
        const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
        this.x += this.speed * s * dt; this.z += this.speed * c * dt;
        this.trot += (smooth(1.6, 2.4, this.speed) - this.trot) * Math.min(1, 4 * dt);
        const astray = Math.max(...legs.map((leg, i) => { const u = this.under(leg, 0); return Math.hypot(u[0] - this.feet[i].at[0], u[2] - this.feet[i].at[2]); }));
        const rate = this.speed > 0.08 ? Math.max(0.5, this.speed / (stride * mix(1.25 + 0.15 * this.speed, 1.2 + 0.32 * this.speed, this.trot))) : astray > 0.1 || this.feet.some((f) => f.from) ? 0.6 : 0;
        this.round = (this.round + rate * dt) % 1;
        const duty = mix(0.66, 0.45, this.trot);
        for (const [i, foot] of this.feet.entries()) {
            const u = (this.round + mix(WALK[i], TROT[i], this.trot > 0.5 ? 1 : 0)) % 1;
            if (u < duty || rate === 0) { if (foot.from) { foot.from = null; foot.at[1] = landAt(foot.at[0], foot.at[2]); } foot.lift = 0; foot.fold *= Math.max(0, 1 - 14 * dt); continue; }
            const t = (u - duty) / (1 - duty), togo = (1 - t) * (1 - duty) / rate;
            foot.from ??= [...foot.at];
            const to = this.under(legs[i], this.speed * (togo + 0.5 * duty / rate)), k = smooth(0.05, 0.95, t), up = Math.sin(Math.PI * t);
            foot.at = foot.from.map((v, j) => mix(v, to[j], k));
            foot.lift = up * mix(0.07, 0.16, this.trot);
            foot.fold = Math.sin(Math.PI * Math.min(1, t * 1.25)) * mix(0.75, 1.25, this.trot);
        }
        const fore = landAt(this.x + front * s, this.z + front * c), hind = landAt(this.x + rear * s, this.z + rear * c), ease = Math.min(1, 7 * dt);
        this.pitch += (-Math.atan2(fore - hind, front - rear) * 0.9 - this.pitch) * ease;
        // (A step down is reached by the whole of it sinking.)
        this.high += (mix(hind, fore, rear / (rear - front)) - 0.012 - this.high) * ease;
        this.head += (this.down - this.head) * Math.min(1, 1.6 * dt);
        this.gaze += (this.look - this.gaze) * Math.min(1, 3 * dt);
        this.calling -= dt;
        this.cry += ((this.calling > 0 ? 1 : 0) - this.cry) * Math.min(1, 3.5 * dt);
    }
    /** Bend its bones to where it is, and draw it there. */
    set() {
        const { pose, pitch, t, trot, frame: { bones, legs, neck, of: B, at: AT } } = this, h = this.head, busy = Math.min(1, this.speed);
        const local = [];   // each bone's turn about x and then y, and its place, before the body's own turn
        const put = (i, p, ax, ay = 0) => { local[i] = [p, ax, ay]; };
        const bob = 0.022 * trot * Math.cos(4 * Math.PI * this.round) + 0.006 * busy * Math.cos(4 * Math.PI * this.round) - 0.025 * h;
        const breath = 0.004 * Math.sin(t * 1.9);
        const hang = (i, ax, ay = 0) => {
            const from = bones[i][2], [p, a, y] = local[from], o = AT[i].map((v, j) => v - AT[from][j]);
            const cy = o[1] * Math.cos(a) - o[2] * Math.sin(a), cz = o[1] * Math.sin(a) + o[2] * Math.cos(a), s = Math.sin(y), c = Math.cos(y);
            put(i, [p[0] + o[0] * c + cz * s, p[1] + cy, p[2] - o[0] * s + cz * c], a + ax, y + ay);
        };
        put(B.pelvis, [0, AT[0][1] + bob, AT[0][2]], 0.02 * h);
        hang(B.loin, 0.02 * h);
        hang(B.chest, 0.05 * h + breath);
        const nod = 0.05 * busy * Math.sin(4 * Math.PI * this.round + 1), crop = h * 0.07 * Math.sin(t * 2.3) * smooth(0.8, 1, h), g = this.gaze * (1 - h);
        // Its neck: up and a little forward, or let down till its lips are in the grass.
        // (Calling, it stretches its neck out and lays its head back.)
        const cry = this.cry * (1 - h), { up, down } = neck;
        hang(B.neck0, mix(up[0] + 0.2 * trot, down[0], h) + 0.3 * cry + nod, 0.25 * g + 0.12 * h * Math.sin(t * 0.31));
        hang(B.neck1, mix(up[1], down[1], h), 0.3 * g + 0.1 * h * Math.sin(t * 0.31));
        hang(B.neck2, mix(up[2], down[2], h), 0.25 * g);
        hang(B.head, mix(up[3] - 0.25 * trot, down[3], h) - 0.75 * cry + crop - nod, 0.2 * g + 0.15 * h * Math.sin(t * 0.8));
        const flick = (o) => Math.max(0, Math.sin(t * 0.9 + o) * Math.sin(t * 2.3 + 2 * o) - 0.55) * Math.sin(t * 21);
        hang(B['ear+'], 0.2 * flick(0), 0.9 * flick(0) - 0.2 * h); hang(B['ear-'], 0.2 * flick(2), -0.9 * flick(2) + 0.2 * h);
        hang(B.tail, -0.5 * Math.max(0, flick(4)) * 2, 1.2 * flick(4));
        const cosp = Math.cos(pitch), sinp = Math.sin(pitch), cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
        for (const [i, leg] of legs.entries()) {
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
