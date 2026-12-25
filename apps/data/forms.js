// apps/data/forms.js: a step, filled in instead of written. Each form answers what
// remedies.js's joinStep does, `{ title, body, others }`, or null when it was cancelled.
//
//     const step = await stepForm('Keep rows', item, data.items, data.keys);

import { h } from '/lib/kit/dom.js';
import { form } from '/lib/kit/float.js';
import { detectDates } from '/lib/frame/dates.js';
import { isNumber, profileOf } from './about.js';
import { alike, columnsFor, onceEach, rootOf } from './remedies.js';
import { inExpr, keyText, quote } from './scan.js';

const wrong = (s, el) => { el?.focus(); throw new Error(s); };
const choice = (id, list, value, props = {}) => { const s = h('select', { id, 'aria-label': id, ...props }, list.map((o) => (Array.isArray(o) ? h('option', { value: o[0] }, o[1]) : h('option', { value: o }, o)))); if (value !== undefined && value !== null) s.value = value; return s; };
// How to sum up a value: nothing to choose while the rows themselves are counted.
const howOf = (value, list) => { const how = choice('f-how', list), set = () => { how.disabled = !value.value; }; value.addEventListener('change', set); set(); return how; };
const field = (id, props = {}) => h('input', { id, type: 'text', spellcheck: false, ...props });
const HOW = [['sum', 'Sum'], ['mean', 'Average'], ['median', 'Median'], ['min', 'Lowest'], ['max', 'Highest'], ['nunique', 'How many different']];
const EVERY = [['1d', 'Day'], ['1w', 'Week'], ['1mo', 'Month'], ['1q', 'Quarter'], ['1y', 'Year']];
const TESTS = [['is', 'is'], ['not', 'is not'], ['has', 'contains'], ['>', 'more than'], ['>=', 'at least'], ['<', 'less than'], ['<=', 'at most'], ['there', 'is filled in'], ['gone', 'is empty']];

const typeOf = (table, k) => { const c = table.columns.get(k); return isNumber(c) ? 'number' : c.type; };
/** What was typed, as a value of the column in an expression. */
function valueFor(table, k, el) {
    const s = el.value.trim(), type = typeOf(table, k);
    if (!s) wrong('Fill in the value', el);
    if (type === 'number') { const n = Number(s.replace(/\s/g, '').replace(/^(-?\d+),(\d+)$/, '$1.$2')); return Number.isFinite(n) ? String(n) : wrong(`${k} holds numbers`, el); }
    if (type === 'bool') return /^(true|yes|1)$/i.test(s) ? 'true' : /^(false|no|0)$/i.test(s) ? 'false' : wrong(`${k} is true or false`, el);
    if (type === 'date' && Number.isNaN(Date.parse(s))) wrong('Write the day as 2025-03-31', el);
    return JSON.stringify(s);
}
function testOf(table, k, op, el) {
    const c = inExpr(k);
    if (op === 'there') return `${c} is not null`;
    if (op === 'gone') return `${c} is null`;
    if (op === 'has') return `contains(lower(${typeOf(table, k) === 'string' ? c : `text(${c})`}), ${JSON.stringify((el.value.trim() || wrong('Fill in the value', el)).toLowerCase())})`;
    return `${c} ${{ is: '==', not: '!=' }[op] || op} ${valueFor(table, k, el)}`;
}
/** `{ rows: count, amount: sum }` of a value column. */
const aggOf = (value, how) => (value ? `{ rows: 'count()', ${keyText(value)}: ${quote(`${how}(${inExpr(value)})`)} }` : "{ rows: 'count()' }");
const ticks = (names, on) => { const all = names.map((k) => h('input', { type: 'checkbox', value: k, checked: on.includes(k) })); return { el: h('div.ticks', null, all.map((i) => h('label', null, i, i.value))), get chosen() { return all.filter((i) => i.checked).map((i) => i.value); } }; };

