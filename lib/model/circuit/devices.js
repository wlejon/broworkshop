// lib/model/circuit/devices.js — the devices of a circuit. Each writes, for the
// voltages and currents it is given, the current it takes from each node (f),
// the charge it holds there (q), and their slopes (g, c). From these four come
// all the analyses: f = 0 at rest, f + dq/dt = 0 in time, g + jw c for small
// signals.
//
// Through `S` (the Engine of analysis.js): x the unknowns (x[ground] = 0), dx
// their slopes in time where known, f, q, size (the largest single current at
// each row), at(i, j) a place in the matrix (0 for ground's, which is thrown
// away), g and c indexed by it, scale (the sources' while they are being
// brought up), gmin, time (null where sources stand at their dc values), dc (at
// rest), limited (set where a voltage was held back).

import { fail, show } from "../errors.js";

export const Q = 1.602176634e-19, K = 1.380649e-23;

const put = (S, i, v) => { S.f[i] += v; const a = Math.abs(v); if (a > S.size[i]) S.size[i] = a; };

/** Four places of a conductance from a to b driven by the voltage from c to d. */
const quad = (S, a, b, c = a, d = b) => [S.at(a, c), S.at(a, d), S.at(b, c), S.at(b, d)];
const stamp = (m, h, v) => { m[h[0]] += v; m[h[1]] -= v; m[h[2]] -= v; m[h[3]] += v; };

/** Keeps a junction's voltage from leaping up its exponential. */
function calm(v, old, vt, crit) {
    if (v > crit && Math.abs(v - old) > 2 * vt) { if (old > 0) { const a = 1 + (v - old) / vt; return a > 0 ? old + vt * Math.log(a) : crit; } return vt * Math.log(v / vt); }
    return v;
}
const critical = (vt, is) => vt * Math.log(vt / (Math.SQRT2 * is));
const expl = (u) => (u < 80 ? Math.exp(u) : Math.exp(80) * (u - 79)), dexpl = (u) => Math.exp(Math.min(u, 80));

/** A depletion region's charge and capacitance. */
function depletion(v, cj, vj, m, fc = 0.5) {
    if (!cj) return [0, 0];
    if (v < fc * vj) { const s = (1 - v / vj) ** -m; return [(vj * cj * (1 - s * (1 - v / vj))) / (1 - m), cj * s]; }
    const f1 = (vj / (1 - m)) * (1 - (1 - fc) ** (1 - m)), f2 = (1 - fc) ** (1 + m), f3 = 1 - fc * (1 + m), v0 = fc * vj;
    return [cj * (f1 + (f3 * (v - v0) + (m / (2 * vj)) * (v * v - v0 * v0)) / f2), (cj / f2) * (f3 + (m * v) / vj)];
}

/** A saturation current at temperature T, given at T0. */
const warm = (is, T, T0, n, eg = 1.11, xti = 3) => is * Math.exp(((T / T0 - 1) * eg * Q) / (n * K * T)) * (T / T0) ** (xti / n);

class Device {
    constructor(name, nodes) { this.name = name; this.nodes = nodes; this.branches = []; }
    setup() {}
    reset() {}
    ac() {}
    noise() { return []; }
    corners() { return []; }
    accept() {}
    /** { v, i, p } and more, at the solved S. */
    info(S) { const v = S.x[this.n[0]] - S.x[this.n[1]], i = this.current ? this.current(S) : 0; return { v, i, p: v * i }; }
    /** For the energy balance: watts lost, watts supplied, joules held; null for what is not told. */
    book(S) { return { loss: this.info(S).p, supply: 0, held: 0 }; }
}

export class Resistor extends Device {
    constructor(name, a, b, r, { tc1 = 0, tc2 = 0 } = {}) { super(name, [a, b]); this.r = r; this.tc = [tc1, tc2]; if (!Number.isFinite(r)) fail('input', `${name}: a resistance of ${r}`, { component: name }); }
    setup(S) { const d = S.T - S.Tnom; this.h = quad(S, ...this.n); this.R = this.r * (1 + this.tc[0] * d + this.tc[1] * d * d); if (Math.abs(this.R) < 1e-6) this.R = 1e-6; }
    current(S) { return (S.x[this.n[0]] - S.x[this.n[1]]) / this.R; }
    load(S) { const i = this.current(S); put(S, this.n[0], i); put(S, this.n[1], -i); stamp(S.g, this.h, 1 / this.R); }
    noise(S) { return [{ what: 'thermal', a: this.n[0], b: this.n[1], psd: () => (4 * K * S.T) / Math.abs(this.R) }]; }
}

export class Capacitor extends Device {
    constructor(name, a, b, c, { ic = null } = {}) { super(name, [a, b]); this.c = c; this.ic = ic; if (!Number.isFinite(c)) fail('input', `${name}: a capacitance of ${c}`, { component: name }); }
    setup(S) { this.h = quad(S, ...this.n); }
    load(S) { const [a, b] = this.n, q = this.c * (S.x[a] - S.x[b]); S.q[a] += q; S.q[b] -= q; stamp(S.c, this.h, this.c); }
    info(S) { const v = S.x[this.n[0]] - S.x[this.n[1]], i = S.dx ? this.c * (S.dx[this.n[0]] - S.dx[this.n[1]]) : 0; return { v, i, p: v * i, q: this.c * v }; }
    book(S) { return { loss: 0, supply: 0, held: 0.5 * this.c * (S.x[this.n[0]] - S.x[this.n[1]]) ** 2 }; }
}

