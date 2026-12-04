// PlanetForge demo: a planet forged by lib/planetforge/generator.js (bro.tensor, once per forge,
// ~2 s) into a 6-face cube map + detail bank, then streamed every frame by bro.tiles tiles produced
// in bro.kernel (produce.bk, planet_fields.bk) and drawn by a bro.scene mesh hook (ground_mesh.bk).
// No inference runs per frame. Camera and controls follow smallworlds.

import { PlanetCamera } from './camera.js';
const fs = require('fs');
const APP_DIR = String(bro.appDir).replace(/\\/g, '/');
const { PlanetForgeGenerator } = require(`${APP_DIR}/../../lib/planetforge/generator.js`);
const { cubePoint } = require(`${APP_DIR}/../../lib/planetforge/data.js`);

const readBk = (f) => fs.readFileSync(`${APP_DIR}/${f}`, 'utf-8');

const RADIUS = 500000.0;
const MIN_H = -11000.0;
const MAX_H = 14000.0;
const TILE = 32;
const BORDER = 2;
const CELLS = TILE + 2 * BORDER; // 36
const DETAIL = 4;
const TEXELS = CELLS * DETAIL;   // 144
const HZ = CELLS / 2;            // 18
const HZ_GRID = 127;
const CAPACITY = 4096;
const MAX_LEVEL = 17;
const PRODUCE_PER_UPDATE = 24;

// 4 Real-World Planetary Archetypes (neural genome [earth, mars, moon] + smallworlds physical atmosphere)
const ARCHETYPES = {
    earth: {
        name: 'Earthlike',
        mode: 0,
        seed: 4096,
        genome: [1.0, 0.0, 0.0],
        hasSea: true,
        targetLandFrac: 0.32,
        seaLevel: 0.0,
        reliefScale: 1.05,
        atmo: {
            thickness: 48000,
            rayleigh: [9.0e-6, 21.0e-6, 51.0e-6],
            rayleighScaleHeight: 6200,
            mie: 1.8e-5,
            mieAbsorption: 2.0e-6,
            mieG: 0.80,
            mieScaleHeight: 1200,
            ozone: [0.65e-6, 1.88e-6, 0.085e-6],
            ozoneCenter: 22000,
            ozoneWidth: 12000,
            groundAlbedo: [0.06, 0.11, 0.15],
        },
    },
    mars: {
        name: 'Mars Canyon',
        mode: 1,
        seed: 8888,
        genome: [0.0, 1.0, 0.0],
        hasSea: false,
        targetLandFrac: 0.5,
        seaLevel: -1e8,
        reliefScale: 1.15,
        atmo: {
            thickness: 52000,
            rayleigh: [0.24e-6, 0.48e-6, 1.15e-6],
            rayleighScaleHeight: 8200,
            mie: 1.05e-5,
            mieAbsorption: 2.2e-6,
            mieG: 0.72,
            mieScaleHeight: 4600,
            ozone: [0, 0, 0],
            ozoneCenter: 22000,
            ozoneWidth: 12000,
            groundAlbedo: [0.24, 0.13, 0.08],
        },
    },
    hybrid: {
        name: 'Impacted Earth',
        mode: 2,
        seed: 3030,
        genome: [0.55, 0.25, 0.20],
        hasSea: true,
        targetLandFrac: 0.35,
        seaLevel: 0.0,
        reliefScale: 1.08,
        atmo: {
            thickness: 46000,
            rayleigh: [8.2e-6, 18.5e-6, 44.0e-6],
            rayleighScaleHeight: 6400,
            mie: 2.0e-5,
            mieAbsorption: 2.5e-6,
            mieG: 0.78,
            mieScaleHeight: 1600,
            ozone: [0.55e-6, 1.55e-6, 0.07e-6],
            ozoneCenter: 22000,
            ozoneWidth: 12000,
            groundAlbedo: [0.12, 0.12, 0.10],
        },
    },
    lunar: {
        name: 'Lunar Cratered',
        mode: 3,
        seed: 4444,
        genome: [0.0, 0.0, 1.0],
        hasSea: false,
        targetLandFrac: 0.5,
        seaLevel: -1e8,
        reliefScale: 1.25,
        atmo: null, // Airless world -> crisp black space + stark lunar shadows!
    },
};

