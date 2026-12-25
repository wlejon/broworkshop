// lib/frame/keys.js — putting rows in order and finding which are alike:
// a radix sort of any columns, the first k of an order, and each row's group.

import { I32_NULL } from './column.js';

export function iota(n) { const a = new Int32Array(n); for (let i = 0; i < n; i++) a[i] = i; return a; }

const ranks = new WeakMap();
/**
 * For each place of a dictionary, where its text comes when they are sorted.
 * Three characters at a time make a number to sort by, after those that all of
 * a part have in common; what is still alike is a part of its own.
 */
export function dictRanks(dict) {
    let r = ranks.get(dict);
    if (r && r.length === dict.length) return r;
    const order = iota(dict.length), parts = [[0, dict.length, 0]];
    while (parts.length) {
        const [from, to, known] = parts.pop(), m = to - from;
        if (m <= 24) {
            for (let i = from + 1; i < to; i++) { const k = order[i], s = dict[k]; let j = i - 1; while (j >= from && dict[order[j]] > s) { order[j + 1] = order[j]; j--; } order[j + 1] = k; }
            continue;
        }
        const s = dict[order[from]];
        let same = s.length;
        for (let i = from + 1; i < to && same > known; i++) { const t = dict[order[i]], most = Math.min(same, t.length); let k = known; while (k < most && s.charCodeAt(k) === t.charCodeAt(k)) k++; same = k; }
        const key = new Float64Array(m), at = (t, k) => (k < t.length ? t.charCodeAt(k) + 1 : 0);
        for (let i = 0; i < m; i++) { const t = dict[order[from + i]]; key[i] = (at(t, same) * 65537 + at(t, same + 1)) * 65537 + at(t, same + 2); }
        const p = sortPlaces(key), part = order.slice(from, to), place = (i) => (p ? p[i] : i);
        if (p) for (let i = 0; i < m; i++) order[from + i] = part[p[i]];
        // Where the last of the three is none, the texts have ended and are the same.
        for (let i = 0; i < m;) { const k = key[place(i)]; let j = i + 1; while (j < m && key[place(j)] === k) j++; if (j - i > 1 && k % 65537) parts.push([from + i, from + j, same + 3]); i = j; }
    }
    r = new Int32Array(dict.length);
    for (let i = 0; i < order.length; i++) r[order[i]] = i;
    ranks.set(dict, r);
    return r;
}

/** Numbers that sort as the column does, NaN where it is missing. */
export function sortKey(c) {
    if (c.type !== 'string') return c.toFloat64();
    const r = dictRanks(c.dict), d = c.data, out = new Float64Array(d.length);
    for (let i = 0; i < d.length; i++) out[i] = d[i] < 0 ? NaN : r[d[i]];
    return out;
}

/** The places of `v` in rising (or falling) order, those alike as they stood, NaN last either way; null when it is in order already. */
export function sortPlaces(v, desc = false) {
    const m = v.length;
    let k = 1;
    if (desc) while (k < m && v[k - 1] >= v[k]) k++; else while (k < m && v[k - 1] <= v[k]) k++;
    if (k >= m) return null;
    // A double's bits sort as a whole number does once the sign is turned round.
    const f = new Float64Array(m), w = new Uint32Array(f.buffer), flip = desc ? 0xffffffff : 0;
    for (let i = 0; i < m; i++) {
        const x = v[i];
        if (x !== x) { w[2 * i] = w[2 * i + 1] = 0xffffffff; continue; }
        f[i] = x + 0;
        const neg = w[2 * i + 1] >>> 31 ? 0xffffffff : 0;
        w[2 * i] = w[2 * i] ^ neg ^ flip;
        w[2 * i + 1] = w[2 * i + 1] ^ (neg | 0x80000000) ^ flip;
    }
    const count = new Uint32Array(8 * 256);
    for (let i = 0; i < m; i++) {
        const lo = w[2 * i], hi = w[2 * i + 1];
        count[lo & 255]++; count[256 + ((lo >>> 8) & 255)]++; count[512 + ((lo >>> 16) & 255)]++; count[768 + (lo >>> 24)]++;
        count[1024 + (hi & 255)]++; count[1280 + ((hi >>> 8) & 255)]++; count[1536 + ((hi >>> 16) & 255)]++; count[1792 + (hi >>> 24)]++;
    }
    let a = iota(m), b = new Int32Array(m);
    for (let d = 0; d < 8; d++) {
        const base = d * 256, word = d >> 2, shift = (d & 3) * 8;
        // A byte that is the same in all rows orders nothing.
        if (count[base + ((w[word] >>> shift) & 255)] === m) continue;
        let sum = 0;
        for (let i = base; i < base + 256; i++) { const c = count[i]; count[i] = sum; sum += c; }
        for (let i = 0; i < m; i++) { const r = a[i]; b[count[base + ((w[2 * r + word] >>> shift) & 255)]++] = r; }
        const t = a; a = b; b = t;
    }
    return a;
}

/** The rows in order of several keys, [{ v: Float64Array, desc }], the first the strongest. `rows` gives only some, in the order that settles ties. */
export function sortRows(keys, n, rows = null) {
    let a = rows || null;
    for (let j = keys.length - 1; j >= 0; j--) {
        const { v, desc } = keys[j], p = sortPlaces(a ? pick(v, a) : v, desc);
        if (p) a = a ? pick(a, p) : p;
    }
    return a || iota(n);
}
export function pick(v, idx) { const out = new v.constructor(idx.length); for (let i = 0; i < idx.length; i++) out[i] = v[idx[i]]; return out; }

