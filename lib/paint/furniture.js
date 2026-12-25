// furniture.js — what people sit at and what they hold, in the round (solid.js).
//
//   const seat = placeIn(cam, chair({ wood: 'chair' }), { at: [0.5, 3.4], face: -0.6, ref: 3.4 });      // space.js
//   const cup = holding('cup', { side: 1 });                         // a right hand with a cup in it, to go to handAt()
//
// Furniture is in metres, from the ground under its middle, its front toward us. What is held is in the hand's own unit
// (people.js), and moves with it.
import { ball, block, limb } from '/lib/paint/solid.js';
import { hand } from '/lib/paint/people.js';
import { chance } from '/lib/draw/line.js';

const both = (make) => [-1, 1].flatMap(make);
/** Parts made a thing that can be put down (space.js) and gathered (group.js); `seat` or `surface` is the height in metres at which it is sat on or leaned on. */
export const thing = (parts, more = {}) => ({ parts, to: (q) => q.slice(0, 3), size: 1, ...more });

/** A chair: seat `high`, back up to `back` (0 for a stool), of bars, or a `solid` board; `arms` to rest on. */
export function chair({ high = 0.45, wide = 0.42, deep = 0.42, back = 0.9, bars = 3, solid = false, arms = false, name = 'chair' } = {}) {
    const o = { name, blend: 0.006 }, w = wide / 2 - 0.025, d = deep / 2 - 0.025, r = 0.018, tilt = 0.07;
    return thing([
        block([0, -high + 0.018, 0], [wide, 0.036, deep], { ...o, round: 0.012 }),
        ...both((e) => [limb([[e * w, -high, d, r], [e * (w + 0.01), 0, d + 0.01, r * 0.85]], o), limb([[e * w, -Math.max(high, back), -d - (back ? tilt : 0), r], [e * w, -high, -d, r * 1.1], [e * (w + 0.01), 0, -d - 0.03, r * 0.85]], o), limb([[e * w, -high * 0.35, d, 0.01], [e * w, -high * 0.35, -d, 0.01]], o)]),
        ...(back ? [block([0, -back + 0.03, -d - tilt], [wide - 0.02, 0.07, 0.022], o), ...(solid ? [block([0, -(high + back) / 2, -d - tilt * 0.55], [wide - 0.08, (back - high) * 0.75, 0.018], { ...o, turn: [0, -0.15, 0] })] : Array.from({ length: bars }, (_, i) => { const x = (i - (bars - 1) / 2) * wide / (bars + 0.6); return limb([[x, -back + 0.03, -d - tilt, 0.01], [x, -high, -d, 0.01]], o); }))] : []),
        ...(arms ? both((e) => [limb([[e * w, -high - 0.22, -d - 0.03, 0.017], [e * w, -high - 0.21, d, 0.02]], o), limb([[e * w, -high - 0.21, d, 0.015], [e * w, -high, d, 0.015]], o)]) : []),
    ], { seat: high });
}
export const stool = (o = {}) => chair({ high: 0.62, wide: 0.34, deep: 0.34, back: 0, name: 'stool', ...o });

