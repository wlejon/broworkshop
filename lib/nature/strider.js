// strider.js — the strider, an invented runner of about 31 kg, 1.2 m to its
// crown: a fox's head on two long legs, made as anatomy.js makes the beasts:
// its frame (beast.js frameOf, on two legs), its flesh (bro.creature.flesh),
// its russet coat (its fur its hook's, strider.bk), its tall ears and eyes.
// Its compact trunk rises forward from its hips, balanced over its feet by a
// long tail with a brush at its end; a large round head with cheek tufts on
// a short neck in a pale ruff, and small arms folded at its breast. It
// stands on a short thigh held forward along its belly, a long shin back to a
// raised hock and a long slim foot down to its paws. (creature-lab's
// strider, on the engine's rig.)
import { frameOf } from "/lib/nature/beast.js";
import { fleshOf } from "/lib/nature/anatomy.js";

const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

export const STRIDER = frameOf({
    spine: [
        // (Its trunk rising forward from its hips at a third of a right angle.)
        ['pelvis', [0, 0.72, 0], -1], ['loin', [0, 0.775, 0.06], 0], ['chest', [0, 0.835, 0.14], 1],
        ['neck0', [0, 0.905, 0.215], 2], ['neck1', [0, 0.937, 0.225], 3], ['neck2', [0, 0.968, 0.235], 4], ['head', [0, 1.0, 0.245], 5],
        ['ear+', [0.062, 1.19, 0.235], 6], ['ear-', [-0.062, 1.19, 0.235], 6],
        // (Its small arms, folded at its breast.)
        ['arm+', [0.08, 0.875, 0.215], 2], ['arm-', [-0.08, 0.875, 0.215], 2],
        // (Its long tail out behind as the counterweight of its body, dipping from its hips and up to its brush.)
        ['tail', [0, 0.715, -0.07], 0], ['tail1', [0, 0.69, -0.23], 11], ['tail2', [0, 0.672, -0.41], 12], ['tail3', [0, 0.68, -0.59], 13], ['tail4', [0, 0.725, -0.76], 14],
    ],
    hind: [[0.075, 0.72, 0], [0.075, 0.585, 0.165], [0.075, 0.275, -0.03], [0.075, 0.03, 0.06], [0.075, 0, 0.145]],
    // (Foraging, it reaches its nose down to the ground over its feet.)
    neck: { up: [0, 0, 0, 0], down: [0.9, 0.5, 0.3, 0.2] },
    stride: 0.75,
    swish: [0.05, 0.3, 0],
    tail: { tip: [0, 0.81, -0.91], stiffness: 60, damping: 7 },
    // (Running, its body comes down level, its tail streaming out behind.)
    run: { level: { pitch: 0.35, lift: -0.03, speed: 4 }, tail: [-0.3, -0.1, 0, 0, 0] },
    gaits: {
        walk: { stride: [0.75, 0.3], bob: 0.014 },
        trot: { from: 1.3, speed: 2.4, stride: [1.0, 0.36] },
        gallop: { from: 3.2, speed: 5, duty: 0.3, stride: [1.2, 0.36], lift: 0.16 },
    },
});

// Its head is drawn large: about the top of its neck, 1.24 times the size it was laid out at.
const HEAD_AT = [0, 1.03, 0.105], HEAD_TO = [0, 1.0, 0.245], HEAD_S = 1.24;
const hp = (v) => v.map((x, i) => HEAD_TO[i] + (x - HEAD_AT[i]) * HEAD_S);
/** Where its eyes are (their middles; mirrored in x). */
const EYE = hp([0.054, 1.132, 0.194]);

