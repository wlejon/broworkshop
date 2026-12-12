// lib/city/destruction.js — a city's buildings made breakable in a bro.dynamics world the
// host steps (`opts.world`; its own bodies strike the buildings): each one something comes
// near is woken into its members (structure.js) by destruction_sim.js, which the host has
// go on after each world.step (afterStep()), and destruction.bk draws each woken building's
// cells, with shadow cull bounds over the woken buildings only. Its standing cells are hit
// by raycast(), loaded by press() and struck by strike(). opts.onWoken(g, massIds) and
// opts.onRestored(g, massIds) tell the host a building stands as its structure, or as its
// masses again (a host whose masses are colliders of its own takes them out meanwhile).

import { MASS_FLOATS } from "./buildings.js";
import { facadeSource, roomsSource, patternSource, pieceSource, entrySource, signsSource } from "./building_render.js";
import { createDust } from "../destruct/dust.js";
import { createGrit } from "../destruct/grit.js";
import { createDestructionSim } from "./destruction_sim.js";
import { createMassIndex } from "./mass_index.js";
import { KIND } from "./structure.js";

const CHUNK = 3;
const CRUSH_DUST = 2;
const DOWN = 0.3;
const MAX_SHOTS = 32;
const SURGE_COUNT = 12, SURGE_HEIGHT = 12, SURGE_SPEED = 16;
const NEAR = 90;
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
    if (!opts.world) throw new Error('destruction: opts.world (the host\'s bro.dynamics world) is needed');
    if (opts.ground && typeof opts.heights !== 'function') throw new Error('destruction: opts.ground lays the ground from opts.heights');
    const index = createMassIndex(D, blds);

    // The woken buildings as drawn: their rows here, where their cells are drawn from.
    const woken = new Map();
    let now = 0;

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
        // dented, so they are lit as outdoors: for the dents new or deepened since.
        const n = ds.length / 8;
        if (!W.dentDepth || W.dentDepth.length < n) {
            const d = new Float32Array(Math.max(n, 2 * (W.dentDepth?.length ?? 0)));
            if (W.dentDepth) d.set(W.dentDepth);
            W.dentDepth = d;
        }
        for (let i = 0; i < n; i++) {
            const depth = ds[8 * i + 7];
            if (depth <= W.dentDepth[i]) continue;
            W.dentDepth[i] = depth;
            if (depth > 0.2) opts.interiors?.release?.(g, true);
            opts.interiors?.dent?.(g, ds[8 * i], ds[8 * i + 2], ds[8 * i + 3], depth);
        }
        // More than it has slots for (a blow punched on through member after member): the
        // ones that move the most of it, depth times reach², since a small one missed
        // only roughens a face where a large one missed would step it (the cut taken from
        // the keys sorted as numbers, in place: no comparator).
        let cut = -Infinity;
        if (n > DENTS_EACH) {
            const w = new Float64Array(n);
            for (let i = 0; i < n; i++) w[i] = ds[8 * i + 7] * ds[8 * i + 3] * ds[8 * i + 3];
            cut = w.slice().sort()[n - DENTS_EACH];
        }
        let k = 0;
        for (let i = 0; i < n && k < DENTS_EACH; i++) {
            if (cut > -Infinity && ds[8 * i + 7] * ds[8 * i + 3] * ds[8 * i + 3] < cut) continue;
            dentRows.set(ds.subarray(8 * i, 8 * i + 8), 8 * (W.dentFirst + k++));
        }
        W.dents = k;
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
        await nd.setShaderAsync({ module: src, file: 'lib/city/destruction.bk', modules: { facade: facadeSource(), rooms: roomsSource(), pattern: patternSource(), piece: pieceSource(), entry: entrySource(), signs: signsSource() },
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

    // The physics, in the host's world (afterStep() at each tick takes what its last step
    // did); the ground is the host's own unless opts.ground, then tiles of opts.heights about
    // what is coming.
    const sim = createDestructionSim({
        massesData: D, buildings: blds, index, groundAt, chunk,
        maxPieces: opts.maxPieces, globalMaxPieces: opts.globalMaxPieces,
        world: opts.world, heights: opts.ground ? opts.heights : null, restore: opts.restore ?? false,
        layers: opts.layers, mask: opts.mask, writeMoved,
    });

    // Building g's cells the last step moved, into the rows drawn (positions, turns, and what
    // they were drawn at before, for drawing between steps; the spheres' centres), the rows
    // marked for upload and the cull bounds widened to them (within 80 m of the building).
    const BODY_LAYOUT = { stride: 20, first: 0, position: 4, rotation: 12, previous: { position: 8, rotation: 16 }, bins: 0 };
    const SPHERE_LAYOUT = { stride: 4, first: 0, position: 0 };
    function writeMoved(g, st, bin) {
        const W = woken.get(g);
        if (!W) return null;
        BODY_LAYOUT.first = W.first; BODY_LAYOUT.bins = bin;
        const r = st.writeMoved(bodyRows, BODY_LAYOUT);
        if (!r) return null;
        if (r.hi > r.lo) touch(dirtyBody, r.lo, r.hi);
        if (r.count) {
            SPHERE_LAYOUT.first = W.first;
            st.writeMoved(sphereRows, SPHERE_LAYOUT);
            const b = r.bounds, wb = W.bounds;
            const cx = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
            expandCull(cx(b[0], wb[0] - 80, wb[3] + 80) - 8, b[1] - 8, cx(b[2], wb[2] - 80, wb[5] + 80) - 8,
                cx(b[3], wb[0] - 80, wb[3] + 80) + 8, b[4] + 8, cx(b[5], wb[2] - 80, wb[5] + 80) + 8);
        }
        return r;
    }

    const enclosed = new Set();
    const shots = new Map();
    let nextShotId = 1;
    const shotList = [];
    let tick = 0, gritAcc = 0;
    let cachedStats = { bodies: 0, awake: 0, stepMs: 0, cells: 0, standing: 0, loose: 0, groups: 0, restored: 0, shots: 0 };
    let waitTarget = 0, waitResolve = null;

    function applyWoken(item, rejectList) {
        const g = item.g;
        if (woken.has(g)) return;
        const n = item.count, first = takeRows(n);
        if (first < 0) {
            rejectList.push(g);
            console.warn(`destruction: no room for building ${g}: it stays whole`);
            return;
        }
        // (Copied whole: its rows were made in desc_worker.js.)
        pieceRows.set(item.pieceInit, 12 * first);
        sphereRows.set(item.sphereInit, 4 * first);
        bodyRows.set(item.bodyRows, 20 * first);
        touch(dirtyPiece, first, first + n);
        touch(dirtyBody, first, first + n);
        const W = {
            first, count: n, live: item.live, standing: item.live + (n - item.live), loose: 0,
            touched: false, bounds: item.bounds,
        };
        woken.set(g, W);
        const b = item.bounds;
        expandCull(b[0] - 12, b[1] - 12, b[2] - 12, b[3] + 12, b[4] + 12, b[5] + 12);
        gritGround(item.turn[0].x, item.turn[0].z);
        const bld = blds[g], ids = [];
        for (let k = 0; k < bld.count; k++) ids.push(bld.first + k);
        buildings.hide(ids);
        opts.onWoken?.(g, ids);
        if (opts.interiors?.enclose(g)) { enclosed.add(g); opts.interiors.hold?.(g); }
        else opts.interiors?.forget(g);
    }

    // (Taken, `whole` false: its rows let go, and its masses stay hidden.)
    function applyRestored(g, whole = true) {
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
        if (whole) {
            buildings.show(ids);
            opts.onRestored?.(g, ids);
        }
        if (enclosed.delete(g)) { opts.interiors.unenclose(g); opts.interiors.release?.(g); }
        woken.delete(g);
        recomputeCull();
    }

    function onSnapshot(snap) {
        tick = snap.tick;
        cachedStats = snap.stats;

        const rejectList = [];
        for (const w of snap.woken) applyWoken(w, rejectList);
        if (rejectList.length) sim.rejectWake(rejectList);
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
            s.prev.set(s.cur);
            s.cur.set(sp.subarray(i + 1, i + 8));
        }

        for (const d of snap.deltas) {
            const W = woken.get(d.g);
            if (!W) continue;
            W.standing = d.standing;
            W.loose = d.pieces;
            W.touched = true;
            if (d.dents?.length) setDents(W, d.g, d.dents);
            if (d.panes?.length) setPanes(W, d.g, d.panes);
            // (Its moved cells are in their rows already: writeMoved.)
            const first = W.first;
            let lo = N, hi = 0;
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

        send();
        if (top && ground && gritAcc > 0) {
            grit.update({ rows: bodyBuf, built: sphereBuf, pieces: sphereBuf, na: drawn, nb: 0, units: N,
                          dt: gritAcc, blend: 1, span: 1 / 60, ground, eye: opts.eye?.() });
            gritAcc = 0;
        }

        if (waitResolve && tick >= waitTarget) { const r = waitResolve; waitResolve = null; r(); }
    }

    // Shot s drawn `a` of the way from its pose of the world's last step but one to its last.
    function drawShot(s, a) {
        const P = s.prev, C = s.cur;
        s.node.x = P[0] + (C[0] - P[0]) * a;
        s.node.y = P[1] + (C[1] - P[1]) * a;
        s.node.z = P[2] + (C[2] - P[2]) * a;
        const sg = P[3] * C[3] + P[4] * C[4] + P[5] * C[5] + P[6] * C[6] < 0 ? -1 : 1;
        const qx = P[3] + (sg * C[3] - P[3]) * a, qy = P[4] + (sg * C[4] - P[4]) * a;
        const qz = P[5] + (sg * C[5] - P[5]) * a, qw = P[6] + (sg * C[6] - P[6]) * a;
        const inv = 1 / (Math.hypot(qx, qy, qz, qw) || 1);
        s.node.quaternion = [qx * inv, qy * inv, qz * inv, qw * inv];
    }

    function fire(o) {
        const spec = o.shape === 'box'
            ? { shape: 'box', half: o.halfExtents.slice() }
            : { shape: 'sphere', radius: o.radius ?? 1 };
        const p = o.position, v = o.velocity;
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
        // (Its last two poses, position and quaternion: drawn between them, as the cells are.)
        const pose = new Float32Array([p[0], p[1], p[2], 0, 0, 0, 1]);
        shots.set(id, { id, node: meshNode, prev: pose.slice(), cur: pose });
        shotList.push(id);
        sim.fire({ id, ...spec, mass: o.mass ?? 1000, position: p, velocity: v });
        return id;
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
        /**
         * `dt` s on. `alpha`: how far the time drawn is from the world's last step but one (0)
         * to its last (1), for a host stepping at a fixed rate (the accumulator's leftover
         * over the step); the cells and shots are drawn between their poses of those two steps.
         */
        update(dt, alpha = 1) {
            checkEnclosed(dt);
            dust.update(dt);
            now += dt;
            const a = Math.min(1, Math.max(0, alpha));
            for (const nd of nodes) nd.setShaderUniform('blend', a);
            for (const [, s] of shots) drawShot(s, a);
        },
        setNight(n, dayK = 60, nightK = 5) {
            for (const nd of nodes) { nd.setShaderUniform('night', n); nd.setShaderUniform('room_day', dayK); nd.setShaderUniform('room_night', nightK); }
            const g = n * 2.4;
            dust.setGlow([g, g * 0.78, g * 0.5]);
        },
        get stats() { return { ...cachedStats }; },
        /** Resolves once the host's steps have brought the tick to `to` (at once with nothing woken or wanted). */
        stepToAsync(to) {
            if (tick >= to || (!woken.size && !shots.size && !cachedStats.wanted)) return Promise.resolve();
            waitTarget = to;
            return new Promise((resolve) => { waitResolve = resolve; });
        },
        get tick() { return tick; },
        get near() { return near; },
        set near(v) { near = v; spheres(); },
        buildingOf: (i) => index.owner[i],
        /** Buildings `gs` woken as soon as their plans are made (something is about to strike them). */
        wake: (gs) => sim.want(gs),
        /** Building g stands as its structure (strike(), breakPane() and raycast() meet it). */
        isWoken: (g) => sim.woken.has(g),
        groups() {
            const out = [];
            for (const [g, W] of woken) out.push({ building: g, first: W.first, count: W.count, touched: W.touched, down: down(g) });
            return out;
        },
        down,
        /**
         * What is held: bodies of the host's (each { p, v, r }: where, how fast, how far about it)
         * about which the buildings stand woken and solid, what they reach in the next quarter
         * second woken, what they may come to described ahead, and (opts.ground) the ground laid
         * under them. Called each step with every such body; one left out of a call is let go.
         */
        hold: (list) => sim.hold(list),
        /**
         * Every building woken, each as soon as its plan is made over the host's next steps
         * (a small city whose buildings all stand in the host's world); `settled` once all are.
         */
        wakeAll() { sim.wakeAll(); onSnapshot(sim.collect()); },
        /** Buildings `gs` woken, each as soon as its plan is made over the host's next steps (a test's building, made ready before it is struck). */
        wake(gs) { sim.want(gs); onSnapshot(sim.collect()); },
        /** Buildings `gs` taken out whole (a crater's): out of the world and the picture, never woken again. */
        take(gs) {
            sim.take(gs);
            for (const g of gs) applyRestored(g, false);
        },
        /** Resolves once buildings can be made ready to wake (its describing worker is up: a second or two, cold). */
        whenReady: () => sim.whenReady(),
        /** No building is waiting to be woken (each wanted is woken, or refused for want of room). */
        get settled() { return !cachedStats.wanted; },
        /**
         * At each tick, before the host's next step is begun: what the last step, `dt` s long,
         * did to the buildings (a step in flight, World.stepAsync, is waited for), and the
         * buildings coming woken for the next.
         */
        afterStep(dt = 1 / 60) {
            sim.step(dt);
            gritAcc = Math.min(0.05, gritAcc + dt);
            onSnapshot(sim.collect());
        },
        /** The nearest standing cell along a ray, { g, cell, point, normal, distance, kind, part } or null. */
        raycast: (origin, dir, max) => sim.raycast(origin, dir, max),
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
        /** Building g bears `force` (N) at `point` for `dt` (a foot on it; Structure.press). */
        press: (g, point, force, dt) => sim.press(g, point, force, dt),
        /** Building g is struck at `point` (a foot landing, a ram held to `widest` m; Structure.strike); the dent's depth. */
        strike: (g, point, velocity, mass, size, widest) => sim.strike(g, point, velocity, mass, size, widest),
        /** Where the eye is (world): in a building, its windows are seen out of. */
        setEye(p) { eye = p ? p.slice() : null; },
        /** The pane of glass where a hit on building g's standing `cell` is (within `slack` m), broken out, the wall about it whole: { mass, center, half } in its mass's frame, or null. */
        breakPane: (g, cell, point, slack) => sim.breakPane(g, cell, point, slack),
        /** Takes it all out of the scene (and its structures out of the host's world). */
        destroy() {
            sim.destroy();
            for (const nd of nodes) nd.destroy();
            for (const [, s] of shots) s.node.destroy();
            dust.destroy();
            grit.destroy();
        },
    };
}

