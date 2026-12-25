// lib/mechanism/solve.js — finds the places of the parts that all mates hold at, to
// rounding, and how fast everything moves. Mates that say the same twice are welcome:
// what is solved is the least change that makes them all right.

import { add, qmul, qunit, rankOf, solveSpd, spin } from './pose.js';
import { Rows, rowsOf, valueOf } from './mates.js';

/** A state with every coordinate's value worked out, counted on from `near`. */
export function stateOf(machine, poses, near = {}) {
    const state = { poses, values: {} };
    for (const c of machine.coords.values()) state.values[c.name] = valueOf(state, c, near[c.name] || 0);
    return state;
}

/** The equations of all mates at a state. */
export function equations(machine, state, mates = machine.active()) {
    const R = new Rows(state, machine.index, machine.columns);
    for (const m of mates) { R.mate = m; rowsOf(m, R); }
    return R;
}

// The turns count as so many millimetres, so that a radian and a millimetre weigh alike.
export const scaleOf = (machine, c) => (c % 6 < 3 ? 1 : 1 / machine.reach);

/** Sums of products of the columns, each scaled; rows about directions as much as those about places. */
export function normal(machine, R) {
    const n = machine.columns, A = new Float64Array(n * n), b = new Float64Array(n), s = Float64Array.from({ length: n }, (_, c) => scaleOf(machine, c));
    R.J.forEach((j, i) => {
        const w = R.angular[i] ? machine.reach : 1;
        for (let a = 0; a < n; a++) {
            const x = j[a] * s[a] * w;
            if (x === 0) continue;
            b[a] += x * R.r[i] * w;
            for (let c = 0; c < n; c++) A[a * n + c] += x * j[c] * s[c] * w;
        }
    });
    return { A, b, s, n };
}
const off = (machine, R) => R.r.reduce((m, r, i) => Math.max(m, Math.abs(r) * (R.angular[i] ? machine.reach : 1)), 0);

/** Every part moved by the six numbers that are its own. */
export function moved(machine, poses, x) {
    const out = { ...poses };
    for (const [name, c] of Object.entries(machine.index)) {
        if (c < 0) continue;
        const m = poses[name], w = [x[c + 3], x[c + 4], x[c + 5]];
        out[name] = { p: add(m.p, [x[c], x[c + 1], x[c + 2]]), q: qunit(qmul(spin(w), m.q)) };
    }
    return out;
}

/**
 * The nearest state at which all holds: { ok, state, error (mm), steps }. Begins from
 * `state`, with its values as what the turns are counted on from.
 */
export function settle(machine, state, { tolerance = 1e-9 * machine.reach, most = 60 } = {}) {
    let R = equations(machine, state), error = off(machine, R), damp = 1e-6, steps = 0;
    const sum = (Q) => Q.r.reduce((s, r, i) => s + (r * (Q.angular[i] ? machine.reach : 1)) ** 2, 0);
    if (!machine.columns) return { ok: error < Math.max(tolerance, 1e-7), state, error, steps };
    for (; steps < most && error > tolerance; steps++) {
        const { A, b, s, n } = normal(machine, R), size = Math.max(1e-12, ...Array.from({ length: n }, (_, i) => A[i * n + i]));
        let better = false;
        for (let tries = 0; tries < 14 && !better; tries++) {
            const D = Float64Array.from(A);
            for (let i = 0; i < n; i++) D[i * n + i] += size * Math.max(damp, 1e-13);
            const x = solveSpd(D, b, n);
            if (x) {
                // No part turns by more than a third of a turn at once.
                let widest = 0;
                for (let i = 0; i < n; i++) { x[i] *= -s[i]; if (i % 6 > 2) widest = Math.max(widest, Math.abs(x[i])); }
                const k = widest > 1 ? 1 / widest : 1;
                const next = stateOf(machine, moved(machine, state.poses, k === 1 ? x : x.map((v) => v * k)), state.values), Q = equations(machine, next);
                if (sum(Q) < sum(R)) { state = next; R = Q; error = off(machine, R); better = true; damp = damp > 1e-12 ? damp * 1e-3 : 0; break; }
            }
            damp = Math.max(damp, 1e-12) * 10;
        }
        if (!better) break;
    }
    // Rounding stops the steps a little above nothing on large machines.
    return { ok: error < Math.max(tolerance, 1e-7 * machine.reach), state, error, steps };
}

/** How much is left free, which parts can still move, and how many equations say something twice. */
export function freedom(machine, state) {
    const R = equations(machine, state), n = machine.columns;
    const rows = R.J.map((j, i) => Float64Array.from(j, (v, c) => v * scaleOf(machine, c) * (R.angular[i] ? machine.reach : 1)));
    const rank = rankOf(rows, n), free = [];
    if (rank < n) for (const [name, c] of Object.entries(machine.index)) {
        if (c < 0) continue;
        const own = Array.from({ length: 6 }, (_, k) => { const r = new Float64Array(n); r[c + k] = 1; return r; });
        if (rankOf([...rows, ...own], n) > rank) free.push(name);
    }
    return { freedom: n - rank, free, twice: R.r.length - rank };
}

/** How fast each part moves and turns while the drives go at their rates: six numbers a part, in columns. */
export function speeds(machine, state, rates) {
    const n = machine.columns, R = equations(machine, state);
    if (!n) return new Float64Array(0);
    R.r = R.of.map((m) => (m.kind === 'drive' ? -(rates.get(m) || 0) : 0));
    const { A, b, s } = normal(machine, R);
    let size = 0;
    for (let i = 0; i < n; i++) size = Math.max(size, A[i * n + i]);
    for (let i = 0; i < n; i++) A[i * n + i] += size * 1e-12;
    let x = solveSpd(A, b, n);
    if (!x) throw new Error('mechanism: the speeds have no answer here');
    x = x.map((v, i) => -v * s[i]);
    return x;
}

/** The columns of one part as { v, w }: how it moves (its origin) and turns. */
export function speedOf(machine, x, name) {
    const c = machine.index[name];
    return c < 0 ? { v: [0, 0, 0], w: [0, 0, 0] } : { v: [x[c], x[c + 1], x[c + 2]], w: [x[c + 3], x[c + 4], x[c + 5]] };
}

/** How fast a coordinate changes. */
export function rateOf(machine, state, x, c) {
    const R = new Rows(state, machine.index, machine.columns), j = R.row(0);
    R.rate(j, c, 1);
    return j.reduce((s, v, i) => s + v * x[i], 0);
}
