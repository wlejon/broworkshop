// sim.js — the traffic, stepped on the GPU, mirrored into the tables.
//
// Each vehicle column is a KernelBuffer the step kernel reads and writes in
// place (one store per column: the table's columnar layout, kept on the GPU).
// A step, per vehicle: follow the current edge at a speed set by the edge's
// limit and how full it is (last step's count, a double buffer the kernel
// atomically counts into); at the end of the edge pick the next one toward the
// trip's destination, avoiding closed and congested roads; on arrival pick a
// new destination in one of the districts.
//
// sync() brings the tables up to date without stalling on all of them: the
// edges table whole (two chunks), the vehicles table a quarter at a time,
// four of its sixteen chunks per sync in rotation. A chunk's slice of each GPU
// column is copied into a chunk-sized staging buffer on the GPU and read into
// that chunk (readFromKernelBuffer(chunk, col, kb)), so the reactive queries
// over vehicles recompute the four chunks that changed and reuse twelve. The
// map draws straight from the GPU columns and never waits for any of it.

import { DISTRICTS, KINDS } from "/app/city.js";

const SIM_BK = `
fn hash(a: u32) -> u32 {
    var x = a;
    x = x ^ (x >> 16u);
    x = x * 2146121005u;
    x = x ^ (x >> 15u);
    x = x * 2221713035u;
    x = x ^ (x >> 16u);
    return x;
}
fn rnd(a: u32) -> f32 { return (hash(a) & 16777215u) as f32 * (1.0 / 16777216.0); }

@kernel @grid(1)
fn k_zero(g: grid<1>, buf: write_store<i32, 1>) {
    buf[g.x()] = 0;
}

@kernel @grid(1)
fn k_slice_f(g: grid<1>, src: read_store<f32, 1>, dst: write_store<f32, 1>, base: i32) {
    dst[g.x()] = src[base + g.x()];
}

@kernel @grid(1)
fn k_slice_i(g: grid<1>, src: read_store<i32, 1>, dst: write_store<i32, 1>, base: i32) {
    dst[g.x()] = src[base + g.x()];
}

@kernel @grid(1)
fn k_step(
    g: grid<1>, n: i32, dt: f32, frame: i32,
    vx: rw_store<f32, 1>, vy: rw_store<f32, 1>, vspeed: rw_store<f32, 1>, vt: rw_store<f32, 1>,
    vedge: rw_store<i32, 1>, vtx: rw_store<f32, 1>, vty: rw_store<f32, 1>, vtrips: rw_store<i32, 1>,
    vdelay: rw_store<f32, 1>, vkind: read_store<i32, 1>, kfac: read_store<f32, 1>,
    esrc: read_store<i32, 1>, edst: read_store<i32, 1>, elen: read_store<f32, 1>,
    elimit: read_store<f32, 1>, ecap: read_store<f32, 1>, eclosed: read_store<i32, 1>,
    rowStart: read_store<i32, 1>, nodeX: read_store<f32, 1>, nodeY: read_store<f32, 1>,
    loadPrev: read_store<i32, 1>, loadNext: rw_store<i32, 1>,
    dcx: read_store<f32, 1>, dcy: read_store<f32, 1>, nd: i32
) {
    let i = g.x() as i32;
    if i >= n { return; }
    var e = vedge[i];
    var t = vt[i];
    let kf = kfac[vkind[i]];
    var len = max(elen[e], 1.0);
    let dens = (loadPrev[e] as f32) / max(ecap[e], 1.0);
    // A jam crawls but still drains (1.5 m/s floor), so it moves and clears.
    var target = max(elimit[e] * kf / (1.0 + 3.0 * dens * dens * dens), 1.5);
    if eclosed[e] != 0 { target = min(target, 2.0); }
    var sp = vspeed[i];
    sp = sp + (target - sp) * min(1.0, dt * 1.5);
    t = t + sp * dt / len;
    var trips = vtrips[i];
    var tx = vtx[i];
    var ty = vty[i];
    var delay = vdelay[i];
    if t >= 1.0 {
        let node = edst[e];
        let back = esrc[e];
        let nx = nodeX[node];
        let ny = nodeY[node];
        if (nx - tx) * (nx - tx) + (ny - ty) * (ny - ty) < 48400.0 {
            trips = trips + 1;
            delay = 0.0;
            let h = hash((i as u32) * 7919u + (trips as u32) * 104729u);
            let d = (h % (nd as u32)) as i32;
            tx = dcx[d] + (rnd(h + 1u) - 0.5) * 700.0;
            ty = dcy[d] + (rnd(h + 2u) - 0.5) * 500.0;
        }
        let a = rowStart[node];
        let b = rowStart[node + 1];
        let tdx = tx - nx;
        let tdy = ty - ny;
        let tl = max(sqrt(tdx * tdx + tdy * tdy), 1.0);
        var best = -1;
        var bestScore = -1000.0;
        for (var k = a; k < b; k = k + 1) {
            if eclosed[k] == 0 {
                let to = edst[k];
                let dx = nodeX[to] - nx;
                let dy = nodeY[to] - ny;
                var s = (dx * tdx + dy * tdy) / (max(elen[k], 1.0) * tl);
                s = s - 1.0 * min((loadPrev[k] as f32) / max(ecap[k], 1.0), 2.0);
                s = s + (rnd((i as u32) * 31u + (frame as u32) * 977u + (k as u32)) - 0.5) * 0.9;
                if to == back { s = s - 2.5; }
                if s > bestScore { bestScore = s; best = k; }
            }
        }
        if best >= 0 {
            let over = (t - 1.0) * len;
            e = best;
            len = max(elen[e], 1.0);
            t = min(over / len, 0.99);
        } else {
            t = 1.0;
            sp = 0.0;
        }
    }
    if sp < 0.3 * elimit[e] * kf { delay = delay + dt; }
    let s0 = esrc[e];
    let s1 = edst[e];
    let ax = nodeX[s0];
    let ay = nodeY[s0];
    let dx = nodeX[s1] - ax;
    let dy = nodeY[s1] - ay;
    let inv = 1.0 / max(sqrt(dx * dx + dy * dy), 1.0);
    vx[i] = ax + dx * t - dy * inv * 5.0;
    vy[i] = ay + dy * t + dx * inv * 5.0;
    vspeed[i] = sp;
    vt[i] = t;
    vedge[i] = e;
    vtx[i] = tx;
    vty[i] = ty;
    vtrips[i] = trips;
    vdelay[i] = delay;
    loadNext.atomic_add(e, 1);
}
`;

