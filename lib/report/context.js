// lib/report/context.js — what every question is answered with: the table, how
// its columns are called, how the data came about, and what a finding is.

import { frame } from '/lib/frame/index.js';
import { cap, low, num, plural } from './words.js';

const KNOWN = ['label', 'unit', 'better', 'more', 'less', 'words'];

export class Context {
    constructor(data, { columns = {}, design = 'observed', subject = null, rows = 'row' } = {}) {
        // `rows` is what one row is, such as 'visit'.
        if (design !== 'observed' && !(design && typeof design.randomised === 'string')) throw new Error('report: design is \'observed\', or { randomised: column } for the column whose groups were drawn by lot');
        this.table = frame(data).table(); this.given = columns; this.chance = design.randomised || null; this.subject = subject; this.rowName = rows;
        for (const name in columns) {
            this.table.column(name);
            for (const k in columns[name]) if (!KNOWN.includes(k)) throw new Error(`report: a column has no "${k}"; there are ${KNOWN.join(', ')}`);
            if (![undefined, 'higher', 'lower'].includes(columns[name].better)) throw new Error(`report: better is 'higher' or 'lower', not "${columns[name].better}"`);
        }
        if (subject) this.table.column(subject);
        if (this.chance) this.table.column(this.chance);
    }

    /** How a column is called: `{ name, label, said, unit, axis, ... }`; `said` is the label inside a sentence. */
    column(name) {
        const c = this.table.column(name), g = this.given[name] || {}, label = g.label || cap(String(name).replace(/_/g, ' '));
        return { name, type: c.type, day: c.day, column: c, better: null, more: [], less: [], words: [], ...g, label, said: low(label), unit: g.unit || null, axis: g.unit ? `${label} (${g.unit})` : label };
    }

    numbers(name) {
        const c = this.table.column(name);
        if (c.type === 'string' || c.type === 'date') throw new Error(`report: "${name}" holds ${c.type === 'date' ? 'dates' : 'text'}, and this question needs numbers`);
        return c.toFloat64();
    }

    /** `rows` as a count of them by their own name: "412 patients". */
    count(n, w) { if (w) w.keep(n); return plural(n, this.rowName); }

    /** The places of each group of `by`: `{ groups: [{ name, at }], dropped }`, without rows for which `ok` is false. */
    split(by, ok, order) {
        const c = this.table.column(by), n = this.table.rowCount, map = new Map();
        let dropped = 0;
        for (let i = 0; i < n; i++) {
            if (c.isNull(i) || !ok(i)) { dropped++; continue; }
            const v = c.type === 'date' ? c.get(i).toISOString().slice(0, 10) : String(c.get(i));
            if (!map.has(v)) map.set(v, []);
            map.get(v).push(i);
        }
        // "left: yes" says more in a sentence than "true".
        const said = this.column(by).said, named = (k) => (c.type === 'bool' ? `${said}: ${k === 'true' ? 'yes' : 'no'}` : k);
        let groups = [...map].map(([name, at]) => ({ name: named(name), at }));
        if (order) {
            for (const k of order) if (!map.has(String(k))) throw new Error(`report: "${by}" has no "${k}"; there are ${[...map.keys()].slice(0, 12).join(', ')}`);
            groups = order.map((k) => ({ name: named(String(k)), at: map.get(String(k)) }));
        }
        if (groups.length < 2) throw new Error(`report: "${by}" has ${groups.length === 1 ? 'one group' : 'no groups'} with values; there is nothing to compare`);
        if (groups.length > 20) throw new Error(`report: "${by}" has ${groups.length} groups; join them, or name up to 20 with \`order\``);
        return { groups, dropped };
    }

    /** What to say of rows that belong together, for a question that takes each for itself: a caution, or null. */
    repeats(at) {
        if (!this.subject) return null;
        const c = this.table.column(this.subject), seen = new Set();
        for (const i of at) seen.add(c.get(i));
        return seen.size < at.length ? { fault: 'repeats', severity: 'warning', text: `The ${num(at.length)} rows come from ${plural(seen.size, low(this.column(this.subject).label))}. Rows of one are alike, so the interval is narrower than it should be.` } : null;
    }
}

/** A caution for rows without a value, when they are many enough to matter. */
export function missing(dropped, all) {
    if (!dropped) return null;
    const share = dropped / all, text = `${plural(dropped, 'row')} of ${num(all)} had something missing and ${dropped === 1 ? 'is' : 'are'} left out.`;
    return { fault: 'missing', severity: share > 0.2 ? 'warning' : 'note', text: share > 0.05 ? `${text} If they differ from the rest, the answer is off by that.` : text };
}

export const caution = (fault, severity, text) => ({ fault, severity, text });

/**
 * One question answered. The numbers are there at once; `settle` is called when
 * all questions of a report are answered, since how sure one is depends on how
 * many were asked, and only then has it its words.
 */
export class Finding {
    constructor(kind, q, fields) {
        this.kind = kind; this.asked = q; this.id = q.id || null; this.question = q.question || fields.question;
        this.p = null; this.adjusted = null; this.clear = null; this.cautions = []; this.method = []; this.groups = []; this.pairs = [];
        Object.assign(this, fields);
        this.cautions = this.cautions.filter(Boolean);
    }
    settle(adjusted, tests) {
        this.adjusted = adjusted; this.tests = tests;
        this.clear = adjusted === null ? null : adjusted < 0.05;
        // It would have passed had it been the only question.
        this.alone = this.clear === false && this.p < 0.05;
        const told = this.tell(this);
        this.sentence = told.sentence + (this.alone ? ` By itself this would pass for clear; among the ${tests} tests of this report it does not.` : '');
        this.headline = this.asked.headline || told.headline;
        if (this.alone) this.writer.keep(tests);
        this.table = this.lay(this.writer);
        return this;
    }
    /** The figure, made when it is first asked for. */
    get figure() { return this._figure || (this._figure = this.draw({ size: { width: 672, height: 340, text: 11.5, size: 2.8, line: 1.6, least: 8 } })); }
    /** Whether two groups are clearly apart, and by how much: `{ value, low, high, clear }`, the first less the second. */
    between(a, b) {
        const p = this.pairs.find((q) => (q.a === a && q.b === b) || (q.a === b && q.b === a));
        if (!p) return null;
        const s = p.a === a ? 1 : -1, ends = [s * p.low, s * p.high].sort((x, y) => x - y);
        return { value: s * p.value, low: ends[0], high: ends[1], p: p.p, clear: !!this.clear && (this.pairs.length === 1 || p.p < 0.05) };
    }
    toJSON() {
        const { kind, id, question, headline, sentence, estimate, low, high, p, adjusted, clear, n } = this;
        return { kind, id, question, headline, sentence, estimate, low, high, p, adjusted, clear, n, groups: this.groups.map(({ name, n, value, low, high }) => ({ name, n, value, low, high })), cautions: this.cautions, method: this.method };
    }
}
