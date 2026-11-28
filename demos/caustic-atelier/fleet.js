// fleet.js — Caustic Atelier's two networks: an amortised inverse-optics solver distilled from the
// exact one (transport.js: convolutional Sinkhorn plus 12 traced refinements, about 7 s a target).
//   transport  [log target, u, v]                                   -> ρ  (ρ = -∇²h / RHO_STD)
//   refine     [image error pulled back onto the glass, log target there, ρ, displacement x, y (cells)]
//                                                                  -> Δρ
// The glass is solved in curvature space (ρ) and integrated with a DCT Poisson solve, exact for the
// tracer's 5-point Laplacian. The refiner reads one trace of the transport net's glass, the same
// signal each step of the exact solver's refinement uses. Medium and lamp tilt are exact
// transforms of the crystal, centred-lamp glass (transport.js glassFor), so no network learns them.

import { ensureTensorReady, ConvUNet2D, loadModelSafetensors, saveModelSafetensors } from "/lib/bro-nn.js";
import { GRID_N, CELL_COUNT, normalizeTargetMeanOne } from "/app/optics_kernel.js";
import { pulledBackError, REF_IOR, REF_THROW, REF_D } from "/app/transport.js";

export const MODEL_SPECS = [
    { key: 'transport', file: 'transport_solver.safetensors', prefix: 'transport', cIn: 3, cOut: 1, label: 'Transport' },
    { key: 'refine',    file: 'traced_refiner.safetensors',   prefix: 'refine',    cIn: 5, cOut: 1, label: 'Traced refiner' },
];

// Scale of the curvature the networks see (the teacher set's -∇²h has about this spread).
export const RHO_STD = 0.02;

export function negLaplacian(h, out) {
    for (let y = 0; y < GRID_N; y++) {
        const ym = y > 0 ? y - 1 : 0, yp = y < GRID_N - 1 ? y + 1 : GRID_N - 1;
        for (let x = 0; x < GRID_N; x++) {
            const xm = x > 0 ? x - 1 : 0, xp = x < GRID_N - 1 ? x + 1 : GRID_N - 1;
            const i = y * GRID_N + x;
            out[i] = 4 * h[i] - h[y * GRID_N + xm] - h[y * GRID_N + xp] - h[ym * GRID_N + x] - h[yp * GRID_N + x];
        }
    }
    return out;
}

// Height field (mean zero) from the networks' curvature: the DCT Poisson solve (as optics_kernel.js
// solvePoissonDCT64) as four 64x64 matmuls on the GPU: h = Dᵀ ((D ρ Dᵀ) ∘ M) D, D the orthonormal
// DCT-II, M = RHO_STD / λ (zero for the mean).
class GpuPoisson {
    constructor(g) {
        const N = GRID_N;
        const D = new Float32Array(N * N), Dt = new Float32Array(N * N), M = new Float32Array(N * N);
        const eig = (k) => 2 - 2 * Math.cos((Math.PI * k) / N);
        for (let k = 0; k < N; k++) {
            const s = k === 0 ? Math.sqrt(1 / N) : Math.sqrt(2 / N);
            for (let n = 0; n < N; n++) {
                D[k * N + n] = s * Math.cos((Math.PI * (n + 0.5) * k) / N);
                Dt[n * N + k] = D[k * N + n];
            }
        }
        for (let ky = 0; ky < N; ky++) for (let kx = 0; kx < N; kx++) {
            M[ky * N + kx] = ky + kx === 0 ? 0 : RHO_STD / (eig(kx) + eig(ky));
        }
        const t = (data) => { const x = g.createTensor(N, N, 'fp32'); if (data) x.upload(data); x.shape = [N, N]; return x; };
        this.g = g;
        this.D = t(D); this.Dt = t(Dt); this.M = t(M);
        this.R = t(null); this.A = t(null); this.B = t(null);
    }

    solve(rho, out) {
        const g = this.g;
        this.R.upload(rho);
        this.R.shape = [GRID_N, GRID_N];
        g.matmul(this.D, this.R, this.A);
        g.matmul(this.A, this.Dt, this.B);
        g.mulInplace(this.B, this.M);
        g.matmul(this.Dt, this.B, this.A);
        g.matmul(this.A, this.D, this.B);
        this.B.download(out);
        return out;
    }
}

const COORD_U = new Float32Array(CELL_COUNT);
const COORD_V = new Float32Array(CELL_COUNT);
for (let y = 0; y < GRID_N; y++) for (let x = 0; x < GRID_N; x++) {
    COORD_U[y * GRID_N + x] = (x / 63) * 2 - 1;
    COORD_V[y * GRID_N + x] = (y / 63) * 2 - 1;
}

export function packTransport(tNorm, out, off = 0) {
    for (let i = 0; i < CELL_COUNT; i++) out[off + i] = Math.log(tNorm[i]);
    out.set(COORD_U, off + CELL_COUNT);
    out.set(COORD_V, off + 2 * CELL_COUNT);
}

