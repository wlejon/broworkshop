// lib/frame/parquet.js — Parquet, read a column at a time and written.
//
// Read here and not through bro.table.fromParquet: that has no kind of column
// for bytes and gives them as text, and what it reads would be copied out of its
// chunks again, where a page of numbers, and the codes of a page's dictionary,
// are already what a column here is made of.

import { ByteDict, Bytes, aligned, column64, decimals, doublesOf64, half, numberColumn, pack, plainBytes, ticks, unpack, unpackBits } from './bytes.js';
import { BOOL_NULL, Column, concatColumns } from './column.js';

const decoder = new TextDecoder(), encoder = new TextEncoder();
const BOOLEAN = 0, INT32 = 1, INT64 = 2, INT96 = 3, FLOAT = 4, DOUBLE = 5, BYTES = 6, FIXED = 7;
const CODECS = ['none', 'snappy', 'gzip', 'lzo', 'brotli', 'lz4hadoop', 'zstd', 'lz4'];

// --- thrift, the compact protocol --------------------------------------------------------------------

/** Reads a struct as { field id: value }; lists are arrays, text stays bytes. */
class Thrift {
    constructor(b, p = 0) { this.b = b; this.p = p; }
    uint() { let v = 0, f = 1, c; do { c = this.b[this.p++]; v += (c & 127) * f; f *= 128; } while (c & 128); return v; }
    int() { const n = this.uint(); return n % 2 ? -(n + 1) / 2 : n / 2; }
    value(type) {
        switch (type) {
            case 1: return true;
            case 2: return false;
            case 3: return (this.b[this.p++] << 24) >> 24;
            case 4: case 5: case 6: return this.int();
            case 7: { const v = new DataView(this.b.buffer, this.b.byteOffset + this.p, 8).getFloat64(0, true); this.p += 8; return v; }
            case 8: { const n = this.uint(), v = this.b.subarray(this.p, this.p + n); this.p += n; return v; }
            case 9: case 10: { const h = this.b[this.p++], n = h >> 4 === 15 ? this.uint() : h >> 4, t = h & 15, out = []; for (let i = 0; i < n; i++) out.push(t === 1 || t === 2 ? this.b[this.p++] === 1 : this.value(t)); return out; }
            case 11: { const n = this.uint(), out = []; if (n) { const kv = this.b[this.p++]; for (let i = 0; i < n; i++) out.push([this.value(kv >> 4), this.value(kv & 15)]); } return out; }
            case 12: return this.struct();
            default: throw new Error('frame: damaged Parquet metadata');
        }
    }
    struct() {
        const out = {};
        for (let id = 0; ;) {
            const h = this.b[this.p++];
            if (h === undefined) throw new Error('frame: Parquet metadata cut short');
            if (!h) return out;
            id = h >> 4 ? id + (h >> 4) : this.int();
            out[id] = this.value(h & 15);
        }
    }
}

const TYPE = { i32: 5, i64: 6, bin: 8, list: 9, struct: 12 };
/** A struct, [[id, kind, value]], as compact bytes in an array; a list's value is [kind, items]. */
function thrift(fields, out = []) {
    const uint = (n) => { while (n >= 128) { out.push((n % 128) | 128); n = Math.floor(n / 128); } out.push(n); }, int = (n) => uint(n < 0 ? -2 * n - 1 : 2 * n);
    const put = (kind, v) => {
        if (kind === 'i32' || kind === 'i64') int(v);
        else if (kind === 'bin') { const b = encoder.encode(v); uint(b.length); for (const x of b) out.push(x); }
        else if (kind === 'struct') thrift(v, out);
        else { const [k, items] = v; if (items.length < 15) out.push((items.length << 4) | TYPE[k]); else { out.push(0xf0 | TYPE[k]); uint(items.length); } for (const x of items) put(k, x); }
    };
    let last = 0;
    for (const [id, kind, v] of fields) {
        const type = kind === 'bool' ? (v ? 1 : 2) : TYPE[kind];
        if (id - last > 0 && id - last < 16) out.push(((id - last) << 4) | type); else { out.push(type); int(id); }
        last = id;
        if (kind !== 'bool') put(kind, v);
    }
    out.push(0);
    return out;
}

// --- reading: encodings --------------------------------------------------------------------------------------

