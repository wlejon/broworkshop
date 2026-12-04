// calibrate.js — material.bk's knobs fitted to a photoscanned material.
//
// The swatch and the generator are measured the same way by material.bk's
// GPU kernels (see its header); the loss is the squared difference of every
// histogram plus that of the height's anisotropy. Its gradient: the loss's
// slope per bin, carried to each pixel's height, lightness and colour by
// material.bk's hand-written adjoint, then through the generator by
// brokernel's knob AD (cell_loss = adjoint · (height, L, a, b)).
import { knobFitter } from "/lib/fit.js";

export const N = 384;                   // the fitting grid, pixels a side
export const NSC = 3, NCV = 2, NRT = 2, FF = 6, FS = 14, QS = 23, MARGIN = 16;
export const NH = 24, NS = 14, NC = 16, NR = 16, NJ = 8, NSH = 16;
export const FB = NH + NSC * NS + NCV * NC + NRT * NR, OAB = 2 * FB, OJ = OAB + 2 * NH, OSH = OJ + NJ * NJ, OAJ = OSH + NSH, NB = OAJ + NJ * NJ, PH = 40;
const NX = NB + 3 + 8;                  // the histogram vector, the tensor, then each plane's mean and mean square
export const SCALES = [1, 4, 16];
export const HEIGHT_KNOBS = ['BASE', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'R0', 'R1', 'V0', 'V1', 'CR', 'CW', 'CF', 'PEB', 'PF', 'STN', 'WARP', 'ANG', 'GRAIN'];
export const COLOUR_KNOBS = ['CL', 'CA', 'CB', 'HL', 'FL', 'NL', 'NA', 'NB_', 'SL', 'PT', 'PL', 'PA', 'PB'];
export const KNOBS = [...HEIGHT_KNOBS, ...COLOUR_KNOBS];

const amp = { log: true, min: 1e-4, max: 2 };
const SPEC = {
    BASE: { min: -1, max: 2, lr: 0.02 },
    A0: amp, A1: amp, A2: amp, A3: amp, A4: amp, A5: amp, A6: amp, R0: amp, R1: amp, V0: amp, V1: amp, PEB: amp, STN: amp,
    PF: { log: true, min: 4, max: 160, lr: 0.01 },
    CR: amp, CW: { log: true, min: 0.01, max: 0.5, lr: 0.02 }, CF: { log: true, min: 2, max: 60, lr: 0.01 },
    WARP: { min: 0, max: 0.3, lr: 0.005, fixed: true },
    ANG: { min: -4, max: 4, lr: 0.03 },
    GRAIN: { log: true, min: 0.25, max: 4, lr: 0.03 },
    CL: { min: 0, max: 1, lr: 0.01 }, CA: { min: -0.3, max: 0.3, lr: 0.005 }, CB: { min: -0.3, max: 0.3, lr: 0.005 },
    HL: { min: -3, max: 3, lr: 0.03 }, FL: { min: -3, max: 3, lr: 0.03 },
    NL: { min: -0.5, max: 0.5, lr: 0.005 }, NA: { min: -0.2, max: 0.2, lr: 0.003 }, NB_: { min: -0.2, max: 0.2, lr: 0.003 },
    SL: { min: -0.5, max: 0.5, lr: 0.005 },
    PT: { min: -1.5, max: 1.5, lr: 0.02 },
    PL: { min: -0.6, max: 0.6, lr: 0.01 }, PA: { min: -0.3, max: 0.3, lr: 0.005 }, PB: { min: -0.3, max: 0.3, lr: 0.005 },
};

export async function loadMaterial() {
    return (await fetch('/app/material.bk')).text();
}

export function compileMaterial(src) {
    const mod = bro.kernel.compile(src, { file: 'material.bk', runtimeKnobs: true });
    const k = (n) => mod.kernel(n);
    return {
        mod, src, hand: { ...mod.knobs },
        render: k('render'), features: k('features'), histogram: k('histogram'),
        adjointLocal: k('adjoint_local'), adjoint: k('adjoint'),
    };
}

const CELLS = N * N;
const COUNTED = (N - 2 * MARGIN) * (N - 2 * MARGIN);

