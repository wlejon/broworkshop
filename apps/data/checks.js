// apps/data/checks.js — what may be wrong with the tables and steps of a program,
// each with where it is, how bad, a few rows to look at, and enough for a remedy
// (remedies.js). It names what to look into; it cannot say what is right.

import { groupRows } from '/lib/frame/keys.js';
import { findKeys, isNumber, keyOf, nearMisses, percent, plural, profileOf, say, show } from './about.js';
import { mixedUnits } from './units.js';

const MAY_REPEAT = new Set(['groupBy', 'agg', 'countBy', 'pivot', 'resample']);
const SUMS = /\b(sum|mean|avg|median|min|max|cumsum|rolling_sum|rolling_mean)\s*\(/;

/**
 * Findings of all items (session.js), or of the ones in `only` (their names), the
 * gravest first: `{ kind, where, column, level: 'high' | 'note' | 'accepted', message, rows, more, why }`.
 * The list has `ok` (nothing high) and `text`.
 */
export function checkAll(items, { accepted = [], only = null } = {}) {
    const out = [];
    for (const item of items) {
        if (only && !only.includes(item.name)) continue;
        if (!item.found) item.found = item.kind === 'source' ? ofSource(item) : ofStep(item);
        for (const f of item.found) {
            const a = accepted.find((x) => x.where === item.name && x.kind === f.kind && (x.column === null || x.column === f.column));
            out.push({ where: item.name, ...f, level: a ? 'accepted' : f.level, ...(a ? { why: a.why } : {}) });
        }
    }
    for (const f of out) { const i = mendedIn(f, items); if (i) f.mended = i.name; }
    const rank = { high: 0, note: 1, accepted: 2 };
    out.sort((a, b) => !!a.mended - !!b.mended || rank[a.level] - rank[b.level]);
    out.ok = !out.some((f) => f.level === 'high' && isOpen(f));
    out.text = out.length ? out.map(line).join('\n') : 'Nothing found to look into.';
    return out;
}
/** Whether a finding still asks for something: neither accepted nor mended by a later step. */
export const isOpen = (f) => f.level !== 'accepted' && !f.mended;
/** The step in which a fault of a source is gone, though what had it is still there; null while there is none. */
function mendedIn(f, items) {
    const source = items.find((i) => i.name === f.where);
    if (!source || source.kind !== 'source' || f.level === 'accepted' || !profileOf(source.table).warnings.some((w) => w.kind === f.kind && w.column === f.column)) return null;
    const has = (i) => (f.column ? [f.column] : source.table.names).every((k) => i.table.columns.has(k)), from = (i) => { while (i.inputs.length) [i] = i.inputs; return i; };
    return items.find((i) => i.kind !== 'source' && i.table.rowCount && i.table.rowCount <= 200000 && has(i) && from(i) === source && !profileOf(i.table).warnings.some((w) => w.kind === f.kind && w.column === f.column)) || null;
}
export const line = (f) => `${{ high: '!', note: '-', accepted: '=' }[f.level]} ${f.where}${f.column ? `.${f.column}` : ''}: ${f.message}${f.rows && f.rows.length ? ` [rows ${f.rows.join(', ')}]` : ''}${f.why ? ` (accepted: ${f.why})` : f.mended ? ` (mended in "${f.mended}")` : ''}`;

const finding = (kind, column, level, message, more = {}) => ({ kind, column, level, message, ...more });

function ofSource(item) {
    const { table } = item, out = [];
    for (const w of profileOf(table).warnings) out.push(finding(w.kind, w.column, w.level, w.message, w.rows ? { rows: w.rows } : {}));
    // What the reader says of a column that its profile speaks of too is said once.
    for (const s of table.notes.warnings || []) if (!out.some((f) => ['mixed types', 'dates as text', 'numbers as text'].includes(f.kind) && s.startsWith(`${f.column}: `))) out.push(finding('reading', null, 'note', s));
    out.push(...mixedUnits(table), ...repeatedIds(table), ...sameInTwoFiles(table));
    return out;
}

/** A column that names each row, but for a few that share a name. */
function repeatedIds(table) {
    const out = [];
    for (const [name, c] of table.columns) {
        if (!/(^|_|[a-z])(id|code|key|no|nr|number|sku)$/i.test(name)) continue;
        const k = keyOf(c);
        if (!k || k.unique || k.there < 10 || k.values.size < k.there * 0.9) continue;
        const g = groupRows([c], table.rowCount), rows = [];
        for (let i = 0; i < table.rowCount && rows.length < 5; i++) if (!c.isNull(i) && g.first[g.codes[i]] !== i) rows.push(i);
        out.push(finding('repeated key', name, 'high', `${plural(k.there - k.values.size, 'row')} ${k.there - k.values.size === 1 ? 'repeats' : 'repeat'} an earlier ${name}, so a join by ${name} counts ${k.there - k.values.size === 1 ? 'it' : 'them'} twice`, { rows }));
    }
    return out;
}

/** The same rows in more than one of the files a table was put together from. */
function sameInTwoFiles(table) {
    const file = table.notes.fileColumn, n = table.rowCount, c = file && table.columns.get(file);
    if (!c || n < 2) return [];
    const g = groupRows([...table.columns].filter(([k]) => k !== file).map((x) => x[1]), n), rows = [], pairs = new Map();
    let k = 0;
    for (let i = 0; i < n; i++) { const f = g.first[g.codes[i]]; if (c.data[f] === c.data[i]) continue; k++; if (rows.length < 5) rows.push(i); const p = `${c.get(f)} and ${c.get(i)}`; pairs.set(p, (pairs.get(p) || 0) + 1); }
    if (!k) return [];
    const [most] = [...pairs].sort((a, b) => b[1] - a[1]);
    return [finding('files overlap', null, 'high', `${plural(k, 'row')} of one file ${k === 1 ? 'is' : 'are'} in another too (${most[0]}: ${say(most[1])})`, { rows, more: { file } })];
}

function ofStep(item) {
    const { table, effect: e, inputs, code } = item, out = [], first = inputs[0] && inputs[0].table, [a, b] = e.rows, grouped = e.verbs.some((v) => MAY_REPEAT.has(v));
    if (!b && a) out.push(finding('empty', null, 'high', `no row is left of ${say(a)}`));
    e.joins.forEach((j, i) => out.push(...ofJoin(j, item, e.joins.length === 1, i)));

    // Rows that were not there twice before.
    if (b > 1 && !grouped && b <= 5e6 && table.columns.size > 1) {
        const twice = (t) => t.rowCount - groupRows([...t.columns.values()], t.rowCount).size, now = twice(table);
        if (now && first && !e.verbs.includes('sample') && now > (first.columns.size ? twice(first) : 0)) {
            const gone = e.dropped.length ? ` (${e.dropped.slice(0, 3).join(', ')} told them apart)` : '';
            out.push(finding('doubled rows', null, e.dropped.length ? 'note' : 'high', `${plural(now, 'row')} now ${now === 1 ? 'repeats' : 'repeat'} an earlier one in every column${gone}`));
        }
    }
    // Values lost on the way, most often to a cast or a division.
    for (const m of e.missing) {
        const lost = m.after - m.before, joined = e.joins.length > 0;
        if (lost <= 0 || b > a || (joined && !first.columns.has(m.column))) continue;
        out.push(finding('values lost', m.column, lost > b * 0.01 ? 'high' : 'note', `${plural(lost, 'value')} went missing in this step${e.retyped.some((r) => r.column === m.column) ? ': they could not be read as the new type' : ''}`, { rows: places(table.columns.get(m.column), first && b === a ? first.columns.get(m.column) : null) }));
    }
    for (const k of e.added) { const c = table.columns.get(k); if (c.nullCount === b && b) out.push(finding('empty', k, 'high', 'this new column has no value at all')); }
    if (grouped && SUMS.test(code)) out.push(...mixedSums(item));
    // A value that no arithmetic can give a meaning to.
    for (const k of e.added) { const c = table.columns.get(k); if (c.type !== 'f64') continue; const rows = []; for (let i = 0; i < b && rows.length < 5; i++) if (Math.abs(c.data[i]) === Infinity) rows.push(i); if (rows.length) out.push(finding('infinite', k, 'high', 'infinite values: something was divided by 0', { rows })); }
    return out;
}
function places(c, before) { const out = []; for (let i = 0; i < c.length && out.length < 5; i++) if (c.isNull(i) && !(before && before.isNull(i))) out.push(i); return out; }

function ofJoin(j, item, alone, at) {
    const out = [], { inputs, effect: e, table } = item, left = j.matched + (j.leftOnly || 0), say_ = (kind, level, message, more) => out.push(finding(kind, null, level, message, more)), where = alone ? '' : `join ${at + 1}: `;
    if (j.how === 'cross') return out;
    if (j.leftOnly && j.how !== 'anti') {
        const gone = j.how === 'inner' || j.how === 'right' || j.how === 'semi';
        say_('unmatched', j.leftOnly > left * 0.1 ? 'high' : 'note', `${where}${say(j.leftOnly)} of ${plural(left, 'row')} (${percent(j.leftOnly, left)}) found no match${gone ? ' and are gone' : ''}`);
        // Were it only the way the keys are written, that can be said.
        const [a, b] = inputs;
        if (alone && a && b) for (const [x, y] of keyPairsIn(item.code, a.table, b.table)) {
            const m = nearMisses(a.table.columns.get(x), b.table.columns.get(y));
            if (m.found) out.push(finding('keys written differently', x, 'high', `${plural(m.rows, 'row')} would match if ${x} were written as in ${b.name}: ${m.pairs.slice(0, 3).map(([p, q]) => `${show(p)} is ${show(q)} there`).join(', ')}`, { more: { left: a.name, column: x, pairs: m.pairs } }));
        }
    }
    if (j.kind === 'many-to-many') say_('many to many', 'high', `${where}the key is repeated on both sides, so every pair of the rows that share it was made`);
    // Against the rows there would be were each key there once, which an inner join may have fewer of than the left.
    const base = j.how === 'left' ? left : j.matched, now = e.rows[1];
    const grew = alone && now > base && j.kind && j.kind.endsWith('many') && (j.how === 'left' || j.how === 'inner') && !e.verbs.some((v) => MAY_REPEAT.has(v) || v === 'unpivot' || v === 'concat');
    if (grew) {
        // A sum can be told against the left's only where none of its rows are gone.
        const inflated = base === e.rows[0] && [...inputs[0].table.columns].find(([k, c]) => isNumber(c) && table.columns.has(k) && !/(^|_)(id|no|nr|code|year)$/i.test(k) && Math.abs(total(c)) > 0);
        const [k, c] = inflated || [], x = c ? total(c) : 0, y = c ? total(table.columns.get(k)) : 0;
        say_('rows multiplied', 'high', `${where}the right side has a key more than once, so ${say(base)} rows became ${say(now)}${c && Math.abs(y - x) > Math.abs(x) * 1e-9 ? `: the sum of ${k} is now ${show(y)}, not ${show(x)}` : ''}`);
    }
    return out;
}
const total = (c) => { const v = c.toFloat64(); let s = 0; for (let i = 0; i < v.length; i++) if (v[i] === v[i]) s += v[i]; return s; };

/** The columns a join's code names in `on`, where it says them plainly. */
export function keyPairsIn(code, left, right) {
    const m = /\bon\s*:\s*('[^']*'|"[^"]*"|\[[^\]]*\]|\{[^}]*\})/.exec(code), has = ([a, b]) => left.columns.has(a) && right.columns.has(b);
    if (!m) return [];
    const texts = [...m[1].matchAll(/'([^']*)'|"([^"]*)"/g)].map((t) => t[1] ?? t[2]);
    if (m[1][0] !== '{') return texts.map((t) => [t, t]).filter(has);
    return [...m[1].matchAll(/(?:'([^']*)'|"([^"]*)"|([\w$]+))\s*:\s*(?:'([^']*)'|"([^"]*)")/g)].map((t) => [t[1] ?? t[2] ?? t[3], t[4] ?? t[5]]).filter(has);
}

/** Amounts in several units summed up together: the unit's column is neither a key nor held to one. */
function mixedSums({ inputs, table, code }) {
    const out = [], first = inputs[0] && inputs[0].table;
    if (!first) return out;
    for (const f of mixedUnits(first)) {
        if (!new RegExp(`\\b(sum|mean|avg|median|min|max)\\s*\\([^)]*\\b${f.column.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(code)) continue;
        if (f.more.how === 'named' && (table.columns.has(f.more.by) || new RegExp(`\\b${f.more.by}\\b`).test(code))) continue;
        if (f.more.how === 'group' && table.columns.has(f.more.by)) continue;
        out.push(finding('units summed', f.column, 'high', `sums up a column that mixes units: ${f.message}`, { more: f.more }));
    }
    return out;
}

/** Joins that the keys allow, for items. */
export const keysAmong = (items) => findKeys(items.filter((x) => x.table.rowCount > 1));
