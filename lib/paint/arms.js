// arms.js — where a hand goes, by a word, for the bodies of person.js.
//
//   ARMS.point(joints, 1)        // { wrist, along, back, bend, hand }, in heads, for a left arm
//
// From the body's joints `j` (and that arm's own: shoulder, hip, knee) each gives the `wrist`, `along` the way the fingers go, `back` the way the
// back of the hand faces, `bend` the way the elbow goes, and `hand` one of HANDS (people.js) or null for one out of sight. `e` is -1 for the right arm.
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
/** A hand's length from wrist to finger end, in heads of someone grown. */
export const HAND = 0.7;

/** The stick of a broom, a spade or a rake, in heads, for one whose lower hand is on side `e`: the place of the upper hand, and where it meets the ground. */
export const stickOf = (j, e) => { const top = j.chest([-e * 0.3, 0.85 * j.K, 0.9 * j.K]); return [top, [e * 1.05 * j.K, -0.05, top[2] + 1.45 * j.K]]; };
/** A fist closed on a stick [from, to], `t` of the way down it: the hand lies square across it, its back outward. */
function gripping([a, b], t, j, e) {
    const d = b.map((v, i) => (v - a[i]) / far(a, b)), want = [-e, 0.1, 0.45], off = want.reduce((s, v, i) => s + v * d[i], 0), raw = want.map((v, i) => v - off * d[i]), l = Math.hypot(...raw), along = raw.map((v) => v / l);
    const c = [d[1] * along[2] - d[2] * along[1], d[2] * along[0] - d[0] * along[2], d[0] * along[1] - d[1] * along[0]], back = c[2] < 0 ? c.map((v) => -v) : c, s = HAND * Math.sqrt(j.K), at = lerp(a, b, t);
    return { wrist: at.map((v, i) => v - along[i] * 0.55 * s + back[i] * 0.15 * s), along, back, bend: [e, 0.6, -0.3], hand: 'fist' };
}

