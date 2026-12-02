// lib/city/destruction_sim.js — a city's breakable buildings in a bro.dynamics
// world: wakes a building into its structure (structure.js) when asked, steps
// with the world, holds piece budgets, puts untouched buildings back to sleep,
// and reports each step as a snapshot of compact deltas that destruction.js
// draws. It runs in destruction_worker.js in a world of its own (shots fired
// into it), or on the page in a world the host owns and steps (the host's own
// bodies, a mech or its shells, strike the buildings).
//
// createDestructionSim({ massesData, bFirstCount, chunk, maxPieces,
//   globalMaxPieces, workers, world, ground = true, restore = true })
//   world     the host's world (it steps it); left out, the sim makes and steps its own
//   ground    false: no ground tiles (the host has its own ground)
//   restore   false: a woken building stays woken (else one goes back to sleep once
//             nothing has touched it, no loose piece or shot is near and no body held, hold())
// -> { wake(list), rejectWake(gs), addTiles(list), hold(list), fire(f), step(count),
//      collect() -> { snapshot, transfers }, raycast(origin, dir, max),
//      press(g, point, force, dt), strike(g, point, velocity, mass, size), woken }

import { MASS_FLOATS } from "./buildings.js";
import { buildingDesc, massGroundAt, KIND } from "./structure.js";
import { massRecord, floorsOf, openingsOf } from "./interior.js";

const CELL = 64;
const TILE = 64;
const REACH_CELL = 8;
const MAX_SHOTS = 32;

function hash(a, b = 0) {
    let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
    h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
}

const key = (i, j) => i * 100003 + j;

