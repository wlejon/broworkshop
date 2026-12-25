// lib/model/circuit/analysis.js — a circuit's equations put together and solved:
// at rest, swept, for small signals, for noise and in time. The unknowns are the
// node voltages and the currents of what fixes a voltage; each node's currents
// sum to zero. circuit.js makes the Engine; its results are Point and Traces.

import { ModelError, fail, only, show } from "../errors.js";
import { Assembler, LU } from "../num/sparse.js";
import { Capacitor, Inductor } from "./devices.js";

const GROUND = /^(0|gnd)$/i, HOLD = 1e9;
const GAMMA = 2 - Math.SQRT2, C1 = 1 / (GAMMA * (2 - GAMMA)), C0 = (1 - GAMMA) ** 2 * C1, KE = (-3 * GAMMA * GAMMA + 4 * GAMMA - 2) / (12 * (2 - GAMMA)), WA = Math.SQRT2 / 4, WB = GAMMA / 2;

export class Engine {
    /** From { devices, temp, tnom, gmin }: the devices are copied, so results outlive changes to the circuit. */
    constructor({ devices, temp = 27, tnom = 27, gmin = 1e-12 }) {
        this.devices = devices.map((d) => Object.assign(Object.create(Object.getPrototypeOf(d)), d));
        this.byName = new Map(this.devices.map((d) => [d.name, d]));
        this.T = temp + 273.15; this.Tnom = tnom + 273.15; this.gmin = gmin;
        if (!(this.T > 0)) fail('input', `a temperature of ${temp} C`);
        const index = this.index = new Map(), names = this.names = [];
        let grounded = false;
        for (const d of this.devices) for (const n of d.nodes) if (GROUND.test(n)) grounded = true; else if (!index.has(n)) { index.set(n, names.length); names.push(n); }
        if (!this.devices.length) fail('input', 'the circuit is empty');
        if (!grounded) fail('input', 'the circuit has no ground: one of its nodes must be called 0');
        this.nodes = names.length;
        for (const d of this.devices) { d.b = names.length; for (const b of d.branches) names.push(d.name + b); }
        const N = this.N = names.length;
        for (const d of this.devices) d.n = d.nodes.map((n) => this.node(n));
        this.asm = new Assembler(N);
        this.diag = Array.from({ length: this.nodes }, (_, i) => this.at(i, i));
        const find = (name, type, who) => { const d = this.byName.get(name); if (!d || (type && !(d instanceof type)) || (!type && !d.branches.length)) fail('input', `${who.name} speaks of ${name}, ${d ? (type ? 'which is no inductor' : 'which has no current of its own: put a voltage source of 0 there') : 'which is not in the circuit'}`, { component: who.name }); return d; };
        for (const d of this.devices) d.setup(this, find);
        const places = this.asm.I.length + 1;
        this.g = new Float64Array(places); this.c = new Float64Array(places);
        for (const k of ['x', 'f', 'q', 'size']) this[k] = new Float64Array(N + 1);
        this.F = new Float64Array(N); this.scale = 1; this.time = null; this.dc = true; this.limited = false; this.dx = null; this.lu = null; this.hole = -1; this.stuck = 0;
    }

    node(name) { const n = String(name); if (GROUND.test(n)) return this.N; const i = this.index.get(n) ?? this.index.get(n.toLowerCase()); return i === undefined ? fail('input', `there is no node "${n}"; there are ${[...this.index.keys()].slice(0, 20).join(', ')}`) : i; }
    at(i, j) { return i === this.N || j === this.N ? 0 : this.asm.at(i, j) + 1; }
    /** By its name; a netlist's names are in small letters, and found by any. */
    device(name) { return this.byName.get(name) || this.byName.get(String(name).toLowerCase()) || fail('input', `there is no "${name}" in the circuit; there are ${[...this.byName.keys()].slice(0, 20).join(', ')}`); }
    /** An unknown in words, with what is on it. */
    say(i) { return i < this.nodes ? `node ${this.names[i]} (on it: ${this.devices.filter((d) => d.n.includes(i)).map((d) => d.name).join(', ')})` : `the current of ${this.names[i]}`; }

