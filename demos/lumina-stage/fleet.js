// fleet.js — Lumina Stage's three denoising networks (bro.tensor U-Nets, weights in models/*.safetensors).
// Each one takes a few-sample Monte Carlo estimate on the quarter-resolution neural grid plus the
// G-buffer guides it needs and returns the converged value the 1024-sample reference would give:
//   shadow   [V noisy, hard visibility, normal, depth, light distance, n.l]        -> V
//   diffuse  [log1p(E noisy), normal, depth, albedo, V noisy, log1p(E coarse)]     -> log1p(E) - log1p(E coarse)
// (E coarse: 64 samples on a grid a quarter the size, bilinear; the diffuse net is a residual on it)
//   glossy   [log1p(G noisy), normal, depth, roughness, reflection dir]             -> log1p(G)

import {
    ensureTensorReady, ConvUNet2D, loadModelSafetensors, saveModelSafetensors,
} from "/lib/bro-nn.js";
import { SAMPLE_CHANNELS, RADIANCE_CHANNELS } from "/app/render_kernel.js";

export const INPUT_SPP = 4;

export const MODEL_SPECS = [
    { key: 'shadow',  file: 'shadow_denoiser.safetensors',  prefix: 'shadow',  cIn: 8,  cOut: 1, label: 'Softbox visibility' },
    { key: 'diffuse', file: 'diffuse_denoiser.safetensors', prefix: 'diffuse', cIn: 14, cOut: 3, label: 'Diffuse indirect' },
    { key: 'glossy',  file: 'glossy_denoiser.safetensors',  prefix: 'glossy',  cIn: 11, cOut: 3, label: 'Glossy reflection' },
];

// Sample channels feeding each model's input planes (E and G arrive log1p-compressed).
const INPUT_PLANES = {
    shadow:  [0, 7, 8, 9, 10, 11, 19, 20],
    diffuse: [1, 2, 3, 8, 9, 10, 11, 12, 13, 14, 0, 23, 24, 25],
    glossy:  [4, 5, 6, 8, 9, 10, 11, 15, 16, 17, 18],
};

// Pack one model's input planes from a channel-major sample block of `cells` cells.
export function packInput(key, samp, cells, out, off = 0) {
    const planes = INPUT_PLANES[key];
    for (let p = 0; p < planes.length; p++) {
        const src = planes[p];
        out.set(samp.subarray(src * cells, (src + 1) * cells), off + p * cells);
    }
}

// The diffuse net predicts a log-space residual over the coarse estimate (planes 23..25): its colour
// carries through untouched and the net adds only what 64 samples on a coarse grid cannot see.
const COARSE_PLANE = 23;

// Pack one model's training target from a channel-major converged block (linear radiance) and the
// matching sample block (for the diffuse residual's base).
export function packTarget(key, conv, samp, cells, out, off = 0) {
    if (key === 'shadow') {
        out.set(conv.subarray(0, cells), off);
        return;
    }
    const c0 = key === 'diffuse' ? 1 : 4;
    for (let k = 0; k < 3; k++) {
        const src = (c0 + k) * cells;
        const dst = off + k * cells;
        const base = key === 'diffuse' ? (COARSE_PLANE + k) * cells : -1;
        for (let i = 0; i < cells; i++) {
            const t = Math.log1p(Math.max(0, conv[src + i]));
            out[dst + i] = base >= 0 ? t - samp[base + i] : t;
        }
    }
}

export class LuminaModelFleet {
    constructor() {
        ensureTensorReady();
        this.models = {
            shadow:  new ConvUNet2D(8, 1,  { base: 16, scales: 4, seed: 101 }),
            diffuse: new ConvUNet2D(14, 3, { base: 16, scales: 4, seed: 202 }),
            glossy:  new ConvUNet2D(11, 3, { base: 16, scales: 4, seed: 303 }),
        };
        this.gw = 0;
        this.gh = 0;
        this.loadedModels = [];
        this.lastInferMs = 0;
    }

    _ensureGrid(gw, gh) {
        if (this.gw === gw && this.gh === gh) return;
        const g = bro.tensor;
        const cells = gw * gh;
        this.gw = gw;
        this.gh = gh;
        this.inHost = {};
        this.inT = {};
        for (const s of MODEL_SPECS) {
            this.inHost[s.key] = new Float32Array(s.cIn * cells);
            this.inT[s.key] = g.createTensor(1, s.cIn * cells, 'fp32');
        }
        this.radiance = new Float32Array(RADIANCE_CHANNELS * cells);
    }

    loadAll(modelsDir) {
        const base = modelsDir.replace(/\\/g, '/').replace(/\/$/, '');
        this.loadedModels = [];
        for (const s of MODEL_SPECS) {
            const count = loadModelSafetensors(`${base}/${s.file}`, this.models[s.key], s.prefix);
            this.loadedModels.push({ file: s.file, tensors: count, params: this.models[s.key].paramCount() });
        }
        return this.loadedModels;
    }

    saveAll(modelsDir) {
        const base = modelsDir.replace(/\\/g, '/').replace(/\/$/, '');
        for (const s of MODEL_SPECS) {
            saveModelSafetensors(`${base}/${s.file}`, this.models[s.key], s.prefix);
        }
    }

    totalParamCount() {
        let n = 0;
        for (const m of Object.values(this.models)) n += m.paramCount();
        return n;
    }

    // samp: channel-major SAMPLE_CHANNELS x gw x gh block from LuminaRenderEngine.sampleGrid.
    // Returns the denoised V/E/G planes (E, G log1p-compressed) for the compose pass.
    infer(samp, gw, gh) {
        const t0 = Date.now();
        this._ensureGrid(gw, gh);
        const cells = gw * gh;
        for (const s of MODEL_SPECS) {
            packInput(s.key, samp, cells, this.inHost[s.key]);
            this.inT[s.key].upload(this.inHost[s.key]);
        }
        const rad = this.radiance;
        let off = 0;
        for (const s of MODEL_SPECS) {
            this.models[s.key].forward(this.inT[s.key], 1, gh, gw, false).download(rad.subarray(off, off + s.cOut * cells));
            off += s.cOut * cells;
        }
        // Diffuse residual back onto its coarse base (rad planes 1..3).
        for (let k = 0; k < 3; k++) {
            const dst = (1 + k) * cells, base = (COARSE_PLANE + k) * cells;
            for (let i = 0; i < cells; i++) rad[dst + i] += samp[base + i];
        }
        this.lastInferMs = Date.now() - t0;
        return rad;
    }

    // Mean time of the three forward passes alone (GPU), on the grid of the last infer().
    benchmarkPureNeuralMs(iters = 20) {
        const g = bro.tensor;
        g.sync();
        const t0 = Date.now();
        for (let i = 0; i < iters; i++) {
            for (const s of MODEL_SPECS) this.models[s.key].forward(this.inT[s.key], 1, this.gh, this.gw, false);
        }
        g.sync();
        return (Date.now() - t0) / iters;
    }
}

export { SAMPLE_CHANNELS };
