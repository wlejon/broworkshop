// demos/scaler/city.js — a few blocks of metropolis's buildings (lib/city:
// towers on podiums, street blocks, rowhouses, sheds) at SCALE of their size,
// every one standing in the app's bro.dynamics world as its structure, so the
// climber's weight presses its walls and its landings dent them.

import { buildMasses, MASS_FLOATS } from "/lib/city/buildings.js";
import { createBuildingRenderer } from "/lib/city/building_render.js";
import { createCityDestruction } from "/lib/city/destruction.js";

const readLib = (p) => require('fs').readFileSync(bro.resolvePath('/lib/' + p), 'utf8');

/** The share of metropolis's size the buildings are built at. */
export const SCALE = 0.6;

// The record's lengths (lib/city/buildings.js "Layout of one mass"): centre,
// base, half extents, height, storey heights, plinth, roof height.
const LENGTHS = [0, 1, 2, 4, 5, 6, 7, 8, 9, 13];

// A seeded random in [0, 1).
function rng(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6D2B79F5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Lots on a `blocks` x `blocks` grid of street blocks (metropolis's sizes,
 * before scaling): each block two lots deep on either side of its spine,
 * facing the streets east and west of it. Taller zones toward the middle.
 */
export function cityLots(blocks = 3, seed = 7) {
    const R = rng(seed), PITCH = 80, lots = [];
    const zonesAt = (d) => (d < 0.6 ? ['tower', 'tower', 'mixed', 'urban']
        : d < 1.2 ? ['urban', 'mixed', 'tower', 'industrial', 'urban']
        : ['rowhouse', 'urban', 'industrial', 'rowhouse']);
    for (let bj = 0; bj < blocks; bj++) {
        for (let bi = 0; bi < blocks; bi++) {
            const cx = (bi - (blocks - 1) / 2) * PITCH, cz = (bj - (blocks - 1) / 2) * PITCH;
            const d = Math.hypot(cx, cz) / PITCH;
            for (const side of [-1, 1]) {
                for (const along of [-1, 1]) {
                    const zones = zonesAt(d), zone = zones[Math.floor(R() * zones.length)];
                    const row = zone === 'rowhouse';
                    // Rowhouses are narrow: two to a lot's frontage.
                    const parts = row ? [-7.5, 7.5] : [0];
                    for (const off of parts) {
                        lots.push({
                            x: cx + side * 16, z: cz + along * 15 + off,
                            w: row ? 13 : 28, d: 30, yaw: side < 0 ? -Math.PI / 2 : Math.PI / 2,
                            zone, dens: Math.min(1, 0.45 + R() * 0.3 + Math.max(0, 1.2 - d) * 0.35),
                            y0: 0, yf: 0,
                        });
                    }
                }
            }
        }
    }
    return lots;
}

/** Scale masses (as buildMasses made them) by `k` about the origin, in place. */
function scaleMasses(masses, k) {
    const D = masses.data;
    for (let i = 0; i < masses.count; i++) {
        const o = i * MASS_FLOATS;
        for (const j of LENGTHS) D[o + j] *= k;
    }
    for (const b of masses.buildings) { b.x *= k; b.z *= k; b.w *= k; b.d *= k; }
}

/**
 * The city in `scene` and `world` (its structures on `layers`). Resolves to
 * { masses, lots, raycast(o, d, max), press(hit, p, f, dt), strike(hit, p, v, m, size), breakPane(hit),
 *   afterStep(), update(dt), stats, destroy() } once its shaders are built.
 */
export async function createCity(scene, world, { layers, blocks = 3, seed = 7 } = {}) {
    const lots = cityLots(blocks, seed);
    const masses = buildMasses(lots, null, { centers: [] });
    scaleMasses(masses, SCALE);
    const city = { masses, graded: () => 0 };
    const renderer = await createBuildingRenderer(scene, masses, readLib('city/building.bk'));
    renderer.setNight(0);
    const destruction = await createCityDestruction(scene, city, renderer, {
        world, layers, capacity: 1 << 18, maxPieces: 160, globalMaxPieces: 400, chunk: 2.0,
    });
    destruction.setNight(0);
    destruction.wakeAll();
    return {
        masses, lots: lots.map((l) => ({ ...l, x: l.x * SCALE, z: l.z * SCALE, w: l.w * SCALE, d: l.d * SCALE })),
        /** The nearest standing cell along a ray: { g, point, normal, distance } or null. */
        raycast: (o, d, max) => destruction.raycast(o, d, max),
        /** Where a ray's hit is drawn (the faces are drawn bent by the dents; the cells' boxes are not). */
        drawn: (hit) => destruction.drawn(hit),
        /** The building a ray hit bears `force` (N) at `point` for `dt`. */
        press: (hit, p, f, dt) => destruction.press(hit.g, p, f, dt),
        /** The building a ray hit is struck at `point` (held to `widest` m across): the dent's depth. */
        strike: (hit, p, v, m, size, widest) => destruction.strike(hit.g, p, v, m, size, widest),
        /** The pane of glass a ray hit (within `slack` m of it), broken out of its wall: its box, or null. */
        breakPane: (hit, slack) => destruction.breakPane(hit.g, hit.cell, hit.point, slack),
        afterStep(dt) { destruction.afterStep(dt); },
        /** Where the eye is: in a building, its windows are seen out of. */
        setEye(p) { destruction.setEye(p); },
        /** `dt` s on; `alpha`: how far past the world's last step what is drawn is (destruction.update). */
        update(dt, alpha) { destruction.update(dt, alpha); },
        get stats() { return destruction.stats; },
        /** Every building woken (they are woken over the first steps after the city is made). */
        get settled() { return destruction.settled; },
        destroy() {
            destruction.destroy();
            for (const nd of renderer.nodes) nd.destroy();
        },
    };
}
