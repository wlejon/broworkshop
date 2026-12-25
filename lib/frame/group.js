// lib/frame/group.js — rows summed up by group.
//
// Counts, sums, means, spreads, extremes, firsts and lasts are kept as running
// states inside the same loop as the filters and derived columns before them,
// where the groups can be numbered on the way (texts, booleans, whole numbers
// of a small range); such states from several workers merge. Other keys are
// numbered first. Medians and their like take a group's values together.

import { BOOL_NULL, Column, DictBuilder, I32_NULL } from './column.js';
import { Compiler, evaluate, runSteps } from './compile.js';
import { AGGS, col, columnsOf, has, rewrite, show } from './expr.js';
import { dictRanks, gather, groupRows, sortPlaces } from './keys.js';
import { quantileSorted } from './summary.js';

/**
 * Takes the aggregates out of `aggs` ([name, expression or function]): `{ units:
 * [{ fn, args, id }], outs: [[name, expression over the units' ids]], calls }`.
 */
export function planAggregates(aggs, keyNames = []) {
    const units = new Map(), outs = [], calls = [];
    for (const [name, e] of aggs) {
        if (typeof e === 'function') { calls.push([name, e]); outs.push([name, { op: 'col', name: '#' + name }]); continue; }
        const out = rewrite(e, (x) => {
            if (x.op === 'win') throw new Error(`frame: ${show(x)} belongs in window(), not agg()`);
            if (x.op !== 'agg') return null;
            if ((x.fn === 'min' || x.fn === 'max') && x.args.length > 1) throw new Error(`frame: ${show(x)}: ${x.fn}() takes one column's ${x.fn === 'min' ? 'least' : 'greatest'} over a group; ${x.fn === 'min' ? 'least' : 'greatest'}(a, b) compares within a row`);
            if (x.args.some((a) => has(a, 'agg'))) throw new Error(`frame: ${show(x)} has one aggregate in another`);
            if (x.fn !== 'count' && !x.args.length) throw new Error(`frame: ${x.fn}() needs a column`);
            const id = '#' + show(x);
            units.set(id, { fn: x.fn, args: x.args, id });
            return { op: 'col', name: id };
        });
        for (const c of columnsOf(out)) if (c[0] !== '#' && !keyNames.includes(c)) throw new Error(`frame: ${name}: ${show(e)} has many values of "${c}" in a group; say which: mean(${c}), first(${c}), sum(${c}) …`);
        outs.push([name, out]);
    }
    return { units: [...units.values()], outs, calls };
}

export const usedBy = (keys, units) => { const s = new Set(); for (const [, e] of keys) columnsOf(e, s); for (const u of units) for (const a of u.args) columnsOf(a, s); return s; };

// --- running states ------------------------------------------------------------------------------

const LIMIT = 1 << 22;
/** The cell of a row as code, for keys whose groups can be numbered on the way; null where they cannot. */
function cells(c, keys, n) {
    let code = '0', size = 1;
    const dims = [];
    for (const [name, e] of keys) {
        const x = c.compile(e), column = e.op === 'col' && c.scope.get(e.name).column;
        let part, d;
        if (x.t === 'string' && x.code) { d = { size: x.dict.length + 1, dict: x.dict, type: 'string' }; part = `${x.code} + 1`; }
        else if (x.t === 'bool') { d = { size: 3, type: 'bool' }; part = x.n ? `(${x.T} ? 1 : ${x.F} ? 0 : 2)` : `(${x.T} ? 1 : 0)`; }
        else if (column && column.type === 'i32') {
            let lo = Infinity, hi = -Infinity;
            for (let i = 0, v = column.data; i < v.length; i++) { const y = v[i]; if (y === I32_NULL) continue; if (y < lo) lo = y; if (y > hi) hi = y; }
            if (lo > hi) lo = hi = 0;
            if (hi - lo > 65536) return null;
            d = { size: hi - lo + 2, lo, type: 'i32' }; part = x.n ? `(${x.v} === ${x.v} ? ${x.v} - (${lo}) + 1 : 0)` : `${x.v} - (${lo}) + 1`;
        } else return null;
        d.name = name; d.stride = size; dims.push(d);
        code = size === 1 ? part : `${code} + ${size} * (${part})`;
        size *= d.size;
        if (size > Math.min(LIMIT, 4 * n + 65536)) return null;
    }
    return { code, size, dims };
}

