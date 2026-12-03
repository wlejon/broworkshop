// fleet.js — Lumina Stage v3's 3-Stage Temporal + Spatial Neural GI Operator fleet.
// Powered by /lib/organ-kit.js (`OrganResMLP`).

import { ensureTensorReady } from "/lib/bro-nn.js";
import { OrganResMLP } from "/lib/organ-kit.js";
import { SAMPLE_CHANNELS, RADIANCE_CHANNELS } from "/app/scene_defs.js";
import {
    D_SH, D_DF, D_GL, D_REF, D_TMP, H_DIM, H_TMP,
    OFF_SH, OFF_DF, OFF_GL, OFF_REF, OFF_TMP, TOTAL_WEIGHT_FLOATS, LuminaOrganKernel,
} from "/app/organ_kernel.js";

export const INPUT_SPP = 4;

export const MODEL_SPECS = [
    { key: 'shadow',  file: 'shadow_denoiser.safetensors',  prefix: 'shadow',  cIn: D_SH, cOut: 1, off: OFF_SH, label: 'Softbox visibility' },
    { key: 'diffuse', file: 'diffuse_denoiser.safetensors', prefix: 'diffuse', cIn: D_DF, cOut: 3, off: OFF_DF, label: 'Diffuse indirect' },
    { key: 'glossy',  file: 'glossy_denoiser.safetensors',  prefix: 'glossy',  cIn: D_GL, cOut: 3, off: OFF_GL, label: 'Glossy reflection' },
];

export const REFINER_SPEC = {
    key: 'refiner', file: 'spatial_refiner.safetensors', prefix: 'refiner', cIn: D_REF, cOut: 7, off: OFF_REF,
};

export const TEMPORAL_SPEC = {
    key: 'temporal', file: 'temporal_gate.safetensors', prefix: 'temporal', cIn: D_TMP, cOut: 2, off: OFF_TMP,
};

export function packTargetPixels(key, conv, cells, out, rowOff = 0) {
    if (key === 'shadow') {
        for (let i = 0; i < cells; i++) out[rowOff + i] = conv[i];
        return;
    }
    if (key === 'refiner') {
        for (let i = 0; i < cells; i++) {
            const dst = (rowOff + i) * 7;
            out[dst + 0] = conv[i] * 2.0;
            for (let c = 1; c < 7; c++) out[dst + c] = Math.log1p(Math.max(0, conv[c * cells + i]));
        }
        return;
    }
    const c0 = key === 'diffuse' ? 1 : 4;
    for (let i = 0; i < cells; i++) {
        const dst = (rowOff + i) * 3;
        for (let k = 0; k < 3; k++) out[dst + k] = Math.log1p(Math.max(0, conv[(c0 + k) * cells + i]));
    }
}

export class LuminaModelFleet {
    constructor() {
        ensureTensorReady();
        const idRefAnchor = Array.from({ length: 7 }, (_, c) => [c, c, 1.0]);
        this.models = {
            shadow:  new OrganResMLP(D_SH, 1, { hidden: H_DIM, seed: 101, anchorMap: [[0, 2, 0.35], [0, 4, 0.65]] }),
            diffuse: new OrganResMLP(D_DF, 3, {
                hidden: H_DIM, seed: 202,
                anchorMap: [[0, 9, 0.65], [0, 15, 0.35], [1, 10, 0.65], [1, 16, 0.35], [2, 11, 0.65], [2, 17, 0.35]],
            }),
            glossy:  new OrganResMLP(D_GL, 3, { hidden: H_DIM, seed: 303, anchorMap: [[0, 0, 0.5], [0, 3, 0.5], [1, 1, 0.5], [1, 4, 0.5], [2, 2, 0.5], [2, 5, 0.5]] }),
        };
        this.refiner = new OrganResMLP(D_REF, 7, { hidden: H_DIM, seed: 404, anchorMap: idRefAnchor });
        // Physical temporal gate anchor: low alpha (~1/(1+age)) when static, reactive spike on |curr - hist| & sceneMoved.
        this.temporal = new OrganResMLP(D_TMP, 2, {
            hidden: H_TMP, seed: 505,
            anchorMap: [
                [0, 0, 1.8], [0, 4, 0.85], [0, 6, 0.45],
                [1, 1, 2.2], [1, 4, 0.85], [1, 6, 0.50],
            ],
            anchorBias: [0.05, 0.05],
        });
        this.organKernel = new LuminaOrganKernel();
        this._packedWeights = new Float32Array(TOTAL_WEIGHT_FLOATS);
        this.gw = 0;
        this.gh = 0;
        this.loadedModels = [];
        this.lastInferMs = 0;
        this._lastEngine = null;
    }

