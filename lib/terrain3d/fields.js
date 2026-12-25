// fields.js: where fields and their hedges are. shaders/fields.bk is the same in the
// ground's shader, number for number, so that trees stand on the hedges that are painted.

import { chance } from './plots.js';

const mix = (a, b, t) => a + (b - a) * t;

/** Smooth noise from 0 to 1, a grain to each whole number. */
export function noise(x, y, k) {
    const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, s = f * f * (3 - 2 * f), t = g * g * (3 - 2 * g);
    return mix(mix(chance(i, j, k), chance(i + 1, j, k), s), mix(chance(i, j + 1, k), chance(i + 1, j + 1, k), s), t);
}

/**
 * The parcel at x and z, about `size` metres wide, of the kind `k`: [its own number, metres
 * to its nearest border, that border's number, metres across its rows].
 */
export function parcel(x, z, size, k) {
    const tx = (0.921 * x + 0.389 * z) / size, ty = (0.921 * z - 0.389 * x) / size;
    const qx = tx + 1.1 * (noise(tx / 4.3, ty / 4.3, k) - 0.5), qy = ty + 1.1 * (noise(tx / 4.3, ty / 4.3, k + 1) - 0.5);
    // Strips, cut across at places of their own, some pieces halved.
    const j = Math.floor(qy), f = qy - j, wide = 0.8 + 0.9 * chance(j, 0, k + 2), u = qx / wide + 17 * chance(j, 0, k + 3), cut = (n) => n + 0.5 * (chance(n, j, k + 4) - 0.5);
    let i = Math.floor(u);
    if (u < cut(i)) i--;
    else if (u >= cut(i + 1)) i++;
    const halved = chance(i, j, k + 6) < 0.45, at = 0.35 + 0.3 * chance(i, j, k + 5), part = i * 2 + (halved && f > at ? 1 : 0);
    let edge = (u - cut(i)) * wide, key = chance(i, j, k + 7);
    const right = (cut(i + 1) - u) * wide;
    if (right < edge) { edge = right; key = chance(i + 1, j, k + 7); }
    if (f < edge) { edge = f; key = chance(j, 5, k + 8); }
    if (1 - f < edge) { edge = 1 - f; key = chance(j + 1, 5, k + 8); }
    if (halved && Math.abs(f - at) < edge) { edge = Math.abs(f - at); key = 0; }
    return [chance(part, j, k + 9), edge * size, key, (chance(part, j, k + 10) < 0.5 ? qx : qy) * size];
}

/** How far the land about a place is tilled, 0 to 1; between lie commons. */
export function farmed(x, z) {
    const t = Math.max(0, Math.min(1, (noise(x / 2600, z / 2600, 40) - 0.24) / 0.16));
    return t * t * (3 - 2 * t);
}

/** Metres along a field, and the least number of a border with a hedge on it. */
export const FIELD = 190, HEDGED = 0.35;
