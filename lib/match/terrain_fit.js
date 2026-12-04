// terrain_fit.js — terrain.bk's knobs fitted to a real landscape's statistics.
//
// Both the real tile and the generator are measured the same way on the GPU
// (terrain.bk's features + histogram kernels): heights, slopes over 1, 4 and
// 16 cells and curvature over 1 and 4, soft-binned; and the mean outer product
// of the slope over 4 cells, which says which way the land runs. The loss is
// the squared difference of the histograms plus that of the tensor's
// anisotropy. Its gradient over the knobs: the loss's slope per bin, carried
// to each cell's height by terrain.bk's hand-written adjoint, then through
// the generator by brokernel's knob AD (cell_loss = adjoint x height).
import { knobFitter, scouting } from "/lib/fit.js";
import { loadRegion } from "/lib/match/dem.js";

export const N = 448, LEVEL = 3;        // the fitting grid: level 3 of the pyramid, some 220 m a cell
export const NSC = 3, NCV = 2, FS = 6, QS = 15;
export const NH = 24, NS = 14, NC = 16, NR = 16, NRT = 2;
export const NSH = 16, SH_REACH = [4, 12];
export const OR = NH + NSC * NS + NCV * NC, OSH = OR + NRT * NR, NB = OSH + SH_REACH.length * NSH, PH = 12;
export const SCALES = [1, 4, 16];
export const KNOBS = ['BASE', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'R0', 'R1', 'R2', 'V0', 'V1', 'PEAK', 'STEP', 'TERR', 'SEA', 'WARP', 'ANG', 'GRAIN', 'G0', 'G1', 'GS', 'C0', 'C1', 'C2', 'C3'];

const amp = { log: true, min: 1e-4, max: 6 };
const SPEC = {
    BASE: { min: -2, max: 9, lr: 0.05 },
    A0: amp, A1: amp, A2: amp, A3: amp, A4: amp, A5: amp,
    R0: amp, R1: amp, R2: amp, V0: amp, V1: amp, PEAK: amp,
    STEP: { log: true, min: 0.02, max: 1.5, lr: 0.02 },
    TERR: { min: 0, max: 1, lr: 0.02 },
    SEA: { min: -3, max: 6, lr: 0.01 },
    WARP: { min: 0, max: 0.5, lr: 0.01 },
    ANG: { min: -4, max: 4, lr: 0.05 },
    GRAIN: { log: true, min: 0.33, max: 3, lr: 0.03 },
    G0: amp, G1: amp, GS: { log: true, min: 0.05, max: 50, lr: 0.03 },
    C0: amp, C1: amp, C2: amp, C3: amp,
};

export async function loadTerrain() {
    return (await fetch('/lib/match/terrain.bk')).text();
}

export function compileTerrain(src) {
    const mod = bro.kernel.compile(src, { file: 'terrain.bk', runtimeKnobs: true });
    const k = (n) => mod.kernel(n);
    return {
        mod, src, hand: { ...mod.knobs },
        heights: k('heights'), window: k('window'), detailWindow: k('detail_window'), features: k('features'), histogram: k('histogram'),
        adjointLocal: k('adjoint_local'), adjoint: k('adjoint'),
    };
}

const CELLS = N * N;
const COUNTED = (N - 32) * (N - 32);

function buffers() {
    return {
        H: bro.kernel.createBuffer(CELLS * 4), F: bro.kernel.createBuffer(CELLS * FS * 4), hist: bro.kernel.createBuffer((NB + 3) * 4),
        Q: bro.kernel.createBuffer(CELLS * QS * 4), A: bro.kernel.createBuffer(CELLS * 4), P: bro.kernel.createBuffer((PH + NB) * 4),
    };
}

const quantile = (vals, q) => {
    const s = Float32Array.from(vals).sort();
    return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * s.length)))];
};

