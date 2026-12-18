// cow.js — a black and white cow's body: her frame (beast.js frameOf), the
// parts of her flesh (bro.creature.flesh), the colour of each place on her
// (for a cow.bk-style hook: how black, how pink) and her ears and eyes.
// Standing, or lying with her legs folded under her.
import { frameOf, loft } from "/lib/nature/beast.js";
import { facedHead, fleshOf, hoofedFoot, hoofedLegs } from "/lib/nature/anatomy.js";

const mix = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

const DRAWN = {
    spine: [
        ['pelvis', [0, 1.20, -0.62], -1], ['loin', [0, 1.20, -0.12], 0], ['chest', [0, 1.10, 0.42], 1],
        ['neck0', [0, 1.14, 0.66], 2], ['neck1', [0, 1.23, 0.90], 3], ['neck2', [0, 1.33, 1.11], 4], ['head', [0, 1.43, 1.29], 5],
        ['ear+', [0.095, 1.455, 1.275], 6], ['ear-', [-0.095, 1.455, 1.275], 6], ['tail', [0, 1.33, -0.96], 0],
        // (Her tail, thin and hanging to her hocks, on springs bone by bone to its switch.)
        ['tail1', [0, 1.0, -1.05], 9], ['tail2', [0, 0.64, -1.06], 10],
    ],
    fore: [[0.17, 1.02, 0.44], [0.185, 0.76, 0.37], [0.165, 0.43, 0.43], [0.165, 0.115, 0.42], [0.165, 0.014, 0.475]],
    hind: [[0.17, 1.08, -0.66], [0.21, 0.78, -0.50], [0.17, 0.52, -0.80], [0.17, 0.125, -0.75], [0.17, 0.014, -0.69]],
    // (Standing, her neck runs out level from her withers and her head hangs from her poll about
    // 60° below level, her poll no higher than her back, as a Holstein's measures from the side;
    // her coat is painted on her built pose.)
    // (Grazing, her neck turned down at its root to put her muzzle in the grass before her fore feet.)
    neck: { up: [-0.06, 0.06, 0.03, 0.5], down: [0.95, 0.45, 0.25, -0.55], drop: [-0.22, 0.14] },
    stride: 1.05,
    tail: { tip: [0, 0.4, -1.05], stiffness: 32, damping: 4 },
    // (Running, her head reaches forward and down and pumps: at reach 1 and pump 0.2 blind readers
    // saw her head and neck held up stiff.)
    run: { reach: 1.5, pump: 0.3 },
};
// (Her neck is drawn here 1 / NECK_K times as long as it is, from its root at
// NECK_Z to her poll's NECK_POLL, and her head back with it, as her photo measures
// her: close(p) is a place as drawn where it is, drawn(p) back.)
const NECK_K = 0.7, NECK_Z = 0.5, NECK_POLL = 1.29, BACK = (1 - NECK_K) * (NECK_POLL - NECK_Z);
// (And behind her withers, REAR_Z, REAR_K times as long as she is drawn there, as her photo measures her.)
const REAR_K = 0.95, REAR_Z = 0.42;
const close = ([x, y, z]) => [x, y, z <= REAR_Z ? REAR_Z + (z - REAR_Z) * REAR_K : z <= NECK_Z ? z : z < NECK_POLL ? NECK_Z + (z - NECK_Z) * NECK_K : z - BACK];
const drawn = ([x, y, z]) => [x, y, z <= REAR_Z ? REAR_Z + (z - REAR_Z) / REAR_K : z <= NECK_Z ? z : z < NECK_POLL - BACK ? NECK_Z + (z - NECK_Z) / NECK_K : z + BACK];
const AS_DRAWN = frameOf(DRAWN);
export const COW = frameOf({
    ...DRAWN,
    spine: DRAWN.spine.map(([name, at, of]) => [name, close(at), of]),
    fore: DRAWN.fore.map(close), hind: DRAWN.hind.map(close),
});
/** Lying, how far down her body is from standing. */
export const COW_DOWN = 0.60;

/** Where her eyes are (their middles; mirrored in x), as drawn. */
// (Out at her skin, three quarters of each within it: 2 cm further in, they were buried under it.)
const EYE = [0.157, 1.361, 1.374];

