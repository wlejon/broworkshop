// lib/frame/io.js — tables from files and to them: CSV, TSV, JSON, JSON lines,
// Arrow, Parquet and .brotable, by the file's own first bytes or its ending;
// and tables handed to bro.table and taken from SQLite.

import { readArrow, writeArrow } from './arrow.js';
import { Column, infer } from './column.js';
import { plainBytes } from './bytes.js';
import { readCSV, readTexts, writeCSV } from './csv.js';
import { detectDates } from './dates.js';
import { parquetBytes, parquetSchema, readParquet, writeParquet } from './parquet.js';
import { Query, Table, frame } from './table.js';

const table = (r) => new Table(r.columns, r.n, r.notes);

/** The format of bytes, from how they begin, or else of a name. */
function formatOf(b, name = '') {
    const s = String.fromCharCode(...b.subarray(0, 8));
    if (s.startsWith('PAR1')) return 'parquet';
    if (s.startsWith('ARROW1') || (b[0] === 255 && b[1] === 255 && b[2] === 255 && b[3] === 255)) return 'arrow';
    const end = (/\.([a-z0-9]+)(?:\.gz)?$/i.exec(name) || [])[1];
    const known = { csv: 'csv', tsv: 'tsv', tab: 'tsv', txt: 'csv', json: 'json', jsonl: 'jsonl', ndjson: 'jsonl', parquet: 'parquet', arrow: 'arrow', feather: 'arrow', ipc: 'arrow', brotable: 'brotable' }[(end || '').toLowerCase()];
    if (known) return known;
    const first = s.replace(/^\u00ef\u00bb\u00bf/, '').trim()[0];
    return first === '{' ? 'jsonl' : first === '[' ? 'json' : 'csv';
}

/** Bytes or text as a Table. `format` 'csv', 'tsv', 'json', 'jsonl', 'arrow' or 'parquet' where it should not be told from them; the rest are the format's own options. */
export function parseTable(source, { format, name, ...options } = {}) {
    let b = typeof source === 'string' ? null : plainBytes(source);
    if (b && b[0] === 31 && b[1] === 139) { b = plainBytes(require('zlib').gunzipSync(b)); source = b; }
    format = format || formatOf(b || new TextEncoder().encode(source.slice(0, 16)), name);
    if (format === 'parquet') return table(readParquet(b, options));
    if (format === 'arrow') return table(readArrow(b, options));
    if (format === 'json' || format === 'jsonl') return table(readJSON(b ? new TextDecoder().decode(b) : source, options));
    if (format === 'csv' || format === 'tsv') return table(readCSV(b || source, format === 'tsv' ? { delimiter: '\t', ...options } : options));
    throw new Error(`frame: no format "${format}"; there are csv, tsv, json, jsonl, arrow, parquet and (from a path) brotable`);
}

/** The file's table. `notes` of it say how each column was read, and what was odd. */
export function readTable(path, options = {}) {
    if ((options.format || formatOf(new Uint8Array(0), path)) === 'brotable') return frame(bro.table.load(path), options.types);
    if (isParquet(path)) return withFile(path, (read, size) => named(table(readParquet(read, { ...options, size })), path));
    return named(parseTable(require('fs').readFileSync(path), { name: path, ...options }), path);
}
/** The same, the file read without holding up the page. */
export async function loadTable(path, options = {}) {
    if (formatOf(new Uint8Array(0), path) === 'brotable') return readTable(path, options);
    return named(parseTable(await require('fs').promises.readFile(path), { name: path, ...options }), path);
}
const named = (t, path) => { t.notes.path = path; return t; };

/**
 * A query over a file that is not read until its answer is: of Parquet only the
 * columns the query uses are read, of CSV only they are parsed.
 */
export function scan(path, options = {}) {
    let names = null, kept = null;
    if (isParquet(path)) names = withFile(path, (read, size) => parquetSchema(read, size).leaves.filter((l) => !l.repeats).map((l) => l.name));
    const load = (need) => {
        // The file may change between two readings; the names do not.
        if (kept && (!kept.need || (need && [...need].every((k) => kept.need.has(k))))) return kept.t;
        const t = readTable(path, need ? { ...options, need } : options);
        kept = { need, t };
        return t;
    };
    return new Query({ names, load, title: path }, [], names);
}

