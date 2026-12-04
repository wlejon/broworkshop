// Trains erosion_v3_phys: a 2x height upsampler predicting the residual over the bilinear
// upsample, normalised by local variance (floor 16 m^2, so flat plains stay flat). Trained on
// 16 Copernicus GLO-30 regions (28 m pyramid), ETOPO1, MOLA and LOLA, with no scale input.
// Initialised with the hand-built organs of phys_organs.js / nn.js.

const fs = require('fs');
const data = require('./data.js');
const nn = require('./nn.js');
const { PlanetUNet } = require('./unet.js');
const { MODEL_DIR, ART_DIR } = require('./paths.js');

const gpu = nn.gpu;
fs.mkdirSync(MODEL_DIR, { recursive: true });
fs.mkdirSync(ART_DIR, { recursive: true });

// Strictly local seamless 8-channel feature builder (varFloor = 16.0 -> 4m flat-plain floor!)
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

    // 4m floor (16.0 variance) preserves flat plains while allowing full relief on mountains/canyons/craters!
    const varClamped = scratch.get('ef_vc', N, HW);
    gpu.copyD2D(var2, 0, varClamped, 0, N * HW);
    gpu.clamp(varClamped, 0.0, 1e12);
    gpu.addScalarInplace(varClamped, 16.0);
    const invScale = scratch.get('ef_isc', N, HW);
    gpu.rsqrtForward(varClamped, invScale);

    outScale.resize(N, HW);
    gpu.copyD2D(varClamped, 0, outScale, 0, N * HW);
    gpu.mulInplace(outScale, invScale);

    const c0 = scratch.get('ef_c0', N, HW);
    const c1 = scratch.get('ef_c1', N, HW);
    const c2 = scratch.get('ef_c2', N, HW);
    const c3 = scratch.get('ef_c3', N, HW);
    const c4 = scratch.get('ef_c4', N, HW);
    const c5 = scratch.get('ef_c5', N, HW);
    const c6 = scratch.get('ef_c6', N, HW);
    const c7 = scratch.get('ef_c7', N, HW);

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

function gradRms(arr, H, W) {
    let s = 0, c = 0;
    for (let y = 1; y < H - 1; y++) {
        for (let x = 1; x < W - 1; x++) {
            const dx = 0.5 * (arr[y * W + x + 1] - arr[y * W + x - 1]);
            const dy = 0.5 * (arr[(y + 1) * W + x] - arr[(y - 1) * W + x]);
            s += dx * dx + dy * dy;
            c++;
        }
    }
    return Math.sqrt(s / Math.max(1, c));
}