const inLoop = (u) => AGGS[u.fn] === 1 && u.args.length <= 1;

/**
 * Runs `steps` and the running aggregates in one loop: `{ dims, N, F, slots }`,
 * N the rows of each cell, F the first of them, a slot per value aggregated.
 * Null where the keys or an aggregate cannot be done so.
 */
export function tally(columns, n, steps, keys, units, lo = 0, hi = n, fixed = null) {
    if (!units.every(inLoop)) return null;
    const c = new Compiler(columns, n);
    for (const s of steps) c.step(s);
    let where;
    if (fixed) where = { code: `${c.param(fixed.codes)}[i]`, size: fixed.size, dims: [] };
    else if (!(where = cells(c, keys, n))) return null;
    const { size, dims } = where, N = new Int32Array(size), F = new Int32Array(size), slots = [];
    const lines = [`const g = ${where.code};`, `if (${c.param(N)}[g]++ === 0) ${c.param(F)}[g] = i;`];
    const byArg = new Map();
    for (const u of units) {
        if (!u.args.length) continue;
        const key = show(u.args[0]), { fns } = byArg.get(key) || byArg.set(key, { e: u.args[0], fns: new Set() }).get(key);
        fns.add(u.fn);
    }
    for (const [key, { e, fns }] of byArg) {
        const x = c.compile(e), column = e.op === 'col' && c.scope.get(e.name).column, slot = { key, type: x.t, day: !!x.day };
        const places = fns.has('first') || fns.has('last');
        if (places && !column) return null;
        if (x.t === 'string') { if ([...fns].some((f) => f !== 'count' && f !== 'first' && f !== 'last')) return null; }
        else if (x.t === 'date' && (fns.has('sum') || fns.has('variance') || fns.has('sd'))) throw new Error(`frame: ${key} is a date: its min, max, mean, first, last and count can be taken`);
        const make = (name, fill, A = Float64Array) => { slot[name] = new A(size); if (fill) slot[name].fill(fill); return c.param(slot[name]); };
        const isText = x.t === 'string', v = isText ? null : c.bind(c.number(x)), inner = [];
        const C = x.n ? make('C', 0, Int32Array) : null, count = C ? `${C}[g]` : `${c.param(N)}[g]`;
        if (C) inner.push(`${C}[g]++;`);
        const spread = fns.has('variance') || fns.has('sd');
        if (spread) { const M = make('M'), Q = make('Q'); inner.push(`const d = ${v} - ${M}[g]; ${M}[g] += d / ${count}; ${Q}[g] += d * (${v} - ${M}[g]);`); }
        if (fns.has('sum') || (fns.has('mean') && !spread)) inner.push(`${make('S')}[g] += ${v};`);
        if (fns.has('min')) { const L = make('L', Infinity); inner.push(`if (${v} < ${L}[g]) ${L}[g] = ${v};`); }
        if (fns.has('max')) { const U = make('U', -Infinity); inner.push(`if (${v} > ${U}[g]) ${U}[g] = ${v};`); }
        // Named as the source names it: a selection before may have renamed it.
        if (places) { slot.column = [...columns].find(([, x2]) => x2 === column)[0]; const A = make('A', -1, Int32Array), Z = make('Z', -1, Int32Array); inner.push(`if (${A}[g] < 0) ${A}[g] = i; ${Z}[g] = i;`); }
        const there = isText ? (x.code ? `${x.code} >= 0` : `${x.v} !== null`) : `${v} === ${v}`;
        lines.push(x.n ? `if (${there}) { ${inner.join(' ')} }` : `{ ${inner.join(' ')} }`);
        slots.push(slot);
    }
    c.run(lines.join('\n'), '', '0', lo, hi);
    // Where nothing was missing the rows are the count; the states then merge alike.
    for (const s of slots) if (!s.C) { s.C = N; s.shared = true; }
    return { dims, N, F, slots };
}

