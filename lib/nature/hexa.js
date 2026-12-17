// hexa.js — the hexa, an invented browser of the plain on six long legs,
// 1.45 m at its poll: a long light back on three pairs of legs, an arched
// neck, a small fine head with lyre horns swept back and long leaf ears held
// out, a thin tail hanging to a dark tuft; made as anatomy.js makes the
// beasts: its frame (beast.js frameOf with a `mid` pair), its flesh
// (bro.creature.flesh), its coat (fur.bk), its ears and its eyes. Tawny,
// darker down its back, white beneath with a dark stripe along each flank, as
// a gazelle has; dark bars across its upper legs, white from the knee down.
// Walking, its legs go in a ripple up each side; hurrying, by tripods.
// (creature-lab's hexa, on the engine's rig.)
import { frameOf } from "/lib/nature/beast.js";
import { fleshOf } from "/lib/nature/anatomy.js";

const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// (Every leg alike, from its hip at z: the knee forward, down and back to a small hoof.)
const leg = (z) => [[0.15, 0.8, z], [0.15, 0.48, z + 0.11], [0.15, 0.17, z - 0.02], [0.15, 0.06, z - 0.03], [0.15, 0, z + 0.03]];
const LIKE_HIND = { lean: 0.8, fold: -0.35, slide: 0.04 };

export const HEXA = frameOf({
    spine: [
        ['pelvis', [0, 0.9, -0.62], -1], ['loin', [0, 0.91, -0.12], 0], ['chest', [0, 0.92, 0.38], 1],
        // (Its neck arched up from its breast.)
        ['neck0', [0, 0.96, 0.76], 2], ['neck1', [0, 1.19, 0.95], 3], ['neck2', [0, 1.31, 1.005], 4], ['head', [0, 1.42, 1.06], 5],
        ['ear+', [0.055, 1.47, 1.075], 6], ['ear-', [-0.055, 1.47, 1.075], 6],
        // (Its tail a thin cord hanging, on springs.)
        ['tail', [0, 0.89, -0.66], 0], ['tail1', [0, 0.84, -0.84], 9], ['tail2', [0, 0.72, -1.02], 10], ['tail3', [0, 0.57, -1.14], 11],
    ],
    fore: leg(0.66), mid: leg(0.12), hind: leg(-0.42),
    // (Browsing, it reaches its head down along its arched neck.)
    neck: { up: [0, 0, 0, 0], down: [0.75, 0.6, 0.35, 0.35] },
    stride: 1,
    swish: [-0.3, 0.8, 0],
    tail: { tip: [0, 0.38, -1.2], stiffness: 45, damping: 5 },
    step: { fore: LIKE_HIND, mid: LIKE_HIND },
    // (Its hips a short half metre apart, it hurries in short quick steps, not a four-legged
    // runner's long ones: each foot's sweep within its own reach, clear of the next leg's.)
    // (Its tripods overlap a little, so it is walking, not springing: a small even rise and fall.)
    gaits: { trot: { stride: [0.7, 0.2], duty: 0.58, bob: 0.004 }, gallop: { stride: [0.75, 0.2] } },
});

/** Where its eyes are (their middles; mirrored in x). */
const EYE = [0.062, 1.436, 1.15];

