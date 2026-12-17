// horse.js — a horse's body, made of anatomy.js's pieces: its frame (beast.js
// frameOf), its flesh (bro.creature.flesh), a bay's coat with black points,
// its ears and eyes. Its mane stands short along its crest, as a wild
// horse's does; its tail hangs from its dock to its hocks.
import { frameOf } from "/lib/nature/beast.js";
import { fleshOf, hoofedFoot, hoofedLegs, ungulateHead } from "/lib/nature/anatomy.js";

const mix = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

export const HORSE = frameOf({
    spine: [
        ['pelvis', [0, 1.45, -0.62], -1], ['loin', [0, 1.47, -0.15], 0], ['chest', [0, 1.40, 0.42], 1],
        ['neck0', [0, 1.40, 0.70], 2], ['neck1', [0, 1.62, 0.92], 3], ['neck2', [0, 1.82, 1.08], 4], ['head', [0, 1.98, 1.18], 5],
        ['ear+', [0.065, 2.06, 1.16], 6], ['ear-', [-0.065, 2.06, 1.16], 6], ['tail', [0, 1.49, -0.98], 0],
    ],
    fore: [[0.19, 1.22, 0.58], [0.205, 0.95, 0.44], [0.18, 0.53, 0.48], [0.18, 0.16, 0.47], [0.18, 0.014, 0.57]],
    hind: [[0.2, 1.30, -0.62], [0.245, 1.0, -0.42], [0.2, 0.62, -0.80], [0.2, 0.16, -0.75], [0.2, 0.014, -0.65]],
    neck: { up: [0.1, 0.04, 0.0, -0.1], down: [0.95, 0.55, 0.3, -1.0] },
    stride: 1.35,
});

/** Where its eyes are (their middles; mirrored in x). */
const EYE = [0.098, 1.88, 1.27];

/** Its mane's crest, (y, z) from its withers to its poll. */
const CREST = [[1.60, 0.42], [1.80, 0.72], [1.94, 0.92], [2.03, 1.10]];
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
        { z: -1.00, top: 1.46, bottom: 1.24, hw: 0.12 },
        { z: -0.86, top: 1.515, bottom: 1.06, hw: 0.24 },
        { z: -0.60, top: 1.53, bottom: 0.98, hw: 0.285, widest: 0.5 },
        { z: -0.30, top: 1.50, bottom: 0.93, hw: 0.28, widest: 0.46 },
        { z: 0.00, top: 1.49, bottom: 0.87, hw: 0.30, widest: 0.42 },
        { z: 0.28, top: 1.54, bottom: 0.855, hw: 0.28, widest: 0.44 },
        { z: 0.48, top: 1.56, bottom: 0.89, hw: 0.23, widest: 0.5 },
        { z: 0.66, top: 1.42, bottom: 0.99, hw: 0.19 },
    ].map((s) => ({ ...s, bone: z(s.z) })), { melt: 0.035 });
    // Its withers, and its quarters' great muscles either side of its croup.
    add('chest', [0, 1.53, 0.24], [0, 1.60, 0.46], 0.045, 0.05, { flat: 0.9, melt: 0.03 });
    both((s, m) => {
        add('pelvis', m([0.11, 1.36, -0.62]), m([0.15, 1.12, -0.88]), 0.16, 0.1, { flat: 0.8, melt: 0.07 });
        // Its long shoulder, sloped forward, the point of it; its breast.
        add('chest', m([0.12, 1.52, 0.34]), m([0.19, 1.16, 0.64]), 0.1, 0.065, { flat: 0.4, melt: 0.04 });
        add('chest', m([0.18, 1.15, 0.66]), m([0.18, 1.14, 0.67]), 0.035, 0.035, { melt: 0.04 });
        add('chest', m([0.09, 1.08, 0.68]), m([0.1, 0.94, 0.62]), 0.09, 0.07, { melt: 0.03 });
    });

    // Its neck, deep at its base, arching to a fine throat under its jaw.
    body.loft([
        { at: [0, 1.30, 0.60], r: 0.30, hw: 0.19, bone: 'neck0' },
        { at: [0, 1.50, 0.84], r: 0.215, hw: 0.135, bone: 'neck0' },
        { at: [0, 1.70, 1.01], r: 0.16, hw: 0.105, bone: 'neck1' },
        { at: [0, 1.85, 1.12], r: 0.118, hw: 0.08, bone: 'neck2' },
        { at: [0, 1.93, 1.19], r: 0.11, hw: 0.078, bone: 'head' },
    ], { melt: 0.03 });
    // The crest of its neck, and its mane standing on it.
    // (Its radii meet where one piece hands on to the next, so it runs on unbroken.)
    const MANE = [0.07, 0.065, 0.058, 0.045];
    for (let i = 0; i + 1 < CREST.length; i++) {
        const [y0, z0] = CREST[i], [y1, z1] = CREST[i + 1], bone = ['chest', 'neck0', 'neck1', 'neck2'][i];
        add(bone, [0, y0 - 0.005, z0 - 0.02], [0, y1 - 0.005, z1 - 0.02], MANE[i], MANE[i + 1], { flat: 0.24, up: 1.1, melt: 0.025 });
    }

    // Its head: long, its brow broad and flat, its eyes out at its sides, its
    // jowls round and deep, its face fine to a soft muzzle.
    ungulateHead(body, { brow: [2.0, 1.20], nose: [1.58, 1.58], eye: EYE, eyeR: 0.027, broad: 1.2, taper: 0.095, muzzle: [0.125, 0.12, 1.0], deep: 0.42, chin: 0.1 });

    // Its dock, and its tail's hair hanging from it to its hocks.
    add('tail', [0, 1.49, -0.97], [0, 1.36, -1.07], 0.05, 0.035, { melt: 0.02 });
    add('tail', [0, 1.36, -1.07], [0, 0.66, -1.14], 0.05, 0.035, { mid: 0.085, flat: 0.65, melt: 0.02 });

    // Its legs, its quarters muscled to its hocks; one hoof to each.
    hoofedLegs(body, F, { k: 1.12, haunch: 0.78, pin: [0.12, 1.38, -0.96] });
    for (const leg of F.legs) hoofedFoot(body, leg, 1.1, 0, 1);
    return parts;
}

