// range.js — the ground of the chamber, where things are made and tried: a
// level floor with what a thing may have to do with in the valley, laid out
// about its middle. Metres, +Y up, the water's surface at y = 0 as it is
// there; land.js's createLand answers with it for the course RANGE.
// shaders/range.bk is the same on the GPU.
import { smooth } from "/lib/nature/noise.js";

/** The course that is the chamber's. It is never changed. */
export const RANGE = [{ range: true }];
export const isRange = (course) => Boolean(course?.[0]?.range);

/** How high the floor lies over the water. */
export const FLOOR = 0.3;
/** The canal: its middle's x, how far it goes each way of z, half its width, and the pool it opens into. */
export const CANAL = { x: -26, long: 50, half: 3, deep: 1.2, pool: { z: 26, half: 7, long: 14 } };
/** The ramp: it rises toward -z from `z` over `long` m, and ends in the air; and the bumps, a row of them along z. */
export const RAMP = { x: 22, z: 0, long: 14, half: 3, high: 2.2 };
export const BUMPS = { x: 32, z: 0, long: 24, half: 3, high: 0.16, apart: 2.4 };
/** What stands there to be cast at when it is wanted, in a row that faces the bench: [its kind, how far along z]. Each heeds being struck in its own way, but for the cart, which is thrown about, lifted and hidden as anything is. */
export const BUTTS = { x: -14, all: [['cauldron', -9], ['chest', -6], ['target', -3], ['gong', 0], ['target', 3], ['crystals', 6], ['cart', 9.5]] };
/** Where each is, for who asks: [its name, x, z]. */
export const PLACES = [['bench', 0, 0], ['canal', CANAL.x, 0], ['pool', CANAL.x, CANAL.pool.z], ['ramp', RAMP.x, RAMP.z], ['bumps', BUMPS.x, 0], ['straight', 12, 0]];

const half = (z) => {
    const { long, half: wide, pool } = CANAL, t = Math.min(1, Math.abs(z - pool.z) / pool.long);
    return Math.abs(z) > long ? 0 : (wide + pool.half * (1 - t * t) * (1 - t * t)) * smooth(long, long - 6, Math.abs(z));
};
const ramp = (x, z) => { const t = (RAMP.z + RAMP.long / 2 - z) / RAMP.long; return Math.abs(x - RAMP.x) < RAMP.half && t > 0 && t < 1 ? RAMP.high * t : 0; };
const bumps = (x, z) => (Math.abs(x - BUMPS.x) < BUMPS.half && Math.abs(z - BUMPS.z) < BUMPS.long / 2 ? BUMPS.high * (0.5 - 0.5 * Math.cos(2 * Math.PI * (z - BUMPS.z + BUMPS.long / 2) / BUMPS.apart)) : 0);

/** The chamber's ground, with all that the valley's land has (land.js). */
export function createRange() {
    const land = {
        range: true, course: RANGE,
        halfWidth: half,
        middle: () => CANAL.x,
        pastEdge: (x, z) => Math.abs(x - CANAL.x) - half(z),
        outward: () => 1,
        lip: (z) => CANAL.x + half(z),
        landAt(x, z) {
            const w = half(z), e = Math.abs(x - CANAL.x) - w;
            if (e < 0) { const t = 1 + e / w; return -CANAL.deep * Math.min(1, w / CANAL.half) * (1 - t * t); }
            // (Where there is no canal there is no bank to it.)
            return FLOOR * (w > 0 ? smooth(0, 0.8, e) : 1) + ramp(x, z) + bumps(x, z);
        },
        soilAt: () => 0,
        slopeAt: (x, z, d = 0.12) => Math.hypot(land.landAt(x + d, z) - land.landAt(x - d, z), land.landAt(x, z + d) - land.landAt(x, z - d)) / (2 * d),
        grassAt: () => 0,
    };
    return land;
}
