// lib/city/desc_worker.js — buildings' structure descriptions (structure.js buildingDesc) built
// off the page's thread ahead of their waking, for destruction.js's prefetch: a building a unit
// or a shot is coming near is described here, and stood in a world of this worker's own to cut
// it into its cells and make the rows they are drawn from (structure.js cellRows), so waking
// it on the page is only standing it in the world.
//   { init: { massesData, bFirstCount, chunk } }     the city's masses, the cells' size
//   { build: [{ g, massGround }] }                   -> { g, built } for each, in turn

import { buildingDesc, massGroundAt, cellRows } from "./structure.js";

let D = null, fc = null, chunk = 3, world = null;

self.onmessage = (ev) => {
    const m = ev.data;
    try {
        if (m.init) { D = m.init.massesData; fc = m.init.bFirstCount; chunk = m.init.chunk ?? chunk; return; }
        for (const r of m.build ?? []) {
            const b = { first: fc[2 * r.g], count: fc[2 * r.g + 1] };
            const built = buildingDesc(D, b, massGroundAt(D, b, r.massGround));
            // (Cut as the page's world cuts it: the cells follow from the members and chunk alone.)
            world ??= bro.dynamics.createWorld({ workers: 1 });
            const st = world.addStructure({ ...built.desc, chunk });
            const R = { ...cellRows(built, r.g, st.cells), chunk };
            st.destroy();
            // (Typed arrays and a few small objects only: the members and joints as objects
            // cost the page tens of milliseconds to read in, and once the rows are made it
            // asks nothing of them that `info` does not hold.)
            const out = { desc: built.desc, info: built.info, turn: built.turn, bounds: built.bounds, rows: R };
            self.postMessage({ g: r.g, built: out }, [built.desc.members.buffer, built.desc.ties.buffer, built.info.buffer,
                R.pieceInit.buffer, R.bodyRows.buffer, R.sphereInit.buffer, R.frameOfCell.buffer]);
        }
    } catch (err) {
        console.error('desc worker: ' + err + '\n' + err.stack);
    }
};
