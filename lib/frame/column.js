// lib/frame/column.js — a column: a typed array whose missing values are in
// the array itself, so a loop over it needs no second array beside it.
//
//   type      data            missing
//   'f64'     Float64Array    NaN
//   'f32'     Float32Array    NaN
//   'i32'     Int32Array      -2147483648
//   'bool'    Uint8Array      255
//   'string'  Int32Array      -1       places in `dict`, whose texts are all different
//   'date'    Float64Array    NaN      milliseconds since 1970, UTC; `day` when it has no time of day
//
// Columns are not changed once made: several tables may share one.

import { formatDate, parseISO } from './dates.js';

export const I32_NULL = -2147483648, BOOL_NULL = 255;
export const TYPES = ['f64', 'f32', 'i32', 'bool', 'string', 'date'];
const ARRAYS = { f64: Float64Array, f32: Float32Array, i32: Int32Array, bool: Uint8Array, string: Int32Array, date: Float64Array };
const NULLS = { f64: NaN, f32: NaN, i32: I32_NULL, bool: BOOL_NULL, string: -1, date: NaN };

export const isTyped = (a) => ArrayBuffer.isView(a) && !(a instanceof DataView);
export const arrayFor = (type, n) => new ARRAYS[type](n);
export const nullFor = (type) => NULLS[type];
export const isNumeric = (type) => type === 'f64' || type === 'f32' || type === 'i32';

export class Column {
    constructor(type, data, { dict = null, day = false, nulls = -1 } = {}) {
        if (!ARRAYS[type]) throw new Error(`frame: no column type "${type}"; there are ${TYPES.join(', ')}`);
        this.type = type; this.data = data; this.length = data.length;
        this.dict = type === 'string' ? dict || [] : null;
        this.day = type === 'date' && !!day;
        this._nulls = nulls;
    }

    /** How many values are missing; counted once. */
    get nullCount() {
        if (this._nulls >= 0) return this._nulls;
        const d = this.data, n = d.length;
        let c = 0;
        if (this.type === 'i32') { for (let i = 0; i < n; i++) if (d[i] === I32_NULL) c++; }
        else if (this.type === 'bool') { for (let i = 0; i < n; i++) if (d[i] === BOOL_NULL) c++; }
        else if (this.type === 'string') { for (let i = 0; i < n; i++) if (d[i] < 0) c++; }
        else for (let i = 0; i < n; i++) if (d[i] !== d[i]) c++;
        return (this._nulls = c);
    }

    isNull(i) {
        const v = this.data[i];
        if (this.type === 'i32') return v === I32_NULL;
        if (this.type === 'bool') return v === BOOL_NULL;
        if (this.type === 'string') return v < 0;
        return v !== v;
    }

    /** The value as JavaScript has it: a number, boolean, string or Date, or null. */
    get(i) {
        if (i < 0 || i >= this.length || this.isNull(i)) return null;
        const v = this.data[i];
        if (this.type === 'string') return this.dict[v];
        if (this.type === 'bool') return v === 1;
        if (this.type === 'date') return new Date(v);
        return v;
    }

    toArray() { const out = new Array(this.length); for (let i = 0; i < out.length; i++) out[i] = this.get(i); return out; }

    /** Numbers with NaN for what is missing; dates are milliseconds, booleans 0 and 1. The column's own array where that is what it is. */
    toFloat64() {
        const d = this.data, n = d.length;
        if (d instanceof Float64Array) return d;
        if (this.type === 'string') throw new Error('frame: a text column has no numbers; parse it with number(...) first');
        const out = new Float64Array(n);
        if (this.type === 'f32') out.set(d);
        else { const none = NULLS[this.type]; for (let i = 0; i < n; i++) out[i] = d[i] === none ? NaN : d[i]; }
        return out;
    }

    /** What a chart wants: a typed array for numbers (NaN where missing), an array of texts, booleans or Dates otherwise. */
    toView() {
        if (this.type === 'f64' || this.type === 'f32') return this.data;
        if (this.type === 'i32') return this.nullCount ? this.toFloat64() : this.data;
        return this.toArray();
    }

    /** The values at these places, in this order; a place of -1 is a missing value. `gaps` false says there are none. */
    take(idx, gaps = true) {
        const n = idx.length, d = this.data, out = arrayFor(this.type, n), none = NULLS[this.type];
        if (gaps) for (let i = 0; i < n; i++) { const k = idx[i]; out[i] = k < 0 ? none : d[k]; }
        else for (let i = 0; i < n; i++) out[i] = d[idx[i]];
        return new Column(this.type, out, { dict: this.dict, day: this.day, nulls: !gaps && this._nulls === 0 ? 0 : -1 });
    }

    slice(from, to) { return new Column(this.type, this.data.subarray(from, to), { dict: this.dict, day: this.day, nulls: this._nulls === 0 ? 0 : -1 }); }

