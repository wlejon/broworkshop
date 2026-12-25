// lib/frame/join.js — two tables put side by side by their keys.
//
// Rows match when their keys are equal; a missing key matches nothing. Every
// join says how it went (`matched`, `leftOnly`, `rightOnly`, whether a key was
// repeated on either side), since a join that quietly multiplies or drops rows
// is the usual way for an analysis to go wrong.

import { concatColumns } from './column.js';
import { parseSpan } from './dates.js';
import { noColumn } from './expr.js';
import { anyMissing, gather, groupRows, sortPlaces } from './keys.js';

export const JOINS = ['inner', 'left', 'right', 'outer', 'semi', 'anti', 'cross', 'asof'];

/** 'id', ['a', 'b'] or { left: right } as pairs of names. */
export function keyPairs(on) {
    if (on === undefined || on === null) return [];
    if (typeof on === 'string') return [[on, on]];
    if (Array.isArray(on)) return on.map((k) => (Array.isArray(k) ? k : [k, k]));
    return Object.entries(on);
}

const get = (t, name, side) => { const c = t.columns.get(name); if (!c) { const e = noColumn(name, [...t.columns.keys()]); e.message = e.message.replace('frame:', `frame: join: the ${side} table has`); throw e; } return c; };

/** Both sides' rows numbered alike where their keys are equal: { left, right, size }, -1 for a missing key. */
function matchKeys(L, R, pairs) {
    const n = L.n + R.n, all = pairs.map(([a, b]) => {
        const x = get(L, a, 'left'), y = get(R, b, 'right');
        const kind = (c) => (c.type === 'string' ? 'text' : c.type === 'date' ? 'date' : 'number');
        if (kind(x) !== kind(y) && x.nullCount < L.n && y.nullCount < R.n) throw new Error(`frame: join: "${a}" is ${kind(x)} on the left and "${b}" is ${kind(y)} on the right; make them alike with derive() first`);
        return concatColumns([x, y]);
    });
    const { codes, size } = groupRows(all, n), gone = anyMissing(all, n);
    if (gone) for (let i = 0; i < n; i++) if (gone[i]) codes[i] = -1;
    return { left: codes.subarray(0, L.n), right: codes.subarray(L.n), size };
}

/**
 * Joins `L` and `R` ({ columns, n }): `{ columns, n, stats }`.
 * `how` is one of JOINS; `suffix` marks a right column whose name the left has
 * too; `validate` ('one-to-one', 'one-to-many', 'many-to-one') throws where a
 * key that should be there once is there twice.
 */
export function join(L, R, { on, how = 'inner', suffix = '_right', validate, by, direction = 'backward', tolerance } = {}) {
    if (!JOINS.includes(how)) throw new Error(`frame: no join "${how}"; there are ${JOINS.join(', ')}`);
    if (how === 'asof') return asof(L, R, { on, by, direction, tolerance, suffix });
    const pairs = keyPairs(on);
    if (how === 'cross') {
        if (L.n * R.n > 2 ** 28) throw new Error(`frame: a cross join of ${L.n} and ${R.n} rows has ${L.n * R.n}`);
        const n = L.n * R.n, li = new Int32Array(n), ri = new Int32Array(n);
        for (let i = 0; i < n; i++) { li[i] = Math.floor(i / R.n); ri[i] = i % R.n; }
        return paste(L, R, li, ri, new Set(), suffix, {});
    }
    if (!pairs.length) throw new Error('frame: join: say which columns with on: "id", ["a", "b"] or { left: "right" }');
    const { left, right, size } = matchKeys(L, R, pairs), { start, rows } = gather(right, size);
    const seen = new Uint8Array(size);
    let twiceLeft = false, twiceRight = false, matched = 0, total = 0;
    for (let i = 0; i < L.n; i++) {
        const k = left[i], c = k < 0 ? 0 : start[k + 1] - start[k];
        if (k >= 0) { if (seen[k]) { if (c) twiceLeft = true; } else seen[k] = 1; }
        if (c) matched++;
        if (c > 1) twiceRight = true;
        total += c;
    }
    const kind = `${twiceLeft ? 'many' : 'one'}-to-${twiceRight ? 'many' : 'one'}`;
    if (validate) {
        const [a, b] = validate.split('-to-');
        if ((a === 'one' && twiceLeft) || (b === 'one' && twiceRight)) throw new Error(`frame: join: expected ${validate}, and it is ${kind}: a key is repeated on the ${a === 'one' && twiceLeft ? 'left' : 'right'}`);
    }
    let lost = 0;
    for (let i = 0; i < R.n; i++) if (right[i] < 0 || !seen[right[i]]) lost++;
    const stats = { how, kind, matched, leftOnly: L.n - matched, rightOnly: lost };

    if (how === 'semi' || how === 'anti') {
        const keep = new Int32Array(how === 'semi' ? matched : L.n - matched);
        for (let i = 0, k = 0; i < L.n; i++) { const k2 = left[i], hit = k2 >= 0 && start[k2 + 1] > start[k2]; if (hit === (how === 'semi')) keep[k++] = i; }
        return { columns: new Map([...L.columns].map(([k, c]) => [k, c.take(keep, false)])), n: keep.length, stats };
    }
    const keepLeft = how === 'left' || how === 'outer', keepRight = how === 'right' || how === 'outer', n = total + (keepLeft ? L.n - matched : 0) + (keepRight ? lost : 0);
    if (n > 2 ** 30) throw new Error(`frame: join: this ${kind} join would have ${n} rows`);
    const li = new Int32Array(n), ri = new Int32Array(n);
    let k = 0;
    for (let i = 0; i < L.n; i++) {
        const c = left[i], a = c < 0 ? 0 : start[c], b = c < 0 ? 0 : start[c + 1];
        for (let j = a; j < b; j++) { li[k] = i; ri[k++] = rows[j]; }
        if (a === b && keepLeft) { li[k] = i; ri[k++] = -1; }
    }
    if (keepRight) for (let i = 0; i < R.n; i++) if (right[i] < 0 || !seen[right[i]]) { li[k] = -1; ri[k++] = i; }
    return paste(L, R, li, ri, new Set(pairs.map((p) => p[1])), suffix, stats, keepRight ? pairs : null);
}

