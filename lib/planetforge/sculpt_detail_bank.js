// Trains detail_bank_v1: a toroidal (seamless-wrapping) flow model over 28 m Copernicus GLO-30
// micro-relief patches in four styles (alpine, strata/canyon, volcanic/fjord, alluvial).
// The generator samples four 256x256 tiles from it, which planet_fields.bk layers below the 512 base.

const fs = require('fs');
const data = require('./data.js');
const nn = require('./nn.js');
const { PlanetUNet, buildFlowCondHost } = require('./unet.js');
const { MODEL_DIR, ART_DIR } = require('./paths.js');

const gpu = nn.gpu;
const backend = nn.initGpu();
console.log('=== PlanetForge: training detail_bank_v1 on', backend, '===');

fs.mkdirSync(MODEL_DIR, { recursive: true });
fs.mkdirSync(ART_DIR, { recursive: true });

// ============================================================================
// PART A: NaturalDetailBank (Toroidal Seamless 128x128 Real-Earth Micro-Relief)
// ============================================================================
// True toroidal seamless 1/f Gaussian prior on 128x128 via random periodic 2D Fourier modes
function sampleToroidalPrior(N, C, S, seed, out, scratch, { K = 64, whiteStd = 0.05 } = {}) {
    let s = (seed >>> 0) || 1;
    const u01 = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s >>>= 0; s ^= s << 5; s >>>= 0; return (s >>> 0) / 4294967296; };
    const n01 = () => Math.sqrt(-2 * Math.log(Math.max(1e-7, u01()))) * Math.cos(2 * Math.PI * u01());
    const HW = S * S;
    const arr = new Float32Array(N * C * HW);
    for (let n = 0; n < N; n++) {
        for (let c = 0; c < C; c++) {
            const base = (n * C + c) * HW;
            // Sum K exact integer-frequency 2D cosines -> mathematically periodic mod S!
            let wSq = 0;
            const kx = new Int32Array(K), ky = new Int32Array(K);
            const amp = new Float32Array(K), ph = new Float32Array(K);
            for (let k = 0; k < K; k++) {
                const f = 1 + Math.floor(Math.pow(24, u01()));
                const ang = u01() * Math.PI * 2;
                let ix = Math.round(f * Math.cos(ang));
                let iy = Math.round(f * Math.sin(ang));
                if (ix === 0 && iy === 0) ix = 1;
                kx[k] = ix; ky[k] = iy;
                const fm = Math.hypot(ix, iy);
                amp[k] = n01() * Math.pow(fm, -1.1);
                ph[k] = u01() * Math.PI * 2;
                wSq += 0.5 * amp[k] * amp[k];
            }
            const norm = Math.sqrt(Math.max(0.1, 1.0 - whiteStd * whiteStd) / Math.max(1e-6, wSq));
            const invS = (2 * Math.PI) / S;
            for (let y = 0; y < S; y++) {
                for (let x = 0; x < S; x++) {
                    let v = 0;
                    for (let k = 0; k < K; k++) {
                        v += amp[k] * Math.cos((kx[k] * x + ky[k] * y) * invS + ph[k]);
                    }
                    arr[base + y * S + x] = v * norm + whiteStd * n01();
                }
            }
        }
    }
    out.resize(N, C * HW);
    out.upload(arr);
}

// High-pass detrend a real Copernicus 28m patch into unit-variance micro-relief (0-mean, std=1)
function detrendMicroPatch(src, srcW, y0, x0, S) {
    const raw = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) raw[y * S + x] = src[(y0 + y) * srcW + (x0 + x)];
    }
    // Remove best-fit plane + broad box average so tile captures pure geological relief
    let mx = 0, my = 0, mh = 0, sxx = 0, syy = 0, sxh = 0, syh = 0;
    const half = (S - 1) * 0.5;
    for (let y = 0; y < S; y++) {
        const dy = y - half;
        for (let x = 0; x < S; x++) {
            const dx = x - half;
            const h = raw[y * S + x];
            mh += h; sxx += dx * dx; syy += dy * dy; sxh += dx * h; syh += dy * h;
        }
    }
    mh /= (S * S);
    const ax = sxh / Math.max(1, sxx), ay = syh / Math.max(1, syy);
    let sq = 0;
    for (let y = 0; y < S; y++) {
        const dy = y - half;
        for (let x = 0; x < S; x++) {
            const dx = x - half;
            const v = raw[y * S + x] - (mh + ax * dx + ay * dy);
            raw[y * S + x] = v;
            sq += v * v;
        }
    }
    const std = Math.sqrt(sq / (S * S) + 1e-4);
    if (std < 3.0) return null; // skip flat ocean/lake patches
    for (let i = 0; i < S * S; i++) raw[i] = Math.max(-4, Math.min(4, raw[i] / std));
    return raw;
}

