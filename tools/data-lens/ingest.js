// ingest.js — anything in, a bro.table out.
//
// CSV / TSV go through bro.table.fromCSV (types inferred natively), Parquet
// and Arrow IPC through bro.table's file loaders, and JSON / NDJSON through
// toTableRows below: the array of records it holds (the top-level array, or
// the largest array of objects inside it), nested objects flattened to
// dotted fields, arrays kept as their JSON text. A field's type is the
// narrowest that holds every value: i32, f64, bool, dict (strings that
// repeat) or string.

const q = () => bro.table;

/** Guess the format of text (or a path's extension). */
export function sniff(text, path) {
    const ext = (path || '').toLowerCase().split('.').pop();
    if (['csv', 'tsv', 'json', 'ndjson', 'jsonl', 'parquet', 'arrow', 'ipc'].includes(ext)) {
        return ext === 'jsonl' ? 'ndjson' : ext === 'ipc' ? 'arrow' : ext;
    }
    const t = (text || '').trimStart();
    if (t.startsWith('[') || (t.startsWith('{') && !/\}\s*\r?\n\s*\{/.test(t))) return 'json';
    if (t.startsWith('{')) return 'ndjson';
    const first = t.split(/\r?\n/, 1)[0] || '';
    return first.includes('\t') && !first.includes(',') ? 'tsv' : 'csv';
}

/**
 * input: text, or { path }. Returns { table, format, name }.
 * Throws with a reason a person can act on when nothing tabular is found.
 */
export function ingest(input, opts) {
    const o = opts || {};
    let text = typeof input === 'string' ? input : null;
    const path = input && typeof input === 'object' ? input.path : null;
    const format = o.format || sniff(text, path);
    const name = o.name || (path ? path.replace(/\\/g, '/').split('/').pop() : 'pasted ' + format);

    if (format === 'parquet') return { table: q().fromParquetFile(path), format, name };
    if (format === 'arrow') return { table: q().loadArrowIpc(path), format, name };
    if (text == null) text = require('fs').readFileSync(path, 'utf8');
    if (format === 'csv' || format === 'tsv') {
        return { table: q().fromCSV(text, format === 'tsv' ? { delimiter: 'tab' } : {}), format, name };
    }
    const records = format === 'ndjson'
        ? text.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l))
        : recordsIn(JSON.parse(text));
    if (!records.length) throw new Error('no records found: expected an array of objects (or one inside the JSON)');
    return { table: tableOf(records.map((r) => flatten(r))), format, name };
}

/** The array of records in a JSON value: itself, or its largest array of objects. */
function recordsIn(v) {
    const isRecords = (a) => Array.isArray(a) && a.length > 0 && a.every((x) => x && typeof x === 'object' && !Array.isArray(x));
    if (isRecords(v)) return v;
    if (Array.isArray(v)) return v.map((x) => ({ value: x }));
    let best = [];
    const walk = (x, depth) => {
        if (!x || typeof x !== 'object' || depth > 4) return;
        if (isRecords(x) && x.length > best.length) best = x;
        for (const k of Object.keys(x)) walk(x[k], depth + 1);
    };
    walk(v, 0);
    return best.length ? best : (v && typeof v === 'object' ? [v] : []);
}

function flatten(rec, prefix, out) {
    out = out || {};
    for (const k of Object.keys(rec)) {
        const v = rec[k];
        const key = prefix ? prefix + '.' + k : k;
        if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out);
        else out[key] = Array.isArray(v) ? JSON.stringify(v) : v;
    }
    return out;
}

/** The narrowest column type holding every non-null value of a field. */
function typeOf(values) {
    let ints = true, nums = true, bools = true, any = false;
    const seen = new Set();
    for (const v of values) {
        if (v == null) continue;
        any = true;
        if (typeof v !== 'boolean') bools = false;
        if (typeof v !== 'number' || !Number.isFinite(v)) { nums = false; ints = false; }
        else if (!Number.isInteger(v) || v < -2147483648 || v > 2147483647) ints = false;
        if (seen.size < 4096) seen.add(String(v));
    }
    if (!any) return 'string';
    if (bools) return 'bool';
    if (ints) return 'i32';
    if (nums) return 'f64';
    // Strings that repeat are interned; mostly-unique text stays a string.
    const n = values.filter((v) => v != null).length;
    return seen.size <= Math.max(64, n / 4) ? 'dict' : 'string';
}

export function tableOf(rows) {
    const fields = [];
    const index = new Set();
    for (const r of rows) for (const k of Object.keys(r)) if (!index.has(k)) { index.add(k); fields.push(k); }
    const schema = fields.map((f) => [f, typeOf(rows.map((r) => r[f]))]);
    const t = q().create(schema);
    t.insertMany(rows.map((r) => {
        const out = {};
        for (const [f, ty] of schema) {
            const v = r[f];
            out[f] = v == null ? null : ty === 'dict' || ty === 'string' ? String(v) : v;
        }
        return out;
    }));
    return t;
}