function makePatchMesh() {
    const N = TILE + 1;
    const pos = [], idx = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) pos.push(i, 0, j);
    for (let j = 0; j < TILE; j++) {
        for (let i = 0; i < TILE; i++) {
            const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
            idx.push(a, b, d, a, d, c);
        }
    }
    const edges = [[], [], [], []];
    for (let k = 0; k < N; k++) {
        edges[0].push([k, 0]);
        edges[1].push([TILE, k]);
        edges[2].push([TILE - k, TILE]);
        edges[3].push([0, TILE - k]);
    }
    for (const e of edges) {
        const base = pos.length / 3;
        for (const [i, j] of e) pos.push(i, 1, j);
        for (let k = 0; k + 1 < e.length; k++) {
            const t0 = e[k][1] * N + e[k][0], t1 = e[k + 1][1] * N + e[k + 1][0];
            idx.push(t0, base + k, t1, t1, base + k, base + k + 1);
        }
    }
    const normals = new Float32Array(pos.length);
    for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
    return new Mesh({ positions: new Float32Array(pos), normals, indices: new Uint32Array(idx) });
}

// Convert exact smallworlds sphere dir -> (lat, lon) where up = [cos(lat)*sin(lon), sin(lat), cos(lat)*cos(lon)]
function dirToLatLon(dx, dy, dz) {
    return {
        lat: Math.asin(Math.max(-1, Math.min(1, dy))),
        lon: Math.atan2(dx, dz),
    };
}

