// sides.js — who plays with whom, for games in which one plays all together, or in
// two sides that each have a game of their own with the same beginning.

/** Ways to play: how many are on a side at least, and whether the people share one. */
export const TOGETHER = 0, ONE = 1, TWO = 2, ALLIES = 3;

/**
 * The seats of each side. `who`: the people, each with their seat `i`; `partners`: how
 * many computers go along where all play together. Returns one or two lists by seat, of
 * a person as given, `{ computer: true }`, or nothing. Both sides have as many.
 */
export function spread(who, mode, partners, seats = 4) {
    const sides = [Array(seats).fill(null), Array(seats).fill(null)], count = (side) => side.filter(Boolean).length;
    who.forEach((p, k) => { sides[mode === ONE || mode === TWO ? k % 2 : 0][p.i] = p; });
    const size = mode ? Math.max(mode === ONE ? 1 : 2, ...sides.map(count)) : Math.min(seats, count(sides[0]) + partners);
    for (const side of sides) for (let i = 0; i < seats && count(side) < size; i++) side[i] ??= { computer: true };
    return sides.slice(0, mode ? 2 : 1);
}
