// hare.js — a brown hare's body, made as anatomy.js makes the rest: its frame
// (beast.js frameOf), its flesh (bro.creature.flesh), its tawny ticked coat
// (its ticking its hook's, hare.bk), its long black-tipped ears and its big
// eyes, set high on the sides of its head. It is small and lean, its back
// arched, its hind legs long and its feet longer, its fore legs thin; it goes
// in hops and bounds, its hind feet coming down together, ahead of its fore
// feet as it runs.
import { frameOf } from "/lib/nature/beast.js";
import { fleshOf } from "/lib/nature/anatomy.js";

const mix = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

// (An adult of ~3.5 kg: its head and body 0.55 m, 0.3 m to the top of its head standing.)
export const HARE = frameOf({
    spine: [
        ['pelvis', [0, 0.205, -0.13], -1], ['loin', [0, 0.228, -0.03], 0], ['chest', [0, 0.208, 0.07], 1],
        // (Its neck short, its head held up and forward.)
        ['neck0', [0, 0.2, 0.115], 2], ['neck1', [0, 0.228, 0.148], 3], ['neck2', [0, 0.25, 0.168], 4], ['head', [0, 0.262, 0.18], 5],
        ['ear+', [0.016, 0.297, 0.196], 6], ['ear-', [-0.016, 0.297, 0.196], 6],
        ['tail', [0, 0.19, -0.205], 0],
    ],
    // (Its fore legs thin and straight under its chest, its paws small.)
    fore: [[0.03, 0.17, 0.075], [0.034, 0.105, 0.052], [0.032, 0.033, 0.08], [0.031, 0.009, 0.094], [0.031, 0, 0.118]],
    // (Its hind legs folded under its haunches, the long bones of its feet sloped from its hock to its toes.)
    hind: [[0.042, 0.19, -0.12], [0.048, 0.12, -0.06], [0.045, 0.055, -0.168], [0.04, 0.011, -0.075], [0.04, 0, -0.03]],
    // (Its neck held up, its head level on it.)
    neck: { up: [-0.5, -0.15, 0, 0.6], down: [0.9, 0.5, 0.25, -0.2] },
    stride: 0.32,
    // (Its scut flicks up.)
    swish: [-0.5, 0.3, 0],
    tail: { tip: [0, 0.22, -0.24] },
    // (Running, its back folds and stretches as a cat's does, its hind feet reaching past its fore.)
    run: { back: 5 },
    // Slow, it hops: its fore paws down one after the other, then its hind feet
    // together; quicker, it bounds; running, it gallops, its hind feet down
    // together ahead of where its fore paws were. (Legs: hind, fore, on its left; then its right.)
    gaits: {
        walk: { duty: 0.5, phases: [0.5, 0, 0.5, 0.15], lift: 0.05, fold: 1, bob: 0.012, stride: [0.8, 0.25] },
        trot: { from: 1.2, speed: 2, duty: 0.35, phases: [0.55, 0, 0.6, 0.12], lift: 0.12, fold: 1.3, bob: 0.03, stride: [0.9, 0.5] },
        // (Its bounds 1.3 m at 4.6 m/s, long for its legs.)
        gallop: { from: 3, speed: 5, duty: 0.22, phases: [0.5, 0, 0.56, 0.1], lift: 0.16, fold: 1.5, bob: 0.04, stride: [1.2, 0.6] },
    },
});

/** Where its eyes are (their middles; mirrored in x): high on the sides of its head. */
const EYE = [0.024, 0.278, 0.226];

