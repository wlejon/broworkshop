// lib/frame/parallel.js — a plan carried out by workers, the page left free.
//
// Columns are put on shared memory once and read there by all. The loops of
// filters, derived columns and running groups are spread: each worker does a
// stretch of the rows, filters answer with the rows they keep, groupings with
// running states that merge. A step that looks at all rows at once (a sort, a
// join, a window, a pivot, a grouping with medians) goes to one worker as it is.
// What is too small to be worth sending is done here, and so are functions.

import { Column, concatColumns, openWords, packWords } from './column.js';
import { Compiler, compiles, evaluate } from './compile.js';
import { columnsOf } from './expr.js';
import { carry, doTask } from './execute.js';
import { finishTally, mergeStates, planAggregates, tally, usedBy } from './group.js';
import { workerClient } from '../kit/worker-rpc.js';

const SMALL = 200000, WORDS = 100000;
/** Steps that cost nothing, or call a function of the page's. */
const HERE = new Set(['slice', 'attach', 'apply', 'rows']);
let pool = [], turn = 0;

function workers(n) {
    while (pool.length < n) pool.push(workerClient(new URL('./worker.js', import.meta.url), { type: 'module' }));
    return pool.slice(0, n);
}
/** Ends the workers; the next query makes new ones. */
export function closeWorkers() { for (const w of pool) w.terminate(); pool = []; }
/** A worker's answer, its errors worded as they would be here. */
const ask = (w, message) => w.request(message).catch((e) => { e.message = e.message.replace(/^\[\w+\] /, ''); throw e; });

const pack = (c) => { const s = c.share(); return { type: s.type, data: s.data, dict: s.dict, day: s.day, nulls: s.nullCount }; };
const unpack = (c) => new Column(c.type, c.data, { dict: c.dict, day: c.day, nulls: c.nulls });

/** The columns some expressions read, packed to send; null where a text column has too many different texts for each worker to be given them. */
function send(columns, exprs) {
    const names = new Set();
    for (const e of exprs) columnsOf(e, names);
    const out = [];
    for (const [k, c] of columns) if (names.has(k)) { if (c.dict && c.dict.length > WORDS) return null; out.push([k, pack(c)]); }
    return out;
}
const stretches = (n, parts) => Array.from({ length: parts }, (_, i) => [Math.floor((n * i) / parts), Math.floor((n * (i + 1)) / parts)]);
const exprsOf = (steps) => steps.flatMap((s) => (s.kind === 'filter' ? [s.expr] : s.kind === 'derive' ? s.exprs.map((x) => x[1]) : s.pairs.map((p) => ({ op: 'col', name: p[1] }))));

// --- one step, one worker -----------------------------------------------------------------------------

/** The columns whose texts a task reads, a Set for each table it is given; none there means all of that table's. */
function textsOf({ kind, op, steps, keys, aggs }) {
    const read = (exprs) => { const s = new Set(); for (const e of exprs) columnsOf(e, s); return s; };
    if (kind === 'steps') return [read(exprsOf(steps))];
    if (kind === 'group') return [read([...exprsOf(steps), ...keys.map((k) => k[1]), ...aggs.map((a) => a[1])])];
    if (op.kind === 'sort') return [read(op.keys.map((k) => k.e))];
    if (op.kind === 'window') return [read([...op.specs.map((s) => s[1]), ...op.by, ...op.order.map((o) => o.e)])];
    if (op.kind === 'distinct' || op.kind === 'sample') return [new Set()];
    if (op.kind === 'join') return [0, 1].map((side) => new Set([...op.on, ...op.by].map((p) => p[side])));
    return [];
}

/** A task done by one worker. Texts go along only where they are read: elsewhere their places are enough. */
async function whole(task) {
    const texts = textsOf(task), sides = [task, ...(task.others || [])], dicts = [], places = new Map();
    const sent = sides.map((side, i) => ({ n: side.n, columns: [...side.columns].map(([k, c]) => {
        let dict = null;
        if (c.dict) {
            dict = places.get(c.dict);
            if (dict === undefined) { dict = dicts.push({ length: c.dict.length, words: null }) - 1; places.set(c.dict, dict); }
            if (!texts[i] || texts[i].has(k)) dicts[dict].words ||= packWords(c.dict);
        }
        return [k, { type: c.type, data: c.share().data, dict, day: c.day, nulls: c._nulls }];
    }) }));
    workers(1);
    const w = pool[turn++ % pool.length], { kind, op, steps, keys, aggs, need } = task, own = [...places.keys()];
    await w.ready;
    const r = await ask(w, { type: 'whole', task: { kind, op, steps, keys, aggs, need: need && [...need] }, sides: sent, dicts });
    const columns = new Map(r.columns.map(([k, c]) => [k, c.same ? sides[c.same[0]].columns.get(c.same[1]) : new Column(c.type, c.data, { dict: c.words ? openWords(c.words) : c.dict === null ? null : own[c.dict], day: c.day, nulls: c.nulls })]));
    return { columns, n: r.n, stats: r.stats };
}

