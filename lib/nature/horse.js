// horse.js — a horse's body, made of anatomy.js's pieces: its frame (beast.js
// frameOf), its flesh (bro.creature.flesh), a bay's coat with black points,
// its ears and eyes. Its mane falls in locks from its crest over the left of
// its neck; its tail hangs from its dock to its hocks.
import { frameOf } from "/lib/nature/beast.js";
import { facedHead, fleshOf, hoofedFoot, hoofedLegs } from "/lib/nature/anatomy.js";

const mix = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

export const HORSE = frameOf({
    spine: [
        ['pelvis', [0, 1.45, -0.62], -1], ['loin', [0, 1.47, -0.15], 0], ['chest', [0, 1.40, 0.42], 1],
        // (Its neck rises at about 50° from its withers to its poll; its head hangs from that at about 57° below level.)
        ['neck0', [0, 1.42, 0.55], 2], ['neck1', [0, 1.62, 0.72], 3], ['neck2', [0, 1.80, 0.86], 4], ['head', [0, 1.96, 1.00], 5],
        ['ear+', [0.065, 2.05, 0.99], 6], ['ear-', [-0.065, 2.05, 0.99], 6], ['tail', [0, 1.40, -1.19], 0],
        // (Its tail's hair, hanging, on springs bone by bone: its dock carried out clear of its
        // buttocks, the hair falling from it a hand behind them, not lying down them unseen.)
        ['tail1', [0, 1.27, -1.22], 9], ['tail2', [0, 0.9, -1.25], 10],
    ],
    fore: [[0.19, 1.22, 0.52], [0.205, 0.95, 0.37], [0.18, 0.53, 0.40], [0.18, 0.16, 0.39], [0.18, 0.014, 0.49]],
    // (Its hocks and cannons under the points of its buttocks.)
    hind: [[0.2, 1.32, -0.76], [0.245, 0.98, -0.62], [0.2, 0.60, -0.98], [0.2, 0.16, -0.93], [0.2, 0.014, -0.83]],
    // (Grazing, its neck reaches straight down and forward from its withers to the grass, its muzzle
    // on it before its fore hooves: turned at its root, not curled over into an arch.) (Its neck's root
    // let down 33 cm between its shoulders and 17 forward, its head turned out ahead: turned down 1.72 at
    // its root and its head tucked 1.4, its face hung upright beside its fore hooves to blind readers.)
    neck: { up: [0.1, 0.04, 0.0, -0.1], down: [1.36, 0.25, 0.1, -0.95], drop: [-0.33, 0.17] },
    stride: 1.35,
    // (Its long tail hangs, and swings from side to side, scarcely lifting.)
    swish: [-0.08, 0.4, 0],
    // (Its hair soft: it swings after its dock and streams out behind it as it goes; hair, not a
    // limb, it falls under its own weight from wherever its dock is carried, and the air holds
    // it back: out behind some 45 degrees galloping, a little back of hanging walking.)
    // (Trotting, it hangs near straight down and swings: at drag 2 it trailed a third of a metre
    // back at 2.4 m/s, with its dock carried up, and blind readers saw a stiff wedge.)
    tail: { tip: [0, 0.45, -1.23], stiffness: 8, damping: 2, gravity: 9.8, drag: 1.1 },
    // (Galloping, it carries its tail up and out behind; its dock lifted, its hair let hang from it.)
    // (Its long, heavy head and neck out before it: its trunk slow to pitch, its pushes pitching it the less.)
    // (Its back stiffer than a deer's along its ribs: what bends is at its loins, its croup tucking under.)
    // (Galloping at 8 m/s its loins bend 16 degrees a stride and its trunk pitches 9: at back 2 and
    // gyration 0.85, 5 and 6, blind readers saw its body a table running.)
    // (Galloping, its neck lowered and stretched out before it, pumping with each stride: at reach 1
    // and pump 0.2 blind readers saw its head and neck upright and still.) (Its nose lifted out before
    // it: with its neck lowered, its head hung under its crest, its nose tucked to its chest.)
    run: { back: 6, tail: [0.35, 0.05, 0], gyration: 0.7, reach: 1.8, nose: 0.45, pump: 0.3 },
});

