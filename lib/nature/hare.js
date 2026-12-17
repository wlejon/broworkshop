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

// (An adult of ~3.5 kg, standing alert: 0.34 m to the top of its head, 0.42
// from its nose to the back of its rump, its ears 0.09 more.)
const DRAWN = {
    spine: [
        // (Its back slopes from its shoulders, high, down to its rump sitting low over its hind feet.)
        ['pelvis', [0, 0.145, -0.115], -1], ['loin', [0, 0.19, -0.03], 0], ['chest', [0, 0.225, 0.07], 1],
        // (Its neck short and thick, its head held high on it.)
        ['neck0', [0, 0.235, 0.112], 2], ['neck1', [0, 0.262, 0.132], 3], ['neck2', [0, 0.285, 0.143], 4], ['head', [0, 0.3, 0.15], 5],
        ['ear+', [0.014, 0.33, 0.138], 6], ['ear-', [-0.014, 0.33, 0.138], 6],
        ['tail', [0, 0.1, -0.185], 0],
    ],
    // (Its fore legs long, thin and upright under its chest, its paws small.)
    fore: [[0.03, 0.2, 0.085], [0.033, 0.13, 0.095], [0.032, 0.035, 0.112], [0.031, 0.009, 0.122], [0.031, 0, 0.145]],
    // (Its hind legs folded under its haunches, its hock near the ground and
    // the long bones of its foot flat along it to its toes, under its belly.)
    hind: [[0.04, 0.14, -0.1], [0.048, 0.1, -0.03], [0.045, 0.026, -0.148], [0.04, 0.008, -0.01], [0.04, 0, 0.04]],
    neck: { up: [0, 0, 0, 0], down: [1.1, 0.6, 0.3, -0.1] },
    stride: 0.32,
    // (Its scut flicks up.)
    swish: [-0.5, 0.3, 0],
    tail: { tip: [0, 0.122, -0.215] },
    // (Running, its back folds and stretches as a cat's does, its hind feet reaching past its fore.)
    // (Its back, sloped as it sits up, stretched out level at a run, its hips lifted.)
    // (Its hind feet long, its feet's span long for its trunk: its pushes pitch it less for it.)
    run: { back: 5, level: { pitch: 0.42, lift: 0.09, speed: 3.5 }, gyration: 1.1 },
    // (Its long hind foot trails back from its heel as it lifts off, its toes last up.)
    step: { hind: { fold: 0.9 } },
    // Slow, it hops: its fore paws down one after the other, then its hind feet
    // together; quicker, it bounds; running, it gallops, its hind feet down
    // together ahead of where its fore paws were. (Legs: hind, fore, on its left; then its right.)
    gaits: {
        walk: { duty: 0.5, phases: [0.5, 0, 0.5, 0.15], lift: 0.05, fold: 1, bob: 0.012, stride: [0.8, 0.25] },
        trot: { from: 1.2, speed: 2, duty: 0.35, phases: [0.55, 0, 0.6, 0.12], lift: 0.12, fold: 1.3, bob: 0.03, stride: [0.9, 0.5] },
        // (Its bounds 1.3 m at 4.6 m/s, long for its legs.)
        // (Between them it is in the air, its hips lifted by run.level; its flight carries it no
        // higher than that, or its fore feet, last down, cannot reach and slide.)
        gallop: { from: 3, speed: 5, duty: 0.22, phases: [0.5, 0, 0.56, 0.1], lift: 0.16, fold: 1.5, bob: 0, stride: [1.2, 0.6] },
    },
};
// (It is drawn here SHORT times as long as it is: its frame and flesh are
// drawn, then drawn in to its length; short(p) is p as it is, drawn(p) back.)
const SHORT = 0.87, short = ([x, y, z]) => [x, y, z * SHORT], drawn = ([x, y, z]) => [x, y, z / SHORT];
const AS_DRAWN = frameOf(DRAWN);
export const HARE = frameOf({
    ...DRAWN,
    spine: DRAWN.spine.map(([name, at, of]) => [name, short(at), of]),
    fore: DRAWN.fore.map(short), hind: DRAWN.hind.map(short),
    tail: { tip: short(DRAWN.tail.tip) },
});

/** Where its eyes are (their middles; mirrored in x), as drawn: high on the sides of its head. */
const EYE = [0.027, 0.305, 0.18];