export function createDestructionSim(m) {
    const D = m.massesData;
    const fc = m.bFirstCount;
    const nb = fc.length >> 1;
    const blds = new Array(nb);
    const count = D.length / MASS_FLOATS;
    const owner = new Int32Array(count).fill(-1);
    for (let bi = 0; bi < nb; bi++) {
        const first = fc[2 * bi], cnt = fc[2 * bi + 1];
        blds[bi] = { first, count: cnt };
        for (let k = 0; k < cnt; k++) owner[first + k] = bi;
    }
    const grid = new Map();
    for (let i = 0; i < count; i++) {
        const o = i * MASS_FLOATS, r = Math.hypot(D[o + 4], D[o + 6]);
        for (let ci = Math.floor((D[o] - r) / CELL); ci <= Math.floor((D[o] + r) / CELL); ci++) {
            for (let cj = Math.floor((D[o + 2] - r) / CELL); cj <= Math.floor((D[o + 2] + r) / CELL); cj++) {
                const k = key(ci, cj);
                let bucket = grid.get(k);
                if (!bucket) grid.set(k, bucket = []);
                bucket.push(i);
            }
        }
    }
    const chunk = m.chunk ?? 3;
    const maxPieces = m.maxPieces ?? 180;
    const globalMaxPieces = m.globalMaxPieces ?? 450;
    const ownsWorld = !m.world;
    const world = m.world ?? bro.dynamics.createWorld({ workers: m.workers ?? 6 });
    const useGround = m.ground !== false;
    const useRestore = m.restore !== false;

    const woken = new Map();
    const tiles = new Set();
    const shots = [];
    let tick = 0, simTime = 0, restoredCount = 0;
    let pendingWoken = [], pendingRemovedShots = [], pendingRestored = [];
    let lastReach = new Map();
    // Requests gathered over the steps since the last collect().
    let reqWake = new Set(), reqTiles = new Map(), droppedByBuilding = new Map(), stepsSince = 0;

    function massDist(i, x, y, z) {
        const o = i * MASS_FLOATS;
        const yaw = D[o + 3], c = Math.cos(yaw), s = Math.sin(yaw);
        const dx = x - D[o], dz = z - D[o + 2];
        const lx = c * dx - s * dz, lz = s * dx + c * dz, ly = y - D[o + 1];
        const top = D[o + 5] + (D[o + 12] > 0.5 ? D[o + 13] : 0);
        const ex = Math.max(0, Math.abs(lx) - D[o + 4]), ez = Math.max(0, Math.abs(lz) - D[o + 6]);
        const ey = Math.max(0, -D[o + 9] - ly, ly - top);
        return Math.hypot(ex, ey, ez);
    }

    function buildingsNear(x, y, z, r) {
        const out = new Set();
        for (let ci = Math.floor((x - r) / CELL); ci <= Math.floor((x + r) / CELL); ci++) {
            for (let cj = Math.floor((z - r) / CELL); cj <= Math.floor((z + r) / CELL); cj++) {
                for (const i of grid.get(key(ci, cj)) ?? []) {
                    const g = owner[i];
                    if (g >= 0 && !woken.has(g) && massDist(i, x, y ?? D[i * MASS_FLOATS + 1] + 1, z) <= r) out.add(g);
                }
            }
        }
        return [...out].sort((a, b) => a - b);
    }

    function requestTiles(x, z, r) {
        if (!useGround) return;
        for (let ti = Math.floor((x - r) / TILE); ti <= Math.floor((x + r) / TILE); ti++) {
            for (let tj = Math.floor((z - r) / TILE); tj <= Math.floor((z + r) / TILE); tj++) {
                const k = key(ti, tj);
                if (!tiles.has(k)) reqTiles.set(k, [ti, tj]);
            }
        }
    }

    function addTiles(list) {
        for (const t of list) {
            const k = key(t.ti, t.tj);
            if (tiles.has(k)) continue;
            tiles.add(k);
            world.addHeightField({
                heights: t.heights, countX: t.countX, countZ: t.countZ,
                scale: [t.step, 1, t.step], minHeight: t.minH, maxHeight: t.maxH,
                position: [t.x0, 0, t.z0], friction: 0.8,
            });
        }
    }

    function wake(list) {
        for (const item of list) {
            const g = item.g;
            if (woken.has(g)) continue;
            const b = blds[g];
            // (Its description built ahead, off the thread, when it was seen coming: destruction.js
            // prefetch.)
            const { S, desc, frameOf, turn, bounds } = item.built ?? buildingDesc(D, b, massGroundAt(D, b, item.massGround));
            const structure = world.addStructure({ ...desc, chunk, maxPieces, ...(m.layers != null ? { layers: m.layers } : {}), ...(m.mask != null ? { mask: m.mask } : {}) });
            const cells = structure.cells, n = cells.length / 12;
            const pieceInit = new Float32Array(n * 12);
            const bodyPos = new Float32Array(n * 3);
            const sphereInit = new Float32Array(n * 4);
            const frameOfCell = new Uint16Array(n);
            let live = 0;
            for (let i = 0; i < n; i++) {
                const c = 12 * i, mm = S.members[cells[c]], f = frameOf.get(mm.frame), F = turn[f];
                const dx = cells[c + 1] - F.x, dz = cells[c + 3] - F.z;
                frameOfCell[i] = f;
                pieceInit.set([F.c * dx - F.s * dz, cells[c + 2] - F.y, F.s * dx + F.c * dz, mm.frame,
                               cells[c + 8], cells[c + 9], cells[c + 10], 0,
                               mm.kind, mm.mat, 0, hash(g * 8191 + cells[c], 77)], c);
                bodyPos[3 * i] = cells[c + 1]; bodyPos[3 * i + 1] = cells[c + 2]; bodyPos[3 * i + 2] = cells[c + 3];
                sphereInit.set([cells[c + 1], cells[c + 2], cells[c + 3], Math.hypot(cells[c + 8], cells[c + 9], cells[c + 10])], 4 * i);
                if (mm.kind !== KIND.foundation) live++;
            }
            const W = { structure, count: n, live, anchored: n - live, since: simTime, touched: false, bounds, members: S.members, cells, panes: [], panesSent: 0 };
            woken.set(g, W);
            pendingWoken.push({ g, count: n, live, turn, bounds: W.bounds, pieceInit, bodyPos, sphereInit, frameOfCell });        }
    }

    function rejectWake(gs) {
        for (const g of gs) {
            const W = woken.get(g);
            if (W) { W.structure.destroy(); woken.delete(g); }
        }
    }

    function fire(f) {
        if (shots.length >= MAX_SHOTS) {
            const old = shots.shift();
            world.removeBody(old.body);
            pendingRemovedShots.push(old.id);
        }
        const spec = f.shape === 'box' ? { shape: 'box', half: f.half } : { shape: 'sphere', radius: f.radius };
        const body = world[spec.shape === 'box' ? 'addBox' : 'addSphere']({
            ...spec, mass: f.mass ?? 1000, position: f.position, velocity: f.velocity, friction: 0.6, bullet: true,
        });
        const r = spec.half ? Math.hypot(...spec.half) : spec.radius;
        shots.push({ id: f.id, body, r });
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
                    nearby = massDist(b.first + k, c.x / c.count, D[(b.first + k) * MASS_FLOATS + 1] + 1, c.z / c.count) <= REACH_CELL * 1.5;
                }
                if (nearby) break;
            }
            for (const s of shots) {
                if (nearby) break;
                const p = world.pose(s.body), v = world.velocity(s.body);
                if (Math.hypot(v[0], v[1], v[2]) < 0.5) continue;
                for (let k = 0; k < b.count && !nearby; k++) nearby = massDist(b.first + k, p[0], p[1], p[2]) <= 30;
            }
            for (const h of holders) {
                if (nearby) break;
                for (let k = 0; k < b.count && !nearby; k++) nearby = massDist(b.first + k, h.p[0], h.p[1], h.p[2]) <= h.r + REACH_CELL;
            }
            if (nearby) { W.since = simTime - 4; continue; }
            W.structure.destroy();
            woken.delete(g);
            pendingRestored.push(g);
            restoredCount++;
            break;
        }
    }

    // The host's bodies the buildings stand woken about ({ p, r }: destruction.js hold()).
    let holders = [];
    function hold(list) { holders = list; }

    /** Wakes what is near a body moving at `v` from `p` (radius r) in the next quarter second. */
    function wakeAlong(p, v, r) {
        const sp = Math.hypot(v[0], v[1], v[2]), T = 0.25 + 3 / 60;
        const steps = Math.max(1, Math.ceil(sp * T / 4));
        for (let k = 0; k <= steps; k++) {
            const t = k / steps * T;
            for (const g of buildingsNear(p[0] + v[0] * t, p[1] + v[1] * t, p[2] + v[2] * t, r + 2)) reqWake.add(g);
        }
        requestTiles(p[0] + v[0] * T * 0.5, p[2] + v[2] * T * 0.5, sp * T * 0.5 + r + 4);
    }

    /** `count` steps; the world is stepped too when the sim owns it (else the host just stepped it). */
    function step(count = 1) {
        for (let it = 0; it < count; it++) {
            for (const s of shots) {
                const v = world.velocity(s.body);
                if (Math.hypot(v[0], v[1], v[2]) > 2) { const p = world.pose(s.body); wakeAlong(p, v, s.r); }
            }
            if (ownsWorld) world.step(1 / 60, 2);
            tick++;
            simTime += 1 / 60;
            stepsSince++;
            enforceGlobalBudget();
        }
    }

    /** What happened since the last collect, as destruction.js's snapshot (and the buffers to transfer). */
    function collect() {
        const deltas = [];
        const transfers = [];
        const reach = new Map();
        let cellsTotal = 0, standingTotal = 0, looseTotal = 0, dentsTotal = 0;

        for (const [g, W] of woken) {
            const st = W.structure;
            const sc = st.counts;
            cellsTotal += sc.cells; standingTotal += sc.standing; looseTotal += sc.pieces; dentsTotal += sc.dents;
            const mvRaw = st.moved(), bareRaw = st.bared(), goneRaw = st.crushed();
            const extraGone = droppedByBuilding.get(g);
            // All its dents (8 floats each: point, reach, way in, depth), when one was taken or
            // deepened this step.
            const dents = sc.dentEdits !== (W.dentEdits ?? 0) ? st.dents() : new Float32Array(0);
            W.dentEdits = sc.dentEdits;
            // All its broken panes (8 floats each: centre in its mass's frame, the mass, half),
            // when one was broken this step.
            const panes = W.panes.length !== W.panesSent ? new Float32Array(W.panes) : new Float32Array(0);
            W.panesSent = W.panes.length;
            const any = mvRaw.length || bareRaw.length || goneRaw.length || extraGone || dents.length || panes.length;
            if (any) W.touched = true;

            for (let k = 0; k < mvRaw.length; k += 8) {
                const x = mvRaw[k + 1], y = mvRaw[k + 2], z = mvRaw[k + 3];
                const rk = key(Math.floor(x / REACH_CELL), Math.floor(z / REACH_CELL));
                let c = reach.get(rk);
                if (!c) reach.set(rk, c = { x: 0, y: 0, z: 0, count: 0 });
                c.x += x; c.y += y; c.z += z; c.count++;
            }

            if (any) {
                if (dents.length) transfers.push(dents.buffer);
                if (panes.length) transfers.push(panes.buffer);
                const mv = mvRaw.length ? new Float32Array(mvRaw) : new Float32Array(0);
                const bare = bareRaw.length ? new Int32Array(bareRaw) : new Int32Array(0);
                const gl = goneRaw.length + (extraGone ? extraGone.length : 0);
                const gone = new Int32Array(gl);
                if (goneRaw.length) gone.set(goneRaw, 0);
                if (extraGone) gone.set(extraGone, goneRaw.length);
                if (mv.byteLength) transfers.push(mv.buffer);
                if (bare.byteLength) transfers.push(bare.buffer);
                if (gone.byteLength) transfers.push(gone.buffer);
                deltas.push({ g, standing: sc.standing, pieces: sc.pieces, mv, bare, gone, dents, panes });
            }
        }
        droppedByBuilding = new Map();

        lastReach = reach;
        const reachCells = [];
        for (const c of reach.values()) {
            const x = c.x / c.count, y = c.y / c.count, z = c.z / c.count;
            requestTiles(x, z, REACH_CELL);
            if (c.count >= 12) {
                for (const g of buildingsNear(x, null, z, REACH_CELL * 0.75)) reqWake.add(g);
            }
            if (c.count >= 4) reachCells.push(x, y, z, c.count);
        }

        if (useRestore && Math.floor(tick / 60) !== Math.floor((tick - stepsSince) / 60)) checkRestore();
        stepsSince = 0;

        const shotPoses = new Float32Array(shots.length * 8);
        for (let i = 0; i < shots.length; i++) {
            const p = world.pose(shots[i].body);
            shotPoses[i * 8] = shots[i].id;
            shotPoses.set(p, i * 8 + 1);
        }
        if (shotPoses.byteLength) transfers.push(shotPoses.buffer);

        const wokenOut = pendingWoken;
        pendingWoken = [];
        for (const w of wokenOut) transfers.push(w.pieceInit.buffer, w.bodyPos.buffer, w.sphereInit.buffer, w.frameOfCell.buffer);
        const removedShots = pendingRemovedShots;
        pendingRemovedShots = [];
        const restored = pendingRestored;
        pendingRestored = [];
        const wc = world.counts;
        const reachArr = new Float32Array(reachCells);
        if (reachArr.byteLength) transfers.push(reachArr.buffer);
        const needWake = [...reqWake], needTiles = [...reqTiles.values()];
        reqWake = new Set(); reqTiles = new Map();

        return {
            snapshot: {
                tick, woken: wokenOut, restored, removedShots, shotPoses, deltas, reach: reachArr, needWake, needTiles,
                stats: {
                    tick, bodies: wc.bodies, awake: wc.awake, stepMs: wc.stepMs,
                    cells: cellsTotal, standing: standingTotal, loose: looseTotal, dents: dentsTotal,
                    groups: woken.size, restored: restoredCount, shots: shots.length,
                },
            },
            transfers,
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
            best.kind = bw.members[bw.cells[12 * best.cell]].kind;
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
        const mi = W.cells[cell * 12];
        const mem = W.members[mi];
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
        W.members.forEach((m, k) => {
            if (m.kind !== KIND.wall || m.frame !== mem.frame) return;
            for (let a = 0; a < 3; a++) if (Math.abs(center[a] - m.c[a]) >= half[a] + m.h[a]) return;
            const local = [center[0] - m.c[0], center[1] - m.c[1], center[2] - m.c[2]];
            if (W.structure.open(k, local, half)) cut = true;
        });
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
        for (const [, W] of woken) W.structure.destroy();
        woken.clear();
        for (const s of shots) world.removeBody(s.body);
        shots.length = 0;
        if (ownsWorld) world.destroy();
    }

    return { wake, rejectWake, addTiles, hold, fire, step, collect, raycast, press, strike, breakPane, wakeAlong, destroy, woken, world, get tick() { return tick; } };
}