/** The first `k` rows of an order without sorting them all. */
export function topRows(keys, n, k) {
    if (k * 8 > n) return sortRows(keys, n).subarray(0, Math.min(k, n));
    const { v, desc } = keys[0], many = keys.length > 1, size = 4 * k + 1024;
    let held = new Int32Array(size), m = 0, edge = NaN, full = false;
    const cut = () => { held.set(sortRows(keys, n, held.slice(0, m)).subarray(0, k)); m = Math.min(m, k); if (m === k) { edge = v[held[k - 1]]; full = true; } };
    for (let i = 0; i < n; i++) {
        const x = v[i];
        // Once k are held, only what comes before the last of them counts (or is even with it, where a second key decides).
        if (full && edge === edge && !(desc ? x > edge : x < edge) && !(many && x === edge)) continue;
        held[m++] = i;
        if (m === size) cut();
    }
    cut();
    return held.slice(0, m);
}

// --- groups -----------------------------------------------------------------------------------

/** Each row's group, numbered as they are first met, by one list of numbers; NaN is a group of its own. */
function groupNumbers(v, n) {
    const codes = new Int32Array(n);
    let lo = Infinity, hi = -Infinity, whole = true, first = new Int32Array(64), size = 0, none = -1;
    const open = (row) => { if (size === first.length) { const f = new Int32Array(size * 2); f.set(first); first = f; } first[size] = row; return size++; };
    for (let i = 0; i < n; i++) { const x = v[i]; if (x !== x) continue; if (x < lo) lo = x; if (x > hi) hi = x; if (x !== Math.floor(x)) { whole = false; break; } }
    if (whole && hi - lo <= 2 * n + 65536) {
        const table = new Int32Array(lo > hi ? 0 : hi - lo + 1).fill(-1);
        for (let i = 0; i < n; i++) {
            const x = v[i];
            if (x !== x) { codes[i] = none < 0 ? (none = open(i)) : none; continue; }
            const g = table[x - lo];
            codes[i] = g < 0 ? (table[x - lo] = open(i)) : g;
        }
        return { codes, size, first: first.slice(0, size) };
    }
    const one = new Float64Array(1), bits = new Int32Array(one.buffer);
    let cap = 1024, table = new Int32Array(cap).fill(-1);
    const hash = (x) => { one[0] = x + 0; let h = Math.imul(bits[0] ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(bits[1], 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); return h ^ (h >>> 13); };
    for (let i = 0; i < n; i++) {
        const x = v[i];
        if (x !== x) { codes[i] = none < 0 ? (none = open(i)) : none; continue; }
        let s = hash(x) & (cap - 1), g;
        while ((g = table[s]) >= 0 && v[first[g]] !== x) s = (s + 1) & (cap - 1);
        if (g < 0) {
            g = table[s] = open(i);
            if (size * 2 > cap) {
                cap *= 4; table = new Int32Array(cap).fill(-1);
                for (let j = 0; j < size; j++) { if (j === none) continue; let q = hash(v[first[j]]) & (cap - 1); while (table[q] >= 0) q = (q + 1) & (cap - 1); table[q] = j; }
            }
        }
        codes[i] = g;
    }
    return { codes, size, first: first.slice(0, size) };
}

/**
 * Which rows are alike in all these columns: `{ codes, size, first }`, `codes`
 * each row's group, groups numbered as they are first met, `first` the row each
 * was met at. Missing values are alike.
 */
export function groupRows(columns, n) {
    if (!columns.length) return { codes: new Int32Array(n), size: n ? 1 : 0, first: new Int32Array(n ? 1 : 0) };
    let g = null;
    for (const c of columns) {
        const one = groupNumbers(c.type === 'string' ? c.data : c.toFloat64(), n);
        if (!g) { g = one; continue; }
        const both = new Float64Array(n), a = g.codes, b = one.codes, m = one.size;
        for (let i = 0; i < n; i++) both[i] = a[i] * m + b[i];
        g = groupNumbers(both, n);
    }
    return g;
}

/** Rows gathered by group: group g has `rows[start[g]]` up to `rows[start[g + 1]]`, in their order; codes below 0 are left out. */
export function gather(codes, size, rows = null) {
    const start = new Int32Array(size + 1), n = rows ? rows.length : codes.length;
    let kept = 0;
    for (let i = 0; i < codes.length; i++) if (codes[i] >= 0) { start[codes[i] + 1]++; kept++; }
    for (let g = 0; g < size; g++) start[g + 1] += start[g];
    const at = start.slice(0, size), out = new Int32Array(kept);
    for (let i = 0; i < n; i++) { const r = rows ? rows[i] : i, g = codes[r]; if (g >= 0) out[at[g]++] = r; }
    return { start, rows: out };
}

/** Rows with a missing value in any of these columns, as a Uint8Array; null when there are none. */
export function anyMissing(columns, n) {
    let out = null;
    for (const c of columns) {
        if (!c.nullCount) continue;
        out = out || new Uint8Array(n);
        const d = c.data;
        if (c.type === 'string') { for (let i = 0; i < n; i++) if (d[i] < 0) out[i] = 1; }
        else if (c.type === 'i32') { for (let i = 0; i < n; i++) if (d[i] === I32_NULL) out[i] = 1; }
        else if (c.type === 'bool') { for (let i = 0; i < n; i++) if (d[i] > 1) out[i] = 1; }
        else for (let i = 0; i < n; i++) if (d[i] !== d[i]) out[i] = 1;
    }
    return out;
}
