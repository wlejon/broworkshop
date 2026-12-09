// world/breakage.js — metropolis's buildings breakable (lib/city/destruction.js) in its
// bro.dynamics world. A building stands as its masses' boxes in the world's instance table
// (main.js) until a moving body comes near it; it is then woken into its structure (cells
// joined by joints that dent, bend and tear, destruction_sim.js), its boxes taken out of the
// table meanwhile, and put back once nothing has touched it for a while. A building struck
// stays woken.
//
// createBreakage(scene, world, city, buildings, interiors, massTable, { layers, mask, eye })
//   -> { hold(bodies), afterStep(dt), update(dt, alpha), takeMasses(ids), active, stats, raycast,
//        destroy() }
//   hold(bodies)  before each step: the moving bodies ({ p, v, r }) the buildings wake about
//   active        anything woken or waking: the world must be stepped

import { createCityDestruction } from "/lib/city/destruction.js";

export async function createBreakage(scene, world, city, buildings, interiors, massTable, { layers, mask, eye } = {}) {
    const setMasses = (ids, on) => { for (const i of ids) world.setInstanceActive(massTable, i, on); };
    const d = await createCityDestruction(scene, city, buildings, {
        world, layers, mask, interiors, eye,
        restore: true, maxPieces: 300, globalMaxPieces: 3000,
        onWoken: (g, ids) => setMasses(ids, false),
        onRestored: (g, ids) => setMasses(ids, true),
    });
    await d.whenReady();
    return {
        destruction: d,
        hold: (bodies) => d.hold(bodies),
        afterStep: (dt) => d.afterStep(dt),
        update: (dt, alpha) => d.update(dt, alpha),
        setNight: (n) => d.setNight(n),
        setEye: (p) => d.setEye(p),
        /** The buildings masses `ids` are of taken out whole (a crater's), woken or not. */
        takeMasses(ids) { d.take([...new Set(ids.map((i) => d.buildingOf(i)))]); },
        get active() { const s = d.stats; return s.groups > 0 || s.wanted > 0 || s.shots > 0; },
        get stats() { return d.stats; },
        raycast: (o, dir, max) => d.raycast(o, dir, max),
        destroy: () => d.destroy(),
    };
}
