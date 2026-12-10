// derive.js — categories hidden inside other fields.
//
// Path-like text: real data keeps them in ids and file names:
// "libraries/d3/cases/01-select" holds the library (d3) and the suite
// (libraries). For each text field whose values split on "/" into the same
// shape, every part that varies but repeats (2 to 60 values, none unique to a
// row) becomes a category field: id[0], id[1].
//
// Dates: "is it speeding up?" is asked of months and "when is it busy?" of
// weekdays, and a date has both: date.month ("2026-03") and date.weekday
// ("Mon"), or date.year where the months are too many to draw.
//
//   const { table, derived } = deriveFields(table, tableOf);
//   // derived = [{ name: 'id[1]', from: 'id', part: 1 }, { name: 'date.month', from: 'date', unit: 'month' }]

import { ISO } from './profile.js';
import { ownOrder } from './views/order.js';

const MAX_ROWS = 200000;
const MAX_VALUES = 60;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const UNITS = {
    month: (d) => d.slice(0, 7),
    year: (d) => d.slice(0, 4),
    weekday: (d) => WEEKDAYS[new Date(d + 'T00:00:00Z').getUTCDay()],
};

function partsOf(rows, name, has) {
    const parts = [];
    let pathy = 0;
    for (const r of rows) {
        const v = r[name];
        if (typeof v !== 'string' || !v.includes('/')) { parts.push(null); continue; }
        pathy++;
        parts.push(v.split('/'));
    }
    if (pathy < rows.length * 0.9) return [];
    const out = [];
    const depth = Math.max(...parts.filter(Boolean).map((p) => p.length));
    for (let k = 0; k < depth; k++) {
        const counts = new Map();
        for (const p of parts) if (p && p[k] != null && p[k] !== '') counts.set(p[k], (counts.get(p[k]) || 0) + 1);
        if (counts.size < 2 || counts.size > MAX_VALUES) continue;
        // A part that's one row's own (a case name) isn't a category.
        const singles = Array.from(counts.values()).filter((c) => c === 1).length;
        if (singles > counts.size / 2 || has(`${name}[${k}]`)) continue;
        out.push({ name: `${name}[${k}]`, from: name, part: k, values: parts.map((p) => (p && p[k] != null && p[k] !== '' ? p[k] : null)) });
    }
    return out;
}

function datesOf(rows, name, has, hasWeekdays) {
    const days = [];
    for (const r of rows) {
        const v = r[name];
        if (v == null) { days.push(null); continue; }
        if (typeof v !== 'string' || !ISO.test(v)) return [];
        days.push(v.slice(0, 10));
    }
    const distinct = Array.from(new Set(days.filter(Boolean)));
    const take = (unit) => ({ name: `${name}.${unit}`, from: name, unit, values: days.map((d) => (d ? UNITS[unit](d) : null)) });
    const count = (unit) => new Set(distinct.map(UNITS[unit])).size;
    const out = [];
    // Three make a course of events; a month that is one day says no more than its date.
    if (count('month') >= 3 && distinct.length >= 2 * count('month')) {
        if (count('month') <= MAX_VALUES) out.push(take('month'));
        else if (count('year') >= 3) out.push(take('year'));
    }
    // Fewer than three weeks of days, and a weekday is only a day or two.
    if (distinct.length >= 21 && count('weekday') >= 4 && !hasWeekdays) out.push(take('weekday'));
    return out.filter((d) => !has(d.name));
}

export function deriveFields(table, tableOf) {
    const n = table.stats().rowCount;
    if (!n || n > MAX_ROWS) return { table, derived: [] };
    const cols = table.schema.filter((c) => c.type === 'string' || c.type === 'dict');
    if (!cols.length) return { table, derived: [] };
    const rows = table.toArray();
    const has = (name) => table.schema.some((c) => c.name === name);
    // The data may have its own weekdays.
    const hasWeekdays = cols.some((c) => {
        const vals = Array.from(new Set(rows.map((r) => r[c.name]).filter((v) => v != null)));
        return vals.length >= 3 && vals.length <= 7 && vals.every((v) => /^[a-z]+$/i.test(v)) && !!ownOrder(vals, 'category');
    });
    const found = cols.flatMap((c) => partsOf(rows, c.name, has).concat(datesOf(rows, c.name, has, hasWeekdays)));
    if (!found.length) return { table, derived: [] };
    for (const f of found) rows.forEach((r, i) => { r[f.name] = f.values[i]; });
    return { table: tableOf(rows), derived: found.map(({ values, ...d }) => d) };
}

/** Whether a field's values are moments: dates, or the months or years of one. */
export function timed(f) {
    return f.kind === 'time' || !!(f.derivedFrom && ['month', 'year'].includes(f.derivedFrom.unit));
}

/** What a derived field is, in words: "the month of date". */
export function derivedText(d) {
    return d.unit ? `the ${d.unit} of ${d.field}` : `part ${d.part + 1} of each ${d.field} split on "/"`;
}

/**
 * The first and last months of the data that it has only part of: [[month,
 * days it covers, days it has]]. Nine days of December drawn beside thirty of
 * November look like a collapse.
 */
export function partMonths(prof, field) {
    const from = field.derivedFrom && field.derivedFrom.unit === 'month' && prof.byName[field.derivedFrom.field];
    if (!from || from.min == null) return [];
    const lo = new Date(from.min), hi = new Date(from.max);
    const daysIn = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    const key = (d) => d.toISOString().slice(0, 7);
    // A day or two short is a weekend or a late start, not a part of a month.
    return [[key(lo), daysIn(lo) - lo.getUTCDate() + 1, daysIn(lo)], [key(hi), hi.getUTCDate(), daysIn(hi)]]
        .filter(([, has, of]) => has < of - 2);
}
