// lib/model/acausal/reduce.js — equations put in the order they are solved in.
// Pantelides' algorithm finds which must be differentiated (a high index:
// masses joined rigidly, capacitors in a loop), a matching gives each equation
// its unknown, and the strongly connected groups (Tarjan) are the smallest
// sets that have to be solved together. What is left of a differentiated
// equation is a constraint the states are kept on.

import { byTime, code, derivative, each, key, num, RUNTIME, simplify, substitute, variable } from "../expr.js";
import { fail, ModelError } from "../errors.js";
import { LU, Sparse } from "../num/sparse.js";
import { newton } from "../num/newton.js";

/** From alias.js's withoutAliases(flat): states, constraints, blocks in order, and the compiled functions. */
export function reduce(flat, paramSlot) {
    const { names, isFixed, vars } = flat;
    const read = (r) => { const m = new Map(); each(r, (n) => { if (n.k === 'var' && n.n !== 'time' && !isFixed(n)) m.set(n.n, Math.max(n.d, m.get(n.n) ?? 0)); }); return m; };
    const eqs = flat.eqs.map((e) => ({ r: e.r, text: e.text, who: e.who, uses: read(e.r), level: 0, below: null, above: null }));
    soundness(flat, eqs);

    // --- how often each is differentiated ---
    const top = new Map(names.map((n) => [n, 0])), owner = new Map();
    for (const e of eqs) for (const [n, d] of e.uses) top.set(n, Math.max(top.get(n), d));
    for (const base of eqs) {
        let e = base;
        for (; ;) {
            const seenE = new Set(), seenV = new Set();
            const place = (q) => {
                seenE.add(q);
                for (const [n, d] of q.uses) if (d === top.get(n) && !owner.has(n)) { owner.set(n, q); return true; }
                for (const [n, d] of q.uses) if (d === top.get(n) && !seenV.has(n)) { seenV.add(n); if (place(owner.get(n))) { owner.set(n, q); return true; } }
                return false;
            };
            if (place(e)) break;
            for (const n of seenV) {
                top.set(n, top.get(n) + 1);
                if (top.get(n) > 8) fail('structure', `differentiating does not end: "${e.text}" of ${e.who} and ${n} contradict or repeat the rest`, { component: e.who, equation: e.text });
            }
            for (const q of seenE) { const r = byTime(q.r, isFixed); q.above = { r, text: q.text, who: q.who, uses: read(r), level: q.level + 1, below: q, above: null }; }
            for (const n of seenV) owner.set(n, owner.get(n).above);
            e = e.above;
        }
    }
    const last = eqs.map((e) => { while (e.above) e = e.above; return e; }), constraints = [];
    for (const e of eqs) for (let q = e; q.above; q = q.above) constraints.push(q);

    // --- places in the arrays ---
    const states = [], stateAt = new Map(), topAt = new Map();
    for (const n of names) { for (let d = 0; d < top.get(n); d++) { const k = key(variable(n, d)); stateAt.set(k, states.length); states.push({ name: n, d, key: k, who: vars.get(n).who }); } topAt.set(n, topAt.size); }
    const place = (n) => {
        if (n.n === 'time') return 't';
        if (n.n[0] === '$') return `m[${n.n.slice(2)}]`;
        if (paramSlot.has(n.n)) return `P[${paramSlot.get(n.n)}]`;
        if (n.d > top.get(n.n)) fail('structure', `${key(n)} is used, but the equations do not differentiate ${n.n} so often`, { unknown: n.n });
        return n.d < top.get(n.n) ?`x[${stateAt.get(key(n))}]` : `z[${topAt.get(n.n)}]`;
    };
    const js = (e) => code(e, place), make = (args, body) => new Function('R', `"use strict"; return function (${args}) {\n${body}\n};`)(RUNTIME);

    // --- the smallest groups, each after those it needs ---
    const unknown = new Map([...owner].map(([n, e]) => [e, n])), groups = order(last, (e) => { const out = []; for (const [n, d] of e.uses) if (d === top.get(n) && n !== unknown.get(e)) out.push(owner.get(n)); return out; });
    const lines = [], blocks = [], needs = topAt.size ? Array.from({ length: topAt.size }, () => null) : [], origin = [];
    const topKey = (n) => key(variable(n, top.get(n)));
    for (const g of groups) {
        const mine = g.map((e) => unknown.get(e)), keys = mine.map(topKey), deps = new Set();
        for (const e of g) for (const [n, d] of read(e.r)) { for (let k = 0; k < Math.min(d + 1, top.get(n)); k++) if (mentions(e.r, key(variable(n, k)))) deps.add(stateAt.get(key(variable(n, k)))); if (d === top.get(n) && !mine.includes(n)) for (const s of needs[topAt.get(n)]) deps.add(s); }
        for (const n of mine) needs[topAt.get(n)] = deps;
        g.forEach((e, i) => { origin[topAt.get(mine[i])] = { component: e.who, equation: e.text, unknown: keys[i] }; });
        if (g.length === 1) {
            const a = partial(g[0].r, keys[0]);
            if (!mentions(a, keys[0])) {
                const b = simplify(substitute(g[0].r, (n) => (key(n) === keys[0] ? num(0) : null)));
                lines.push(a.k === 'num' && a.v === 1 ? `z[${topAt.get(mine[0])}] = -(${js(b)});` : a.k === 'num' && a.v === -1 ? `z[${topAt.get(mine[0])}] = ${js(b)};` : `z[${topAt.get(mine[0])}] = -(${js(b)}) / (${js(a)});`);
                continue;
            }
        }
        const B = system(g.map((e) => e.r), keys, js, make, 't, x, P, m, z'), linear = !B.partials.some((p) => keys.some((k) => mentions(p, k)));
        lines.push(`S[${blocks.length}](t, x, P, m, z);`);
        blocks.push({ ...B, linear, at: mine.map((n) => topAt.get(n)), names: keys, equations: g.map((e) => ({ component: e.who, equation: e.text })) });
    }
    const solvers = blocks.map((b) => blockSolver(b));
    const run = new Function('R', 'S', `"use strict"; return function (t, x, P, m, z) {\n${lines.join('\n')}\n};`)(RUNTIME, solvers);
    // A state's slope is the next derivative: another state, or an unknown just solved for.
    const slopes = states.map((s) => (s.d + 1 < top.get(s.name) ? { state: stateAt.get(key(variable(s.name, s.d + 1))) } : { top: topAt.get(s.name) }));
    const entries = [];
    slopes.forEach((s, i) => { entries.push([i, i, 1]); if (s.state !== undefined) entries.push([i, s.state, 1]); else for (const j of needs[s.top]) entries.push([i, j, 1]); });
    const list = (exprs, args = 't, x, P, m, z, out') => make(args, exprs.map((e, i) => `out[${i}] = ${js(e)};`).join('\n'));
    return {
        states, tops: names.map((n) => topKey(n)), top, topAt, stateAt, slopes, run, origin, blocks, list,
        pattern: Sparse.from(states.length, states.length, entries),
        constraints: constraints.length ? { ...system(constraints.map((c) => c.r), states.map((s) => s.key), js, make, 't, x, P, m, z'), equations: constraints.map((c) => ({ component: c.who, equation: c.level ? `${c.text} (differentiated${c.level > 1 ? ` ${c.level} times` : ''})` : c.text })) } : null,
        index: constraints.length ? 1 + Math.max(...last.map((e) => e.level)) : names.length > states.length ? 1 : 0,
        /** Where a name's value is, for reading results. */
        place(name, d) { const n = top.get(name); return d < n ? { state: stateAt.get(key(variable(name, d))) } : d === n ? { top: topAt.get(name) } : null; },
    };
}