/** The parts of her flesh, standing or lying. */
export function cowParts(lies) {
    return drawnParts(lies).map((p) => ({ ...p, a: close(p.a), b: close(p.b) }));
}

/** Her parts as she is drawn. */
function drawnParts(lies) {
    const F = AS_DRAWN, body = fleshOf(F), { parts, of, add, cut, both } = body;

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
    // Her bones under her hide: the spine along her back, her withers and the
    // pins either side of her tail.
    add('loin', [0, 1.318, -0.55], [0, 1.325, 0.20], 0.028, 0.03, { flat: 1.3, melt: 0.012 });
    add('chest', [0, 1.33, 0.20], [0, 1.35, 0.46], 0.032, 0.034, { flat: 1.1, melt: 0.02 });
    add('pelvis', [0, 1.29, -0.90], [0, 1.315, -0.58], 0.04, 0.035, { flat: 1.4, melt: 0.014 });
    both((s, m) => {
        // (Her hooks are her rump's corners, the loft's own: a part for each, however small and melted,
        // stood out from her back's edge, a knob to blind readers.)
        add('pelvis', m([0.088, 1.24, -0.97]), m([0.07, 1.26, -0.92]), 0.032, 0.028, { melt: 0.016 });
        // The hollow before her hip, under her loin, and the one under the line from hook to pin.
        cut(m([0.44, 1.07, -0.34]), m([0.44, 1.03, -0.42]), 0.15, 0.05);
        cut(m([0.31, 1.14, -0.80]), m([0.31, 1.13, -0.80]), 0.09, 0.04);
        // Her buttocks: from her pins straight down the backs of her thighs nearly to her hocks,
        // her tail hanging against them. (Undercut, her tail hung free a hand behind her.)
        add('pelvis', m([0.10, 1.18, -0.95]), m([0.12, 0.78, -0.90]), 0.075, 0.06, { flat: 0.7, melt: 0.02 });
        // Her shoulder blade lying on her ribs, sloped forward to the point of her shoulder.
        add('chest', m([0.13, 1.25, 0.37]), m([0.20, 0.99, 0.60]), 0.09, 0.06, { flat: 0.35, melt: 0.022 });
        add('chest', m([0.19, 0.98, 0.61]), m([0.19, 0.97, 0.62]), 0.04, 0.04, { melt: 0.025 });
    });
    // Her brisket between her fore legs, and the dewlap hanging from her throat to it.
    // (Low and full before her fore legs, as her photo has it: her chest's front ran up from her
    // elbows into her throat.)
    add('chest', [0, 0.70, 0.52], [0, 0.78, 0.70], 0.13, 0.11, { flat: 0.9, melt: 0.025 });
    add('neck0', [0, 0.80, 0.66], [0, 1.08, 1.02], 0.07, 0.035, { flat: 0.3, down: 1.5, up: 0.6, melt: 0.02 });

    // Her neck: deep where it meets her chest, narrowing to her throat.
    parts.push(...loft([
        // (Her neck's root on her chest: behind its joint, on her neck it swung up over her withers grazing.)
        { at: [0, 1.06, 0.58], r: 0.27, hw: 0.21, bone: of('chest') },
        { at: [0, 1.14, 0.84], r: 0.205, hw: 0.155, bone: of('neck0') },
        { at: [0, 1.25, 1.04], r: 0.155, hw: 0.12, bone: of('neck1') },
        // (Her throat narrow and high where it meets her head, behind her jaw: as deep as her jaw,
        // it swallowed her jowls, the line under her neck running on into her face.)
        { at: [0, 1.36, 1.18], r: 0.11, hw: 0.095, bone: of('neck2') },
        { at: [0, 1.41, 1.27], r: 0.095, hw: 0.085, bone: of('head') },
    ], { melt: 0.022 }));

    // Her head: a broad flat brow under the ridge of her poll, her eyes out at
    // the sides of it; her face narrowing to a broad wet muzzle; her cheeks
    // and jaw deep behind and under.
    // (Its sections as a Holstein's head measures: a box, its face straight, its
    // jaw deep behind, its muzzle broad and blunt.)
    facedHead(body, {
        // (Her face 6 cm shorter than first drawn, her muzzle tucked: as her photo measures it, it ran
        // out past hers like a horse's.)
        brow: [1.47, 1.30], nose: [1.28, 1.69], eye: EYE, eyeR: 0.026, ridge: true,
        // (Her jaw's back deep and round under her cheeks; her muzzle broad.)
        // (Broad across her eyes, 30 cm, pinched below them to 17 and broad again at her muzzle: 28 to
        // 22 evenly, blind readers saw a horse's narrow head.)
        sections: [[-0.08, 0.2, 0.13], [0.12, 0.28, 0.15], [0.35, 0.25, 0.115], [0.6, 0.215, 0.087], [0.85, 0.195, 0.104], [0.97, 0.185, 0.115]],
        jowl: { t: 0.3, s: 0.34, r: 0.105, hw: 0.08 },
    });

    // Her tail: set on high between her pins, hanging to her hocks, its switch.
    add('tail', [0, 1.30, -0.96], [0, 1.21, -1.04], 0.042, 0.026, { melt: 0.014 });
    if (lies) {
        // Lying (the ground at 0.6 here, as she is drawn standing), it falls from her dock to the ground and lies curled forward along her flank.
        add('pelvis', [0, 1.21, -1.04], [0.04, 0.8, -1.08], 0.022, 0.018, { melt: 0.01 });
        add('pelvis', [0.04, 0.8, -1.08], [0.16, 0.63, -1.02], 0.018, 0.016, { melt: 0.01 });
        add('pelvis', [0.16, 0.63, -1.02], [0.3, 0.625, -0.96], 0.016, 0.014, { melt: 0.01 });
        add('pelvis', [0.3, 0.625, -0.96], [0.36, 0.63, -0.86], 0.016, 0.014, { mid: 0.034, melt: 0.01 });
    } else {
        add('tail', [0, 1.21, -1.04], [0, 1.0, -1.05], 0.022, 0.019, { melt: 0.01 });
        add('tail1', [0, 1.0, -1.05], [0, 0.64, -1.06], 0.019, 0.015, { melt: 0.01 });
        // (Its switch hair, locks about it (cowMore): a swelling of flesh, blind readers saw a club.)
        add('tail2', [0, 0.64, -1.06], [0, 0.46, -1.05], 0.016, 0.012, { melt: 0.01 });
    }

    // Her bag: four quarters up between her thighs, held high behind, and her teats.
    if (!lies) {
        add('pelvis', [0, 0.66, -0.68], [0, 0.65, -0.4], 0.15, 0.13, { flat: 1.0, up: 1.4, down: 0.85, mid: 0.16, melt: 0.025 });
        add('pelvis', [0, 0.78, -0.72], [0, 1.02, -0.86], 0.10, 0.07, { flat: 0.75, melt: 0.025 });
        for (const [x, zz] of [[0.065, -0.62], [-0.065, -0.62], [0.065, -0.45], [-0.065, -0.45]]) add('pelvis', [x, 0.53, zz], [x, 0.45, zz], 0.019, 0.014, { melt: 0.008 });
    }

    if (lies) {
        for (const { fore, side } of F.legs) {
            const m = (p) => [p[0] * side, p[1], p[2]];
            // Folded under: the fore shanks back beside the brisket, a hind one out along the flank.
            if (fore) { add('chest', m([0.20, 0.92, 0.46]), m([0.25, 0.70, 0.56]), 0.13, 0.075); add('chest', m([0.25, 0.68, 0.58]), m([0.23, 0.665, 0.28]), 0.060, 0.040); } else { add('pelvis', m([0.22, 1.02, -0.66]), m([0.40, 0.80, -0.36]), 0.19, 0.11); add('pelvis', m([0.40, 0.78, -0.36]), m([0.42, 0.675, -0.72]), 0.085, 0.048); add('pelvis', m([0.42, 0.665, -0.72]), m([0.42, 0.655, -0.38]), 0.042, 0.038); }
        }
        return parts;
    }
    // Her legs, her thighs thin as a dairy cow's; her knees and hocks, cannons, fetlocks, dewclaws and two claws.
    // (Her bone heavier than a horse's for her height: her knees, hocks and cannons stout.)
    hoofedLegs(body, F, { k: 1.2, haunch: 0.52, pin: [0.10, 1.18, -0.93] });
    for (const leg of F.legs) hoofedFoot(body, leg, 1.15);
    return parts;
}

