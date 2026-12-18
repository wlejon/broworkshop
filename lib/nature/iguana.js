// iguana.js — a green iguana's body, made as anatomy.js makes the rest: its
// frame (beast.js frameOf), its flesh (bro.creature.flesh), its green scaled
// skin (its scales its hook's, iguana.bk), its crest of spines and its
// dewlap, and its eyes. It is low and long, its legs out from its sides, its
// tail twice as long as its body, lying along the ground; it goes with its
// trunk bending side to side in step, its tail swinging after it.
import { frameOf } from "/lib/nature/beast.js";
import { fleshOf } from "/lib/nature/anatomy.js";

const mix = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

// (An adult of ~4 kg: 1.4 m from its nose to its tail's end, its head and body 0.45.)
export const IGUANA = frameOf({
    spine: [
        ['pelvis', [0, 0.1, -0.12], -1], ['loin', [0, 0.106, 0], 0], ['chest', [0, 0.106, 0.11], 1],
        ['neck0', [0, 0.112, 0.17], 2], ['neck1', [0, 0.122, 0.2], 3], ['neck2', [0, 0.132, 0.222], 4], ['head', [0, 0.142, 0.238], 5],
        // (No ears to be seen: their drums flush with its head.)
        ['ear+', [0.022, 0.15, 0.24], 6], ['ear-', [-0.022, 0.15, 0.24], 6],
        // (Its tail along the ground behind it, on springs bone by bone.)
        ['tail', [0, 0.092, -0.2], 0], ['tail1', [0, 0.06, -0.38], 9], ['tail2', [0, 0.035, -0.58], 10], ['tail3', [0, 0.024, -0.78], 11], ['tail4', [0, 0.018, -0.96], 12],
    ],
    // (Its legs out from its sides, its elbows and knees bent out over its feet, its toes long.)
    fore: [[0.035, 0.09, 0.125], [0.085, 0.082, 0.105], [0.1, 0.022, 0.13], [0.104, 0.006, 0.142], [0.112, 0, 0.17]],
    hind: [[0.035, 0.088, -0.115], [0.095, 0.085, -0.075], [0.115, 0.024, -0.12], [0.12, 0.006, -0.108], [0.135, 0, -0.06]],
    neck: { up: [0, 0, 0, 0], down: [0.35, 0.2, 0.1, 0.1] },
    stride: 0.16,
    swish: [0, 0.25, 0],
    tail: { tip: [0, 0.014, -1.12], stiffness: 40, damping: 6 },
    sway: 0.14,
    // (Running, its hind feet land wide outside its fore feet.)
    step: { hind: { out: 0.04 } },
    // (It walks a leg at a time, trots its pairs crosswise, and runs so, low.)
    gaits: {
        // (Its legs short, but its strides long for them, its trunk's swing reaching each shoulder and
        // hip forward with its foot: 0.3 m a step-cycle at 1 m/s, three and a half a second; at 0.17 m,
        // five and a half, it pattered.)
        walk: { duty: 0.7, lift: 0.025, fold: 0.6, bob: 0.002, stride: [1.0, 0.8] },
        trot: { from: 0.8, speed: 1.4, duty: 0.5, lift: 0.035, fold: 0.8, bob: 0.004, stride: [1.2, 0.8] },
        gallop: { from: 2, speed: 3, duty: 0.4, phases: [0, 0.5, 0.5, 0], lift: 0.045, fold: 0.9, bob: 0.006, stride: [1.4, 0.8] },
    },
});

/** Where its eyes are (their middles; mirrored in x). */
const EYE = [0.021, 0.152, 0.272];

