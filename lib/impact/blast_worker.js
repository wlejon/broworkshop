// lib/impact/blast_worker.js — a strike's blast worked out off the page's thread, for blast.js:
// which masses it meets how (in the crater, overwhelmed, pushed), the overwhelmed broken
// (break.js) and their chunks' paths solved (flow.js chunkRow). The page has only to sample
// the ground, send the strike, and copy the rows in as the front reaches each mass.
//   { init: { masses, count, fill, budget } }   the city's masses -> { ready }
//   { strike: { id, at, r0, speed, t, front, vFlow, vYield, grids, seed } }
//     -> { id, tiers: { crater, flow, yielded, chunks }, yielded: [{ i, dir, v, t }] }, then
//        { id, i, t, rows, count } for each mass broken, the soonest first, then { id, done }
// grids: [{ x0, z0, cell, nx, nz, h }] the ground's heights about the strike (Float32Array
// nx * nz, row by row along x), finest first: a point is met by the first grid it is in.

import { MASS_FLOATS } from "../city/buildings.js";
import { breakMass } from "./break.js";
import { chunkRow, FLOATS } from "./flow.js";

let D = null, count = 0, fill = 0.12, budget = 120000;
let gone = null;
// The masses in a grid of CELL m squares: a strike looks at the squares its reach covers.
const CELL = 100;
let wide = 0, gx0 = 0, gz0 = 0, gw = 1, gh = 1, starts = null, inCell = null;

function index() {
    let x1 = -Infinity, z1 = -Infinity;
    gx0 = Infinity; gz0 = Infinity; wide = 0;
    for (let k = 0; k < count * MASS_FLOATS; k += MASS_FLOATS) {
        wide = Math.max(wide, D[k + 4], D[k + 6]);
        gx0 = Math.min(gx0, D[k]); x1 = Math.max(x1, D[k]); gz0 = Math.min(gz0, D[k + 2]); z1 = Math.max(z1, D[k + 2]);
    }
    gw = Math.max(1, Math.ceil((x1 - gx0) / CELL) + 1); gh = Math.max(1, Math.ceil((z1 - gz0) / CELL) + 1);
    const cellOf = (k) => Math.floor((D[k + 2] - gz0) / CELL) * gw + Math.floor((D[k] - gx0) / CELL);
    starts = new Int32Array(gw * gh + 1); inCell = new Int32Array(count);
    for (let i = 0; i < count; i++) starts[cellOf(i * MASS_FLOATS) + 1]++;
    for (let c = 0; c < gw * gh; c++) starts[c + 1] += starts[c];
    const at = starts.slice(0, gw * gh);
    for (let i = 0; i < count; i++) inCell[at[cellOf(i * MASS_FLOATS)]++] = i;
}

// (The ground from the grids, between their samples bilinearly; past the last, its edge.)
function groundOf(grids) {
    return (x, z) => {
        for (let gi = 0; gi < grids.length; gi++) {
            const { x0, z0, cell, nx, nz, h } = grids[gi];
            let fx = (x - x0) / cell, fz = (z - z0) / cell;
            const last = gi === grids.length - 1;
            if (!last && (fx < 0 || fz < 0 || fx > nx - 1.001 || fz > nz - 1.001)) continue;
            fx = Math.min(nx - 1.001, Math.max(0, fx)); fz = Math.min(nz - 1.001, Math.max(0, fz));
            const ix = Math.floor(fx), iz = Math.floor(fz), ax = fx - ix, az = fz - iz, o = iz * nx + ix;
            return (h[o] * (1 - ax) + h[o + 1] * ax) * (1 - az) + (h[o + nx] * (1 - ax) + h[o + nx + 1] * ax) * az;
        }
        return 0;
    };
}

