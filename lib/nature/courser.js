// courser.js — the courser, a running bird of about 24 kg, 1.2 m to its crown,
// made as anatomy.js makes the beasts: its frame (beast.js frameOf, on two
// legs), its flesh (bro.creature.flesh), its plumage (its feathers its hook's,
// courser.bk), its crest of quills and its eyes. Its body is a long egg carried
// level over its hips; a slim neck stands from its breast in an S to a small
// head with a hooked bill; small wings lie folded along its flanks, and a long
// fan of tail is held out behind. It stands on a short thigh held forward
// along its belly, a long shin back to a raised hock, a long bare foot down to
// the ball and three toes. (creature-lab's courser, on the engine's rig.)
import { frameOf } from "/lib/nature/beast.js";
import { fleshOf } from "/lib/nature/anatomy.js";

const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

export const COURSER = frameOf({
    spine: [
        ['pelvis', [0, 0.72, 0], -1], ['loin', [0, 0.765, 0.1], 0], ['chest', [0, 0.8, 0.21], 1],
        // (Its neck in an S: forward from its breast, back up to its skull, its head carried forward and level.)
        ['neck0', [0, 0.83, 0.32], 2], ['neck1', [0, 0.925, 0.415], 3], ['neck2', [0, 1.05, 0.378], 4], ['head', [0, 1.165, 0.4], 5],
        // (Its crest of quills from the back of its crown, its folded wings, its fan of tail on springs.)
        ['crest', [0, 1.215, 0.385], 6], ['wing+', [0.125, 0.865, 0.25], 2], ['wing-', [-0.125, 0.865, 0.25], 2],
        ['tail', [0, 0.745, -0.1], 0], ['tail1', [0, 0.755, -0.3], 10], ['tail2', [0, 0.775, -0.5], 11],
    ],
    // (Its thigh forward along its belly, its shin back to its hock, its long foot down to its toes.)
    hind: [[0.075, 0.72, 0], [0.075, 0.585, 0.165], [0.075, 0.275, -0.03], [0.075, 0.03, 0.06], [0.075, 0, 0.145]],
    // (Pecking, its neck goes down in a long curve to the ground.)
    neck: { up: [0, 0, 0, 0], down: [1.1, 0.55, 0.15, 0.25] },
    stride: 0.75,
    swish: [0.04, 0.25, 0],
    tail: { tip: [0, 0.8, -0.7], stiffness: 140, damping: 12 },
    // (Running, it stretches out low, its body tipped forward, its tail out behind.)
    run: { level: { pitch: 0.3, lift: -0.04, speed: 4 }, tail: [-0.4, -0.08, 0] },
    // (It runs low and long, its strides its long legs'.)
    gaits: {
        walk: { stride: [0.75, 0.3], bob: 0.012 },
        trot: { from: 1.3, speed: 2.4, stride: [1.0, 0.36] },
        gallop: { from: 3.2, speed: 5, duty: 0.3, stride: [1.2, 0.36], lift: 0.16 },
    },
});

/** Where its eyes are (their middles; mirrored in x). */
// (Out at its skin: 2 mm further in, they were buried under it.)
const EYE = [0.031, 1.19, 0.452];