const mentions = (e, k) => { let yes = false; each(e, (n) => { if (n.k === 'var' && key(n) === k) yes = true; }); return yes; };
const partial = (e, k) => derivative(e, (n) => (key(n) === k ? num(1) : null));

/** Residuals and their nonzero partial derivatives as compiled functions. */
function system(exprs, keys, js, make, args) {
    const rows = [], cols = [], partials = [], at = new Map(keys.map((k, i) => [k, i]));
    exprs.forEach((r, i) => {
        const seen = new Set();
        each(r, (n) => { if (n.k === 'var' && at.has(key(n))) seen.add(key(n)); });
        for (const k of seen) { const p = partial(r, k); if (p.k === 'num' && p.v === 0) continue; rows.push(i); cols.push(at.get(k)); partials.push(p); }
    });
    return {
        n: keys.length, m: exprs.length, rows, cols, partials,
        residual: make(`${args}, out`, exprs.map((r, i) => `out[${i}] = ${js(r)};`).join('\n')),
        jacobian: make(`${args}, J`, partials.map((p, i) => `J[${i}] = ${js(p)};`).join('\n')),
    };
}

/** Counts, and a matching that ignores derivatives: a system without one can have no answer, or no single one. */
function soundness(flat, eqs) {
    const { names, vars } = flat, owner = new Map(), of = new Map();
    let seen;
    const place = (e) => {
        for (const n of e.uses.keys()) if (!owner.has(n)) { owner.set(n, e); of.set(e, n); return true; }
        for (const n of e.uses.keys()) if (!seen.has(n)) { seen.add(n); if (place(owner.get(n))) { owner.set(n, e); of.set(e, n); return true; } }
        return false;
    };
    const loose = [];
    for (const e of eqs) { seen = new Set(); if (!place(e)) loose.push({ e, with: [...seen].map((n) => owner.get(n)) }); }
    const free = names.filter((n) => !owner.has(n));
    if (!loose.length && !free.length) return;
    const said = [`${eqs.length} equations for ${names.length} unknowns`];
    if (loose.length) { const { e, with: w } = loose[0]; said.push(`too much is said of ${[...new Set([e, ...w].flatMap((q) => [...q.uses.keys()]))].slice(0, 6).join(', ')}: ${[e, ...w].slice(0, 5).map((q) => `"${q.text}" (${q.who})`).join(', ')}`); }
    if (free.length) said.push(`nothing determines ${free.slice(0, 6).map((n) => `${n} (${vars.get(n).who})`).join(', ')}: a signal input left unjoined, or an equation missing`);
    if (flat.repeated) said.push(flat.repeated);
    fail('structure', said.join('; '), { component: loose.length ? loose[0].e.who : vars.get(free[0]).who, equation: loose.length ? loose[0].e.text : null, unknowns: free });
}