/** The parts of its flesh. */
export function striderParts() {
    const F = STRIDER, body = fleshOf(F), { parts, add, both } = body;
    // Its trunk, a pear: narrow sloping shoulders, a full belly, wide haunches.
    body.loft([
        { at: [0, 0.692, -0.065], r: 0.058, hw: 0.056, bone: 'pelvis' },
        { at: [0, 0.725, -0.01], r: 0.114, hw: 0.114, bone: 'pelvis' },
        { at: [0, 0.772, 0.06], r: 0.135, hw: 0.128, bone: 'loin' },
        { at: [0, 0.825, 0.13], r: 0.123, hw: 0.111, bone: 'loin' },
        { at: [0, 0.878, 0.192], r: 0.105, hw: 0.115, bone: 'chest' },
        { at: [0, 0.918, 0.228], r: 0.081, hw: 0.088, bone: 'chest' },
        { at: [0, 0.952, 0.24], r: 0.061, hw: 0.062, bone: 'neck0' },
    ], { melt: 0.025 });
    // Its belly tucked up over its thighs, its breast full.
    add('loin', [0, 0.736, 0.08], [0, 0.736, 0.115], 0.08, 0.075, { flat: 1.2, melt: 0.025 });
    add('chest', [0, 0.838, 0.205], [0, 0.838, 0.23], 0.07, 0.065, { flat: 1.1, melt: 0.028 });
    // Its ruff: a collar of long fur about its neck, fuller in front.
    add('neck0', [0, 0.945, 0.235], [0, 0.945, 0.275], 0.075, 0.07, { flat: 1.6, melt: 0.022 });
    // Its neck, short and upright.
    add('neck1', [0, 0.925, 0.232], [0, 1.015, 0.246], 0.056, 0.053, { melt: 0.02 });

    // Its head: a large round skull, a short muzzle, its nose; a tuft out to a point at each cheek.
    const r = (v) => v * HEAD_S;
    add('head', hp([0, 1.115, 0.1]), hp([0, 1.115, 0.12]), r(0.102), r(0.1), { flat: 1.05, melt: 0.015 });
    add('head', hp([0, 1.088, 0.175]), hp([0, 1.078, 0.215]), r(0.045), r(0.03), { flat: 1.2, melt: 0.014 });
    add('head', hp([0, 1.078, 0.215]), hp([0, 1.075, 0.236]), r(0.03), r(0.019), { flat: 1.1, melt: 0.008 });
    add('head', hp([0, 1.082, 0.242]), hp([0, 1.084, 0.25]), r(0.014), r(0.011), { flat: 1.3, melt: 0.004 });
    both((s, m) => {
        add('head', m(hp([0.07, 1.092, 0.13])), m(hp([0.118, 1.07, 0.105])), r(0.041), r(0.028), { melt: 0.014 });
        add('head', m(hp([0.118, 1.07, 0.105])), m(hp([0.158, 1.045, 0.085])), r(0.028), r(0.006), { melt: 0.01 });
        body.cut(m([EYE[0] + 0.01, EYE[1], EYE[2] + 0.008]), m([EYE[0] + 0.01, EYE[1], EYE[2] + 0.008]), 0.026, 0.004);

        // Its arm folded to its breast: the upper arm down from the shoulder, the forearm forward and up, the hand curled.
        const a = s > 0 ? 'arm+' : 'arm-';
        add(a, m([0.088, 0.875, 0.205]), m([0.11, 0.8, 0.245]), 0.036, 0.026, { melt: 0.016 });
        add(a, m([0.11, 0.8, 0.245]), m([0.085, 0.805, 0.32]), 0.023, 0.017, { melt: 0.01 });
        add(a, m([0.085, 0.805, 0.32]), m([0.07, 0.78, 0.345]), 0.017, 0.012, { flat: 1.4, melt: 0.006 });
        for (const dz of [-0.008, 0, 0.008]) add(a, m([0.07, 0.785, 0.34 + dz]), m([0.062, 0.758, 0.336 + 1.4 * dz]), 0.0065, 0.005, { melt: 0.003 });
    });

    // Its legs: the haunch and thigh one heavy mass, a slim shin to the hock's knob, a long slim foot, a broad pad and three toes.
    for (const { at: [A, B, C, D, E], bone, side } of F.legs) {
        add('pelvis', [0.09 * side, 0.72, -0.02], [0.09 * side, 0.68, 0.05], 0.085, 0.07, { flat: 0.8, melt: 0.025 });
        add(bone, [A[0] + 0.014 * side, A[1], A[2] - 0.015], B, 0.08, 0.055, { flat: 0.72, melt: 0.022 });
        add(bone + 1, B, C, 0.045, 0.018, { mid: 0.03, flat: 0.8, melt: 0.014 });
        add(bone + 2, C, D, 0.019, 0.016, { mid: 0.0135, flat: 0.85, melt: 0.008 });
        add(bone + 3, [D[0], 0.016, D[2] + 0.01], [D[0], 0.016, D[2] + 0.04], 0.022, 0.018, { flat: 1.5, melt: 0.008 });
        for (const dx of [-0.021, 0, 0.021]) {
            const long = 1 - Math.abs(dx) * 7;
            add(bone + 3, [D[0] + dx * side, 0.012, D[2] + 0.02], [D[0] + 1.5 * dx * side, 0.011, D[2] + (E[2] - D[2]) * long + 0.01], 0.0125, 0.011, { melt: 0.006 });
        }
    }

    // Its tail: slim from its rump, filling to a brush past its middle, a soft point.
    const T = ['tail', 'tail1', 'tail2', 'tail3', 'tail4'].map((b) => F.at[F.of[b]]), tip = [0, 0.81, -0.91];
    add('tail', lerp(T[0], T[1], -0.2), lerp(T[0], T[1], 0.6), 0.046, 0.032, { melt: 0.02 });
    add('tail1', lerp(T[0], T[1], 0.6), T[2], 0.032, 0.03, { melt: 0.016 });
    add('tail2', T[2], T[3], 0.03, 0.046, { melt: 0.016 });
    add('tail3', T[3], T[4], 0.046, 0.074, { melt: 0.02 });
    add('tail4', T[4], lerp(T[4], tip, 0.6), 0.074, 0.066, { melt: 0.02 });
    add('tail4', lerp(T[4], tip, 0.6), lerp(T[4], tip, 1.1), 0.066, 0.012, { melt: 0.016 });
    return parts;
}

