// lib/elements/tire.js — loads that repeat, for what is worked out by formula: the same finish,
// certainty and straight line in logarithms as lib/strength/fatigue.js has for solids.

import { FINISH, SURVIVAL } from '../strength/fatigue.js';
import { need } from './say.js';

/** What size leaves of the endurance stress, by the diameter in mm that is strained. */
export const bySize = (d) => (d <= 2.79 ? 1 : d <= 51 ? Math.min(1, 1.24 * d ** -0.107) : 1.51 * Math.min(d, 254) ** -0.157);

/** The stress to and fro that a place of a part bears without end (or as often as its material's data say). */
export function endures(material, { finish = 'machined', survival = 0.99, size = 1 } = {}) {
    if (!material.endurance) throw new RangeError(`elements: no endurance is known of ${material.name}; give the material tensile and endurance: { stress, cycles, forever }`);
    const sure = SURVIVAL.find(([s]) => s === survival);
    if (!sure) throw new RangeError(`elements: survival is ${SURVIVAL.map(([s]) => s).join(', ')}, not ${survival}`);
    return Math.min(1, need(FINISH, finish, 'finish')(material.tensile)) * sure[1] * size * material.endurance.stress;
}

/** A swing about a mean as one to and fro about nothing (Goodman). */
export const reversed = (amplitude, mean, ultimate) => (amplitude === 0 ? 0 : mean >= ultimate ? Infinity : amplitude / (1 - Math.max(0, mean) / ultimate));

/** The stress to and fro borne for so many cycles, from what is borne at `at` of them. */
export function borneFor(cycles, ultimate, limit, { at = 1e6, forever = true } = {}) {
    if (cycles >= at && forever) return limit;
    const top = 0.9 * ultimate, slope = Math.log(top / limit) / Math.log(at / 1e3);
    return top * (Math.max(1e3, cycles) / 1e3) ** -slope;
}
/** And how many cycles a stress to and fro is borne. */
export function cyclesOf(stress, ultimate, limit, { at = 1e6, forever = true } = {}) {
    if (!(stress > 0) || (stress <= limit && forever)) return Infinity;
    if (stress === Infinity) return 0;
    const top = 0.9 * ultimate;
    return 1e3 * (top / stress) ** (Math.log(at / 1e3) / Math.log(top / limit));
}
