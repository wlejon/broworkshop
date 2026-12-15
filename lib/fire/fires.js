// fires.js — orchestrates one or more fires over a collection of wood pieces.
// In interactive scene mode (`async: true` by default when `scene` is given):
//   • 3D buoyant fluid simulation runs off-frame on Vulkan's async compute queue
//     via bro.kernel.background() at ~30 Hz (0 ms on the main graphics frame).
//   • Wood combustion, pyrolysis, and ember radiative exchange run off the main
//     thread in a dedicated Web Worker (wood_worker.js) at ~20 Hz.
// In headless test mode (`async: false` when `scene === null`), runs the same
// fast flat-buffer solver synchronously.

import { createGas } from "/lib/fire/gas.js";
import { createFlames } from "/lib/fire/look.js";
import { createSparks } from "/lib/fire/sparks.js";
import { createFireSound } from "/lib/fire/sound.js";
import { sootGlow, glowTexture, GLOW_FROM, GLOW_TO, GLOW_N } from "/lib/fire/glow.js";
import {
    stepWoodBatch, SEG_IN_STRIDE, SEG_GAS_STRIDE, SEG_OUT_STRIDE, FIRE_IN_STRIDE,
} from "/lib/fire/wood_sim.js";

const T0 = 290;
const SPARKS_PER_M2 = 4;
// The share of a wood's steam that shows as pale smoke: in the hot plume its
// water is a clear vapour; only what tar it carries, and what condenses at
// the plume's cool edge, is seen.
const STEAM_SEEN = 0.1;
const table = glowTexture().data;
const glowOutScratch = [0, 0, 0, 0];
const glowAt = (T) => {
    const u = (T - GLOW_FROM) / (GLOW_TO - GLOW_FROM) * (GLOW_N - 1);
    if (u <= 0) { glowOutScratch[0] = glowOutScratch[1] = glowOutScratch[2] = glowOutScratch[3] = 0; return glowOutScratch; }
    const i = Math.min(Math.floor(u), GLOW_N - 2), f = Math.min(u - i, 1);
    const i4 = 4 * i;
    glowOutScratch[0] = table[i4] * (1 - f) + table[i4 + 4] * f;
    glowOutScratch[1] = table[i4 + 1] * (1 - f) + table[i4 + 5] * f;
    glowOutScratch[2] = table[i4 + 2] * (1 - f) + table[i4 + 6] * f;
    glowOutScratch[3] = table[i4 + 3] * (1 - f) + table[i4 + 7] * f;
    return glowOutScratch;
};

// Rotate local Y-axis scalar `len` by quaternion pose[3..6], writing world pos into dst[off..off+2]
function segWorldPos(pose, len, dst, off) {
    const qx = pose[3], qy = pose[4], qz = pose[5], qw = pose[6];
    const ux = 2 * (qx * qy - qw * qz);
    const uy = 1 - 2 * (qx * qx + qz * qz);
    const uz = 2 * (qy * qz + qw * qx);
    dst[off] = pose[0] + ux * len;
    dst[off + 1] = pose[1] + uy * len;
    dst[off + 2] = pose[2] + uz * len;
}

/**
 * Fires in `scene` (or none drawn without one), up to `most` at once.
 * `cell` sets the 32x64x32 volume voxel size in meters (default 0.06 m -> 1.92 x 3.84 x 1.92 m).
 * `anchors` [[x, z, r], …]: hearths; a fire lit within one stands centred on it.
 * `grid` [NX, NY, NZ]: each fire's gas at more cells than 32 x 64 x 32 (gas.js).
 */
