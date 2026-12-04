// lib/geosim/generate_corpus.js — Generate Diverse High-Resolution (6x128x128) GeoSim Planet Corpus!
// Supports sharded parallel execution via GEOSIM_SHARD (0..N-1) and GEOSIM_SHARDS (default 4).
// Stores each shard as compact binary (.bin) + JSON metadata manifest (.json) in bro-data/geosim-corpus/ (beside this checkout).
// Per-planet record (6*128*128 = 98,304 cells):
//   - int16[98304] elevation in meters (exact 1m resolution, 196,608 bytes)
//   - uint8[98304] tectonic/crater stress [0..255]
//   - uint8[98304] fluvial drainage/canyon [0..255]
//   - uint8[98304] crustal lithology/maria [0..255]
//   Total: 491,520 bytes (~480 KB) per 6x128x128 world!

const fs = require('fs');
const { makeRng } = require('../planetforge/data.js');
const { DATA_ROOT } = require('../planetforge/paths.js');
const { createSphereGrid } = require('./sphere_grid.js');
const { simulateEarthPlanet } = require('./earth_tectonics.js');
const {
    simulateMarsPlanet,
    simulateLunarPlanet,
    simulateImpactedEarth,
} = require('./mars_lunar_sim.js');

const OUT_DIR = `${DATA_ROOT}/geosim-corpus`;
if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });

const S = 128;
const N = 6 * S * S; // 98,304 cells
const BYTES_PER_PLANET = N * 5; // 2 (int16 h) + 3 (uint8 stress, drain, litho)

// Parse shard arguments from environment or CLI: --shard=0 --shards=4 --total=1600
function parseConfig() {
    let shard = 0, shards = 1, total = 1600;
    const argv = (typeof process !== 'undefined' && process.argv) ? process.argv : [];
    for (const a of argv) {
        if (a.startsWith('--shard=')) shard = parseInt(a.slice(8), 10);
        else if (a.startsWith('--shards=')) shards = parseInt(a.slice(9), 10);
        else if (a.startsWith('--total=')) total = parseInt(a.slice(8), 10);
    }
    return { shard, shards, total };
}

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

// Deterministic curriculum across 1,600 worlds:
//   37.5% Earth-like Tectonic Worlds (600 worlds: diverse landFrac 20..48%, plates 9..16, cordilleras)
//   25.0% Mars-like Rift/Volcanic/Crater Worlds (400 worlds)
//   22.5% Lunar/Airless Mare+Crater Worlds (360 worlds)
//   15.0% Impacted Earth / Hybrid Worlds (240 worlds)
function planWorld(globalIdx) {
    const rng = makeRng((globalIdx + 1) * 2654435761 ^ 0x5bf03635);
    const seed = 100000 + globalIdx * 7919 + Math.floor(rng() * 1000);
    const mod = globalIdx % 40;
    if (mod < 15) {
        // Earthlike (15/40 = 37.5%)
        const landFrac = 0.21 + rng() * 0.25; // covers ocean-heavy archipelagos -> Earth -> supercontinents!
        return {
            kind: 'earth',
            seed,
            genome: [1.0, 0.0, 0.0],
            landFrac,
            opts: {
                numPlates: 9 + Math.floor(rng() * 8),
                targetLandFrac: landFrac,
                mountainScale: 0.78 + rng() * 0.55,
                tectonicIntensity: 0.78 + rng() * 0.55,
            },
        };
    } else if (mod < 25) {
        // Mars (10/40 = 25.0%)
        return {
            kind: 'mars',
            seed,
            genome: [0.0, 1.0, 0.0],
            landFrac: 0.5,
            opts: {},
        };
    } else if (mod < 34) {
        // Lunar (9/40 = 22.5%)
        return {
            kind: 'moon',
            seed,
            genome: [0.0, 0.0, 1.0],
            landFrac: 0.5,
            opts: {},
        };
    } else {
        // Impacted Earth / Hybrid (6/40 = 15.0%)
        const marsMix = 0.15 + rng() * 0.50;
        const craterMix = 0.15 + rng() * 0.50;
        const eW = Math.max(0.20, 1.0 - marsMix * 0.65 - craterMix * 0.65);
        const s = eW + marsMix * 0.65 + craterMix * 0.65;
        const landFrac = 0.28 + rng() * 0.22;
        return {
            kind: 'hybrid',
            seed,
            genome: [eW / s, (marsMix * 0.65) / s, (craterMix * 0.65) / s],
            landFrac,
            opts: { marsMix, craterMix, targetLandFrac: landFrac },
        };
    }
}

