// person.js — someone whole, in the round: a body bent by a posture, dressed, holding things, and painted.
//
//   const who = person({ age: 60, say: 'leaning on the counter, tired', wear: ['shirt', 'trousers', 'apron'], head: { hair: 'short' }, called: 'ben' });
//   const ben = placeIn(cam, who, { at: [0.4, 3.2], face: -0.4 });                                  // space.js
//   const s = solid(ben.parts, { cells: 300 });
//   paintPerson(p, s, ben, { light: LIGHT, looks: { skin: '#b98562', hair: '#77706a', shirt: '#dcd6c4', trousers: '#3c4350', apron: '#6d7f63', shoe: '#2a2320' } });
//
// It is built in heads, crown to chin (seven to a grown person, five or six to a child), and given in metres, on the ground, facing
// us; its `to` takes places in heads. Every part's name is a word (skin, hair, or a garment's) and then who it is: 'coat ben', 'skin ben right hand'.
import { ball, block, carried, limb, paintParts, pose as moved, posed, reach } from '/lib/paint/solid.js';
import { head as headOf, headAt, paintFace, paintHair } from '/lib/paint/head.js';
import { bendFolds, folds, hand, handAt, paintHand } from '/lib/paint/people.js';
import { holding } from '/lib/paint/furniture.js';
import { STILL, postureOf } from '/lib/paint/posture.js';
import { between, skinOf, tonesOf } from '/lib/paint/palette.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const SIDES = [[-1, 'right'], [1, 'left']];                  // (their right hand is to our left)

/**
 * A foot or what is on it: ankle at [0, 0, 0], the ground 0.3 heads below, toes toward us. `side` 1 a right foot. `kind` 'bare', 'shoe',
 * 'boot' or 'slipper'.
 */
export function foot({ side = 1, kind = 'shoe', name = kind === 'bare' ? 'skin foot' : 'shoe' } = {}) {
    const on = (blend) => ({ name, blend }), flat = block([0, 1.3, 0.3], [0.62, 2, 1.7], { name, cut: true });     // (No wider than itself: the other foot is by it.)
    if (kind === 'bare') return { parts: [
        ball([0, 0.17, -0.13], [0.125, 0.13, 0.16], on(0.08)), limb([[0, -0.12, -0.02, 0.115], [side * 0.02, 0.06, 0.16, 0.115], [side * 0.03, 0.18, 0.46, 0.09]], on(0.06)), limb([[side * 0.1, 0.225, 0.52, 0.075], [-side * 0.1, 0.235, 0.44, 0.06]], on(0.06)),
        ...[[0.115, 0.76, 0.055], [0.03, 0.77, 0.038], [-0.035, 0.73, 0.035], [-0.09, 0.67, 0.033], [-0.14, 0.6, 0.031]].map(([x, z, r]) => limb([[side * x * 0.95, 0.225, z - 0.24, r], [side * x, 0.225, z - 0.09, r * 0.95], [side * x, 0.255, z, r]], on(0.012))), flat], to: (q) => q.slice(0, 3), size: 1 };
    if (!['shoe', 'boot', 'slipper'].includes(kind)) throw new TypeError(`no foot '${kind}'; there are bare, shoe, boot, slipper`);
    return { parts: [
        limb([[0, 0.12, -0.13, 0.155], [0, 0.13, 0.15, 0.15], [side * 0.02, 0.19, 0.5, 0.145], [side * 0.03, 0.21, 0.74, 0.105]], on(0.06)), ...(kind === 'slipper' ? [] : [limb([[0, -0.03, -0.03, 0.13], [0, 0.06, 0.12, 0.13]], on(0.06))]),
        ...(kind === 'boot' ? [limb([[0, -0.75, -0.02, 0.2], [0, 0.02, -0.02, 0.165]], on(0.05))] : []), flat, block([side * 0.01, 0.27, 0.27], [0.27, 0.06, 1.06], on(0.03)), ...(kind === 'slipper' ? [] : [block([0, 0.26, -0.16], [0.25, 0.09, 0.22], on(0.02))])], to: (q) => q.slice(0, 3), size: 1 };
}

