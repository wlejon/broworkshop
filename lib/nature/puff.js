// puff.js — the puff, an invented bird of about 17 kg, 1.15 m to its crown:
// a ball of feathers on the courser's legs, made as anatomy.js makes the
// beasts: its frame (beast.js frameOf, on two legs), its flesh
// (bro.creature.flesh), its plumage (courser.bk's feathers), its tufts and its
// great eyes. Its round head is sunk in the top of the ball with no neck to be
// seen: an owl's flat pale face, two great gold eyes looking ahead, a hooked
// bill, a tuft over each brow. A stub of a wing hangs down each side, a short
// fan of a tail behind; it stands on fluffy trousers to its hocks, bare ochre
// feet below. (creature-lab's puff, on the engine's rig.)
import { frameOf } from "/lib/nature/beast.js";
import { fleshOf } from "/lib/nature/anatomy.js";

const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

export const PUFF = frameOf({
    spine: [
        ['pelvis', [0, 0.72, 0], -1], ['loin', [0, 0.76, 0.02], 0], ['chest', [0, 0.8, 0.04], 1],
        // (Its neck within the ball, its head turning about its own middle.)
        ['neck0', [0, 0.88, 0.06], 2], ['neck1', [0, 0.91, 0.068], 3], ['neck2', [0, 0.93, 0.072], 4], ['head', [0, 0.95, 0.075], 5],
        // (Its tufts, flicked as a beast's ears are.)
        ['ear+', [0.095, 1.105, 0.1], 6], ['ear-', [-0.095, 1.105, 0.1], 6],
        ['wing+', [0.2, 0.93, 0.05], 2], ['wing-', [-0.2, 0.93, 0.05], 2],
        ['tail', [0, 0.75, -0.17], 0], ['tail1', [0, 0.725, -0.29], 11],
    ],
    hind: [[0.075, 0.72, 0], [0.075, 0.585, 0.165], [0.075, 0.275, -0.03], [0.075, 0.03, 0.06], [0.075, 0, 0.145]],
    // (Pecking, it tips over until it looks straight down at its toes.)
    neck: { up: [0, 0, 0, 0], down: [0.45, 0.4, 0.3, 0.35] },
    stride: 0.7,
    swish: [0.08, 0.35, 0],
    tail: { tip: [0, 0.71, -0.4], stiffness: 90, damping: 9 },
    // (Running, it tips forward, its tail out level.)
    run: { level: { pitch: 0.25, lift: -0.02, speed: 4 }, tail: [-0.25, 0] },
    gaits: {
        walk: { stride: [0.7, 0.28], bob: 0.016 },
        trot: { from: 1.2, speed: 2.2, stride: [0.95, 0.34] },
        gallop: { from: 3, speed: 4.4, duty: 0.32, stride: [1.1, 0.34], lift: 0.15 },
    },
});

/** Where its eyes are (their middles; mirrored in x). */
const EYE = [0.076, 0.985, 0.252];

/** The parts of its flesh. */
export function puffParts() {
    const F = PUFF, body = fleshOf(F), { parts, add, both } = body;
    // Its body: a plump ball of plumage on its hips, fuller behind.
    add('chest', [0, 0.83, 0.03], [0, 0.858, 0.08], 0.222, 0.21, { flat: 1.06, melt: 0.034 });
    add('pelvis', [0, 0.775, -0.04], [0, 0.775, -0.1], 0.16, 0.14, { flat: 1.15, melt: 0.038 });
    // Its head sunk in the top of it: a round hood, a wide flat disc of a face.
    add('head', [0, 0.968, 0.05], [0, 0.968, 0.095], 0.198, 0.19, { flat: 1.06, melt: 0.028 });
    add('head', [-0.085, 1.0, 0.196], [0.085, 1.0, 0.196], 0.062, 0.062, { melt: 0.02 });
    add('head', [-0.07, 0.94, 0.196], [0.07, 0.94, 0.196], 0.058, 0.058, { melt: 0.02 });
    // Its bill, hooked down under a cere.
    add('head', [0, 0.97, 0.25], [0, 0.95, 0.29], 0.024, 0.019, { flat: 0.85, melt: 0.005 });
    add('head', [0, 0.95, 0.29], [0, 0.924, 0.298], 0.019, 0.012, { flat: 0.75, melt: 0.004 });
    add('head', [0, 0.924, 0.298], [0, 0.9, 0.287], 0.012, 0.004, { flat: 0.7, melt: 0.003 });
    add('head', [0, 0.938, 0.256], [0, 0.923, 0.28], 0.015, 0.008, { melt: 0.004 });
    both((s, m) => {
        // A dark brow from over its bill up and out over its eye to its tuft, and the tuft.
        add('head', m([0.02, 1.022, 0.262]), m([0.07, 1.062, 0.232]), 0.014, 0.02, { melt: 0.012 });
        add('head', m([0.07, 1.062, 0.232]), m([0.1, 1.1, 0.16]), 0.02, 0.024, { melt: 0.012 });
        const t = s > 0 ? 'ear+' : 'ear-';
        add(t, m([0.086, 1.07, 0.11]), m([0.12, 1.17, 0.08]), 0.028, 0.018, { flat: 1.5, melt: 0.009 });
        add(t, m([0.12, 1.17, 0.08]), m([0.152, 1.238, 0.058]), 0.018, 0.005, { flat: 1.5, melt: 0.006 });
        body.cut(m([EYE[0], EYE[1], EYE[2] + 0.014]), m([EYE[0], EYE[1], EYE[2] + 0.014]), 0.047, 0.004);
        // Its wing: a short blade hanging down its side.
        const w = s > 0 ? 'wing+' : 'wing-';
        add(w, m([0.2, 0.945, 0.055]), m([0.232, 0.86, 0.03]), 0.05, 0.078, { flat: 0.4, melt: 0.008 });
        add(w, m([0.232, 0.86, 0.03]), m([0.246, 0.775, 0.005]), 0.078, 0.07, { flat: 0.34, melt: 0.006 });
        add(w, m([0.246, 0.775, 0.005]), m([0.24, 0.665, -0.035]), 0.07, 0.01, { flat: 0.3, melt: 0.004 });
    });
    // Its legs: fluffy trousers where its thighs come from its belly, down to its hocks; a long bare foot, three stout toes and their claws.
    for (const { at: [A, B, C, D, E], bone, side } of F.legs) {
        add('pelvis', [0.092 * side, 0.69, 0.04], [0.092 * side, 0.66, 0.07], 0.085, 0.08, { flat: 0.85, melt: 0.04 });
        add(bone, [A[0] + 0.012 * side, A[1], A[2] - 0.02], B, 0.07, 0.048, { flat: 0.8, melt: 0.03 });
        add(bone + 1, B, C, 0.042, 0.017, { mid: 0.03, flat: 0.8, melt: 0.016 });
        add(bone + 2, C, D, 0.019, 0.016, { mid: 0.013, flat: 0.85, melt: 0.008 });
        add(bone + 3, [D[0], 0.015, D[2] + 0.01], [D[0], 0.015, D[2] + 0.035], 0.02, 0.017, { flat: 1.5, melt: 0.008 });
        for (const dx of [-0.03, 0, 0.03]) {
            const long = 0.95 - Math.abs(dx) * 6, end = [D[0] + 1.8 * dx * side, 0.012, D[2] + (E[2] - D[2]) * long + 0.01];
            add(bone + 3, [D[0] + dx * side, 0.012, D[2] + 0.02], end, 0.013, 0.011, { melt: 0.006 });
            add(bone + 3, end, [end[0] + 0.2 * dx * side, 0.004, end[2] + 0.022], 0.008, 0.003, { melt: 0.003 });
        }
    }
    // Its tail: a short flat fan.
    const T0 = F.at[F.of.tail], T1 = F.at[F.of.tail1], tip = [0, 0.71, -0.4];
    add('tail', lerp(T0, T1, -0.4), lerp(T0, T1, 0.85), 0.045, 0.026, { flat: 2.2, melt: 0.018 });
    add('tail1', lerp(T0, T1, 0.85), tip, 0.026, 0.012, { flat: 6, melt: 0.012 });
    return parts;
}

