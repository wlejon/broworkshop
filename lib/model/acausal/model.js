// lib/model/acausal/model.js — a component compiled to be run: simulated,
// brought to its steady state, or linearized for the control tools.
//
//   const m = compile(Rig());
//   m.about;                              // { equations, states, index, blocks, constraints }
//   const run = m.simulate(2, { rtol: 1e-6 });
//   run.series('motor.w', 400); run.at('spring.f', 0.3); run.trust;
//   m.set('r.R', 47); m.steady(); m.linearize({ inputs: ['source.V'], outputs: ['r.v'] });

import { fail, only, show } from "../errors.js";
import { numericJacobian } from "../num/newton.js";
import { leastSquares } from "../num/nlp.js";
import { ode } from "../num/ode.js";
import { LU, Sparse } from "../num/sparse.js";
import { evaluate } from "../expr.js";
import { withoutAliases } from "./alias.js";
import { flatten, settle } from "./component.js";
import { reduce } from "./reduce.js";

/** Reads a component's equations, reduces and compiles them. */
export function compile(root) { return new Model(root); }

export class Model {
    constructor(root) {
        const flat = this.flat = withoutAliases(flatten(root));
        this.slot = new Map([...flat.params.keys()].map((n, i) => [n, i]));
        this.values = new Float64Array(flat.params.size);
        this.refresh();
        const S = this.sys = reduce(flat, this.slot), { apply } = flat;
        this.n = S.states.length; this.nz = S.topAt.size; this.nm = flat.modes.length;
        this.gaps = S.list(flat.modes.map((m) => apply(m.gap)));
        this.tests = flat.whens.length ? S.list(flat.whens.map((w) => apply(w.test))) : null;
        this.acts = flat.whens.map((w) => S.list(w.set.map((s) => apply(s.expr))));
        // Expressions in the energy books may name what is not reached (der of an algebraic unknown); then the balance is not kept.
        this.books = {};
        try { for (const b of ['energy', 'loss', 'supply']) this.books[b] = { who: flat.books[b].map((x) => x.who), f: S.list(flat.books[b].map((x) => apply(x.expr))) }; } catch (e) { if (e.kind !== 'structure') throw e; this.books = null; }
        this.about = {
            equations: flat.eqs.length, variables: flat.vars.size, states: S.states.map((s) => s.key), index: S.index,
            blocks: S.blocks.map((b) => ({ unknowns: b.names, linear: b.linear })), switches: flat.modes.map((m) => m.text),
            constraints: S.constraints ? S.constraints.equations.map((e) => `${e.component}: ${e.equation}`) : [],
        };
    }

    // --- params ---
    refresh() { const v = settle(this.flat.params); for (const [n, i] of this.slot) this.values[i] = v.get(n); }
    /** Sets a param by its full name ('r1.R'), or several from an object; those worked out from it follow. */
    set(name, value) {
        const all = typeof name === 'object' ? name : { [name]: value };
        for (const [n, v] of Object.entries(all)) { const p = this.flat.params.get(n); if (!p) fail('input', `no param "${n}"; there are ${[...this.flat.params.keys()].slice(0, 60).join(', ')}`); p.expr = { k: 'num', v }; }
        this.refresh();
        return this;
    }
    get(name) { const i = this.slot.get(name); if (i === undefined) fail('input', `no param "${name}"`); return this.values[i]; }

    // --- one moment ---
    /** All unknowns from the states: z holds the last answer, as the start of the next. */
    solve(t, x, P, m, z) {
        this.sys.run(t, x, P, m, z);
        for (let j = 0; j < this.nz; j++) if (!Number.isFinite(z[j])) { const o = this.sys.origin[j]; z.fill(0); fail('singular', `at t = ${show(t)}: ${o.component}: "${o.equation}" gives no finite ${o.unknown}`, { ...o, t }); }
        return z;
    }
    slope(t, x, P, m, z, dx) { this.solve(t, x, P, m, z); const s = this.sys.slopes; for (let i = 0; i < this.n; i++) dx[i] = s[i].state !== undefined ? x[s[i].state] : z[s[i].top]; return dx; }

