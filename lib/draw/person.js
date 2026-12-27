// person.js — flesh and clothes for the bones that gait.js and dance.js give: legs, shoes, sleeves, hands that point, a head.
//
//   import { bones, head, limbParts } from '/lib/draw/person.js';
//   const figure = createFigure({ joints: { hips: { at: [0, 0, 0] }, chest: { at: [0, 0, 0] }, head: { at: [0, 0, 0] } }, parts: [
//       ...limbParts({ legs: '#eee', shoes: '#355', arms: skin, sleeves: '#c33', hands: skin }), myDress, head({ skin }), myHair ] });
//   const g = dance.at(t);
//   figure.draw(ctx, { ...g.pose, face, limbs: bones(g, { leg: [24, 19, 12], shoe: 11, arm: [16, 14, 10], hand: 11, sleeve: 0.45 }) }, { x, y });
//
// The joints named stand at 0, since `g.pose` says where they are. Each limb goes before the body or behind it by where it is.
import { eyeMarks, mouthMarks } from '/lib/draw/act.js';
import { egg } from '/lib/draw/figure.js';

const FEET = ['L', 'R'], add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), unit = (d) => { const l = Math.hypot(...d) || 1; return d.map((v) => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The parts of the limbs, in their colours: arms go before the body (over 8) or behind it (below 0). `joined`: the sleeves are of one
 *  piece with what is worn on the body, and no line is drawn between them at the shoulder. */
export function limbParts({ legs, shoes, arms, sleeves = null, hands, line = 3.2, joined = false }) {
    return FEET.flatMap((f) => [
        { name: 'leg' + f, on: 'hips', layer: () => 1, fill: legs, round: 5, width: line }, { name: 'shoe' + f, on: 'hips', layer: () => 1.2, fill: shoes, round: 6, width: line },
        { name: 'hand' + f, on: 'hips', layer: () => 9.2, fill: hands, round: 3, width: line * 0.85 }, { name: 'arm' + f, on: 'hips', layer: () => 9, fill: arms, round: 6, width: line },
        ...(sleeves ? [{ name: 'sleeve' + f, on: 'hips', layer: () => 9.4, fill: sleeves, round: 8, width: line, joined: joined ? 1.3 : 0 }] : []),
    ]);
}

/**
 * The limbs of a pose, for a figure's `limbs`, from `g` of gait.js or dance.js: radii at hip, knee and ankle; of a shoe; at
 * shoulder, elbow and wrist; of a hand. `sleeve` how much of the arm one covers and `puff` how full it is; `fist` 0 to 1.
 */
export function bones({ points: p, yaw }, { leg, shoe, arm, hand, sleeve = 0, puff = 1.35, fist = 0 }) {
    const out = {}, front = [Math.sin(yaw), 0, Math.cos(yaw)];
    for (const f of FEET) {
        const [e, h, s] = [p['elbow' + f], p['hand' + f], p['shoulder' + f]], along = unit(add(p['fingers' + f] ?? add(h, h, 1).map((v, i) => 2 * h[i] - e[i]), h, -1)), up = [0, -1, 0], wrist = add(h, unit(add(h, e, -1)), -hand * 0.9);
        const thumb = unit(add(cross(along, cross(front, along)), up, 0.35)), palm = add(h, along, hand * 0.15), tips = add(h, along, hand * (1.35 - 0.8 * fist));
        out['leg' + f] = [[...p['hip' + f], leg[0]], [...p['knee' + f], leg[1]], [...add(p['ankle' + f], up, 3), leg[2]]];
        out['shoe' + f] = [[...add(p['ankle' + f], up, 1), shoe * 0.86], [...add(p['heel' + f], up, shoe), shoe], [...add(p['ball' + f], up, shoe * 0.85), shoe * 0.85], [...add(p['toe' + f], up, shoe * 0.72), shoe * 0.72]];
        out['arm' + f] = [[...s, arm[0]], [...e, arm[1]], [...wrist, arm[2]]];
        out['hand' + f] = [[...wrist, arm[2] * 0.9], [...palm, hand * 0.9], [...tips, hand * 0.5], [...palm, hand * 0.7], [...add(add(palm, thumb, hand * 1.15), along, hand * 0.45), hand * 0.38]];
        if (sleeve) { const k = sleeve * 2, end = k <= 1 ? mix(s, e, k) : mix(e, wrist, k - 1); out['sleeve' + f] = [[...s, arm[0] * 1.12], [...(k <= 1 ? mix(s, end, 0.6) : e), (k <= 1 ? arm[0] : arm[1]) * puff], [...end, (k <= 1 ? arm[1] : arm[2]) * puff * 0.96]]; }
    }
    return out;
}

/** Which limbs are behind the body: `layers` for a pose. An arm is behind when its elbow and hand are further off than the chest is. */
export function layersOf({ points: p }, parts = ['arm', 'hand', 'sleeve']) {
    const out = {}; for (const f of FEET) { const off = Math.max((p['elbow' + f][2] + p['shoulder' + f][2]) / 2, p['hand' + f][2] - 6) < p.chest[2] - 4; parts.forEach((q, i) => { out[q + f] = (off ? -3 : 9) + [0, 0.2, 0.4][i] - (p['hand' + f][2] < p.chest[2] ? 0.1 : 0); }); }
    const near = p.ankleL[2] > p.ankleR[2] ? 'L' : 'R'; for (const f of FEET) { out['leg' + f] = f === near ? 1.5 : 1; out['shoe' + f] = f === near ? 1.6 : 1.1; }
    return out;
}

/** A head: an egg with a nose, ears, cheeks and the face act.js gives. `more(pose)` other marks on it: a beard, hair down its back. */
export function head({ skin, ink = '#2f2633', wide = 34, tall = 38, deep = wide * 1.04, nose = 11, noseAt = 6, foot = 0.88, cheek = '#ec9a86', brows = ink, eyes = {}, mouth = {}, more = () => [], layer = 6 }) {
    return {
        name: 'head', on: 'head', layer, fill: skin, rings: egg(0, wide, tall, deep, { foot }),
        bumps: [{ lon: 0, y: noseAt, out: nose, wide: 13, tall: 9 }, { lon: 0, y: tall * 0.72, out: 3, wide: 34, tall: 8 }, { lon: 96, y: 4, out: 4, wide: 9, tall: 8 }, { lon: -96, y: 4, out: 4, wide: 9, tall: 8 }],
        marks: (pose) => [...[-1, 1].map((s) => ({ cheat: 9, dot: [s * 44, tall * 0.36, wide * 0.21, wide * 0.15], fill: cheek })), ...eyeMarks(pose.face, { lon: 27, y: -tall * 0.1, w: wide * 0.13, h: wide * 0.2, brow: tall * 0.34, reach: 5, width: 2.2, color: ink, brows, ...eyes }), ...mouthMarks(pose.face, { at: [0, tall * 0.52], size: wide * 0.27, deep: 7, width: 2.2, ...mouth }), ...[-1, 1].map((s) => ({ line: [[s * 92, -2], [s * 98, 4], [s * 92, 10]], width: 2 })), ...more(pose)],
    };
}