function findLandmarks(hFinal, cubeGeo4, S, hasSea) {
    const dir = new Float32Array(3);
    const fDir = (f, u, v) => {
        let x, y, z;
        if (f === 0)      { x =  1; y =  v; z = -u; }
        else if (f === 1) { x = -1; y =  v; z =  u; }
        else if (f === 2) { x =  u; y =  1; z = -v; }
        else if (f === 3) { x =  u; y = -1; z =  v; }
        else if (f === 4) { x =  u; y =  v; z =  1; }
        else              { x = -u; y =  v; z = -1; }
        const inv = 1 / Math.hypot(x, y, z);
        dir[0] = x * inv; dir[1] = y * inv; dir[2] = z * inv;
    };
    let peakH = -1e9, peak = { lat: 0.2, lon: 0.4, h: 0 };
    let coastScore = -1e9, coast = { lat: 0.1, lon: 0.5 };
    let canyonScore = -1e9, canyon = { lat: -0.1, lon: 0.8 };
    let valleyScore = -1e9, valley = { lat: 0.1, lon: 0.5 };
    // Score 14 spherical hemispheres (6 face axes + 8 octants) so Orbit ALWAYS frames the richest continental hemisphere!
    const hemiDirs = [
        [1,0,0], [-1,0,0], [0,1,0], [0,-1,0], [0,0,1], [0,0,-1],
        [0.577,0.577,0.577], [-0.577,0.577,0.577], [0.577,-0.577,0.577], [-0.577,-0.577,0.577],
        [0.577,0.577,-0.577], [-0.577,0.577,-0.577], [0.577,-0.577,-0.577], [-0.577,-0.577,-0.577],
    ];
    const hemiScore = new Float64Array(hemiDirs.length);
    const hemiCx = new Float64Array(hemiDirs.length);
    const hemiCy = new Float64Array(hemiDirs.length);
    const hemiCz = new Float64Array(hemiDirs.length);
    const SS = S * S;
    for (let f = 0; f < 6; f++) {
        for (let y = 6; y < S - 6; y += 2) {
            for (let x = 6; x < S - 6; x += 2) {
                const idx = y * S + x;
                const h = hFinal[f * SS + idx];
                const stress = cubeGeo4[(f * SS + idx) * 4 + 1];
                const drain = cubeGeo4[(f * SS + idx) * 4 + 2];
                const u = ((x + 0.5) / S) * 2 - 1;
                const v = ((y + 0.5) / S) * 2 - 1;
                fDir(f, u, v);
                const ll = dirToLatLon(dir[0], dir[1], dir[2]);

                const w = hasSea
                    ? (h > 50 ? 1.0 + Math.min(2.5, h / 1200.0) : 0)
                    : (stress > 0.18 ? stress : 0);
                if (w > 0) {
                    for (let k = 0; k < hemiDirs.length; k++) {
                        const hd = hemiDirs[k];
                        const dp = dir[0] * hd[0] + dir[1] * hd[1] + dir[2] * hd[2];
                        if (dp > 0.35) {
                            const ww = w * dp;
                            hemiScore[k] += ww;
                            hemiCx[k] += dir[0] * ww;
                            hemiCy[k] += dir[1] * ww;
                            hemiCz[k] += dir[2] * ww;
                        }
                    }
                }

                if (Math.abs(ll.lat) > 0.78) continue;

                if (h > peakH) { peakH = h; peak = { lat: ll.lat, lon: ll.lon, h }; }
                // Dramatic fjord / mountainous coastline with scenic foothills
                if (hasSea && h > 60 && h < 1200 && stress > coastScore) {
                    coastScore = stress; coast = { lat: ll.lat, lon: ll.lon };
                }
                // Scenic walkable highland valley / foothill overlook for 15m Ground view!
                if ((!hasSea || (h > 320 && h < 1600)) && stress > 0.12 && stress < 0.34) {
                    const vSc = stress * 2.0 + drain - Math.abs(ll.lat) * 0.5;
                    if (vSc > valleyScore) { valleyScore = vSc; valley = { lat: ll.lat, lon: ll.lon }; }
                }
                // Deep canyon / terraced crater bowl (strong concave drainage + wall stress)
                const canSc = drain * 1.4 + stress * 0.9;
                if ((!hasSea || h > 250) && canSc > canyonScore) {
                    canyonScore = canSc; canyon = { lat: ll.lat, lon: ll.lon };
                }
            }
        }
    }
    let bestK = 0;
    for (let k = 1; k < hemiDirs.length; k++) if (hemiScore[k] > hemiScore[bestK]) bestK = k;
    const cmL = Math.hypot(hemiCx[bestK], hemiCy[bestK], hemiCz[bestK]);
    const cont = cmL > 1e-3 ? dirToLatLon(hemiCx[bestK] / cmL, hemiCy[bestK] / cmL, hemiCz[bestK] / cmL) : { lat: peak.lat, lon: peak.lon };
    return { peak, coast, canyon, cont, valley };
}

