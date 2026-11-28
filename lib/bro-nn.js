// bro-nn.js — Pure-JS CUDA neural network layers, architectures, and .safetensors I/O over bro.tensor.
// Zero Python dependencies. Designed for real-time (<2 ms) multi-model inference and offline native training.

const fs = require('fs');

let _tensorInited = false;

export function ensureTensorReady() {
    if (!bro?.tensor?.available) {
        throw new Error('bro.tensor is unavailable in this build');
    }
    if (!_tensorInited) {
        bro.tensor.init();
        _tensorInited = true;
    }
    return bro.tensor;
}

function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    return () => {
        s = (Math.imul(1664525, s) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function initWeightTensor(rows, cols, fanIn, scale, seed) {
    const g = ensureTensorReady();
    const w = g.createTensor(rows, cols, 'fp32');
    const arr = new Float32Array(rows * cols);
    const rng = makeRng(seed);
    const std = Math.sqrt(2.0 / Math.max(1, fanIn)) * scale;
    for (let i = 0; i < arr.length; i += 2) {
        const u1 = Math.max(1e-7, rng());
        const u2 = rng();
        const r = Math.sqrt(-2 * Math.log(u1)) * std;
        const a = 6.283185307179586 * u2;
        arr[i] = r * Math.cos(a);
        if (i + 1 < arr.length) arr[i + 1] = r * Math.sin(a);
    }
    w.upload(arr);
    return w;
}

function applyActForward(act, pre, post) {
    const g = ensureTensorReady();
    if (act === 'silu') {
        g.siluForward(pre, post);
        return post;
    }
    if (act === 'tanh') {
        g.tanhForward(pre, post);
        return post;
    }
    if (act === 'relu') {
        g.reluForward(pre, post);
        return post;
    }
    return pre;
}

function applyActBackward(act, pre, post, dY, dPre) {
    const g = ensureTensorReady();
    if (act === 'silu') {
        g.siluBackward(pre, dY, dPre);
        return dPre;
    }
    if (act === 'tanh') {
        g.tanhBackward(post, dY, dPre);
        return dPre;
    }
    if (act === 'relu') {
        g.reluBackward(pre, dY, dPre);
        return dPre;
    }
    return dY;
}

export class Conv2dLayer {
    constructor(cIn, cOut, k = 3, opts = {}) {
        const g = ensureTensorReady();
        this.cIn = cIn;
        this.cOut = cOut;
        this.k = k;
        this.pad = opts.pad ?? ((k - 1) >> 1);
        this.stride = opts.stride ?? 1;
        this.act = opts.act ?? 'silu';
        const seed = opts.seed ?? 101;
        const scale = opts.scale ?? 1.0;

        this.W = initWeightTensor(cOut, cIn * k * k, cIn * k * k, scale, seed);
        this.b = g.createTensor(cOut, 1, 'fp32');
        this.b.zero();

        this._x = null;
        this._pre = g.createTensor(1, 1, 'fp32');
        this._post = g.createTensor(1, 1, 'fp32');
        this._dPre = g.createTensor(1, 1, 'fp32');
        this._dX = g.createTensor(1, 1, 'fp32');
        this._dW = null;
        this._dB = null;
        this._mW = null;
        this._vW = null;
        this._mB = null;
        this._vB = null;
    }

    _ensureAdam() {
        if (this._dW) return;
        const g = bro.tensor;
        this._dW = g.createTensor(this.W.rows, this.W.cols, 'fp32');
        this._dB = g.createTensor(this.b.rows, this.b.cols, 'fp32');
        this._mW = g.createTensor(this.W.rows, this.W.cols, 'fp32');
        this._vW = g.createTensor(this.W.rows, this.W.cols, 'fp32');
        this._mB = g.createTensor(this.b.rows, this.b.cols, 'fp32');
        this._vB = g.createTensor(this.b.rows, this.b.cols, 'fp32');
        this._mW.zero(); this._vW.zero(); this._mB.zero(); this._vB.zero();
    }

    forward(X, N, H, W_dim, train = false) {
        const g = bro.tensor;
        if (train) this._x = X;
        this._n = N; this._h = H; this._w = W_dim;
        this._hOut = Math.floor((H + 2 * this.pad - this.k) / this.stride) + 1;
        this._wOut = Math.floor((W_dim + 2 * this.pad - this.k) / this.stride) + 1;

        g.conv2dForward(
            X, this.W, this.b,
            N, this.cIn, H, W_dim, this.cOut,
            this.k, this.k, this.stride, this.stride, this.pad, this.pad, 1, 1, 1,
            this._pre
        );
        const out = applyActForward(this.act, this._pre, this._post);
        return { out, hOut: this._hOut, wOut: this._wOut };
    }

    backward(dY) {
        this._ensureAdam();
        const g = bro.tensor;
        const dPre = applyActBackward(this.act, this._pre, this._post, dY, this._dPre);
        this._dX.resize(this._n, this.cIn * this._h * this._w, 'fp32');
        this._dW.zero();
        this._dB.zero();
        g.conv2dBackwardInput(
            this.W, dPre,
            this._n, this.cIn, this._h, this._w, this.cOut,
            this.k, this.k, this.stride, this.stride, this.pad, this.pad, 1, 1, 1,
            this._dX
        );
        g.conv2dBackwardWeight(
            this._x, dPre,
            this._n, this.cIn, this._h, this._w, this.cOut,
            this.k, this.k, this.stride, this.stride, this.pad, this.pad, 1, 1, 1,
            this._dW
        );
        g.conv2dBackwardBias(dPre, this._n, this.cOut, this._hOut, this._wOut, this._dB);
        return this._dX;
    }

    stepAdam(lr, step, { beta1 = 0.9, beta2 = 0.999, eps = 1e-8 } = {}) {
        this._ensureAdam();
        const g = bro.tensor;
        g.clamp(this._dW, -4.0, 4.0);
        g.clamp(this._dB, -4.0, 4.0);
        g.adamStep(this.W, this._dW, this._mW, this._vW, lr, beta1, beta2, eps, step);
        g.adamStep(this.b, this._dB, this._mB, this._vB, lr, beta1, beta2, eps, step);
    }

    namedTensors(prefix) {
        return { [`${prefix}.weight`]: this.W, [`${prefix}.bias`]: this.b };
    }
}

export class LinearLayer {
    constructor(dIn, dOut, opts = {}) {
        const g = ensureTensorReady();
        this.dIn = dIn;
        this.dOut = dOut;
        this.act = opts.act ?? 'silu';
        this.W = initWeightTensor(dOut, dIn, dIn, opts.scale ?? 1.0, opts.seed ?? 301);
        this.b = g.createTensor(dOut, 1, 'fp32');
        this.b.zero();

        this._x = null;
        this._pre = g.createTensor(1, dOut, 'fp32');
        this._post = g.createTensor(1, dOut, 'fp32');
        this._dPre = g.createTensor(1, dOut, 'fp32');
        this._dX = g.createTensor(1, dIn, 'fp32');
        this._dW = null;
    }

    _ensureAdam() {
        if (this._dW) return;
        const g = bro.tensor;
        this._dW = g.createTensor(this.W.rows, this.W.cols, 'fp32');
        this._dB = g.createTensor(this.b.rows, this.b.cols, 'fp32');
        this._mW = g.createTensor(this.W.rows, this.W.cols, 'fp32');
        this._vW = g.createTensor(this.W.rows, this.W.cols, 'fp32');
        this._mB = g.createTensor(this.b.rows, this.b.cols, 'fp32');
        this._vB = g.createTensor(this.b.rows, this.b.cols, 'fp32');
        this._mW.zero(); this._vW.zero(); this._mB.zero(); this._vB.zero();
    }

    forward(X, B, train = false) {
        const g = bro.tensor;
        if (train) this._x = X;
        this._B = B;
        g.linearForwardBatched(this.W, this.b, X, this._pre);
        return applyActForward(this.act, this._pre, this._post);
    }

    backward(dY) {
        this._ensureAdam();
        const g = bro.tensor;
        const dPre = applyActBackward(this.act, this._pre, this._post, dY, this._dPre);
        this._dX.resize(this._B, this.dIn, 'fp32');
        this._dW.zero();
        this._dB.zero();
        g.linearBackwardBatched(this.W, this._x, dPre, this._dX, this._dW, this._dB);
        return this._dX;
    }

    stepAdam(lr, step, { beta1 = 0.9, beta2 = 0.999, eps = 1e-8 } = {}) {
        this._ensureAdam();
        const g = bro.tensor;
        g.clamp(this._dW, -4.0, 4.0);
        g.clamp(this._dB, -4.0, 4.0);
        g.adamStep(this.W, this._dW, this._mW, this._vW, lr, beta1, beta2, eps, step);
        g.adamStep(this.b, this._dB, this._mB, this._vB, lr, beta1, beta2, eps, step);
    }

    namedTensors(prefix) {
        return { [`${prefix}.weight`]: this.W, [`${prefix}.bias`]: this.b };
    }
}

export class ConvUNet2D {
    constructor(cIn, cOut, opts = {}) {
        const g = ensureTensorReady();
        const base = opts.base ?? 16;
        const scales = opts.scales ?? 3;
        const s = opts.seed ?? 101;
        this.cIn = cIn;
        this.cOut = cOut;
        this.base = base;
        this.scales = scales;
        const L = Math.max(2, scales - 1);
        this.levels = L;
        this.chs = [];
        for (let i = 0; i < L; i++) {
            this.chs.push(Math.min(base * 4, base * (i + 1)));
        }
        const cBot = Math.min(base * 6, this.chs[L - 1] + base);

        this.encA = [];
        this.encB = [];
        this.pools = [];
        this.skips = new Array(L);
        this.ups = [];
        this.concats = [];
        this.decA = [];
        this.decB = [];
        this._dUps = [];
        this._dSkips = [];
        this._dPools = [];

        let seedIdx = s;
        let inCh = cIn;
        for (let i = 0; i < L; i++) {
            const c = this.chs[i];
            this.encA.push(new Conv2dLayer(inCh, c, 3, { act: 'silu', seed: ++seedIdx }));
            this.encB.push(new Conv2dLayer(c, c, 3, { act: 'silu', seed: ++seedIdx }));
            this.pools.push(g.createTensor(1, 1, 'fp32'));
            this._dPools.push(g.createTensor(1, 1, 'fp32'));
            inCh = c;
        }
        this.b1 = new Conv2dLayer(this.chs[L - 1], cBot, 3, { act: 'silu', seed: ++seedIdx });
        this.b2 = new Conv2dLayer(cBot, this.chs[L - 1], 3, { act: 'silu', seed: ++seedIdx });

        let childC = this.chs[L - 1];
        for (let i = L - 1; i >= 0; i--) {
            const c = this.chs[i];
            this.ups.push(g.createTensor(1, 1, 'fp32'));
            this.concats.push(g.createTensor(1, 1, 'fp32'));
            this._dUps.push(g.createTensor(1, 1, 'fp32'));
            this._dSkips.push(g.createTensor(1, 1, 'fp32'));
            this.decA.push(new Conv2dLayer(childC + c, c, 3, { act: 'silu', seed: ++seedIdx }));
            this.decB.push(new Conv2dLayer(c, c, 3, { act: 'silu', seed: ++seedIdx }));
            childC = c;
        }
        this.head = new Conv2dLayer(this.chs[0], cOut, 3, { act: opts.outAct ?? 'none', seed: ++seedIdx, scale: 0.35 });
    }

    forward(X, N, H, W, train = false) {
        const g = bro.tensor;
        this._N = N; this._H = H; this._W = W;
        const L = this.levels;

        let cur = X;
        let h = H, w = W;
        for (let i = 0; i < L; i++) {
            cur = this.encA[i].forward(cur, N, h, w, train).out;
            const s = this.encB[i].forward(cur, N, h, w, train).out;
            this.skips[i] = s;
            g.downsampleAvg2xForward(s, N, this.chs[i], h, w, this.pools[i]);
            cur = this.pools[i];
            h >>= 1;
            w >>= 1;
        }

        cur = this.b1.forward(cur, N, h, w, train).out;
        cur = this.b2.forward(cur, N, h, w, train).out;

        let childC = this.chs[L - 1];
        for (let idx = 0; idx < L; idx++) {
            const i = L - 1 - idx;
            const hUp = h << 1, wUp = w << 1;
            g.upsampleBilinear2xForward(cur, N, childC, h, w, this.ups[idx]);
            g.concatNchwChannels([this.ups[idx], this.skips[i]], N, hUp, wUp, [childC, this.chs[i]], this.concats[idx]);
            cur = this.decA[idx].forward(this.concats[idx], N, hUp, wUp, train).out;
            cur = this.decB[idx].forward(cur, N, hUp, wUp, train).out;
            h = hUp;
            w = wUp;
            childC = this.chs[i];
        }
        return this.head.forward(cur, N, H, W, train).out;
    }

    backward(dY) {
        const g = bro.tensor;
        const N = this._N, H = this._H, W = this._W;
        const L = this.levels;

        let grad = this.head.backward(dY);

        for (let idx = L - 1; idx >= 0; idx--) {
            const i = L - 1 - idx;
            const hUp = H >> i, wUp = W >> i;
            const hDown = hUp >> 1, wDown = wUp >> 1;
            const childC = (i === L - 1) ? this.chs[L - 1] : this.chs[i + 1];

            grad = this.decB[idx].backward(grad);
            grad = this.decA[idx].backward(grad);

            this._dUps[idx].resize(N, childC * hUp * wUp, 'fp32');
            this._dSkips[idx].resize(N, this.chs[i] * hUp * wUp, 'fp32');
            g.concatNchwChannelsBackward(grad, N, hUp, wUp, [childC, this.chs[i]], [this._dUps[idx], this._dSkips[idx]]);

            this._dPools[i].resize(N, childC * hDown * wDown, 'fp32');
            g.upsampleBilinear2xBackward(this._dUps[idx], N, childC, hDown, wDown, this._dPools[i]);
            grad = this._dPools[i];
        }

        grad = this.b2.backward(grad);
        grad = this.b1.backward(grad);

        for (let i = L - 1; i >= 0; i--) {
            const h = H >> i, w = W >> i;
            const skipIdx = L - 1 - i;
            const dPool = this._dPools[i];
            dPool.resize(N, this.chs[i] * h * w, 'fp32');
            g.downsampleAvg2xBackward(grad, N, this.chs[i], h, w, dPool);
            g.addInplace(dPool, this._dSkips[skipIdx]);
            grad = this.encB[i].backward(dPool);
            grad = this.encA[i].backward(grad);
        }
        return grad;
    }

    _allLayers() {
        return [...this.encA, ...this.encB, this.b1, this.b2, ...this.decA, ...this.decB, this.head];
    }

    stepAdam(lr, step, opts) {
        for (const l of this._allLayers()) l.stepAdam(lr, step, opts);
    }

    namedTensors(prefix = 'unet') {
        const out = {};
        for (let i = 0; i < this.levels; i++) {
            Object.assign(out, this.encA[i].namedTensors(`${prefix}.e${i}a`));
            Object.assign(out, this.encB[i].namedTensors(`${prefix}.e${i}b`));
            Object.assign(out, this.decA[i].namedTensors(`${prefix}.d${i}a`));
            Object.assign(out, this.decB[i].namedTensors(`${prefix}.d${i}b`));
        }
        Object.assign(out, this.b1.namedTensors(`${prefix}.bota`));
        Object.assign(out, this.b2.namedTensors(`${prefix}.botb`));
        Object.assign(out, this.head.namedTensors(`${prefix}.head`));
        return out;
    }

    paramCount() {
        let n = 0;
        for (const l of this._allLayers()) n += l.W.size + l.b.size;
        return n;
    }
}

export class ConvResNet2D {
    constructor(cIn, cOut, opts = {}) {
        ensureTensorReady();
        const hidden = opts.hidden ?? 24;
        const nLayers = opts.layers ?? 3;
        const seed = opts.seed ?? 201;
        this.layers = [];
        for (let i = 0; i < nLayers; i++) {
            const inC = i === 0 ? cIn : hidden;
            const outC = i === nLayers - 1 ? cOut : hidden;
            const act = i === nLayers - 1 ? (opts.outAct ?? 'none') : 'silu';
            const scale = i === nLayers - 1 ? (opts.lastScale ?? 0.35) : 1.0;
            this.layers.push(new Conv2dLayer(inC, outC, 3, { act, seed: seed + i * 13, scale }));
        }
    }

    forward(X, N, H, W, train = false) {
        let cur = X;
        for (let i = 0; i < this.layers.length; i++) {
            cur = this.layers[i].forward(cur, N, H, W, train).out;
        }
        return cur;
    }

    backward(dY) {
        let grad = dY;
        for (let i = this.layers.length - 1; i >= 0; i--) {
            grad = this.layers[i].backward(grad);
        }
        return grad;
    }

    stepAdam(lr, step, opts) {
        for (let i = 0; i < this.layers.length; i++) this.layers[i].stepAdam(lr, step, opts);
    }

    namedTensors(prefix = 'convnet') {
        const out = {};
        for (let i = 0; i < this.layers.length; i++) {
            Object.assign(out, this.layers[i].namedTensors(`${prefix}.l${i}`));
        }
        return out;
    }

    paramCount() {
        let n = 0;
        for (const l of this.layers) n += l.W.size + l.b.size;
        return n;
    }
}

export class ResidualMLP {
    constructor(dims, opts = {}) {
        ensureTensorReady();
        const act = opts.act ?? 'silu';
        const outAct = opts.outAct ?? 'none';
        const seed = opts.seed ?? 301;
        this.layers = [];
        for (let i = 0; i < dims.length - 1; i++) {
            const isLast = i === dims.length - 2;
            this.layers.push(new LinearLayer(dims[i], dims[i + 1], {
                act: isLast ? outAct : act,
                seed: seed + i * 19,
                scale: isLast ? (opts.lastScale ?? 0.35) : 1.0,
            }));
        }
    }

    forward(X, B, train = false) {
        let cur = X;
        for (let i = 0; i < this.layers.length; i++) {
            cur = this.layers[i].forward(cur, B, train);
        }
        return cur;
    }

    backward(dY) {
        let grad = dY;
        for (let i = this.layers.length - 1; i >= 0; i--) {
            grad = this.layers[i].backward(grad);
        }
        return grad;
    }

    stepAdam(lr, step, opts) {
        for (let i = 0; i < this.layers.length; i++) this.layers[i].stepAdam(lr, step, opts);
    }

    namedTensors(prefix = 'mlp') {
        const out = {};
        for (let i = 0; i < this.layers.length; i++) {
            Object.assign(out, this.layers[i].namedTensors(`${prefix}.l${i}`));
        }
        return out;
    }

    paramCount() {
        let n = 0;
        for (const l of this.layers) n += l.W.size + l.b.size;
        return n;
    }
}

export function saveModelSafetensors(filePath, model, prefix) {
    const g = ensureTensorReady();
    const normPath = filePath.replace(/\\/g, '/');
    const dir = normPath.slice(0, normPath.lastIndexOf('/'));
    if (dir && !fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    const tensors = model.namedTensors(prefix);
    g.saveSafetensors(normPath, tensors);
    return Object.keys(tensors).length;
}

export function loadModelSafetensors(filePath, model, prefix) {
    const g = ensureTensorReady();
    const normPath = filePath.replace(/\\/g, '/');
    const file = g.openSafetensors(normPath);
    const tensors = model.namedTensors(prefix);
    const names = new Set(file.names());
    let loaded = 0;
    try {
        for (const [key, dst] of Object.entries(tensors)) {
            if (!names.has(key)) {
                throw new Error(`Missing tensor '${key}' in ${normPath}`);
            }
            const src = file.get(key, 'native');
            if (src.size !== dst.size) {
                throw new Error(`Tensor '${key}' size mismatch: file=${src.size} dst=${dst.size}`);
            }
            g.copyD2D(src, 0, dst, 0, dst.size);
            loaded++;
        }
    } finally {
        file.close();
    }
    return loaded;
}