/** States of later rows added to those of earlier ones. */
export function mergeStates(a, b) {
    const size = a.N.length;
    a.slots.forEach((s, j) => {
        const t = b.slots[j], own = !s.shared;
        for (let g = 0; g < size; g++) {
            const n2 = t.C[g];
            if (!n2) continue;
            const n1 = s.C[g];
            if (s.M) { const d = t.M[g] - s.M[g], n = n1 + n2; s.Q[g] += t.Q[g] + (d * d * n1 * n2) / n; s.M[g] += (d * n2) / n; }
            if (s.S) s.S[g] += t.S[g];
            if (s.L && t.L[g] < s.L[g]) s.L[g] = t.L[g];
            if (s.U && t.U[g] > s.U[g]) s.U[g] = t.U[g];
            if (s.A) { if (s.A[g] < 0) s.A[g] = t.A[g]; s.Z[g] = t.Z[g]; }
            if (own) s.C[g] = n1 + n2;
        }
    });
    for (let g = 0; g < size; g++) if (b.N[g]) { if (!a.N[g]) a.F[g] = b.F[g]; a.N[g] += b.N[g]; }
    return a;
}

/** The value of a running aggregate for each of these cells. */
function finishUnit(u, state, at, columns) {
    const G = at.length;
    if (!u.args.length) return new Column('i32', Int32Array.from(at, (g) => state.N[g]), { nulls: 0 });
    const s = state.slots.find((x) => x.key === show(u.args[0])), out = new Float64Array(G);
    if (u.fn === 'count') return new Column('i32', Int32Array.from(at, (g) => s.C[g]), { nulls: 0 });
    if (u.fn === 'first' || u.fn === 'last') return columns.get(s.column).take(Int32Array.from(at, (g) => (u.fn === 'first' ? s.A : s.Z)[g]));
    for (let j = 0; j < G; j++) {
        const g = at[j], n = s.C[g];
        out[j] = u.fn === 'variance' || u.fn === 'sd' ? (n > 1 ? (u.fn === 'sd' ? Math.sqrt(s.Q[g] / (n - 1)) : s.Q[g] / (n - 1)) : NaN)
            : !n ? NaN : u.fn === 'sum' ? s.S[g] : u.fn === 'mean' ? (s.M ? s.M[g] : s.S[g] / n) : u.fn === 'min' ? s.L[g] : s.U[g];
    }
    return new Column(s.type === 'date' ? 'date' : 'f64', out, { day: s.day && u.fn !== 'mean' });
}

/** The table a tally comes to: its keys and units, groups in the order they were first met. */
export function finishTally(state, keys, units, columns) {
    const { dims, N, F } = state, found = [];
    for (let g = 0; g < N.length; g++) if (N[g]) found.push(g);
    if (!keys.length && !found.length) found.push(0);
    const order = sortPlaces(Float64Array.from(found, (g) => F[g])), at = order ? Int32Array.from(order, (i) => found[i]) : Int32Array.from(found), out = new Map();
    for (const d of dims) {
        const code = (g) => Math.floor(g / d.stride) % d.size;
        if (d.type === 'string') out.set(d.name, new Column('string', Int32Array.from(at, (g) => code(g) - 1), { dict: d.dict }));
        else if (d.type === 'bool') out.set(d.name, new Column('bool', Uint8Array.from(at, (g) => (code(g) === 2 ? BOOL_NULL : code(g)))));
        else out.set(d.name, new Column('i32', Int32Array.from(at, (g) => (code(g) ? code(g) - 1 + d.lo : I32_NULL))));
    }
    for (const u of units) out.set(u.id, finishUnit(u, state, at, columns));
    return { columns: out, n: at.length };
}

// --- a group's values together ------------------------------------------------------------------------

const moments = (v, k) => { let m = 0; for (const x of v) m += x; m /= v.length; let a = 0, b = 0; for (const x of v) { const d = x - m; a += d * d; b += d ** k; } a /= v.length; return a > 0 ? b / v.length / a ** (k / 2) : NaN; };
const ofValues = {
    median: (v) => quantileSorted(v.sort(), 0.5),
    quantile: (v, q) => quantileSorted(v.sort(), q),
    iqr: (v) => { v.sort(); return quantileSorted(v, 0.75) - quantileSorted(v, 0.25); },
    /** The median distance from the median, scaled to a normal's standard deviation. */
    mad: (v) => { const m = quantileSorted(v.sort(), 0.5); for (let i = 0; i < v.length; i++) v[i] = Math.abs(v[i] - m); return 1.482602218505602 * quantileSorted(v.sort(), 0.5); },
    skewness: (v) => moments(v, 3),
    kurtosis: (v) => moments(v, 4) - 3,
};

