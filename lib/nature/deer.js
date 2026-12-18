// deer.js — a red deer's body: its frame (beast.js frameOf), the parts of its
// flesh (bro.creature.flesh), its coat's colours, its ears and eyes, and a
// stag's antlers. A stag is deeper in the chest and his neck thick with mane.
import { frameOf, loft } from "/lib/nature/beast.js";
import { facedHead, fleshOf, hoofedFoot, hoofedLegs } from "/lib/nature/anatomy.js";

const mix = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

// (Behind its withers it is drawn here 1 / SHORT times as long as it is, as its photos
// measure it: its frame and flesh are drawn, then drawn in; short(p) is p as it is,
// drawn(p) back. Its head, neck, shoulders and fore legs are as drawn.)
const SHORT = 0.9, Z0 = 0.25;
const short = ([x, y, z]) => [x, y, z < Z0 ? Z0 + (z - Z0) * SHORT : z], drawn = ([x, y, z]) => [x, y, z < Z0 ? Z0 + (z - Z0) / SHORT : z];
const deerDrawn = (neck, as = (p) => p) => ({
    spine: [
        ['pelvis', [0, 1, -0.5], -1], ['loin', [0, 1, -0.12], 0], ['chest', [0, 0.95, 0.28], 1],
        ['neck0', [0, 1, 0.41], 2], ['neck1', [0, 1.19, 0.57], 3], ['neck2', [0, 1.36, 0.69], 4], ['head', [0, 1.515, 0.79], 5],
        ['ear+', [0.042, 1.565, 0.775], 6], ['ear-', [-0.042, 1.565, 0.775], 6], ['tail', [0, 1.05, -0.75], 0],
    ].map(([name, at, of]) => [name, as(at), of]),
    fore: [[0.1, 0.9, 0.34], [0.112, 0.665, 0.265], [0.1, 0.385, 0.315], [0.1, 0.1, 0.3], [0.1, 0.012, 0.345]].map(as),
    hind: [[0.1, 0.93, -0.55], [0.125, 0.69, -0.42], [0.105, 0.465, -0.7], [0.105, 0.1, -0.655], [0.105, 0.012, -0.61]].map(as),
    neck,
    // (Galloping, its back gathers and stretches more than a cow's: at a cow's, ±6 degrees at
    // 6 m/s, blind readers saw a plank on legs.)
    // (Its neck stretched forward and down into its stride, reach 2.2: at a horse's, its upright neck
    // stood tall and still over its galloping legs, a llama's to blind readers. A stag's, carried
    // low and forward already, the less: at 2.2 his head dived under his chest as he gathered.)
    run: { back: 8, pump: 0.3, reach: neck.reach ?? 2.2 },
});
const deerFrame = (neck) => frameOf(deerDrawn(neck, short));

/** Its neck grazing: turned down at its root, the rest of it straight on from there (as it is drawn),
 * reaching forward and down to the grass before its fore feet, its face turned down at its end. */
const GRAZE = [1.75, 0.15, 0.05, -1.15];

/** A hind's frame. (Standing, her neck is shorter than it is built and rises at about 63°, and her
 * head bowed 0.05 from it, its face as her photo's: bowed 0.25, blind readers saw a donkey's head;
 * her coat is painted on her built pose.) */
const HIND_NECK = { up: [-0.06, 0.06, 0, 0.05], down: GRAZE, short: 0.3, drop: [-0.09, 0.04] };
export const DEER = deerFrame(HIND_NECK);

/** A stag's frame: he carries his thick neck lower and further forward than a hind, his head
 * out before him under the weight of his antlers, his muzzle a little below level. */
export const STAG = deerFrame({ up: [0.1, 0.12, 0, -0.05], down: GRAZE, short: 0.3, reach: 1, drop: [-0.09, 0.04] });

/** Its frame as its flesh is drawn on, before it is drawn in. */
const AS_DRAWN = frameOf(deerDrawn(HIND_NECK));

/** Where its eyes are (their middles; mirrored in x). */
const EYE = [0.084, 1.497, 0.851];

/** How much further down (radians) its standing pose bends its head than its ears and antlers were drawn for. */
const HEAD_DOWN = 0.17;

