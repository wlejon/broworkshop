// heron.js — a grey heron that hunts where its place has it (a stream's
// shallows, a meadow's grass): it stands a long while with its neck drawn in,
// stalks on a step or two, strikes, and when it tires of the place, or one
// comes too near, springs up and rows off on bowed wings to hunt another.
// (The engine's creature rig poses it.)
import { hook } from "/lib/nature/build.js";
import { footing } from "/lib/nature/footing.js";
import { random, smooth } from "/lib/nature/noise.js";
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
    const made = bro.creature.flesh(parts, { cell: 0.0068, melt: 0.006, share: 0.012 }), n = made.normals, p = [...made.positions], indices = [...made.indices], colors = [], uvs = [], weights = [...made.weights], bones = [...made.bones], normals = [...n];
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
/** How fast it takes each pose (1/s). */
const QUICK = { strike: 30, swallow: 6, fly: 4 };
/** Its legs in flight, trailed out behind: hip, heel and foot, from upright. */
const TRAIL = [1.25, 1.72, 2.95];

/** Its bones, legs, gait and poses, for scene.createCreature. */
function rig() {
    const names = ['body', ...Array.from({ length: JOINTS }, (_, i) => `neck${i}`), 'head', 'hip+', 'heel+', 'foot+', 'hip-', 'heel-', 'foot-', 'shoulder+', 'wrist+', 'shoulder-', 'wrist-'];
    const parent = [-1, ...Array.from({ length: JOINTS + 1 }, (_, i) => i), 0, 9, 10, 0, 12, 13, 0, 15, 0, 17];
    // (Each joint is held from the one before it: the poses above are from upright.)
    const held = (name) => {
        const { neck, body } = POSES[name];
        return { name, bones: [{ bone: 0, rot: [body, 0, 0] }, ...neck.map((a, i) => ({ bone: BONES.neck + i, rot: [a - (i ? neck[i - 1] : body), 0, 0] }))] };
    };
    const wings = (fn) => [1, -1].flatMap((side, k) => fn(side, BONES.wing + 2 * k));
    // (Its gaze goes up its neck, most of it in the last joints.)
    const gaze = Array.from({ length: JOINTS + 1 }, (_, i) => smooth(1, JOINTS, i));
    return {
        bones: names.map((name, i) => [name, AT[i], parent[i]]),
        legs: [0, 1].map((k) => ({ bones: [0, 1, 2].map((i) => BONES.leg + 3 * k + i), footLevel: 1, footFold: 1 })),
        // A slow stalk, one foot and then the other, high and slow.
        gaits: [{ name: 'stalk', speed: 0, duty: 0.72, phases: [0, 0.5], lift: 0.13, fold: 0.9, bob: 0, stride: [0.2, 0.7] }],
        accel: 1.2, pitchFollow: 0, rollFollow: 0, sink: 0, bodyEase: 5,
        poses: [
            ...Object.keys(POSES).map(held),
            // Its breath, and its wings as they are spread (shut, they are drawn in to nothing: the folded wing is its body's).
            { name: 'breath', weight: 1, rate: 1.7 / (2 * Math.PI), bones: [{ bone: 0, rot: [0, 0, 0], swing: [0.006, 0, 0] }, ...wings((side, w) => [{ bone: w, rot: [-0.08, 0, 0.2 * side] }, { bone: w + 1, rot: [0, 0.12 * side, -0.44 * side] }])] },
            { name: 'shut', weight: 1, bones: wings((side, w) => [{ bone: w, rot: [0, 1.1 * side, 0], scale: [1e-3, 1e-3, 1e-3] }, { bone: w + 1, rot: [0, 0.9 * side, 0], scale: [1e-3, 1e-3, 1e-3] }]) },
            // A wing beat: the arm up and down, swept on as it goes up, the hand after it.
            { name: 'beat', rate: 2.5, bones: wings((side, w) => [
                { bone: w, rot: [0, 0, 0], swing: [-0.2, 0.15 * side, 0.78 * side], phase: [Math.PI / 2, Math.PI / 2, 0] },
                { bone: w + 1, rot: [0, 0, 0.1 * side], swing: [0, 0, 0.669 * side], phase: [0, 0, -2.377] },
            ]) },
            { name: 'trail', bones: [0, 1].flatMap((k) => TRAIL.map((a, i) => ({ bone: BONES.leg + 3 * k + i, rot: [a - (i ? TRAIL[i - 1] : POSES.fly.body), 0, 0] }))) },
        ],
        look: { bones: gaze.map((_, i) => BONES.neck + i), share: gaze.map((g, i) => g - (i ? gaze[i - 1] : 0)), maxYaw: 1.2, maxPitch: 0, ease: 9 },
    };
}

const turnTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const HIGH = 5.5;

/**
 * The heron in its `place`, which says where it may be:
 * - `ground(x, z)`: the land's height;
 * - `first(rnd)`: [x, y, z] where it is to begin with, and `yaw`;
 * - `spot(z | [x, z], rnd)`: [x, y, z], somewhere to hunt near there;
 * - `step(x, z)`: whether it may step there as it stalks;
 * - `away(at, eye, rnd)`: where it makes for when it is put up (a spot's near);
 * - `tired(at, eye, off, rnd)`: where it goes when it tires of a place, or null to stay;
 * - `anew(at, eye, off, rnd)`: [x, y, z] to be put down at afresh, out of the way, or null;
 * - `route(x, z, mid)`: the x its flight bends to, `mid` of the way from a straight line;
 * - `near`, `wary`: how near the eye may come before it goes up, and before it watches it;
 * - `stays`: [s, s], how long it hunts one place before it tires of it.
 * update(dt, eye, day); onFlush, called as it goes up; onStir.
 */
export async function createHeron(scene, place) {
    const { ground: landAt, near: NEAR, wary: WARY, stays: STAYS } = place;
    // (Its footing laid finely: it may stand on a bed that falls away.)
    const rnd = random(place.seed ?? 907), { mesh, skin } = build(), bed = footing(landAt, { tile: 4, cell: 0.05 });
    const shallow = (near) => place.spot(near, rnd);
    const first = place.first(rnd);
    bed.cover(first[0], first[2], 3);
    const c = scene.createCreature({ name: 'heron', mesh, skin, castsShadow: true, ...rig(), ground: bed.ground, at: [first[0], first[2]], yaw: place.yaw ?? 0, step: 'manual' });
    const node = c.node;
    await hook(node, 'heron');
    const b = { t: 0, look: 0, crouch: 0, open: 0, air: 0, row: 0, beat: 2.5, stroke: 0, tuck: 0, tilt: 0, roll: 0, yaw: c.yaw, pose: 'watch' };
    let to = null, face = null, left = 12, doing = 'watch', flight = null, struck = false, tired = 55, aloftAt = null;
    const land = (x, z) => { bed.cover(x, z, 3); c.drive = 'walk'; c.place(x, z, b.yaw); to = face = null; aloftAt = null; };

    /** It goes up, and off to hunt near `near` (a z, or [x, z]): unless told where, where its place has it go when put up. */
    const leave = (eye, near = place.away([c.x, c.y, c.z], eye, rnd)) => {
        const end = shallow(near), mine = [c.x, c.y, c.z], long = Math.hypot(end[0] - c.x, end[2] - c.z);
        flight = { from: mine, to: end, long, whole: long / 7.6 + 2.6, t: -0.22 };
        b.yaw = c.yaw;
        heron.onFlush?.();
    };
    /** Where its flight has it, s of the way along. */
    const along = (s) => {
        const { from, to: end } = flight, z = mix(from[2], end[2], s), mid = smooth(0, 0.22, s) * smooth(1, 0.8, s);
        const x = place.route(mix(from[0], end[0], s), z, mid), low = mix(from[1], end[1], s);
        return [x, Math.max(low, low + HIGH * (smooth(-0.1, 0.36, s) - smooth(-0.1, 0.36, 0)) * smooth(1.02, 0.6, s) + 0.5 * mid + Math.max(0, landAt(x, z)) * mid), z];
    };
    const gone = (u) => { let s = 0, all = 0; for (let i = 0; i < 40; i++) { const q = (i + 0.5) / 40, v = 0.05 + smooth(-0.12, 0.2, q) * smooth(1.02, 0.66, q); all += v; s += v * Math.min(1, Math.max(0, u * 40 - i)); } return s / all; };

    const heron = {
        node, creature: c,
        get at() { return aloftAt ? [...aloftAt] : [c.x, c.y, c.z]; },
        get bird() { const [x, y, z] = this.at; return { x, y, z, yaw: c.yaw }; },
        get aloft() { return Boolean(flight); },
        /** Where each foot is ([x, y, z]). */
        get feet() { return c.feet.map((f) => f.at); },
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
            const off = Math.hypot(c.x - eye[0], c.z - eye[2]);
            const anew = flight ? null : place.anew([c.x, c.y, c.z], eye, off, rnd);
            // (Another, out of the way, where its place would have one.)
            if (anew) land(anew[0], anew[2]);
            if (!flight && off < NEAR) leave(eye);
            // It tires of a place, and goes to hunt another (in daylight and fair weather).
            if (!flight && (tired -= dt) < 0) {
                tired = STAYS[0] + (STAYS[1] - STAYS[0]) * rnd();
                const near = place.tired([c.x, c.y, c.z], eye, off, rnd);
                if (near !== null && elevation > 0 && fair({ grey, rain })) leave(eye, near);
            }
            if (flight) fly(dt); else stand(dt, off, eye, elevation);
            pose(dt);
            if (!flight) bed.cover(c.x, c.z, 1.5);
            c.step(dt);
            // (The water closes after a foot that leaves it, and opens to one set down.)
            for (const f of c.footfalls()) heron.onStir?.(f.at, f.kind === 'lift' ? 0.3 : 0.4);
            if (b.t % 20 < dt) bed.tidy();
        },
    };

    function fly(dt) {
        const f = flight;
        f.t += dt;
        if (f.t < 0) { b.crouch += (0.13 - b.crouch) * Math.min(1, 16 * dt); b.pose = 'up'; doing = 'up'; b.look = 0; return; }
        const u = f.t / f.whole;
        if (u >= 1) {
            flight = null; b.open = Math.min(b.open, 0.9); b.crouch = 0.08; b.tilt = 0; b.roll = 0; b.air = 0;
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
        b.beat = mix(mix(2.9, 2.3, smooth(0, 0.25, u)), 1, glide);
        b.stroke += dt * 2 * Math.PI * b.beat;
        b.row = hard * (1 - glide);
        b.open = Math.min(1, b.open + dt / 0.22);
        b.air += ((u > 0.04 && u < 0.88 ? 1 : 0) - b.air) * Math.min(1, 2.6 * dt);
        b.pose = u > 0.07 && u < 0.9 ? 'fly' : 'up';
        b.crouch += (0 - b.crouch) * Math.min(1, 8 * dt);
        b.tilt += ((flat > 1e-6 ? -0.45 * Math.atan2(d[1], flat) : 0) - 0.75 * rear - 0.5 * smooth(0.12, 0, u) - b.tilt) * Math.min(1, 6 * dt);
        // (It springs up as it goes, and rises on each stroke.)
        p[1] += 0.55 * smooth(0, 0.45, f.t) * smooth(0.5, 0.2, u) - 0.045 * b.row * Math.sin(b.stroke);
        aloftAt = p;
        c.setFree(p[0], p[1], p[2], b.yaw);
    }

    function stand(dt, off, eye, elevation) {
        left -= dt;
        b.open = Math.max(0, b.open - dt / 0.35);
        b.air = Math.max(0, b.air - 3 * dt);
        b.row = 0; b.tilt *= Math.max(0, 1 - 6 * dt); b.roll *= Math.max(0, 1 - 6 * dt);
        const night = elevation < -4, stepping = c.feet.some((f) => f.lifted);
        if (off < WARY && doing !== 'strike' && doing !== 'swallow') {
            if (doing !== 'up') { doing = 'up'; left = 3 + 4 * rnd(); to = null; }
            b.look = Math.max(-1.2, Math.min(1.2, turnTo(c.yaw, Math.atan2(eye[0] - c.x, eye[2] - c.z))));
        }
        if (doing === 'strike' && left < 0.28 && !struck) { struck = true; heron.onStir?.([c.x + 0.62 * Math.sin(c.yaw + c.lookYaw), 0, c.z + 0.62 * Math.cos(c.yaw + c.lookYaw)], 1.3); }
        if (doing !== 'strike') struck = false;
        if (left < 0 && !stepping) {
            const roll = rnd();
            if (doing === 'strike') { doing = rnd() < 0.5 ? 'swallow' : 'watch'; left = doing === 'swallow' ? 1.5 : 6 + 9 * rnd(); }
            else if (night) { doing = 'rest'; left = 40; }
            else if (doing === 'watch' && roll < 0.45) { doing = 'strike'; left = 0.42; }
            else if (roll < 0.8) {
                // On, where it hunts.
                const a = c.yaw + (rnd() - 0.5) * 1.6, r = 0.3 + 0.9 * rnd(), x = c.x + r * Math.sin(a), z = c.z + r * Math.cos(a);
                if (place.step(x, z)) { to = [x, z]; face = null; doing = 'step'; left = 12; }
                else { face = c.yaw + (rnd() - 0.5) * 3; doing = 'step'; to = [c.x, c.z]; left = 4; }
            } else { doing = roll < 0.9 ? 'rest' : 'up'; left = 6 + 14 * rnd(); b.look = (rnd() - 0.5) * 1.6; }
        }
        if (doing !== 'up' && doing !== 'rest') b.look *= Math.max(0, 1 - 2 * dt);
        b.pose = doing === 'step' ? 'watch' : doing;
        // One foot is drawn up as it sleeps.
        b.tuck += ((doing === 'rest' && b.t % 70 > 12 ? 1 : 0) - b.tuck) * Math.min(1, 1.5 * dt);
        b.crouch += ((doing === 'strike' ? 0.07 : doing === 'watch' || doing === 'step' ? 0.03 : 0.004) - b.crouch) * Math.min(1, (doing === 'strike' ? 14 : 3) * dt);
        c.going = 0; c.turn = 0;
        if (doing === 'step' && to) {
            // On, slowly, turning as it goes.
            const dx = to[0] - c.x, dz = to[1] - c.z, far = Math.hypot(dx, dz), aim = far > 0.1 ? Math.atan2(dx, dz) : face ?? c.yaw, bend = turnTo(c.yaw, aim);
            if (far < 0.1 && Math.abs(bend) < 0.15) { to = face = null; doing = 'watch'; left = 5 + 16 * rnd(); }
            else {
                c.turn = Math.max(-0.5, Math.min(0.5, 1.5 * bend));
                c.going = far > 0.1 ? 0.12 * Math.max(0, Math.cos(bend)) * (0.3 + 0.7 * smooth(0, 0.4, far)) : 0;
            }
        }
        b.yaw = c.yaw;
    }

    function pose(dt) {
        const fast = QUICK[b.pose] ?? 3.2;
        for (const name of Object.keys(POSES)) c.pose(name, name === b.pose ? 1 : 0, fast);
        // (These it eases itself.)
        c.pose('shut', 1 - smooth(0, 1, b.open), 0);
        c.pose('beat', b.row, 0);
        c.poseRate('beat', b.beat);
        c.pose('trail', b.air, 0);
        for (const k of [0, 1]) c.grounded(1 - b.air, k, true);
        c.footRaise(1, 0.24 * b.tuck);
        c.height = -b.crouch;
        c.tilt = b.tilt; c.roll = b.roll;
        // Its head turns after its gaze, and holds still as it strikes.
        if (b.pose !== 'strike') c.lookYaw = b.look;
    }
    c.step(1e-3);
    return heron;
}
