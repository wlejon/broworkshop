// calibrate.js — planet.bk's knobs fitted so its statistics match a real
// body's: the area-weighted, soft-binned histograms of height and of slope
// over one cell and over four. The loss is their squared difference. A step,
// all on the GPU but the 48-bin loss: the generator's heights, their
// features and histograms; the loss's slope per bin; the adjoint (how the
// loss moves with each cell's height, through its bins and its neighbours'
// slope stencils); and the knobs' gradient, Σ adjoint × d height / d knob,
// which brokernel differentiates out of the generator's source.
import { knobFitter } from "/lib/fit.js";
import { BODIES, loadBody } from "/app/dem.js";

export const NX = 512, NY = 256, N = NX * NY;
// Features per cell (FS, planet.bk): height, slope over 1, 4 and 16 cells,
// curvature over 1 and 4.
export const NSC = 3, NCV = 2, FS = 1 + NSC + NCV, QS = 1 + 2 * NSC + NCV;
export const NH = 24, NS = 14, NC = 16, NB = NH + NSC * NS + NCV * NC, PH = 8;
export const SCALES = [1, 4, 16];
export const KNOBS = ['SEA', 'COAST', 'OCEAN', 'LAND', 'CF', 'WARP', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'RIDGE', 'C0', 'C1', 'C2', 'C3'];

const SPEC = {
    SEA: { min: -1.2, max: 1.2, lr: 0.02 },
    COAST: { log: true, min: 0.005, max: 2 },
    OCEAN: { min: -9, max: 6, lr: 0.06 },
    LAND: { min: -6, max: 9, lr: 0.06 },
    A0: { log: true, min: 1e-4, max: 12 }, A1: { log: true, min: 1e-4, max: 12 }, A2: { log: true, min: 1e-4, max: 12 },
    A3: { log: true, min: 1e-4, max: 12 }, A4: { log: true, min: 1e-4, max: 12 }, A5: { log: true, min: 1e-4, max: 12 },
    RIDGE: { log: true, min: 1e-3, max: 12 },
    CF: { log: true, min: 0.25, max: 4, lr: 0.02 },
    WARP: { min: 0, max: 1.5, lr: 0.02 },
    C0: { log: true, min: 1e-3, max: 30 }, C1: { log: true, min: 1e-3, max: 30 },
    C2: { log: true, min: 1e-3, max: 30 }, C3: { log: true, min: 1e-3, max: 30 },
};

export async function loadPlanet() {
    return (await fetch('/app/planet.bk')).text();
}

export function compilePlanet(src) {
    const mod = bro.kernel.compile(src, { file: 'planet.bk', runtimeKnobs: true });
    const k = (n) => mod.kernel(n);
    return {
        mod, src, hand: { ...mod.knobs },
        heights: k('heights'), features: k('features'), histogram: k('histogram'),
        adjointLocal: k('adjoint_local'), adjoint: k('adjoint'),
    };
}

const AREA = (() => {
    let s = 0;
    for (let y = 0; y < NY; y++) s += NX * Math.cos(((y + 0.5) / NY) * Math.PI - Math.PI / 2);
    return s;
})();

/** GPU buffers for one field's pass. */
function buffers() {
    return {
        H: bro.kernel.createBuffer(N * 4), F: bro.kernel.createBuffer(N * FS * 4), hist: bro.kernel.createBuffer(NB * 4),
        Q: bro.kernel.createBuffer(N * QS * 4), A: bro.kernel.createBuffer(N * 4), P: bro.kernel.createBuffer((PH + NB) * 4),
    };
}

const quantile = (vals, q) => {
    const s = Float32Array.from(vals).sort();
    return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * s.length)))];
};

/** The bins, from the target's own spread. */
export function binsFor(f) {
    const h = new Float32Array(N), s = new Float32Array(NSC * N), a = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        h[i] = f[i * FS];
        for (let k = 0; k < NSC; k++) s[k * N + i] = Math.log10(Math.max(f[i * FS + 1 + k], 1e-6));
        a[i] = Math.abs(f[i * FS + 1 + NSC]);
    }
    const hl = quantile(h, 0.002), hh = quantile(h, 0.998);
    const sl = quantile(s, 0.005), sh = quantile(s, 0.995);
    const padH = 0.08 * (hh - hl), padS = 0.08 * (sh - sl);
    // Curvature binned as asinh(c / cs), cs the median size of the fine curvature.
    const cs = Math.max(1e-9, quantile(a, 0.5));
    const c = new Float32Array(NCV * N);
    for (let i = 0; i < N; i++) for (let k = 0; k < NCV; k++) c[k * N + i] = Math.asinh(f[i * FS + 1 + NSC + k] / cs);
    const cl = quantile(c, 0.005), ch = quantile(c, 0.995), padC = 0.08 * (ch - cl);
    return {
        h0: hl - padH, dh: (hh - hl + 2 * padH) / NH, l0: sl - padS, dl: (sh - sl + 2 * padS) / NS,
        c0: cl - padC, dc: (ch - cl + 2 * padC) / NC, cs,
    };
}