/** Runs of one value and of packed bits by turns: `count` numbers of `width` bits. */
function runs(b, p, end, width, count) {
    const out = new Int32Array(count), wide = (width + 7) >> 3;
    if (!width) return out;
    let n = 0;
    while (n < count && p < end) {
        let h = 0, s = 0, c;
        do { c = b[p++]; h += (c & 127) * 2 ** s; s += 7; } while (c & 128);
        if (h % 2) { const k = Math.min((h - 1) * 4, count - n), bytes = ((h - 1) / 2) * width; unpackBits(b, p, width, k, out, n); p += bytes; n += k; }
        else { let v = 0; for (let i = 0; i < wide; i++) v |= b[p++] << (8 * i); const k = Math.min(h / 2, count - n); out.fill(v, n, n + k); n += k; }
    }
    if (n < count) throw new Error('frame: a Parquet page ends too soon');
    return out;
}

/** DELTA_BINARY_PACKED: `{ v, end }`, v a BigInt64Array, or an Int32Array when `small`. */
function deltas(b, p, small) {
    const t = new Thrift(b, p), block = t.uint(), minis = t.uint(), total = t.uint(), per = block / minis;
    const big = () => { let v = 0n, s = 0n, c; do { c = b[t.p++]; v |= BigInt(c & 127) << s; s += 7n; } while (c & 128); return v & 1n ? -((v + 1n) >> 1n) : v >> 1n; };
    const v = small ? new Int32Array(total) : new BigInt64Array(total), held = new Float64Array(per);
    let last = big(), n = 0;
    if (total) v[n++] = small ? Number(BigInt.asIntN(32, last)) : last;
    while (n < total) {
        const least = big(), widths = b.subarray(t.p, t.p + minis);
        t.p += minis;
        for (let m = 0; m < minis && n < total; m++) {
            const w = widths[m];
            if (w <= 32) unpackBits(b, t.p, w, w ? per : 0, held, 0);
            for (let i = 0; i < per && n < total; i++) {
                let d = 0n;
                if (w > 32) for (let k = 0; k < w; k++) { const at = i * w + k; if ((b[t.p + (at >> 3)] >> (at & 7)) & 1) d |= 1n << BigInt(k); }
                else if (w) d = BigInt(held[i]);
                last = BigInt.asIntN(64, last + least + d);
                v[n++] = small ? Number(BigInt.asIntN(32, last)) : last;
            }
            t.p += (per * w) / 8;
        }
    }
    return { v, end: t.p };
}

/** The values of a page: bytes `width` wide each, or texts' codes in `dict`. */
function plain(kind, encoding, b, count, width, dict) {
    if (kind === BYTES || (kind === FIXED && dict)) {
        const out = new Int32Array(count);
        let p = 0;
        if (encoding === 0) { const v = new DataView(b.buffer, b.byteOffset, b.byteLength); for (let i = 0; i < count; i++) { let n = width; if (kind === BYTES) { n = v.getUint32(p, true); p += 4; } out[i] = dict.code(b, p, p + n); p += n; } return out; }
        if (encoding === 6) { const { v, end } = deltas(b, 0, true); p = end; for (let i = 0; i < count; i++) { out[i] = dict.code(b, p, p + v[i]); p += v[i]; } return out; }
        if (encoding === 7) {
            // Each begins as the one before it does, for so many bytes.
            const a = deltas(b, 0, true), c = deltas(b, a.end, true);
            p = c.end;
            let last = new Uint8Array(0);
            for (let i = 0; i < count; i++) { const x = new Uint8Array(a.v[i] + c.v[i]); x.set(last.subarray(0, a.v[i])); x.set(b.subarray(p, p + c.v[i]), a.v[i]); p += c.v[i]; out[i] = dict.code(x, 0, x.length); last = x; }
            return out;
        }
    } else if (kind === BOOLEAN) {
        const out = new Uint8Array(count);
        if (encoding === 3) { const n = new DataView(b.buffer, b.byteOffset, 4).getUint32(0, true); out.set(runs(b, 4, 4 + n, 1, count)); return out; }
        if (encoding === 0) { for (let i = 0; i < count; i++) out[i] = (b[i >> 3] >> (i & 7)) & 1; return out; }
    } else {
        if (encoding === 0) return b.subarray(0, count * width);
        if (encoding === 5) { const { v } = deltas(b, 0, kind === INT32); return new Uint8Array(v.buffer, 0, count * width); }
        if (encoding === 9) { const out = new Uint8Array(count * width); for (let k = 0; k < width; k++) for (let i = 0; i < count; i++) out[i * width + k] = b[k * count + i]; return out; }
    }
    throw new Error(`frame: a Parquet page in encoding ${encoding}, which is not read here`);
}