    /**
     * Turns the switches until each agrees with its own condition. One that is
     * just at its edge goes by where it will be `ahead` seconds on, so a ball
     * that has bounced is above the floor, not on it.
     */
    settleModes(t, x, P, m, z, ahead = 1e-9) {
        const g = new Float64Array(this.nm), modes = this.flat.modes;
        for (let round = 0; ; round++) {
            this.solve(t, x, P, m, z);
            this.gaps(t, x, P, m, z, g);
            if (this.n && g.some((v) => Math.abs(v) <= 1e-12)) {
                const z1 = Float64Array.from(z), x1 = this.slope(t, x, P, m, z1, new Float64Array(this.n)).map((d, i) => x[i] + ahead * d), g1 = new Float64Array(this.nm);
                this.solve(t + ahead, x1, P, m, z1);
                this.gaps(t + ahead, x1, P, m, z1, g1);
                for (let k = 0; k < this.nm; k++) if (Math.abs(g[k]) <= 1e-12) g[k] = Math.abs(g1[k]) > 1e-15 && Math.abs(g1[k]) > 2 * Math.abs(g[k]) ? g1[k] : 0;
            }
            const wrong = modes.map((_, k) => k).filter((k) => g[k] !== 0 && (modes[k].less ? g[k] < 0 : g[k] > 0) !== !!m[k]);
            if (!wrong.length) return;
            if (round > 20 + 4 * this.nm) fail('structure', `at t = ${show(t)}: no setting of the switches agrees with itself; "${modes[wrong[0]].text}" keeps turning`, { equation: modes[wrong[0]].text, t });
            if (round < 20) for (const k of wrong) m[k] ^= 1; else m[wrong[round % wrong.length]] ^= 1;
        }
    }

    /** Moves x the least (over `ease`: how lightly each moves) so that the constraints hold. Gives how far they were off. */
    project(t, x, P, m, z, ease, tol = 1e-12) {
        const G = this.sys.constraints;
        if (!G) return 0;
        const g = new Float64Array(G.m), v = new Float64Array(G.rows.length);
        let first = 0;
        for (let it = 0; it < 30; it++) {
            G.residual(t, x, P, m, z, g); G.jacobian(t, x, P, m, z, v);
            const size = new Float64Array(G.m);
            for (let q = 0; q < v.length; q++) size[G.rows[q]] = Math.max(size[G.rows[q]], Math.abs(v[q]) * Math.max(1, Math.abs(x[G.cols[q]])));
            let worst = 0, at = 0;
            for (let i = 0; i < G.m; i++) { const e = Math.abs(g[i]) / (size[i] || 1); if (e > worst || e !== e) { worst = e; at = i; } }
            if (it === 0) first = worst;
            if (worst <= tol) return first;
            if (it === 29 || !Number.isFinite(worst)) { const e = G.equations[at]; fail('diverged', `at t = ${show(t)}: no state near this one satisfies ${e.component}: "${e.equation}" (off by ${show(g[at])})`, { ...e, t }); }
            const W = Sparse.fromTriplets(G.n, G.m, G.cols, G.rows, Float64Array.from(v, (a, q) => a * ease[G.cols[q]])), A = W.transpose().times(W);
            let y;
            try { y = new LU(A, { names: G.equations.map((e) => `${e.component}: ${e.equation}`) }).solve(g); } catch (e) { if (e.kind === 'singular') fail('structure', `at t = ${show(t)}: a constraint repeats the others: ${e.component}`, { component: G.equations[e.detail.column].component, equation: G.equations[e.detail.column].equation, t }); throw e; }
            const d = W.mul(y);
            for (let i = 0; i < this.n; i++) x[i] -= ease[i] * d[i];
        }
        return first;
    }