function runShard(shard = 0, shards = 1, total = 1600) {
    const grid = createSphereGrid(S);

    const indices = [];
    for (let i = shard; i < total; i += shards) indices.push(i);
    const count = indices.length;

    const binPath = `${OUT_DIR}/corpus_s${S}_shard${shard}_of_${shards}.bin`;
    const metaPath = `${OUT_DIR}/corpus_s${S}_shard${shard}_of_${shards}.json`;

    console.log(`[GeoSim Corpus] Shard ${shard}/${shards}: generating ${count} planets (${(count * BYTES_PER_PLANET / 1e6).toFixed(1)} MB) -> ${binPath}`);
    const outBuf = new Uint8Array(count * BYTES_PER_PLANET);
    const records = [];
    const tStart = Date.now();
    const counts = { earth: 0, mars: 0, moon: 0, hybrid: 0 };

    for (let k = 0; k < count; k++) {
        const gIdx = indices[k];
        const plan = planWorld(gIdx);
        let res;
        if (plan.kind === 'earth') res = simulateEarthPlanet(grid, plan.seed, plan.opts);
        else if (plan.kind === 'mars') res = simulateMarsPlanet(grid, plan.seed, plan.opts);
        else if (plan.kind === 'moon') res = simulateLunarPlanet(grid, plan.seed, plan.opts);
        else res = simulateImpactedEarth(grid, plan.seed, plan.opts);

        counts[plan.kind]++;

        // Pack into compact binary slot: int16 hMeters + uint8 stress + uint8 drain + uint8 litho
        const byteOff = k * BYTES_PER_PLANET;
        const hView = new Int16Array(outBuf.buffer, byteOff, N);
        const stOff = byteOff + N * 2;
        const drOff = byteOff + N * 3;
        const liOff = byteOff + N * 4;

        const h = res.h, st = res.stress, dr = res.drain, li = res.litho;
        let minH = 1e9, maxH = -1e9, landCnt = 0;
        for (let i = 0; i < N; i++) {
            const hv = clamp(Math.round(h[i]), -32000, 32000);
            hView[i] = hv;
            if (hv < minH) minH = hv;
            if (hv > maxH) maxH = hv;
            if (hv > 0) landCnt++;
            outBuf[stOff + i] = clamp(Math.round(st[i] * 255), 0, 255);
            outBuf[drOff + i] = clamp(Math.round(dr[i] * 255), 0, 255);
            outBuf[liOff + i] = clamp(Math.round(li[i] * 255), 0, 255);
        }

        records.push({
            id: gIdx,
            kind: plan.kind,
            seed: plan.seed,
            genome: plan.genome.map((x) => +x.toFixed(4)),
            landFrac: +(landCnt / N).toFixed(4),
            minH,
            maxH,
        });

        if ((k + 1) % 25 === 0 || k === count - 1) {
            const elapsed = (Date.now() - tStart) / 1000;
            const rate = (k + 1) / Math.max(elapsed, 0.01);
            const eta = (count - k - 1) / Math.max(rate, 0.01);
            console.log(`[Shard ${shard}] ${k + 1}/${count} (${((k + 1) / count * 100).toFixed(0)}%) | ${rate.toFixed(2)} worlds/s | elapsed=${elapsed.toFixed(0)}s ETA=${eta.toFixed(0)}s | ${JSON.stringify(counts)}`);
        }
    }

    fs.writeFileSync(binPath, outBuf);
    fs.writeFileSync(metaPath, JSON.stringify({
        S, N, bytesPerPlanet: BYTES_PER_PLANET,
        shard, shards, count, counts,
        records,
    }, null, 2));
    console.log(`[Shard ${shard}] DONE! Wrote ${count} planets in ${((Date.now() - tStart) / 1000).toFixed(1)}s -> ${binPath}`);
}

module.exports = { runShard, OUT_DIR, S, N, BYTES_PER_PLANET };
