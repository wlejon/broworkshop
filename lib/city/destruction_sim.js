// lib/city/destruction_sim.js — a city's breakable buildings in the host's bro.dynamics world
// (the host steps it; its own bodies, a mech or its shells, strike the buildings): wakes a
// building into its structure (structure.js) when something comes to it, steps with the
// world, holds piece budgets, puts untouched buildings back to sleep, and reports each step
// as a snapshot destruction.js draws.
//
// Waking costs this thread no more than adopting a plan. What is coming (a shot's way, a
// held body's, what falling pieces reach, a woken building's neighbours) is asked for ahead:
// described in desc_worker.js, which also makes the rows its cells are drawn from, then
// planned on a thread of the engine's (bro.dynamics.planStructure). A building is woken once
// it is wanted and its plan is made; wanted before, it stands in the world as its masses'
// boxes until then, so nothing goes through it. The ground (opts.heights: the terrain's own
// heights, a GPU kernel) is laid in tiles read back from the GPU without waiting; a building
// is described once the tiles under its masses are laid, the height under each read from
// them (no terrain is sampled on this thread).
//
// createDestructionSim({ massesData, buildings, index, groundAt, chunk, maxPieces,
//   globalMaxPieces, world, heights, restore = true, layers, mask, writeMoved })
//   writeMoved(g, structure, bin)  at each collect, for every woken building: its cells the
//             last step moved written into the picture's rows (Structure.writeMoved, binned
//             by `bin` m), its answer returned; null while the picture has none for it
//   heights   (KernelBuffer, { origin, dim, cell }): the ground's heights, for its tiles (else
//             the host has its own ground, and groundAt(x, z) says its height under a mass)
//   restore   false: a woken building stays woken (else one goes back to sleep once
//             nothing has touched it, no loose piece or shot is near and no body held, hold())
// -> { want(gs), ahead(gs), rejectWake(gs), hold(list), fire(f), step(), collect(),
//      raycast(origin, dir, max), press(g, point, force, dt), strike(g, point, velocity, mass,
//      size, widest), breakPane(g, cell, point, slack), take(gs), wakeAll(), whenReady(), destroy(),
//      woken, world }   whenReady(): resolves once its describing worker is up

import { MASS_FLOATS } from "./buildings.js";
import { KIND, INFO_FLOATS } from "./structure.js";
import { massRecord, floorsOf, openingsOf } from "./interior.js";
import { createMassIndex } from "./mass_index.js";

const TILE = 64, TILE_STEP = 4, TILE_DIM = TILE / TILE_STEP + 1;
const REACH_CELL = 8;
const MAX_SHOTS = 32;
const PREPARED_MAX = 48;    // buildings kept described and planned, woken or not
const DESCRIBING = 2;       // sent to the worker at once (so one wanted goes next)
const QUEUED_MAX = 64;
const ADOPT_MS = 2;         // a step adopts plans for this long (one at the least)
const REFUSED_S = 10;

const key = (i, j) => i * 100003 + j;

// Member k of a building's packed `info` (structure.js buildingDesc): { kind, frame (its
// mass), c, h } in its mass's frame, or null past the end.
function memberOf(info, k) {
    const o = k * INFO_FLOATS;
    if (!(o >= 0 && o + INFO_FLOATS <= info.length)) return null;
    return { kind: info[o], frame: info[o + 1], c: [info[o + 2], info[o + 3], info[o + 4]], h: [info[o + 5], info[o + 6], info[o + 7]] };
}