    /** States, switches and unknowns at the start. */
    begin(t, P, starts = {}) {
        const { flat, sys } = this, x = new Float64Array(this.n), ease = new Float64Array(this.n).fill(1), m = new Uint8Array(this.nm), z = new Float64Array(this.nz);
        const give = (name, d, v, fixed) => {
            const r = flat.vars.has(name) ? flat.resolve(name) : fail('input', `no variable "${name}" to start`);
            const p = r.root ? sys.place(r.root, d) : null, c = this.param(r.c, P), w = (v - (d ? 0 : this.param(r.o, P))) / c;
            if (!p || !c) return;
            if (p.state !== undefined) { x[p.state] = w; if (fixed) ease[p.state] = 1e-4; } else z[p.top] = w;
        };
        // Starts that are only suggested first, so that those held to win where two speak of one thing.
        for (const fixed of [false, true]) for (const v of flat.vars.values()) if (v.given && !!v.fixed === fixed) give(v.name, 0, v.start, fixed);
        for (const [n, v] of Object.entries(starts)) { const d = /^der\((.*)\)$/.exec(n); give(d ? d[1] : n, d ? 1 : 0, v, true); }
        const asked = Float64Array.from(x);
        this.project(t, x, P, m, z, ease);
        this.settleModes(t, x, P, m, z);
        const moved = sys.states.map((s, i) => ({ name: s.key, asked: asked[i], got: x[i], held: ease[i] < 1 })).filter((s) => s.held && Math.abs(s.asked - s.got) > 1e-6 * (1 + Math.abs(s.asked)));
        return { x, m, z, moved };
    }

    // --- runs ---
    /**
     * From 0 to `span`, or over [t0, t1]. Options: rtol (1e-6), atol (1e-8), method
     * ('auto', 'rk', 'bdf'), maxStep, maxSteps, starts { 'c.v': 5, 'der(m.s)': 1 }, stops
     * (times something jumps at that no condition tells), check (true: run again finer).
     */
    simulate(span, options = {}) {
        only('simulate', options, ['rtol', 'atol', 'method', 'maxStep', 'maxSteps', 'starts', 'stops', 'check']);
        const { starts, rtol = 1e-6, atol = 1e-8, ...rest } = options, [t0, t1] = typeof span === 'number' ? [0, span] : span, { flat, sys } = this;
        const execute = (rtolHere, atolHere) => {
            const P = Float64Array.from(this.values), { x, m, z, moved } = this.begin(t0, P, starts), ease = new Float64Array(this.n).fill(1), spare = new Float64Array(this.nz);
            const run = new Run(this, moved), segment = (t) => { run.segments.push({ t0: t, P: Float64Array.from(P), m: Uint8Array.from(m), z: Float64Array.from(z) }); };
            segment(t0);
            const tests = new Float64Array(flat.whens.length), truth = (t, y) => { if (this.tests) this.tests(t, y, P, m, z, tests); return Array.from(tests, (v) => !!v); };
            // One evaluation serves all the switches that ask about the same moment.
            const g = new Float64Array(this.nm), kept = new Float64Array(this.n);
            let keptT = NaN, acted = NaN, close = 0;
            const ahead = 1e-7 * (t1 - t0);
            const gapsAt = (t, y) => {
                let same = t === keptT;
                for (let i = 0; same && i < this.n; i++) same = kept[i] === y[i];
                if (!same) { spare.set(z); this.solve(t, y, P, m, spare); this.gaps(t, y, P, m, spare, g); keptT = t; kept.set(y); }
                return g;
            };
            let was = truth(t0, x), stop = false;
            // `from` is the gap before: the switch goes from what that meant to the other.
            const act = (k) => (t, y, from) => {
                const now1 = +((from > 0) === flat.modes[k].less);
                if (acted === t && m[k] === now1) return stop;
                m[k] = 1 - now1;
                was = truth(t, y);
                m[k] = now1;
                this.solve(t, y, P, m, z);
                const forced = truth(t, y).map((v, i) => v && !was[i]);
                this.settleModes(t, y, P, m, z, ahead);
                for (let round = 0; ; round++) {
                    const now = truth(t, y), due = now.map((v, i) => i).filter((i) => (now[i] && !was[i]) || (round === 0 && forced[i]));
                    was = now;
                    if (!due.length) break;
                    if (round > 100) fail('structure', `at t = ${show(t)}: ${flat.whens[due[0]].name} sets itself off without end`, { component: flat.whens[due[0]].who, t });
                    const held1 = new Float64Array(this.n).fill(1), news = [];
                    for (const i of due) { const out = new Float64Array(flat.whens[i].set.length); this.acts[i](t, y, P, m, z, out); flat.whens[i].set.forEach((s, q) => news.push([s.name, out[q], flat.whens[i]])); if (flat.whens[i].stop) stop = true; run.events.push({ t, name: flat.whens[i].name }); }
                    for (const [name, v, w] of news) {
                        if (this.slot.has(name)) { P[this.slot.get(name)] = v; continue; }
                        const r = flat.resolve(name), p = r.root && sys.place(r.root, 0);
                        if (!p || p.state === undefined) fail('structure', `${w.who}: when sets ${name}, which is not a state: only what is differentiated can be set`, { component: w.who, t });
                        y[p.state] = (v - this.param(r.o, P)) / this.param(r.c, P); held1[p.state] = 1e-4;
                    }
                    this.project(t, y, P, m, z, held1);
                    this.settleModes(t, y, P, m, z, ahead);
                }
                close = t - acted < 1e-10 * (t1 - t0) ? close + 1 : 0;
                if (close > 200) fail('step', `at t = ${show(t)}: "${flat.modes[k].text}" turns without end`, { equation: flat.modes[k].text, t });
                acted = t; keptT = NaN;
                segment(t);
                return stop;
            };
            const events = flat.modes.map((mode, k) => ({ name: mode.text, when: (t, y) => gapsAt(t, y)[k], act: act(k) }));
            if (!this.n) return this.still(run, t0, t1, P, m, z);
            let drift = 0;
            const s = ode((t, y, dy) => this.slope(t, y, P, m, z, dy), [t0, t1], x, {
                ...rest, check: false, rtol: rtolHere, atol: atolHere, names: sys.states.map((q) => q.key), pattern: sys.pattern, events,
                afterStep: sys.constraints ? (t, y) => { const off = this.project(t, y, P, m, z, ease, 1e-3 * rtolHere); drift = Math.max(drift, off); return off > 1e-3 * rtolHere; } : null,
            });
            run.solution = s;
            run.stats = s.stats;
            run.trust = { ...s.trust, constraintDrift: sys.constraints ? drift : null, startsMoved: moved };
            return run;
        };
        const run = execute(rtol, atol);
        if (options.check && run.solution) {
            const fine = execute(rtol / 10, atol / 10), end = Math.min(run.t[run.t.length - 1], fine.t[fine.t.length - 1]);
            let error = 0, name = null;
            sys.states.forEach((q, i) => {
                let most = 0, gap = 0;
                for (let k = 0; k <= 200; k++) { const t = t0 + ((end - t0) * k) / 200, a = run.solution.at(t)[i]; most = Math.max(most, Math.abs(a)); gap = Math.max(gap, Math.abs(a - fine.solution.at(t)[i])); }
                if (gap / (most || 1) > error) { error = gap / (most || 1); name = q.key; }
            });
            run.trust.checked = { error, variable: name };
        }
        return run;
    }

