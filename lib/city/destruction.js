// lib/city/destruction.js — a city's buildings made breakable: each one a
// shot comes near is turned into its members (structure.js) and stood in a
// bro.dynamics world inside destruction_worker.js: physics runs off the render
// thread at 60 Hz while destruction.bk draws the cells at 360 Hz via blend
// interpolation, with tight shadow cull bounds over woken buildings only. Given
// `opts.world` (a world the host steps, its own bodies striking the buildings),
// destruction_sim.js runs on this thread in that world instead, the host calling
// afterStep() after each step; its cells are hit by raycast().

import { MASS_FLOATS } from "./buildings.js";
import { facadeSource } from "./building_render.js";
import { createDust } from "../destruct/dust.js";
import { createGrit } from "../destruct/grit.js";
import { createDestructionSim } from "./destruction_sim.js";
import { KIND } from "./structure.js";

const CELL = 64;
const CHUNK = 3;
const CRUSH_DUST = 2;
const DOWN = 0.3;
const MAX_SHOTS = 32;
const SURGE_COUNT = 12, SURGE_HEIGHT = 12, SURGE_SPEED = 16;
const NEAR = 90;
const TILE = 64, TILE_STEP = 4, TILES_AHEAD = 96, TILE_BUDGET_MS = 0.3;
const GROUND_DIM = 512, GROUND_CELL = 4;
const IDLE_CULL = [[0, -10000, 0], [1, -9999, 1]];
const DENTS_EACH = 64, DENT_SLOTS = 8192;
const PANES_EACH = 64, PANE_SLOTS = 4096;

