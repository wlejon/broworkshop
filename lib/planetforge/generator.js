// PlanetForge generator: a planet's 6-face cube map of elevation from a cascade of bro.tensor models,
// trained on the GeoSim corpus plus ETOPO1/MOLA/LOLA/Copernicus (training scripts beside this file).
//   1. Global seed, 6x32x32x4, rectified flow with CFG:
//        global_seed_flow_v2 (Earthlike, Impacted Earth; sculpt_global_v2.js)
//        crater_seed_flow_v1 (Mars, Moon; sculpt_crater_seed.js)
//   2. Macro cascade 32->64->128: a residual flow over the bilinear upsample, scaled by 1/resGain
//        macro_earth_flow_v1 / macro_crater_flow_v1 (sculpt_macro_flow.js)
//   3. erosion_v3_phys, 128->256->512: one residual 2x upsampler, normalised by local variance (sculpt_erosion_v3.js)
//   4. detail_bank_v1: four toroidal 256x256 micro-relief tiles the shader layers below the 512 base
//        (sculpt_composer_detail.js)
// The packed cube map's ridge-stress and drainage channels are computed from the final height
// (data.buildCubeGeoTargets), not predicted.

const fs = require('fs');
const data = require('./data.js');
const nn = require('./nn.js');
const { PlanetUNet, buildFlowCondHost } = require('./unet.js');
const { MODEL_DIR } = require('./paths.js');

const gpu = nn.gpu;

function loadModel(name) {
    const base = `${MODEL_DIR}/${name}`;
    const spec = JSON.parse(fs.readFileSync(base + '.planetforge.json', 'utf-8'));
    const net = new PlanetUNet(spec, 1);
    net.load(base, { strict: true });
    return net;
}

function seamlessUpsample2xGpu(src, N, C, H, W, mode, dst, scratch) {
    if (mode === 'cube' || mode === 'torus') {
        const hp = H + 2, wp = W + 2;
        const pad = scratch.get('su_pad', N, C * hp * wp);
        const full = scratch.get('su_full', N, C * (hp * 2) * (wp * 2));
        nn.boundaryPadForward(src, N, C, H, W, 1, mode, pad, scratch);
        gpu.upsampleBilinear2xForward(pad, N, C, hp, wp, full);
        gpu.slice2dForward(full, N, C, hp * 2, wp * 2, 2, 2, H * 2, W * 2, dst);
    } else {
        gpu.upsampleBilinear2xForward(src, N, C, H, W, dst);
    }
}

