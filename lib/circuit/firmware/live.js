// lib/circuit/firmware/live.js — a circuit of lib/model that is carried on in time bit by bit, while something else
// switches in it. Circuit.tran() works out a whole run at once; here advance(t) goes on from where it stands.
//
//   const live = new Live(circuit);
//   live.advance(1e-3);  live.v('out');
//   links.set(0, 1 / 30);  live.kick();          // something has jumped: the next step is a very short one
//
// The method is that of lib/model's tran(): TR-BDF2, its step kept by the error of each step.

import { Traces } from '/lib/model/circuit/analysis.js';

const GAMMA = 2 - Math.SQRT2, C1 = 1 / (GAMMA * (2 - GAMMA)), C0 = (1 - GAMMA) ** 2 * C1, KE = (-3 * GAMMA * GAMMA + 4 * GAMMA - 2) / (12 * (2 - GAMMA));

/** Conductances between pairs of nodes, that are changed as the circuit runs: a device for lib/model. `list` is [[a, b], ...]. */
export class Links {
    constructor(name, list) { this.name = name; this.nodes = list.flat(); this.branches = []; this.g = new Float64Array(list.length); }
    setup(S) { this.h = Array.from(this.g, (_, k) => { const [a, b] = [this.n[2 * k], this.n[2 * k + 1]]; return [S.at(a, a), S.at(a, b), S.at(b, a), S.at(b, b)]; }); }
    reset() {}
    ac() {}
    noise() { return []; }
    corners() { return []; }
    accept() {}
    load(S) {
        const { n, g, h } = this;
        for (let k = 0; k < g.length; k++) {
            if (!g[k]) continue;
            const a = n[2 * k], b = n[2 * k + 1], i = g[k] * (S.x[a] - S.x[b]), s = Math.abs(i);
            S.f[a] += i; S.f[b] -= i;
            if (s > S.size[a]) S.size[a] = s;
            if (s > S.size[b]) S.size[b] = s;
            S.g[h[k][0]] += g[k]; S.g[h[k][1]] -= g[k]; S.g[h[k][2]] -= g[k]; S.g[h[k][3]] += g[k];
        }
    }
    amps(S, k) { return this.g[k] * (S.x[this.n[2 * k]] - S.x[this.n[2 * k + 1]]); }
    info(S) { let p = 0; for (let k = 0; k < this.g.length; k++) p += this.amps(S, k) * (S.x[this.n[2 * k]] - S.x[this.n[2 * k + 1]]); return { v: 0, i: 0, p }; }
    book(S) { return { loss: this.info(S).p, supply: 0, held: 0 }; }
}

export class Live {
    /**
     * `rtol` and `vtol` are the error allowed in a step, as a share and in volts; `top` the longest step; `keep` how
     * many steps are remembered for traces(), of which every other one is dropped when there are more.
     */
    constructor(circuit, { rtol = 1e-3, vtol = 1e-4, itol = 1e-7, top = 1e-3, keep = 40000 } = {}) {
        const E = this.engine = circuit.engine(), { N } = E;
        Object.assign(this, { rtol, vtol, itol, top, keep, t: 0, h: 1e-6, sharp: 2, steps: 0, rejected: 0, thin: 1 });
        E.time = 0;
        this.first = E.rest();
        E.dc = false;
        for (const d of E.devices) d.accept(E, true);
        this.moves = new Uint8Array(N).fill(1, 0, E.nodes);
        for (let k = 0; k < E.asm.J.length; k++) if (E.c[k + 1] !== 0) this.moves[E.asm.J[k]] = 1;
        for (const k of ['past', 'rn', 'r1', 'r2', 'err']) this[k] = new Float64Array(N);
        this.slope = new Float64Array(N + 1); this.xn = E.x.slice(); this.x1 = E.x.slice(); this.qn = E.q.slice(); this.q1 = E.q.slice();
        this.T = [0]; this.X = [E.x.slice()]; this.D = [new Float64Array(N + 1)]; this.euler = [1];
        // What changes by itself: a source with a waveform is never at rest.
        this.moving = E.devices.some((d) => d.w && d.w.of); this.edges = []; this.until = 0; this.watchers = []; this.bells = [];
        for (const d of E.devices) if (d.w && d.w.of && d.w.of.fastest) this.top = Math.min(this.top, d.w.of.fastest / 32);
    }
    node(name) { return this.engine.node(name); }
    /** The voltage of a node, or between two, as it stands. */
    v(a, b = '0') { const E = this.engine; return E.x[E.node(a)] - E.x[E.node(b)]; }
    /** Something has been switched. */
    kick() { this.sharp = 2; this.h = Math.min(this.h, 1e-5); }

    /** The next corner of a source after now. */
    edge() {
        if (!this.moving) return Infinity;
        if (this.t >= this.until * 0.999) { this.until = Math.max(0.1, 2 * this.until); this.edges = this.engine.corners(this.until, []).filter((t) => t > this.t); }
        while (this.edges.length && this.edges[0] <= this.t + 1e-13) this.edges.shift();
        return this.edges.length ? this.edges[0] : this.until;
    }
    /** Whether nothing that matters to a digital input can have changed by `t`: all moves by less than half a millivolt. */
    still(t) {
        const ahead = t - this.t;
        if (ahead <= 0) return true;
        if (this.sharp || ahead > this.top || (this.moving && ahead > 1e-7) || this.bells.some((b) => b.due <= t)) return false;
        for (let i = 0; i < this.engine.nodes; i++) if (Math.abs(this.slope[i]) * ahead > 5e-4) return false;
        return true;
    }