export class Inductor extends Device {
    constructor(name, a, b, l, { ic = null } = {}) { super(name, [a, b]); this.l = l; this.ic = ic; this.branches = ['']; if (!Number.isFinite(l)) fail('input', `${name}: an inductance of ${l}`, { component: name }); }
    setup(S) { const [a, b] = this.n, k = this.b; this.h = [S.at(a, k), S.at(b, k), S.at(k, a), S.at(k, b), S.at(k, k)]; }
    current(S) { return S.x[this.b]; }
    load(S) {
        const [a, b] = this.n, k = this.b, i = S.x[k], h = this.h;
        put(S, a, i); put(S, b, -i); put(S, k, S.x[a]); put(S, k, -S.x[b]);
        S.g[h[0]] += 1; S.g[h[1]] -= 1; S.g[h[2]] += 1; S.g[h[3]] -= 1;
        S.q[k] -= this.l * i; S.c[h[4]] -= this.l;
    }
    book(S) { return { loss: 0, supply: 0, held: 0.5 * this.l * S.x[this.b] ** 2 }; }
}

/** Two inductors coupled by k. */
export class Coupling extends Device {
    constructor(name, one, two, k) { super(name, []); this.pair = [one, two]; this.k = k; if (!(Math.abs(k) <= 1)) fail('input', `${name}: a coupling of ${k}`, { component: name }); }
    setup(S, find) { const [a, b] = this.pair.map((n) => find(n, Inductor, this)); this.m = this.k * Math.sqrt(a.l * b.l); this.i = a.b; this.j = b.b; this.h = [S.at(a.b, b.b), S.at(b.b, a.b)]; }
    load(S) { S.q[this.i] -= this.m * S.x[this.j]; S.q[this.j] -= this.m * S.x[this.i]; S.c[this.h[0]] -= this.m; S.c[this.h[1]] -= this.m; }
    info(S) { return { v: 0, i: 0, p: 0, m: this.m, held: this.m * S.x[this.i] * S.x[this.j] }; }
    book(S) { return { loss: 0, supply: 0, held: this.m * S.x[this.i] * S.x[this.j] }; }
}

// --- sources ------------------------------------------------------------------------------

/**
 * What a source does in time: { dc, ac: [size, degrees], wave }, wave one of
 *   { pulse: [low, high, delay, rise, fall, width, period] }
 *   { sin: [offset, amplitude, hertz, delay, damping, degrees] }
 *   { exp: [first, second, delay, tau, delay2, tau2] }
 *   { pwl: [[t, v], ...] }   { of: (t) => v, corners: [t, ...] }
 */
export function waveform(o, name) {
    const spec = typeof o === 'number' ? { dc: o } : typeof o === 'function' ? { wave: { of: o } } : o, w = spec.wave || (['pulse', 'sin', 'exp', 'pwl', 'of'].some((k) => k in spec) ? spec : null), ac = spec.ac === undefined ? [0, 0] : [spec.ac].flat();
    let of = null, corners = () => [];
    if (w && w.pulse) {
        const [a, b, td = 0, tr0 = 0, tf0 = 0, pw = Infinity, per = Infinity] = w.pulse, least = Math.min(pw, per) < Infinity ? Math.min(pw, per) * 1e-3 : 1e-9, tr = tr0 || least, tf = tf0 || least;
        of = (t) => { let s = t - td; if (s < 0) return a; if (per < Infinity) s -= per * Math.floor(s / per); return s < tr ? a + ((b - a) * s) / tr : s < tr + pw ? b : s < tr + pw + tf ? b + ((a - b) * (s - tr - pw)) / tf : a; };
        corners = (end) => { const out = []; for (let k = 0; td + (k ? k * per : 0) < end && out.length < 400000; k++) { const t = td + (k ? k * per : 0); out.push(t, t + tr, t + tr + pw, t + tr + pw + tf); if (per === Infinity) break; } return out; };
    } else if (w && w.sin) {
        const [v0, va, f, td = 0, th = 0, deg = 0] = w.sin, ph = (deg * Math.PI) / 180;
        of = (t) => v0 + va * (t < td ? Math.sin(ph) : Math.exp(-(t - td) * th) * Math.sin(2 * Math.PI * f * (t - td) + ph));
        corners = () => (td ? [td] : []);
        of.fastest = 1 / f;
    } else if (w && w.exp) {
        const [a, b, t1 = 0, tau1 = 1e-9, t2 = Infinity, tau2 = tau1] = w.exp;
        of = (t) => (t < t1 ? a : a + (b - a) * (1 - Math.exp(-(t - t1) / tau1)) - (t < t2 ? 0 : (b - a) * (1 - Math.exp(-(t - t2) / tau2))));
        corners = () => [t1, t2];
    } else if (w && w.pwl) {
        const P = w.pwl;
        P.forEach((p, i) => { if (i && !(p[0] > P[i - 1][0])) fail('input', `${name}: the times of a pwl must rise`, { component: name }); });
        of = (t) => { if (t <= P[0][0]) return P[0][1]; let a = 0, b = P.length - 1; if (t >= P[b][0]) return P[b][1]; while (b - a > 1) { const m = (a + b) >> 1; if (P[m][0] <= t) a = m; else b = m; } return P[a][1] + ((P[b][1] - P[a][1]) * (t - P[a][0])) / (P[b][0] - P[a][0]); };
        corners = () => P.map((p) => p[0]);
    } else if (w && w.of) { of = w.of; corners = () => w.corners || []; }
    return { dc: spec.dc ?? (of ? of(0) : 0), ac: [ac[0] || 0, ac[1] || 0], of, corners };
}

