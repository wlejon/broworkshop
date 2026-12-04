// PlanetForge Hand-Editable Multi-Scale Seamless Organ UNet (Native bro.tensor)
// Supports:
// - boundaryMode: 'cube' (exact 6-face spherical halo exchange), 'torus' (seamless wrap), 'reflect'
// - Conditioning: optional sinusoidal timestep embedding + planet genome vector (for Rectified Flow / Composer)
// - Named, inspectable, graftable, widenable physical organs at every resolution stage
// - Exact GPU forward + backward with zero Python

const nn = require('./nn.js');
const phys = require('./phys_organs.js');
const attn = require('./attn_organs.js');
const gpu = nn.gpu;

class PlanetUNet {
    constructor(spec, seed = 42) {
        this.spec = JSON.parse(JSON.stringify(spec));
        this.store = new nn.ParamStore(seed);
        this.scratch = new nn.ScratchPool();
        this.inCh = spec.inCh;
        this.outCh = spec.outCh;
        this.condDim = spec.condDim || 0;
        this.timeDim = spec.timeDim || 0; // if > 0, prepend sinusoidal t embedding of this dim
        this.widths = spec.widths;        // e.g. [32, 64, 128, 192]
        this.levels = this.widths.length; // 3 or 4 stages
        this.organsCfg = spec.organs || {};

        const C = this.widths;
        const cDim = this.condDim;

        // Time / genome conditioning MLP (optional)
        if (cDim > 0) {
            const rawDim = (this.timeDim || 0) + (spec.genomeDim || 0);
            this.rawCondDim = rawDim;
            this.condFc1W = this.store.add('cond.fc1.W', cDim, rawDim, { organ: 'cond_mlp', init: 'xavier' });
            this.condFc1B = this.store.add('cond.fc1.b', cDim, 1, { organ: 'cond_mlp', init: 'zero' });
            this.condFc2W = this.store.add('cond.fc2.W', cDim, cDim, { organ: 'cond_mlp', init: 'xavier' });
            this.condFc2B = this.store.add('cond.fc2.b', cDim, 1, { organ: 'cond_mlp', init: 'zero' });
        }

        // Stem
        this.stem = new nn.SeamConv2D(this.store, 'stem', this.inCh, C[0], 3, { organ: 'stem' });

        // Encoder stages
        this.encBlocks = [];
        this.downs = [];
        const encDepths = spec.encDepths || C.map(() => 1);
        for (let lv = 0; lv < this.levels; lv++) {
            const blks = [];
            const depth = encDepths[lv] || 1;
            for (let b = 0; b < depth; b++) {
                const dil = (lv >= this.levels - 2 && b === depth - 1 && spec.useDilation !== false) ? 2 : 1;
                blks.push(new nn.GeoResOrgan(this.store, `enc${lv}_b${b}`, C[lv], {
                    organ: `enc_s${lv}`,
                    dil,
                    condDim: cDim,
                    zeroInit: b > 0, // preserve function when grafting extra blocks!
                }));
            }
            this.encBlocks.push(blks);
            if (lv < this.levels - 1) {
                this.downs.push(new nn.SeamConv2D(this.store, `down${lv}`, C[lv], C[lv + 1], 1, { organ: `down_s${lv}` }));
            }
        }

        // Bottleneck organs (deep global spherical/tectonic context + optional global 6-face attention!)
        const botDepth = spec.botDepth || 2;
        this.botBlocks = [];
        const Cbot = C[this.levels - 1];
        for (let b = 0; b < botDepth; b++) {
            this.botBlocks.push(new nn.GeoResOrgan(this.store, `bot_b${b}`, Cbot, {
                organ: 'tectonic_core',
                dil: (b % 2 === 1) ? 2 : 1,
                condDim: cDim,
                zeroInit: b >= 1,
            }));
            if (this.organsCfg.sphereAttn && b === 0) {
                this.botBlocks.push(new attn.SphericalSelfAttnOrgan(this.store, `bot_sattn${b}`, Cbot, {
                    numHeads: this.organsCfg.attnHeads || 4,
                    organ: 'sphere_attn',
                }));
            }
            if (this.organsCfg.regimeXAttn && b === 0) {
                this.botBlocks.push(new attn.RegimeCrossAttnOrgan(this.store, `bot_xattn${b}`, Cbot, {
                    condDim: cDim,
                    numTokens: this.organsCfg.regimeTokens || 16,
                    ctxDim: this.organsCfg.regimeDim || 64,
                    numHeads: this.organsCfg.attnHeads || 4,
                    organ: 'regime_xattn',
                }));
            }
        }

        // Decoder stages (upsample + skip fuse + named geological organs)
        this.upFuses = [];
        this.decBlocks = [];
        const decDepths = spec.decDepths || C.map(() => 1);
        for (let lv = this.levels - 2; lv >= 0; lv--) {
            this.upFuses[lv] = new nn.SeamConv2D(this.store, `upfuse${lv}`, C[lv + 1] + C[lv], C[lv], 1, { organ: `dec_s${lv}` });
            const blks = [];
            const depth = decDepths[lv] || 1;
            for (let b = 0; b < depth; b++) {
                blks.push(new nn.GeoResOrgan(this.store, `dec${lv}_b${b}`, C[lv], {
                    organ: `dec_s${lv}`,
                    dil: 1,
                    condDim: cDim,
                    zeroInit: b > 0,
                }));
            }
            // Optional hand-built geological physical organs!
            if (this.organsCfg.orogeny && lv <= (this.organsCfg.orogenyMaxLevel ?? 1)) {
                blks.push(new phys.PlateOrogenyOrgan(this.store, `dec${lv}_orogeny`, C[lv], {
                    organ: 'orogeny_organ',
                    projC: this.organsCfg.orogenyProjC || 4,
                    zeroInit: !!this.organsCfg.zeroInitPhys,
                }));
            }
            if (this.organsCfg.impact && lv <= (this.organsCfg.impactMaxLevel ?? 1)) {
                blks.push(new phys.RadialImpactOrgan(this.store, `dec${lv}_impact`, C[lv], {
                    organ: 'impact_organ',
                    projC: this.organsCfg.impactProjC || 4,
                    zeroInit: !!this.organsCfg.zeroInitPhys,
                }));
            }
            if (this.organsCfg.drainage && lv <= (this.organsCfg.drainageMaxLevel ?? 1)) {
                blks.push(new phys.DendriticDrainageOrgan(this.store, `dec${lv}_drainage`, C[lv], {
                    organ: 'drainage_organ',
                    projC: this.organsCfg.drainageProjC || 4,
                    zeroInit: !!this.organsCfg.zeroInitPhys,
                }));
            }
            // Optional grafted physics-informed Strata organ on fine/mid decoder stages
            if (this.organsCfg.strata && lv <= (this.organsCfg.strataMaxLevel ?? 1)) {
                blks.push(new nn.StrataEscarpmentOrgan(this.store, `dec${lv}_strata`, C[lv], {
                    organ: 'strata_organ',
                    bands: this.organsCfg.strataBands || 6,
                }));
            }
            // Optional grafted Stochastic detail injection bypass on finest decoder stage(s)
            if (this.organsCfg.stochastic && lv <= (this.organsCfg.stochMaxLevel ?? 0)) {
                blks.push(new nn.StochasticDetailOrgan(this.store, `dec${lv}_stoch`, C[lv], {
                    organ: 'stoch_detail',
                    noiseC: this.organsCfg.noiseC || 4,
                }));
            }
            this.decBlocks[lv] = blks;
        }

        // Head
        this.headNorm = new nn.ChannelRMSNorm2D(this.store, 'head.norm', C[0], 'head');
        this.headConv = new nn.SeamConv2D(this.store, 'head.conv', C[0], this.outCh, 3, {
            organ: 'head',
            initScale: 0.1,
        });

        this.act = new Map();
    }