    load(still = false) {
        this.f.fill(0); this.q.fill(0); this.size.fill(0); this.g.fill(0); this.c.fill(0); this.limited = false;
        for (const d of this.devices) if (!(still && d.atFrequency)) d.load(this);
        this.x[this.N] = 0;
    }

    matrix(a, shunt = 0) {
        const v = this.asm.clear(), { g, c, diag } = this;
        for (let k = 0; k < v.length; k++) v[k] = g[k + 1] + a * c[k + 1];
        if (shunt) for (const h of diag) v[h - 1] += shunt;
        return this.asm.matrix();
    }

    /**
     * Newton from this.x on f(x) + a q(x) + past = 0. `shunt` is a conductance
     * from every node to `anchor` (ground without one). Null where it does not
     * settle, with this.hole the unknown nothing determines, or -1.
     */
    iterate(a, past, { most = 100, shunt = 0, anchor = null, holds = [] } = {}) {
        const { N, nodes, x, f, q, size, F } = this;
        let moved = Infinity;
        this.hole = -1;
        for (let k = 0; k < most; k++) {
            this.load();
            for (const h of holds) h(this);
            let good = k > 0 && !this.limited && moved <= 1, kcl = 0, row = 0;
            for (let i = 0; i < N; i++) {
                let r = f[i], s = size[i];
                if (a) { const w = a * q[i]; r += w + past[i]; s = Math.max(s, Math.abs(w), Math.abs(past[i])); }
                if (shunt && i < nodes) { const w = shunt * (x[i] - (anchor ? anchor[i] : 0)); r += w; s = Math.max(s, Math.abs(w)); }
                if (!Number.isFinite(r)) { this.stuck = i; return null; }
                F[i] = r;
                const e = Math.abs(r);
                if (e > 1e-6 * s + (i < nodes ? 1e-12 : 1e-9)) good = false;
                if (i < nodes && e / (s + 1e-12) > kcl) { kcl = e / (s + 1e-12); row = i; }
            }
            if (good) return { iterations: k, kcl, row };
            const J = this.matrix(a, shunt);
            try { if (this.lu) this.lu.refactor(J); else this.lu = new LU(J); } catch (e) { if (!(e instanceof ModelError) || e.kind !== 'singular') throw e; this.lu = null; this.hole = e.detail.column; this.stuck = this.hole; return null; }
            const step = this.lu.solve(F);
            let stride = Infinity;
            if (k > 12) { let span = 1; for (let i = 0; i < nodes; i++) span = Math.max(span, Math.abs(x[i])); stride = span * (k > 40 ? 0.1 : 0.5); }
            moved = 0;
            for (let i = 0; i < N; i++) {
                let d = -step[i];
                if (i < nodes && Math.abs(d) > stride) d = Math.sign(d) * stride;
                const m = Math.abs(d) / (1e-6 * Math.abs(x[i]) + 1e-9);
                if (!(m <= moved)) { moved = m; this.stuck = i; }
                x[i] += d;
            }
        }
        return null;
    }

    // --- at rest -----------------------------------------------------------------------