/** The parts of its flesh. */
export function courserParts() {
    const F = COURSER, body = fleshOf(F), { parts, add, both } = body;
    const z = (zz) => (zz < 0.05 ? 'pelvis' : zz < 0.16 ? 'loin' : 'chest');

    // Its body: a long egg, deepest over its legs, narrowing to its neck.
    body.loft([
        { z: -0.155, top: 0.783, bottom: 0.687, hw: 0.05 },
        { z: -0.085, top: 0.843, bottom: 0.65, hw: 0.1 },
        { z: 0.025, top: 0.897, bottom: 0.633, hw: 0.135, widest: 0.45 },
        { z: 0.125, top: 0.924, bottom: 0.648, hw: 0.142, widest: 0.45 },
        { z: 0.235, top: 0.924, bottom: 0.684, hw: 0.126 },
        { z: 0.318, top: 0.894, bottom: 0.738, hw: 0.088 },
        { z: 0.358, top: 0.874, bottom: 0.782, hw: 0.05 },
    ].map((s) => ({ ...s, bone: z(s.z) })), { melt: 0.02 });
    // Its breast full under its neck's root.
    add('chest', [0, 0.79, 0.3], [0, 0.795, 0.34], 0.082, 0.07, { melt: 0.024 });

    // Its neck, slim, in its S up to the back of its skull.
    const N = ['neck0', 'neck1', 'neck2', 'head'].map((b) => F.at[F.of[b]]);
    body.loft([
        { at: [0, 0.832, 0.326], r: 0.054, hw: 0.054, bone: 'chest' },
        { at: lerp(N[0], N[1], 0.38), r: 0.046, hw: 0.046, bone: 'neck0' },
        { at: lerp(N[0], N[1], 0.82), r: 0.04, hw: 0.04, bone: 'neck0' },
        { at: lerp(N[1], N[2], 0.25), r: 0.036, hw: 0.036, bone: 'neck1' },
        { at: lerp(N[1], N[2], 0.75), r: 0.033, hw: 0.033, bone: 'neck1' },
        { at: lerp(N[2], N[3], 0.25), r: 0.031, hw: 0.031, bone: 'neck2' },
        { at: lerp(N[2], N[3], 0.72), r: 0.03, hw: 0.03, bone: 'neck2' },
    ], { melt: 0.012 });

    // Its head: a sleek skull, a hooked bill under its cere, a ridge over each eye.
    add('head', [0, 1.185, 0.4], [0, 1.186, 0.462], 0.038, 0.033, { flat: 1.05, melt: 0.01 });
    add('head', [0, 1.176, 0.47], [0, 1.17, 0.515], 0.021, 0.015, { flat: 0.9, melt: 0.005 });
    add('head', [0, 1.17, 0.515], [0, 1.158, 0.545], 0.015, 0.009, { flat: 0.85, melt: 0.003 });
    add('head', [0, 1.158, 0.545], [0, 1.142, 0.556], 0.009, 0.004, { flat: 0.8, melt: 0.002 });
    add('head', [0, 1.186, 0.48], [0, 1.186, 0.496], 0.015, 0.012, { flat: 1.1, melt: 0.004 });
    both((s, m) => {
        add('head', m([0.025, 1.199, 0.482]), m([0.0355, 1.209, 0.452]), 0.0055, 0.0085, { melt: 0.005 });
        add('head', m([0.0355, 1.209, 0.452]), m([0.0325, 1.213, 0.414]), 0.0085, 0.006, { melt: 0.005 });
        body.cut(m([EYE[0] + 0.004, EYE[1], EYE[2]]), m([EYE[0] + 0.004, EYE[1], EYE[2]]), 0.0095, 0.003);
    });

    // Its crest: five quills fanned back from its crown.
    for (const [dx, len, dy] of [[-0.022, 0.82, -0.012], [-0.011, 0.95, -0.004], [0, 1.05, 0], [0.011, 0.95, -0.004], [0.022, 0.82, -0.012]]) {
        add('crest', [0.5 * dx, 1.212, 0.392], [3 * dx, 1.255 + 0.6 * dy, 0.385 - 0.1 * len], 0.005, 0.0025, { flat: 1.6, melt: 0.002 });
    }

    // Its wings folded along its flanks: the coverts over the shoulder, the long ones lying back.
    both((s, m) => {
        const w = s > 0 ? 'wing+' : 'wing-';
        add(w, m([0.122, 0.866, 0.268]), m([0.146, 0.85, 0.07]), 0.034, 0.04, { flat: 0.35, melt: 0.008 });
        add(w, m([0.142, 0.84, 0.12]), m([0.148, 0.81, -0.08]), 0.04, 0.03, { flat: 0.3, melt: 0.006 });
        add(w, m([0.143, 0.82, 0.02]), m([0.14, 0.79, -0.22]), 0.03, 0.012, { flat: 0.3, melt: 0.004 });
    });

    // Its legs: feathered trousers from its hip down its thigh, its shin slim to the hock,
    // its long bare foot, three toes spread to the ground and their claws.
    for (const { at: [A, B, C, D, E], bone, side } of F.legs) {
        add('pelvis', [0.088 * side, 0.722, 0.02], [0.085 * side, 0.68, 0.06], 0.07, 0.06, { flat: 0.85, melt: 0.026 });
        add(bone, [A[0] + 0.01 * side, A[1], A[2] - 0.01], B, 0.07, 0.05, { flat: 0.75, melt: 0.02 });
        add(bone + 1, B, C, 0.045, 0.016, { mid: 0.034, flat: 0.8, melt: 0.012 });
        add(bone + 2, C, D, 0.017, 0.015, { flat: 0.8, melt: 0.006 });
        for (const dx of [-0.026, 0, 0.026]) {
            const long = 1 - Math.abs(dx) * 6, end = [D[0] + 1.7 * dx * side + (E[0] - D[0]) * long, 0.008, D[2] + (E[2] - D[2]) * long];
            add(bone + 3, [D[0] + dx * side * 0.3, 0.012, D[2]], end, 0.011, 0.009, { melt: 0.004 });
            add(bone + 3, end, [end[0] + 0.006 * dx * side / 0.026, 0.002, end[2] + 0.018], 0.007, 0.003, { melt: 0.002 });
        }
    }

    // Its tail: a flat fan, narrow at its rump, widest near its end.
    add('tail', [0, 0.745, -0.07], [0, 0.755, -0.3], 0.03, 0.022, { flat: 2.6, melt: 0.012 });
    add('tail1', [0, 0.755, -0.3], [0, 0.775, -0.5], 0.022, 0.016, { flat: 5, melt: 0.01 });
    add('tail2', [0, 0.775, -0.5], [0, 0.8, -0.7], 0.016, 0.01, { flat: 8, melt: 0.008 });
    return parts;
}