const isParquet = (path) => /\.(parquet|pq)$/i.test(path);
function withFile(path, f) {
    const fs = require('fs'), fd = fs.openSync(path);
    try {
        const size = fs.fstatSync(fd).size;
        return f((from, length) => { const b = new Uint8Array(length), n = fs.readSync(fd, b, 0, length, from); if (n < length) throw new Error(`frame: ${path} ends too soon`); return b; }, size);
    } finally { fs.closeSync(fd); }
}

/** The cells of a Parquet file's column as the bytes they are, a Uint8Array for each row or null: of a path, or of a file's bytes. */
export const readBytes = (source, column) => (typeof source === 'string' ? withFile(source, (read, size) => parquetBytes(read, column, { size })) : parquetBytes(source, column));

/** A table as bytes or text in a format. */
export function formatTable(data, format, options = {}) {
    const t = frame(data).table();
    if (format === 'csv') return writeCSV(t, options);
    if (format === 'tsv') return writeCSV(t, { delimiter: '\t', ...options });
    if (format === 'jsonl') { const out = []; for (const r of t) out.push(JSON.stringify(plainRow(r, t))); return out.join('\n') + '\n'; }
    if (format === 'json') return JSON.stringify(t.rows().map((r) => plainRow(r, t)));
    if (format === 'arrow') return writeArrow(t, options);
    if (format === 'parquet') return writeParquet(t, options);
    throw new Error(`frame: no format "${format}" to write; there are csv, tsv, json, jsonl, arrow and parquet`);
}
const plainRow = (r, t) => { for (const [k, c] of t.columns) if (c.day && r[k]) r[k] = r[k].toISOString().slice(0, 10); return r; };

/** Writes a table as the path's ending says (.csv .tsv .json .jsonl .arrow .feather .parquet .brotable, and .gz after a text one). */
export function writeTable(data, path, options = {}) {
    const format = options.format || formatOf(new Uint8Array(0), path.toLowerCase().endsWith('.pq') ? path + '.parquet' : path);
    if (!options.format && !/\.(csv|tsv|tab|txt|json|jsonl|ndjson|arrow|feather|ipc|parquet|pq|brotable)(\.gz)?$/i.test(path)) throw new Error(`frame: ${path} does not say what to write; end it in .csv, .tsv, .json, .jsonl, .arrow or .parquet`);
    if (format === 'brotable') { toBroTable(data).save(path, options); return path; }
    let out = formatTable(data, format, options);
    if (/\.gz$/i.test(path)) out = require('zlib').gzipSync(typeof out === 'string' ? new TextEncoder().encode(out) : out);
    require('fs').writeFileSync(path, out);
    return path;
}

// --- JSON -------------------------------------------------------------------------------------------------------

/** Objects in objects as columns with a dot between; lists as their JSON. */
function flatten(o, into = {}, path = '') {
    for (const k in o) { const v = o[k]; if (v !== null && typeof v === 'object' && !Array.isArray(v)) flatten(v, into, `${path}${k}.`); else into[path + k] = Array.isArray(v) ? JSON.stringify(v) : v; }
    return into;
}

/**
 * JSON lines, or a JSON list of rows (or of { name: list } columns), as
 * `{ columns, n, notes }`. Texts that are dates throughout become dates;
 * `types` and `dayFirst` as for CSV; `key` names the list inside a wrapping object.
 */