    /** Leaves the point of rest in this.x: straight, or by easing in a shunt, the sources, or a settling in false time. */
    rest({ holds = [], warm = false } = {}) {
        const { x } = this, done = (r, way) => ({ ...r, way });
        this.dc = true; this.dx = null; this.scale = 1;
        const fresh = () => { x.fill(0); this.scale = 1; for (const d of this.devices) d.reset(); };
        let r = null;
        if (warm && (r = this.iterate(0, null, { most: 50, holds }))) return done(r, 'from the last point');
        fresh();
        if ((r = this.iterate(0, null, { holds }))) return done(r, 'newton');
        // Eases `s` from hard to easy to hard, by steps that shrink where one fails.
        const ease = (start, stop, next, run) => {
            let s = start, keep = x.slice(), rate = 1, tries = 0;
            fresh();
            if (!run(s)) return false;
            while (tries++ < 200) {
                keep.set(x);
                if (s === stop) return true;
                const t = next(s, rate);
                if (run(t)) { s = t; rate = Math.min(4, rate * 1.6); } else { x.set(keep); rate /= 4; if (rate < 1e-4) return false; }
            }
            return false;
        };
        if (ease(1e-1, 1e-13, (s, k) => Math.max(1e-13, s * 10 ** -k), (s) => this.iterate(0, null, { most: 60, shunt: s, holds })) && (r = this.iterate(0, null, { holds }))) return done(r, 'shunt stepping');
        if (ease(0, 1, (s, k) => Math.min(1, s + 0.1 * k), (s) => { this.scale = s; return this.iterate(0, null, { most: 60, holds }); }) && (this.scale = 1) && (r = this.iterate(0, null, { holds }))) return done(r, 'source stepping');
        const anchor = new Float64Array(this.N + 1);
        if (ease(1, 1e-13, (s, k) => Math.max(1e-13, s * 3 ** -k), (s) => { anchor.set(x); return this.iterate(0, null, { most: 60, shunt: s, anchor, holds }); }) && (r = this.iterate(0, null, { holds }))) return done(r, 'false time');
        fresh();
        this.iterate(0, null, { holds });
        const at = this.say(this.stuck);
        if (this.hole >= 0) fail('singular', this.hole < this.nodes ? `nothing determines the voltage of ${at}: at rest no current can reach it (capacitors carry none, inductors and sources of current fix no voltage). A large resistor to ground would` : `nothing determines ${at}: it is in a loop of voltage sources and inductors, which at rest have no resistance`, { component: this.names[this.hole] });
        return fail('diverged', `no point of rest was found, straight, by shunt, by source stepping or in false time; the last to move was ${at}`, { component: this.names[this.stuck] });
    }

    trustOf(r) { return { kcl: r.kcl, worst: this.names[r.row], iterations: r.iterations, way: r.way, condition: this.lu ? this.lu.condition() : 1 }; }

    op() { this.time = null; const r = this.rest(); return new Point(this, this.x.slice(), null, null, this.trustOf(r)); }

    /** `source` (a V or I) through `values`; with `second: { source, values }`, a list of such sweeps. */
    sweep({ source, from, to, step, values, second }) {
        if (second) { const s = this.driver(second.source), was = s.w.dc, all = steps(second).map((v) => { s.w = { ...s.w, dc: v }; const r = this.sweep({ source, from, to, step, values }); const at = r.pose; r.second = v; r.pose = (k) => { s.w = { ...s.w, dc: v }; at(k); }; return r; }); s.w = { ...s.w, dc: was }; return all; }
        const d = this.driver(source), at = steps({ from, to, step, values }, 'dc'), xs = [];
        let worst = { kcl: 0, row: 0, iterations: 0, way: 'newton' };
        this.time = null;
        for (const v of at) {
            d.w = { ...d.w, dc: v };
            let r;
            try { r = this.rest({ warm: xs.length > 0 }); } catch (e) { if (e instanceof ModelError) e.message = `with ${source} at ${show(v)}: ${e.message}`; throw e; }
            if (r.kcl >= worst.kcl) worst = r;
            xs.push(this.x.slice());
        }
        const out = new Traces(this, 'value', Float64Array.from(at), xs, null, this.trustOf(worst));
        out.pose = (k) => { d.w = { ...d.w, dc: at[k] }; this.time = null; };
        return out;
    }
    driver(name) { const d = this.device(name); return d.w && d.w.ac ? d : fail('input', `${name} is not a source`, { component: name }); }

    // --- small signals ---------------------------------------------------------------------

    /** (g + jw c) about this.x as real equations in pairs; solver(w) gives its LU. */
    linearized() {
        const { N } = this;
        this.load(true);
        const g = this.g.slice(1), c = this.c.slice(1), { I, J } = this.asm, A = new Assembler(2 * N), four = (i, j) => [A.at(2 * i, 2 * j), A.at(2 * i, 2 * j + 1), A.at(2 * i + 1, 2 * j), A.at(2 * i + 1, 2 * j + 1)];
        const h = I.map((i, k) => four(i, J[k])), lines = this.devices.filter((d) => d.atFrequency).map((d) => ({ d, h: d.atFrequency(1).map(([r, k]) => (r === N || k === N ? null : four(r, k))) }));
        let lu = null;
        return (w) => {
            const v = A.clear(), add = (p, re, im) => { v[p[0]] += re; v[p[1]] -= im; v[p[2]] += im; v[p[3]] += re; };
            for (let k = 0; k < h.length; k++) add(h[k], g[k], w * c[k]);
            for (const l of lines) l.d.atFrequency(w).forEach((e, k) => { if (l.h[k]) add(l.h[k], e[2], e[3]); });
            const M = A.matrix();
            try { if (lu) lu.refactor(M); else lu = new LU(M); } catch (e) { if (e.kind === 'singular') { const i = e.detail.column >> 1; fail('singular', `at ${show(w / (2 * Math.PI))} Hz nothing determines ${this.say(i)}`, { component: this.names[i] }); } throw e; }
            return lu;
        };
    }