/** A table `high` with its top `wide` by `deep`, or `round` with one foot. `cloth` a name for one hanging over it that far down. */
export function table({ high = 0.74, wide = 1.3, deep = 0.75, round = false, thick = 0.035, cloth = 0, name = 'table' } = {}) {
    const o = { name, blend: 0.006 }, w = wide / 2 - 0.07, d = deep / 2 - 0.07, y = -high + thick / 2;
    const top = round ? [ball([0, y, 0], [wide / 2, thick * 0.8, wide / 2], o)] : [block([0, y, 0], [wide, thick, deep], { ...o, round: 0.008 })];
    const legs = round ? [limb([[0, -high + 0.03, 0, 0.035], [0, -0.1, 0, 0.045]], o), ...[0.5, 2.6, 4.7].map((a) => limb([[0, -0.12, 0, 0.03], [Math.sin(a) * wide * 0.3, -0.02, Math.cos(a) * wide * 0.3, 0.02]], o))] : [...both((e) => both((f) => limb([[e * w, -high + 0.02, f * d, 0.028], [e * w, 0, f * d, 0.022]], o))), block([0, -high + 0.085, 0], [wide - 0.16, 0.09, deep - 0.16], o)];
    const over = cloth ? [round ? limb([[0, -high + 0.01, 0, wide / 2 * 0.5], [0, -high + cloth, 0, wide / 2 * 0.62]], { name: 'cloth', blend: 0.02 }) : block([0, -high + cloth / 2 - 0.012, 0], [wide + 0.03, cloth, deep + 0.03], { name: 'cloth', round: 0.02 })] : [];
    return thing([...top, ...legs, ...over], { surface: high });
}
/** A counter or a bar: a front of boards and a top that stands out over it. Two names, `name` and 'top'. */
export const counter = ({ high = 1.02, wide = 2.6, deep = 0.55, name = 'counter' } = {}) => thing([block([0, -high / 2 + 0.03, 0], [wide - 0.08, high - 0.06, deep - 0.08], { name }), block([0, -high + 0.025, 0.02], [wide, 0.05, deep + 0.06], { name: 'top', round: 0.012 })], { surface: high });
export const bench = ({ high = 0.45, wide = 1.4, deep = 0.36, back = 0.85, name = 'bench' } = {}) => thing([
    ...[-0.11, 0, 0.11].map((z) => block([0, -high + 0.015, z], [wide, 0.03, 0.095], { name })), ...both((e) => [limb([[e * wide * 0.4, -high, deep / 2 - 0.04, 0.025], [e * wide * 0.4, 0, deep / 2 - 0.02, 0.025]], { name }), limb([[e * wide * 0.4, -Math.max(back, high), -deep / 2 - 0.05, 0.02], [e * wide * 0.4, -high, -deep / 2 + 0.03, 0.025], [e * wide * 0.4, 0, -deep / 2, 0.025]], { name })]),
    ...(back ? [0.05, 0.2].map((y) => block([0, -back + y, -deep / 2 - 0.05 + y * 0.12], [wide, 0.09, 0.025], { name })) : []),
], { seat: high });