// Dusk grey-brown above, barred darker on its wings and tail; cream beneath with
// soft bars across its breast, a pale face, dark brows; its bill horn, its feet ochre.
const DUSK = [0.155, 0.107, 0.095], DEEP = [0.033, 0.022, 0.022], CREAM = [0.82, 0.72, 0.53], FACE = [0.9, 0.84, 0.7];
const OCHRE = [0.6, 0.29, 0.03], HORN = [0.095, 0.068, 0.05], CLAW = [0.01, 0.007, 0.006];
const over = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.max(0, Math.min(1, t)));

/** The colour of a place on it (no hair). */
export function puffCoat([x, y, z], [nx, ny, nz]) {
    const ax = Math.abs(x), front = smooth(-0.25, 0.45, nz - 0.5 * ny);
    const bars = 0.5 + 0.5 * Math.sin(62 * y + 9 * Math.cos(11 * x));
    let c = over(DUSK, CREAM, front * smooth(1.02, 0.95, y));
    c = over(c, DUSK, 0.28 * front * smooth(0.45, 0.9, bars) * smooth(0.92, 0.84, y));
    // (Its crown darker; its face pale, framed in dusk; its brows and tufts dark.)
    if (y > 0.93) c = over(c, DEEP, 0.45 * smooth(0.3, 0.9, ny));
    const face = smooth(0.15, 0.2, z) * smooth(0.16, 0.12, Math.hypot(x, (y - 0.972) * 1.15));
    c = over(c, FACE, face);
    const brow = (y > 1.02 && z > 0.05 && z < 0.27 && ax > 0.01) ? smooth(0.03, 0.022, Math.abs(y - (1.022 + 0.6 * (ax - 0.02)))) : 0;
    c = over(c, DEEP, Math.max(0.85 * brow, smooth(1.09, 1.12, y)));
    // (Its wings and tail barred.)
    if (ax > 0.232 && y < 0.96) c = over(DUSK, DEEP, 0.75 * smooth(0.35, 0.65, 0.5 + 0.5 * Math.sin(55 * y)));
    if (z < -0.2) c = over(over(DUSK, DEEP, 0.75 * smooth(0.35, 0.65, 0.5 + 0.5 * Math.sin(60 * z))), CREAM, 0.6 * smooth(0.1, 0.8, -ny));
    // (Its trousers cream to its hocks, bare ochre below, its claws dark.)
    c = over(c, CREAM, smooth(0.68, 0.52, y) * smooth(0.04, 0.06, ax));
    c = over(c, OCHRE, smooth(0.35, 0.31, y));
    if (y < 0.012 && z > 0.16) c = CLAW;
    // (Its bill: horn, dark at its hooked tip.)
    if (z > 0.262 && y > 0.895 && y < 0.985 && ax < 0.025) c = over(HORN, CLAW, smooth(0.93, 0.905, y));
    return [...c, 0];
}

/** What bodyOf() / skinned() are given for it, besides its frame and parts. */
export const puffOpts = () => ({
    cell: 0.006, melt: 0.008, share: 0.02,
    coat: puffCoat,
    more: ({ ball }) => {
        for (const side of [-1, 1]) ball([side * EYE[0], EYE[1], EYE[2]], [0.046, 0.048, 0.024], [0.62, 0.38, 0.02], true);
    },
});