    ac(o) {
        const f = frequencies(o), { N } = this, from = this.op(), at = this.linearized(), R = new Float64Array(N + 1), I = new Float64Array(N + 1), b = new Float64Array(2 * N), xs = [];
        for (const d of this.devices) d.ac(R, I);
        if (!R.subarray(0, N).some((v) => v) && !I.subarray(0, N).some((v) => v)) fail('input', 'ac: no source has an ac size: give one { ac: 1 }');
        for (let i = 0; i < N; i++) { b[2 * i] = R[i]; b[2 * i + 1] = I[i]; }
        let worst = 0;
        for (const hz of f) {
            const lu = at(2 * Math.PI * hz), x = lu.solve(b), r = lu.A.mul(x), s = b.map(Math.abs);
            for (let j = 0; j < 2 * N; j++) for (let q = lu.A.p[j]; q < lu.A.p[j + 1]; q++) s[lu.A.i[q]] += Math.abs(lu.A.x[q] * x[j]);
            for (let i = 0; i < 2 * N; i++) if (s[i] > 0) worst = Math.max(worst, Math.abs(r[i] - b[i]) / s[i]);
            xs.push(x);
        }
        return new Response(this, f, xs, from, { backwardError: worst, rest: from.trust });
    }

    /** The noise at `output` (a node, or [node, node]), and brought back to the source `input`. */
    noise({ output, input, ...o }) {
        const f = frequencies(o), { N } = this, from = this.op(), at = this.linearized(), [a, b] = [output, '0'].flat().map((n) => this.node(n)), e = new Float64Array(2 * N), src = input === undefined ? null : this.driver(input);
        if (a !== N) e[2 * a] = 1;
        if (b !== N) e[2 * b] -= 1;
        this.x.set(from.x);
        const list = this.devices.flatMap((d) => d.noise(this).map((s) => ({ ...s, name: d.name, density: new Float64Array(f.length) }))), out = new Float64Array(f.length), gain = new Float64Array(f.length);
        const R = new Float64Array(N + 1), I = new Float64Array(N + 1);
        if (src) src.ac(R, I, 1, 0);
        f.forEach((hz, k) => {
            const y = at(2 * Math.PI * hz).solveT(e), re = (i) => (i < 0 || i === N ? 0 : y[2 * i]), im = (i) => (i < 0 || i === N ? 0 : y[2 * i + 1]);
            for (const s of list) { s.density[k] = s.psd(hz) * ((re(s.a) - re(s.b)) ** 2 + (im(s.a) - im(s.b)) ** 2); out[k] += s.density[k]; }
            if (src) { let p = 0, q = 0; for (let i = 0; i < N; i++) if (R[i]) { p += re(i) * R[i]; q += im(i) * R[i]; } gain[k] = Math.hypot(p, q); }
        });
        const whole = powers(f, out), back = src ? out.map((v, k) => v / gain[k] ** 2) : null;
        return {
            f, output: out.map(Math.sqrt), input: back && back.map(Math.sqrt), gain: src ? gain : null, rms: Math.sqrt(whole), inputRms: back && Math.sqrt(powers(f, back)),
            by: list.map((s) => ({ name: s.name, what: s.what, density: s.density.map(Math.sqrt), share: whole > 0 ? powers(f, s.density) / whole : 0 })).sort((p, q) => q.share - p.share), from, trust: from.trust,
        };
    }

    // --- in time ------------------------------------------------------------------------------