// ── what stands on tables and shelves (put it there with gather()'s `up`) ──
/** A cup with coffee in it on its saucer: 'cup', 'coffee', 'saucer'. */
export const cupAndSaucer = () => thing([
    ball([0, -0.008, 0], [0.08, 0.009, 0.08], { name: 'saucer', blend: 0.002 }), limb([[0, -0.03, 0, 0.03], [0, -0.09, 0, 0.044]], { name: 'cup', blend: 0.004 }), limb([[0.04, -0.075, 0, 0.007], [0.072, -0.066, 0, 0.007], [0.068, -0.042, 0, 0.007], [0.034, -0.034, 0, 0.007]], { name: 'cup', blend: 0.004 }),
    block([0, -0.16, 0], [0.3, 0.14, 0.3], { name: 'cup', cut: true }), ball([0, -0.09, 0], [0.037, 0.005, 0.037], { name: 'coffee' }),
]);
/** A plate, with rolls on it unless it is told otherwise: 'plate', 'bread'. */
export const plate = ({ wide = 0.24, rolls = 2 } = {}) => thing([ball([0, -0.01, 0], [wide / 2, 0.012, wide / 2], { name: 'plate' }), ...Array.from({ length: rolls }, (_, i) => ball([(i - (rolls - 1) / 2) * 0.085, -0.045, (i % 2) * 0.03], [0.052, 0.035, 0.042], { name: 'bread', blend: 0.004 }))]);
export const jug = ({ high = 0.22, name = 'jug' } = {}) => thing([limb([[0, -high * 0.3, 0, high * 0.29], [0, -high * 0.62, 0, high * 0.2], [0, -high * 0.95, 0, high * 0.21]], { name, blend: 0.02 }), block([0, -high - 0.1, 0], [0.5, 0.2, 0.5], { name, cut: true }), block([0, 0.1, 0], [0.5, 0.2, 0.5], { name, cut: true }), limb([[high * 0.18, -high * 0.88, 0, 0.011], [high * 0.5, -high * 0.78, 0, 0.012], [high * 0.46, -high * 0.42, 0, 0.012], [high * 0.24, -high * 0.28, 0, 0.011]], { name, blend: 0.01 })]);
/** Shelves on a wall at the heights of `rows`, with jars, bottles and tins on them, in twos and threes with gaps between: 'shelf', 'jar', 'bottle', 'tin'. */
export function shelves({ wide = 1.4, rows = [1.32, 1.68, 2.04], deep = 0.2, seed = 1 } = {}) {
    const on = (kind, x, y, k) => (kind === 'bottle' ? limb([[x, y - 0.045, 0, 0.04], [x, y - 0.17 - 0.03 * k, 0, 0.038], [x, y - 0.22 - 0.03 * k, 0, 0.014], [x, y - 0.27 - 0.03 * k, 0, 0.014]], { name: kind, blend: 0.004 }) : kind === 'jar' ? limb([[x, y - 0.06, 0, 0.055], [x, y - 0.12 - 0.03 * k, 0, 0.05]], { name: kind, blend: 0.004 }) : block([x, y - 0.07 - 0.02 * k, 0], [0.11, 0.14 + 0.04 * k, 0.1], { name: kind }));
    return thing(rows.flatMap((h, r) => {
        const out = [block([0, -h, 0], [wide, 0.03, deep], { name: 'shelf' })];
        for (let x = -wide / 2 + 0.09, i = 0; x < wide / 2 - 0.07; i++) { const k = chance(seed, r, i); if (chance(seed, r, i, 2) > 0.24) out.push(on(['bottle', 'jar', 'tin'][Math.floor(chance(seed, r, i >> 1, 3) * 3)], x, -h - 0.015, k)); x += 0.105 + 0.05 * k; }
        return out;
    }));
}

// ── out of doors ──
/** A crate of boards to sit on or to fill. */
export const crate = ({ wide = 0.55, high = 0.44, deep = 0.42, name = 'crate' } = {}) => thing([block([0, -high / 2, 0], [wide - 0.03, high - 0.02, deep - 0.03], { name }), ...[0.1, 0.5, 0.9].map((t) => block([0, -high * t, 0], [wide, high * 0.26, deep], { name, round: 0.004 }))], { seat: high });
export const barrel = ({ high = 0.85, name = 'barrel' } = {}) => thing([limb([[0, -0.2, 0, 0.25], [0, -high / 2, 0, 0.32], [0, -high + 0.2, 0, 0.25]], { name, blend: 0.05 }), block([0, -high - 0.5, 0], [2, 1, 2], { name, cut: true }), block([0, 0.5, 0], [2, 1, 2], { name, cut: true })], { surface: high });
/** A gate of five bars between two posts, to lean on. */
export const gate = ({ wide = 1.9, high = 1.05, name = 'gate' } = {}) => thing([...both((e) => [block([e * wide / 2, -high * 0.58, 0], [0.12, high * 1.16, 0.12], { name })]), ...[0.14, 0.34, 0.54, 0.74, 0.96].map((t) => block([0, -high * t, 0.02], [wide, 0.075, 0.035], { name })), limb([[-wide / 2 + 0.05, -high * 0.12, 0.05, 0.03], [wide / 2 - 0.05, -high * 0.95, 0.05, 0.03]], { name })], { surface: high });
/**
 * Something being mended by one who sits at the same place and way: flat over the thighs, off one side (`side` 1 to our right of one who faces
 * us) and, when it `trails`, away along the ground there. The shins and feet stay clear of it, or nobody sees that they sit.
 */
