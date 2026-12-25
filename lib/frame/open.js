// lib/frame/open.js — a table out of a file of any of the kinds there are, or
// several files as one. What was made of the file stands in the table's notes:
// lib/frame's `types`, `problems` and `warnings`, and `files`, each file with its
// size, when it was changed and its rows.

import { Column, Table, frame, parseTable, readTable } from './index.js';
import { isSum, readTexts, TOTAL } from './csv.js';
import { detectDates } from './dates.js';
import { geoSchema, isDegrees, readCentres } from './geoparquet.js';

export const KINDS = 'csv;tsv;tab;txt;gz;json;jsonl;ndjson;parquet;pq;arrow;feather;ipc;brotable;xlsx;xlsm;xls;ods;geojson;topojson;shp;kml;kmz;gpx;fgb';
const SHEETS = /\.(xlsx|xlsm|xls|ods)$/i, MAPS = /\.(geojson|topojson|shp|kml|kmz|gpx|fgb)(\.gz)?$/i, PARQUET = /\.(parquet|pq)$/i, JSONS = /\.(json|jsonl|ndjson)$/i;
const say = (n) => n.toLocaleString('en-US');

export const baseName = (p) => String(p).split(/[\\/]/).pop();
const folder = (p) => (/[\\/]/.test(p) ? p.replace(/[^\\/]*$/, '') : '');
const absolute = (p) => /^([A-Za-z]:|[\\/])/.test(p);

/** A path as it is on disk: from `root` when it does not say where it begins. */
export const resolve = (path, root = '') => (absolute(path) || !root ? path : `${root.replace(/[\\/]$/, '')}/${path}`);

