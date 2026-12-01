// tools/mech-builder/arena_city.js — the proving ground's city block, built
// as metropolis builds its city: lots along an avenue and two cross streets
// composed into masses by lib/city/buildings.js (towers on podiums, street
// blocks, a shed, rowhouses), drawn by building.bk, and every building
// standing in the arena's own bro.dynamics world as its structure
// (lib/city/destruction.js on this thread), so the mechs, their shells and
// their feet dent and break it as metropolis's shots do.

import { buildMasses, MASS_FLOATS } from "/lib/city/buildings.js";
import { createBuildingRenderer } from "/lib/city/building_render.js";
import { createCityDestruction } from "/lib/city/destruction.js";

const readLib = (p) => require('fs').readFileSync(bro.resolvePath('/lib/' + p), 'utf8');

// Lots: centre, width along the street, depth back from it, facing the avenue
// (x = 0) or a cross street; zone and density pick the building.
const L = Math.PI / 2, R = -Math.PI / 2;
export const ARENA_LOTS = [
    { x: -17, z: -9, w: 9, d: 14, yaw: L, zone: 'rowhouse', dens: 0.5 },
    { x: -17, z: -19, w: 9, d: 14, yaw: L, zone: 'rowhouse', dens: 0.5 },
    { x: -21, z: -56, w: 30, d: 22, yaw: L, zone: 'urban', dens: 0.7 },
    { x: 22, z: -56, w: 30, d: 24, yaw: R, zone: 'tower', dens: 0.8 },
    { x: -23, z: -101, w: 34, d: 26, yaw: L, zone: 'tower', dens: 0.95 },
    { x: 21, z: -101, w: 34, d: 22, yaw: R, zone: 'mixed', dens: 0.7 },
    { x: -25, z: -142, w: 28, d: 30, yaw: L, zone: 'industrial', dens: 0.4 },
    { x: 21, z: -142, w: 28, d: 22, yaw: R, zone: 'urban', dens: 0.75 },
    // The tower closing the avenue, facing down it.
    { x: 0, z: -174, w: 30, d: 24, yaw: 0, zone: 'tower', dens: 1 },
].map((l) => ({ ...l, y0: 0, yf: 0 }));

/**
 * The city in `scene` and `world` (structures on `layers`). Resolves to
 * { destruction, masses, bounds, afterStep(), update(dt), raycast(o, d, max),
 *   buildingAt(p, pad), destroy() } once its shaders are built.
 */
export async function createArenaCity(scene, world, { layers } = {}) {
    const masses = buildMasses(ARENA_LOTS, null, { centers: [] });
    const city = { masses, graded: () => 0 };
    const renderer = await createBuildingRenderer(scene, masses, readLib('city/building.bk'));
    renderer.setNight(0);
    const destruction = await createCityDestruction(scene, city, renderer, {
        world, layers, capacity: 1 << 16, maxPieces: 120, globalMaxPieces: 320, chunk: 2.5,
    });
    destruction.setNight(0);
    destruction.wakeAll();

    // Each building's footprint (an axis-aligned box over its masses), for "did that strike a building".
    const D = masses.data;
    const bounds = masses.buildings.map((b) => {
        const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
        for (let i = b.first; i < b.first + b.count; i++) {
            const o = i * MASS_FLOATS, c = Math.abs(Math.cos(D[o + 3])), s = Math.abs(Math.sin(D[o + 3]));
            const ex = c * D[o + 4] + s * D[o + 6], ez = s * D[o + 4] + c * D[o + 6];
            box[0] = Math.min(box[0], D[o] - ex); box[3] = Math.max(box[3], D[o] + ex);
            box[1] = Math.min(box[1], D[o + 1]); box[4] = Math.max(box[4], D[o + 1] + D[o + 5] + D[o + 13]);
            box[2] = Math.min(box[2], D[o + 2] - ez); box[5] = Math.max(box[5], D[o + 2] + ez);
        }
        return box;
    });

    return {
        destruction, masses, bounds,
        afterStep() { destruction.afterStep(); },
        update(dt) { destruction.update(dt); },
        raycast: (o, d, max) => destruction.raycast(o, d, max),
        /** What a mech stands on and climbs (lib/mech/sim.js opts.env): the standing buildings. */
        env: {
            raycast: (o, d, max) => destruction.raycast(o, d, max),
            press: (hit, p, f, dt) => destruction.press(hit.g, p, f, dt),
            strike: (hit, p, v, m, size) => destruction.strike(hit.g, p, v, m, size),
        },
        /** The building whose footprint (grown by `pad`) holds point p, or -1. */
        buildingAt(p, pad = 0) {
            return bounds.findIndex((b) => p[0] >= b[0] - pad && p[0] <= b[3] + pad && p[1] <= b[4] + pad && p[2] >= b[2] - pad && p[2] <= b[5] + pad);
        },
        get stats() { return destruction.stats; },
        destroy() {
            destruction.destroy();
            for (const nd of renderer.nodes) nd.destroy();
        },
    };
}
