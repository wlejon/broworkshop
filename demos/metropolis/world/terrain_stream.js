// Streams 126.9 km^2 of natural terrain tiles using bro.tiles plane domain.

import { WORLD_HALF, ROOT_SIZE, currentLand } from "/app/world/terrain_field.js";
import { landModule } from "/app/world/land.js";
import { craterSource } from "/lib/wreck/solver.js";

const fs = require('fs');

const TILE = 32;
const BORDER = 2;
const CELLS = TILE + 2 * BORDER; // 36
const CAPACITY = 1024;
const MAX_LEVEL = 9;
const PRODUCE_PER_UPDATE = 20;
const MIN_HEIGHT = -10.0;
const MAX_HEIGHT = 300.0;

function readApp(relPath) {
    return fs.readFileSync(bro.resolvePath('/app/' + relPath), 'utf-8');
}

function patchMesh() {
    const N = TILE + 1;
    const pos = [], idx = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) pos.push(i, 0, j);
    for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
        const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
        idx.push(a, c, d, a, d, b);
    }
    const edges = [[], [], [], []];
    for (let k = 0; k < N; k++) {
        edges[0].push([k, 0]);
        edges[1].push([TILE, k]);
        edges[2].push([TILE - k, TILE]);
        edges[3].push([0, TILE - k]);
    }
    for (const e of edges) {
        const base = pos.length / 3;
        for (const [i, j] of e) pos.push(i, 1, j);
        for (let k = 0; k + 1 < e.length; k++) {
            const t0 = e[k][1] * N + e[k][0], t1 = e[k + 1][1] * N + e[k + 1][0];
            idx.push(t0, t1, base + k, t1, base + k + 1, base + k);
        }
    }
    const normals = new Float32Array(pos.length);
    for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
    return new Mesh({ positions: new Float32Array(pos), normals, indices: new Uint32Array(idx) });
}