/** One aggregate that needs a group's values together, over groups as gather() lays them out. */
export function wholeAggregate(u, args, start, rows) {
    const G = start.length - 1, c = args[0], constant = (i, none) => (u.args[i] ? (u.args[i].op === 'lit' ? u.args[i].value : (() => { throw new Error(`frame: ${show(u)}: its ${i + 1}. argument is written out, not a column`); })()) : none);
    if (ofValues[u.fn]) {
        if (c.type === 'string') throw new Error(`frame: ${u.fn}() of text: ${show(u)}`);
        const v = c.toFloat64(), q = u.fn === 'quantile' ? constant(1, 0.5) : 0, out = new Float64Array(G), held = new Float64Array(longest(start));
        if (!(q >= 0 && q <= 1)) throw new Error(`frame: quantile() wants a share from 0 to 1, not ${q}`);
        for (let g = 0; g < G; g++) {
            let m = 0;
            for (let i = start[g]; i < start[g + 1]; i++) { const x = v[rows[i]]; if (x === x) held[m++] = x; }
            out[g] = m ? ofValues[u.fn](held.subarray(0, m), q) : NaN;
        }
        return new Column(c.type === 'date' && (u.fn === 'median' || u.fn === 'quantile') ? 'date' : 'f64', out);
    }
    if (u.fn === 'corr') {
        const x = args[0].toFloat64(), y = args[1] ? args[1].toFloat64() : (() => { throw new Error('frame: corr(x, y) needs two columns'); })(), out = new Float64Array(G);
        for (let g = 0; g < G; g++) {
            let n = 0, mx = 0, my = 0, sxx = 0, syy = 0, sxy = 0;
            for (let i = start[g]; i < start[g + 1]; i++) { const a = x[rows[i]], b = y[rows[i]]; if (a !== a || b !== b) continue; n++; const dx = a - mx, dy = b - my; mx += dx / n; my += dy / n; sxx += dx * (a - mx); syy += dy * (b - my); sxy += dx * (b - my); }
            out[g] = n > 1 && sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : NaN;
        }
        return new Column('f64', out);
    }
    if (u.fn === 'nunique' || u.fn === 'mode') {
        const { codes, size, first } = groupRows([c], c.length), seen = new Int32Array(size).fill(-1), times = new Int32Array(size), out = new Int32Array(G);
        for (let g = 0; g < G; g++) {
            let kinds = 0, best = -1, most = 0;
            for (let i = start[g]; i < start[g + 1]; i++) {
                const k = codes[rows[i]];
                if (c.isNull(first[k])) continue;
                if (seen[k] !== g) { seen[k] = g; times[k] = 0; kinds++; }
                if (++times[k] > most) { most = times[k]; best = first[k]; }
            }
            out[g] = u.fn === 'mode' ? best : kinds;
        }
        return u.fn === 'mode' ? c.take(out) : new Column('i32', out, { nulls: 0 });
    }
    if (u.fn === 'texts') {
        const sep = constant(1, ', '), b = new DictBuilder(), out = new Int32Array(G);
        for (let g = 0; g < G; g++) { const s = new Set(); for (let i = start[g]; i < start[g + 1]; i++) { const v = c.get(rows[i]); if (v !== null) s.add(v instanceof Date ? v.toISOString() : String(v)); } out[g] = s.size ? b.code([...s].join(sep)) : -1; }
        return new Column('string', out, { dict: b.dict });
    }
    // The extremes of texts, as they sort.
    if (c.type !== 'string' || (u.fn !== 'min' && u.fn !== 'max')) throw new Error(`frame: ${show(u)}: ${u.fn}() cannot be taken of ${c.type === 'string' ? 'text' : 'this'}`);
    const r = dictRanks(c.dict), out = new Int32Array(G), sign = u.fn === 'min' ? 1 : -1;
    for (let g = 0; g < G; g++) { let best = -1; for (let i = start[g]; i < start[g + 1]; i++) { const k = c.data[rows[i]]; if (k >= 0 && (best < 0 || sign * (r[k] - r[best]) < 0)) best = k; } out[g] = best; }
    return new Column('string', out, { dict: c.dict });
}
const longest = (start) => { let most = 0; for (let g = 1; g < start.length; g++) most = Math.max(most, start[g] - start[g - 1]); return most; };

