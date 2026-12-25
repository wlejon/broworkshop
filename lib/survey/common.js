// lib/survey/common.js: what the whole library shares: its error, and words for
// numbers and lists.

/** What the library throws: `message` says what is wrong, `faults` lists every fault there is. */
export class SurveyError extends Error {
    constructor(why, faults = [why]) { super(`survey: ${why}`); this.name = 'SurveyError'; this.why = why; this.faults = faults; }
}
export const fail = (why, faults) => { throw new SurveyError(why, faults); };

/** The answer "Don't know" or "Does not apply" of a scale, a grid or a number. */
export const NONE = '(none)';
/** How an answer in the person's own words is named in a table or a condition. */
export const OTHER = '(other)';

export const clean = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();
export const same = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();
export const esc = (text) => String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const listed = (list, word = 'and') => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} ${word} ${list[list.length - 1]}`);
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const round = (x, digits = 0) => { const f = 10 ** digits; return Math.round(x * f) / f; };
/** A share as a percentage without a digit that is not known: whole ones, unless told. */
export const percent = (x, digits = 0) => `${round(x * 100, digits)}%`;
export const sum = (list) => list.reduce((a, b) => a + b, 0);
export const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const short = (text, most = 60) => { const t = clean(text); return t.length <= most ? t : `${t.slice(0, most - 3).replace(/\s+\S*$/, '')}...`; };

/** A number made of a text, always the same: what seeds a question's design. */
export function hash(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    return h >>> 0;
}