// Flat-plain-preserving local feature builder (matches sculpt_erosion_v3.js: varFloor = 16.0 -> 4m)
function buildLocalFeaturesV3Gpu(upH, N, H, W, mode, outFeats, outScale, seedKey, stepCounter, scratch) {
    const HW = H * W, Hp = H + 2, Wp = W + 2;
    const filt = nn.getSpatialFilters();

    const pad1 = scratch.get('ef_p1', N, Hp * Wp);
    const blur1 = scratch.get('ef_b1', N, HW);
    const pad2 = scratch.get('ef_p2', N, Hp * Wp);
    const blur2 = scratch.get('ef_b2', N, HW);
    const diff = scratch.get('ef_df', N, HW);
    const diffSq = scratch.get('ef_dsq', N, HW);
    const padSq = scratch.get('ef_psq', N, Hp * Wp);
    const var1 = scratch.get('ef_v1', N, HW);
    const padV = scratch.get('ef_pv', N, Hp * Wp);
    const var2 = scratch.get('ef_v2', N, HW);

    nn.boundaryPadForward(upH, N, 1, H, W, 1, mode, pad1, scratch);
    gpu.conv2dForward(pad1, filt.blur, null, N, 1, Hp, Wp, 1, 3, 3, 1, 1, 0, 0, 1, 1, 1, blur1);
    nn.boundaryPadForward(blur1, N, 1, H, W, 1, mode, pad2, scratch);
    gpu.conv2dForward(pad2, filt.blur, null, N, 1, Hp, Wp, 1, 3, 3, 1, 1, 0, 0, 1, 1, 1, blur2);

    gpu.copyD2D(upH, 0, diff, 0, N * HW);
    gpu.axpbyInplace(diff, blur2, 1.0, -1.0);
    gpu.copyD2D(diff, 0, diffSq, 0, N * HW);
    gpu.mulInplace(diffSq, diff);
    nn.boundaryPadForward(diffSq, N, 1, H, W, 1, mode, padSq, scratch);
    gpu.conv2dForward(padSq, filt.blur, null, N, 1, Hp, Wp, 1, 3, 3, 1, 1, 0, 0, 1, 1, 1, var1);
    nn.boundaryPadForward(var1, N, 1, H, W, 1, mode, padV, scratch);
    gpu.conv2dForward(padV, filt.blur, null, N, 1, Hp, Wp, 1, 3, 3, 1, 1, 0, 0, 1, 1, 1, var2);

    const gx = scratch.get('ef_gx', N, HW);
    const gy = scratch.get('ef_gy', N, HW);
    const lap = scratch.get('ef_lap', N, HW);
    gpu.conv2dForward(pad1, filt.dx, null, N, 1, Hp, Wp, 1, 3, 3, 1, 1, 0, 0, 1, 1, 1, gx);
    gpu.conv2dForward(pad1, filt.dy, null, N, 1, Hp, Wp, 1, 3, 3, 1, 1, 0, 0, 1, 1, 1, gy);
    gpu.conv2dForward(pad1, filt.lap, null, N, 1, Hp, Wp, 1, 3, 3, 1, 1, 0, 0, 1, 1, 1, lap);

    const varClamped = scratch.get('ef_vc', N, HW);
    gpu.copyD2D(var2, 0, varClamped, 0, N * HW);
    gpu.clamp(varClamped, 0.0, 1e12);
    gpu.addScalarInplace(varClamped, 16.0);
    const invScale = scratch.get('ef_isc', N, HW);
    gpu.rsqrtForward(varClamped, invScale);

    outScale.resize(N, HW);
    gpu.copyD2D(varClamped, 0, outScale, 0, N * HW);
    gpu.mulInplace(outScale, invScale);

    const c0 = scratch.get('ef_c0', N, HW), c1 = scratch.get('ef_c1', N, HW);
    const c2 = scratch.get('ef_c2', N, HW), c3 = scratch.get('ef_c3', N, HW);
    const c4 = scratch.get('ef_c4', N, HW), c5 = scratch.get('ef_c5', N, HW);
    const c6 = scratch.get('ef_c6', N, HW), c7 = scratch.get('ef_c7', N, HW);

    gpu.copyD2D(diff, 0, c0, 0, N * HW); gpu.mulInplace(c0, invScale); gpu.clamp(c0, -4.0, 4.0);
    gpu.copyD2D(gx, 0, c1, 0, N * HW);   gpu.mulInplace(c1, invScale); gpu.clamp(c1, -4.0, 4.0);
    gpu.copyD2D(gy, 0, c2, 0, N * HW);   gpu.mulInplace(c2, invScale); gpu.clamp(c2, -4.0, 4.0);
    gpu.copyD2D(lap, 0, c3, 0, N * HW);  gpu.mulInplace(c3, invScale); gpu.clamp(c3, -4.0, 4.0);

    gpu.copyD2D(upH, 0, c4, 0, N * HW); gpu.scaleInplace(c4, 1.0 / 3500.0); gpu.tanhForward(c4, c4);
    gpu.copyD2D(outScale, 0, c5, 0, N * HW); gpu.scaleInplace(c5, 1.0 / 180.0); gpu.tanhForward(c5, c5);
    gpu.copyD2D(upH, 0, c6, 0, N * HW); gpu.addScalarInplace(c6, 10.0); gpu.scaleInplace(c6, 1.0 / 30.0); gpu.sigmoidForward(c6, c6);
    gpu.randn(seedKey, stepCounter, c7);

    gpu.concatNchwChannels([c0, c1, c2, c3, c4, c5, c6, c7], N, H, W, [1, 1, 1, 1, 1, 1, 1, 1], outFeats);
}

