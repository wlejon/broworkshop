// hash.js — the sums that "What a hash map does" speaks of. Its hash function is the simplest there is: the letters' numbers added up.

export const sumOf = (name) => [...name].reduce((s, c) => s + c.charCodeAt(0), 0);
export const boxOf = (name, boxes) => sumOf(name) % boxes;
/** Where each of the four stands in a map with so many boxes. */
export const PEOPLE = ['Ada', 'Ben', 'Cleo', 'Gus'];

/** How many names are looked at on average to find one of `n` in a list that is read from the top. */
export const looksInList = (n) => (n + 1) / 2;
/** And in a map that has at least as many boxes as names, a power of two of them: the name itself, and half of those that share its box. */
export function looksInMap(n) {
    const boxes = 2 ** Math.ceil(Math.log2(n));
    return 1 + (n - 1) / (2 * boxes);
}