// A bay's coat: red-brown, darker over its back, its legs black below its
// knees and hocks, its mane and tail black; its muzzle dark and bare.
const BAY = [0.085, 0.034, 0.015], DARK = [0.05, 0.02, 0.01], BLACK = [0.011, 0.009, 0.008], MUZZLE = [0.03, 0.022, 0.02], HOOF = [0.02, 0.018, 0.016];
const over = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

/** The colour of a place on it, and how hairy it is. */
export function horseCoat([x, y, z], [, ny]) {
    let c = over(BAY, DARK, 0.6 * smooth(0.2, 0.9, ny) * smooth(1.3, 1.5, y));
    c = over(c, BLACK, smooth(0.62, 0.5, y));
    // Its mane above its crest, its tail below its dock.
    if (z > 0.3 && z < 1.15) c = over(c, BLACK, smooth(crestAt(z) - 0.05, crestAt(z) + 0.01, y));
    if (z < -1.0 && y < 1.4) c = BLACK;
    if (z > 1.48 && y < 1.68) c = over(c, MUZZLE, smooth(1.48, 1.54, z));
    const hoof = y < 0.075;
    return [...(hoof ? HOOF : c), hoof ? 0 : 1];
}

/** What bodyOf() / skinned() are given for it, besides its frame and parts. */
export const horseOpts = () => ({
    cell: 0.016, melt: 0.02, share: 0.045,
    hair: { length: 0.008, shells: 12, density: 700, maxDist: 10 },
    coat: horseCoat,
    more: ({ ear, ball }) => {
        for (const side of [-1, 1]) {
            // Upright and pointed, their hollows forward.
            ear({ side, way: [side * 0.2, 0.96, -0.1], wide: [side * -0.93, 0.22, 0.19], long: 0.16, half: 0.045, cup: 0.03, point: 0.9, inner: () => over(BAY, BLACK, 0.4), outer: over(BAY, BLACK, 0.3) });
            ball([side * EYE[0], EYE[1], EYE[2]], [0.021, 0.026, 0.029], [0.006, 0.004, 0.004]);
        }
    },
});
