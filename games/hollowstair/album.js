// album.js — the places at home: one for every set there can be. The first of each to
// come home stays in its place for good. 28 runs of each kind, and 45 of one number.
import { numberOf, colourOf } from '/lib/together/table.js';

/** Which place a set takes: 0 to 156. */
export function placeOf(ids) {
    const n = ids.map(numberOf), low = Math.min(...n), kinds = ids.map(colourOf);
    if (n.every((v) => v === low)) return 112 + (low - 1) * 5 + (ids.length === 4 ? 4 : [0, 1, 2, 3].find((c) => !kinds.includes(c)));
    // Runs of three begin at 1 to 7, of four at 1 to 6, and so on.
    let at = 0;
    for (let len = 3; len < ids.length; len++) at += 10 - len;
    return kinds[0] * 28 + at + low - 1;
}
export const PLACES = 157;
/** What stands in a place: `kinds` and `numbers`. */
export function setOf(place) {
    if (place >= 112) { const n = Math.floor((place - 112) / 5) + 1, out = (place - 112) % 5; return { kinds: [0, 1, 2, 3].filter((c) => c !== out), numbers: [n] }; }
    let at = place % 28, len = 3;
    while (at >= 10 - len) { at -= 10 - len; len++; }
    return { kinds: [Math.floor(place / 28)], numbers: Array.from({ length: len }, (_, i) => at + 1 + i) };
}
/** Light everybody begins with, for what the best home of the party holds. */
export const glow = (album) => Math.floor(album.length / 8) * 2;