/** One column chunk: `{ data, missing, n }`, data as plain() gives it, spread over its rows. */
function readChunk(read, meta, leaf, rows, dict) {
    const kind = meta[1], codec = CODECS[meta[4]], from = meta[11] ? Math.min(meta[11], meta[9]) : meta[9], b = read(from, meta[7]);
    const width = kind === INT32 || kind === FLOAT ? 4 : kind === INT64 || kind === DOUBLE ? 8 : kind === INT96 ? 12 : kind === FIXED ? leaf.length : 1, texts = !!dict;
    const data = texts ? new Int32Array(rows).fill(-1) : new Uint8Array(rows * width);
    let missing = null, p = 0, at = 0, own = null;
    while (p < b.length && at < rows) {
        const t = new Thrift(b, p), h = t.struct(), size = h[3];
        p = t.p;
        const packed = b.subarray(p, p + size);
        p += size;
        if (h[1] === 2) { own = plain(kind, 0, unpack(codec, packed, h[2]), h[7][1], width, dict); continue; }
        if (h[1] !== 0 && h[1] !== 3) continue;
        const v2 = h[1] === 3 ? h[8] : null, head = v2 || h[5], count = head[1], encoding = v2 ? v2[4] : head[2];
        let page, levels = null, q = 0;
        const bits = 32 - Math.clz32(leaf.depth);
        if (v2) {
            const skip = (v2[6] || 0) + (v2[5] || 0);
            if (leaf.depth && v2[5]) levels = runs(packed, v2[6] || 0, skip, bits, count);
            page = v2[7] === false ? packed.subarray(skip) : unpack(codec, packed.subarray(skip), h[2] - skip);
        } else {
            page = unpack(codec, packed, h[2]);
            if (leaf.depth) { const n = new DataView(page.buffer, page.byteOffset, 4).getUint32(0, true); levels = runs(page, 4, 4 + n, bits, count); q = 4 + n; }
        }
        let there = count;
        if (levels) { there = 0; for (let i = 0; i < count; i++) if (levels[i] === leaf.depth) there++; }
        const body = page.subarray(q), coded = encoding === 2 || encoding === 8;
        const values = !there ? null : coded ? runs(body, 1, body.length, body[0], there) : plain(kind, encoding, body, there, width, dict);
        if (there < count && !missing) missing = new Uint8Array(rows);
        // Whole pages of plain values are moved as they are.
        if (there === count && !coded) { data.set(values, texts ? at : at * width); at += count; continue; }
        for (let i = 0, k = 0; i < count; i++, at++) {
            if (levels && levels[i] !== leaf.depth) { missing[at] = 1; continue; }
            const c = coded ? values[k] : k;
            k++;
            if (texts) data[at] = coded ? own[c] : values[c];
            else { const src = coded ? own : values; for (let j = 0, to = at * width, f = c * width; j < width; j++) data[to + j] = src[f + j]; }
        }
    }
    return { data, missing, n: rows };
}

/** What a leaf's numbers mean: `{ kind, day, perMs, scale, why }`. */
function meaning(e) {
    const c = e[6], l = e[10] || {}, unit = (u) => (u && u[1] ? 1 : u && u[2] ? 1000 : 1e6);
    if (l[5] || c === 5) return { kind: 'decimal', scale: l[5] ? l[5][1] || 0 : e[7] || 0 };
    if (l[6] || c === 6) return { kind: 'day' };
    if (l[8] || c === 9 || c === 10) return { kind: 'time', perMs: l[8] ? unit(l[8][2]) : c === 9 ? 1 : 1000, utc: l[8] ? l[8][1] !== false : true };
    if (l[7] || c === 7 || c === 8) return { kind: 'clock', perMs: l[7] ? unit(l[7][2]) : c === 7 ? 1 : 1000 };
    if ((l[10] && l[10][2] === false) || (c >= 11 && c <= 14)) return { kind: 'unsigned' };
    if (l[14]) return { kind: 'uuid' };
    if (l[15]) return { kind: 'half' };
    return { kind: 'plain' };
}

