// lib/stats/answer.js — what every question gives back: a sentence first, then
// the numbers, what the method takes for granted and whether the data give it,
// and a figure.

import { errorbar, figure, rule } from '/lib/figure/index.js';
import { evaluate } from '/lib/frame/compile.js';
import { expr } from '/lib/frame/expr.js';
import { frame } from '/lib/frame/index.js';
import { decimals, list, num, pText, plural } from '/lib/report/words.js';

export { decimals, list, num, pText, plural };

/** Why a question is not answered: the data do not fit it. `anyway: true` in the options answers where that is possible. */
export class Refusal extends Error { constructor(why) { super(`stats: ${why}`); this.name = 'Refusal'; this.why = why; } }
export const refuse = (why) => { throw new Refusal(why); };

export const SURE = 0.05;
export const percentOf = (level) => `${Number((100 * level).toPrecision(4))}%`;
/** A number of an estimate that is sure to within `half`. */
export const sure = (x, half) => num(x, decimals(half));
export const span = (low, high, d = decimals((high - low) / 2)) => `${num(low, d)} to ${num(high, d)}`;
const SIZES = ['very small', 'small', 'medium', 'large'];
/** Cohen's words for an effect, by the three edges between them. */
export const sizeOf = (x, edges) => SIZES[edges.filter((e) => Math.abs(x) >= e).length];

/** Something a method takes for granted: `holds` true, false, or null where the data cannot tell. */
export const granted = (what, holds, text) => ({ what, holds, text });

export class Answer {
    /**
     * `sentence`, `p`, `clear` (p under 0.05), `estimate low high level`, `effect`
     * `{ name, value, low, high, text }`, `assumptions` (granted), `cautions` (texts),
     * `method`, `n`, and what each question has beside them. `draw(options)` makes the figure.
     */
    constructor({ draw, check = null, ...fields }) {
        Object.assign(this, { cautions: [], assumptions: [], ...fields });
        if (this.clear === undefined) this.clear = this.p < SURE;
        Object.defineProperty(this, 'draw_', { value: draw }); Object.defineProperty(this, 'check_', { value: check });
    }
    /** Its figure; `options` go over lib/figure's spec. */
    figure(options = {}) { return this.draw_({ alt: this.sentence, ...options }); }
    /** Of a model: how its errors lie. */
    diagnostics(options = {}) { if (!this.check_) throw new Error('stats: only models have diagnostics'); return this.check_(options); }
    get text() {
        const mark = (h) => (h === true ? 'holds' : h === false ? 'DOUBTFUL' : 'not to be seen in the data');
        return [this.sentence, this.effect && this.effect.text, ...this.cautions.map((c) => `! ${c}`), `Method: ${this.method}`, ...this.assumptions.map((a) => `- ${a.what}: ${mark(a.holds)}${a.text ? ` (${a.text})` : ''}`), this.table].filter(Boolean).join('\n');
    }
    toString() { return this.text; }
}

/** Estimates with their intervals, one under the other: rows of `{ name, value, low, high }`. */
export function intervals(rows, { label, at = 0, scale = 'linear' }, options) {
    return figure(rows, { x: { value: 'value', label, ...(scale === 'linear' ? {} : { type: scale }) }, y: { value: 'name', label: '', domain: rows.map((r) => r.name) }, marks: [rule({ x: at }), errorbar({ x1: 'low', x2: 'high' })], height: Math.min(640, 110 + 40 * Math.max(2, rows.length)), ...options });
}

/** A column or an expression of one: `{ column, name }`. */
export function columnOf(t, text) {
    const name = text.trim();
    return { name: name.replace(/^`|`$/g, ''), column: evaluate(expr(name), t.columns, t.rowCount) };
}
/** 'value ~ group' of a table. */
export function twoSides(data, formula) {
    const t = frame(data).table(), m = /^([^~]+)~([^~]+)$/.exec(formula || '');
    if (!m) throw new Error(`stats: say 'value ~ group', not "${formula}"`);
    return { t, value: columnOf(t, m[1]), by: columnOf(t, m[2]) };
}
export const isNumbers = (c) => c.type === 'f64' || c.type === 'f32' || c.type === 'i32';
export const inWords = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v));
