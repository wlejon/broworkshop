// cow.js — a black and white cow's body: her frame (beast.js frameOf), the
// parts of her flesh (bro.creature.flesh), the colour of each place on her
// (for a cow.bk-style hook: how black, how pink) and her ears and eyes.
// Standing, or lying with her legs folded under her.
import { frameOf, loft } from "/lib/nature/beast.js";

const mix = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

export const COW = frameOf({
    spine: [
        ['pelvis', [0, 1.20, -0.62], -1], ['loin', [0, 1.20, -0.12], 0], ['chest', [0, 1.10, 0.42], 1],
        ['neck0', [0, 1.14, 0.66], 2], ['neck1', [0, 1.23, 0.90], 3], ['neck2', [0, 1.33, 1.11], 4], ['head', [0, 1.43, 1.29], 5],
        ['ear+', [0.095, 1.455, 1.275], 6], ['ear-', [-0.095, 1.455, 1.275], 6], ['tail', [0, 1.33, -0.96], 0],
    ],
    fore: [[0.17, 1.02, 0.44], [0.185, 0.76, 0.37], [0.165, 0.43, 0.43], [0.165, 0.115, 0.42], [0.165, 0.014, 0.475]],
    hind: [[0.17, 1.08, -0.66], [0.21, 0.78, -0.50], [0.17, 0.52, -0.84], [0.17, 0.125, -0.80], [0.17, 0.014, -0.74]],
    neck: { up: [0.02, 0.04, 0.02, -0.05], down: [0.78, 0.42, 0.26, -0.62] },
    stride: 1.05,
});
/** Lying, how far down her body is from standing. */
export const COW_DOWN = 0.60;

/** Where her eyes are (their middles; mirrored in x). */
const EYE = [0.098, 1.418, 1.405];

