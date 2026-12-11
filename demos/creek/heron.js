// heron.js — a grey heron that fishes the shallows: it stands a long while
// with its neck drawn in, stalks on a step or two, strikes, and when it tires
// of the place, or one comes too near, springs up and rows off along the
// stream on bowed wings.
import { hook } from "/lib/nature/build.js";
import { flesh } from "/lib/nature/flesh.js";
import { random, smooth, middle, halfWidth, pastEdge, landAt } from "/app/land.js";
import { fair } from "/lib/nature/weather.js";

const mix = (a, b, t) => a + (b - a) * t, over = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

// It standing straight, +Z its way, +X its left, its feet on 0 (m). Its neck
// goes straight up from NAPE, in JOINTS of LINK m, to its head.
const JOINTS = 7, LINK = 0.065, NAPE = [0, 0.64, 0.12], HEAD = [0, NAPE[1] + JOINTS * LINK, NAPE[2]];
const HIP = [0, 0.5, -0.02], HEEL = [0, 0.27, -0.04], FOOT = [0, 0.008, 0], APART = 0.04;
const SHOULDER = [0.045, 0.62, 0.06], WRIST = [0.4, 0.62, 0.06], HALF = 0.9;
const BONES = { body: 0, neck: 1, head: 1 + JOINTS, leg: 2 + JOINTS, wing: 8 + JOINTS, count: 12 + JOINTS };
const AT = [[0, 0.56, 0], ...Array.from({ length: JOINTS }, (_, i) => [0, NAPE[1] + i * LINK, NAPE[2]]), HEAD];
for (const side of [1, -1]) for (const [, y, z] of [HIP, HEEL, FOOT]) AT.push([APART * side, y, z]);
for (const side of [1, -1]) for (const [x, y, z] of [SHOULDER, WRIST]) AT.push([x * side, y, z]);

const GREY = [0.088, 0.102, 0.12], SLATE = [0.05, 0.058, 0.07], COAL = [0.012, 0.013, 0.017], WHITE = [0.5, 0.485, 0.45], ASH = [0.24, 0.23, 0.22], HORN = [0.3, 0.2, 0.06], SHANK = [0.1, 0.08, 0.045], TIP = [0.12, 0.085, 0.04];

/** Its plumage at a place on its body, facing n. */
function plumage([x, y, z], [, ny, nz]) {
    if (y > HEAD[1] - 0.012) {
        // A white face, a black stripe over each eye to the crest.
        const up = y - HEAD[1], stripe = smooth(0.004, 0.009, Math.abs(x)) * smooth(0.012, 0.017, up) * smooth(0.04, 0.025, z - HEAD[2]);
        return over(WHITE, COAL, stripe);
    }
    if (y > NAPE[1] + 0.02) return over(WHITE, ASH, 0.35 + 0.65 * smooth(0.3, -0.6, nz));
    // Grey above, pale beneath, black at the bend of the wing and along its flank, dark quills over the rump.
    let c = over(WHITE, GREY, smooth(-0.35, 0.1, ny));
    c = over(c, COAL, smooth(0.025, 0.01, Math.abs(y - 0.5 - 0.35 * z)) * smooth(0.02, 0.04, Math.abs(x)) * smooth(-0.14, -0.05, z) * 0.85);
    c = over(c, COAL, smooth(0.045, 0.02, Math.hypot(z - 0.1, y - 0.6)) * smooth(0.035, 0.05, Math.abs(x)) * 0.65);
    c = over(c, SLATE, smooth(-0.1, -0.2, z) * smooth(-0.2, 0.2, ny));
    if (y < 0.46) c = over(c, WHITE, 0.7);
    return z > 0.09 && nz > 0 ? over(c, WHITE, smooth(0, 0.6, nz)) : c;
}

