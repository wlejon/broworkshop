// lib/organ-kit.js — Reusable Grey-Box Neural Organ Toolkit for bro / broworkshop.
//
// Codifies the grey-box organ pattern:
//   - Physical stencils / conservation laws in brokernel (.bk)
//   - Tiny L1-cache-resident residual MLPs (OrganResMLP on bro.tensor, auto-generated vec4 .bk)
//   - Fast local cosine-warmup Adam welding + exact GPU/CPU parity + wall-clock Date.now() benchmarks

import {
    ensureTensorReady, LinearLayer, loadModelSafetensors, saveModelSafetensors,
} from "/lib/bro-nn.js";

export function organWeightCount(cIn, cOut, hidden = 32) {
    return hidden * cIn + hidden
         + hidden * hidden + hidden
         + cOut * hidden + cOut
         + cOut * cIn + cOut;
}

export class OrganResMLP {
    constructor(cIn, cOut, { hidden = 32, seed = 101, anchorMap = null, anchorBias = null, mlpScale = 0.04 } = {}) {
        const g = ensureTensorReady();
        this.cIn = cIn;
        this.cOut = cOut;
        this.hidden = hidden;

        this.fc1 = new LinearLayer(cIn, hidden, { act: 'silu', seed: seed + 1, scale: 0.75 });
        this.fc2 = new LinearLayer(hidden, hidden, { act: 'silu', seed: seed + 17, scale: 0.75 });
        this.fc3 = new LinearLayer(hidden, cOut, { act: 'none', seed: seed + 37, scale: mlpScale });
        this.skip = new LinearLayer(cIn, cOut, { act: 'none', seed: seed + 59, scale: 0.01 });

        if (anchorMap || anchorBias) {
            const w = new Float32Array(cOut * cIn);
            if (anchorMap) {
                for (const [row, col, val] of anchorMap) {
                    w[row * cIn + col] = val;
                }
            }
            this.skip.W.upload(w);
            if (anchorBias) {
                const b = new Float32Array(cOut);
                for (let i = 0; i < Math.min(cOut, anchorBias.length); i++) b[i] = anchorBias[i];
                this.skip.b.upload(b);
            } else {
                this.skip.b.zero();
            }
        }
        this._out = g.createTensor(1, cOut, 'fp32');
        this._dX = g.createTensor(1, cIn, 'fp32');
    }

    forward(X, B, train = false) {
        const g = bro.tensor;
        const h1 = this.fc1.forward(X, B, train);
        const h2 = this.fc2.forward(h1, B, train);
        const yMlp = this.fc3.forward(h2, B, train);
        const ySkip = this.skip.forward(X, B, train);
        this._out.resize(B, this.cOut, 'fp32');
        g.copyD2D(yMlp, 0, this._out, 0, B * this.cOut);
        g.addInplace(this._out, ySkip);
        return this._out;
    }

    backward(dY) {
        const g = bro.tensor;
        const dH2 = this.fc3.backward(dY);
        const dH1 = this.fc2.backward(dH2);
        const dX1 = this.fc1.backward(dH1);
        const dX2 = this.skip.backward(dY);
        this._dX.resize(dX1.rows, this.cIn, 'fp32');
        g.copyD2D(dX1, 0, this._dX, 0, dX1.size);
        g.addInplace(this._dX, dX2);
        return this._dX;
    }

    stepAdam(lr, step, opts) {
        this.fc1.stepAdam(lr, step, opts);
        this.fc2.stepAdam(lr, step, opts);
        this.fc3.stepAdam(lr, step, opts);
        this.skip.stepAdam(lr, step, opts);
    }

    namedTensors(prefix = 'organ') {
        return {
            ...this.fc1.namedTensors(`${prefix}.fc1`),
            ...this.fc2.namedTensors(`${prefix}.fc2`),
            ...this.fc3.namedTensors(`${prefix}.fc3`),
            ...this.skip.namedTensors(`${prefix}.skip`),
        };
    }

    paramCount() {
        return organWeightCount(this.cIn, this.cOut, this.hidden);
    }

    packInto(dst, off = 0) {
        let p = off;
        for (const t of [this.fc1.W, this.fc1.b, this.fc2.W, this.fc2.b, this.fc3.W, this.fc3.b, this.skip.W, this.skip.b]) {
            t.download(dst.subarray(p, p + t.size));
            p += t.size;
        }
        return p;
    }

    save(filePath, prefix = 'organ') {
        saveModelSafetensors(filePath, this, prefix);
    }

    load(filePath, prefix = 'organ') {
        return loadModelSafetensors(filePath, this, prefix);
    }