export class VoltageSource extends Device {
    constructor(name, a, b, value) { super(name, [a, b]); this.w = waveform(value, name); this.branches = ['']; }
    setup(S) { const [a, b] = this.n, k = this.b; this.h = [S.at(a, k), S.at(b, k), S.at(k, a), S.at(k, b)]; }
    value(S) { return S.scale * (S.time === null || !this.w.of ? this.w.dc : this.w.of(S.time)); }
    corners(end) { return this.w.corners(end); }
    current(S) { return S.x[this.b]; }
    load(S) {
        const [a, b] = this.n, k = this.b, h = this.h, i = S.x[k];
        put(S, a, i); put(S, b, -i); put(S, k, S.x[a]); put(S, k, -S.x[b]); put(S, k, -this.value(S));
        S.g[h[0]] += 1; S.g[h[1]] -= 1; S.g[h[2]] += 1; S.g[h[3]] -= 1;
    }
    ac(R, I, size = this.w.ac[0], deg = this.w.ac[1]) { const p = (deg * Math.PI) / 180; R[this.b] += size * Math.cos(p); I[this.b] += size * Math.sin(p); }
    book(S) { return { loss: 0, supply: -this.info(S).p, held: 0 }; }
}

/** Its current goes from a, through it, to b. */
export class CurrentSource extends Device {
    constructor(name, a, b, value) { super(name, [a, b]); this.w = waveform(value, name); }
    value(S) { return S.scale * (S.time === null || !this.w.of ? this.w.dc : this.w.of(S.time)); }
    corners(end) { return this.w.corners(end); }
    current(S) { return this.value(S); }
    load(S) { const i = this.value(S); put(S, this.n[0], i); put(S, this.n[1], -i); }
    ac(R, I, size = this.w.ac[0], deg = this.w.ac[1]) { const p = (deg * Math.PI) / 180, [a, b] = this.n; R[a] -= size * Math.cos(p); I[a] -= size * Math.sin(p); R[b] += size * Math.cos(p); I[b] += size * Math.sin(p); }
    book(S) { return { loss: 0, supply: -this.info(S).p, held: 0 }; }
}

/** Controlled sources: kind 'E' (V by V), 'G' (I by V), 'F' (I by I) or 'H' (V by I); by two nodes or a voltage source's name. */
export class Controlled extends Device {
    constructor(name, kind, a, b, by, gain) { super(name, kind === 'E' || kind === 'G' ? [a, b, ...by] : [a, b]); this.kind = kind; this.by = by; this.gain = gain; if (kind === 'E' || kind === 'H') this.branches = ['']; if (!Number.isFinite(gain)) fail('input', `${name}: a gain of ${gain}`, { component: name }); }
    setup(S, find) {
        const [a, b, c, d] = this.n, k = this.b;
        if (this.kind === 'F' || this.kind === 'H') this.k = find(this.by, null, this).b;
        if (this.branches.length) this.h = [S.at(a, k), S.at(b, k), S.at(k, a), S.at(k, b)];
        if (this.kind === 'E') this.hc = [S.at(k, c), S.at(k, d)]; else if (this.kind === 'H') this.hc = [S.at(k, this.k)]; else if (this.kind === 'G') this.hc = quad(S, a, b, c, d); else this.hc = [S.at(a, this.k), S.at(b, this.k)];
    }
    drive(S) { return this.gain * (this.k !== undefined ? S.x[this.k] : S.x[this.n[2]] - S.x[this.n[3]]); }
    current(S) { return this.branches.length ? S.x[this.b] : this.drive(S); }
    load(S) {
        const [a, b] = this.n, i = this.current(S), k = this.b, h = this.h, hc = this.hc, A = this.gain;
        put(S, a, i); put(S, b, -i);
        if (h) { put(S, k, S.x[a]); put(S, k, -S.x[b]); put(S, k, -this.drive(S)); S.g[h[0]] += 1; S.g[h[1]] -= 1; S.g[h[2]] += 1; S.g[h[3]] -= 1; }
        if (this.kind === 'E') { S.g[hc[0]] -= A; S.g[hc[1]] += A; } else if (this.kind === 'H') S.g[hc[0]] -= A; else if (this.kind === 'G') stamp(S.g, hc, A); else { S.g[hc[0]] += A; S.g[hc[1]] -= A; }
    }
    book(S) { return { loss: 0, supply: -this.info(S).p, held: 0 }; }
}