    /** Without states there is only what the time does. */
    still(run, t0, t1, P, m, z) {
        const w = this.flat.whens[0];
        if (w) fail('structure', `${w.who}: "when ${w.if}" needs something that changes by an equation der(...) = ..., and this model has nothing differentiated`, { component: w.who, equation: w.if });
        const at = (t, out) => out;
        run.solution = { t: [t0, t1], y: [new Float64Array(0), new Float64Array(0)], pieces: [{ t0, t1, at }], at: () => new Float64Array(0), stats: { steps: 0 }, trust: {} };
        run.free = (t) => { const mm = Uint8Array.from(m), zz = Float64Array.from(z); this.settleModes(t, new Float64Array(0), P, mm, zz); return { m: mm, z: zz }; };
        run.trust = { steps: 0, startsMoved: [] }; run.stats = { steps: 0 };
        return run;
    }

    /** Where nothing changes any more, found from the starts. `t` is the time the sources are read at. */
    steady({ starts, t = 0 } = {}) {
        const P = Float64Array.from(this.values), { x, m, z } = this.begin(t, P, starts), G = this.sys.constraints, n = this.n, dx = new Float64Array(n), names = this.sys.states.map((s) => s.key);
        for (let round = 0; ; round++) {
            const g = G ? new Float64Array(G.m) : null, turns = Uint8Array.from(m);
            const r = n ? leastSquares((y, out) => { this.slope(t, y, P, m, z, dx); out.set(dx); if (G) { G.residual(t, y, P, m, z, g); out.set(g, n); } }, x, { count: n + (G ? G.m : 0), names, tol: 1e-14 }) : { x, cost: 0 };
            x.set(r.x);
            this.settleModes(t, x, P, m, z);
            if (turns.every((v, k) => v === m[k])) break;
            if (round > 50) fail('diverged', 'steady: the switches do not come to rest');
        }
        this.slope(t, x, P, m, z, dx);
        let worst = 0;
        for (let i = 0; i < n; i++) if (Math.abs(dx[i]) / (1 + Math.abs(x[i])) > Math.abs(dx[worst]) / (1 + Math.abs(x[worst]))) worst = i;
        const residual = n ? Math.abs(dx[worst]) / (1 + Math.abs(x[worst])) : 0;
        if (residual > 1e-6) fail('diverged', `steady: ${names[worst]} still changes at ${show(dx[worst])} a second; there may be no steady state`, { component: this.sys.states[worst].who, unknown: names[worst] });
        return new Moment(this, t, x, P, m, z, { residual });
    }

