// The ground of a Metropolis, over its land (land.js). The same math as
// shaders/terrain_produce.bk, whose constants are the land's (landModule), so
// the streamed GPU tiles, roads and plinths agree to millimetres.
// useLand(land) before anything here is asked.

export const WORLD_HALF = 5632; // 11,264 m x 11,264 m = 126.9 km^2
export const ROOT_SIZE = 2816;  // 4 x 4 roots of 2816 m = 11,264 m
export const SECTOR_SIZE = 512;

let L = null;

/** The land the functions below read (land.js makeLand). */
export function useLand(land) { L = land; }

/** The land in use. */
export function currentLand() { return L; }

export function smoothstep(a, b, x) {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
}

function hash2i(ix, iz, seed) {
    let h = (Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iz | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x85ebca6b)) >>> 0;
    h = Math.imul((h ^ (h >>> 15)) >>> 0, 0x2c1b3c6d) >>> 0;
    h = Math.imul((h ^ (h >>> 12)) >>> 0, 0x297a2d39) >>> 0;
    h = (h ^ (h >>> 15)) >>> 0;
    return (h >>> 8) * (1.0 / 16777216.0);
}

function valueNoise(x, z, cellSize, seed) {
    const gx = x / cellSize, gz = z / cellSize;
    const flx = Math.floor(gx), flz = Math.floor(gz);
    const ix = flx | 0, iz = flz | 0;
    const fx = gx - flx, fz = gz - flz;
    const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
    const a = hash2i(ix, iz, seed);
    const b = hash2i(ix + 1, iz, seed);
    const c = hash2i(ix, iz + 1, seed);
    const d = hash2i(ix + 1, iz + 1, seed);
    return (a + (b - a) * ux) + ((c + (d - c) * ux) - (a + (b - a) * ux)) * uz;
}

/**
 * The ground's height in metres: the land's base, its swells, the rolling
 * hills on them, the downs' ridges, the massifs and the rim's foothills.
 */
export function terrainHeight(x, z) {
    const N = L.noise;
    const swell = L.swell * valueNoise(x, z, L.swellCell, N.swell);
    const hills = L.hill * valueNoise(x + 313, z - 171, L.hillCell, N.hill);
    // A ridge where the downs' noise crosses its middle, rounded over the top.
    const dn = 1 - Math.abs(2 * valueNoise(x + 600, z - 400, L.downsCell, N.downs) - 1);
    const downs = L.downs * dn * dn;
    const fine = 1.2 * valueNoise(x, z, 150, N.fine) + 0.35 * valueNoise(x, z, 52, N.micro);
    let massifs = 0;
    for (const m of L.massifs) massifs += (1 - smoothstep(0, m.reach, Math.hypot(x - m.x, z - m.z))) * m.h;
    const r = Math.hypot(x, z);
    const rim = smoothstep(L.rise0, L.rise0 + 2500, r) * L.foot * (30 + 45 * valueNoise(x, z, 1100, N.rim));
    return L.base + swell + hills + downs + fine + massifs + rim;
}

/**
 * The ground's slope (rise over run) at (x, z), from its heights `e` metres
 * either side.
 */
export function terrainSlope(x, z, e = 20) {
    const gx = (terrainHeight(x + e, z) - terrainHeight(x - e, z)) / (2 * e);
    const gz = (terrainHeight(x, z + e) - terrainHeight(x, z - e)) / (2 * e);
    return Math.hypot(gx, gz);
}
