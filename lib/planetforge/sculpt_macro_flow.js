// Trains macro_earth_flow_v1 (Earthlike, Impacted Earth) and macro_crater_flow_v1 (Mars, Moon):
// conditional residual rectified flows for each 2x step of the 32 -> 64 -> 128 cascade. The target
// is y = RES_GAIN * (hi - bilinear_up(lo)) from an i.i.d. Gaussian prior, with shifted time
// sampling (SHIFT = 2). A 2.9M-parameter seamless cube-sphere UNet without bottleneck attention,
// using the radial-impact, orogeny, drainage and strata organs.

const fs = require('fs');
const data = require('./data.js');
const nn = require('./nn.js');
const { PlanetUNet, buildFlowCondHost } = require('./unet.js');
const { loadPlanetCorpus } = require('./corpus_loader.js');
const { createSphereGrid } = require('../geosim/sphere_grid.js');
const {
    loadRealBaselines,
    evaluatePlanet,
    formatMetricsReport,
    savePlanetAuditPng,
} = require('../geosim/metrics.js');
const { MODEL_DIR: OUT_DIR, ART_DIR } = require('./paths.js');

const gpu = nn.gpu;
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(ART_DIR, { recursive: true });

const RES_GAIN = 5.0; // scales high-freq residual (std ~0.07..0.10 -> ~0.35..0.50) cleanly against unit Gaussian z0!

function seamlessUp2xGpu(src, N, C, H, W, dst, scratch) {
    const hp = H + 2, wp = W + 2;
    const pad = scratch.get('mf_pad', N, C * hp * wp);
    const full = scratch.get('mf_full', N, C * (hp * 2) * (wp * 2));
    nn.boundaryPadForward(src, N, C, H, W, 1, 'cube', pad, scratch);
    gpu.upsampleBilinear2xForward(pad, N, C, hp, wp, full);
    gpu.slice2dForward(full, N, C, hp * 2, wp * 2, 2, 2, H * 2, W * 2, dst);
}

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

function buildMacroFlowSpec(name, domain) {
    const isCrater = (domain === 'crater');
    return {
        name,
        inCh: 8,  // [upCoarse(4), xt(4)]
        outCh: 4, // velocity v = RES_GAIN * (hiT - upT) - z0
        timeDim: 24,
        genomeDim: 5, // [earth, mars, moon, landFrac, scaleNorm]
        condDim: 128,
        widths: [48, 96, 160],
        encDepths: [2, 2, 2],
        botDepth: 2,
        decDepths: [2, 2, 1],
        useDilation: true,
        resGain: RES_GAIN,
        organs: {
            sphereAttn: false,
            regimeXAttn: false,
            orogeny: !isCrater,  orogenyMaxLevel: 1, orogenyProjC: 4,
            impact: true,        impactMaxLevel: 1,  impactProjC: isCrater ? 6 : 4,
            drainage: true,      drainageMaxLevel: 0, drainageProjC: 4,
            strata: true,        strataMaxLevel: 0,  strataBands: 6,
            stochastic: false,
            zeroInitPhys: false,
        },
    };
}

