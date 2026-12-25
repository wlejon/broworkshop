// lib/robot/slam.js — a map and one's place on it at once. Every scan is laid
// onto what is known; where the cart was stands as a graph of places joined by steps, and when it comes back
// to where it was before, all of them are moved so that the steps fit together best.
//
//   const s = new Slam({ size: [10, 8], lo: [-1, -1] });
//   s.add(step, scan);                 // the odometry's step since the last scan, and the scan
//   s.at;  s.map;  s.graph.error;  s.text;
//
//   const g = new PoseGraph();         // the graph by itself
//   g.node([0, 0, 0]);  g.node([1, 0, 0]);  g.edge(0, 1, [1.02, 0.01, 0], [0.02, 0.02, 0.01]);
//   g.settle();                        // Gauss and Newton's steps on lib/model's sparse Cholesky

import { Assembler, Cholesky } from '/lib/model/num/sparse.js';
import { solveDense, zeros } from '/lib/model/num/dense.js';
import { fail, only, plural, say, wrap } from './common.js';
import { GridMap } from './gridmap.js';
import { then, undo } from './plane.js';

export class PoseGraph {
    constructor() { this.nodes = []; this.edges = []; this.error = 0; }
    /** Adds a place and gives its number. The first one stays where it is. */
    node(at) { this.nodes.push(Array.from(at)); return this.nodes.length - 1; }
    /** That b was seen from a at `step`, to standard deviations `sd` ([m, m, rad]). A `doubtful` one (a place seen again) counts less the worse it fits. */
    edge(a, b, step, sd = [0.05, 0.05, 0.03], doubtful = false) {
        if (!(this.nodes[a] && this.nodes[b]) || a === b) fail('input', `PoseGraph: there is no pair of places ${a} and ${b}`);
        this.edges.push({ a, b, step: Array.from(step), sd: Array.from(sd), doubtful }); return this;
    }
    /** What an edge is off by, in its standard deviations: [x, y, heading]. */
    off({ a, b, step, sd }) { const d = undo(this.nodes[a], this.nodes[b]); return [(d[0] - step[0]) / sd[0], (d[1] - step[1]) / sd[1], wrap(d[2] - step[2]) / sd[2]]; }
    get cost() { let s = 0; for (const e of this.edges) { const r = this.off(e), c = r[0] ** 2 + r[1] ** 2 + r[2] ** 2; s += e.doubtful ? 9 * Math.log1p(c / 9) : c; } return s / 2; }
    /** Moves the places until the steps fit best. { cost, before, rounds, moved } with the farthest move in metres. */
    settle({ most = 50, tol = 1e-9 } = {}) {
        const n = this.nodes.length, was = this.nodes.map((q) => q.slice()), before = this.cost;
        if (n < 2) return { cost: before, before, rounds: 0, moved: 0 };
        const joined = new Set([0]), at = (k) => 3 * (k - 1);
        for (let grew = true; grew;) { grew = false; for (const { a, b } of this.edges) if (joined.has(a) !== joined.has(b)) { joined.add(a); joined.add(b); grew = true; } }
        if (joined.size < n) fail('singular', `PoseGraph: place ${this.nodes.findIndex((_, k) => !joined.has(k))} is joined to the first by nothing`);
        const M = new Assembler(3 * (n - 1)), N = 3 * (n - 1);
        // Every place once, so that the pattern stays the same.
        for (let i = 0; i < N; i++) M.at(i, i);
        for (const { a, b } of this.edges) for (const p of [a, b]) for (const q of [a, b]) if (p && q) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M.at(at(p) + i, at(q) + j);
        let cost = before, damp = 1e-6, rounds = 0;
        for (; rounds < most; rounds++) {
            const v = M.clear(), g = new Float64Array(N);
            for (const e of this.edges) {
                const { a, b, sd } = e, A = this.nodes[a], B = this.nodes[b], r = this.off(e), c = Math.cos(A[2]), s = Math.sin(A[2]), x = B[0] - A[0], y = B[1] - A[1], w = e.doubtful ? 1 / (1 + (r[0] ** 2 + r[1] ** 2 + r[2] ** 2) / 9) : 1;
                const J = { a: [[-c / sd[0], -s / sd[0], (-s * x + c * y) / sd[0]], [s / sd[1], -c / sd[1], (-c * x - s * y) / sd[1]], [0, 0, -1 / sd[2]]], b: [[c / sd[0], s / sd[0], 0], [-s / sd[1], c / sd[1], 0], [0, 0, 1 / sd[2]]] };
                for (const [p, P] of [[a, J.a], [b, J.b]]) {
                    if (!p) continue;
                    for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) g[at(p) + i] -= w * P[k][i] * r[k];
                    for (const [q, Q] of [[a, J.a], [b, J.b]]) if (q) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let h = 0; for (let k = 0; k < 3; k++) h += P[k][i] * Q[k][j]; v[M.at(at(p) + i, at(q) + j)] += w * h; }
                }
            }
            for (let i = 0; i < N; i++) { const k = M.at(i, i); v[k] *= 1 + damp; }
            const d = new Cholesky(M.matrix()).solve(g), old = this.nodes;
            this.nodes = old.map((q, k) => (k ? [q[0] + d[at(k)], q[1] + d[at(k) + 1], wrap(q[2] + d[at(k) + 2])] : q));
            const next = this.cost, gain = cost - next;
            if (gain < 0) { this.nodes = old; damp = Math.max(1e-4, damp * 10); if (damp > 1e6) break; continue; }
            cost = next; damp = Math.max(1e-9, damp / 10);
            if (gain <= tol * (1 + cost)) { rounds++; break; }
        }
        this.error = cost;
        return { cost, before, rounds, moved: this.nodes.reduce((m, q, k) => Math.max(m, Math.hypot(q[0] - was[k][0], q[1] - was[k][1])), 0) };
    }
}

