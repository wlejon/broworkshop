// lib/frame/bytes.js — what the readers of CSV, Arrow and Parquet have in
// common: texts told apart by their bytes, 64-bit whole numbers as doubles,
// runs of packed bits, and the ways pages are packed.

import { Column, DictBuilder, fromBigInts, fromFloat64 } from './column.js';

const decoder = new TextDecoder();

/** Texts as they lie in bytes, each different one decoded once and given a code. */
export class ByteDict {
    constructor() { this.words = new DictBuilder(); this.cap = 1024; this.table = new Int32Array(1024).fill(-1); this.hashes = []; this.from = []; this.start = []; this.end = []; this.codes = []; }
    get dict() { return this.words.dict; }
    code(b, s, e) {
        const len = e - s;
        let h = 0x811c9dc5;
        for (let p = s; p < e; p++) h = Math.imul(h ^ b[p], 0x01000193);
        h ^= h >>> 15;
        const { table, hashes } = this;
        let k = h & (this.cap - 1), c;
        while ((c = table[k]) >= 0) {
            if (hashes[c] === h && this.end[c] - this.start[c] === len) { const a = this.from[c], t = this.start[c]; let i = 0; while (i < len && a[t + i] === b[s + i]) i++; if (i === len) return this.codes[c]; }
            k = (k + 1) & (this.cap - 1);
        }
        c = table[k] = hashes.length;
        // Bytes that are not UTF-8 may decode alike; the texts are what must differ.
        const code = this.words.code(decoder.decode(b.subarray(s, e)));
        hashes.push(h); this.from.push(b); this.start.push(s); this.end.push(e); this.codes.push(code);
        if (hashes.length * 2 > this.cap) {
            const cap = (this.cap *= 4), t = (this.table = new Int32Array(cap).fill(-1));
            for (let j = 0; j < hashes.length; j++) { let q = hashes[j] & (cap - 1); while (t[q] >= 0) q = (q + 1) & (cap - 1); t[q] = j; }
        }
        return code;
    }
}

/** What was given as plain bytes: a Buffer's own slice() would share, not copy. */
export const plainBytes = (x) => (x instanceof ArrayBuffer ? new Uint8Array(x) : new Uint8Array(x.buffer, x.byteOffset, x.byteLength));
/** A copy of bytes that starts where any typed array may. */
export const aligned = (b, from, bytes) => new Uint8Array(b.subarray(from, from + bytes));

/** `n` 64-bit whole numbers as doubles: `{ v, safe }`, safe when none is past 2^53. */
export function doublesOf64(b, n, signed = true) {
    const w = new Int32Array(b.buffer, b.byteOffset, 2 * n), v = new Float64Array(n);
    let safe = true;
    for (let i = 0; i < n; i++) {
        const lo = w[2 * i] >>> 0, hi = signed ? w[2 * i + 1] : w[2 * i + 1] >>> 0;
        if (hi >= 0x200000 || hi < -0x200000) safe = false;
        v[i] = hi * 4294967296 + lo;
    }
    return { v, safe };
}
/** The same as a column; those too long for a double's digits stay whole as text. */
export function column64(b, n, missing, signed = true) {
    const { v, safe } = doublesOf64(b, n, signed);
    let real = safe;
    // What lies under a missing value may be anything.
    if (!safe && missing) { real = true; for (let i = 0; i < n && real; i++) if (!missing[i] && Math.abs(v[i]) > Number.MAX_SAFE_INTEGER) real = false; }
    if (!real) return fromBigInts(signed ? new BigInt64Array(b.buffer, b.byteOffset, n) : new BigUint64Array(b.buffer, b.byteOffset, n), missing);
    return numberColumn(v, missing);
}
/** Whole numbers as doubles, some missing, in the narrowest column. */
export function numberColumn(v, missing) {
    let small = true;
    for (let i = 0; i < v.length; i++) { if (missing && missing[i]) v[i] = NaN; else if (v[i] > 2147483647 || v[i] <= -2147483648) small = false; }
    return small ? fromFloat64(v, 'i32') : new Column('f64', v);
}

/** Times counted in ticks, `perMs` of them a millisecond, as milliseconds to the thousandth. */
export const ticks = (b, n, perMs) => doublesOf64(b, n).v.map((x) => Math.round((x / perMs) * 1000) / 1000);

/** Whole numbers of `size` bytes, two's complement, over 10^scale, as doubles. */
export function decimals(b, n, size, scale, little) {
    const out = new Float64Array(n), over = 10 ** scale;
    for (let i = 0; i < n; i++) {
        const at = (k) => b[i * size + (little ? size - 1 - k : k)], neg = at(0) & 128;
        let x = 0;
        // A negative one is one less than its bits turned over.
        for (let k = 0; k < size; k++) x = x * 256 + (neg ? 255 - at(k) : at(k));
        out[i] = (neg ? -x - 1 : x) / over;
    }
    return out;
}

/** Half a float's 16 bits as a number. */
export function half(h) { const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023; return e === 31 ? (f ? NaN : s * Infinity) : s * (e ? 2 ** (e - 15) * (1 + f / 1024) : 2 ** -14 * (f / 1024)); }

/** `count` numbers of `width` bits (up to 32), the lowest bit first, from bit 0 of byte `p`. */
export function unpackBits(b, p, width, count, out, at) {
    let held = 0, bits = 0;
    const mask = width === 32 ? 4294967295 : 2 ** width - 1;
    if (width <= 24) {
        for (let i = 0; i < count; i++) { while (bits < width) { held |= b[p++] << bits; bits += 8; } out[at + i] = held & mask; held >>>= width; bits -= width; }
        return;
    }
    // Wider ones do not fit beside a byte in 32 bits: held as a double's whole number instead.
    for (let i = 0; i < count; i++) { while (bits < width) { held += b[p++] * 2 ** bits; bits += 8; } out[at + i] = held % (mask + 1); held = Math.floor(held / (mask + 1)); bits -= width; }
}