/** Where a hand goes, by a word: from the body's joints `j` to { wrist, along (the way the fingers go), back (the way its back faces), bend (the elbow's), hand }. `e` is -1 for the right. */
export const ARMS = {
    side: (j, e) => ({ wrist: add(j.shoulder, [e * 0.24, 2.32 * j.K, 0.12 - e * j.q.stride * j.q.swing * 0.22]), along: [0, 1, 0.12], back: [e, 0, -0.25], bend: [e * 0.4, 0, -1] }),
    hip: (j, e) => ({ wrist: add(j.pelvis, [e * 0.78 * j.t, -0.5 * j.K, 0.08]), along: [-e * 0.75, 0.35, 0.4], back: [e * 0.4, -0.5, 0.6], bend: [e, 0, -0.6] }),
    pocket: (j, e) => ({ wrist: add(j.pelvis, [e * 0.7 * j.t, -0.22 * j.K, 0.2]), hand: null, bend: [e, 0, -0.8] }),
    behind: (j, e) => ({ wrist: add(j.pelvis, [e * 0.12, -0.35, -0.62 * j.t]), along: [-e, 0.3, 0], back: [0, 0, 1], bend: [e, 0, -0.6] }),
    crossed: (j, e) => ({ wrist: j.chest([-e * 0.28, 1.08 * j.K, 0.68 * j.t + (e > 0 ? 0.13 : 0)]), along: [-e, -0.12, -0.1], back: [0, -0.15, 1], bend: [e, 0.7, 0] }),
    clasped: (j, e) => ({ wrist: add(j.pelvis, [e * 0.3, 0.1, 0.72 * j.t]), along: [-e * 0.75, 0.6, 0.1], back: [0, 0, 1], bend: [e, 0, -0.4] }),
    lap: (j, e) => ({ wrist: add(lerp(j.hip, j.knee, 0.55), [-e * 0.05, -0.42 * j.t, 0]), along: [-e * 0.35, 0.05, 1], back: [0, -1, 0.1], bend: [e, 0.3, -0.5] }),
    work: (j, e) => ({ wrist: add(j.pelvis, [e * 0.42, -0.62, 1.05 * j.K]), along: [-e * 0.6, 0.25, 0.75], back: [e * 0.3, -0.85, 0.3], bend: [e, 0.6, -0.3], hand: e < 0 ? 'pinch' : 'hold' }),
    knee: (j, e) => ({ wrist: add(j.knee, [0, -0.36 * j.t, -0.2]), along: [0, 0.4, 0.9], back: [0, -0.9, 0.4], bend: [e, 0.2, 0] }),
    down: (j, e) => ({ wrist: add(j.shoulder, [-e * 0.15, 2.3 * j.K, 0.35]), along: [0, 1, 0.2], back: [e * 0.6, 0, 0.8], bend: [e, 0, -0.4], hand: 'hold' }),
    front: (j, e) => ({ wrist: j.chest([e * 0.45, 1.35 * j.K, 1.25 * j.K]), along: [-e * 0.45, -0.12, 0.9], back: [e, -0.2, 0.4], bend: [e * 0.5, 1, -0.4] }),
    out: (j, e) => ({ wrist: j.chest([e * 0.6, 0.75 * j.K, 2.05 * j.K]), along: [0, -0.05, 1], back: [e, -0.4, 0.1], bend: [e * 0.4, 1, 0], hand: 'open' }),
    point: (j, e) => ({ wrist: j.chest([e * 1.7 * j.K, 0.2, 1.45 * j.K]), along: [e * 0.7, -0.08, 0.7], back: [0, -1, 0], bend: [e * 0.3, 1, 0], hand: 'point' }),
    wave: (j, e) => ({ wrist: add(j.shoulder, [e * 0.85 * j.K, -0.95 * j.K, 0.35]), along: [e * 0.2, -1, 0.05], back: [0, 0, -1], bend: [e, 1, 0], hand: 'open' }),
    up: (j, e) => ({ wrist: add(j.shoulder, [e * 0.15, -2.42 * j.K, 0.3]), along: [0, -1, 0.15], back: [0, -0.1, -1], bend: [e, 0, 0], hand: 'open' }),
    chin: (j, e) => ({ wrist: add(j.head, [e * 0.2, 1.05, 0.48]), along: [-e * 0.15, -1, -0.1], back: [0, -0.2, 1], bend: [e * 0.4, 1, 0.3], hand: 'fist' }),
    heart: (j, e) => ({ wrist: j.chest([e * 0.35, 0.95 * j.K, 0.62 * j.t]), along: [-e * 0.9, -0.4, 0], back: [0, 0, 1], bend: [e, 1, 0], hand: 'open' }),
    mouth: (j, e) => ({ wrist: add(j.head, [e * 0.62, 0.62, 0.72]), along: [-e * 0.9, -0.25, 0.1], back: [e * 0.15, 0.2, 1], bend: [e, 1, 0.2] }),
    read: (j, e) => ({ wrist: j.chest([e * 0.62, 1.1 * j.K, 1.0 * j.K]), along: [-e * 0.3, -0.45, 0.8], back: [e * 0.4, 0.85, 0.4], bend: [e * 0.7, 1, -0.2] }),
    readtoo: (j, e) => ({ wrist: j.chest([e * 0.5, 1.15 * j.K, 1.02 * j.K]), along: [-e * 0.5, -0.4, 0.75], back: [e * 0.4, 0.85, 0.4], bend: [e * 0.7, 1, -0.2], hand: 'hold' }),
    table: (j, e) => ({ wrist: [j.shoulder[0] - e * 0.2, -j.surface - 0.13, j.shoulder[2] + 1.3 * j.K], along: [-e * 0.45, 0.06, 0.9], back: [0, -1, 0.05], bend: [e, 0.8, -0.2] }),
    write: (j, e) => ({ wrist: [j.shoulder[0] - e * 0.25, -j.surface - 0.17, j.shoulder[2] + 1.35 * j.K], along: [-e * 0.5, 0.2, 0.85], back: [e * 0.35, -0.9, 0.1], bend: [e, 0.8, -0.2] }),
    forearm: (j, e) => ({ wrist: [j.shoulder[0] - e * 0.75, -j.surface - 0.15, j.shoulder[2] + 0.62 * j.K + (e > 0 ? 0.2 : 0)], along: [-e, 0.05, 0.2], back: [0, -1, 0.35], bend: [e, 1, 0.1] }),
    cane: (j, e) => ({ wrist: [j.pelvis[0] + e * 1.05, j.pelvis[1] - 0.15, j.pelvis[2] + 0.7], along: [0, 0.35, 1], back: [e, -0.2, 0], bend: [e, 0.3, -0.6] }),
    broom: (j, e) => ({ wrist: j.chest([e * 0.75, 1.75 * j.K, 0.9 * j.K]), along: [-e * 0.75, 0.2, 0.6], back: [e * 0.7, 0, 0.7], bend: [e, 0.4, -0.3] }),
    broomtoo: (j, e) => ({ wrist: j.chest([-e * 0.35, 0.95 * j.K, 0.95 * j.K]), along: [-e * 0.9, 0.1, 0.4], back: [0.2 * e, 0, 1], bend: [e, 1, 0], hand: 'fist' }),
    umbrella: (j, e) => ({ wrist: j.chest([e * 0.4, 0.85 * j.K, 0.85 * j.K]), along: [-e * 0.6, 0, 0.8], back: [e, 0, 0.4], bend: [e * 0.5, 1, -0.2] }),
};

