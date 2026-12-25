// apps/data/about.js — what is known of a table and kept: its profile, the values
// of its columns as keys, and which columns lead from one table to another.

import { Table } from '/lib/frame/index.js';

export const say = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
export const percent = (k, n) => { const p = n ? (100 * k) / n : 0; return `${p === 0 || p >= 10 ? Math.round(p) : p >= 0.1 ? p.toFixed(1) : '<0.1'}%`; };
export const plural = (n, one, many = one + 's') => `${say(n)} ${n === 1 ? one : many}`;
export const isNumber = (c) => c.type === 'f64' || c.type === 'f32' || c.type === 'i32';
export const show = (v) => (v === null ? 'missing' : typeof v === 'string' ? JSON.stringify(v.length > 30 ? `${v.slice(0, 30)}…` : v) : v instanceof Date ? v.toISOString().slice(0, +v % 86400000 ? 16 : 10).replace('T', ' ') : typeof v === 'number' ? String(Number(v.toPrecision(6))) : String(v));

/** Tables longer than this are profiled by a sample of so many rows. */
export const SAMPLE = 1e6;

const profiles = new WeakMap(), sets = new WeakMap();
/** lib/frame's profile of a table, made once. `sampled` is how many rows it was made of when that was not all. */
export function profileOf(table) {
    let p = profiles.get(table);
    if (p) return p;
    if (table.rowCount <= SAMPLE) p = table.profile({ most: 8 });
    else {
        const t = table.sample({ n: SAMPLE, seed: 1 }).table();
        p = new Table(t.columns, t.rowCount, table.notes).profile({ most: 8 });
        // Places in a sample are not places in the table.
        for (const w of p.warnings) delete w.rows;
        p.sampled = SAMPLE;
    }
    profiles.set(table, p);
    return p;
}
export const hasProfile = (table) => profiles.has(table);

// --- keys ------------------------------------------------------------------------------------------------

const MOST = 2e6;
/** What a column's values are as a key: `{ values, there, unique, text }`, texts all; null for what is no key. */
export function keyOf(c) {
    if (sets.has(c)) return sets.get(c);
    let k = null;
    if ((c.type === 'string' || c.type === 'i32') && c.length <= MOST) {
        const values = new Map(), d = c.data, there = c.length - c.nullCount;
        if (c.type === 'string') { const n = new Int32Array(c.dict.length); for (let i = 0; i < d.length; i++) if (d[i] >= 0) n[d[i]]++; n.forEach((m, i) => { if (m) values.set(c.dict[i], m); }); } else for (let i = 0; i < d.length; i++) if (!c.isNull(i)) values.set(d[i], (values.get(d[i]) || 0) + 1);
        // Numbers and texts of them are the same key, held differently.
        const asText = c.type === 'string' ? values : new Map([...values].map(([v, m]) => [String(v), m]));
        k = { values: asText, there, unique: there > 0 && asText.size === there, text: c.type === 'string' };
    }
    sets.set(c, k);
    return k;
}

const plainName = (s) => String(s).toLowerCase().replace(/([a-z])([A-Z])/g, '$1_$2').replace(/[^a-z0-9]+/g, '');
const singular = (s) => s.replace(/ies$/, 'y').replace(/(ss|us)$/, '$1').replace(/([^su])s$/, '$1');
const isId = (s) => /(^|_|[a-z])(id|code|key|no|nr|number|sku|iso\d?)$/i.test(s);
/** How far the names say that column `a` is the key `b` of the table `of`: 0 to 1. */
function alike(a, b, of) {
    const x = plainName(a), y = plainName(b), t = singular(plainName(of));
    if (x === y) return /^(id|code|key|no|name|number)$/.test(x) ? 0.3 : 1;
    if (t.length > 2 && x.startsWith(t) && (isId(a) || /^(id|code|key|no|name|number)$/.test(y))) return 0.9;
    if (y.length > 2 && x.endsWith(y)) return 0.7;
    if (x.length > 2 && y.endsWith(x)) return 0.6;
    if (x === t || y === singular(x)) return 0.6;
    return 0;
}

/**
 * The columns by which one table leads to another, the surest first:
 * `{ from: { name, column }, to: { name, column }, share, rows, kind, cast }`.
 * `share` is how many rows of the first find a row in the second, `kind`
 * 'many-to-one' or 'one-to-one', `cast` that one side holds numbers and the other texts.
 */
export function findKeys(items) {
    const out = [];
    for (const to of items) for (const [b, kb] of to.table.columns) {
        const B = keyOf(kb);
        // A key is there once for each row, save for a few that are faults.
        if (!B || B.values.size < 2 || B.values.size < B.there * 0.95) continue;
        for (const from of items) {
            if (from === to) continue;
            const found = [];
            for (const [a, ka] of from.table.columns) {
                const A = keyOf(ka);
                if (!A || A.values.size < 2) continue;
                const names = alike(a, b, to.name), numbers = !A.text || !B.text;
                // Small whole numbers are in nearly every table; only their names tell which mean the same.
                if (numbers ? names < 0.6 : names === 0 && A.values.size < 4) continue;
                let hit = 0, tried = 0;
                for (const v of A.values.keys()) { if (tried++ >= 3000) break; if (B.values.has(v)) hit++; }
                const held = hit / Math.min(3000, A.values.size);
                if (held < (names >= 0.6 ? 0.3 : 0.7)) continue;
                let rows = 0;
                for (const [v, n] of A.values) if (B.values.has(v)) rows += n;
                found.push({ from: { name: from.name, column: a }, to: { name: to.name, column: b }, share: rows / Math.max(1, from.table.rowCount), rows, kind: A.unique ? 'one-to-one' : 'many-to-one', cast: A.text !== B.text, sure: names + held });
            }
            found.sort((x, y) => y.sure - x.sure);
            if (found.length) out.push(found[0]);
        }
    }
    // Two tables with a key in both ways are told once; of several keys to one table the surest two are enough.
    const seen = new Map();
    return out.sort((a, b) => b.sure - a.sure).filter((k) => {
        const back = `${k.to.name}\u0000${k.to.column}\u0000${k.from.name}\u0000${k.from.column}`, pair = `${k.from.name}\u0000${k.to.name}`, n = seen.get(pair) || 0;
        if (seen.has(back) || n >= 2) return false;
        seen.set(`${k.from.name}\u0000${k.from.column}\u0000${k.to.name}\u0000${k.to.column}`, 1); seen.set(pair, n + 1);
        return true;
    });
}
export const keyText = (k) => `${k.from.name}.${k.from.column} leads to ${k.to.name}.${k.to.column}: ${percent(k.share, 1)} of the rows find one (${k.kind}${k.cast ? '; one side holds numbers and the other texts, so cast first' : ''})`;

/** A key as it would be were it written with care: no case, accents, spaces, marks or zeros in front. */
export const loose = (s) => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '').replace(/^0+(?=\d)/, '');
/** Keys of `a` that are not in `b` and would be, were both written alike: `{ pairs: [[a, b]], rows, found }`. */
export function nearMisses(a, b) {
    const A = keyOf(a), B = keyOf(b), out = { pairs: [], rows: 0, found: 0 };
    if (!A || !B) return out;
    let by = null;
    for (const [v, n] of A.values) {
        if (B.values.has(v)) continue;
        if (!by) { by = new Map(); for (const w of B.values.keys()) { const l = loose(w); if (l && !by.has(l)) by.set(l, w); } }
        const w = by.get(loose(v));
        if (w !== undefined) { out.found++; out.rows += n; if (out.pairs.length < 200) out.pairs.push([v, w]); }
    }
    return out;
}