/** The parts of its flesh. */
export function iguanaParts() {
    const F = IGUANA, body = fleshOf(F), { parts, add, both } = body;
    const z = (z) => (z < -0.06 ? 'pelvis' : z < 0.06 ? 'loin' : 'chest');

    // Its trunk: broader than it is deep, its belly low.
    body.loft([
        { z: -0.2, top: 0.108, bottom: 0.068, hw: 0.032 },
        { z: -0.13, top: 0.122, bottom: 0.058, hw: 0.05 },
        { z: -0.04, top: 0.13, bottom: 0.052, hw: 0.06, widest: 0.42 },
        { z: 0.05, top: 0.132, bottom: 0.054, hw: 0.058, widest: 0.42 },
        { z: 0.13, top: 0.128, bottom: 0.066, hw: 0.046 },
        { z: 0.17, top: 0.13, bottom: 0.08, hw: 0.036 },
    ].map((s) => ({ ...s, bone: z(s.z) })), { melt: 0.008 });

    // Its neck, thick, up to the back of its head.
    body.loft([
        { at: [0, 0.112, 0.17], r: 0.026, hw: 0.034, bone: 'neck0' },
        { at: [0, 0.126, 0.205], r: 0.024, hw: 0.03, bone: 'neck1' },
        { at: [0, 0.138, 0.232], r: 0.022, hw: 0.026, bone: 'neck2' },
    ], { melt: 0.006 });

    // Its head: a wedge, flat on top, narrowing to its blunt snout; the round
    // scale under each eardrum, big, on its jowls; its dewlap a thin fold
    // hanging under its throat.
    add('head', [0, 0.147, 0.235], [0, 0.145, 0.285], 0.022, 0.014, { flat: 1.05, up: 0.7, melt: 0.005 });
    add('head', [0, 0.143, 0.285], [0, 0.14, 0.306], 0.013, 0.009, { flat: 1.05, melt: 0.004 });
    add('head', [0, 0.128, 0.24], [0, 0.131, 0.295], 0.014, 0.008, { flat: 1.3, melt: 0.004 });
    both((s, m) => {
        add('head', m([0.022, 0.135, 0.244]), m([0.023, 0.134, 0.25]), 0.012, 0.011, { flat: 0.6, melt: 0.003 });
        // Its brow over each eye.
        add('head', m([EYE[0] - 0.003, EYE[1] + 0.006, EYE[2] - 0.008]), m([EYE[0] - 0.004, EYE[1] + 0.005, EYE[2] + 0.006]), 0.005, 0.004, { melt: 0.003 });
        body.cut(m([EYE[0] + 0.001, EYE[1], EYE[2]]), m([EYE[0] + 0.001, EYE[1], EYE[2]]), 0.0055, 0.002);
    });
    // (Its dewlap from its chin back down its throat, deepest under its jaw's back.)
    add('neck0', [0, 0.112, 0.275], [0, 0.088, 0.225], 0.009, 0.016, { flat: 0.3, melt: 0.004 });
    add('neck0', [0, 0.088, 0.225], [0, 0.1, 0.18], 0.016, 0.008, { flat: 0.3, melt: 0.004 });

    // Its crest: spines along its back from its neck, tallest there, small down its tail.
    // (The top of it at z: up its neck to its head, level along its back, down its tail's root.)
    const topAt = (zz) => (zz > 0.15 ? 0.13 + (zz - 0.15) * 0.28 : zz > -0.2 ? 0.131 : 0.124 + (zz + 0.2) * 0.23);
    for (let i = 0; i < 26; i++) {
        const zz = 0.215 - i * 0.022, h = 0.018 * smooth(-0.4, 0.15, zz) + 0.004, y = topAt(zz);
        const bone = zz > 0.19 ? 'neck1' : zz > 0.15 ? 'neck0' : zz > -0.2 ? z(zz) : 'tail';
        add(bone, [0, y - 0.004, zz], [0, y + h, zz - 0.006], 0.0035, 0.0006, { flat: 0.5, melt: 0.002 });
    }

    // Its tail, thick at its root, flattened to its sides, tapering to a whip.
    const T = ['tail', 'tail1', 'tail2', 'tail3', 'tail4'], P = [...T.map((b) => F.at[F.of[b]]), F.tail.tip], R = [0.032, 0.022, 0.014, 0.009, 0.005, 0.0025];
    for (let i = 0; i < T.length; i++) add(T[i], P[i], P[i + 1], R[i], R[i + 1], { flat: 0.8, melt: 0.004 });

    // Its legs: upper arm and thigh out from its sides, forearm and shin down
    // to its wrist and ankle, its five long toes spread on the ground.
    for (const { at: [A, B, C, D, E], bone, fore, side } of F.legs) {
        const r = fore ? [0.013, 0.01, 0.008] : [0.017, 0.011, 0.008];
        add(bone, [A[0] - 0.01 * side, A[1], A[2]], B, r[0], r[1], { melt: 0.005 });
        add(bone + 1, B, C, r[1], r[2], { melt: 0.004 });
        add(bone + 2, C, D, r[2], 0.007, { flat: 1.3, melt: 0.003 });
        for (let t = 0; t < 5; t++) {
            const a = (t - 2) * 0.32 + (fore ? 0 : -0.1) * side, long = (fore ? 0.03 : 0.042) * (t === 3 || t === 2 ? 1 : 0.75);
            const way = [Math.sin(a) * side, 0, Math.cos(a)];
            add(bone + 3, [D[0], 0.004, D[2]], [D[0] + way[0] * long, 0.003, D[2] + way[2] * long], 0.0035, 0.0024, { melt: 0.0015 });
        }
    }
    return parts;
}

// Its skin: bright green, paler and yellower under it and on its jowls, grey
// on its head; dark bands across its tail and faint ones down its sides.
const GREEN = [0.06, 0.13, 0.04], PALE = [0.16, 0.19, 0.08], GREY = [0.09, 0.1, 0.08], BAND = [0.025, 0.03, 0.018];
const over = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

/** The colour of a place on it (no hair). */
export function iguanaCoat([x, y, z], [, ny]) {
    let c = over(GREEN, PALE, smooth(0.0, -0.6, ny) * 0.7);
    c = over(c, GREY, smooth(0.2, 0.25, z) * 0.6);
    c = over(c, PALE, smooth(0.25, 0.22, z) * smooth(0.2, 0.26, z) * smooth(0.13, 0.12, y));
    // (Its tail ringed.)
    c = over(c, BAND, smooth(0.35, 0.55, Math.sin(z * 22)) * 0.85 * smooth(-0.2, -0.32, z));
    if (z > -0.2 && z < 0.15) c = over(c, BAND, smooth(0.6, 0.9, Math.sin(z * 30)) * smooth(0.12, 0.09, y) * 0.4);
    return [...c, 0];
}

/** What bodyOf() / skinned() are given for it, besides its frame and parts. */
export const iguanaOpts = () => ({
    cell: 0.0035, melt: 0.004, share: 0.012,
    coat: iguanaCoat,
    more: ({ ball }) => {
        for (const side of [-1, 1]) ball([side * EYE[0], EYE[1], EYE[2]], [0.0045, 0.0055, 0.0055], [0.2, 0.12, 0.02]);
    },
});