/** A resistance that goes from roff to ron as the control voltage passes vt, smoothly over vh either way. */
export class Switch extends Device {
    constructor(name, a, b, c, d, { vt = 0.5, vh = 0.05, ron = 1, roff = 1e9 } = {}) { super(name, [a, b, c, d]); Object.assign(this, { vt, vh: Math.max(Math.abs(vh), 1e-3), ron, roff }); }
    setup(S) { const [a, b, c, d] = this.n; this.h = quad(S, a, b); this.hc = quad(S, a, b, c, d); }
    conductance(S) { const u = Math.max(-1, Math.min(1, (S.x[this.n[2]] - S.x[this.n[3]] - this.vt) / this.vh)), lo = Math.log(1 / this.roff), hi = Math.log(1 / this.ron), g = Math.exp((lo + hi) / 2 + ((hi - lo) / 4) * (3 * u - u ** 3)); return [g, Math.abs(u) < 1 ? (g * ((hi - lo) / 4) * 3 * (1 - u * u)) / this.vh : 0]; }
    current(S) { return this.conductance(S)[0] * (S.x[this.n[0]] - S.x[this.n[1]]); }
    load(S) { const [g, d] = this.conductance(S), v = S.x[this.n[0]] - S.x[this.n[1]]; put(S, this.n[0], g * v); put(S, this.n[1], -g * v); stamp(S.g, this.h, g); stamp(S.g, this.hc, d * v); }
    noise(S) { return [{ what: 'thermal', a: this.n[0], b: this.n[1], psd: () => 4 * K * S.T * this.conductance(S)[0] }]; }
}

// --- semiconductors ---------------------------------------------------------------------------

const DIODE = { is: 1e-14, n: 1, rs: 0, cjo: 0, vj: 1, m: 0.5, tt: 0, bv: Infinity, ibv: 1e-3, eg: 1.11, xti: 3, kf: 0, af: 1, fc: 0.5 };

/** The junction diode. `rs` is a resistor of its own, put in by the circuit. */
export class Diode extends Device {
    constructor(name, a, b, model = {}, area = 1) { super(name, [a, b]); this.p = { ...DIODE, ...model }; this.area = area; }
    setup(S) { const p = this.p; this.h = quad(S, ...this.n); this.vt = (p.n * K * S.T) / Q; this.is = this.area * warm(p.is, S.T, S.Tnom, p.n, p.eg, p.xti); this.crit = critical(this.vt, this.is); this.last = 0; }
    reset() { this.last = this.crit; }
    at(v, gmin) {
        const { p, vt, is } = this;
        let i = is * (expl(v / vt) - 1) + gmin * v, g = (is / vt) * dexpl(v / vt) + gmin;
        if (p.bv < Infinity) { const u = -(v + p.bv) / vt, ib = p.ibv * this.area; i -= ib * expl(u); g += (ib / vt) * dexpl(u); }
        const [qj, cj] = depletion(v, p.cjo * this.area, p.vj, p.m, p.fc);
        return { i, g, q: qj + p.tt * i, c: cj + p.tt * g };
    }
    load(S) {
        const [a, b] = this.n, v = S.x[a] - S.x[b];
        let u = v;
        if (this.p.bv < Infinity && v < -this.p.bv + 10 * this.vt) u = -(calm(-(v + this.p.bv), -(this.last + this.p.bv), this.vt, this.crit) + this.p.bv); else u = calm(v, this.last, this.vt, this.crit);
        this.last = u;
        if (Math.abs(u - v) > 1e-9 + 1e-6 * Math.abs(v)) S.limited = true;
        const d = this.at(u, S.gmin), i = d.i + d.g * (v - u), q = d.q + d.c * (v - u);
        put(S, a, i); put(S, b, -i); S.q[a] += q; S.q[b] -= q;
        stamp(S.g, this.h, d.g); stamp(S.c, this.h, d.c);
    }
    current(S) { return this.at(S.x[this.n[0]] - S.x[this.n[1]], S.gmin).i; }
    info(S) { const v = S.x[this.n[0]] - S.x[this.n[1]], d = this.at(v, S.gmin); return { v, i: d.i, p: v * d.i, g: d.g, c: d.c }; }
    noise(S) { const i = Math.abs(this.current(S)), { kf, af } = this.p, [a, b] = this.n, out = [{ what: 'shot', a, b, psd: () => 2 * Q * i }]; if (kf) out.push({ what: 'flicker', a, b, psd: (f) => (kf * i ** af) / f }); return out; }
    book(S) { return { loss: this.info(S).p, supply: 0, held: this.p.cjo || this.p.tt ? null : 0 }; }
}

const BJT = { is: 1e-16, bf: 100, br: 1, nf: 1, nr: 1, vaf: Infinity, var: Infinity, ikf: Infinity, ikr: Infinity, ise: 0, ne: 1.5, isc: 0, nc: 2, rb: 0, rc: 0, re: 0, cje: 0, vje: 0.75, mje: 0.33, cjc: 0, vjc: 0.75, mjc: 0.33, tf: 0, tr: 0, eg: 1.11, xti: 3, xtb: 0, kf: 0, af: 1, fc: 0.5 };