    _act(key, rows, cols) {
        let t = this.act.get(key);
        if (!t) { t = gpu.createTensor(rows, cols); this.act.set(key, t); }
        else if (t.rows !== rows || t.cols !== cols) t.resize(rows, cols);
        return t;
    }

    inspect() {
        const total = this.store.totalParams();
        const orgs = this.store.organSummary();
        console.log(`[PlanetUNet "${this.spec.name}"] total=${(total / 1e6).toFixed(2)}M params, widths=[${this.widths.join(',')}]`);
        for (const [k, v] of Object.entries(orgs)) {
            console.log(`  organ ${k.padEnd(16)}: ${(v.params / 1e6).toFixed(3)}M (${v.tensors} tensors)${v.frozen ? ' [FROZEN]' : ''}`);
        }
        return total;
    }

    // Build conditioning embedding tensor (N, condDim) from rawCond (N, rawCondDim)
    _forwardCond(rawCond, N, save) {
        if (this.condDim <= 0 || !rawCond) return null;
        const h1 = save ? this._act('c_h1', N, this.condDim) : this.scratch.get('c_h1', N, this.condDim);
        const a1 = save ? this._act('c_a1', N, this.condDim) : this.scratch.get('c_a1', N, this.condDim);
        const h2 = save ? this._act('c_h2', N, this.condDim) : this.scratch.get('c_h2', N, this.condDim);
        const out = save ? this._act('c_out', N, this.condDim) : this.scratch.get('c_out', N, this.condDim);
        if (save) {
            const rc = this._act('c_raw', N, this.rawCondDim);
            gpu.copyD2D(rawCond, 0, rc, 0, N * this.rawCondDim);
        }
        gpu.linearForwardBatched(this.condFc1W.t, this.condFc1B.t, rawCond, h1);
        gpu.siluForward(h1, a1);
        gpu.linearForwardBatched(this.condFc2W.t, this.condFc2B.t, a1, h2);
        gpu.siluForward(h2, out);
        return out;
    }

