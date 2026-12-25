// lib/frame/csv.js — CSV and TSV, read from bytes and written.
//
// Fields are found in one pass over the bytes and never become strings unless
// they stay text: numbers are read where they lie, and each different text is
// decoded once. A column gets the narrowest type that every one of its cells
// has; when a few cells stand in the way it stays text, loses nothing, and
// `notes.types[name]` says which cells and what to ask for instead.

import { ByteDict } from './bytes.js';
import { Column, I32_NULL, fromFloat64 } from './column.js';
import { detectDates, formatDate, parseISO } from './dates.js';

export const MISSING = ['', 'NA', 'N/A', '#N/A', 'n/a', 'NaN', 'nan', 'null', 'NULL', 'Null', 'None'];
const YES = new Set(['true', 'yes', 't', 'y']), NO = new Set(['false', 'no', 'f', 'n']);

const decoder = new TextDecoder();
const quote = (s) => JSON.stringify(s.length > 40 ? s.slice(0, 40) + '…' : s);
const say = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** Text or bytes in any of the encodings such files come in, as UTF-8 bytes. */
function utf8(source, notes) {
    if (typeof source === 'string') return new TextEncoder().encode(source.charCodeAt(0) === 0xfeff ? source.slice(1) : source);
    let b = source instanceof Uint8Array ? source : new Uint8Array(source.buffer || source, source.byteOffset || 0, source.byteLength);
    const again = (name) => { notes.encoding = name; return new TextEncoder().encode(new TextDecoder(name).decode(b)); };
    if (b[0] === 0xff && b[1] === 0xfe) return again('utf-16le');
    if (b[0] === 0xfe && b[1] === 0xff) return again('utf-16be');
    if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) b = b.subarray(3);
    if (!validUTF8(b)) { notes.problems.push('the bytes are not UTF-8; read as Windows-1252'); return again('windows-1252'); }
    return b;
}
function validUTF8(b) {
    for (let i = 0; i < b.length; i++) {
        const c = b[i];
        if (c < 0x80) continue;
        const more = c >= 0xc2 && c < 0xe0 ? 1 : c >= 0xe0 && c < 0xf0 ? 2 : c >= 0xf0 && c < 0xf5 ? 3 : -1;
        if (more < 0) return false;
        for (let k = 0; k < more; k++) if ((b[++i] & 0xc0) !== 0x80) return false;
    }
    return true;
}

/** Where every field lies: `{ S, E, R, rows, open }`. Field f is bytes S[f] to E[f], S[f] is ~start where quotes in it are doubled; row r's fields are R[r] to R[r + 1]. */
function split(b, delim, q, from = 0, to = b.length, most = Infinity) {
    let S = new Int32Array(4096), E = new Int32Array(4096), R = new Int32Array(1024), f = 0, r = 0, p = from, open = false;
    const grow = (a) => { const x = new Int32Array(a.length * 2); x.set(a); return x; };
    while (p < to && r < most) {
        // Blank lines are no rows.
        if (b[p] === 10 || b[p] === 13) { p++; continue; }
        if (r + 2 > R.length) R = grow(R);
        R[r++] = f;
        for (;;) {
            let s = p, e;
            if (b[p] === q) {
                let twice = false;
                s = ++p;
                for (;;) { while (p < to && b[p] !== q) p++; if (b[p + 1] === q && p + 1 < to) { twice = true; p += 2; } else break; }
                if (p >= to) open = true;
                e = p++;
                while (p < to && b[p] !== delim && b[p] !== 10 && b[p] !== 13) p++;
                if (twice) s = ~s;
            } else {
                while (p < to) { const c = b[p]; if (c === delim || c === 10 || c === 13) break; p++; }
                e = p;
            }
            if (f === S.length) { S = grow(S); E = grow(E); }
            S[f] = s; E[f++] = Math.min(e, to);
            if (p >= to) break;
            if (b[p] === delim) { p++; continue; }
            p += b[p] === 13 && b[p + 1] === 10 ? 2 : 1;
            break;
        }
    }
    R[r] = f;
    return { S, E, R, rows: r, open };
}