/** The bipolar transistor of Gummel and Poon, with Early effect, high injection and leakage. Nodes c, b, e; type 1 npn, -1 pnp. */
export class Bipolar extends Device {
    constructor(name, c, b, e, type, model = {}, area = 1) { super(name, [c, b, e]); this.p = { ...BJT, ...model }; this.type = type; this.area = area; }
    setup(S) {
        const p = this.p, A = this.area, T = S.T, r = T / S.Tnom;
        this.hs = this.n.map((i) => this.n.map((j) => S.at(i, j)));
        this.vt = (K * T) / Q; this.is = A * warm(p.is, T, S.Tnom, 1, p.eg, p.xti);
        this.ise = p.ise ? A * warm(p.ise, T, S.Tnom, p.ne, p.eg, p.xti) * r ** -p.xtb : 0; this.isc = p.isc ? A * warm(p.isc, T, S.Tnom, p.nc, p.eg, p.xti) * r ** -p.xtb : 0;
        this.bf = p.bf * r ** p.xtb; this.br = p.br * r ** p.xtb; this.ikf = p.ikf * A; this.ikr = p.ikr * A;
        this.crit = critical(this.vt, this.is); this.last = [0, 0];
    }
    reset() { this.last = [this.crit, 0]; }
    at(vbe, vbc, gmin) {
        const { p, vt, is } = this, junction = (i0, v, n) => (i0 ? [i0 * (expl(v / (n * vt)) - 1), (i0 / (n * vt)) * dexpl(v / (n * vt))] : [0, 0]);
        const [f, gf] = junction(is, vbe, p.nf), [r, gr] = junction(is, vbc, p.nr), [le, gle] = junction(this.ise, vbe, p.ne), [lc, glc] = junction(this.isc, vbc, p.nc);
        const q1 = 1 / Math.max(1e-3, 1 - vbc / p.vaf - vbe / p.var), q2 = f / this.ikf + r / this.ikr, sq = Math.sqrt(Math.max(1e-6, 1 + 4 * q2)), qb = (q1 * (1 + sq)) / 2;
        const qbE = ((q1 * q1) / p.var) * ((1 + sq) / 2) + (q1 * gf) / this.ikf / sq, qbC = ((q1 * q1) / p.vaf) * ((1 + sq) / 2) + (q1 * gr) / this.ikr / sq;
        const it = (f - r) / qb, itE = (gf - it * qbE) / qb, itC = (-gr - it * qbC) / qb;
        const ib = f / this.bf + le + r / this.br + lc + gmin * (vbe + vbc), ibE = gf / this.bf + gle + gmin, ibC = gr / this.br + glc + gmin;
        const ic = it - r / this.br - lc - gmin * vbc, icE = itE, icC = itC - gr / this.br - glc - gmin;
        const [je, cje] = depletion(vbe, p.cje * this.area, p.vje, p.mje, p.fc), [jc, cjc] = depletion(vbc, p.cjc * this.area, p.vjc, p.mjc, p.fc);
        return { ic, icE, icC, ib, ibE, ibC, qe: je + (p.tf * f) / qb, qeE: cje + (p.tf * (gf - (f * qbE) / qb)) / qb, qeC: (-p.tf * f * qbC) / qb / qb, qc: jc + p.tr * r, qcC: cjc + p.tr * gr };
    }
    load(S) {
        const [c, b, e] = this.n, t = this.type, vbe = t * (S.x[b] - S.x[e]), vbc = t * (S.x[b] - S.x[c]), ue = calm(vbe, this.last[0], this.vt, this.crit), uc = calm(vbc, this.last[1], this.vt, this.crit), de = vbe - ue, dc = vbc - uc;
        this.last = [ue, uc];
        if (Math.abs(de) + Math.abs(dc) > 1e-9 + 1e-6 * (Math.abs(vbe) + Math.abs(vbc))) S.limited = true;
        const d = this.at(ue, uc, S.gmin), ic = d.ic + d.icE * de + d.icC * dc, ib = d.ib + d.ibE * de + d.ibC * dc, qe = d.qe + d.qeE * de + d.qeC * dc, qc = d.qc + d.qcC * dc;
        put(S, c, t * ic); put(S, b, t * ib); put(S, e, -t * (ic + ib));
        S.q[c] -= t * qc; S.q[b] += t * (qe + qc); S.q[e] -= t * qe;
        // By rows c, b, e; the slopes by vbe and vbc become slopes by the three nodes.
        const row = (m, h, byE, byC) => { m[h[0]] -= byC; m[h[1]] += byE + byC; m[h[2]] -= byE; }, H = this.hs;
        row(S.g, H[0], d.icE, d.icC); row(S.g, H[1], d.ibE, d.ibC); row(S.g, H[2], -d.icE - d.ibE, -d.icC - d.ibC);
        row(S.c, H[0], 0, -d.qcC); row(S.c, H[1], d.qeE, d.qeC + d.qcC); row(S.c, H[2], -d.qeE, -d.qeC);
    }
    info(S) {
        const [c, b, e] = this.n, t = this.type, vbe = t * (S.x[b] - S.x[e]), vbc = t * (S.x[b] - S.x[c]), d = this.at(vbe, vbc, S.gmin);
        return { ic: t * d.ic, ib: t * d.ib, ie: -t * (d.ic + d.ib), vbe: t * vbe, vce: S.x[c] - S.x[e], p: d.ic * (vbe - vbc) + d.ib * vbe, i: t * d.ic, v: S.x[c] - S.x[e], gm: d.icE + d.icC, rpi: 1 / (d.ibE + d.ibC), ro: -1 / d.icC, region: vbe > 0.4 ? (vbc > 0.4 ? 'saturated' : 'active') : vbc > 0.4 ? 'reverse' : 'off' };
    }
    noise(S) { const d = this.info(S), [c, b, e] = this.n, { kf, af } = this.p, out = [{ what: 'collector shot', a: c, b: e, psd: () => 2 * Q * Math.abs(d.ic) }, { what: 'base shot', a: b, b: e, psd: () => 2 * Q * Math.abs(d.ib) }]; if (kf) out.push({ what: 'flicker', a: b, b: e, psd: (f) => (kf * Math.abs(d.ib) ** af) / f }); return out; }
    book(S) { const p = this.p; return { loss: this.info(S).p, supply: 0, held: p.cje || p.cjc || p.tf || p.tr ? null : 0 }; }
}