/**
 * Lays a scan onto a map near a place. Options: far and turn (how far off, m and rad, the place may be: it is first
 * tried all over that window), sd (how far a beam's end may lie from what it hit), hold ([m, rad]: how surely the place was known).
 * Gives { at, fit (0 to 1, how well the ends lie on what is there), used, agrees, known }: `agrees` is the fit of the `known` ends alone, those that do not lie
 * where the map knows nothing, so that a room seen for the first time does not speak against the place.
 */
export function matchScan(map, scan, near, options = {}) {
    only('matchScan', options, ['far', 'turn', 'sd', 'hold', 'rounds']);
    const { far = 0, turn = 0, sd = 0.06, hold = [0.1, 0.1], rounds = 15 } = options, ends = [];
    for (let k = 0; k < scan.angles.length; k++) if (scan.ranges[k] < scan.most) ends.push([scan.ranges[k] * Math.cos(scan.angles[k]), scan.ranges[k] * Math.sin(scan.angles[k])]);
    if (ends.length < 10) return { at: Array.from(near), fit: 0, used: ends.length, agrees: 0, known: 0 };
    const fitOf = (at, every = 1, s = sd) => { const c = Math.cos(at[2]), z = Math.sin(at[2]); let f = 0, n = 0; for (let k = 0; k < ends.length; k += every, n++) { const [x, y] = ends[k], [d] = map.offAt(at[0] + c * x - z * y, at[1] + z * x + c * y); f += Math.exp((-d * d) / (2 * s * s)); } return f / n; };
    let at = Array.from(near);
    if (far > 0 || turn > 0) {
        const step = 0.08, a = 0.04, F = Math.ceil(far / step), A = Math.ceil(turn / a), every = Math.max(1, Math.floor(ends.length / 45));
        let best = -1, found = at;
        for (let i = -F; i <= F; i++) for (let j = -F; j <= F; j++) for (let k = -A; k <= A; k++) { const p = [near[0] + i * step, near[1] + j * step, near[2] + k * a], f = fitOf(p, every, 0.1); if (f > best) { best = f; found = p; } }
        at = found;
    }
    const from = at.slice(), pull = [1 / hold[0] ** 2, 1 / hold[0] ** 2, 1 / hold[1] ** 2];
    for (let k = 0; k < rounds; k++) {
        const c = Math.cos(at[2]), s = Math.sin(at[2]), H = zeros(3), g = new Float64Array(3);
        for (const [x, y] of ends) {
            const u = c * x - s * y, v = s * x + c * y, [d, dx, dy] = map.offAt(at[0] + u, at[1] + v), w = 1 / (1 + (d / (2 * sd)) ** 2) ** 2 / (sd * sd), J = [dx, dy, dy * u - dx * v];
            for (let i = 0; i < 3; i++) { g[i] -= w * J[i] * d; for (let j = 0; j < 3; j++) H[i][j] += w * J[i] * J[j]; }
        }
        for (let i = 0; i < 3; i++) { H[i][i] += pull[i]; g[i] -= pull[i] * (i === 2 ? wrap(at[2] - from[2]) : at[i] - from[i]); }
        const d = solveDense(H, g, 'the match of a scan');
        at = [at[0] + d[0], at[1] + d[1], wrap(at[2] + d[2])];
        if (Math.hypot(d[0], d[1]) < 1e-5 && Math.abs(d[2]) < 1e-5) break;
    }
    const c = Math.cos(at[2]), s = Math.sin(at[2]);
    let known = 0, sum = 0;
    for (const [x, y] of ends) { const p = [at[0] + c * x - s * y, at[1] + s * x + c * y], [d] = map.offAt(p[0], p[1]); if (d > 0.15 && map.kind(p) === 'unknown') continue; known++; sum += Math.exp((-d * d) / (2 * sd * sd)); }
    return { at, fit: fitOf(at), used: ends.length, agrees: known ? sum / known : 0, known };
}

