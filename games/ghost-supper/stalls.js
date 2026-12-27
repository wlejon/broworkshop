// stalls.js — what there is on the street: tastes, stalls, guests and charms. Plain
// data, and what a stall is worth where it stands.

/** Four tastes. Each guest craves one of them: a dish of it fills twice. */
export const BROTH = 0, GRILL = 1, SWEET = 2, TEA = 3;
export const TASTES = ['Broth', 'Grill', 'Sweet', 'Tea'];
/** Columns of each one's stretch of the street, and its plots: two in every column, above and below. */
export const COLS = 4, PLOTS = COLS * 2;
/** How much a stall of level 1, 2 and 3 is of the first: three alike make the next. */
export const POWER = [0, 1, 2.4, 5.8];

/**
 * `food` a dish, one `every` so many frames, to guests no more than `reach` columns away.
 * `all`: to everybody in reach at once; `most`: to the hungriest; else to who is nearest the lanterns.
 */
export const STALLS = [
    { id: 'ladle', name: 'Ladle', taste: BROTH, cost: 1, food: 5, every: 30, reach: 1.1, says: 'a bowl every half second' },
    { id: 'kettle', name: 'Kettle', taste: BROTH, cost: 2, food: 5.5, every: 45, reach: 0.9, all: true, says: 'serves everybody near it at once' },
    { id: 'cauldron', name: 'Cauldron', taste: BROTH, cost: 3, food: 50, every: 120, reach: 2.1, most: true, says: 'a great bowl for the hungriest, every two seconds' },
    { id: 'skewer', name: 'Skewers', taste: GRILL, cost: 1, food: 6, every: 42, reach: 2.1, says: 'reaches two plots to each side' },
    { id: 'griddle', name: 'Griddle', taste: GRILL, cost: 2, food: 14, every: 34, reach: 0.6, says: 'very filling, but only right in front of it' },
    { id: 'smoker', name: 'Smoker', taste: GRILL, cost: 3, food: 7, every: 40, reach: 1.7, all: true, says: 'serves everybody, up to two plots away' },
    { id: 'bun', name: 'Bun basket', taste: SWEET, cost: 1, food: 5, every: 34, reach: 1.1, pays: 1, says: 'whoever it fills up leaves a coin, three a night at most' },
    { id: 'syrup', name: 'Syrup', taste: SWEET, cost: 2, food: 7, every: 40, reach: 1.1, slows: 0.4, says: 'sticky: its guests walk slower' },
    { id: 'fortune', name: 'Fortune cakes', taste: SWEET, cost: 3, food: 14, every: 40, reach: 1.6, grows: 0.08, says: 'on every night it fills somebody up it gets better for good, until it is twice as good' },
    { id: 'cup', name: 'Teacups', taste: TEA, cost: 1, food: 3, every: 36, reach: 1.1, helps: 0.2, says: 'the stalls beside it serve faster' },
    { id: 'infuser', name: 'Infuser', taste: TEA, cost: 2, food: 6, every: 45, reach: 1.6, opens: 0.3, says: 'who has drunk here gets more out of every dish for a while' },
    { id: 'moon', name: 'Moon tea', taste: TEA, cost: 3, food: 30, every: 120, reach: 1.1, back: 1, says: 'its guest dreams, and wakes up a plot further back' },
];

/** `need`: how much fills one on the first night; `pace`: of the usual; `out`: how many lanterns one blows out when hungry. */
export const WALKER = 0, WISP = 1, GLUTTON = 2, VEILED = 3, PICKY = 4, ABBOT = 5, BRIDE = 6, JUDGE = 7;
export const GUESTS = [
    { name: 'Wanderer', need: 20, pace: 1, out: 1, says: 'just hungry' },
    { name: 'Wisp', need: 9, pace: 1.6, out: 1, says: 'small and quick' },
    { name: 'Glutton', need: 62, pace: 0.7, out: 2, says: 'slow, and hard to fill' },
    { name: 'Veiled one', need: 17, pace: 1, out: 1, shy: 0.6, says: 'takes only what is right in front of it' },
    { name: 'Picky one', need: 13, pace: 1, out: 1, picky: true, says: 'eats nothing but what it craves' },
    { name: 'The Abbot', need: 170, pace: 0.62, out: 4, great: true, hush: 110, says: 'stalls fall silent for a moment as he goes by' },
    { name: 'The Bride', need: 190, pace: 0.62, out: 4, great: true, changes: true, says: 'craves something else at every plot' },
    { name: 'The Judge', need: 350, pace: 0.8, out: 6, great: true, tires: true, turns: true, says: 'walks there and back, and turns round half as full as he was; the same taste twice running fills him only half' },
];

/** One of three for each, after every great guest. */
export const CHARMS = [
    { id: 'long', name: 'Long counters', says: 'your stalls reach half a plot further' },
    { id: 'rows', name: 'Good neighbours', says: 'stalls of one taste side by side help each other twice as much' },
    { id: 'purse', name: 'A patron', says: 'two coins more every night' },
    { id: 'fresh', name: 'The early market', says: 'your first new offers each night cost nothing' },
    { id: 'place', name: 'A word with the warden', says: 'one more place at once, for nothing' },
    { id: 'buns', name: 'Warm buns', says: 'three more buns to throw each night, and they fill twice' },
    { id: 'twins', name: 'An old recipe', says: 'two more of your best stall, at its first level' },
    { id: 'brisk', name: 'Quick hands', says: 'your stalls serve an eighth faster' },
    { id: 'saver', name: 'The strongbox', says: 'saved coins bear up to eight, not five' },
    { id: 'tables', name: 'Festive tables', says: 'stalls of a full table also serve a quarter faster' },
    { id: 'crave', name: 'Fine noses', says: 'what a guest craves fills two and a half times, not twice' },
    { id: 'lamp', name: 'Lamp oil', says: 'two lanterns are lit again' },
];

/** The plots beside plot (col, side): left, right, and across the street. */
export const beside = (stalls, o) => stalls.filter((q) => (q.side === o.side && Math.abs(q.col - o.col) === 1) || (q.col === o.col && q.side !== o.side));
/** So much more a dish of a full table fills whoever does not crave it. */
export const TABLE = 1.6;
/** Whether o is one of four stalls of four tastes on two neighbouring columns: a full table. */
export function tabled(stalls, o) {
    for (const a of [o.col - 1, o.col]) { const four = stalls.filter((q) => q.col === a || q.col === a + 1); if (four.length === 4 && new Set(four.map((q) => STALLS[q.kind].taste)).size === 4) return true; }
    return false;
}
/** What stall o does where it stands, once every neighbour is counted: { food, every, reach, table, row, helped }. `charms`: those of whose it is. */
export function worth(stalls, o, charms = []) {
    const k = STALLS[o.kind], near = beside(stalls, o), has = (id) => charms.includes(id), table = tabled(stalls, o);
    const row = near.filter((q) => STALLS[q.kind].taste === k.taste).length, helped = near.reduce((a, q) => a + (STALLS[q.kind].helps || 0) * [0, 1, 1.5, 2.2][q.level], 0);
    const quick = 1 + helped + (has('brisk') ? 0.125 : 0) + (table && has('tables') ? 0.25 : 0);
    return { food: k.food * POWER[o.level] * (1 + row * (has('rows') ? 0.4 : 0.2)) * (1 + (o.grown || 0)), every: Math.max(6, Math.round(k.every / quick)), reach: k.reach + (has('long') ? 0.5 : 0), table, row, helped, crave: has('crave') ? 2.5 : 2 };
}