export async function createFires({
    scene = null, audio = null, most = 3, cell = 0.06, ground = 0, knobs = {}, async = Boolean(scene), anchors = [], grid = null,
} = {}) {
    const fires = [];
    const spare = [];
    const tint = (() => { const c = sootGlow(1350), m = Math.max(...c, 1e-6); return c.map((v) => v / m); })();

    // Dedicated Web Worker for off-main-thread wood combustion when async is enabled
    let worker = null;
    let workerBusy = false;
    let workerPendingRefs = null;
    let workerPendingId = 0;
    let workerOwed = 0, workerSentAt = 0, workerSentDt = 0;
    const WOOD_STEP = 1 / 20;
    // (The wood's steps so far: how many, the fire's seconds they covered,
    // and the wall ms they took, sent to returned: behind if the seconds
    // fall short of the fire's own.)
    const woodStats = { jobs: 0, fireS: 0, busyMs: 0 };

    if (async && typeof Worker === 'function') {
        try {
            worker = new Worker(new URL('./wood_worker.js', import.meta.url), { type: 'module' });
            worker.onmessage = (e) => {
                const { id, segCount, segOut } = e.data;
                workerBusy = false;
                woodStats.jobs++;
                woodStats.fireS += workerSentDt;
                woodStats.busyMs += Date.now() - workerSentAt;
                if (id !== workerPendingId || !workerPendingRefs) return;
                applyWoodResults(workerPendingRefs, segCount, segOut);
                workerPendingRefs = null;
            };
            worker.onerror = (err) => {
                console.error('fires: wood_worker error, falling back to sync wood sim:', err?.message ?? err);
                worker = null;
                workerBusy = false;
                workerPendingRefs = null;
            };
        } catch (err) {
            console.warn('fires: Worker unavailable, using sync wood sim:', err?.message ?? err);
            worker = null;
        }
    }

    function applyWoodResults(refs, segCount, segOut) {
        const n = Math.min(refs.length, segCount);
        for (let i = 0; i < n; i++) {
            const s = refs[i];
            if (!s) continue;
            const o = i * SEG_OUT_STRIDE;
            s.Ts = segOut[o];
            s.Tc = segOut[o + 1];
            s.char = segOut[o + 2];
            s.ash = segOut[o + 3];
            s.r = segOut[o + 4];
            s.fuel = segOut[o + 5];
            s.steam = segOut[o + 6];
            s.gives = segOut[o + 7];
            // (A match held to it while the step was out is kept: the step
            // knew nothing of it, and would put it out.)
            if (s.torchFor === s.torchSent) s.torchFor = segOut[o + 8];
            s.flaming = segOut[o + 9] > 0.5;
        }
    }

    // Reusable flat scratch buffers (zero GC per frame)
    let capSegs = 256;
    let posFlat = new Float32Array(capSegs * 3);
    let segInBuf = new Float32Array(capSegs * SEG_IN_STRIDE);
    let segGasBuf = new Float32Array(capSegs * SEG_GAS_STRIDE);
    let segOutSync = new Float32Array(capSegs * SEG_OUT_STRIDE);
    let homeIdx = new Int32Array(capSegs);
    const fireInBuf = new Float32Array(Math.max(most, 4) * FIRE_IN_STRIDE);

    const ensureCap = (n) => {
        if (n <= capSegs) return;
        capSegs = Math.max(n * 2, 512);
        posFlat = new Float32Array(capSegs * 3);
        segInBuf = new Float32Array(capSegs * SEG_IN_STRIDE);
        segGasBuf = new Float32Array(capSegs * SEG_GAS_STRIDE);
        segOutSync = new Float32Array(capSegs * SEG_OUT_STRIDE);
        homeIdx = new Int32Array(capSegs);
    };

    async function start(at) {
        let gas = spare.pop();
        if (gas) {
            gas.reset();
        } else {
            gas = await createGas({ cell, knobs, grid });
        }
        const foot = [at[0], ground, at[2]];
        const fire = {
            gas, foot, quiet: 0, power: 0, emberGlow: 0,
            flames: null, sparks: null, light: null, over: null, sound: null,
            places: new Float32Array(gas.maxProbes * 4),
            t: 0, lumMean: 0,
            shines: [0, 0, 0],
            smoothHeart: [0, 0.35, 0],
            smoothLum: 0,
            handed: { fuel: 0, sources: 0, dt: 0 },
            shadowRadius: Math.min(gas.extent[0] * 0.45, 1.25),
        };
        if (scene) {
            fire.flames = await createFlames(scene, gas, foot);
            fire.sparks = await createSparks(scene, gas, foot);
            fire.light = scene.createLight({
                type: 'point', color: tint, intensity: 0, range: 35, radius: 0.25,
                castsShadow: true, position: [foot[0], foot[1] + 0.35, foot[2]],
            });
            fire.over = scene.createLight({
                type: 'point', color: tint, intensity: 0, range: 35, radius: 0.55,
                castsShadow: false, position: [foot[0], foot[1] + 0.85, foot[2]],
            });
        }
        if (audio) {
            fire.sound = createFireSound(audio, foot);
        }
        fires.push(fire);
        return fire;
    }

    const within = (fire, x, y, z) => {
        const ext = fire.gas.extent, m = 2.5 * fire.gas.cell;
        return Math.abs(x - fire.foot[0]) < ext[0] * 0.5 - m
            && Math.abs(z - fire.foot[2]) < ext[2] * 0.5 - m
            && (y - fire.foot[1]) < ext[1] * 0.65;
    };

    const fling = (f, at, r, n, heat, fast = 1.0) => {
        f.sound?.crack(at, n);
        if (!f.sparks) return;
        for (let k = 0; k < n; k++) {
            const a = 2 * Math.PI * Math.random();
            const out = fast * (0.3 + 0.7 * Math.random());
            f.sparks.spark({
                at: [at[0] + (Math.random() - 0.5) * Math.max(r * 2, 0.06), at[1] + r, at[2] + (Math.random() - 0.5) * Math.max(r * 2, 0.06)],
                v: [out * Math.cos(a), 0.5 + fast * (0.4 + 0.9 * Math.random()), out * Math.sin(a)],
                heat: Math.max(heat, 1150) + 320 * Math.random(),
                // (Most specks a fifth of a millimetre or so, a few near half,
                // glowing a second or two before they burn away.)
                r: 0.0001 * Math.exp(1.6 * Math.random() ** 1.5),
            });
        }
    };

    let starting = null;
    let probeCountdown = 0;

    return {
        fires,
        /** Total glowing ember bed heat (0..1+) for the primary fire pit shader. */
        emberGlow: 0,
        /** The wood's steps so far: { jobs, fireS, busyMs }. */
        woodStats,

        /**
         * What each drawn frame needs between steps, `dt` s of the fire's
         * time: its flames' own clock, which their tongues ride, and its
         * sparks' flight (a kernel). Cheap; everything else is step's.
         */
        frame(dt) {
            for (const f of fires) {
                f.drawnT = (f.drawnT ?? f.t) + dt;
                f.flames?.update(f.drawnT);
                if (f.sparkArgs) f.sparks?.step(dt, scene.cameraEye, f.sparkArgs);
            }
        },

        async step(dt, wood, wind = [0, 0]) {
            // 1. Count total segments & compute world positions into flat array
            let segCount = 0;
            for (let p = 0; p < wood.length; p++) segCount += wood[p].piece.n;
            ensureCap(segCount);

            const fireCount = fires.length;
            let idx = 0;
            for (let p = 0; p < wood.length; p++) {
                const w = wood[p], piece = w.piece, pose = w.pose, segs = piece.segs;
                const carried = w.carried;
                for (let i = 0; i < piece.n; i++) {
                    segWorldPos(pose, piece.along(i), posFlat, 3 * idx);
                    let fIdx = -1;
                    if (!carried) {
                        const px = posFlat[3 * idx], py = posFlat[3 * idx + 1], pz = posFlat[3 * idx + 2];
                        for (let fi = 0; fi < fireCount; fi++) {
                            if (within(fires[fi], px, py, pz)) { fIdx = fi; break; }
                        }
                    }
                    homeIdx[idx] = fIdx;
                    idx++;
                }
            }

            // 2. Start a new fire if a burning segment lies outside all existing fires
            if (!starting && fireCount < most) {
                let sIdx = 0;
                outer: for (let p = 0; p < wood.length; p++) {
                    const w = wood[p], segs = w.piece.segs;
                    if (w.carried) { sIdx += segs.length; continue; }
                    for (let i = 0; i < segs.length; i++, sIdx++) {
                        const s = segs[i];
                        if (homeIdx[sIdx] >= 0) continue;
                        if (s.fuel <= 2e-5 && s.Ts <= 700 && s.torchFor <= 0) continue;
                        const px = posFlat[3 * sIdx], py = posFlat[3 * sIdx + 1], pz = posFlat[3 * sIdx + 2];
                        let farEnough = true;
                        for (let fi = 0; fi < fireCount; fi++) {
                            const f = fires[fi];
                            const minSep = Math.max(0.95, f.gas.extent[0] * 0.55);
                            if (Math.hypot(px - f.foot[0], pz - f.foot[2]) <= minSep) { farEnough = false; break; }
                        }
                        if (farEnough) {
                            // (Alight within a hearth laid for it, the fire stands
                            // over the whole hearth, not over its first twig.)
                            const hearth = anchors.find(([hx, hz, hr]) => Math.hypot(px - hx, pz - hz) < hr);
                            const at = hearth ? [hearth[0], py, hearth[1]] : [px, py, pz];
                            starting = start(at).then(() => { starting = null; }, (e) => {
                                starting = null;
                                console.error(`fires: a fire would not start: ${e?.stack ?? e}`);
                            });
                            break outer;
                        }
                    }
                }
            }

            // 3. Step wood thermal & combustion sim (off-main-thread Worker at ~20 Hz when async!)
            workerOwed = Math.min(workerOwed + dt, 0.2);
            const runWoodNow = worker
                ? (!workerBusy && workerOwed >= WOOD_STEP - 1e-4)
                : true;

            if (runWoodNow && segCount > 0) {
                const woodDt = worker ? workerOwed : dt;
                if (worker) workerOwed = 0;

                const refs = worker ? new Array(segCount) : null;
                let si = 0;
                for (let p = 0; p < wood.length; p++) {
                    const w = wood[p], piece = w.piece, segs = piece.segs;
                    const carriedBit = w.carried ? 2 : 0;
                    for (let i = 0; i < segs.length; i++, si++) {
                        const s = segs[i];
                        if (refs) refs[si] = s;
                        const o = si * SEG_IN_STRIDE;
                        segInBuf[o] = posFlat[3 * si];
                        segInBuf[o + 1] = posFlat[3 * si + 1];
                        segInBuf[o + 2] = posFlat[3 * si + 2];
                        segInBuf[o + 3] = s.Ts;
                        segInBuf[o + 4] = s.Tc;
                        segInBuf[o + 5] = s.char;
                        segInBuf[o + 6] = s.ash;
                        segInBuf[o + 7] = s.r;
                        segInBuf[o + 8] = s.wetShare;
                        segInBuf[o + 9] = piece.area(i);
                        segInBuf[o + 10] = s.torch;
                        segInBuf[o + 11] = s.torchFor;
                        s.torchSent = s.torchFor;
                        let flags = (s.flaming ? 1 : 0) | carriedBit;
                        if (i > 0 && segs[i - 1].flaming) flags |= 4;
                        if (i + 1 < segs.length && segs[i + 1].flaming) flags |= 8;
                        if (s.gas) {
                            flags |= 16;
                            const go = si * SEG_GAS_STRIDE;
                            segGasBuf[go] = s.gas[0];
                            segGasBuf[go + 1] = s.gas[1];
                            segGasBuf[go + 2] = s.gas[2];
                            segGasBuf[go + 3] = s.gas[3];
                        }
                        segInBuf[o + 12] = flags;
                        segInBuf[o + 13] = p;
                    }
                }
                for (let fi = 0; fi < fireCount; fi++) {
                    const f = fires[fi], fo = fi * FIRE_IN_STRIDE;
                    fireInBuf[fo] = f.foot[0];
                    fireInBuf[fo + 1] = f.foot[1];
                    fireInBuf[fo + 2] = f.foot[2];
                    fireInBuf[fo + 3] = f.power;
                    fireInBuf[fo + 4] = f.gas.extent[0] * 0.5;
                }

                if (worker) {
                    workerBusy = true;
                    workerPendingId++;
                    workerSentAt = Date.now();
                    workerSentDt = woodDt;
                    workerPendingRefs = refs;
                    const inCopy = segInBuf.slice(0, segCount * SEG_IN_STRIDE);
                    const gasCopy = segGasBuf.slice(0, segCount * SEG_GAS_STRIDE);
                    const fireCopy = fireInBuf.slice(0, Math.max(fireCount, 1) * FIRE_IN_STRIDE);
                    worker.postMessage(
                        { id: workerPendingId, dt: woodDt, segCount, segIn: inCopy, segGas: gasCopy, fireCount, fireIn: fireCopy, wind: [wind[0], wind[1]] },
                        [inCopy.buffer, gasCopy.buffer, fireCopy.buffer]
                    );
                } else {
                    stepWoodBatch(woodDt, segCount, segInBuf, segGasBuf, fireCount, fireInBuf, segOutSync, wind);
                    let k = 0;
                    for (let p = 0; p < wood.length; p++) {
                        const segs = wood[p].piece.segs;
                        for (let i = 0; i < segs.length; i++, k++) {
                            const s = segs[i], o = k * SEG_OUT_STRIDE;
                            s.Ts = segOutSync[o];
                            s.Tc = segOutSync[o + 1];
                            s.char = segOutSync[o + 2];
                            s.ash = segOutSync[o + 3];
                            s.r = segOutSync[o + 4];
                            s.fuel = segOutSync[o + 5];
                            s.steam = segOutSync[o + 6];
                            s.gives = segOutSync[o + 7];
                            s.torchFor = segOutSync[o + 8];
                            s.flaming = segOutSync[o + 9] > 0.5;
                        }
                    }
                }
            }

            // 4. Step each fire's async 3D fluid, flames, sparks, light, and audio
            probeCountdown -= dt;
            const doProbe = probeCountdown <= 0;
            if (doProbe) probeCountdown = 0.08; // probe gas at wood ~12 Hz (plenty for thermal feedback!)

            let maxEmberGlow = 0;
            for (let fi = fires.length - 1; fi >= 0; fi--) {
                const f = fires[fi];
                const sources = [];
                const tags = doProbe ? [] : null;
                let power = 0, probeN = 0, fuelSum = 0;
                let embR = 0, embG = 0, embB = 0, emberLum = 0, emberAt = 0, hotSegCount = 0;
                const fx = f.foot[0], fy = f.foot[1], fz = f.foot[2], fCell = f.gas.cell;

                let si = 0;
                for (let p = 0; p < wood.length; p++) {
                    const w = wood[p], piece = w.piece, segs = piece.segs, pose = w.pose;
                    // Segment half-vector along piece Y
                    const qx = pose[3], qy = pose[4], qz = pose[5], qw = pose[6];
                    const halfLen = piece.length / Math.max(1, piece.n) * 0.5;
                    const hx = 2 * (qx * qy - qw * qz) * halfLen;
                    const hy = (1 - 2 * (qx * qx + qz * qz)) * halfLen;
                    const hz = 2 * (qy * qz + qw * qx) * halfLen;

                    for (let i = 0; i < segs.length; i++, si++) {
                        if (homeIdx[si] !== fi) continue;
                        const s = segs[i];
                        const ax = posFlat[3 * si] - fx;
                        const ay = posFlat[3 * si + 1] - fy;
                        const az = posFlat[3 * si + 2] - fz;

                        if (doProbe && probeN < f.gas.maxProbes) {
                            const po = 4 * probeN;
                            f.places[po] = ax; f.places[po + 1] = ay; f.places[po + 2] = az; f.places[po + 3] = 0;
                            tags.push(s);
                            probeN++;
                        }
                        if (s.fuel > 0 || s.steam > 0) {
                            // Bias fuel slightly inward toward the fire chimney and upward along the log
                            // (fresh outside air drafts inward, leaving outer charred bark & glowing cracks visible!)
                            const rHoriz = Math.hypot(ax, az);
                            const pull = rHoriz > 0.05 ? Math.min(rHoriz * 0.20, 0.065) / rHoriz : 0;
                            const heat = s.flaming ? 1.15 : Math.max(0, (s.gives - T0) / 1000);
                            const run = sources.length ? sources[sources.length - 1] : null;
                            if (run && run.piece === p && run.last === i - 1 && run.lit === s.flaming) {
                                // (The segment before it on the same piece gives too:
                                // one capsule along both, so a pile of long branches
                                // stays within the gas's sources.)
                                // (Each segment is two half-vectors long: the run's
                                // middle moves one on, its half-length grows one.)
                                run.at[0] += hx; run.at[1] += hy; run.at[2] += hz;
                                run.along[0] += hx; run.along[1] += hy; run.along[2] += hz;
                                run.r = Math.max(run.r, s.r + 0.42 * fCell);
                                run.fuel += s.fuel;
                                run.pale += s.steam * STEAM_SEEN;
                                run.heat = Math.max(run.heat, heat);
                                run.n++;
                                run.last = i;
                            } else {
                                // (However many: the gas merges them by place
                                // past what it takes.)
                                sources.push({
                                    at: [ax * (1 - pull), ay + 0.35 * s.r, az * (1 - pull)],
                                    along: [hx, hy, hz],
                                    r: s.r + 0.42 * fCell,
                                    fuel: s.fuel,
                                    heat,
                                    pale: s.steam * STEAM_SEEN,
                                    piece: p, last: i, n: 1, lit: s.flaming,
                                });
                            }
                            power += s.fuel * 15e6;
                            fuelSum += s.fuel;
                        }
                        if (s.torchFor > 0) {
                            sources.push({
                                at: [ax, Math.max(ay - s.r, 0.5 * fCell), az],
                                r: 1.4 * fCell,
                                fuel: 350 / 15e6,
                                heat: 1.15,
                                pale: 0,
                            });
                            power += 350;
                        }
                        if (s.Ts > 680 && s.r > 0.002) {
                            hotSegCount++;
                            const L = glowAt(s.Ts);
                            const A = piece.area(i) * (1 - 0.75 * s.ash) * 0.225;
                            embR += L[0] * A; embG += L[1] * A; embB += L[2] * A;
                            emberLum += L[3] * A;
                            emberAt += L[3] * A * ay;
                        }
                    }
                }

                f.power += (power - f.power) * Math.min(1, dt / 0.35);
                const wantEmber = Math.min(1.25, Math.sqrt(Math.max(f.power / 1000, 0) / 90) * 0.75 + Math.min(hotSegCount / 20, 0.65));
                f.emberGlow += (wantEmber - f.emberGlow) * Math.min(1, dt / 1.8);
                if (f.emberGlow > maxEmberGlow) maxEmberGlow = f.emberGlow;

                if (doProbe && probeN > 0) {
                    const back = f.gas.probe(f.places, probeN, tags);
                    if (back && back.tag) {
                        const vals = back.values;
                        for (let k = 0; k < back.tag.length; k++) {
                            const s = back.tag[k];
                            if (!s) continue;
                            if (!s.gas) s.gas = [vals[4 * k], vals[4 * k + 1], vals[4 * k + 2], vals[4 * k + 3]];
                            else {
                                s.gas[0] = vals[4 * k];
                                s.gas[1] = vals[4 * k + 1];
                                s.gas[2] = vals[4 * k + 2];
                                s.gas[3] = vals[4 * k + 3];
                            }
                        }
                    }
                }

                // Step 3D fluid (async compute at 30 Hz in scene mode, sync in tests!)
                f.gas.step(dt, sources, wind, { async, meter: Boolean(scene || audio) });
                f.handed = { fuel: fuelSum, sources: sources.length, dt };
                f.t += dt;

                // Read async radiance & smoothly flicker at 60+ Hz
                const shone = f.gas.glow() ?? { rgb: [0, 0, 0], at: 0.35, center: [0, 0.35, 0] };
                const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
                // Scale firelight smoothly so both campfires and huge bonfires bathe the
                // stone ring, gravel, and clearing in warm dancing firelight!
                const kW = Math.max(f.power / 1000, 0.1);
                const fluidLum = lum(shone.rgb);
                const targetCd = Math.min(340 + 580 * Math.pow(kW, 0.56), 6200);
                const useFluid = fluidLum > 10;
                const scaleF = useFluid ? Math.min(targetCd / Math.max(fluidLum, 1), 2.2) : 0;
                // Warm rich firelight chromaticity (deep amber-orange)
                const flR = useFluid ? shone.rgb[0] * scaleF : targetCd * 1.0;
                const flG = useFluid ? shone.rgb[1] * scaleF * 0.82 : targetCd * 0.40;
                const flB = useFluid ? shone.rgb[2] * scaleF * 0.58 : targetCd * 0.08;
                const flameLum = useFluid ? fluidLum * scaleF : targetCd * 0.52;

                // Continuous organic multi-frequency fire flicker at full render frame rate
                const ft = f.t;
                const flick = 1.0 + 0.11 * Math.sin(ft * 10.7) + 0.07 * Math.sin(ft * 17.9 + 1.4) + 0.045 * Math.sin(ft * 29.3 + 2.7);
                const embScale = Math.min(1.0, 900 / Math.max(emberLum, 1));
                f.shines = [
                    (flR + embR * embScale) * flick,
                    (flG + embG * embScale) * flick,
                    (flB + embB * embScale) * flick,
                ];

                const totLum = Math.max(flameLum + emberLum * embScale, 1e-6);
                const targetX = (shone.center ? shone.center[0] : 0) * (flameLum / totLum) + 0.05 * Math.sin(ft * 7.3);
                const targetY = Math.max((shone.at * flameLum + emberAt * embScale) / totLum, 0.28);
                const targetZ = (shone.center ? shone.center[2] : 0) * (flameLum / totLum) + 0.05 * Math.cos(ft * 6.4);
                const alphaH = Math.min(1, dt * 8);
                f.smoothHeart[0] += (targetX - f.smoothHeart[0]) * alphaH;
                f.smoothHeart[1] += (targetY - f.smoothHeart[1]) * alphaH;
                f.smoothHeart[2] += (targetZ - f.smoothHeart[2]) * alphaH;

                if (f.flames) {
                    f.flames.update(null, { fire: f.shines, heart: f.smoothHeart });
                }

                // Sparks & crackles
                if (f.sparks || f.sound) {
                    // (A fire throws sparks now and then: a trickle off its hot
                    // char, a few at a time when a pocket of steam pops, and
                    // the most it can throw in a second grows only slowly
                    // with its size; a big fire's sparks ride faster.)
                    const fast = 1 + Math.min(Math.sqrt(f.power / 150000), 2.0);
                    f.sparkRoom = Math.min((f.sparkRoom ?? 0) + dt * (6 + 10 * Math.sqrt(f.power / 1e6)), 24);
                    let sIdx2 = 0;
                    for (let p = 0; p < wood.length; p++) {
                        const piece = wood[p].piece, segs = piece.segs;
                        for (let i = 0; i < segs.length; i++, sIdx2++) {
                            if (homeIdx[sIdx2] !== fi) continue;
                            const s = segs[i];
                            if (s.r <= 0.002) continue;
                            const hot = s.char > 0.0004 ? Math.min(Math.max((s.Ts - 820) / 300, 0), 1) : 0;
                            if (hot > 0 && f.sparkRoom >= 1 && Math.random() < SPARKS_PER_M2 * piece.area(i) * hot * (s.flaming ? 1 : 0.35) * dt) {
                                f.sparkRoom -= 1;
                                fling(f, [posFlat[3 * sIdx2], posFlat[3 * sIdx2 + 1], posFlat[3 * sIdx2 + 2]], s.r, 1, s.Ts, 0.8 + 0.3 * fast);
                            }
                            if (s.steam > 2e-6 && s.char > 0.002 && Math.random() < 0.006 * dt) {
                                const n = 2 + Math.floor(5 * Math.random());
                                if (f.sparkRoom >= n) {
                                    f.sparkRoom -= n;
                                    fling(f, [posFlat[3 * sIdx2], posFlat[3 * sIdx2 + 1], posFlat[3 * sIdx2 + 2]], s.r, n, Math.max(s.Ts, 1000), 1.6 + 0.4 * fast);
                                } else f.sound?.crack([posFlat[3 * sIdx2], posFlat[3 * sIdx2 + 1], posFlat[3 * sIdx2 + 2]], 1);
                            }
                        }
                    }
                    f.sparkArgs = { power: f.power, wind: [wind[0], wind[1]], radius: f.gas.extent[0] * 0.35 };
                }

                // Audio
                if (f.sound) {
                    const lumNow = lum(f.shines);
                    f.lumMean += (lumNow - f.lumMean) * Math.min(1, dt / 3);
                    let steam = 0, sIdx3 = 0;
                    for (let p = 0; p < wood.length; p++) {
                        const segs = wood[p].piece.segs;
                        for (let i = 0; i < segs.length; i++, sIdx3++) {
                            if (homeIdx[sIdx3] === fi) steam += segs[i].steam;
                        }
                    }
                    f.sound.update(dt, { power: f.power, flare: f.lumMean > 0 ? lumNow / f.lumMean : 1, steam });
                }

                // Dynamic warm fire lighting (shadowed core + unshadowed upper flame fill)
                if (f.light) {
                    const top = Math.max(f.shines[0], f.shines[1], f.shines[2], 1e-6);
                    const color = [f.shines[0] / top, f.shines[1] / top, f.shines[2] / top];
                    const tall = Math.max(0.35, 0.24 * Math.pow(kW, 0.4) - 0.15);
                    const overShare = Math.min(Math.max(tall / (tall + 0.65), 0.30), 0.58);
                    f.light.color = color;
                    f.light.intensity = top * (1 - overShare);
                    // (No lower than 0.55 m: a fire's light comes from its
                    // whole flame, not a point on its bed, and from lower
                    // the ground under it was lit to a white spot.)
                    f.light.position = [fx + f.smoothHeart[0], fy + Math.max(f.smoothHeart[1], 0.55), fz + f.smoothHeart[2]];
                    f.light.radius = Math.min(Math.max(0.28 + 0.16 * Math.pow(kW, 0.35), 0.32), 1.35);
                    f.over.color = color;
                    f.over.intensity = top * overShare;
                    f.over.position = [fx + f.smoothHeart[0] * 0.5, fy + Math.max(f.smoothHeart[1] + 0.35, 0.7 * tall), fz + f.smoothHeart[2] * 0.5];
                }

                f.quiet = power > 0 ? 0 : f.quiet + dt;
                if (f.quiet > 14) {
                    fires.splice(fi, 1);
                    f.flames?.node.destroy();
                    f.sparks?.destroy();
                    f.sound?.destroy();
                    f.light?.destroy();
                    f.over?.destroy();
                    spare.push(f.gas);
                }
            }
            this.emberGlow = maxEmberGlow;

            // Clear gas reference for segments outside any fire
            let si4 = 0;
            for (let p = 0; p < wood.length; p++) {
                const segs = wood[p].piece.segs;
                for (let i = 0; i < segs.length; i++, si4++) {
                    if (homeIdx[si4] < 0) segs[i].gas = null;
                }
            }
        },

        fling(at, n, heat = 1150, r = 0.02) {
            // (A piece breaking throws a shower, but a heap of them breaking
            // at once no more than the fire's room for sparks.)
            const f = fires.find((f) => within(f, at[0], at[1], at[2]));
            if (!f) return;
            const k = Math.min(n, Math.floor(f.sparkRoom ?? n));
            f.sparkRoom = (f.sparkRoom ?? n) - k;
            if (k > 0) fling(f, at, r, k, heat, 1.8);
            else f.sound?.crack(at, 1);
        },

        /** Destroy all active fires (used when switching bonfire presets). */
        clear() {
            for (const f of fires) {
                f.flames?.node.destroy();
                f.sparks?.destroy();
                f.sound?.destroy();
                f.light?.destroy();
                f.over?.destroy();
                spare.push(f.gas);
            }
            fires.length = 0;
            workerPendingRefs = null;
            workerOwed = 0;
            this.emberGlow = 0;
        },

        /** Terminate worker on teardown. */
        destroy() {
            this.clear();
            if (worker) { worker.terminate(); worker = null; }
        },

        settled() { return starting ?? Promise.resolve(); },
        get power() { return fires.reduce((a, f) => a + f.power, 0); },
    };
}