    predictHost(xHost, B) {
        const g = bro.tensor;
        const xT = g.createTensor(B, this.cIn, 'fp32');
        xT.upload(xHost.subarray(0, B * this.cIn));
        const yT = this.forward(xT, B, false);
        const out = new Float32Array(B * this.cOut);
        yT.download(out);
        return out;
    }
}

// Auto-generate zero-local-array brokernel (.bk) vec4 register evaluators for OrganResMLP specs.
// Each spec: { name, cIn, cOut, hidden = 32, storeQual = 'read_store<f32, 1>' }
export function bkMlpSource(specs, { includeHeader = true } = {}) {
    const offsets = {};
    let totalFloats = 0;
    const hSet = new Set();
    const qualSet = new Set();

    for (const s of specs) {
        const h = s.hidden ?? 32;
        if (h % 4 !== 0 || h < 4 || h > 64) {
            throw new Error(`bkMlpSource: hidden=${h} must be a multiple of 4 in [4, 64]`);
        }
        hSet.add(h);
        qualSet.add(s.storeQual || 'read_store<f32, 1>');
        offsets[s.name] = totalFloats;
        totalFloats += organWeightCount(s.cIn, s.cOut, h);
    }

    const lines = [];
    if (includeHeader) {
        lines.push(`fn silu(x: f32) -> f32 { return x / (1.0 + exp(-clamp(x, -20.0, 20.0))); }`);
        lines.push(`fn silu4(v: vec4<f32>) -> vec4<f32> { return vec4<f32>(silu(v.x), silu(v.y), silu(v.z), silu(v.w)); }`);
    }

    const qualTag = (q) => (q.startsWith('rw_store') ? 'rw' : 'ro');
    for (const q of qualSet) {
        const qt = qualTag(q);
        lines.push(`fn dot_feat_${qt}(feat: ${q}, fBase: i32, w: read_store<f32, 1>, wBase: i32, n: i32) -> f32 {`);
        lines.push(`    var acc = 0.0;`);
        lines.push(`    for (var k = 0; k < n; k = k + 1) { acc += feat[fBase + k] * w[wBase + k]; }`);
        lines.push(`    return acc;`);
        lines.push(`}`);
        for (const h of hSet) {
            lines.push(`fn l1_${h}_${qt}(feat: ${q}, fBase: i32, w: read_store<f32, 1>, w1Off: i32, b1Off: i32, cIn: i32, j: i32) -> vec4<f32> {`);
            lines.push(`    let x0 = dot_feat_${qt}(feat, fBase, w, w1Off + (j + 0) * cIn, cIn) + w[b1Off + j + 0];`);
            lines.push(`    let x1 = dot_feat_${qt}(feat, fBase, w, w1Off + (j + 1) * cIn, cIn) + w[b1Off + j + 1];`);
            lines.push(`    let x2 = dot_feat_${qt}(feat, fBase, w, w1Off + (j + 2) * cIn, cIn) + w[b1Off + j + 2];`);
            lines.push(`    let x3 = dot_feat_${qt}(feat, fBase, w, w1Off + (j + 3) * cIn, cIn) + w[b1Off + j + 3];`);
            lines.push(`    return silu4(vec4<f32>(x0, x1, x2, x3));`);
            lines.push(`}`);
        }
    }

    for (const h of hSet) {
        const nV = h >> 2;
        const aParams = Array.from({ length: nV }, (_, k) => `a${k}: vec4<f32>`).join(', ');
        const aArgs = Array.from({ length: nV }, (_, k) => `a${k}`).join(', ');
        lines.push(`fn dot_${h}(${aParams}, w: read_store<f32, 1>, o: i32) -> f32 {`);
        lines.push(`    var s = 0.0;`);
        for (let k = 0; k < nV; k++) {
            const b = k * 4;
            lines.push(`    s += dot(a${k}, vec4<f32>(w[o + ${b}], w[o + ${b + 1}], w[o + ${b + 2}], w[o + ${b + 3}]));`);
        }
        lines.push(`    return s;`);
        lines.push(`}`);
        lines.push(`fn l2_${h}(${aParams}, w: read_store<f32, 1>, w2Off: i32, b2Off: i32, j: i32) -> vec4<f32> {`);
        lines.push(`    let x0 = dot_${h}(${aArgs}, w, w2Off + (j + 0) * ${h}) + w[b2Off + j + 0];`);
        lines.push(`    let x1 = dot_${h}(${aArgs}, w, w2Off + (j + 1) * ${h}) + w[b2Off + j + 1];`);
        lines.push(`    let x2 = dot_${h}(${aArgs}, w, w2Off + (j + 2) * ${h}) + w[b2Off + j + 2];`);
        lines.push(`    let x3 = dot_${h}(${aArgs}, w, w2Off + (j + 3) * ${h}) + w[b2Off + j + 3];`);
        lines.push(`    return silu4(vec4<f32>(x0, x1, x2, x3));`);
        lines.push(`}`);
    }

    for (const s of specs) {
        const h = s.hidden ?? 32;
        const nV = h >> 2;
        const q = s.storeQual || 'read_store<f32, 1>';
        const qt = qualTag(q);
        const off = offsets[s.name];
        const w1Off = off;
        const b1Off = w1Off + h * s.cIn;
        const w2Off = b1Off + h;
        const b2Off = w2Off + h * h;
        const w3Off = b2Off + h;
        const b3Off = w3Off + s.cOut * h;
        const wsOff = b3Off + s.cOut;
        const bsOff = wsOff + s.cOut * s.cIn;

        const aArgs = Array.from({ length: nV }, (_, k) => `a${k}`).join(', ');
        const bArgs = Array.from({ length: nV }, (_, k) => `b${k}`).join(', ');
        const retType = s.cOut === 1 ? 'f32' : (s.cOut <= 4 ? `vec${s.cOut}<f32>` : 'void');

        if (s.cOut <= 4) {
            lines.push(`fn eval_${s.name}(feat: ${q}, fBase: i32, w: read_store<f32, 1>) -> ${retType} {`);
        } else {
            const dq = s.dstQual || 'rw_store<f32, 1>';
            lines.push(`fn eval_${s.name}_write(feat: ${q}, fBase: i32, w: read_store<f32, 1>, dst: ${dq}, dBase: i32, dStride: i32) {`);
        }
        for (let k = 0; k < nV; k++) {
            lines.push(`    let a${k} = l1_${h}_${qt}(feat, fBase, w, ${w1Off}, ${b1Off}, ${s.cIn}, ${k * 4});`);
        }
        for (let k = 0; k < nV; k++) {
            lines.push(`    let b${k} = l2_${h}(${aArgs}, w, ${w2Off}, ${b2Off}, ${k * 4});`);
        }
        if (s.cOut === 1) {
            lines.push(`    return dot_${h}(${bArgs}, w, ${w3Off}) + w[${b3Off}] + dot_feat_${qt}(feat, fBase, w, ${wsOff}, ${s.cIn}) + w[${bsOff}];`);
        } else if (s.cOut <= 4) {
            const outs = [];
            for (let c = 0; c < s.cOut; c++) {
                lines.push(`    let o${c} = dot_${h}(${bArgs}, w, ${w3Off + c * h}) + w[${b3Off + c}] + dot_feat_${qt}(feat, fBase, w, ${wsOff + c * s.cIn}, ${s.cIn}) + w[${bsOff + c}];`);
                outs.push(`o${c}`);
            }
            lines.push(`    return vec${s.cOut}<f32>(${outs.join(', ')});`);
        } else {
            lines.push(`    for (var c = 0; c < ${s.cOut}; c = c + 1) {`);
            lines.push(`        let y = dot_${h}(${bArgs}, w, ${w3Off} + c * ${h}) + w[${b3Off} + c] + dot_feat_${qt}(feat, fBase, w, ${wsOff} + c * ${s.cIn}, ${s.cIn}) + w[${bsOff} + c];`);
            lines.push(`        dst[dBase + c * dStride] = y;`);
            lines.push(`    }`);
        }
        lines.push(`}`);
    }

    return { code: lines.join('\n'), offsets, totalFloats };
}

