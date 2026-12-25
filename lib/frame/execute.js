// lib/frame/execute.js — a query's steps planned and carried out.
//
// Planning: filters move ahead of sorts and joins, columns nobody asks for are
// neither computed nor carried nor (from a file) read, a sort of which only the
// first rows are kept finds just those, and runs of filters, derived columns
// and selections become one loop, with a grouping after them in the same loop
// where its keys allow.
//
// The work itself is a generator that yields each step as a task: run() does
// them here, parallel.js hands them to workers.

import { Column } from './column.js';
import { evaluate, runSteps } from './compile.js';
import { AGGS, columnsOf, show } from './expr.js';
import { aggregate } from './group.js';
import { join } from './join.js';
import { sortKey, sortRows, topRows } from './keys.js';
import { distinctRows, fillGaps, sampleRows, spread, stackTables, takeRows, unpivot } from './reshape.js';
import { windowColumns } from './window.js';

const STEP = new Set(['filter', 'derive', 'select']);
const union = (need, more) => (need === null ? null : new Set([...need, ...more]));
const reads = (exprs) => { const s = new Set(); for (const e of exprs) if (e && e.op) columnsOf(e, s); return s; };

/** The names there are after a step, given those before; null where the data decides. */
export function namesAfter(op, names) {
    if (op.kind === 'group') return [...op.keys, ...op.aggs].map((x) => x[0]);
    if (op.kind === 'select') return op.pairs.map((p) => p[0]);
    if (op.kind === 'pivot') return null;
    if (!names) return null;
    const plus = (more) => [...new Set([...names, ...more])];
    if (op.kind === 'derive') return plus(op.exprs.map((x) => x[0]));
    if (op.kind === 'window') return plus(op.specs.map((x) => x[0]));
    if (op.kind === 'apply' || op.kind === 'attach') return plus([op.name]);
    if (op.kind === 'join') {
        if (op.options.how === 'semi' || op.options.how === 'anti') return names;
        const right = op.right.names, keys = new Set((op.options.how === 'asof' ? op.by : op.on).map((p) => p[1]));
        return right && [...names, ...right.filter((k) => !keys.has(k)).map((k) => (names.includes(k) ? k + op.suffix : k))];
    }
    if (op.kind === 'unpivot') { const o = op.options, over = o.columns || names.filter((k) => !(o.keep || []).includes(k)); return [...(o.keep || names.filter((k) => !over.includes(k))), o.names || 'name', o.values || 'value']; }
    if (op.kind === 'stack') return op.tables.some((t) => !t.names) ? null : [...new Set([...names, ...op.tables.flatMap((t) => t.names)])];
    return names;
}

/** What must go into a step for `need` (null: everything) to come out, and the step without what nobody needs. */
function before(op, need) {
    switch (op.kind) {
        case 'filter': return [op, union(need, columnsOf(op.expr))];
        case 'derive': {
            if (!need) return [op, null];
            const kept = [];
            let want = new Set(need);
            for (const [name, e] of [...op.exprs].reverse()) { if (!want.has(name)) continue; want.delete(name); want = union(want, columnsOf(e)); kept.unshift([name, e]); }
            return [kept.length ? { ...op, exprs: kept } : null, want];
        }
        case 'select': { const pairs = need ? op.pairs.filter((p) => need.has(p[0])) : op.pairs; return [{ ...op, pairs }, new Set(pairs.map((p) => p[1]))]; }
        case 'group': {
            const aggs = need ? op.aggs.filter((a) => need.has(a[0])) : op.aggs, all = [...op.keys, ...aggs].map((x) => x[1]);
            return [{ ...op, aggs }, all.some((e) => typeof e === 'function') ? null : reads(all)];
        }
        case 'window': {
            const specs = op.specs, want = need && new Set(need);
            if (want) for (const [k] of specs) want.delete(k);
            return [op, union(want, reads([...specs.map((s) => s[1]), ...op.by, ...op.order.map((o) => o.e)]))];
        }
        case 'sort': return [op, union(need, reads(op.keys.map((k) => k.e)))];
        case 'slice': return [op, need];
        case 'sample': return [op, union(need, [].concat(op.options.by || []))];
        case 'distinct': return [op, op.on ? union(need, op.on) : null];
        case 'attach': { const want = need && new Set(need); if (want) want.delete(op.name); return [op, want]; }
        case 'join': {
            if (!need) return [{ ...op, need: null }, null];
            // A name with the suffix is there only because the left has the bare one too.
            const want = new Set(need);
            for (const k of need) if (k.endsWith(op.suffix)) want.add(k.slice(0, -op.suffix.length));
            const pairs = [...op.on, ...op.by];
            return [{ ...op, need: union(want, pairs.map((p) => p[1])) }, union(want, pairs.map((p) => p[0]))];
        }
        case 'pivot': return [op, new Set([...op.index, op.columns, ...op.values])];
        case 'unpivot': return [op, op.options.columns && op.options.keep ? new Set([...op.options.columns, ...op.options.keep]) : null];
        default: return [op, null];
    }
}