/** The parts of her flesh, standing or lying. */
export function cowParts(lies) {
    const F = COW, parts = [], of = (bone) => F.of[bone] ?? bone;
    // A part on a bone: a to b, its radii, and the rest of what it is (flat, mid, up, down, melt, cut).
    const add = (bone, a, b, ra, rb, more = {}) => parts.push({ bone: of(bone), a, b, ra, rb, ...more });
    const both = (fn) => { for (const s of [-1, 1]) fn(s, (p) => [p[0] * s, p[1], p[2]]); };
    const cut = (a, b, r, melt, more = {}) => add(0, a, b, r, r, { cut: true, melt, ...more });

    // Her barrel: deep, and fullest low, as a dairy cow's is; square at her rump.
    const z = (z) => (z < -0.4 ? 'pelvis' : z < 0.15 ? 'loin' : 'chest');
    parts.push(...loft([
        { z: -1.00, top: 1.25, bottom: 1.10, hw: 0.11 },
        { z: -0.86, top: 1.29, bottom: 1.00, hw: 0.19 },
        { z: -0.60, top: 1.305, bottom: 0.86, hw: 0.245, widest: 0.55 },
        { z: -0.32, top: 1.31, bottom: 0.70, hw: 0.29, widest: 0.42 },
        { z: 0.00, top: 1.32, bottom: 0.62, hw: 0.33, widest: 0.36 },
        { z: 0.26, top: 1.335, bottom: 0.645, hw: 0.30, widest: 0.40 },
        { z: 0.46, top: 1.35, bottom: 0.71, hw: 0.245, widest: 0.46 },
        { z: 0.64, top: 1.30, bottom: 0.78, hw: 0.19, widest: 0.5 },
    ].map((s) => ({ ...s, bone: of(z(s.z)) })), { melt: 0.03 }));
    // Her bones under her hide: the spine along her back, her withers, the
    // hooks at the corners of her rump and the pins either side of her tail.
    add('loin', [0, 1.318, -0.55], [0, 1.325, 0.20], 0.028, 0.03, { flat: 1.3, melt: 0.012 });
    add('chest', [0, 1.33, 0.20], [0, 1.35, 0.46], 0.032, 0.034, { flat: 1.1, melt: 0.02 });
    add('pelvis', [0, 1.29, -0.90], [0, 1.315, -0.58], 0.04, 0.035, { flat: 1.4, melt: 0.014 });
    both((s, m) => {
        add('pelvis', m([0.225, 1.28, -0.50]), m([0.17, 1.30, -0.58]), 0.036, 0.03, { melt: 0.02 });
        add('pelvis', m([0.088, 1.24, -0.97]), m([0.07, 1.26, -0.92]), 0.032, 0.028, { melt: 0.016 });
        // The hollow before her hip, under her loin, and the one under the line from hook to pin.
        cut(m([0.44, 1.07, -0.34]), m([0.44, 1.03, -0.42]), 0.15, 0.05);
        cut(m([0.31, 1.14, -0.80]), m([0.31, 1.13, -0.80]), 0.09, 0.04);
        // Her shoulder blade lying on her ribs, sloped forward to the point of her shoulder.
        add('chest', m([0.13, 1.25, 0.37]), m([0.20, 0.99, 0.60]), 0.09, 0.06, { flat: 0.35, melt: 0.022 });
        add('chest', m([0.19, 0.98, 0.61]), m([0.19, 0.97, 0.62]), 0.04, 0.04, { melt: 0.025 });
    });
    // Her brisket between her fore legs, and the dewlap hanging from her throat to it.
    add('chest', [0, 0.78, 0.55], [0, 0.82, 0.68], 0.10, 0.09, { flat: 0.9, melt: 0.025 });
    add('neck0', [0, 0.80, 0.66], [0, 1.08, 1.02], 0.07, 0.035, { flat: 0.3, down: 1.5, up: 0.6, melt: 0.02 });

    // Her neck: deep where it meets her chest, narrowing to her throat.
    parts.push(...loft([
        { at: [0, 1.06, 0.58], r: 0.27, hw: 0.21, bone: of('neck0') },
        { at: [0, 1.14, 0.84], r: 0.205, hw: 0.155, bone: of('neck0') },
        { at: [0, 1.25, 1.04], r: 0.155, hw: 0.12, bone: of('neck1') },
        { at: [0, 1.34, 1.19], r: 0.125, hw: 0.10, bone: of('neck2') },
        { at: [0, 1.38, 1.29], r: 0.115, hw: 0.095, bone: of('head') },
    ], { melt: 0.022 }));

    // Her head: a broad flat brow under the ridge of her poll, her eyes out at
    // the sides of it; her face narrowing to a broad wet muzzle; her cheeks
    // and jaw deep behind and under.
    add('head', [-0.075, 1.515, 1.275], [0.075, 1.515, 1.275], 0.036, 0.036, { melt: 0.012 });
    add('head', [0, 1.47, 1.30], [0, 1.395, 1.465], 0.098, 0.085, { flat: 1.28, up: 0.62, down: 1.15, melt: 0.014 });
    add('head', [0, 1.395, 1.465], [0, 1.305, 1.655], 0.078, 0.058, { flat: 1.08, up: 0.6, down: 1.1, melt: 0.014 });
    add('head', [0, 1.30, 1.665], [0, 1.262, 1.735], 0.064, 0.07, { flat: 1.18, up: 0.85, melt: 0.01 });
    add('head', [0, 1.25, 1.33], [0, 1.20, 1.67], 0.078, 0.038, { flat: 1.3, up: 1.2, down: 0.75, melt: 0.018 });
    both((s, m) => {
        add('head', m([0.07, 1.335, 1.37]), m([0.058, 1.28, 1.52]), 0.078, 0.042, { flat: 0.7, melt: 0.02 });
        // The rim of bone about her eye, and the socket it sits in.
        add('head', m([0.082, 1.452, 1.37]), m([0.10, 1.445, 1.43]), 0.026, 0.022, { melt: 0.009 });
        cut(m([EYE[0] + 0.006, EYE[1], EYE[2]]), m([EYE[0] + 0.006, EYE[1], EYE[2]]), 0.024, 0.008);
    });

    // Her tail: set on high between her pins, hanging to her hocks, its switch.
    add('tail', [0, 1.30, -0.96], [0, 1.21, -1.04], 0.042, 0.026, { melt: 0.014 });
    add('tail', [0, 1.21, -1.04], [0, 0.64, -1.06], 0.022, 0.015, { melt: 0.01 });
    add('tail', [0, 0.64, -1.06], [0, 0.40, -1.05], 0.018, 0.014, { mid: 0.036, melt: 0.01 });

    // Her bag: four quarters up between her thighs, held high behind, and her teats.
    if (!lies) {
        add('pelvis', [0, 0.72, -0.64], [0, 0.71, -0.30], 0.13, 0.12, { flat: 1.25, up: 1.35, down: 0.85, mid: 0.15, melt: 0.025 });
        add('pelvis', [0, 0.80, -0.70], [0, 1.02, -0.86], 0.10, 0.07, { flat: 0.75, melt: 0.025 });
        for (const [x, zz] of [[0.07, -0.55], [-0.07, -0.55], [0.07, -0.37], [-0.07, -0.37]]) add('pelvis', [x, 0.60, zz], [x, 0.54, zz], 0.017, 0.013, { melt: 0.008 });
    }

    for (const { at: [a, b, c, d, e], bone, fore, side } of F.legs) {
        const m = (p) => [p[0] * side, p[1], p[2]];
        if (lies) {
            // Folded under: the fore shanks back beside the brisket, a hind one out along the flank.
            if (fore) { add('chest', m([0.20, 0.92, 0.46]), m([0.25, 0.70, 0.56]), 0.13, 0.075); add('chest', m([0.25, 0.68, 0.58]), m([0.23, 0.665, 0.28]), 0.060, 0.040); } else { add('pelvis', m([0.22, 1.02, -0.66]), m([0.40, 0.80, -0.36]), 0.19, 0.11); add('pelvis', m([0.40, 0.78, -0.36]), m([0.42, 0.675, -0.72]), 0.085, 0.048); add('pelvis', m([0.42, 0.665, -0.72]), m([0.42, 0.655, -0.38]), 0.042, 0.038); }
            continue;
        }
        if (fore) {
            // Her upper arm into her chest, the point of her elbow, her forearm tapering to her knee.
            add(bone, m([0.18, 1.00, 0.42]), m([0.19, 0.80, 0.35]), 0.11, 0.075, { flat: 0.62, melt: 0.024 });
            add(bone, m([0.19, 0.80, 0.33]), m([0.19, 0.79, 0.32]), 0.045, 0.045, { melt: 0.012 });
            add(bone + 1, b, m([0.165, 0.45, 0.43]), 0.07, 0.04, { mid: 0.066, flat: 0.8, up: 1.15, melt: 0.014 });
        } else {
            // Her thigh, thin as a dairy cow's, her stifle, the line down the back
            // of it from her pin; her gaskin to her hock, its tendon and point.
            add(bone, m([0.15, 1.13, -0.72]), m([0.19, 0.74, -0.62]), 0.17, 0.075, { flat: 0.52, melt: 0.034 });
            add(bone, m([0.21, 0.80, -0.52]), m([0.21, 0.79, -0.52]), 0.045, 0.045, { melt: 0.024 });
            add(bone, m([0.10, 1.18, -0.93]), m([0.17, 0.80, -0.78]), 0.075, 0.07, { flat: 0.6, melt: 0.026 });
            add(bone + 1, m([0.20, 0.77, -0.56]), m([0.17, 0.56, -0.79]), 0.08, 0.045, { flat: 0.62, melt: 0.016 });
            add(bone + 1, m([0.17, 0.76, -0.80]), m([0.17, 0.555, -0.885]), 0.018, 0.026, { flat: 0.7, melt: 0.008 });
        }
        // Her knee or hock, her cannon, her fetlock and its dewclaws, her pastern and her two claws.
        add(bone + 1, c, c, 0.044, 0.044, { flat: 0.9, melt: 0.008 });
        add(bone + 2, c, d, 0.033, 0.029, { flat: 0.85, up: 1.15, melt: 0.007 });
        add(bone + 2, d, d, 0.039, 0.039, { flat: 1.05, melt: 0.008 });
        both((s) => add(bone + 2, [d[0] + 0.024 * s, d[1] - 0.005, d[2] - 0.045], [d[0] + 0.026 * s, d[1] - 0.025, d[2] - 0.05], 0.011, 0.009, { melt: 0.005 }));
        add(bone + 3, d, [e[0], e[1] + 0.05, e[2] - 0.032], 0.033, 0.036, { flat: 1.05, melt: 0.008 });
        both((s) => add(bone + 3, [e[0] + 0.021 * s, e[1] + 0.05, e[2] - 0.055], [e[0] + 0.019 * s, e[1] + 0.004, e[2]], 0.027, 0.02, { flat: 0.8, up: 0.8, melt: 0.004 }));
    }
    return parts;
}