const MOS = { vto: 0, kp: 2e-5, gamma: 0, phi: 0.6, lambda: 0, is: 1e-14, rd: 0, rs: 0, tox: 0, cox: 0, cgso: 0, cgdo: 0, cgbo: 0, cbd: 0, cbs: 0, pb: 0.8, mj: 0.5, ld: 0, kf: 0, af: 1, fc: 0.5 };

/**
 * The square-law MOSFET (SPICE's level 1) with body effect and channel-length
 * modulation. Nodes d, g, s, b; type 1 n-channel, -1 p-channel. Its gate has
 * constant capacitances: two thirds of the oxide's to the source, and the
 * overlaps.
 */
export class Mosfet extends Device {
    constructor(name, d, g, s, b, type, model = {}, { w = 1e-4, l = 1e-4, m = 1 } = {}) { super(name, [d, g, s, b]); this.p = { ...MOS, ...model }; this.type = type; this.w = w * m; this.l = l; }
    setup(S) {
        const p = this.p, [d, g, s, b] = this.n, L = this.l - 2 * p.ld;
        if (!(L > 0)) fail('input', `${this.name}: no channel is left of a length of ${show(this.l)}`, { component: this.name });
        this.hs = [d, s].map((i) => this.n.map((j) => S.at(i, j))); this.hd = quad(S, b, d); this.hb = quad(S, b, s);
        this.beta = (p.kp * this.w) / L; this.vt = (K * S.T) / Q; this.crit = critical(this.vt, p.is); this.last = [0, 0]; this.cox = p.cox || (p.tox ? 3.4531e-11 / p.tox : 0);
        this.caps = [[g, s, (2 / 3) * this.cox * this.w * L + p.cgso * this.w], [g, d, p.cgdo * this.w], [g, b, p.cgbo * L]].filter((c) => c[2] > 0).map(([i, j, c]) => ({ i, j, c, h: quad(S, i, j) }));
    }
    reset() { this.last = [0, 0]; }
    /** In the n-channel sense with vds >= 0: current and its slopes by vgs, vds, vbs. */
    channel(vgs, vds, vbs) {
        const p = this.p, root = Math.sqrt(p.phi), sq = vbs <= 0 ? Math.sqrt(p.phi - vbs) : Math.max(0, root - vbs / (2 * root)), dsq = vbs <= 0 ? -0.5 / sq : sq > 0 ? -0.5 / root : 0;
        const vth = this.type * p.vto + p.gamma * (sq - root), von = vgs - vth, B = this.beta, k = 1 + p.lambda * vds;
        if (von <= 0) return { i: 0, gm: 0, gds: 0, gmb: 0, vth, region: 'off' };
        const flat = vds >= von, i = flat ? (B / 2) * von * von * k : B * vds * (von - vds / 2) * k, gm = flat ? B * von * k : B * vds * k, gds = flat ? (B / 2) * von * von * p.lambda : B * (von - vds) * k + B * vds * (von - vds / 2) * p.lambda;
        return { i, gm, gds, gmb: -gm * p.gamma * dsq, vth, region: flat ? 'saturated' : 'triode' };
    }
    /** As it stands: `flip` where the drain is acting as the source. */
    at(S) { const [d, g, s, b] = this.n, t = this.type, flip = t * (S.x[d] - S.x[s]) < 0, D = flip ? s : d, O = flip ? d : s; return { flip, D, O, ...this.channel(t * (S.x[g] - S.x[O]), t * (S.x[D] - S.x[O]), t * (S.x[b] - S.x[O])) }; }
    load(S) {
        const [d, , s, b] = this.n, t = this.type, c = this.at(S), sign = c.flip ? -1 : 1, i = sign * t * c.i, g = S.g, H = this.hs, iD = c.flip ? 2 : 0, iO = c.flip ? 0 : 2;
        put(S, d, i); put(S, s, -i);
        for (const [h, w] of [[H[0], sign], [H[1], -sign]]) { g[h[1]] += w * c.gm; g[h[iD]] += w * c.gds; g[h[3]] += w * c.gmb; g[h[iO]] -= w * (c.gm + c.gds + c.gmb); }
        const leak = S.gmin * (S.x[d] - S.x[s]);
        put(S, d, leak); put(S, s, -leak); g[H[0][0]] += S.gmin; g[H[0][2]] -= S.gmin; g[H[1][0]] -= S.gmin; g[H[1][2]] += S.gmin;
        [[d, this.hd, this.p.cbd], [s, this.hb, this.p.cbs]].forEach(([e, h, cj], k) => {
            const v = t * (S.x[b] - S.x[e]), u = calm(v, this.last[k], this.vt, this.crit), is = this.p.is;
            this.last[k] = u;
            if (Math.abs(u - v) > 1e-9 + 1e-6 * Math.abs(v)) S.limited = true;
            const gj = (is / this.vt) * dexpl(u / this.vt) + S.gmin, ij = is * (expl(u / this.vt) - 1) + S.gmin * u + gj * (v - u), [q, cap] = depletion(u, cj, this.p.pb, this.p.mj, this.p.fc);
            put(S, b, t * ij); put(S, e, -t * ij); stamp(g, h, gj);
            if (cj) { const qq = t * (q + cap * (v - u)); S.q[b] += qq; S.q[e] -= qq; stamp(S.c, h, cap); }
        });
        for (const C of this.caps) { const q = C.c * (S.x[C.i] - S.x[C.j]); S.q[C.i] += q; S.q[C.j] -= q; stamp(S.c, C.h, C.c); }
    }
    info(S) { const [d, g, s] = this.n, c = this.at(S), i = this.type * (c.flip ? -1 : 1) * c.i; return { id: i, i, vgs: S.x[g] - S.x[s], vds: S.x[d] - S.x[s], v: S.x[d] - S.x[s], vth: this.type * c.vth, gm: c.gm, gds: c.gds, gmb: c.gmb, p: i * (S.x[d] - S.x[s]), region: c.region }; }
    noise(S) { const c = this.at(S), { kf, af } = this.p, [d, , s] = this.n, out = [{ what: 'channel', a: d, b: s, psd: () => (8 / 3) * K * S.T * c.gm }]; if (kf && this.cox) out.push({ what: 'flicker', a: d, b: s, psd: (f) => (kf * c.i ** af) / (this.cox * this.l * this.l * f) }); return out; }
    book(S) { return { loss: this.info(S).p, supply: 0, held: this.caps.length || this.p.cbd || this.p.cbs ? null : 0 }; }
}