/** The parts of its flesh. */
export function hexaParts() {
    const F = HEXA, body = fleshOf(F), { parts, add, both } = body;
    // Its trunk: a long back, deepest at the chest, a little fuller over each pair of legs.
    body.loft([
        { at: [0, 0.9, -0.7], r: 0.08, hw: 0.07, bone: 'pelvis' },
        { at: [0, 0.89, -0.45], r: 0.185, hw: 0.165, bone: 'pelvis' },
        { at: [0, 0.895, -0.16], r: 0.155, hw: 0.14, bone: 'loin' },
        { at: [0, 0.89, 0.12], r: 0.175, hw: 0.16, bone: 'loin' },
        { at: [0, 0.9, 0.39], r: 0.17, hw: 0.15, bone: 'chest' },
        { at: [0, 0.895, 0.64], r: 0.215, hw: 0.175, bone: 'chest' },
        { at: [0, 0.95, 0.84], r: 0.15, hw: 0.12, bone: 'chest' },
    ], { melt: 0.04 });
    // Its neck, arched up from its breast, slim under its head.
    body.loft([
        { at: [0, 0.96, 0.78], r: 0.135, hw: 0.105, bone: 'chest' },
        { at: [0, 1.08, 0.875], r: 0.1, hw: 0.075, bone: 'neck0' },
        { at: [0, 1.21, 0.955], r: 0.075, hw: 0.06, bone: 'neck1' },
        { at: [0, 1.33, 1.015], r: 0.062, hw: 0.052, bone: 'neck2' },
        { at: [0, 1.42, 1.06], r: 0.058, hw: 0.05, bone: 'head' },
    ], { melt: 0.03 });
    // Its head: a small skull, a fine muzzle, its jaw under it, its nose.
    add('head', [0, 1.425, 1.08], [0, 1.425, 1.12], 0.066, 0.064, { flat: 1.03, melt: 0.02 });
    add('head', [0, 1.405, 1.17], [0, 1.365, 1.28], 0.052, 0.036, { flat: 1.05, melt: 0.016 });
    add('head', [0, 1.365, 1.28], [0, 1.338, 1.365], 0.036, 0.026, { flat: 1.15, melt: 0.012 });
    add('head', [0, 1.37, 1.12], [0, 1.305, 1.335], 0.028, 0.015, { flat: 1.6, melt: 0.012 });
    add('head', [0, 1.342, 1.38], [0, 1.342, 1.39], 0.016, 0.012, { flat: 1.4, melt: 0.004 });
    both((s, m) => {
        // A horn: up from its brow, swept back and out, its tip turned in.
        const H = [[0.032, 1.475, 1.085, 0.019], [0.058, 1.6, 1.03, 0.015], [0.085, 1.72, 0.95, 0.01], [0.07, 1.8, 0.9, 0.003]];
        for (let i = 0; i + 1 < H.length; i++) add('head', m(H[i].slice(0, 3)), m(H[i + 1].slice(0, 3)), H[i][3], H[i + 1][3], { melt: 0.004 });
        body.cut(m([EYE[0] + 0.006, EYE[1], EYE[2]]), m([EYE[0] + 0.006, EYE[1], EYE[2]]), 0.02, 0.003);
        // A swell of muscle over its middle pair, its legs growing out of it.
        add('loin', m([0.116, 0.965, 0.095]), m([0.134, 0.885, 0.125]), 0.09, 0.105, { flat: 0.55, melt: 0.042 });
    });
    // Its legs: a shoulder or haunch running on from its body (the front pair's slimmer), slim to the
    // knee, a long thin cannon, a small dark hoof.
    for (const { at: [A, B, C, D, E], bone, fore, mid } of F.legs) {
        const w = fore ? 0.9 : mid ? 0.95 : 1.08, x = A[0];
        add(bone, [x * 0.82, 0.88, A[2]], lerp(A, B, 0.3), 0.115 * w, 0.085 * w, { flat: 0.62, melt: 0.03 });
        add(bone, lerp(A, B, 0.3), B, 0.085 * w, 0.04, { mid: 0.055, flat: 0.75, melt: 0.02 });
        add(bone + 1, B, C, 0.038, 0.023, { mid: 0.027, flat: 0.86, melt: 0.012 });
        add(bone + 2, C, D, 0.023, 0.026, { flat: 0.88, melt: 0.008 });
        add(bone + 3, [D[0], 0.045, D[2] + 0.005], [E[0], 0.012, E[2]], 0.028, 0.02, { flat: 1.1, melt: 0.006 });
    }
    // Its tail: a thin cord, a dark tuft at its end.
    const T = ['tail', 'tail1', 'tail2', 'tail3'].map((b) => F.at[F.of[b]]);
    add('tail', [0, 0.9, -0.62], T[1], 0.05, 0.026, { melt: 0.02 });
    add('tail1', T[1], T[2], 0.026, 0.018, { melt: 0.01 });
    add('tail2', T[2], T[3], 0.018, 0.015, { melt: 0.008 });
    add('tail3', T[3], [0, 0.49, -1.17], 0.015, 0.018, { melt: 0.008 });
    add('tail3', [0, 0.49, -1.17], [0, 0.42, -1.19], 0.018, 0.042, { melt: 0.01 });
    add('tail3', [0, 0.42, -1.19], [0, 0.3, -1.215], 0.042, 0.006, { melt: 0.01 });
    return parts;
}

