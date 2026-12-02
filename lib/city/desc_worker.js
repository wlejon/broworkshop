// lib/city/desc_worker.js — buildings' structure descriptions (structure.js buildingDesc) built
// off the page's thread ahead of their waking, for destruction.js's prefetch: a building a unit
// is coming near is described here, so waking it is only standing it in the world.
//   { init: { massesData, bFirstCount } }            the city's masses
//   { build: [{ g, massGround }] }                   -> { g, built } for each, in turn

import { buildingDesc, massGroundAt } from "./structure.js";

let D = null, fc = null;

self.onmessage = (ev) => {
    const m = ev.data;
    try {
        if (m.init) { D = m.init.massesData; fc = m.init.bFirstCount; return; }
        for (const r of m.build ?? []) {
            const b = { first: fc[2 * r.g], count: fc[2 * r.g + 1] };
            const built = buildingDesc(D, b, massGroundAt(D, b, r.massGround));
            self.postMessage({ g: r.g, built }, [built.desc.members.buffer, built.desc.ties.buffer]);
        }
    } catch (err) {
        console.error('desc worker: ' + err + '\n' + err.stack);
    }
};