// Reusable physical stencil & hard-invariant helpers for brokernel (.bk) modules.
export function bkStencilSource() {
    return /* brokernel */ `
fn minmod(a: f32, b: f32) -> f32 {
    if a * b <= 0.0 { return 0.0; }
    if abs(a) < abs(b) { return a; }
    return b;
}

fn b3_weight(d: i32) -> f32 {
    let a = abs(d);
    if a == 0 { return 0.375; }
    if a == 1 { return 0.25; }
    return 0.0625;
}

fn plane_edge_weight(n0: vec3<f32>, zPred: f32, nq: vec3<f32>, dq: f32, invRelScale: f32) -> f32 {
    let nd = max(0.0, dot(n0, nq));
    let nd2 = nd * nd;
    let nd4 = nd2 * nd2;
    let nd8 = nd4 * nd4;
    let nw = nd8 * nd8;
    let zq = 1.0 / max(0.02, dq);
    let dw = exp(-abs(zq - zPred) * invRelScale);
    return nw * dw;
}

fn capsule_clamp(p: vec3<f32>, a: vec3<f32>, b: vec3<f32>, r: f32) -> vec3<f32> {
    let ab = b - a;
    let len2 = max(1e-6, dot(ab, ab));
    let t = clamp(dot(p - a, ab) / len2, 0.0, 1.0);
    let q = a + ab * t;
    let d = p - q;
    let dist = length(d);
    if dist < r {
        if dist > 1e-5 { return q + d * (r / dist); }
        return q + vec3<f32>(0.0, 0.0, r);
    }
    return p;
}
`;
}

