// lib/frame/profile.js — what to know of a table before trusting it: what is
// missing, repeated, far out, constant, held as the wrong type, or dated at a
// time that cannot be. Data first; `text` says the same for reading.

import { formatDate, detectDates } from './dates.js';
import { writtenNumbers } from './csv.js';
import { anyMissing, groupRows } from './keys.js';
import { describe, pearson, quantileSorted, sorted } from './summary.js';

const DAY = 86400000;
const say = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
/** "1 row repeats", "3 rows repeat". */
const some = (k, what, one, more) => `${say(k)} ${what}${k === 1 ? '' : 's'} ${k === 1 ? one : more}`;
const share = (k, n) => { const p = (100 * k) / n; return `${p >= 10 || p === 0 ? Math.round(p) : p >= 0.1 ? p.toFixed(1) : '<0.1'}%`; };
const show = (v) => (typeof v === 'string' ? JSON.stringify(v.length > 30 ? v.slice(0, 30) + '…' : v) : v instanceof Date ? formatDate(+v, +v % DAY === 0) : typeof v === 'number' ? String(Number(v.toPrecision(6))) : String(v));

/**
 * `{ rows, columns: { name: {...} }, duplicates, related, warnings, text }`.
 * A warning is `{ kind, column, level, message, rows? }`, level 'high' for what
 * makes answers wrong and 'note' for what is good to know; `rows` are a few
 * places to look at. Options: `now` (dates after it are suspicious), `most`
 * (how many common values are listed), `correlations` (false to leave them out).
 */
export function profile(table, { now = Date.now(), most = 5, correlations = true } = {}) {
    const n = table.rowCount, warnings = [], columns = {};
    const warn = (kind, column, level, message, rows) => warnings.push({ kind, column, level, message, ...(rows && rows.length ? { rows } : {}) });
    if (!n) warn('empty', null, 'high', 'the table has no rows');
    for (const p of table.notes.problems || []) warn('reading', null, 'high', p);

    const alike = new Map();
    for (const [name, c] of table.columns) {
        const missing = c.nullCount, g = groupRows([c], n), distinct = g.size - (missing ? 1 : 0), there = n - missing, counts = new Int32Array(g.size);
        for (let i = 0; i < n; i++) counts[g.codes[i]]++;
        const top = topPlaces(counts, most + 1).filter((k) => !c.isNull(g.first[k])).slice(0, most).map((k) => ({ value: c.get(g.first[k]), count: counts[k] }));
        const o = (columns[name] = { type: c.type, missing, distinct, top });
        if (c.day) o.day = true;
        if (n && !there) { warn('empty', name, 'high', 'every value is missing'); continue; }
        if (!n) continue;
        if (missing) warn('missing', name, missing > n / 5 ? 'high' : 'note', `${say(missing)} of ${say(n)} missing (${share(missing, n)})`, places(n, (i) => c.isNull(i)));
        if (distinct === 1 && n > 1) warn('constant', name, 'note', `one value throughout: ${show(top[0].value)}${missing ? ', or missing' : ''}`);
        else if (there >= 20 && top[0].count > there * 0.95) warn('nearly constant', name, 'note', `${share(top[0].count, there)} of the values are ${show(top[0].value)}`);
        o.unique = distinct === there && there > 1;
        if (distinct > 1) alike.set(name, g);

        if (c.type === 'string') texts(o, name, c, counts, g, there, warn);
        else if (c.type === 'date') dates(o, name, c, now, there, warn);
        else if (c.type === 'bool') { let yes = 0; for (let i = 0; i < n; i++) if (c.data[i] === 1) yes++; o.true = yes; } else numbers(o, name, c, there, top, warn);
    }

    const duplicates = repeats(table, n, columns, warn), related = correlations ? relations(table, n, columns, alike, warn) : [];
    warnings.sort((a, b) => (a.level === b.level ? 0 : a.level === 'high' ? -1 : 1));
    const out = { rows: n, columns, duplicates, related, warnings };
    // Built when asked for; left out of JSON.
    Object.defineProperty(out, 'text', { enumerable: false, get: () => words(out, table) });
    return out;
}