// Russet, darker down its back; cream beneath, on its ruff, muzzle and cheeks and at
// its tail's tip; dark stockings from its hocks, dark hands, a dark band before its brush's tip.
const FUR = [0.4, 0.085, 0.015], BACK = [0.2, 0.035, 0.007], CREAM = [0.86, 0.73, 0.5], DARK = [0.014, 0.008, 0.005];
const EAR_IN = [0.7, 0.4, 0.3], NOSE = [0.01, 0.008, 0.008];
const over = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.max(0, Math.min(1, t)));
// (Its trunk's back side, square to the line from its hips up to its neck.)
const BACKWARD = [0, 0.757, -0.653];

/** The colour of a place on it, and how hairy. */
export function striderCoat([x, y, z], [nx, ny, nz]) {
    const ax = Math.abs(x), back = ny * BACKWARD[1] + nz * BACKWARD[2];
    let c = over(FUR, BACK, 0.8 * smooth(0.1, 0.8, back) * smooth(0.55, 0.7, y));
    // (Its breast and belly, its ruff, its muzzle and cheeks.)
    c = over(c, CREAM, 0.95 * smooth(0.1, 0.65, -back) * smooth(0.115, 0.05, ax) * smooth(0.0, 0.1, z) * smooth(0.99, 0.93, y) * smooth(0.6, 0.66, y));
    c = over(c, CREAM, 0.9 * smooth(0.9, 0.93, y) * smooth(0.99, 0.96, y) * smooth(-0.5, 0.2, nz) * smooth(0.2, 0.24, z));
    c = over(c, CREAM, smooth(1.1, 1.07, y) * smooth(0.98, 1.01, y) * smooth(0.16, 0.24, z) * (z > 0.33 || ax > 0.07 ? 1 : 0.3));
    // (Its throat, joining its face's cream to its ruff's.)
    c = over(c, CREAM, smooth(0.92, 0.95, y) * smooth(1.06, 1.02, y) * smooth(0.0, 0.5, nz) * smooth(0.25, 0.28, z));
    // (Its stockings and paws, its hands.)
    c = over(c, DARK, 0.92 * smooth(0.36, 0.25, y));
    c = over(c, DARK, 0.92 * smooth(0.31, 0.34, z) * smooth(0.86, 0.82, y) * smooth(0.04, 0.06, ax));
    // (Its tail's dark band and cream tip.)
    if (y > 0.55 && z < -0.6) c = over(over(c, DARK, 0.9 * smooth(-0.72, -0.78, z)), CREAM, smooth(-0.83, -0.87, z));
    const nose = z > 0.415 && y > 1.055;
    if (nose) c = NOSE;
    return [...c, nose ? 0.1 : 1];
}

/** What bodyOf() / skinned() are given for it, besides its frame and parts. */
export const striderOpts = () => ({
    cell: 0.0045, melt: 0.006, share: 0.02,
    hair: { length: 0.012, shells: 14, density: 1100, maxDist: 6 },
    coat: striderCoat,
    more: ({ ear, ball }) => {
        for (const side of [-1, 1]) {
            // Tall leaves up over its head, open to the front and a little out; pale inside, their tips dark.
            ear({ side, way: [side * 0.3, 0.94, -0.18], wide: [side * -0.855, 0.347, 0.385], long: 0.23, half: 0.05, cup: 0.014, point: 0.6, inner: () => EAR_IN, outer: (t) => (t > 0.78 ? DARK : FUR) });
            ball([side * EYE[0], EYE[1], EYE[2]], [0.026, 0.03, 0.026], [0.3, 0.13, 0.02]);
        }
    },
});
