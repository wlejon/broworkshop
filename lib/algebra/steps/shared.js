// lib/algebra/steps/shared.js: what the lists of steps have in common.
//
// A step is { tex, why, check }: a line of working as TeX, the reason for it in words, and how
// far the line itself was checked ({ status, how }, or null where it only says what was put).

import { sym, symbolsOf } from '../core.js';
import { toTex } from '../print.js';
import { isSame, verdict } from '../simplify.js';

export const T = toTex;
/** In brackets where it stands in a product. */
export const P = (e) => (e.k === 'add' || T(e)[0] === '-' ? `\\left(${T(e)}\\right)` : T(e));
export const guard = (f) => { try { return f(); } catch (error) { if (error instanceof RangeError || error instanceof TypeError) return null; throw error; } };
export const same = (a, b, what) => guard(() => verdict(isSame(a, b), what)) || { status: 'unchecked', how: 'it could not be decided' };
export const proved = (how) => ({ status: 'proved', how });
export const equals = (a, b) => `${T(a)} = ${T(b)}`;
export const implies = ' \\quad\\Rightarrow\\quad ';
export const or = ' \\quad\\text{or}\\quad ';

/** A list to write on: `line(tex, why, check)`. */
export class Lines {
    constructor() { this.steps = []; }
    line(tex, why, check = null) { this.steps.push({ tex, why, check }); return this; }
    /** Another list of steps, put in here. */
    all(steps) { this.steps.push(...steps); return this; }
}
/** A letter of these that stands in none of the expressions, for a new variable. */
export function letter(list, wanted) {
    const used = new Set(list.flatMap((e) => [...symbolsOf(e)].map((s) => s.name)));
    return sym([...wanted, 't', 's', 'w', 'q', 'z', 'k'].find((n) => !used.has(n)) || 'xi');
}
