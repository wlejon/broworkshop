// bear.js — a brown bear's body, made of anatomy.js's pieces: its frame
// (beast.js frameOf), its flesh (bro.creature.flesh), its long brown coat,
// its small round ears and its eyes. It is heavy and broad, a hump of muscle
// over its shoulders higher than its rump, its head broad and its face dished
// to a long muzzle; it walks on the whole of its soles, its toes clawed.
import { frameOf } from "/lib/nature/beast.js";
import { facedHead, fleshOf, pawedFoot, pawedLegs } from "/lib/nature/anatomy.js";

const mix = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

// (An adult of ~190 kg, 0.96 m at its hump, 1.65 m from its nose to its rump.)
export const BEAR = frameOf({
    spine: [
        ['pelvis', [0, 0.76, -0.38], -1], ['loin', [0, 0.79, -0.1], 0], ['chest', [0, 0.82, 0.16], 1],
        // (Its neck forward and low from under its hump, its head carried below its back.)
        ['neck0', [0, 0.75, 0.45], 2], ['neck1', [0, 0.77, 0.53], 3], ['neck2', [0, 0.79, 0.61], 4], ['head', [0, 0.81, 0.69], 5],
        ['ear+', [0.125, 0.95, 0.685], 6], ['ear-', [-0.125, 0.95, 0.685], 6], ['tail', [0, 0.79, -0.59], 0],
    ],
    // (On its soles: its wrists and heels low, the balls of its feet on the ground.)
    // (Its legs near pillars, its forearms and shins steeper than a dog's: bent as a dog's, it
    // walked crouched. Its steps the shorter for its legs' slack.)
    fore: [[0.2, 0.62, 0.43], [0.2, 0.38, 0.29], [0.2, 0.1, 0.30], [0.2, 0.03, 0.40], [0.2, 0.0, 0.48]],
    hind: [[0.195, 0.72, -0.4], [0.2, 0.415, -0.26], [0.2, 0.1, -0.37], [0.2, 0.03, -0.30], [0.2, 0.0, -0.23]],
    // (Standing, it holds its head at its shoulders' height, its nose ahead and a little down:
    // its neck raised 0.25 and its head tipped 0.46, blind readers saw it carry its nose up, sniffing,
    // in every gait.)
    neck: { up: [0.05, 0.05, 0, 0.62], down: [0.95, 0.4, 0.15, -0.35], drop: [-0.12, 0.05] },
    stride: 0.6,
    swish: [-0.2, 0.3, 0],
    tail: { tip: [0, 0.74, -0.7], stiffness: 90, damping: 8 },
    // (Galloping, its back bends a deal more than a deer's.)
    run: { back: 5 },
    // (Heavy, it gallops with its feet down longer than a cat or a deer, and no higher in its
    // short flights than it stands: it sinks onto its legs at each stance and pushes back up.)
    // (Its fores come down close after one another, as its hinds do, and push together.)
    // (Going faster it lengthens its bounds more than it quickens them, two and a half a second at
    // 8 m/s, each foot down for no more ground than its short legs sweep, 0.9 m: down 0.38 of
    // strides of 4.2 m, each swept 1.6 m, its legs lay out flat under it as tubes.)
    // (Walking, it ambles in long, rolling steps, its hind foot set down past where its fore stood.)
    // (Its low head swinging side to side with its shoulders and past them: held steady ahead as a
    // horse's, blind readers saw it never swing.)
    headSway: 1.4,
    gaits: { walk: { stride: [1.35, 0.4], lift: 0.1 }, gallop: { duty: 0.28, phases: [0, 0.68, 0.1, 0.78], stride: [0.8, 0.3] } },
});

/** Where its eyes are (their middles; mirrored in x): small, to the front of its broad face. */
// (Their middles a few mm within its skin: further in, under its broad cheeks, they were buried.)
const EYE = [0.158, 0.86, 0.835];