/** Its mesh and skin. */
function build() {
    const parts = [], put = (bone, a, b, ra, rb, flat = 1) => parts.push({ bone, a, b, ra, rb, flat });
    put(0, [0, 0.505, -0.2], [0, 0.555, -0.04], 0.03, 0.08, 0.78);
    put(0, [0, 0.555, -0.04], [0, 0.595, 0.06], 0.08, 0.072, 0.8);
    put(0, [0, 0.595, 0.06], [0, 0.625, 0.12], 0.066, 0.038, 0.85);
    for (let i = 0; i < JOINTS; i++) put(BONES.neck + i, AT[1 + i], AT[2 + i], mix(0.031, 0.0185, Math.min(1, i / 3)), mix(0.031, 0.0185, Math.min(1, (i + 1) / 3)), 0.8);
    const [, hy, hz] = HEAD;
    put(BONES.head, [0, hy + 0.006, hz - 0.016], [0, hy + 0.01, hz + 0.022], 0.0195, 0.0185, 0.82);
    put(BONES.head, [0, hy + 0.01, hz + 0.022], [0, hy + 0.003, hz + 0.052], 0.0175, 0.011, 0.8);
    for (const [k, side] of [1, -1].entries()) {
        // (Its wings folded on its sides, and its thighs.)
        put(0, [0.05 * side, 0.605, 0.07], [0.056 * side, 0.55, -0.07], 0.042, 0.052, 0.5);
        put(0, [0.056 * side, 0.55, -0.07], [0.016 * side, 0.485, -0.27], 0.052, 0.014, 0.5);
        put(BONES.leg + 3 * k, [0.036 * side, 0.5, -0.02], [APART * side, 0.4, -0.028], 0.036, 0.012, 0.8);
    }
    const made = flesh(parts, 0.0068, 0.006, 0.012), { positions: p, normals: n, indices } = made, colors = [], uvs = [], weights = [...made.weights], bones = [...made.bones], normals = [...n];
    for (let i = 0; i < p.length; i += 3) {
        const at = [p[i], p[i + 1], p[i + 2]], facing = [n[i], n[i + 1], n[i + 2]], neck = smooth(NAPE[1] - 0.02, NAPE[1] + 0.06, at[1]) * smooth(HEAD[1] - 0.03, HEAD[1] - 0.08, at[1]);
        // (w: 1 feathered, 2 its neck, where uv.x is how far round from the front.)
        colors.push(...plumage(at, facing), 1 + neck);
        uvs.push(neck > 0 ? Math.abs(Math.atan2(at[0], at[2] - NAPE[2])) / Math.PI : at[2] + 0.35 * at[0], at[1]);
    }
    const vertex = (at, normal, color, plume, held) => {
        const l = Math.hypot(...normal) || 1, w = [0, 0, 0, 0], b = [0, 0, 0, 0];
        p.push(...at); normals.push(...normal.map((v) => v / l)); colors.push(...color, plume); uvs.push(at[2] + 0.35 * at[0], at[1]);
        for (const [i, [bone, share]] of held.entries()) { b[i] = bone; w[i] = share; }
        bones.push(...b); weights.push(...w);
        return p.length / 3 - 1;
    };
    const sheet = (rows, flip) => {
        for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < rows[j].length; i++) {
            const [a, b, c, d] = [rows[j][i], rows[j][i + 1], rows[j + 1][i], rows[j + 1][i + 1]];
            indices.push(...(flip ? [a, c, b, b, c, d] : [a, b, c, b, d, c]));
        }
    };
    /** A rod along `line`, its radii, `tall` times as high as wide. */
    const rod = (line, radii, color, plume, held, sides = 8, tall = 1) => {
        sheet(line.map((at, k) => {
            const a = line[Math.max(0, k - 1)], b = line[Math.min(line.length - 1, k + 1)], d = b.map((v, i) => v - a[i]), l = Math.hypot(...d), w = d.map((v) => v / l);
            let e = [1 - w[0] * w[0], -w[0] * w[1], -w[0] * w[2]];
            const m = Math.hypot(...e); e = e.map((v) => v / m);
            const f = [w[1] * e[2] - w[2] * e[1], w[2] * e[0] - w[0] * e[2], w[0] * e[1] - w[1] * e[0]];
            return Array.from({ length: sides + 1 }, (_, i) => {
                const q = i / sides * 2 * Math.PI, o = e.map((v, j) => v * Math.cos(q) + f[j] * tall * Math.sin(q));
                return vertex(at.map((v, j) => v + o[j] * radii[k]), o, typeof color === 'function' ? color(k / (line.length - 1)) : color, plume, held);
            });
        }), false);
    };
    const head = [[BONES.head, 1]], on = (x, y, z) => [x, hy + y, hz + z];
    rod([on(0, 0.004, 0.045), on(0, 0.002, 0.08), on(0, -0.002, 0.13), on(0, -0.007, 0.185)], [0.0095, 0.0075, 0.0048, 0.0006], (t) => over(HORN, TIP, t), 0, head, 10, 1.25);
    for (const side of [1, -1]) {
        rod([on(0.009 * side, 0.022, -0.012), on(0.011 * side, 0.015, -0.05), on(0.007 * side, 0, -0.095), on(0.004 * side, -0.018, -0.14)], [0.0035, 0.0035, 0.0022, 0.0004], COAL, 1, head, 5);
        // An eye, yellow, its pupil black.
        for (const [r, out, color] of [[0.005, 0.0122, [0.55, 0.38, 0.03]], [0.003, 0.0152, COAL]]) {
            const c = on(side * out, 0.012, 0.03);
            sheet(Array.from({ length: 6 }, (_, j) => Array.from({ length: 9 }, (_, i) => {
                const a = j / 5 * Math.PI, b = i / 8 * 2 * Math.PI, d = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
                return vertex(c.map((v, k) => v + d[k] * r), d, color, 0, head);
            })), false);
        }
    }
    // Long pale plumes down its breast.
    for (let i = 0; i < 9; i++) {
        const x = (i / 8 - 0.5) * 0.05, long = 0.13 - Math.abs(x) * 1.4;
        rod([[x * 0.8, 0.615, 0.148 - 8 * x * x], [x, 0.615 - 0.4 * long, 0.163 - 12 * x * x], [x * 1.1, 0.615 - long, 0.15 - 12 * x * x]], [0.006, 0.0055, 0.0006], over(WHITE, GREY, 0.2 + 0.3 * (i % 2)), 1, [[0, 1]], 5);
    }
    for (const [k, side] of [1, -1].entries()) {
        const leg = BONES.leg + 3 * k, x = APART * side, at = ([, y, z], dy = 0, dz = 0) => [x, y + dy, z + dz];
        rod([at(HIP, -0.07, -0.004), at(HEEL, 0.02, 0.001)], [0.0085, 0.0062], SHANK, 0, [[leg, 1]]);
        rod([at(HEEL, 0.024), at(HEEL, 0), at(HEEL, -0.024)], [0.006, 0.0098, 0.006], SHANK, 0, [[leg + 1, 0.5], [leg, 0.5]]);
        rod([at(HEEL, -0.018, 0.003), at(FOOT, 0.004)], [0.0062, 0.0056], SHANK, 0, [[leg + 1, 1]]);
        for (const [a, l] of [[-0.42, 0.075], [0, 0.085], [0.42, 0.075], [Math.PI, 0.055]]) rod([at(FOOT), [x + 0.5 * l * Math.sin(a), 0.006, 0.5 * l * Math.cos(a)], [x + l * Math.sin(a), 0.002, l * Math.cos(a)]], [0.0055, 0.0045, 0.0015], SHANK, 0, [[leg + 2, 1]], 6);
        // A wing spread, broad and blunt, its hand's feathers slotted. Two skins.
        const wing = BONES.wing + 2 * k, SPANS = 44;
        for (const top of [true, false]) {
            const rows = Array.from({ length: SPANS + 1 }, (_, j) => {
                const t = j / SPANS, x0 = mix(SHOULDER[0] - 0.02, HALF, t), bend = smooth(0.32, 0.5, t);
                const lead = 0.1 + 0.045 * smooth(0, 0.42, t) - 0.24 * Math.max(0, t - 0.48) ** 1.6, trail = -0.17 - 0.035 * Math.sin(3 * t) + 0.19 * smooth(0.62, 1, t) ** 1.5 + (t > 0.7 ? 0.05 * smooth(0.7, 0.8, t) * (0.5 + 0.5 * Math.cos((t - 0.7) * 125)) : 0.008 * Math.cos(t * 125));
                return [0, 0.12, 0.3, 0.55, 0.8, 1].map((u) => {
                    const chord = lead - trail, y = SHOULDER[1] + chord * 0.13 * Math.sin(Math.PI * Math.sqrt(u)) + (top ? 1 : -1) * 0.007 * (1 - u) * (1 - 0.8 * t);
                    const quill = Math.max(smooth(0.38, 0.5, u), smooth(0.55, 0.7, t)), color = top ? over(GREY, COAL, quill) : over(over(GREY, SLATE, 0.4), COAL, 0.8 * quill);
                    const made = vertex([side * x0, y, lead - chord * u], [0.1 * side * t, top ? 1 : -1, top ? 0.5 * (0.5 - u) : 0], color, 1, [[wing, 1 - bend], [wing + 1, bend]]);
                    // (Its uv is how far out on it, over 10, and how far back.)
                    uvs.splice(-2, 2, 10 + t, u);
                    return made;
                });
            });
            sheet(rows, (side > 0) === top);
        }
    }
    // Its tail, short and square.
    for (const top of [true, false]) sheet([0, 0.5, 1].map((k) => [-1, -0.5, 0, 0.5, 1].map((u) => vertex([u * (0.022 + 0.022 * k), 0.512 - 0.035 * k - 0.004 * u * u + (top ? 0.0015 : 0), -0.2 - 0.14 * k], [0, top ? 1 : -1, 0], top ? GREY : SLATE, 1, [[0, 1]]))), top);
    const inverse = new Float32Array(16 * BONES.count);
    for (const [i, at] of AT.entries()) { for (const d of [0, 5, 10, 15]) inverse[16 * i + d] = 1; for (const j of [0, 1, 2]) inverse[16 * i + 12 + j] = -at[j]; }
    return {
        mesh: new Mesh({ positions: new Float32Array(p), normals: new Float32Array(normals), colors: new Float32Array(colors), uvs: new Float32Array(uvs), indices: new Uint32Array(indices) }),
        skin: new bro.rigging.SkinData({ boneWeights: new Float32Array(weights), boneIndices: new Uint32Array(bones), inverseBindMatrices: inverse, boneCount: BONES.count }),
    };
}