    /**
     * dx = A x + B u, y = C x + D u about a moment (the steady state unless `at`
     * gives one): `inputs` are params, `outputs` any variables. For control.js's ss().
     */
    linearize({ inputs, outputs, at = null }) {
        const o = at || this.steady(), { t, x, P, m } = o, n = this.n, names = this.sys.states.map((s) => s.key), ins = inputs.map((k) => this.slot.get(k) ?? fail('input', `linearize: no param "${k}"`));
        if (this.sys.constraints) fail('structure', 'linearize: the states are bound by constraints; join the masses or capacitors that move as one into one part', { constraints: this.about.constraints });
        const z = Float64Array.from(o.z), size = n + outputs.length, u = Float64Array.from([...x, ...ins.map((i) => P[i])]), Q = Float64Array.from(P), f = new Float64Array(size);
        const F = (v, out) => { const y = v.subarray(0, n); ins.forEach((i, k) => { Q[i] = v[n + k]; }); this.slope(t, y, Q, m, z, out.subarray(0, n)); outputs.forEach((name, k) => { out[n + k] = this.read(name, t, y, Q, m, z); }); };
        F(u, f);
        const J = numericJacobian(F, u, f, { m: size, size: Float64Array.from(u, (v) => Math.max(1e-3, Math.abs(v))) }).toDense(), cut = (a, b, c, d) => J.slice(a, b).map((r) => r.slice(c, d));
        return { A: cut(0, n, 0, n), B: cut(0, n, n, u.length), C: cut(n, size, 0, n), D: cut(n, size, n, u.length), states: names, inputs, outputs, at: o };
    }

    /** One value by name, as r1.v, der(m.s) or a param, from solved arrays. */
    read(name, t, x, P, m, z) {
        if (name === 'time') return t;
        if (this.slot.has(name)) return P[this.slot.get(name)];
        const { c, o, at } = this.find(name);
        return (at ? this.param(c, P) * (at.state !== undefined ? x[at.state] : z[at.top]) : 0) + this.param(o, P);
    }
    /** An expression in params alone. */
    param(e, P) { return e.k === 'num' ? e.v : evaluate(e, (n) => P[this.slot.get(n.n)]); }
    find(name) {
        this.found = this.found || new Map();
        if (this.found.has(name)) return this.found.get(name);
        let n = name, d = 0;
        for (let q; (q = /^der\((.*)\)$/.exec(n)); n = q[1]) d++;
        if (!this.flat.vars.has(n)) { const like = [...this.flat.vars.keys()].filter((k) => k.split('.')[0] === n.split('.')[0]); fail('input', `no variable "${n}"${like.length ? `; there are ${like.slice(0, 30).join(', ')}` : `; the parts are ${[...new Set([...this.flat.vars.keys()].map((k) => k.split('.')[0]))].join(', ')}`}`); }
        const r = this.flat.resolve(n), out = { c: r.c, o: d ? { k: 'num', v: 0 } : r.o, at: r.root ? this.sys.place(r.root, d) : null };
        if (r.root && !out.at) fail('input', `${name}: ${n} is not differentiated in the equations`);
        this.found.set(name, out);
        return out;
    }
}

/** Everything at one time. */
class Moment {
    constructor(model, t, x, P, m, z, trust) { Object.assign(this, { model, t, x: Float64Array.from(x), P, m, z: Float64Array.from(z), trust }); }
    at(name) { return this.model.read(name, this.t, this.x, this.P, this.m, this.z); }
}