async function boot() {
    const canvas = document.querySelector('#stage');
    const scene = canvas.getContext('scene');

    // UI elements
    const panelEl = document.querySelector('#panel');
    const statusEl = document.querySelector('#forge-status');
    const hudFps = document.querySelector('#hud-fps');
    const hudPos = document.querySelector('#hud-pos');
    const hudTiles = document.querySelector('#hud-tiles');
    const seedInput = document.querySelector('#seed-input');
    const btnForge = document.querySelector('#btn-forge');
    const btnRand = document.querySelector('#btn-rand');
    const slSea = document.querySelector('#sl-sea');
    const slHour = document.querySelector('#sl-hour');
    const slRelief = document.querySelector('#sl-relief');
    const slMars = document.querySelector('#sl-mars');
    const slMoon = document.querySelector('#sl-moon');

    // 1. Compile pure Vulkan production kernels
    const modules = { tiles: bro.tiles.module, 'pf::fields': readBk('planet_fields.bk') };
    const prodMod = await bro.kernel.compileAsync(readBk('produce.bk'), { file: 'produce.bk', modules });
    const kTile = prodMod.kernel('k_tile');
    const kHzH  = prodMod.kernel('k_horizon_heights');
    const kHz   = prodMod.kernel('k_horizon');
    const kDet  = prodMod.kernel('k_detail');
    const kRng  = prodMod.kernel('k_range');

    const generator = new PlanetForgeGenerator();
    let activeArchKey = 'earth';
    let activeArch = ARCHETYPES.earth;
    let world = null;
    let landmarks = null;
    let cubeBuf = null;
    let bankBuf = null;

    // Live adjustable parameters
    let seaLevel = 0.0;
    let sunHour = 9.2;
    let reliefScale = 1.05;
    let needsTileRefresh = false;

    // Ground height lookup on CPU including local 3x3 max + NaturalDetailBank relief bound
    // so low-altitude flight & 15m Ground view NEVER clip underground!
    const groundHeightAtDir = (up) => {
        if (!world) return 0;
        const pt = cubePoint(up[0], up[1], up[2]);
        const S = world.faceRes;
        const ix = Math.max(1, Math.min(S - 2, Math.floor(pt.u * S)));
        const iy = Math.max(1, Math.min(S - 2, Math.floor(pt.v * S)));
        let maxH = -1e9, maxStress = 0, maxLitho = 0;
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                const k = ((pt.face * S + iy + dy) * S + ix + dx) * 4;
                const h = world.cubeGeo4[k];
                if (h > maxH) maxH = h;
                if (world.cubeGeo4[k + 1] > maxStress) maxStress = world.cubeGeo4[k + 1];
                if (world.cubeGeo4[k + 3] > maxLitho) maxLitho = world.cubeGeo4[k + 3];
            }
        }
        // Conservative upper envelope for NaturalDetailBank displacement on rugged cliffs
        const detEnv = (0.04 + Math.pow(maxStress, 1.25) * 1.55 + Math.pow(maxLitho, 1.35) * 0.9) * 320.0;
        const h = (maxH + detEnv) * reliefScale;
        return activeArch.hasSea ? Math.max(h, seaLevel) : h;
    };

    const cam = new PlanetCamera(canvas, RADIUS, { groundHeight: groundHeightAtDir });

    // Scene lighting, starfield, ACES tonemap
    scene.setToneMap({ mode: 'aces' });
    scene.setStarfield?.({ starCount: 2400, starSize: 1.65, twinkleSpeed: 0.7 });
    scene.setExposure({ mode: 'auto', meter: 'incident', compensation: -0.65 });

    // Compute realistic sun direction from solar hour relative to the viewed continent/region
    const computeSunDir = (hour, latRef, lonRef) => {
        const lat = latRef ?? (landmarks ? landmarks.cont.lat : 0.2);
        const lon = lonRef ?? (landmarks ? landmarks.cont.lon : 0.4);
        // local up/east/north (smallworlds convention: up = [cos(lat)*sin(lon), sin(lat), cos(lat)*cos(lon)])
        const cl = Math.cos(lat), sl = Math.sin(lat);
        const ux = cl * Math.sin(lon), uy = sl, uz = cl * Math.cos(lon);
        let ex = Math.cos(lon), ey = 0, ez = -Math.sin(lon);
        const nx = uy * ez - uz * ey, ny = uz * ex - ux * ez, nz = ux * ey - uy * ex;
        // Map solar hour (6=dawn, 12=noon, 18=dusk) to clean sunlit arc over the active region
        const phi = ((hour - 6.0) / 12.0) * Math.PI;
        const se = Math.sin(phi) * 0.84 + 0.08;
        const ce = Math.cos(phi);
        const dx = ux * se + ex * ce * 0.88 + nx * 0.36;
        const dy = uy * se + ey * ce * 0.88 + ny * 0.36;
        const dz = uz * se + ez * ce * 0.88 + nz * 0.36;
        const inv = 1 / Math.hypot(dx, dy, dz);
        return [dx * inv, dy * inv, dz * inv];
    };

    const s0 = computeSunDir(sunHour, 0.2, 0.4);
    const sun = scene.createLight({ type: 'directional', direction: [-s0[0], -s0[1], -s0[2]], color: [1.0, 0.99, 0.97], intensity: 112000 });

    let activeAtmo = null;
    const applyAtmosphere = (arch) => {
        if (!arch.atmo) {
            activeAtmo = null;
            scene.setAtmosphere(null);
            return;
        }
        activeAtmo = {
            planetRadius: RADIUS,
            planetCenter: [0, -RADIUS, 0],
            ...arch.atmo,
        };
        scene.setAtmosphere(activeAtmo);
    };

    // 2. Vulkan GPU tile cache (exact smallworlds layers & batching!)
    let cache = null;
    let ground = null;
    const spanBuf = bro.kernel.createBuffer(PRODUCE_PER_UPDATE * 8);
    spanBuf.write(new Int32Array(PRODUCE_PER_UPDATE * 2));
    const hzHBuf = bro.kernel.createBuffer(PRODUCE_PER_UPDATE * HZ_GRID * HZ_GRID * 4);

    function syncUIValues() {
        document.querySelector('#val-sea').textContent = activeArch.hasSea ? `${seaLevel.toFixed(0)} m` : 'None';
        const hh = Math.floor(sunHour);
        const mm = Math.floor((sunHour - hh) * 60);
        document.querySelector('#val-hour').textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
        document.querySelector('#val-relief').textContent = `${reliefScale.toFixed(2)}×`;
        document.querySelector('#val-mars').textContent = `${Math.round(parseFloat(slMars.value) * 100)}%`;
        document.querySelector('#val-moon').textContent = `${Math.round(parseFloat(slMoon.value) * 100)}%`;
        slSea.disabled = !activeArch.hasSea;
    }

    function forgeWorld(archKey, customSeed = null, customGenome = null) {
        activeArchKey = archKey;
        activeArch = ARCHETYPES[archKey] || ARCHETYPES.earth;
        const seed = customSeed != null ? customSeed : activeArch.seed;
        const genome = customGenome || activeArch.genome;

        statusEl.textContent = `Forging ${activeArch.name} on GPU0...`;
        btnForge.disabled = true;

        world = generator.generate({
            seed,
            genome,
            hasSea: activeArch.hasSea,
            targetLandFrac: activeArch.targetLandFrac,
            targetRes: 512,
            detailRes: 256,
        });
        landmarks = findLandmarks(world.hFinal, world.cubeGeo4, world.faceRes, activeArch.hasSea);

        if (!cubeBuf) cubeBuf = bro.kernel.createBuffer(world.cubeGeo4.byteLength);
        if (!bankBuf) bankBuf = bro.kernel.createBuffer(world.detailBank4.byteLength);
        cubeBuf.write(world.cubeGeo4);
        bankBuf.write(world.detailBank4);

        seaLevel = activeArch.seaLevel;
        reliefScale = activeArch.reliefScale;
        slSea.value = activeArch.hasSea ? String(seaLevel) : '0';
        slRelief.value = String(reliefScale);
        slMars.value = String(genome[1]);
        slMoon.value = String(genome[2]);
        seedInput.value = String(seed);
        syncUIValues();

        applyAtmosphere(activeArch);

        // Update active archetype button highlight
        document.querySelectorAll('#archetype-grid .chip').forEach((el) => {
            el.classList.toggle('active', el.dataset.arch === archKey);
        });

        statusEl.textContent = `Forged in ${(world.timings.totalMs / 1000).toFixed(2)}s · ${world.faceRes}²×6` +
            (activeArch.hasSea ? ` · Land ${world.landPct.toFixed(0)}%` : ` · Peak ${landmarks.peak.h.toFixed(0)}m`);
        btnForge.disabled = false;

        console.log(`[PlanetForge v4] Forged "${activeArch.name}" (seed=${seed}) in ${world.timings.totalMs}ms (seed=${world.timings.seedMs}ms macro=${world.timings.macroMs}ms eros=${world.timings.erosionMs}ms det=${world.timings.detailMs}ms) | land=${world.landPct.toFixed(1)}% | peak=${landmarks.peak.h.toFixed(0)}m`);
        if (cache) cache.refresh();
    }

    // Initial Earthlike planet forge on startup
    forgeWorld('earth');

    cache = bro.tiles.createCache({
        domain: { type: 'cubeSphere', radius: RADIUS, center: [0, 0, 0] },
        tileSize: TILE,
        border: BORDER,
        capacity: CAPACITY,
        maxLevel: MAX_LEVEL,
        minHeight: MIN_H,
        maxHeight: MAX_H,
        pixelsPerCell: 6.0,
        producePerUpdate: PRODUCE_PER_UPDATE,
        layers: {
            position: 16,
            detail: DETAIL * DETAIL * 8,
            horizon: 16,
        },
        ranges: true,
        produce(batch) {
            const c = batch.count;
            const inv = 1.0 / TILE;
            bro.kernel.batch(() => {
                kTile.dispatch([CELLS, CELLS, c], batch.table, this.layer('position'), spanBuf, cubeBuf, bankBuf,
                    world.faceRes, world.detailRes, RADIUS, BORDER, inv, MIN_H, seaLevel, reliefScale);
                kHzH.dispatch([HZ_GRID, HZ_GRID, c], batch.table, hzHBuf, cubeBuf, bankBuf,
                    world.faceRes, world.detailRes, RADIUS, inv, seaLevel, reliefScale);
                kHz.dispatch([HZ, HZ, c], batch.table, hzHBuf, this.layer('horizon'), HZ_GRID, RADIUS, BORDER, inv);
                kDet.dispatch([TEXELS, TEXELS, c], batch.table, this.layer('detail'), cubeBuf, bankBuf,
                    world.faceRes, world.detailRes, RADIUS, BORDER, inv, seaLevel, reliefScale, activeArch.mode);
                kRng.dispatch([c], batch.table, spanBuf, this.ranges, MAX_H, MIN_H);
            });
        },
    });

    ground = scene.createInstancedMesh({
        mesh: makePatchMesh(),
        color: [1, 1, 1],
        castsShadow: false,
        receivesShadow: false,
        doubleSided: true,
        module: readBk('ground_mesh.bk'),
        file: 'ground_mesh.bk',
    });
    ground.cullMargin = 4 * RADIUS;
    ground.setShaderTexture('pos_tex', {
        buffer: cache.layer('position'),
        width: CELLS,
        height: CELLS,
        layers: CAPACITY,
        atlas: 2,
        channels: 4,
        format: 'float32',
    });
    ground.setShaderBuffer('tiles', cache.drawList);
    ground.setShaderBuffer('det', cache.layer('detail'));
    ground.setShaderBuffer('hz', cache.layer('horizon'));
    ground.setShaderBuffer('bank', bankBuf);

    // Camera landmark jumps (exact smallworlds lat/lon/alt/heading/pitch!)
    const jumpToLandmark = (key) => {
        if (!landmarks) return;
        if (key === 'orbit')     cam.jumpTo(landmarks.cont.lat, landmarks.cont.lon, RADIUS * 1.95, 0, -90);
        if (key === 'continent') cam.jumpTo(landmarks.cont.lat, landmarks.cont.lon, 220000, 18, -56);
        if (key === 'mountains') cam.jumpTo(landmarks.peak.lat - 0.032, landmarks.peak.lon - 0.026, 22000, 38, -26);
        if (key === 'coast')     cam.jumpTo(landmarks.coast.lat - 0.018, landmarks.coast.lon - 0.018, 12000, 42, -22);
        if (key === 'canyon')    cam.jumpTo(landmarks.canyon.lat - 0.018, landmarks.canyon.lon - 0.012, 14000, 28, -24);
        if (key === 'flight')    cam.jumpTo(landmarks.valley.lat - 0.004, landmarks.valley.lon - 0.003, 550, 42, -16);
        if (key === 'ground')    cam.jumpTo(landmarks.valley.lat, landmarks.valley.lon, 35, 38, -14);
    };
    jumpToLandmark('orbit');

    // Wire UI events
    document.querySelector('#btn-collapse').addEventListener('click', (e) => {
        panelEl.classList.toggle('collapsed');
        e.target.textContent = panelEl.classList.contains('collapsed') ? '+' : '–';
    });
    document.querySelector('#archetype-grid').addEventListener('click', (e) => {
        const btn = e.target.closest('.chip');
        if (!btn) return;
        forgeWorld(btn.dataset.arch);
        jumpToLandmark('orbit');
    });
    btnRand.addEventListener('click', () => {
        seedInput.value = String((Math.random() * 99999 | 0) + 1);
    });
    btnForge.addEventListener('click', () => {
        const s = parseInt(seedInput.value, 10) || 4096;
        const mW = parseFloat(slMars.value) || 0;
        const lW = parseFloat(slMoon.value) || 0;
        const eW = Math.max(0, 1.0 - mW - lW);
        const g = (eW + mW + lW) > 0.01 ? [eW, mW, lW] : activeArch.genome;
        forgeWorld(activeArchKey, s, g);
        jumpToLandmark('orbit');
    });
    slSea.addEventListener('input', () => {
        seaLevel = parseFloat(slSea.value);
        syncUIValues();
        needsTileRefresh = true;
    });
    slHour.addEventListener('input', () => {
        sunHour = parseFloat(slHour.value);
        syncUIValues();
    });
    slRelief.addEventListener('input', () => {
        reliefScale = parseFloat(slRelief.value);
        syncUIValues();
        needsTileRefresh = true;
    });
    slMars.addEventListener('input', syncUIValues);
    slMoon.addEventListener('input', syncUIValues);
    document.querySelector('#jump-grid').addEventListener('click', (e) => {
        const btn = e.target.closest('.chip');
        if (btn) jumpToLandmark(btn.dataset.jump);
    });
    window.addEventListener('keydown', (e) => {
        if (e.target && e.target.tagName === 'INPUT') return;
        if (e.code === 'KeyH') panelEl.style.display = panelEl.style.display === 'none' ? '' : 'none';
    });

    // Expose automated test API for headless multi-altitude audit & 360 FPS verification
    let lastFrameMs = 0, emaMs = 2.0, frameCount = 0;
    window.__planetForge = {
        get world() { return world; },
        get landmarks() { return landmarks; },
        get cache() { return cache; },
        get cam() { return cam; },
        get emaMs() { return emaMs; },
        get lastFrameMs() { return lastFrameMs; },
        setUiVisible(vis) {
            panelEl.style.display = vis ? '' : 'none';
            document.querySelector('#hud-right').style.display = vis ? '' : 'none';
            document.querySelector('#controls-hint').style.display = vis ? '' : 'none';
        },
        jumpToLandmark,
        setView(lat, lon, alt, heading = 0, pitch = -90) { cam.jumpTo(lat, lon, alt, heading, pitch); },
        setSunHour(h) { sunHour = h; slHour.value = String(h); syncUIValues(); },
        forgeArch(key, seed) { forgeWorld(key, seed); },
    };

    // 3. Render loop: tile cache update + draw (no inference)
    let prevTime = performance.now();
    const startTime = prevTime;

    function tick(now) {
        const dt = Math.min(0.05, (now - prevTime) * 0.001);
        prevTime = now;
        const t0 = performance.now();

        if (needsTileRefresh) {
            cache.refresh();
            needsTileRefresh = false;
        }

        cam.update(dt);
        const f = cam.frame();
        const vpW = canvas.clientWidth || 1280;
        const vpH = canvas.clientHeight || 720;

        const sd = computeSunDir(sunHour, cam.lat, cam.lon);
        sun.direction = [-sd[0], -sd[1], -sd[2]];

        // Dynamic exposure matched to smallworlds (slightly darker from orbit so continents & clouds pop!)
        const orbitFrac = Math.min(1, Math.max(0, (Math.log10(Math.max(f.alt, 10)) - 3.5) / 2.5));
        scene.setExposure({
            mode: 'auto',
            meter: 'incident',
            compensation: activeArch.mode === 3 ? -0.35 : (-0.55 - 0.30 * orbitFrac),
        });

        scene.setCamera({
            eye: [0, 0, 0],
            target: [f.fwd[0] * 1000, f.fwd[1] * 1000, f.fwd[2] * 1000],
            up: f.camUp,
            fov: f.fov,
            near: f.near,
            far: f.far,
            origin: f.pos,
        });

        // Move atmosphere planetCenter relative to camera every frame (exact smallworlds!)
        if (activeAtmo) {
            activeAtmo.planetCenter = [-f.pos[0], -f.pos[1], -f.pos[2]];
            scene.setAtmosphere(activeAtmo);
        }

        // Split camera world position into hi + lo for sub-millimeter precision at planetary scale!
        const cxHi = Math.fround(f.pos[0]), cyHi = Math.fround(f.pos[1]), czHi = Math.fround(f.pos[2]);
        const cxLo = f.pos[0] - cxHi, cyLo = f.pos[1] - cyHi, czLo = f.pos[2] - czHi;

        ground.setShaderUniform('cam_hi', [cxHi, cyHi, czHi]);
        ground.setShaderUniform('time', (now - startTime) * 0.001);
        ground.setShaderUniform('cam_lo', [cxLo, cyLo, czLo]);
        ground.setShaderUniform('face_extent', RADIUS * Math.PI * 0.5);
        ground.setShaderUniform('to_sun', sd);
        ground.setShaderUniform('sea_level', seaLevel);
        ground.setShaderUniform('bank_size', world.detailRes);
        ground.setShaderUniform('world_mode', activeArch.mode);
        ground.setShaderUniform('cam_alt', f.alt);

        cache.update({
            position: f.pos,
            forward: f.fwd,
            up: f.camUp,
            fov: f.fov,
            viewportWidth: vpW,
            viewportHeight: vpH,
        });
        ground.setInstanceCount(cache.drawCount);

        lastFrameMs = performance.now() - t0;
        emaMs = frameCount < 10 ? lastFrameMs : emaMs * 0.92 + lastFrameMs * 0.08;
        frameCount++;

        if ((frameCount & 7) === 0) {
            const fps = Math.min(999, Math.round(1000 / Math.max(0.1, emaMs)));
            const altStr = f.alt >= 10000 ? `${(f.alt / 1000).toFixed(1)} km` : `${f.alt.toFixed(0)} m`;
            hudFps.textContent = `${fps} FPS (${emaMs.toFixed(2)} ms)`;
            hudPos.textContent = `Alt ${altStr} · ${(cam.lat * 180 / Math.PI).toFixed(1)}°, ${(cam.lon * 180 / Math.PI).toFixed(1)}° · Hdg ${cam.heading.toFixed(0)}°`;
            hudTiles.textContent = `Draw ${cache.drawCount} tiles · Pending ${cache.pending} · ${activeArch.name}`;
        }

        requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
}

boot();
