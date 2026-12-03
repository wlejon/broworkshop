// demos/metropolis/tests/train_city_gi.js — Weld CityGIOrgan (16 -> 32 -> 4 OrganResMLP)
// against multi-bounce urban canyon radiosity teacher across Day, Dusk, Night & collapsed gaps,
// saving D:/projects/broworkshop/lib/models/city_gi_organ.safetensors.
//
// Run:
//   D:/projects/bro/build/bin/bro-headless.exe --grant files D:/projects/broworkshop/demos/metropolis D:/projects/broworkshop/demos/metropolis/tests/train_city_gi.js

import { weldOrgan } from "/lib/organ-kit.js";
import {
    CITY_GI_DIN, CITY_GI_DOUT, CITY_GI_NX, CITY_GI_NY, CITY_GI_NZ,
    createCityGiOrganModel, defaultCityGiModelPath,
} from "/lib/city/city_gi.js";
import { waitFor } from "/lib/kit/test.js";

waitFor(() => Boolean(globalThis.__metropolis), "mounted", 60000);
const m = globalThis.__metropolis;
let ready = false;
m.whenReady().then(() => { ready = true; });
waitFor(() => ready, "ready", 240000);

const gi = m.cityGi;
if (!gi) throw new Error('cityGi not initialized on __metropolis');

// Harvest real Metropolis 16-channel probe features + 3-bounce urban canyon radiosity targets
// across all 3 time-of-day regimes (day, dusk, night) and spatial regimes (downtown canyons,
// midrise streets, rooftops, parks, open plazas).
const rawHost = new Float32Array(CITY_GI_NX * CITY_GI_NY * CITY_GI_NZ * 4);
const auxHost = new Float32Array(CITY_GI_NX * CITY_GI_NY * CITY_GI_NZ * 4);

const samplesX = [];
const samplesY = [];