    /** The same column on memory workers can read without a copy; made once. */
    share() {
        if (this._shared) return this._shared;
        if (this.data.buffer instanceof SharedArrayBuffer) return (this._shared = this);
        const data = new ARRAYS[this.type](new SharedArrayBuffer(this.data.byteLength));
        data.set(this.data);
        return (this._shared = new Column(this.type, data, { dict: this.dict, day: this.day, nulls: this._nulls }));
    }

    /** Only the texts that are used, in the order they are met. */
    compact() {
        if (this.type !== 'string') return this;
        const map = new Int32Array(this.dict.length).fill(-1), dict = [], d = this.data, out = new Int32Array(d.length);
        for (let i = 0; i < d.length; i++) {
            const c = d[i];
            if (c < 0) { out[i] = -1; continue; }
            if (map[c] < 0) { map[c] = dict.length; dict.push(this.dict[c]); }
            out[i] = map[c];
        }
        return new Column('string', out, { dict, nulls: this._nulls });
    }

    /** The column as another type. What cannot be read as it becomes missing. */
    cast(type) {
        if (type === 'number') type = 'f64';
        if (type === this.type) return this;
        const n = this.length;
        if (this.type === 'string') {
            const read = type === 'date' ? parseISO : type === 'bool' ? (s) => ({ true: 1, false: 0, yes: 1, no: 0, 1: 1, 0: 0 })[s.toLowerCase()] ?? NaN : (s) => (s.trim() === '' ? NaN : Number(s));
            const lut = Float64Array.from(this.dict, read), v = new Float64Array(n), d = this.data;
            for (let i = 0; i < n; i++) v[i] = d[i] < 0 ? NaN : lut[d[i]];
            const made = fromFloat64(v, type);
            // Texts that name no time of day are days.
            if (type === 'date') made.day = !this.dict.some((s, i) => !Number.isNaN(lut[i]) && s.includes(':'));
            return made;
        }
        if (type === 'string') {
            const b = new DictBuilder(), out = new Int32Array(n);
            for (let i = 0; i < n; i++) { const v = this.get(i); out[i] = v === null ? -1 : b.code(this.type === 'date' ? formatDate(+v, this.day) : String(v)); }
            return new Column('string', out, { dict: b.dict });
        }
        return fromFloat64(this.toFloat64(), type);
    }

    /** A column of any list; `type` where it should not be told from the values. */
    static from(values, type) {
        if (values instanceof Column) return type ? values.cast(type) : values;
        if (type === 'number') type = 'f64';
        if (isTyped(values)) {
            let c;
            if (values instanceof Float64Array) c = new Column(type === 'date' ? 'date' : 'f64', values);
            else if (values instanceof Float32Array) c = new Column('f32', values);
            else if (values instanceof BigInt64Array || values instanceof BigUint64Array) c = fromBigInts(values);
            else if (values instanceof Uint32Array) c = fromFloat64(Float64Array.from(values), narrowest(values));
            // Int32Array may hold the number that stands for missing; then it is a number like any other here.
            else c = values instanceof Int32Array && values.includes(I32_NULL) ? new Column('f64', Float64Array.from(values)) : new Column('i32', values instanceof Int32Array ? values : Int32Array.from(values), { nulls: 0 });
            return type ? c.cast(type) : c;
        }
        const list = Array.isArray(values) ? values : Array.from(values), guess = type || infer(list).type;
        return build(list, guess);
    }
}

export class DictBuilder {
    constructor(dict = []) { this.dict = dict; this.map = new Map(); for (let i = 0; i < dict.length; i++) this.map.set(dict[i], i); }
    code(s) {
        if (s === null || s === undefined) return -1;
        let c = this.map.get(s);
        if (c === undefined) { c = this.dict.length; this.dict.push(s); this.map.set(s, c); }
        return c;
    }
}

const narrowest = (v) => { for (let i = 0; i < v.length; i++) if (v[i] > 2147483647 || v[i] <= I32_NULL || v[i] !== Math.trunc(v[i])) return 'f64'; return 'i32'; };

/** Numbers (NaN where missing) as a column of a type. */
export function fromFloat64(v, type = 'f64', day = false) {
    if (type === 'f64' || type === 'date') return new Column(type, v, { day });
    const n = v.length, out = arrayFor(type, n);
    if (type === 'f32') out.set(v);
    else if (type === 'i32') for (let i = 0; i < n; i++) { const x = Math.trunc(v[i]); out[i] = x > I32_NULL && x <= 2147483647 ? x : I32_NULL; }
    else if (type === 'bool') for (let i = 0; i < n; i++) out[i] = v[i] !== v[i] ? BOOL_NULL : v[i] !== 0 ? 1 : 0;
    else return new Column('f64', v).cast(type);
    return new Column(type, out);
}