// ── clothes ──
/** A limb of cloth or skin down three joints, `share` of the way (0 to 1), of radii `r` made `ease` thicker. */
const down = (places, r, ease, share, name, blend = 0.06) => {
    const u = clamp(share) * 2, one = (k, t) => [...lerp(places[k], places[k + 1], t), r[k] + (r[k + 1] - r[k]) * t + ease], pts = [[...places[0], r[0] + ease]];
    if (u <= 1) pts.push(one(0, u)); else pts.push([...places[1], r[1] + ease], one(1, u - 1));
    return limb(pts, { name, blend });
};
const armR = (j) => [0.18, 0.145, 0.1].map((v) => v * j.t), legR = (j) => [0.29, 0.19, 0.125].map((v) => v * j.t);
const torso = (j, name, ease, { hips = true } = {}) => [
    // (From the neck the shoulders slope down to the arms: level ones are a coat hanger's.)
    limb([[...j.right.shoulder, 0.195 * j.t + ease], [...j.chest([-0.32 * j.t, 0.03, -0.03]), 0.185 * j.t + ease], [...j.chest([0, -0.1, -0.04]), 0.15 * j.t + ease], [...j.chest([0.32 * j.t, 0.03, -0.03]), 0.185 * j.t + ease], [...j.left.shoulder, 0.195 * j.t + ease]], { name, blend: 0.16 * j.t }),
    ball(lerp(j.waist, j.neck, 0.48), [0.58 * j.t + ease, 0.83 * j.K + ease, 0.4 * j.t + ease], { name, blend: 0.22 * j.t, turn: j.upper }), ball(j.waist, [0.5 * j.t * j.stout + ease, 0.72 * j.K + ease, 0.4 * j.t * j.stout + ease], { name, blend: 0.25 * j.t, turn: j.lower }),
    ...(hips ? [ball(j.pelvis, [0.6 * j.t * j.stout + ease, 0.5 * j.K + ease, 0.45 * j.t * j.stout + ease], { name, blend: 0.25 * j.t, turn: j.lower })] : []),
];
const sleeves = (j, name, ease, long) => (long > 0 ? SIDES.map(([, s]) => down([j[s].shoulder, j[s].elbow, j[s].wrist], armR(j), ease, long, name, 0.1)) : []);
const legs = (j, name, ease, long) => [ball(j.pelvis, [0.6 * j.t * j.stout + ease, 0.48 * j.K + ease, 0.45 * j.t * j.stout + ease], { name, blend: 0.2 * j.t, turn: j.lower }), ...SIDES.map(([, s]) => down([j[s].hip, j[s].knee, j[s].ankle], legR(j).map((v, i) => v + (i === 2 ? 0.05 : 0)), ease, long, name, 0.1))];
/** Cloth that hangs round both legs to `hem` heads above the ground, cut level there; over the thighs and down from the knees of one who sits. */
function hanging(j, name, ease, hem, flare = 0.25) {
    const o = { name, blend: 0.22 * j.t }, cut = block([j.pelvis[0], 4 - hem, j.pelvis[2]], [7, 8, 7], { name, cut: true }), bent = j.q.seat || j.q.kneel || j.q.drop > 1, knees = lerp(j.right.knee, j.left.knee, 0.5), thigh = 0.29 * j.t + ease * 0.7;
    // (Over the lap it lies on the legs and hangs from the knees: it stands off them no more than cloth is thick.)
    if (bent) return [...SIDES.flatMap(([, s]) => [limb([[...j[s].hip, thigh], [...j[s].knee, 0.19 * j.t + ease * 0.7]], o), limb([[...j[s].knee, 0.19 * j.t + ease * 0.7], [j[s].knee[0], Math.max(j[s].knee[1], -hem), lerp(j[s].knee, j[s].ankle, 0.4)[2], 0.2 * j.t + ease * 0.7 + flare * 0.15]], o)]), limb([[...j.pelvis, thigh], [...knees, 0.15 * j.t + ease * 0.7]], o), cut];
    const feet = lerp(j.right.ankle, j.left.ankle, 0.5), mid = lerp(j.pelvis, feet, 0.5);
    return [limb([[...j.pelvis, 0.46 * j.t * j.stout + ease], [...mid, 0.48 * j.t + ease + flare * 0.5], [feet[0], -hem + 0.3, feet[2], 0.44 * j.t + ease + flare]], { name, blend: 0.25 * j.t }), ...SIDES.map(([, s]) => limb([[...j[s].hip, 0.34 * j.t + ease], [...j[s].knee, 0.27 * j.t + ease]], o)), cut];
}
const collar = (j, name, up = 0.16, r = 0.07) => limb([-0.34, 0, 0.34].map((x, i) => [...add(j.neck, [x * j.t, i === 1 ? 0.06 : -up, i === 1 ? 0.27 * j.t : 0.08]), r]), { name, blend: 0.05 });

