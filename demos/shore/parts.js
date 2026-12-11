// parts.js — what the shore is made of as its page loads: its parts in their
// order (loading.js), and its sounds (choir.js).

/** The parts in the order they are made: what is said of each, and how much of the work it is. */
export const PARTS = {
    land: ['raising the headlands', 1.6], sea: ['letting the sea in', 0.8], ground: ['laying the sand', 1.2],
    sky: ['raising the clouds', 0.4], sound: ['listening', 0.7], light: ['waiting for the light', 0.6],
};

/** Its sounds. (The loops are of unlike lengths.) */
export const SOUNDS = {
    air: [['air', 21, { seconds: 19, low: 160, high: 620 }], ['air', 22, { seconds: 23, low: 190, high: 760 }]],
};
