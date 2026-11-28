// transport.js — the exact inverse for the glass: an optimal-transport map from the lamp's uniform
// light to the target, found with convolutional Sinkhorn, integrated into a height field.
//
// A ray entering the slab at u leaves toward s = u + D * dh/dcell + lampOffset (optics_kernel.js
// k_trace_caustic, D = 2.2 * throw * (n - 1)). So s = ∇φ with φ = |u|²/2 + (D/63) h: the glass is a
// Brenier potential, and the map uniform -> target that minimises squared displacement is the one a
// smooth surface can produce. Sinkhorn with a Gaussian (separable) kernel finds it on the 64² grid.

import { GRID_N, CELL_COUNT, solvePoissonDCT64 } from "/app/optics_kernel.js";

const N = GRID_N;
const SRC = new Float64Array(N);   // source cell centres (the tracer samples h at k / 63)
const DST = new Float64Array(N);   // target cell centres (the 8x8 blocks of the 512² accumulator)
for (let k = 0; k < N; k++) {
    SRC[k] = k / (N - 1);
    DST[k] = (8 * k + 3.5) / 511;
}

// Lamp light per source cell: uniform, with the tracer's edge taper.
const MU = (() => {
    const m1 = new Float64Array(N);
    for (let k = 0; k < N; k++) {
        const e = Math.min(SRC[k], 1 - SRC[k]);
        const t = Math.min(1, Math.max(0, e / 0.045));
        m1[k] = t * t * (3 - 2 * t);
    }
    const mu = new Float64Array(CELL_COUNT);
    let s = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { mu[y * N + x] = m1[x] * m1[y]; s += mu[y * N + x]; }
    for (let i = 0; i < CELL_COUNT; i++) mu[i] /= s;
    return mu;
})();

function gaussKernel(eps, from, to) {
    const K = new Float64Array(N * N); // K[i * N + j] = exp(-(from_i - to_j)^2 / eps)
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) K[i * N + j] = Math.exp(-((from[i] - to[j]) ** 2) / eps);
    return K;
}

// out = K * V * K^T style separable apply: out[y,x] = sum_{j,i} Ky[y,j] Kx[x,i] v[j,i]
function applySep(Kx, Ky, v, tmp, out) {
    for (let j = 0; j < N; j++) {
        const row = j * N;
        for (let x = 0; x < N; x++) {
            const kr = x * N;
            let acc = 0;
            for (let i = 0; i < N; i++) acc += Kx[kr + i] * v[row + i];
            tmp[row + x] = acc;
        }
    }
    for (let y = 0; y < N; y++) {
        const kr = y * N;
        for (let x = 0; x < N; x++) {
            let acc = 0;
            for (let j = 0; j < N; j++) acc += Ky[kr + j] * tmp[j * N + x];
            out[y * N + x] = acc;
        }
    }
}

// Transport map uniform -> target as per-source-cell destinations (sx, sy in [0,1]).
export function sinkhornMap(target64, { epsEnd = 3.5 / (63 * 63), stages = 10, iters = 30 } = {}) {
    const nu = new Float64Array(CELL_COUNT);
    let s = 0;
    for (let i = 0; i < CELL_COUNT; i++) { nu[i] = Math.max(1e-6, target64[i]); s += nu[i]; }
    for (let i = 0; i < CELL_COUNT; i++) nu[i] /= s;

    const a = new Float64Array(CELL_COUNT).fill(1);
    const b = new Float64Array(CELL_COUNT).fill(1);
    const tmp = new Float64Array(CELL_COUNT);
    const kv = new Float64Array(CELL_COUNT);
    const epsStart = 0.08;
    let KxF, KyF, KxB, KyB;
    let prevEps = 0;
    for (let st = 0; st < stages; st++) {
        const eps = epsStart * Math.pow(epsEnd / epsStart, st / (stages - 1));
        KxF = gaussKernel(eps, SRC, DST); // source -> target (rows: source)
        KxB = gaussKernel(eps, DST, SRC); // target -> source
        KyF = KxF; KyB = KxB;
        // Warm start: keep the dual potential g = eps * log b as eps shrinks.
        if (st > 0) {
            const r = prevEps / eps;
            for (let i = 0; i < CELL_COUNT; i++) b[i] = Math.exp(Math.max(-600, Math.min(600, Math.log(b[i]) * r)));
        }
        prevEps = eps;
        for (let it = 0; it < iters * (st === stages - 1 ? 4 : 1); it++) {
            applySep(KxF, KyF, b, tmp, kv);                          // (K b) at sources
            for (let i = 0; i < CELL_COUNT; i++) a[i] = MU[i] / Math.max(1e-300, kv[i]);
            applySep(KxB, KyB, a, tmp, kv);                          // (K^T a) at targets
            for (let i = 0; i < CELL_COUNT; i++) b[i] = nu[i] / Math.max(1e-300, kv[i]);
        }
    }
    // Barycentric map: s(u) = sum_j K(u, y_j) b_j y_j / sum_j K(u, y_j) b_j
    const den = new Float64Array(CELL_COUNT);
    const numX = new Float64Array(CELL_COUNT);
    const numY = new Float64Array(CELL_COUNT);
    const bx = new Float64Array(CELL_COUNT);
    const by = new Float64Array(CELL_COUNT);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x;
        bx[i] = b[i] * DST[x];
        by[i] = b[i] * DST[y];
    }
    applySep(KxF, KyF, b, tmp, den);
    applySep(KxF, KyF, bx, tmp, numX);
    applySep(KxF, KyF, by, tmp, numY);
    const mapX = new Float32Array(CELL_COUNT);
    const mapY = new Float32Array(CELL_COUNT);
    for (let i = 0; i < CELL_COUNT; i++) {
        const d = Math.max(1e-300, den[i]);
        mapX[i] = numX[i] / d;
        mapY[i] = numY[i] / d;
    }
    return { mapX, mapY };
}