/** Of a place on her: how far it is black whatever the patches are (1) or white (0; 0.5: as they are), how pink, and how hairy. */
export function cowCoat(at, [, ny, nz], lies) {
    const [x, y, z] = drawn(at);
    let black = 0.5, pink = 0;
    // Her head black but for a blaze down her face: broad on her forehead, narrowing below her eyes,
    // flaring again above her muzzle, its edges wavering and soft. (A bar 7 cm wide, stepped at its
    // edges, blind readers saw painted straight on.)
    if (z > 1.22) {
        const w = 0.028 + 0.05 * smooth(1.44, 1.29, z) + 0.024 * smooth(1.5, 1.62, z) + 0.009 * Math.sin(z * 57 + 1.3) * Math.sin(z * 23);
        black = ny > 0.1 && z < 1.635 ? mix(0.05, 1, smooth(w - 0.01, w + 0.01, Math.abs(x))) : 1;
    }
    // Her legs white below her knees and hocks; her bag pink.
    if (!lies) { black = mix(black, 0, smooth(0.50, 0.40, y)); if (Math.hypot(x / 1.05, y - 0.62, (z + 0.54) * 0.8) < 0.2 && y < 0.72) { pink = 1; black = 0; } }
    if (z < -1.0 && y < 0.74) black = 0.05;
    // Her hooves bare, and the wet pad of her muzzle's front. (Its nostrils,
    // finer than her flesh's grain, her hook paints: cow.bk's nostril.)
    const hoof = !lies && y < 0.055, nose = z > 1.67 && nz > 0.6 && y < 1.34;
    // (Its pad pinkish grey, as a Holstein's: only its front, not the whole of her muzzle.)
    return [hoof || nose ? 0.95 : black, nose ? 0.3 : pink, 0, hoof || nose ? 0 : 1];
}

