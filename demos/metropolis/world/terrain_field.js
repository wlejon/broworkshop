// The ground and the river of a Metropolis, over its land (land.js). The
// same math as shaders/terrain_produce.bk, whose constants are the land's
// (landModule), so the streamed GPU tiles, roads, bridges and plinths agree
// to millimetres. useLand(land) before anything here is asked.
//
// The river is laid in its own frame (land.js): u along its heading, v
// across it, its centreline v = riverCenterV(u).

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

/** [u, v]: (x, z) in the river's frame, u along its heading, v across. */
export function toRiver(x, z) {
    const R = L.river;
    return [x * R.cu + z * R.su, x * R.su - z * R.cu];
}

/** [x, z]: the point u along the river's heading, v across it. */
export function fromRiver(u, v) {
    const R = L.river;
    return [u * R.cu + v * R.su, u * R.su - v * R.cu];
}

/** The river's centreline v at u: three meanders summed. */
export function riverCenterV(u) {
    const R = L.river;
    return R.off + R.a[0] * Math.sin(u / R.l[0] + R.p[0]) + R.a[1] * Math.sin(u / R.l[1] + R.p[1]) + R.a[2] * Math.sin(u / R.l[2] + R.p[2]);
}

/** [x, z] on the river's centreline at u. */
export function riverPoint(u) { return fromRiver(u, riverCenterV(u)); }

/** The unit [x, z] along the river (toward +u) at u. */
export function riverTangent(u) {
    const e = 2, dv = (riverCenterV(u + e) - riverCenterV(u - e)) / (2 * e);
    const [x, z] = fromRiver(1, dv), [ox, oz] = fromRiver(0, 0);
    const l = Math.hypot(x - ox, z - oz);
    return [(x - ox) / l, (z - oz) / l];
}

/** The river's half width at u, widening downstream. */
export function riverHalfWidth(u) {
    const R = L.river;
    return R.w0 + R.wGrow * smoothstep(200, 3200, R.flow * u) + R.wWave * Math.sin(u / R.wWaveL);
}

/** Signed horizontal distance from the water's edge (< 0 in the channel). */
export function riverSignedDist(x, z) {
    const [u, v] = toRiver(x, z);
    return Math.abs(v - riverCenterV(u)) - riverHalfWidth(u);
}

/** The ground's height in metres: a valley floor about the river, foothills and massifs out from it. */
export function terrainHeight(x, z) {
    const N = L.noise;
    const nBig = valueNoise(x, z, 1100, N.big);
    const nMed = valueNoise(x, z, 420, N.med);
    const nFine = valueNoise(x, z, 150, N.fine);
    const nMicro = valueNoise(x, z, 52, N.micro);

    const r = Math.hypot(x, z);
    const [u, v] = toRiver(x, z);
    const across = Math.abs(v - riverCenterV(u));
    const rd = across - riverHalfWidth(u);

    // A gentle floor (+5.5..+14 m) rising into foothills and ridges: at the
    // world's edges, and (a valley) up its sides from the river.
    const valleyFloor = 5.5 + 5.0 * nBig + 2.4 * nMed + 1.0 * nFine + 0.3 * nMicro;
    const outerRise = Math.max(smoothstep(L.rise0, L.rise0 + 2500, r), L.valley * smoothstep(L.valley0, L.valley0 + 2400, across));
    const ridgeNoise = Math.abs(valueNoise(x + 600, z - 400, 1400, N.ridge) - 0.48) * 2.0;
    const foothills = outerRise * L.foot * (28.0 + 52.0 * nBig + L.ridge * ridgeNoise + 12.0 * nMed + 3.5 * nFine);
    let massifs = 0;
    for (const m of L.massifs) massifs += (1.0 - smoothstep(450, m.reach, Math.hypot(x - m.x, z - m.z))) * m.h;
    const innerHills = L.hills * smoothstep(0.5, 0.9, valueNoise(x + 211, z - 97, L.hillCell, N.hills));
    const upland = valleyFloor + foothills + massifs + innerHills;

    // Flattened to a terrace by the banks, so piers and embankments seat.
    const riverValley = 4.6 + 1.8 * nMed + 0.6 * nFine;
    const terraceBlend = smoothstep(-5, 240, rd);
    const dryElev = riverValley + (upland - riverValley) * terraceBlend;

    // The channel carved from the bank (+4 m) down to RIVER_BED_Y.
    const bankSlope = smoothstep(-10, 42, rd);
    return RIVER_BED_Y + (dryElev - RIVER_BED_Y) * bankSlope;
}
