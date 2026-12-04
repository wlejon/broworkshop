// Trains global_seed_flow_v2: the 6x32x32x4 global seed flow ([h/6000, stress, drain, litho])
// for Earthlike and Impacted Earth worlds, on the GeoSim corpus plus 48 rotated ETOPO1/MOLA/LOLA
// anchors. Rectified flow with 12% unconditional dropout for classifier-free guidance,
// 4-planet gradient accumulation, and a multi-scale gradient loss.

const fs = require('fs');
const data = require('./data.js');
const nn = require('./nn.js');
const { PlanetUNet, buildFlowCondHost } = require('./unet.js');
const { loadPlanetCorpus } = require('./corpus_loader.js');
const { savePlanetAuditPng } = require('../geosim/metrics.js');
const { MODEL_DIR: OUT_DIR, ART_DIR } = require('./paths.js');

const gpu = nn.gpu;
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(ART_DIR, { recursive: true });

function extractMeters(arr4, S) {
    const SS = S * S;
    const h = new Float32Array(6 * SS);
    for (let f = 0; f < 6; f++) {
        const src = f * 4 * SS;
        const dst = f * SS;
        for (let i = 0; i < SS; i++) h[dst + i] = arr4[src + i] * 6000.0;
    }
    return h;
}

function main() {
    const backend = nn.initGpu();
    console.log(`[GlobalSeedFlow v2 CFG 6x32x32] GPU backend: ${backend}`);

    const corpus = loadPlanetCorpus({ includeReal: true, precompute32: true });
    const items = corpus.items;
    const rng = data.makeRng(20261245);

    const S = 32, N = 6, C = 4, HW = S * S;
    // Isotropic flat-spectrum S^2 Gaussian prior (K=384 random 3D plane waves from fMin=1.2 to Nyquist fMax=40,
    // alpha=0.25, whiteStd=0.0, zeroMean=true): ZERO cube-edge seams AND FULL high-frequency masking!
    const PRIOR = { K: 384, fMin: 1.2, fMax: 40.0, alpha: 0.25, whiteStd: 0.0, zeroMean: true };

    const spec = {
        name: 'global_seed_flow_v2',
        inCh: 4,
        outCh: 4,
        timeDim: 32,
        genomeDim: 4, // [earth, mars, moon, landFrac] (all zeros = unconditional CFG null token!)
        condDim: 128,
        widths: [64, 128, 224],
        encDepths: [2, 2, 2],
        botDepth: 2,
        decDepths: [2, 2, 1],
        useDilation: true,
        organs: {
            sphereAttn: true,
            regimeXAttn: true,
            attnHeads: 8,
            regimeTokens: 24,
            regimeDim: 64,
            orogeny: true, orogenyMaxLevel: 1, orogenyProjC: 4,
            impact: true,  impactMaxLevel: 1,  impactProjC: 4,
            zeroInitPhys: false,
        },
    };

    const net = new PlanetUNet(spec, 405);
    net.inspect();

    const OPT_STEPS = 2200; // 2,200 optimizer updates x 4-planet grad accum = 8,800 planet views (~7 min on RTX 4090!)
    const ACCUM = 4;
    const INV_ACCUM = 1.0 / ACCUM;
    const LR_MAX = 4.5e-4, LR_MIN = 2.0e-5, WARMUP = 120;
    const CFG_DROP = 0.12;

    const x1T = gpu.createTensor(N, C * HW);
    const x0T = gpu.createTensor(N, C * HW);
    const xtT = gpu.createTensor(N, C * HW);
    const vTgt = gpu.createTensor(N, C * HW);
    const vPred = gpu.createTensor(N, C * HW);
    const x1Pred = gpu.createTensor(N, C * HW);
    const dV = gpu.createTensor(N, C * HW);
    const dX1 = gpu.createTensor(N, C * HW);
    const condT = gpu.createTensor(N, spec.timeDim + spec.genomeDim);

    const tTrain = Date.now();
    let emaV = 0, emaX1 = 0;
    let micro = 0;

    for (let step = 1; step <= OPT_STEPS; step++) {
        const lr = step <= WARMUP
            ? LR_MAX * (step / WARMUP)
            : LR_MIN + 0.5 * (LR_MAX - LR_MIN) * (1 + Math.cos(Math.PI * (step - WARMUP) / (OPT_STEPS - WARMUP)));

        net.store.zeroGrads();
        let sumV = 0, sumX1 = 0;

        for (let a = 0; a < ACCUM; a++) {
            micro++;
            const item = items[Math.floor(rng() * items.length)];
            const symIdx = Math.floor(rng() * 48);
            x1T.upload(corpus.getWorld32(item, symIdx));

            // 12% unconditional dropout for Classifier-Free Guidance (CFG)!
            const drop = rng() < CFG_DROP;
            const g4 = drop ? [0, 0, 0, 0] : [item.genome[0], item.genome[1], item.genome[2], item.landFrac];

            nn.sampleSphericalPriorGpu(S, C, (micro * 2654435761) >>> 0, x0T, net.scratch, PRIOR);

            // SD3/Flux shifted logit-normal flow time t (shift=2.2 allocates more capacity to macro layout!)
            const u = Math.max(1e-4, Math.min(1 - 1e-4, rng()));
            const tRaw = 1.0 / (1.0 + Math.exp(-Math.log(u / (1 - u)) * 0.90));
            const SHIFT = 2.2;
            const t = Math.max(0.005, Math.min(0.995, (tRaw) / (SHIFT - (SHIFT - 1.0) * tRaw)));

            gpu.copyD2D(x0T, 0, xtT, 0, N * C * HW);
            gpu.axpbyInplace(xtT, x1T, 1.0 - t, t);
            gpu.copyD2D(x1T, 0, vTgt, 0, N * C * HW);
            gpu.axpbyInplace(vTgt, x0T, 1.0, -1.0);

            const cRow = buildFlowCondHost([t], spec.timeDim, g4);
            const cHost = new Float32Array(N * cRow.length);
            for (let f = 0; f < N; f++) cHost.set(cRow, f * cRow.length);
            condT.upload(cHost);

            net.forward(xtT, N, S, S, 'cube', vPred, { rawCond: condT, save: true });

            dV.zero();
            const lv = nn.addGeoLoss(vPred, vTgt, dV, N, C, S, S, 'cube', net.scratch, {
                wVal: 1.0, wGrad: 0.40, wLap: 0.15, gradChannels: 4,
            });

            // Reconstructed clean x1 loss (emphasizes sharp continents, shelves, basins & dichotomy!)
            gpu.copyD2D(xtT, 0, x1Pred, 0, N * C * HW);
            gpu.axpbyInplace(x1Pred, vPred, 1.0, 1.0 - t);
            dX1.zero();
            const lx1 = nn.addGeoLoss(x1Pred, x1T, dX1, N, C, S, S, 'cube', net.scratch, {
                wVal: 1.0, wGrad: 1.60, wLap: 0.65, gradChannels: 4,
            });
            const x1W = 0.65 * Math.min(1.0, 0.20 + t * t);
            gpu.axpbyInplace(dV, dX1, 1.0, (1.0 - t) * x1W);
            gpu.scaleInplace(dV, INV_ACCUM);

            net.backward(dV);
            sumV += lv.total;
            sumX1 += lx1.total;
        }

        net.store.stepAdam(lr, step, { wd: 1e-4, maxGrad: 1.8 });
        const avgV = sumV * INV_ACCUM, avgX1 = sumX1 * INV_ACCUM;
        emaV = step === 1 ? avgV : 0.96 * emaV + 0.04 * avgV;
        emaX1 = step === 1 ? avgX1 : 0.96 * emaX1 + 0.04 * avgX1;

        if (step % 100 === 0 || step === 1) {
            gpu.sync();
            const el = (Date.now() - tTrain) / 1000;
            const eta = (OPT_STEPS - step) * (el / step);
            console.log(`[Global32-CFG ${String(step).padStart(4)}/${OPT_STEPS}] lr=${lr.toExponential(2)} vLoss=${emaV.toFixed(4)} x1Loss=${emaX1.toFixed(4)} | ${el.toFixed(0)}s ETA=${eta.toFixed(0)}s`);
        }
    }

    const base = `${OUT_DIR}/global_seed_flow_v2`;
    net.save(base);
    console.log(`Saved ${base}.safetensors in ${((Date.now() - tTrain) / 1000).toFixed(1)}s`);

    // Sample 5 diverse archetypes with Zero-Mean CFG (preserves exact Earth/Mars/Moon elevation mean!)
    const samples = [
        { name: 'earth_4096',  seed: 4096, genome: [1.0, 0.0, 0.0, 0.30], mode: 'earth' },
        { name: 'earth_7777',  seed: 7777, genome: [1.0, 0.0, 0.0, 0.34], mode: 'earth' },
        { name: 'mars_2025',   seed: 2025, genome: [0.0, 1.0, 0.0, 0.50], mode: 'mars'  },
        { name: 'moon_9001',   seed: 9001, genome: [0.0, 0.0, 1.0, 0.50], mode: 'moon'  },
        { name: 'hybrid_3030', seed: 3030, genome: [0.55, 0.25, 0.20, 0.35], mode: 'earth' },
    ];
    const x = gpu.createTensor(N, C * HW);
    const vc = gpu.createTensor(N, C * HW), vu = gpu.createTensor(N, C * HW);
    const xm = gpu.createTensor(N, C * HW);
    const ODE = 28, SHIFT = 2.2, CFG = 1.6;
    const NULL_G = [0, 0, 0, 0];

    // Shifted ODE time schedule matching training distribution!
    const tSched = [];
    for (let s = 0; s <= ODE; s++) {
        const u = s / ODE;
        tSched.push(u / (SHIFT - (SHIFT - 1.0) * u));
    }

    function evalCfgVelocity(xIn, t, g4, vOut) {
        const rc = buildFlowCondHost([t], spec.timeDim, g4);
        const ch = new Float32Array(N * rc.length);
        for (let f = 0; f < N; f++) ch.set(rc, f * rc.length);
        condT.upload(ch);
        net.forward(xIn, N, S, S, 'cube', vc, { rawCond: condT, save: false });
        if (CFG <= 1.001) { gpu.copyD2D(vc, 0, vOut, 0, N * C * HW); return; }

        const ru = buildFlowCondHost([t], spec.timeDim, NULL_G);
        for (let f = 0; f < N; f++) ch.set(ru, f * ru.length);
        condT.upload(ch);
        net.forward(xIn, N, S, S, 'cube', vu, { rawCond: condT, save: false });

        const ac = vc.download(), au = vu.download();
        const out = new Float32Array(ac.length);
        for (let c = 0; c < C; c++) {
            let diffMean = 0;
            for (let f = 0; f < N; f++) {
                const b = (f * C + c) * HW;
                for (let i = 0; i < HW; i++) diffMean += (ac[b + i] - au[b + i]);
            }
            diffMean /= (N * HW);
            for (let f = 0; f < N; f++) {
                const b = (f * C + c) * HW;
                for (let i = 0; i < HW; i++) {
                    out[b + i] = ac[b + i] + (CFG - 1.0) * ((ac[b + i] - au[b + i]) - diffMean);
                }
            }
        }
        vOut.upload(out);
    }

    const v1 = gpu.createTensor(N, C * HW), v2 = gpu.createTensor(N, C * HW);
    for (const sp of samples) {
        const ts = Date.now();
        nn.sampleSphericalPriorGpu(S, C, (sp.seed * 2654435761) >>> 0, x, net.scratch, PRIOR);
        for (let s = 0; s < ODE; s++) {
            const t0 = tSched[s], t1 = tSched[s + 1], dt = t1 - t0;
            evalCfgVelocity(x, t0, sp.genome, v1);
            gpu.copyD2D(x, 0, xm, 0, N * C * HW);
            gpu.axpbyInplace(xm, v1, 1.0, 0.5 * dt);
            evalCfgVelocity(xm, 0.5 * (t0 + t1), sp.genome, v2);
            gpu.axpbyInplace(x, v2, 1.0, dt);
        }
        const h32 = extractMeters(x.download(), S);
        let land = 0, minH = 1e9, maxH = -1e9, sumH = 0;
        for (let i = 0; i < h32.length; i++) {
            sumH += h32[i];
            if (h32[i] > 0) land++;
            if (h32[i] < minH) minH = h32[i];
            if (h32[i] > maxH) maxH = h32[i];
        }
        savePlanetAuditPng(h32, S, `${ART_DIR}/pf4_iso32_${sp.name}.png`, sp.mode, 0.0);
        console.log(`[Iso32 ${sp.name}] ${Date.now() - ts}ms | mean=${(sumH / h32.length).toFixed(0)}m land=${(100 * land / h32.length).toFixed(1)}% | h=[${minH.toFixed(0)}..${maxH.toFixed(0)}]m`);
    }
}

main();