/** The parts of its flesh. */
export function hareParts() {
    const F = HARE, body = fleshOf(F), { parts, add, both } = body;
    const z = (z) => (z < -0.08 ? 'pelvis' : z < 0.03 ? 'loin' : 'chest');

    // Its body: narrow at its chest, its back arched, deep and broad at its haunches.
    // (Highest over its hips, its rump rounding down behind them to its scut.)
    body.loft([
        { z: -0.228, top: 0.2, bottom: 0.16, hw: 0.022 },
        { z: -0.215, top: 0.235, bottom: 0.128, hw: 0.048 },
        { z: -0.18, top: 0.262, bottom: 0.108, hw: 0.06, widest: 0.45 },
        { z: -0.12, top: 0.27, bottom: 0.105, hw: 0.06, widest: 0.5 },
        { z: -0.05, top: 0.263, bottom: 0.115, hw: 0.052, widest: 0.5 },
        { z: 0.02, top: 0.248, bottom: 0.112, hw: 0.047, widest: 0.45 },
        { z: 0.08, top: 0.232, bottom: 0.108, hw: 0.045, widest: 0.45 },
        { z: 0.125, top: 0.218, bottom: 0.135, hw: 0.036 },
    ].map((s) => ({ ...s, bone: z(s.z) })), { melt: 0.008 });
    // Its haunches, great and round either side of its rump, over its folded thighs.
    both((s, m) => add('pelvis', m([0.034, 0.21, -0.17]), m([0.04, 0.17, -0.11]), 0.05, 0.04, { flat: 0.75, melt: 0.012 }));

    // Its neck, short, from its chest up to the back of its head.
    body.loft([
        { at: [0, 0.2, 0.108], r: 0.042, hw: 0.034, bone: 'neck0' },
        { at: [0, 0.227, 0.145], r: 0.033, hw: 0.028, bone: 'neck0' },
        { at: [0, 0.25, 0.172], r: 0.029, hw: 0.025, bone: 'neck1' },
    ], { melt: 0.008 });

    // Its head: its skull round behind its eyes, its face long and deep, its
    // muzzle blunt and its nose's tip rounded over its split lip; its cheeks
    // broad below its eyes, its chin small. (0.1 m from its poll to its nose.)
    add('head', [0, 0.272, 0.185], [0, 0.272, 0.226], 0.029, 0.027, { flat: 0.92, melt: 0.008 });
    add('head', [0, 0.27, 0.228], [0, 0.254, 0.275], 0.025, 0.017, { flat: 0.82, melt: 0.007 });
    add('head', [0, 0.252, 0.276], [0, 0.248, 0.285], 0.013, 0.011, { flat: 1.1, melt: 0.005 });
    add('head', [0, 0.232, 0.212], [0, 0.234, 0.268], 0.014, 0.009, { flat: 0.95, melt: 0.006 });
    both((s, m) => {
        add('head', m([0.015, 0.247, 0.198]), m([0.012, 0.243, 0.248]), 0.018, 0.012, { flat: 0.8, melt: 0.006 });
        // Its whisker pads either side of its nose.
        add('head', m([0.008, 0.246, 0.272]), m([0.007, 0.245, 0.281]), 0.009, 0.008, { melt: 0.004 });
        // Each eye in its socket under a low brow.
        add('head', m([EYE[0] - 0.002, EYE[1] + 0.009, EYE[2] - 0.008]), m([EYE[0] - 0.004, EYE[1] + 0.008, EYE[2] + 0.006]), 0.006, 0.005, { melt: 0.004 });
        body.cut(m([EYE[0] + 0.001, EYE[1], EYE[2]]), m([EYE[0] + 0.001, EYE[1], EYE[2]]), 0.009, 0.003);
    });

    // Its scut: a round puff, turned up.
    add('tail', [0, 0.195, -0.205], [0, 0.212, -0.232], 0.019, 0.015, { melt: 0.006 });

    for (const { at: [A, B, C, D, E], bone, fore, side } of F.legs) {
        const m = (p) => [p[0] * side, p[1], p[2]];
        if (fore) {
            // Its upper arm into its chest, its forearm and wrist thin, its paw small and furred.
            add(bone, m([0.026, 0.185, 0.075]), [B[0], B[1] + 0.005, B[2] - 0.004], 0.024, 0.014, { flat: 0.75, melt: 0.008 });
            add(bone + 1, B, C, 0.011, 0.007, { flat: 0.85, melt: 0.005 });
            add(bone + 2, C, D, 0.0075, 0.0075, { melt: 0.004 });
            add(bone + 3, [D[0], 0.008, D[2] - 0.004], [E[0], 0.006, E[2] - 0.006], 0.009, 0.0065, { flat: 1.2, melt: 0.004 });
        } else {
            // Its thigh, broad and deep from its haunch to its knee; its shank to
            // its hock; its foot long and narrow, flat on its sole.
            add(bone, m([0.034, 0.195, -0.135]), [B[0], B[1] + 0.005, B[2] - 0.01], 0.045, 0.026, { flat: 0.8, melt: 0.01 });
            add(bone + 1, B, C, 0.017, 0.009, { flat: 0.7, melt: 0.006 });
            add(bone + 2, [C[0], C[1], C[2] - 0.002], [D[0], D[1] + 0.003, D[2]], 0.01, 0.0105, { flat: 1.2, up: 0.8, melt: 0.004 });
            add(bone + 3, [D[0], D[1], D[2]], [E[0], 0.007, E[2] - 0.006], 0.011, 0.0075, { flat: 1.3, up: 0.8, melt: 0.004 });
        }
    }
    return parts;
}