function sampleToroidalPriorHost(N, S, seed) {
    let s = (seed >>> 0) || 1;
    const u01 = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s >>>= 0; s ^= s << 5; s >>>= 0; return (s >>> 0) / 4294967296; };
    const n01 = () => Math.sqrt(-2 * Math.log(Math.max(1e-7, u01()))) * Math.cos(2 * Math.PI * u01());
    const K = 64, whiteStd = 0.05, HW = S * S;
    const arr = new Float32Array(N * HW);
    for (let n = 0; n < N; n++) {
        const base = n * HW;
        const kx = new Int32Array(K), ky = new Int32Array(K);
        const amp = new Float32Array(K), ph = new Float32Array(K);
        let wSq = 0;
        for (let k = 0; k < K; k++) {
            const f = 1 + Math.floor(Math.pow(24, u01()));
            const ang = u01() * Math.PI * 2;
            let ix = Math.round(f * Math.cos(ang)), iy = Math.round(f * Math.sin(ang));
            if (ix === 0 && iy === 0) ix = 1;
            kx[k] = ix; ky[k] = iy;
            amp[k] = n01() * Math.pow(Math.hypot(ix, iy), -1.1);
            ph[k] = u01() * Math.PI * 2;
            wSq += 0.5 * amp[k] * amp[k];
        }
        const norm = Math.sqrt(Math.max(0.1, 1.0 - whiteStd * whiteStd) / Math.max(1e-6, wSq));
        const invS = (2 * Math.PI) / S;
        for (let y = 0; y < S; y++) {
            for (let x = 0; x < S; x++) {
                let v = 0;
                for (let k = 0; k < K; k++) v += amp[k] * Math.cos((kx[k] * x + ky[k] * y) * invS + ph[k]);
                arr[base + y * S + x] = v * norm + whiteStd * n01();
            }
        }
    }
    return arr;
}

class PlanetForgeGenerator {
    constructor() {
        nn.initGpu();
        // Stage 1: Global spherical structure (6x32x32)
        this.earthSeed = loadModel('global_seed_flow_v2');
        this.craterSeed = loadModel('crater_seed_flow_v1');
        // Stage 2: Conditional Residual Spherical Rectified Flow (32->64->128)
        this.earthMacro = loadModel('macro_earth_flow_v1');
        this.craterMacro = loadModel('macro_crater_flow_v1');
        // Stage 3 & 4: High-resolution erosion sculptor (128->512) + Copernicus detail bank
        this.erosion = loadModel('erosion_v3_phys');
        this.detail = loadModel('detail_bank_v1');
    }