/** Where its eyes are (their middles; mirrored in x). */
// (Out at its skin, most of each within it: 2.5 cm further in, they were buried under it.)
const EYE = [0.123, 1.84, 1.08];

/** Its mane's crest, (y, z) from its withers to its poll. */
const CREST = [[1.62, 0.36], [1.80, 0.60], [1.92, 0.80], [1.99, 0.96]];
const crestAt = (z) => {
    for (let i = 0; i + 1 < CREST.length; i++) {
        const [y0, z0] = CREST[i], [y1, z1] = CREST[i + 1];
        if (z <= z1 || i + 2 === CREST.length) return mix(y0, y1, Math.max(0, Math.min(1, (z - z0) / (z1 - z0))));
    }
    return CREST[0][0];
};

/** The parts of its flesh. */
export function horseParts() {
    const F = HORSE, body = fleshOf(F), { parts, add, both } = body;
    const z = (z) => (z < -0.35 ? 'pelvis' : z < 0.12 ? 'loin' : 'chest');

    // Its barrel, deep and oval, not hanging; its withers high, its croup
    // round over great quarters.
    body.loft([
        { z: -1.08, top: 1.48, bottom: 1.20, hw: 0.13 },
        { z: -0.90, top: 1.555, bottom: 1.04, hw: 0.24 },
        { z: -0.60, top: 1.58, bottom: 0.98, hw: 0.285, widest: 0.5 },
        { z: -0.30, top: 1.53, bottom: 0.92, hw: 0.28, widest: 0.46 },
        { z: 0.00, top: 1.51, bottom: 0.87, hw: 0.30, widest: 0.42 },
        { z: 0.26, top: 1.55, bottom: 0.855, hw: 0.28, widest: 0.44 },
        { z: 0.44, top: 1.58, bottom: 0.89, hw: 0.23, widest: 0.5 },
        { z: 0.58, top: 1.42, bottom: 1.01, hw: 0.19 },
    ].map((s) => ({ ...s, bone: z(s.z) })), { melt: 0.035 });
    // Its withers, rising into its crest, and its quarters' great muscles either side of its croup.
    add('chest', [0, 1.56, 0.05], [0, 1.66, 0.36], 0.045, 0.05, { flat: 0.9, melt: 0.03 });
    both((s, m) => {
        add('pelvis', m([0.11, 1.38, -0.70]), m([0.15, 1.10, -0.98]), 0.16, 0.1, { flat: 0.8, melt: 0.07 });
        // Its long shoulder, sloped forward, the point of it; its breast.
        add('chest', m([0.12, 1.56, 0.26]), m([0.19, 1.16, 0.58]), 0.1, 0.065, { flat: 0.4, melt: 0.04 });
        add('chest', m([0.18, 1.15, 0.59]), m([0.18, 1.14, 0.60]), 0.035, 0.035, { melt: 0.04 });
        add('chest', m([0.09, 1.08, 0.60]), m([0.1, 0.94, 0.54]), 0.09, 0.07, { melt: 0.03 });
    });

    // Its neck, rising from its shoulders and narrowing to a fine throat under its jaw.
    body.loft([
        // (Its root on its chest: on its neck, behind and over that joint, it swung up and back over its
        // withers as it put its head down, a dome to blind readers.)
        { at: [0, 1.33, 0.49], r: 0.27, hw: 0.18, bone: 'chest' },
        { at: [0, 1.54, 0.65], r: 0.17, hw: 0.125, bone: 'neck0' },
        { at: [0, 1.68, 0.78], r: 0.15, hw: 0.1, bone: 'neck1' },
        // (Its throat narrow and high where it meets its head, behind its jaw: as deep as its jaw,
        // it swallowed its jowls, and the line under its neck ran on into its face, a sock puppet's.)
        { at: [0, 1.84, 0.885], r: 0.105, hw: 0.075, bone: 'neck2' },
        { at: [0, 1.93, 0.955], r: 0.088, hw: 0.068, bone: 'head' },
    ], { melt: 0.03 });
    // The crest of its neck, and its mane standing on it.
    // (Its radii meet where one piece hands on to the next, so it runs on unbroken.)
    // (Low and melted into its neck: 7 cm and crisp-edged, blind readers saw a ghost second neck
    // standing over its own.)
    const MANE = [0.05, 0.047, 0.042, 0.034];
    for (let i = 0; i + 1 < CREST.length; i++) {
        const [y0, z0] = CREST[i], [y1, z1] = CREST[i + 1], bone = ['chest', 'neck0', 'neck1', 'neck2'][i];
        add(bone, [0, y0 - 0.015, z0 - 0.02], [0, y1 - 0.015, z1 - 0.02], MANE[i], MANE[i + 1], { flat: 0.3, up: 1.1, melt: 0.045 });
    }

    // Its head: long, its brow broad and flat, its eyes out at its sides, its
    // jowls round and deep, its face fine to a soft muzzle.
    // (Its sections as a bay's head measures from the side and the front: deepest
    // at its jowls, its face's depth falling steadily to its muzzle.)
    facedHead(body, {
        brow: [1.97, 1.04], nose: [1.47, 1.29], eye: EYE, eyeR: 0.027,
        // (Its face tapering from its cheeks to a muzzle two thirds as deep, a little broader again
        // at its nostrils: as deep to its end, and broadest there, blind readers saw a club.)
        sections: [[-0.08, 0.19, 0.1], [0.12, 0.24, 0.12], [0.32, 0.2, 0.105], [0.55, 0.165, 0.084], [0.8, 0.135, 0.064], [0.95, 0.13, 0.07]],
        // Its jowls: round flat plates at the back of its jaw, behind and below its eyes, its throat narrow behind them.
        jowl: { t: 0.3, s: 0.3, r: 0.12, hw: 0.08 },
    });

    // Its dock, and its tail's hair hanging from it nearly to its fetlocks.
    // (Its dock arched out and down from its croup, the hair fullest a third of the way down,
    // thinning to a ragged end. The dock is muscle, carried out on its croup; the hair swings
    // from its end: swung from its root, the hair hung straight under it, down its buttocks.)
    add('pelvis', [0, 1.48, -1.09], [0, 1.40, -1.19], 0.05, 0.045, { melt: 0.02 });
    // (Its dock flesh, the hair below it locks (horseOpts' more), a slim core within them: the
    // hair solid flesh, blind readers saw a slab.)
    add('tail', [0, 1.40, -1.19], [0, 1.27, -1.22], 0.045, 0.04, { melt: 0.02 });
    add('tail1', [0, 1.27, -1.22], [0, 0.9, -1.25], 0.04, 0.03, { flat: 0.7, melt: 0.02 });

    // Its legs, its quarters muscled to its hocks; one hoof to each.
    hoofedLegs(body, F, { k: 1.12, haunch: 0.78, pin: [0.12, 1.36, -1.08] });
    for (const leg of F.legs) hoofedFoot(body, leg, 1.1, 0, 1);
    return parts;
}