function setBins(b, bins, weights) {
    const P = new Float32Array(PH + NB);
    P.set([bins.h0, bins.dh, bins.l0, bins.dl, bins.c0, bins.dc, bins.cs, 0]);
    if (weights) P.set(weights, PH);
    b.P.write(P);
}

/** Histograms of the field in b.F: {H, S: [one per slope scale], C: [one per curvature scale]}. */
function histogramOf(planet, b) {
    b.hist.write(new Float32Array(NB));
    planet.histogram.dispatch(N, b.F, b.P, NX, NY, 1 / AREA, b.hist);
    const all = b.hist.read(new Float32Array(NB));
    const c0 = NH + NSC * NS;
    return {
        H: all.slice(0, NH),
        S: SCALES.map((_, k) => all.slice(NH + k * NS, NH + (k + 1) * NS)),
        C: Array.from({ length: NCV }, (_, k) => all.slice(c0 + k * NC, c0 + (k + 1) * NC)),
    };
}

const LAMBDA_H = 1, LAMBDA_S = 1, LAMBDA_C = 1;
/** The loss of a field's histograms against the target's, and its slope per bin (already per unit of area). */
export function lossOf(hist, target) {
    let loss = 0;
    const G = new Float32Array(NB);
    const add = (A, T, off, lam) => {
        for (let k = 0; k < A.length; k++) {
            const d = A[k] - T[k];
            loss += lam * d * d;
            G[off + k] = (2 * lam * d) / AREA;
        }
    };
    add(hist.H, target.H, 0, LAMBDA_H);
    for (let k = 0; k < NSC; k++) add(hist.S[k], target.S[k], NH + k * NS, LAMBDA_S);
    for (let k = 0; k < NCV; k++) add(hist.C[k], target.C[k], NH + NSC * NS + k * NC, LAMBDA_C);
    return { loss, G };
}

/** The real body: its heights, its features, its bins and histograms. */
export function prepareBody(planet, id) {
    const body = BODIES[id];
    const heights = loadBody(id, NX, NY);
    const b = buffers();
    b.H.write(heights);
    planet.features.dispatch(N, b.H, NX, NY, body.radius, b.F);
    const field = b.F.read(new Float32Array(N * FS));
    const bins = binsFor(field);
    setBins(b, bins);
    return { id, body, heights, field, bins, hist: histogramOf(planet, b) };
}

/** The generator at some knobs, measured into b: {loss, G, hist}. */
function measure(planet, target, knobs, b) {
    planet.heights.setKnobs(knobs);
    planet.heights.dispatch(N, NX, NY, b.H);
    planet.features.dispatch(N, b.H, NX, NY, target.body.radius, b.F);
    setBins(b, target.bins);
    const hist = histogramOf(planet, b);
    return { ...lossOf(hist, target.hist), hist };
}

/** The generator at some knobs: {loss, field, hist}. */
export function lossAt(planet, target, knobs) {
    const b = buffers();
    const m = measure(planet, target, knobs, b);
    return { loss: m.loss, hist: m.hist, field: b.F.read(new Float32Array(N * FS)) };
}

/** The loss's gradient over the knobs at the field measured into b (G its slope per bin). */
function backward(planet, target, fit, b, G) {
    setBins(b, target.bins, G);
    planet.adjointLocal.dispatch(N, b.H, b.F, b.P, NX, NY, target.body.radius, b.Q);
    planet.adjoint.dispatch(N, b.Q, NX, NY, target.body.radius, b.A);
}

/**
 * A fit of the knobs to the body, one step at a time: step() measures the
 * generator at the current knobs, keeps the best seen, and takes one Adam
 * step; it returns false once `steps` are done. `best` is {loss, values,
 * field, hist}.
 */
export function calibration(planet, target, { steps = 250, lr = 0.05, start } = {}) {
    const spec = {};
    for (const k of KNOBS) spec[k] = { value: (start || planet.hand)[k], ...SPEC[k] };
    const fit = knobFitter(planet.mod, 'cell_loss', spec, { lr });
    const b = buffers();
    const c = { i: 0, steps, history: [], best: { loss: Infinity }, values: fit.values, t0: Date.now(), fit };
    c.gradient = () => {
        const m = measure(planet, target, fit.values, b);
        backward(planet, target, fit, b, m.G);
        // knobFitter averages over the cells; undo it, the sum is the loss's.
        const g = fit.gradient(N, b.A, NX, NY);
        for (const k of Object.keys(g)) g[k] *= N;
        return { loss: m.loss, g };
    };
    c.step = () => {
        if (c.i > steps) return false;
        const m = measure(planet, target, fit.values, b);
        c.history.push(m.loss);
        if (m.loss < c.best.loss) c.best = { loss: m.loss, values: { ...fit.values }, field: b.F.read(new Float32Array(N * FS)), hist: m.hist };
        if (c.i++ === steps) return false;
        backward(planet, target, fit, b, m.G);
        fit.step(N, b.A, NX, NY);
        return true;
    };
    return c;
}

/** The whole fit at once: {values, loss, history, ms}. */
export function calibrate(planet, target, opts = {}) {
    const c = calibration(planet, target, opts);
    while (c.step()) { /* stepping */ }
    return { values: c.best.values, loss: c.best.loss, history: c.history, ms: Date.now() - c.t0, best: c.best };
}