/** The bins, from the target's own spread. */
export function binsFor(f) {
    const h = [], s = [], a = [], c = [], r = [];
    const ls = (v) => Math.log10(Math.max(v, 1e-6));
    for (let y = 16; y < N - 16; y++) {
        for (let x = 16; x < N - 16; x++) {
            const i = y * N + x;
            h.push(f[i * FS]);
            for (let k = 0; k < NSC; k++) s.push(ls(f[i * FS + 1 + k]));
            for (let k = 0; k < NRT; k++) r.push(ls(f[i * FS + 1 + k]) - ls(f[i * FS + 2 + k]));
            a.push(Math.abs(f[i * FS + 1 + NSC]));
        }
    }
    const cs = Math.max(1e-6, quantile(a, 0.5));
    for (let y = 16; y < N - 16; y++) {
        for (let x = 16; x < N - 16; x++) {
            const i = y * N + x;
            for (let k = 0; k < NCV; k++) c.push(Math.asinh(f[i * FS + 1 + NSC + k] / cs));
        }
    }
    const hl = quantile(h, 0.002), hh = quantile(h, 0.998);
    const sl = quantile(s, 0.005), sh = quantile(s, 0.995);
    const cl = quantile(c, 0.005), ch = quantile(c, 0.995);
    const rl = quantile(r, 0.005), rh = quantile(r, 0.995);
    const padH = 0.08 * (hh - hl) + 0.01, padS = 0.08 * (sh - sl), padC = 0.08 * (ch - cl), padR = 0.15 * (rh - rl);
    return {
        h0: hl - padH, dh: (hh - hl + 2 * padH) / NH, l0: sl - padS, dl: (sh - sl + 2 * padS) / NS,
        c0: cl - padC, dc: (ch - cl + 2 * padC) / NC, cs, r0: rl - padR, dr: (rh - rl + 2 * padR) / NR,
    };
}

function setP(b, bins, weights, dJ) {
    const P = new Float32Array(PH + NB);
    P.set([bins.h0, bins.dh, bins.l0, bins.dl, bins.c0, bins.dc, bins.cs, bins.r0, 0, 0, 0, bins.dr]);
    if (dJ) P.set(dJ, 8);
    if (weights) P.set(weights, PH);
    b.P.write(P);
}

/** The anisotropy of a structure tensor: [(Jxx - Jyy) / T, 2 Jxy / T], T its trace. */
export function anisotropy(J) {
    const T = J[0] + J[2] + 1e-12;
    return [(J[0] - J[2]) / T, (2 * J[1]) / T];
}

/** Statistics of the field in b.F: {H, S: [per slope scale], C: [per curvature scale], J: [xx, xy, yy]}. */
function statsOf(t, b, cell) {
    b.hist.write(new Float32Array(NB + 3));
    t.histogram.dispatch(CELLS, b.H, b.F, b.P, N, cell, 1 / COUNTED, b.hist);
    const all = b.hist.read(new Float32Array(NB + 3));
    const c0 = NH + NSC * NS;
    return {
        H: all.slice(0, NH),
        S: SCALES.map((_, k) => all.slice(NH + k * NS, NH + (k + 1) * NS)),
        C: [0, 1].map((k) => all.slice(c0 + k * NC, c0 + (k + 1) * NC)),
        R: [0, 1].map((k) => all.slice(OR + k * NR, OR + (k + 1) * NR)),
        Sh: SH_REACH.map((_, k) => all.slice(OSH + k * NSH, OSH + (k + 1) * NSH)),
        J: Array.from(all.slice(NB, NB + 3)),
    };
}

const LAMBDA_A = 0.05;
/** The loss of a field's statistics against the target's; its slope per bin, and per tensor entry. */
export function lossOf(st, target) {
    let loss = 0;
    const G = new Float32Array(NB);
    const add = (A, T, off, W = 1) => {
        for (let k = 0; k < A.length; k++) {
            const d = A[k] - T[k];
            loss += W * d * d;
            G[off + k] = (2 * W * d) / COUNTED;
        }
    };
    add(st.H, target.H, 0);
    for (let k = 0; k < NSC; k++) add(st.S[k], target.S[k], NH + k * NS);
    for (let k = 0; k < NCV; k++) add(st.C[k], target.C[k], NH + NSC * NS + k * NC);
    for (let k = 0; k < NRT; k++) add(st.R[k], target.R[k], OR + k * NR);
    // The shape index, weighted 5: what tells round from long.
    for (let k = 0; k < SH_REACH.length; k++) add(st.Sh[k], target.Sh[k], OSH + k * NSH, 5);
    // Anisotropy: a = [(xx - yy) / T, 2 xy / T].
    const [xx, xy, yy] = st.J, T = xx + yy + 1e-12;
    const a = anisotropy(st.J), at = anisotropy(target.J);
    const e0 = a[0] - at[0], e1 = a[1] - at[1];
    loss += LAMBDA_A * (e0 * e0 + e1 * e1);
    const da0 = 2 * LAMBDA_A * e0, da1 = 2 * LAMBDA_A * e1;
    // d a0 / d xx = 2 yy / T², d a0 / d yy = -2 xx / T²; d a1 / d xy = 2 / T, d a1 / d xx = d a1 / d yy = -2 xy / T².
    const dxx = da0 * (2 * yy) / (T * T) + da1 * (-2 * xy) / (T * T);
    const dyy = da0 * (-2 * xx) / (T * T) + da1 * (-2 * xy) / (T * T);
    const dxy = da1 * 2 / T;
    // The tensor is a mean over the counted cells: each cell's share is 1 / COUNTED.
    return { loss, G, dJ: [dxx / COUNTED, dxy / COUNTED, dyy / COUNTED] };
}