/** A path with * in its file's name as the paths there are, in the order of their names with 2 before 10. */
export function expand(path, { root = '', files } = {}) {
    if (!/[*?]/.test(baseName(path))) return [path];
    const re = new RegExp('^' + baseName(path).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i'), dir = folder(path);
    const inside = files ? [...files.keys()].filter((k) => folder(k) === dir).map(baseName) : [];
    let names = inside.filter((n) => re.test(n));
    if (!names.length) { try { names = require('fs').readdirSync(resolve(dir || '.', root)).filter((n) => re.test(n)); } catch { names = []; } }
    if (!names.length) throw new Error(`data: no file is named like ${path}`);
    return names.sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map((n) => dir + n);
}

/** Size and time of a file, by which it is known to be the same one: `{ path, size, modified }`. */
export function stamp(path, { root = '', files } = {}) {
    if (files && files.has(path)) { const b = files.get(path); return { path, size: b.length, modified: null }; }
    const s = require('fs').statSync(resolve(path, root));
    return { path, size: s.size, modified: new Date(s.mtimeMs).toISOString() };
}

/**
 * A table of what `source` names: a path, one with * in it, a list of paths, or
 * rows as they are. Options: `sheet` and `header` (which row, from 1) of a
 * workbook, `layer` of a map file, `file` (the name of the column that says which
 * of several files a row is from, or false), and lib/frame's own (`types`,
 * `delimiter`, `dayFirst`, ...). `where` is `{ root, files }`, files a Map of
 * texts or bytes that stand for files.
 */
export function openSource(source, options = {}, where = {}) {
    if (typeof source !== 'string' && !(Array.isArray(source) && typeof source[0] === 'string')) { const t = frame(source).table(); return new Table(t.columns, t.rowCount, { format: 'rows', types: {}, problems: [], warnings: [], ...t.notes, files: [] }); }
    const paths = [].concat(source).flatMap((p) => expand(p, where)), several = Array.isArray(source) || paths.length > 1, { file = 'file', ...more } = options;
    const tables = paths.map((p) => { const t = openOne(p, more, where); t.notes = { types: {}, problems: [], warnings: [], ...t.notes, files: [{ ...stamp(p, where), rows: t.rowCount }] }; return t; });
    return several ? stack(tables, paths, file) : tables[0];
}

function openOne(path, options, { root = '', files } = {}) {
    const inside = files && files.has(path) ? files.get(path) : null, full = resolve(path, root), of = (t) => { t.notes.path = path; return t; };
    if (SHEETS.test(path)) return of(fromSheet(inside || full, options));
    if (MAPS.test(path)) return of(fromMap(inside || full, options));
    if (JSONS.test(path) && isGeoJSON(inside, full)) return of(fromMap(inside || full, options));
    const { sheet, header, layer, ...rest } = options, plain = header === undefined ? rest : { ...rest, header };
    if (inside) return of(parseTable(inside, { name: path, ...plain }));
    if (PARQUET.test(path)) { const t = withFile(full, (read, size) => fromGeoParquet(read, size, full, plain)); if (t) return of(t); }
    return of(readTable(full, plain));
}

function withFile(path, f) {
    const fs = require('fs'), fd = fs.openSync(path);
    try { const { size } = fs.fstatSync(fd); return f((from, length) => { const b = new Uint8Array(length), n = fs.readSync(fd, b, 0, length, from); if (n < length) throw new Error(`data: ${path} ends too soon`); return b; }, size); } finally { fs.closeSync(fd); }
}
/** Whether JSON is of places: its first words say so. */
function isGeoJSON(inside, path) {
    const head = inside ? (typeof inside === 'string' ? inside.slice(0, 2000) : new TextDecoder().decode(inside.subarray(0, 2000))) : withFile(path, (read, size) => new TextDecoder().decode(read(0, Math.min(size, 2000))));
    return /"type"\s*:\s*"(FeatureCollection|Feature|Topology)"/.test(head);
}

// --- several as one -----------------------------------------------------------------------------------------

function stack(tables, paths, file) {
    const names = [...new Set(tables.flatMap((t) => t.names))], notes = { format: 'several', path: paths.join(', '), types: {}, problems: [], warnings: [], files: tables.flatMap((t) => t.notes.files) };
    tables.forEach((t, i) => { for (const k of ['problems', 'warnings']) for (const s of t.notes[k] || []) notes[k].push(`${baseName(paths[i])}: ${s}`); });
    for (const k of names) {
        const has = tables.map((t) => t.columns.get(k)), kinds = new Map(), odd = paths.filter((_, i) => !has[i]);
        has.forEach((c, i) => { if (!c || c.nullCount === c.length) return; const kind = ['f64', 'f32', 'i32'].includes(c.type) ? 'number' : c.type; if (!kinds.has(kind)) kinds.set(kind, []); kinds.get(kind).push(baseName(paths[i])); });
        if (odd.length) notes.warnings.push(`${k} is not in ${few(odd.map(baseName))}: missing there`);
        if (kinds.size > 1) notes.warnings.push(`${k} is ${[...kinds].map(([t, l]) => `${t} in ${few(l)}`).join(' and ')}: kept as text`);
        notes.types[k] = { type: null, why: (tables.find((t) => t.columns.has(k)).notes.types[k] || {}).why || 'as the files have it' };
    }
    const label = file && (names.includes(file) ? `${file}_name` : file);
    const all = label ? tables.map((t, i) => t.derive({ [label]: new Column('string', new Int32Array(t.rowCount), { dict: [baseName(paths[i])], nulls: 0 }) })) : tables;
    const q = all[0].concat(...all.slice(1)).table(), t = new Table(q.columns, q.rowCount, notes);
    if (label) { notes.fileColumn = label; notes.types[label] = { type: 'string', why: 'which file the row is from' }; }
    for (const [k, c] of t.columns) notes.types[k].type = c.type;
    return t;
}
const few = (l) => (l.length > 3 ? `${l.slice(0, 3).join(', ')} and ${l.length - 3} more` : l.join(', '));

// --- workbooks ------------------------------------------------------------------------------------------------

function fromSheet(source, { sheet: which, header, types = {}, dayFirst, total = false } = {}) {
    const book = bro.sheet.open(source), filled = book.sheets.filter((s) => s.range), notes = { format: 'sheet', types: {}, problems: [], warnings: [] };
    if (!filled.length) throw new Error('data: every sheet of this workbook is empty');
    const sheet = which === undefined ? filled.find((s) => s.state === 'visible') || filled[0] : book.sheet(which), rows = sheet.rows();
    notes.sheet = sheet.name;
    if (which === undefined && filled.length > 1) notes.warnings.push(`this is the sheet "${sheet.name}"; there are also ${filled.filter((s) => s !== sheet).map((s) => `"${s.name}"`).join(', ')} (option sheet)`);
    const there = (v) => v !== null && v !== undefined && v !== '', count = (r) => r.reduce((n, v) => n + (there(v) ? 1 : 0), 0), widest = Math.max(...rows.slice(0, 200).map(count));
    // The names are in the first row that is nearly as wide as the table and all text.
    let top = header !== undefined ? header - 1 : rows.findIndex((r) => count(r) >= widest * 0.6 && r.every((v) => !there(v) || typeof v === 'string'));
    if (top > 50) top = -1;
    if (top > 0) notes.warnings.push(`the names of the columns were taken from row ${top + 1}; what stands above it is left out (option header)`);
    if (top < 0 && header === undefined) notes.warnings.push('no row of names was found');
    const body = rows.slice(top + 1).filter((r) => count(r) > 0), last = body[body.length - 1], lead = last && last.find(there);
    if (typeof lead === 'string' && TOTAL.test(lead.trim())) {
        const sums = last.map((v, k) => (typeof v === 'number' ? isSum(body.map((r) => (typeof r[k] === 'number' ? String(r[k]) : null)), false) : null));
        if (!total && sums.includes(true) && !sums.includes(false)) { body.pop(); notes.total = true; notes.warnings.push(`the last row, "${lead}", is the sum of the others and is left out`); } else notes.warnings.push(`the last row begins with "${lead}": a sum among the rows is counted twice in every total`);
    }
    const wide = Math.max(0, ...rows.map((r) => r.length)), columns = new Map();
    // The rows begin where the sheet does, which need not be at A1.
    const [, letters, line] = /^([A-Z]+)(\d+)/.exec(sheet.range), from = { row: Number(line), column: bro.sheet.columnNumber(letters) };
    let errors = 0, first = '';
    for (let k = 0; k < wide; k++) {
        const said = top >= 0 && there(rows[top][k]) ? String(rows[top][k]).trim() : '';
        const values = body.map((r, i) => { const v = r[k]; if (v && typeof v === 'object' && !(v instanceof Date)) { if (!errors++) first = `${v.error} in row ${i + 1}`; return null; } return there(v) ? v : null; });
        if (!said && !values.some(there)) continue;
        let name = said || `column_${k + 1}`;
        for (let n = 2; columns.has(name); n++) name = `${said || `column_${k + 1}`}_${n}`;
        const kinds = new Map();
        for (const v of values) if (v !== null) { const t = v instanceof Date ? 'date' : typeof v; kinds.set(t, (kinds.get(t) || 0) + 1); }
        const r = dated(Column.from(values, types[name]), kinds.size > 1 || types[name], dayFirst);
        if (kinds.size > 1 && !types[name]) notes.warnings.push(`${name}: ${[...kinds].map(([t, n]) => `${say(n)} ${t}s`).join(' and ')}, kept as text`);
        if (r.warn) notes.warnings.push(`${name}: ${r.warn}`);
        // An amount of money says so by how its cell is shown.
        const one = rows.findIndex((v, i) => i > top && typeof v[k] === 'number'), sign = one < 0 ? null : /[$€£¥]/.exec(sheet.cell(one + from.row, k + from.column).text);
        columns.set(name, r.column); notes.types[name] = { ...(sign ? { unit: sign[0] } : {}), type: r.column.type, why: r.why || (kinds.size > 1 ? 'text, since it holds several kinds of value' : 'as the cells have it') };
    }
    if (errors) notes.problems.push(`${say(errors)} cells hold an error (${first}) and are missing`);
    return new Table(columns, body.length, notes);
}
/** A column of texts that are all dates as dates. */
function dated(c, leave, dayFirst) {
    if (leave || c.type !== 'string' || !c.dict.length || !detectDates(c.dict, dayFirst)) return { column: c };
    const r = readTexts(c, { dayFirst });
    return r.column.type === 'date' ? r : { column: c };
}

// --- maps ----------------------------------------------------------------------------------------------------

function fromMap(source, { layer, dayFirst } = {}) {
    const made = bro.geo.read(source, layer === undefined ? {} : { layer }), t = frame(made), notes = { format: 'map', types: {}, problems: [], warnings: [] }, columns = new Map();
    for (const [k, c] of t.columns) { const r = dated(c, false, dayFirst); columns.set(k, r.column); notes.types[k] = { type: r.column.type, why: r.why || 'a property of the shapes' }; }
    const n = made.length, at = made.labelPoint(), x = new Float64Array(n), y = new Float64Array(n), kinds = new Array(n);
    for (let i = 0; i < n; i++) { x[i] = at ? at[2 * i] : NaN; y[i] = at ? at[2 * i + 1] : NaN; kinds[i] = made.type(i); }
    places(columns, notes, { type: Column.from(kinds, 'string'), x: new Column('f64', x), y: new Column('f64', y) }, true, 'the point in the shape where its label goes');
    return new Table(columns, n, notes);
}

function fromGeoParquet(read, size, path, options) {
    const s = geoSchema(read, size);
    if (!s) return null;
    const t = readTable(path, { ...options, need: new Set(s.names.filter((k) => !s.shapes.includes(k))) }), notes = { ...t.notes, format: 'geoparquet' }, columns = new Map(t.columns);
    if (s.encoding === 'WKB') places(columns, notes, readCentres(read, s), isDegrees(s.crs), 'the middle of the shape\'s box');
    else notes.warnings.push(`the shapes are in the encoding ${s.encoding}, of which only the plain columns are shown`);
    if (!isDegrees(s.crs)) notes.warnings.push(`the places are in ${s.crs}, not in degrees`);
    return new Table(columns, t.rowCount, notes);
}

/** A shape's type and place as columns, beside those there are. */
function places(columns, notes, { type, x, y }, degrees, why) {
    const free = (k) => { let s = k; while (columns.has(s)) s = 'shape_' + s; return s; }, put = (k, c, w) => { const s = free(k); columns.set(s, c); notes.types[s] = { type: c.type, why: w }; };
    put('shape', type, 'the kind of shape'); put(degrees ? 'lon' : 'x', x, why); put(degrees ? 'lat' : 'y', y, why);
}

// --- to and from a worker ----------------------------------------------------------------------------------------

/** A table as a message, and the memory that moves with it. */
export function packTable(t) {
    const transfer = new Set(), columns = [...t.columns].map(([k, c]) => {
        // A column may share its memory with others, or be a part of something larger.
        const whole = c.data.byteLength === c.data.buffer.byteLength && !transfer.has(c.data.buffer) && !(c.data.buffer instanceof SharedArrayBuffer), data = whole ? c.data : c.data.slice();
        transfer.add(data.buffer);
        return [k, { type: c.type, data, dict: c.dict, day: c.day, nulls: c.nullCount }];
    });
    return { columns, n: t.rowCount, notes: t.notes, transfer: [...transfer] };
}
export const unpackTable = ({ columns, n, notes }) => new Table(new Map(columns.map(([k, c]) => [k, new Column(c.type, c.data, { dict: c.dict, day: c.day, nulls: c.nulls })])), n, notes);