/** Filters moved ahead of what only costs more with the rows they drop. */
function pushFilters(ops, names) {
    const out = [...ops];
    for (let moved = true; moved;) {
        moved = false;
        const known = [names];
        for (const op of out) known.push(namesAfter(op, known[known.length - 1]));
        for (let i = 1; i < out.length; i++) {
            if (out[i].kind !== 'filter') continue;
            const prev = out[i - 1], used = [...columnsOf(out[i].expr)];
            const ahead = prev.kind === 'sort' ? !show(out[i].expr).includes('row_index(')
                : prev.kind === 'join' && ['inner', 'left', 'semi', 'anti'].includes(prev.options.how) && !prev.options.validate && known[i - 1] && used.every((k) => known[i - 1].includes(k)) && !show(out[i].expr).includes('row_index(');
            if (ahead) { out[i - 1] = out[i]; out[i] = prev; moved = true; break; }
        }
    }
    return out;
}

/** The steps as they will be done: `{ ops, need }`, need the columns the source must give, null for all. */
export function plan(ops, names) {
    let list = pushFilters(ops, names), need = null;
    const out = [];
    for (let i = list.length - 1; i >= 0; i--) { const [op, want] = before(list[i], need); need = want; if (op) out.unshift({ ...op, wants: null }); }
    // What each step must still hand on, so that a filter gathers no column that ends there.
    need = null;
    for (let i = out.length - 1; i >= 0; i--) { out[i].wants = need; need = before(out[i], need)[1]; }
    list = out;
    for (let i = 0; i + 1 < list.length; i++) if (list[i].kind === 'sort' && list[i + 1].kind === 'slice' && list[i + 1].from >= 0 && list[i + 1].to >= 0) list[i].limit = Math.min(list[i].limit ?? Infinity, list[i + 1].to);
    return { ops: list, need };
}