function main() {
    const backend = nn.initGpu();
    console.log(`[ErosionSculptor v3] GPU backend: ${backend}`);

    const tLoad = Date.now();
    const trainRegs = data.loadEarthPyramid('train');
    const valRegs = data.loadEarthPyramid('val');
    const earth = data.loadEarthGlobal();
    const mars = data.loadMarsGlobal();
    const moon = data.loadMoonGlobal();
    console.log(`Loaded ${trainRegs.length} Copernicus train + ${valRegs.length} val + ETOPO1 + MOLA + LOLA in ${Date.now() - tLoad} ms`);

    const rng = data.makeRng(20261205);
    const PATCH = 128, cS = 64;

    const sampleGlobalCrop = (grid, fine, coarse, b) => {
        const y0 = 96 + Math.floor(rng() * (grid.H - PATCH - 192));
        const x0 = Math.floor(rng() * (grid.W - PATCH));
        const flipH = rng() < 0.5, flipV = rng() < 0.5;
        const d = grid.data, W = grid.W;
        const fBase = b * PATCH * PATCH, cBase = b * cS * cS;
        for (let y = 0; y < PATCH; y++) {
            const sy = flipV ? (y0 + PATCH - 1 - y) : (y0 + y);
            for (let x = 0; x < PATCH; x++) {
                const sx = flipH ? (x0 + PATCH - 1 - x) : (x0 + x);
                fine[fBase + y * PATCH + x] = d[sy * W + sx];
            }
        }
        for (let y = 0; y < cS; y++) {
            for (let x = 0; x < cS; x++) {
                const fy = 2 * y, fx = 2 * x;
                coarse[cBase + y * cS + x] = 0.25 * (
                    fine[fBase + fy * PATCH + fx] + fine[fBase + fy * PATCH + fx + 1] +
                    fine[fBase + (fy + 1) * PATCH + fx] + fine[fBase + (fy + 1) * PATCH + fx + 1]
                );
            }
        }
    };

    function sampleBatch(B) {
        const coarse = new Float32Array(B * cS * cS);
        const fine = new Float32Array(B * PATCH * PATCH);
        for (let b = 0; b < B; b++) {
            const u = rng();
            if (u < 0.52) {
                // Real Copernicus GLO-30 (L0..L3 -> crisp alpine ridges, canyons, fjords, AND flat plains!)
                const reg = trainRegs[Math.floor(rng() * trainRegs.length)];
                const L = Math.floor(rng() * 4);
                const fLev = reg.levels[L], cLev = reg.levels[L + 1];
                const cy = Math.floor(rng() * (cLev.H - cS));
                const cx = Math.floor(rng() * (cLev.W - cS));
                const flipH = rng() < 0.5, flipV = rng() < 0.5;
                for (let y = 0; y < cS; y++) {
                    const sy = flipV ? (cy + cS - 1 - y) : (cy + y);
                    for (let x = 0; x < cS; x++) {
                        const sx = flipH ? (cx + cS - 1 - x) : (cx + x);
                        coarse[b * cS * cS + y * cS + x] = cLev.data[sy * cLev.W + sx];
                    }
                }
                const fy0 = cy * 2, fx0 = cx * 2;
                for (let y = 0; y < PATCH; y++) {
                    const sy = flipV ? (fy0 + PATCH - 1 - y) : (fy0 + y);
                    for (let x = 0; x < PATCH; x++) {
                        const sx = flipH ? (fx0 + PATCH - 1 - x) : (fx0 + x);
                        fine[b * PATCH * PATCH + y * PATCH + x] = fLev.data[sy * fLev.W + sx];
                    }
                }
            } else if (u < 0.72) {
                sampleGlobalCrop(earth, fine, coarse, b);
            } else if (u < 0.90) {
                sampleGlobalCrop(mars, fine, coarse, b);
            } else {
                sampleGlobalCrop(moon, fine, coarse, b);
            }
        }
        return { coarse, fine };
    }

    const spec = {
        name: 'erosion_v3_phys',
        inCh: 8,
        outCh: 1,
        timeDim: 0,
        genomeDim: 0,
        condDim: 0,
        widths: [48, 96, 160, 224],
        encDepths: [1, 2, 2, 1],
        botDepth: 2,
        decDepths: [1, 1, 1, 1],
        useDilation: true,
        organs: {
            drainage: true, drainageMaxLevel: 1, drainageProjC: 4,
            impact: true,   impactMaxLevel: 0,   impactProjC: 4,
            strata: true,   strataMaxLevel: 1,   strataBands: 6,
            stochastic: true, stochMaxLevel: 0,  noiseC: 4,
            zeroInitPhys: false,
        },
    };

    const net = new PlanetUNet(spec, 909);
    net.inspect();

    const B = 8, HW = PATCH * PATCH, cHW = cS * cS;
    const STEPS = 1100;
    const LR_MAX = 5e-4, LR_MIN = 4e-5, WARMUP = 60;

    const coarseT = gpu.createTensor(B, cHW);
    const fineT = gpu.createTensor(B, HW);
    const upT = gpu.createTensor(B, HW);
    const featsT = gpu.createTensor(B, 8 * HW);
    const scaleT = gpu.createTensor(B, HW);
    const invScaleT = gpu.createTensor(B, HW);
    const tgtNormT = gpu.createTensor(B, HW);
    const predNormT = gpu.createTensor(B, HW);
    const noise4T = gpu.createTensor(B, 4 * HW);
    const dPredT = gpu.createTensor(B, HW);
    const onesT = gpu.createTensor(B, HW);
    onesT.upload(new Float32Array(B * HW).fill(1.0));

    const tTrain = Date.now();
    let emaTot = 0, emaGrad = 0;

    for (let step = 1; step <= STEPS; step++) {
        const lr = step <= WARMUP
            ? LR_MAX * (step / WARMUP)
            : LR_MIN + 0.5 * (LR_MAX - LR_MIN) * (1 + Math.cos(Math.PI * (step - WARMUP) / (STEPS - WARMUP)));

        const { coarse, fine } = sampleBatch(B);
        coarseT.upload(coarse);
        fineT.upload(fine);

        gpu.upsampleBilinear2xForward(coarseT, B, 1, cS, cS, upT);
        buildLocalFeaturesV3Gpu(upT, B, PATCH, PATCH, 'reflect', featsT, scaleT, (step * 1664525) >>> 0, step, net.scratch);

        // Target normalized residual = clamp((fine - up) / scale, -4, 4)
        // Compute invScale = 1 / scale via scale^2 -> rsqrt
        const sqS = net.scratch.get('tr_sqs', B, HW);
        gpu.copyD2D(scaleT, 0, sqS, 0, B * HW);
        gpu.mulInplace(sqS, scaleT);
        gpu.rsqrtForward(sqS, invScaleT);

        gpu.copyD2D(fineT, 0, tgtNormT, 0, B * HW);
        gpu.axpbyInplace(tgtNormT, upT, 1.0, -1.0);
        gpu.mulInplace(tgtNormT, invScaleT);
        gpu.clamp(tgtNormT, -4.0, 4.0);

        gpu.randn((step * 2246822519) >>> 0, step, noise4T);

        net.store.zeroGrads();
        net.forward(featsT, B, PATCH, PATCH, 'reflect', predNormT, { noise: noise4T, save: true });

        dPredT.zero();
        const loss = nn.addGeoLoss(predNormT, tgtNormT, dPredT, B, 1, PATCH, PATCH, 'reflect', net.scratch, {
            wVal: 1.0, wGrad: 2.4, wLap: 1.4, gradChannels: 1,
        });

        net.backward(dPredT);
        net.store.stepAdam(lr, step, { wd: 1e-4, maxGrad: 2.0 });

        emaTot = step === 1 ? loss.total : 0.96 * emaTot + 0.04 * loss.total;
        emaGrad = step === 1 ? loss.grad : 0.96 * emaGrad + 0.04 * loss.grad;

        if (step % 100 === 0 || step === 1) {
            gpu.sync();
            const sec = ((Date.now() - tTrain) / 1000).toFixed(1);
            console.log(`  step ${String(step).padStart(4)}/${STEPS} | lr=${lr.toExponential(2)} | total=${emaTot.toFixed(4)} | grad=${emaGrad.toFixed(4)} | ${((Date.now() - tTrain) / step).toFixed(1)} ms/step (${sec}s)`);
        }
    }

    const savePath = `${MODEL_DIR}/erosion_v3_phys`;
    net.save(savePath);
    console.log(`Saved ${savePath}.safetensors (${((Date.now() - tTrain) / 1000).toFixed(1)}s total)`);

    // Held-out validation on Dolomites (L2 -> L1 -> L0, 4x recursive sculpting!)
    const dolo = valRegs.find(r => r.name.toLowerCase().includes('dolom')) || valRegs[0];
    const cLev = dolo.levels[2]; // 128x128 -> 256x256 -> 512x512
    const gtLev = dolo.levels[0];
    const V0 = Math.min(128, cLev.H, cLev.W);
    const cCrop = new Float32Array(V0 * V0);
    for (let y = 0; y < V0; y++) for (let x = 0; x < V0; x++) cCrop[y * V0 + x] = cLev.data[y * cLev.W + x];
    const VF = V0 * 4;
    const gtCrop = new Float32Array(VF * VF);
    for (let y = 0; y < VF; y++) for (let x = 0; x < VF; x++) gtCrop[y * VF + x] = gtLev.data[y * gtLev.W + x];

    const runUp = (hIn, S0, seed) => {
        const S1 = S0 * 2, hw = S1 * S1;
        const up = gpu.createTensor(1, hw);
        gpu.upsampleBilinear2xForward(hIn, 1, 1, S0, S0, up);
        const f = gpu.createTensor(1, 8 * hw), sc = gpu.createTensor(1, hw);
        const n4 = gpu.createTensor(1, 4 * hw), pr = gpu.createTensor(1, hw);
        buildLocalFeaturesV3Gpu(up, 1, S1, S1, 'reflect', f, sc, seed, 1, net.scratch);
        gpu.randn(seed + 99, 2, n4);
        net.forward(f, 1, S1, S1, 'reflect', pr, { noise: n4, save: false });
        gpu.mulInplace(pr, sc);
        gpu.addInplace(up, pr);
        return up;
    };
    let hT = gpu.createTensor(1, V0 * V0); hT.upload(cCrop);
    hT = runUp(hT, V0, 123);
    hT = runUp(hT, V0 * 2, 456);
    gpu.sync();
    const predArr = hT.download();
    const rPred = gradRms(predArr, VF, VF), rGt = gradRms(gtCrop, VF, VF);
    console.log(`Held-out ${dolo.name} 4x sharpness: pred=${rPred.toFixed(2)}m/px vs gt=${rGt.toFixed(2)}m/px (ratio=${(rPred / rGt).toFixed(3)}x)`);
    data.saveHeightPatchPng(predArr, VF, VF, `${ART_DIR}/pf2_erosion_v3_val_pred.png`, { pixelMeters: 28, reliefGain: 1.3 });
    data.saveHeightPatchPng(gtCrop, VF, VF, `${ART_DIR}/pf2_erosion_v3_val_gt.png`, { pixelMeters: 28, reliefGain: 1.3 });
}

main();