    _backwardCond(dOut, N) {
        if (this.condDim <= 0 || !dOut) return;
        const h1 = this.act.get('c_h1'), a1 = this.act.get('c_a1'), h2 = this.act.get('c_h2'), rc = this.act.get('c_raw');
        const dh2 = this.scratch.get('c_dh2', N, this.condDim);
        const da1 = this.scratch.get('c_da1', N, this.condDim);
        const dh1 = this.scratch.get('c_dh1', N, this.condDim);
        const dRaw = this.scratch.get('c_draw', N, this.rawCondDim);
        gpu.siluBackward(h2, dOut, dh2);
        gpu.linearBackwardBatched(this.condFc2W.t, a1, dh2, da1, this.condFc2W.g, this.condFc2B.g);
        gpu.siluBackward(h1, da1, dh1);
        gpu.linearBackwardBatched(this.condFc1W.t, rc, dh1, dRaw, this.condFc1W.g, this.condFc1B.g);
    }

    forward(X, N, H, W, mode, Y, { rawCond = null, noise = null, save = false } = {}) {
        const C = this.widths;
        const sc = this.scratch;
        const cond = this._forwardCond(rawCond, N, save);

        // Stem
        let cur = save ? this._act('stem_o', N, C[0] * H * W) : sc.get('u_cur0', N, C[0] * H * W);
        this.stem.forward(X, N, H, W, mode, cur, sc, save);

        const skips = [];
        const dims = [];
        let h = H, w = W;

        // Encoder
        for (let lv = 0; lv < this.levels; lv++) {
            dims.push([h, w]);
            const blks = this.encBlocks[lv];
            for (let b = 0; b < blks.length; b++) {
                const nxt = save ? this._act(`e_${lv}_${b}`, N, C[lv] * h * w) : sc.get(`u_e_${b % 2}`, N, C[lv] * h * w);
                blks[b].forward(cur, cond, N, h, w, mode, nxt, sc, save);
                cur = nxt;
            }
            if (lv < this.levels - 1) {
                // Save skip tensor for decoder
                const sk = this._act(`skip_${lv}`, N, C[lv] * h * w);
                gpu.copyD2D(cur, 0, sk, 0, N * C[lv] * h * w);
                skips[lv] = sk;

                const h2 = h >> 1, w2 = w >> 1;
                const ds = save ? this._act(`ds_${lv}`, N, C[lv] * h2 * w2) : sc.get('u_ds', N, C[lv] * h2 * w2);
                gpu.downsampleAvg2xForward(cur, N, C[lv], h, w, ds);
                const lift = save ? this._act(`dl_${lv}`, N, C[lv + 1] * h2 * w2) : sc.get('u_dl', N, C[lv + 1] * h2 * w2);
                this.downs[lv].forward(ds, N, h2, w2, mode, lift, sc, save);
                cur = lift;
                h = h2; w = w2;
            }
        }

        // Bottleneck
        const Cbot = C[this.levels - 1];
        for (let b = 0; b < this.botBlocks.length; b++) {
            const blk = this.botBlocks[b];
            const nxt = save ? this._act(`bot_${b}`, N, Cbot * h * w) : sc.get(`u_b_${b % 2}`, N, Cbot * h * w);
            if (blk instanceof attn.SphericalSelfAttnOrgan) {
                blk.forward(cur, N, h, w, mode, nxt, sc, save);
            } else {
                blk.forward(cur, cond, N, h, w, mode, nxt, sc, save);
            }
            cur = nxt;
        }

        // Decoder
        for (let lv = this.levels - 2; lv >= 0; lv--) {
            const [th, tw] = dims[lv];
            const up = save ? this._act(`up_${lv}`, N, C[lv + 1] * th * tw) : sc.get('u_up', N, C[lv + 1] * th * tw);
            if (mode === 'cube' || mode === 'torus') {
                // Seamless halo-padded 2x bilinear upsample: zero seam across cube/torus edges!
                const hp = h + 2, wp = w + 2;
                const padded = sc.get('u_up_pad', N, C[lv + 1] * hp * wp);
                const upFull = sc.get('u_up_full', N, C[lv + 1] * (hp * 2) * (wp * 2));
                nn.boundaryPadForward(cur, N, C[lv + 1], h, w, 1, mode, padded, sc);
                gpu.upsampleBilinear2xForward(padded, N, C[lv + 1], hp, wp, upFull);
                gpu.slice2dForward(upFull, N, C[lv + 1], hp * 2, wp * 2, 2, 2, th, tw, up);
            } else {
                gpu.upsampleBilinear2xForward(cur, N, C[lv + 1], h, w, up);
            }
            const cat = save ? this._act(`cat_${lv}`, N, (C[lv + 1] + C[lv]) * th * tw) : sc.get('u_cat', N, (C[lv + 1] + C[lv]) * th * tw);
            gpu.concatNchwChannels([up, skips[lv]], N, th, tw, [C[lv + 1], C[lv]], cat);
            let fused = save ? this._act(`fuse_${lv}`, N, C[lv] * th * tw) : sc.get('u_fuse', N, C[lv] * th * tw);
            this.upFuses[lv].forward(cat, N, th, tw, mode, fused, sc, save);
            cur = fused;
            h = th; w = tw;

            const blks = this.decBlocks[lv];
            for (let b = 0; b < blks.length; b++) {
                const blk = blks[b];
                const nxt = save ? this._act(`d_${lv}_${b}`, N, C[lv] * h * w) : sc.get(`u_d_${b % 2}`, N, C[lv] * h * w);
                if (blk instanceof nn.GeoResOrgan) {
                    blk.forward(cur, cond, N, h, w, mode, nxt, sc, save);
                } else if (blk instanceof nn.StochasticDetailOrgan) {
                    const nIn = (noise && lv === 0) ? noise : sc.get('u_znoise', N, blk.noiseC * h * w);
                    if (!noise || lv !== 0) gpu.randn((Date.now() & 0xffff) + lv * 17, 0, nIn);
                    blk.forward(cur, nIn, N, h, w, mode, nxt, sc, save);
                } else {
                    // StrataEscarpmentOrgan, PlateOrogenyOrgan, RadialImpactOrgan, DendriticDrainageOrgan
                    blk.forward(cur, N, h, w, mode, nxt, sc, save);
                }
                cur = nxt;
            }
        }

        // Head
        const hn = save ? this._act('head_n', N, C[0] * H * W) : sc.get('u_hn', N, C[0] * H * W);
        const ha = save ? this._act('head_a', N, C[0] * H * W) : sc.get('u_ha', N, C[0] * H * W);
        this.headNorm.forward(cur, N, H, W, hn, sc, save);
        gpu.siluForward(hn, ha);
        this.headConv.forward(ha, N, H, W, mode, Y, sc, save);

        if (save) { this._lastMeta = { N, H, W, mode, dims }; }
    }