/** Her ears and eyes, and standing, her tail's switch (skinned()'s `more`). */
export function cowMore({ ear, ball, locks }, lies = false) {
    // Her switch: white hair from all round the end of her tail, hanging to a ragged point below it.
    const ring = (q) => 2 * Math.PI * q;
    if (!lies) locks({
        count: 110, half: 0.012, seed: 11, color: () => [0, 0, 0],
        // (From its last joint's bone alone, rooted on it: from both, each lock above 0.64 went with the
        // joint before and below it with the last, torn apart as the tail swung, and blind readers saw
        // the switch float below a gap.)
        // (Where her tail is drawn, close(): where it was built, the switch hung 7 cm behind her tail.)
        root: (t, q) => close([0.011 * Math.cos(ring(q)), 0.62 - 0.15 * t, -1.055 + 0.011 * Math.sin(ring(q))]),
        across: (t, q) => [-Math.sin(ring(q)), 0, Math.cos(ring(q))],
        way: (t, r, q) => [0.12 * Math.cos(ring(q)), -1, 0.12 * Math.sin(ring(q))],
        long: (t, r) => 0.14 + 0.1 * r - 0.06 * t,
        bone: () => COW.of.tail2,
    });
    for (const side of [-1, 1]) {
        // (Out to her side and a little down, the hollow of it forward, as she stands:
        // turned back by the 0.46 rad her standing pose bends her head down from how it is built.)
        ear({ side, way: [side * 0.95, -0.2, -0.13], wide: [side * 0.08, 0.99, -0.07], long: 0.21, half: 0.085, cup: 0.018, inner: (u) => [0.85 + 0.15 * Math.abs(u), 0.15 * (1 - Math.abs(u)), 0], outer: [1, 0, 0] });
        ball(close([side * EYE[0], EYE[1], EYE[2]]), [0.013, 0.018, 0.021], [0.97, 0, 0]);
    }
}

/** What bodyOf() / skinned() are given for her, besides her frame and parts. */
export const cowOpts = (lies) => ({
    cell: 0.015, melt: 0.017, share: 0.04,
    hair: { length: 0.012, shells: 16, density: 560, maxDist: 11 },
    coat: (at, n) => cowCoat(at, n, lies),
    more: (h) => cowMore(h, lies),
});