const byText = (by) => (by && by.length ? ` by ${by.map((b) => (b.op ? show(b) : b)).join(', ')}` : '');
export function describeOp(op) {
    switch (op.kind) {
        case 'filter': return `keep rows where ${show(op.expr)}`;
        case 'derive': return op.exprs.map(([k, e]) => `${k} = ${show(e)}`).join(', ');
        case 'select': return `columns ${op.pairs.map(([a, b]) => (a === b ? a : `${b} as ${a}`)).join(', ')}`;
        case 'group': return `${op.keys.length ? `group by ${op.keys.map(([k, e]) => (e.op === 'col' && e.name === k ? k : `${k} = ${show(e)}`)).join(', ')}` : 'all rows'}: ${op.aggs.map(([k, e]) => `${k} = ${typeof e === 'function' ? 'a function of the group' : show(e)}`).join(', ')}`;
        case 'window': return `window${byText(op.by)}${op.order.length ? ` in order of ${op.order.map((o) => show(o.e) + (o.desc ? ' falling' : '')).join(', ')}` : ''}: ${op.specs.map(([k, e]) => `${k} = ${show(e)}`).join(', ')}`;
        case 'sort': return `sort by ${op.keys.map((o) => show(o.e) + (o.desc ? ' falling' : '')).join(', ')}${op.limit !== undefined ? `, only the first ${op.limit}` : ''}`;
        case 'slice': return `rows ${op.from} to ${op.to ?? 'the end'}`;
        case 'join': return `${op.options.how || 'inner'} join${byText(op.on.map((p) => (p[0] === p[1] ? p[0] : `${p[0]} = ${p[1]}`)))}${op.need ? `, reading ${[...op.need].filter((k) => !op.right.names || op.right.names.includes(k)).join(', ')}` : ''}`;
        case 'apply': return `${op.name} = a function of each row`;
        case 'rows': return 'keep rows a function answers true for';
        default: return op.kind;
    }
}

/** The plan as lines of text. */
export function explain(ops, names, source) {
    const p = plan(ops, names), lines = [`from ${source}${p.need ? `, columns ${[...p.need].join(', ') || 'none'}` : ''}`];
    for (let i = 0; i < p.ops.length;) {
        const run = [];
        while (i < p.ops.length && STEP.has(p.ops[i].kind)) run.push(p.ops[i++]);
        const next = p.ops[i], grouped = next && next.kind === 'group' && next.aggs.every(([, e]) => typeof e !== 'function');
        if (run.length + (grouped ? 1 : 0) > 1) { lines.push('in one loop:', ...run.map((o) => '    ' + describeOp(o))); if (grouped) { lines.push('    ' + describeOp(next)); i++; } }
        else if (run.length) lines.push(describeOp(run[0]));
        else { lines.push(describeOp(next)); i++; }
    }
    return lines.join('\n');
}

// --- carrying out ----------------------------------------------------------------------------------

/** A row for functions of one: its columns' values under their names. */
function rowReader(t) {
    const row = {};
    let at = 0;
    for (const [k, c] of t.columns) Object.defineProperty(row, k, { get: () => c.get(at), enumerable: true });
    return (i) => { at = i; return row; };
}

/**
 * Carries out a plan from `t`, yielding tasks: { kind: 'steps', columns, n,
 * steps, need } answered as runSteps() does, { kind: 'group', columns, n, steps,
 * keys, aggs, table } as aggregate() does, { kind: 'table', from, need } with
 * another frame's columns, and { kind: 'op', op, columns, n, others } with those
 * of any other step, `others` the tables it takes besides.
 */
export function* carry(ops, t, notes, table) {
    let steps = [];
    const flush = function* (need) {
        if (!steps.length) return;
        const r = yield { kind: 'steps', columns: t.columns, n: t.n, steps, need };
        t = { columns: r.columns, n: r.n }; steps = [];
    };
    for (let i = 0; i < ops.length; i++) {
        const op = ops[i];
        if (STEP.has(op.kind)) { steps.push(op); if (i + 1 === ops.length || (!STEP.has(ops[i + 1].kind) && ops[i + 1].kind !== 'group')) yield* flush(op.wants); continue; }
        if (op.kind === 'group') {
            const r = yield { kind: 'group', columns: t.columns, n: t.n, steps, keys: op.keys, aggs: op.aggs, table };
            t = { columns: r.columns, n: r.n }; steps = [];
            continue;
        }
        const others = [];
        if (op.kind === 'join') { const r = yield { kind: 'table', from: op.right, need: op.need }; others.push({ columns: op.need ? new Map([...r.columns].filter(([k]) => op.need.has(k))) : r.columns, n: r.n }); }
        else if (op.kind === 'stack') for (const x of op.tables) others.push(yield { kind: 'table', from: x, need: null });
        const r = yield { kind: 'op', op: { ...op, right: null, tables: null, wants: null }, columns: t.columns, n: t.n, others };
        if (op.kind === 'join') notes.joins = [...(notes.joins || []), r.stats];
        t = { columns: r.columns, n: r.n };
    }
    return t;
}