/** The real tile: its heights, features, bins and statistics. */
export function prepareRegion(t, region) {
    const { cell, heights } = loadRegion(region, LEVEL, N);
    const b = buffers();
    b.H.write(heights);
    t.features.dispatch(CELLS, b.H, N, cell, b.F);
    const field = b.F.read(new Float32Array(CELLS * FS));
    const bins = binsFor(field);
    setP(b, bins);
    return { region, cell, heights, field, bins, stats: statsOf(t, b, cell) };
}

function measure(t, target, knobs, b) {
    t.heights.setKnobs(knobs);
    t.heights.dispatch(CELLS, N, b.H);
    t.features.dispatch(CELLS, b.H, N, target.cell, b.F);
    setP(b, target.bins);
    const stats = statsOf(t, b, target.cell);
    return { ...lossOf(stats, target.stats), stats };
}

/** The generator at some knobs: {loss, stats, field}. */
export function lossAt(t, target, knobs) {
    const b = buffers();
    const m = measure(t, target, knobs, b);
    return { loss: m.loss, stats: m.stats, field: b.F.read(new Float32Array(CELLS * FS)) };
}

function backward(t, target, b, m) {
    setP(b, target.bins, m.G, m.dJ);
    t.adjointLocal.dispatch(CELLS, b.H, b.F, b.P, N, target.cell, b.Q);
    t.adjoint.dispatch(CELLS, b.Q, N, b.A);
}

/** The loss of given heights (n * n, km) and, with `adjoint`, its slope per cell's height. */
export function heightsLoss(t, target, heights, { adjoint = false } = {}) {
    const b = buffers();
    b.H.write(heights);
    t.features.dispatch(CELLS, b.H, N, target.cell, b.F);
    setP(b, target.bins);
    const m = lossOf(statsOf(t, b, target.cell), target.stats);
    if (!adjoint) return { loss: m.loss };
    backward(t, target, b, m);
    return { loss: m.loss, A: b.A.read(new Float32Array(CELLS)) };
}

/** A fit stepped by the caller, as in dem-match: step() → false when done; best {loss, values, field, stats}. */
// The starts a fit scouts (lib/fit.js scouting): the land as written, and
// one leaning on each of its structures, the rest quiet.
const quiet = { R0: 0.02, R1: 0.01, R2: 0.01, V0: 0.01, V1: 0.01, PEAK: 0.01, TERR: 0.0, G0: 0.005, G1: 0.005, C0: 0.005, C1: 0.005, C2: 0.005, C3: 0.005 };
export const STARTS = {
    'as written': {},
    ridges: { ...quiet, R0: 0.4, R1: 0.2, R2: 0.1 },
    valleys: { ...quiet, V0: 0.3, V1: 0.15 },
    peaks: { ...quiet, PEAK: 0.6 },
    terraces: { ...quiet, TERR: 0.7 },
    gullies: { ...quiet, G0: 0.3, G1: 0.15, GS: 0.5 },
    craters: { ...quiet, C0: 0.3, C1: 0.4, C2: 0.15, C3: 0.04 },
};
export const SCOUT_STEPS = 50;
const CRATERS = ['C0', 'C1', 'C2', 'C3'];
const NO_CRATERS = { C0: 0.001, C1: 0.001, C2: 0.001, C3: 0.001 };