export function createTerrainStream(scene, city) {
    // The city's ground data (lib/city/ground.js), shared by the produce kernel and the ground shader.
    // (setGround lays another city's in: before its roads, the land alone.)
    const kbuf = (a) => { const b = bro.kernel.createBuffer(Math.max(16, a.byteLength)); if (a.byteLength) b.write(a); return b; };
    let segBuf, startBuf, cellBuf, surfBuf, paintStartBuf, paintBuf, gi, currentGround;
    const loadGround = (g) => {
        currentGround = g;
        segBuf = kbuf(g.segs); startBuf = kbuf(g.cellStart); cellBuf = kbuf(g.cellSegs); surfBuf = kbuf(g.surf);
        paintStartBuf = kbuf(g.paintStart); paintBuf = kbuf(g.paintSegs);
        gi = g.info;
    };
    loadGround(city);
    let craterU = [0, 0, 0, 0];
    const craterArr = new Float32Array(4);
    const RUBBLE_CELL = 3.0, RUBBLE_DIM = 1024, RUBBLE_HALF = RUBBLE_DIM * 0.5 * RUBBLE_CELL;
    const rubbleArr = new Float32Array(RUBBLE_DIM * RUBBLE_DIM);
    const rubbleBuf = bro.kernel.createBuffer(rubbleArr.byteLength, { residency: 'host' });
    const groundUniforms = () => ({ city: [gi.half, gi.paintCell, gi.paintCells, gi.surfCell], city2: [gi.surfCells, 0, 0, 0], crater: craterU });
    const reliefSrc = readApp('shaders/terrain_relief.bk');
    const produceSrc = readApp('shaders/terrain_produce.bk');
    const groundSrc = readApp('shaders/ground_mesh.bk');

    const kernelMod = bro.kernel.compile(produceSrc, {
        file: 'shaders/terrain_produce.bk',
        modules: { tiles: bro.tiles.module, land: landModule(currentLand()), terrain_relief: reliefSrc, crater: craterSource() },
    });
    const kTile = kernelMod.kernel('k_tile');
    const kRange = kernelMod.kernel('k_range');
    const kGradedPt = kernelMod.kernel('k_graded_pt');

    const heightSpanBuf = bro.kernel.createBuffer(PRODUCE_PER_UPDATE * 2 * 4);
    heightSpanBuf.write(new Int32Array(PRODUCE_PER_UPDATE * 2));

    let settleUpdates = 0;
    const cache = bro.tiles.createCache({
        domain: { type: 'plane', origin: [-WORLD_HALF, -WORLD_HALF], size: ROOT_SIZE, roots: [4, 4] },
        tileSize: TILE,
        border: BORDER,
        capacity: CAPACITY,
        maxLevel: MAX_LEVEL,
        minHeight: MIN_HEIGHT,
        maxHeight: MAX_HEIGHT,
        pixelsPerCell: 6.0,
        producePerUpdate: PRODUCE_PER_UPDATE,
        layers: { position: 16, surface: 4 },
        ranges: true,
        produce(batch) {
            // Selects go on past the last production for a late tile's ramp
            // in from its parent (24 selects, bro's tile cache): a still eye
            // would otherwise leave it part way, its parent's shape showing.
            settleUpdates = 26;
            kTile.dispatch(
                [CELLS, CELLS, batch.count],
                batch.table,
                this.layer('position'),
                this.layer('surface'),
                heightSpanBuf,
                BORDER,
                1 / TILE,
                MIN_HEIGHT,
                segBuf, startBuf, cellBuf,
                gi.half, gi.cell, gi.cells, gi.reach,
            );
            kRange.dispatch(
                [batch.count],
                batch.table,
                heightSpanBuf,
                this.ranges,
                MAX_HEIGHT,
                MIN_HEIGHT,
            );
        },
    });

    const ground = scene.createInstancedMesh({
        name: 'metropolis_ground',
        mesh: patchMesh(),
        capacity: CAPACITY,
        instances: new Float32Array(0),
        color: [1, 1, 1],
        castsShadow: false,
        receivesShadow: true,
        doubleSided: false,
    });
    ground.setCullBounds([-20000, -1000, -20000], [20000, 1000, 20000]);
    // Drawn after everything on it (10 by default): the buildings, cars and
    // trees cover the ground, so their depth rejects it before it shades.
    // (Drawn first, at 4, it shaded the whole street under every wall.)
    ground.drawOrder = 20;

    let shaderReady = false;
    const shaderPromise = ground.setShaderAsync({
        module: groundSrc,
        file: 'shaders/ground_mesh.bk',
        modules: { crater: craterSource() },
        uniforms: { time: 0, night: 0, blast_age: 0, blast_r: 0, ...groundUniforms() },
    }).then(() => {
        shaderReady = true;
        ground.setShaderTexture('pos', {
            buffer: cache.layer('position'),
            width: CELLS, height: CELLS, layers: CAPACITY, atlas: 2, channels: 4, format: 'float32',
        });
        ground.setShaderBuffer('tiles', cache.drawList);
        bindGround();
    });
    function bindGround() {
        for (const [k, v] of Object.entries(groundUniforms())) ground.setShaderUniform(k, v);
        ground.setShaderBuffer('segs', segBuf);
        ground.setShaderBuffer('cell_start', paintStartBuf);
        ground.setShaderBuffer('cell_segs', paintBuf);
        ground.setShaderBuffer('surf', surfBuf);
    }

    const lastEye = [NaN, 0, 0], lastFwd = [0, 0, -1];
    let lastPending = -1, disposed = false;

    function update(camPos, fwd = [0, -0.3, -0.95], up = [0, 1, 0], viewport = { width: 1600, height: 960, fov: 60 }) {
        if (disposed) return;
        const dx = camPos[0] - lastEye[0], dy = camPos[1] - lastEye[1], dz = camPos[2] - lastEye[2];
        const thresh = Math.max(0.75, Math.abs(camPos[1]) * 0.0025);
        const dotFwd = fwd[0] * lastFwd[0] + fwd[1] * lastFwd[1] + fwd[2] * lastFwd[2];
        if (Number.isNaN(lastEye[0]) || cache.pending > 0 || settleUpdates > 0 ||
            (dx * dx + dy * dy + dz * dz) > thresh * thresh || dotFwd < 0.99995) {
            if (cache.pending === 0 && settleUpdates > 0) settleUpdates--;
            cache.update({
                position: camPos, forward: fwd, up,
                fov: viewport.fov ?? 60,
                viewportWidth: viewport.width ?? 1600,
                viewportHeight: viewport.height ?? 960,
            });
            lastEye[0] = camPos[0]; lastEye[1] = camPos[1]; lastEye[2] = camPos[2];
            lastFwd[0] = fwd[0]; lastFwd[1] = fwd[1]; lastFwd[2] = fwd[2];
        }
        if (cache.pending !== lastPending) {
            lastPending = cache.pending;
            scene.setPendingWork?.('terrain tiles', lastPending);
        }
        if (ground.instanceCount !== cache.drawCount) ground.setInstanceCount(cache.drawCount);
    }

    return {
        cache,
        node: ground,
        setNight(n) { if (shaderReady) ground.setShaderUniform('night', n); },
        /** An impact's crater dug into the ground drawn (lib/wreck/crater.bk; radius 0: none). */
        setCrater(x, z, radius, depth) {
            craterU = [x, z, radius, depth];
            craterArr[0] = x; craterArr[1] = z; craterArr[2] = radius; craterArr[3] = depth;
            if (shaderReady) ground.setShaderUniform('crater', craterU);
        },
        /** Bound @cpu kernel (x, z) -> graded ground height + crater lift + settled rubble mounds, for bro.dynamics.addKernelField. */
        groundKernel() {
            return kGradedPt.bind(
                undefined, undefined,
                currentGround.segs, currentGround.cellStart, currentGround.cellSegs,
                gi.half, gi.cell, gi.cells, gi.reach, craterArr, rubbleBuf, RUBBLE_DIM, RUBBLE_CELL,
            );
        },
        /** Accumulates settled rubble heights (m above ground) into the host rubble grid; bro.dynamics takes it at updateKernelField. */
        addRubble(pts, heights) {
            if (!pts || pts.length < 2) return null;
            const n = (pts.length / 2) | 0;
            let minRow = RUBBLE_DIM, maxRow = -1, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, raised = 0;
            const raiseCell = (ix, iz, h) => {
                if (ix < 0 || iz < 0 || ix >= RUBBLE_DIM || iz >= RUBBLE_DIM) return;
                const idx = iz * RUBBLE_DIM + ix;
                if (h > rubbleArr[idx]) {
                    rubbleArr[idx] = h;
                    if (iz < minRow) minRow = iz;
                    if (iz > maxRow) maxRow = iz;
                    const wx = (ix + 0.5) * RUBBLE_CELL - RUBBLE_HALF;
                    const wz = (iz + 0.5) * RUBBLE_CELL - RUBBLE_HALF;
                    if (wx < minX) minX = wx;
                    if (wx > maxX) maxX = wx;
                    if (wz < minZ) minZ = wz;
                    if (wz > maxZ) maxZ = wz;
                    raised++;
                }
            };
            for (let k = 0; k < n; k++) {
                const x = pts[2 * k], z = pts[2 * k + 1];
                const h = heights && k < heights.length ? heights[k] : 1.0;
                if (!(h > 0.05)) continue;
                const ix = Math.floor((x + RUBBLE_HALF) / RUBBLE_CELL);
                const iz = Math.floor((z + RUBBLE_HALF) / RUBBLE_CELL);
                raiseCell(ix, iz, h);
                const sh = h * 0.50, dg = h * 0.30;
                raiseCell(ix - 1, iz, sh); raiseCell(ix + 1, iz, sh);
                raiseCell(ix, iz - 1, sh); raiseCell(ix, iz + 1, sh);
                raiseCell(ix - 1, iz - 1, dg); raiseCell(ix + 1, iz - 1, dg);
                raiseCell(ix - 1, iz + 1, dg); raiseCell(ix + 1, iz + 1, dg);
            }
            if (raised === 0 || maxRow < minRow) return null;
            rubbleBuf.write(rubbleArr.subarray(minRow * RUBBLE_DIM, (maxRow + 1) * RUBBLE_DIM), minRow * RUBBLE_DIM * 4);
            const cx = 0.5 * (minX + maxX), cz = 0.5 * (minZ + maxZ);
            const radius = Math.hypot(maxX - cx, maxZ - cz) + RUBBLE_CELL * 2;
            return { cx, cz, radius, count: raised };
        },
        clearRubble() {
            rubbleArr.fill(0);
            rubbleBuf.write(rubbleArr);
        },
        /** The last impact's air blast, at its crater: `age` s since it struck, `r` how far it
         *  wrecked (0: none); where it took the power the street lamps are out (ground_mesh.bk). */
        setBlast(age, r) {
            if (!shaderReady) return;
            ground.setShaderUniform('blast_age', age);
            ground.setShaderUniform('blast_r', r);
        },
        /** Lay `g` (lib/city/ground.js: a city's roads and surfaces) in the
         *  ground in place of what it had: the tiles drawn are made again
         *  under it, the view keeping its detail as they change over. */
        setGround(g) {
            // (The old buffers may still be read by work in flight: they go when collected.)
            loadGround(g);
            rubbleArr.fill(0);
            rubbleBuf.write(rubbleArr);
            if (shaderReady) bindGround();
            cache.refresh();
            settleUpdates = 26;   // (updated on, the eye still, until the tiles are made again)
        },
        whenReady: () => shaderPromise,
        update,
        /** The ground's heights into `out` (a KernelBuffer of dim * dim floats): `dim` a side, `cell` metres
         *  apart, about `origin`'s x and z, each less its y. The heights the tiles draw. */
        heights(out, { origin, dim, cell }) {
            kernelMod.kernel('k_heights').dispatch([dim, dim], out, dim, cell, origin[0], origin[1], origin[2],
                segBuf, startBuf, cellBuf, gi.half, gi.cell, gi.cells, gi.reach);
        },
        stats: () => ({ drawCount: cache.drawCount, wanted: cache.wanted, resident: cache.resident, pending: cache.pending }),
        destroy() {
            if (disposed) return;
            disposed = true;
            try { ground.destroy(); } catch {}
            try { cache.destroy(); } catch {}
            try { heightSpanBuf.destroy?.(); } catch {}
            try { rubbleBuf.destroy?.(); } catch {}
        },
    };
}
