// notes.js — what is odd in the data itself, found on load by counting, before
// anyone asks. The person reads the notes in the side panel (a click opens the
// view that shows one) and the companion is given them with the field list, so
// finding a closed store doesn't depend on which view it tries first.
//
//   gap      one value of a category has no rows for a stretch of days on
//            which the others do (a store closed, a sensor off)
//   outlier  a row whose number is far above every other row of its own group
//            (a mug priced 950 among mugs at 9.5)
//
//   notesOf(table, prof) -> [{ kind, text, spec }]

import { addsUp } from './views/agg.js';
import { ownOrder } from './views/order.js';

const MAX_ROWS = 200000;
const MAX_NOTES = 6;
const MIN_GAP_DAYS = 5;

const median = (sorted) => sorted[Math.floor((sorted.length - 1) / 2)];
const num = (v) => String(+Number(v).toPrecision(6));

function gapNotes(rows, prof, cats) {
    const out = [];
    const time = prof.fields.find((f) => f.kind === 'time');
    if (!time) return out;
    const measure = prof.fields.find((f) => f.kind === 'number' && f.distinct > 2 && addsUp(f.name));
    const dayOf = (r) => (r[time.name] == null ? null : String(r[time.name]).slice(0, 10));
    const days = Array.from(new Set(rows.map(dayOf).filter(Boolean))).sort();
    if (days.length < 10) return out;
    for (const c of cats) {
        const by = new Map();   // value -> day -> rows
        for (const r of rows) {
            const d = dayOf(r), v = r[c.name];
            if (d == null || v == null) continue;
            if (!by.has(v)) by.set(v, new Map());
            by.get(v).set(d, (by.get(v).get(d) || 0) + 1);
        }
        for (const [v, has] of by) {
            // Only a value that is nearly always there can be missing: one seen
            // now and then has no stretch that means anything.
            if (has.size < days.length * 0.7) continue;
            const usual = median(Array.from(has.values()).sort((a, b) => a - b));
            let run = [];
            const close = () => {
                if (run.length >= MIN_GAP_DAYS) {
                    out.push({ kind: 'gap', size: run.length,
                        text: `${c.name} ${v} has no rows on the ${run.length} days ${run[0]} to ${run[run.length - 1]}, while other ${c.name} values do; at its usual ${usual} a day that is about ${usual * run.length} rows missing`,
                        // Drawn as the first measure, as the first view is: row
                        // counts are often flat, every line on the same value.
                        spec: Object.assign({ view: 'line', x: time.name, split: c.name, highlight: [String(v)], title: `${v} stops for ${run.length} days` },
                            measure ? { y: measure.name, agg: 'sum' } : { agg: 'count' }) });
                }
                run = [];
            };
            for (const d of days) { if (has.has(d)) close(); else run.push(d); }
            close();
        }
    }
    return out.sort((a, b) => b.size - a.size);
}

function outlierNotes(rows, prof, cats) {
    const best = new Map();   // row -> its clearest note
    const measures = prof.fields.filter((f) => f.kind === 'number' && f.distinct > 2);
    const labels = prof.fields.filter((f) => (f.kind === 'time' || f.kind === 'category') && !f.derivedFrom).map((f) => f.name);
    for (const c of cats) {
        const groups = new Map(c ? [] : [[null, rows]]);
        for (const r of c ? rows : []) {
            if (r[c.name] == null) continue;
            if (!groups.has(r[c.name])) groups.set(r[c.name], []);
            groups.get(r[c.name]).push(r);
        }
        for (const [v, rs] of groups) {
            for (const f of measures) {
                const sorted = rs.filter((r) => r[f.name] != null).sort((a, b) => a[f.name] - b[f.name]);
                if (sorted.length < 20) continue;
                const top = sorted[sorted.length - 1], next = Number(sorted[sorted.length - 2][f.name]);
                const mid = Number(sorted[Math.floor((sorted.length - 1) / 2)][f.name]), val = Number(top[f.name]);
                if (!(mid > 0 && next > 0 && val > 5 * next)) continue;
                // The grouping and measure that set it apart most: the price
                // among mugs, rather than the revenue among a store's sales.
                const score = val / next;
                if (best.has(top) && best.get(top).score >= score) continue;
                const where = labels.filter((l) => !(c && l === c.name) && top[l] != null).slice(0, 3).map((l) => String(top[l])).join(', ');
                best.set(top, { kind: 'outlier', score,
                    text: `one ${c ? v + ' ' : ''}row has ${f.name} ${num(val)}${where ? ` (${where})` : ''}; the other ${sorted.length - 1} rows${c ? ` with ${c.name} ${v}` : ''} have a typical ${num(mid)} and none above ${num(next)}`,
                    spec: Object.assign({ view: 'table', sort: { field: f.name, dir: 'desc' }, rowLimit: 12, title: `${c ? v + ' rows' : 'Rows'} by ${f.name}: one far above the rest` },
                        c ? { where: [{ field: c.name, op: '=', value: String(v) }] } : {}) });
            }
        }
    }
    return Array.from(best.values()).sort((a, b) => b.score - a.score);
}

export function notesOf(table, prof) {
    if (!prof.rows || prof.rows > MAX_ROWS) return [];
    const cats = prof.fields.filter((f) => f.kind === 'category' && f.distinct >= 2 && !(f.derivedFrom && f.derivedFrom.unit));
    const few = cats.filter((f) => f.distinct <= 40);
    // "Far above the other Fridays" says little: a weekday is not what a row
    // is one of. Rows with nothing else are told apart from all the others.
    const plain = cats.filter((f) => !ownOrder(f.top.map((t) => t.value), f.kind));
    const rows = table.toArray();
    return outlierNotes(rows, prof, plain.length ? plain : [null]).slice(0, 3).concat(gapNotes(rows, prof, few)).slice(0, MAX_NOTES)
        .map(({ kind, text, spec }) => ({ kind, text, spec }));
}

/** The notes as the companion reads them, after the field list. */
export function notesText(prof) {
    const n = prof.notes || [];
    return n.length ? `\n\nData Lens counted these oddities in the rows on loading:\n${n.map((x) => '- ' + x.text).join('\n')}` : '';
}