// Refiner planes from the normalised target, the transport net's glass (its ρ and h) and a trace of it.
export function packRefine(tNorm, rho, h, ray, out, off = 0, scratch = new Float32Array(CELL_COUNT)) {
    pulledBackError(tNorm, ray, h, out.subarray(off, off + CELL_COUNT), scratch);
    for (let i = 0; i < CELL_COUNT; i++) out[off + CELL_COUNT + i] = Math.log(Math.max(0.05, scratch[i]));
    out.set(rho, off + 2 * CELL_COUNT);
    const dx = off + 3 * CELL_COUNT, dy = off + 4 * CELL_COUNT;
    for (let y = 0; y < GRID_N; y++) {
        const ym = y > 0 ? y - 1 : 0, yp = y < GRID_N - 1 ? y + 1 : GRID_N - 1;
        for (let x = 0; x < GRID_N; x++) {
            const xm = x > 0 ? x - 1 : 0, xp = x < GRID_N - 1 ? x + 1 : GRID_N - 1;
            const i = y * GRID_N + x;
            out[dx + i] = REF_D * (h[y * GRID_N + xp] - h[y * GRID_N + xm]) * 0.5 * 63;
            out[dy + i] = REF_D * (h[yp * GRID_N + x] - h[ym * GRID_N + x]) * 0.5 * 63;
        }
    }
}

export class CausticModelFleet {
    constructor() {
        const g = ensureTensorReady();
        this.models = {
            transport: new ConvUNet2D(MODEL_SPECS[0].cIn, 1, { base: 24, scales: 4, seed: 101 }),
            refine: new ConvUNet2D(MODEL_SPECS[1].cIn, 1, { base: 24, scales: 4, seed: 202 }),
        };
        this.xT = MODEL_SPECS.map((s) => g.createTensor(1, s.cIn * CELL_COUNT, 'fp32'));
        this.xHost = MODEL_SPECS.map((s) => new Float32Array(s.cIn * CELL_COUNT));
        this.tNorm = new Float32Array(CELL_COUNT);
        this.rho = new Float32Array(CELL_COUNT);
        this.dRho = new Float32Array(CELL_COUNT);
        this.h = new Float32Array(CELL_COUNT);
        this.ray = new Float32Array(CELL_COUNT);
        this.scratch = new Float32Array(CELL_COUNT);
        this.poisson = new GpuPoisson(g);
        this.loadedModels = [];
        this.lastInferMs = 0;
    }

    loadAll(modelsDir) {
        const base = modelsDir.replace(/\\/g, '/').replace(/\/$/, '');
        this.loadedModels = MODEL_SPECS.map((s) => ({
            file: s.file, tensors: loadModelSafetensors(`${base}/${s.file}`, this.models[s.key], s.prefix),
        }));
        return this.loadedModels;
    }

    saveAll(modelsDir) {
        const base = modelsDir.replace(/\\/g, '/').replace(/\/$/, '');
        for (const s of MODEL_SPECS) saveModelSafetensors(`${base}/${s.file}`, this.models[s.key], s.prefix);
    }

    totalParamCount() {
        return MODEL_SPECS.reduce((a, s) => a + this.models[s.key].paramCount(), 0);
    }

    // Transport net alone: crystal, centred-lamp glass for a normalised target.
    transport(tNorm, outRho = this.rho, outH = this.h) {
        packTransport(tNorm, this.xHost[0]);
        this.xT[0].upload(this.xHost[0]);
        this.models.transport.forward(this.xT[0], 1, GRID_N, GRID_N, false).download(outRho);
        this.poisson.solve(outRho, outH);
        return outH;
    }

    // One refiner step: trace h, correct its curvature from what landed where.
    refine(engine, tNorm, rho, h) {
        engine.traceHeightfield(h, { ior: REF_IOR, throwDist: REF_THROW });
        engine.readLuma64(this.ray);
        packRefine(tNorm, rho, h, this.ray, this.xHost[1], 0, this.scratch);
        this.xT[1].upload(this.xHost[1]);
        this.models.refine.forward(this.xT[1], 1, GRID_N, GRID_N, false).download(this.dRho);
        for (let i = 0; i < CELL_COUNT; i++) rho[i] += this.dRho[i];
        this.poisson.solve(rho, h);
        return h;
    }

    // The full amortised solve: crystal, centred-lamp glass for a painted target (any scale).
    infer(target64, engine) {
        const t0 = Date.now();
        normalizeTargetMeanOne(target64, this.tNorm);
        this.transport(this.tNorm);
        this.refine(engine, this.tNorm, this.rho, this.h);
        this.lastInferMs = Date.now() - t0;
        return this.h;
    }

    benchmarkPureNeuralMs(iters = 50) {
        const g = bro.tensor;
        g.sync();
        const t0 = Date.now();
        for (let i = 0; i < iters; i++) {
            this.models.transport.forward(this.xT[0], 1, GRID_N, GRID_N, false);
            this.models.refine.forward(this.xT[1], 1, GRID_N, GRID_N, false);
        }
        g.sync();
        return (Date.now() - t0) / iters;
    }
}
