// parts.js — what the room is made of as its page loads: its parts in their
// order (loading.js), and its sounds (choir.js).

/** The parts in the order they are made: what is said of each, and how much of the work it is. */
export const PARTS = {
    shell: ['opening the shutters', 0.6], bench: ['laying out the tools', 1], clocks: ['winding the clocks', 1.4], stove: ['making up the stove', 0.5], polish: ['polishing the brass', 1.6],
    sound: ['listening', 0.7], light: ['letting the light in', 0.6],
};

const each = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
/** Ticks and tocks of a kind of clock, by turns: even ones tick. */
const beats = (kind, seed) => each(6, (i) => ['tick', seed + i, kind, i % 2 === 1]);

/** Its sounds. */
export const SOUNDS = {
    great: beats('great', 301), deep: beats('deep', 311), plain: beats('plain', 321), light: beats('light', 331), stone: beats('stone', 341), skeleton: beats('skeleton', 351),
    watch: each(4, (i) => ['ticking', 361 + i]),
    bell: each(2, (i) => ['bell', 371 + i]), gong: each(2, (i) => ['gong', 381 + i]), cuckoo: each(2, (i) => ['cuckoo', 391 + i]), wire: each(2, (i) => ['wire', 395 + i]),
    // The striking trains of the long case, the cuckoo and the mantel clock: running, and their single sounds.
    ...Object.fromEntries(['great', 'light', 'stone'].flatMap((kind, k) => [
        [`whirr_${kind}`, [['whirr', 461 + k, kind]]],
        ...['warn', 'lift', 'lock'].map((what, j) => [`${what}_${kind}`, each(2, (i) => ['clack', 470 + 10 * k + 2 * j + i, kind, what])]),
    ])),
    door: each(2, (i) => ['clack', 500 + i, 'light', 'door']),
    lane: [['lane', 401]], creak: each(4, (i) => ['creak', 411 + i]),
    bird: each(4, (i) => ['song', 'robin', 421 + i]),
    chamber: [['chamber', 431]],
    // The stove, the kettle on it, and the cat.
    blaze: [['blaze', 451, { seconds: 19 }]], crackle: [['crackle', 452, { seconds: 29, ticks: 2.4 }]], simmer: [['simmer', 453]], purr: [['purr', 454]], ping: each(5, (i) => ['ping', 455 + i]),
    // The rain: in the lane, on the panes, and down the pipe by the window.
    downs: [['hush', 441], ['patter', 442, { drops: 5000, bright: 0.2 }]],
    panes: [['taps', 443], ['taps', 444, { seconds: 17, drops: 46 }]],
    pipe: [['flow', 445, { seconds: 11, eddies: 9, low: 420, high: 1900, tilt: 0.8, quick: 4, q: 2.4 }]],
};