function buffers() {
    return {
        X: bro.kernel.createBuffer(4 * CELLS * 4), F: bro.kernel.createBuffer(CELLS * FS * 4), hist: bro.kernel.createBuffer(NX * 4),
        Q: bro.kernel.createBuffer(CELLS * QS * 4), A: bro.kernel.createBuffer(4 * CELLS * 4), P: bro.kernel.createBuffer((PH + NB) * 4),
    };
}

const quantile = (vals, q) => {
    const s = Float32Array.from(vals).sort();
    return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * s.length)))];
};
const ls = (v) => Math.log10(Math.max(v, 1e-7));
const span = (vals, n, pad = 0.08, lo = 0.002, hi = 0.998) => {
    const l = quantile(vals, lo), h = quantile(vals, hi), p = pad * (h - l) + 1e-4;
    return [l - p, (h - l + 2 * p) / n];
};

/** The bins, from the swatch's own spread: per field [v0, dv, l0, dl, c0, dc, cs, r0, dr], then [a0, da, b0, db]. */
export function binsFor(f) {
    const fields = [0, 1].map((fi) => {
        const v = [], s = [], c1 = [], r = [];
        for (let y = MARGIN; y < N - MARGIN; y++) {
            for (let x = MARGIN; x < N - MARGIN; x++) {
                const o = (y * N + x) * FS + fi * FF;
                v.push(f[o]);
                for (let k = 0; k < NSC; k++) s.push(ls(f[o + 1 + k]));
                for (let k = 0; k < NRT; k++) r.push(ls(f[o + 1 + k]) - ls(f[o + 2 + k]));
                c1.push(f[o + 1 + NSC]);
            }
        }
        const cs = Math.max(1e-7, quantile(c1.map(Math.abs), 0.5));
        const c = [];
        for (let y = MARGIN; y < N - MARGIN; y++) {
            for (let x = MARGIN; x < N - MARGIN; x++) {
                const o = (y * N + x) * FS + fi * FF;
                for (let k = 0; k < NCV; k++) c.push(Math.asinh(f[o + 1 + NSC + k] / cs));
            }
        }
        return [...span(v, NH), ...span(s, NS, 0.08, 0.005, 0.995), ...span(c, NC, 0.08, 0.005, 0.995), cs, ...span(r, NR, 0.15, 0.005, 0.995)];
    });
    const a = [], b = [];
    for (let y = MARGIN; y < N - MARGIN; y++) {
        for (let x = MARGIN; x < N - MARGIN; x++) {
            a.push(f[(y * N + x) * FS + 12]);
            b.push(f[(y * N + x) * FS + 13]);
        }
    }
    return [...fields[0], ...fields[1], ...span(a, NH, 0.3), ...span(b, NH, 0.3)];
}

function setP(b, bins, weights, dJ, dM) {
    const P = new Float32Array(PH + NB);
    P.set(bins);
    if (dJ) P.set(dJ, 22);
    if (dM) P.set(dM, 25);
    if (weights) P.set(weights, PH);
    b.P.write(P);
}

export function anisotropy(J) {
    const T = J[0] + J[2] + 1e-14;
    return [(J[0] - J[2]) / T, (2 * J[1]) / T];
}

/** Statistics of the swatch in b: the whole histogram vector, its tensor, and named views. */
function statsOf(t, b) {
    b.hist.write(new Float32Array(NX));
    t.histogram.dispatch(CELLS, b.X, b.F, b.P, N, 1 / COUNTED, b.hist);
    const all = b.hist.read(new Float32Array(NX));
    const field = (fi) => {
        const o = fi * FB, oc = o + NH + NSC * NS, or = oc + NCV * NC;
        return {
            V: all.slice(o, o + NH),
            S: [0, 1, 2].map((k) => all.slice(o + NH + k * NS, o + NH + (k + 1) * NS)),
            C: [0, 1].map((k) => all.slice(oc + k * NC, oc + (k + 1) * NC)),
            R: [0, 1].map((k) => all.slice(or + k * NR, or + (k + 1) * NR)),
        };
    };
    return {
        bins: all.slice(0, NB), J: Array.from(all.slice(NB, NB + 3)), M: Array.from(all.slice(NB + 3, NX)),
        height: field(0), light: field(1),
        A: all.slice(OAB, OAB + NH), B: all.slice(OAB + NH, OAB + 2 * NH), joint: all.slice(OJ, OJ + NJ * NJ),
        shape: all.slice(OSH, OSH + NSH), hue: all.slice(OAJ, OAJ + NJ * NJ),
    };
}

