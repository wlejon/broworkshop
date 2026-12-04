// lib/planetforge/corpus_loader.js — Fast Loader for the 1,600-World GeoSim Binary Corpus
// + Real NOAA ETOPO1 (Earth), NASA MOLA (Mars), and NASA LOLA (Moon) with Exact Cube-Sphere Symmetries.

const fs = require('fs');
const data = require('./data.js');
const { createSphereGrid } = require('../geosim/sphere_grid.js');
const { DATA_ROOT } = require('./paths.js');

const CORPUS_DIR = `${DATA_ROOT}/geosim-corpus`;
const S_FULL = 128;
const N_CELLS = 6 * S_FULL * S_FULL;
const BYTES_PER_PLANET = N_CELLS * 5;

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

// Downsample a 4-channel (6, 4, S, S) cube-map by 2x via exact 2x2 area averaging
function downsample4Ch2x(src, S) {
    const loS = S >> 1;
    const SS = S * S, loSS = loS * loS;
    const out = new Float32Array(6 * 4 * loSS);
    for (let f = 0; f < 6; f++) {
        for (let c = 0; c < 4; c++) {
            const sBase = (f * 4 + c) * SS;
            const dBase = (f * 4 + c) * loSS;
            for (let y = 0; y < loS; y++) {
                const hy = y * 2;
                const r0 = sBase + hy * S;
                const r1 = r0 + S;
                const dRow = dBase + y * loS;
                for (let x = 0; x < loS; x++) {
                    const hx = x * 2;
                    out[dRow + x] = 0.25 * (src[r0 + hx] + src[r0 + hx + 1] + src[r1 + hx] + src[r1 + hx + 1]);
                }
            }
        }
    }
    return out;
}

// Convert raw real-planet 6x128x128 elevation (meters) into the SAME 4-channel normalized canvas
// as our GeoSim corpus: [h/6000, stress*2-1, drain*2-1, litho*2-1]
function buildRealPlanetCanvas4(hCube, S, kind) {
    const SS = S * S;
    const out = new Float32Array(6 * 4 * SS);
    const tmp = new Float32Array(SS);
    const blur = new Float32Array(SS);

    for (let f = 0; f < 6; f++) {
        const hOff = f * SS;
        // 5x5 local mean for concavity / drainage proxy
        for (let y = 0; y < S; y++) {
            const row = y * S;
            for (let x = 0; x < S; x++) {
                let acc = 0;
                for (let k = -2; k <= 2; k++) {
                    const xx = clamp(x + k, 0, S - 1);
                    acc += hCube[hOff + row + xx];
                }
                tmp[row + x] = acc * 0.2;
            }
        }
        for (let y = 0; y < S; y++) {
            const row = y * S;
            for (let x = 0; x < S; x++) {
                let acc = 0;
                for (let k = -2; k <= 2; k++) {
                    const yy = clamp(y + k, 0, S - 1);
                    acc += tmp[yy * S + x];
                }
                blur[row + x] = acc * 0.2;
            }
        }

        const dstBase = f * 4 * SS;
        for (let y = 0; y < S; y++) {
            const ym = y > 0 ? y - 1 : 0, yp = y + 1 < S ? y + 1 : S - 1;
            for (let x = 0; x < S; x++) {
                const xm = x > 0 ? x - 1 : 0, xp = x + 1 < S ? x + 1 : S - 1;
                const idx = y * S + x;
                const hc = clamp(hCube[hOff + idx], -10000, 14000);
                const gx = 0.5 * (hCube[hOff + y * S + xp] - hCube[hOff + y * S + xm]);
                const gy = 0.5 * (hCube[hOff + yp * S + x] - hCube[hOff + ym * S + x]);
                const grad = Math.hypot(gx, gy);
                const valley = Math.max(0, blur[idx] - hc);

                const stress = Math.tanh(grad / 850.0);
                const drain = Math.tanh(valley / 950.0);
                let litho;
                if (kind === 'earth') {
                    // Craton vs ocean crust
                    litho = 0.12 + 0.78 * (0.5 + 0.5 * Math.tanh((hc + 800) / 900));
                } else if (kind === 'mars') {
                    // Southern highlands vs northern lowlands
                    litho = 0.20 + 0.65 * (0.5 + 0.5 * Math.tanh((hc + 800) / 1400));
                } else {
                    // Lunar dark basaltic maria (low & flat) vs bright cratered highlands
                    const isLow = 0.5 + 0.5 * Math.tanh((-1200 - hc) / 700);
                    const isFlat = Math.exp(-grad / 420.0);
                    litho = clamp(0.90 - 0.85 * isLow * isFlat, 0.05, 0.95);
                }

                out[dstBase + 0 * SS + idx] = hc / 6000.0;
                out[dstBase + 1 * SS + idx] = stress * 2.0 - 1.0;
                out[dstBase + 2 * SS + idx] = drain * 2.0 - 1.0;
                out[dstBase + 3 * SS + idx] = litho * 2.0 - 1.0;
            }
        }
    }
    return out;
}

