// parts.js — what the shore is made of as its page loads: its parts in their
// order (loading.js), and its sounds (choir.js).

/** The parts in the order they are made: what is said of each, and how much of the work it is. */
export const PARTS = {
    land: ['raising the headlands', 1.6], sea: ['letting the sea in', 0.8], ground: ['laying the sand', 1.2],
    birds: ['waking the gulls', 0.3], sky: ['raising the clouds', 0.4], sound: ['listening', 0.7], light: ['waiting for the light', 0.6],
};

/** Those who call, four calls each. */
const CALLERS = ['gull', 'oystercatcher', 'sanderling', 'curlew'];

const each = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
/** Its sounds. (The loops are of unlike lengths.) */
export const SOUNDS = {
    // What falls and is churned under; the crash of it; the thin water running and fizzing on the sand.
    roll: each(3, (i) => ['surf', 101 + 2 * i, { seconds: 11 + 2 * i, low: 60, high: 700, tilt: 0.8, fizz: 0.04, quick: 4 }]),
    crash: each(3, (i) => ['surf', 111 + 2 * i, { seconds: 12 + 2 * i, low: 180, high: 3600, tilt: 0.65, fizz: 0.3, quick: 7 }]),
    wash: each(3, (i) => ['surf', 121 + 2 * i, { seconds: 10 + 3 * i, low: 900, high: 5200, tilt: 0.3, fizz: 1.1, quick: 8 }]),
    // A length of a wave falling, the heavy and the light; the wash that is near; how the cove answers.
    heavy: each(8, (i) => ['fall', 201 + i, { big: 0.72 + 0.036 * i, spread: 0.3 + 0.05 * i, seconds: 5 }]),
    light: each(8, (i) => ['fall', 221 + i, { big: 0.1 + 0.044 * i, spread: 0.16 + 0.038 * i, seconds: 3 }]),
    fizz: each(3, (i) => ['surf', 121 + 2 * i, { seconds: 10 + 3 * i, low: 700, high: 8500, tilt: 0.35, fizz: 0.8, quick: 9 }]),
    cove: [['cove', 5]],
    // The sea all along the coast, which is never still.
    far: [['air', 131, { seconds: 23, low: 45, high: 330 }], ['air', 132, { seconds: 19, low: 55, high: 420 }]],
    air: [['air', 21, { seconds: 19, low: 160, high: 620 }], ['air', 22, { seconds: 23, low: 190, high: 760 }]],
    rustle: [['air', 23, { low: 1800, high: 5200 }]],
    rains: [['drizzle', 31, { seconds: 17 }], ['drizzle', 32, { seconds: 19 }], ['rainfall', 33, { on: 'grass' }], ['rainfall', 34, { on: 'puddle', hard: 0.3, seconds: 13 }]],
    pours: [['rainfall', 36, { on: 'grass', hard: 1, seconds: 11 }], ['rainfall', 37, { on: 'puddle', hard: 1, seconds: 13 }]],
    ...Object.fromEntries(CALLERS.map((kind, k) => [kind, each(4, (i) => ['song', kind, 50 * k + i + 1001])])),
    glen: [['glen', 5]],
};