// Tawny, darker down its back; white beneath with a dark flank stripe; dark bars over its upper legs,
// white from the knee down, dark hooves; a white muzzle and eye rings, dark down its nose; dark horns
// and tuft.
const TAWNY = [0.37, 0.14, 0.03], BACK = [0.13, 0.043, 0.01], WHITE = [0.89, 0.83, 0.67], DARK = [0.01, 0.006, 0.005];
const HORN = [0.022, 0.015, 0.011], EAR_IN = [0.76, 0.48, 0.34];
const over = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.max(0, Math.min(1, t)));

/** The colour of a place on it, and how hairy. */
export function hexaCoat([x, y, z], [nx, ny, nz]) {
    const ax = Math.abs(x), onLeg = y < 0.72 && ax > 0.06, onHead = z > 1.05 && y > 1.3;
    let c = over(TAWNY, BACK, 0.75 * smooth(0.35, 0.95, ny) * (onLeg ? 0 : 1));
    if (!onLeg && !onHead && z < 1.0) {
        // (White beneath; the dark stripe along its flank above it.)
        c = over(c, WHITE, 0.96 * smooth(0.8, 0.74, y) * smooth(-0.75, -0.6, z));
        c = over(c, DARK, 0.85 * smooth(0.775, 0.795, y) * smooth(0.845, 0.825, y) * smooth(-0.42, -0.3, z) * smooth(0.62, 0.5, z) * smooth(0.25, 0.6, Math.abs(nx)));
    }
    // (Its breast and throat.)
    if (z > 0.7 && y > 0.9 && y < 1.32) c = over(c, WHITE, 0.9 * smooth(0.1, 0.6, nz));
    if (onLeg) {
        const bars = smooth(0.25, 0.75, Math.cos(y / 0.075 * 2 * Math.PI)) * smooth(0.7, 0.66, y) * smooth(0.47, 0.52, y);
        c = over(c, DARK, 0.8 * bars * smooth(0.2, 0.5, Math.abs(nx) + 0.3));
        c = over(c, WHITE, 0.95 * smooth(0.5, 0.44, y));
        c = over(c, DARK, smooth(0.05, 0.035, y));
    }
    let hair = 1;
    if (onHead) {
        c = over(c, WHITE, 0.95 * smooth(0.0, -0.5, ny) * smooth(1.15, 1.2, z));
        c = over(c, BACK, 0.8 * smooth(0.5, 0.9, ny) * smooth(0.03, 0.015, ax));
        c = over(c, WHITE, 0.55 * smooth(0.036, 0.024, Math.hypot(ax - 0.066, y - 1.436, z - 1.15)) * smooth(0.03, 0.05, ax));
        if (z > 1.375) { c = DARK; hair = 0.1; }
    }
    // (Its horns, bare.)
    if (y > 1.47 && ax > 0.02 && z < 1.1 && z > 0.85) { c = HORN; hair = 0; }
    // (Its tail's tuft.)
    if (z < -1.1 && y < 0.5) c = DARK;
    return [...c, hair];
}

/** What bodyOf() / skinned() are given for it, besides its frame and parts. */
export const hexaOpts = () => ({
    cell: 0.008, melt: 0.01, share: 0.03,
    hair: { length: 0.006, shells: 12, density: 1400, maxDist: 6 },
    coat: hexaCoat,
    more: ({ ear, ball }) => {
        for (const side of [-1, 1]) {
            // A long leaf out to the side, open forward; pale inside, dark at its edge.
            ear({ side, way: [side * 0.81, 0.45, -0.39], wide: [side * -0.543, 0.776, -0.232], long: 0.17, half: 0.036, cup: 0.011, point: 0.5, inner: () => EAR_IN, outer: (t) => (t > 0.85 ? DARK : TAWNY) });
            ball([side * EYE[0], EYE[1], EYE[2]], [0.018, 0.021, 0.022], [0.06, 0.03, 0.01]);
        }
    },
});