// Precompute the 24 exact lossless octahedral orientation permutations of the 6-face cube-sphere!
// Each symmetry permutes the 6 faces and rotates/flips each face's (x,y) without ANY interpolation blur!
// Using exact face-axis mapping consistent with data.js faceDir:
//   f0: (+1,  v, -u)   f1: (-1,  v,  u)   f2: ( u, +1, -v)
//   f3: ( u, -1,  v)   f4: ( u,  v, +1)   f5: (-u,  v, -1)
function buildCubeSymmetries() {
    // 48 signed permutation matrices of (x, y, z) -> all 24 rotations + 24 reflections of the cube!
    const syms = [];
    const perms = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
    const signs = [
        [1,1,1],[1,1,-1],[1,-1,1],[1,-1,-1],
        [-1,1,1],[-1,1,-1],[-1,-1,1],[-1,-1,-1],
    ];
    const tmp = new Float32Array(3);

    for (const pr of perms) {
        for (const sg of signs) {
            // For each destination face f, map its center + u-axis + v-axis via the inverse symmetry!
            const faceMap = [];
            for (let f = 0; f < 6; f++) {
                // Center of dest face f in 3D:
                data.faceDir(f, 0, 0, tmp, 0);
                const c0 = [tmp[0], tmp[1], tmp[2]];
                data.faceDir(f, 0.5, 0, tmp, 0);
                const cu = [tmp[0] - c0[0], tmp[1] - c0[1], tmp[2] - c0[2]];
                data.faceDir(f, 0, 0.5, tmp, 0);
                const cv = [tmp[0] - c0[0], tmp[1] - c0[1], tmp[2] - c0[2]];

                const rot = (v) => [sg[0] * v[pr[0]], sg[1] * v[pr[1]], sg[2] * v[pr[2]]];
                const rc = rot(c0);
                const rcu = rot(cu);
                const rcv = rot(cv);

                // Source face index from rc
                const pt = data.cubePoint(rc[0], rc[1], rc[2]);
                const srcF = pt.face;

                // Source face u-axis and v-axis in 3D:
                data.faceDir(srcF, 0, 0, tmp, 0);
                const sc0 = [tmp[0], tmp[1], tmp[2]];
                data.faceDir(srcF, 0.5, 0, tmp, 0);
                const su = [tmp[0] - sc0[0], tmp[1] - sc0[1], tmp[2] - sc0[2]];
                data.faceDir(srcF, 0, 0.5, tmp, 0);
                const sv = [tmp[0] - sc0[0], tmp[1] - sc0[1], tmp[2] - sc0[2]];

                // Dot products tell us exact integer axis mapping (srcU = a*u + b*v, srcV = c*u + d*v)
                const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
                const au = Math.round(dot(rcu, su) / dot(su, su));
                const av = Math.round(dot(rcv, su) / dot(su, su));
                const bu = Math.round(dot(rcu, sv) / dot(sv, sv));
                const bv = Math.round(dot(rcv, sv) / dot(sv, sv));
                faceMap.push({ srcF, au, av, bu, bv });
            }
            syms.push(faceMap);
        }
    }
    return syms;
}

