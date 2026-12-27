// parts.js — what the halt is made of as its page loads: its parts in their
// order (loading.js), and its sounds (choir.js).

/** The parts in the order they are made: what is said of each, and how much of the work it is. */
export const PARTS = {
    land: ['rolling out the fields', 1.6], ground: ['laying the ballast', 1.4], grass: ['sowing the grass', 1.6], birches: ['putting the birches in leaf', 0.7], hedges: ['laying the hedges', 0.9],
    line: ['joining the rails', 0.8], halt: ['building the halt', 0.9], car: ['bringing up the railcar', 0.7], polish: ['painting it all', 0.5],
    sky: ['raising the clouds', 0.5], sound: ['listening', 0.7], light: ['lighting the lamps', 0.6],
};

const each = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
/** Its sounds. (The loops are of unlike lengths.) */
export const SOUNDS = {
    idle: [['engine', 201, { turns: 9, load: 0.05, seconds: 6 }]],
    pull: [['engine', 202, { turns: 18, load: 0.9, seconds: 5 }]],
    roll: [['rolling', 203], ['rolling', 204, { seconds: 7 }]],
    joint: each(6, (i) => ['joint', 211 + i]),
    brakes: [['brakes', 221]],
    sigh: each(2, (i) => ['air_out', 223 + i, { seconds: 2.0 + 0.5 * i, hz: 3000 + 900 * i }]),
    open: [['door', 226]], shut: [['door', 227, true]],
    horn: [['horn', 228]], ding: [['ding', 231], ['ding', 232]],
    drum: [['drumming', 241], ['drumming', 242, { seconds: 11, drops: 420 }]],
    slates: [['drumming', 243, { seconds: 12, drops: 900, low: 500, high: 3200, long: 0.004 }]],
    gutter: [['brook', 244, { big: 0, stones: 0.8, seconds: 11 }]],
    eaves: [['dripping', 245, { seconds: 19, drops: 14 }], ['dripping', 246, { seconds: 21, drops: 10 }]],
    wires: [['wires', 247]], step: [['step', 251], ['step', 252]], hum: [['lamp_hum', 253]],
    // Off over the fields; on the platform and in its puddles; and all of it coming down hard.
    rains: [['drizzle', 31, { seconds: 17 }], ['drizzle', 32, { seconds: 19 }], ['rainfall', 33, { on: 'tarmac', hard: 0.4 }], ['rainfall', 34, { on: 'puddle', hard: 0.3, seconds: 13 }]],
    pours: [['rainfall', 36, { on: 'gravel', hard: 1, seconds: 11 }], ['rainfall', 37, { on: 'tarmac', hard: 1, seconds: 13 }]],
    air: [['air', 21, { seconds: 19, low: 160, high: 620 }], ['air', 22, { seconds: 23, low: 190, high: 760 }]],
    rustle: [['air', 23, { low: 1800, high: 5200 }]],
    crowns: [['leafage', 41, { seconds: 17 }], ['leafage', 43, { seconds: 19 }]],
    ...Object.fromEntries(['robin', 'blackbird', 'wren', 'owl', 'cow', 'jackdaw'].map((kind, k) => [kind, each(4, (i) => ['song', kind, 50 * k + i + 3001])])),
    glen: [['glen', 5]],
};
