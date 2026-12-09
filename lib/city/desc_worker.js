// lib/city/desc_worker.js — buildings described off the page's thread ahead of their waking,
// for destruction_sim.js: a building something is coming near is described here (structure.js
// buildingDesc), planned (bro.dynamics.planStructure, to know its cells) and the rows its cells
// are drawn from made (structure.js cellRows), so the page has only to plan it again on a
// thread of the engine's and adopt the plan.
//   { init: { massesData, bFirstCount, chunk } }     the city's masses, the cells' size -> { ready }
//   { build: [{ g, massGround }] }                   -> { g, built } for each, in turn
// built: { desc, info, turn, bounds, rows } (typed arrays and a few small objects: object
// graphs would cost the page milliseconds to read in).

import { buildingDesc, massGroundAt, cellRows } from "./structure.js";

let D = null, fc = null, chunk = 3;

self.onmessage = (ev) => {
    const m = ev.data;
    try {
        if (m.init) { D = m.init.massesData; fc = m.init.bFirstCount; chunk = m.init.chunk ?? chunk; self.postMessage({ ready: true }); return; }
        for (const r of m.build ?? []) {
            const b = { first: fc[2 * r.g], count: fc[2 * r.g + 1] };
            const { desc, info, turn, bounds } = buildingDesc(D, b, massGroundAt(D, b, r.massGround));
            // (Its cells follow from the members and chunk alone: the page's plan cuts the same.)
            const cells = bro.dynamics.planStructure({ ...desc, chunk }).cells;
            const rows = { ...cellRows(info, turn, r.g, cells), chunk };
            self.postMessage({ g: r.g, built: { desc, info, turn, bounds, rows } }, [desc.members.buffer, desc.ties.buffer,
                info.buffer, rows.pieceInit.buffer, rows.bodyRows.buffer, rows.sphereInit.buffer]);
        }
    } catch (err) {
        console.error('desc worker: ' + err + '\n' + err.stack);
    }
};
