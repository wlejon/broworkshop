// faun.js — the faun, an invented runner of about 34 kg, 1.33 m to its crown:
// a slim upright body over the courser's legs, made as anatomy.js makes the
// beasts: its frame (beast.js frameOf, on two legs, with arms), its flesh
// (bro.creature.flesh), its coat (fur.bk), its drooping ears and its eyes. Its
// trunk leans a little forward over its toes: broad shoulders, a deep chest,
// a narrow waist, wide hips; long arms hang to its thighs. A goat's long head
// with a blunt muzzle and a pointed beard, two ridged horns swept back from
// its brow, a mane down its nape; heavy shaggy haunches, a short upturned
// tuft of a tail. Walking, its arms swing against its legs; running, its
// elbows are bent and driven. (creature-lab's faun, on the engine's rig.)
import { frameOf } from "/lib/nature/beast.js";
import { fleshOf } from "/lib/nature/anatomy.js";

const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// (Its arm: shoulder, elbow, wrist and fingertips, on its left.)
const ARM = [[0.145, 1.04, 0.062], [0.222, 0.815, 0.058], [0.29, 0.612, 0.085], [0.322, 0.52, 0.1]];

export const FAUN = frameOf({
    spine: [
        ['pelvis', [0, 0.72, 0], -1], ['loin', [0, 0.8, 0.015], 0], ['chest', [0, 0.925, 0.042], 1],
        ['neck0', [0, 1.065, 0.072], 2], ['neck1', [0, 1.095, 0.079], 3], ['neck2', [0, 1.122, 0.085], 4], ['head', [0, 1.15, 0.092], 5],
        // (Its ears drooping out to each side.)
        ['ear+', [0.072, 1.262, 0.085], 6], ['ear-', [-0.072, 1.262, 0.085], 6],
        // (Its arms from its shoulders, the forearm from the elbow.)
        ['arm+', ARM[0], 2], ['arm-', [-ARM[0][0], ARM[0][1], ARM[0][2]], 2],
        ['fore+', ARM[1], 9], ['fore-', [-ARM[1][0], ARM[1][1], ARM[1][2]], 10],
        ['tail', [0, 0.745, -0.095], 0], ['tail1', [0, 0.79, -0.165], 13],
    ],
    hind: [[0.075, 0.72, 0], [0.075, 0.585, 0.165], [0.075, 0.275, -0.03], [0.075, 0.03, 0.06], [0.075, 0, 0.145]],
    // (Gathering, it stoops its head down toward its hands.)
    neck: { up: [0, 0, 0, 0], down: [0.5, 0.35, 0.2, 0.3] },
    stride: 0.75,
    swish: [0.3, 0.3, 0],
    tail: { tip: [0, 0.865, -0.195], stiffness: 120, damping: 10 },
    // (Running, it leans in.)
    run: { level: { pitch: 0.18, lift: -0.02, speed: 4 } },
    gaits: {
        walk: { stride: [0.75, 0.3], bob: 0.016 },
        trot: { from: 1.3, speed: 2.4, stride: [1.0, 0.36] },
        gallop: { from: 3.2, speed: 5, duty: 0.3, stride: [1.2, 0.36], lift: 0.16 },
    },
});

/** Where its eyes are (their middles; mirrored in x). */
const EYE = [0.045, 1.258, 0.172];