export function cosineLr(step, totalSteps, lrMax = 3e-3, lrMin = 5e-5, warmup = 50) {
    if (step < warmup) return lrMax * step / Math.max(1, warmup);
    const t = (step - warmup) / Math.max(1, totalSteps - warmup);
    return lrMin + 0.5 * (lrMax - lrMin) * (1 + Math.cos(Math.PI * Math.min(1, t)));
}

export function weldOrgan({
    model, steps = 1200, batchSize = 256, lrMax = 3e-3, lrMin = 5e-5, warmup = 60,
    fillBatch, logEvery = 300, label = 'organ',
}) {
    const g = ensureTensorReady();
    const xHost = new Float32Array(batchSize * model.cIn);
    const yHost = new Float32Array(batchSize * model.cOut);
    const xT = g.createTensor(batchSize, model.cIn, 'fp32');
    const yT = g.createTensor(batchSize, model.cOut, 'fp32');
    const dY = g.createTensor(batchSize, model.cOut, 'fp32');

    let ema = 0;
    const t0 = Date.now();
    for (let step = 1; step <= steps; step++) {
        fillBatch(xHost, yHost, step, batchSize);
        xT.upload(xHost);
        yT.upload(yHost);
        const pred = model.forward(xT, batchSize, true);
        const loss = g.mseVecForward(pred, yT);
        g.mseVecBackward(pred, yT, dY);
        model.backward(dY);
        const lr = cosineLr(step, steps, lrMax, lrMin, warmup);
        model.stepAdam(lr, step);
        ema = ema === 0 ? loss : ema * 0.94 + loss * 0.06;
        if (logEvery > 0 && (step % logEvery === 0 || step === steps)) {
            console.log(`[weld:${label}] step ${step}/${steps} lr=${lr.toExponential(2)} mse=${ema.toExponential(3)} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
        }
    }
    g.sync();
    return { emaLoss: ema, sec: (Date.now() - t0) / 1000 };
}

export function maxAbsDiff(a, b, len = Math.min(a.length, b.length)) {
    let m = 0;
    for (let i = 0; i < len; i++) {
        const d = Math.abs(a[i] - b[i]);
        if (d > m) m = d;
    }
    return m;
}

export function computeR2Mae(yTrue, yPred, stride = 1, ch = 0) {
    const N = (yTrue.length / stride) | 0;
    let sum = 0;
    for (let i = 0; i < N; i++) sum += yTrue[i * stride + ch];
    const mean = sum / Math.max(1, N);
    let mse = 0, mae = 0, sst = 0;
    for (let i = 0; i < N; i++) {
        const y = yTrue[i * stride + ch];
        const p = yPred[i * stride + ch];
        const d = p - y;
        mse += d * d;
        mae += Math.abs(d);
        sst += (y - mean) * (y - mean);
    }
    return { r2: 1 - mse / Math.max(1e-12, sst), mae: mae / Math.max(1, N), rmse: Math.sqrt(mse / Math.max(1, N)) };
}

export function computeAuroc(scores, labels) {
    const idx = Array.from({ length: scores.length }, (_, i) => i);
    idx.sort((a, b) => scores[b] - scores[a]);
    let pos = 0, neg = 0;
    for (let i = 0; i < labels.length; i++) if (labels[i]) pos++; else neg++;
    if (pos === 0 || neg === 0) return 0.5;
    let tp = 0, fp = 0, prevTp = 0, prevFp = 0, area = 0;
    for (let k = 0; k < idx.length; k++) {
        if (labels[idx[k]]) tp++; else fp++;
        area += (fp - prevFp) * (tp + prevTp) * 0.5;
        prevTp = tp; prevFp = fp;
    }
    return area / (pos * neg);
}

export function benchmarkWallMs(iters, fn, syncFn = null) {
    fn();
    if (syncFn) syncFn();
    const t0 = Date.now();
    for (let i = 0; i < iters; i++) fn();
    if (syncFn) syncFn();
    return (Date.now() - t0) / Math.max(1, iters);
}

export function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    return () => {
        s = (Math.imul(1664525, s) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}
