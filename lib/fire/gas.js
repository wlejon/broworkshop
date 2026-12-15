// gas.js — fast 32x64x32 3D buoyant fire fluid solver (shaders/gas.bk).
// Supports off-frame async compute via bro.kernel.background() with
// double-buffered 3D volume output so the main render loop never waits on
// the fluid simulation, plus synchronous batch mode for unit tests.
import { glowTexture } from "/lib/fire/glow.js";

const NAMES = [
    'advect_field', 'advect_vel', 'burn', 'vorticity', 'forces',
    'divergence', 'press', 'project_show', 'probe', 'meter',
];
const MAX_SOURCES = 256, MAX_PROBES = 2048;
const ROW = 16;

const compiled = new Map();
/** gas.bk compiled, with any of its @knobs set otherwise. */
async function module(knobs = {}) {
    const key = JSON.stringify(knobs);
    if (!compiled.has(key)) {
        compiled.set(key, (async () => bro.kernel.compileAsync(
            await (await fetch('/lib/fire/shaders/gas.bk')).text(),
            { file: 'gas.bk', knobs }
        ))());
    }
    return compiled.get(key);
}

/**
 * A 32x64x32 buoyant fire volume with cell size `cell` m (default 0.055 m ->
 * 1.76 x 3.52 x 1.76 m). Larger `cell` scales effortlessly to giant bonfires.
 */