// Weights per group of bins: colour's a and b histograms are narrow and
// tall, the joint histogram is spread over 64 bins; the shape index is one
// histogram that alone tells stones from ridges.
const W = new Float32Array(NB).fill(1);
W.fill(0.5, OAB, OAB + 2 * NH);
W.fill(2, OJ, OJ + NJ * NJ);
W.fill(2, OSH, OSH + NSH);
W.fill(2, OAJ, OAJ + NJ * NJ);
const LAMBDA_A = 0.5, LAMBDA_M = 0.01;

export function lossOf(st, target) {
    let loss = 0;
    const G = new Float32Array(NB);
    for (let k = 0; k < NB; k++) {
        const d = st.bins[k] - target.bins[k];
        loss += W[k] * d * d;
        G[k] = (2 * W[k] * d) / COUNTED;
    }
    const [xx, xy, yy] = st.J, T = xx + yy + 1e-14;
    const a = anisotropy(st.J), at = anisotropy(target.J);
    const e0 = a[0] - at[0], e1 = a[1] - at[1];
    loss += LAMBDA_A * (e0 * e0 + e1 * e1);
    const da0 = 2 * LAMBDA_A * e0, da1 = 2 * LAMBDA_A * e1;
    const dxx = (da0 * 2 * yy - da1 * 2 * xy) / (T * T);
    const dyy = (-da0 * 2 * xx - da1 * 2 * xy) / (T * T);
    const dxy = (da1 * 2) / T;
    // Moments, each plane: its mean and mean square, against the swatch's, in units of the swatch's spread.
    const dM = new Float32Array(8);
    for (let c = 0; c < 4; c++) {
        const m = st.M[2 * c], q = st.M[2 * c + 1], mt = target.M[2 * c], qt = target.M[2 * c + 1];
        const sd = Math.sqrt(Math.max(qt - mt * mt, 1e-8));
        const s1 = sd, s2 = sd * (2 * Math.abs(mt) + sd);
        const e1 = (m - mt) / s1, e2 = (q - qt) / s2;
        loss += LAMBDA_M * (e1 * e1 + e2 * e2);
        dM[2 * c] = (2 * LAMBDA_M * e1) / s1 / COUNTED;
        dM[2 * c + 1] = (2 * LAMBDA_M * e2) / s2 / COUNTED;
    }
    return { loss, G, dJ: [dxx / COUNTED, dxy / COUNTED, dyy / COUNTED], dM };
}

/** The real swatch ({n, X, rgb} at N): its features, bins and statistics. */
export function prepareSwatch(t, sw) {
    const b = buffers();
    b.X.write(sw.X);
    t.features.dispatch(CELLS, b.X, N, b.F);
    const field = b.F.read(new Float32Array(CELLS * FS));
    const bins = binsFor(field);
    setP(b, bins);
    return { ...sw, bins, stats: statsOf(t, b) };
}

function measure(t, target, knobs, b) {
    t.render.setKnobs(knobs);
    t.render.dispatch(CELLS, N, b.X);
    t.features.dispatch(CELLS, b.X, N, b.F);
    setP(b, target.bins);
    const stats = statsOf(t, b);
    return { ...lossOf(stats, target.stats), stats };
}

/** The generator at some knobs: {loss, stats, X}. */
export function lossAt(t, target, knobs) {
    const b = buffers();
    const m = measure(t, target, knobs, b);
    return { loss: m.loss, stats: m.stats, X: b.X.read(new Float32Array(4 * CELLS)) };
}

function backward(t, target, b, m) {
    setP(b, target.bins, m.G, m.dJ, m.dM);
    t.adjointLocal.dispatch(CELLS, b.X, b.F, b.P, N, b.Q);
    t.adjoint.dispatch(CELLS, b.Q, N, b.A);
}

/** The loss of given planes (4 n², as render writes them) and, with `adjoint`, its slope per plane value. */
export function planesLoss(t, target, X, { adjoint = false } = {}) {
    const b = buffers();
    b.X.write(X);
    t.features.dispatch(CELLS, b.X, N, b.F);
    setP(b, target.bins);
    const m = lossOf(statsOf(t, b), target.stats);
    if (!adjoint) return { loss: m.loss };
    backward(t, target, b, m);
    return { loss: m.loss, A: b.A.read(new Float32Array(4 * CELLS)) };
}