const CUBE_SYMS = buildCubeSymmetries();

// Apply an exact lossless cube-sphere symmetry (0..47) to a (6, C, S, S) Float32Array
function applyCubeSymmetry(src, C, S, symIdx, dst = null) {
    const out = dst || new Float32Array(src.length);
    if (symIdx === 0) { out.set(src); return out; }
    const map = CUBE_SYMS[symIdx % CUBE_SYMS.length];
    const SS = S * S;
    const Sm1 = S - 1;
    for (let f = 0; f < 6; f++) {
        const { srcF, au, av, bu, bv } = map[f];
        for (let c = 0; c < C; c++) {
            const sBase = (srcF * C + c) * SS;
            const dBase = (f * C + c) * SS;
            for (let y = 0; y < S; y++) {
                const dRow = dBase + y * S;
                for (let x = 0; x < S; x++) {
                    // Map x, y in [0..S-1] via signed axis swap
                    const sx = au === 1 ? x : (au === -1 ? Sm1 - x : (av === 1 ? y : Sm1 - y));
                    const sy = bu === 1 ? x : (bu === -1 ? Sm1 - x : (bv === 1 ? y : Sm1 - y));
                    out[dRow + x] = src[sBase + sy * S + sx];
                }
            }
        }
    }
    return out;
}

// Decode a single planet from shard binary buffer into a normalized (6, 4, 128, 128) Float32Array
function decodePlanet128(binBuf, localIdx, dst = null) {
    const out = dst || new Float32Array(6 * 4 * S_FULL * S_FULL);
    const SS = S_FULL * S_FULL;
    const byteOff = binBuf.byteOffset + localIdx * BYTES_PER_PLANET;
    const hView = new Int16Array(binBuf.buffer, byteOff, N_CELLS);
    const stOff = localIdx * BYTES_PER_PLANET + N_CELLS * 2;
    const drOff = localIdx * BYTES_PER_PLANET + N_CELLS * 3;
    const liOff = localIdx * BYTES_PER_PLANET + N_CELLS * 4;

    const inv6000 = 1.0 / 6000.0;
    const inv127 = 2.0 / 255.0;
    for (let f = 0; f < 6; f++) {
        const srcBase = f * SS;
        const dstBase = f * 4 * SS;
        for (let i = 0; i < SS; i++) {
            const k = srcBase + i;
            out[dstBase + 0 * SS + i] = clamp(hView[k], -10000, 14000) * inv6000;
            out[dstBase + 1 * SS + i] = binBuf[stOff + k] * inv127 - 1.0;
            out[dstBase + 2 * SS + i] = binBuf[drOff + k] * inv127 - 1.0;
            out[dstBase + 3 * SS + i] = binBuf[liOff + k] * inv127 - 1.0;
        }
    }
    return out;
}

