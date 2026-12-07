// lib/city/traffic_render.js — the city's traffic: simulated in a worker
// (traffic_worker.js), drawn here as instanced nodes a body type and tier
// (car_mesh.js): the cars within TIERS[0] metres at full detail, then a
// coarser level to each further tier, the last to `range`. The cars within
// TIERS[1] cast their sun shadow (a car seen from a couple of hundred metres
// up still stands on the road by it, for ~0.02 ms a frame at 1440p); past
// it a car is a few pixels, and its shadow would cost ~0.35 ms. One frame
// request is in flight at a time; each answer replaces the instances.

import { carMesh, carUniforms, CAR_TYPES } from "./car_mesh.js";
import { trafficGraph, edgeDensity } from "./traffic.js";
import { facadeSource } from "./building_render.js";

const TIERS = [120, 300];

// Where buildings stand (masses: buildings.js' oriented boxes), a byte a WALL_CELL m cell, for
// traffic.js's walls: what stops a car a blast throws.
const WALL_CELL = 4;
function wallGrid(masses) {
    const D = masses.data, n = masses.count, F = 16;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) { const k = i * F; x0 = Math.min(x0, D[k]); x1 = Math.max(x1, D[k]); z0 = Math.min(z0, D[k + 2]); z1 = Math.max(z1, D[k + 2]); }
    if (!(x1 >= x0)) return null;
    const ox = x0 - 100, oz = z0 - 100, nx = Math.ceil((x1 - x0 + 200) / WALL_CELL), nz = Math.ceil((z1 - z0 + 200) / WALL_CELL);
    const g = new Uint8Array(nx * nz);
    for (let i = 0; i < n; i++) {
        const k = i * F, x = D[k], z = D[k + 2], c = Math.cos(D[k + 3]), s = Math.sin(D[k + 3]), hw = D[k + 4], hd = D[k + 6];
        const r = Math.hypot(hw, hd);
        for (let j = Math.floor((z - r - oz) / WALL_CELL); j <= Math.floor((z + r - oz) / WALL_CELL); j++)
            for (let q = Math.floor((x - r - ox) / WALL_CELL); q <= Math.floor((x + r - ox) / WALL_CELL); q++) {
                if (q < 0 || j < 0 || q >= nx || j >= nz) continue;
                // (The cell's middle in the mass's frame: x = c lx + s lz, z = -s lx + c lz.)
                const dx = ox + (q + 0.5) * WALL_CELL - x, dz = oz + (j + 0.5) * WALL_CELL - z;
                if (Math.abs(c * dx - s * dz) <= hw && Math.abs(s * dx + c * dz) <= hd) g[j * nx + q] = 1;
            }
    }
    return { g, ox, oz, cell: WALL_CELL, nx, nz };
}

export async function createTrafficRenderer(scene, graph, density, src, opts = {}) {
    const range = opts.range ?? 1500;
    const names = Object.keys(CAR_TYPES);
    const worker = new Worker(new URL('./traffic_worker.js', import.meta.url), { type: 'module' });
    worker.onerror = (e) => console.error('traffic worker: ' + (e.message ?? e));
    const ready = new Promise((resolve) => {
        worker.onmessage = (ev) => { if (ev.data.ready) resolve(ev.data.ready); };
    });
    worker.postMessage({ init: { graph: trafficGraph(graph), count: opts.count ?? 12000, seed: opts.seed ?? 7, edgeDensity: edgeDensity(graph, density), lines: opts.lines ?? [], names, walls: opts.masses ? wallGrid(opts.masses) : null } });
    const info = await ready;

    const nodes = [];
    for (const [ti, n] of names.entries()) {
        for (let lod = 0; lod <= TIERS.length; lod++) {
            const node = scene.createInstancedMesh({
                name: `city_cars_${n}_lod${lod}`, mesh: carMesh(n, lod), capacity: Math.max(1, info.typeCounts[ti]),
                instances: new Float32Array(0), color: [1, 1, 1], vertexColorTint: true,
                castsShadow: lod < TIERS.length, receivesShadow: true,
            });
            // (Its bounds are its instances': the cars of its tier about the
            // eye. The shadows of what moves are drawn every frame into the
            // pages those bounds touch.)
            await node.setShaderAsync({ module: src, file: 'lib/city/car.bk', modules: { facade: facadeSource() }, uniforms: carUniforms(n) });
            nodes.push(node);
        }
    }

    let busy = false, acc = 0, drawn = 0, wantStats = false;
    const stats = { time: 0, stepMs: 0, poseMs: 0, moving: 0 };
    const crashes = [];
    worker.onmessage = (ev) => {
        const m = ev.data;
        if (!m.bufs) return;
        busy = false;
        drawn = 0;
        m.bufs.forEach((b, i) => { nodes[i].setInstances(b); drawn += b.length / 16; });
        Object.assign(stats, m.stats);
        if (m.crashes?.length) crashes.push(...m.crashes);
    };
    return {
        nodes, stats,
        get drawn() { return drawn; },
        cars: info.cars,
        /** Advance by dt and ask for the cars about `eye`; the answer lands when the worker sends it. */
        update(dt, eye, fwd) {
            acc += dt;
            if (busy || !Number.isFinite(eye[0] + eye[1] + eye[2])) return;
            busy = true;
            worker.postMessage({ frame: { dt: acc, eye: [eye[0], eye[1], eye[2]], fwd: [fwd[0], fwd[1], fwd[2]], range, tiers: TIERS, stats: wantStats } });
            acc = 0;
        },
        /** The roads within r m of (x, z) wrecked: their cars gone, nothing driving into them. */
        close(x, z, r) { worker.postMessage({ close: { x, z, r } }); },
        /** An impact's blast (traffic.js's blast): the crater (r0) emptied, the cars out to r1 thrown as the front reaches them. */
        blast(b) { worker.postMessage({ blast: b }); },
        /** Rubble come down on the roads: `pts` x, z pairs, each a cell `r` m about (traffic.js's block). */
        block(pts, r) { worker.postMessage({ block: { pts, r } }); },
        /** Something rolling over the roads (a shot): the cars within r m of each x, z pair crushed, the lanes left open. */
        crush(pts, r) { worker.postMessage({ crush: { pts, r } }); },
        /** What thrown cars struck since last taken: [x, y, z, size, kind, m/s, 1] each, for wreck/sound.js's add. */
        takeCrashes() { return crashes.splice(0); },
        set wantStats(v) { wantStats = v; },
        setNight(v) { for (const nd of nodes) nd.setShaderUniform('night', v); },
        /** The last impact for car.bk's lamps out and dust laid: [x, z, s since, wrecked reach]. */
        setBlast(b) { for (const nd of nodes) nd.setShaderUniform('blast', b); },
        terminate() { worker.terminate(); },
    };
}
