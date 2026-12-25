// lib/frame/arrow.js — Arrow IPC, streams and files (Feather 2), read and written.
//
// Read here and not through bro.table.fromArrowIpc, which refuses a file for one
// column of lists in it: here such a column is left out and named, and only the
// columns asked for are kept.

import { ByteDict, Bytes, aligned, column64, decimals, doublesOf64, half, numberColumn, plainBytes, ticks, unpack } from './bytes.js';
import { Column, arrayFor, concatColumns } from './column.js';

const decoder = new TextDecoder(), encoder = new TextEncoder();
const MS = [1000, 1, 1 / 1000, 1 / 1e6], UNIT = ['seconds', 'milliseconds', 'microseconds', 'nanoseconds'];

// --- flatbuffers ----------------------------------------------------------------------------------

/** A flatbuffers table; fields by their slots, with what they are when left out. */
class Fb {
    constructor(v, at) { this.v = v; this.at = at; this.vt = at - v.getInt32(at, true); this.size = v.getUint16(this.vt, true); }
    where(i) { const o = 4 + 2 * i; const p = o < this.size ? this.v.getUint16(this.vt + o, true) : 0; return p && this.at + p; }
    u8(i, d = 0) { const p = this.where(i); return p ? this.v.getUint8(p) : d; }
    i16(i, d = 0) { const p = this.where(i); return p ? this.v.getInt16(p, true) : d; }
    i32(i, d = 0) { const p = this.where(i); return p ? this.v.getInt32(p, true) : d; }
    i64(i, d = 0) { const p = this.where(i); return p ? Number(this.v.getBigInt64(p, true)) : d; }
    table(i) { const p = this.where(i); return p ? new Fb(this.v, p + this.v.getUint32(p, true)) : null; }
    text(i) { const p = this.where(i); if (!p) return ''; const s = p + this.v.getUint32(p, true), n = this.v.getUint32(s, true); return decoder.decode(new Uint8Array(this.v.buffer, this.v.byteOffset + s + 4, n)); }
    /** A list's places, each item `size` bytes. */
    list(i, size) { const p = this.where(i); if (!p) return []; const s = p + this.v.getUint32(p, true), n = this.v.getUint32(s, true); return Array.from({ length: n }, (_, k) => s + 4 + k * size); }
    tables(i) { return this.list(i, 4).map((p) => new Fb(this.v, p + this.v.getUint32(p, true))); }
    longs(i, size = 8, at = 0) { return this.list(i, size).map((p) => Number(this.v.getBigInt64(p + at, true))); }
}

/** Writes tables front to back, what they point to after them. A table is a list of [slot, kind, value]. */
class FbWriter {
    constructor() { this.b = new Uint8Array(1024); this.v = new DataView(this.b.buffer); this.n = 0; }
    room(n, align = 1) {
        this.n += (align - (this.n % align)) % align;
        const at = this.n;
        this.n += n;
        if (this.n > this.b.length) { const b = new Uint8Array(Math.max(this.n, this.b.length * 2)); b.set(this.b); this.b = b; this.v = new DataView(b.buffer); }
        return at;
    }
    static root(fields) { const w = new FbWriter(), at = w.room(4); w.v.setUint32(at, w.table(fields), true); w.room(0, 8); return w.b.slice(0, w.n); }
    table(fields) {
        const sizes = { u8: 1, i16: 2, i32: 4, i64: 8 }, slots = Math.max(-1, ...fields.map((f) => f[0])) + 1, vt = this.room(4 + 2 * slots, 2);
        // Longs first, so that all lie where they may from a table that starts 4 past a multiple of 8.
        const order = [...fields].sort((a, b) => (sizes[b[1]] || 4) - (sizes[a[1]] || 4));
        this.room(0, 8); this.room(4);
        const at = this.room(4), later = [];
        this.v.setInt32(at, at - vt, true);
        for (const [slot, kind, value] of order) {
            const size = sizes[kind] || 4, p = this.room(size, size);
            this.v.setUint16(vt + 4 + 2 * slot, p - at, true);
            if (kind === 'u8') this.v.setUint8(p, value); else if (kind === 'i16') this.v.setInt16(p, value, true); else if (kind === 'i32') this.v.setInt32(p, value, true); else if (kind === 'i64') this.v.setBigInt64(p, BigInt(value), true);
            else later.push([p, kind, value]);
        }
        this.v.setUint16(vt, 4 + 2 * slots, true); this.v.setUint16(vt + 2, this.n - at, true);
        for (const [p, kind, value] of later) { const to = this[kind](value); this.v.setUint32(p, to - p, true); }
        return at;
    }
    text(s) { const b = encoder.encode(s), at = this.room(4 + b.length + 1, 4); this.v.setUint32(at, b.length, true); this.b.set(b, at + 4); return at; }
    tables(list) { const at = this.room(4 + 4 * list.length, 4); this.v.setUint32(at, list.length, true); list.forEach((t, i) => { const p = at + 4 + 4 * i, to = this.table(t); this.v.setUint32(p, to - p, true); }); return at; }
    /** Structs made of longs: a list of lists. */
    structs(list) {
        this.room(0, 8); this.room(4);
        const at = this.room(4), w = list.length ? list[0].length : 0, p = this.room(8 * w * list.length, 8);
        this.v.setUint32(at, list.length, true);
        list.forEach((s, i) => s.forEach((x, k) => this.v.setBigInt64(p + 8 * (i * w + k), BigInt(x), true)));
        return at;
    }
}

