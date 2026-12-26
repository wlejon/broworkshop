// bust.js — a head made to be looked at closely: the skull's planes, eyes under lids, an ear with its folds, and what
// years have pressed into the skin. For a portrait; head.js is the one for figures, painted at a few hundred px and less.
//
//   const h = headAt(bust({ age: 76, hook: 0.5, lean: 0.7, frown: 0.4 }), [0, 0, 0], [0.6, 0.05, 0]);
//   const s = solid(h.parts, { at: [700, 800], scale: 1000, cells: 700 });
//
// The unit is the head's own height, crown to chin, and [0, 0, 0] is between the eyes, half way down it; right, down,
// toward us. Names: 'skin', 'eye' (`h.iris(place)` says what is on it), and 'beard' and 'moustache' if there are. A crease goes into
// the skin itself, with the flesh raised beside it, so light finds it: nothing is drawn on.
import { ball, crease, curved, limb, meeting } from '/lib/paint/solid.js';
import { chance } from '/lib/draw/line.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), both = (make) => [-1, 1].flatMap(make);
const flip = (e, points) => points.map(([x, ...rest]) => [x * e, ...rest]);
const part = (name, blend, more = {}) => ({ name, blend, ...more }), rope = (points, look) => limb(curved(points), look);

/**
 * A head for a portrait. `age` in years; the rest are about 1, and a tenth is much: wide, jaw, chin, cheeks (the bones), brow,
 * long and nose (how long, how far out), noseWide, ears, neck, lips. 0 to 1: hook (of the nose), lean (hollow under the bones),
 * lined (how deep the years go; by the age if not said), frown, squint, beard (0.3 short, 1 full). smile -1 to 1. gaze [right, down] in
 * radians from straight ahead. `uneven` how unlike its two sides are, `seed` in which way.
 */