/**
 * Garments: `arms` and `legs` how far down they cover (0 to 1), `cloth(j, o)` the parts, from the joints, each eased by as much as it is
 * worn over others, `onHead(name)` those of what is worn on the head. Any may be given as { kind, long, name }: `long` in shares of a sleeve or leg, or a hem's height in heads.
 */
export const WEAR = {
    shirt: { arms: 1, cloth: (j, o) => [...torso(j, o.name, 0.045, { hips: false }), ...sleeves(j, o.name, 0.05, o.long ?? 0.97), collar(j, o.name, 0.12, 0.055)] },
    't-shirt': { arms: 0.32, cloth: (j, o) => [...torso(j, o.name, 0.05), ...sleeves(j, o.name, 0.07, o.long ?? 0.32)] },
    jumper: { arms: 1, cloth: (j, o) => [...torso(j, o.name, 0.1), ...sleeves(j, o.name, 0.085, o.long ?? 0.96), collar(j, o.name, 0.1, 0.09)] },
    trousers: { legs: 1, cloth: (j, o) => legs(j, o.name, 0.06, o.long ?? 0.97) },
    shorts: { legs: 0.45, cloth: (j, o) => legs(j, o.name, 0.09, o.long ?? 0.45) },
    skirt: { legs: 0.6, cloth: (j, o) => hanging(j, o.name, 0.09, (o.long ?? 1.75) * j.K, 0.22) },
    dress: { arms: 0.35, legs: 0.6, cloth: (j, o) => [...hanging(j, o.name, 0.08, (o.long ?? 1.6) * j.K, 0.3), ...torso(j, o.name, 0.05), ...sleeves(j, o.name, 0.06, o.sleeve ?? 0.35)] },
    jacket: { arms: 1, cloth: (j, o) => [...torso(j, o.name, 0.12), ...sleeves(j, o.name, 0.09, o.long ?? 0.96), collar(j, o.name, 0.16, 0.085)] },
    coat: { arms: 1, legs: 0.4, cloth: (j, o) => [...hanging(j, o.name, 0.15, (o.long ?? 1.9) * j.K, 0.16), ...torso(j, o.name, 0.15), ...sleeves(j, o.name, 0.11, 0.98), collar(j, o.name, 0.24, 0.11)] },
    // An apron is cut from what would go all round: the back away, a bib left of the chest, and the skirt of it as wide as the hips.
    apron: { cloth: (j, o) => {
        const at = (v) => add(j.waist, moved({ turn: j.lower })(v)), off = (v, size) => block(at(v), size, { name: o.name, cut: true, turn: j.lower });
        return [...torso(j, o.name, 0.125), ...hanging(j, o.name, 0.15, (o.long ?? 1.9) * j.K, 0.26), off([0, 0, -1.4], [8, 14, 2.9]), off([0, -0.95 * j.K - 2, 0], [8, 4, 8]), ...[-1, 1].flatMap((e) => [off([e * (0.32 * j.t + 2), -2.1, 0], [4, 4, 8]), off([e * (0.5 * j.t * j.stout + 2), 2.9, 0], [4, 6, 8])])];
    } },
    scarf: { cloth: (j, o) => [limb(Array.from({ length: 9 }, (_, i) => { const a = i / 8 * Math.PI * 2; return [...add(j.neck, [Math.sin(a) * 0.3 * j.t, -0.22 - 0.06 * Math.cos(a), 0.02 + Math.cos(a) * 0.29 * j.t]), 0.115]; }), { name: o.name, blend: 0.04 }), limb([[...add(j.neck, [0.12, -0.1, 0.4 * j.t]), 0.11], [...j.chest([0.2, 0.55, 0.6 * j.t]), 0.13], [...j.chest([0.22, 1.25 * j.K, 0.62 * j.t]), 0.14]], { name: o.name, blend: 0.05 })] },
    cap: { onHead: (n) => [ball([0, -0.2, -0.06], [0.42, 0.36, 0.5], { name: n, blend: 0.02 }), block([0, 0.3, 0], [2, 0.8, 2], { name: n, cut: true, turn: [0, 0.08, 0] }), ball([0, -0.13, 0.46], [0.3, 0.035, 0.26], { name: n, blend: 0.02, turn: [0, 0.2, 0] })] },
    hat: { onHead: (n) => [ball([0, -0.33, -0.05], [0.37, 0.4, 0.44], { name: n, blend: 0.03 }), block([0, 0.21, 0], [2, 0.8, 2], { name: n, cut: true }), ball([0, -0.2, -0.03], [0.66, 0.04, 0.74], { name: n, blend: 0.03, turn: [0, 0.04, 0] })] },
    'woolly hat': { onHead: (n) => [ball([0, -0.22, -0.07], [0.42, 0.42, 0.49], { name: n, blend: 0.02 }), block([0, 0.27, 0], [2, 0.8, 2], { name: n, cut: true, turn: [0, 0.14, 0] }), ball([0, -0.67, -0.1], 0.1, { name: n, blend: 0.02 })] },
};