export function createDestructionSim(m) {
    const D = m.massesData, blds = m.buildings, groundAt = m.groundAt;
    const index = m.index ?? createMassIndex(D, blds);
    const chunk = m.chunk ?? 3;
    // Loose pieces a building may have, and all of them (past it the smallest are dropped).
    const maxPieces = m.maxPieces ?? 500;
    const globalMaxPieces = m.globalMaxPieces ?? 1500;
    const world = m.world;
    const heights = m.heights ?? null;
    const useRestore = m.restore !== false;
    const filter = { ...(m.layers != null ? { layers: m.layers } : {}), ...(m.mask != null ? { mask: m.mask } : {}) };

    const woken = new Map();
    const shots = [];
    let tick = 0, simTime = 0, restoredCount = 0;
    let pendingWoken = [], pendingRemovedShots = [], pendingRestored = [];
    let lastReach = new Map(), droppedByBuilding = new Map(), stepsSince = 0;
    // The buildings within r of a reach cell's centre, kept per cell (the masses do not move).
    const crowdNear = new Map(), aheadNear = new Map();
    function nearCell(memo, rk, r) {
        let gs = memo.get(rk);
        if (!gs) {
            const i = Math.round(rk / 100003), j = rk - i * 100003;
            gs = index.near((i + 0.5) * REACH_CELL, null, (j + 0.5) * REACH_CELL, r);
            memo.set(rk, gs);
        }
        return gs;
    }
    let holders = [];
    const around = [];   // woken buildings' surroundings, to ask for ahead (aroundNext)

    // --- Made ready ahead: described in the worker, then planned ------------------------
    // prepared: g -> { built, plan }, oldest first (a woken building's kept: it may sleep and
    // wake again). wanted: woken as soon as its plan is made. proxies: g -> its masses' boxes,
    // while it is wanted and not ready, or refused (drawn whole, so met whole).
    const prepared = new Map(), describing = new Set(), queue = [];
    const wanted = new Set(), proxies = new Map(), refused = new Map();
    const fc = new Int32Array(blds.length * 2);
    blds.forEach((b, g) => { fc[2 * g] = b.first; fc[2 * g + 1] = b.count; });
    const worker = new Worker(new URL('./desc_worker.js', import.meta.url), { type: 'module' });
    worker.onerror = (e) => console.error('desc worker: ' + (e.message ?? e));
    // (Up once its module is compiled and the city's masses read: a second or two, cold.)
    let markReady;
    const workerReady = new Promise((r) => { markReady = r; });
    worker.onmessage = (ev) => {
        if (ev.data.ready) { markReady(); return; }
        const { g, built } = ev.data;
        describing.delete(g);
        prepared.set(g, { built, plan: bro.dynamics.planStructure({ ...built.desc, chunk, maxPieces, ...filter }) });
        trimPrepared();
        pump();
    };
    {
        const md = new Float32Array(D);
        worker.postMessage({ init: { massesData: md, bFirstCount: fc, chunk } }, [md.buffer]);
    }

    function trimPrepared() {
        for (const g of prepared.keys()) {
            if (prepared.size <= PREPARED_MAX) break;
            if (!wanted.has(g) && !woken.has(g)) prepared.delete(g);
        }
    }
    const busy = (g) => woken.has(g) || prepared.has(g) || describing.has(g);
    // The ground under each of building g's masses (at its centre), or null while a tile it
    // stands in is still coming: from the laid tiles (opts.heights), else groundAt.
    function massGround(g) {
        const b = blds[g], mg = new Float32Array(b.count);
        for (let k = 0; k < b.count; k++) {
            const o = (b.first + k) * MASS_FLOATS;
            const h = heights ? tileGround(D[o], D[o + 2]) : groundAt(D[o], D[o + 2]);
            if (h === undefined) return null;
            mg[k] = h;
        }
        return mg;
    }
    function pump() {
        // Wanted first, then in the queue's order; one whose ground is still coming waits.
        const order = [...queue.keys()].sort((p, q) => wanted.has(queue[q]) - wanted.has(queue[p]) || p - q);
        const sent = new Set();
        for (const at of order) {
            if (describing.size >= DESCRIBING) break;
            const g = queue[at];
            if (busy(g)) { sent.add(at); continue; }
            const mg = massGround(g);
            if (!mg) continue;            sent.add(at);
            describing.add(g);
            worker.postMessage({ build: [{ g, massGround: mg }] }, [mg.buffer]);
        }
        if (sent.size) {
            let w = 0;
            for (let i = 0; i < queue.length; i++) if (!sent.has(i)) queue[w++] = queue[i];
            queue.length = w;
        }
    }
    /** Describe and plan `gs` (most pressing first) ahead of their waking, and lay the ground about them. */
    function ahead(gs) {
        gs = gs.filter((g) => !taken.has(g));
        const fresh = gs.filter((g) => !busy(g) && !queue.includes(g));
        if (fresh.length) {
            queue.unshift(...fresh);
            if (queue.length > QUEUED_MAX) queue.length = QUEUED_MAX;
        }
        for (const g of gs) {
            const b = blds[g];
            for (let k = 0; k < b.count; k++) {
                const o = (b.first + k) * MASS_FLOATS;
                requestTiles(D[o], D[o + 2], Math.hypot(D[o + 4], D[o + 6]) + TILE / 2);
            }
        }
        pump();
    }
    const isRefused = (g) => taken.has(g) || refused.get(g) > simTime - REFUSED_S;
    // Buildings taken out whole (a crater's): never woken again.
    const taken = new Set();
    /** Buildings `gs` taken out whole: their structures out of the world, never woken again. */
    function take(gs) {
        for (const g of gs) {
            taken.add(g);
            wanted.delete(g);
            dropProxy(g);
            const W = woken.get(g);
            if (W) { W.structure.destroy(); woken.delete(g); }
        }
    }
    /** Wake `gs` as soon as each is ready; until then each stands as its masses' boxes. */
    function want(gs) {
        const unready = [];
        for (const g of gs) {
            if (woken.has(g) || wanted.has(g) || isRefused(g)) continue;
            wanted.add(g);            if (!prepared.get(g)?.plan.ready) { unready.push(g); addProxy(g); }
        }
        if (unready.length) ahead(unready);
    }

    function addProxy(g) {
        if (proxies.has(g)) return;
        const b = blds[g], bodies = [];
        for (let k = 0; k < b.count; k++) {
            const o = (b.first + k) * MASS_FLOATS, yaw = D[o + 3];
            const bottom = D[o + 1] - D[o + 9], top = D[o + 1] + D[o + 5] + (D[o + 12] > 0.5 ? D[o + 13] : 0);
            bodies.push(world.addBox({
                half: [D[o + 4], (top - bottom) / 2, D[o + 6]], position: [D[o], (top + bottom) / 2, D[o + 2]],
                rotation: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], mass: 0, ...filter,
            }));
        }
        proxies.set(g, bodies);
    }
    function dropProxy(g) {
        const bodies = proxies.get(g);
        if (!bodies) return;
        for (const body of bodies) world.removeBody(body);
        proxies.delete(g);
    }

    function adopt(g) {
        const { built, plan } = prepared.get(g);
        prepared.delete(g); prepared.set(g, { built, plan });   // (newest)
        const structure = world.addStructure(plan);
        wanted.delete(g);
        dropProxy(g);
        const R = built.rows;
        const W = { structure, count: R.count, live: R.live, since: simTime, touched: false, bounds: built.bounds, info: built.info, panes: [], panesSent: 0 };
        woken.set(g, W);
        pendingWoken.push({ g, count: R.count, live: R.live, turn: built.turn, bounds: built.bounds,
                            pieceInit: R.pieceInit, bodyRows: R.bodyRows, sphereInit: R.sphereInit });
        // What its falling pieces can come to and the ground they fall on, asked for at the
        // next step that adopts nothing (not in this one's time).
        const b = built.bounds;
        around.push({ x: (b[0] + b[3]) / 2, z: (b[2] + b[5]) / 2, r: Math.hypot(b[3] - b[0], b[5] - b[2]) / 2 + 25 });
    }
    // A woken building's surroundings: the buildings about it asked for ahead, nearest first.
    function aroundNext() {
        const a = around.shift();
        const dist = (h) => { const o = blds[h].first * MASS_FLOATS; return Math.hypot(D[o] - a.x, D[o + 2] - a.z); };
        ahead(index.near(a.x, null, a.z, a.r, busy).sort((p, q) => dist(p) - dist(q)));
        requestTiles(a.x, a.z, a.r);
    }
    /** Adopts the wanted buildings whose plans are made, for ADOPT_MS (one at the least); how many. */
    function adoptReady() {
        const t0 = perf.now();
        let n = 0;
        for (const g of wanted) {
            const p = prepared.get(g);
            if (!p) { if (!describing.has(g) && !queue.includes(g)) ahead([g]); continue; }
            if (!p.plan.ready) continue;
            adopt(g);
            n++;
            if (perf.now() - t0 > ADOPT_MS) break;
        }
        return n;
    }

    /** The page had no room to draw them: they stay whole (and are met whole) a while. */
    function rejectWake(gs) {
        for (const g of gs) {
            const W = woken.get(g);
            if (!W) continue;
            W.structure.destroy();
            woken.delete(g);
            refused.set(g, simTime);
            addProxy(g);
        }
    }

    // --- The ground: tiles of the terrain's heights, read back without waiting ------------
    const tiles = new Set(), tilesComing = [], tileHeights = new Map(), tileBodies = [];
    function requestTiles(x, z, r) {
        if (!heights) return;
        for (let ti = Math.floor((x - r) / TILE); ti <= Math.floor((x + r) / TILE); ti++) {
            for (let tj = Math.floor((z - r) / TILE); tj <= Math.floor((z + r) / TILE); tj++) {
                const k = key(ti, tj);
                if (tiles.has(k)) continue;
                tiles.add(k);
                // (The kernel's grid is about `origin`: point i at origin + (i - dim / 2) cell.)
                const buffer = bro.kernel.createBuffer(4 * TILE_DIM * TILE_DIM), half = (TILE_DIM >> 1) * TILE_STEP;
                heights(buffer, { origin: [ti * TILE + half, 0, tj * TILE + half], dim: TILE_DIM, cell: TILE_STEP });
                tilesComing.push({ ti, tj, buffer, rb: buffer.readLater() });
            }
        }
    }
    function layTiles() {
        let laid = false;
        for (let i = tilesComing.length - 1; i >= 0; i--) {
            const t = tilesComing[i];
            if (!t.rb.ready) continue;
            const h = new Float32Array(TILE_DIM * TILE_DIM);
            t.rb.read(h);
            t.rb.release();
            t.buffer.destroy();
            tilesComing.splice(i, 1);
            tileHeights.set(key(t.ti, t.tj), h);
            tileBodies.push(world.addHeightField({
                heights: h, countX: TILE_DIM, countZ: TILE_DIM, scale: [TILE_STEP, 1, TILE_STEP], minHeight: -100, maxHeight: 500,
                position: [t.ti * TILE, 0, t.tj * TILE], friction: 0.8,
            }));
            laid = true;
        }
        if (laid && queue.length) pump();
    }
    // The ground's height at (x, z) from its laid tile (bilinear between its points), or
    // undefined while the tile is still coming.
    function tileGround(x, z) {
        const ti = Math.floor(x / TILE), tj = Math.floor(z / TILE);
        const h = tileHeights.get(key(ti, tj));
        if (!h) return undefined;
        const fx = (x - ti * TILE) / TILE_STEP, fz = (z - tj * TILE) / TILE_STEP;
        const i = Math.min(TILE_DIM - 2, Math.floor(fx)), j = Math.min(TILE_DIM - 2, Math.floor(fz));
        const u = fx - i, v = fz - j, o = i + TILE_DIM * j;
        return (h[o] * (1 - u) + h[o + 1] * u) * (1 - v) + (h[o + TILE_DIM] * (1 - u) + h[o + TILE_DIM + 1] * u) * v;
    }

    // --- What is coming ---------------------------------------------------------------
    // A body of radius r moving at v from p: what it reaches in the next quarter second
    // wanted, what it comes to in `T` s (falling, if `falls`) asked for ahead, in the order it
    // comes, and the ground under its way.
    function along(p, v, r, T = 2, falls = true) {
        const sp = Math.hypot(v[0], v[1], v[2]), soon = 0.25 + 3 / 60, steps = Math.min(200, Math.max(1, Math.ceil(sp * T / 4)));
        const now = new Set(), later = [], seen = new Set();
        for (let k = 0; k <= steps; k++) {
            const t = k / steps * T, x = p[0] + v[0] * t, z = p[2] + v[2] * t, y = p[1] + v[1] * t - (falls ? 4.905 * t * t : 0);
            for (const g of index.near(x, y, z, r + 2, (h) => woken.has(h))) {
                if (t <= soon) now.add(g);
                if (!seen.has(g)) { seen.add(g); later.push(g); }
            }
            requestTiles(x, z, t <= soon ? r + TILE_STEP : r + 20);
        }
        if (now.size) want([...now]);
        if (later.length && describing.size < DESCRIBING && queue.length < 8) ahead(later);
    }

    function fire(f) {
        if (shots.length >= MAX_SHOTS) {
            const old = shots.shift();
            world.removeBody(old.body);
            pendingRemovedShots.push(old.id);
        }
        const spec = f.shape === 'box' ? { shape: 'box', half: f.half } : { shape: 'sphere', radius: f.radius };
        const r = spec.half ? Math.hypot(...spec.half) : spec.radius;
        along(f.position, f.velocity, r);
        const body = world[spec.shape === 'box' ? 'addBox' : 'addSphere']({
            ...spec, mass: f.mass ?? 1000, position: f.position, velocity: f.velocity, friction: 0.6, bullet: true,
        });
        shots.push({ id: f.id, body, r });
    }

    /**
     * The host's bodies ({ p, v, r }) the buildings stand woken about: what they reach in the
     * next quarter second wanted, what they may come to in the next few seconds asked for
     * ahead (nearest first), the ground under them. Each step with every such body; one left
     * out is let go.
     */
    function hold(list) {
        holders = list.map((h) => ({ p: h.p.slice(), r: h.r }));
        for (const h of list) along(h.p, h.v, h.r, 0.3, false);
        if (describing.size >= DESCRIBING || queue.length >= 8) return;
        const near = new Map();
        for (const h of list) {
            const sp = Math.hypot(h.v[0], h.v[1], h.v[2]), q = [h.p[0] + h.v[0] * 1.5, h.p[1], h.p[2] + h.v[2] * 1.5];
            for (const g of index.near(q[0], null, q[2], h.r + 30 + sp * 1.5, busy)) {
                near.set(g, Math.min(near.get(g) ?? Infinity, index.nearest(g, q[0], null, q[2])));
            }
        }
        ahead([...near].sort((a, b) => a[1] - b[1]).map(([g]) => g));
    }

    function enforceGlobalBudget() {
        if (globalMaxPieces <= 0) return;
        let total = 0;
        for (const [, W] of woken) total += W.structure.counts.pieces;
        if (total <= globalMaxPieces) return;
        let need = total - globalMaxPieces;
        for (const maxCells of [1, 2, 4, 8]) {
            if (need <= 0) break;
            for (const [g, W] of woken) {
                if (need <= 0) break;
                const ps = W.structure.pieces();
                let extra = droppedByBuilding.get(g);
                for (let i = 0; i < ps.length && need > 0; i += 4) {
                    // (Never one still where it stood: it is the building's face.)
                    if (ps[i + 1] > maxCells || ps[i + 3] < 1) continue;
                    const body = ps[i] | 0;
                    const cs = W.structure.pieceCells(body);
                    if (!extra) droppedByBuilding.set(g, extra = []);
                    for (let k = 0; k < cs.length; k++) extra.push(cs[k]);
                    W.structure.drop(body);
                    need--;
                }
            }
        }
    }

    function checkRestore() {
        for (const [g, W] of woken) {
            if (W.touched || simTime - W.since < 5) continue;
            const b = blds[g];
            let nearby = false;
            for (const c of lastReach.values()) {
                for (let k = 0; k < b.count && !nearby; k++) {
                    nearby = index.dist(b.first + k, c.x / c.count, D[(b.first + k) * MASS_FLOATS + 1] + 1, c.z / c.count) <= REACH_CELL * 1.5;
                }
                if (nearby) break;
            }
            for (const s of shots) {
                if (nearby) break;
                const p = world.pose(s.body), v = world.velocity(s.body);
                if (Math.hypot(v[0], v[1], v[2]) < 0.5) continue;
                nearby = index.nearest(g, p[0], p[1], p[2]) <= 30;
            }
            for (const h of holders) {
                if (nearby) break;
                nearby = index.nearest(g, h.p[0], h.p[1], h.p[2]) <= h.r + REACH_CELL;
            }
            if (nearby) { W.since = simTime - 4; continue; }
            W.structure.destroy();
            woken.delete(g);
            pendingRestored.push(g);
            restoredCount++;
            break;
        }
    }

    /** After the host's world.step of `dt` s: the ground and plans that have come, then the step's bookkeeping. */
    function step(dt = 1 / 60) {
        layTiles();
        for (const s of shots) {
            const v = world.velocity(s.body);
            if (Math.hypot(v[0], v[1], v[2]) > 2) along(world.pose(s.body), v, s.r, 0.3);
        }
        if (!adoptReady() && around.length) aroundNext();
        tick++;
        simTime += dt;
        stepsSince++;
        enforceGlobalBudget();
    }

    /** What happened since the last collect, as destruction.js's snapshot. */
    function collect() {
        const deltas = [];
        const reach = new Map();
        let cellsTotal = 0, standingTotal = 0, looseTotal = 0, dentsTotal = 0;

        for (const [g, W] of woken) {
            const st = W.structure;
            const sc = st.counts;
            cellsTotal += sc.cells; standingTotal += sc.standing; looseTotal += sc.pieces; dentsTotal += sc.dents;
            // Its moved cells written into the picture's rows (m.writeMoved: Structure.writeMoved's
            // answer, binned by REACH_CELL; null while the picture has no rows for it).
            const mvd = m.writeMoved(g, st, REACH_CELL);
            const moved = mvd ? mvd.count : 0;
            const bare = st.bared(), crushed = st.crushed();
            const extraGone = droppedByBuilding.get(g);
            // All its dents (8 floats each: point, reach, way in, depth), when one was taken or
            // deepened this step.
            const dents = sc.dentEdits !== (W.dentEdits ?? 0) ? st.dents() : null;
            W.dentEdits = sc.dentEdits;
            // All its broken panes (8 floats each: centre in its mass's frame, the mass, half),
            // when one was broken this step.
            const panes = W.panes.length !== W.panesSent ? new Float32Array(W.panes) : null;
            W.panesSent = W.panes.length;
            const any = moved || bare.length || crushed.length || extraGone || dents || panes;
            if (!any) continue;
            W.touched = true;

            const bins = moved ? mvd.bins : null;
            for (let k = 0; bins && k < bins.length; k += 6) {
                const rk = key(bins[k], bins[k + 1]);
                let c = reach.get(rk);
                if (!c) reach.set(rk, c = { x: 0, y: 0, z: 0, count: 0, rk });
                c.x += bins[k + 2]; c.y += bins[k + 3]; c.z += bins[k + 4]; c.count += bins[k + 5];
            }
            let gone = crushed;
            if (extraGone) {
                gone = new Int32Array(crushed.length + extraGone.length);
                gone.set(crushed, 0);
                gone.set(extraGone, crushed.length);
            }
            deltas.push({ g, standing: sc.standing, pieces: sc.pieces, moved: mvd, bare, gone, dents, panes });
        }
        droppedByBuilding = new Map();

        // Where the loose pieces are: the buildings they crowd woken, those they near asked
        // for ahead, and the ground under them.
        lastReach = reach;
        const reachCells = [], toWant = new Set(), toAhead = new Set();
        for (const c of reach.values()) {
            const x = c.x / c.count, y = c.y / c.count, z = c.z / c.count;
            requestTiles(x, z, REACH_CELL);
            if (c.count >= 12) for (const g of nearCell(crowdNear, c.rk, REACH_CELL * 0.75)) if (!woken.has(g)) toWant.add(g);
            if (c.count >= 4) {
                reachCells.push(x, y, z, c.count);
                if (describing.size < DESCRIBING) for (const g of nearCell(aheadNear, c.rk, 24)) if (!busy(g)) toAhead.add(g);
            }
        }
        if (toWant.size) want([...toWant]);
        if (toAhead.size) ahead([...toAhead]);

        if (useRestore && Math.floor(tick / 60) !== Math.floor((tick - stepsSince) / 60)) checkRestore();
        stepsSince = 0;

        const shotPoses = new Float32Array(shots.length * 8);
        for (let i = 0; i < shots.length; i++) {
            shotPoses[i * 8] = shots[i].id;
            shotPoses.set(world.pose(shots[i].body), i * 8 + 1);
        }

        const wokenOut = pendingWoken;
        pendingWoken = [];
        const removedShots = pendingRemovedShots;
        pendingRemovedShots = [];
        const restored = pendingRestored;
        pendingRestored = [];
        const wc = world.counts;
        return {
            tick, woken: wokenOut, restored, removedShots, shotPoses, deltas, reach: new Float32Array(reachCells),
            stats: {
                tick, bodies: wc.bodies, awake: wc.awake, stepMs: wc.stepMs,
                cells: cellsTotal, standing: standingTotal, loose: looseTotal, dents: dentsTotal,
                groups: woken.size, restored: restoredCount, shots: shots.length,
                wanted: wanted.size, describing: describing.size, prepared: prepared.size, tilesComing: tilesComing.length,
            },
        };
    }

    /**
     * The nearest standing cell of a woken building along a ray: { g, cell, point, normal,
     * distance, kind, part } or null. `kind` is its member's (structure.js KIND); `part` the
     * surface it is of, as one climbs it: the building's roof, or the rest of it (its walls,
     * slabs and columns, one face of masonry).
     */
    function raycast(origin, dir, max) {
        let best = null, bw = null;
        for (const [g, W] of woken) {
            const h = W.structure.raycast(origin, dir, best ? best.distance : max);
            if (h && (!best || h.distance < best.distance)) { best = { g, ...h }; bw = W; }
        }
        if (best) {
            best.kind = bw.info[INFO_FLOATS * bw.structure.cells[12 * best.cell]];
            best.part = (best.kind === KIND.roof ? 'roof ' : 'body ') + best.g;
        }
        return best;
    }

    /** Building g bears `force` at `point` for `dt` (Structure.press): the cell, or -1. */
    function press(g, point, force, dt) {
        const W = woken.get(g);
        return W ? W.structure.press(point, force, dt) : -1;
    }

    /** Building g is struck at `point` (Structure.strike; `widest` holds it to a breadth): the dent's depth. */
    function strike(g, point, velocity, mass, size, widest) {
        const W = woken.get(g);
        return W ? W.structure.strike(point, velocity, mass, size, widest) : 0;
    }

    /**
     * The pane of glass facade.bk draws on building g's wall where a hit on standing `cell`
     * is (within `slack` m of one), broken out (Structure.open: gone to what meets the wall
     * and to rays; the wall about it whole): its box in its mass's frame and where it is in
     * the world { mass, center, half, at, inward, sill }, or null for none there (a pier, a
     * slab, a wall with no window).
     */
    function breakPane(g, cell, point, slack = 0.35) {
        const W = woken.get(g);
        if (!W || !(cell >= 0)) return null;
        const mi = W.structure.cells[cell * 12];
        const mem = memberOf(W.info, mi);
        if (!mem || mem.kind !== KIND.wall) return null;
        const M = massRecord(D, mem.frame);
        // The hit in the mass's frame (buildings.js: x across, y up from its foot, z out of its front).
        const o = mem.frame * MASS_FLOATS, c = Math.cos(D[o + 3]), s = Math.sin(D[o + 3]);
        const dx = point[0] - D[o], dz = point[2] - D[o + 2];
        const lx = c * dx - s * dz, ly = point[1] - D[o + 1], lz = s * dx + c * dz;
        // Its face, and across it u as facade.bk measures it (interior.js faceFrame).
        const alongX = mem.h[2] < mem.h[0];
        const face = alongX ? (mem.c[2] > 0 ? 0 : 1) : (mem.c[0] > 0 ? 2 : 3);
        const u = [lx + M.hw, M.hw - lx, M.hd - lz, lz + M.hd][face];
        const F = floorsOf(M).find((f) => ly >= f.y0 && ly < f.y1);
        if (!F) return null;
        let best = null, bd = slack;
        for (const p of openingsOf(M, face, F).list) {
            const d = Math.max(p.u0 - u, u - p.u1, p.y0 - ly, ly - p.y1, 0);
            if (d <= bd) { bd = d; best = p; }
        }
        if (!best) return null;
        // Back to the mass's frame: through the wall's thickness and a little past each face.
        const um = (best.u0 + best.u1) / 2, uh = (best.u1 - best.u0) / 2;
        const center = [0, (best.y0 + best.y1) / 2, 0], half = [0, (best.y1 - best.y0) / 2, 0];
        if (alongX) {
            center[0] = face === 0 ? um - M.hw : M.hw - um; half[0] = uh;
            center[2] = mem.c[2]; half[2] = mem.h[2] + 0.05;
        } else {
            center[2] = face === 2 ? M.hd - um : um - M.hd; half[2] = uh;
            center[0] = mem.c[0]; half[0] = mem.h[0] + 0.05;
        }
        // Out of every wall of the mass it is in (a shop's window may span two structural bays,
        // a curtain wall's glass reach the storey above's wall).
        let cut = false;
        const nm = W.info.length / INFO_FLOATS;
        for (let k = 0; k < nm; k++) {
            const mk = memberOf(W.info, k);
            if (mk.kind !== KIND.wall || mk.frame !== mem.frame) continue;
            let apart = false;
            for (let a = 0; a < 3; a++) if (Math.abs(center[a] - mk.c[a]) >= half[a] + mk.h[a]) apart = true;
            if (apart) continue;
            const local = [center[0] - mk.c[0], center[1] - mk.c[1], center[2] - mk.c[2]];
            if (W.structure.open(k, local, half)) cut = true;
        }
        if (!cut) return null;
        W.panes.push(center[0], center[1], center[2], mem.frame, half[0], half[1], half[2], 0);
        W.touched = true;
        // In the world: its middle, the way in through it, and its sill.
        const toWorld = (x, z) => [c * x + s * z, -s * x + c * z];
        const [wx, wz] = toWorld(center[0], center[2]);
        const inn = [[0, -1], [0, 1], [-1, 0], [1, 0]][face];
        const [ix, iz] = toWorld(inn[0], inn[1]);
        return {
            mass: mem.frame, center, half,
            at: [D[o] + wx, D[o + 1] + center[1], D[o + 2] + wz], inward: [ix, 0, iz], sill: D[o + 1] + best.y0,
        };
    }

    function destroy() {
        worker.terminate();
        for (const [, W] of woken) W.structure.destroy();
        woken.clear();
        for (const g of [...proxies.keys()]) dropProxy(g);
        for (const s of shots) world.removeBody(s.body);
        shots.length = 0;
        for (const t of tilesComing) { t.rb.release(); t.buffer.destroy(); }
        tilesComing.length = 0;
        for (const b of tileBodies) world.removeBody(b);
        tileBodies.length = 0;
        tiles.clear();
        tileHeights.clear();
    }

    return {
        want, ahead, rejectWake, hold, fire, step, collect, raycast, press, strike, breakPane, take, destroy, woken, world,
        wakeAll: () => want(blds.map((_, g) => g)),
        whenReady: () => workerReady,
        get tick() { return tick; },
    };
}