/** The parts of its flesh. */
export function hareParts() {
    const F = AS_DRAWN, body = fleshOf(F), { parts, add, both } = body;
    const z = (z) => (z < -0.07 ? 'pelvis' : z < 0.03 ? 'loin' : 'chest');

    // Its body: deep at its chest, high under its shoulders, sloping down
    // over its back to its rump, broad and round over its hind feet.
    body.loft([
        { z: -0.2, top: 0.092, bottom: 0.062, hw: 0.02 },
        { z: -0.186, top: 0.115, bottom: 0.045, hw: 0.042 },
        { z: -0.155, top: 0.148, bottom: 0.036, hw: 0.058, widest: 0.45 },
        { z: -0.1, top: 0.182, bottom: 0.058, hw: 0.06, widest: 0.45 },
        { z: -0.04, top: 0.215, bottom: 0.088, hw: 0.054 },
        { z: 0.03, top: 0.243, bottom: 0.1, hw: 0.05, widest: 0.45 },
        { z: 0.085, top: 0.26, bottom: 0.118, hw: 0.045, widest: 0.42 },
        { z: 0.128, top: 0.262, bottom: 0.168, hw: 0.034 },
    // (Broader than it is deep at its flanks, as a hare crouched measures from in front.)
    ].map((s) => ({ ...s, hw: s.hw * 1.15, bone: z(s.z) })), { melt: 0.008 });
    // Its haunches, great and round either side of its rump, over its folded thighs.
    both((s, m) => add('pelvis', m([0.038, 0.12, -0.14]), m([0.045, 0.09, -0.08]), 0.052, 0.04, { flat: 0.75, melt: 0.012 }));

    // Its neck, short and thick, from its chest up to the back of its head.
    body.loft([
        { at: [0, 0.232, 0.098], r: 0.05, hw: 0.038, bone: 'neck0' },
        { at: [0, 0.262, 0.122], r: 0.042, hw: 0.034, bone: 'neck0' },
        { at: [0, 0.288, 0.138], r: 0.036, hw: 0.03, bone: 'neck1' },
    ], { melt: 0.008 });

    // Its head, big and deep: its skull round behind its eyes, its face
    // sloping down to its muzzle, blunt, its nose's tip rounded over its split
    // lip; its cheeks deep and broad below its eyes, its chin small.
    // (0.09 m from its poll to its nose, 0.09 from its crown to under its jaw.)
    add('head', [0, 0.305, 0.145], [0, 0.303, 0.185], 0.036, 0.034, { flat: 0.85, melt: 0.008 });
    add('head', [0, 0.3, 0.186], [0, 0.284, 0.222], 0.03, 0.02, { flat: 0.8, melt: 0.007 });
    add('head', [0, 0.282, 0.222], [0, 0.279, 0.229], 0.014, 0.012, { flat: 1.1, melt: 0.005 });
    add('head', [0, 0.256, 0.168], [0, 0.259, 0.215], 0.018, 0.011, { flat: 0.95, melt: 0.006 });
    both((s, m) => {
        add('head', m([0.017, 0.272, 0.152]), m([0.014, 0.266, 0.2]), 0.03, 0.018, { flat: 0.75, melt: 0.007 });
        // Its whisker pads either side of its nose.
        add('head', m([0.008, 0.272, 0.216]), m([0.007, 0.271, 0.225]), 0.011, 0.009, { melt: 0.004 });
        // Each eye in its socket under a low brow.
        add('head', m([EYE[0] - 0.003, EYE[1] + 0.011, EYE[2] - 0.01]), m([EYE[0] - 0.005, EYE[1] + 0.01, EYE[2] + 0.007]), 0.007, 0.006, { melt: 0.004 });
        body.cut(m([EYE[0] + 0.001, EYE[1], EYE[2]]), m([EYE[0] + 0.001, EYE[1], EYE[2]]), 0.011, 0.003);
    });

    // Its scut: a round puff, turned up.
    add('tail', [0, 0.1, -0.188], [0, 0.114, -0.21], 0.02, 0.016, { melt: 0.006 });

    for (const { at: [A, B, C, D, E], bone, fore, side } of F.legs) {
        const m = (p) => [p[0] * side, p[1], p[2]];
        if (fore) {
            // Its upper arm into its chest, its forearm and wrist thin, its paw small and furred.
            add(bone, m([0.026, 0.215, 0.08]), [B[0], B[1] + 0.005, B[2] - 0.004], 0.03, 0.017, { flat: 0.75, melt: 0.014 });
            add(bone + 1, B, C, 0.015, 0.009, { flat: 0.85, melt: 0.005 });
            add(bone + 2, C, D, 0.009, 0.009, { melt: 0.004 });
            add(bone + 3, [D[0], 0.008, D[2] - 0.004], [E[0], 0.006, E[2] - 0.006], 0.009, 0.0065, { flat: 1.2, melt: 0.004 });
        } else {
            // Its thigh, broad and deep from its haunch to its knee; its shank to
            // its hock; its foot long and narrow, flat on its sole.
            add(bone, m([0.036, 0.13, -0.115]), [B[0], B[1] + 0.005, B[2] - 0.01], 0.05, 0.028, { flat: 0.8, melt: 0.01 });
            add(bone + 1, B, C, 0.018, 0.01, { flat: 0.7, melt: 0.006 });
            add(bone + 2, [C[0], C[1], C[2] - 0.002], [D[0], D[1] + 0.003, D[2]], 0.01, 0.0105, { flat: 1.2, up: 0.8, melt: 0.004 });
            add(bone + 3, [D[0], D[1], D[2]], [E[0], 0.007, E[2] - 0.006], 0.011, 0.0075, { flat: 1.3, up: 0.8, melt: 0.004 });
        }
    }
    // (Drawn in to its length; its trunk and neck a fifth broader than drawn.)
    const trunk = new Set(['pelvis', 'loin', 'chest', 'neck0'].map((b) => F.of[b]));
    for (const p of parts) {
        Object.assign(p, { a: short(p.a), b: short(p.b) });
        if (trunk.has(p.bone) && !p.cut) p.flat = (p.flat ?? 1) * 1.2;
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
    const [x, y, z] = drawn(at);
    // (Its chest and the front of its neck rufous, and its legs.)
    let c = over(TAWNY, RUFOUS, smooth(0.0, 0.12, z) * smooth(0.29, 0.22, y) * 0.8);
    c = over(c, RUFOUS, smooth(0.1, 0.04, y) * 0.6);
    // Under its belly, inside its thighs, at its chin and throat.
    c = over(c, WHITE, smooth(-0.2, -0.65, ny) * smooth(0.15, 0.11, y) * (z < 0.1 ? 1 : 0));
    if (z > 0.15) c = over(c, WHITE, smooth(0.268, 0.252, y) * smooth(0.15, 0.19, z));
    // A pale ring round each eye.
    const e = Math.hypot(Math.abs(x) - EYE[0], y - EYE[1], z - EYE[2]);
    c = over(c, BUFF, smooth(0.019, 0.012, e));
    // Its scut: black over it, white under.
    const scut = Math.hypot(x, y - 0.106, z + 0.2);
    if (scut < 0.028) c = over(c, ny > 0.2 ? BLACK : WHITE, smooth(0.028, 0.02, scut));
    const nose = z > 0.222 && y > 0.273 && y < 0.285 && Math.abs(x) < 0.007;
    if (nose) c = over(c, NOSE, smooth(0.222, 0.227, z));
    return [...c, nose ? 0.2 : 1];
}

/** What bodyOf() / skinned() are given for it, besides its frame and parts. */
export const hareOpts = () => ({
    // (Its skin shared between its bones over 3.5 cm: its shoulder's skin stretches over its upper arm as it reaches and drives, not folded into its chest.)
    cell: 0.0035, melt: 0.004, share: 0.035,
    hair: { length: 0.009, shells: 14, density: 1400, maxDist: 6 },
    coat: hareCoat,
    more: ({ ear, ball }) => {
        for (const side of [-1, 1]) {
            // Long and broad as spoons, up and a little back over its head; pale inside, their tips black.
            ear({ side, way: [side * 0.32, 0.92, -0.22], wide: [side * -0.68, 0.22, -0.7], long: 0.105, half: 0.03, cup: 0.013, point: 0.3, inner: () => [0.5, 0.37, 0.29], outer: (t) => (t > 0.84 ? BLACK : over(TAWNY, BUFF, 0.3)) });
            ball(short([side * EYE[0], EYE[1], EYE[2]]), [0.01, 0.0115, 0.0115], [0.2, 0.09, 0.015]);
        }
    },
});