function topPlaces(counts, k) {
    const best = [];
    for (let i = 0; i < counts.length; i++) {
        if (best.length === k && counts[i] <= counts[best[k - 1]]) continue;
        let j = best.length;
        while (j > 0 && counts[best[j - 1]] < counts[i]) j--;
        best.splice(j, 0, i);
        if (best.length > k) best.pop();
    }
    return best;
}
/** The first few rows for which something is so. */
function places(n, test, most = 5) { const out = []; for (let i = 0; i < n && out.length < most; i++) if (test(i)) out.push(i); return out; }

function numbers(o, name, c, there, top, warn) {
    const v = c.toFloat64(), n = v.length, d = describe(v);
    for (const k of ['mean', 'sd', 'min', 'q1', 'median', 'q3', 'max', 'skewness']) o[k] = d[k];
    let zeros = 0, negative = 0, endless = 0;
    for (let i = 0; i < n; i++) { if (v[i] === 0) zeros++; else if (v[i] < 0) negative++; if (v[i] === Infinity || v[i] === -Infinity) endless++; }
    o.zeros = zeros; o.negative = negative;
    if (endless) { warn('infinite', name, 'high', `${say(endless)} infinite values, which no mean or model outlives`, places(n, (i) => Math.abs(v[i]) === Infinity)); return; }
    if (there < 8 || o.distinct < 3) return;

    // Numbers that stand for "none": at an end, repeated, and far from all else.
    const s = sorted(v);
    for (const code of [d.min, d.max]) {
        if (!/^-?(9{2,}|1)$|^-?9{3,}\.0?$|^-8{2,}$/.test(String(code)) || (code === 1) || (code === -1 && (negative < 2 || negative !== count(s, -1)))) continue;
        const k = count(s, code), next = code === d.min ? s[k] : s[s.length - k - 1], apart = Math.abs(next - code), spread = Math.abs((code === d.min ? d.max : d.min) - next);
        if (k >= 2 && (code === -1 ? next >= 0 : apart > spread * 0.5)) warn('sentinel', name, 'high', `${say(k)} values are ${code}, apart from all others (${show(next)} is the nearest): most likely it stands for "missing"`, places(n, (i) => v[i] === code));
    }

    const iqr = d.q3 - d.q1;
    if (iqr > 0) {
        // Three spreads out where the data are even; on the log scale where they are drawn out to one side.
        const drawn = d.min > 0 && d.skewness > 2, f = drawn ? Math.log : (x) => x, q1 = f(d.q1), q3 = f(d.q3), lo = q1 - 3 * (q3 - q1), hi = q3 + 3 * (q3 - q1), far = (i) => f(v[i]) < lo || f(v[i]) > hi;
        let k = 0;
        for (let i = 0; i < n; i++) if (far(i)) k++;
        o.outliers = k;
        if (drawn) o.logScale = true;
        if (k) warn('outliers', name, k > there * 0.05 ? 'note' : 'high', `${some(k, 'value', 'lies', 'lie')} far from the rest: half are ${show(d.q1)} to ${show(d.q3)}, all are ${show(d.min)} to ${show(d.max)}`, places(n, far));
    }
    if (negative && negative <= there * 0.02 && there >= 50) warn('negative', name, 'note', `${say(negative)} negative values among ${say(there)}`, places(n, (i) => v[i] < 0));
    if (top.length && top[0].count > there * 0.3 && o.distinct > 20) warn('piled up', name, 'note', `${share(top[0].count, there)} of the values are exactly ${show(top[0].value)}, the rest are spread over ${say(o.distinct - 1)}`);
    if (o.unique && c.type === 'i32' && there > 20 && d.max - d.min === there - 1) { o.id = true; warn('id', name, 'note', 'counts the rows: an identifier, not a measurement'); }
}
/** How often `x` is in rising values. */
function count(s, x) { let k = 0; if (s[0] === x) while (s[k] === x) k++; else for (let i = s.length - 1; i >= 0 && s[i] === x; i--) k++; return k; }

