// parts.js — what the creek is made of as its page loads: its parts in their
// order (loading.js), and its sounds (choir.js).
import { random } from "/lib/nature/noise.js";

/** The parts in the order they are made: what is said of each, and how much of the work it is. */
export const PARTS = {
    land: ['laying the bed', 1.4], stones: ['gathering stones', 2.3], trees: ['growing the trees', 2.1], birches: ['putting the birches in leaf', 0.7], grass: ['sowing the grass', 2.9], herbs: ['and the flowers', 0.2],
    log: ['bringing down a tree', 1.2], water: ['letting the water in', 0.6], sky: ['raising the clouds', 0.4], birds: ['waking the birds', 0.2], deer: ['calling the deer', 1.6],
    leaves: ['letting the leaves go', 0.2], sound: ['listening', 0.7], light: ['waiting for the light', 0.6],
};

/** Those who sing or call, four songs each. */
const SINGERS = ['willowWarbler', 'chaffinch', 'wren', 'blackbird', 'robin', 'owl', 'swallow', 'buzzard', 'dipper', 'heron', 'goldfinch', 'hind', 'goose', 'stag'];
const CRICKETS = 9;

const rnd = random(4200), each = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
/** Its sounds. (The loops are of unlike lengths.) */
export const SOUNDS = {
    // Runs, riffles and a pool's lip; and the small chutes round the boulders.
    run: [[0.7, 0.25], [0.45, 0.6], [0.6, 0.4], [0.3, 0.75]].map(([big, stones], i) => ['brook', 13 + i, { big, stones, seconds: 13 + 2 * i }]),
    round: [[0.35, 0.95], [0.15, 0.85], [0.5, 1]].map(([big, stones], i) => ['brook', 71 + i, { big, stones, seconds: 11 + 2 * i }]),
    crowns: [41, 43, 45].map((seed, i) => ['leafage', seed, { seconds: 17 + 2 * i }]),
    dripping: [51, 52, 53].map((seed, i) => ['dripping', seed, { seconds: 19 + 2 * i }]),
    rains: [['drizzle', 31, { seconds: 17 }], ['drizzle', 32, { seconds: 19 }], ['rainfall', 33, { on: 'grass' }], ['rainfall', 34, { on: 'gravel', hard: 0.3, seconds: 13 }], ['rainfall', 35, { on: 'grass', hard: 0.3, seconds: 11 }]],
    pours: [['rainfall', 36, { on: 'grass', hard: 1, seconds: 11 }], ['rainfall', 37, { on: 'gravel', hard: 1, seconds: 13 }]],
    dull: [['air', 21, { seconds: 19, low: 160, high: 620 }], ['air', 22, { seconds: 23, low: 190, high: 760 }]],
    bright: [['air', 24, { seconds: 21, low: 320, high: 1700 }], ['air', 25, { seconds: 17, low: 380, high: 2100 }]],
    rustle: [['air', 23, { low: 1800, high: 5200 }]],
    embers: [['blaze', 61, { seconds: 23 }], ['crackle', 62, { seconds: 31, ticks: 5 }], ['crackle', 63, { seconds: 27, ticks: 15 }]],
    hiss: [['air', 64, { seconds: 11, low: 3200, high: 7000 }]],
    crickets: each(CRICKETS, (i) => ['cricket', 300 + i, { hz: 4200 + 700 * rnd(), chirps: 1.9 + 0.8 * rnd() }]),
    ...Object.fromEntries(SINGERS.map((kind, k) => [kind, each(4, (i) => ['song', kind, 50 * k + i + 1])])),
    cracks: each(6, (i) => ['crack', 71 + i]),
    plashes: each(4, (i) => ['plash', 81 + i]),
    glen: [['glen', 5]],
};