function boxMesh(N, welded = false) {
    let P = [], Nn = [], I = [];
    const faces = [
        [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
        [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
        [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
    ];
    for (const [n, a, b] of faces) {
        const base = P.length / 3;
        for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
            const sa = i / N * 2 - 1, sb = j / N * 2 - 1;
            P.push(0.5 * (n[0] + sa * a[0] + sb * b[0]), 0.5 * (n[1] + sa * a[1] + sb * b[1]), 0.5 * (n[2] + sa * a[2] + sb * b[2]));
            Nn.push(...n);
        }
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
            const k = base + j * (N + 1) + i;
            I.push(k, k + 1, k + N + 2, k, k + N + 2, k + N + 1);
        }
    }
    if (welded) {
        const at = new Map(), P2 = [], N2 = [];
        I = I.map((k) => {
            const key = `${P[3 * k]},${P[3 * k + 1]},${P[3 * k + 2]}`;
            if (!at.has(key)) {
                at.set(key, P2.length / 3);
                P2.push(P[3 * k], P[3 * k + 1], P[3 * k + 2]);
                N2.push(Nn[3 * k], Nn[3 * k + 1], Nn[3 * k + 2]);
            }
            return at.get(key);
        });
        P = P2; Nn = N2;
    }
    return new bro.mesh.Mesh({ positions: new Float32Array(P), normals: new Float32Array(Nn), indices: new Uint32Array(I) });
}

export async function createCityDestruction(scene, city, buildings, opts = {}) {
    const { data: D, count, buildings: blds } = city.masses;
    const groundAt = city.graded;
    const N = opts.capacity ?? 1 << 18, chunk = opts.chunk ?? CHUNK;

    // Spatial index over building masses for O(1) shot-trajectory wake checks.
    const owner = new Int32Array(count).fill(-1);
    const bFirstCount = new Int32Array(blds.length * 2);
    blds.forEach((b, bi) => {
        bFirstCount[2 * bi] = b.first;
        bFirstCount[2 * bi + 1] = b.count;
        for (let k = 0; k < b.count; k++) owner[b.first + k] = bi;
    });
    const grid = new Map();
    const key = (i, j) => i * 100003 + j;
    for (let i = 0; i < count; i++) {
        const o = i * MASS_FLOATS, r = Math.hypot(D[o + 4], D[o + 6]);
        for (let ci = Math.floor((D[o] - r) / CELL); ci <= Math.floor((D[o] + r) / CELL); ci++) {
            for (let cj = Math.floor((D[o + 2] - r) / CELL); cj <= Math.floor((D[o + 2] + r) / CELL); cj++) {
                const k = key(ci, cj);
                if (!grid.has(k)) grid.set(k, []);
                grid.get(k).push(i);
            }
        }
    }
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

    const woken = new Map();
    const wakeSent = new Set();
    const refused = new Map();
    let now = 0;
    function buildingsNear(x, y, z, r) {
        const out = new Set();
        for (let ci = Math.floor((x - r) / CELL); ci <= Math.floor((x + r) / CELL); ci++) {
            for (let cj = Math.floor((z - r) / CELL); cj <= Math.floor((z + r) / CELL); cj++) {
                for (const i of grid.get(key(ci, cj)) ?? []) {
                    const g = owner[i];
                    if (g >= 0 && !woken.has(g) && !wakeSent.has(g) && !(refused.get(g) > now - 10) && massDist(i, x, y ?? D[i * MASS_FLOATS + 1] + 1, z) <= r) out.add(g);
                }
            }
        }
        return [...out].sort((a, b) => a - b);
    }

    // Ground tiles sampled on this thread (city.graded) and laid in the world once each. A
    // tile is some 300 samples, a millisecond or two (many more while the sampling is still
    // interpreted), so the tiles about what is coming (a shot's way, a building described
    // ahead or woken) are sampled ahead, a few rows a frame (fillTiles), and one the world
    // asks for is most often made by then.
    const TILE_N = TILE / TILE_STEP;
    const tilesSent = new Set(), tilesAhead = new Map(), tileQueue = [];
    function newTile(ti, tj) {
        return { ti, tj, x0: ti * TILE, z0: tj * TILE, step: TILE_STEP, countX: TILE_N + 1, countZ: TILE_N + 1,
                 minH: -100, maxH: 500, heights: new Float32Array((TILE_N + 1) * (TILE_N + 1)), rows: 0 };
    }
    function sampleRow(t) {
        const j = t.rows++;
        for (let i = 0; i <= TILE_N; i++) t.heights[j * (TILE_N + 1) + i] = groundAt(t.x0 + i * TILE_STEP, t.z0 + j * TILE_STEP);
    }
    function collectTile(ti, tj, out) {
        const k = key(ti, tj);
        if (tilesSent.has(k)) return;
        tilesSent.add(k);
        const t = tilesAhead.get(k) ?? newTile(ti, tj);
        tilesAhead.delete(k);
        while (t.rows <= TILE_N) sampleRow(t);
        delete t.rows;
        out.push(t);
    }
    function queueTilesAbout(x, z, r) {
        if (!sendTiles) return;
        for (let ti = Math.floor((x - r) / TILE); ti <= Math.floor((x + r) / TILE); ti++) {
            for (let tj = Math.floor((z - r) / TILE); tj <= Math.floor((z + r) / TILE); tj++) {
                const k = key(ti, tj);
                if (tilesSent.has(k) || tilesAhead.has(k) || tilesAhead.size >= TILES_AHEAD) continue;
                tilesAhead.set(k, newTile(ti, tj));
                tileQueue.push(k);
            }
        }
    }
    function fillTiles(budgetMs) {
        const t0 = perf.now();
        while (tileQueue.length && perf.now() - t0 < budgetMs) {
            const t = tilesAhead.get(tileQueue[0]);
            if (!t || t.rows > TILE_N) { tileQueue.shift(); continue; }
            sampleRow(t);
        }
    }
    function collectTilesAbout(x, z, r, out) {
        for (let ti = Math.floor((x - r) / TILE); ti <= Math.floor((x + r) / TILE); ti++) {
            for (let tj = Math.floor((z - r) / TILE); tj <= Math.floor((z + r) / TILE); tj++) collectTile(ti, tj, out);
        }
    }

    // Drawing buffers for destruction.bk.
    const src = opts.src ?? require('fs').readFileSync(bro.resolvePath('/lib/city/destruction.bk'), 'utf8');
    const SLACK = 1 << 12;
    const cellNode = (name, cut, casts = false) => scene.createInstancedMesh({
        name, mesh: boxMesh(cut, casts), capacity: N, instances: new Float32Array(0),
        color: [1, 1, 1], castsShadow: casts, shadowOnly: casts, receivesShadow: true,
    });
    const node = cellNode('city_pieces', 2), farNode = cellNode('city_pieces_far', 1), castNode = cellNode('city_pieces_cast', 2, true);
    const nodes = [node, farNode, castNode];
    let near = opts.near ?? NEAR;
    const pieceRows = new Float32Array(N * 12), bodyRows = new Float32Array(N * 20), sphereRows = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) { sphereRows[4 * i + 1] = -1e5; bodyRows[20 * i + 15] = 1; bodyRows[20 * i + 19] = 1; }
    const pieceBuf = bro.kernel.createBuffer(pieceRows.byteLength), bodyBuf = bro.kernel.createBuffer(bodyRows.byteLength);
    const sphereBuf = bro.kernel.createBuffer(sphereRows);
    pieceBuf.write(pieceRows); bodyBuf.write(bodyRows);
    const spheres = () => {
        node.setInstanceCullSpheres(sphereBuf, { maxDistance: near }); farNode.setInstanceCullSpheres(sphereBuf, { minDistance: near });
        castNode.setInstanceCullSpheres(sphereBuf);
    };
    // The dents each building has taken (the structure's dents()), which bend its cells'
    // faces smoothly: DENTS_EACH slots a building, taken at its first dent; per mass, where
    // its building's are and how many (dent_head: first, count).
    const dentRows = new Float32Array(DENT_SLOTS * 8), dentHead = new Float32Array(count * 4);
    const dentBuf = bro.kernel.createBuffer(dentRows), dentHeadBuf = bro.kernel.createBuffer(dentHead);
    const dentFree = [];
    for (let i = DENT_SLOTS / DENTS_EACH - 1; i >= 0; i--) dentFree.push(i * DENTS_EACH);
    let dentsDirty = false;
    function setDentHead(g, first, n) {
        const b = blds[g];
        for (let k = 0; k < b.count; k++) { dentHead[4 * (b.first + k)] = first; dentHead[4 * (b.first + k) + 1] = n; }
        dentsDirty = true;
    }
    // (`ds`: all the building's dents now; they replace what it had.)
    function setDents(W, g, ds) {
        if (W.dentFirst == null) {
            if (!dentFree.length) return;
            W.dentFirst = dentFree.pop();
        }
        // Its rooms, built behind its walls where they stood, go as a broken building's do
        // once a wall is pushed in past them; and its enclosure comes in from the faces
        // dented, so they are lit as outdoors.
        for (let k = 0; k + 8 <= ds.length; k += 8) {
            if (ds[k + 7] > 0.2) opts.interiors?.release?.(g, true);
            opts.interiors?.dent?.(g, ds[k], ds[k + 2], ds[k + 3], ds[k + 7]);
        }
        // More than it has slots for (a blow punched on through member after member): the
        // ones that move the most of it, depth times reach², since a small one missed
        // only roughens a face where a large one missed would step it.
        let order = Array.from({ length: ds.length / 8 }, (_, i) => i);
        if (order.length > DENTS_EACH) {
            order.sort((a, b) => ds[8 * b + 7] * ds[8 * b + 3] ** 2 - ds[8 * a + 7] * ds[8 * a + 3] ** 2);
            order = order.slice(0, DENTS_EACH);
        }
        order.forEach((i, k) => dentRows.set(ds.subarray(8 * i, 8 * i + 8), 8 * (W.dentFirst + k)));
        W.dents = order.length;
        setDentHead(g, W.dentFirst, W.dents);
    }
    function dropDents(W, g) {
        if (W.dentFirst == null) return;
        dentFree.push(W.dentFirst);
        W.dentFirst = null;
        setDentHead(g, 0, 0);
    }
    // The panes of glass broken out of each building's walls (the sim's breakPane): their
    // boxes in their masses' frames, PANES_EACH slots a building taken at its first; per mass,
    // where its building's are (pane_head: first, count). Its walls are not drawn in them.
    const paneRows = new Float32Array(PANE_SLOTS * 8), paneHead = new Float32Array(count * 4);
    const paneBuf = bro.kernel.createBuffer(paneRows), paneHeadBuf = bro.kernel.createBuffer(paneHead);
    const paneFree = [];
    for (let i = PANE_SLOTS / PANES_EACH - 1; i >= 0; i--) paneFree.push(i * PANES_EACH);
    let panesDirty = false;
    function setPanes(W, g, ps) {
        if (W.paneFirst == null) {
            if (!paneFree.length) return;
            W.paneFirst = paneFree.pop();
        }
        // (More than it has slots for: the latest.)
        const n = Math.min(ps.length / 8, PANES_EACH);
        paneRows.set(ps.subarray(ps.length - 8 * n), 8 * W.paneFirst);
        const b = blds[g];
        for (let k = 0; k < b.count; k++) { paneHead[4 * (b.first + k)] = W.paneFirst; paneHead[4 * (b.first + k) + 1] = n; }
        panesDirty = true;
        // (Its rooms' glass out of them too.)
        opts.interiors?.panes?.(g, ps);
    }
    function dropPanes(W, g) {
        if (W.paneFirst == null) return;
        paneFree.push(W.paneFirst);
        W.paneFirst = null;
        const b = blds[g];
        for (let k = 0; k < b.count; k++) paneHead[4 * (b.first + k) + 1] = 0;
        panesDirty = true;
        opts.interiors?.panes?.(g, new Float32Array(0));
    }
    // Where the eye is (setEye), and whether it is inside a standing building's mass.
    let eye = null, cutOn = false;
    function eyeInside() {
        if (!eye) return false;
        for (const [g] of woken) {
            const b = blds[g];
            for (let k = 0; k < b.count; k++) {
                const o = (b.first + k) * MASS_FLOATS, c = Math.cos(D[o + 3]), s = Math.sin(D[o + 3]);
                const dx = eye[0] - D[o], dz = eye[2] - D[o + 2], ly = eye[1] - D[o + 1];
                const lx = c * dx - s * dz, lz = s * dx + c * dz;
                if (Math.abs(lx) < D[o + 4] && Math.abs(lz) < D[o + 6] && ly > 0 && ly < D[o + 5]) return true;
            }
        }
        return false;
    }
    const closed = opts.interiors?.addWalls ? null : bro.kernel.createBuffer(16);
    for (const nd of nodes) {
        nd.setCullBounds(IDLE_CULL[0], IDLE_CULL[1]);
        await nd.setShaderAsync({ module: src, file: 'lib/city/destruction.bk', modules: { facade: facadeSource() },
                                  uniforms: { night: 0, room_day: 60, room_night: 5, debug: 0, blend: 1, base: 0, chunk } });
        nd.setShaderBuffer('dents', dentBuf);
        nd.setShaderBuffer('dent_head', dentHeadBuf);
        nd.setShaderBuffer('panes', paneBuf);
        nd.setShaderBuffer('pane_head', paneHeadBuf);
        nd.setShaderBuffer('masses', buildings.masses);
        if (closed) nd.setShaderBuffer('open_state', closed);
        else opts.interiors.addWalls(nd);
        nd.setShaderBuffer('pieces', pieceBuf);
        nd.setShaderBuffer('bodies', bodyBuf);
        nd.hookStill = true;
        nd.setInstanceCount(0);
    }
    spheres();

    let cullMin = [Infinity, Infinity, Infinity], cullMax = [-Infinity, -Infinity, -Infinity], cullDirty = false;
    function expandCull(x0, y0, z0, x1, y1, z1) {
        if (x0 < cullMin[0]) { cullMin[0] = x0; cullDirty = true; }
        if (y0 < cullMin[1]) { cullMin[1] = y0; cullDirty = true; }
        if (z0 < cullMin[2]) { cullMin[2] = z0; cullDirty = true; }
        if (x1 > cullMax[0]) { cullMax[0] = x1; cullDirty = true; }
        if (y1 > cullMax[1]) { cullMax[1] = y1; cullDirty = true; }
        if (z1 > cullMax[2]) { cullMax[2] = z1; cullDirty = true; }
    }
    function recomputeCull() {
        cullMin = [Infinity, Infinity, Infinity]; cullMax = [-Infinity, -Infinity, -Infinity];
        for (const [, W] of woken) {
            const b = W.bounds;
            expandCull(b[0] - 12, b[1] - 12, b[2] - 12, b[3] + 12, b[4] + 12, b[5] + 12);
        }
        cullDirty = true;
    }
    function applyCull() {
        if (!cullDirty) return;
        cullDirty = false;
        if (!woken.size) {
            for (const nd of nodes) nd.setCullBounds(IDLE_CULL[0], IDLE_CULL[1]);
        } else {
            for (const nd of nodes) nd.setCullBounds(cullMin, cullMax);
        }
    }

    let top = 0, drawn = 0;
    const free = [];
    function takeRows(len) {
        const f = free.findIndex((s) => s[1] >= len);
        if (f >= 0) {
            const s = free[f], at = s[0];
            if (s[1] === len) free.splice(f, 1); else { s[0] += len; s[1] -= len; }
            return at;
        }
        if (top + len > N) return -1;
        top += len;
        return top - len;
    }

    const dirtyPiece = [], dirtyBody = [];
    function touch(list, a, b) {
        if (b <= a) return;
        for (let i = 0; i < list.length; i++) {
            const iv = list[i];
            if (a <= iv[1] + 256 && b + 256 >= iv[0]) {
                iv[0] = Math.min(iv[0], a); iv[1] = Math.max(iv[1], b);
                return;
            }
        }
        list.push([a, b]);
    }
    function send() {
        if (dentsDirty) {
            dentsDirty = false;
            dentBuf.write(dentRows);
            dentHeadBuf.write(dentHead);
            for (const nd of nodes) { nd.setShaderBuffer('dents', dentBuf); nd.setShaderBuffer('dent_head', dentHeadBuf); }
        }
        // (Cut by the alpha cutoff, which costs the draw its early depth test: only while a pane
        // is out or the eye is in a building, where the windows' inner faces are cut to see out.
        // The interiors set it too as they open, and with them it is left on.)
        const cut = paneFree.length < PANE_SLOTS / PANES_EACH || eyeInside();
        if (cut) {
            for (const nd of nodes) if (!(nd.alphaCutoff >= 0.5)) nd.alphaCutoff = 0.5;
            cutOn = true;
        } else if (cutOn && closed) {
            for (const nd of nodes) nd.alphaCutoff = 0;
            cutOn = false;
        }
        if (panesDirty) {
            panesDirty = false;
            paneBuf.write(paneRows);
            paneHeadBuf.write(paneHead);
            for (const nd of nodes) { nd.setShaderBuffer('panes', paneBuf); nd.setShaderBuffer('pane_head', paneHeadBuf); }
        }
        if (!dirtyPiece.length && !dirtyBody.length) { applyCull(); return; }
        for (const [a, b] of dirtyPiece) pieceBuf.write(pieceRows.subarray(12 * a, 12 * b), 48 * a);
        for (const [a, b] of dirtyBody) {
            bodyBuf.write(bodyRows.subarray(20 * a, 20 * b), 80 * a);
            sphereBuf.write(sphereRows.subarray(4 * a, 4 * b), 16 * a);
        }
        dirtyPiece.length = 0; dirtyBody.length = 0;
        applyCull();
        for (const nd of nodes) { nd.setShaderBuffer('pieces', pieceBuf); nd.setShaderBuffer('bodies', bodyBuf); }
        spheres();
        const c = Math.min(N, Math.ceil(top / SLACK) * SLACK);
        if (c !== drawn) { drawn = c; for (const nd of nodes) nd.setInstanceCount(c); }
    }

    const dust = createDust(scene, { groundAt });
    const grit = await createGrit(scene);
    let ground = null;
    function gritGround(x, z) {
        if (ground || typeof opts.heights !== 'function') return;
        const origin = [x, groundAt(x, z), z], buffer = bro.kernel.createBuffer(4 * GROUND_DIM * GROUND_DIM);
        opts.heights(buffer, { origin, dim: GROUND_DIM, cell: GROUND_CELL });
        ground = { buffer, origin, dim: GROUND_DIM, cell: GROUND_CELL };
    }

    // The physics: a worker with a world of its own, or (opts.world) the sim on this
    // thread in the host's world, which the host steps and then calls afterStep().
    const init = {
        massesData: new Float32Array(D),
        bFirstCount,
        chunk,
        maxPieces: opts.maxPieces ?? 180,
        globalMaxPieces: opts.globalMaxPieces ?? 450,
        workers: opts.workers ?? 6,
    };
    // (In the host's world the ground is the host's own unless opts.ground: then tiles of the
    // graded ground are laid in it about what is held and what is woken.)
    const local = opts.world
        ? createDestructionSim({ ...init, world: opts.world, ground: !!opts.ground, restore: opts.restore ?? false, layers: opts.layers, mask: opts.mask })
        : null;
    const sendTiles = !local || !!opts.ground;
    let worker = null, post;
    if (local) {
        post = (m) => {
            if (sendTiles && m.tiles && m.tiles.length) local.addTiles(m.tiles);
            if (m.hold) local.hold(m.hold);
            if (m.wake && m.wake.length) local.wake(m.wake);
            if (m.rejectWake) local.rejectWake(m.rejectWake);
            if (m.fire) local.fire(m.fire);
        };
    } else {
        worker = new Worker(new URL('./destruction_worker.js', import.meta.url), { type: 'module' });
        worker.onerror = (e) => console.error('destruction worker: ' + (e.message ?? e));
        post = (m, transfers) => worker.postMessage(m, transfers);
        const readyPromise = new Promise((resolve) => {
            worker.onmessage = (ev) => {
                if (ev.data.ready) { resolve(); return; }
                if (ev.data.snapshot) onSnapshot(ev.data.snapshot);
            };
        });
        worker.postMessage({ init }, [init.massesData.buffer, bFirstCount.buffer]);
        await readyPromise;
    }

    const enclosed = new Set();
    const shots = new Map();
    let nextShotId = 1;
    const shotList = [];
    let tick = 0, clock = 0, workerBusy = false;
    let lastSnapAt = now, snapInterval = 1 / 60, gritAcc = 0;
    let cachedStats = { bodies: 0, awake: 0, stepMs: 0, cells: 0, standing: 0, loose: 0, groups: 0, restored: 0, shots: 0 };
    let waitTarget = 0, waitResolve = null;

    function massGroundOf(g, tileList) {
        const b = blds[g], mg = new Float32Array(b.count);
        for (let k = 0; k < b.count; k++) {
            const m = (b.first + k) * MASS_FLOATS;
            mg[k] = groundAt(D[m], D[m + 2]);
            if (tileList) collectTilesAbout(D[m], D[m + 2], Math.hypot(D[m + 4], D[m + 6]) + TILE / 2, tileList);
        }
        return mg;
    }

    function buildWakePayload(ids, wakeList, tileList) {
        for (const g of ids) {
            if (woken.has(g) || wakeSent.has(g) || refused.get(g) > now - 10) continue;
            wakeSent.add(g);
            const item = { g, massGround: massGroundOf(g, tileList) };
            // (Described ahead, off the thread: only stood in the world now.)
            if (described.has(g)) { item.built = described.get(g); described.delete(g); }
            wakeList.push(item);
        }
    }

    // In the host's world, buildings coming near what is held are described ahead in a worker
    // (desc_worker.js), so waking one costs the page only standing it up.
    const DESCRIBED_MAX = 48, DESCRIBING_MAX = 4;
    const described = new Map(), describing = new Set();
    let descWorker = null;
    if (local) {
        descWorker = new Worker(new URL('./desc_worker.js', import.meta.url), { type: 'module' });
        descWorker.onerror = (e) => console.error('desc worker: ' + (e.message ?? e));
        descWorker.onmessage = (ev) => {
            const { g, built } = ev.data;
            describing.delete(g);
            if (woken.has(g) || wakeSent.has(g)) return;
            described.set(g, built);
            while (described.size > DESCRIBED_MAX) described.delete(described.keys().next().value);
        };
        const md = new Float32Array(D), fc = new Int32Array(bFirstCount);
        descWorker.postMessage({ init: { massesData: md, bFirstCount: fc, chunk } }, [md.buffer, fc.buffer]);
    }
    function prefetch(gs) {
        if (!descWorker) return;
        const build = [];
        for (const g of gs) {
            if (describing.size + build.length >= DESCRIBING_MAX) break;
            if (woken.has(g) || wakeSent.has(g) || described.has(g) || describing.has(g)) continue;
            describing.add(g);
            build.push({ g, massGround: massGroundOf(g, null) });
            // (Its ground too, as its waking lays it: massGroundOf's tiles.)
            const b = blds[g];
            for (let k = 0; k < b.count; k++) {
                const o = (b.first + k) * MASS_FLOATS;
                queueTilesAbout(D[o], D[o + 2], Math.hypot(D[o + 4], D[o + 6]) + TILE / 2);
            }
        }
        if (build.length) descWorker.postMessage({ build }, build.map((r) => r.massGround.buffer));
    }
    // A shot's way over its next two seconds, falling: the buildings it comes to, described
    // ahead in the order it reaches them (the first it strikes is woken when it is a quarter
    // second off, by then most often described).
    function prefetchAlong(p, v, r) {
        const sp = Math.hypot(v[0], v[1], v[2]), T = 2, steps = Math.min(200, Math.max(1, Math.ceil(sp * T / 4)));
        const ahead = [], seen = new Set();
        for (let k = 0; k <= steps; k++) {
            const t = k / steps * T, x = p[0] + v[0] * t, z = p[2] + v[2] * t;
            for (const g of buildingsNear(x, p[1] + v[1] * t - 4.905 * t * t, z, r + 2)) {
                if (!seen.has(g)) { seen.add(g); ahead.push(g); }
            }
            // (The ground under its way, as the sim asks for it while it flies.)
            queueTilesAbout(x, z, r + 20);
        }
        prefetch(ahead);
    }

    function postExtras(wakeList, tileList) {
        if (!wakeList.length && !tileList.length) return;
        const transfers = [];
        for (const w of wakeList) transfers.push(w.massGround.buffer);
        for (const t of tileList) transfers.push(t.heights.buffer);
        post({ tiles: tileList, wake: wakeList }, transfers);
    }

    function applyWoken(item, rejectList) {
        const g = item.g;
        wakeSent.delete(g);
        if (woken.has(g)) return;
        const n = item.count, first = takeRows(n);
        if (first < 0) {
            refused.set(g, now);
            rejectList.push(g);
            console.warn(`destruction: no room for building ${g}: it stays whole`);
            return;
        }
        // (Copied whole: a loop over its cells here runs interpreted at a session's first
        // wakes, some 10 µs a cell.)
        pieceRows.set(item.pieceInit, 12 * first);
        sphereRows.set(item.sphereInit, 4 * first);
        bodyRows.set(item.bodyRows, 20 * first);
        touch(dirtyPiece, first, first + n);
        touch(dirtyBody, first, first + n);
        const W = {
            first, count: n, live: item.live, standing: item.live + (n - item.live), loose: 0,
            turn: item.turn, frameOfCell: item.frameOfCell, touched: false, bounds: item.bounds,
            prevMoved: new Uint32Array(0),
        };
        woken.set(g, W);
        const b = item.bounds;
        // What its falling pieces can come to, described ahead, nearest first, and the ground
        // they fall on.
        {
            const cx = (b[0] + b[3]) / 2, cz = (b[2] + b[5]) / 2, reach = Math.hypot(b[3] - b[0], b[5] - b[2]) / 2 + 25;
            const dist = (h) => { const o = blds[h].first * MASS_FLOATS; return Math.hypot(D[o] - cx, D[o + 2] - cz); };
            if (descWorker) prefetch(buildingsNear(cx, null, cz, reach).sort((p, q) => dist(p) - dist(q)));
            queueTilesAbout(cx, cz, reach);
        }
        expandCull(b[0] - 12, b[1] - 12, b[2] - 12, b[3] + 12, b[4] + 12, b[5] + 12);
        gritGround(item.turn[0].x, item.turn[0].z);
        const bld = blds[g], ids = [];
        for (let k = 0; k < bld.count; k++) ids.push(bld.first + k);
        buildings.hide(ids);
        if (opts.interiors?.enclose(g)) { enclosed.add(g); opts.interiors.hold?.(g); }
        else opts.interiors?.forget(g);
    }

    function applyRestored(g) {
        const W = woken.get(g);
        if (!W) return;
        pieceRows.fill(0, 12 * W.first, 12 * (W.first + W.count));
        for (let i = W.first; i < W.first + W.count; i++) sphereRows[4 * i + 1] = -1e5;
        touch(dirtyPiece, W.first, W.first + W.count);
        touch(dirtyBody, W.first, W.first + W.count);
        free.push([W.first, W.count]);
        dropDents(W, g);
        dropPanes(W, g);
        const bld = blds[g], ids = [];
        for (let k = 0; k < bld.count; k++) ids.push(bld.first + k);
        buildings.show(ids);
        if (enclosed.delete(g)) { opts.interiors.unenclose(g); opts.interiors.release?.(g); }
        woken.delete(g);
        recomputeCull();
    }

    function onSnapshot(snap) {
        workerBusy = false;
        const dtSnap = now - lastSnapAt;
        if (dtSnap > 1 / 180 && dtSnap < 0.1) snapInterval = snapInterval * 0.7 + dtSnap * 0.3;
        lastSnapAt = now;
        tick = snap.tick;
        cachedStats = snap.stats;

        const rejectList = [];
        for (const w of snap.woken) applyWoken(w, rejectList);
        if (rejectList.length) post({ rejectWake: rejectList });
        for (const g of snap.restored) applyRestored(g);

        for (const id of snap.removedShots) {
            const s = shots.get(id);
            if (s) { s.node.destroy(); shots.delete(id); }
            const idx = shotList.indexOf(id);
            if (idx >= 0) shotList.splice(idx, 1);
        }
        const sp = snap.shotPoses;
        for (let i = 0; i < sp.length; i += 8) {
            const s = shots.get(sp[i] | 0);
            if (!s) continue;
            s.prevP[0] = s.currP[0]; s.prevP[1] = s.currP[1]; s.prevP[2] = s.currP[2];
            s.prevQ[0] = s.currQ[0]; s.prevQ[1] = s.currQ[1]; s.prevQ[2] = s.currQ[2]; s.prevQ[3] = s.currQ[3];
            s.currP[0] = sp[i + 1]; s.currP[1] = sp[i + 2]; s.currP[2] = sp[i + 3];
            s.currQ[0] = sp[i + 4]; s.currQ[1] = sp[i + 5]; s.currQ[2] = sp[i + 6]; s.currQ[3] = sp[i + 7];
        }

        const touchedBuildings = new Set();
        for (const d of snap.deltas) {
            const W = woken.get(d.g);
            if (!W) continue;
            touchedBuildings.add(d.g);
            W.standing = d.standing;
            W.loose = d.pieces;
            W.touched = true;
            if (d.dents?.length) setDents(W, d.g, d.dents);
            if (d.panes?.length) setPanes(W, d.g, d.panes);
            const first = W.first;
            let lo = N, hi = 0;

            // Freeze previous-step moved cells so any cell that went to sleep won't oscillate.
            const prev = W.prevMoved;
            for (let i = 0; i < prev.length; i++) {
                const k = prev[i], r = 20 * k;
                bodyRows[r + 8] = bodyRows[r + 4]; bodyRows[r + 9] = bodyRows[r + 5]; bodyRows[r + 10] = bodyRows[r + 6];
                bodyRows[r + 16] = bodyRows[r + 12]; bodyRows[r + 17] = bodyRows[r + 13]; bodyRows[r + 18] = bodyRows[r + 14]; bodyRows[r + 19] = bodyRows[r + 15];
                if (k < lo) lo = k;
                if (k >= hi) hi = k + 1;
            }

            const mv = d.mv;
            const nextMoved = new Uint32Array(mv.length / 8);
            for (let m = 0, mi = 0; m < mv.length; m += 8, mi++) {
                const cell = mv[m] | 0, k = first + cell, r = 20 * k, F = W.turn[W.frameOfCell[cell]];
                nextMoved[mi] = k;
                const x = mv[m + 1], y = mv[m + 2], z = mv[m + 3];
                bodyRows[r + 4] = x; bodyRows[r + 5] = y; bodyRows[r + 6] = z;
                const qx = mv[m + 4], qy = mv[m + 5], qz = mv[m + 6], qw = mv[m + 7];
                bodyRows[r + 12] = qx * F.qw + qz * F.qy; bodyRows[r + 13] = qy * F.qw - qw * F.qy;
                bodyRows[r + 14] = qz * F.qw - qx * F.qy; bodyRows[r + 15] = qw * F.qw + qy * F.qy;
                sphereRows[4 * k] = x; sphereRows[4 * k + 1] = y; sphereRows[4 * k + 2] = z;
                const wb = W.bounds;
                if (x >= wb[0] - 80 && x <= wb[3] + 80 && z >= wb[2] - 80 && z <= wb[5] + 80) {
                    expandCull(x - 8, y - 8, z - 8, x + 8, y + 8, z + 8);
                }
                if (k < lo) lo = k;
                if (k >= hi) hi = k + 1;
            }
            W.prevMoved = nextMoved;

            const bare = d.bare;
            for (let m = 0; m < bare.length; m += 2) {
                const k = first + bare[m];
                bodyRows[20 * k + 3] = bare[m + 1];
                if (k < lo) lo = k;
                if (k >= hi) hi = k + 1;
            }
            const gone = d.gone;
            for (let m = 0; m < gone.length; m++) {
                const k = first + gone[m], r = 20 * k;
                dust.add({ p: [bodyRows[r + 4], bodyRows[r + 5], bodyRows[r + 6]], r: 3, n: CRUSH_DUST, v: [0, 0.8, 0] });
                pieceRows[12 * k + 4] = 0; sphereRows[4 * k + 1] = -1e5;
                touch(dirtyPiece, k, k + 1);
                if (k < lo) lo = k;
                if (k >= hi) hi = k + 1;
            }
            if (hi > lo) touch(dirtyBody, lo, hi);
        }

        // Freeze prevMoved for buildings that became completely still on this step.
        for (const [g, W] of woken) {
            if (touchedBuildings.has(g) || !W.prevMoved.length) continue;
            let lo = N, hi = 0;
            for (let i = 0; i < W.prevMoved.length; i++) {
                const k = W.prevMoved[i], r = 20 * k;
                bodyRows[r + 8] = bodyRows[r + 4]; bodyRows[r + 9] = bodyRows[r + 5]; bodyRows[r + 10] = bodyRows[r + 6];
                bodyRows[r + 16] = bodyRows[r + 12]; bodyRows[r + 17] = bodyRows[r + 13]; bodyRows[r + 18] = bodyRows[r + 14]; bodyRows[r + 19] = bodyRows[r + 15];
                if (k < lo) lo = k;
                if (k >= hi) hi = k + 1;
            }
            W.prevMoved = new Uint32Array(0);
            if (hi > lo) touch(dirtyBody, lo, hi);
        }

        // Dust from active reach summary.
        const rArr = snap.reach;
        if (tick % 6 === 0 && rArr.length) {
            let sx = 0, sz = 0, sn = 0;
            for (let i = 0; i < rArr.length; i += 4) {
                const x = rArr[i], y = rArr[i + 1], z = rArr[i + 2], cnt = rArr[i + 3];
                dust.add({ p: [x, y, z], r: 3, n: cnt * 0.1, v: [0, 0.5, 0] });
                sx += x * cnt; sz += z * cnt; sn += cnt;
            }
            if (sn) {
                for (let i = 0; i < rArr.length; i += 4) {
                    const cnt = rArr[i + 3];
                    if (cnt < SURGE_COUNT) continue;
                    const x = rArr[i], y = rArr[i + 1], z = rArr[i + 2], gg = groundAt(x, z);
                    if (y - gg > SURGE_HEIGHT) continue;
                    let dx = x - sx / sn, dz = z - sz / sn;
                    const dd = Math.hypot(dx, dz);
                    if (dd < 1) { const a = Math.random() * 6.283; dx = Math.cos(a); dz = Math.sin(a); } else { dx /= dd; dz /= dd; }
                    dust.add({ p: [x + dx * 4, gg + 2.5, z + dz * 4], r: 4, n: cnt * 0.08, v: [dx * SURGE_SPEED, 0, dz * SURGE_SPEED] });
                }
            }
        }

        // What the falling pieces come near, described ahead of their waking it (at 12 pieces in
        // a cell, the sim's collect).
        if (descWorker && rArr.length && describing.size < DESCRIBING_MAX) {
            const ahead = [];
            for (let i = 0; i < rArr.length; i += 4) ahead.push(...buildingsNear(rArr[i], null, rArr[i + 2], 24));
            prefetch(ahead);
        }
        const wakeList = [], tileList = [];
        if (snap.needWake.length) buildWakePayload(snap.needWake, wakeList, tileList);
        for (const [ti, tj] of snap.needTiles) collectTile(ti, tj, tileList);
        postExtras(wakeList, tileList);

        send();
        if (top && ground && gritAcc > 0) {
            grit.update({ rows: bodyBuf, built: sphereBuf, pieces: sphereBuf, na: drawn, nb: 0, units: N,
                          dt: gritAcc, blend: 1, span: 1 / 60, ground, eye: opts.eye?.() });
            gritAcc = 0;
        }

        // (In the host's world the host's steps bring the tick on; the worker is asked for each.)
        if (waitResolve) {
            if (tick < waitTarget && (woken.size || wakeSent.size || shots.size)) {
                if (worker) { workerBusy = true; worker.postMessage({ step: { count: 1 } }); }
            } else {
                const r = waitResolve; waitResolve = null; r();
            }
        }
    }

    function fire(o) {
        const spec = o.shape === 'box'
            ? { shape: 'box', half: o.halfExtents.slice() }
            : { shape: 'sphere', radius: o.radius ?? 1 };
        const r = spec.half ? Math.hypot(...spec.half) : spec.radius;
        const p = o.position, v = o.velocity, T = 0.3;
        const sp = Math.hypot(v[0], v[1], v[2]), steps = Math.max(1, Math.ceil(sp * T / 4));
        const wakeIds = new Set();
        for (let k = 0; k <= steps; k++) {
            const t = k / steps * T;
            for (const g of buildingsNear(p[0] + v[0] * t, p[1] + v[1] * t, p[2] + v[2] * t, r + 2)) wakeIds.add(g);
        }
        const wakeList = [], tileList = [];
        buildWakePayload([...wakeIds], wakeList, tileList);
        collectTilesAbout(p[0] + v[0] * T * 0.5, p[2] + v[2] * T * 0.5, sp * T * 0.5 + r + TILE_STEP, tileList);
        postExtras(wakeList, tileList);
        prefetchAlong(p, v, r);

        if (shotList.length >= MAX_SHOTS) {
            const oldId = shotList.shift();
            const old = shots.get(oldId);
            if (old) { old.node.destroy(); shots.delete(oldId); }
        }
        const id = nextShotId++;
        const meshNode = spec.shape === 'box'
            ? scene.createMesh({ mesh: 'box', halfW: spec.half[0], halfH: spec.half[1], halfD: spec.half[2], color: '#2e2e33', metallic: 0.8, roughness: 0.35 })
            : scene.createMesh({ mesh: 'sphere', radius: spec.radius, segments: 22, rings: 15, color: '#2e2e33', metallic: 0.8, roughness: 0.35 });
        meshNode.x = p[0]; meshNode.y = p[1]; meshNode.z = p[2];
        const q = [0, 0, 0, 1];
        shots.set(id, { id, node: meshNode, prevP: p.slice(), currP: p.slice(), prevQ: q.slice(), currQ: q.slice() });
        shotList.push(id);
        post({ fire: { id, ...spec, mass: o.mass ?? 1000, position: p, velocity: v } });
        return id;
    }

    /** Wakes the buildings a body of radius `r` moving at `v` from `p` reaches in the next quarter second. */
    function wakeAlong(p, v, r) {
        const sp = Math.hypot(v[0], v[1], v[2]), T = 0.3;
        const steps = Math.max(1, Math.ceil(sp * T / 4)), ids = new Set();
        for (let k = 0; k <= steps; k++) {
            const t = k / steps * T;
            for (const g of buildingsNear(p[0] + v[0] * t, p[1] + v[1] * t, p[2] + v[2] * t, r + 2)) ids.add(g);
        }
        if (!ids.size) return;
        const wakeList = [], tileList = [];
        buildWakePayload([...ids], wakeList, tileList);
        postExtras(wakeList, sendTiles ? tileList : []);
    }

    /**
     * What is held: bodies of the host's (each { p, v, r }: where, how fast, how far about it)
     * about which the buildings stand woken and solid, what they reach in the next quarter
     * second woken now, and (opts.ground) the ground laid under them. Called each step with
     * every such body; one left out of a call is let go.
     */
    function hold(list) {
        const ids = new Set(), tileList = [];
        for (const h of list) {
            const sp = Math.hypot(h.v[0], h.v[1], h.v[2]), T = 0.3, steps = Math.max(1, Math.ceil(sp * T / 4));
            for (let k = 0; k <= steps; k++) {
                const t = k / steps * T;
                for (const g of buildingsNear(h.p[0] + h.v[0] * t, h.p[1] + h.v[1] * t, h.p[2] + h.v[2] * t, h.r)) ids.add(g);
            }
            if (sendTiles && groundAt) collectTilesAbout(h.p[0] + h.v[0] * T * 0.5, h.p[2] + h.v[2] * T * 0.5, sp * T * 0.5 + h.r + TILE_STEP, tileList);
        }
        const wakeList = [];
        if (ids.size) buildWakePayload([...ids], wakeList, tileList);
        postExtras(wakeList, sendTiles ? tileList : []);
        post({ hold: list.map((h) => ({ p: h.p.slice(), r: h.r })) });
        // What they may come near in the next few seconds, described ahead (nearest first).
        if (descWorker && describing.size < DESCRIBING_MAX) {
            const ahead = new Map();
            for (const h of list) {
                const sp = Math.hypot(h.v[0], h.v[1], h.v[2]), q = [h.p[0] + h.v[0] * 1.5, h.p[1], h.p[2] + h.v[2] * 1.5];
                for (const g of buildingsNear(q[0], null, q[2], h.r + 30 + sp * 1.5)) {
                    const b = blds[g];
                    let d = Infinity;
                    for (let k = 0; k < b.count; k++) d = Math.min(d, massDist(b.first + k, q[0], D[(b.first + k) * MASS_FLOATS + 1] + 1, q[2]));
                    ahead.set(g, Math.min(ahead.get(g) ?? Infinity, d));
                }
            }
            prefetch([...ahead].sort((a, b) => a[1] - b[1]).map(([g]) => g));
        }
    }

    function down(g) {
        const W = woken.get(g);
        if (!W || !W.live) return 0;
        return Math.max(0, Math.min(1, (W.count - W.standing) / W.live));
    }
    let encloseCheck = 0;
    function checkEnclosed(dt) {
        encloseCheck -= dt;
        if (encloseCheck > 0 || !enclosed.size) return;
        encloseCheck = 0.1;
        for (const g of [...enclosed]) {
            const d = down(g);
            if (d > 0) opts.interiors.release?.(g);
            if (d >= DOWN) { opts.interiors.unenclose(g); enclosed.delete(g); continue; }
            opts.interiors.breach?.(g, d > 0 ? Math.max(0.1, d / DOWN) : 0);
        }
    }

    function interpolateShots(blend) {
        for (const [, s] of shots) {
            s.node.x = s.prevP[0] + (s.currP[0] - s.prevP[0]) * blend;
            s.node.y = s.prevP[1] + (s.currP[1] - s.prevP[1]) * blend;
            s.node.z = s.prevP[2] + (s.currP[2] - s.prevP[2]) * blend;
            let dot = s.prevQ[0] * s.currQ[0] + s.prevQ[1] * s.currQ[1] + s.prevQ[2] * s.currQ[2] + s.prevQ[3] * s.currQ[3];
            const sg = dot < 0 ? -1 : 1;
            const qx = s.prevQ[0] + (sg * s.currQ[0] - s.prevQ[0]) * blend;
            const qy = s.prevQ[1] + (sg * s.currQ[1] - s.prevQ[1]) * blend;
            const qz = s.prevQ[2] + (sg * s.currQ[2] - s.prevQ[2]) * blend;
            const qw = s.prevQ[3] + (sg * s.currQ[3] - s.prevQ[3]) * blend;
            const inv = 1 / (Math.hypot(qx, qy, qz, qw) || 1);
            s.node.quaternion = [qx * inv, qy * inv, qz * inv, qw * inv];
        }
    }

    // A hit moved as the building's dents bend the face it is on (drawn()).
    function dentedPoint(W, hit) {
        if (W.dentFirst == null || !W.dents || !hit.center) return hit.point;
        const bp = [hit.point[0] - hit.bent[0], hit.point[1] - hit.bent[1], hit.point[2] - hit.bent[2]];
        const dd = [0, 0, 0];
        for (let i = 0; i < W.dents; i++) {
            const o = 8 * (W.dentFirst + i), R2 = dentRows[o + 3] * dentRows[o + 3];
            for (const [x, sign] of [[bp, 1], [hit.center, -1]]) {
                const rx = x[0] - dentRows[o], ry = x[1] - dentRows[o + 1], rz = x[2] - dentRows[o + 2];
                const s = (rx * rx + ry * ry + rz * rz) / R2;
                if (s >= 1) continue;
                const f = sign * (1 - s) * (1 - s) * dentRows[o + 7];
                dd[0] += dentRows[o + 4] * f; dd[1] += dentRows[o + 5] * f; dd[2] += dentRows[o + 6] * f;
            }
        }
        const l = Math.hypot(dd[0], dd[1], dd[2]), cap = 0.3 * chunk, k = l > cap ? cap / l : 1;
        return [hit.point[0] + dd[0] * k, hit.point[1] + dd[1] * k, hit.point[2] + dd[2] * k];
    }

    // A hit on the top of a pitched roof's box, down to the slope drawn over it (destruction.bk's
    // roof_point: building.bk's prism, eaves 0.45 m out and 0.12 m down, ridge along the mass's
    // x; a hip's ends sloping in too).
    function roofDrawn(W, hit, p) {
        if (!(hit.normal?.[1] > 0.5) || !(hit.cell >= 0) || hit.cell >= W.count) return p;
        const row = 12 * (W.first + hit.cell);
        if (Math.round(pieceRows[row + 8]) !== KIND.roof) return p;
        const o = Math.round(pieceRows[row + 3]) * MASS_FLOATS;
        const yaw = D[o + 3], c = Math.cos(yaw), s = Math.sin(yaw);
        const dx = p[0] - D[o], dz = p[2] - D[o + 2];
        const lx = c * dx - s * dz, lz = s * dx + c * dz;
        const hw = D[o + 4], h = D[o + 5], hd = D[o + 6], hip = D[o + 12] > 1.5;
        const rw = hw + 0.45, rd = hd + 0.45, rh = D[o + 13] + 0.12, y0 = h - 0.12;
        let y = y0 + rh * (1 - Math.min(Math.abs(lz) / rd, 1));
        if (hip) {
            const a = Math.max(0, hw - hd);
            if (Math.abs(lx) > a) y = Math.min(y, y0 + rh * (1 - Math.min((Math.abs(lx) - a) / (rw - a), 1)));
        }
        const wy = D[o + 1] + y;
        return wy < p[1] ? [p[0], wy, p[2]] : p;
    }

    return {
        node, dust, grit,
        fire,
        update(dt) {
            checkEnclosed(dt);
            dust.update(dt);
            now += dt;
            fillTiles(TILE_BUDGET_MS);
            if (local) { interpolateShots(1); return; }
            if (!woken.size && !wakeSent.size && !shots.size) return;
            clock += Math.min(dt, 0.25) * 60;
            if (clock >= tick + 1 && !workerBusy) {
                workerBusy = true;
                gritAcc = Math.min(0.05, gritAcc + 1 / 60);
                clock = Math.min(clock, tick + 1);
                worker.postMessage({ step: { count: 1 } });
            }
            const blend = Math.min(1, Math.max(0, (now - lastSnapAt) / Math.max(1 / 120, Math.min(1 / 15, snapInterval))));
            node.setShaderUniform('blend', blend);
            farNode.setShaderUniform('blend', blend);
            interpolateShots(blend);
        },
        setNight(n, dayK = 60, nightK = 5) {
            for (const nd of nodes) { nd.setShaderUniform('night', n); nd.setShaderUniform('room_day', dayK); nd.setShaderUniform('room_night', nightK); }
            const g = n * 2.4;
            dust.setGlow([g, g * 0.78, g * 0.5]);
        },
        get stats() { return { ...cachedStats }; },
        stepToAsync(to) {
            if (tick >= to || (!woken.size && !wakeSent.size && !shots.size)) return Promise.resolve();
            waitTarget = to;
            return new Promise((resolve) => {
                waitResolve = resolve;
                // (In the host's world, its steps bring the tick on.)
                if (worker && !workerBusy) { workerBusy = true; worker.postMessage({ step: { count: 1 } }); }
            });
        },
        get tick() { return tick; },
        get near() { return near; },
        set near(v) { near = v; spheres(); },
        buildingOf: (i) => owner[i],
        groups() {
            const out = [];
            for (const [g, W] of woken) out.push({ building: g, first: W.first, count: W.count, touched: W.touched, down: down(g) });
            return out;
        },
        down,
        wakeAlong,
        hold,
        /** Every building woken now (a small city whose buildings all stand in the host's world). */
        wakeAll() {
            const wakeList = [];
            buildWakePayload(blds.map((_, g) => g), wakeList, []);
            postExtras(wakeList, []);
            if (local) onSnapshot(local.collect().snapshot);
        },
        /** In the host's world: after each world.step, what it did to the buildings. */
        afterStep() {
            if (!local) return;
            local.step(1);
            gritAcc = Math.min(0.05, gritAcc + 1 / 60);
            onSnapshot(local.collect().snapshot);
        },
        /** In the host's world: the nearest standing cell along a ray, { g, point, normal, distance } or null. */
        raycast(origin, dir, max) { return local ? local.raycast(origin, dir, max) : null; },
        /**
         * Where a raycast's hit is drawn (destruction.bk's vertex): the cells' faces are drawn
         * bent by the building's dents, and a pitched roof's boxes laid down onto its slopes, so
         * neither is where the cell's box is. The hit point moved as the dents move it, less
         * what they moved its cell's centre, no further than 0.3 of a cell; on a roof's top,
         * down to the slope over it.
         */
        drawn(hit) {
            const W = hit && woken.get(hit.g);
            if (!W) return hit?.point ?? null;
            const p = dentedPoint(W, hit);
            return roofDrawn(W, hit, p);
        },
        /** In the host's world: building g bears `force` (N) at `point` for `dt` (a foot on it; Structure.press). */
        press(g, point, force, dt) { return local ? local.press(g, point, force, dt) : -1; },
        /** In the host's world: building g is struck at `point` (a foot landing, a ram held to `widest` m; Structure.strike); the dent's depth. */
        strike(g, point, velocity, mass, size, widest) { return local ? local.strike(g, point, velocity, mass, size, widest) : 0; },
        /** Where the eye is (world): in a building, its windows are seen out of. */
        setEye(p) { eye = p ? p.slice() : null; },
        /** In the host's world: the pane of glass where a hit on building g's standing `cell` is (within `slack` m), broken out, the wall about it whole: { mass, center, half } in its mass's frame, or null. */
        breakPane(g, cell, point, slack) { return local ? local.breakPane(g, cell, point, slack) : null; },
        terminate() { worker?.terminate(); descWorker?.terminate(); },
        /** Takes it all out of the scene (and its structures out of the host's world). */
        destroy() {
            worker?.terminate();
            descWorker?.terminate();
            local?.destroy();
            for (const nd of nodes) nd.destroy();
            for (const [, s] of shots) s.node.destroy();
            dust.destroy();
            grit.destroy();
        },
    };
}

