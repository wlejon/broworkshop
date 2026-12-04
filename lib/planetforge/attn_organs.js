// PlanetForge v3 Native GPU Spherical Self-Attention & Geological Regime Cross-Attention Organs
// Uses bro.tensor's fused CUDA selfAttentionForwardTrain/Backward & crossAttentionForwardTrain/Backward:
//   1. SphericalSelfAttnOrgan : Global 6-face spherical multi-head self-attention with exact 3D S^2
//      (x, y, z) positional embedding so every continent, ocean basin & mountain arc coordinates globally!
//   2. RegimeCrossAttnOrgan   : Spatial tokens cross-attend to a learned bank of geological process
//      tokens (craton, orogeny, trench, archipelago, plateau, rift canyon, crater basin) conditioned
//      on the planet genome & flow time!

const nn = require('./nn.js');
const { faceDir } = require('./data.js');
const gpu = nn.gpu;

// Cache exact 3D unit-sphere coordinates (6*S*S, 3) on GPU for any cube-face resolution S
const _pos3dCache = new Map();
function getSpherePos3D(S) {
    if (_pos3dCache.has(S)) return _pos3dCache.get(S);
    const L = 6 * S * S;
    const arr = new Float32Array(L * 3);
    const d = new Float32Array(3);
    for (let f = 0; f < 6; f++) {
        for (let y = 0; y < S; y++) {
            const v = ((y + 0.5) / S) * 2 - 1;
            for (let x = 0; x < S; x++) {
                const u = ((x + 0.5) / S) * 2 - 1;
                faceDir(f, u, v, d, 0);
                const p = ((f * S + y) * S + x) * 3;
                arr[p] = d[0]; arr[p + 1] = d[1]; arr[p + 2] = d[2];
            }
        }
    }
    const t = gpu.createTensor(L, 3);
    t.upload(arr);
    _pos3dCache.set(S, t);
    return t;
}

// ============================================================================
// 1. Global 6-Face Spherical Multi-Head Self-Attention Organ
//    Treats all 6*S*S pixels across a cube-sphere as ONE unified sequence L=6*S*S!
// ============================================================================
class SphericalSelfAttnOrgan {
    constructor(store, name, C, { numHeads = 4, organ = 'sphere_attn', initScale = 0.25 } = {}) {
        this.name = name;
        this.organ = organ;
        this.C = C;
        this.numHeads = numHeads;

        this.norm = new nn.ChannelRMSNorm2D(store, name + '.norm', C, organ);
        this.posW = store.add(name + '.posW', C, 3, { organ, init: 'xavier', scale: 0.5 });
        this.posB = store.add(name + '.posB', C, 1, { organ, init: 'zero' });
        this.Wq = store.add(name + '.Wq', C, C, { organ, init: 'xavier', scale: 0.7 });
        this.Wk = store.add(name + '.Wk', C, C, { organ, init: 'xavier', scale: 0.7 });
        this.Wv = store.add(name + '.Wv', C, C, { organ, init: 'xavier', scale: 0.7 });
        this.Wo = store.add(name + '.Wo', C, C, { organ, init: 'xavier', scale: initScale });
        this.cache = {};
    }

    _buf(key, r, c) {
        let t = this.cache[key];
        if (!t) { t = gpu.createTensor(r, c); this.cache[key] = t; }
        else if (t.rows !== r || t.cols !== c) t.resize(r, c);
        return t;
    }

    forward(X, N, H, W, mode, Y, scratch, saveForBack = false) {
        const HW = H * W, L = N * HW, C = this.C;
        const xn = scratch.get('sa_xn', N, C * HW);
        this.norm.forward(X, N, H, W, xn, scratch, saveForBack);

        const seq = saveForBack ? this._buf('seq', L, C) : scratch.get('sa_seq', L, C);
        gpu.nchwToSequence(xn, N, C, H, W, seq);

        // Add exact 3D spherical positional embedding when operating on a 6-face cube-sphere
        if (mode === 'cube' && N === 6 && H === W) {
            const pos3 = getSpherePos3D(H);
            const posEmb = scratch.get('sa_pemb', L, C);
            gpu.linearForwardBatched(this.posW.t, this.posB.t, pos3, posEmb);
            gpu.addInplace(seq, posEmb);
        }

        const oSeq = scratch.get('sa_oseq', L, C);
        if (saveForBack) {
            const Qh = this._buf('Qh', L, C);
            const Kh = this._buf('Kh', L, C);
            const Vh = this._buf('Vh', L, C);
            const Attnh = this._buf('Attnh', this.numHeads * L, L);
            const Yc = this._buf('Yc', L, C);
            gpu.selfAttentionForwardTrain(seq, this.Wq.t, this.Wk.t, this.Wv.t, this.Wo.t, null, this.numHeads, Qh, Kh, Vh, Attnh, Yc, oSeq);
            this.cache.N = N; this.cache.H = H; this.cache.W = W; this.cache.mode = mode;
        } else {
            gpu.selfAttentionForward(seq, this.Wq.t, this.Wk.t, this.Wv.t, this.Wo.t, null, this.numHeads, oSeq);
        }

        const delta = scratch.get('sa_del', N, C * HW);
        gpu.sequenceToNchw(oSeq, N, C, H, W, delta);
        Y.resize(N, C * HW);
        gpu.copyD2D(X, 0, Y, 0, N * C * HW);
        gpu.addInplace(Y, delta);
    }