const VCOLS_F = ['x', 'y', 'speed', 't', 'tx', 'ty', 'delay'];
const VCOLS_I = ['edge', 'trips'];
const CHUNKS_PER_SYNC = 4;

export function createSim(city) {
    const q = bro.table;
    const { vehicles, edges, gpu } = city;
    const mod = bro.kernel.compile(SIM_BK, { file: 'table-lab/sim.bk' });
    const kStep = mod.kernel('k_step'), kZero = mod.kernel('k_zero');
    const kSliceF = mod.kernel('k_slice_f'), kSliceI = mod.kernel('k_slice_i');
    const N = vehicles.stats().rowCount, E = gpu.E;
    const CR = q.CHUNK_ROWS, nChunks = Math.ceil(N / CR);

    const buf = (arr) => bro.kernel.createBuffer(arr);
    const col = {};
    for (const c of [...VCOLS_F, ...VCOLS_I]) col[c] = vehicles.toKernelBuffer(c, { residency: 'gpu' });
    col.kind = buf(gpu.kindIdx);
    const kfac = buf(Float32Array.from(KINDS, (k) => k.factor));
    const eb = {
        src: buf(gpu.src), dst: buf(gpu.dst), len: buf(gpu.len), limit: buf(gpu.limit), cap: buf(gpu.cap),
        closed: buf(new Int32Array(E)), rowStart: buf(gpu.rowStart), nodeX: buf(gpu.nodeX), nodeY: buf(gpu.nodeY),
    };
    const loads = [buf(new Int32Array(E)), buf(new Int32Array(E))];
    const dcx = buf(Float32Array.from(DISTRICTS, (d) => d.x)), dcy = buf(Float32Array.from(DISTRICTS, (d) => d.y));
    const stage = {};
    for (const c of [...VCOLS_F, ...VCOLS_I]) stage[c] = buf(CR * 4);

    const sim = {
        N, E, nChunks, col, eb, frame: 0, simTime: 0, timeScale: 6, running: true,
        syncs: 0, lastSyncMs: 0, lastChunks: [], nextChunk: 0,
        /** The buffer holding the latest complete per-edge counts. */
        get load() { return loads[sim.frame & 1]; },
        step,
        sync,
        setClosed,
    };

    /** One step of dt real seconds (scaled by timeScale). */
    function step(dt) {
        const sdt = Math.min(dt, 1 / 20) * sim.timeScale;
        const prev = loads[sim.frame & 1], next = loads[(sim.frame + 1) & 1];
        kStep.dispatch(N, N, sdt, sim.frame,
            col.x, col.y, col.speed, col.t, col.edge, col.tx, col.ty, col.trips, col.delay, col.kind, kfac,
            eb.src, eb.dst, eb.len, eb.limit, eb.cap, eb.closed, eb.rowStart, eb.nodeX, eb.nodeY,
            prev, next, dcx, dcy, DISTRICTS.length);
        kZero.dispatch(E, prev);
        sim.frame++;
        sim.simTime += sdt;
    }

    /** Edges whole, vehicles CHUNKS_PER_SYNC chunks (rotating); then the derived edge columns. */
    function sync(chunks = CHUNKS_PER_SYNC) {
        const t0 = performance.now();
        const done = [];
        for (let n = 0; n < chunks; n++) {
            const c = sim.nextChunk;
            sim.nextChunk = (sim.nextChunk + 1) % nChunks;
            for (const name of VCOLS_F) {
                kSliceF.dispatch(CR, col[name], stage[name], c * CR);
                vehicles.readFromKernelBuffer(c, name, stage[name]);
            }
            for (const name of VCOLS_I) {
                kSliceI.dispatch(CR, col[name], stage[name], c * CR);
                vehicles.readFromKernelBuffer(c, name, stage[name]);
            }
            done.push(c);
        }
        for (const name of ['x', 'y', 'delay']) vehicles.notifyColumnUpdated(name);
        edges.readFromKernelBuffer('load', sim.load);
        deriveEdgeState(edges);
        sim.lastChunks = done;
        sim.lastSyncMs = performance.now() - t0;
        sim.syncs++;
    }

    /** Close or reopen an edge and its reverse: the table first, then the GPU's copy of the column. */
    function setClosed(edgeId, closed) {
        const r = edges.query().where(q.eq('id', edgeId)).toArray()[0];
        if (!r) return;
        edges.updateWhere(q.or(q.eq('id', edgeId), q.and(q.eq('src', r.dst), q.eq('dst', r.src))), { closed });
        eb.closed.write(Int32Array.from(edges.columnArray('closed'), (v) => (v ? 1 : 0)));
        deriveEdgeState(edges);
    }

    deriveEdgeState(edges);
    return sim;
}

/**
 * ratio = load / cap, and cost = the expected travel time in seconds at that
 * load (the step kernel's speed model); a closed road costs an hour. Two JIT
 * updateWhere passes over the edges table.
 */
export function deriveEdgeState(edges) {
    const q = bro.table;
    const ratio = q.col('load').div(q.col('cap'));
    edges.updateWhere(q.ge('id', 0), { ratio });
    edges.updateWhere(q.eq('closed', false), {
        cost: q.col('len').div(q.col('limit')).mul(q.lit(1.0).add(q.lit(3.0).mul(q.col('ratio')).mul(q.col('ratio')).mul(q.col('ratio')))),
    });
    edges.updateWhere(q.eq('closed', true), { cost: 3600 });
}