/**
 * Someone. `age` settles how many heads tall and how high (`high` metres to give it), `build` and `stout` how broad. `say` is a posture in
 * words (posture.js) and `pose` any of its numbers put right. `wear` garments from WEAR, `feet` as foot() has them; `head`
 * is head()'s options, `hold` { right, left } things from furniture.js. `look` [yaw, pitch] turns the head besides. `called` names it.
 */
export function person({ age = 35, high = null, build = 1, stout = 1, say = 'standing', pose = {}, wear = ['shirt', 'trousers'], feet = 'shoe', head = {}, hold = {}, look = [0, 0], called = '' } = {}) {
    const said = postureOf(say), q = { ...STILL, ...said.pose, ...pose, holds: { ...said.pose.holds, ...pose.holds, ...hold } }, grown = clamp((age - 2) / 15), heads = 4.4 + 2.6 * grown ** 0.8, metres = high ?? 0.87 + 0.83 * grown ** 0.85, hm = metres / heads;
    const K = (heads - 1) / 6.5, t = Math.sqrt(K) * build, T = 1.85 * K, S = 1.72 * K, A = 0.3 * Math.sqrt(K), hx = 0.34 * t, U = 1.34 * K, F = 1.06 * K, seat = q.seat / hm, surface = q.surface / hm;
    // Feet first, then hips as high as the legs let them be.
    const stand = SIDES.map(([e]) => {
        const front = -e;
        if (seat) return { at: q.cross && e > 0 ? [-0.15, -A - S * 0.35, T + 0.75] : [e * (hx + 0.1 + q.wide * 0.3), -A, T * 0.98 + (e < 0 ? 0 : 0.2)], pitch: q.cross && e > 0 ? 0.5 : 0 };
        if (q.kneel) return e < 0 ? { at: [e * hx, -A, T * 0.8], pitch: 0 } : { at: [e * hx, -0.22, -S * 0.8], pitch: 1.35 };
        return { at: [e * (hx + 0.02 + q.wide * 0.5), -A - (q.stride && front < 0 ? 0.3 * Math.min(1, q.stride / 2) : 0), front * q.stride / 2 + q.forward], pitch: q.stride && front < 0 ? 0.55 : q.stride ? -0.2 : 0 };
    });
    const step = Math.max(...stand.map(({ at }) => Math.hypot(Math.abs(at[0]) - hx, at[2]))), hipY = seat ? -seat - 0.36 * t : q.kneel ? -T - 0.2 : -A - Math.sqrt(Math.max(0.5, ((T + S) * 0.995) ** 2 - step ** 2)) + q.drop * K;
    const pelvis = [q.weight * 0.16, hipY, seat ? 0 : -Math.sin(q.lean) * 0.55], lower = [q.twist * 0.35, q.lean, q.side - (seat ? 0 : q.weight * 0.04)], upper = [q.twist, q.lean + q.curve, q.side + (seat ? 0 : q.weight * 0.05)], up = moved({ turn: upper });
    const waist = add(pelvis, moved({ turn: lower })([0, -0.85 * K, 0])), neck = add(waist, up([0, -1.35 * K, 0])), at = add(neck, moved({ turn: [0, upper[1] * 0.7, upper[2] * 0.7] })([0, -0.95, 0.1]));
    const j = { K, t, stout, q, surface, pelvis, waist, neck, head: at, lower, upper, chest: (v) => add(neck, up(v)), waistFront: add(waist, moved({ turn: lower })([0, 0, 0.42 * t * stout])) };
    for (const [i, [e, side]] of SIDES.entries()) {
        const hip = add(pelvis, moved({ turn: [lower[0], 0, 0] })([e * hx, 0.12, 0])), ankle = stand[i].at, shoulder = j.chest([e * 0.63 * t, 0.16 - q.shrug * 0.18, 0]);
        j[side] = { e, hip, ankle, knee: reach(hip, ankle, [T, S], [e * 0.22, -0.1, 1]), shoulder, pitch: stand[i].pitch };
    }
    for (const [e, side] of SIDES) {
        const own = j[side], word = q[side], how = typeof word === 'string' ? ARMS[word] : null;
        if (typeof word === 'string' && !how) throw new TypeError(`an arm does not do '${word}'; there are ${Object.keys(ARMS).join(', ')}`);
        const a = how ? how({ ...j, ...own }, e) : { along: [0, 0.3, 1], back: [e, -0.3, 0], bend: [e * 0.4, 0.6, -0.6], ...word, wrist: word.at }, d = far(a.wrist, own.shoulder), most = (U + F) * 0.985;
        own.wrist = d > most ? lerp(own.shoulder, a.wrist, most / d) : a.wrist;
        own.elbow = reach(own.shoulder, own.wrist, [U, F], a.bend);
        Object.assign(own, { along: a.along, back: a.back, hand: a.hand === null ? null : a.hand ?? 'rest' });
    }

    const word = (n) => { const [first, ...rest] = n.split(' '); return [first, called, ...rest].filter(Boolean).join(' '); }, named = (parts) => parts.map((p) => ({ ...p, name: word(p.name) })), old = clamp((age - 45) / 35);
    const clothes = wear.map((w) => (typeof w === 'string' ? { kind: w } : w)).map((w) => { if (!WEAR[w.kind]) throw new TypeError(`nothing to wear called '${w.kind}'; there are ${Object.keys(WEAR).join(', ')}`); return { name: w.kind.split(' ').pop(), ...w }; });
    const cover = (what) => Math.max(0, ...clothes.map((c) => (WEAR[c.kind][what] ? (what === 'arms' ? c.sleeve ?? c.long ?? WEAR[c.kind].arms : WEAR[c.kind].legs) : 0)));
    const parts = [...clothes.filter((c) => WEAR[c.kind].cloth).flatMap((c) => WEAR[c.kind].cloth(j, c)), ...(clothes.some((c) => ['shirt', 't-shirt', 'jumper', 'dress', 'jacket', 'coat'].includes(c.kind)) ? [] : torso(j, 'shirt', 0.045))];
    for (const [, side] of SIDES) {
        const o = j[side];
        if (cover('arms') < 0.9) parts.push(down([o.shoulder, o.elbow, o.wrist], armR(j), 0, 1, `skin ${side} arm`));
        if (cover('legs') < 0.9) parts.push(down([o.hip, o.knee, o.ankle], legR(j), 0, 1, `skin ${side} leg`));
        parts.push(...carried(foot({ side: -o.e, kind: feet, name: feet === 'bare' ? `skin ${side} leg` : 'shoe' }), { turn: [o.e * 0.2, o.pitch, 0], to: o.ankle, scale: Math.sqrt(K) }).parts);
    }
    const h = headAt(headOf({ age, open: q.open, smile: q.smile, lift: q.lift, gaze: q.gaze, ...head }), at, [q.twist + q.turn + look[0], (q.lean + q.curve) * 0.35 + q.nod + look[1], q.side * 0.5 + q.tilt]), hats = clothes.filter((c) => WEAR[c.kind].onHead);
    const hands = SIDES.map(([e, side]) => {
        const o = j[side];
        if (!o.hand) return null;
        const own = { side: -e, name: word(`skin ${side} hand`), old }, held = q.holds[side], base = held ? holding(held, own) : hand({ ...own, pose: o.hand });
        return handAt({ ...base, parts: base.parts.map((p) => (p.name === own.name ? p : { ...p, name: word(p.name) })) }, o.wrist, { along: o.along, back: o.back, size: 0.76 * Math.sqrt(K) });
    });
    const all = [...named(parts), ...named(h.parts), ...named(hats.flatMap((c) => posed(WEAR[c.kind].onHead(c.name), { turn: [q.twist + q.turn + look[0], (q.lean + q.curve) * 0.35 + q.nod + look[1], q.side * 0.5 + q.tilt], to: at }))), ...hands.filter(Boolean).flatMap((o) => o.parts)];
    const grow = (x) => (x ? carried(x, { scale: hm }) : x), whole = grow({ parts: all, to: (v) => v.slice(0, 3), size: 1 });
    return {
        ...whole, head: grow(h), hands: hands.filter(Boolean).map(grow), called, style: head.hair ?? 'short', beard: !!head.beard, hatted: hats.length > 0, hm, metres, joints: j, wears: clothes, said, eyes: -at[1] * hm, word,
    };
}

