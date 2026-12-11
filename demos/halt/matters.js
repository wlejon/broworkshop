// matters.js — what things at the halt are made of, by stuff.bk's numbers.
export const OF = {
    tar: 0, coping: 1, white: 2, brick: 3, cream: 4, green: 5, slate: 6, rail: 7, sleeper: 8, iron: 9, zinc: 10, oak: 11, concrete: 12, red: 13,
    livery: 14, under: 15, lining: 16, moquette: 17, lit: 18, ceiling: 19, lino: 20, chrome: 21, carRoof: 22, yellow: 23, wheel: 24, earth: 25, black: 26, wood: 27, light: 28, wash: 29, pane: 30, night: 31, line: 32, strand: 33, ember: 34,
};
/** How many times over the lamps give the light (cd) each is built with: day.js brings the night's up by far more, and they are to outshine it. */
export const POWER = 6;
/** What the `lit` pieces shine, by their own number: a lens is dark till its node's `glow` is up. */
export const SHINES = { warm: 0.05, red: 0.15, green: 0.25, amber: 0.35, white: 0.45, pale: 0.55 };
