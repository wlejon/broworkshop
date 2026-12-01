// The ground and the river of a Metropolis, over its land (land.js). The
// same math as shaders/terrain_produce.bk, whose constants are the land's
// (landModule), so the streamed GPU tiles, roads, bridges and plinths agree
// to millimetres. useLand(land) before anything here is asked.

export const WORLD_HALF = 5632; // 11,264 m x 11,264 m = 126.9 km^2
export const ROOT_SIZE = 2816;  // 4 x 4 roots of 2816 m = 11,264 m
export const SECTOR_SIZE = 512;
export const WATER_Y = 0.0;
export const RIVER_BED_Y = -6.5;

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

/** The river's centreline x at z: three meanders summed. */
export function riverCenterX(z) {
    const R = L.river;
    return R.off + R.a[0] * Math.sin(z / R.l[0] + R.p[0]) + R.a[1] * Math.sin(z / R.l[1] + R.p[1]) + R.a[2] * Math.sin(z / R.l[2] + R.p[2]);
}

/** The river's half width at z, widening downstream. */
export function riverHalfWidth(z) {
    const R = L.river;
    return R.w0 + R.wGrow * smoothstep(200, 3200, R.flow * z) + R.wWave * Math.sin(z / R.wWaveL);
}

/** Signed horizontal distance from the water's edge (< 0 in the channel). */
export function riverSignedDist(x, z) {
    return Math.abs(x - riverCenterX(z)) - riverHalfWidth(z);
}

/** The ground's height in metres: a valley floor about the river, foothills and massifs at the edges. */
export function terrainHeight(x, z) {
    const N = L.noise;
    const nBig = valueNoise(x, z, 1100, N.big);
    const nMed = valueNoise(x, z, 420, N.med);
    const nFine = valueNoise(x, z, 150, N.fine);
    const nMicro = valueNoise(x, z, 52, N.micro);

    const r = Math.hypot(x, z);
    const rd = riverSignedDist(x, z);

    // A gentle valley floor (+5.5..+14 m) about the cores, rising into foothills and ridges at the edges.
    const valleyFloor = 5.5 + 5.0 * nBig + 2.4 * nMed + 1.0 * nFine + 0.3 * nMicro;
    const outerRise = smoothstep(3300, 5800, r);
    const ridgeNoise = Math.abs(valueNoise(x + 600, z - 400, 1400, N.ridge) - 0.48) * 2.0;
    const foothills = outerRise * (28.0 + 52.0 * nBig + L.ridge * ridgeNoise + 12.0 * nMed + 3.5 * nFine);
    const m0 = L.massifs[0], m1 = L.massifs[1];
    const massifs = (1.0 - smoothstep(450, m0.reach, Math.hypot(x - m0.x, z - m0.z))) * m0.h
                  + (1.0 - smoothstep(450, m1.reach, Math.hypot(x - m1.x, z - m1.z))) * m1.h;
    const innerHills = L.hills * smoothstep(0.5, 0.9, valueNoise(x + 211, z - 97, 1700, N.hills));
    const upland = valleyFloor + foothills + massifs + innerHills;

    // Flattened to a terrace by the banks, so piers and embankments seat.
    const riverValley = 4.6 + 1.8 * nMed + 0.6 * nFine;
    const terraceBlend = smoothstep(-5, 240, rd);
    const dryElev = riverValley + (upland - riverValley) * terraceBlend;

    // The channel carved from the bank (+4 m) down to RIVER_BED_Y.
    const bankSlope = smoothstep(-10, 42, rd);
    return RIVER_BED_Y + (dryElev - RIVER_BED_Y) * bankSlope;
}