/** Of a place on her: how far it is black whatever the patches are (1) or white (0; 0.5: as they are), how pink, and how hairy. */
export function cowCoat([x, y, z], [, ny, nz], lies) {
    let black = 0.5, pink = 0;
    // Her head black but for a blaze down her face.
    if (z > 1.22) black = Math.abs(x) < 0.034 + 0.03 * smooth(1.46, 1.32, z) && ny > 0.1 && z < 1.68 ? 0.05 : 1;
    // Her legs white below her knees and hocks; her bag pink.
    if (!lies) { black = mix(black, 0, smooth(0.50, 0.40, y)); if (Math.hypot(x / 1.05, y - 0.72, (z + 0.47) * 0.8) < 0.20 && y < 0.80) { pink = 1; black = 0; } }
    if (z < -1.0 && y < 0.74) black = 0.05;
    // Her hooves bare, and the wet pad of her muzzle's front, its nostrils dark
    // commas at its sides (too small for her flesh's grain to carve).
    const hoof = !lies && y < 0.055, nose = z > 1.70 && nz > 0.25 && y < 1.32;
    const ax = Math.abs(x), nostril = nose && Math.hypot((ax - 0.046) / 1.3, y - 1.266 + 0.35 * (ax - 0.046)) < 0.014;
    return [hoof || nose ? 0.95 : black, nostril ? 0 : nose ? 0.4 : pink, 0, hoof || nose ? 0 : 1];
}

/** Her ears and eyes (skinned()'s `more`). */
export function cowMore({ ear, ball }) {
    for (const side of [-1, 1]) {
        // (Out to her side and a little down, the hollow of it forward.)
        ear({ side, way: [side * 0.95, -0.12, -0.2], wide: [side * 0.08, 0.92, 0.38], long: 0.185, half: 0.052, cup: 0.030, inner: (u) => [0.8 + 0.2 * Math.abs(u), 0.28 * (1 - Math.abs(u)), 0], outer: [1, 0, 0] });
        ball([side * EYE[0], EYE[1], EYE[2]], [0.013, 0.018, 0.021], [0.97, 0, 0]);
    }
}

/** What bodyOf() / skinned() are given for her, besides her frame and parts. */
export const cowOpts = (lies) => ({
    cell: 0.015, melt: 0.017, share: 0.04,
    hair: { length: 0.012, shells: 16, density: 560, maxDist: 11 },
    coat: (at, n) => cowCoat(at, n, lies),
    more: cowMore,
});