// --- the operational amplifier and the line -------------------------------------------------------

const OPAMP = { a0: 1e5, gbw: 1e6, rin: 1e12, rout: 0, vmax: 15, vmin: -15, sr: Infinity, en: 0, in: 0 };

/**
 * One pole at gbw / a0, an output that stops at vmax and vmin, and a slew rate.
 * Nodes in+, in-, out. `en` and `in` are its input noise densities, in V and A
 * a root hertz.
 */
export class OpAmp extends Device {
    constructor(name, p, n, o, model = {}) { super(name, [p, n, o]); this.p = { ...OPAMP, ...model }; this.branches = ['', '#inner']; if (!(this.p.vmax > this.p.vmin)) fail('input', `${name}: vmax is not above vmin`, { component: name }); }
    setup(S) { const [p, n, o] = this.n, k = this.b, a = this.b + 1; this.h = [S.at(o, k), S.at(k, o), S.at(k, a), S.at(k, k), S.at(a, a), S.at(a, p), S.at(a, n)]; this.hi = quad(S, p, n); this.wp = (2 * Math.PI * this.p.gbw) / this.p.a0; this.vs = this.p.sr / (2 * Math.PI * this.p.gbw); this.soft = Math.min(0.01, (this.p.vmax - this.p.vmin) / 100); this.last = 0; }
    reset() { this.last = 0; }
    current(S) { return S.x[this.b]; }
    load(S) {
        const { p: m, h, soft: w } = this, [p, n, o] = this.n, k = this.b, a = k + 1, v = S.x[a], i = S.x[k], vd = S.x[p] - S.x[n], ii = vd / m.rin;
        put(S, p, ii); put(S, n, -ii); stamp(S.g, this.hi, 1 / m.rin);
        put(S, o, i); S.g[h[0]] += 1;
        put(S, k, S.x[o]); put(S, k, -v); put(S, k, -m.rout * i); S.g[h[1]] += 1; S.g[h[2]] -= 1; S.g[h[3]] -= m.rout;
        // Past the rails a steep exponential takes what the input would add.
        let u = v;
        if (v > m.vmax) u = m.vmax + calm(v - m.vmax, Math.max(this.last - m.vmax, w), w, w); else if (v < m.vmin) u = m.vmin - calm(m.vmin - v, Math.max(m.vmin - this.last, w), w, w);
        this.last = u;
        if (Math.abs(u - v) > 1e-9 + 1e-6 * Math.abs(v)) S.limited = true;
        const up = m.a0 * w * expl((u - m.vmax) / w), dn = m.a0 * w * expl((m.vmin - u) / w), slope = (up + dn) / w, hold = up - dn + slope * (v - u);
        const s = this.vs < Infinity ? Math.tanh(vd / this.vs) : 0, e = this.vs < Infinity ? this.vs * s : vd, de = this.vs < Infinity ? 1 - s * s : 1;
        // Divided by the gain, so the row is in volts at the input.
        put(S, a, v / m.a0); put(S, a, hold / m.a0); put(S, a, -e);
        S.g[h[4]] += (1 + slope) / m.a0; S.g[h[5]] -= de; S.g[h[6]] += de;
        S.q[a] += v / (this.wp * m.a0); S.c[h[4]] += 1 / (this.wp * m.a0);
    }
    info(S) { const [p, n, o] = this.n, v = S.x[o], i = S.x[this.b]; return { v, i, p: v * i, vd: S.x[p] - S.x[n], region: S.x[this.b + 1] > this.p.vmax - 0.05 ? 'at its upper rail' : S.x[this.b + 1] < this.p.vmin + 0.05 ? 'at its lower rail' : 'linear' }; }
    noise() { const [p, n] = this.n, a = this.b + 1, g = S0, out = []; if (this.p.en) out.push({ what: 'input voltage', a, b: g, psd: () => this.p.en ** 2 }); if (this.p.in) for (const e of [p, n]) out.push({ what: 'input current', a: e, b: g, psd: () => this.p.in ** 2 }); return out; }
    book(S) { return { loss: (S.x[this.n[0]] - S.x[this.n[1]]) ** 2 / this.p.rin, supply: -this.info(S).p, held: 0 }; }
}
/** Stands for ground in a noise source's ends. */
export const S0 = -1;