// --- reading ----------------------------------------------------------------------------------------

function readField(f) {
    const kind = f.u8(2), t = f.table(3), d = f.table(4), o = { name: f.text(0), kind, children: f.tables(5).map(readField) };
    if (kind === 2) Object.assign(o, { bits: t.i32(0), signed: !!t.u8(1) });
    else if (kind === 3) o.precision = t.i16(0);
    else if (kind === 7) Object.assign(o, { scale: t.i32(1), bits: t.i32(2, 128) });
    else if (kind === 8 || kind === 18) o.unit = t.i16(0, 1);
    else if (kind === 9) Object.assign(o, { unit: t.i16(0, 1), bits: t.i32(1, 32) });
    else if (kind === 10) Object.assign(o, { unit: t.i16(0), zone: t.text(1) });
    else if (kind === 14) o.dense = t.i16(0) === 1;
    else if (kind === 15) o.width = t.i32(0);
    if (d) { const x = d.table(1); o.dictionary = { id: d.i64(0), bits: x ? x.i32(0) : 32, signed: x ? !!x.u8(1) : true }; }
    return o;
}

const NAMES = { 11: 'intervals', 12: 'lists', 13: 'structs', 14: 'unions', 16: 'lists', 17: 'maps', 21: 'lists', 22: 'run-end encoded values', 25: 'lists', 26: 'lists' };

/** Whole numbers of any width as doubles. */
function ints(b, n, bits, signed) {
    if (bits === 64) return doublesOf64(b, n, signed).v;
    const A = signed ? { 8: Int8Array, 16: Int16Array, 32: Int32Array }[bits] : { 8: Uint8Array, 16: Uint16Array, 32: Uint32Array }[bits];
    return Float64Array.from(new A(b.buffer, b.byteOffset, n));
}