export function readJSON(text, { types = {}, dayFirst, key, need = null } = {}) {
    const notes = { format: 'json', problems: [], warnings: [], types: {} };
    let rows = null;
    const s = text.replace(/^\ufeff/, '').trimStart();
    try { rows = JSON.parse(s); } catch (e) { if (s[0] === '[') throw new Error(`frame: this JSON cannot be read: ${e.message}`); }
    if (rows && key) rows = key.split('.').reduce((o, k) => o && o[k], rows);
    if (rows && !Array.isArray(rows)) {
        const lists = Object.entries(rows).filter(([, v]) => Array.isArray(v)), same = lists.length && lists.length === Object.keys(rows).length && lists.every(([, v]) => v.length === lists[0][1].length) && lists.every(([, v]) => v.every((x) => x === null || typeof x !== 'object'));
        if (same) rows = Array.from({ length: lists[0][1].length }, (_, i) => Object.fromEntries(lists.map(([k, v]) => [k, v[i]])));
        else if (lists.length === 1 && lists[0][1].some((x) => x && typeof x === 'object')) { notes.problems.push(`the rows are under "${lists[0][0]}"; what lies beside it is left out`); rows = lists[0][1]; } else rows = [rows];
    }
    if (!rows) {
        notes.format = 'jsonl'; rows = [];
        let bad = 0, first = 0;
        s.split('\n').forEach((line, i) => { if (!line.trim()) return; try { rows.push(JSON.parse(line)); } catch { if (!bad++) first = i + 1; } });
        if (!rows.length) throw new Error('frame: this is neither JSON nor JSON lines');
        if (bad) notes.problems.push(`${bad} lines are no JSON and are left out, the first of them line ${first}`);
    }
    const cells = new Map(), n = rows.length;
    rows.forEach((r, i) => {
        const o = r !== null && typeof r === 'object' && !Array.isArray(r) ? flatten(r) : Array.isArray(r) ? Object.fromEntries(r.map((v, j) => [`column_${j + 1}`, v !== null && typeof v === 'object' ? JSON.stringify(v) : v])) : { value: r };
        for (const k in o) { let c = cells.get(k); if (!c) cells.set(k, (c = new Array(n).fill(null))); c[i] = o[k]; }
    });
    const columns = new Map();
    for (const [k, v] of cells) {
        if (need && !need.has(k)) continue;
        const { kinds } = infer(v), names = Object.keys(kinds);
        let c = Column.from(v, types[k] && types[k] !== 'date' ? types[k] : undefined), why = types[k] ? `${types[k]}, as asked` : names.length ? `every value is a ${names[0]}` : 'every value is missing';
        if (names.length > 1 && !types[k]) { why = `text, since it holds ${names.map((x) => `${kinds[x]} ${x}s`).join(' and ')}`; notes.warnings.push(`${k}: mixed kinds of value (${names.map((x) => `${kinds[x]} ${x}s`).join(', ')}), kept as text`); }
        else if (c.type === 'string' && (types[k] === 'date' || (!types[k] && detectDates(c.dict, dayFirst)))) { const r = readTexts(c, { dayFirst }); if (r.column.type === 'date') { c = r.column; why = r.why; } else if (types[k]) c = c.cast('date'); if (r.warn) notes.warnings.push(`${k}: ${r.warn}`); }
        columns.set(k, c); notes.types[k] = { type: c.type, why };
    }
    return { columns, n, notes };
}

// --- the engine's own tables ---------------------------------------------------------------------------------------

/** A bro.table of the same rows, for its indexes, live queries, GPU buffers and timelines. */
export function toBroTable(data) {
    const t = frame(data).table();
    if (!t.rowCount) return bro.table.create([...t.columns].map(([k, c]) => [k, c.type === 'string' ? 'dict' : c.type === 'date' && !c.day ? 'timestamp' : c.type]));
    // As Arrow, whole columns go in at once, missing values and dates among them; insertMany() would take those by the row.
    return bro.table.fromArrowIpc(writeArrow(t, { stream: true }));
}

/** The rows of an SQLite query: fromSQLite('data.db', 'SELECT * FROM sales WHERE year = ?', 2024). */
export function fromSQLite(database, sql, ...params) {
    const own = typeof database === 'string', db = own ? new (require('sqlite').DatabaseSync)(database) : database;
    try { const t = frame(db.prepare(sql).all(...params)); return new Table(t.columns, t.rowCount, { format: 'sqlite', query: sql, problems: [], warnings: [], types: {} }); } finally { if (own) db.close(); }
}