// --- one loop, many workers ---------------------------------------------------------------------------

async function steps(task, count) {
    if (task.steps.every((s) => s.kind === 'select')) return doTask(task);
    // Every name a step mentions goes along, even one only carried through. Compiling
    // works out what is asked of each text of a dictionary, so a long one is not compiled here.
    const columns = send(task.columns, exprsOf(task.steps));
    if (!columns) return whole(task);
    const c = new Compiler(task.columns, task.n), filters = task.steps.some((s) => s.kind === 'filter');
    for (const s of task.steps) c.step(s);
    const wanted = [...c.scope].filter(([k]) => !task.need || task.need.has(k)), made = wanted.filter(([, s]) => !s.column).map(([k]) => k);
    const parts = await Promise.all(stretches(task.n, count).map(([lo, hi], i) => ask(pool[i], { type: 'steps', columns, n: task.n, steps: task.steps, need: made, lo, hi })));
    const n = parts.reduce((s, p) => s + p.n, 0), out = new Map();
    let idx = null;
    if (filters) { idx = new Int32Array(n); let at = 0; for (const p of parts) { idx.set(p.idx, at); at += p.n; } }
    for (const [k, s] of wanted) out.set(k, s.column ? (idx ? s.column.take(idx, false) : s.column) : concatColumns(parts.map((p) => unpack(p.columns.find((x) => x[0] === k)[1]))));
    return { columns: out, n };
}

/** A grouping from the workers' running states; null when these keys or aggregates cannot be kept as such. */
async function states(task, count) {
    const { units, outs } = planAggregates(task.aggs, task.keys.map((k) => k[0]));
    const columns = send(task.columns, [...exprsOf(task.steps), ...task.keys.map((k) => k[1]), ...units.flatMap((u) => u.args)]);
    if (!columns) return null;
    // No rows at all, for the shape of the states.
    const state = tally(task.columns, task.n, task.steps, task.keys, units, 0, 0);
    if (!state || state.N.length > task.n / 4) return null;
    const parts = await Promise.all(stretches(task.n, count).map(([lo, hi], i) => ask(pool[i], { type: 'group', columns, n: task.n, steps: task.steps, keys: task.keys, units, lo, hi })));
    for (const p of parts) { for (const s of p.state.slots) if (s.shared) s.C = p.state.N; mergeStates(state, p.state); }
    const r = finishTally(state, task.keys, units, task.columns), out = new Map(task.keys.map(([k]) => [k, r.columns.get(k)]));
    for (const [name, e] of outs) out.set(name, evaluate(e, r.columns, r.n));
    return { columns: out, n: r.n };
}

async function group(task, count) {
    const functions = task.aggs.some(([, e]) => typeof e === 'function'), r = functions ? null : await states(task, count);
    if (r) return r;
    // The filters and derived columns before it may still be spread.
    let rest = task;
    if (task.steps.length) {
        const need = functions ? null : usedBy(task.keys, planAggregates(task.aggs, task.keys.map((k) => k[0])).units), s = await steps({ ...task, kind: 'steps', need }, count);
        rest = { ...task, columns: s.columns, n: s.n, steps: [] };
    }
    return functions || rest.n < SMALL ? doTask(rest) : whole(rest);
}

/** Runs a plan with its loops on `count` workers. */
export async function runParallel(ops, t, notes, table, count) {
    count = Math.max(1, Math.min(count, 64));
    // Workers that may only interpret are slower together than one compiled loop here.
    const worth = async () => {
        await Promise.all(workers(count).map((w) => w.ready));
        const { yes } = await ask(pool[0], { type: 'compiles' });
        if (!yes && compiles()) { notes.workers = 'not used for loops: they may not compile them (new Function is refused there), and this thread may'; return false; }
        return true;
    };
    let use = null;
    const g = carry(ops, t, notes, table), answer = async (task) => {
        if (task.kind === 'table') { const x = task.from.collect ? await task.from.collect({ workers: count, need: task.need }) : task.from.table(); return { columns: x.columns, n: x.rowCount }; }
        if (task.kind === 'op') return task.others.reduce((s, o) => s + o.n, task.n) < SMALL || HERE.has(task.op.kind) ? doTask(task) : whole(task);
        if (task.n < SMALL || !(use ??= await worth())) return doTask(task);
        return task.kind === 'steps' ? steps(task, count) : group(task, count);
    };
    let r = g.next();
    while (!r.done) r = g.next(await answer(r.value));
    return r.value;
}