/** The parts of its flesh. */
export function deerParts(stag) {
    const F = AS_DRAWN, g = stag ? 1.1 : 1, n = stag ? 1.15 : 1, body = fleshOf(F), { parts, of, add, cut, both } = body;

    // Its barrel: deep in the chest, its belly tucked up toward its flank, its rump round.
    // (A stag's broader all along it than a hind's, b, and deeper, more so at his chest, g.)
    const z = (z) => (z < -0.3 ? 'pelvis' : z < 0.08 ? 'loin' : 'chest');
    // (Its back near level from its withers to its croup, as its photos measure: its loin and
    // rump raised by r.)
    const deep = stag ? 0.045 : 0.03, b = stag ? 1.12 : 1, r = 0.02;
    parts.push(...loft([
        { z: -0.70, top: 1.02 + 0.5 * r, bottom: 0.89, hw: 0.08 * b },
        { z: -0.58, top: 1.065 + r, bottom: 0.80, hw: 0.135 * b },
        { z: -0.38, top: 1.075 + r, bottom: 0.755 - 0.6 * deep, hw: 0.155 * b, widest: 0.5 },
        { z: -0.12, top: 1.075 + r, bottom: 0.69 - 0.8 * deep, hw: 0.175 * b, widest: 0.42 },
        { z: 0.10, top: 1.09, bottom: 0.645 - deep, hw: 0.185 * b * g, widest: 0.38 },
        { z: 0.28, top: 1.11, bottom: 0.655 - deep, hw: 0.165 * b * g, widest: 0.42 },
        { z: 0.42, top: 1.10, bottom: 0.71 - 0.5 * deep, hw: 0.125 * b * g, widest: 0.5 },
    ].map((s) => ({ ...s, bone: of(z(s.z)) })), { melt: 0.022 }));
    // Its withers, the hips at the corners of its rump, its shoulder blades, and
    // the hollow of its flank before its hip.
    add('chest', [0, 1.085, 0.10], [0, 1.115, 0.32], 0.035, 0.04, { flat: 1.1, melt: 0.018 });
    both((s, m) => {
        add('pelvis', m([0.11, 1.04, -0.40]), m([0.09, 1.055, -0.47]), 0.015, 0.014, { melt: 0.02 });
        add('chest', m([0.08, 1.06, 0.24]), m([0.12, 0.87, 0.37]), 0.06, 0.04, { flat: 0.35, melt: 0.018 });
        cut(m([0.245 * b, 0.89, -0.27]), m([0.245 * b, 0.86, -0.33]), 0.09, 0.035);
    });
    // Its brisket.
    // (A hind's small, her chest running up into her throat: as large as a stag's, it stood out
    // before her neck past her photo's line.)
    add('chest', [0, 0.70, 0.32], [0, 0.74, stag ? 0.42 : 0.39], stag ? 0.065 : 0.05, stag ? 0.06 : 0.045, { flat: 0.8, melt: 0.02 });

    // Its neck, long and slender (a stag's thick with his mane, hanging under it).
    parts.push(...loft([
        // (A hind's slender down to her chest, her throat running straight into her brisket, as
        // her photo measures it: fuller there, her neck read fat.)
        { at: [0, 0.93, 0.36], r: stag ? 0.24 * g : 0.185, hw: stag ? 0.15 * g : 0.125, bone: of('neck0') },
        // (A hind's slender: 0.12 deep at its middle. A stag's thick to his poll, its top near
        // straight from his withers: as slim as hers less a quarter, blind readers saw a thin,
        // smooth neck, and his photo's stood out above his.)
        { at: [0, 1.10, 0.51], r: stag ? 0.2 : 0.12, hw: stag ? 0.12 : 0.082, bone: of('neck0') },
        { at: [0, 1.29, 0.645], r: stag ? 0.15 : 0.094, hw: stag ? 0.095 : 0.068, bone: of('neck1') },
        // (Its throat slim where it meets its head, so its jaw stands out over it.)
        { at: [0, 1.435, 0.745], r: (stag ? 0.11 : 0.072), hw: stag ? 0.07 : 0.056, bone: of('neck2') },
        { at: [0, 1.50, 0.795], r: stag ? 0.07 : 0.06, hw: stag ? 0.058 : 0.052, bone: of('head') },
    ], { melt: 0.016, ...(stag ? { down: 1.15, up: 1.0 } : {}) }));

    // Its head: a narrow brow, its eyes out at its sides; a long face tapering
    // to a fine muzzle, its cheeks and jaw under.
    // (Its sections as a red deer's head measures: deepest about its eyes, which
    // stand out at its sides, tapering to a fine muzzle.)
    facedHead(body, {
        brow: [1.537, 0.80], nose: [1.43, 1.058], eye: EYE, eyeR: 0.02,
        // (Broad across its brow, between its eyes, narrowing quickly below them to a fine muzzle: a wedge from in front.)
        // (Its muzzle fine, half as deep as its head at its eyes, as a hind's photo measures it.)
        // (Its muzzle blunt at its end, as broad as it is deep at its nose: drawn to a point, it was a cone.)
        sections: [[-0.1, 0.095, 0.06], [0.15, 0.118, 0.07], [0.4, 0.095, 0.045], [0.65, 0.074, 0.033], [0.85, 0.064, 0.032], [0.97, 0.06, 0.032]],
        // (Its jaw's round angle under its ear, deep: as small as it was, its jaw ran straight into its throat.)
        jowl: { t: 0.12, s: 0.38, r: 0.05, hw: 0.042 },
    });

    // Its short tail, flat, standing off the pale of its rump, its back darker. (Lying on it, as
    // pale, blind readers saw no tail.)
    add('tail', [0, 1.045, -0.72], [0, 0.9, -0.815], 0.03, 0.022, { flat: 1.3, melt: 0.008 });

    // Its legs, its haunch strong; its knees and hocks, fine cannons, fetlocks, pasterns and two pointed claws.
    // (A stag's heavier in the bone than a hind's.)
    hoofedLegs(body, F, { k: stag ? 0.86 : 0.8, haunch: 0.72, pin: [0.06, 1.0, -0.66], stifle: false, rise: -0.02 });
    for (const leg of F.legs) hoofedFoot(body, leg, stag ? 0.76 : 0.7, 1);
    // (Drawn in to its length.)
    for (const p of parts) Object.assign(p, { a: short(p.a), b: short(p.b) });
    return parts;
}