/** The columns of a record batch: one for each field, null for a kind that is no column here. */
function readBatch(batch, body, fields, dicts) {
    const n = batch.i64(0), at = batch.list(1, 16), v = batch.v, buffers = batch.list(2, 16), packed = batch.table(3), codec = packed && (packed.u8(0) === 1 ? 'zstd' : 'lz4frame'), views = batch.longs(4);
    let node = 0, buffer = 0, view = 0;
    const next = () => {
        const p = buffers[buffer++], from = Number(v.getBigInt64(p, true)), len = Number(v.getBigInt64(p + 8, true));
        if (!packed || !len) return aligned(body, from, len);
        const size = Number(new DataView(body.buffer, body.byteOffset + from, 8).getBigInt64(0, true)), b = body.subarray(from + 8, from + len);
        return size < 0 ? aligned(b, 0, b.length) : aligned(unpack(codec, b, size), 0, size);
    };
    const read = (f) => {
        const p = at[node++], rows = Number(v.getBigInt64(p, true)), nulls = Number(v.getBigInt64(p + 8, true));
        if (f.kind === 1) return new Column('f64', new Float64Array(rows).fill(NaN));
        const none = f.kind === 14 || f.kind === 22 ? null : next();
        let missing = null;
        if (nulls && none && none.length) { missing = new Uint8Array(rows); for (let i = 0; i < rows; i++) if (!((none[i >> 3] >> (i & 7)) & 1)) missing[i] = 1; }
        const real = (x) => { if (missing) for (let i = 0; i < rows; i++) if (missing[i]) x[i] = NaN; return x; };
        if (f.dictionary) {
            const d = dicts.get(f.dictionary.id), codes = ints(next(), rows, f.dictionary.bits, f.dictionary.signed);
            if (!d) return null;
            return d.take(Int32Array.from(codes, (c, i) => (missing && missing[i] ? -1 : c)));
        }
        switch (f.kind) {
            case 2: { const b = next(); return f.bits === 64 ? column64(b, rows, missing, f.signed) : numberColumn(ints(b, rows, f.bits, f.signed), missing); }
            case 3: { const b = next(); if (f.precision === 1) return new Column('f32', real(new Float32Array(b.buffer, 0, rows))); return new Column('f64', real(f.precision === 2 ? new Float64Array(b.buffer, 0, rows) : Float64Array.from(new Uint16Array(b.buffer, 0, rows), half))); }
            case 6: { const b = next(), out = arrayFor('bool', rows); for (let i = 0; i < rows; i++) out[i] = missing && missing[i] ? 255 : (b[i >> 3] >> (i & 7)) & 1; return new Column('bool', out); }
            case 7: return new Column('f64', real(decimals(next(), rows, f.bits / 8, f.scale, true)));
            case 8: return new Column('date', real(f.unit === 0 ? ints(next(), rows, 32, true).map((x) => x * 86400000) : ints(next(), rows, 64, true)), { day: f.unit === 0 });
            case 9: return new Column('f64', real(ints(next(), rows, f.bits, true).map((x) => (x * MS[f.unit]) / 1000)));
            case 10: return new Column('date', real(ticks(next(), rows, 1 / MS[f.unit])));
            case 18: return new Column('f64', real(ints(next(), rows, 64, true).map((x) => (x * MS[f.unit]) / 1000)));
            case 4: case 5: case 19: case 20: {
                const o = next(), off = f.kind > 6 ? doublesOf64(o, rows ? rows + 1 : 0).v : new Int32Array(o.buffer, 0, rows ? rows + 1 : 0), b = next(), d = new ByteDict(), out = new Int32Array(rows);
                for (let i = 0; i < rows; i++) out[i] = missing && missing[i] ? -1 : d.code(b, off[i], off[i + 1]);
                return new Column('string', out, { dict: d.dict });
            }
            case 23: case 24: {
                // Sixteen bytes a text: its length, then the text itself up to 12, or where it lies.
                const w = next(), more = Array.from({ length: views[view++] || 0 }, next), x = new DataView(w.buffer), d = new ByteDict(), out = new Int32Array(rows);
                for (let i = 0; i < rows; i++) { const q = 16 * i, len = x.getInt32(q, true); out[i] = missing && missing[i] ? -1 : len <= 12 ? d.code(w, q + 4, q + 4 + len) : (() => { const b = more[x.getInt32(q + 8, true)], s = x.getInt32(q + 12, true); return d.code(b, s, s + len); })(); }
                return new Column('string', out, { dict: d.dict });
            }
            default: {
                // Not a column here, but its buffers must be passed over.
                if (f.kind === 15) { next(); return null; }
                if (f.kind === 11 || f.kind === 12 || f.kind === 17 || f.kind === 21) next(); else if (f.kind === 25 || f.kind === 26) { next(); next(); } else if (f.kind === 14) { next(); if (f.dense) next(); }
                f.children.forEach(read);
                return null;
            }
        }
    };
    return { n, columns: fields.map(read) };
}

/** Arrow bytes, a stream or a file, as `{ columns, n, notes }`; `need`, a Set, keeps only those columns. */
export function readArrow(bytes, { need = null } = {}) {
    const b = plainBytes(bytes), v = new DataView(b.buffer, b.byteOffset, b.byteLength), notes = { format: 'arrow', problems: [], warnings: [], types: {} }, dicts = new Map(), parts = [];
    let p = decoder.decode(b.subarray(0, 6)) === 'ARROW1' ? 8 : 0, fields = null, rows = 0;
    while (p + 4 <= b.length) {
        let size = v.getUint32(p, true);
        if (size === 0xffffffff) { p += 4; size = v.getUint32(p, true); }
        p += 4;
        if (!size) break;
        if (p + size > b.length) throw new Error('frame: this is no whole Arrow file: it ends inside a message');
        const head = new DataView(b.buffer, b.byteOffset + p, size), m = new Fb(head, head.getUint32(0, true)), kind = m.u8(1), t = m.table(2), len = m.i64(3), body = b.subarray(p + size, p + size + len);
        if (kind === 1) fields = t.tables(1).map(readField);
        else if (kind === 2) {
            const id = t.i64(0), find = (list) => { for (const f of list) { if (f.dictionary && f.dictionary.id === id) return f; const g = find(f.children); if (g) return g; } return null; }, f = find(fields);
            const c = f && readBatch(t.table(1), body, [{ ...f, dictionary: null }], dicts).columns[0];
            if (c) dicts.set(id, t.u8(2) && dicts.has(id) ? concatColumns([dicts.get(id), c]) : c);
        } else if (kind === 3) { const r = readBatch(t, body, fields, dicts); rows += r.n; parts.push(r.columns); }
        p += size + len;
    }
    if (!fields) throw new Error('frame: these bytes are no Arrow stream or file');
    const columns = new Map();
    fields.forEach((f, j) => {
        if (need && !need.has(f.name)) return;
        const own = parts.map((x) => x[j]);
        if (own.some((c) => !c)) { notes.problems.push(`"${f.name}" holds ${NAMES[f.kind] || 'fixed-size bytes'}, which are no column here; it is left out`); return; }
        const c = own.length === 1 ? own[0] : own.length ? concatColumns(own) : new Column('f64', new Float64Array(0));
        columns.set(f.name, c);
        notes.types[f.name] = { type: c.type, why: f.kind === 10 ? `a timestamp in ${UNIT[f.unit]}${f.zone ? `, zone ${f.zone}, given in UTC` : ' without a zone, taken as UTC'}` : f.kind === 9 || f.kind === 18 ? 'a time or duration, given in seconds' : f.kind === 2 && f.bits === 64 && c.type === 'string' ? 'whole numbers past 2^53, kept as text so that no digit is lost' : 'as the file has it' };
    });
    return { columns, n: rows, notes };
}