/** The parts of its flesh. */
export function bearParts() {
    const F = BEAR, body = fleshOf(F), { parts, add, both } = body;
    const z = (z) => (z < -0.22 ? 'pelvis' : z < 0.06 ? 'loin' : 'chest');

    // Its body: deep and broad, round over its rump, its hump high over its shoulders.
    body.loft([
        // (Its back near level from behind its hump to its rump, a little below it, falling away
        // round to its tail, as its photo has it: sloping and saddled, it was a smaller beast behind.)
        { z: -0.68, top: 0.80, bottom: 0.58, hw: 0.17 },
        // (Its hump the highest of it, its back falling from it to its loin: at 1.02 over a 0.98 loin,
        // blind readers saw no hump, its back level or rising to its rump.)
        { z: -0.5, top: 0.935, bottom: 0.46, hw: 0.28, widest: 0.45 },
        { z: -0.3, top: 0.965, bottom: 0.43, hw: 0.31, widest: 0.44 },
        { z: -0.05, top: 0.965, bottom: 0.41, hw: 0.32, widest: 0.42 },
        { z: 0.18, top: 1.01, bottom: 0.41, hw: 0.31, widest: 0.45 },
        { z: 0.36, top: 1.045, bottom: 0.45, hw: 0.28, widest: 0.5 },
        { z: 0.5, top: 0.93, bottom: 0.56, hw: 0.22 },
    ].map((s) => ({ ...s, bone: z(s.z) })), { melt: 0.04 });
    add('chest', [0, 0.95, 0.1], [0, 0.98, 0.34], 0.07, 0.075, { flat: 1.6, melt: 0.05 });
    // Its hump: a mound of muscle over its shoulders, standing up out of its back's line.
    // (Its back's top alone 8 cm higher there, under its coat blind readers saw a level back.)
    add('chest', [0, 1.0, 0.2], [0, 1.02, 0.34], 0.085, 0.09, { flat: 1.8, melt: 0.05 });
    both((s, m) => {
        // Its shoulders' great muscle, and its haunches.
        add('chest', m([0.15, 0.85, 0.3]), m([0.18, 0.62, 0.43]), 0.11, 0.09, { flat: 0.6, melt: 0.04 });
        add('pelvis', m([0.14, 0.77, -0.4]), m([0.17, 0.6, -0.48]), 0.12, 0.1, { flat: 0.7, melt: 0.05 });
    });

    // Its neck, thick, forward from under its hump.
    // (Its neck's top dips below its hump and its head's crown.)
    body.loft([
        { at: [0, 0.72, 0.42], r: 0.22, hw: 0.2, bone: 'neck0' },
        { at: [0, 0.72, 0.56], r: 0.17, hw: 0.155, bone: 'neck1' },
        { at: [0, 0.74, 0.66], r: 0.14, hw: 0.13, bone: 'neck2' },
    ], { melt: 0.04 });

    // Its head: broad across its cheeks, its brow high over small eyes, its face
    // dished to a long muzzle, its nose broad and black.
    facedHead(body, {
        // (Its face 4 cm shorter than first drawn, its muzzle deep and half as broad as its
        // cheeks, as its photo has it: longer and a third as broad, it was a tapir's snout.)
        // (Its muzzle's ridge sloping 17 degrees from its eyes, not 25 from its crown: one slope
        // from crown to nose, blind readers saw a capybara's head.)
        brow: [0.89, 0.76], nose: [0.82, 0.99], eye: EYE, eyeR: 0.012, square: 0.35, melt: 0.025,
        // (Broad and round at its cheeks, narrowing under its eyes to a muzzle
        // half as broad to its nose; its nose's front square.)
        sections: [[-0.3, 0.25, 0.18], [-0.05, 0.27, 0.2], [0.2, 0.21, 0.145], [0.45, 0.15, 0.09], [0.72, 0.115, 0.072], [0.97, 0.1, 0.066]],
        jowl: { t: 0.05, s: 0.55, r: 0.07, hw: 0.115 },
    });
    // Its forehead, broad and rounded up over its eyes from the dish of its face.
    // (Its brow stands up from its muzzle in a step, at its eyes.)
    add('head', [0, 0.935, 0.68], [0, 0.93, 0.8], 0.085, 0.07, { flat: 1.7, melt: 0.016 });
    // Its ears small, round and thick with fur, set wide on its crown, hollowed a little in front.
    // (Of its flesh, not a leaf: a leaf's two sheets stood thin and dark, a calf's horns to blind readers.)
    both((s, m) => {
        add(s > 0 ? 'ear+' : 'ear-', m([0.12, 0.95, 0.685]), m([0.165, 1.045, 0.67]), 0.042, 0.04, { flat: 1.4, melt: 0.014 });
        add(s > 0 ? 'ear+' : 'ear-', m([0.16, 1.03, 0.715]), m([0.165, 1.04, 0.715]), 0.022, 0.02, { flat: 1.3, melt: 0.016, cut: true });
    });

    // Its short tail, lost in its coat.
    add('tail', [0, 0.79, -0.6], [0, 0.75, -0.69], 0.04, 0.03, { melt: 0.02 });

    // (Its legs pillars, thick to its wrists and heels.)
    // (Its thighs' tops under its rump's.)
    pawedLegs(body, F, { k: 3.2, pin: [0.1, 0.74, -0.62], top: 0.84 });
    // (Its paws broad and low, five-toed, clawed: four toes on a cat's ball, blind readers saw it on casters.)
    for (const leg of F.legs) pawedFoot(body, leg, 2.9, { toes: 5, flat: 1.8, claw: 0.035 });
    return parts;
}