    /**
     * From 0 to `end` by TR-BDF2, its step kept so that the error of each step
     * is within `rtol` of each voltage. Steps end at the corners of the sources.
     */
    tran({ end, maxStep, rtol = 1e-4, vtol = 1e-6, itol = 1e-9, uic = false, ic = {}, maxSteps = 2e6, stop = null }) {
        if (!(end > 0)) fail('input', `tran: an end of ${end}`);
        const { N, nodes, x, q } = this, lines = this.devices.filter((d) => d.td), holds = [];
        const hold = (h, i, j, v) => holds.push((S) => { const w = HOLD * (S.x[i] - S.x[j] - v); const s = HOLD * (Math.abs(S.x[i]) + Math.abs(S.x[j]) + Math.abs(v)); S.f[i] += w; S.f[j] -= w; S.size[i] = Math.max(S.size[i], s); S.size[j] = Math.max(S.size[j], s); S.g[h[0]] += HOLD; S.g[h[1]] -= HOLD; S.g[h[2]] -= HOLD; S.g[h[3]] += HOLD; });
        for (const [n, v] of Object.entries(ic)) { const i = this.node(n); if (i < N) hold([this.diag[i], 0, 0, 0], i, N, v); }
        for (const d of this.devices) {
            if (!(d instanceof Capacitor || d instanceof Inductor) || (d.ic === null && !uic)) continue;
            const v = d.ic || 0;
            if (d instanceof Capacitor) hold(d.h, d.n[0], d.n[1], v); else holds.push((S) => { S.f[d.b] += HOLD * (S.x[d.b] - v); S.size[d.b] = Math.max(S.size[d.b], HOLD * (Math.abs(S.x[d.b]) + Math.abs(v))); S.g[d.h[4]] += HOLD; });
        }
        this.time = 0;
        const first = this.rest({ holds });
        this.dc = false;
        for (const d of this.devices) d.accept(this, true);

        let top = Math.min(maxStep || Infinity, end / 50);
        for (const d of this.devices) { if (d.w && d.w.of && d.w.of.fastest) top = Math.min(top, d.w.of.fastest / 32); if (d.td) top = Math.min(top, d.td / 4); }
        const corners = this.corners(end, lines), moves = new Uint8Array(N);
        for (let k = 0; k < this.asm.J.length; k++) if (this.c[k + 1] !== 0) moves[this.asm.J[k]] = 1;
        for (let i = 0; i < nodes; i++) moves[i] = 1;

        const T = [0], X = [x.slice()], D = [new Float64Array(N + 1)], euler = [1], past = new Float64Array(N), qn = q.slice(), q1 = new Float64Array(N + 1), rn = new Float64Array(N), r1 = new Float64Array(N), r2 = new Float64Array(N), xn = x.slice(), x1 = x.slice(), err = new Float64Array(N), slope = new Float64Array(N + 1);
        const books = () => { let loss = 0, supply = 0, held = 0; for (const d of this.devices) { const b = d.book(this); loss += b.loss; supply += b.supply; if (b.held === null) held = NaN; else held += b.held; } return { loss, supply, held }; };
        let t = 0, h = Math.min(top, end * 1e-3), at = 0, sharp = 2, worst = { ...first }, rejected = 0, newtons = 0, b0 = books(), lost = 0, supplied = 0, gross = 0, stopped = null;
        const begin = b0.held, floor = () => Math.max(1e-15 * end, 8 * 2.3e-16 * t);
        const note = (r) => { newtons += r.iterations; if (r.kcl > worst.kcl) worst = { ...worst, kcl: r.kcl, row: r.row }; };
        const small = () => { const i = this.stuck; fail('step', `at t = ${show(t)} s the step fell to ${show(h)} s without the circuit settling; the hardest was ${this.say(i)}. A capacitance there, or a slower edge, is what real circuits have`, { component: this.names[i], time: t }); };

        while (t < end) {
            while (at < corners.length && corners[at] <= t + floor()) at++;
            const next = at < corners.length ? corners[at] : end, left = next - t;
            if (T.length > maxSteps) fail('step', `more than ${maxSteps} steps by t = ${show(t)} s of ${show(end)} s`, { time: t });
            h = Math.min(h, top);
            let took;
            if (sharp) {
                // What jumps at a corner jumps over one very short implicit step; a second finds the slopes after it.
                took = Math.max(1e-4 * Math.min(h, left), floor());
                if (took > left) took = left;
                for (let i = 0; i < N; i++) past[i] = -qn[i] / took;
                this.time = t + took;
                const r = this.iterate(1 / took, past, { most: 60 });
                if (!r) { x.set(xn); h = took * 1e3; if (h < 1e4 * floor()) small(); rejected++; continue; }
                note(r);
                for (let i = 0; i < N; i++) { rn[i] = (q[i] - qn[i]) / took; slope[i] = (x[i] - xn[i]) / took; }
                const b2 = books();
                lost += took * b2.loss; supplied += took * b2.supply; gross += took * Math.abs(b2.supply); b0 = b2;
            } else {
                took = left <= h * 1.0001 ? left : left < 2 * h ? left / 2 : h;
                const a = 2 / (GAMMA * took), warm = !euler[euler.length - 1];
                for (let i = 0; i < N; i++) { past[i] = -a * qn[i] - rn[i]; if (warm) x[i] = xn[i] + GAMMA * took * slope[i]; }
                this.time = t + GAMMA * took;
                let r = this.iterate(a, past, { most: 25 }), b1 = null, e = Infinity, hard = 0;
                if (r) {
                    note(r);
                    b1 = books(); x1.set(x); q1.set(q);
                    for (let i = 0; i < N; i++) { r1[i] = a * (q[i] - qn[i]) - rn[i]; past[i] = a * (C0 * qn[i] - C1 * q1[i]); x[i] += ((x1[i] - xn[i]) * (1 - GAMMA)) / GAMMA; }
                    this.time = t + took;
                    r = this.iterate(a, past, { most: 25 });
                }
                if (r) {
                    note(r);
                    for (let i = 0; i < N; i++) { r2[i] = a * q[i] + past[i]; err[i] = a * 2 * KE * took * (rn[i] / GAMMA - r1[i] / (GAMMA * (1 - GAMMA)) + r2[i] / (1 - GAMMA)); }
                    const off = this.lu.solve(err);
                    e = 0;
                    for (let i = 0; i < N; i++) if (moves[i]) { const w = Math.abs(off[i]) / (rtol * Math.max(Math.abs(x[i]), Math.abs(xn[i])) + (i < nodes ? vtol : itol)); if (w > e) { e = w; hard = i; } }
                }
                if (!r || e > 1) {
                    if (r) this.stuck = hard;
                    rejected++; x.set(xn); h = took * (r ? Math.max(0.2, 0.9 * e ** (-1 / 3)) : 0.125);
                    if (h < floor()) small();
                    continue;
                }
                for (let i = 0; i < N; i++) { slope[i] = a * (x[i] - C1 * x1[i] + C0 * xn[i]); rn[i] = r2[i]; }
                const b2 = books();
                lost += took * (WA * (b0.loss + b1.loss) + WB * b2.loss); supplied += took * (WA * (b0.supply + b1.supply) + WB * b2.supply);
                gross += took * (WA * (Math.abs(b0.supply) + Math.abs(b1.supply)) + WB * Math.abs(b2.supply)); b0 = b2;
                const grow = Math.min(3, Math.max(0.3, 0.9 * Math.max(e, 1e-6) ** (-1 / 3)));
                h = took < h * 0.999 && grow > 1 ? Math.max(h, took * grow) : took * grow;
            }
            t = took === left ? next : t + took;
            this.time = t;
            qn.set(q); xn.set(x);
            for (const d of this.devices) d.accept(this, false);
            T.push(t); X.push(x.slice()); D.push(slope.slice()); euler.push(sharp ? 1 : 0);
            sharp = took === left && at < corners.length ? 2 : Math.max(0, sharp - 1);
            if (stop && stop(new Point(this, X[X.length - 1], D[D.length - 1], t, null))) { stopped = t; break; }
        }
        const stored = b0.held - begin, gap = supplied - lost - stored, untold = this.devices.filter((d) => d.book(this).held === null).map((d) => d.name);
        const energy = untold.length ? { supplied, lost, stored: null, gap: null, relative: null, untold } : { supplied, lost, stored, gap, relative: Math.abs(gap) / Math.max(gross, Math.abs(lost), Math.abs(stored), 1e-300), untold };
        const out = new Traces(this, 't', Float64Array.from(T), X, D, { kcl: worst.kcl, worst: this.names[worst.row], steps: T.length - 1, rejected, iterations: newtons, energy, rtol, start: first.way });
        out.euler = euler; out.stopped = stopped;
        out.pose = (k) => { this.time = T[k]; };
        return out;
    }