export async function createGas({ cell = 0.055, knobs = {}, grid = null } = {}) {
    cell = Math.max(cell, 1e-4);
    // (`grid` [NX, NY, NZ]: more cells than 32 x 64 x 32, for a big fire at a fine cell.)
    const m = await module(grid ? { ...knobs, NX: grid[0], NY: grid[1], NZ: grid[2] } : knobs);
    const { T0, RHO0, HEAT, SHOW_HEAT, SHOW_SOOT, FASTEST } = m.consts;
    const { NX, NY, NZ } = m.knobs;
    const cells = Math.max(1, NX * NY * NZ), size = [NX, NY, NZ];
    const k = Object.fromEntries(NAMES.map((n) => [n, m.kernel(`k_${n}`)]));

    const wide = () => bro.kernel.createBuffer(cells * 16);
    const thin = (n = cells) => bro.kernel.createBuffer(n * 4);

    // Fluid state buffers (ping-ponged inside compute jobs only)
    const velA = wide(), velB = wide();
    const fieldA = wide(), fieldB = wide();
    const vort = wide();
    const swell = bro.kernel.createBuffer(cells * 8);
    const div = thin(), p0 = thin(), p1 = thin();

    // Double-buffered packed unorm16 3D texture output:
    // scene renders showBufs[front] while async compute writes showBufs[1 - front]
    const showBufs = [
        bro.kernel.createBuffer(cells * 8),
        bro.kernel.createBuffer(cells * 8),
    ];
    let front = 0;

    const sourceBuf = bro.kernel.createBuffer(MAX_SOURCES * 48);
    const sourceData = new Float32Array(MAX_SOURCES * 12);
    const glowBuf = bro.kernel.createBuffer(glowTexture().data);
    const rows = bro.kernel.createBuffer(NY * ROW * 4);
    const lightRows = bro.kernel.createBuffer(NY * ROW * 4);
    const probeAt = bro.kernel.createBuffer(MAX_PROBES * 16);
    const probeOut = bro.kernel.createBuffer(MAX_PROBES * 16);
    const probeData = new Float32Array(MAX_PROBES * 4);
    const rowReadScratch = new Float32Array(NY * ROW);

    // Async state
    let bgJob = null;
    let bgBackIdx = 1;
    let bgHadMeter = false;
    let bgProbeCount = 0;
    let bgProbeTag = null;
    const litQueue = [];
    const probeQueue = [];
    let shone = null;
    let answered = null;
    let pendingProbeCount = 0;
    let pendingProbeTag = null;

    // Approximate number of cells touched by a capsule source (fast, no allocations)
    const halfX = (NX - 1) * 0.5, halfZ = (NZ - 1) * 0.5;
    const invCell = 1 / cell;
    const cellsWithin = (px, py, pz, r, ax, ay, az) => {
        const aa = ax * ax + ay * ay + az * az;
        const r2 = r * r;
        const x0 = Math.max(0, Math.floor((px - Math.abs(ax) - r) * invCell + halfX));
        const x1 = Math.min(NX - 1, Math.ceil((px + Math.abs(ax) + r) * invCell + halfX));
        const y0 = Math.max(0, Math.floor((py - Math.abs(ay) - r) * invCell - 0.5));
        const y1 = Math.min(NY - 1, Math.ceil((py + Math.abs(ay) + r) * invCell - 0.5));
        const z0 = Math.max(0, Math.floor((pz - Math.abs(az) - r) * invCell + halfZ));
        const z1 = Math.min(NZ - 1, Math.ceil((pz + Math.abs(az) + r) * invCell + halfZ));
        let n = 0;
        for (let z = z0; z <= z1; z++) {
            const dz0 = (z - halfZ) * cell - pz;
            for (let y = y0; y <= y1; y++) {
                const dy0 = (y + 0.5) * cell - py;
                for (let x = x0; x <= x1; x++) {
                    let dx = (x - halfX) * cell - px, dy = dy0, dz = dz0;
                    if (aa > 1e-12) {
                        const t = Math.min(Math.max((dx * ax + dy * ay + dz * az) / aa, -1), 1);
                        dx -= t * ax; dy -= t * ay; dz -= t * az;
                    }
                    if (dx * dx + dy * dy + dz * dz <= r2) n++;
                }
            }
        }
        return Math.max(n, 1);
    };

    // More sources than the solver takes (a big pile's hundreds of burning
    // pieces): merged by where they are, in cubes as small as keep them in
    // its budget, so none of their fuel or heat is left out.
    const merged = [];
    const mergeSources = (sources) => {
        for (let bin = 0.15; ; bin *= 1.4) {
            const by = new Map();
            for (const s of sources) {
                // (A number per cube, a box ±512 cubes each way: no string a source a frame.)
                const key = ((Math.floor(s.at[0] / bin) + 512) * 1024 + (Math.floor(s.at[1] / bin) + 512)) * 1024 + (Math.floor(s.at[2] / bin) + 512);
                let m = by.get(key);
                if (!m) by.set(key, m = { at: [0, 0, 0], w: 0, n: 0, r: 0, fuel: 0, pale: 0, heat: 0, along: null });
                const w = (s.fuel ?? 0) + (s.pale ?? 0) + 1e-9;
                m.at[0] += s.at[0] * w; m.at[1] += s.at[1] * w; m.at[2] += s.at[2] * w;
                m.w += w; m.n++;
                m.r = Math.max(m.r, s.r);
                m.fuel += s.fuel ?? 0; m.pale += s.pale ?? 0; m.heat = Math.max(m.heat, s.heat ?? 0);
            }
            if (by.size > MAX_SOURCES) continue;
            merged.length = 0;
            for (const m of by.values()) {
                m.at[0] /= m.w; m.at[1] /= m.w; m.at[2] /= m.w;
                if (m.n > 1) m.r = Math.max(m.r, 0.6 * bin);
                merged.push(m);
            }
            return merged;
        }
    };

    const packSources = (given) => {
        const sources = given.length > MAX_SOURCES ? mergeSources(given) : given;
        const count = Math.min(sources.length, MAX_SOURCES);
        let maxY = 0;
        const cell3 = cell * cell * cell;
        for (let i = 0; i < count; i++) {
            const s = sources[i];
            const r = Math.max(s.r, 0.85 * cell);
            const ax = s.along ? s.along[0] : 0;
            const ay = s.along ? s.along[1] : 0;
            const az = s.along ? s.along[2] : 0;
            const px = s.at[0], py = s.at[1], pz = s.at[2];
            const topY = py + Math.abs(ay) + r + cell;
            if (topY > maxY) maxY = topY;
            const o = 12 * i;
            sourceData[o] = px;
            sourceData[o + 1] = py;
            sourceData[o + 2] = pz;
            sourceData[o + 3] = r;
            sourceData[o + 4] = s.fuel ?? 0;
            sourceData[o + 5] = s.heat ?? 0;
            sourceData[o + 6] = s.pale ?? 0;
            sourceData[o + 7] = 1 / Math.max(cellsWithin(px, py, pz, r, ax, ay, az) * cell3, 1e-12);
            sourceData[o + 8] = ax;
            sourceData[o + 9] = ay;
            sourceData[o + 10] = az;
            sourceData[o + 11] = 0;
        }
        return { count, maxY };
    };

    let simTime = 0;
    let owed = 0;

    // Keep ping-pong velocity references cleanly swappable
    let vCur = velA, vTmp = velB;
    const recordStep = (h, count, maxY, wx, wz, showDst, iters, withMeter, probeCount) => {
        k.advect_field.dispatch(size, vCur, fieldA, fieldB, h, cell);
        k.advect_vel.dispatch(size, vCur, vTmp, h, cell);
        k.burn.dispatch(size, fieldB, vTmp, sourceBuf, fieldA, swell, count, maxY, h, cell, simTime);
        k.vorticity.dispatch(size, vTmp, vort, cell);
        k.forces.dispatch(size, vTmp, fieldA, vort, vCur, h, cell, wx, wz, simTime);
        k.divergence.dispatch(size, vCur, swell, div, p0, cell);
        for (let j = 0; j < iters; j += 2) {
            k.press.dispatch(size, p0, div, p1, cell);
            k.press.dispatch(size, p1, div, p0, cell);
        }
        k.project_show.dispatch(size, vCur, p0, fieldA, swell, vTmp, showDst, cell);
        const sw = vCur; vCur = vTmp; vTmp = sw;
        if (withMeter) {
            k.meter.dispatch([NY], vCur, fieldA, swell, glowBuf, lightRows, cell);
        }
        if (probeCount > 0) {
            k.probe.dispatch([MAX_PROBES], vCur, fieldA, swell, probeAt, probeOut, probeCount, cell);
        }
    };

    const drainReadbacks = () => {
        while (litQueue.length && litQueue[0].ready) {
            const back = litQueue.shift();
            back.read(rowReadScratch);
            back.release();
            const rgb = [0, 0, 0];
            let lum = 0, ay = 0, ax = 0, az = 0, power = 0;
            for (let y = 0; y < NY; y++) {
                const o = ROW * y;
                rgb[0] += rowReadScratch[o + 8];
                rgb[1] += rowReadScratch[o + 9];
                rgb[2] += rowReadScratch[o + 10];
                const l = rowReadScratch[o + 4];
                lum += l;
                ay += l * (y + 0.5) * cell;
                ax += rowReadScratch[o + 14];
                az += rowReadScratch[o + 15];
                power += rowReadScratch[o];
            }
            shone = {
                rgb,
                at: lum > 0 ? ay / lum : 0.25,
                center: lum > 0 ? [ax / lum, ay / lum, az / lum] : [0, 0.25, 0],
                power,
            };
        }
        while (probeQueue.length && probeQueue[0].back.ready) {
            const { back, count: n, tag: t } = probeQueue.shift();
            const values = new Float32Array(n * 4);
            back.read(values);
            back.release();
            answered = { values, tag: t };
        }
    };

    const texture = { buffer: showBufs[front], width: NX, height: NY, depth: NZ, channels: 4, format: 'unorm16' };

    // Poll completion of any in-flight background compute job; returns true if front texture swapped
    const pollAsync = () => {
        drainReadbacks();
        if (bgJob && bgJob.done) {
            front = bgBackIdx;
            texture.buffer = showBufs[front];
            if (bgHadMeter) {
                litQueue.push(lightRows.readLater(0, NY * ROW * 4));
            }
            if (bgProbeCount > 0) {
                probeQueue.push({ back: probeOut.readLater(0, bgProbeCount * 16), count: bgProbeCount, tag: bgProbeTag });
            }
            bgJob = null;
            bgHadMeter = false;
            bgProbeCount = 0;
            bgProbeTag = null;
            drainReadbacks();
            return true;
        }
        return false;
    };

    const gasGrid = {
        cell, size, consts: m.consts,
        get stores() { return { vel: vCur, gas: fieldA }; },
        extent: [NX * cell, NY * cell, NZ * cell],
        texture,
        showScale: [SHOW_HEAT, SHOW_SOOT],
        get busy() { return bgJob !== null && !bgJob.done; },
        pollAsync,

        /**
         * Advance the fluid simulation.
         * When `async: true` and `bro.kernel.background` is available, dispatches
         * onto the async compute queue at ~30 Hz into the back double-buffer so
         * the main graphics frame pays 0 ms for fluid simulation.
         */
        step(dt, sources, [wx, wz] = [0, 0], { substep = 1 / 30, iters = 8, async = false, meter = false } = {}) {
            const swapped = pollAsync();
            owed = Math.min(owed + dt, 0.12);

            if (async && typeof bro.kernel.background === 'function') {
                // Don't start a new async job until the previous one finished
                // and enough virtual time accumulated (~30 Hz sim rate).
                if (bgJob || owed < substep - 1e-4) return swapped;
                const h = Math.min(owed, 1 / 20);
                owed = Math.max(0, owed - h);
                simTime += h;
                const { count, maxY } = packSources(sources);
                const backIdx = 1 - front;
                const pCount = pendingProbeCount;
                const pTag = pendingProbeTag;
                pendingProbeCount = 0;
                pendingProbeTag = null;

                bgBackIdx = backIdx;
                bgHadMeter = meter;
                bgProbeCount = pCount;
                bgProbeTag = pTag;
                bgJob = bro.kernel.background(() => {
                    if (count) sourceBuf.write(sourceData.subarray(0, 12 * count));
                    if (pCount) probeAt.write(probeData.subarray(0, 4 * pCount));
                    recordStep(h, count, maxY, wx, wz, showBufs[backIdx], iters, meter, pCount);
                });
                return swapped;
            }

            // Synchronous mode (tests / tools)
            const stepH = Math.max(substep, 1e-4);
            const steps = Math.floor(owed / stepH + 1e-6);
            if (!steps) return swapped;
            owed -= steps * stepH;
            const { count, maxY } = packSources(sources);
            if (count) sourceBuf.write(sourceData.subarray(0, 12 * count));
            const pCount = pendingProbeCount;
            const pTag = pendingProbeTag;
            pendingProbeCount = 0;
            pendingProbeTag = null;
            if (pCount) probeAt.write(probeData.subarray(0, 4 * pCount));
            bro.kernel.batch(() => {
                for (let i = 0; i < steps; i++) {
                    simTime += stepH;
                    const last = i === steps - 1;
                    recordStep(stepH, count, maxY, wx, wz, showBufs[front], iters, last && meter, last ? pCount : 0);
                }
            });
            if (meter) litQueue.push(lightRows.readLater(0, NY * ROW * 4));
            if (pCount) probeQueue.push({ back: probeOut.readLater(0, pCount * 16), count: pCount, tag: pTag });
            drainReadbacks();
            return swapped;
        },

        /** Queue probe coordinates to be answered on the next sim step (zero stall). */
        probe(places, count = places.length / 4, tag = null) {
            count = Math.min(count, MAX_PROBES);
            if (count > 0) {
                probeData.set(places.subarray(0, 4 * count), 0);
                pendingProbeCount = count;
                pendingProbeTag = tag;
            }
            drainReadbacks();
            return answered;
        },

        /** Latest async flame radiance & centroid (zero stall). */
        glow() {
            drainReadbacks();
            return shone;
        },

        /** Synchronous full-grid row meter (for tests/tools). */
        meter() {
            k.meter.dispatch([NY], vCur, fieldA, swell, glowBuf, rows, cell);
            const out = new Float32Array(NY * ROW);
            rows.read(out);
            const get = (j) => Float32Array.from({ length: NY }, (_, y) => out[ROW * y + j]);
            return {
                heat: get(0), light: get(1), centre: get(2), up: get(3), seen: get(4), soot: get(5), fuel: get(6), pale: get(7),
                red: get(8), green: get(9), blue: get(10), paleUp: get(11), sootUp: get(12), fvMost: get(13),
            };
        },

        /** Synchronous gas snapshot [dT_kK, fuel, soot, o2Spent] (for slice.js / blowup.js). */
        readGas() {
            const out = new Float32Array(cells * 4);
            fieldA.read(out);
            for (let i = 0; i < out.length; i += 4) {
                const fuel = out[i], dT = out[i + 1], soot = out[i + 2];
                out[i] = dT;
                out[i + 1] = fuel;
                out[i + 2] = soot;
                out[i + 3] = Math.min(1, 2.5 * fuel);
            }
            return out;
        },

        readVel() {
            const out = new Float32Array(cells * 4);
            vCur.read(out);
            return out;
        },

        miss() {
            k.divergence.dispatch(size, vCur, swell, div, p0, cell);
            const out = new Float32Array(cells);
            div.read(out);
            let big = 0, all = 0;
            for (const v of out) { const a = Math.abs(v); if (a > big) big = a; all += a; }
            return [big, all / cells];
        },

        reset() {
            const zero4 = new Float32Array(cells * 4);
            const zero1 = new Float32Array(cells);
            const zero2u = new Uint32Array(cells * 2);
            vCur.write(zero4); vTmp.write(zero4);
            fieldA.write(zero4); fieldB.write(zero4);
            p0.write(zero1); p1.write(zero1);
            showBufs[0].write(zero2u); showBufs[1].write(zero2u);
            shone = null; answered = null; owed = 0;
        },

        RHO0, T0, HEAT,
        maxProbes: MAX_PROBES,
        maxSources: MAX_SOURCES,
    };
    return gasGrid;
}