function simple(op, t, others) {
    const value = (e) => evaluate(e, t.columns, t.n);
    switch (op.kind) {
        case 'window': return { columns: new Map([...t.columns, ...windowColumns(t.columns, t.n, op.specs, op.by, op.order)]), n: t.n };
        case 'sort': {
            const keys = op.keys.map((k) => ({ v: sortKey(value(k.e)), desc: k.desc }));
            return takeRows(t, op.limit !== undefined ? topRows(keys, t.n, op.limit) : sortRows(keys, t.n));
        }
        case 'slice': {
            const at = (x) => (x < 0 ? Math.max(0, t.n + x) : Math.min(x, t.n)), a = at(op.from), b = Math.max(a, op.to === undefined ? t.n : at(op.to));
            return a === 0 && b === t.n ? t : { columns: new Map([...t.columns].map(([k, c]) => [k, c.slice(a, b)])), n: b - a };
        }
        case 'sample': return sampleRows(t, op.options);
        case 'distinct': return distinctRows(t, op.on);
        case 'attach': {
            const c = op.column;
            if (c.length !== t.n) throw new Error(`frame: "${op.name}" has ${c.length} values for ${t.n} rows`);
            return { columns: new Map(t.columns).set(op.name, c), n: t.n };
        }
        case 'apply': {
            const read = rowReader(t), out = new Array(t.n);
            for (let i = 0; i < t.n; i++) out[i] = op.f(read(i), i);
            return { columns: new Map(t.columns).set(op.name, Column.from(out)), n: t.n };
        }
        case 'rows': {
            const read = rowReader(t), idx = new Int32Array(t.n);
            let k = 0;
            for (let i = 0; i < t.n; i++) if (op.f(read(i), i)) idx[k++] = i;
            return takeRows(t, idx.slice(0, k));
        }
        case 'join': return join(t, others[0], { ...op.options, on: op.on, by: op.by, suffix: op.suffix });
        case 'pivot': {
            // One row for each index and name first; then they are only laid out.
            const names = [...op.index, op.columns], fn = op.agg;
            if (AGGS[fn] === undefined) throw new Error(`frame: pivot: no aggregate "${fn}"; there are ${Object.keys(AGGS).join(', ')}`);
            const as = (k) => ({ op: 'col', name: k }), r = aggregate(t.columns, t.n, [], names.map((k) => [k, as(k)]), op.values.map((v) => [v, { op: 'agg', fn: fn === 'avg' ? 'mean' : fn, args: [as(v)] }]));
            return spread(r, op.index, op.columns, op.values, op.fill);
        }
        case 'unpivot': return unpivot(t, op.options);
        case 'gaps': return fillGaps(t, op.time, op.every, op.by, op.fill);
        case 'stack': return stackTables([t, ...others]);
        default: throw new Error(`frame: no step "${op.kind}"`);
    }
}

/** A task done here and now. */
export function doTask(k) {
    if (k.kind === 'steps') return runSteps(k.columns, k.n, k.steps, k.need);
    if (k.kind === 'group') return aggregate(k.columns, k.n, k.steps, k.keys, k.aggs, k.table);
    if (k.kind === 'op') return simple(k.op, { columns: k.columns, n: k.n }, k.others);
    const t = k.from.table(k.need);
    return { columns: t.columns, n: t.rowCount };
}

/** Runs a plan on this thread. */
export function run(ops, t, notes, table) {
    const g = carry(ops, t, notes, table);
    let r = g.next();
    while (!r.done) r = g.next(doTask(r.value));
    return r.value;
}