function sniff(b, q) {
    let to = Math.min(b.length, 65536);
    if (to < b.length) while (to > 0 && b[to - 1] !== 10) to--;
    let best = { score: -1 };
    for (const d of [',', '\t', ';', '|']) {
        const { R, rows } = split(b, d.charCodeAt(0), q, 0, to || b.length, 100), widths = new Map();
        for (let r = 0; r < rows; r++) { const w = R[r + 1] - R[r]; widths.set(w, (widths.get(w) || 0) + 1); }
        let width = 1, times = 0;
        for (const [w, t] of widths) if (t > times || (t === times && w > width)) { width = w; times = t; }
        const score = width > 1 ? times / rows + Math.min(width, 50) / 1000 : 0;
        if (score > best.score) best = { score, d, width };
    }
    return best;
}

const POWERS = Float64Array.from({ length: 23 }, (_, i) => Number('1e' + i));
/** What one column's fields hold. */
class Fields {
    constructor(b, cut, j, first, count, missing) { this.b = b; this.cut = cut; this.j = j; this.first = first; this.n = count; this.missing = missing; this.zeros = -1; this.big = -1; }
    /** The field of a row, -1 where the row is too short. */
    at(r) { const { R } = this.cut, f = R[r + this.first] + this.j; return f < R[r + this.first + 1] ? f : -1; }
    text(f) { const { S, E } = this.cut, s = S[f]; return s < 0 ? decoder.decode(this.b.subarray(~s, E[f])).replace(/""/g, '"') : decoder.decode(this.b.subarray(s, E[f])); }

    /** A plain number from its bytes; NaN where it is none, undefined where the field is empty. */
    number(f, r) {
        const { S, E } = this.cut, b = this.b;
        let s = S[f], e = E[f];
        if (s < 0) return NaN;
        while (s < e && b[s] === 32) s++;
        while (e > s && b[e - 1] === 32) e--;
        if (s === e) return undefined;
        let p = s, neg = false, m = 0, digits = 0, after = -1;
        if (b[p] === 45) { neg = true; p++; } else if (b[p] === 43) p++;
        if (b[p] === 48 && p + 1 < e && b[p + 1] >= 48 && b[p + 1] <= 57 && this.zeros < 0) this.zeros = r;
        for (; p < e; p++) {
            const c = b[p] - 48;
            if (c >= 0 && c <= 9) { m = m * 10 + c; digits++; if (after >= 0) after++; } else if (b[p] === 46 && after < 0) after = 0; else break;
        }
        // Up to 15 digits over a power of ten that is held exactly divide to the nearest double.
        if (p === e && digits && digits <= 15) return (neg ? -1 : 1) * (after > 0 ? m / POWERS[after] : m);
        if (p < e && !((b[p] === 101 || b[p] === 69) && digits)) return NaN;
        const v = Number(decoder.decode(b.subarray(s, e)));
        if (after < 0 && p === e && Math.abs(v) > Number.MAX_SAFE_INTEGER && this.big < 0) this.big = r;
        return v;
    }

    /** All cells as plain numbers, or null and why not. */
    numbers() {
        const n = this.n, out = new Float64Array(n), odd = [];
        let whole = true, bad = 0, real = 0;
        for (let r = 0; r < n; r++) {
            const f = this.at(r), v = f < 0 ? undefined : this.number(f, r);
            out[r] = v === undefined ? NaN : v;
            if (v === undefined) continue;
            if (v === v) { real++; if (v !== Math.trunc(v) || v > 2147483647 || v <= I32_NULL) whole = false; continue; }
            const s = this.text(f).trim();
            if (this.missing.has(s)) continue;
            bad++;
            if (odd.length < 5) odd.push({ row: r, text: s });
            // Past saving: the column is text, and the rest need not be looked at.
            if (bad > 100 && bad > real) break;
        }
        return { out, whole, bad, odd, real };
    }

    /** The cells as texts, each different one decoded once. */
    texts() {
        const n = this.n, { S, E } = this.cut, b = this.b, codes = new Int32Array(n), dict = new ByteDict();
        for (let r = 0; r < n; r++) { const f = this.at(r); codes[r] = f < 0 ? -1 : S[f] < 0 ? dict.words.code(this.text(f)) : dict.code(b, S[f], E[f]); }
        // Words that stand for a missing value go out of the dictionary.
        let gone = false;
        const map = new Int32Array(dict.dict.length), kept = [];
        dict.dict.forEach((s, i) => { if (this.missing.has(s.trim())) { map[i] = -1; gone = true; } else { map[i] = kept.length; kept.push(s); } });
        if (gone) for (let r = 0; r < n; r++) if (codes[r] >= 0) codes[r] = map[codes[r]];
        return new Column('string', codes, { dict: kept });
    }
}