// Its coat, red over the back, pale beneath and round the tail, grey down the legs.
export const RED = [0.043, 0.0255, 0.0165], FLANK = [0.056, 0.0345, 0.0225], BELLY = [0.088, 0.072, 0.056], RUMP = [0.2, 0.16, 0.11], SHANK = [0.068, 0.05, 0.037];
const MANE = [0.036, 0.023, 0.016], NOSE = [0.009, 0.008, 0.0075], FACE = [0.05, 0.037, 0.028], HOOF = [0.014, 0.012, 0.011], HORN = [0.034, 0.024, 0.016], TIP = [0.3, 0.26, 0.2];
const over = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

/** The colour of a place on it, and how hairy it is. */
export function deerCoat(at, [, ny, nz], stag) {
    const [x, y, z] = drawn(at);
    let c = over(RED, FLANK, smooth(0.5, -0.3, ny));
    // (A stag's mane: the hair of his neck, below his head, more than twice his coat's, shaggiest
    // under his throat: his coat as short there as anywhere, blind readers saw no mane.)
    // (Ending at his throat, behind his jaw: on to his chin, blind readers saw a ragged beard.)
    const mane = stag && z > 0.35 ? smooth(0.36, 0.48, z) * smooth(0.84, 0.74, z) * smooth(1.52, 1.4, y) * smooth(0.95, 1.05, y) * (0.6 + 0.4 * smooth(0.4, -0.5, ny)) : 0;
    c = over(c, BELLY, smooth(0.86, 0.72, y) * smooth(-0.1, -0.75, ny) * smooth(0.5, 0.35, z));
    c = over(c, SHANK, smooth(0.72, 0.5, y));
    c = over(c, over(c, [0.05, 0.027, 0.017], 0.6), smooth(0.35, 0.9, ny) * smooth(0.06, 0.0, Math.abs(x)) * smooth(0.6, 0.3, z));
    if (z < -0.5) c = over(c, RUMP, smooth(-0.35, -0.75, nz) * smooth(0.74, 0.84, y) * smooth(0.14, 0.1, Math.abs(x)));
    // (Its tail's back the red of its coat, its edges pale.)
    if (z < -0.74 && y > 0.88 && y < 1.06) c = over(c, over(RED, FLANK, 0.3), smooth(0.026, 0.012, Math.abs(x)) * smooth(-0.3, -0.7, nz));
    if (z > 0.35 && y > 0.85) {
        if (stag) c = over(c, MANE, smooth(0.4, 0.52, z) * smooth(1.5, 1.38, y) * (0.5 + 0.5 * smooth(0.5, -0.4, ny)));
        // Its face greyer than its coat, its chin pale. (Its finer marks, about
        // its eye and nose, its hook paints: deer.bk's face.)
        const face = smooth(0.8, 0.95, z) * smooth(1.3, 1.36, y);
        c = over(c, FACE, face);
        c = over(c, BELLY, smooth(0.0, -0.7, ny) * smooth(0.8, 0.88, z) * smooth(1.3, 1.36, y) * 0.8);
    }
    // (Its hair short about its eye, which stands clear of it.)
    const eye = smooth(0.022, 0.045, Math.hypot(Math.abs(x) - EYE[0], y - EYE[1], z - EYE[2]));
    // (A stag's coat is drawn 4.5 cm long, its hair a little under half of that but in his mane;
    // past 0.4, clear of an ear's.)
    const hair = (0.15 + 0.85 * eye) * (stag ? 0.44 + 0.56 * mane : 1);
    // (Bare only on its nose: its lips and chin bare too, pale and smooth under it, blind readers
    // saw a rubber cap.)
    return [...(y < 0.045 ? HOOF : c), y < 0.045 || (z > 1.06 && y > 1.405) ? 0 : hair];
}

