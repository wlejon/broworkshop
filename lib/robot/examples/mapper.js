// mapper.js — a cart that is set down in lib/building's cabin and maps its rooms.
//
//   const m = mapper();     m.text;     m.figure().save('cabin.png');     m.show(scene);
//
// The cart knows neither the plan nor the furniture; both are only in the world that its beams meet.

import { cabin } from '/lib/building/examples/houses.js';
import { Ground } from '/lib/building/ways.js';
import { can } from '../can.js';
import { Cart, explore } from '../cart.js';
import { GridMap } from '../gridmap.js';
import { CartModel, showGrid, studio } from '../show.js';

/** The ground floor of a building as a GridMap: walls and furniture are taken, the doors between rooms stand open, those to the outside are shut. */
export function floorOf(building, { cell = 0.02, furniture = true } = {}) {
    const g = new Ground(building, 0, { cell, furniture });
    for (const o of g.plan.openings) if (o.way && o.exterior) g.fill([g.passage(o)], (c) => { g.free[c] = 0; });
    return GridMap.of({ cell, lo: g.lo, size: [g.w * cell, g.h * cell] }, (p) => { const c = g.at(p); return c < 0 || !g.free[c]; });
}

export function mapper({ building = cabin(), at = [2.6, 1.1, 1.2], seed = 1, most = 500, frames = null } = {}) {
    const world = floorOf(building), cart = new Cart({ world, at, seed }), kept = [];
    let n = 0;
    const run = explore(cart, { most, each: ({ cart: c, slam, way, time }) => { if (n++ % 10 === 0) kept.push({ time, at: c.at.slice(), thought: slam.at.slice() }); if (frames) frames({ time, cart: c, slam, way }); } });
    // Which rooms it has seen, by the plan it did not have.
    const rooms = building.plan(0).rooms.map((r) => { let seen = 0, all = 0; for (let c = 0; c < world.odds.length; c += 3) { const p = world.place(c); if (world.odds[c] > 0 || !within(p, r.ring)) continue; all++; if (run.map.kind(p) === 'open') seen++; } return { name: r.name, share: all ? seen / all : 1 }; });
    const home = can(cart, { to: at.slice(0, 2), from: run.slam.at, map: run.map });
    return {
        ...run, world, cart, rooms, kept, home,
        text: `${run.text} ${rooms.map((r) => `${r.name}: ${Math.round(100 * r.share)} %`).join('; ')} of the open floor seen. Back to where it began? ${home.text}`,
        /** The mapped walls, with the cart, in a scene; what it gives sets the cart to a time. */
        show(scene) {
            const x = world.lo[0] + (world.w * world.cell) / 2, y = world.lo[1] + (world.h * world.cell) / 2, clear = studio(scene, { middle: [x, y], size: 12 }), walls = showGrid(scene, run.map, { height: 0.35 }), model = new CartModel(scene, cart);
            const set = (time) => { let k = 0; while (k + 1 < kept.length && kept[k + 1].time <= time) k++; model.set(kept[k].at); return kept[k]; };
            set.close = () => { clear(); if (walls) walls.destroy(); model.destroy(); };
            return set;
        },
    };
}
const within = ([x, y], ring) => { let odd = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [c, d] = ring[j]; if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) odd = !odd; } return odd; };