// The knobs that are heights: a start's relief scales with them.
const RELIEF = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'R0', 'R1', 'R2', 'V0', 'V1', 'PEAK', 'G0', 'G1', 'C0', 'C1', 'C2', 'C3', 'STEP'];
const spread = (h) => {
    let m = 0, v = 0;
    for (const x of h) m += x;
    m /= h.length;
    for (const x of h) v += (x - m) * (x - m);
    return { mean: m, sd: Math.sqrt(v / h.length) };
};

/**
 * A start at the target's relief: its heights scaled so their spread is the
 * target's, its BASE moved so their mean is. The starts are written for a
 * tile of Earth some 100 km across; the Moon's 850 km has five times the
 * relief, and a structure started at a fifth of its depth is outrun by one
 * that need not grow.
 */
function toRelief(t, target, s) {
    const T = spread(target.heights), n = 128;
    const k = Math.min(10, Math.max(0.1, T.sd / Math.max(1e-4, spread(generate(t, s, n)).sd)));
    const out = { ...s };
    for (const name of RELIEF) out[name] = Math.min(SPEC[name].max, Math.max(SPEC[name].min, s[name] * k));
    out.BASE = Math.min(9, Math.max(-2, s.BASE + T.mean - spread(generate(t, out, n)).mean));
    return out;
}

/**
 * A fit stepped by the caller: step() → false when done; best {loss,
 * values, field, stats}. Unless given a start, it scouts STARTS first
 * (c.scouts: name → best loss; c.finals: the best scouts gone on further; c.from: the one that goes on).
 */
export function calibration(t, target, { steps = 300, lr = 0.05, start, scout = !start } = {}) {
    const b = buffers();
    // Earth wears its craters away: there they are held at nothing and not scouted; the Moon and Mars keep theirs.
    const cratered = (target.region?.body || 'earth') !== 'earth';
    const fitFrom = (s) => {
        const spec = {};
        for (const k of KNOBS) spec[k] = { value: s[k], ...SPEC[k], ...(cratered || !CRATERS.includes(k) ? {} : { fixed: true }) };
        return knobFitter(t.mod, 'cell_loss', spec, { lr });
    };
    const base = start || t.hand;
    const named = Object.entries(STARTS).filter(([k]) => cratered || k !== 'craters');
    const starts = scout ? Object.fromEntries(named.map(([k, s]) => [k, toRelief(t, target, { ...base, ...s, ...(cratered ? {} : NO_CRATERS) })])) : { start: base };
    const sc = scouting(starts, fitFrom, { scoutSteps: scout ? SCOUT_STEPS : 1, steps });
    const c = { i: 0, steps: sc.total, history: [], best: { loss: Infinity }, t0: Date.now(), scouts: sc.scouts, finals: sc.finals, get from() { return sc.from; } };
    c.gradient = () => {
        const m = measure(t, target, sc.fit.values, b);
        backward(t, target, b, m);
        const g = sc.fit.gradient(CELLS, b.A, N);
        for (const k of Object.keys(g)) g[k] *= CELLS;
        return { loss: m.loss, g };
    };
    c.step = () => {
        const m = measure(t, target, sc.fit.values, b);
        c.history.push(m.loss);
        c.i++;
        if (m.loss < c.best.loss) c.best = { loss: m.loss, values: { ...sc.fit.values }, field: b.F.read(new Float32Array(CELLS * FS)), stats: m.stats };
        const next = sc.advance(m.loss);
        if (next === 'done') return false;
        if (next === 'step') {
            backward(t, target, b, m);
            sc.fit.step(CELLS, b.A, N);
        }
        return true;
    };
    return c;
}

export function calibrate(t, target, opts = {}) {
    const c = calibration(t, target, opts);
    while (c.step()) { /* stepping */ }
    return { values: c.best.values, loss: c.best.loss, history: c.history, ms: Date.now() - c.t0, best: c.best, from: c.from, scouts: c.scouts, finals: c.finals };
}

/** The generator's heights at any resolution: n by n over the tile, km. */
export function generate(t, knobs, n) {
    const out = bro.kernel.createBuffer(n * n * 4);
    t.heights.setKnobs(knobs);
    t.heights.dispatch(n * n, n, out);
    return out.read(new Float32Array(n * n));
}