    corners(end, lines) {
        const all = new Set();
        for (const d of this.devices) for (const t of d.corners(end)) if (t > 0 && t < end) all.add(t);
        // What starts at 0 also comes down the lines.
        const wave = [0, ...all];
        for (let k = 0; k < wave.length && wave.length < 20000; k++) for (const l of lines) { const t = wave[k] + l.td; if (t < end && !all.has(t)) { all.add(t); wave.push(t); } }
        const sorted = [...all].sort((a, b) => a - b), out = [];
        for (const t of sorted) if (!out.length || t - out[out.length - 1] > 1e-12 * end) out.push(t);
        return out;
    }
}

// --- what comes out --------------------------------------------------------------------------------

/** One state of the circuit. */
export class Point {
    constructor(engine, x, dx, time, trust) { Object.assign(this, { engine, x, dx, time, trust }); }
    /** The voltage of a node, or between two. */
    v(a, b = '0') { const E = this.engine; return this.x[E.node(a)] - this.x[E.node(b)]; }
    /** The current into a device's first node and through it; a source that delivers has it negative. */
    i(name) { return this.device(name).i; }
    /** All that is known of a device: its v, i, p, and for transistors gm, region and so on. */
    device(name) { const E = this.engine; E.x.set(this.x); E.dx = this.dx; if (this.pose) this.pose(); else E.time = this.time; const r = E.device(name).info(E); E.dx = null; return r; }
    get nodes() { const out = {}; for (const [n, i] of this.engine.index) out[n] = this.x[i]; return out; }
}