/** A line without loss: impedance z0, delay td. Nodes a1, b1, a2, b2. */
export class Line extends Device {
    constructor(name, a, b, c, d, z0, td) { super(name, [a, b, c, d]); this.z0 = z0; this.td = td; this.branches = ['#1', '#2']; if (!(z0 > 0 && td > 0)) fail('input', `${name}: needs z0 and td above zero`, { component: name }); }
    setup(S) { const [a, b, c, d] = this.n, k = this.b, j = k + 1; this.h = [S.at(a, k), S.at(b, k), S.at(c, j), S.at(d, j), S.at(k, a), S.at(k, b), S.at(k, k), S.at(j, c), S.at(j, d), S.at(j, j), S.at(k, c), S.at(k, d), S.at(j, k)]; this.past = []; }
    /** Into its near end. */
    current(S) { return S.x[this.b]; }
    /** The waves sent v + z0 i from each end, at a time gone by. */
    sent(t) {
        const P = this.past;
        if (!P.length || t <= P[0][0]) return P.length ? P[0] : [t, 0, 0];
        let a = 0, b = P.length - 1;
        if (t >= P[b][0]) return P[b];
        while (b - a > 1) { const m = (a + b) >> 1; if (P[m][0] <= t) a = m; else b = m; }
        const s = (t - P[a][0]) / (P[b][0] - P[a][0]);
        return [t, P[a][1] + s * (P[b][1] - P[a][1]), P[a][2] + s * (P[b][2] - P[a][2])];
    }
    load(S) {
        const [a, b, c, d] = this.n, k = this.b, j = k + 1, x = S.x, g = S.g, h = this.h, z = this.z0, v1 = x[a] - x[b], v2 = x[c] - x[d];
        put(S, a, x[k]); put(S, b, -x[k]); put(S, c, x[j]); put(S, d, -x[j]);
        g[h[0]] += 1; g[h[1]] -= 1; g[h[2]] += 1; g[h[3]] -= 1;
        if (S.dc) { put(S, k, v1); put(S, k, -v2); put(S, j, z * x[k]); put(S, j, z * x[j]); g[h[4]] += 1; g[h[5]] -= 1; g[h[10]] -= 1; g[h[11]] += 1; g[h[12]] += z; g[h[9]] += z; return; }
        const e = this.sent(S.time - this.td);
        put(S, k, v1); put(S, k, -z * x[k]); put(S, k, -e[2]); put(S, j, v2); put(S, j, -z * x[j]); put(S, j, -e[1]);
        g[h[4]] += 1; g[h[5]] -= 1; g[h[6]] -= z; g[h[7]] += 1; g[h[8]] -= 1; g[h[9]] -= z;
    }
    accept(S, first) { const [a, b, c, d] = this.n, x = S.x; if (first) this.past = []; const P = this.past; P.push([S.time, x[a] - x[b] + this.z0 * x[this.b], x[c] - x[d] + this.z0 * x[this.b + 1]]); if (P.length > 64 && P[P.length >> 1][0] < S.time - 2 * this.td) P.splice(0, P.length >> 2); }
    /** At a frequency the delay is a turn: its rows are written whole, as [row, column, re, im]. */
    atFrequency(w) {
        const [a, b, c, d] = this.n, k = this.b, j = k + 1, z = this.z0, cs = Math.cos(w * this.td), sn = -Math.sin(w * this.td), out = [];
        for (const [r, p, m, i, P, M, I] of [[k, a, b, k, c, d, j], [j, c, d, j, a, b, k]]) out.push([r, p, 1, 0], [r, m, -1, 0], [r, i, -z, 0], [r, P, -cs, -sn], [r, M, cs, sn], [r, I, -z * cs, -z * sn]);
        return out;
    }
    book() { return { loss: 0, supply: 0, held: null }; }
}