// How it holds itself: each joint of its neck and then its head, by how far
// it leans on from upright (the head from level), and its body from standing (radians).
const POSES = {
    rest: { neck: [1.85, 1.0, -0.6, -1.65, -1.15, 0.3, 1.2, 0.22], body: -0.22 },
    watch: { neck: [1.5, 1.05, 0.35, -0.25, -0.1, 0.5, 1.0, 0.5], body: 0.12 },
    up: { neck: [0.75, 0.3, 0, -0.12, 0, 0.12, 0.3, 0], body: -0.15 },
    strike: { neck: [1.7, 1.9, 2.1, 2.2, 2.25, 2.25, 2.2, 1.15], body: 0.75 },
    swallow: { neck: [0.8, 0.25, -0.1, -0.15, 0, 0.1, 0.2, -0.55], body: -0.2 },
    fly: { neck: [2.1, 1.1, -0.6, -1.5, -1.0, 0.6, 1.5, 0.08], body: 0.36 },
};

// 3x3 turns by rows.
const about = { x: (a) => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)], y: (a) => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)], z: (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1] };
const times = (a, b) => Array.from({ length: 9 }, (_, i) => { const r = 3 * Math.floor(i / 3), c = i % 3; return a[r] * b[c] + a[r + 1] * b[c + 3] + a[r + 2] * b[c + 6]; });
const turned = (m, v) => [0, 3, 6].map((r) => m[r] * v[0] + m[r + 1] * v[1] + m[r + 2] * v[2]);
const turnTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