// The starts a fit scouts: the material as written, and one leaning on each
// of its structures. Gradients settle into whichever structure they start
// nearest (packed stones and a web of ridges fit a gravel's statistics
// nearly alike from far off), so each is given a short run and the best
// goes on.
const quiet = { R0: 0.005, R1: 0.005, CR: 0.002, PEB: 0.005, STN: 0.005, V0: 0.01, V1: 0.01 };
export const STARTS = {
    'as written': {},
    stones: { ...quiet, STN: 0.15 },
    domes: { ...quiet, PEB: 0.2 },
    cracks: { ...quiet, CR: 0.15 },
    ridges: { ...quiet, R0: 0.2, R1: 0.1 },
    fissures: { ...quiet, V0: 0.15, V1: 0.1 },
};
export const SCOUT_STEPS = 60;

/**
 * A fit stepped by the caller: step() → false when done; best {loss,
 * values, X, stats}. With `scout`, the first SCOUT_STEPS steps of each of
 * STARTS are run in turn (c.scouts: name → its best loss), then the best
 * goes on `steps` more (c.from names it).
 */
export function calibration(t, target, { steps = 400, lr = 0.05, start, scout = !start } = {}) {
    const b = buffers();
    const fitFrom = (s) => {
        const spec = {};
        for (const k of KNOBS) spec[k] = { value: s[k], ...SPEC[k] };
        return knobFitter(t.mod, 'cell_loss', spec, { lr });
    };
    const base = start || t.hand;
    const queue = scout ? Object.entries(STARTS).map(([name, s]) => ({ name, fit: fitFrom({ ...base, ...s }), best: Infinity, left: SCOUT_STEPS })) : [];
    const total = steps + queue.length * SCOUT_STEPS;
    const c = { i: 0, steps: total, history: [], best: { loss: Infinity }, t0: Date.now(), scouts: {}, from: scout ? null : 'start' };
    let fit = scout ? queue[0].fit : fitFrom(base);
    let left = steps;
    c.values = fit.values;
    c.gradient = () => {
        const m = measure(t, target, fit.values, b);
        backward(t, target, b, m);
        const g = fit.gradient(CELLS, b.A, N);
        for (const k of Object.keys(g)) g[k] *= CELLS;
        return { loss: m.loss, g };
    };
    c.step = () => {
        if (c.i > total) return false;
        const m = measure(t, target, fit.values, b);
        c.history.push(m.loss);
        if (m.loss < c.best.loss) c.best = { loss: m.loss, values: { ...fit.values }, X: b.X.read(new Float32Array(4 * CELLS)), stats: m.stats };
        if (c.i++ === total) return false;
        if (queue.length) {
            const sc = queue[0];
            sc.best = Math.min(sc.best, m.loss);
            if (--sc.left === 0) {
                c.scouts[sc.name] = sc.best;
                queue.shift();
                if (queue.length) {
                    fit = queue[0].fit;
                } else {
                    // The best scout goes on, its optimiser's state and all.
                    const [name] = Object.entries(c.scouts).sort((p, q) => p[1] - q[1])[0];
                    c.from = name;
                    fit = c.scoutFits[name];
                }
                c.values = fit.values;
                return true;
            }
        } else if (left-- <= 0) {
            return false;
        }
        backward(t, target, b, m);
        fit.step(CELLS, b.A, N);
        return true;
    };
    c.scoutFits = Object.fromEntries(queue.map((s) => [s.name, s.fit]));
    return c;
}

export function calibrate(t, target, opts = {}) {
    const c = calibration(t, target, opts);
    while (c.step()) { /* stepping */ }
    return { values: c.best.values, loss: c.best.loss, history: c.history, ms: Date.now() - c.t0, best: c.best, from: c.from, scouts: c.scouts };
}

/** The generator's planes at any resolution: n by n, 4 n² (height, L, a, b). */
export function renderPlanes(t, knobs, n) {
    const out = bro.kernel.createBuffer(4 * n * n * 4);
    t.render.setKnobs(knobs);
    t.render.dispatch(n * n, n, out);
    return out.read(new Float32Array(4 * n * n));
}