    backward(dY, dX, scratch) {
        const { N, H, W, mode, seq, Qh, Kh, Vh, Attnh, Yc } = this.cache;
        const HW = H * W, L = N * HW, C = this.C;

        const dOSeq = scratch.get('sa_doseq', L, C);
        const dSeq = scratch.get('sa_dseq', L, C);
        const gWq = scratch.get('sa_gwq', C, C);
        const gWk = scratch.get('sa_gwk', C, C);
        const gWv = scratch.get('sa_gwv', C, C);
        const gWo = scratch.get('sa_gwo', C, C);
        gpu.nchwToSequence(dY, N, C, H, W, dOSeq);

        gpu.selfAttentionBackward(
            dOSeq, seq, Qh, Kh, Vh, Attnh, Yc,
            this.Wq.t, this.Wk.t, this.Wv.t, this.Wo.t,
            null, this.numHeads, dSeq, gWq, gWk, gWv, gWo
        );
        if (!this.Wq.frozen) {
            gpu.addInplace(this.Wq.g, gWq);
            gpu.addInplace(this.Wk.g, gWk);
            gpu.addInplace(this.Wv.g, gWv);
            gpu.addInplace(this.Wo.g, gWo);
        }

        if (mode === 'cube' && N === 6 && H === W && !this.posW.frozen) {
            const pos3 = getSpherePos3D(H);
            const dPos3 = scratch.get('sa_dpos3', L, 3);
            gpu.linearBackwardBatched(this.posW.t, pos3, dSeq, dPos3, this.posW.g, this.posB.g);
        }

        const dXn = scratch.get('sa_dxn', N, C * HW);
        const dBr = scratch.get('sa_dbr', N, C * HW);
        gpu.sequenceToNchw(dSeq, N, C, H, W, dXn);
        this.norm.backward(dXn, dBr, scratch);

        dX.resize(N, C * HW);
        gpu.copyD2D(dY, 0, dX, 0, N * C * HW);
        gpu.addInplace(dX, dBr);
    }
}

// ============================================================================
// 2. Geological Regime Cross-Attention Organ
//    Every spatial token on S^2 cross-attends to K learned geological process
//    tokens dynamically modulated by the planet genome + flow time conditioning!
// ============================================================================
class RegimeCrossAttnOrgan {
    constructor(store, name, C, { condDim = 64, numTokens = 16, ctxDim = 64, numHeads = 4, organ = 'regime_xattn', initScale = 0.25 } = {}) {
        this.name = name;
        this.organ = organ;
        this.C = C;
        this.condDim = condDim;
        this.numTokens = numTokens;
        this.ctxDim = ctxDim;
        this.numHeads = numHeads;

        this.norm = new nn.ChannelRMSNorm2D(store, name + '.norm', C, organ);
        // Learned geological prototype bank (numTokens, ctxDim)
        this.proto = store.add(name + '.proto', numTokens, ctxDim, { organ, init: 'xavier', scale: 0.8 });
        // Conditioning -> per-token modulation (numTokens * ctxDim, condDim)
        if (condDim > 0) {
            this.condW = store.add(name + '.condW', numTokens * ctxDim, condDim, { organ, init: 'xavier', scale: 0.4 });
            this.condB = store.add(name + '.condB', numTokens * ctxDim, 1, { organ, init: 'zero' });
        }
        this.Wq = store.add(name + '.Wq', C, C, { organ, init: 'xavier', scale: 0.7 });
        this.Wk = store.add(name + '.Wk', C, ctxDim, { organ, init: 'xavier', scale: 0.7 });
        this.Wv = store.add(name + '.Wv', C, ctxDim, { organ, init: 'xavier', scale: 0.7 });
        this.Wo = store.add(name + '.Wo', C, C, { organ, init: 'xavier', scale: initScale });
        this.cache = {};
    }

    _buf(key, r, c) {
        let t = this.cache[key];
        if (!t) { t = gpu.createTensor(r, c); this.cache[key] = t; }
        else if (t.rows !== r || t.cols !== c) t.resize(r, c);
        return t;
    }