/** Where a person's cloth folds, for how it is bent: [{ garment, bend: three places } or { garment, from, to, n }], in heads, deepest first. */
export function foldsOf({ joints: j, wears }) {
    const out = [], has = (...kinds) => wears.find((w) => kinds.includes(w.kind)), top = has('coat', 'jacket', 'jumper', 'shirt'), low = has('trousers'), hang = has('skirt', 'dress', 'coat');
    for (const [e, s] of SIDES) {
        const o = j[s];
        if (top) out.push({ garment: top, bend: [o.shoulder, o.elbow, o.wrist], thick: 0.22 * j.t });
        // An arm that is raised pulls the cloth from the waist up to its pit.
        if (top && o.elbow[1] < o.shoulder[1] + 0.9 * j.K) out.push({ garment: top, from: add(o.shoulder, [-e * 0.12, 0.35, 0.3 * j.t]), to: add(j.waist, [-e * 0.2, 0, 0.35 * j.t]), n: 2 });
        if (low) out.push({ garment: low, bend: [o.hip, o.knee, o.ankle], thick: 0.3 * j.t }, { garment: low, from: add(o.ankle, [0, -0.15, 0.14]), to: add(lerp(o.ankle, o.knee, 0.4), [0, 0, 0.16]), n: 3 });
        if (low && j.q.seat) out.push({ garment: low, from: add(o.hip, [0, -0.25, 0.3]), to: add(o.knee, [0, -0.1, 0]), n: 4 });
        if (hang && (j.q.seat || j.q.kneel)) out.push({ garment: hang, from: add(o.knee, [0, 0.05, 0.25 * j.t]), to: add(lerp(o.knee, o.ankle, 0.7), [0, 0, 0.25]), n: 4 });
    }
    if (hang && !j.q.seat && !j.q.kneel) out.push({ garment: hang, from: add(j.waist, [-0.4 * j.t, 0.3, 0.4 * j.t]), last: add(j.waist, [0.4 * j.t, 0.3, 0.4 * j.t]), to: add(lerp(j.waist, lerp(j.right.ankle, j.left.ankle, 0.5), 0.75), [0, 0, 0.4]), n: 6, widen: true });
    if (top && (j.q.lean > 0.3 || j.q.seat)) out.push({ garment: top, from: add(j.waistFront, [-0.2, 0, 0.05]), last: add(j.waistFront, [0.2, 0.1, 0.05]), to: add(j.waistFront, [0, -0.8 * j.K, 0.1]), n: 2 });
    return out;
}