    // Stage 1: Pure-neural 6x32x32 global planetary structure with isotropic S^2 prior + Zero-Mean CFG
    _runGlobalSeed32(seed, g4, useCrater, steps = 24) {
        const N = 6, C = 4, S = 32, HW = S * S;
        const net = useCrater ? this.craterSeed : this.earthSeed;
        const TD = net.timeDim, GD = net.spec.genomeDim;
        const gIn = useCrater ? [g4[1], g4[2]] : g4;
        const gNull = useCrater ? [0, 0] : [0, 0, 0, 0];
        const SHIFT = useCrater ? 2.0 : 2.2;
        const PRIOR = useCrater
            ? { K: 768, fMin: 1.2, fMax: 32.0, alpha: 0.45, whiteStd: 0.0, zeroMean: true }
            : { K: 384, fMin: 1.2, fMax: 40.0, alpha: 0.25, whiteStd: 0.0, zeroMean: true };

        const x = gpu.createTensor(N, C * HW);
        const v1 = gpu.createTensor(N, C * HW), v2 = gpu.createTensor(N, C * HW), xm = gpu.createTensor(N, C * HW);
        const vc = gpu.createTensor(N, C * HW), vu = gpu.createTensor(N, C * HW);
        const condT = gpu.createTensor(N, TD + GD);
        nn.sampleSphericalPriorGpu(S, C, (seed * 2654435761) >>> 0, x, net.scratch, PRIOR);

        const cH = new Float32Array(N * (TD + GD));
        const cfgW = 1.6;
        const evalV = (xIn, t, vOut) => {
            const rc = buildFlowCondHost([t], TD, gIn);
            for (let f = 0; f < N; f++) cH.set(rc, f * rc.length);
            condT.upload(cH);
            net.forward(xIn, N, S, S, 'cube', vc, { rawCond: condT, save: false });

            const ru = buildFlowCondHost([t], TD, gNull);
            for (let f = 0; f < N; f++) cH.set(ru, f * ru.length);
            condT.upload(cH);
            net.forward(xIn, N, S, S, 'cube', vu, { rawCond: condT, save: false });

            // Zero-Mean CFG: sharpens continents/basins/maria without ever shifting global sea level!
            const ac = vc.download(), au = vu.download();
            const out = new Float32Array(ac.length);
            for (let c = 0; c < C; c++) {
                let dm = 0;
                for (let f = 0; f < N; f++) {
                    const b = (f * C + c) * HW;
                    for (let i = 0; i < HW; i++) dm += ac[b + i] - au[b + i];
                }
                dm /= (N * HW);
                for (let f = 0; f < N; f++) {
                    const b = (f * C + c) * HW;
                    for (let i = 0; i < HW; i++) out[b + i] = ac[b + i] + (cfgW - 1.0) * ((ac[b + i] - au[b + i]) - dm);
                }
            }
            vOut.upload(out);
        };

        for (let s = 0; s < steps; s++) {
            const u0 = s / steps, u1 = (s + 1) / steps;
            const t0 = u0 / (SHIFT - (SHIFT - 1.0) * u0);
            const t1 = u1 / (SHIFT - (SHIFT - 1.0) * u1);
            const dt = t1 - t0;
            evalV(x, t0, v1);
            gpu.copyD2D(x, 0, xm, 0, N * C * HW);
            gpu.axpbyInplace(xm, v1, 1.0, 0.5 * dt);
            evalV(xm, 0.5 * (t0 + t1), v2);
            gpu.axpbyInplace(x, v2, 1.0, dt);
        }
        return x;
    }

    // Stage 2: Conditional Residual Spherical Rectified Flow (32 -> 64 -> 128)
    _runMacroFlowCascade(seed32T, seed, g4, useCrater) {
        const N = 6, C = 4;
        const net = useCrater ? this.craterMacro : this.earthMacro;
        const TD = net.timeDim, GD = net.spec.genomeDim || 5;
        const RES_GAIN = net.spec.resGain || 5.0;
        const SHIFT = 2.0;

        const condT = gpu.createTensor(N, TD + GD);
        const upT = gpu.createTensor(N, C * 128 * 128);
        const v1 = gpu.createTensor(N, C * 128 * 128);
        const v2 = gpu.createTensor(N, C * 128 * 128);
        const xm = gpu.createTensor(N, C * 128 * 128);
        const inpT = gpu.createTensor(N, 8 * 128 * 128);
        const cH = new Float32Array(N * (TD + GD));

        let cur = seed32T;
        for (const st of [{ lo: 32, hi: 64, sn: 0.0, ode: 12 }, { lo: 64, hi: 128, sn: 1.0, ode: 10 }]) {
            const hw = st.hi * st.hi;
            upT.resize(N, C * hw);
            seamlessUpsample2xGpu(cur, N, C, st.lo, st.lo, 'cube', upT, net.scratch);

            const x = gpu.createTensor(N, C * hw);
            gpu.randn(((seed + st.hi * 97) * 2654435761) >>> 0, 1, x);
            v1.resize(N, C * hw); v2.resize(N, C * hw); xm.resize(N, C * hw);
            inpT.resize(N, 8 * hw);

            const evalV = (xIn, t, vOut) => {
                gpu.concatNchwChannels([upT, xIn], N, st.hi, st.hi, [4, 4], inpT);
                const rc = buildFlowCondHost([t], TD, [...g4, st.sn]);
                for (let f = 0; f < N; f++) cH.set(rc, f * rc.length);
                condT.upload(cH);
                net.forward(inpT, N, st.hi, st.hi, 'cube', vOut, { rawCond: condT, save: false });
            };

            for (let s = 0; s < st.ode; s++) {
                const u0 = s / st.ode, u1 = (s + 1) / st.ode;
                const t0 = u0 / (SHIFT - (SHIFT - 1.0) * u0);
                const t1 = u1 / (SHIFT - (SHIFT - 1.0) * u1);
                const dt = t1 - t0;
                evalV(x, t0, v1);
                gpu.copyD2D(x, 0, xm, 0, N * C * hw);
                gpu.axpbyInplace(xm, v1, 1.0, 0.5 * dt);
                evalV(xm, 0.5 * (t0 + t1), v2);
                gpu.axpbyInplace(x, v2, 1.0, dt);
            }

            const outT = gpu.createTensor(N, C * hw);
            gpu.copyD2D(upT, 0, outT, 0, N * C * hw);
            gpu.axpbyInplace(outT, x, 1.0, 1.0 / RES_GAIN);
            cur = outT;
        }
        return cur;
    }