const NEAR = 11, WARY = 17, HIGH = 5.5;
/** How long it fishes one place before it goes to another of itself, s. */
const STAYS = [80, 210];

/** The heron: update(dt, eye, day), and onFlush, called as it goes up. */
export async function createHeron(scene) {
    const rnd = random(907), { mesh, skin } = build();
    const node = scene.createSkinnedMesh({ name: 'heron', mesh, skin, castsShadow: true });
    node.castsShadow = true;
    await hook(node, 'heron');
    const matrices = new Float32Array(16 * BONES.count);

    /** Somewhere to fish near z: a shallow by the edge of the stream. */
    const shallow = (z0, within = 16) => {
        let best = null, good = -1e9;
        for (let i = 0; i < 300; i++) {
            const z = z0 + (rnd() - 0.5) * within, x = middle(z) + (rnd() < 0.5 ? -1 : 1) * halfWidth(z) * (0.55 + 0.4 * rnd()), y = landAt(x, z);
            const worth = -Math.abs(y + 0.1) * 12 - 0.05 * Math.abs(z - z0);
            if (worth > good) { good = worth; best = [x, y, z]; }
        }
        return best;
    };
    // (To begin with, in sight from the bank.)
    const first = shallow(-15, 5);
    const b = { x: first[0], z: first[2], y: first[1], yaw: Math.PI * 0.85, tilt: 0, roll: 0, open: 0, air: 0, crouch: 0, t: 0, beat: 0, gaze: 0, look: 0, pose: 'watch', neck: [...POSES.watch.neck], body: POSES.watch.body, tuck: 0 };
    /** Where a foot stands when it stands at (x, z). */
    const under = (k, x, z, yaw) => { const s = k ? -APART : APART, px = x + s * Math.cos(yaw), pz = z - s * Math.sin(yaw); return [px, landAt(px, pz), pz]; };
    let feet = [0, 1].map((k) => under(k, b.x, b.z, b.yaw)), step = null, next = 0, to = null, left = 12, doing = 'watch', flight = null, struck = false, tired = 55;
    const land = (x, z) => { b.x = x; b.z = z; b.y = landAt(x, z); feet = [0, 1].map((k) => under(k, x, z, b.yaw)); step = null; to = null; };

    /** It goes up, and off along the stream to fish at z: unless told where, the way it is from the eye already. */
    const leave = (eye, z = b.z + (b.z < eye[2] ? -1 : 1) * (48 + 22 * rnd())) => {
        const way = z < b.z ? -1 : 1, end = shallow(z), mine = [b.x, b.y, b.z], long = Math.abs(end[2] - b.z);
        flight = { from: mine, to: end, way, long, whole: long / 7.6 + 2.6, t: -0.22 };
        heron.onFlush?.();
    };
    /** Where its flight has it, s of the way along, flown t s in. */
    const along = (s) => {
        const { from, to: end } = flight, z = mix(from[2], end[2], s), mid = smooth(0, 0.22, s) * smooth(1, 0.8, s);
        const x = mix(mix(from[0], end[0], s), middle(z) + 1.2 * Math.sin(z * 0.13), mid), low = mix(from[1], end[1], s);
        return [x, Math.max(low, low + HIGH * (smooth(-0.1, 0.36, s) - smooth(-0.1, 0.36, 0)) * smooth(1.02, 0.6, s) + 0.5 * mid + Math.max(0, landAt(x, z)) * mid), z];
    };
    const gone = (u) => { let s = 0, all = 0; for (let i = 0; i < 40; i++) { const q = (i + 0.5) / 40, v = 0.05 + smooth(-0.12, 0.2, q) * smooth(1.02, 0.66, q); all += v; s += v * Math.min(1, Math.max(0, u * 40 - i)); } return s / all; };

    const heron = {
        node, bird: b,
        get at() { return [b.x, b.y, b.z]; },
        get aloft() { return Boolean(flight); },
        get feet() { return feet; },
        /** What it is at: rest, watch, step, strike, swallow, up or fly. */
        get doing() { return flight ? 'fly' : doing; },
        onFlush: null,
        /** Called with where its foot or its bill breaks the water, and how hard. */
        onStir: null,
        leave,
        /** Set it to something now, for s seconds. */
        hold(what, s = 1e9) { doing = what; left = s; },
        update(dt, eye, { elevation, grey, rain }) {
            if (dt <= 0) return;
            b.t += dt;
            const off = Math.hypot(b.x - eye[0], b.z - eye[2]);
            if (!flight && off > 130) {
                // Another, up or down the stream.
                const [x, , z] = shallow(eye[2] + (b.z < eye[2] ? -1 : 1) * (60 + 30 * rnd()));
                land(x, z);
            }
            if (!flight && off < NEAR) leave(eye);
            // It tires of a place, and goes to fish another: past the eye as often as not, along the stream.
            if (!flight && (tired -= dt) < 0) {
                tired = STAYS[0] + (STAYS[1] - STAYS[0]) * rnd();
                const z = eye[2] + (b.z < eye[2] ? 1 : -1) * (24 + 20 * rnd()) * (rnd() < 0.6 || off > 60 ? 1 : -1.8);
                if (elevation > 0 && fair({ grey, rain }) && Math.abs(z - b.z) > 26) leave(eye, z);
            }
            if (flight) fly(dt); else stand(dt, off, eye, elevation);
            draw(dt);
        },
    };

    function fly(dt) {
        const f = flight;
        f.t += dt;
        if (f.t < 0) { b.crouch += (0.13 - b.crouch) * Math.min(1, 16 * dt); b.pose = 'up'; doing = 'up'; b.look = 0; b.beat = 0.9; return; }
        const u = f.t / f.whole;
        if (u >= 1) {
            flight = null; b.open = Math.min(b.open, 0.9); b.crouch = 0.08; b.tilt = 0; b.roll = 0;
            land(f.to[0], f.to[2]);
            doing = 'up'; left = 5 + 5 * rnd();
            return;
        }
        const p = along(gone(u)), q = along(gone(Math.min(1, u + 0.01))), d = q.map((v, i) => v - p[i]), flat = Math.hypot(d[0], d[2]);
        const want = turnTo(b.yaw, Math.atan2(d[0], d[2])), bend = Math.max(-2.8 * dt, Math.min(2.8 * dt, want * Math.min(1, 5 * dt)));
        b.yaw += bend;
        b.roll += (Math.max(-0.5, Math.min(0.5, -0.9 * bend / dt)) - b.roll) * Math.min(1, 4 * dt);
        // It rows hard going up, glides in its last yards, and rears and beats back to land.
        const rear = smooth(0.9, 0.97, u), glide = smooth(0.7, 0.76, u) * (1 - rear), hard = 1.15 - 0.5 * smooth(0, 0.22, u) + 0.2 * rear;
        b.beat += dt * 2 * Math.PI * mix(mix(2.9, 2.3, smooth(0, 0.25, u)), 1, glide);
        b.row = hard * (1 - glide);
        b.open = Math.min(1, b.open + dt / 0.22);
        b.air += ((u > 0.04 && u < 0.88 ? 1 : 0) - b.air) * Math.min(1, 2.6 * dt);
        b.pose = u > 0.07 && u < 0.9 ? 'fly' : 'up';
        b.crouch += (0 - b.crouch) * Math.min(1, 8 * dt);
        b.tilt += ((flat > 1e-6 ? -0.45 * Math.atan2(d[1], flat) : 0) - 0.75 * rear - 0.5 * smooth(0.12, 0, u) - b.tilt) * Math.min(1, 6 * dt);
        [b.x, b.y, b.z] = p;
        // (It springs up as it goes, and rises on each stroke.)
        b.y += 0.55 * smooth(0, 0.45, f.t) * smooth(0.5, 0.2, u) - 0.045 * b.row * Math.sin(b.beat);
        // (Its feet let down under it as it comes in.)
        feet = [0, 1].map((k) => { const at = under(k, b.x + 0.05 * Math.sin(b.yaw), b.z + 0.05 * Math.cos(b.yaw), b.yaw); return [at[0], b.y - 0.02, at[2]]; });
    }

    function stand(dt, off, eye, elevation) {
        left -= dt;
        b.open = Math.max(0, b.open - dt / 0.35);
        b.air = Math.max(0, b.air - 3 * dt);
        b.row = 0; b.tilt *= Math.max(0, 1 - 6 * dt); b.roll *= Math.max(0, 1 - 6 * dt);
        const night = elevation < -4;
        if (off < WARY && doing !== 'strike' && doing !== 'swallow') {
            if (doing !== 'up') { doing = 'up'; left = 3 + 4 * rnd(); to = null; }
            b.look = Math.max(-1.2, Math.min(1.2, turnTo(b.yaw, Math.atan2(eye[0] - b.x, eye[2] - b.z))));
        }
        if (doing === 'strike' && left < 0.28 && !struck) { struck = true; heron.onStir?.([b.x + 0.62 * Math.sin(b.yaw + b.gaze), 0, b.z + 0.62 * Math.cos(b.yaw + b.gaze)], 1.3); }
        if (doing !== 'strike') struck = false;
        if (left < 0 && !step) {
            const roll = rnd();
            if (doing === 'strike') { doing = rnd() < 0.5 ? 'swallow' : 'watch'; left = doing === 'swallow' ? 1.5 : 6 + 9 * rnd(); }
            else if (night) { doing = 'rest'; left = 40; }
            else if (doing === 'watch' && roll < 0.45) { doing = 'strike'; left = 0.42; }
            else if (roll < 0.8) {
                // On, along the shallows.
                const a = b.yaw + (rnd() - 0.5) * 1.6, r = 0.3 + 0.9 * rnd(), x = b.x + r * Math.sin(a), z = b.z + r * Math.cos(a), y = landAt(x, z);
                if (y < -0.03 && y > -0.2 && pastEdge(x, z) < -0.1) { to = [x, z]; doing = 'step'; left = 12; }
                else { b.turn = b.yaw + (rnd() - 0.5) * 3; doing = 'step'; to = [b.x, b.z]; left = 4; }
            } else { doing = roll < 0.9 ? 'rest' : 'up'; left = 6 + 14 * rnd(); b.look = (rnd() - 0.5) * 1.6; }
        }
        if (doing !== 'up' && doing !== 'rest') b.look *= Math.max(0, 1 - 2 * dt);
        b.pose = doing === 'step' ? 'watch' : doing;
        // One foot is drawn up as it sleeps.
        b.tuck += ((doing === 'rest' && b.t % 70 > 12 ? 1 : 0) - b.tuck) * Math.min(1, 1.5 * dt);
        b.crouch += ((doing === 'strike' ? 0.07 : doing === 'watch' || doing === 'step' ? 0.03 : 0.004) - b.crouch) * Math.min(1, (doing === 'strike' ? 14 : 3) * dt);
        if (!step && doing === 'step' && to) {
            const dx = to[0] - b.x, dz = to[1] - b.z, far = Math.hypot(dx, dz), aim = far > 0.1 ? Math.atan2(dx, dz) : b.turn ?? b.yaw, bend = turnTo(b.yaw, aim);
            if (far < 0.1 && Math.abs(bend) < 0.15) { to = null; doing = 'watch'; left = 5 + 16 * rnd(); } else {
                // One foot on, high and slow, the body after it.
                const yaw = b.yaw + Math.max(-0.45, Math.min(0.45, bend)), go = far > 0.1 ? Math.min(0.13, far) * Math.max(0, Math.cos(bend)) : 0;
                const ahead = far > 0.1 ? 0.8 * go : 0, at = under(next, b.x + (go + ahead) * Math.sin(yaw), b.z + (go + ahead) * Math.cos(yaw), yaw);
                step = { k: next, from: [...feet[next]], at, t: 0, whole: 1.1 + 0.5 * rnd(), yaw0: b.yaw, yaw, x: b.x, z: b.z };
            }
        }
        if (step) {
            step.t += dt / step.whole;
            const t = Math.min(1, step.t), k = smooth(0.1, 0.95, t), s = step, other = feet[1 - s.k];
            feet[s.k] = s.from.map((v, j) => mix(v, s.at[j], k));
            s.lift = 0.14 * Math.sin(Math.PI * t) ** 1.2;
            b.yaw = mix(s.yaw0, s.yaw, smooth(0.2, 1, t));
            // (Its weight over the foot it stands on, then between the two.)
            const mx = (s.at[0] + other[0]) / 2, mz = (s.at[2] + other[2]) / 2, w = smooth(0.25, 1, t);
            b.x = mix(s.x, mx, w); b.z = mix(s.z, mz, w);
            // (The water closes after the foot that leaves it, and opens to it.)
            if (!s.out && t > 0.15) { s.out = true; heron.onStir?.(s.from, 0.3); }
            if (t >= 1) { next = 1 - s.k; step = null; heron.onStir?.(s.at, 0.4); }
        }
        const low = mix(feet[0][1], feet[1][1], step ? (step.k ? 0.35 : 0.65) : 0.5);
        b.y += (low - b.y) * Math.min(1, 5 * dt);
    }

    function draw(dt) {
        const pose = POSES[b.pose], fast = b.pose === 'strike' ? 30 : b.pose === 'swallow' ? 6 : b.pose === 'fly' ? 4 : 3.2, ease = 1 - Math.exp(-dt * fast);
        for (let i = 0; i <= JOINTS; i++) b.neck[i] += (pose.neck[i] - b.neck[i]) * ease;
        b.body += (pose.body - b.body) * (b.pose === 'strike' ? 1 - Math.exp(-dt * 16) : 1 - Math.exp(-dt * 3));
        // Its head turns in jumps.
        if (b.pose !== 'strike') b.gaze += (b.look - b.gaze) * Math.min(1, 9 * dt);
        const put = (i, m, at, scale = [1, 1, 1]) => {
            const o = AT[i];
            for (const r of [0, 1, 2]) {
                let moved = at[r];
                for (const c of [0, 1, 2]) { const v = m[3 * r + c] * scale[c]; matrices[16 * i + 4 * c + r] = v; moved -= v * o[c]; }
                matrices[16 * i + 12 + r] = moved;
            }
            matrices[16 * i + 15] = 1;
        };
        const whole = times(about.y(b.yaw), times(about.z(b.roll), about.x(b.tilt))), breath = 0.006 * Math.sin(b.t * 1.7);
        const add = (p, m, v) => { const w = turned(m, v); return [p[0] + w[0], p[1] + w[1], p[2] + w[2]]; }, less = (a, c) => a.map((v, i) => v - c[i]);
        // (On the ground it turns about its hips, over its feet.)
        const trunk = times(whole, about.x(b.body + breath)), hips = turned(whole, [0, HIP[1] - b.crouch, HIP[2]]), middleAt = add(hips, trunk, less(AT[0], HIP));
        put(0, trunk, middleAt);
        let at = add(middleAt, trunk, less(AT[1], AT[0]));
        for (let i = 0; i <= JOINTS; i++) {
            // The turn of its gaze goes up its neck, most of it in the last joints.
            const m = times(whole, times(about.y(b.gaze * smooth(1, JOINTS, i)), about.x(b.neck[i])));
            put(BONES.neck + i, m, at);
            at = add(at, m, [0, LINK, 0]);
        }
        for (const [k, side] of [1, -1].entries()) {
            // Each leg, to its foot: the heel back, the thigh's end on.
            const hip = add(middleAt, trunk, less([APART * side, HIP[1], HIP[2]], AT[0])), lift = step?.k === k ? step.lift ?? 0 : 0, tuck = k ? b.tuck : 0;
            const f = feet[k], d = [f[0] - b.x - hip[0], f[1] + FOOT[1] + lift + 0.24 * tuck - b.y - hip[1], f[2] - b.z - hip[2]], s = Math.sin(b.yaw), c = Math.cos(b.yaw);
            const ahead = d[0] * s + d[2] * c + 0.05 * tuck, aside = d[0] * c - d[2] * s, l1 = Math.hypot(HIP[1] - HEEL[1], HIP[2] - HEEL[2]), l2 = Math.hypot(HEEL[1] - FOOT[1], HEEL[2] - FOOT[2]);
            const far = Math.min(l1 + l2 - 0.002, Math.hypot(d[1], ahead)), lean = Math.atan2(-ahead, -d[1]);
            const knee = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + far * far - l2 * l2) / (2 * l1 * far)))), heel = Math.acos(Math.max(-1, Math.min(1, (l2 * l2 + far * far - l1 * l1) / (2 * l2 * far))));
            const rest = [Math.atan2(HIP[2] - HEEL[2], HIP[1] - HEEL[1]), Math.atan2(HEEL[2] - FOOT[2], HEEL[1] - FOOT[1])];
            const out = about.z(Math.max(-0.4, Math.min(0.4, Math.atan2(aside, -d[1]))) * (1 - b.air));
            let place = hip;
            for (const [i, a] of [mix(lean + knee - rest[0], 1.25, b.air), mix(lean - heel - rest[1], 1.72, b.air), mix(lift * 4 + 1.1 * tuck, 2.95, b.air)].entries()) {
                const m = times(i < 2 ? times(whole, out) : whole, about.x(a)), bone = BONES.leg + 3 * k + i;
                put(bone, m, place);
                if (i < 2) place = add(place, m, less(AT[bone + 1], AT[bone]));
            }
            // Each wing: shut, it is the one folded on its side; it opens as it is raised.
            const bone = BONES.wing + 2 * k, open = smooth(0, 1, b.open), row = b.row ?? 0, stroke = Math.sin(b.beat), fold = 1 - open;
            const arm = 0.2 + 0.78 * row * stroke, hand = arm - 0.34 - 0.1 * (1 - row) + 0.55 * row * Math.sin(b.beat - 1.0), sweep = 0.15 * row * Math.cos(b.beat) + 1.1 * fold;
            const shoulder = add(middleAt, trunk, less(AT[bone], AT[0])), m = times(whole, times(about.z(side * arm), times(about.y(side * sweep), about.x(-0.08 - 0.2 * row * Math.cos(b.beat))))), h = times(whole, times(about.z(side * hand), about.y(side * (sweep + 0.12 + 0.9 * fold))));
            const size = [Math.max(1e-3, open), Math.max(1e-3, Math.min(1, 5 * open)), Math.max(1e-3, Math.min(1, 2 * open))];
            put(bone, m, shoulder, size);
            put(bone + 1, h, add(shoulder, m, less(AT[bone + 1], AT[bone]).map((v) => v * open)), size);
        }
        node.position = [b.x, b.y, b.z];
        node.setSkinningMatrices(matrices);
    }
    draw(1e-3);
    return heron;
}