/** Numbers as people write them: 1,234.5, $12, 45%, (300), 1.234,56. `{ parse, form, unit }`, `unit` the currency sign all of them have, or null. */
export function writtenNumbers(texts, commaIsDecimal) {
    const some = texts.slice(0, 5000), number = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+`, usual = new RegExp(String.raw`^\(?\s*[-+]?\s*[$€£¥]?\s*[-+]?(?:${number})\s*(?:%|[$€£¥])?\s*\)?$`);
    const other = /^\(?\s*[-+]?\s*[$€£¥]?\s*[-+]?(?:\d{1,3}(?:[. ]\d{3})+|\d+)(?:,\d+)?\s*(?:%|[$€£¥])?\s*\)?$/;
    const decimal = commaIsDecimal ?? some.some((s) => /,(\d{1,2}|\d{4,})\D*$/.test(s) || /\.\d{3},/.test(s)), re = decimal ? other : usual;
    if (!some.length || !some.every((s) => re.test(s.trim())) || !some.some((s) => /\d/.test(s))) return null;
    const share = some.filter((s) => s.includes('%')).length, money = some.some((s) => /[$€£¥]/.test(s)), grouped = decimal ? some.some((s) => /\d[. ]\d{3}/.test(s)) : some.some((s) => s.includes(','));
    // Some with a % and some without cannot be told apart once they are numbers.
    if (share && share < some.length) return null;
    const parse = (s) => {
        const t = s.trim();
        if (!re.test(t)) return NaN;
        const x = Number(t.replace(decimal ? /[. $€£¥%()+-]/g : /[,\s$€£¥%()+-]/g, '').replace(',', '.'));
        return ((t.includes('-') || t[0] === '(') ? -1 : 1) * (share ? x / 100 : x);
    };
    const signs = money ? new Set(some.map((s) => (/[$€£¥]/.exec(s) || [''])[0])) : new Set();
    return { parse, unit: signs.size === 1 ? [...signs][0] : null, form: [decimal && 'a comma before the decimals', grouped && 'marks between thousands', money && 'a currency sign', share && 'a % sign, so 45% is 0.45'].filter(Boolean).join(', ') || 'spaces or brackets' };
}

/** A text column as the type its texts have: `{ column, why, warn }`. */
export function readTexts(c, { dayFirst, commaIsDecimal, plain = null } = {}) {
    const dict = c.dict, n = c.length;
    const map = (f, type, day) => { const lut = Float64Array.from(dict, f), v = new Float64Array(n), d = c.data; for (let i = 0; i < n; i++) v[i] = d[i] < 0 ? NaN : lut[d[i]]; return fromFloat64(v, type, day); };
    if (!dict.length) return { column: new Column('f64', new Float64Array(n).fill(NaN)), why: 'every cell is empty' };
    const low = dict.length <= 12 && dict.map((s) => s.trim().toLowerCase());
    if (low && low.every((s) => YES.has(s) || NO.has(s)) && (low.some((s) => s.length > 1) || dict.length > 1)) return { column: map((s) => (YES.has(s.trim().toLowerCase()) ? 1 : 0), 'bool'), why: `only ${dict.slice(0, 4).map(quote).join(' and ')}` };
    const dates = detectDates(dict, dayFirst);
    if (dates) {
        const ms = dict.map(dates.parse), odd = dict.filter((s, i) => ms[i] !== ms[i]);
        if (!odd.length) return { column: map((s) => dates.parse(s), 'date', ms.every((x) => x % 86400000 === 0)), why: dates.why, warn: dates.ambiguous ? dates.why : null };
        return { column: c, why: `text: most cells are dates (${dates.form}), but ${say(odd.length)} different ones are not, such as ${odd.slice(0, 3).map(quote).join(', ')}; types: 'date' makes those missing`, warn: `dates with ${odd.length === 1 ? 'an odd one' : `${say(odd.length)} odd ones`} among them, kept as text` };
    }
    const w = writtenNumbers(dict, commaIsDecimal);
    if (w && !(plain && plain.zeros >= 0) && !(plain && plain.big >= 0)) { const v = dict.map(w.parse); if (v.every((x) => x === x)) return { column: map(w.parse, v.every((x) => Number.isInteger(x) && Math.abs(x) < 2147483647) ? 'i32' : 'f64'), why: `numbers written with ${w.form}`, unit: w.unit }; }
    return { column: c, why: `text, ${say(dict.length)} different` };
}

/** One column's fields as a column, with the reason. */
function readColumn(fields, wanted, options) {
    const { n } = fields;
    if (wanted && wanted !== 'number' && wanted !== 'f64' && wanted !== 'f32' && wanted !== 'i32') {
        const c = fields.texts();
        if (wanted === 'string') return { column: c, why: 'text, as asked' };
        let column = c.cast(wanted);
        if (wanted === 'date') { const d = detectDates(c.dict, options.dayFirst), parse = d ? d.parse : parseISO, ms = c.dict.map(parse); column = new Column('date', Float64Array.from(c.data, (k) => (k < 0 ? NaN : ms[k])), { day: ms.every((x) => x !== x || x % 86400000 === 0) }); }
        const lost = column.nullCount - c.nullCount;
        return { column, why: `${wanted}, as asked${lost ? `; ${say(lost)} cells could not be read so and are missing` : ''}`, warn: lost ? `${say(lost)} cells lost to being read as ${wanted}` : null };
    }
    const p = fields.numbers();
    if (wanted) {
        const c = p.bad ? fields.texts() : null, w = c && writtenNumbers(c.dict.filter((s) => /\d/.test(s)), options.commaIsDecimal), parse = w ? w.parse : Number;
        const v = c ? (() => { const lut = Float64Array.from(c.dict, parse); return Float64Array.from(c.data, (k) => (k < 0 ? NaN : lut[k])); })() : p.out, column = fromFloat64(v, wanted === 'number' ? 'f64' : wanted), lost = c ? column.nullCount - c.nullCount : 0;
        return { column, why: `numbers, as asked${lost ? `; ${say(lost)} cells could not be read so and are missing` : ''}`, warn: lost ? `${say(lost)} cells lost to being read as numbers` : null };
    }
    if (!p.bad && p.real && fields.zeros < 0 && fields.big < 0) return { column: fromFloat64(p.out, p.whole ? 'i32' : 'f64'), why: p.whole ? 'every cell is a whole number' : 'every cell is a number' };
    const c = fields.texts(), r = readTexts(c, { ...options, plain: fields });
    if (r.column !== c || !p.real) return r;
    if (!p.bad && fields.big >= 0) return { column: c, why: `text: whole numbers too long for a number to hold every digit, such as ${quote(c.get(fields.big))}` };
    if (!p.bad && fields.zeros >= 0) return { column: c, why: `text: digits with zeros in front, such as ${quote(c.get(fields.zeros))}, are codes and not amounts` };
    if (p.real > p.bad) return { column: c, why: `text: ${p.bad > 100 ? 'many' : say(p.bad)} of ${say(n)} cells are not numbers, such as ${p.odd.slice(0, 3).map((o) => `${quote(o.text)} (row ${o.row})`).join(', ')}; types: 'number' makes those missing`, warn: `mostly numbers, but ${p.odd.slice(0, 3).map((o) => quote(o.text)).join(', ')} keep it text` };
    return r;
}

/**
 * CSV as `{ columns, n, notes }`. Options: delimiter, header (true, false, or
 * told from the first row), types ({ zip: 'string' }), missing (the words that
 * mean it), dayFirst, commaIsDecimal, skip (lines before the table), maxRows,
 * quote; `need`, a Set, reads only those columns.
 */
export function readCSV(source, { delimiter, header, types = {}, missing = MISSING, dayFirst, commaIsDecimal, skip = 0, maxRows = Infinity, quote: q = '"', need = null } = {}) {
    const notes = { format: 'csv', problems: [], warnings: [], types: {} };
    let b = utf8(source, notes);
    if (b.length > 2147483000) throw new Error('frame: a CSV over 2 GB: read it in parts');
    for (let i = 0; i < skip; i++) { const e = b.indexOf(10); if (e < 0) break; b = b.subarray(e + 1); }
    const qc = q.charCodeAt(0), guess = delimiter ? { d: delimiter } : sniff(b, qc), d = guess.score === 0 ? ',' : guess.d || ',';
    notes.delimiter = d;
    const cut = split(b, d.charCodeAt(0), qc, 0, b.length, maxRows + 1), words = new Set(missing.map((s) => s.trim()));
    if (cut.open) notes.problems.push('a quote is opened and never closed: the rest of the file went into one field');
    if (!cut.rows) return { columns: new Map(), n: 0, notes };
    const width = cut.R[1], top = Array.from({ length: width }, (_, j) => new Fields(b, cut, j, 0, 1, words).text(j).trim());
    const values = top.filter((s) => s && (!Number.isNaN(Number(s)) || !Number.isNaN(parseISO(s))));
    // Years may head columns ("city, 2019, 2020"), when each is there once.
    const years = values.length > 1 && values.length < width && new Set(values).size === values.length && values.every((s) => /^(19|20)\d\d$/.test(s));
    const said = header ?? (!values.length || years);
    notes.header = said;
    if (header === undefined) notes.headerWhy = years ? 'the first row has names and years' : said ? 'the first row has no numbers or dates' : `the first row has ${quote(values[0])} in it, so it is data`;
    const names = [], used = new Set();
    top.forEach((s, j) => { const base = said && s ? s : `column_${j + 1}`; let k = base; for (let i = 2; used.has(k); i++) k = `${base}_${i}`; if (k !== base) notes.problems.push(`two columns are called "${base}"; the later one is "${k}"`); used.add(k); names.push(k); });

    const first = said ? 1 : 0, n = Math.min(maxRows, cut.rows - first);
    let off = 0, where = -1;
    for (let r = 0; r < n; r++) if (cut.R[r + first + 1] - cut.R[r + first] !== width) { off++; if (where < 0) where = r; }
    if (off) notes.problems.push(`${say(off)} rows have more or fewer fields than the ${width} of the first; row ${where} has ${cut.R[where + first + 1] - cut.R[where + first]}. What is lacking is missing, what is over is dropped`);
    const columns = new Map(), options = { dayFirst, commaIsDecimal };
    names.forEach((name, j) => {
        if (need && !need.has(name)) return;
        const r = readColumn(new Fields(b, cut, j, first, n, words), types[name], options);
        columns.set(name, r.column);
        notes.types[name] = { type: r.column.type, why: r.why, ...(r.unit ? { unit: r.unit } : {}) };
        if (r.warn) notes.warnings.push(`${name}: ${r.warn}`);
    });
    for (const k in types) if (!names.includes(k)) notes.problems.push(`types names "${k}", which is no column here`);
    return { columns, n, notes };
}

/** A table as CSV text; `delimiter` ',' and '' for a missing value unless told. */
export function writeCSV(t, { delimiter = ',', missing = '', header = true } = {}) {
    const need = new RegExp(`["\\r\\n${delimiter === '\t' ? '\\t' : '\\' + delimiter}]|^\\s|\\s$`), safe = (s) => (need.test(s) || (s === missing && s === '') ? '"' + s.replace(/"/g, '""') + '"' : s);
    const cells = [...t.columns.values()].map((c) => {
        const d = c.data;
        if (c.type === 'string') { const texts = c.dict.map(safe); return (i) => (d[i] < 0 ? missing : texts[d[i]]); }
        if (c.type === 'date') return (i) => (d[i] === d[i] ? formatDate(d[i], c.day) : missing);
        return (i) => { const v = c.get(i); return v === null ? missing : String(v); };
    });
    // Of a table with one column a missing value would be a blank line, which is no row.
    if (cells.length === 1 && missing === '') { const f = cells[0]; cells[0] = (i) => f(i) || '""'; }
    const out = [], n = t.rowCount;
    if (header) out.push([...t.columns.keys()].map(safe).join(delimiter));
    for (let i = 0; i < n; i++) { let s = ''; for (let j = 0; j < cells.length; j++) s += j ? delimiter + cells[j](i) : cells[j](i); out.push(s); }
    return out.join('\n') + '\n';
}
