// leopard.js — a leopard's body, made of anatomy.js's pieces: its frame
// (beast.js frameOf), its flesh (bro.creature.flesh), its golden coat (its
// rosettes its hook's, leopard.bk), its round ears and its eyes, set to the
// front. It is long and low, deep in the chest and narrow, its tail as long
// as its body is and carried low in an S, its tip turned up.
import { frameOf } from "/lib/nature/beast.js";
import { fleshOf, pawedFoot, pawedLegs } from "/lib/nature/anatomy.js";

const mix = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

// (An adult of ~56 kg, 0.64 m at the shoulder; its body and head 1.25 m, its tail 0.8.)
const DRAWN = {
    spine: [
        ['pelvis', [0, 0.595, -0.38], -1], ['loin', [0, 0.605, -0.11], 0], ['chest', [0, 0.608, 0.14], 1],
        // (Its neck low from between its shoulders, its head carried at their height.)
        ['neck0', [0, 0.52, 0.40], 2], ['neck1', [0, 0.595, 0.515], 3], ['neck2', [0, 0.635, 0.565], 4], ['head', [0, 0.655, 0.595], 5],
        ['ear+', [0.082, 0.727, 0.6], 6], ['ear-', [-0.082, 0.727, 0.6], 6],
        // (Its tail hangs to its hocks and curves back, its tip turned up.)
        // (Its root low, its back sloping down to it from its loins.)
        // (As long as its body nearly: down past its hocks almost to the ground, then sweeping back and up.)
        ['tail', [0, 0.55, -0.49], 0], ['tail1', [0, 0.37, -0.57], 9], ['tail2', [0, 0.2, -0.63], 10], ['tail3', [0, 0.13, -0.76], 11],
    ],
    // (It walks on its toes: its wrist and hock high, the long bones of its feet sloped down to its paws.)
    fore: [[0.098, 0.462, 0.372], [0.098, 0.305, 0.248], [0.098, 0.122, 0.302], [0.098, 0.038, 0.335], [0.098, 0.0, 0.398]],
    // (Its hind feet under the end of its rump.)
    // (Its hips well under the line of its back, so its thighs do not stand above it.)
    hind: [[0.086, 0.515, -0.35], [0.096, 0.36, -0.233], [0.096, 0.182, -0.413], [0.096, 0.036, -0.37], [0.096, 0.0, -0.307]],
    // (Standing, it carries its head up at its withers' height, level.)
    neck: { up: [-0.3, -0.06, 0, 0.5], down: [0.95, 0.45, 0.2, -0.5] },
    // (Its legs half a red deer's long, its steps as long for its legs.)
    stride: 0.5,
    // (Its tail's tip flicks; the tail swings after it on springs, bone by bone.)
    swish: [0.15, 0.5, 0],
    // (Its end curls out and up off the ground, its tip higher than its hocks.)
    tail: { tip: [0, 0.2, -0.92], stiffness: 45, damping: 5, drag: 3 },
    // (Galloping, its back gathers and stretches far more than a deer's, and its
    // tail is carried out behind it, curving up.)
    // (Walking, its loose shoulders and hips roll and swing far more than a deer's.)
    amble: 2,
    // (Its tail out low behind it in one even curve: from its root some 35 degrees down, to 25, to
    // 10, its tip 15 up; each bone lifted by what takes its hanging shape there, the bend where
    // it hangs and turns back taken out.)
    // (Its head held still as it gallops, its eyes on its prey: its neck does not pump.)
    run: { back: 7, tail: [0.54, 0.24, -0.47, -0.47], pump: 0 },
    // (A cat gallops rotary: its hinds down left then right, its fores right then left,
    // round the body, not the deer's transverse left, right, left, right.)
    // (Its back's gathering and stretching carries each bound far for its legs, so it bounds
    // slower than a deer its size would, rising and falling the more for it.)
    // (Walking, long unhurried steps, a metre a stride at a metre a second, its legs swung far for their length.)
    gaits: { walk: { stride: [1.5, 0.5], lift: 0.09 }, gallop: { phases: [0, 0.67, 0.16, 0.51], stride: [1.5, 0.65], duty: 0.24 } },
};
// (Behind its shoulders it is drawn here 1 / SHORT times as long as it is, as its
// photo measures it: its frame and flesh are drawn, then drawn in; short(p) is p
// as it is, drawn(p) back. Its head, neck and shoulders are as drawn.)
const SHORT = 0.82, Z0 = 0.1;
const short = ([x, y, z]) => [x, y, z < Z0 ? Z0 + (z - Z0) * SHORT : z], drawn = ([x, y, z]) => [x, y, z < Z0 ? Z0 + (z - Z0) / SHORT : z];
// (Its tail is not drawn in: it goes forward with its root, as long as it was drawn.)
const TAILS = ['tail', 'tail1', 'tail2', 'tail3'], ROOT = DRAWN.spine.find(([n]) => n === 'tail')[1];
const ON = short(ROOT)[2] - ROOT[2], onTail = ([x, y, z]) => [x, y, z + ON];
const AS_DRAWN = frameOf(DRAWN);
export const LEOPARD = frameOf({
    ...DRAWN,
    spine: DRAWN.spine.map(([name, at, of]) => [name, TAILS.includes(name) ? onTail(at) : short(at), of]),
    fore: DRAWN.fore.map(short), hind: DRAWN.hind.map(short),
    tail: { ...DRAWN.tail, tip: onTail(DRAWN.tail.tip) },
});