/** A chunk's bytes as a column. */
function toColumn(kind, m, chunk, leaf, dict) {
    const { data, missing, n } = chunk, real = (v) => { if (missing) for (let i = 0; i < n; i++) if (missing[i]) v[i] = NaN; return v; };
    if (dict) return new Column('string', data, { dict: dict.dict });
    const as = (A) => new A(data.buffer, data.byteOffset, n);
    switch (kind) {
        case BOOLEAN: { if (missing) for (let i = 0; i < n; i++) if (missing[i]) data[i] = BOOL_NULL; return new Column('bool', data); }
        case FLOAT: return new Column('f32', real(as(Float32Array)));
        case DOUBLE: return new Column('f64', real(as(Float64Array)));
        case INT32:
            if (m.kind === 'day') return new Column('date', real(Float64Array.from(as(Int32Array), (x) => x * 86400000)), { day: true });
            if (m.kind === 'decimal') return new Column('f64', real(Float64Array.from(as(Int32Array), (x) => x / 10 ** m.scale)));
            if (m.kind === 'clock') return new Column('f64', real(Float64Array.from(as(Int32Array), (x) => x / 1000)));
            return numberColumn(Float64Array.from(as(m.kind === 'unsigned' ? Uint32Array : Int32Array)), missing);
        case INT64:
            if (m.kind === 'time') return new Column('date', real(ticks(data, n, m.perMs)));
            if (m.kind === 'decimal') return new Column('f64', real(doublesOf64(data, n).v.map((x) => x / 10 ** m.scale)));
            if (m.kind === 'clock') return new Column('f64', real(doublesOf64(data, n).v.map((x) => x / m.perMs / 1000)));
            return column64(data, n, missing, m.kind !== 'unsigned');
        case INT96: {
            // Nanoseconds of the day, then the Julian day: the way timestamps were once written.
            const v = new DataView(data.buffer), out = new Float64Array(n);
            for (let i = 0; i < n; i++) out[i] = (v.getInt32(12 * i + 8, true) - 2440588) * 86400000 + Math.round((v.getUint32(12 * i + 4, true) * 4294967296 + v.getUint32(12 * i, true)) / 1000) / 1000;
            return new Column('date', real(out));
        }
        default:
            if (m.kind === 'decimal') return new Column('f64', real(decimals(data, n, leaf.length, m.scale, false)));
            if (m.kind === 'half') return new Column('f64', real(Float64Array.from(as(Uint16Array), half)));
            return Column.from(Array.from({ length: n }, (_, i) => { if (missing && missing[i]) return null; const h = Array.from(data.subarray(i * leaf.length, (i + 1) * leaf.length), (x) => x.toString(16).padStart(2, '0')).join(''); return m.kind === 'uuid' ? h.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-') : h; }), 'string');
    }
}

/** The schema's leaves in the order row groups have them: name, how deep a value lies, whether it repeats. */
function leaves(schema) {
    const out = [];
    let i = 1;
    const walk = (count, path, depth, repeats) => {
        for (let k = 0; k < count; k++) {
            const e = schema[i++], name = [...path, decoder.decode(e[4])], d = depth + (e[3] ? 1 : 0), r = repeats || e[3] === 2;
            if (e[5]) walk(e[5], name, d, r); else out.push({ e, name: name.join('.'), depth: d, repeats: r, length: e[2] || 0 });
        }
    };
    walk(schema[0][5] || 0, [], 0, false);
    return out;
}

/** The names of a Parquet file's columns and its rows, from its end alone. */
export function parquetSchema(read, size) {
    const end = read(size - 8, 8);
    if (decoder.decode(end.subarray(4)) !== 'PAR1') throw new Error('frame: this is no Parquet file');
    const n = new DataView(end.buffer, end.byteOffset, 4).getUint32(0, true), meta = new Thrift(read(size - 8 - n, n)).struct();
    return { meta, leaves: leaves(meta[2]), rows: meta[3] };
}

/**
 * Parquet as `{ columns, n, notes }`, from bytes, or from a function
 * `read(offset, length)` with the file's `size`, which is asked for only what
 * is needed. `need`, a Set, reads only those columns.
 */
export function readParquet(source, options = {}) {
    const { need = null } = options, { read, size } = reader(source, options.size);
    const { meta, leaves: all, rows } = parquetSchema(read, size), notes = { format: 'parquet', problems: [], warnings: [], types: {} }, columns = new Map();
    const by = meta[6] ? decoder.decode(meta[6]) : null;
    if (by) notes.writtenBy = by;
    all.forEach((leaf, j) => {
        if (need && !need.has(leaf.name)) return;
        if (leaf.repeats) { notes.problems.push(`"${leaf.name}" holds lists, which are no column here; it is left out`); return; }
        const kind = leaf.e[1], m = meaning(leaf.e), texts = kind === BYTES, parts = [];
        if (texts && m.kind === 'decimal') { notes.problems.push(`"${leaf.name}" holds decimals of any length, which are not read; it is left out`); return; }
        const dict = texts ? new ByteDict() : null;
        for (const g of meta[4] || []) { const c = g[1][j][3], chunk = readChunk(read, c, leaf, g[3], dict); parts.push(toColumn(kind, m, chunk, leaf, dict)); }
        const c = texts ? new Column('string', joined(parts, rows), { dict: dict.dict }) : parts.length === 1 ? parts[0] : parts.length ? concatColumns(parts) : new Column('f64', new Float64Array(0));
        columns.set(leaf.name, c);
        notes.types[leaf.name] = { type: c.type, why: m.kind === 'time' ? `a timestamp${m.utc ? '' : ' without a zone, taken as UTC'}` : m.kind === 'clock' ? 'a time of day, given in seconds' : m.kind === 'decimal' ? `a decimal of ${m.scale} places, held as the nearest double` : (kind === INT64 && c.type === 'string') ? 'whole numbers past 2^53, kept as text so that no digit is lost' : kind === INT96 ? 'a timestamp in the old 96-bit form' : 'as the file has it' };
        // Bytes that are said to be no text, and do not read as one.
        if (texts && leaf.e[6] === undefined && !(leaf.e[10] && leaf.e[10][1]) && dict.dict.some((s) => s.includes('\ufffd'))) { notes.types[leaf.name].why = 'bytes, not text; readBytes() gives them'; notes.warnings.push(`${leaf.name}: holds bytes and not text; readBytes(file, ${JSON.stringify(leaf.name)}) gives them as they are`); }
    });
    return { columns, n: rows, notes };
}
function reader(source, size) {
    if (typeof source === 'function') return { read: source, size };
    const b = plainBytes(source);
    return { read: (o, n) => b.subarray(o, o + n), size: b.length };
}

/** What a page's values go to in place of a ByteDict where they are wanted as bytes. */
class Pieces { constructor() { this.list = []; } code(b, s, e) { return this.list.push(b.subarray(s, e)) - 1; } }
/** One column's cells as their bytes, a Uint8Array for each row or null; cells alike may be one array. `source` as for readParquet(). */
export function parquetBytes(source, name, options = {}) {
    const { read, size } = reader(source, options.size), { meta, leaves: all, rows } = options.schema || parquetSchema(read, size), j = all.findIndex((l) => l.name === name), leaf = all[j];
    if (!leaf) throw new Error(`frame: no column "${name}" in this Parquet file; there are ${all.map((l) => l.name).join(', ')}`);
    if (leaf.repeats || (leaf.e[1] !== BYTES && leaf.e[1] !== FIXED)) throw new Error(`frame: "${name}" holds ${leaf.repeats ? 'lists' : 'numbers'}, not bytes`);
    const out = new Array(rows).fill(null);
    let at = 0;
    for (const g of meta[4] || []) {
        const pieces = new Pieces(), { data } = readChunk(read, g[1][j][3], leaf, g[3], pieces);
        for (let i = 0; i < data.length; i++) if (data[i] >= 0) out[at + i] = pieces.list[data[i]];
        at += g[3];
    }
    return out;
}
const joined = (parts, rows) => { if (parts.length === 1) return parts[0].data; const out = new Int32Array(rows); let at = 0; for (const p of parts) { out.set(p.data, at); at += p.length; } return out; };

// --- writing -----------------------------------------------------------------------------------------------------

const varint = (n) => { const out = []; while (n >= 128) { out.push((n % 128) | 128); n = Math.floor(n / 128); } out.push(n); return out; };
/** Numbers packed `width` bits each, as one run. */
function packRun(v, width) {
    const groups = Math.ceil(v.length / 8), out = new Uint8Array(groups * width);
    for (let i = 0, bit = 0; i < v.length; i++) for (let k = 0; k < width; k++, bit++) if ((v[i] >> k) & 1) out[bit >> 3] |= 1 << (bit & 7);
    return [varint(groups * 2 + 1), out];
}

/** A table as Parquet bytes: `compress` 'zstd', 'gzip' or 'none', `rowGroup` rows in each part. Texts are written with a dictionary, days and times as such. */
export function writeParquet(t, { compress = 'zstd', rowGroup = 1 << 20 } = {}) {
    const n = t.rowCount, out = new Bytes().add(encoder.encode('PAR1')), codec = CODECS.indexOf(compress), groups = [], list = [...t.columns];
    const physical = (c) => ({ f64: DOUBLE, f32: FLOAT, i32: INT32, bool: BOOLEAN, string: BYTES, date: c.day ? INT32 : INT64 })[c.type];
    const page = (head, body) => { const packed = pack(compress, body), h = thrift(head(body.length, packed.length)); out.add(h).add(packed); return [h.length + body.length, h.length + packed.length]; };
    for (let a = 0; a < n; a += rowGroup) {
        const rows = Math.min(rowGroup, n - a), chunks = [];
        for (const [name, whole] of list) {
            // Codes are to this part's own texts.
            const c = whole.slice(a, a + rows), own = c.type === 'string' ? c.compact() : c, start = out.length, there = rows - c.nullCount, d = own.data;
            let dictAt = 0, full = 0, packed = 0, encoding = 0;
            const body = new Bytes();
            if (whole.nullCount) { const levels = new Uint8Array(rows); for (let i = 0; i < rows; i++) levels[i] = own.isNull(i) ? 0 : 1; const [h, b] = packRun(levels, 1); body.add(Uint32Array.of(h.length + b.length)).add(h).add(b); }
            const kept = there === rows ? d : d.filter((_, i) => !own.isNull(i));
            if (c.type === 'string') {
                const words = new Bytes();
                for (const s of own.dict) { const b = encoder.encode(s); words.add(Uint32Array.of(b.length)).add(b); }
                dictAt = start; encoding = 8;
                [full, packed] = page((u, p) => [[1, 'i32', 2], [2, 'i32', u], [3, 'i32', p], [7, 'struct', [[1, 'i32', own.dict.length], [2, 'i32', 0]]]], words.done());
                const width = Math.max(1, 32 - Math.clz32(Math.max(0, own.dict.length - 1))), [h, b] = packRun(kept, width);
                body.add([width]).add(h).add(b);
            } else if (c.type === 'bool') body.add(packRun(kept, 1)[1].subarray(0, (there + 7) >> 3));
            else if (c.type === 'date') body.add(c.day ? Int32Array.from(kept, (x) => Math.floor(x / 86400000)) : BigInt64Array.from(kept, (x) => BigInt(Math.floor(x))));
            else body.add(kept);
            const dataAt = out.length, r = page((u, p) => [[1, 'i32', 0], [2, 'i32', u], [3, 'i32', p], [5, 'struct', [[1, 'i32', rows], [2, 'i32', encoding], [3, 'i32', 3], [4, 'i32', 3]]]], body.done());
            const meta = [[1, 'i32', physical(c)], [2, 'list', ['i32', encoding ? [0, 3, 8] : [0, 3]]], [3, 'list', ['bin', [name]]], [4, 'i32', codec], [5, 'i64', rows], [6, 'i64', full + r[0]], [7, 'i64', packed + r[1]], [9, 'i64', dataAt]];
            if (dictAt) meta.push([11, 'i64', dictAt]);
            chunks.push([[2, 'i64', start], [3, 'struct', meta]]);
        }
        groups.push([[1, 'list', ['struct', chunks]], [2, 'i64', chunks.reduce((s, c) => s + c[1][2][5][2], 0)], [3, 'i64', rows]]);
    }
    const schema = [[[4, 'bin', 'schema'], [5, 'i32', list.length]], ...list.map(([name, c]) => {
        const e = [[1, 'i32', physical(c)], [3, 'i32', c.nullCount ? 1 : 0], [4, 'bin', name]];
        if (c.type === 'string') e.push([6, 'i32', 0], [10, 'struct', [[1, 'struct', []]]]);
        else if (c.type === 'date') e.push([6, 'i32', c.day ? 6 : 9], [10, 'struct', c.day ? [[6, 'struct', []]] : [[8, 'struct', [[1, 'bool', true], [2, 'struct', [[1, 'struct', []]]]]]]]);
        return e;
    })];
    const foot = thrift([[1, 'i32', 2], [2, 'list', ['struct', schema]], [3, 'i64', n], [4, 'list', ['struct', groups]], [6, 'bin', 'bro lib/frame']]);
    return out.add(foot).add(Uint32Array.of(foot.length)).add(encoder.encode('PAR1')).done();
}
