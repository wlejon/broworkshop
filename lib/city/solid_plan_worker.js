// lib/city/solid_plan_worker.js — buildings planned off the page's thread for solid_city.js:
// a building something is coming near is cut into its members and joints here
// (solid_build.js planBuilding), so the page has only to add them to the Solid.
//   { init: { massesData, firstCount } }        the city's masses
//   { plan: { g, massGround, strength, warm } } -> { g, plan, warm } (its arrays handed over;
//                                                  `warm`: made only to warm the code)
// massGround: the ground at the centre of each of building g's masses.

import { planBuilding, planBuffers } from "./solid_build.js";
import { massGroundAt } from "./structure.js";

let D = null, fc = null;

self.onmessage = (ev) => {
    const m = ev.data;
    try {
        if (m.init) { D = m.init.massesData; fc = m.init.firstCount; return; }
        if (m.plan) {
            const { g, massGround, strength, warm } = m.plan;
            const b = { first: fc[2 * g], count: fc[2 * g + 1] };
            const plan = planBuilding(D, b, massGroundAt(D, b, massGround), { strength });
            self.postMessage({ g, plan, warm }, planBuffers(plan));
        }
    } catch (err) {
        console.error('solid plan worker: ' + err + '\n' + err.stack);
    }
};