/** What bodyOf() / skinned() are given for it, besides its frame and parts. */
export const deerOpts = (stag) => ({
    // (A summer coat, short and close; his mane longer.)
    hair: { length: stag ? 0.045 : 0.015, shells: 20, density: 640, maxDist: 11 },
    coat: (at, normal) => deerCoat(at, normal, stag),
    more: ({ vertex, sheet, ear, ball }) => {
        for (const side of [-1, 1]) {
            // (Long, up and out, pointed, their hollows forward, as it stands: turned back
            // by the HEAD_DOWN its standing pose bends its head down further than it is built.)
            // (Out some 65° from upright as they are built, broad, not laid back: built out at 45°, her
            // head bent down standing turned them up, a narrow V of horns to blind readers, and a
            // stag's were lost among his antlers' bases.)
            // (A hind's large, a quarter of her head's length again: as her photo has them.)
            // (Its ears' hollows turned forward and out, as an alert hind's: turned back and in, from
            // in front and behind they stood edge on, thin dark spikes. Grey-brown without, paler than
            // its coat, and whitish hair within.)
            // (Raised some 48 degrees above level and deeply cupped, as her photo has them: at 25 and
            // flat, they splayed out sideways, paper cones to blind readers.)
            ear({ side, way: [side * 0.65, 0.72, -0.25], wide: [side * 0.57, -0.68, -0.47], long: stag ? 0.19 : 0.22, half: stag ? 0.058 : 0.07, cup: 0.045, point: 0.85, inner: (u) => over(over(FLANK, [0.03, 0.026, 0.024], 0.6), BELLY, 0.8 * smooth(0.6, 0.95, Math.abs(u))), outer: over(FLANK, BELLY, 0.45) });
            // (Its ears' hollows grey-brown, darker within, their pale hair along their rims: cream
            // all over, blind readers saw a kangaroo's.)
            // (Large, dark and full, standing out of its face.)
            ball([side * EYE[0], EYE[1], EYE[2]], [0.014, 0.016, 0.02], [0.004, 0.003, 0.003]);
            if (stag) antler(side, vertex, sheet);
        }
    },
});

