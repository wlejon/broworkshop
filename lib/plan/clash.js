// lib/plan/clash.js: which rules cannot hold together. Rules are rows of a linear program; when
// even fractions of people cannot satisfy them, whole people cannot, and that is a proof. The rows
// that make it so are then thinned until each that is left is needed for the contradiction.

import { linear } from '/lib/model/num/linprog.js';

/** The rows that cannot hold, as linear says, or null when all can (in fractions). */
function wrong(rows) {
    if (!Object.keys(rows).length) return null;
    try { linear({ minimize: {}, subject: rows }); return null; } catch (e) {
        if (e.kind === 'infeasible') return e.detail.rows.length ? e.detail.rows : Object.keys(rows);
        // A program that does not settle proves nothing.
        if (e.kind === 'diverged' || e.kind === 'singular') return null;
        throw e;
    }
}

const only = (rows, names) => Object.fromEntries(names.map((n) => [n, rows[n]]));

/**
 * Names of rows that contradict each other, none of which can be left out of the contradiction; null
 * when none was found, which does not prove that there is an answer in whole numbers.
 * @param {Object<string, Array>} rows - as `subject` of lib/model's `linear`; unknowns are 0 or more
 * @param {{first?: Function}} [options] - `first(name)` is lower for rows that are rather left out
 */
export function clashOf(rows, { first = () => 0 } = {}) {
    let left = wrong(rows);
    if (!left) return null;
    // What linear names holds the contradiction, but for rounding; then all of them do.
    if (left.length < Object.keys(rows).length && !wrong(only(rows, left))) left = Object.keys(rows);
    for (const name of left.slice().sort((a, b) => first(a) - first(b))) {
        if (!left.includes(name)) continue;
        const rest = left.filter((n) => n !== name), still = wrong(only(rows, rest));
        if (still) left = wrong(only(rows, still)) ? still : rest;
    }
    return left;
}