/** The parts of its flesh. */
export function faunParts() {
    const F = FAUN, body = fleshOf(F), { parts, add, both } = body;
    // Its trunk: wide hips, a narrow waist, a deep chest, broad shoulders (each section [y, z, half its width, half its depth]).
    const T = [[0.69, -0.03, 0.085, 0.075], [0.745, -0.008, 0.128, 0.105], [0.815, 0.012, 0.108, 0.088], [0.875, 0.03, 0.094, 0.078],
        [0.945, 0.048, 0.112, 0.09], [1.012, 0.062, 0.138, 0.1], [1.056, 0.07, 0.128, 0.084], [1.1, 0.078, 0.062, 0.056]];
    const bone = (y) => (y < 0.8 ? 'pelvis' : y < 0.925 ? 'loin' : 'chest');
    for (let i = 0; i + 1 < T.length; i++) {
        const [ya, za, wa, da] = T[i], [yb, zb, wb, db] = T[i + 1];
        add(bone((ya + yb) / 2), [0, ya, za], [0, yb, zb], da, db, { flat: (wa / da + wb / db) / 2, melt: 0.03 });
    }
    // Its breast, its neck.
    add('chest', [-0.035, 1.002, 0.11], [0.035, 1.002, 0.11], 0.055, 0.055, { flat: 1.3, melt: 0.028 });
    add('neck1', [0, 1.09, 0.078], [0, 1.17, 0.098], 0.052, 0.045, { melt: 0.02 });

    // Its head: a sleek skull, a blunt muzzle, its nose; a pointed beard clear of its throat; a forelock and a mane down its nape.
    add('head', [0, 1.25, 0.1], [0, 1.254, 0.128], 0.074, 0.074, { flat: 0.96, melt: 0.014 });
    add('head', [0, 1.225, 0.166], [0, 1.205, 0.215], 0.047, 0.035, { flat: 1.1, melt: 0.014 });
    add('head', [0, 1.205, 0.215], [0, 1.196, 0.246], 0.035, 0.027, { flat: 1.15, melt: 0.008 });
    add('head', [0, 1.207, 0.26], [0, 1.209, 0.268], 0.013, 0.011, { flat: 1.4, melt: 0.004 });
    add('head', [0, 1.182, 0.238], [0, 1.146, 0.242], 0.014, 0.011, { melt: 0.006 });
    add('head', [0, 1.146, 0.242], [0, 1.108, 0.235], 0.011, 0.004, { melt: 0.004 });
    add('head', [0, 1.312, 0.136], [0, 1.342, 0.096], 0.018, 0.016, { flat: 1.4, melt: 0.008 });
    add('head', [0, 1.342, 0.096], [0, 1.332, 0.052], 0.016, 0.007, { flat: 1.2, melt: 0.006 });
    add('head', [0, 1.318, 0.072], [0, 1.268, 0.04], 0.022, 0.027, { flat: 0.9, melt: 0.01 });
    add('neck1', [0, 1.268, 0.04], [0, 1.185, 0.028], 0.027, 0.03, { flat: 0.8, melt: 0.01 });
    add('chest', [0, 1.185, 0.028], [0, 1.09, 0.008], 0.03, 0.028, { flat: 0.8, melt: 0.012 });
    add('chest', [0, 1.09, 0.008], [0, 0.995, -0.018], 0.028, 0.013, { flat: 0.8, melt: 0.01 });
    both((s, m) => {
        // Its cheekbones; its horns, ridged, swept back from its brow.
        add('head', m([0.04, 1.222, 0.15]), m([0.048, 1.222, 0.156]), 0.024, 0.022, { melt: 0.012 });
        const H = [[0.04, 1.315, 0.118, 0.022], [0.056, 1.385, 0.096, 0.019], [0.074, 1.435, 0.04, 0.015], [0.088, 1.445, -0.03, 0.01], [0.096, 1.42, -0.085, 0.004]];
        for (let i = 0; i + 1 < H.length; i++) add('head', m(H[i].slice(0, 3)), m(H[i + 1].slice(0, 3)), H[i][3], H[i + 1][3], { melt: 0.003 });
        body.cut(m([EYE[0], EYE[1], EYE[2] + 0.008]), m([EYE[0], EYE[1], EYE[2] + 0.008]), 0.02, 0.003);

        // Its arm: a round cap over its shoulder, lean to the elbow, a fuller forearm, slim at the wrist; a hand of three fingers and a thumb.
        const [A, B, C, D] = ARM.map(m), a = s > 0 ? 'arm+' : 'arm-', f = s > 0 ? 'fore+' : 'fore-';
        add('chest', m([0.07, 1.04, 0.068]), A, 0.05, 0.054, { melt: 0.02 });
        add(a, A, lerp(A, B, 0.35), 0.055, 0.043, { melt: 0.014 });
        add(a, lerp(A, B, 0.35), B, 0.043, 0.03, { mid: 0.034, melt: 0.012 });
        add(f, B, lerp(B, C, 0.25), 0.03, 0.034, { melt: 0.012 });
        add(f, lerp(B, C, 0.25), C, 0.034, 0.021, { mid: 0.027, melt: 0.012 });
        add(f, C, lerp(C, D, 0.5), 0.02, 0.017, { flat: 0.6, melt: 0.006 });
        for (const dz of [-0.014, 0, 0.014]) add(f, lerp(C, D, 0.5).map((v, i) => v + [0, 0, dz][i]), D.map((v, i) => v + [0, -0.01, 1.15 * dz][i]), 0.0078, 0.005, { melt: 0.004 });
        add(f, lerp(C, D, 0.2).map((v, i) => v + [-0.008 * s, 0.004, 0.018][i]), lerp(C, D, 0.2).map((v, i) => v + [-0.016 * s, -0.022, 0.038][i]), 0.008, 0.006, { melt: 0.004 });
    });

    // Its legs: the haunch and thigh one heavy shaggy mass, a slim shin to the hock, a long slim foot, a pad and three toes.
    for (const { at: [A, B, C, D, E], bone: b, side } of F.legs) {
        add('pelvis', [0.09 * side, 0.72, -0.02], [0.09 * side, 0.68, 0.05], 0.09, 0.075, { flat: 0.82, melt: 0.025 });
        add(b, [A[0] + 0.016 * side, A[1], A[2] - 0.02], B, 0.094, 0.06, { flat: 0.76, melt: 0.022 });
        add(b + 1, B, C, 0.05, 0.02, { mid: 0.035, flat: 0.78, melt: 0.014 });
        add(b + 2, C, D, 0.02, 0.017, { mid: 0.0145, flat: 0.85, melt: 0.008 });
        add(b + 3, [D[0], 0.016, D[2] + 0.01], [D[0], 0.016, D[2] + 0.04], 0.022, 0.018, { flat: 1.5, melt: 0.008 });
        for (const dx of [-0.021, 0, 0.021]) {
            const long = 1 - Math.abs(dx) * 7;
            add(b + 3, [D[0] + dx * side, 0.012, D[2] + 0.02], [D[0] + 1.5 * dx * side, 0.012, D[2] + (E[2] - D[2]) * long + 0.01], 0.013, 0.0115, { melt: 0.006 });
        }
    }
    // Its tail: a short tuft, turned up.
    const T0 = F.at[F.of.tail], T1 = F.at[F.of.tail1], tip = [0, 0.865, -0.195];
    add('tail', lerp(T0, T1, -0.4), lerp(T0, T1, 0.6), 0.03, 0.022, { melt: 0.016 });
    add('tail1', lerp(T0, T1, 0.6), lerp(T1, tip, 0.4), 0.022, 0.025, { melt: 0.012 });
    add('tail1', lerp(T1, tip, 0.4), lerp(T1, tip, 1.05), 0.025, 0.008, { melt: 0.01 });
    return parts;
}