    _upscale2xCube(hT, curS, seed, mode = 'cube') {
        const N = mode === 'cube' ? 6 : hT.rows;
        const nextS = curS * 2, HW = nextS * nextS;
        const sc = this.erosion.scratch;
        const upH = gpu.createTensor(N, HW);
        seamlessUpsample2xGpu(hT, N, 1, curS, curS, mode, upH, sc);

        const feats = gpu.createTensor(N, 8 * HW);
        const scale = gpu.createTensor(N, HW);
        const noise4 = gpu.createTensor(N, 4 * HW);
        const predNorm = gpu.createTensor(N, HW);
        buildLocalFeaturesV3Gpu(upH, N, nextS, nextS, mode, feats, scale, seed, 1, sc);
        gpu.randn(seed ^ 0x517cc1b7, 2, noise4);
        this.erosion.forward(feats, N, nextS, nextS, mode, predNorm, { noise: noise4, save: false });
        gpu.mulInplace(predNorm, scale);
        gpu.addInplace(upH, predNorm);
        return upH;
    }

    generate({
        seed = 4096,
        genome = [1.0, 0.0, 0.0],
        targetLandFrac = 0.32,
        seaOffset = 0.0,
        targetRes = 512,
        detailRes = 256,
    } = {}) {
        const tStart = Date.now();
        const gSum = Math.max(1e-5, genome[0] + genome[1] + genome[2]);
        const gNorm = [genome[0] / gSum, genome[1] / gSum, genome[2] / gSum];
        const useCrater = (gNorm[1] + gNorm[2]) > 0.6;
        const isLunar = gNorm[2] > 0.6;
        const g4 = [gNorm[0], gNorm[1], gNorm[2], useCrater ? 0.50 : Math.max(0.18, Math.min(0.48, targetLandFrac))];

        // 1. Pure-Neural Stage 1 Global Seed Flow (6x32x32x4)
        const t1 = Date.now();
        const seed32 = this._runGlobalSeed32(seed, g4, useCrater, 24);
        gpu.sync();
        const msSeed = Date.now() - t1;

        // 2. Pure-Neural Stage 2 Macro Flow Cascade (32 -> 64 -> 128, 4-ch shared geological canvas)
        const t2 = Date.now();
        const macro128 = this._runMacroFlowCascade(seed32, seed, g4, useCrater);
        gpu.sync();
        const msMacro = Date.now() - t2;

        // Extract raw model elevation ch0 (meters) + neural lithology ch3 (e.g. Lunar basaltic Maria!)
        const mHost = macro128.download();
        const S0 = 128, HW0 = S0 * S0;
        const h128 = new Float32Array(6 * HW0);
        const litho128 = new Float32Array(6 * HW0);
        for (let f = 0; f < 6; f++) {
            const base = f * 4 * HW0;
            for (let i = 0; i < HW0; i++) {
                h128[f * HW0 + i] = mHost[base + i] * 6000.0 + seaOffset;
                litho128[f * HW0 + i] = Math.max(0, Math.min(1, mHost[base + 3 * HW0 + i]));
            }
        }

        // 3. Pure-Neural ErosionSculptor v3 (128 -> 256 -> targetRes) + seamless GPU lithology upsample
        const t3 = Date.now();
        let hT = gpu.createTensor(6, HW0);
        hT.upload(h128);
        let lithoT = gpu.createTensor(6, HW0);
        lithoT.upload(litho128);
        let curS = S0, stepIdx = 0;
        while (curS < targetRes) {
            hT = this._upscale2xCube(hT, curS, seed * 31 + stepIdx * 7919 + 11, 'cube');
            const nextL = gpu.createTensor(6, (curS * 2) * (curS * 2));
            seamlessUpsample2xGpu(lithoT, 6, 1, curS, curS, 'cube', nextL, this.erosion.scratch);
            lithoT = nextL;
            curS *= 2;
            stepIdx++;
        }
        gpu.sync();
        const hFinal = hT.download();
        const lithoFinal = lithoT.download();
        const msEros = Date.now() - t3;

        // 4. Pack 6-face Vulkan cube-map vec4<f32>(elevation_m, ridge_stress, drainage_valley, lithology)
        const tPack = Date.now();
        const SS = targetRes * targetRes;
        const cubeGeo4 = new Float32Array(6 * SS * 4);
        const geoNchw = data.buildCubeGeoTargets(hFinal, targetRes, 6000.0);
        let landCount = 0;
        for (let f = 0; f < 6; f++) {
            const hBase = f * SS, gBase = f * 4 * SS, dstBase = f * SS * 4;
            for (let i = 0; i < SS; i++) {
                const h = hFinal[hBase + i];
                if (h > 0) landCount++;
                const physLitho = Math.max(0, geoNchw[gBase + 3 * SS + i]);
                const neuralLitho = lithoFinal[hBase + i];
                cubeGeo4[dstBase + i * 4 + 0] = h;
                cubeGeo4[dstBase + i * 4 + 1] = Math.max(0, geoNchw[gBase + 1 * SS + i]);
                cubeGeo4[dstBase + i * 4 + 2] = Math.max(0, geoNchw[gBase + 2 * SS + i]);
                // Lunar uses pure neural lithology (basaltic Maria vs highland anorthosite); Earth/Mars blend neural + fine 512^2!
                cubeGeo4[dstBase + i * 4 + 3] = isLunar ? neuralLitho : (0.45 * neuralLitho + 0.55 * physLitho);
            }
        }
        const landPct = (100.0 * landCount) / (6 * SS);
        const msPack = Date.now() - tPack;

        // 5. NaturalDetailBank (4 toroidally seamless 256x256 real-Copernicus micro-relief tiles)
        const t4 = Date.now();
        const DS0 = 64, DHW0 = DS0 * DS0;
        const dX = gpu.createTensor(4, DHW0);
        dX.upload(sampleToroidalPriorHost(4, DS0, seed + 5555));
        const dV1 = gpu.createTensor(4, DHW0), dV2 = gpu.createTensor(4, DHW0), dMid = gpu.createTensor(4, DHW0);
        const dTD = this.detail.timeDim, dCD = dTD + 4;
        const dCondT = gpu.createTensor(4, dCD);
        const dSteps = 14, dDt = 1.0 / dSteps;
        for (let s = 0; s < dSteps; s++) {
            const t = s * dDt;
            const cArr = new Float32Array(4 * dCD);
            for (let b = 0; b < 4; b++) cArr.set(buildFlowCondHost([t], dTD, [b === 0 ? 1 : 0, b === 1 ? 1 : 0, b === 2 ? 1 : 0, b === 3 ? 1 : 0]), b * dCD);
            dCondT.upload(cArr);
            this.detail.forward(dX, 4, DS0, DS0, 'torus', dV1, { rawCond: dCondT, save: false });
            gpu.copyD2D(dX, 0, dMid, 0, 4 * DHW0); gpu.axpbyInplace(dMid, dV1, 1.0, 0.5 * dDt);
            for (let b = 0; b < 4; b++) cArr.set(buildFlowCondHost([t + 0.5 * dDt], dTD, [b === 0 ? 1 : 0, b === 1 ? 1 : 0, b === 2 ? 1 : 0, b === 3 ? 1 : 0]), b * dCD);
            dCondT.upload(cArr);
            this.detail.forward(dMid, 4, DS0, DS0, 'torus', dV2, { rawCond: dCondT, save: false });
            gpu.axpbyInplace(dX, dV2, 1.0, dDt);
        }
        gpu.scaleInplace(dX, 150.0);
        gpu.addScalarInplace(dX, 1800.0);
        let dCur = dX, dS = DS0, dIdx = 0;
        while (dS < detailRes) {
            dCur = this._upscale2xCube(dCur, dS, seed * 17 + dIdx * 313 + 77, 'torus');
            dS *= 2;
            dIdx++;
        }
        gpu.sync();
        const dRaw = dCur.download();
        const DSS = detailRes * detailRes;
        const detailBank4 = new Float32Array(4 * DSS * 4);
        for (let st = 0; st < 4; st++) {
            const off = st * DSS;
            let mean = 0, sq = 0;
            for (let i = 0; i < DSS; i++) mean += dRaw[off + i];
            mean /= DSS;
            for (let i = 0; i < DSS; i++) { const d = dRaw[off + i] - mean; sq += d * d; }
            const invStd = 1.0 / Math.sqrt(sq / DSS + 1e-4);
            const dstBase = st * DSS * 4;
            for (let y = 0; y < detailRes; y++) {
                const ym = (y - 1 + detailRes) % detailRes, yp = (y + 1) % detailRes;
                for (let x = 0; x < detailRes; x++) {
                    const xm = (x - 1 + detailRes) % detailRes, xp = (x + 1) % detailRes;
                    const idx = y * detailRes + x;
                    const hc = (dRaw[off + idx] - mean) * invStd;
                    const gx = 0.5 * ((dRaw[off + y * detailRes + xp] - dRaw[off + y * detailRes + xm]) * invStd);
                    const gy = 0.5 * ((dRaw[off + yp * detailRes + x] - dRaw[off + ym * detailRes + x]) * invStd);
                    const lap = 0.25 * (
                        dRaw[off + y * detailRes + xp] + dRaw[off + y * detailRes + xm] +
                        dRaw[off + yp * detailRes + x] + dRaw[off + ym * detailRes + x] - 4 * dRaw[off + idx]
                    ) * invStd;
                    const ao = Math.max(0.25, Math.min(1.0, 0.88 - 0.35 * Math.max(0, lap)));
                    detailBank4[dstBase + idx * 4 + 0] = hc;
                    detailBank4[dstBase + idx * 4 + 1] = gx;
                    detailBank4[dstBase + idx * 4 + 2] = gy;
                    detailBank4[dstBase + idx * 4 + 3] = ao;
                }
            }
        }
        const msDet = Date.now() - t4;

        return {
            faceRes: targetRes,
            detailRes,
            cubeGeo4,
            hFinal,
            detailBank4,
            landPct,
            timings: {
                seedMs: msSeed,
                macroMs: msMacro,
                erosionMs: msEros,
                packMs: msPack,
                detailMs: msDet,
                totalMs: Date.now() - tStart,
            },
        };
    }
}

module.exports = { PlanetForgeGenerator };