// Its coat: tawny brown, ticked, rufous over its shoulders and chest and down
// its legs; white under its belly and chin and below its scut, black over it;
// buff round its eyes.
const TAWNY = [0.15, 0.095, 0.05], RUFOUS = [0.17, 0.085, 0.035], WHITE = [0.34, 0.32, 0.29], BUFF = [0.26, 0.2, 0.13], BLACK = [0.015, 0.013, 0.012], NOSE = [0.09, 0.06, 0.05];
const over = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

/** The colour of a place on it, and how hairy it is. */
export function hareCoat(at, [nx, ny, nz]) {
    const [x, y, z] = at;
    let c = over(TAWNY, RUFOUS, smooth(0.0, 0.12, z) * smooth(0.27, 0.2, y) * 0.8);
    c = over(c, RUFOUS, smooth(0.11, 0.05, y) * 0.6);
    // Under its belly, inside its thighs, at its chin.
    c = over(c, WHITE, smooth(-0.2, -0.65, ny) * smooth(0.16, 0.12, y) * (z < 0.13 ? 1 : 0));
    if (z > 0.18) c = over(c, WHITE, smooth(0.245, 0.232, y) * smooth(0.2, 0.24, z));
    // A pale ring round each eye.
    const e = Math.hypot(Math.abs(x) - EYE[0], y - EYE[1], z - EYE[2]);
    c = over(c, BUFF, smooth(0.016, 0.01, e));
    // Its scut: black over it, white under.
    const scut = Math.hypot(x, y - 0.203, z + 0.222);
    if (scut < 0.026) c = over(c, ny > 0.2 ? BLACK : WHITE, smooth(0.026, 0.018, scut));
    const nose = z > 0.28 && y > 0.244 && Math.abs(x) < 0.007;
    if (nose) c = over(c, NOSE, smooth(0.28, 0.285, z));
    return [...c, nose ? 0.2 : 1];
}

/** What bodyOf() / skinned() are given for it, besides its frame and parts. */
export const hareOpts = () => ({
    cell: 0.0035, melt: 0.004, share: 0.012,
    hair: { length: 0.009, shells: 14, density: 1400, maxDist: 6 },
    coat: hareCoat,
    more: ({ ear, ball }) => {
        for (const side of [-1, 1]) {
            // Long and narrow, up and back over its head; pale inside, their tips black.
            ear({ side, way: [side * 0.22, 0.86, -0.46], wide: [side * -0.68, 0.12, -0.72], long: 0.11, half: 0.025, cup: 0.011, point: 0.35, inner: () => [0.3, 0.22, 0.16], outer: (t) => (t > 0.84 ? BLACK : over(TAWNY, BUFF, 0.3)) });
            ball([side * EYE[0], EYE[1], EYE[2]], [0.0085, 0.0095, 0.0095], [0.2, 0.09, 0.015]);
        }
    },
});