    /**
     * On to `to`. After each step the watchers are called, and at its time each bell { due, fire(due) }, which then
     * sets its next; one that switches something calls kick().
     */
    advance(to) {
        const least = Math.max(1e-14, 4e-15 * to);
        for (;;) {
            for (const b of this.bells) if (b.due <= this.t + least) b.fire(b.due);
            if (to - this.t <= least) return;
            const edge = this.edge(), bell = this.bells.reduce((s, b) => Math.min(s, b.due), Infinity), end = Math.min(to, edge, bell);
            if (end - this.t <= least) continue;
            this.step(end);
            if (this.t >= edge) this.sharp = 2;
            for (const w of this.watchers) w(this.t);
        }
    }

    step(end) {
        const E = this.engine, { N, nodes, x, q } = E, { past, rn, r1, r2, err, slope, xn, x1, qn, q1 } = this, left = end - this.t, floor = Math.max(1e-15, 2e-15 * this.t);
        const small = () => { throw new Error(`firmware: at t = ${this.t} s the circuit does not settle; the hardest was ${E.say(E.stuck)}. A capacitance there is what real circuits have`); };
        for (;;) {
            let took, jump = false;
            if (this.sharp) {
                jump = true;
                took = Math.min(left, Math.max(2e-4 * Math.min(this.h, left), 1e-10, floor));
                for (let i = 0; i < N; i++) past[i] = -qn[i] / took;
                E.time = this.t + took;
                if (!E.iterate(1 / took, past, { most: 60 })) { x.set(xn); this.rejected++; this.h = took * 1e3; if (this.h < 1e-10) small(); continue; }
                for (let i = 0; i < N; i++) { rn[i] = (q[i] - qn[i]) / took; slope[i] = (x[i] - xn[i]) / took; }
                this.sharp--;
            } else {
                const h = Math.min(this.h, this.top);
                took = left <= h * 1.0001 ? left : left < 2 * h ? left / 2 : h;
                const a = 2 / (GAMMA * took), warm = !this.euler[this.euler.length - 1];
                for (let i = 0; i < N; i++) { past[i] = -a * qn[i] - rn[i]; if (warm) x[i] = xn[i] + GAMMA * took * slope[i]; }
                E.time = this.t + GAMMA * took;
                let r = E.iterate(a, past, { most: 25 }), e = Infinity, hard = 0;
                if (r) {
                    x1.set(x); q1.set(q);
                    for (let i = 0; i < N; i++) { r1[i] = a * (q[i] - qn[i]) - rn[i]; past[i] = a * (C0 * qn[i] - C1 * q1[i]); x[i] += ((x1[i] - xn[i]) * (1 - GAMMA)) / GAMMA; }
                    E.time = this.t + took;
                    r = E.iterate(a, past, { most: 25 });
                }
                if (r) {
                    for (let i = 0; i < N; i++) { r2[i] = a * q[i] + past[i]; err[i] = a * 2 * KE * took * (rn[i] / GAMMA - r1[i] / (GAMMA * (1 - GAMMA)) + r2[i] / (1 - GAMMA)); }
                    const off = E.lu ? E.lu.solve(err) : null;
                    e = 0;
                    if (off) for (let i = 0; i < N; i++) if (this.moves[i]) { const w = Math.abs(off[i]) / (this.rtol * Math.max(Math.abs(x[i]), Math.abs(xn[i])) + (i < nodes ? this.vtol : this.itol)); if (w > e) { e = w; hard = i; } }
                }
                if (!r || e > 1) {
                    if (r) E.stuck = hard;
                    this.rejected++; x.set(xn); this.h = took * (r ? Math.max(0.2, 0.9 * e ** (-1 / 3)) : 0.125);
                    if (this.h < 4 * floor) small();
                    continue;
                }
                for (let i = 0; i < N; i++) { slope[i] = a * (x[i] - C1 * x1[i] + C0 * xn[i]); rn[i] = r2[i]; }
                const grow = Math.min(3, Math.max(0.3, 0.9 * Math.max(e, 1e-6) ** (-1 / 3)));
                this.h = took < h * 0.999 && grow > 1 ? Math.max(h, took * grow) : took * grow;
            }
            this.t = took === left ? end : this.t + took;
            E.time = this.t;
            qn.set(q); xn.set(x);
            for (const d of E.devices) d.accept(E, false);
            this.steps++;
            this.record(jump);
            return;
        }
    }

    record(jump) {
        // Jumps are always kept, so that edges stay where they were.
        const last = this.euler.length - 1;
        if (!jump && this.thin > 1 && this.steps % this.thin && !this.euler[last]) { this.T[last] = this.t; this.X[last].set(this.engine.x); this.D[last].set(this.slope); return; }
        this.T.push(this.t); this.X.push(this.engine.x.slice()); this.D.push(this.slope.slice()); this.euler.push(jump ? 1 : 0);
        if (this.T.length <= this.keep) return;
        // What was there just before a jump stays too, or the time before it would become a slope.
        const stay = this.T.map((_, k) => k === 0 || k === this.T.length - 1 || this.euler[k] || this.euler[k + 1] || k % 2 === 0);
        for (const k of ['T', 'X', 'D', 'euler']) this[k] = this[k].filter((_, i) => stay[i]);
        this.thin *= 2;
        // Where nearly all of them are jumps, the older half goes.
        if (this.T.length > this.keep * 0.9) for (const k of ['T', 'X', 'D', 'euler']) this[k] = this[k].slice(this[k].length >> 1);
    }
    /** What has been, as lib/model's Traces: .t, .v(node), .at(t); wave(), edge() and the others of measure.js take it. */
    traces() { const out = new Traces(this.engine, 't', Float64Array.from(this.T), this.X.slice(), this.D.slice(), { steps: this.steps, rejected: this.rejected }); out.euler = this.euler.slice(); out.pose = (k) => { this.engine.time = this.T[k]; }; return out; }
}