// Which masses the strike meets how: the crater's and the overwhelmed to break, the pushed told.
function meet({ at, r0, speed, t, front = 500, vFlow = 30, vYield = 10 }) {
    const tiers = { crater: 0, flow: 0, yielded: 0, chunks: 0 };
    const list = [], yielded = [];
    // (Past where the blast yields anything a mass is passed over on its middle's distance.)
    const reach = r0 * Math.sqrt(speed / vYield) + wide, reach2 = reach * reach;
    const cx0 = Math.max(0, Math.floor((at[0] - reach - gx0) / CELL)), cx1 = Math.min(gw - 1, Math.floor((at[0] + reach - gx0) / CELL));
    const cz0 = Math.max(0, Math.floor((at[2] - reach - gz0) / CELL)), cz1 = Math.min(gh - 1, Math.floor((at[2] + reach - gz0) / CELL));
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
        for (let j = starts[cz * gw + cx]; j < starts[cz * gw + cx + 1]; j++) {
            const i = inCell[j];
            if (gone[i]) continue;
            const k = i * MASS_FLOATS, dx = D[k] - at[0], dz = D[k + 2] - at[2], l2 = dx * dx + dz * dz;
            if (l2 > reach2) continue;
            const l = Math.sqrt(l2) || 1, d = Math.max(0, l - Math.max(D[k + 4], D[k + 6]));
            const inCrater = d < r0;
            const v = inCrater ? speed * 1.2 : speed * (r0 / d) * (r0 / d);
            if (v < vYield) continue;
            const dir = [dx / l, 0, dz / l];
            // (The front reaches it, past the crater; in it the crater is dug from its middle
            // out over about half its sqrt(R/g), a couple of seconds.)
            const tt = inCrater ? t + 0.5 * Math.sqrt(r0 / 9.81) * (d / r0) : t + (d - r0) / front;
            if (v < vFlow) { tiers.yielded++; yielded.push({ i, dir, v, t: tt }); continue; }
            inCrater ? tiers.crater++ : tiers.flow++;
            // The harder it was hit, the smaller it breaks: a storey's block (12 m) just past
            // bearing it, down to 2.5 m in the crater.
            list.push({ t: tt, i, v, dir, inCrater, size: inCrater ? 2.5 : Math.max(2, 12 * vFlow / v), r0, at });
            gone[i] = 1;
        }
    }
    // (Past the budget, every chunk bigger by as much as it takes: a chunk a cell kept, and
    // half as many light pieces again out of the crater.)
    let n = 0;
    for (const e of list) n += (e.inCrater ? 1 : 1.5) * 8 * D[e.i * MASS_FLOATS + 4] * D[e.i * MASS_FLOATS + 5] * D[e.i * MASS_FLOATS + 6] / (e.size ** 3 * 4);
    const grow = n > budget ? Math.cbrt(n / budget) : 1;
    for (const e of list) e.size *= grow;
    tiers.chunks = Math.round(Math.min(n, budget));
    list.sort((a, b) => a.t - b.t);
    return { tiers, list, yielded };
}

self.onmessage = (ev) => {
    const m = ev.data;
    try {
        if (m.init) {
            D = m.init.masses; count = m.init.count; fill = m.init.fill ?? fill; budget = m.init.budget ?? budget;
            gone = new Uint8Array(count);
            index();
            self.postMessage({ ready: true });
            return;
        }
        if (m.strike) {
            const s0 = m.strike, id = s0.id;
            const { tiers, list, yielded } = meet(s0);
            self.postMessage({ id, tiers, yielded });
            let s = (s0.seed >>> 0) || 1;
            const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
            const ground = groundOf(s0.grids);
            for (const e of list) {
                const chunks = breakMass(D, e, { fill, rnd, ground });
                const rows = new Float32Array(chunks.length * FLOATS);
                for (let j = 0; j < chunks.length; j++) chunkRow(chunks[j], rows, j * FLOATS);
                self.postMessage({ id, i: e.i, t: e.t, rows, count: chunks.length }, [rows.buffer]);
            }
            self.postMessage({ id, done: true });
        }
    } catch (err) {
        console.error('blast worker: ' + err + '\n' + err.stack);
    }
};