const FORMS = {
    'Keep rows'(item) {
        const { table } = item, c = columnsFor(table), lines = [], box = h('div.tests');
        const p = profileOf(table).columns, known = h('datalist', { id: 'f-known' });
        const add = (first) => {
            const k = choice(`f-column${lines.length || ''}`, c.all, first), op = choice(`f-test${lines.length || ''}`, TESTS), v = field(`f-value${lines.length || ''}`, { list: 'f-known', placeholder: 'Value', 'aria-label': 'Value' }), line = { k, op, v };
            // The commonest values of a column are offered.
            const fit = () => { v.style.visibility = ['there', 'gone'].includes(op.value) ? 'hidden' : ''; };
            v.addEventListener('focus', () => { known.replaceChildren(...(p[k.value].top || []).map((t) => h('option', { value: String(t.value) }))); });
            op.onchange = fit; lines.push(line); box.append(h('div.test', null, k, op, v)); fit();
        };
        add(c.few[0] || c.numbers[0]);
        if (c.few[0]) lines[0].v.value = String(p[c.few[0]].top[0].value); else if (c.numbers[0]) lines[0].v.value = String(Number(p[c.numbers[0]].median.toPrecision(3)));
        const any = choice('f-any', [['and', 'all of these'], ['or', 'any of these']]), more = h('button', { type: 'button', id: 'f-more', onclick: () => { add(lines[lines.length - 1].k.value); how.hidden = false; } }, '+ Condition'), how = h('div.join', { hidden: true }, 'Keep rows with ', any);
        return ['Keep rows', [[null, h('div', null, how, box, more, known)]], () => {
            const tests = lines.map((l) => testOf(table, l.k.value, l.op.value, l.v)), [l] = lines, said = ['there', 'gone'].includes(l.op.value) ? '' : ` ${l.v.value.trim()}`;
            return { title: `${l.k.value} ${TESTS.find(([v]) => v === l.op.value)[1]}${said}`, body: `t.filter(${any.value === 'or' && tests.length > 1 ? quote(tests.join(' or ')) : tests.map(quote).join(', ')})` };
        }, true];
    },
    'Add a column'(item) {
        const c = columnsFor(item.table), name = field('f-name', { placeholder: 'Name' }), what = field('f-formula', { placeholder: c.numbers.length > 1 ? `${inExpr(c.numbers[0])} * ${inExpr(c.numbers[1])}` : `year(${inExpr(c.dates[0] || c.all[0])})` });
        const put = (s) => { const a = what.selectionStart ?? what.value.length; what.setRangeText(s, a, what.selectionEnd ?? a, 'end'); what.focus(); };
        return ['Add a column', [['Name', name], ['Formula', what], [null, h('div.chips', null, c.all.map((k) => h('button', { type: 'button', onclick: () => put(inExpr(k)) }, k)))]], () => {
            const n = name.value.trim() || wrong('Give it a name', name), f = what.value.trim() || wrong('Fill in the formula', what);
            return { title: `With ${n}`, body: `t.derive({ ${keyText(n)}: ${quote(f)} })` };
        }, true];
    },
    'Join a table'(item, items, keys) {
        const others = items.filter((i) => i !== item && i.variable), all = item.table.names, known = keys.find((x) => x.from.name === rootOf(item).name && all.includes(x.from.column));
        if (!others.length) throw new Error('Add a second table first');
        const other = choice('f-other', others.map((i) => i.name), known && known.to.name), left = choice('f-left', all, known && known.from.column), right = h('select', { id: 'f-right' }), keep = choice('f-keep', [['left', 'Keep all rows'], ['inner', 'Only rows with a match'], ['anti', 'Only rows without a match']]);
        const it = () => others.find((i) => i.name === other.value), fit = () => { const { names } = it().table; right.replaceChildren(...names.map((k) => h('option', { value: k }, k))); right.value = known && known.to.name === other.value && left.value === known.from.column ? known.to.column : names.includes(left.value) ? left.value : names[0]; };
        other.onchange = () => { const same = all.find((k) => it().table.names.includes(k)); if (same) left.value = same; fit(); }; left.onchange = fit;
        if (!known) other.onchange(); else fit();
        return ['Join a table', [['Table', other], ['Where', left], ['is the same as', right], ['Rows', keep]], () => {
            const o = it(), a = left.value, b = right.value, mixed = typeOf(item.table, a) !== typeOf(o.table, b), cast = (k) => (mixed ? `.cast({ ${keyText(k)}: 'string' })` : ''), on = a === b ? quote(a) : `{ ${keyText(a)}: ${quote(b)} }`;
            return { title: `${keep.value === 'anti' ? 'Without' : 'With'} ${o.name}`, others: [o.variable], body: `t${cast(a)}.join(${onceEach(o.table, b, cast(b))}, { on: ${on}, how: '${keep.value}'${keep.value === 'anti' ? '' : ", validate: 'many-to-one'"} })` };
        }];
    },
    'Summarise'(item) {
        const c = columnsFor(item.table), by = choice('f-by', c.all, c.few[0]), by2 = choice('f-by2', [['', 'Nothing more'], ...c.all]), value = choice('f-value', [['', 'Count of rows'], ...c.all], c.numbers[0]), how = howOf(value, HOW);
        return ['Summarise', [['One row for each', by], ['and', by2], ['Value', value], ['As', how]], () => {
            const v = value.value; if (v && how.value !== 'nunique' && typeOf(item.table, v) !== 'number' && !['min', 'max'].includes(how.value)) wrong(`${v} does not hold numbers`, value);
            const by_ = [...new Set([by.value, by2.value].filter(Boolean))];
            return { title: `${v || 'Rows'} by ${by_.join(' and ')}`, body: `t.groupBy(${by_.map(quote).join(', ')}).agg(${aggOf(v, how.value)}).sort(${quote(`${v ? inExpr(v) : 'rows'} desc`)})` };
        }];
    },
    'Summarise by time'(item) {
        const c = columnsFor(item.table);
        if (!c.dates.length) throw new Error('This table has no dates');
        const time = choice('f-time', c.dates), every = choice('f-every', EVERY, '1mo'), value = choice('f-value', [['', 'Count of rows'], ...c.numbers], c.numbers[0]), how = howOf(value, HOW.slice(0, 5));
        return ['Summarise by time', [['Dates', time], ['One row for each', every], ['Value', value], ['As', how]], () => ({ title: `${value.value || 'Rows'} by ${EVERY.find(([v]) => v === every.value)[1].toLowerCase()}`, body: `t.resample({ time: ${quote(time.value)}, every: '${every.value}', agg: ${aggOf(value.value, how.value)}, fill: 0 })` })];
    },
    'Cross table'(item) {
        const c = columnsFor(item.table), rows = choice('f-rows', c.all, c.few[1] || c.all[0]), cols = choice('f-columns', c.few, c.few[0]), value = choice('f-value', c.numbers, c.numbers[0]), how = choice('f-how', HOW.slice(0, 5));
        if (!c.few.length || !c.numbers.length) throw new Error('A cross table needs a column with few values and one with numbers');
        return ['Cross table', [['Rows', rows], ['Columns', cols], ['Value', value], ['As', how]], () => { if (rows.value === cols.value) wrong('Rows and columns are the same', cols); return { title: `${value.value} by ${rows.value} and ${cols.value}`, body: `t.pivot({ index: ${quote(rows.value)}, columns: ${quote(cols.value)}, values: ${quote(value.value)}, agg: '${how.value}', fill: 0 })` }; }];
    },
    'Columns into rows'(item) {
        const c = columnsFor(item.table), some = ticks(c.all, alike(c.numbers)), names = field('f-names', { value: 'name' }), values = field('f-values', { value: 'value' });
        return ['Columns into rows', [[null, some.el], ['Their names go into', names], ['Their values into', values]], () => { const k = some.chosen; if (k.length < 2) wrong('Choose two columns or more'); return { title: 'One value a row', body: `t.unpivot({ columns: [${k.map(quote).join(', ')}], names: ${quote(names.value.trim() || 'name')}, values: ${quote(values.value.trim() || 'value')} })` }; }, true];
    },
    'Sort'(item) {
        const c = columnsFor(item.table), by = choice('f-by', c.all, c.numbers[0]), way = choice('f-way', [['', 'Smallest first'], [' desc', 'Largest first']], c.numbers.length ? ' desc' : '');
        return ['Sort', [['By', by], ['Order', way]], () => ({ title: `Sorted by ${by.value}`, body: `t.sort(${quote(`${inExpr(by.value)}${way.value}`)})` })];
    },
    'Choose columns'(item) {
        const some = ticks(item.table.names, item.table.names);
        return ['Choose columns', [[null, some.el]], () => { const k = some.chosen; if (!k.length) wrong('Choose a column'); return { title: `Only ${k.length > 3 ? `${k.length} columns` : k.join(', ')}`, body: `t.select(${k.map(quote).join(', ')})` }; }, true];
    },
    'Add rows of a table'(item, items) {
        const others = items.filter((i) => i !== item && i.variable);
        if (!others.length) throw new Error('Add a second table first');
        const other = choice('f-other', others.map((i) => i.name));
        return ['Add rows of a table', [['Table', other]], () => ({ title: `With the rows of ${other.value}`, others: [others.find((i) => i.name === other.value).variable], body: 't.concat(o)' })];
    },
};
export const STEPS = Object.keys(FORMS);

