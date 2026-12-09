// The ground of a Metropolis, over its land (land.js), evaluated directly from
// shaders/terrain_relief.bk (@cpu) so CPU queries, bro.dynamics, and GPU tiles
// are one source (the GPU's f32 math may differ from the CPU's in the last bits).
// useLand(land) before anything here is asked.

const fs = require('fs');

export const WORLD_HALF = 5632; // 11,264 m x 11,264 m = 126.9 km^2
export const ROOT_SIZE = 2816;  // 4 x 4 roots of 2816 m = 11,264 m
export const SECTOR_SIZE = 512;

let L = null;
const landParams = new Float32Array(21);
const landSeeds = new Int32Array(6);
let evalTerrain = null;

function resolveReliefPath() {
    if (typeof bro.resolvePath === 'function') return bro.resolvePath('/app/shaders/terrain_relief.bk');
    const url = new URL('../shaders/terrain_relief.bk', import.meta.url);
    return decodeURIComponent(url.pathname);
}

function ensureReliefKernel() {
    if (evalTerrain) return evalTerrain;
    const src = fs.readFileSync(resolveReliefPath(), 'utf-8');
    const mod = bro.kernel.compile(src, { file: 'shaders/terrain_relief.bk' });
    evalTerrain = mod.kernel('k_terrain_pt').bind(undefined, undefined, landParams, landSeeds);
    return evalTerrain;
}

/** The land the functions below read (land.js makeLand). */
export function useLand(land) {
    L = land;
    if (!L) return;
    landParams[0] = L.base;
    landParams[1] = L.swell;
    landParams[2] = L.swellCell;
    landParams[3] = L.hill;
    landParams[4] = L.hillCell;
    landParams[5] = L.downs;
    landParams[6] = L.downsCell;
    landParams[7] = L.rise0;
    landParams[8] = L.foot;
    for (let i = 0; i < 3; i++) {
        const m = L.massifs[i] ?? { x: 0, z: 0, h: 0, reach: 1000 };
        const o = 9 + i * 4;
        landParams[o] = m.x;
        landParams[o + 1] = m.z;
        landParams[o + 2] = m.h;
        landParams[o + 3] = m.reach;
    }
    const N = L.noise;
    landSeeds[0] = N.swell;
    landSeeds[1] = N.hill;
    landSeeds[2] = N.downs;
    landSeeds[3] = N.fine;
    landSeeds[4] = N.micro;
    landSeeds[5] = N.rim;
}

/** The land in use. */
export function currentLand() { return L; }

export function smoothstep(a, b, x) {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
}

/**
 * The ground's height in metres: the land's base, its swells, the rolling
 * hills on them, the downs' ridges, the massifs and the rim's foothills.
 */
export function terrainHeight(x, z) {
    return ensureReliefKernel()(x, z);
}

/**
 * The ground's slope (rise over run) at (x, z), from its heights `e` metres
 * either side.
 */
export function terrainSlope(x, z, e = 20) {
    const fn = ensureReliefKernel();
    const gx = (fn(x + e, z) - fn(x - e, z)) / (2 * e);
    const gz = (fn(x, z + e) - fn(x, z - e)) / (2 * e);
    return Math.hypot(gx, gz);
}