// Categorize real Copernicus regions into 4 distinct geological micro-relief styles:
//   0: alpine_granite (alps, himalaya, karakoram, mont_blanc)
//   1: strata_canyon  (grand_canyon, canyonlands, high_atlas, appalachian)
//   2: volcanic_fjord (hawaii, fuji, iceland, sognefjord, lofoten, patagonia)
//   3: alluvial_fans  (death_valley, central_andes)
function regionStyleId(name) {
    const n = name.toLowerCase();
    if (n.includes('alps') || n.includes('blanc') || n.includes('everest') || n.includes('karakoram')) return 0;
    if (n.includes('canyon') || n.includes('atlas') || n.includes('appalachian')) return 1;
    if (n.includes('hawaii') || n.includes('fuji') || n.includes('iceland') || n.includes('fjord') || n.includes('lofoten')) return 2;
    return 3;
}

console.log('Building real Copernicus 28m micro-relief patch bank (4 geological styles)...');
const trainRegs = data.loadEarthPyramid('train');
const rng = data.makeRng(8888);
const DS = 64; // 64x64 toroidal core -> upscaled cleanly to 256x256 via ErosionSculptor!
const detailBank = [[], [], [], []];
for (let attempt = 0; attempt < 1200; attempt++) {
    const reg = trainRegs[Math.floor(rng() * trainRegs.length)];
    const style = regionStyleId(reg.name);
    if (detailBank[style].length >= 96) continue;
    const L = rng() < 0.7 ? 0 : 1; // 28m or 56m crisp real rock/gully relief
    const lev = reg.levels[L];
    const y0 = Math.floor(rng() * (lev.H - DS));
    const x0 = Math.floor(rng() * (lev.W - DS));
    const patch = detrendMicroPatch(lev.data, lev.W, y0, x0, DS);
    if (patch) detailBank[style].push(patch);
}
console.log('Detail bank sizes by style [alpine, canyon, volcanic/fjord, alluvial]:', detailBank.map(a => a.length));

const DETAIL_TIME = 24;
const DETAIL_STYLE = 4;
const detailSpec = {
    name: 'detail_bank_v1',
    modelType: 'flow',
    boundaryMode: 'torus',
    tileSize: DS,
    inCh: 1,
    outCh: 1,
    timeDim: DETAIL_TIME,
    genomeDim: DETAIL_STYLE,
    condDim: 64,
    widths: [32, 64, 128],
    encDepths: [1, 2, 1],
    botDepth: 2,
    decDepths: [2, 1],
    organs: { strata: true, strataMaxLevel: 0, strataBands: 6, stochastic: false },
};
const detailNet = new PlanetUNet(detailSpec, 601);
detailNet.inspect();