    syncGpuWeights() {
        for (const s of MODEL_SPECS) this.models[s.key].packInto(this._packedWeights, s.off);
        this.refiner.packInto(this._packedWeights, REFINER_SPEC.off);
        this.temporal.packInto(this._packedWeights, TEMPORAL_SPEC.off);
        this.organKernel.uploadWeights(this._packedWeights);
    }

    loadAll(modelsDir) {
        const base = modelsDir.replace(/\\/g, '/').replace(/\/$/, '');
        this.loadedModels = [];
        for (const s of MODEL_SPECS) {
            const count = this.models[s.key].load(`${base}/${s.file}`, s.prefix);
            this.loadedModels.push({ file: s.file, tensors: count, params: this.models[s.key].paramCount() });
        }
        this.refiner.load(`${base}/${REFINER_SPEC.file}`, REFINER_SPEC.prefix);
        try {
            this.temporal.load(`${base}/${TEMPORAL_SPEC.file}`, TEMPORAL_SPEC.prefix);
        } catch (_) {
            // Keep physical reactive anchor until temporal_gate.safetensors is welded.
        }
        this.syncGpuWeights();
        return this.loadedModels;
    }

    saveAll(modelsDir) {
        const base = modelsDir.replace(/\\/g, '/').replace(/\/$/, '');
        for (const s of MODEL_SPECS) this.models[s.key].save(`${base}/${s.file}`, s.prefix);
        this.refiner.save(`${base}/${REFINER_SPEC.file}`, REFINER_SPEC.prefix);
        this.temporal.save(`${base}/${TEMPORAL_SPEC.file}`, TEMPORAL_SPEC.prefix);
        this.syncGpuWeights();
    }

    saveTemporalOnly(modelsDir) {
        const base = modelsDir.replace(/\\/g, '/').replace(/\/$/, '');
        this.temporal.save(`${base}/${TEMPORAL_SPEC.file}`, TEMPORAL_SPEC.prefix);
        this.syncGpuWeights();
    }

    totalParamCount() {
        let n = this.refiner.paramCount() + this.temporal.paramCount();
        for (const m of Object.values(this.models)) n += m.paramCount();
        return n;
    }

    _ensureHostGrid(gw, gh) {
        if (this.gw === gw && this.gh === gh && this.featRefHost) return;
        const g = bro.tensor;
        const cells = gw * gh;
        this.gw = gw; this.gh = gh;
        this.featRefHost = new Float32Array(cells * D_REF);
        this.refInT = g.createTensor(cells, D_REF, 'fp32');
        this.refOutHost = new Float32Array(cells * 7);
        this.radiance = new Float32Array(RADIANCE_CHANNELS * cells);
    }

    inferGpu(engine, gw, gh, opts = {}) {
        this.gw = gw; this.gh = gh;
        this._lastEngine = engine;
        this.organKernel.dispatchGpu(engine.sampBuf, engine.radBuf, gw, gh, opts);
        return engine.radBuf;
    }

    // Reference bro.tensor Stage-2 evaluation (matches inferGpu with resetHistory: true).
    infer(samp, gw, gh) {
        const t0 = Date.now();
        this._ensureHostGrid(gw, gh);
        const cells = gw * gh;
        this.syncGpuWeights();
        this.organKernel.extractRefinerFeaturesFromHost(samp, gw, gh, this.featRefHost);
        this.refInT.upload(this.featRefHost);
        const yT = this.refiner.forward(this.refInT, cells, false);
        yT.download(this.refOutHost);
        const rad = this.radiance, out = this.refOutHost;
        for (let i = 0; i < cells; i++) {
            rad[0 * cells + i] = Math.max(0, Math.min(2.0, out[i * 7 + 0] * 0.5));
            for (let c = 1; c < 7; c++) rad[c * cells + i] = Math.max(0, out[i * 7 + c]);
        }
        this.lastInferMs = Date.now() - t0;
        return rad;
    }

    benchmarkPureNeuralMs(iters = 160) {
        const engine = this._lastEngine;
        if (engine && engine.sampBuf && engine.radBuf) {
            const gw = this.gw, gh = this.gh;
            this.organKernel.dispatchGpu(engine.sampBuf, engine.radBuf, gw, gh, { resetHistory: false, sceneMoved: true });
            this.organKernel.syncGpu(engine.radBuf);
            const t0 = Date.now();
            bro.kernel.batch(() => {
                for (let i = 0; i < iters; i++) {
                    this.organKernel.dispatchGpu(engine.sampBuf, engine.radBuf, gw, gh, { resetHistory: false, sceneMoved: true });
                }
            });
            this.organKernel.syncGpu(engine.radBuf);
            return (Date.now() - t0) / iters;
        }
        return 0;
    }
}

export { SAMPLE_CHANNELS };