function texts(o, name, c, counts, g, there, warn) {
    const n = c.length, used = [];
    for (let k = 0; k < g.size; k++) if (!c.isNull(g.first[k])) used.push({ text: c.get(g.first[k]), count: counts[k], row: g.first[k] });
    let blank = 0, short = Infinity, long = 0;
    for (const u of used) { if (!u.text.trim()) blank += u.count; short = Math.min(short, u.text.length); long = Math.max(long, u.text.length); }
    o.shortest = short; o.longest = long;
    if (blank) warn('blank', name, 'note', `${some(blank, 'value', 'is', 'are')} empty text, which does not count as missing`);

    // Numbers or dates held as text, with what keeps them from being it.
    const real = used.filter((u) => u.text.trim()), sum = (l) => l.reduce((s, u) => s + u.count, 0), numeric = real.filter((u) => Number.isFinite(Number(u.text))), total = sum(real), k = sum(numeric);
    const zeros = numeric.some((u) => /^[-+]?0\d/.test(u.text)), big = numeric.some((u) => Math.abs(Number(u.text)) > Number.MAX_SAFE_INTEGER);
    if (k === total && total) { if (!zeros && !big) warn('numbers as text', name, 'high', `every value is a number held as text; cast({ ${JSON.stringify(name)}: 'number' })`); else o.codes = true; }
    else if (k > total * 0.5) { const odd = real.filter((u) => !numeric.includes(u)).slice(0, 5); warn('mixed types', name, 'high', `${say(k)} of ${say(total)} values are numbers, the rest are text such as ${odd.slice(0, 3).map((u) => show(u.text)).join(', ')}`, odd.map((u) => u.row)); }
    else if (k && k > total * 0.02 && real.length > 2) warn('mixed types', name, 'note', `${say(k)} of ${say(total)} values are numbers among text`, numeric.slice(0, 5).map((u) => u.row));
    else if (total) {
        const list = real.map((u) => u.text), d = detectDates(list);
        if (d) { const odd = real.filter((u) => Number.isNaN(d.parse(u.text))); warn(odd.length ? 'mixed types' : 'dates as text', name, 'high', `${odd.length ? `most values are dates (${d.form}), but not ${odd.slice(0, 3).map((u) => show(u.text)).join(', ')}` : `the values are dates held as text (${d.form})`}`, odd.slice(0, 5).map((u) => u.row)); }
        else { const w = writtenNumbers(list); if (w) warn('numbers as text', name, 'high', `the values are numbers written with ${w.form}`); }
    }

    // The same word written two ways counts as two.
    if (!numeric.length || k < total) {
        const by = new Map();
        for (const u of real) { const key = u.text.trim().toLowerCase().normalize('NFKC').replace(/\s+/g, ' '); if (!by.has(key)) by.set(key, []); by.get(key).push(u); }
        const same = [...by.values()].filter((l) => l.length > 1);
        if (same.length) { o.variants = same.slice(0, 20).map((l) => l.map((u) => u.text)); warn('spelling', name, 'high', `${some(same.length, 'value', 'is', 'are')} written in more than one way, such as ${same[0].slice(0, 3).map((u) => show(u.text)).join(' and ')}: groups by it are split`, same[0].map((u) => u.row)); }
        else { const loose = real.filter((u) => u.text !== u.text.trim()); if (loose.length) warn('spaces', name, 'note', `${some(sum(loose), 'value', 'begins or ends', 'begin or end')} with a space`, loose.slice(0, 5).map((u) => u.row)); }
    }
    const none = real.filter((u) => /^(-+|\?+|\.|unknown|missing|none|n\.?a\.?|#ref!|#value!|#div\/0!|tbd|undefined|not available)$/i.test(u.text.trim()));
    if (none.length) warn('sentinel', name, 'high', `${some(sum(none), 'value', 'says', 'say')} ${none.slice(0, 3).map((u) => show(u.text)).join(', ')}, which may mean "missing"`, none.slice(0, 5).map((u) => u.row));
    const broken = real.filter((u) => /\ufffd|Ã[\u0080-\u00bf]|â€/.test(u.text));
    if (broken.length) warn('encoding', name, 'high', `${some(sum(broken), 'value', 'has', 'have')} letters damaged by a wrong encoding, such as ${show(broken[0].text)}`, broken.slice(0, 5).map((u) => u.row));
    if (!o.codes && o.distinct > 50 && o.distinct > there * 0.9) { o.id = o.unique; if (!o.unique && n > 100) warn('nearly unique', name, 'note', `${say(there - o.distinct)} of ${say(there)} values are repeats in a column that otherwise never repeats`); }
}

function dates(o, name, c, now, there, warn) {
    const v = c.data, n = v.length, s = sorted(v), at = (p) => new Date(quantileSorted(s, p)), lo = s[0], hi = s[s.length - 1];
    o.min = new Date(lo); o.median = at(0.5); o.max = new Date(hi);
    const test = (kind, level, f, say_) => { let k = 0; for (let i = 0; i < n; i++) if (f(v[i])) k++; if (k) warn(kind, name, level, say_(k), places(n, (i) => f(v[i]))); };
    test('suspicious dates', 'high', (x) => x > now + DAY, (k) => `${say(k)} dates lie in the future, up to ${formatDate(hi, true)}`);
    if (lo < 0 || s[Math.min(s.length - 1, 5)] > 365 * DAY || there < 6) test('suspicious dates', 'high', (x) => x === 0, (k) => `${say(k)} dates are 1970-01-01, what a time of 0 reads as`);
    const old = Date.UTC(1900, 0, 2);
    test('suspicious dates', 'high', (x) => x >= Date.UTC(1899, 11, 30) && x < old, (k) => `${say(k)} dates are ${formatDate(Date.UTC(1900, 0, 1), true)} or the days before, where spreadsheets count from`);
    test('suspicious dates', 'high', (x) => x < Date.UTC(1753, 0, 1), (k) => `${say(k)} dates lie before 1753, from ${formatDate(lo, true)}`);
    const q1 = quantileSorted(s, 0.05), q9 = quantileSorted(s, 0.95), wide = Math.max(q9 - q1, 30 * DAY);
    if (there >= 20) test('outliers', 'note', (x) => (x < q1 - 5 * wide || x > q9 + 5 * wide) && x !== 0 && x >= old && x <= now + DAY, (k) => `${say(k)} dates lie far from the others (${formatDate(q1, true)} to ${formatDate(q9, true)})`);
    if (there < 20) return;

    // A series by the day that leaves some out.
    const days = Float64Array.from(new Set(Array.from(s, (x) => Math.floor(x / DAY)))).sort(), steps = days.slice(1).map((d, i) => d - days[i]);
    if (steps.length < 10) return;
    const usual = quantileSorted(Float64Array.from(steps).sort(), 0.5), gap = Math.max(...steps);
    o.usualStep = usual;
    if (usual <= 31 && gap > 5 * usual && gap > 7 && days.length > (days[days.length - 1] - days[0]) / usual / 2) { const k = steps.indexOf(gap); warn('gap in time', name, 'note', `nothing for ${say(gap - 1)} days from ${formatDate((days[k] + 1) * DAY, true)}, where a date comes every ${usual === 1 ? 'day' : usual + ' days'} otherwise`); }
}

/** Rows that are the same in every column, and in every column but the identifiers. */
function repeats(table, n, columns, warn) {
    const cols = [...table.columns], count = (list) => {
        if (n < 2 || !list.length) return { rows: 0, places: [] };
        const g = groupRows(list.map((c) => c[1]), n);
        return { rows: n - g.size, places: n > g.size ? places(n, (i) => g.first[g.codes[i]] !== i) : [] };
    };
    // One column without repeats settles it for the whole row.
    const all = cols.some(([k]) => columns[k].unique && !columns[k].missing) ? { rows: 0, places: [] } : count(cols), out = { rows: all.rows };
    if (all.rows) warn('duplicates', null, 'high', `${some(all.rows, 'row', 'repeats', 'repeat')} an earlier one in every column (${share(all.rows, n)})`, all.places);
    const rest = cols.filter(([k]) => !columns[k].id && !(columns[k].unique && columns[k].type === 'string'));
    if (!all.rows && rest.length < cols.length && rest.length > 2) { const r = count(rest); out.butForIds = r.rows; if (r.rows > n * 0.001) warn('duplicates', null, 'note', `${some(r.rows, 'row', 'repeats', 'repeat')} an earlier one in all but ${cols.filter((c) => !rest.includes(c)).map((c) => c[0]).join(', ')}`, r.places); }
    return out;
}

/** Columns that say the same: equal throughout, one naming the other, or numbers that rise together. */
function relations(table, n, columns, alike, warn) {
    const out = [], names = [...alike.keys()];
    if (n < 10) return out;
    for (let i = 0; i < names.length && names.length <= 60; i++) for (let j = i + 1; j < names.length; j++) {
        const a = alike.get(names[i]), b = alike.get(names[j]);
        // The same groups, numbered as they are met, are the same numbers.
        if (a.size !== b.size || a.size > n / 2) continue;
        let k = 0;
        while (k < n && a.codes[k] === b.codes[k]) k++;
        if (k === n) { out.push({ a: names[i], b: names[j], kind: 'same groups' }); warn('same information', names[j], 'note', `goes one to one with ${names[i]}: each value of the one has its own of the other`); }
    }
    const numeric = names.filter((k) => ['f64', 'f32', 'i32'].includes(columns[k].type) && !columns[k].id && Number.isFinite(columns[k].sd)).slice(0, 40);
    // Up to 20,000 rows, evenly taken, are enough to see a tie this strong.
    const step = Math.max(1, Math.ceil(n / 20000)), cut = new Map(numeric.map((k) => { const v = table.columns.get(k).toFloat64(); return [k, step === 1 ? v : Float64Array.from({ length: Math.floor(n / step) }, (_, i) => v[i * step])]; }));
    for (let i = 0; i < numeric.length; i++) for (let j = i + 1; j < numeric.length; j++) {
        const r = pearson(cut.get(numeric[i]), cut.get(numeric[j]));
        if (Math.abs(r) < 0.8) continue;
        out.push({ a: numeric[i], b: numeric[j], kind: 'correlation', r });
        if (Math.abs(r) > 0.98) warn('same information', numeric[j], 'note', `follows ${numeric[i]} almost exactly (r = ${r.toFixed(3)}): in one model they stand in each other's way`);
    }
    // Values missing in the same rows were most likely lost together.
    const gaps = [...table.columns].filter(([, c]) => c.nullCount > 5 && c.nullCount < n).slice(0, 40).map(([k, c]) => [k, anyMissing([c], n), c.nullCount]);
    for (let i = 0; i < gaps.length; i++) for (let j = i + 1; j < gaps.length; j++) {
        if (gaps[i][2] !== gaps[j][2]) continue;
        let k = 0;
        while (k < n && gaps[i][1][k] === gaps[j][1][k]) k++;
        if (k === n) out.push({ a: gaps[i][0], b: gaps[j][0], kind: 'missing together', rows: gaps[i][2] });
    }
    return out;
}

function words(p, table) {
    const lines = [`${say(p.rows)} rows, ${table.columns.size} columns`], width = Math.min(28, Math.max(...[...table.columns.keys()].map((k) => k.length), 0));
    for (const [k, c] of Object.entries(p.columns)) {
        const range = c.min !== undefined ? `${show(c.min)} to ${show(c.max)}, median ${show(c.median)}` : (c.top || []).slice(0, 3).map((t) => `${show(t.value)} ×${say(t.count)}`).join(', ');
        lines.push(`  ${k.padEnd(width)}  ${c.type.padEnd(6)}  ${say(c.distinct)} different${c.missing ? `, ${say(c.missing)} missing` : ''}; ${range}`);
    }
    for (const w of p.warnings) lines.push(`${w.level === 'high' ? '!' : '-'} ${w.column === null ? 'table' : w.column}: ${w.message}${w.rows ? ` [rows ${w.rows.join(', ')}]` : ''}`);
    return lines.join('\n');
}