/** States along a sweep (`value`) or in time (`t`). */
export class Traces {
    constructor(engine, axis, along, xs, dxs, trust) { Object.assign(this, { engine, axis, xs, dxs, trust, length: along.length, euler: null, pose: () => {} }); this[axis] = along; }
    get along() { return this[this.axis]; }
    v(a, b = '0') { const i = this.engine.node(a), j = this.engine.node(b); return Float64Array.from(this.xs, (x) => x[i] - x[j]); }
    i(name) { return this.device(name, 'i'); }
    device(name, what) { this.engine.device(name); return Array.from(this.xs, (_, k) => this.point(k).device(name)[what]); }
    point(k) { const p = new Point(this.engine, this.xs[k], this.dxs && this.dxs[k], this.axis === 't' ? this.t[k] : null, this.trust); p.pose = () => this.pose(k); return p; }
    get end() { return this.point(this.length - 1); }
    /** In between the steps, by cubics on their slopes; straight over a jump. */
    at(t) {
        const A = this.along;
        let a = 0, b = A.length - 1;
        if (this.length < 2) return this.point(0);
        const up = A[b] > A[0];
        while (b - a > 1) { const m = (a + b) >> 1; if (A[m] <= t === up) a = m; else b = m; }
        const h = A[b] - A[a], s = Math.max(0, Math.min(1, (t - A[a]) / h)), P = this.xs[a], R = this.xs[b], x = new Float64Array(P.length), dx = this.dxs && new Float64Array(P.length);
        for (let i = 0; i < x.length; i++) {
            const d = R[i] - P[i];
            if (!this.dxs || this.euler[b]) { x[i] = P[i] + s * d; if (dx) dx[i] = d / h; continue; }
            const m1 = h * this.dxs[b][i], m0 = this.euler[a] ? 2 * d - m1 : h * this.dxs[a][i], c2 = 3 * d - 2 * m0 - m1, c3 = m0 + m1 - 2 * d;
            x[i] = P[i] + s * (m0 + s * (c2 + s * c3)); dx[i] = (m0 + s * (2 * c2 + 3 * s * c3)) / h;
        }
        return new Point(this.engine, x, dx, this.axis === 't' ? t : null, this.trust);
    }
}