// Its coat: dark brown, paler at the tips over its hump and back (grizzled),
// darkest on its legs; its nose and soles black and bare.
const BROWN = [0.04, 0.027, 0.018], PALE = [0.1, 0.078, 0.058], DARK = [0.018, 0.012, 0.009], MUZZLE = [0.075, 0.056, 0.04], NOSE = [0.01, 0.009, 0.009];
const over = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

/** The colour of a place on it, and how hairy it is. */
export function bearCoat([x, y, z], [, ny]) {
    let c = over(BROWN, PALE, 0.55 * smooth(0.2, 0.9, ny) * smooth(0.75, 0.9, y));
    c = over(c, DARK, smooth(0.55, 0.25, y));
    // (Its muzzle paler, tan.)
    c = over(c, MUZZLE, smooth(0.87, 0.93, z) * smooth(0.87, 0.82, y));
    // (Its nose a pad, round at its edges: a box, its front was a square black plate.)
    // (Its edge soft, black and bare fading to fur over a third of its size: cut at its edge,
    // vertex by vertex, it was stepped.)
    const nd = z > 0.94 ? Math.hypot(x / 0.052, (y - 0.79) / 0.04) : 9, nose = smooth(1.25, 0.9, nd);
    c = over(c, NOSE, nose);
    // (Its claws horn, pale at their tips: what of a foot stands on before its toes' fronts.)
    const claw = y < 0.04 && Math.abs(Math.abs(x) - 0.2) < 0.09 && BEAR.legs.some((l) => z > l.at[4][2] - 0.012 && z < l.at[4][2] + 0.08);
    if (claw) return [...over(NOSE, [0.09, 0.08, 0.065], smooth(0.0, 0.05, z - (z > 0.2 ? 0.47 : -0.24))), 0];
    // (Its sole only what faces the ground: all under 1.2 cm, its feet's sides were bare too, a
    // grey shining rim under each paw, and blind readers saw dark discs beneath them.)
    const sole = y < 0.02 && ny < -0.6;
    // (Its face and muzzle short-haired, its eyes clear of its coat.)
    const eye = smooth(0.02, 0.05, Math.hypot(Math.abs(x) - EYE[0], y - EYE[1], z - EYE[2]));
    return [...(sole ? NOSE : c), sole ? 0 : (1 - nose) * (1 - 0.65 * smooth(0.76, 0.84, z) * smooth(0.6, 0.72, y)) * (0.1 + 0.9 * eye)];
}

/** What bodyOf() / skinned() are given for it, besides its frame and parts. */
export const bearOpts = () => ({
    cell: 0.014, melt: 0.016, share: 0.04,
    hair: { length: 0.045, shells: 24, density: 520, maxDist: 12 },
    coat: bearCoat,
    more: ({ ball }) => {
        for (const side of [-1, 1]) {
            ball([side * EYE[0], EYE[1], EYE[2]], [0.012, 0.013, 0.014], [0.004, 0.003, 0.002]);
        }
    },
});