/**
 * A person painted from the solid they stand in: clothes and their folds, then skin, face, hair and hands. `looks` gives each word a colour or
 * five tones: skin, hair, each garment by name, 'shoe', and what is held; `iris`, `lip`. The smaller they stand the less is said:
 * under 34 px of head there is no face, only its planes. `dark` and `warm` are the colours of the shade and the light they stand in.
 * `lost` edges run round the whole solid: only for one who is alone in it.
 */
export function paintPerson(p, s, who, { looks, light = [-0.55, -0.6, 0.6], seed = 1, lost = 0, dark = '#241c22', warm = '#fff0d6', ...o } = {}) {
    const H = who.head.size * s.scale, size = (k) => Math.max(2.5, Math.min(34, H * k)), key = (n) => who.word(n), words = [...new Set(who.parts.map((q) => q.name.split(' ')[0]))];
    const tones = Object.fromEntries(words.map((w) => { const c = looks[w] ?? (w === 'page' ? '#e9e2cf' : w === 'beard' ? looks.hair : undefined); if (!c) throw new Error(`${who.called || 'this person'} has '${w}' and looks gives it no colour`); return [w, Array.isArray(c) ? c : w === 'skin' ? skinOf(c, { light: between(['#ffeae2', warm], 0.35) }) : tonesOf(c, { dark, light: warm, high: w === 'hair' ? 0.5 : 0.6 })]; }));
    const crown = who.head.to(['bun', 'low bun', 'braid'].includes(who.style) ? who.head.marks.knot : who.head.marks[who.style === 'curls' ? 'crown' : 'parting']), way = s.combed(['bun', 'low bun', 'braid'].includes(who.style) ? { to: crown } : { from: crown }), at = who.to, some = (l) => Object.fromEntries(l.map((w) => [key(w), { tones: tones[w], size: size(w === 'skin' ? 0.09 : w === 'hair' || w === 'beard' ? 0.1 : 0.15), ...(w === 'hair' ? { along: way } : {}) }]));
    return p.passage(who.called || 'someone', () => {
        paintParts(p, s, some(words.filter((w) => !['skin', 'hair', 'beard'].includes(w))), { light, seed, lost, ...o });
        if (H > 40) for (const [i, f] of foldsOf(who).entries()) {
            const name = key(f.garment.name), look = { tones: tones[f.garment.name], light, seed: seed + i * 3, ...o };
            if (f.bend) bendFolds(p, s, name, f.bend.map(at), { thick: f.thick * H / s.scale, n: H > 90 ? 3 : 2, ...look });
            else { const a = s.place(at(f.from)), b = s.place(at(f.to)), z = f.last ? s.place(at(f.last)) : a, m = lerp(a, z, 0.5); folds(p, s, name, [a.slice(0, 2), z.slice(0, 2)], { toward: Math.atan2(b[1] - m[1], b[0] - m[0]), length: Math.max(8, Math.hypot(b[0] - m[0], b[1] - m[1])), spread: 0.3, n: f.n, widen: !!f.widen, size: size(0.07), hang: 0.05, ...look }); }
        }
        paintParts(p, s, some(words.filter((w) => ['skin', 'hair', 'beard'].includes(w))), { light, seed: seed + 1, ...o });
        if (H <= 34) return;
        paintFace(p, s, who.head, { skin: tones.skin, hair: tones.hair?.[1] ?? '#3a2a22', light, seed, ...(looks.iris ? { iris: looks.iris } : {}), ...(looks.lip ? { lip: looks.lip } : {}), ...o });
        if (tones.hair && H > 60) paintHair(p, s, key('hair'), tones.hair, { way, light, n: Math.round(clamp(H / 3, 20, 85)), size: size(0.035), wisps: who.hatted ? 0 : 3, wave: who.style === 'curls' ? 0.9 : 0.2, length: who.style === 'curls' ? 0.35 : 1, seed, ...o });
        for (const h of who.hands) paintHand(p, s, h, { skin: tones.skin, light, ...o });
    });
}