/** Small signals over frequency: each asked-for quantity as { re, im, mag, db, phase }, phase in degrees and unwrapped. */
export class Response {
    constructor(engine, f, xs, from, trust) { Object.assign(this, { engine, f, xs, from, trust }); }
    v(a, b = '0') {
        const E = this.engine, i = E.node(a), j = E.node(b), get = (x, k, o) => (k === E.N ? 0 : x[2 * k + o]);
        return polar(this.xs.map((x) => [get(x, i, 0) - get(x, j, 0), get(x, i, 1) - get(x, j, 1)]));
    }
    /** Into the device's first node. */
    i(name) {
        const E = this.engine, d = E.device(name);
        if (d.branches.length) return polar(this.xs.map((x) => [x[2 * d.b], x[2 * d.b + 1]]));
        E.x.set(this.from.x); E.time = null; E.dc = true; E.g.fill(0); E.c.fill(0);
        d.load(E);
        const row = d.n[0], terms = [];
        for (let k = 0; k < E.asm.I.length; k++) if (E.asm.I[k] === row && (E.g[k + 1] || E.c[k + 1])) terms.push([E.asm.J[k], E.g[k + 1], E.c[k + 1]]);
        if (row === E.N) fail('input', `${name}: its first node is ground; ask for the current of another`, { component: name });
        return polar(this.xs.map((x, k) => { const w = 2 * Math.PI * this.f[k]; let re = 0, im = 0; for (const [j, g, c] of terms) { re += g * x[2 * j] - w * c * x[2 * j + 1]; im += g * x[2 * j + 1] + w * c * x[2 * j]; } return [re, im]; }));
    }
}

function polar(list) {
    const n = list.length, out = { re: new Float64Array(n), im: new Float64Array(n), mag: new Float64Array(n), db: new Float64Array(n), phase: new Float64Array(n) };
    list.forEach(([re, im], k) => {
        out.re[k] = re; out.im[k] = im; out.mag[k] = Math.hypot(re, im); out.db[k] = 20 * Math.log10(out.mag[k]);
        let p = (Math.atan2(im, re) * 180) / Math.PI;
        if (k) p += 360 * Math.round((out.phase[k - 1] - p) / 360);
        out.phase[k] = p;
    });
    return out;
}

function steps({ from, to, step, values }, what) {
    if (values) return values;
    if (!(step !== 0 && (to - from) / step >= 0)) fail('input', `${what || 'dc'}: from ${from} to ${to} by ${step} goes nowhere`);
    return Array.from({ length: Math.floor((to - from) / step + 1e-9) + 1 }, (_, k) => from + k * step);
}

/** { f: [...] } or { from, to, points, scale: 'dec' | 'oct' | 'lin' }; points is by decade, by octave, or in all. */
export function frequencies(o) {
    only('ac', o, ['f', 'from', 'to', 'points', 'scale']);
    if (o.f) return Float64Array.from(o.f);
    const { from, to, points = 20, scale = 'dec' } = o;
    if (!(to >= from) || !(from > 0 || (scale === 'lin' && from >= 0))) fail('input', `ac: frequencies from ${from} to ${to}`);
    if (scale === 'lin') return Float64Array.from({ length: points }, (_, k) => from + (points > 1 ? (k * (to - from)) / (points - 1) : 0));
    const n = Math.max(1, Math.round(Math.log(to / from) / Math.log(scale === 'oct' ? 2 : 10) * points));
    return Float64Array.from({ length: to === from ? 1 : n + 1 }, (_, k) => from * (to / from) ** (k / n));
}

/** The integral over frequency, each stretch taken as a power of f. */
function powers(f, s) {
    let sum = 0;
    for (let k = 1; k < f.length; k++) {
        const a = f[k - 1], b = f[k], u = s[k - 1], v = s[k];
        if (!(a > 0 && u > 0 && v > 0)) { sum += ((u + v) / 2) * (b - a); continue; }
        const p = Math.log(v / u) / Math.log(b / a) + 1;
        sum += Math.abs(p) < 1e-6 ? u * a * Math.log(b / a) : (u * a * ((b / a) ** p - 1)) / p;
    }
    return sum;
}
