// lib/impact/blast.js — a strike's blast over a city's masses, each met as the energy that
// reaches it lets it be: what stands in the crater is thrown out of it, aglow; what the blast
// overwhelms (faster than `vFlow` where it stands) goes as a flow (flow.js), in chunks the
// smaller the more it was hit with, from storey-sized blocks just past bearing it to lumps a
// few metres across near the crater; what it pushes hard but does not overwhelm (`vYield` to
// `vFlow`) is told to the host (yielded: a near one may be woken and struck as a structure);
// the rest stands. The blast front reaches each mass at `front` m/s (the crater is dug from its
// middle out over a second or two), and each is broken then.
//
// All of it but the ground is worked out off the page's thread (blast_worker.js: which masses
// it meets how, the breaking in break.js, the chunks' paths in flow.js chunkRow). The page
// samples the ground about the strike as it strikes (fine near it, coarse further out), and
// copies the rows in as the front reaches each mass, for `frameMs` of the wall's clock a frame
// at most; what it pushes is told it as the worker answers, a few ms on, before the front.
//
// createBlast({ masses, count, flow, groundGrid, onGone, onYield, onTiers, fill, budget, frameMs })
//   -> { strike({ at, r0, speed, t, front, vFlow, vYield }), update(t, ms), pending, whenReady(),
//        destroy() }
//   masses     the city's mass records (lib/city/buildings.js MASS_FLOATS each)
//   groundGrid(x0, z0, cell, nx, nz) -> Float32Array nx * nz: the heights the chunks land on,
//              row by row along x
//   onGone(ids)          masses broken, the frame each is: drawn and met no more
//   onYield(i, dir, v, t) mass i pushed along dir at v m/s at time t, below what overwhelms it
//   onTiers(tiers)       a strike's masses each way { crater, flow, yielded, chunks }, once known
//   fill       the share of a mass's box that is matter (buildings are mostly air)
//   budget     chunks one strike throws at most (past it, they are bigger)
//
// The blast's speed falls as the square of the way out: v(d) = speed (r0 / d)^2 past the
// crater's rim r0.

import { MASS_FLOATS } from "../city/buildings.js";

// The ground about a strike its chunks land on, sampled once for the worker, in the strike's
// frame (a field's sample is some 0.2 us): every 8 m to 600 m out (where nearly all comes
// down), every 32 m to 1500 m (the farthest ejecta).
const GRIDS = [{ cell: 8, half: 600 }, { cell: 32, half: 1500 }];

export function createBlast({ masses, count, flow, groundGrid, onGone, onYield, onTiers, fill = 0.12, budget = 120000, frameMs = 1.5 }) {
    // (On the wall's clock: a headless run's performance.now() rides its virtual one.)
    const now = () => (globalThis.perf?.now ? globalThis.perf.now() : performance.now());
    const worker = new Worker(new URL('./blast_worker.js', import.meta.url), { type: 'module' });
    let readyResolve;
    const ready = new Promise((r) => { readyResolve = r; });
    // (Broken and solved, waiting for the front: { i, t, rows, count }; the strikes the worker
    // has not finished.)
    const arrived = [];
    let strikes = 0, working = 0;
    worker.onmessage = (ev) => {
        const m = ev.data;
        if (m.ready) { readyResolve(); return; }
        if (m.done) { working--; return; }
        if (m.tiers) {
            onTiers?.(m.tiers);
            for (const y of m.yielded) onYield?.(y.i, y.dir, y.v, y.t);
            return;
        }
        arrived.push(m);
    };
    worker.postMessage({ init: { masses: masses.slice(0, count * MASS_FLOATS), count, fill, budget } });

    return {
        /** Resolves once the worker is up. */
        whenReady: () => ready,
        /**
         * A strike at `at` ([x, y, z]) at time t: its crater r0 m across its rim (a radius),
         * `speed` m/s at the rim. Returns the wall ms its frame spent { ground, send }.
         */
        strike({ at, r0, speed, t, front = 500, vFlow = 30, vYield = 10 }) {
            const g0 = now();
            const grids = GRIDS.map(({ cell, half }) => {
                const nx = 2 * Math.ceil(half / cell) + 1, x0 = at[0] - half, z0 = at[2] - half;
                return { x0, z0, cell, nx, nz: nx, h: groundGrid(x0, z0, cell, nx, nx) };
            });
            const g1 = now();
            working++;
            worker.postMessage({ strike: { id: ++strikes, at, r0, speed, t, front, vFlow, vYield, grids, seed: strikes * 7919 + 1 } },
                grids.map((g) => g.h.buffer));
            return { ground: g1 - g0, send: now() - g1 };
        },
        /**
         * The masses the front has reached by time t thrown, as their chunks come back from the
         * worker (each gone, onGone, as it is), for `ms` of the wall's clock at most (a mass at
         * the least): what is left goes the next call, from where it stood then.
         */
        update(t, ms = frameMs) {
            const t0 = now();
            let j = 0;
            const ids = [];
            while (j < arrived.length && arrived[j].t <= t && (j === 0 || now() - t0 < ms)) {
                const m = arrived[j++];
                flow.addRows(m.rows, m.count);
                ids.push(m.i);
            }
            if (j) arrived.splice(0, j);
            // (The frame's broken told at once: hiding them is one change to what is drawn.)
            if (ids.length) onGone?.(ids);
        },
        /** Masses broken and not yet thrown, or strikes still being worked out (one each). */
        get pending() { return arrived.length + working; },
        destroy() { worker.terminate(); },
    };
}