/** A run: any variable, at any time, and how far to believe it. */
export class Run {
    constructor(model, moved) { this.model = model; this.moved = moved; this.segments = []; this.events = []; this.solution = null; this.trust = null; }
    get t() { return this.solution.t; }
    get end() { return this.moment(this.t[this.t.length - 1]); }

    segment(t, before = false) { const S = this.segments; let a = 0, b = S.length - 1; while (a < b) { const c = (a + b + 1) >> 1; if (before ? S[c].t0 < t : S[c].t0 <= t) a = c; else b = c - 1; } return S[a]; }

    /** All of it at time t (just after it, where something happens at t). */
    moment(t, x = this.solution.at(t), before = false) {
        const s = this.segment(t, before);
        if (this.free) { const f = this.free(t); return new Moment(this.model, t, x, s.P, f.m, f.z, null); }
        const z = Float64Array.from(s.z);
        this.model.solve(t, x, s.P, s.m, z);
        return new Moment(this.model, t, x, s.P, s.m, z, null);
    }
    at(name, t) { return this.moment(t).at(name); }

    /** One variable, or a list of them, at the steps taken or at `count` even times: { t, v } or { t, [name]: ... }. */
    series(names, count = 0) {
        const list = [names].flat(), T = this.t, a = T[0], b = T[T.length - 1], n = count || T.length, out = { t: new Float64Array(n) }, cols = list.map(() => new Float64Array(n));
        for (let k = 0; k < n; k++) {
            const t = count ? a + ((b - a) * k) / (count - 1) : T[k], M = count ? this.moment(t) : this.moment(t, this.solution.y[k], k + 1 < n && T[k + 1] === t);
            out.t[k] = t;
            list.forEach((name, i) => { cols[i][k] = M.at(name); });
        }
        if (!Array.isArray(names)) out.v = cols[0]; else list.forEach((name, i) => { out[name] = cols[i]; });
        return out;
    }

    /**
     * The books of energy, for the components that keep them: what was supplied,
     * less what was lost, against what is stored. `relative` is the gap over the
     * largest of them; much above the tolerance, something is wrong with the run
     * or with a component's equations. Null where nothing is declared.
     */
    energy() {
        const { books } = this.model;
        if (!books || !(books.energy.who.length + books.loss.who.length + books.supply.who.length)) return null;
        const sum = (b, M) => { const v = new Float64Array(books[b].who.length); books[b].f(M.t, M.x, M.P, M.m, M.z, v); return v; }, total = (v) => v.reduce((a, c) => a + c, 0);
        const lost = new Float64Array(books.loss.who.length), given = new Float64Array(books.supply.who.length), n = this.model.n, x = new Float64Array(n);
        let stored = 0, gap = 0, most = 0, worst = 0, worstAt = null;
        const G = [[0.5 - Math.sqrt(0.15), 5 / 18], [0.5, 4 / 9], [0.5 + Math.sqrt(0.15), 5 / 18]];
        for (const p of this.solution.pieces) {
            const h = p.t1 - p.t0;
            if (!(h > 0)) continue;
            const e0 = total(sum('energy', this.moment(p.t0, p.at(p.t0, new Float64Array(n))))), e1 = total(sum('energy', this.moment(p.t1, p.at(p.t1, new Float64Array(n)), true)));
            let net = 0;
            for (const [c, w] of G) { const M = this.moment(p.t0 + c * h, p.at(p.t0 + c * h, x)), l = sum('loss', M), s = sum('supply', M); l.forEach((v, i) => { lost[i] += w * h * v; }); s.forEach((v, i) => { given[i] += w * h * v; }); net += w * h * (total(s) - total(l)); }
            stored += e1 - e0; gap += e1 - e0 - net;
            if (Math.abs(e1 - e0 - net) > worst) { worst = Math.abs(e1 - e0 - net); worstAt = p.t0; }
            most = Math.max(most, Math.abs(e1), Math.abs(total(given)), Math.abs(total(lost)));
        }
        const by = (who, v) => { const o = {}; who.forEach((w, i) => { o[w] = (o[w] || 0) + v[i]; }); return o; };
        return { supplied: total(given), lost: total(lost), stored, gap, relative: most ? Math.abs(gap) / most : 0, worstAt, lostIn: by(books.loss.who, lost), suppliedBy: by(books.supply.who, given) };
    }
}