    backward(dY, dX = null) {
        const { N, H, W, dims } = this._lastMeta;
        const C = this.widths;
        const sc = this.scratch;
        const dCond = this.condDim > 0 ? sc.get('u_dcond', N, this.condDim) : null;
        if (dCond) dCond.zero();

        // Head backward
        const dha = sc.get('b_ha', N, C[0] * H * W);
        const dhn = sc.get('b_hn', N, C[0] * H * W);
        let dCur = sc.get('b_cur0', N, C[0] * H * W);
        this.headConv.backward(dY, dha, sc);
        gpu.siluBackward(this.act.get('head_n'), dha, dhn);
        this.headNorm.backward(dhn, dCur, sc);

        const dSkips = [];

        // Decoder backward
        for (let lv = 0; lv <= this.levels - 2; lv++) {
            const [th, tw] = dims[lv];
            const [ch, cw] = dims[lv + 1];
            const blks = this.decBlocks[lv];
            for (let b = blks.length - 1; b >= 0; b--) {
                const blk = blks[b];
                const dPrev = sc.get(`b_d_${b % 2}`, N, C[lv] * th * tw);
                if (blk instanceof nn.GeoResOrgan) {
                    blk.backward(dCur, dPrev, dCond, sc);
                } else {
                    blk.backward(dCur, dPrev, sc);
                }
                dCur = dPrev;
            }
            const dCat = sc.get('b_cat', N, (C[lv + 1] + C[lv]) * th * tw);
            this.upFuses[lv].backward(dCur, dCat, sc);
            const dUp = sc.get('b_up', N, C[lv + 1] * th * tw);
            const dSk = this._act(`dskip_${lv}`, N, C[lv] * th * tw);
            gpu.concatNchwChannelsBackward(dCat, N, th, tw, [C[lv + 1], C[lv]], [dUp, dSk]);
            dSkips[lv] = dSk;

            const dCoarse = sc.get(`b_coarse_${lv}`, N, C[lv + 1] * ch * cw);
            if (this._lastMeta.mode === 'cube' || this._lastMeta.mode === 'torus') {
                const hp = ch + 2, wp = cw + 2;
                const dUpFull = sc.get('b_up_full', N, C[lv + 1] * (hp * 2) * (wp * 2));
                const dPad = sc.get('b_up_pad', N, C[lv + 1] * hp * wp);
                gpu.slice2dBackward(dUp, N, C[lv + 1], hp * 2, wp * 2, 2, 2, th, tw, dUpFull);
                gpu.upsampleBilinear2xBackward(dUpFull, N, C[lv + 1], hp, wp, dPad);
                nn.boundaryPadBackward(dPad, N, C[lv + 1], ch, cw, 1, this._lastMeta.mode, dCoarse, sc);
            } else {
                gpu.upsampleBilinear2xBackward(dUp, N, C[lv + 1], ch, cw, dCoarse);
            }
            dCur = dCoarse;
        }

        // Bottleneck backward
        const Cbot = C[this.levels - 1];
        const [bh, bw] = dims[this.levels - 1];
        for (let b = this.botBlocks.length - 1; b >= 0; b--) {
            const blk = this.botBlocks[b];
            const dPrev = sc.get(`b_bot_${b % 2}`, N, Cbot * bh * bw);
            if (blk instanceof attn.SphericalSelfAttnOrgan) {
                blk.backward(dCur, dPrev, sc);
            } else {
                blk.backward(dCur, dPrev, dCond, sc);
            }
            dCur = dPrev;
        }

        // Encoder backward
        for (let lv = this.levels - 1; lv >= 0; lv--) {
            const [eh, ew] = dims[lv];
            if (lv < this.levels - 1) {
                const [ch, cw] = dims[lv + 1];
                const dDs = sc.get('b_ds', N, C[lv] * ch * cw);
                this.downs[lv].backward(dCur, dDs, sc);
                const dFromDown = sc.get('b_fdown', N, C[lv] * eh * ew);
                gpu.downsampleAvg2xBackward(dDs, N, C[lv], eh, ew, dFromDown);
                gpu.addInplace(dFromDown, dSkips[lv]);
                dCur = dFromDown;
            }
            const blks = this.encBlocks[lv];
            for (let b = blks.length - 1; b >= 0; b--) {
                const dPrev = sc.get(`b_e_${b % 2}`, N, C[lv] * eh * ew);
                blks[b].backward(dCur, dPrev, dCond, sc);
                dCur = dPrev;
            }
        }

        // Stem backward
        const dIn = dX || sc.get('b_stem_dx', N, this.inCh * H * W);
        this.stem.backward(dCur, dIn, sc);

        // Conditioning MLP backward
        if (dCond) this._backwardCond(dCond, N);
    }

    save(basePath) {
        this.store.save(basePath, this.spec);
    }

    load(basePath, opts) {
        return this.store.load(basePath, opts);
    }

    widenFrom(oldBasePath, noiseScale = 1e-3) {
        return this.store.copyFromSmaller(oldBasePath, noiseScale);
    }
}

// Helper: build (N, timeDim + genomeDim) sinusoidal time + genome conditioning matrix
function buildFlowCondHost(tScalars, timeDim, genomeVec = null) {
    const N = tScalars.length;
    const gDim = genomeVec ? genomeVec.length : 0;
    const out = new Float32Array(N * (timeDim + gDim));
    const half = timeDim >> 1;
    for (let n = 0; n < N; n++) {
        const base = n * (timeDim + gDim);
        const t = tScalars[n];
        for (let i = 0; i < half; i++) {
            const freq = Math.exp(-Math.log(1000.0) * (i / Math.max(1, half - 1))) * Math.PI * 2;
            out[base + i] = Math.cos(t * freq);
            out[base + half + i] = Math.sin(t * freq);
        }
        for (let j = 0; j < gDim; j++) out[base + timeDim + j] = genomeVec[j];
    }
    return out;
}

module.exports = { PlanetUNet, buildFlowCondHost };