export const mending = ({ name = 'net', side = 1, trails = true } = {}) => thing([
    ball([side * 0.03, -0.55, 0.3], [0.25, 0.04, 0.17], { name, blend: 0.05 }), limb([[side * 0.2, -0.54, 0.3, 0.07], [side * 0.34, -0.36, 0.33, 0.09], [side * 0.42, trails ? -0.08 : -0.24, 0.36, 0.11]], { name, blend: 0.08 }),
    ...(trails ? [ball([side * 0.72, -0.03, 0.4], [0.38, 0.09, 0.25], { name, blend: 0.1 }), ball([side * 1.06, -0.02, 0.28], [0.3, 0.06, 0.2], { name, blend: 0.1 }), block([0, 0.5, 0], [6, 1, 6], { name, cut: true })] : []),
]);

/**
 * What a hand can hold, and how it does: `grip` for hand(), and the thing in the hand's own places. A cup, a stick or
 * a handle lies across the palm, so it stands upright when the thumb is up; a pen lies in the fork of the thumb.
 */
export const HELD = {
    cup: { grip: { curl: [0.28, 0.3, 0.32, 0.36], thumb: 0.45, spread: 0.1 }, make: (e) => [limb([[-e * 0.24, 0.52, -0.3, 0.15], [e * 0.28, 0.52, -0.3, 0.2]], { name: 'cup', blend: 0.01 }), block([e * 0.98, 0.52, -0.3], [1, 1, 1], { name: 'cup', cut: true })] },
    glass: { grip: { curl: [0.36, 0.38, 0.4, 0.44], thumb: 0.4, spread: 0.08 }, make: (e) => [limb([[-e * 0.35, 0.53, -0.26, 0.13], [e * 0.42, 0.53, -0.26, 0.17]], { name: 'glass', blend: 0.01 }), block([e * 1.05, 0.53, -0.26], [1, 1, 1], { name: 'glass', cut: true })] },
    pen: { grip: { pose: 'pinch' }, make: (e, h) => { const t = h.fingers[0][3], to = [e * 0.2, 0.26, 0.07], v = to.map((c, i) => c - t[i]), at = (k) => t.map((c, i) => c + v[i] * k); return [limb([[...at(-0.45), 0.006], [...at(-0.3), 0.022], [...at(1.5), 0.024]], { name: 'pen', blend: 0.004 })]; } },
    stick: { grip: { pose: 'fist' }, make: (e) => [limb([[-e * 4.6, 0.55, -0.15, 0.045], [e * 0.4, 0.55, -0.15, 0.05]], { name: 'stick', blend: 0.01 })] },
    broom: { grip: { pose: 'fist' }, make: (e) => [limb([[-e * 5.4, 0.55, -0.15, 0.05], [e * 2.4, 0.55, -0.15, 0.05]], { name: 'broom', blend: 0.01 }), limb([[-e * 5.3, 0.55, -0.15, 0.12], [-e * 6.6, 0.55, -0.15, 0.42]], { name: 'broom', blend: 0.05 })] },
    spade: { grip: { pose: 'fist' }, make: (e) => [limb([[-e * 4.6, 0.55, -0.15, 0.05], [e * 1.6, 0.55, -0.15, 0.05]], { name: 'handle', blend: 0.01 }), block([-e * 5.5, 0.55, -0.15], [2, 1.3, 0.12], { name: 'iron', round: 0.05 })] },
    rake: { grip: { pose: 'fist' }, make: (e) => [limb([[-e * 5.6, 0.55, -0.15, 0.05], [e * 2.4, 0.55, -0.15, 0.05]], { name: 'handle', blend: 0.01 }), limb([[-e * 5.6, -0.5, -0.15, 0.07], [-e * 5.6, 1.6, -0.15, 0.07]], { name: 'iron', blend: 0.01 }), ...[-0.4, 0, 0.4, 0.75, 1.1, 1.5].map((y) => limb([[-e * 5.6, y, -0.15, 0.05], [-e * 6.1, y, -0.05, 0.03]], { name: 'iron', blend: 0.01 }))] },
    axe: { grip: { pose: 'fist' }, make: (e) => [limb([[-e * 0.5, 0.55, -0.15, 0.06], [e * 3, 0.55, -0.15, 0.06]], { name: 'handle', blend: 0.01 }), block([e * 2.8, 0.2, -0.15], [0.62, 0.95, 0.16], { name: 'iron', round: 0.06 })] },
    rod: { grip: { pose: 'fist' }, make: (e) => [limb([[-e * 1, 0.55, -0.15, 0.06], [e * 4, 0.45, -0.15, 0.04], [e * 10, -0.4, -0.15, 0.022]], { name: 'stick', blend: 0.01 })] },
    bucket: { grip: { pose: 'fist' }, make: () => [limb([[-0.62, 1.5, -0.13, 0.03], [-0.35, 0.8, -0.13, 0.03], [0, 0.6, -0.13, 0.035], [0.35, 0.8, -0.13, 0.03], [0.62, 1.5, -0.13, 0.03]], { name: 'iron', blend: 0.01 }), limb([[0, 1.75, -0.13, 0.62], [0, 2.5, -0.13, 0.5]], { name: 'bucket', blend: 0.02 }), block([0, 0.8, -0.13], [2, 1.4, 2], { name: 'bucket', cut: true }), block([0, 3.3, -0.13], [2, 1.2, 2], { name: 'bucket', cut: true })] },
    ball: { grip: { pose: 'hold' }, make: () => [ball([0, 0.75, -0.42], 0.42, { name: 'ball' })] },
    flute: { grip: { curl: [0.5, 0.5, 0.5, 0.5], thumb: 0.5, spread: 0.1 }, make: (e) => [limb([[-e * 2.2, 0.6, -0.2, 0.06], [e * 1.2, 0.6, -0.2, 0.06]], { name: 'flute', blend: 0.004 })] },
    // (A fiddle goes from the left hand back to the chin, a guitar from it across the body, an accordion from the right palm to the left one.)
    violin: { grip: { pose: 'press' }, make: (e) => [limb([[-e * 0.5, 0.55, -0.2, 0.06], [e * 1.2, 0.55, -0.2, 0.06]], { name: 'neck', blend: 0.01 }), ball([e * 1.4, 0.55, -0.2], [0.36, 0.12, 0.28], { name: 'violin', blend: 0.08 }), ball([e * 1.95, 0.55, -0.2], [0.44, 0.13, 0.36], { name: 'violin', blend: 0.08 })] },
    bow: { grip: { pose: 'bow' }, make: () => [limb([[0, 0.25, -0.26, 0.035], [0, 3.6, -0.2, 0.028]], { name: 'bow', blend: 0.004 })] },
    guitar: { grip: { pose: 'press' }, make: (e) => [limb([[e * 0.5, 0.55, -0.2, 0.09], [-e * 1.7, 0.55, -0.25, 0.08]], { name: 'neck', blend: 0.01 }), ball([-e * 1.9, 0.55, -0.3], [0.7, 0.62, 0.22], { name: 'guitar', blend: 0.12 }), ball([-e * 2.75, 0.55, -0.3], [0.85, 0.86, 0.24], { name: 'guitar', blend: 0.12 })] },
    accordion: { grip: { pose: 'hold' }, make: () => [...[-0.3, -1.85].map((z) => block([0, 0.35, z], [1.9, 1.05, 0.35], { name: 'box', round: 0.05 })), ...Array.from({ length: 6 }, (_, i) => block([0, 0.35, -0.6 - i * 0.19], [1.7, 0.9, 0.11], { name: 'fold', round: 0.02 }))] },
    hammer: { grip: { pose: 'fist' }, make: (e) => [limb([[-e * 0.35, 0.55, -0.15, 0.07], [e * 1.35, 0.55, -0.15, 0.05]], { name: 'handle', blend: 0.01 }), limb([[e * 1.4, 0.28, -0.15, 0.09], [e * 1.4, 0.9, -0.15, 0.1]], { name: 'iron', blend: 0.02 })] },
    spoon: { grip: { pose: 'pinch' }, make: (e, h) => { const t = h.fingers[0][3]; return [limb([[t[0] + e * 0.35, t[1] - 0.35, t[2] + 0.1, 0.025], [...t, 0.022], [t[0] - e * 0.5, t[1] + 0.55, t[2] - 0.05, 0.02]], { name: 'spoon', blend: 0.03 }), ball([t[0] - e * 0.6, t[1] + 0.66, t[2] - 0.05], [0.1, 0.14, 0.05], { name: 'spoon', blend: 0.03 })]; } },
    book: { grip: { curl: [0.25, 0.28, 0.32, 0.36], thumb: 0.9, spread: 0.2 }, make: (e) => [block([e * 0.28, 0.72, -0.17], [1.0, 1.35, 0.07], { name: 'book', turn: [0.12 * e, 0, 0] }), block([e * 0.3, 0.72, -0.215], [0.94, 1.27, 0.05], { name: 'page', turn: [0.12 * e, 0, 0] })] },
    bag: { grip: { pose: 'fist' }, make: () => [limb([[-0.45, 1.35, -0.13, 0.03], [-0.3, 0.72, -0.13, 0.03], [0.3, 0.72, -0.13, 0.03], [0.45, 1.35, -0.13, 0.03]], { name: 'bag', blend: 0.01 }), block([0, 2.05, -0.13], [1.7, 1.5, 0.5], { name: 'bag', round: 0.15 })] },
    basket: { grip: { pose: 'fist' }, make: () => [limb([[-0.8, 1.7, -0.13, 0.045], [-0.6, 0.95, -0.13, 0.045], [0, 0.58, -0.13, 0.05], [0.6, 0.95, -0.13, 0.045], [0.8, 1.7, -0.13, 0.045]], { name: 'basket', blend: 0.01 }), ball([0, 1.6, -0.13], [0.95, 0.8, 0.7], { name: 'basket' }), block([0, 0.6, -0.13], [2.4, 2, 2], { name: 'basket', cut: true }),
        // (Its handle again, which the cut that opens it took; and its rim.)
        limb([[-0.85, 1.65, -0.13, 0.045], [-0.62, 0.95, -0.13, 0.045], [0, 0.58, -0.13, 0.05], [0.62, 0.95, -0.13, 0.045], [0.85, 1.65, -0.13, 0.045]], { name: 'basket', blend: 0.01 }), limb(Array.from({ length: 17 }, (_, i) => { const a = i / 8 * Math.PI; return [Math.cos(a) * 0.95, 1.62, -0.13 + Math.sin(a) * 0.7, 0.075]; }), { name: 'basket', blend: 0.01 })] },
    umbrella: { grip: { pose: 'fist' }, make: (e) => [limb([[-e * 0.6, 0.55, -0.15, 0.05], [e * 5, 0.55, -0.15, 0.03]], { name: 'stick', blend: 0.01 }), ball([e * 3.9, 0.55, -0.15], [1.35, 2.9, 2.9], { name: 'umbrella', blend: 0.02 }), block([-e * 1.1, 0.55, -0.15], [10, 12, 12], { name: 'umbrella', cut: true })] },
    flower: { grip: { pose: 'pinch' }, make: (e, h) => { const t = h.fingers[0][3]; return [limb([[t[0] - e * 0.1, t[1] + 0.35, t[2], 0.016], [...t, 0.018], [t[0] + e * 0.45, t[1] - 0.9, t[2] + 0.1, 0.016]], { name: 'stem', blend: 0.004 }), ball([t[0] + e * 0.48, t[1] - 0.98, t[2] + 0.12], [0.2, 0.15, 0.2], { name: 'flower' })]; } },
};
/** A hand with something in it: hand()'s own options besides. */
export function holding(kind, { side = 1, ...o } = {}) {
    const held = HELD[kind];
    if (!held) throw new TypeError(`a hand cannot hold '${kind}' yet; it can hold ${Object.keys(HELD).join(', ')}`);
    const h = hand({ side, ...held.grip, ...o });
    return { ...h, parts: [...h.parts, ...held.make(side, h)], holds: kind };
}