// --- writing ---------------------------------------------------------------------------------------------

const bitmap = (n, on) => { const b = new Uint8Array((n + 7) >> 3); for (let i = 0; i < n; i++) if (on(i)) b[i >> 3] |= 1 << (i & 7); return b; };

function fieldOf(name, c, id) {
    const kind = { f64: 3, f32: 3, i32: 2, bool: 6, string: 5, date: c.day ? 8 : 10 }[c.type];
    const type = kind === 3 ? [[0, 'i16', c.type === 'f64' ? 2 : 1]] : kind === 2 ? [[0, 'i32', 32], [1, 'u8', 1]] : kind === 8 ? [[0, 'i16', 0]] : kind === 10 ? [[0, 'i16', 1], [1, 'text', 'UTC']] : [];
    const f = [[0, 'text', name], [1, 'u8', 1], [2, 'u8', kind], [3, 'table', type], [5, 'tables', []]];
    if (c.type === 'string') f.push([4, 'table', [[0, 'i64', id], [1, 'table', [[0, 'i32', 32], [1, 'u8', 1]]]]]);
    return f;
}

/** Text as Arrow lays it: where each begins, and all of them end to end. */
function layTexts(list) {
    const parts = list.map((s) => encoder.encode(s)), off = new Int32Array(list.length + 1);
    parts.forEach((p, i) => { off[i + 1] = off[i] + p.length; });
    const all = new Uint8Array(off[list.length]);
    parts.forEach((p, i) => all.set(p, off[i]));
    return [off, all];
}

/** A table as Arrow bytes: a file (Feather 2) unless `stream`. */
export function writeArrow(t, { stream = false } = {}) {
    const n = t.rowCount, list = [...t.columns], out = new Bytes(), schema = [[1, 'tables', list.map(([k, c], j) => fieldOf(k, c, j))]], blocks = [];
    if (!stream) out.add(encoder.encode('ARROW1')).pad(8);
    const message = (kind, header, buffers = []) => {
        const body = new Bytes(), places = [];
        for (const b of buffers) { places.push([body.length, b.byteLength]); body.add(b).pad(8); }
        const meta = FbWriter.root([[0, 'i16', 4], [1, 'u8', kind], [2, 'table', header(places)], [3, 'i64', body.length]]), at = out.length;
        out.add(Uint32Array.of(0xffffffff, meta.length)).add(meta);
        if (kind !== 1) blocks.push([kind, [at, 8 + meta.length, body.length]]);
        out.add(body.done());
    };
    const batch = (rows, nodes) => (places) => [[0, 'i64', rows], [1, 'structs', nodes], [2, 'structs', places]];
    message(1, () => schema);
    list.forEach(([, c], j) => {
        if (c.type !== 'string') return;
        const m = c.dict.length;
        message(2, (places) => [[0, 'i64', j], [1, 'table', batch(m, [[m, 0]])(places)]], [new Uint8Array(0), ...layTexts(c.dict)]);
    });
    const nodes = [], buffers = [];
    for (const [, c] of list) {
        const d = c.data;
        nodes.push([n, c.nullCount]);
        buffers.push(c.nullCount ? bitmap(n, (i) => !c.isNull(i)) : new Uint8Array(0));
        if (c.type === 'bool') buffers.push(bitmap(n, (i) => d[i] === 1));
        else if (c.type === 'date') buffers.push(c.day ? Int32Array.from(d, (x) => (x === x ? Math.floor(x / 86400000) : 0)) : BigInt64Array.from(d, (x) => (x === x ? BigInt(Math.floor(x)) : 0n)));
        else buffers.push(d);
    }
    message(3, batch(n, nodes), buffers);
    out.add(Uint32Array.of(0xffffffff, 0));
    if (stream) return out.done();
    // A block is a long, an int (padded) and a long.
    const of = (kind) => blocks.filter((x) => x[0] === kind).map((x) => x[1]), foot = FbWriter.root([[0, 'i16', 4], [1, 'table', schema], [2, 'structs', of(2)], [3, 'structs', of(3)]]);
    return out.add(foot).add(Uint32Array.of(foot.length)).add(encoder.encode('ARROW1')).done();
}