// Height field (in the tracer's units, crystal 1.56, lamp centred) whose gradient best realises a map.
export function heightFromMap(mapX, mapY, D, out = new Float32Array(CELL_COUNT)) {
    // Desired per-cell slope g = (s - u) / D; h solves Δh = div g (least squares, Neumann).
    const gx = new Float32Array(CELL_COUNT);
    const gy = new Float32Array(CELL_COUNT);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x;
        gx[i] = (mapX[i] - SRC[x]) / D;
        gy[i] = (mapY[i] - SRC[y]) / D;
    }
    const negDiv = new Float32Array(CELL_COUNT);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x;
        const xm = x > 0 ? i - 1 : i, xp = x < N - 1 ? i + 1 : i;
        const ym = y > 0 ? i - N : i, yp = y < N - 1 ? i + N : i;
        const div = (gx[xp] - gx[xm]) * (x > 0 && x < N - 1 ? 0.5 : 1)
                  + (gy[yp] - gy[ym]) * (y > 0 && y < N - 1 ? 0.5 : 1);
        negDiv[i] = -div;
    }
    solvePoissonDCT64(negDiv, out, 1.0, 0.0);
    return out;
}

export const REF_IOR = 1.56;
export const REF_THROW = 0.65;
export const REF_D = 2.2 * REF_THROW * (REF_IOR - 1.0);

export function sampleBilin64(arr, u, v) {
    const fx = Math.max(0, Math.min(62.999, u * 63.0));
    const fy = Math.max(0, Math.min(62.999, v * 63.0));
    const x0 = fx | 0, y0 = fy | 0;
    const tx = fx - x0, ty = fy - y0;
    const i = y0 * N + x0;
    return (arr[i] * (1 - tx) + arr[i + 1] * tx) * (1 - ty) + (arr[i + N] * (1 - tx) + arr[i + N + 1] * tx) * ty;
}

// Per glass cell: where its light lands (s = u + D grad h) and the log mismatch there between the
// target and a traced image of h, pulled back onto the glass. The traced solver's update and the
// refiner network's main input.
export function pulledBackError(tNorm, ray, H, outErr, outT = null) {
    for (let y = 0; y < N; y++) {
        const ym = y > 0 ? y - 1 : 0, yp = y < N - 1 ? y + 1 : N - 1;
        for (let x = 0; x < N; x++) {
            const xm = x > 0 ? x - 1 : 0, xp = x < N - 1 ? x + 1 : N - 1;
            const i = y * N + x;
            const su = SRC[x] + REF_D * (H[y * N + xp] - H[y * N + xm]) * 0.5;
            const sv = SRC[y] + REF_D * (H[yp * N + x] - H[ym * N + x]) * 0.5;
            const tt = sampleBilin64(tNorm, su, sv);
            outErr[i] = Math.log((tt + 0.15) / (sampleBilin64(ray, su, sv) + 0.15));
            if (outT) outT[i] = tt;
        }
    }
}

// Traced refinement: trace h (crystal, lamp centred), pull the image error back onto the glass and
// add its Poisson solution, `iters` times. Converges from a transport map; from flat glass it is
// slow and stalls on sparse targets.
export function refineTraced(engine, tNorm, H, iters) {
    const err = new Float32Array(CELL_COUNT), dH = new Float32Array(CELL_COUNT), ray = new Float32Array(CELL_COUNT);
    for (let it = 0; it < iters; it++) {
        engine.traceHeightfield(H, { ior: REF_IOR, throwDist: REF_THROW });
        engine.readLuma64(ray);
        pulledBackError(tNorm, ray, H, err);
        solvePoissonDCT64(err, dH, 0.0014);
        for (let i = 0; i < CELL_COUNT; i++) H[i] += dH[i];
    }
    return H;
}

// Glass for a medium and lamp from a crystal, centred-lamp height field: the deflection scales with
// (n - 1), and a tilted lamp is undone by a linear prism ramp. Both exact in the tracer's optics.
export function glassFor(hCrystal, { ior = REF_IOR, lampX = 0, lampY = 0, throwDist = REF_THROW } = {}, out = new Float32Array(CELL_COUNT)) {
    const k = (REF_IOR - 1) / Math.max(0.25, ior - 1);
    const defl = 2.2 * throwDist * Math.max(0.25, ior - 1);
    const sx = -(lampX * 0.045) / defl, sy = -(lampY * 0.045) / defl;
    const kt = REF_THROW / throwDist;
    let mean = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x;
        out[i] = hCrystal[i] * k * kt + sx * (x - 31.5) + sy * (y - 31.5);
        mean += out[i];
    }
    mean /= CELL_COUNT;
    for (let i = 0; i < CELL_COUNT; i++) out[i] -= mean;
    return out;
}
