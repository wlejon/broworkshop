// parts.js — what the reef is made of as its page loads: its parts in their
// order (loading.js), and its sounds (choir.js).

/** The parts in the order they are made: what is said of each, and how much of the work it is. */
export const PARTS = {
    water: ['letting the sea in', 1], rock: ['laying down the reef', 2], sand: ['sifting the sand', 0.6],
    garden: ['letting it grow', 2],
    fish: ['calling the shoals', 0.6],
    sound: ['listening', 0.7], light: ['waiting for the light', 0.6],
};

const each = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
/** Its sounds. (The loops are of unlike lengths.) */
export const SOUNDS = {
    // The sea heard from under it: a low breathing, with no edge to it.
    deep: each(2, (i) => ['air', 201 + i, { seconds: 23 - 4 * i, low: 40, high: 260 }]),
    overhead: each(2, (i) => ['overhead', 211 + i, { seconds: 19 - 4 * i }]),
    // (Further rock is duller. A reef's shrimps snap in their thousands a second: a few hundred are a Geiger counter's ticks.)
    snaps: each(3, (i) => ['snaps', 221 + i, { seconds: 17 - 3 * i, rate: 1500 - 300 * i, dull: 9000 - 1500 * i }]),
    // What one's own arms stir.
    wash: [['flow', 231, { seconds: 11, low: 140, high: 900, tilt: 1.1, q: 0.9, depth: 0.6, quick: 1.6 }]],
    crunch: each(5, (i) => ['crunch', 241 + i]), grunts: each(5, (i) => ['grunts', 251 + i]), moan: each(5, (i) => ['moan', 261 + i]),
    fathom: [['fathom', 271]],
    // A shower on the surface: the light rain's fizz, and as it pours, more and broader. (The hiss kept under the bubbles: more of it was a frying pan.)
    rains: [['shower', 281, { hiss: 0.2 }], ['shower', 282, { seconds: 11, drops: 9000, hiss: 0.5 }]],
};