/** Tarjan's strongly connected components, without recursion; each comes after those it leads to. */
function order(nodes, next) {
    const index = new Map(), low = new Map(), on = new Set(), stack = [], out = [];
    let count = 0;
    for (const root of nodes) {
        if (index.has(root)) continue;
        const work = [{ v: root, to: next(root), i: 0 }];
        index.set(root, count); low.set(root, count++); stack.push(root); on.add(root);
        while (work.length) {
            const f = work[work.length - 1];
            if (f.i < f.to.length) {
                const w = f.to[f.i++];
                if (!index.has(w)) { index.set(w, count); low.set(w, count++); stack.push(w); on.add(w); work.push({ v: w, to: next(w), i: 0 }); } else if (on.has(w)) low.set(f.v, Math.min(low.get(f.v), index.get(w)));
                continue;
            }
            work.pop();
            if (work.length) { const u = work[work.length - 1].v; low.set(u, Math.min(low.get(u), low.get(f.v))); }
            if (low.get(f.v) === index.get(f.v)) { const g = []; let w; do { w = stack.pop(); on.delete(w); g.push(w); } while (w !== f.v); out.push(g); }
        }
    }
    return out;
}

/** Solves one group of equations for its places in z, from what z held before. */
function blockSolver(b) {
    const { n, rows, cols, at } = b, f = new Float64Array(n), v = new Float64Array(rows.length), size = new Float64Array(n), trial = new Float64Array(n), old = new Float64Array(n);
    // A Sparse whose values are looked up in v, on one pattern.
    const tag = Sparse.fromTriplets(n, n, rows, cols, Float64Array.from(rows, (_, i) => i)), from = Int32Array.from(tag.x), flat = n <= 12 ? new Float64Array(n * n) : null;
    let lu = null;
    const step = (t) => {
        if (!flat) {
            const M = new Sparse(n, n, tag.p, tag.i, Float64Array.from(from, (q) => v[q]));
            try { lu = lu ? lu.refactor(M) : new LU(M, { names: b.names }); } catch (e) { lu = null; throw singular(b, e.detail.column ?? 0, t); }
            return lu.solve(f);
        }
        flat.fill(0);
        for (let q = 0; q < rows.length; q++) flat[rows[q] * n + cols[q]] += v[q];
        const x = Float64Array.from(f);
        for (let k = 0; k < n; k++) {
            let p = k, most = 0;
            for (let i = k; i < n; i++) { const s = size[i] || 1; if (Math.abs(flat[i * n + k]) / s > most) { most = Math.abs(flat[i * n + k]) / s; p = i; } }
            if (!(most > 1e-15)) throw singular(b, k, t);
            if (p !== k) { for (let j = 0; j < n; j++) { const w = flat[p * n + j]; flat[p * n + j] = flat[k * n + j]; flat[k * n + j] = w; } let w = x[p]; x[p] = x[k]; x[k] = w; w = size[p]; size[p] = size[k]; size[k] = w; }
            for (let i = k + 1; i < n; i++) { const l = flat[i * n + k] / flat[k * n + k]; if (l !== 0) { for (let j = k + 1; j < n; j++) flat[i * n + j] -= l * flat[k * n + j]; x[i] -= l * x[k]; } }
        }
        for (let k = n - 1; k >= 0; k--) { for (let j = k + 1; j < n; j++) x[k] -= flat[k * n + j] * x[j]; x[k] /= flat[k * n + k]; }
        return x;
    };
    const measure = () => { size.fill(0); for (let q = 0; q < rows.length; q++) size[rows[q]] = Math.max(size[rows[q]], Math.abs(v[q])); };
    return (t, x, P, m, z) => {
        if (b.linear) for (const j of at) z[j] = 0;
        for (const j of at) if (!Number.isFinite(z[j])) z[j] = 0;
        b.residual(t, x, P, m, z, f);
        for (let it = 0; it < 40; it++) {
            b.jacobian(t, x, P, m, z, v);
            measure();
            const weigh = Float64Array.from(size, (s) => s || 1);
            let was = 0;
            for (let i = 0; i < n; i++) was = Math.max(was, Math.abs(f[i]) / weigh[i]);
            if (!Number.isFinite(was)) break;
            const d = step(t);
            if (b.linear) { for (let i = 0; i < n; i++) z[at[i]] -= d[i]; return; }
            let big = 0, moved = 0, s = 1, now = 0;
            for (let i = 0; i < n; i++) { old[i] = z[at[i]]; big = Math.max(big, Math.abs(old[i] - d[i])); }
            for (; ;) {
                for (let i = 0; i < n; i++) z[at[i]] = trial[i] = old[i] - s * d[i];
                b.residual(t, x, P, m, z, f);
                now = 0;
                for (let i = 0; i < n; i++) now = Math.max(now, Math.abs(f[i]) / weigh[i]);
                if (now <= was * (1 - 0.1 * s) || now <= 1e-14 * big || s < 1e-3) break;
                if (s === 1 && now <= 1e-10 * big) break;
                s /= 2;
            }
            for (let i = 0; i < n; i++) moved = Math.max(moved, Math.abs(s * d[i]) / (Math.abs(trial[i]) + 1e-6 * big + 1e-12));
            if (s === 1 && moved < 1e-9) return;
        }
        // The careful solver, which also says what is wrong when nothing works.
        const y = Float64Array.from(at, (j) => (Number.isFinite(z[j]) ? z[j] : 0)), put = (w) => { for (let i = 0; i < n; i++) z[at[i]] = w[i]; };
        const r = newton((w, out) => { put(w); b.residual(t, x, P, m, z, out); }, y, { names: b.names, equations: b.equations, what: `the equations for ${b.names.slice(0, 4).join(', ')}${n > 4 ? '...' : ''} at t = ${t}`, tol: 1e-9 });
        put(r.x);
    };
}

function singular(b, column, t) {
    const e = b.equations[0];
    return new ModelError('singular', `at t = ${t}: the equations do not determine ${b.names[column]} (${b.equations.slice(0, 6).map((q) => `${q.component}: ${q.equation}`).join('; ')}${b.equations.length > 6 ? '; ...' : ''}). A circuit without a ground, or a machine without a fixed point, does this`, { component: e.component, equation: e.equation, unknown: b.names[column] });
}