// Load all corpus shards + real Earth/Mars/Moon into memory-efficient indexed dataset!
// For Stage 1 (6x32x32), precomputes all 1,600+ planets at 6x32x32 in RAM (~39 MB total — INSTANT training!).
// For Stage 2 (32->64->128), keeps compact raw shard buffers in RAM (~780 MB) and decodes on the fly (<0.5 ms)!
function loadPlanetCorpus({ includeReal = true, precompute32 = true } = {}) {
    const files = fs.readdirSync(CORPUS_DIR)
        .filter((f) => f.endsWith('.json') && f.startsWith('corpus_s128_shard'))
        .sort();
    if (files.length === 0) throw new Error('No GeoSim corpus shards found in ' + CORPUS_DIR);

    const shards = [];
    const items = []; // { shardIdx, localIdx, genome, kind, landFrac, c32? }
    const tmp128 = new Float32Array(6 * 4 * S_FULL * S_FULL);
    const t0 = Date.now();

    for (let si = 0; si < files.length; si++) {
        const metaPath = `${CORPUS_DIR}/${files[si]}`;
        const binPath = metaPath.replace('.json', '.bin');
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
        const raw = fs.readFileSync(binPath);
        const binBuf = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
        shards.push({ binBuf, meta });

        for (let k = 0; k < meta.count; k++) {
            const rec = meta.records[k];
            const item = {
                isReal: false,
                shardIdx: si,
                localIdx: k,
                kind: rec.kind,
                genome: rec.genome,
                landFrac: rec.landFrac,
                c32: null,
            };
            if (precompute32) {
                decodePlanet128(binBuf, k, tmp128);
                const c64 = downsample4Ch2x(tmp128, 128);
                item.c32 = downsample4Ch2x(c64, 64);
            }
            items.push(item);
        }
    }

    // Add real NASA/NOAA Earth, Mars, and Moon (each with multiple SO(3) rotations so the neural model
    // anchors directly onto true real-planet statistics alongside the 1,600 GeoSim worlds!)
    const realPlanets = [];
    if (includeReal) {
        const rng = data.makeRng(998877);
        const specs = [
            { grid: data.loadEarthGlobal(), kind: 'earth', genome: [1, 0, 0], landFrac: 0.291, reps: 20 },
            { grid: data.loadMarsGlobal(),  kind: 'mars',  genome: [0, 1, 0], landFrac: 0.500, reps: 14 },
            { grid: data.loadMoonGlobal(),  kind: 'moon',  genome: [0, 0, 1], landFrac: 0.500, reps: 14 },
        ];
        for (const sp of specs) {
            for (let r = 0; r < sp.reps; r++) {
                const R = r === 0 ? data.identitySO3() : data.randomSO3(rng);
                const h128 = data.sampleGlobalCubeMap(sp.grid, 128, R, r % 2 === 1);
                const c128 = buildRealPlanetCanvas4(h128, 128, sp.kind);
                const c64 = downsample4Ch2x(c128, 128);
                const c32 = downsample4Ch2x(c64, 64);
                const idx = realPlanets.length;
                realPlanets.push({ c128, c64, c32 });
                items.push({
                    isReal: true,
                    realIdx: idx,
                    kind: sp.kind,
                    genome: sp.genome,
                    landFrac: sp.landFrac,
                    c32,
                });
            }
        }
    }

    console.log(`[CorpusLoader] Loaded ${items.length} worlds (${items.length - realPlanets.length} GeoSim + ${realPlanets.length} real SO(3) anchors) in ${Date.now() - t0} ms`);

    // Helper to fetch a world's (c32, c64, c128) with an exact random lossless cube symmetry!
    function getWorldPyramid(item, symIdx = 0) {
        let c128;
        if (item.isReal) {
            c128 = realPlanets[item.realIdx].c128;
        } else {
            c128 = decodePlanet128(shards[item.shardIdx].binBuf, item.localIdx);
        }
        if (symIdx !== 0) c128 = applyCubeSymmetry(c128, 4, 128, symIdx);
        const c64 = downsample4Ch2x(c128, 128);
        const c32 = downsample4Ch2x(c64, 64);
        return { c32, c64, c128 };
    }

    function getWorld32(item, symIdx = 0) {
        return symIdx === 0 ? item.c32 : applyCubeSymmetry(item.c32, 4, 32, symIdx);
    }

    return { items, shards, realPlanets, getWorldPyramid, getWorld32 };
}

module.exports = {
    CORPUS_DIR,
    CUBE_SYMS,
    downsample4Ch2x,
    buildRealPlanetCanvas4,
    applyCubeSymmetry,
    decodePlanet128,
    loadPlanetCorpus,
};