// --- unpacking ----------------------------------------------------------------------------------

/** One LZ4 block from src[p..end) into dst at `d`; gives where it ended. */
function lz4Into(src, p, end, dst, d) {
    while (p < end) {
        const token = src[p++];
        let n = token >> 4;
        if (n === 15) { let c; do { c = src[p++]; n += c; } while (c === 255); }
        dst.set(src.subarray(p, p + n), d); p += n; d += n;
        if (p >= end) break;
        const back = src[p] | (src[p + 1] << 8);
        p += 2;
        let m = (token & 15) + 4;
        if ((token & 15) === 15) { let c; do { c = src[p++]; m += c; } while (c === 255); }
        if (!back || back > d) throw new Error('frame: damaged LZ4 data');
        if (back >= m) { dst.copyWithin(d, d - back, d - back + m); d += m; } else for (; m > 0; m--, d++) dst[d] = dst[d - back];
    }
    return d;
}
function lz4Frame(b, size) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out = new Uint8Array(size), flags = b[4];
    if (v.getUint32(0, true) !== 0x184d2204) throw new Error('frame: no LZ4 frame');
    let p = 6 + (flags & 8 ? 8 : 0) + (flags & 1 ? 4 : 0) + 1, d = 0;
    for (;;) {
        const n = v.getUint32(p, true), len = n & 0x7fffffff;
        p += 4;
        if (!len) return out;
        if (n >>> 31) { out.set(b.subarray(p, p + len), d); d += len; } else d = lz4Into(b, p, p + len, out, d);
        p += len + (flags & 16 ? 4 : 0);
    }
}
/** Parquet's old LZ4 is Hadoop's, blocks with their sizes before them, or a plain block all the same. */
function lz4Hadoop(b, size) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out = new Uint8Array(size);
    let p = 0, d = 0;
    while (p + 8 <= b.length) { const whole = v.getUint32(p), packed = v.getUint32(p + 4); if (packed > b.length - p - 8 || whole > size - d) break; d = lz4Into(b, p + 8, p + 8 + packed, out, d); p += 8 + packed; }
    if (p === b.length && d === size) return out;
    lz4Into(b, 0, b.length, out, 0);
    return out;
}
function snappy(b, size) {
    let p = 0, d = 0;
    while (b[p++] & 128);
    const out = new Uint8Array(size);
    while (p < b.length) {
        const tag = b[p++], kind = tag & 3;
        if (kind === 0) {
            let n = tag >> 2;
            if (n >= 60) { const k = n - 59; n = 0; for (let i = 0; i < k; i++) n += b[p++] * 2 ** (8 * i); }
            n++;
            out.set(b.subarray(p, p + n), d); p += n; d += n;
            continue;
        }
        const n = kind === 1 ? ((tag >> 2) & 7) + 4 : (tag >> 2) + 1, back = kind === 1 ? ((tag >> 5) << 8) | b[p++] : kind === 2 ? b[p++] | (b[p++] << 8) : (b[p++] | (b[p++] << 8) | (b[p++] << 16) | (b[p++] << 24)) >>> 0;
        if (!back || back > d) throw new Error('frame: damaged Snappy data');
        if (back >= n) { out.copyWithin(d, d - back, d - back + n); d += n; } else for (let i = 0; i < n; i++, d++) out[d] = out[d - back];
    }
    return out;
}

/** Bytes unpacked: 'none', 'snappy', 'gzip', 'brotli', 'zstd', 'lz4' (a block), 'lz4frame', 'lz4hadoop'. `size` is how many come out. */
export function unpack(codec, b, size) {
    if (codec === 'none') return b;
    if (size === 0) return new Uint8Array(0);
    if (codec === 'snappy') return snappy(b, size);
    if (codec === 'lz4') { const out = new Uint8Array(size); lz4Into(b, 0, b.length, out, 0); return out; }
    if (codec === 'lz4frame') return lz4Frame(b, size);
    if (codec === 'lz4hadoop') return lz4Hadoop(b, size);
    const zlib = require('zlib'), f = { gzip: 'gunzipSync', brotli: 'brotliDecompressSync', zstd: 'zstdDecompressSync' }[codec];
    if (!f) throw new Error(`frame: no way to unpack ${codec}`);
    const out = zlib[f](b);
    return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
}
export function pack(codec, b) {
    if (codec === 'none') return b;
    const zlib = require('zlib'), out = codec === 'gzip' ? zlib.gzipSync(b) : codec === 'zstd' ? zlib.zstdCompressSync(b) : null;
    if (!out) throw new Error(`frame: compress is 'zstd', 'gzip' or 'none', not "${codec}"`);
    return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
}

/** Pieces of bytes put together, with the places written so far known. */
export class Bytes {
    constructor() { this.parts = []; this.length = 0; }
    add(b) { if (!(b instanceof Uint8Array)) b = b instanceof Array ? Uint8Array.from(b) : new Uint8Array(b.buffer, b.byteOffset, b.byteLength); this.parts.push(b); this.length += b.length; return this; }
    pad(to) { const n = (to - (this.length % to)) % to; if (n) this.add(new Uint8Array(n)); return this; }
    done() { const out = new Uint8Array(this.length); let at = 0; for (const p of this.parts) { out.set(p, at); at += p.length; } return out; }
}