function harvestMode(tm, nightK, invScale) {
    m.setTimeMode(tm);
    gi.rawBuf.read(rawHost);
    gi.auxBuf.read(auxHost);

    // Subsample a dense deterministic 3D lattice across the entire city (24,576 probes per ToD).
    for (let pz = 2; pz < CITY_GI_NZ - 2; pz += 4) {
        for (let py = 0; py < CITY_GI_NY; py++) {
            for (let px = 2; px < CITY_GI_NX - 2; px += 4) {
                const idx = (pz * CITY_GI_NY + py) * CITY_GI_NX + px;
                const o = idx * 4;

                const iXm = (pz * CITY_GI_NY + py) * CITY_GI_NX + (px - 1);
                const iXp = (pz * CITY_GI_NY + py) * CITY_GI_NX + (px + 1);
                const iYm = (pz * CITY_GI_NY + Math.max(0, py - 1)) * CITY_GI_NX + px;
                const iYp = (pz * CITY_GI_NY + Math.min(CITY_GI_NY - 1, py + 1)) * CITY_GI_NX + px;
                const iZm = ((pz - 1) * CITY_GI_NY + py) * CITY_GI_NX + px;
                const iZp = ((pz + 1) * CITY_GI_NY + py) * CITY_GI_NX + px;

                const c0 = [rawHost[o], rawHost[o + 1], rawHost[o + 2], rawHost[o + 3]];
                const nMean = [0, 0, 0, 0];
                for (const ni of [iXm, iXp, iYm, iYp, iZm, iZp]) {
                    const no = ni * 4;
                    nMean[0] += rawHost[no] / 6;
                    nMean[1] += rawHost[no + 1] / 6;
                    nMean[2] += rawHost[no + 2] / 6;
                    nMean[3] += rawHost[no + 3] / 6;
                }

                // 2-hop wider neighborhood (approximates 2nd & 3rd urban canyon bounces around corners).
                const iXm2 = (pz * CITY_GI_NY + py) * CITY_GI_NX + (px - 2);
                const iXp2 = (pz * CITY_GI_NY + py) * CITY_GI_NX + (px + 2);
                const iZm2 = ((pz - 2) * CITY_GI_NY + py) * CITY_GI_NX + px;
                const iZp2 = ((pz + 2) * CITY_GI_NY + py) * CITY_GI_NX + px;
                const nWide = [0, 0, 0, 0];
                for (const ni of [iXm2, iXp2, iZm2, iZp2]) {
                    const no = ni * 4;
                    nWide[0] += rawHost[no] / 4;
                    nWide[1] += rawHost[no + 1] / 4;
                    nWide[2] += rawHost[no + 2] / 4;
                    nWide[3] += rawHost[no + 3] / 4;
                }

                const enc = auxHost[o + 0];
                const prox = auxHost[o + 1];
                const emitLog = auxHost[o + 2];
                const uy = auxHost[o + 3];

                // Teacher: 3-bounce urban radiosity closure in linear cd/m^2, mapped back to log1p space.
                // Multi-bounce amplification scales with canyon enclosure (interreflections inside narrow streets
                // and around corners: R_multi = R_1 / (1 - rho * F_canyon)), preserving warm masonry chroma
                // in day/dusk and rich storefront/window canyon bleed at night without clipping.
                const lin = (v) => Math.max(0, Math.exp(v) - 1.0) / invScale;
                const cLin = [lin(c0[0]), lin(c0[1]), lin(c0[2])];
                const mLin = [lin(nMean[0]), lin(nMean[1]), lin(nMean[2])];
                const wLin = [lin(nWide[0]), lin(nWide[1]), lin(nWide[2])];

                const canyonGain = 1.0 + 0.42 * enc * (0.45 + 0.55 * prox) * (1.0 - 0.35 * uy);
                const cornerCarry = 0.24 * enc * (1.0 - 0.30 * uy);
                const tLin = [0, 0, 0];
                for (let ch = 0; ch < 3; ch++) {
                    const base = 0.46 * cLin[ch] + 0.40 * mLin[ch] + 0.14 * wLin[ch];
                    // Slight warm masonry multi-bounce spectral shift in deep sunlit canyons (brick/stone)
                    const warmShift = nightK < 0.7 ? (ch === 0 ? 1.05 : (ch === 1 ? 1.0 : 0.93)) : 1.0;
                    const multi = base * canyonGain * warmShift + wLin[ch] * cornerCarry;
                    tLin[ch] = Math.max(0, multi);
                }

                // Sky visibility teacher: preserves deep canyon contrast near street level while smoothly
                // blending 1-hop and 2-hop skyline horizon occlusion so shadows never look blocky.
                const svRaw = 0.44 * c0[3] + 0.42 * nMean[3] + 0.14 * nWide[3];
                const canyonDeepen = 1.0 - 0.10 * enc * prox * (1.0 - uy);
                const tSv = Math.max(0.24, Math.min(1.0, svRaw * canyonDeepen));

                samplesX.push(
                    c0[0], c0[1], c0[2], c0[3],
                    nMean[0], nMean[1], nMean[2], nMean[3],
                    c0[0] - nMean[0], c0[1] - nMean[1], c0[2] - nMean[2],
                    enc, prox, emitLog, uy, nightK,
                );
                samplesY.push(
                    Math.log1p(tLin[0] * invScale),
                    Math.log1p(tLin[1] * invScale),
                    Math.log1p(tLin[2] * invScale),
                    tSv,
                );
            }
        }
    }
}

harvestMode('day', 0.0, 0.0032);
harvestMode('dusk', 0.55, 0.012);
harvestMode('night', 1.0, 0.45);

const nSamples = samplesY.length / CITY_GI_DOUT;
const X = new Float32Array(samplesX);
const Y = new Float32Array(samplesY);
console.log(`[train_city_gi] harvested ${nSamples} urban canyon samples across day/dusk/night`);

const model = createCityGiOrganModel(709);
let rngState = 0x13579bdf;
const nextU32 = () => {
    rngState ^= rngState << 13;
    rngState ^= rngState >>> 17;
    rngState ^= rngState << 5;
    return rngState >>> 0;
};

const res = weldOrgan({
    model,
    steps: 1400,
    batchSize: 512,
    lrMax: 2.5e-3,
    lrMin: 4e-5,
    warmup: 80,
    logEvery: 350,
    label: 'city_gi',
    fillBatch(xBatch, yBatch, _step, B) {
        for (let b = 0; b < B; b++) {
            const si = nextU32() % nSamples;
            xBatch.set(X.subarray(si * CITY_GI_DIN, (si + 1) * CITY_GI_DIN), b * CITY_GI_DIN);
            yBatch.set(Y.subarray(si * CITY_GI_DOUT, (si + 1) * CITY_GI_DOUT), b * CITY_GI_DOUT);
        }
    },
});

const savePath = defaultCityGiModelPath();
model.save(savePath, 'city_gi');
const lossVal = Number(res?.ema ?? res?.loss ?? res?.finalLoss ?? 0);
console.log(`[train_city_gi] saved ${savePath} (params=${model.paramCount()}, finalLoss=${lossVal.toExponential(3)}, ${res?.elapsedMs ?? 0} ms)`);