/** An antler: a beam swept back, out and up, its tines to the front, and a crown. */
function antler(side, vertex, sheet) {
    // (Drawn as they stand, his head held as it was built; turned back about his
    // poll by what his standing pose bends his head down further: a hind's HEAD_DOWN, less
    // what his own carriage raises it above hers.)
    const sum = (F) => F.neck.up.reduce((a, b) => a + b, 0), down = HEAD_DOWN + sum(STAG) - sum(DEER);
    const c = Math.cos(-down), s = Math.sin(-down), P = DEER.at[DEER.of.head];
    const turn = (v, about = [0, 0, 0]) => { const y = v[1] - about[1], z = v[2] - about[2]; return [v[0], about[1] + y * c - z * s, about[2] + y * s + z * c]; };
    const at0 = vertex;
    vertex = (at, n, ...rest) => at0(turn(at, P), turn(n), ...rest);
    const horn = (line0, r0, r1, { sides = 8, lump = () => 1, back = 2, pale = r1 < 0.012 ? 1 : 0.3 } = {}) => {
        // (Begun `back` times its root's thickness back along it, within his head or the beam it
        // grows from: begun at his skin, its open end showed, a pale spike on his forehead to readers.)
        const d0 = line0[1].map((v, i) => v - line0[0][i]), l0 = Math.hypot(...d0);
        const line = back ? [line0[0].map((v, i) => v - d0[i] / l0 * back * r0 * T), ...line0] : line0;
        const rows = line.map((at, k) => {
            const a = line[Math.max(0, k - 1)], b = line[Math.min(line.length - 1, k + 1)], d = b.map((v, i) => v - a[i]), l = Math.hypot(...d), w = d.map((v) => v / l);
            let e = Math.abs(w[0]) < 0.8 ? [0, -w[2], w[1]] : [w[2], 0, -w[0]];
            const m = Math.hypot(...e); e = e.map((v) => v / m);
            const f = [w[1] * e[2] - w[2] * e[1], w[2] * e[0] - w[0] * e[2], w[0] * e[1] - w[1] * e[0]], t = k / (line.length - 1), r = mix(r0, r1, t) * T;
            return Array.from({ length: sides }, (_, i) => {
                const q = i / (sides - 1) * 2 * Math.PI, o = e.map((v, j) => v * Math.cos(q) + f[j] * Math.sin(q)), rr = r * lump(t, q);
                // (Dark at his beam, ivory toward every tine's end: pale all over, and smooth, blind
                // readers saw plastic. Their grooves and rough, deer.bk's antler.)
                return vertex(at.map((v, j) => v + o[j] * rr), o, over(HORN, TIP, smooth(0.55, 1, t) * pale), 0, DEER.of.head);
            });
        });
        sheet(rows, false);
    };
    // (As a stag's photos measure: his beams spread a little wider than they rise above his
    // poll, and stout, sweeping back as they rise, his crown over his neck behind his poll;
    // drawn about where they leave his head. Spread half again as wide, from in front they
    // stood out a third wider than his photo's.)
    const B = [0.03, 1.56, 0.83], spread = (p) => [B[0] + (p[0] - B[0]) * 1.15, B[1] + (p[1] - B[1]) * 0.6, p[2] - 0.45 * (p[1] - B[1])];
    // (Heavy: his beam as thick as a wrist where it leaves his head, his tines stout.)
    const T = 1.4;
    const curve = (raw) => { const pts = raw.map(spread); return Array.from({ length: 13 }, (_, k) => {
        const t = k / 12 * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(t)), f = t - i, q = (j, c) => pts[Math.max(0, Math.min(pts.length - 1, j))][c];
        return [0, 1, 2].map((c) => 0.5 * (2 * q(i, c) + (q(i + 1, c) - q(i - 1, c)) * f + (2 * q(i - 1, c) - 5 * q(i, c) + 4 * q(i + 1, c) - q(i + 2, c)) * f * f + (3 * q(i, c) - q(i - 1, c) - 3 * q(i + 1, c) + q(i + 2, c)) * f ** 3) * (c ? 1 : side));
    }); };
    const beam = curve([[0.03, 1.56, 0.83], [0.07, 1.68, 0.77], [0.2, 1.87, 0.66], [0.31, 2.08, 0.63], [0.32, 2.27, 0.71]]);
    horn(beam, 0.022, 0.013);
    // (His burr: a knobbled ring about his beam just above where it leaves his head, a fifth again
    // as thick, as dark. Without it, blind readers saw his antlers stuck on.)
    const knob = (t, q) => 1 + 0.12 * Math.sin(t * Math.PI) * (Math.sin(7 * q + 1) * 0.6 + Math.sin(13 * q) * 0.4);
    horn([0.5, 0.75, 1].map((f) => beam[0].map((v, c) => v + (beam[1][c] - v) * f)), 0.027, 0.026, { sides: 24, lump: knob, back: 0, pale: 0 });
    // (His brow, bez and trez tines long and reaching forward, as his photo's: drawn two thirds
    // as long, from the side they stood short of them.)
    horn(curve([[0.04, 1.6, 0.82], [0.08, 1.66, 0.98], [0.12, 1.86, 1.1]]), 0.015, 0.004);
    horn(curve([[0.09, 1.71, 0.75], [0.13, 1.8, 0.9], [0.19, 1.98, 1.03]]), 0.014, 0.004);
    horn(curve([[0.24, 1.94, 0.64], [0.29, 2.05, 0.8], [0.35, 2.22, 0.93]]), 0.014, 0.004);
    // (His crown: tines up and out in a cup at the beam's end.)
    horn(curve([[0.32, 2.24, 0.69], [0.27, 2.38, 0.74], [0.21, 2.5, 0.77]]), 0.012, 0.004);
    horn(curve([[0.32, 2.25, 0.7], [0.37, 2.37, 0.75], [0.41, 2.51, 0.75]]), 0.012, 0.004);
    horn(curve([[0.32, 2.24, 0.7], [0.32, 2.34, 0.83], [0.31, 2.45, 0.91]]), 0.012, 0.004);
    horn(curve([[0.32, 2.22, 0.69], [0.34, 2.32, 0.6], [0.36, 2.44, 0.55]]), 0.011, 0.004);
}