// Ash grey, slate along its back, pale beneath and up its neck to a white head;
// black trousers, wing tips and crest; its tail banded black before a white tip;
// its shins and feet coral, its bill dark under a saffron cere.
const ASH = [0.15, 0.16, 0.18], SLATE = [0.06, 0.068, 0.08], PALE = [0.46, 0.46, 0.44], BLACK = [0.012, 0.012, 0.014];
const SKIN = [0.34, 0.12, 0.08], BILL = [0.09, 0.1, 0.12], CERE = [0.62, 0.36, 0.02];
const over = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.max(0, Math.min(1, t)));

/** The colour of a place on it (no hair). */
export function courserCoat([x, y, z], [, ny]) {
    const ax = Math.abs(x);
    let c = over(ASH, SLATE, 0.7 * smooth(0.2, 0.9, ny) * smooth(0.3, 0.1, z));
    c = over(c, PALE, 0.8 * smooth(0.1, 0.8, -ny) * smooth(0.62, 0.72, y));
    c = over(c, PALE, smooth(0.86, 1.1, y) * smooth(0.2, 0.3, z));
    // (Its folded wings, their long feathers black, the coverts' tips pale.)
    const wing = smooth(0.125, 0.138, ax) * smooth(0.7, 0.76, y) * smooth(0.92, 0.88, y) * smooth(0.3, 0.26, z);
    c = over(c, over(over(ASH, PALE, 0.6 * smooth(0.13, 0.09, z) * smooth(0.0, 0.04, z)), BLACK, smooth(0.05, -0.04, z)), wing);
    // (Its legs: black trousers to the hock, bare coral below.)
    c = over(c, BLACK, smooth(0.71, 0.66, y) * smooth(0.36, 0.42, y) * smooth(0.04, 0.06, ax));
    c = over(c, SKIN, smooth(0.36, 0.31, y));
    // (Its tail's band and tip.)
    c = over(c, BLACK, smooth(-0.47, -0.52, z) * smooth(0.7, 0.72, y) * smooth(0.95, 0.9, y));
    c = over(c, PALE, smooth(-0.63, -0.66, z));
    // (Its crest, its bill and cere.)
    if (y > 1.2 && z < 0.4) c = over(c, BLACK, smooth(1.2, 1.215, y));
    if (y > 1.1 && z > 0.492) c = over(BILL, BLACK, smooth(0.53, 0.55, z));
    if (y > 1.176 && y < 1.2 && z > 0.48 && z < 0.5 && ax < 0.016) c = CERE;
    return [...c, 0];
}

/** What bodyOf() / skinned() are given for it, besides its frame and parts. */
export const courserOpts = () => ({
    cell: 0.006, melt: 0.008, share: 0.02,
    coat: courserCoat,
    more: ({ ball }) => {
        for (const side of [-1, 1]) ball([side * EYE[0], EYE[1], EYE[2]], [0.008, 0.01, 0.01], [0.32, 0.16, 0.03]);
    },
});
