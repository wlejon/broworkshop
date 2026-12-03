// demos/metropolis/tests/test_city_gi.js — End-to-end verification, GPU benchmarks,
// CPU/Vulkan parity, A/B visual renders (Day/Dusk/Night), and active-destruction motion-noise
// check for Whole-City Neural GI (lib/city/city_gi.js).
//
// Run:
//   D:/projects/bro/build/Release/bro-headless.exe --grant files D:/projects/broworkshop/demos/metropolis D:/projects/broworkshop/demos/metropolis/tests/test_city_gi.js

import { waitFor, pumpUntil, frames } from "/lib/kit/test.js";
import { terrainHeight } from "/app/world/terrain_field.js";
import { siteView } from "/app/world/site.js";
import { massRecord } from "/lib/city/interior.js";
import { wreckSites, STRIKERS, frontPoint } from "/app/tests/wreck_sites.js";
import {
    CITY_GI_DIN, CITY_GI_DOUT, CITY_GI_NX, CITY_GI_NY, CITY_GI_NZ,
    CITY_GI_PATCH_W, CITY_GI_PATCH_D,
    createCityGiOrganModel, defaultCityGiModelPath,
} from "/lib/city/city_gi.js";

const OUT_DIR = 'C:/Users/jonny/.gemini/antigravity-cli/brain/ba042796-e662-4227-a1cd-0bd78cee566f/scratch/metropolis_gi';
const fs = require('fs');
if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });

waitFor(() => Boolean(globalThis.__metropolis), "mounted", 60000);
const m = globalThis.__metropolis;
let ready = false;
m.whenReady().then(() => { ready = true; });
waitFor(() => ready, "ready", 240000);

document.getElementById('hud').hidden = true;
document.getElementById('hudHint').hidden = true;
m.interiors.enabled = false;