    forward(X, cond, N, H, W, mode, Y, scratch, saveForBack = false) {
        const HW = H * W, L = N * HW, C = this.C;
        const K = this.numTokens, CD = this.ctxDim;

        const xn = scratch.get('xa_xn', N, C * HW);
        this.norm.forward(X, N, H, W, xn, scratch, saveForBack);
        const seq = saveForBack ? this._buf('seq', L, C) : scratch.get('xa_seq', L, C);
        gpu.nchwToSequence(xn, N, C, H, W, seq);

        // Build conditioned geological regime tokens Ctx (K, CD):
        // Uses row 0 of cond (all 6 faces of a planet share the same genome & flow time t!)
        const ctx = saveForBack ? this._buf('ctx', K, CD) : scratch.get('xa_ctx', K, CD);
        gpu.copyD2D(this.proto.t, 0, ctx, 0, K * CD);
        if (this.condDim > 0 && cond) {
            const c0 = saveForBack ? this._buf('c0', 1, this.condDim) : scratch.get('xa_c0', 1, this.condDim);
            gpu.copyD2D(cond, 0, c0, 0, this.condDim);
            const deltaFlat = scratch.get('xa_dflat', 1, K * CD);
            const deltaCtx = scratch.get('xa_dctx', K, CD);
            gpu.linearForwardBatched(this.condW.t, this.condB.t, c0, deltaFlat);
            gpu.copyD2D(deltaFlat, 0, deltaCtx, 0, K * CD);
            gpu.addInplace(ctx, deltaCtx);
        }

        const oSeq = scratch.get('xa_oseq', L, C);
        if (saveForBack) {
            const Qh = this._buf('Qh', L, C);
            const Kh = this._buf('Kh', K, C);
            const Vh = this._buf('Vh', K, C);
            const Attnh = this._buf('Attnh', this.numHeads * L, K);
            const Yc = this._buf('Yc', L, C);
            gpu.crossAttentionForwardTrain(seq, ctx, this.Wq.t, this.Wk.t, this.Wv.t, this.Wo.t, null, this.numHeads, Qh, Kh, Vh, Attnh, Yc, oSeq);
            this.cache.N = N; this.cache.H = H; this.cache.W = W; this.cache.hasCond = !!(this.condDim > 0 && cond);
        } else {
            gpu.crossAttentionForward(seq, ctx, this.Wq.t, this.Wk.t, this.Wv.t, this.Wo.t, null, this.numHeads, oSeq);
        }

        const delta = scratch.get('xa_del', N, C * HW);
        gpu.sequenceToNchw(oSeq, N, C, H, W, delta);
        Y.resize(N, C * HW);
        gpu.copyD2D(X, 0, Y, 0, N * C * HW);
        gpu.addInplace(Y, delta);
    }

    backward(dY, dX, dCond, scratch) {
        const { N, H, W, seq, ctx, Qh, Kh, Vh, Attnh, Yc, hasCond } = this.cache;
        const HW = H * W, L = N * HW, C = this.C;
        const K = this.numTokens, CD = this.ctxDim;

        const dOSeq = scratch.get('xa_doseq', L, C);
        const dSeq = scratch.get('xa_dseq', L, C);
        const dCtx = scratch.get('xa_dctx_b', K, CD);
        const gWq = scratch.get('xa_gwq', C, C);
        const gWk = scratch.get('xa_gwk', C, CD);
        const gWv = scratch.get('xa_gwv', C, CD);
        const gWo = scratch.get('xa_gwo', C, C);
        gpu.nchwToSequence(dY, N, C, H, W, dOSeq);

        gpu.crossAttentionBackward(
            dOSeq, seq, ctx, Qh, Kh, Vh, Attnh, Yc,
            this.Wq.t, this.Wk.t, this.Wv.t, this.Wo.t,
            null, this.numHeads, dSeq, dCtx, gWq, gWk, gWv, gWo
        );

        if (!this.Wq.frozen) {
            gpu.addInplace(this.Wq.g, gWq);
            gpu.addInplace(this.Wk.g, gWk);
            gpu.addInplace(this.Wv.g, gWv);
            gpu.addInplace(this.Wo.g, gWo);
        }
        if (!this.proto.frozen) {
            gpu.addInplace(this.proto.g, dCtx);
        }

        if (hasCond) {
            const dFlat = scratch.get('xa_df_b', 1, K * CD);
            const dC0 = scratch.get('xa_dc0', 1, this.condDim);
            gpu.copyD2D(dCtx, 0, dFlat, 0, K * CD);
            gpu.linearBackwardBatched(this.condW.t, this.cache.c0, dFlat, dC0, this.condW.g, this.condB.g);
            if (dCond) {
                // Accumulate gradient into row 0 of dCond (matching forward's row-0 read!)
                const dstRow = scratch.get('xa_drow', 1, this.condDim);
                gpu.copyD2D(dCond, 0, dstRow, 0, this.condDim);
                gpu.addInplace(dstRow, dC0);
                gpu.copyD2D(dstRow, 0, dCond, 0, this.condDim);
            }
        }

        const dXn = scratch.get('xa_dxn', N, C * HW);
        const dBr = scratch.get('xa_dbr', N, C * HW);
        gpu.sequenceToNchw(dSeq, N, C, H, W, dXn);
        this.norm.backward(dXn, dBr, scratch);

        dX.resize(N, C * HW);
        gpu.copyD2D(dY, 0, dX, 0, N * C * HW);
        gpu.addInplace(dX, dBr);
    }
}

module.exports = {
    SphericalSelfAttnOrgan,
    RegimeCrossAttnOrgan,
    getSpherePos3D,
};