// (Its head is drawn below at a smaller leopard's size, and made HEAD_K times
// that about where it turns: toHead takes a place on it as drawn to where it is,
// fromHead back.)
const HEAD_K = 1.25, POLL = AS_DRAWN.at[AS_DRAWN.of.head];
const toHead = (p) => p.map((v, i) => POLL[i] + (v - POLL[i]) * HEAD_K), fromHead = (p) => p.map((v, i) => POLL[i] + (v - POLL[i]) / HEAD_K);

/** Where its eyes are (their middles; mirrored in x): to the front of its face. */
const EYE0 = [0.045, 0.668, 0.702], EYE = toHead(EYE0);

/** The parts of its flesh. */
export function leopardParts() {
    const F = AS_DRAWN, body = fleshOf(F), { parts, add, both } = body;
    const z = (z) => (z < -0.25 ? 'pelvis' : z < 0.05 ? 'loin' : 'chest');

    // Its body: deep and narrow in the chest, its waist drawn up, its back long and level.
    body.loft([
        // (Its belly full and low along its length, hanging a little at its flank, not drawn up as a greyhound's.)
        { z: -0.5, top: 0.565, bottom: 0.46, hw: 0.065 },
        { z: -0.42, top: 0.6, bottom: 0.39, hw: 0.095 },
        { z: -0.27, top: 0.625, bottom: 0.35, hw: 0.1, widest: 0.55 },
        { z: -0.10, top: 0.625, bottom: 0.33, hw: 0.105, widest: 0.5 },
        { z: 0.06, top: 0.64, bottom: 0.305, hw: 0.125, widest: 0.45 },
        { z: 0.22, top: 0.665, bottom: 0.29, hw: 0.13, widest: 0.45 },
        { z: 0.36, top: 0.66, bottom: 0.32, hw: 0.11, widest: 0.5 },
        { z: 0.45, top: 0.6, bottom: 0.39, hw: 0.085 },
    ].map((s) => ({ ...s, bone: z(s.z) })), { melt: 0.02 });
    both((s, m) => {
        // Its shoulder blades, high at its withers, and its shoulders' muscle over them.
        add('chest', m([0.06, 0.635, 0.21]), m([0.098, 0.48, 0.36]), 0.045, 0.045, { flat: 0.5, melt: 0.02 });
        // Its haunches either side of its croup.
        add('pelvis', m([0.065, 0.535, -0.35]), m([0.08, 0.47, -0.44]), 0.07, 0.06, { flat: 0.7, melt: 0.03 });
    });

    // Its neck, thick and muscled, low from its chest to the back of its head.
    body.loft([
        // (No broader than its head is, seen from in front.)
        { at: [0, 0.53, 0.38], r: 0.13, hw: 0.09, bone: 'neck0' },
        { at: [0, 0.575, 0.47], r: 0.105, hw: 0.072, bone: 'neck0' },
        { at: [0, 0.608, 0.535], r: 0.082, hw: 0.06, bone: 'neck1' },
        { at: [0, 0.628, 0.57], r: 0.07, hw: 0.055, bone: 'neck2' },
    ], { melt: 0.02 });

    // Its head: a round skull domed over its eyes, broad across its
    // cheekbones; its muzzle short and blunt, its whisker pads full either side
    // of it, its nose broad; its chin small under it, its jaw deep behind.
    // (A leopard's head measures 0.24 m from the back of its skull to its nose
    // and 0.18 from its crown to under its jaw.)
    const K = HEAD_K, head = (a, b, ra, rb, more) => add('head', toHead(a), toHead(b), ra * K, rb * K, { ...more, melt: more.melt * K });
    // (Its skull low over its eyes, its crown's line running on down its bridge to its nose in one
    // gentle slope, no step from a domed brow to a short muzzle: a cat's profile, not a pug's.)
    head([0, 0.658, 0.565], [0, 0.66, 0.63], 0.058, 0.05, { flat: 1.5, melt: 0.014 });
    // (Its bridge straight and broad from its brow to its nose, its nose's leather at its end, not a knob.)
    // (Its face sloping: its nose's leather the most forward of it, its mouth under and behind
    // that, its chin further back still; not a blunt round snout.)
    head([0, 0.688, 0.625], [0, 0.66, 0.765], 0.03, 0.02, { flat: 1.15, melt: 0.012 });
    head([0, 0.635, 0.63], [0, 0.632, 0.745], 0.046, 0.024, { flat: 1.0, melt: 0.014 });
    head([0, 0.652, 0.76], [0, 0.65, 0.778], 0.015, 0.012, { flat: 1.5, melt: 0.008 });
    // (Its jaw lean under its cheeks, its chin small and set back: no dewlap under it.)
    head([0, 0.588, 0.615], [0, 0.596, 0.722], 0.034, 0.016, { flat: 1.05, melt: 0.014 });
    both((s, m) => {
        const E = EYE0;
        // Its cheekbones broad under its eyes, its whisker pads full below them.
        head(m([0.056, 0.638, 0.615]), m([0.05, 0.63, 0.672]), 0.045, 0.035, { flat: 0.85, melt: 0.012 });
        head(m([0.018, 0.622, 0.718]), m([0.018, 0.622, 0.738]), 0.018, 0.016, { melt: 0.008 });
        // The brow over each eye, and the socket it sits in, looking forward.
        head(m([E[0] + 0.004, E[1] + 0.014, E[2] - 0.012]), m([E[0] - 0.004, E[1] + 0.012, E[2] + 0.004]), 0.012, 0.01, { melt: 0.006 });
        const sock = toHead(m([E[0], E[1], E[2] + 0.003]));
        body.cut(sock, sock, 0.013 * K, 0.005 * K);
        // Its cheeks' ruff behind its jaw.
        head(m([0.066, 0.6, 0.6]), m([0.058, 0.595, 0.64]), 0.036, 0.032, { flat: 0.7, melt: 0.012 });
    });

    // Its tail, thick at its root, slender and even down its long length, its fur making it a rope.
    const T = ['tail', 'tail1', 'tail2', 'tail3'].map((b) => F.at[F.of[b]]), R = [0.032, 0.022, 0.019, 0.018, 0.017];
    for (let i = 0; i < 4; i++) add(['tail', 'tail1', 'tail2', 'tail3'][i], T[i], T[i + 1] ?? F.tail.tip, R[i], R[i + 1], { melt: 0.012 });

    // (Its forearms and paws heavy, as a cat's that holds down what it kills.)
    // (Its thighs lean, under the line of its back, not swelling above it.)
    pawedLegs(body, F, { k: 1.55, hind: 1.1, pin: [0.05, 0.52, -0.45] });
    for (const leg of F.legs) pawedFoot(body, leg, 1.15);
    // (Drawn in to its length.)
    const tail = new Set(TAILS.map((b) => F.of[b]));
    for (const p of parts) {
        const to = tail.has(p.bone) ? onTail : short;
        Object.assign(p, { a: to(p.a), b: to(p.b) });
    }
    return parts;
}