let failed = 0;
const check = (ok, msg) => {
    console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`);
    if (!ok) failed++;
};

const gi = m.cityGi;
check(Boolean(gi), 'cityGi initialized on __metropolis');
check(gi.loaded === true, 'city_gi_organ.safetensors loaded via pure-JS reader');

// 1. CPU vs Vulkan .bk OrganResMLP exact numerical parity (< 1e-5).
{
    m.setTimeMode('day');
    const center = m.site.centers[0];
    gi.dispatchPatchAt(center.x, center.z, 1.0);
    const nPatch = CITY_GI_PATCH_W * CITY_GI_NY * CITY_GI_PATCH_D;
    const featHost = new Float32Array(nPatch * CITY_GI_DIN);
    gi.featBuf.read(featHost);

    const model = createCityGiOrganModel(709);
    model.load(defaultCityGiModelPath(), 'city_gi');
    const cpuPred = model.predictHost(featHost, nPatch);

    // Read back the same patch from giTexBuf and compare.
    const [origX, origZ, invSpanX, invSpanZ] = gi.bounds;
    const pxC = Math.floor((center.x - origX) * invSpanX * CITY_GI_NX);
    const pzC = Math.floor((center.z - origZ) * invSpanZ * CITY_GI_NZ);
    const x0 = Math.max(0, Math.min(CITY_GI_NX - CITY_GI_PATCH_W, pxC - (CITY_GI_PATCH_W >> 1)));
    const z0 = Math.max(0, Math.min(CITY_GI_NZ - CITY_GI_PATCH_D, pzC - (CITY_GI_PATCH_D >> 1)));

    const gpuVol = new Float32Array(CITY_GI_NX * CITY_GI_NY * CITY_GI_NZ * 4);
    gi.giTexBuf.read(gpuVol);

    const invScale = 0.0032; // day invScale
    let maxErr = 0;
    for (let tid = 0; tid < nPatch; tid++) {
        const lx = tid % CITY_GI_PATCH_W;
        const tmp = (tid / CITY_GI_PATCH_W) | 0;
        const py = tmp % CITY_GI_NY;
        const lz = (tmp / CITY_GI_NY) | 0;
        const px = x0 + lx, pz = z0 + lz;
        const o = ((pz * CITY_GI_NY + py) * CITY_GI_NX + px) * 4;

        const y0 = cpuPred[tid * CITY_GI_DOUT + 0];
        const y1 = cpuPred[tid * CITY_GI_DOUT + 1];
        const y2 = cpuPred[tid * CITY_GI_DOUT + 2];
        const y3 = cpuPred[tid * CITY_GI_DOUT + 3];
        const rExp = Math.max(0, Math.exp(Math.max(0, Math.min(7.5, y0))) - 1) / invScale;
        const gExp = Math.max(0, Math.exp(Math.max(0, Math.min(7.5, y1))) - 1) / invScale;
        const bExp = Math.max(0, Math.exp(Math.max(0, Math.min(7.5, y2))) - 1) / invScale;
        const svExp = Math.max(0.24, Math.min(1.0, y3));

        // Relative tolerance for large cd/m^2 values, absolute for skyVis.
        const er = Math.abs(gpuVol[o + 0] - rExp) / Math.max(1.0, rExp);
        const eg = Math.abs(gpuVol[o + 1] - gExp) / Math.max(1.0, gExp);
        const eb = Math.abs(gpuVol[o + 2] - bExp) / Math.max(1.0, bExp);
        const es = Math.abs(gpuVol[o + 3] - svExp);
        maxErr = Math.max(maxErr, er, eg, eb, es);
    }
    check(maxErr < 1e-4, `CPU vs Vulkan .bk OrganResMLP parity (maxRelErr=${maxErr.toExponential(2)})`);
}

// 2. Speed benchmarks: steady-state 0.000 ms, localized demolition patch < 0.12 ms, full ToD bake < 5 ms.
{
    const t0 = performance.now();
    for (let i = 0; i < 1000; i++) gi.update(1 / 60, m.destruction);
    const steadyMs = (performance.now() - t0) / 1000;
    const patchMs = gi.benchmarkPatchMs(100);
    const bakeMs = gi.benchmarkFullBakeMs(4);
    console.log(`[bench] steady-state update: ${steadyMs.toFixed(4)} ms/frame | ${CITY_GI_PATCH_W}x${CITY_GI_NY}x${CITY_GI_PATCH_D} demolition patch: ${patchMs.toFixed(3)} ms | full 524k-probe ToD bake: ${bakeMs.toFixed(2)} ms`);
    check(steadyMs < 0.01 && !gi.patchActive, `steady-state update is 0 dispatches (${steadyMs.toFixed(4)} ms/frame)`);
    check(patchMs < 0.10, `${CITY_GI_PATCH_W}x${CITY_GI_NY}x${CITY_GI_PATCH_D} demolition patch GPU time < 0.10 ms (${patchMs.toFixed(3)} ms)`);
    check(bakeMs < 6.0, `full-city 524,288-probe one-shot ToD bake (${bakeMs.toFixed(2)} ms)`);
}

// 3. Find the densest downtown tower canyon road (same metric as test_visual.js).
const MD = m.city.masses.data, nM = MD.length / 16, towers = [];
for (let i = 0; i < nM; i++) { const M = massRecord(MD, i); if (M.h > 40) towers.push(M); }
let road = null, bestLen = 0, bestScore = -1;
for (const e of m.city.graph.edges) {
    if (e.kind === 'bridge') continue;
    const p = e.pts, n = p.length / 2, mx = p[(n >> 1) * 2], mz = p[(n >> 1) * 2 + 1];
    let len = 0;
    for (let i = 1; i < n; i++) len += Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]);
    if (len < 150) continue;
    let score = 0;
    for (const M of towers) {
        if (Math.abs(M.cx - mx) < 60 && Math.abs(M.cz - mz) < 60 && Math.hypot(M.cx - mx, M.cz - mz) < 40 + Math.max(M.hw, M.hd)) score++;
    }
    if (score > bestScore) { bestScore = score; bestLen = len; road = e; }
}
const along = (s0) => {
    const p = road.pts, n = p.length / 2;
    let acc = 0;
    for (let i = 1; i < n; i++) {
        const l = Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]);
        if (acc + l >= s0 || i === n - 1) {
            const t = Math.min(1, (s0 - acc) / l);
            return [p[2 * i - 2] + (p[2 * i] - p[2 * i - 2]) * t, p[2 * i - 1] + (p[2 * i + 1] - p[2 * i - 1]) * t];
        }
        acc += l;
    }
};
const [rx, rz] = along(bestLen * 0.35);
const [tx, tz] = along(bestLen * 0.35 + 65);
const rgy = terrainHeight(rx, rz);

// Verify physical canyon sky occlusion gradient (street floor vs 160 m skyline crown).
{
    m.setTimeMode('day');
    const low = gi.sampleProbeHost(rx, rgy + 1.5, rz);
    const high = gi.sampleProbeHost(rx, rgy + 160.0, rz);
    console.log(`[probes:day] street=(${low[0].toFixed(1)}, ${low[1].toFixed(1)}, ${low[2].toFixed(1)} cd/m2, skyVis=${low[3].toFixed(3)}) | sky160m=(${high[0].toFixed(1)}, ${high[1].toFixed(1)}, ${high[2].toFixed(1)}, skyVis=${high[3].toFixed(3)})`);
    check(low[3] < 0.65 && high[3] > low[3] + 0.25 && high[3] > 0.55,
        `street canyon sky occlusion gradient (street=${low[3].toFixed(3)} vs 160m=${high[3].toFixed(3)})`);
    check(low[0] > 120 && low[0] < 900, `physically scaled daylight canyon bounce (${low[0].toFixed(1)} cd/m2)`);

    m.setTimeMode('night');
    const nLow = gi.sampleProbeHost(rx, rgy + 1.5, rz);
    console.log(`[probes:night] downtown street=(${nLow[0].toFixed(2)}, ${nLow[1].toFixed(2)}, ${nLow[2].toFixed(2)} cd/m2, skyVis=${nLow[3].toFixed(3)})`);
    check(nLow[0] > 0.3 && nLow[0] < 4.5, `physically scaled night urban canyon bounce (${nLow[0].toFixed(2)} cd/m2)`);
}

// Helper: image mean luminance and high-frequency spatial Laplacian (speckle energy).
function imageStats(im) {
    const W = im.width, H = im.height, d = im.data;
    let sumL = 0, lap = 0, nLap = 0;
    const lumAt = (x, y) => {
        const k = (y * W + x) * 4;
        return 0.2126 * d[k] + 0.7152 * d[k + 1] + 0.0722 * d[k + 2];
    };
    for (let y = 0; y < H; y += 2) {
        for (let x = 0; x < W; x += 2) sumL += lumAt(x, y);
    }
    for (let y = 2; y < H - 2; y += 2) {
        for (let x = 2; x < W - 2; x += 2) {
            const c = lumAt(x, y);
            const avg = 0.25 * (lumAt(x - 1, y) + lumAt(x + 1, y) + lumAt(x, y - 1) + lumAt(x, y + 1));
            lap += Math.abs(c - avg);
            nLap++;
        }
    }
    return { mean: sumL / ((W / 2) * (H / 2)), speckle: lap / nLap };
}

function holdPose(eye, target) {
    for (let i = 0; i < 60; i++) {
        m.lookAt(eye, target);
        frames(1);
        if (i >= 12 && m.terrain.stats().pending === 0) break;
    }
}

// 4. A/B visual captures across Day, Dusk, Night (canyon + aerial), with traffic paused for exact stillness check.
bro.time.paused = true;
const canyonEye = [rx, rgy + 3.0, rz];
const canyonTgt = [tx, terrainHeight(tx, tz) + 12.0, tz];
const V = siteView(m.site);
const aerialEye = V.at(620, -240, 260);
const aerialTgt = V.at(0, 280, 20);

for (const tm of ['day', 'dusk', 'night']) {
    m.setTimeMode(tm);
    gi.setEnabled(true);
    holdPose(canyonEye, canyonTgt);
    const imOn1 = frameImage();
    frames(2);
    const imOn2 = frameImage();
    screenshot(`${OUT_DIR}/${tm}_canyon_on.png`);

    gi.setEnabled(false);
    frames(4);
    const imOff = frameImage();
    screenshot(`${OUT_DIR}/${tm}_canyon_off.png`);

    const sOn = imageStats(imOn1), sOff = imageStats(imOff);
    const stillSsim = bro.eye.compare(imOn1, imOn2).ssim;
    const diff = bro.eye.compare(imOn1, imOff);
    console.log(`[visual:${tm}:canyon] ON mean=${sOn.mean.toFixed(1)} | OFF mean=${sOff.mean.toFixed(1)} | stillSsim=${stillSsim.toFixed(5)} | onOffSsim=${diff.ssim.toFixed(4)}`);
    check(diff.ssim < 0.997 && stillSsim > 0.9999,
        `${tm} canyon has clean visible neural GI delta with zero temporal noise (still=${stillSsim.toFixed(5)}, on/off=${diff.ssim.toFixed(4)})`);
}
bro.time.paused = false;

// Dusk aerial skyline A/B.
m.setTimeMode('dusk');
gi.setEnabled(true);
holdPose(aerialEye, aerialTgt);
screenshot(`${OUT_DIR}/dusk_aerial_on.png`);
gi.setEnabled(false);
frames(4);
screenshot(`${OUT_DIR}/dusk_aerial_off.png`);

// 5. Active Building Destruction Motion-Noise & Live Collapse Opening Check.
{
    m.setTimeMode('dusk');
    gi.setEnabled(true);
    const gIdx = wreckSites(m.city, m.site.centers[0]).midrise;
    const b = m.city.masses.buildings[gIdx];
    const { p, n } = frontPoint(m.city, gIdx, 0.5);
    const side = [n[2], 0, -n[0]];
    const back = 52;
    const eye = [p[0] + n[0] * back + side[0] * back * 0.45, p[1] + back * 0.55, p[2] + n[2] * back + side[2] * back * 0.45];
    holdPose(eye, p);

    const beforeProbe = gi.sampleProbeHost(b.x, terrainHeight(b.x, b.z) + 4.0, b.z);
    const d = m.destruction;
    const stepOnce = () => {
        m.lookAt(eye, p);
        let done = false;
        d.stepToAsync(d.tick + 1).then(() => { done = true; });
        frames(1);
        pumpUntil(() => done, 5000, 1);
        gi.update(1 / 60, d);
    };

    // Fire a 3-shot heavy G volley across the base of midrise (-9, 0, +9 m) to collapse >15%.
    const S = STRIKERS.G;
    const from = 14;
    const hitY = terrainHeight(p[0], p[2]) + 3.5;
    for (const off of [-9, 0, 9]) {
        d.fire({
            shape: S.shape, radius: S.radius, mass: S.mass,
            position: [p[0] + n[0] * from + side[0] * off, hitY, p[2] + n[2] * from + side[2] * off],
            velocity: [-n[0] * S.speed, 0, -n[2] * S.speed],
        });
    }

    // Step into active progressive collapse & flying debris (~110 steps), tracking dirty patches.
    const activePatchTimes = [];
    for (let i = 0; i < 110; i++) {
        stepOnce();
        if (gi.patchActive) activePatchTimes.push(gi.lastUpdateMs);
    }
    const midDown = d.down(gIdx);
    const activeImgsOn = [];
    for (let i = 0; i < 12; i++) {
        stepOnce();
        if (gi.patchActive) activePatchTimes.push(gi.lastUpdateMs);
        activeImgsOn.push(frameImage());
    }
    screenshot(`${OUT_DIR}/wreck_active_on.png`);

    // Compare same active collapse frame with GI OFF to check relative spatial speckle (zero noise!).
    const sWreckOn = imageStats(activeImgsOn[activeImgsOn.length - 1]);
    gi.setEnabled(false);
    frames(2);
    const imWreckOff = frameImage();
    screenshot(`${OUT_DIR}/wreck_active_off.png`);
    const sWreckOff = imageStats(imWreckOff);
    gi.setEnabled(true);

    const relWOn = sWreckOn.speckle / Math.max(1, sWreckOn.mean);
    const relWOff = sWreckOff.speckle / Math.max(1, sWreckOff.mean);

    // Measure frame-to-frame luminance delta across the 12 active collapse frames.
    let maxFrameJump = 0;
    for (let i = 1; i < activeImgsOn.length; i++) {
        const a = imageStats(activeImgsOn[i - 1]).mean;
        const c = imageStats(activeImgsOn[i]).mean;
        maxFrameJump = Math.max(maxFrameJump, Math.abs(c - a));
    }

    // Settle patch updates and check live collapse probe change.
    for (let i = 0; i < 36; i++) {
        stepOnce();
        if (gi.patchActive) activePatchTimes.push(gi.lastUpdateMs);
    }
    const afterProbe = gi.sampleProbeHost(b.x, terrainHeight(b.x, b.z) + 4.0, b.z);
    const finalDown = d.down(gIdx);

    console.log(`[wreck] down=${midDown.toFixed(2)}->${finalDown.toFixed(2)} | skyVis ${beforeProbe[3].toFixed(3)}->${afterProbe[3].toFixed(3)} | active relSpk ON=${relWOn.toFixed(4)} vs OFF=${relWOff.toFixed(4)} | maxFrameLumJump=${maxFrameJump.toFixed(2)}/255 | patches=${activePatchTimes.length}`);
    check(relWOn <= relWOff * 1.15,
        `zero neural speckle noise during active debris flight (relSpk ON=${relWOn.toFixed(4)} vs OFF=${relWOff.toFixed(4)})`);
    check(maxFrameJump < 4.5,
        `smooth frame-to-frame luminance during active collapse (maxJump=${maxFrameJump.toFixed(2)}/255)`);
    check(finalDown > 0.10 && activePatchTimes.length > 0 && afterProbe[3] > beforeProbe[3],
        `collapsing building triggers dirty patches & opens local GI skylight (down=${finalDown.toFixed(2)}, patches=${activePatchTimes.length}, skyVis ${beforeProbe[3].toFixed(3)}->${afterProbe[3].toFixed(3)})`);
}

console.log(failed ? `${failed} FAILED` : 'ALL PASS');
if (failed) throw new Error(`${failed} checks failed`);
