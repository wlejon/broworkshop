// apps/data/effect.js — what a step did to its table: rows gone or made, columns
// new, gone, renamed or of another type, values lost or filled in, how a join
// went, and what a filter changed besides what it was meant to.

import { groupRows } from '/lib/frame/keys.js';
import { isNumber, percent, plural, say, show } from './about.js';

const VERBS = ['filter', 'derive', 'select', 'drop', 'rename', 'cast', 'groupBy', 'agg', 'countBy', 'window', 'sort', 'slice', 'head', 'tail', 'distinct', 'sample', 'join', 'pivot', 'unpivot', 'resample', 'concat', 'dropMissing', 'fillMissing'];
const RESHAPE = new Set(['groupBy', 'agg', 'countBy', 'pivot', 'unpivot', 'resample']);
/** The verbs of lib/frame a step's code uses, in their order. */
export const verbsIn = (code) => [...new Set([...String(code).matchAll(/\.\s*([a-zA-Z]+)\s*\(/g)].map((m) => m[1]).filter((v) => VERBS.includes(v)))];

/**
 * `{ rows: [before, after], added, dropped, renamed, retyped, missing, joins, shifts, verbs, text }`
 * of a step from `inputs`, the first the one it is told against.
 */
export function effectOf(inputs, table, code = '') {
    const from = inputs[0], verbs = verbsIn(code), n = table.rowCount, e = { rows: [from ? from.rowCount : 0, n], added: [], dropped: [], renamed: [], retyped: [], missing: [], joins: [], shifts: [], verbs };
    if (!from) { e.added = table.names; e.text = `${plural(n, 'row')}, ${plural(table.names.length, 'column')}`; return e; }
    const before = from.columns, after = table.columns, had = new Set(inputs.flatMap((t) => t.notes.joins || []));
    e.added = table.names.filter((k) => !before.has(k)); e.dropped = from.names.filter((k) => !after.has(k));
    // A column under another name is the same one.
    for (const k of [...e.dropped]) { const to = e.added.find((a) => after.get(a) === before.get(k)); if (to) { e.renamed.push([k, to]); e.added.splice(e.added.indexOf(to), 1); e.dropped.splice(e.dropped.indexOf(k), 1); } }
    e.joins = (table.notes.joins || []).filter((j) => !had.has(j));
    const reshaped = verbs.some((v) => RESHAPE.has(v));
    for (const [k, c] of after) {
        const b = before.get(k);
        if (!b || b === c) continue;
        if (b.type !== c.type) e.retyped.push({ column: k, from: b.type, to: c.type });
        if (!reshaped && b.nullCount !== c.nullCount) e.missing.push({ column: k, before: b.nullCount, after: c.nullCount });
    }
    if (!reshaped && n && n < e.rows[0] * 0.98) e.shifts = shiftsOf(from, table);
    e.text = words(e, table);
    return e;
}

/** What else changed when rows went: columns whose middle or whose shares moved, the most moved first. */
function shiftsOf(from, to) {
    const out = [];
    for (const [k, a] of from.columns) {
        const b = to.columns.get(k);
        if (!b || a.type !== b.type || a.nullCount === a.length || b.nullCount === b.length) continue;
        if (isNumber(a)) {
            const x = moments(a), y = moments(b);
            if (x.sd > 0 && !(a.type === 'i32' && /(^|_)(id|no|nr)$/i.test(k)) && Math.abs(y.mean - x.mean) > 0.1 * x.sd) out.push({ column: k, size: Math.abs(y.mean - x.mean) / x.sd / 2, text: `the mean of ${k} went from ${show(x.mean)} to ${show(y.mean)}` });
        } else if (a.type === 'string' || a.type === 'bool') {
            const x = shares(a), y = shares(b);
            if (!x || !y) continue;
            let most = null;
            for (const [v, s] of x) { const d = (y.get(v) || 0) - s; if (!most || Math.abs(d) > Math.abs(most.d)) most = { v, d, s }; }
            if (most && Math.abs(most.d) >= 0.05) out.push({ column: k, size: Math.abs(most.d), text: `${k} ${show(most.v)} went from ${percent(most.s, 1)} to ${percent(most.s + most.d, 1)} of the rows` });
        }
    }
    return out.sort((p, q) => q.size - p.size).slice(0, 4);
}
function moments(c) { const v = c.toFloat64(), step = Math.max(1, Math.floor(v.length / 500000)); let n = 0, m = 0, s = 0; for (let i = 0; i < v.length; i += step) { const x = v[i]; if (!Number.isFinite(x)) continue; n++; const d = x - m; m += d / n; s += d * (x - m); } return { mean: m, sd: n > 1 ? Math.sqrt(s / (n - 1)) : 0 }; }
/** Each value's part of a column that has few. */
function shares(c) {
    const n = c.length, g = groupRows([c], n);
    if (g.size > 60) return null;
    const counts = new Int32Array(g.size), out = new Map();
    for (let i = 0; i < n; i++) counts[g.codes[i]]++;
    for (let i = 0; i < g.size; i++) out.set(c.get(g.first[i]), counts[i] / n);
    return out;
}

const few = (l, n = 5) => (l.length > n ? `${l.slice(0, n).join(', ')} and ${l.length - n} more` : l.join(', '));
export const joinText = (j) => {
    if (j.how === 'cross') return 'every row with every other';
    const left = j.matched + (j.leftOnly || 0);
    return `${j.how} join${j.kind ? `, ${j.kind}` : ''}: ${say(j.matched)} of ${plural(left, 'row')} found a match (${percent(j.matched, left)})${j.leftOnly ? `, ${say(j.leftOnly)} did not${j.how === 'inner' || j.how === 'right' ? ' and are gone' : ''}` : ''}${j.rightOnly ? `; ${say(j.rightOnly)} on the right were never asked for` : ''}`;
};

function words(e, table) {
    const [a, b] = e.rows, out = [];
    out.push(a === b ? `${plural(b, 'row')} as before` : e.verbs.some((v) => RESHAPE.has(v)) ? `${plural(a, 'row')} became ${say(b)}` : b < a ? `${say(b)} of ${plural(a, 'row')} left (${percent(b, a)}), ${say(a - b)} gone` : `${say(b)} rows from ${say(a)}: ${a ? `${say(b / a)} for each` : 'all new'}`);
    for (const j of e.joins) out.push(joinText(j));
    if (e.added.length) out.push(`new: ${few(e.added.map((k) => `${k} (${table.column(k).type})`))}`);
    if (e.dropped.length) out.push(`gone: ${few(e.dropped)}`);
    if (e.renamed.length) out.push(`renamed: ${few(e.renamed.map(([x, y]) => `${x} to ${y}`))}`);
    for (const r of e.retyped) out.push(`${r.column} is ${r.to}, was ${r.from}`);
    for (const m of e.missing.slice(0, 4)) out.push(m.after > m.before ? `${m.column}: ${say(m.after - m.before)} more missing` : m.after === 0 ? `${m.column}: none missing now, ${say(m.before)} before` : `${m.column}: ${say(m.after)} missing, ${say(m.before)} before`);
    for (const s of e.shifts) out.push(s.text);
    return out.join('\n');
}
/** A step's effect in a few words, for a list. */
export function brief(e) {
    const [a, b] = e.rows, out = [];
    if (a !== b) out.push(a ? `${say(a)} to ${say(b)}` : say(b));
    if (e.added.length) out.push(`+${e.added.length} col`);
    if (e.dropped.length) out.push(`-${e.dropped.length} col`);
    for (const j of e.joins) if (j.matched !== undefined) out.push(`${percent(j.matched, j.matched + (j.leftOnly || 0))} matched`);
    return out.join(', ') || (e.verbs.includes('sort') ? 'in another order' : `${say(b)} rows`);
}