export class Slam {
    /** Options: cell, lo, size (of the map), at (the start), every ([m, rad] between the places kept), back (m within which an old place is looked for), hold. */
    constructor(options = {}) {
        only('Slam', options, ['cell', 'lo', 'size', 'at', 'every', 'back', 'hold']);
        const { cell = 0.05, lo = [-5, -5], size = [10, 10], at = [0, 0, 0], every = [0.3, 0.35], back = 1, hold = [0.06, 0.06] } = options;
        Object.assign(this, { every, back, hold, options: { cell, lo, size }, at: Array.from(at), graph: new PoseGraph(), scans: [], map: new GridMap({ cell, lo, size }), returns: 0, last: 0, fit: 1, poor: 0, doubt: 0 });
    }
    /**
     * The step since the last scan and the scan; gives where it is now. `knocked` says that the wheels turned against something, so that their step is no
     * word. A scan that does not fit the map is not put into it and moves nothing; `doubt` counts such scans since the last that fitted.
     */
    add(step, scan, knocked = false) {
        const guess = then(this.at, step), { graph } = this, fits = (r, least) => r.known >= 20 && r.agrees > least;
        if (!this.scans.length) { this.at = guess; this.keep(scan); return this.at; }
        let m = matchScan(this.map, scan, guess, { hold: this.hold }), sure = fits(m, 0.45);
        // Else its place is looked for all round, from where the wheels say and from where it was.
        if (!sure && this.doubt % 3 === 0) for (const p of [guess, this.at]) { const r = matchScan(this.map, scan, p, { far: 0.4, turn: 0.4, hold: [0.3, 0.3] }); if (fits(r, 0.6) && (!sure || r.agrees > m.agrees)) { m = r; sure = true; } }
        this.fit = m.fit;
        if (!sure) { this.doubt++; this.poor++; if (!knocked) this.at = guess; return this.at; }
        this.doubt = 0; this.at = m.at;
        const old = graph.nodes[graph.nodes.length - 1], d = undo(old, this.at);
        if (Math.hypot(d[0], d[1]) < this.every[0] && Math.abs(d[2]) < this.every[1]) return this.at;
        this.keep(scan, d);
        this.again(scan);
        return this.at;
    }
    /** Takes a scan from where it is now as what is there today: it outweighs all that was seen before, as after running into something new. */
    renew(scan) { this.keep({ ...scan, times: 8 }, undo(this.graph.nodes[this.graph.nodes.length - 1], this.at)); }
    keep(scan, step = null) {
        const k = this.graph.node(this.at);
        this.scans.push(scan);
        if (step) this.graph.edge(k - 1, k, step, [0.02, 0.02, 0.015]);
        this.see(k);
    }
    see(k) { for (let n = this.scans[k].times || 1; n > 0; n--) this.map.see(this.graph.nodes[k], this.scans[k]); }
    // Whether an old place is seen again: the scan is laid onto a map of that time alone.
    again(scan) {
        const { graph, scans } = this, k = scans.length - 1;
        if (k - this.last < 6) return;
        let old = -1, d = this.back;
        for (let i = 0; i < k - 12; i++) { const e = Math.hypot(graph.nodes[i][0] - this.at[0], graph.nodes[i][1] - this.at[1]); if (e < d) { d = e; old = i; } }
        if (old < 0) return;
        const then_ = new GridMap(this.options);
        for (let i = Math.max(0, old - 4); i <= Math.min(k - 8, old + 4); i++) for (let n = 0; n < 2; n++) then_.see(graph.nodes[i], scans[i]);
        const m = matchScan(then_, scan, this.at, { far: 0.24, turn: 0.12, hold: [0.3, 0.3] });
        this.last = k;
        if (m.fit < 0.55) return;
        graph.edge(old, k, undo(graph.nodes[old], m.at), [0.03, 0.03, 0.02], true);
        const nodes = graph.nodes, r = graph.settle();
        this.at = graph.nodes[k].slice();
        if (r.moved > this.options.cell / 4) {
            this.redraw();
            // A place taken for another bends the map until the scan it came from no longer fits: then it is taken back.
            const now = matchScan(this.map, scan, this.at, { hold: this.hold });
            if (r.moved > 1 || now.agrees < 0.45) { graph.nodes = nodes; graph.edges.pop(); this.at = nodes[k].slice(); this.redraw(); return; }
        }
        this.returns++;
    }
    /** The map drawn anew from every place kept. */
    redraw() { this.map = new GridMap(this.options); this.graph.nodes.forEach((_, i) => this.see(i)); return this.map; }
    get text() { const k = this.map.known; return `${plural(this.graph.nodes.length, 'place')} kept, ${this.returns ? `${plural(this.returns, 'time')} an old one was seen again` : 'none of them seen again'}; ${say(k.open)} m2 of open floor known.${this.poor ? ` ${plural(this.poor, 'scan')} did not fit the map and ${this.poor === 1 ? 'was' : 'were'} left out.` : ''}`; }
}