export function bust({ age = 60, wide = 1, jaw = 1, chin = 1, cheeks = 1, brow = 1, long = 1, nose = 1, noseWide = 1, ears = 1, neck = 1, lips = 1, hook = 0.2, lean = 0.3, lined = null, frown = 0.1, squint = 0, smile = 0, open = 1, gaze = [0, 0], beard = 0, uneven = 0.5, seed = 1 } = {}) {
    const old = clamp((age - 40) / 40), deep = lined ?? old ** 1.2, w = wide, skin = (blend, more) => part('skin', blend, more), odd = (i, e, much = 0.008) => (chance(seed, i, e + 2) - 0.5) * 2 * much * uneven;
    const nb = 0.215 + 0.12 * (long - 1) + 0.008 * old, my = nb + 0.1, out = nose, nw = noseWide * (1 + 0.1 * old), eyeAt = (e) => [e * 0.137 * w, 0.004 + odd(1, e, 0.004), 0.25];
    const mass = [
        // The skull: a long egg, flatter at the temples and at the forehead's front.
        ball([0, -0.14, -0.1], [0.322 * w, 0.355, 0.385], skin(0.05)),
        ball([0, -0.2, 0.06], [0.262 * w, 0.225, 0.262], skin(0.1)),
        ball([0, 0.13, 0.06], [0.225 * w, 0.3, 0.225], skin(0.1)),
        // The frontal bosses, and the ridge over each eye, thick near the nose and turning back at the temple.
        ...both((e) => ball([e * 0.1, -0.225, 0.225], [0.1, 0.085, 0.085], skin(0.1))),
        ...both((e) => rope(flip(e, [[0.04, -0.062, 0.3, 0.03 * brow], [0.12, -0.09 + odd(4, e, 0.01), 0.292, 0.031 * brow], [0.2 * w, -0.076, 0.226, 0.028 * brow], [0.24 * w, -0.03, 0.158, 0.022]]), skin(0.06))),
        ball([0, -0.075, 0.3], [0.06, 0.045, 0.04], skin(0.06)),
        ...both((e) => ball([e * 0.345 * w, -0.1, 0.12], [0.07, 0.11, 0.12], skin(0.12, { cut: true }))),
        // The cheekbone and its arch, back to the ear.
        ...both((e) => rope(flip(e, [[0.15 * w, 0.128, 0.238, 0.036 * cheeks], [0.21 * w, 0.108, 0.18, 0.045 * cheeks], [0.256 * w, 0.082, 0.07, 0.026 * cheeks], [0.27 * w, 0.07, -0.04, 0.02]]), skin(0.11))),
        // The front of the cheek, from the bone to beside the nose.
        ...both((e) => ball([e * 0.105 * w, 0.135, 0.232], [0.065, 0.06, 0.055], skin(0.08))),
        // The jaw: its angle under the ear, along to the chin, and the chin's block.
        ...both((e) => rope(flip(e, [[0.262 * w, 0.1, -0.06, 0.035], [0.232 * w * jaw, 0.29, -0.015, 0.045], [0.165 * w * jaw, 0.4, 0.11, 0.045], [0.07 * jaw, 0.452, 0.225, 0.045]]), skin(0.1))),
        ball([0, 0.437, 0.262 + 0.02 * (chin - 1)], [0.085 * chin, 0.058, 0.066 * chin], skin(0.06)),
        // The barrel of the teeth, and the flesh from the cheek to the jaw.
        ball([0, my + 0.012, 0.215], [0.128, 0.12, 0.115], skin(0.07)),
        ...both((e) => ball([e * 0.16 * w, 0.27, 0.13], [0.085, 0.13, 0.1], skin(0.09))),
    ];
    const hollow = [
        // Lean: under the cheekbone and at the temple there is nothing but skin.
        ...both((e) => ball([e * 0.268 * w, 0.238, 0.205], [0.05 + 0.035 * lean, 0.1, 0.085], skin(0.12, { cut: true }))),
        // The sockets, deepest at the nose.
        ...both((e) => ball([e * 0.128 * w, 0.004, 0.348], [0.082, 0.05 + 0.006 * old, 0.07 + 0.012 * old], skin(0.05, { cut: true }))),
        ...both((e) => ball([e * 0.058, 0.01, 0.33], [0.026, 0.035, 0.035], skin(0.035, { cut: true }))),
    ];
    const noseParts = [
        rope([[0, -0.04, 0.296, 0.024], [0, 0.035, 0.318 + 0.02 * hook, 0.0265 * nw], [0, 0.09, 0.338 + 0.036 * hook + 0.02 * (out - 1), 0.03 * nw], [0, nb - 0.05, 0.372 + 0.06 * (out - 1), 0.034 * nw]], skin(0.04)),
        ball([0, nb - 0.04, 0.388 + 0.1 * (out - 1)], [0.041 * nw, 0.037, 0.04], skin(0.03)),
        // The wings, joined to the cheek behind them.
        ...both((e) => ball([e * 0.045 * nw, nb - 0.03 + odd(2, e, 0.003), 0.33 + 0.03 * (out - 1)], [0.027 * nw, 0.029, 0.055], skin(0.036, { turn: [0.35 * e, 0, 0] }))),
        rope([[0, nb - 0.028, 0.395 + 0.09 * (out - 1), 0.014], [0, nb - 0.004, 0.33, 0.016]], skin(0.02)),
        ...both((e) => ball([e * 0.026 * nw, nb, 0.352 + 0.05 * (out - 1)], [0.0125 * nw, 0.0145, 0.026], skin(0.01, { cut: true, turn: [0.3 * e, 0, 0] }))),
    ];
    // The mouth: lips over the teeth, thinner with age, its corners held or let go.
    const up = 0.016 * smile - 0.008 * old, mw = 0.1 + 0.012 * smile, thin = lips * (1 - 0.35 * old), mouth = [
        rope([[-mw, my - up + 0.004, 0.268, 0.01], [-0.045, my - 0.012, 0.318, 0.014 * thin + 0.004], [0, my - 0.008, 0.328, 0.014 * thin + 0.004], [0.045, my - 0.012, 0.318, 0.014 * thin + 0.004], [mw, my - up + 0.004, 0.268, 0.01]], skin(0.022)),
        rope([[-mw * 0.8, my + 0.016 - up, 0.28, 0.01], [-0.035, my + 0.023, 0.315, 0.018 * thin + 0.003], [0.035, my + 0.023, 0.315, 0.018 * thin + 0.003], [mw * 0.8, my + 0.016 - up, 0.28, 0.01]], skin(0.022)),
        ball([0, my + 0.066, 0.352], [0.055, 0.016, 0.03], skin(0.05, { cut: true })),
    ];
    // An eye is a ball with a lid over and a lid under, and the opening between them is cut through the lids.
    const high = 0.031 * open * (1 - 0.35 * squint) * (1 - 0.12 * old), eyes = both((e) => {
        const [x, y, z] = eyeAt(e), droop = 0.004 * old;
        return [
            ball([x, y, z], 0.052, part('eye', 0.001)),
            ball([x, y, z], [0.0605, 0.0585, 0.0585], skin(0.016)),
            // The fold that hangs over it, more at its outer end, and the bag under.
            rope([[x - e * 0.045, y - 0.032, z + 0.044, 0.01], [x, y - 0.047, z + 0.048, 0.014 + 0.004 * deep], [x + e * 0.045, y - 0.034 + 0.01 * deep, z + 0.03, 0.012 + 0.008 * deep], [x + e * 0.068, y - 0.004 + 0.012 * deep, z + 0.002, 0.01]], skin(0.04)),
            rope([[x - e * 0.04, y + 0.044, z + 0.034, 0.008], [x + e * 0.004, y + 0.056, z + 0.034, 0.01 + 0.008 * deep], [x + e * 0.048, y + 0.044, z + 0.014, 0.008]], skin(0.028)),
            ball([x + e * 0.001, y + droop + 0.003, z + 0.06], [0.0535, high, 0.06], skin(0.004, { cut: true, turn: [0.12 * e, 0, (0.05 + 0.06 * old) * e] })),
            // The corner by the nose.
            ball([x - e * 0.055, y + 0.007, z + 0.034], [0.012, 0.007, 0.02], skin(0.006, { cut: true })),
        ];
    });
    const base = [...mass, ...hollow, ...noseParts, ...mouth, ...eyes], meet = meeting(base, 'skin');
    /** The skin straight in at x, y from the front. */
    const on = (x, y) => meet([x, y, 0.9], [x, y, -0.5]) ?? [x, y, 0.2];
    /** A crease along places [x, y, how wide (of `r`)]. */
    const fold = (points, r, how = {}) => crease(curved(points, 4).map(([x, y, k]) => [...on(x, y), r * Math.max(0.12, k)]), { name: 'skin', deep: 0.6, lip: 0.35, ...how });
    const seam = fold([[-mw - 0.008, my - up + 0.01, 0.5], [-0.055, my + 0.001, 1], [0, my + 0.006, 0.9], [0.055, my + 0.001, 1], [mw + 0.008, my - up + 0.01, 0.5]], 0.0075, { deep: 1.1, lip: 0.1 });
    const years = [];
    if (deep > 0.02) {
        const d = deep;
        for (const e of [-1, 1]) {
            const f = (list) => list.map(([x, y, k]) => [e * x * (x > 0.12 ? w : 1), y + odd(Math.round(y * 90), e, 0.01), k]), l = (i, k = 4) => chance(seed, i, k, e + 9);
            // Under the bag, and across it.
            years.push(fold(f([[0.074, 0.05, 0.4], [0.1, 0.082, 1], [0.15, 0.093, 0.8], [0.2, 0.072, 0.1]]), 0.013 * d));
            years.push(fold(f([[0.088, 0.044, 0.2], [0.13, 0.062, 1], [0.182, 0.044, 0.2]]), 0.0062 * d, { deep: 0.5 }));
            // From the wing of the nose round the mouth, with the cheek's weight hanging over it.
            years.push(fold(f([[0.07, nb - 0.02, 0.8], [0.112, nb + 0.045, 1], [0.142, my + 0.03, 1], [0.145, my + 0.08, 0.3]]), 0.046 * d, { deep: -0.3, lip: 0 }));
            years.push(fold(f([[0.052, nb - 0.05, 0.6], [0.084, nb + 0.004, 1], [0.112, nb + 0.06, 1], [0.124, my + 0.03, 0.8], [0.118, my + 0.075, 0.1]]), 0.021 * d, { deep: 0.72, lip: 0.2 }));
            years.push(fold(f([[mw + 0.002, my + 0.012, 0.6], [mw + 0.012, my + 0.055, 1], [mw + 0.002, my + 0.1, 0.1]]), 0.014 * d, { deep: 0.6 }));
            // Down the cheek, long ones, none beginning level with the next.
            years.push(fold(f([[0.17, 0.14, 0.1], [0.196, 0.2, 0.9], [0.194, 0.28, 1], [0.172, 0.35, 0.1]]), 0.0125 * d));
            years.push(fold(f([[0.222, 0.165, 0.1], [0.232, 0.235, 1], [0.218, 0.32, 0.1]]), 0.01 * d));
            years.push(fold(f([[0.15, 0.17, 0.1], [0.166, 0.23, 1], [0.16, 0.275, 0.1]]), 0.007 * d, { deep: 0.5 }));
            // Those that fan from the eye's corner.
            for (let i = 0; i < 6; i++) { const t = i / 5 - 0.42, far = 0.03 + 0.035 * l(i) + 0.012 * squint; years.push(fold(f([[0.206, 0.006 + t * 0.03, 0.6], [0.206 + far * 0.45, 0.01 + t * 0.07 + 0.006 * l(i, 5), 1], [Math.min(0.278, 0.206 + far), 0.016 + t * 0.14 + 0.012 * l(i, 6), 0.1]]), (0.0038 + 0.0015 * squint) * d, { deep: 0.55 })); }
            // The frown, between the brows, and the brow's own weight.
            years.push(fold(f([[0.028 + 0.008 * l(1), -0.13 - 0.02 * frown, 0.1], [0.025, -0.085, 1], [0.017, -0.045, 0.2]]), (0.008 + 0.008 * frown) * d, { deep: 0.7 }));
        }
        // The forehead: they follow the brows, break off, and no two are alike.
        for (let i = 0; i < 9; i++) {
            const row = i >> 1, r = (k) => chance(seed, i, k), side = i % 2 ? 1 : -1, y = -0.142 - row * 0.04 - 0.012 * r(1), x0 = side * (0.23 - 0.05 * r(2)) * w, x1 = -side * (0.02 + 0.07 * r(3) - (r(4) > 0.6 ? 0.08 : 0));
            years.push(fold([[x0, y + 0.022 + 0.008 * r(5), 0.1], [x0 * 0.72 + x1 * 0.28, y - 0.004 + 0.008 * r(6), 0.8], [x0 * 0.35 + x1 * 0.65, y - 0.004 * r(7), 1], [x1, y + 0.012 + 0.006 * r(8), 0.1]], (0.0125 - 0.0015 * row) * d * (0.7 + 0.5 * r(9)), { deep: 0.5, lip: 0.45 }));
        }
        // Across the root of the nose, and over the upper lip.
        years.push(fold([[-0.032, -0.022, 0.2], [0, -0.03, 1], [0.032, -0.02, 0.2]], 0.0085 * d));
        if (!beard) for (let i = 0; i < 8; i++) { const x = (i - 3.5) * 0.021 + 0.008 * chance(seed, i, 31), t = 0.02 * chance(seed, i, 32); years.push(fold([[x * 1.15, my - 0.062 + t, 0.1], [x * 1.05, my - 0.035, 0.8], [x, my - 0.014, 0.5]], 0.0052 * d, { deep: 0.5 })); }
    }
    const throat = [
        limb([[0, 0.2, -0.13, 0.17 * neck], [0, 0.56, -0.13, 0.175 * neck], [0, 0.9, -0.17, 0.2 * neck]], skin(0.07)),
        ball([0, 0.4, 0.06], [0.13, 0.07, 0.15], skin(0.08)),
        // From behind the ear to the pit of the throat, and the cords that show when there is little else.
        ...both((e) => rope(flip(e, [[0.215 * w, 0.19, -0.16, 0.03], [0.15, 0.45, -0.045, 0.036], [0.05, 0.74, 0.03, 0.028], [0.03, 0.9, 0.03, 0.02]]), skin(0.07))),
        ball([0, 0.575, 0.045], [0.035, 0.05, 0.035], skin(0.05)),
        ...(old > 0.3 ? both((e) => rope(flip(e, [[0.05, 0.42, 0.15, 0.012], [0.04, 0.54, 0.062, 0.015], [0.052, 0.7, 0.024, 0.01], [0.05, 0.9, 0.0, 0.01]]), skin(0.05))) : []),
    ];
    const [gx, gy] = gaze, look = [Math.sin(gx) * Math.cos(gy), Math.sin(gy), Math.cos(gx) * Math.cos(gy)];
    return {
        parts: [...base, seam, ...years, ...both((e) => earOf(e, w, ears * (1 + 0.1 * old), skin)), ...throat, ...(beard ? beardOf(beard, my, w * jaw) : [])],
        to: (q) => q.slice(0, 3), size: 1, age, old,
        marks: { nb, my, mw, eyes: [-1, 1].map(eyeAt), crown: [0, -0.46, -0.16] },
        on,
        /** The way it looks, as a place ahead of an eye's middle: `h.to(eye + look)`. */
        look,
        /** What is on the ball of an eye at a place in the solid's unit (however the head was moved), by how far round it is from where it looks: under 0.36 the pupil, under 1 the iris, over it the white. */
        iris(q) {
            const from = (a, b) => a.map((v, i) => v - b[i]), eyes = this.marks.eyes.map((c) => [this.to(c), this.to(c.map((v, i) => v + look[i]))]), [c, ahead] = eyes.sort((a, b) => Math.hypot(...from(q, a[0])) - Math.hypot(...from(q, b[0])))[0], v = from(q, c), d = from(ahead, c);
            return Math.acos(clamp((v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / (Math.hypot(...v) * Math.hypot(...d) || 1), -1, 1)) / 0.47;
        },
    };
}

/** An ear: the rim that rolls over, the fork inside it, the bowl, the little flap over the hole, and the lobe. */
function earOf(e, w, k, skin) {
    // Laid out flat, [back, down] from its middle, `out` from the head, then set on the side of it, leaning back.
    const set = (list) => list.map(([b, d, out, r]) => { const c = Math.cos(0.2), s = Math.sin(0.2), u = b * c - d * s, v = d * c + b * s; return [e * (0.29 * w + out * k + u * k * 0.42), 0.09 + v * k, -0.085 - u * k * 0.92, r * k]; });
    const at = (q) => set([[...q, 0]])[0].slice(0, 3);
    return [
        rope(set([[-0.012, -0.075, -0.012, 0.03], [0.028, -0.06, -0.006, 0.036], [0.03, 0.0, -0.006, 0.038], [0.02, 0.05, -0.004, 0.032], [0.0, 0.09, 0.004, 0.024]]), skin(0.03)),
        rope(set([[-0.03, 0.012, 0.01, 0.007], [-0.052, -0.035, 0.016, 0.0095], [-0.035, -0.092, 0.024, 0.0115], [0.01, -0.114, 0.03, 0.0125], [0.055, -0.09, 0.031, 0.0125], [0.073, -0.035, 0.03, 0.0115], [0.06, 0.03, 0.027, 0.01], [0.03, 0.085, 0.02, 0.0095]]), skin(0.009)),
        rope(set([[0.02, -0.07, 0.018, 0.009], [0.042, -0.03, 0.022, 0.0115], [0.036, 0.02, 0.025, 0.0115], [0.014, 0.058, 0.024, 0.011], [-0.014, 0.066, 0.022, 0.0105]]), skin(0.014)),
        // The gutter between the rim and the fork.
        crease(curved(set([[-0.02, -0.08, 0.018, 0.007], [0.018, -0.092, 0.024, 0.012], [0.05, -0.066, 0.024, 0.014], [0.058, -0.02, 0.024, 0.012], [0.046, 0.034, 0.024, 0.008]])), { name: 'skin', deep: 1, lip: 0.15 }),
        ball(at([-0.008, 0.108, 0.014]), [0.018 * k, 0.03 * k, 0.026 * k], skin(0.03)),
        ball(at([-0.004, 0.02, 0.026]), [0.022 * k, 0.036 * k, 0.026 * k], skin(0.012, { cut: true })),
        rope(set([[-0.046, 0.016, 0.018, 0.012], [-0.04, 0.042, 0.02, 0.0095]]), skin(0.016)),
    ];
}

function beardOf(much, my, w) {
    const o = (blend, more) => part('beard', blend, more), r = 0.03 + 0.045 * much;
    return [
        rope([[-0.258 * w, 0.04, -0.045, 0.022], [-0.24 * w, 0.2, -0.01, 0.034], [-0.212 * w, 0.32, 0.055, r + 0.012], [-0.14, 0.41 + 0.03 * much, 0.16, r + 0.024], [0, 0.45 + 0.07 * much, 0.235, r + 0.035], [0.14, 0.41 + 0.03 * much, 0.16, r + 0.024], [0.212 * w, 0.32, 0.055, r + 0.012], [0.24 * w, 0.2, -0.01, 0.034], [0.258 * w, 0.04, -0.045, 0.022]], o(0.05)),
        ...both((e) => ball([e * 0.13, 0.37, 0.19], [0.062, 0.07, 0.065], o(0.05))),
        // Under the lip, and down from the mouth's corners, where the moustache runs into it.
        ball([0, my + 0.094, 0.275], [0.1, 0.054, 0.052], o(0.05)),
        ...both((e) => rope(flip(e, [[0.128, my + 0.03, 0.225, 0.026], [0.136, my + 0.08, 0.212, 0.036], [0.115, my + 0.14, 0.205, 0.045]]), o(0.05))),
        ball([0, my + 0.02, 0.38], [0.066, 0.03, 0.1], o(0.02, { cut: true })),
        // The moustache, two wings from under the nose over the mouth's corners.
        ...both((e) => rope(flip(e, [[0.008, my - 0.048, 0.342, 0.02], [0.055, my - 0.035, 0.33, 0.028], [0.105, my + 0.006, 0.283, 0.028], [0.14, my + 0.062, 0.235, 0.014]]), part('moustache', 0.014))),
    ];
}