/**
 * Groups rows after `steps`: `{ columns, n, how }`. `keys` and `aggs` are
 * [name, expression]; `table(columns, n)` makes a Table for aggregates that are functions.
 */
export function aggregate(columns, n, steps, keys, aggs, table) {
    const { units, outs, calls } = planAggregates(aggs, keys.map((k) => k[0]));
    const state = calls.length ? null : tally(columns, n, steps, keys, units);
    if (state) return { ...finishOuts(finishTally(state, keys, units, columns), keys, outs), how: 'in one loop with the steps before it' };

    // The rows as the steps leave them, with the keys and arguments as columns of their own.
    const need = usedBy(keys, units), made = calls.length || !steps.length ? null : need, rows = steps.length ? runSteps(columns, n, steps, made) : { columns, n };
    const have = new Map(rows.columns), m = rows.n, value = (e) => evaluate(e, rows.columns, m);
    const keyColumns = keys.map(([, e]) => value(e)), plain = units.map((u, j) => ({ ...u, columns: u.args.map((a, i) => { if (a.op === 'lit') return null; have.set(`#${j}.${i}`, value(a)); return have.get(`#${j}.${i}`); }) }));
    const g = keys.length ? groupRows(keyColumns, m) : { codes: new Int32Array(m), size: 1, first: new Int32Array(1) };
    const out = new Map(keys.map(([name], i) => [name, keyColumns[i].take(g.first, false)]));
    const text = (u) => u.columns[0] && u.columns[0].type === 'string' && u.fn !== 'count' && u.fn !== 'first' && u.fn !== 'last';
    const running = plain.filter((u) => inLoop(u) && !text(u)), whole = plain.filter((u) => !running.includes(u));
    if (running.length) {
        const as = running.map((u) => ({ fn: u.fn, id: u.id, args: u.args.map((a, i) => (a.op === 'lit' ? a : col(`#${plain.indexOf(u)}.${i}`).node)) }));
        const s = tally(have, m, [], [], as, 0, m, g), at = Int32Array.from({ length: g.size }, (_, i) => i);
        for (const u of as) out.set(u.id, finishUnit(u, s, at, have));
    }
    if (whole.length || calls.length) {
        const { start, rows: order } = gather(g.codes, g.size);
        for (const u of whole) out.set(u.id, wholeAggregate(u, u.columns, start, order));
        for (const [name, f] of calls) {
            const values = [];
            for (let i = 0; i < g.size; i++) { const idx = order.subarray(start[i], start[i + 1]); values.push(f(table(new Map([...rows.columns].map(([k, c]) => [k, c.take(idx, false)])), idx.length))); }
            out.set('#' + name, Column.from(values));
        }
    }
    return { ...finishOuts({ columns: out, n: g.size }, keys, outs), how: 'after numbering the groups' };
}

function finishOuts(r, keys, outs) {
    const out = new Map(keys.map(([k]) => [k, r.columns.get(k)]));
    for (const [name, e] of outs) out.set(name, evaluate(e, r.columns, r.n));
    return { columns: out, n: r.n };
}

/** For window(): each row's group's aggregate. */
export function broadcast(u, args, codes, size, start, rows) {
    const n = codes.length, columns = new Map(args.map((c, i) => ['a' + i, c]).filter(([, c]) => c));
    const text = args[0] && args[0].type === 'string' && !['count', 'first', 'last'].includes(u.fn);
    let c;
    if (inLoop(u) && !text) {
        const unit = { ...u, args: u.args.map((a, i) => (a.op === 'lit' ? a : col('a' + i).node)) }, s = tally(columns, n, [], [], [unit], 0, n, { codes, size });
        c = finishUnit(unit, s, Int32Array.from({ length: size }, (_, i) => i), columns);
    } else c = wholeAggregate(u, args, start, rows);
    return c.take(codes, false);
}
