// apps/data/remedies.js — steps written for you: what a finding (checks.js) can be
// met with, and the common verbs with a table's own columns in them. All of it is
// text put into the program, to be read and changed there.

import { isNumber, keyOf, profileOf } from './about.js';
import { fresh, inExpr, insertAfter, keyText, nameFor, namesIn, quote, scan } from './scan.js';

const lit = (v) => (typeof v === 'string' ? quote(v) : v instanceof Date ? quote(v.toISOString().slice(0, 10)) : String(v));
/** A value inside an expression. */
const inside = (v) => (typeof v === 'string' ? JSON.stringify(v) : v instanceof Date ? `"${v.toISOString().slice(0, +v % 86400000 ? 19 : 10)}"` : String(v));
/** An expression as a text of the program. */
const ex = quote;
const name = (k) => inExpr(k);

/** `{ label, title, body }` for a finding, body a function's right side on `t`; null when there is nothing to propose. */
export function remedyFor(f, item) {
    const k = f.column, { table } = item, c = k && table.columns.get(k), col = k && name(k), set = (e) => `t.derive({ ${keyText(k)}: ${e} })`, map = (pairs) => `{ ${pairs.map(([a, b]) => `${quote(a)}: ${lit(b)}`).join(', ')} }`;
    const of = (label, title, body) => ({ label, title: `${item.name}, ${title}`, body });
    switch (f.kind) {
        case 'spaces': return of('Trim the spaces', `${k} trimmed`, set(ex(`trim(${col})`)));
        case 'spelling': {
            const p = profileOf(table).columns[k], groups = (p && p.variants) || [], pairs = [], used = new Map();
            for (let i = 0; i < c.length; i++) if (c.data[i] >= 0) used.set(c.dict[c.data[i]], (used.get(c.dict[c.data[i]]) || 0) + 1);
            // Of each word's ways the commonest that has no spaces about it stays.
            for (const g of groups) { const keep = [...g].sort((a, b) => (b === b.trim()) - (a === a.trim()) || (used.get(b) || 0) - (used.get(a) || 0))[0].trim(); for (const v of g) if (v !== keep) pairs.push([v, keep]); }
            return pairs.length && pairs.length <= 60 ? of('Write each one way', `${k} written one way`, set(`(r) => (${map(pairs)})[r[${quote(k)}]] ?? r[${quote(k)}]`)) : null;
        }
        case 'sentinel': {
            if (isNumber(c)) { const code = Number((/values are (-?[\d.]+)/.exec(f.message) || [])[1]); return Number.isFinite(code) ? of(`Make ${code} missing`, `${k} without ${code}`, set(ex(`${col} == ${code} ? null : ${col}`))) : null; }
            const none = [...new Set(c.dict)].filter((s) => /^(-+|\?+|\.|unknown|missing|none|n\.?a\.?|#ref!|#value!|#div\/0!|tbd|undefined|not available)$/i.test(s.trim()));
            return none.length ? of('Make them missing', `${k} with what is missing left out`, set(ex(`${col} in (${none.map(inside).join(', ')}) ? null : ${col}`))) : null;
        }
        case 'numbers as text': return of('Read as numbers', `${k} as numbers`, /held as text/.test(f.message) ? `t.cast({ ${keyText(k)}: 'number' })` : set(ex(`number(replace(${col}, "%", ""))`)));
        case 'dates as text': return of('Read as dates', `${k} as dates`, `t.cast({ ${keyText(k)}: 'date' })`);
        case 'duplicates': {
            if (/all but/.test(f.message)) { const p = profileOf(table).columns, ids = table.names.filter((n) => p[n].id || (p[n].unique && p[n].type === 'string')); return of('Keep the first of each', 'each once', `t.distinct(${table.names.filter((n) => !ids.includes(n)).map(quote).join(', ')})`); }
            return of('Keep each row once', 'each row once', 't.distinct()');
        }
        case 'doubled rows': return of('Keep each row once', 'each row once', 't.distinct()');
        case 'files overlap': return of('Keep each row once', 'the files\' rows once', `t.distinct(${table.names.filter((n) => n !== f.more.file).map(quote).join(', ')})`);
        case 'repeated key': return of('Keep the first of each', `${k} once each`, `t.distinct(${quote(k)})`);
        case 'missing': return of('Leave out the rows without it', `with a ${k}`, `t.dropMissing(${quote(k)})`);
        case 'infinite': return of('Make them missing', `${k} finite`, set(ex(`abs(${col}) > 1e300 ? null : ${col}`)));
        case 'units': case 'units summed': return units(f, k, col, set, of);
        default: return null;
    }
}

function units(f, k, col, set, of) {
    const m = f.more;
    if (!m) return null;
    const by = (n) => (n >= 1 ? `* ${n}` : `/ ${Number((1 / n).toPrecision(6))}`);
    if (m.how === 'group') return of(`Convert where ${m.by} is ${m.value}`, `${k} in one unit`, set(ex(`${name(m.by)} == ${inside(m.value)} ? ${col} ${by(m.factor)} : ${col}`)));
    if (m.how === 'clumps') return of(`Convert the ${m.few === 'low' ? 'small' : 'large'} ones`, `${k} in one unit`, set(ex(`${col} ${m.few === 'low' ? '<' : '>'} ${m.cut} ? ${col} ${by(m.factor)} : ${col}`)));
    if (m.how === 'text' && m.factors) {
        // Into the unit most rows are in; a number without one is taken to be in it.
        const main = m.units.find((u) => u !== ''), base = m.factors[main.toLowerCase()], to = m.units.map((u) => [u.toLowerCase(), u === '' ? 1 : Number((m.factors[u.toLowerCase()] / base).toPrecision(9))]);
        const table = `{ ${to.map(([u, x]) => `${u === '' ? "''" : keyText(u)}: ${x}`).join(', ')} }`;
        // The new column's name says the unit; the one that mixed them goes.
        return of(`Convert to ${main}`, `${k} in ${main}`, `t.derive({ ${keyText(`${k}_${main.replace(/\W/g, '') || 'unit'}`)}: (r) => { const m = /^\\s*([-+]?[\\d.,]+)\\s*(\\S*)/.exec(r[${quote(k)}] ?? ''); return m ? Number(m[1].replace(/,/g, '')) * (${table})[m[2].toLowerCase()] : null; } }).drop(${quote(k)})`);
    }
    return null;
}

/**
 * The program with a remedy's step after its table's own statement; what comes after takes
 * the new table for the old. `{ code, at, name }`, or null where the table has no variable to go by.
 */
export function withRemedy(code, item, remedy, taken) {
    if (!item.variable || item.call < 0) return null;
    const p = scan(code), title = freeTitle(remedy.title, taken), v = fresh(`${item.variable.replace(/Clean\d*$/, '')}Clean`, namesIn(p));
    const text = `const ${v} = data.step(${quote(title)}, ${item.variable}, (t) => ${remedy.body});`;
    return { ...insertAfter(code, item.call, text, [item.variable, v]), name: title };
}
export function freeTitle(title, taken) { if (!taken.includes(title)) return title; let k = 2; while (taken.includes(`${title} (${k})`)) k++; return `${title} (${k})`; }

// --- the common verbs ----------------------------------------------------------------------------------------------

/** Columns to begin with: of categories the ones with few values, of numbers those that are no key. */
export function columnsFor(table) {
    const p = profileOf(table).columns, names = table.names, few = names.filter((k) => ['string', 'bool'].includes(p[k].type) && p[k].distinct >= 2 && p[k].distinct <= 40).sort((a, b) => p[a].distinct - p[b].distinct);
    const isKey = (k) => p[k].id || p[k].unique || /(^|_)(id|no|nr|code|lat|lon|year)$/i.test(k);
    return { few, numbers: names.filter((k) => isNumber(table.columns.get(k)) && !isKey(k)), dates: names.filter((k) => p[k].type === 'date'), all: names, profile: p };
}

export const VERBS = ['Filter', 'Derive', 'Join', 'Group', 'Pivot', 'Reshape', 'By time', 'Sort', 'Several as one'];

/** A step of a kind on a table, `{ title, body, others }`: others are more variables the function is given. `keys` are session.js's. */
export function verbStep(kind, item, items, keys) {
    const c = columnsFor(item.table), [few, few2] = c.few, [num, num2] = c.numbers, [date] = c.dates, any = c.all[0], p = c.profile, agg = num ? `{ rows: 'count()', ${keyText(num)}: ${ex(`sum(${name(num)})`)} }` : `{ rows: 'count()' }`;
    switch (kind) {
        case 'Filter': return { title: `${item.name}, some`, body: `t.filter(${ex(few ? `${name(few)} == ${inside(p[few].top[0].value)}` : num ? `${name(num)} > ${Number(p[num].median.toPrecision(3))}` : `${name(any)} is not null`)})` };
        case 'Derive': return { title: `${item.name}, with more`, body: `t.derive({ ${num && num2 ? `ratio: ${ex(`${name(num)} / ${name(num2)}`)}` : date ? `year: ${ex(`year(${name(date)})`)}` : num ? `share: ${ex(`${name(num)} / 100`)}` : `length: ${ex(`length(text(${name(any)}))`)}`} })` };
        case 'Join': {
            const k = keys.find((x) => x.from.name === rootOf(item).name && c.all.includes(x.from.column)) || null, other = k ? items.find((i) => i.name === k.to.name) : items.find((i) => i !== item && i.kind === 'source') || items.find((i) => i !== item);
            if (!other || !other.variable) return null;
            const cast = k && k.cast ? '.cast({ ' + keyText(k.from.column) + ": 'string' })" : '', cast2 = k && k.cast ? `.cast({ ${keyText(k.to.column)}: 'string' })` : '';
            const left = k ? k.from.column : c.all.find((n) => other.table.columns.has(n)), right = k ? k.to.column : left;
            if (left === undefined) return null;
            const on = left === right ? quote(left) : `{ ${keyText(left)}: ${quote(right)} }`;
            return { title: `${item.name} with ${other.name}`, others: [other.variable], body: `t${cast}.join(${onceEach(other.table, right, cast2)}, { on: ${on}, how: 'left', validate: 'many-to-one' })` };
        }
        case 'Group': return { title: `${item.name} by ${few || any}`, body: `t.groupBy(${quote(few || any)}).agg(${agg})${num ? `.sort(${quote(`${name(num)} desc`)})` : ''}` };
        case 'Pivot': return few && few2 && num ? { title: `${item.name}, ${few2} by ${few}`, body: `t.pivot({ index: ${quote(few2)}, columns: ${quote(few)}, values: ${quote(num)}, agg: 'sum', fill: 0 })` } : null;
        case 'Reshape': { const like = alike(c.numbers); return like.length > 1 ? { title: `${item.name}, one value a row`, body: `t.unpivot({ columns: [${like.map(quote).join(', ')}], names: 'name', values: 'value' })` } : null; }
        case 'By time': return date ? { title: `${item.name} by month`, body: `t.resample({ time: ${quote(date)}, every: '1mo', agg: ${agg}, fill: 0 })` } : null;
        case 'Sort': return { title: `${item.name} in order`, body: `t.sort(${quote(num ? `${name(num)} desc` : name(any))})` };
        case 'Several as one': { const other = items.find((i) => i !== item && i.variable && i.table.names.filter((k) => c.all.includes(k)).length >= c.all.length * 0.6); return other ? { title: `${item.name} and ${other.name}`, others: [other.variable], body: 't.concat(o)' } : null; }
        default: return null;
    }
}
/** The other table of a join, `o`, with each key once: as it is, the first of each where few are repeated, else summed up by the key. */
function onceEach(table, key, cast) {
    const k = keyOf(table.columns.get(key));
    if (k && k.unique) return `o${cast}`;
    if (k && k.values.size >= k.there * 0.95) return `o${cast}.distinct(${quote(key)})`;
    const [num] = columnsFor(table).numbers.filter((n) => n !== key);
    return `o${cast}.groupBy(${quote(name(key))}).agg({ rows: 'count()'${num ? `, ${keyText(num)}: ${ex(`sum(${name(num)})`)}` : ''} })`;
}
/** The source a step's rows come from. */
const rootOf = (i) => { while (i.inputs.length) [i] = i.inputs; return i; };
/** Number columns that are one measurement spread over several: jan feb mar, y2020 y2021, q1 q2. */
function alike(names) {
    const stems = new Map(), months = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*$/i;
    for (const k of names) { const s = months.test(k) ? 'month' : /\d/.test(k) ? k.replace(/\d+/g, '#') : null; if (s) stems.set(s, [...(stems.get(s) || []), k]); }
    return [...stems.values()].sort((a, b) => b.length - a.length)[0] || names;
}

/** A step's statement: `const paidOrders = data.step('Paid orders', orders, (t) => ...);` */
export function statement(p, title, variable, step) {
    const inputs = [variable, ...(step.others || [])];
    return { variable: nameFor(title, namesIn(p)), text: (v) => `const ${v} = data.step(${quote(title)}, ${inputs.join(', ')}, (${['t', 'o'].slice(0, inputs.length).join(', ')}) => ${step.body});` };
}

/** What the grid has been sorted and filtered to, as a step; null when it shows all as it is. */
export function gridStep(grid, item) {
    const parts = [], tests = [];
    for (const [k, f] of grid.filters) {
        const c = name(k), dated = item.table.columns.get(k).type === 'date', v = (x) => inside(dated && typeof x === 'number' ? new Date(x) : x);
        if (typeof f === 'function' || f.test) continue;
        if (f.empty !== undefined) tests.push(f.empty ? `${c} is null` : `${c} is not null`);
        else if (f.in) { const some = f.in.filter((x) => x !== null), t = some.length ? `${c} in (${some.map(v).join(', ')})` : ''; tests.push(f.in.includes(null) ? (t ? `(${t} or ${c} is null)` : `${c} is null`) : t); }
        else if (f.text !== undefined) tests.push(item.table.columns.get(k).type === 'string' ? `contains(lower(${c}), ${inside(String(f.text).toLowerCase())})` : `contains(text(${c}), ${inside(String(f.text))})`);
        else { if (f.min !== undefined && f.min !== null) tests.push(`${c} >= ${v(f.min)}`); if (f.max !== undefined && f.max !== null) tests.push(`${c} <= ${v(f.max)}`); }
    }
    if (tests.length) parts.push(`.filter(${tests.map(ex).join(', ')})`);
    if (grid.sorts.length) parts.push(`.sort(${grid.sorts.map((s) => quote(`${name(s.key)}${s.desc ? ' desc' : ''}`)).join(', ')})`);
    return parts.length ? { title: `${item.name}, ${tests.length ? 'chosen' : 'sorted'}`, body: `t${parts.join('')}` } : null;
}

// --- figures and questions ----------------------------------------------------------------------------------------------------------------

/** A first figure of some columns: `{ title, prepare, spec }`, prepare what is done to the table before, or ''. */
export function figureOf(item, columns) {
    const { table } = item, p = profileOf(table).columns, kind = (k) => (isNumber(table.columns.get(k)) ? 'number' : table.columns.get(k).type === 'date' ? 'date' : 'word'), nums = columns.filter((k) => kind(k) === 'number'), dates = columns.filter((k) => kind(k) === 'date'), words = columns.filter((k) => kind(k) === 'word');
    const few = words.find((k) => p[k].distinct <= 8), more = table.rowCount > 5000 && nums.length < 2;
    if (dates.length && nums.length) return more ? { title: `${nums[0]} by month`, prepare: `.resample({ time: ${quote(dates[0])}, every: '1mo'${few ? `, by: ${quote(few)}` : ''}, agg: { ${keyText(nums[0])}: ${ex(`sum(${name(nums[0])})`)} } })`, spec: `{ x: ${quote(dates[0])}, y: ${quote(nums[0])}${few ? `, color: ${quote(few)}` : ''}, mark: 'line' }` } : { title: `${nums[0]} over time`, prepare: '', spec: `{ x: ${quote(dates[0])}, y: ${quote(nums[0])}${few ? `, color: ${quote(few)}` : ''} }` };
    if (nums.length >= 2) return { title: `${nums[1]} against ${nums[0]}`, prepare: '', spec: `{ x: ${quote(nums[0])}, y: ${quote(nums[1])}${few ? `, color: ${quote(few)}` : ''}, mark: 'dot' }` };
    if (nums.length && words.length) return { title: `${nums[0]} by ${words[0]}`, prepare: p[words[0]].distinct > 20 ? `.filter(${ex(`${name(words[0])} in (${p[words[0]].top.map((t) => inside(t.value)).join(', ')})`)})` : '', spec: `{ x: ${quote(nums[0])}, y: ${quote(words[0])}, mark: 'box' }` };
    if (nums.length || dates.length) return { title: `How ${nums[0] || dates[0]} is spread`, prepare: '', spec: `{ x: ${quote(nums[0] || dates[0])}, mark: 'histogram' }` };
    if (words.length) return { title: `Rows of each ${words[0]}`, prepare: `.countBy(${quote(words[0])}).head(20)`, spec: `{ x: 'n', y: ${quote(words[0])}, mark: 'bar' }` };
    return null;
}
/**
 * A question of the chosen columns: `{ title, call }`, call the rest of the statement, or
 * `{ why }` where they make none. `kind` is 'compare', 'related' (of the first) or 'together'.
 */
export function questionOf(kind, item, columns) {
    const { table } = item, p = profileOf(table).columns;
    if (kind === 'together') return { kind: 'related', title: `What goes together in ${item.name}`, call: '' };
    if (kind === 'related') return columns.length ? { kind: 'related', title: `What goes with ${columns[0]}`, call: `, ${quote(columns[0])}` } : { why: 'Choose a column first' };
    if (columns.length < 2) return { why: 'Choose two columns first: what to compare, and what parts it into groups' };
    const nums = columns.filter((k) => isNumber(table.columns.get(k))), words = columns.filter((k) => ['string', 'bool'].includes(p[k].type));
    if (nums.length + words.length < columns.length) return { why: 'Dates are not compared: make a number or a group of them in a step, such as year(day)' };
    // A number of few values parts rows as a kind does.
    const [y] = nums.length ? [...nums].sort((a, b) => (p[a].distinct <= 5) - (p[b].distinct <= 5)) : words, others = columns.filter((k) => k !== y), formula = `${name(y)} ~ ${others.map(name).join(' + ')}`;
    if (others.length === 1 && (words.includes(others[0]) || p[others[0]].distinct <= 5)) return { kind: 'compare', title: `${y} by ${others[0]}`, call: `, ${ex(formula)}` };
    return nums.length ? { kind: 'model', title: `${y} by ${others.join(' and ')}`, call: `, ${ex(formula)}` } : { why: 'Of more than two columns one has to be a number' };
}
export const questionText = (q, variable, title = q.title) => `data.${q.kind}(${quote(title)}, ${variable}${q.call});`;

export const figureText =(f, variable, title = f.title) => `data.figure(${quote(title)}, ${variable}${f.prepare}, ${f.spec});`;