/** The step a form makes as it stands there at first. */
export const firstStep = (kind, item, items, keys) => FORMS[kind](item, items, keys)[2]();
/** Asks for a step of a kind on `item`. */
// --- putting values right -----------------------------------------------------------------------------------------
/** The values of a text column that keep it from being dates or numbers: `{ to: 'date' | 'number', odd: [text] }`, or null. */
export function oddOnes(table, k) {
    const c = table.columns.get(k);
    if (!c || c.type !== 'string') return null;
    const all = [...new Set(c.dict)].filter((s) => s.trim()), d = detectDates(all), number = all.filter((s) => Number.isFinite(Number(s)));
    if (d) { const odd = all.filter((s) => Number.isNaN(d.parse(s))); return odd.length ? { to: 'date', odd } : null; }
    return number.length > all.length / 2 && number.length < all.length ? { to: 'number', odd: all.filter((s) => !Number.isFinite(Number(s))) } : null;
}
/** Asks what each odd value should be; then the column holds dates, or numbers. One left empty is missing. */
export function oddForm(table, k) {
    const { to, odd } = oddOnes(table, k), rows = odd.map((s, i) => [s, h('input', { id: `f-odd-${i}`, type: to === 'date' ? 'date' : 'text' })]), at = `r[${quote(k)}]`;
    return form(`Correct ${k}`, 'Correct', rows, () => {
        const pairs = rows.map(([s, el]) => { const v = el.value.trim(); if (v && to === 'number' && !Number.isFinite(Number(v))) wrong(`${k} holds numbers`, el); return `${quote(s)}: ${v ? quote(v) : 'null'}`; });
        return { label: 'Correct', title: `${k} corrected`, body: `t.derive({ ${keyText(k)}: (r) => { const right = { ${pairs.join(', ')} }; return ${at} in right ? right[${at}] : ${at}; } }).cast({ ${keyText(k)}: '${to}' })` };
    });
}
/** Asks what the value of one cell should be: in its row, or wherever the column says the same. */
export function cellForm(table, k, row) {
    const c = table.columns.get(k), type = typeOf(table, k), was = c.get(row), at = `r[${quote(k)}]`, day = type === 'date' && was !== null && +was % 86400000 === 0;
    let same = 0;
    if (was !== null && type !== 'date') for (let i = 0; i < table.rowCount; i++) if (c.get(i) === was) same++;
    const value = type === 'bool' ? choice('f-value', [['true', 'yes'], ['false', 'no'], ['', 'empty']], was === null ? '' : String(was)) : h('input', { id: 'f-value', type: type === 'date' ? (day || was === null ? 'date' : 'datetime-local') : 'text', spellcheck: false, value: was === null ? '' : type === 'date' ? was.toISOString().slice(0, day ? 10 : 19) : String(was) });
    const where = choice('f-where', [['row', 'Only here'], ['all', `All ${same.toLocaleString('en-US')} like it`]]);
    return form('Correct a value', 'Correct', [[k, value], ...(same > 1 ? [['Where', where]] : [])], () => {
        const s = value.value.trim(), all = same > 1 && where.value === 'all';
        const to = !s ? 'null' : type === 'number' ? (Number.isFinite(Number(s)) ? String(Number(s)) : wrong(`${k} holds numbers`, value)) : type === 'bool' ? s : type === 'date' ? `new Date('${s}Z')`.replace(/('\d{4}-\d\d-\d\d)Z'/, "$1'") : quote(s);
        const by = all || same === 1, test = by ? `${at} === ${type === 'string' ? quote(was) : String(was)}` : `i === ${row}`;
        return { title: `${k} corrected`, body: `t.derive({ ${keyText(k)}: ${by ? '(r)' : '(r, i)'} => (${test} ? ${to} : ${at}) })` };
    });
}

export async function stepForm(kind, item, items, keys) {
    const [title, rows, make, wide] = FORMS[kind](item, items, keys);
    return form(title, 'Add step', rows, make, { wide: !!wide });
}