// A bay's coat: red-brown, darker over its back, its legs black below its
// knees and hocks, its mane and tail black; its muzzle dark and bare.
const BAY = [0.085, 0.034, 0.015], DARK = [0.05, 0.02, 0.01], BLACK = [0.011, 0.009, 0.008], MUZZLE = [0.022, 0.013, 0.009], HOOF = [0.01, 0.009, 0.008];
const over = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

/** The colour of a place on it, and how hairy it is. */
export function horseCoat([x, y, z], [, ny]) {
    let c = over(BAY, DARK, 0.6 * smooth(0.2, 0.9, ny) * smooth(1.3, 1.5, y));
    c = over(c, BLACK, smooth(0.62, 0.5, y));
    // Its mane above its crest, its tail below its dock.
    if (z > 0.3 && z < 1.15) c = over(c, BLACK, smooth(crestAt(z) - 0.05, crestAt(z) + 0.01, y));
    // (Its dock alone, no wider than it: everything behind -1.13, its buttocks' backs were black about
    // its tail too, a dark disc on its rump to blind readers.)
    if (z < -1.13 && y < 1.42) c = over(c, BLACK, smooth(0.06, 0.04, Math.abs(x)) * smooth(-1.15, -1.18, z));
    // Its muzzle darkening over its last sixth, along its face from its brow (1.97, 1.04) to its nose (1.47, 1.29).
    // (Grey to a hard edge across its face, blind readers saw a sock puppet's bulbous nose.)
    const t = ((1.97 - y) * 0.894 + (z - 1.04) * 0.447) / 0.559;
    if (z > 1.0) c = over(c, MUZZLE, 0.9 * smooth(0.78, 0.97, t));
    const hoof = y < 0.075;
    return [...(hoof ? HOOF : c), hoof ? 0 : 1];
}