// Its coat: gold, deeper over its back, cream to white under it, inside its
// legs, at its muzzle and chin; its nose pink-brown. (Its rosettes and spots
// its hook paints, leopard.bk.)
const GOLD = [0.19, 0.105, 0.038], DEEP = [0.14, 0.07, 0.024], CREAM = [0.32, 0.28, 0.21], NOSE = [0.065, 0.032, 0.028], PAD = [0.02, 0.016, 0.015];
const over = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

/** The colour of a place on it, and how hairy it is. */
export function leopardCoat(at, [nx, ny]) {
    const [x, y, z] = drawn(at);
    let c = over(GOLD, DEEP, 0.7 * smooth(0.3, 0.9, ny));
    // Under its body and neck, and inside its legs.
    c = over(c, CREAM, smooth(-0.15, -0.6, ny) * smooth(0.6, 0.45, y) * (z > -0.5 ? 1 : 0));
    c = over(c, CREAM, smooth(0.0, -0.6, nx * Math.sign(x || 1)) * smooth(0.42, 0.3, y) * 0.8);
    // Its muzzle and chin. (On its head as it is drawn.)
    const [hx, hy, hz] = fromHead(at);
    if (hz > 0.66 && hy < 0.66) c = over(c, CREAM, smooth(0.66, 0.72, hz) * smooth(0.66, 0.62, hy));
    // Its nose's leather at the front of its muzzle, broad at its top and narrowing down between its nostrils.
    const nose = hz > 0.757 && hy > 0.628 && hy < 0.652 && Math.abs(hx) < 0.003 + 0.011 * smooth(0.628, 0.645, hy);
    if (nose) c = over(c, NOSE, smooth(0.757, 0.763, hz) * smooth(0.628, 0.632, hy));
    const pad = y < 0.008;
    return [...(pad ? PAD : c), pad || (nose && hz > 0.762) ? 0 : 1];
}

/** What bodyOf() / skinned() are given for it, besides its frame and parts. */
export const leopardOpts = () => ({
    cell: 0.008, melt: 0.008, share: 0.03,
    hair: { length: 0.008, shells: 14, density: 900, maxDist: 9 },
    coat: leopardCoat,
    more: ({ ear, ball }) => {
        for (const side of [-1, 1]) {
            // Short and round, set wide, their hollows forward and out; black behind, a pale spot on each.
            // (Turned out a third of the way to its side, a round ear seen from its side too, not edge on.)
            ear({ side, way: [side * 0.45, 0.86, -0.22], wide: [side * 0.62, -0.45, -0.64], long: 0.058, half: 0.033, cup: 0.026, point: 0.05, inner: () => CREAM, outer: [0.03, 0.022, 0.016] });
            ball([side * EYE[0], EYE[1], EYE[2]], [0.013, 0.0125, 0.0125], [0.004, 0.003, 0.002]);
        }
    },
});