function trainMacroFlow({
    domain = 'crater', // 'crater' (Mars + Moon) or 'earth' (Earth + Impacted Earth)
    steps = 2400,
    accum = 2,
    seed = 941,
    runAudit = true,
} = {}) {
    const backend = nn.initGpu();
    const isCrater = (domain === 'crater');
    const modelName = isCrater ? 'macro_crater_flow_v1' : 'macro_earth_flow_v1';
    console.log(`[MacroFlow v1 "${modelName}" domain=${domain} steps=${steps}x${accum}] GPU backend: ${backend}`);

    const corpus = loadPlanetCorpus({ includeReal: true, precompute32: false });
    const items = corpus.items.filter(it => isCrater
        ? (it.genome[1] + it.genome[2] > 0.6)
        : (it.genome[0] >= 0.4));
    console.log(`[MacroFlow ${domain}] Filtered ${items.length} worlds from corpus (${corpus.items.length} total)`);

    const rng = data.makeRng(seed * 10007 + 2026);
    const spec = buildMacroFlowSpec(modelName, domain);
    const net = new PlanetUNet(spec, seed);
    net.inspect();

    const LR_MAX = 3.2e-4, LR_MIN = 2.0e-5, WARMUP = 120;
    const SHIFT = 2.0; // SD3 time shift: focuses extra steps on crater/coastline birth (t in 0.25..0.85)
    const N = 6, C = 4;

    const condT = gpu.createTensor(N, spec.timeDim + spec.genomeDim);
    const loT = gpu.createTensor(N, C * 64 * 64);
    const upT = gpu.createTensor(N, C * 128 * 128);
    const hiT = gpu.createTensor(N, C * 128 * 128);
    const yTgt = gpu.createTensor(N, C * 128 * 128);
    const z0 = gpu.createTensor(N, C * 128 * 128);
    const xt = gpu.createTensor(N, C * 128 * 128);
    const vTgt = gpu.createTensor(N, C * 128 * 128);
    const inpT = gpu.createTensor(N, 8 * 128 * 128);
    const vPred = gpu.createTensor(N, C * 128 * 128);
    const dV = gpu.createTensor(N, C * 128 * 128);

    const tTrain = Date.now();
    let emaLoss = 0, emaV = 0, emaG = 0;

    for (let step = 1; step <= steps; step++) {
        const lr = step <= WARMUP
            ? LR_MAX * (step / WARMUP)
            : LR_MIN + 0.5 * (LR_MAX - LR_MIN) * (1 + Math.cos(Math.PI * (step - WARMUP) / Math.max(1, steps - WARMUP)));

        net.store.zeroGrads();
        let stepL = 0, stepV = 0, stepG = 0;

        for (let a = 0; a < accum; a++) {
            // Pair 1: 32->64 (a=0), Pair 2: 64->128 (a=1) every single optimizer step!
            const is128 = (a & 1) === 1;
            const loS = is128 ? 64 : 32;
            const hiS = is128 ? 128 : 64;
            const scaleNorm = is128 ? 1.0 : 0.0;
            const HW = hiS * hiS;

            const item = items[Math.floor(rng() * items.length)];
            const symIdx = Math.floor(rng() * 48);
            const pyr = corpus.getWorldPyramid(item, symIdx);

            loT.resize(N, C * loS * loS);
            loT.upload(is128 ? pyr.c64 : pyr.c32);
            upT.resize(N, C * HW);
            seamlessUp2xGpu(loT, N, C, loS, loS, upT, net.scratch);

            hiT.resize(N, C * HW);
            hiT.upload(is128 ? pyr.c128 : pyr.c64);

            // Target: yTgt = RES_GAIN * (hiT - upT)
            yTgt.resize(N, C * HW);
            gpu.copyD2D(hiT, 0, yTgt, 0, N * C * HW);
            gpu.axpbyInplace(yTgt, upT, RES_GAIN, -RES_GAIN);

            // Pure i.i.d. Gaussian prior -> ZERO cosine waffle, ZERO high-freq target leakage!
            z0.resize(N, C * HW);
            gpu.randn(((step * accum + a) * 2654435761 + seed) >>> 0, 1, z0);

            // Shifted uniform time t in (0.01, 0.99)
            const u = 0.01 + 0.98 * rng();
            const t = u / (SHIFT - (SHIFT - 1.0) * u);

            // xt = (1 - t) * z0 + t * yTgt; vTgt = yTgt - z0
            xt.resize(N, C * HW);
            gpu.copyD2D(z0, 0, xt, 0, N * C * HW);
            gpu.axpbyInplace(xt, yTgt, 1.0 - t, t);

            vTgt.resize(N, C * HW);
            gpu.copyD2D(yTgt, 0, vTgt, 0, N * C * HW);
            gpu.axpbyInplace(vTgt, z0, 1.0, -1.0);

            // Classifier-free guidance dropout (10%): zero out genome & upCoarse bias -> crisp conditional craters!
            const dropCond = rng() < 0.10;
            const g4 = dropCond ? [0, 0, 0, 0] : [item.genome[0], item.genome[1], item.genome[2], item.landFrac];

            inpT.resize(N, 8 * HW);
            gpu.concatNchwChannels([upT, xt], N, hiS, hiS, [4, 4], inpT);

            const cRow = buildFlowCondHost([t], spec.timeDim, [...g4, scaleNorm]);
            const cHost = new Float32Array(N * cRow.length);
            for (let f = 0; f < N; f++) cHost.set(cRow, f * cRow.length);
            condT.upload(cHost);

            vPred.resize(N, C * HW);
            net.forward(inpT, N, hiS, hiS, 'cube', vPred, { rawCond: condT, save: true });

            dV.resize(N, C * HW);
            dV.zero();
            const invAcc = 1.0 / accum;
            // Weight height channel sharpest via seamless cube gradient/Laplacian loss on ch0!
            const lv = nn.addGeoLoss(vPred, vTgt, dV, N, C, hiS, hiS, 'cube', net.scratch, {
                wVal: 1.0 * invAcc,
                wGrad: 0.22 * invAcc,
                wLap: 0.08 * invAcc,
                gradChannels: 1,
            });
            net.backward(dV);
            stepL += lv.total;
            stepV += lv.val;
            stepG += lv.grad;
        }

        net.store.stepAdam(lr, step, { wd: 1e-4, maxGrad: 1.2 });
        emaLoss = step === 1 ? stepL : 0.96 * emaLoss + 0.04 * stepL;
        emaV = step === 1 ? stepV : 0.96 * emaV + 0.04 * stepV;
        emaG = step === 1 ? stepG : 0.96 * emaG + 0.04 * stepG;

        if (step % 200 === 0 || step === 1 || step === steps) {
            gpu.sync();
            const el = (Date.now() - tTrain) / 1000;
            const eta = (steps - step) * (el / step);
            console.log(`[${modelName} ${String(step).padStart(4)}/${steps}] lr=${lr.toExponential(2)} loss=${emaLoss.toFixed(4)} (val=${emaV.toFixed(4)} grad=${emaG.toFixed(4)}) | ${el.toFixed(0)}s ETA=${eta.toFixed(0)}s`);
        }
    }

    const base = `${OUT_DIR}/${modelName}`;
    net.save(base);
    console.log(`Saved ${base}.safetensors in ${((Date.now() - tTrain) / 1000).toFixed(1)}s`);

    if (!runAudit) return;

    // End-to-End 100% Pure-Neural Planetary Audit!
    const seedName = isCrater ? 'crater_seed_flow_v1' : 'global_seed_flow_v2';
    const seedSpec = JSON.parse(fs.readFileSync(`${OUT_DIR}/${seedName}.planetforge.json`, 'utf-8'));
    const seedNet = new PlanetUNet(seedSpec, 1);
    seedNet.load(`${OUT_DIR}/${seedName}`, { strict: true });

    const grid = createSphereGrid(128);
    const real = loadRealBaselines(grid);

    const tests = isCrater
        ? [
            { name: 'mars_2025', seed: 2025, g4: [0.0, 1.0, 0.0, 0.50], mode: 'mars', hasSea: false, rKm: 3390, ref: real.mars.metrics },
            { name: 'mars_8888', seed: 8888, g4: [0.0, 1.0, 0.0, 0.50], mode: 'mars', hasSea: false, rKm: 3390, ref: real.mars.metrics },
            { name: 'moon_9001', seed: 9001, g4: [0.0, 0.0, 1.0, 0.50], mode: 'moon', hasSea: false, rKm: 1737, ref: real.moon.metrics },
            { name: 'moon_4444', seed: 4444, g4: [0.0, 0.0, 1.0, 0.50], mode: 'moon', hasSea: false, rKm: 1737, ref: real.moon.metrics },
        ]
        : [
            { name: 'earth_4096',  seed: 4096, g4: [1.0, 0.0, 0.0, 0.30], mode: 'earth', hasSea: true, rKm: 6371, ref: real.earth.metrics },
            { name: 'earth_7777',  seed: 7777, g4: [1.0, 0.0, 0.0, 0.34], mode: 'earth', hasSea: true, rKm: 6371, ref: real.earth.metrics },
            { name: 'hybrid_3030', seed: 3030, g4: [0.55, 0.25, 0.20, 0.35], mode: 'earth', hasSea: true, rKm: 6371, ref: real.earth.metrics },
        ];

    const sCondT = gpu.createTensor(N, seedSpec.timeDim + seedSpec.genomeDim);
    const svc = gpu.createTensor(N, C * 32 * 32), svu = gpu.createTensor(N, C * 32 * 32);

    function runSeedFlow(sp) {
        const x32 = gpu.createTensor(N, C * 32 * 32);
        const sv1 = gpu.createTensor(N, C * 32 * 32), sv2 = gpu.createTensor(N, C * 32 * 32), sxm = gpu.createTensor(N, C * 32 * 32);
        const gIn = isCrater ? [sp.g4[1], sp.g4[2]] : sp.g4;
        const gNull = isCrater ? [0, 0] : [0, 0, 0, 0];
        const sSHIFT = isCrater ? 2.0 : 2.2;
        const ODE = 24;
        const PRIOR = isCrater
            ? { K: 768, fMin: 1.2, fMax: 32.0, alpha: 0.45, whiteStd: 0.0, zeroMean: true }
            : { K: 384, fMin: 1.2, fMax: 40.0, alpha: 0.25, whiteStd: 0.0, zeroMean: true };
        nn.sampleSphericalPriorGpu(32, C, (sp.seed * 2654435761) >>> 0, x32, seedNet.scratch, PRIOR);

        const evalV = (xIn, t, vOut) => {
            const rc = buildFlowCondHost([t], seedSpec.timeDim, gIn);
            const ch = new Float32Array(N * rc.length);
            for (let f = 0; f < N; f++) ch.set(rc, f * rc.length);
            sCondT.upload(ch);
            seedNet.forward(xIn, N, 32, 32, 'cube', svc, { rawCond: sCondT, save: false });

            const ru = buildFlowCondHost([t], seedSpec.timeDim, gNull);
            for (let f = 0; f < N; f++) ch.set(ru, f * ru.length);
            sCondT.upload(ch);
            seedNet.forward(xIn, N, 32, 32, 'cube', svu, { rawCond: sCondT, save: false });

            const cfgW = 1.6;
            const ac = svc.download(), au = svu.download();
            const out = new Float32Array(ac.length);
            const sHW = 1024;
            for (let c = 0; c < C; c++) {
                let dm = 0;
                for (let f = 0; f < N; f++) { const b = (f * C + c) * sHW; for (let i = 0; i < sHW; i++) dm += ac[b + i] - au[b + i]; }
                dm /= (N * sHW);
                for (let f = 0; f < N; f++) { const b = (f * C + c) * sHW; for (let i = 0; i < sHW; i++) out[b + i] = ac[b + i] + (cfgW - 1.0) * ((ac[b + i] - au[b + i]) - dm); }
            }
            vOut.upload(out);
        };

        for (let s = 0; s < ODE; s++) {
            const u0 = s / ODE, u1 = (s + 1) / ODE;
            const t0 = u0 / (sSHIFT - (sSHIFT - 1.0) * u0);
            const t1 = u1 / (sSHIFT - (sSHIFT - 1.0) * u1);
            const dt = t1 - t0;
            evalV(x32, t0, sv1);
            gpu.copyD2D(x32, 0, sxm, 0, N * C * 32 * 32);
            gpu.axpbyInplace(sxm, sv1, 1.0, 0.5 * dt);
            evalV(sxm, 0.5 * (t0 + t1), sv2);
            gpu.axpbyInplace(x32, sv2, 1.0, dt);
        }
        return x32;
    }

    const v1 = gpu.createTensor(N, C * 128 * 128);
    const v2 = gpu.createTensor(N, C * 128 * 128);
    const xm = gpu.createTensor(N, C * 128 * 128);

    for (const sp of tests) {
        const ts = Date.now();
        let cur = runSeedFlow(sp);
        const tSeed = Date.now() - ts;

        const tFlow0 = Date.now();
        for (const stage of [{ lo: 32, hi: 64, sn: 0.0, ode: 12 }, { lo: 64, hi: 128, sn: 1.0, ode: 10 }]) {
            const hiHW = stage.hi * stage.hi;
            upT.resize(N, C * hiHW);
            seamlessUp2xGpu(cur, N, C, stage.lo, stage.lo, upT, net.scratch);

            const x = gpu.createTensor(N, C * hiHW);
            gpu.randn(((sp.seed + stage.hi * 97) * 2654435761) >>> 0, 1, x);
            v1.resize(N, C * hiHW); v2.resize(N, C * hiHW); xm.resize(N, C * hiHW);
            inpT.resize(N, 8 * hiHW);

            const evalV = (xIn, t, vOut) => {
                gpu.concatNchwChannels([upT, xIn], N, stage.hi, stage.hi, [4, 4], inpT);
                const rc = buildFlowCondHost([t], spec.timeDim, [...sp.g4, stage.sn]);
                const ch = new Float32Array(N * rc.length);
                for (let f = 0; f < N; f++) ch.set(rc, f * rc.length);
                condT.upload(ch);
                net.forward(inpT, N, stage.hi, stage.hi, 'cube', vOut, { rawCond: condT, save: false });
            };

            for (let s = 0; s < stage.ode; s++) {
                const u0 = s / stage.ode, u1 = (s + 1) / stage.ode;
                const t0 = u0 / (SHIFT - (SHIFT - 1.0) * u0);
                const t1 = u1 / (SHIFT - (SHIFT - 1.0) * u1);
                const dt = t1 - t0;
                evalV(x, t0, v1);
                gpu.copyD2D(x, 0, xm, 0, N * C * hiHW);
                gpu.axpbyInplace(xm, v1, 1.0, 0.5 * dt);
                evalV(xm, 0.5 * (t0 + t1), v2);
                gpu.axpbyInplace(x, v2, 1.0, dt);
            }

            // hi = upT + x / RES_GAIN
            const outT = gpu.createTensor(N, C * hiHW);
            gpu.copyD2D(upT, 0, outT, 0, N * C * hiHW);
            gpu.axpbyInplace(outT, x, 1.0, 1.0 / RES_GAIN);
            cur = outT;
        }
        gpu.sync();
        const tFlow = Date.now() - tFlow0;

        const h128 = extractMeters(cur.download(), 128);
        const m = evaluatePlanet(grid, h128, { hasSea: sp.hasSea, seaLevel: 0.0, radiusKm: sp.rKm, ref: sp.ref });
        console.log(formatMetricsReport(`PURE-NEURAL FLOW ${sp.name} (seed=${tSeed}ms, macroFlow=${tFlow}ms)`, m));
        savePlanetAuditPng(h128, 128, `${ART_DIR}/pf4_mflow_${sp.name}.png`, sp.mode, 0.0);
    }
}

if (typeof module !== 'undefined') {
    module.exports = { trainMacroFlow, RES_GAIN };
} else {
    trainMacroFlow({ domain: 'crater', steps: 2400, accum: 2, seed: 941, runAudit: true });
}