/** What bodyOf() / skinned() are given for it, besides its frame and parts. */
export const horseOpts = () => ({
    cell: 0.016, melt: 0.02, share: 0.045,
    hair: { length: 0.008, shells: 12, density: 700, maxDist: 10 },
    coat: horseCoat,
    more: ({ ear, ball, locks }) => {
        // Its mane: locks from the top of its crest, falling over to its left side and hanging, longest
        // along the middle of its neck. (Painted on its crest, blind readers saw a strip; a solid crest
        // above it, a ghost second neck.)
        // (From its neck's root, on its neck's bones: from its withers on its chest, they stood up in a
        // tuft as it lowered its neck galloping.)
        const z0 = 0.5, z1 = 0.97, zAt = (t) => z0 + (z1 - z0) * t;
        locks({
            // (Falling over its crest and down its neck's side, out and down: thrown out level and up,
            // drooping only at their ends, blind readers saw comb teeth standing out from its neck.)
            count: 260, half: 0.014, droop: 0.4, seed: 3, color: () => BLACK,
            root: (t) => [0, crestAt(zAt(t)) + 0.028, zAt(t) - 0.02],
            way: (t, r) => [0.75 + 0.15 * r, -0.55 - 0.2 * r, -0.25],
            long: (t, r) => (0.15 + 0.12 * r) * (0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, 0.15 + t))),
            bone: (t) => HORSE.of[zAt(t) < 0.8 ? 'neck0' : 'neck1'],
        });
        // Its tail's hair: locks from all round its dock, hanging to its hocks, fullest a third of the
        // way down and thinning to a ragged end, each on the bone of its tail it hangs beside.
        const ring = (q) => 2 * Math.PI * q;
        locks({
            count: 170, half: 0.02, seed: 5, color: () => BLACK,
            root: (t, q) => [0.035 * Math.cos(ring(q)), 1.39 - 0.13 * t, -1.2 - 0.02 * t + 0.03 * Math.sin(ring(q))],
            across: (t, q) => [-Math.sin(ring(q)), 0, Math.cos(ring(q))],
            way: (t, r, q) => [0.1 * Math.cos(ring(q)), -1, -0.1 + 0.07 * Math.sin(ring(q))],
            long: (t, r) => 0.62 + 0.26 * r - 0.15 * t,
            bone: (t, [, y]) => HORSE.of[y > 1.27 ? 'tail' : y > 0.9 ? 'tail1' : 'tail2'],
        });
        for (const side of [-1, 1]) {
            // Upright and pointed, their hollows forward.
            // (Its openings turned forward and out, some 45 degrees: facing straight ahead, each was seen
            // edge on from the side, a horn to blind readers.)
            ear({ side, way: [side * 0.2, 0.96, -0.1], wide: [side * -0.7, 0.2, 0.68], long: 0.16, half: 0.045, cup: 0.03, point: 0.9, inner: () => over(BAY, BLACK, 0.4), outer: over(BAY, BLACK, 0.3) });
            ball([side * EYE[0], EYE[1], EYE[2]], [0.021, 0.026, 0.029], [0.006, 0.004, 0.004]);
        }
    },
});