/** Whole numbers held as numbers where every digit survives, else as text. */
export function fromBigInts(v, missing = null) {
    const n = v.length, limit = BigInt(Number.MAX_SAFE_INTEGER);
    let safe = true;
    for (let i = 0; i < n && safe; i++) if (!(missing && missing[i]) && (v[i] > limit || v[i] < -limit)) safe = false;
    if (safe) {
        const f = new Float64Array(n);
        let small = true;
        for (let i = 0; i < n; i++) { const x = missing && missing[i] ? NaN : Number(v[i]); f[i] = x; if (x > 2147483647 || x <= I32_NULL) small = false; }
        return small ? fromFloat64(f, 'i32') : new Column('f64', f);
    }
    const b = new DictBuilder(), out = new Int32Array(n);
    for (let i = 0; i < n; i++) out[i] = missing && missing[i] ? -1 : b.code(v[i].toString());
    return new Column('string', out, { dict: b.dict });
}

/** What a list holds: `{ type, kinds, day }`; `kinds` counts each kind of value when there are several. */
export function infer(list) {
    const kinds = {};
    let whole = true, safe = true, day = true;
    for (let i = 0; i < list.length; i++) {
        const v = list[i];
        if (v === null || v === undefined || v !== v) continue;
        const k = v instanceof Date ? 'date' : typeof v;
        kinds[k] = (kinds[k] || 0) + 1;
        if (k === 'number') { if (v !== Math.trunc(v) || v > 2147483647 || v <= I32_NULL) whole = false; }
        else if (k === 'bigint') { if (v > 9007199254740991n || v < -9007199254740991n) safe = false; whole = false; }
        else if (k === 'date' && +v % 86400000 !== 0) day = false;
    }
    const names = Object.keys(kinds), one = names.length === 1 ? names[0] : null;
    let type = 'string';
    if (!names.length) type = 'f64';
    else if (one === 'date') type = 'date';
    else if (one === 'boolean') type = 'bool';
    else if (names.every((k) => k === 'number' || k === 'bigint') && safe) type = whole ? 'i32' : 'f64';
    return { type, kinds, day: type === 'date' && day };
}

function build(list, type) {
    const n = list.length, none = NULLS[type];
    if (type === 'string') {
        const b = new DictBuilder(), out = new Int32Array(n);
        for (let i = 0; i < n; i++) {
            const v = list[i];
            out[i] = v === null || v === undefined || v !== v ? -1 : b.code(typeof v === 'string' ? v : v instanceof Date ? formatDate(+v) : typeof v === 'object' ? JSON.stringify(v) : String(v));
        }
        return new Column(type, out, { dict: b.dict });
    }
    if (type === 'date') {
        const out = new Float64Array(n);
        let day = true;
        for (let i = 0; i < n; i++) { const v = list[i]; out[i] = v === null || v === undefined ? NaN : typeof v === 'string' ? parseISO(v) : +v; if (out[i] % 86400000) day = false; }
        return new Column(type, out, { day });
    }
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) { const v = list[i]; out[i] = v === null || v === undefined || v === '' ? NaN : Number(v); }
    return type === 'f64' ? new Column('f64', out) : fromFloat64(out, type, none);
}

/** Columns end to end, as the type that holds them all; a null in the list stands for `n` missing rows given as { missing: n }. */
export function concatColumns(parts) {
    const real = parts.filter((p) => !p.missing), n = parts.reduce((s, p) => s + (p.missing || p.length || 0), 0);
    if (real.length === 1 && parts.length === 1) return real[0];
    const types = [...new Set(real.map((c) => c.type))];
    let type = types.length === 1 ? types[0] : types.every(isNumeric) ? 'f64' : types.length ? 'string' : 'f64';
    if (types.length > 1 && types.every((t) => isNumeric(t) || t === 'bool')) type = 'f64';
    const out = arrayFor(type, n), b = type === 'string' ? new DictBuilder() : null, none = NULLS[type];
    let at = 0;
    for (const p of parts) {
        if (p.missing) { out.fill(none, at, at + p.missing); at += p.missing; continue; }
        const c = p.type === type ? p : type === 'f64' ? { data: p.toFloat64(), length: p.length } : p.cast(type);
        if (b) {
            const map = Int32Array.from(c.dict, (s) => b.code(s)), d = c.data;
            for (let i = 0; i < d.length; i++) out[at + i] = d[i] < 0 ? -1 : map[d[i]];
        } else out.set(c.data, at);
        at += c.length;
    }
    return new Column(type, out, { dict: b && b.dict, day: real.length > 0 && real.every((c) => c.day) });
}

/** A dictionary as one text and where each of its texts ends: quicker to send than a list of them. */
export function packWords(dict) {
    const ends = new Int32Array(dict.length);
    for (let i = 0, at = 0; i < dict.length; i++) ends[i] = at += dict[i].length;
    return { text: dict.join(''), ends };
}
export function openWords({ text, ends }) {
    const out = new Array(ends.length);
    for (let i = 0, from = 0; i < ends.length; i++) { out[i] = text.slice(from, ends[i]); from = ends[i]; }
    return out;
}