// Tawny above its waist, paler down its breast and belly and on its face; dark and
// shaggy from its waist down, on its forearms and hands, its mane and tail; pale horns
// dark at their tips.
const TAWNY = [0.34, 0.15, 0.047], PALE = [0.76, 0.54, 0.3], SHAG = [0.033, 0.014, 0.008], DARK = [0.008, 0.005, 0.004];
const HORN = [0.6, 0.51, 0.34], EAR_IN = [0.64, 0.31, 0.21];
const over = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.max(0, Math.min(1, t)));

/** The colour of a place on it, and how hairy. */
export function faunCoat([x, y, z], [nx, ny, nz]) {
    const ax = Math.abs(x), arm = ax > 0.15 ? 1 : 0, head = y > 1.14;
    let c = over(TAWNY, PALE, 0.85 * smooth(0.1, 0.8, nz) * smooth(0.125, 0.04, ax) * smooth(1.2, 1.1, y));
    // (Shaggy from its waist down; its forearms darkening to its hands.)
    c = over(c, SHAG, smooth(0.9, 0.8, y + 0.05 * nz) * (1 - arm));
    c = over(c, SHAG, arm * smooth(0.78, 0.62, y));
    // (Its hands and paws dark.)
    c = over(c, DARK, arm * smooth(0.6, 0.57, y) + smooth(0.05, 0.03, y));
    let hair = y < 0.9 && !arm ? 1 : 0.45;
    if (head) {
        // (Its face pale; its nose and beard dark; its mane and forelock shaggy.)
        c = over(c, PALE, 0.82 * smooth(0.12, 0.17, z) * smooth(1.3, 1.26, y));
        if ((z > 0.262 && y > 1.198) || (z > 0.22 && y < 1.185 && ax < 0.02)) c = DARK;
        if (ax < 0.035 && (z < 0.07 || (y > 1.3 && z < 0.15))) { c = over(c, SHAG, 0.9); hair = 1; }
        // (Its horns: pale bone, dark at their tips; bare.)
        if (y > 1.3 && ax > 0.03 && (z < 0.13 || y > 1.37)) { c = over(HORN, DARK, 0.8 * smooth(0.0, -0.06, z)); hair = 0; }
    }
    // (Its tail.)
    if (z < -0.1 && y > 0.74) c = over(SHAG, PALE, 0.7 * smooth(0.2, 0.8, -ny));
    return [...c, hair];
}

/** What bodyOf() / skinned() are given for it, besides its frame and parts. */
export const faunOpts = () => ({
    cell: 0.0045, melt: 0.006, share: 0.02,
    hair: { length: 0.01, shells: 14, density: 1100, maxDist: 6 },
    coat: faunCoat,
    more: ({ ear, ball }) => {
        for (const side of [-1, 1]) {
            // Pointed, drooping out to each side, pale inside, shaggy at their edges.
            ear({ side, way: [side * 0.96, -0.2, -0.21], wide: [side * 0.2, 0.96, 0], long: 0.125, half: 0.032, cup: 0.01, point: 0.7, inner: () => EAR_IN, outer: () => TAWNY });
            ball([side * EYE[0], EYE[1], EYE[2]], [0.018, 0.019, 0.015], [0.2, 0.12, 0.03], true);
        }
    },
});
