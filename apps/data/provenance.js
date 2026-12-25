// apps/data/provenance.js — a table written out with how it came to be: the files
// it is from with their hashes, each step's code and what it did, the findings
// that stood when it was written, and the program, which makes it again.

import { writeTable } from '/lib/frame/index.js';
import { baseName, resolve } from '/lib/frame/open.js';

export const FORMAT = 'bro data provenance 1';
export const WRITES = 'parquet;csv;tsv;xlsx;json;jsonl;arrow;feather;brotable;gz';
const ROWS = 1048575;

/** A file's SHA-256, read a piece at a time. */
export function hashFile(path) {
    const fs = require('fs'), h = require('crypto').createHash('sha256'), fd = fs.openSync(path), piece = new Uint8Array(4 << 20);
    try { for (let at = 0; ;) { const n = fs.readSync(fd, piece, 0, piece.length, at); if (!n) break; h.update(piece.subarray(0, n)); at += n; } } finally { fs.closeSync(fd); }
    return h.digest('hex');
}
const hashOf = (x) => require('crypto').createHash('sha256').update(x).digest('hex');

/** A hash of what a table holds, whatever file it is written to: names, types and values in their order. */
export function contentHash(table) {
    const h = require('crypto').createHash('sha256');
    for (const [name, whole] of table.columns) {
        const c = whole.compact(), d = c.data;
        h.update(`${name}\u0000${c.type}\u0000`);
        h.update(new Uint8Array(d.buffer, d.byteOffset, d.byteLength));
        if (c.dict) h.update(JSON.stringify(c.dict));
    }
    return h.digest('hex');
}

/** An item and all it was made from, in the order they were made. */
export function lineage(data, item) {
    const need = new Set(), walk = (i) => { if (need.has(i)) return; need.add(i); i.inputs.forEach(walk); };
    walk(item);
    return data.items.filter((i) => need.has(i));
}

/** How a table came to be, as plain data. */
export function provenance(data, item) {
    const line = lineage(data, item), names = new Set(line.map((i) => i.name)), notes = (i) => i.table.notes, held = (p) => data.files && data.files.has(p);
    return {
        format: FORMAT, made: new Date().toISOString(),
        result: { name: item.name, rows: item.table.rowCount, columns: item.table.schema, content: contentHash(item.table) },
        root: data.root,
        sources: line.filter((i) => i.kind === 'source').map((i) => ({
            name: i.name, code: i.code, rows: i.table.rowCount,
            files: (notes(i).files || []).map((f) => ({ ...f, sha256: held(f.path) ? hashOf(data.files.get(f.path)) : hashFile(resolve(f.path, data.root)), ...(held(f.path) ? { inside: 'an example that is part of the app' } : {}) })),
            read: Object.fromEntries(Object.entries(notes(i).types || {}).map(([k, t]) => [k, `${t.type}: ${t.why}`])), problems: notes(i).problems || [], warnings: notes(i).warnings || [],
        })),
        steps: line.filter((i) => i.kind === 'step').map((i) => ({ name: i.name, note: i.note || undefined, from: i.inputs.map((x) => x.name), code: i.code, effect: i.effect.text.split('\n') })),
        findings: data.check().filter((f) => names.has(f.where)).map(({ where, column, kind, level, message, why }) => ({ where, column, kind, level, message, why })),
        program: data.code,
    };
}

/** Writes a table and, beside it, `<path>.provenance.json`; a workbook has it on a second sheet as well. `beside: false` leaves the file out. */
export function exportTable(data, item, path, { beside = true, ...options } = {}) {
    const p = provenance(data, item);
    if (/\.xlsx$/i.test(path)) writeBook(p, item.table, path); else writeTable(item.table, path, options);
    p.result.file = baseName(path); p.result.sha256 = hashFile(path);
    const to = beside ? `${path}.provenance.json` : null;
    if (to) require('fs').writeFileSync(to, JSON.stringify(p, null, 2));
    return { path, beside: to, provenance: p };
}

function writeBook(p, table, path) {
    if (table.rowCount > ROWS) throw new Error(`data: a sheet holds ${ROWS.toLocaleString('en-US')} rows and this table has ${table.rowCount.toLocaleString('en-US')}; write .parquet or .csv`);
    const names = table.names, days = names.filter((k) => table.column(k).type === 'date'), rows = Array.from({ length: table.rowCount }, (_, i) => names.map((k) => table.get(i, k)));
    // A text that begins with = stays a text.
    const book = bro.sheet.from({ Data: [names, ...rows], 'How it was made': story(p) }, { formulas: false }), s = book.sheet('Data');
    if (rows.length) for (const k of days) { const c = bro.sheet.columnName(names.indexOf(k) + 1); s.style(`${c}2:${c}${rows.length + 1}`, { format: table.column(k).day ? 'yyyy-mm-dd' : 'yyyy-mm-dd hh:mm' }); }
    book.save(path);
}
/** The provenance as rows to read. */
export function story(p) {
    const out = [['What', 'Name', 'Says']];
    out.push(['made', p.result.name, p.made], ['rows', '', p.result.rows]);
    for (const s of p.sources) { for (const f of s.files) out.push(['source', s.name, `${f.path}, ${f.size} bytes, SHA-256 ${f.sha256}`]); for (const w of [...s.problems, ...s.warnings]) out.push(['', '', w]); }
    for (const s of p.steps) { out.push(['step', s.name, s.note || '']); for (const l of s.code.split('\n')) out.push(['', 'code', l]); for (const l of s.effect) out.push(['', 'did', l]); }
    for (const f of p.findings) out.push([f.level, f.where + (f.column ? `.${f.column}` : ''), f.message + (f.why ? ` (accepted: ${f.why})` : '')]);
    return out;
}

/**
 * Makes a table again from its provenance (an object, or the path of the JSON)
 * with `data`, a new Data of session.js: `{ same, sources: [{ path, state }], rows, text }`,
 * a state 'same', 'changed' or 'gone'.
 */
export function remake(data, source) {
    const p = typeof source === 'string' ? JSON.parse(require('fs').readFileSync(source, 'utf8')) : source;
    if (p.format !== FORMAT) throw new Error('data: this is no provenance that data.export wrote');
    data.root ||= p.root;
    const sources = p.sources.flatMap((s) => s.files).map((f) => {
        if (data.files && data.files.has(f.path)) return { path: f.path, state: hashOf(data.files.get(f.path)) === f.sha256 ? 'same' : 'changed' };
        const full = resolve(f.path, data.root);
        return { path: f.path, state: !require('fs').existsSync(full) ? 'gone' : hashFile(full) === f.sha256 ? 'same' : 'changed' };
    });
    data.run(p.program);
    const item = data.items.find((i) => i.name === p.result.name), same = !!item && contentHash(item.table) === p.result.content, odd = sources.filter((s) => s.state !== 'same');
    const text = [same ? `${p.result.name} comes out the same: ${item.table.rowCount} rows` : item ? `${p.result.name} comes out different: ${item.table.rowCount} rows, ${p.result.rows} then` : `${p.result.name} could not be made: ${data.error ? data.error.message : 'the program has no such step'}`, ...odd.map((s) => `${s.path} is ${s.state}`)].join('\n');
    return { same, sources, rows: item ? item.table.rowCount : null, text };
}