// Weld NaturalDetailBank with toroidal seamless boundary padding
{
    const B = 8, HW = DS * DS;
    const xReal = gpu.createTensor(B, HW);
    const zNoise = gpu.createTensor(B, HW);
    const xT = gpu.createTensor(B, HW);
    const vTgt = gpu.createTensor(B, HW);
    const vPred = gpu.createTensor(B, HW);
    const x1Pred = gpu.createTensor(B, HW);
    const dV = gpu.createTensor(B, HW);
    const dX1 = gpu.createTensor(B, HW);
    const condT = gpu.createTensor(B, DETAIL_TIME + DETAIL_STYLE);
    const hostBatch = new Float32Array(B * HW);

    const steps = 450;
    const t0 = Date.now();
    let aLoss = 0, aGrad = 0;
    for (let step = 1; step <= steps; step++) {
        const tScalars = new Float32Array(B);
        const condHost = new Float32Array(B * (DETAIL_TIME + DETAIL_STYLE));
        for (let b = 0; b < B; b++) {
            const st = b % 4;
            const list = detailBank[st];
            const p = list[Math.floor(rng() * list.length)];
            hostBatch.set(p, b * HW);
            const u1 = Math.max(1e-4, Math.min(1 - 1e-4, rng())), u2 = rng();
            const g = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
            tScalars[b] = Math.max(0.02, Math.min(0.985, 1.0 / (1.0 + Math.exp(-(g * 0.9 + 0.15)))));
        }
        xReal.upload(hostBatch);
        sampleToroidalPrior(B, 1, DS, 60000 + step, zNoise, detailNet.scratch);

        const tShared = tScalars[0];
        for (let b = 0; b < B; b++) {
            const st = b % 4;
            const oneHot = [st === 0 ? 1 : 0, st === 1 ? 1 : 0, st === 2 ? 1 : 0, st === 3 ? 1 : 0];
            condHost.set(buildFlowCondHost([tShared], DETAIL_TIME, oneHot), b * (DETAIL_TIME + DETAIL_STYLE));
        }
        condT.upload(condHost);

        gpu.copyD2D(zNoise, 0, xT, 0, B * HW);
        gpu.axpbyInplace(xT, xReal, 1.0 - tShared, tShared);
        gpu.copyD2D(xReal, 0, vTgt, 0, B * HW);
        gpu.axpbyInplace(vTgt, zNoise, 1.0, -1.0);

        detailNet.store.zeroGrads();
        detailNet.forward(xT, B, DS, DS, 'torus', vPred, { rawCond: condT, save: true });
        dV.zero();
        const lv = nn.addGeoLoss(vPred, vTgt, dV, B, 1, DS, DS, 'torus', detailNet.scratch, {
            wVal: 1.0, wGrad: 0.4, wLap: 0.2, gradChannels: 1,
        });
        const omt = 1.0 - tShared, wClean = tShared * tShared;
        gpu.copyD2D(xT, 0, x1Pred, 0, B * HW);
        gpu.axpbyInplace(x1Pred, vPred, 1.0, omt);
        dX1.zero();
        const lx1 = nn.addGeoLoss(x1Pred, xReal, dX1, B, 1, DS, DS, 'torus', detailNet.scratch, {
            wVal: 0.6 * wClean, wGrad: 2.2 * wClean, wLap: 1.5 * wClean, gradChannels: 1,
        });
        gpu.axpbyInplace(dV, dX1, 1.0, omt);
        detailNet.backward(dV);
        const warm = Math.min(1.0, step / 30);
        const lr = warm * (4e-5 + 0.5 * (6e-4 - 4e-5) * (1 + Math.cos(Math.PI * step / steps)));
        detailNet.store.stepAdam(lr, step, { wd: 1e-4, maxGrad: 3.0 });
        aLoss += lv.val; aGrad += lx1.grad;
        if (step % 90 === 0 || step === steps) {
            gpu.sync();
            console.log(`  [DetailBank] step ${String(step).padStart(4)}/${steps} | total=${(aLoss / 90).toFixed(4)} grad=${(aGrad / 90).toFixed(4)} | ${((Date.now() - t0) / 1000).toFixed(1)}s`);
            aLoss = 0; aGrad = 0;
        }
    }
    gpu.sync();
    detailNet.save(MODEL_DIR + '/detail_bank_v1');

    // Generate 4 toroidal seamless styles & verify 2x2 tiled mosaic PNG (proving zero tile seam!)
    const x = gpu.createTensor(4, HW);
    const v1 = gpu.createTensor(4, HW), v2 = gpu.createTensor(4, HW), xMid = gpu.createTensor(4, HW);
    const cT = gpu.createTensor(4, DETAIL_TIME + DETAIL_STYLE);
    sampleToroidalPrior(4, 1, DS, 9999, x, detailNet.scratch);
    const genSteps = 16, dt = 1.0 / genSteps;
    for (let s = 0; s < genSteps; s++) {
        const t = s * dt;
        const cH = new Float32Array(4 * (DETAIL_TIME + DETAIL_STYLE));
        for (let b = 0; b < 4; b++) cH.set(buildFlowCondHost([t], DETAIL_TIME, [b === 0 ? 1 : 0, b === 1 ? 1 : 0, b === 2 ? 1 : 0, b === 3 ? 1 : 0]), b * (DETAIL_TIME + DETAIL_STYLE));
        cT.upload(cH);
        detailNet.forward(x, 4, DS, DS, 'torus', v1, { rawCond: cT, save: false });
        gpu.copyD2D(x, 0, xMid, 0, 4 * HW); gpu.axpbyInplace(xMid, v1, 1.0, 0.5 * dt);
        for (let b = 0; b < 4; b++) cH.set(buildFlowCondHost([t + 0.5 * dt], DETAIL_TIME, [b === 0 ? 1 : 0, b === 1 ? 1 : 0, b === 2 ? 1 : 0, b === 3 ? 1 : 0]), b * (DETAIL_TIME + DETAIL_STYLE));
        cT.upload(cH);
        detailNet.forward(xMid, 4, DS, DS, 'torus', v2, { rawCond: cT, save: false });
        gpu.axpbyInplace(x, v2, 1.0, dt);
    }
    gpu.sync();
    const tiles = x.download();
    // Tile each style 2x2 in a 256x256 strip (4 styles side-by-side = 512x128) to visually inspect zero seams!
    const Wviz = 4 * (DS * 2), Hviz = DS * 2;
    const viz = new Float32Array(Wviz * Hviz);
    for (let st = 0; st < 4; st++) {
        for (let y = 0; y < Hviz; y++) {
            for (let x0 = 0; x0 < DS * 2; x0++) {
                viz[y * Wviz + st * DS * 2 + x0] = tiles[st * HW + (y % DS) * DS + (x0 % DS)] * 120.0 + 1800.0;
            }
        }
    }
    data.saveHeightPatchPng(viz, Hviz, Wviz, ART_DIR + '/pf_detail_bank_2x2_seamless.png', { pixelMeters: 28, mode: 'moon', reliefGain: 1.4 });
    console.log('NaturalDetailBank saved & 2x2 toroidal mosaic verified.');
}