/** The rows `li` of the left beside the rows `ri` of the right, whose own keys are left out; with `pairs`, a key missing on the left is the right's. */
function paste(L, R, li, ri, keys, suffix, stats, pairs = null) {
    const n = li.length, out = new Map(), from = new Map((pairs || []).map(([a, b]) => [a, b]));
    for (const [name, c] of L.columns) {
        const b = from.get(name);
        if (b === undefined) { out.set(name, c.take(li)); continue; }
        const both = concatColumns([c, R.columns.get(b)]), at = new Int32Array(n);
        for (let i = 0; i < n; i++) at[i] = li[i] >= 0 ? li[i] : ri[i] >= 0 ? L.n + ri[i] : -1;
        out.set(name, both.take(at));
    }
    for (const [name, c] of R.columns) {
        if (keys.has(name)) continue;
        const as = out.has(name) ? name + suffix : name;
        if (out.has(as)) throw new Error(`frame: join: both sides have "${name}" and "${as}"; give another suffix`);
        out.set(as, c.take(ri));
    }
    return { columns: out, n, stats };
}

/**
 * Each left row with the last right row at or before it (`direction`
 * 'backward'), the first at or after it ('forward') or the nearest, among those
 * whose `by` is the same. `tolerance` is the furthest that counts, a number or
 * a span ('10m'). Neither side need be sorted.
 */
function asof(L, R, { on, by, direction, tolerance, suffix }) {
    const pairs = keyPairs(on);
    if (pairs.length !== 1) throw new Error('frame: an asof join has one column to line up by (on: "time"); keys that must be equal go in by');
    if (!['backward', 'forward', 'nearest'].includes(direction)) throw new Error(`frame: asof looks 'backward', 'forward' or 'nearest', not "${direction}"`);
    const [a, b] = pairs[0], lc = get(L, a, 'left'), rc = get(R, b, 'right');
    if (lc.type === 'string' || rc.type === 'string' || (lc.type === 'date') !== (rc.type === 'date')) throw new Error(`frame: asof: "${a}" and "${b}" must both be dates or both be numbers`);
    const x = lc.toFloat64(), y = rc.toFloat64(), equal = keyPairs(by);
    const m = equal.length ? matchKeys(L, R, equal) : { left: new Int32Array(L.n), right: new Int32Array(R.n), size: 1 };
    const right = m.right.slice();
    for (let i = 0; i < R.n; i++) if (y[i] !== y[i]) right[i] = -1;
    const { start, rows } = gather(right, m.size, sortPlaces(y)), far = tolerance === undefined ? Infinity : typeof tolerance === 'string' ? parseSpan(tolerance).ms ?? Infinity : tolerance;
    const ri = new Int32Array(L.n).fill(-1);
    let matched = 0;
    for (let i = 0; i < L.n; i++) {
        const g = m.left[i], v = x[i];
        if (g < 0 || v !== v) continue;
        let lo = start[g], hi = start[g + 1];
        const from = lo, to = hi;
        // The first place whose value is past v; before it lies the last at or before.
        while (lo < hi) { const mid = (lo + hi) >> 1; if (y[rows[mid]] <= v) lo = mid + 1; else hi = mid; }
        const before = lo > from ? lo - 1 : -1;
        let after = -1;
        if (direction !== 'backward') {
            if (before >= 0 && y[rows[before]] === v) { after = before; while (after > from && y[rows[after - 1]] === v) after--; } else if (lo < to) after = lo;
        }
        let at = direction === 'backward' ? before : direction === 'forward' ? after : before < 0 ? after : after < 0 ? before : v - y[rows[before]] <= y[rows[after]] - v ? before : after;
        if (at >= 0 && Math.abs(y[rows[at]] - v) > far) at = -1;
        if (at >= 0) { ri[i] = rows[at]; matched++; }
    }
    const li = Int32Array.from({ length: L.n }, (_, i) => i), keep = new Map(R.columns), keys = new Set(equal.map((p) => p[1]));
    // The time that was matched is worth having beside the time asked for.
    return paste(L, { columns: keep, n: R.n }, li, ri, keys, suffix, { how: 'asof', matched, leftOnly: L.n - matched });
}