export const ARMS = {
    // (An arm goes forward with the other side's leg. One that hangs has its fingers a little shut and turned to the thigh.)
    side: (j, e) => ({ wrist: add(j.shoulder, [e * 0.2, 2.3 * j.K, 0.14 + e * j.q.lead * j.q.stride * j.q.swing * 0.22]), along: [-e * 0.12, 1, 0.16], back: [e, 0, 0.1], bend: [e * 0.4, 0, -1], hand: 'hang' }),
    run: (j, e) => { const f = e * j.q.lead; return { wrist: add(j.shoulder, [-e * (f > 0 ? 0.25 : -0.05), (f > 0 ? 0.95 : 1.55) * j.K, (f > 0 ? 1.15 : -0.35) * j.K]), along: f > 0 ? [-e * 0.4, -0.7, 0.6] : [0, 0.3, 1], back: [e, 0, 0.1], bend: [e * 0.3, 1, -0.8], hand: 'fist' }; },
    carry: (j, e) => ({ wrist: add(j.shoulder, [e * 0.42, 2.12 * j.K, 0.42]), along: [0, 1, 0.1], back: [e, 0, 0.35], bend: [e * 0.7, 0, -1] }),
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
    // (Calling: the hand stands beside the cheek, edge to us, and the mouth is clear of it.)
    call: (j, e) => ({ wrist: add(j.head, [e * 0.56, 0.68, 0.2]), along: [-e * 0.12, -1, 0.2], back: [e, 0, -0.3], bend: [e, 1, 0.1], hand: 'open' }),
    read: (j, e) => ({ wrist: j.chest([e * 0.62, 1.1 * j.K, 1.0 * j.K]), along: [-e * 0.3, -0.45, 0.8], back: [e * 0.4, 0.85, 0.4], bend: [e * 0.7, 1, -0.2] }),
    readtoo: (j, e) => ({ wrist: j.chest([e * 0.5, 1.15 * j.K, 1.02 * j.K]), along: [-e * 0.5, -0.4, 0.75], back: [e * 0.4, 0.85, 0.4], bend: [e * 0.7, 1, -0.2], hand: 'hold' }),
    table: (j, e) => ({ wrist: [j.shoulder[0] - e * 0.2, -j.surface - 0.13, j.shoulder[2] + 1.3 * j.K], along: [-e * 0.45, 0.06, 0.9], back: [0, -1, 0.05], bend: [e, 0.8, -0.2] }),
    write: (j, e) => ({ wrist: [j.shoulder[0] - e * 0.25, -j.surface - 0.17, j.shoulder[2] + 1.35 * j.K], along: [-e * 0.5, 0.2, 0.85], back: [e * 0.35, -0.9, 0.1], bend: [e, 0.8, -0.2] }),
    forearm: (j, e) => ({ wrist: [j.shoulder[0] - e * 0.75, -j.surface - 0.15, j.shoulder[2] + 0.62 * j.K + (e > 0 ? 0.2 : 0)], along: [-e, 0.05, 0.2], back: [0, -1, 0.35], bend: [e, 1, 0.1] }),
    cane: (j, e) => ({ wrist: [j.pelvis[0] + e * 1.05, j.pelvis[1] - 0.15, j.pelvis[2] + 0.7], along: [0, 0.35, 1], back: [e, -0.2, 0], bend: [e, 0.3, -0.6] }),
    // (The stick is there first, from the chest to the ground before the feet: the hands close on it, one low and one high.)
    broom: (j, e) => gripping(stickOf(j, e), 0.27, j, e),
    broomtoo: (j, e) => gripping(stickOf(j, -e), 0, j, e),
    umbrella: (j, e) => ({ wrist: j.chest([e * 0.4, 0.85 * j.K, 0.85 * j.K]), along: [-e * 0.6, 0, 0.8], back: [e, 0, 0.4], bend: [e * 0.5, 1, -0.2] }),
    // ── work and play (doing.js) ──
    push: (j, e) => ({ wrist: add(j.shoulder, [e * 0.05, 1.35 * j.K, 1.75 * j.K]), along: [-e * 0.1, 0.15, 1], back: [e * 0.3, -0.95, 0.1], bend: [e * 0.5, 1, -0.3], hand: 'hold' }),
    pushlow: (j, e) => ({ wrist: add(j.shoulder, [-e * 0.15, 1.1 * j.K, 1.85 * j.K]), along: [-e * 0.3, 0, 1], back: [0, -1, 0], bend: [e * 0.7, 0.8, -0.2], hand: 'fist' }),
    trail: (j, e) => ({ wrist: add(j.shoulder, [e * 0.35, 1.95 * j.K, -0.95 * j.K]), along: [0, 0.75, -0.6], back: [e, 0, 0], bend: [e * 0.4, 0.3, -1], hand: 'fist' }),
    low: (j, e) => ({ wrist: add(j.shoulder, [-e * 0.1, 1.75 * j.K, 1.35 * j.K]), along: [-e * 0.25, 0.8, 0.5], back: [e * 0.7, -0.3, 0.5], bend: [e * 0.7, 0.3, -0.6], hand: 'hold' }),
    throw: (j, e) => ({ wrist: add(j.shoulder, [e * 0.75 * j.K, -0.95 * j.K, -0.5 * j.K]), along: [-e * 0.1, -1, 0], back: [e * 0.2, 0, -1], bend: [e, 0.4, -0.5] }),
    overhead: (j, e) => ({ wrist: add(j.shoulder, [-e * 0.35, -1.75 * j.K, 0.5 + (e > 0 ? 0.25 : 0)]), along: [-e * 0.7, -0.6, 0.2], back: [0.1 * e, -0.2, 1], bend: [e, 0.2, 0.3], hand: 'fist' }),
    scatter: (j, e) => ({ wrist: add(j.shoulder, [e * 0.45, 1.6 * j.K, 1.45 * j.K]), along: [e * 0.1, 0.45, 1], back: [e * 0.2, -1, 0.3], bend: [e * 0.5, 1, -0.4], hand: 'rest' }),
    reins: (j, e) => ({ wrist: j.chest([e * 0.28, 1.45 * j.K, 1.2 * j.K]), along: [-e * 0.3, 0, 1], back: [e, -0.4, 0.2], bend: [e * 0.6, 1, -0.3], hand: 'fist' }),
    bow: (j, e) => ({ wrist: j.chest([e * 0.75, 0.7 * j.K, 1.25 * j.K]), along: [-e * 0.8, -0.1, 0.5], back: [e * 0.1, -0.8, 0.6], bend: [e, 0.3, -0.1], hand: 'bow' }),
    fiddle: (j, e) => ({ wrist: add(j.shoulder, [e * 0.45, 0.1 * j.K, 1.6 * j.K]), along: [-e * 0.2, -0.9, 0.3], back: [e, 0, 0.3], bend: [e * 0.2, 1, 0], hand: 'press' }),
    strum: (j, e) => ({ wrist: j.chest([e * 0.05, 1.45 * j.K, 0.95 * j.K]), along: [-e * 0.75, 0.6, 0.15], back: [0, -0.1, 1], bend: [e, 0.6, 0.1] }),
    neck: (j, e) => ({ wrist: add(j.shoulder, [e * 0.75 * j.K, 0.95 * j.K, 0.85 * j.K]), along: [-e * 0.15, -0.95, 0.15], back: [e * 0.2, 0.15, 1], bend: [e * 0.7, 1, -0.2], hand: 'press' }),
    pipe: (j, e) => ({ wrist: add(j.head, [e < 0 ? -0.85 : -0.25, 0.62, 0.85]), along: [e < 0 ? 0.3 : -0.4, -0.55, 0.3], back: [e * 0.2, 0.1, 1], bend: [e, 1, 0.1] }),
    box: (j, e) => ({ wrist: j.chest([e * 0.72, 1.15 * j.K, 0.85 * j.K]), along: [0, -0.3, 0.9], back: [e, 0, 0], bend: [e, 0.8, -0.3], hand: 'hold' }),
    hug: (j, e) => ({ wrist: j.chest([-e * 0.1, (e > 0 ? 0.35 : 0.85) * j.K, 1.75 * j.K]), along: [-e * 0.8, 0.1, 0.3], back: [0, -0.1, 1], bend: [e, 0.6, 0.1] }),
};
export const ARM_WORDS = Object.keys(ARMS);
