// wood_sim.js — zero-allocation flat-buffer wood pyrolysis, ember exchange,
// and flame-lapping solver. Runs inside wood_worker.js (off main thread) or
// synchronously for headless unit tests.

export const SEG_IN_STRIDE = 14;
// Input per segment:
//  0: px, 1: py, 2: pz
//  3: Ts, 4: Tc, 5: char, 6: ash, 7: r, 8: wetShare, 9: area
// 10: torch, 11: torchFor, 12: flags (bit0=flaming, bit1=carried, bit2=besideL, bit3=besideR, bit4=hasGas)
// 13: pieceId (int encoded as float)
export const SEG_GAS_STRIDE = 4;
// Gas per segment: [Tg, burnW, o2, up]
export const SEG_OUT_STRIDE = 10;
// Output per segment:
//  0: Ts, 1: Tc, 2: char, 3: ash, 4: r, 5: fuel, 6: steam, 7: gives, 8: torchFor, 9: flaming (0|1)

export const FIRE_IN_STRIDE = 5;
// Input per fire: [footX, footY, footZ, powerW, extentR]

const SIGMA = 5.67e-8, T0 = 290;
const RHO = 500, CP = 1700;
const VOLATILE = 0.75;
const RHO_CHAR = RHO * (1 - VOLATILE);
const K_WOOD = 0.15, K_CHAR = 0.09;
const SKIN = 1100;
const WARMS = 0.004;
const BREAKS_AT = 620;
const GASIFIES = 1.6e6;
const BOILS = 2.6e6;
const EMITS = 0.9;
const ASH_KEEPS = 0.4;
const CHAR_BURNS = 30e6;

const smooth = (a, b, x) => {
    const span = b - a;
    const t = Math.min(1, Math.max(0, (x - a) / (span > 1e-9 ? span : 1e-9)));
    return t * t * (3 - 2 * t);
};

// Reusable scratch buffers to keep GC at zero
let scratchCapacity = 0;
let emberFlux = new Float32Array(0);
let emberSeen = new Float32Array(0);
let flameIdx = new Int32Array(0);
let flameTall = new Float32Array(0);
let flameKW = new Float32Array(0);
let hotIdx = new Int32Array(0);
let hotEmit = new Float32Array(0);
const BIN = 0.35;   // m: the ground cells flames are gathered over
// m: how far hot wood's light, and a segment's own flame, is counted on other
// wood. (Further, one ember's share falls off as the distance squared, small
// beside the whole fire's light, counted apart; and a segment's flame stands
// lower, a heap's tall flames being its ground cells'. In a dense heap 1.2 m
// was thousands of neighbours each, and a step took longer than it covered.)
const RAD_REACH = 0.45;
const CELLS = 4096;      // buckets of the grid the segments are filed in
let cellX = new Int32Array(0), cellY = new Int32Array(0), cellZ = new Int32Array(0), cellNext = new Int32Array(0);
let flameK = new Int32Array(0);   // each segment's place among the flaming, or -1
const cellHead = new Int32Array(CELLS);
const cellKey = (x, y, z) => (((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) >>> 0) % CELLS;

function ensureScratch(n) {
    if (n <= scratchCapacity) return;
    scratchCapacity = Math.max(n, 256);
    cellX = new Int32Array(scratchCapacity);
    cellY = new Int32Array(scratchCapacity);
    cellZ = new Int32Array(scratchCapacity);
    cellNext = new Int32Array(scratchCapacity);
    flameK = new Int32Array(scratchCapacity);
    emberFlux = new Float32Array(scratchCapacity);
    emberSeen = new Float32Array(scratchCapacity);
    flameIdx = new Int32Array(scratchCapacity);
    flameTall = new Float32Array(scratchCapacity);
    flameKW = new Float32Array(scratchCapacity);
    hotIdx = new Int32Array(scratchCapacity);
    hotEmit = new Float32Array(scratchCapacity);
}

/**
 * Step `segCount` segments by `dt` seconds.
 * Writes updated thermal/combustion states into `segOut` (length >= segCount * SEG_OUT_STRIDE).
 * `wind` [x, z] m/s leans flames downwind: flame creeps fast with the air
 * (upward, downwind) and slowly against it (downward, upwind).
 */
export function stepWoodBatch(dt, segCount, segIn, segGas, fireCount, fireIn, segOut, wind = [0, 0]) {
    ensureScratch(segCount);
    const windX = wind[0] ?? 0, windZ = wind[1] ?? 0, windSpeed = Math.hypot(windX, windZ);
    // A flame leans downwind as it rises: its horizontal drift per metre up
    // (a 2 m/s breeze lays a small flame over ~40°, a big plume less).
    const leanSmall = Math.min(0.45 * windSpeed, 1.6), leanBig = Math.min(0.22 * windSpeed, 0.9);
    const leanDX = windSpeed > 1e-3 ? windX / windSpeed : 0, leanDZ = windSpeed > 1e-3 ? windZ / windSpeed : 0;

    // 1. Collect hot segments (for radiative ember exchange) & flaming segments (for lapping)
    let hotCount = 0;
    let flameCount = 0;
    for (let i = 0; i < segCount; i++) {
        emberFlux[i] = 0;
        emberSeen[i] = 0;
        flameK[i] = -1;
        const o = i * SEG_IN_STRIDE;
        const r = segIn[o + 7];
        if (r <= 0.002) continue;
        const Ts = segIn[o + 3];
        if (Ts > 500) {
            const ash = segIn[o + 6];
            const Ts2 = Ts * Ts, T02 = T0 * T0;
            hotIdx[hotCount] = i;
            hotEmit[hotCount] = EMITS * SIGMA * (Ts2 * Ts2 - T02 * T02) * (1 - ASH_KEEPS * ash) * segIn[o + 9];
            hotCount++;
        }
        const flags = segIn[o + 12] | 0;
        if ((flags & 1) && !(flags & 2)) {
            flameIdx[flameCount] = i;
            flameK[i] = flameCount;
            // Approximate segment flame height from current surface heat/pyrolysis
            const charDepth = segIn[o + 5];
            const solid = charDepth < r - 0.0005;
            const qIn = (solid && Ts > BREAKS_AT) ? K_CHAR * (Ts - BREAKS_AT) / Math.max(charDepth + 0.0006, 1e-6) : 0;
            const fuel = (qIn / Math.max(GASIFIES + BOILS * segIn[o + 8], 1)) * segIn[o + 9];
            flameTall[flameCount] = Math.max(0.15, 0.22 * Math.pow(Math.max(fuel * 15e3, 0.01), 0.4));
            flameKW[flameCount] = fuel * 15e3;
            flameCount++;
        }
    }

    // 2. Radiative ember exchange with spatial cutoff (max 1.2 m distance -> negligible beyond)
    // (The segments filed by the cell of a grid as wide as that reach, so
    // each hot one looks only at the 27 cells about it, not at all of a
    // pile's thousands.)
    const MAX_RAD_D2 = RAD_REACH * RAD_REACH;
    if (hotCount > 0 || flameCount > 0) {
        cellHead.fill(-1);
        for (let b = 0; b < segCount; b++) {
            const ob = b * SEG_IN_STRIDE;
            const cx = Math.floor(segIn[ob] / RAD_REACH), cy = Math.floor(segIn[ob + 1] / RAD_REACH), cz = Math.floor(segIn[ob + 2] / RAD_REACH);
            cellX[b] = cx; cellY[b] = cy; cellZ[b] = cz;
            const k = cellKey(cx, cy, cz);
            cellNext[b] = cellHead[k];
            cellHead[k] = b;
        }
    }
    for (let h = 0; h < hotCount; h++) {
        const a = hotIdx[h];
        const oa = a * SEG_IN_STRIDE;
        const ax = segIn[oa], ay = segIn[oa + 1], az = segIn[oa + 2];
        const aPiece = segIn[oa + 13];
        const eArea = hotEmit[h];
        const invArea = 1 / Math.max(segIn[oa + 9], 1e-6);
        const eSurf = eArea * invArea;
        const acx = cellX[a], acy = cellY[a], acz = cellZ[a];
        for (let ix = acx - 1; ix <= acx + 1; ix++) for (let iy = acy - 1; iy <= acy + 1; iy++) for (let iz = acz - 1; iz <= acz + 1; iz++) {
            for (let b = cellHead[cellKey(ix, iy, iz)]; b >= 0; b = cellNext[b]) {
                if (b === a || cellX[b] !== ix || cellY[b] !== iy || cellZ[b] !== iz) continue;
                const ob = b * SEG_IN_STRIDE;
                if (segIn[ob + 13] === aPiece && Math.abs(b - a) <= 1) continue;
                const dx = segIn[ob] - ax, dy = segIn[ob + 1] - ay, dz = segIn[ob + 2] - az;
                const d2 = dx * dx + dy * dy + dz * dz;
                if (d2 > MAX_RAD_D2) continue;
                const f = Math.min(segIn[oa + 9] / (2 * Math.PI * Math.max(d2, 1e-4)), 0.3);
                emberFlux[b] += f * eSurf;
                emberSeen[b] += f;
            }
        }
    }
    for (let b = 0; b < segCount; b++) {
        const sb = emberSeen[b];
        if (sb > 0.7) emberFlux[b] *= 0.7 / sb;
    }

    // 3. Each fire's flaming footprint: where it burns and how wide (its
    // light, seen from off, comes from a body that wide).
    const mergedCX = new Float32Array(fireCount);
    const mergedCZ = new Float32Array(fireCount);
    const mergedBase = new Float32Array(fireCount);
    const mergedD = new Float32Array(fireCount);
    const mergedOk = new Uint8Array(fireCount);

    for (let fi = 0; fi < fireCount; fi++) {
        const fo = fi * FIRE_IN_STRIDE;
        const fx = fireIn[fo], fy = fireIn[fo + 1], fz = fireIn[fo + 2];
        const fPower = fireIn[fo + 3], fExt = fireIn[fo + 4];
        let cnt = 0, sx = 0, sz = 0, base = 1e9;
        for (let k = 0; k < flameCount; k++) {
            const idx = flameIdx[k];
            const o = idx * SEG_IN_STRIDE;
            if (Math.abs(segIn[o] - fx) < fExt && Math.abs(segIn[o + 2] - fz) < fExt) {
                sx += segIn[o];
                sz += segIn[o + 2];
                if (segIn[o + 1] < base) base = segIn[o + 1];
                cnt++;
            }
        }
        if (cnt >= 2) {
            const cx = sx / cnt, cz = sz / cnt;
            let r2Sum = 0;
            for (let k = 0; k < flameCount; k++) {
                const idx = flameIdx[k];
                const o = idx * SEG_IN_STRIDE;
                if (Math.abs(segIn[o] - fx) < fExt && Math.abs(segIn[o + 2] - fz) < fExt) {
                    const dx = segIn[o] - cx, dz = segIn[o + 2] - cz;
                    r2Sum += dx * dx + dz * dz;
                }
            }
            mergedCX[fi] = cx;
            mergedCZ[fi] = cz;
            mergedBase[fi] = base;
            mergedD[fi] = 2 * Math.sqrt(r2Sum / cnt) + 0.08;
            mergedOk[fi] = 1;
        }
    }

    // 3b. The flames standing over what burns, ground cell by ground cell:
    // each cell's flame as tall as Heskestad's for the heat given under it
    // and its neighbours (flames side by side merge and stand taller), over
    // as wide as they burn. A heap burning in two places has two flames,
    // each lapping only the wood above and within it.
    const bins = new Map();
    for (let k = 0; k < flameCount; k++) {
        const o = flameIdx[k] * SEG_IN_STRIDE;
        const x = segIn[o], y = segIn[o + 1], z = segIn[o + 2];
        const ix = Math.floor(x / BIN), iz = Math.floor(z / BIN), key = (ix + 2048) * 4096 + (iz + 2048);
        let b = bins.get(key);
        if (!b) { b = { ix, iz, n: 0, sx: 0, sz: 0, base: 1e9, kW: 0, cx: 0, cz: 0, tall: 0, wide: 0 }; bins.set(key, b); }
        b.n++; b.sx += x; b.sz += z; b.kW += flameKW[k];
        if (y < b.base) b.base = y;
    }
    for (const b of bins.values()) { b.cx = b.sx / b.n; b.cz = b.sz / b.n; }
    for (const b of bins.values()) {
        let kW = 0, cells = 0;
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
            const nb = bins.get((b.ix + dx + 2048) * 4096 + (b.iz + dz + 2048));
            if (nb) { kW += nb.kW; cells++; }
        }
        const D = Math.sqrt(4 * cells * BIN * BIN / Math.PI);
        b.tall = Math.max(0.235 * Math.pow(Math.max(kW, 0.01), 0.4) - 1.02 * D, 0.2);
        b.wide = 0.6 * BIN;
    }

    // 4. Integrate each segment's thermal & pyrolysis ODE
    const subSteps = Math.max(1, Math.min(8, Math.ceil(dt / 0.025)));
    const h = dt / subSteps;

    for (let i = 0; i < segCount; i++) {
        const o = i * SEG_IN_STRIDE;
        const oo = i * SEG_OUT_STRIDE;
        let r = segIn[o + 7];
        if (r <= 0.002) {
            segOut[oo] = T0; segOut[oo + 1] = T0; segOut[oo + 2] = segIn[o + 5];
            segOut[oo + 3] = segIn[o + 6]; segOut[oo + 4] = r;
            segOut[oo + 5] = 0; segOut[oo + 6] = 0; segOut[oo + 7] = T0;
            segOut[oo + 8] = 0; segOut[oo + 9] = 0;
            continue;
        }

        const px = segIn[o], py = segIn[o + 1], pz = segIn[o + 2];
        let Ts = segIn[o + 3], Tc = segIn[o + 4], charD = segIn[o + 5], ash = segIn[o + 6];
        const wetShare = segIn[o + 8], A = segIn[o + 9];
        const torch = segIn[o + 10];
        let torchFor = segIn[o + 11];
        const flags = segIn[o + 12] | 0;
        let flaming = (flags & 1) !== 0;
        const moving = (flags & 2) !== 0;
        const beside = ((flags & 4) ? 1 : 0) + ((flags & 8) ? 1 : 0);
        const hasGas = (flags & 16) !== 0;

        // Flame lapping & pilot proximity
        let lap = 0;
        let nearFlame = false;
        if (bins.size) {
            const ix0 = Math.floor(px / BIN), iz0 = Math.floor(pz / BIN);
            for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
                const b = bins.get((ix0 + dx + 2048) * 4096 + (iz0 + dz + 2048));
                if (!b) continue;
                const up = py - b.base;
                if (up < -0.05 || up > b.tall) continue;
                const drift = Math.max(up, 0) * leanBig;
                const across = Math.hypot(px - b.cx - leanDX * drift, pz - b.cz - leanDZ * drift);
                const wide = b.wide * (1 - 0.35 * Math.max(up, 0) / b.tall);
                if (across < wide) {
                    // (Fullest inside and above its foot; thinning to its edge,
                    // where the air drawn in pushes it back over the fire, and
                    // only grazing what lies level with its foot.)
                    const v = (1 - 0.55 * Math.max(up, 0) / b.tall) * Math.min(1, 1.6 * (1 - across / wide)) * (0.45 + 0.55 * smooth(0, 0.15, up));
                    if (v > lap) lap = v;
                }
            }
        }
        // (Each flame on the wood about it: in the 27 grid cells round it,
        // which reach further than any one segment's flame stands.)
        const icx = cellX[i], icy = cellY[i], icz = cellZ[i];
        for (let ix = icx - 1; flameCount > 0 && ix <= icx + 1; ix++) for (let iy = icy - 1; iy <= icy + 1; iy++) for (let iz = icz - 1; iz <= icz + 1; iz++) {
            for (let fIdx = cellHead[cellKey(ix, iy, iz)]; fIdx >= 0; fIdx = cellNext[fIdx]) {
                const k = flameK[fIdx];
                if (k < 0 || fIdx === i || cellX[fIdx] !== ix || cellY[fIdx] !== iy || cellZ[fIdx] !== iz) continue;
                const fo = fIdx * SEG_IN_STRIDE;
                const dx = px - segIn[fo], dy = py - segIn[fo + 1], dz = pz - segIn[fo + 2];
                const d2 = dx * dx + dy * dy + dz * dz;
                if (d2 < 0.0049) nearFlame = true; // within 7 cm
                const fr = segIn[fo + 7];
                const up = dy + fr;
                const ft = Math.max(flameTall[k], 1e-4);
                if (up >= 0 && up <= ft) {
                    const drift = up * leanSmall;
                    const ex = dx - leanDX * drift, ez = dz - leanDZ * drift;
                    const across2 = ex * ex + ez * ez;
                    const wide = fr + 0.03 + 0.22 * up;
                    if (across2 < wide * wide) {
                        // (A flame rises off its wood: what lies above it bathes in
                        // it, what lies level beside it only in its foot's edge.)
                        const v = (1 - 0.6 * up / ft) * (0.3 + 0.7 * smooth(0, 3 * fr + 0.02, dy));
                        if (v > lap) lap = v;
                    }
                }
            }
        }

        // External radiant flux: ember neighbors + lapped flame OR distant fire radiation
        let outsideQ = emberFlux[i] + 28e3 * lap;
        if (lap === 0) {
            for (let fi = 0; fi < fireCount; fi++) {
                const fo = fi * FIRE_IN_STRIDE;
                const fPower = fireIn[fo + 3];
                if (fPower <= 10) continue;
                const tall = Math.max(0.2, 0.235 * Math.pow(fPower / 1000, 0.4) - 0.25);
                const cx = mergedOk[fi] ? mergedCX[fi] : fireIn[fo], cz = mergedOk[fi] ? mergedCZ[fi] : fireIn[fo + 2];
                const dx = px - cx, dy = py - (fireIn[fo + 1] + tall / 3), dz = pz - cz;
                const d2 = dx * dx + dy * dy + dz * dz;
                // (A big fire is no point: close by, its light comes from a
                // body of flame as wide as what burns, not all from its middle.)
                const half = mergedOk[fi] ? 0.5 * mergedD[fi] : 0.3;
                outsideQ += 0.22 * fPower / (4 * Math.PI * (d2 + half * half + 0.09));
            }
        }
        outsideQ = Math.min(outsideQ, 65e3);

        // A flame on the segment beside it creeps to it: fast when it creeps
        // up, as its flame rises over the wood ahead; slowly level; hardly at
        // all downward, against the air its own flame draws in. A breeze
        // along the piece speeds it downwind and holds it back upwind.
        let besideQ = 0;
        if (beside > 0) {
            const pieceId = segIn[o + 13];
            for (let side = -1; side <= 1; side += 2) {
                if (!(flags & (side < 0 ? 4 : 8))) continue;
                const j = i + side;
                if (j < 0 || j >= segCount) { besideQ += 7e3; continue; }
                const oj = j * SEG_IN_STRIDE;
                if (segIn[oj + 13] !== pieceId) { besideQ += 7e3; continue; }
                const sx = px - segIn[oj], sy = py - segIn[oj + 1], sz = pz - segIn[oj + 2];
                const len = Math.hypot(sx, sy, sz) || 1;
                const rise = sy / len;
                const withWind = (sx * windX + sz * windZ) / len;
                const w = Math.max(0.08, (0.5 + 0.5 * rise) * (1 + 0.35 * Math.max(-1.5, Math.min(1.5, withWind))));
                besideQ += 14e3 * w;
            }
        }

        const ext = EMITS * (1 - ASH_KEEPS * ash) * outsideQ + besideQ;
        const go = i * SEG_GAS_STRIDE;
        const Tg = hasGas ? segGas[go] : T0;
        const o2 = hasGas ? segGas[go + 2] : 1;
        const up = hasGas ? segGas[go + 3] : 0;
        const flameGas = smooth(750, 1150, Tg);

        // Quick skip for completely cold, unheated wood far from any fire
        if (!flaming && Ts < 305 && Tc < 305 && torchFor <= 0 && ext < 80 && Tg < 310) {
            segOut[oo] = Ts; segOut[oo + 1] = Tc; segOut[oo + 2] = charD;
            segOut[oo + 3] = ash; segOut[oo + 4] = r;
            segOut[oo + 5] = 0; segOut[oo + 6] = 0; segOut[oo + 7] = T0;
            segOut[oo + 8] = 0; segOut[oo + 9] = 0;
            continue;
        }

        const piloted = torchFor > 0 || nearFlame || lap > 0;
        // Estimate flux from current surface state for ignition check
        const solid0 = charD < r - 0.0005;
        const prevBroke = (solid0 && Ts > BREAKS_AT) ? (K_CHAR * (Ts - BREAKS_AT) / Math.max(charD + 0.0006, 1e-6)) / Math.max(GASIFIES + BOILS * wetShare, 1) : 0;
        if (!flaming && prevBroke > 2.3e-3 && (beside > 0 || piloted || Ts > 840 || Tg > 960)) flaming = true;
        if (flaming && (prevBroke < 1.8e-3 || (moving && prevBroke < 6e-3))) flaming = false;
        const own = flaming ? 30e3 : 0;

        let fuelSum = 0, steamSum = 0;
        const T04 = T0 * T0 * T0 * T0;
        const Tg4 = Tg * Tg * Tg * Tg;
        for (let k = 0; k < subSteps; k++) {
            const Ts2 = Ts * Ts, Ts4 = Ts2 * Ts2;
            const ashKeep = 1 - ASH_KEEPS * ash;
            const qGas = (moving ? 40 : 15) * (Tg - Ts) * (Tg < Ts ? ashKeep : 1) + 0.35 * flameGas * EMITS * SIGMA * (Tg4 - Ts4);
            const qLoss = EMITS * SIGMA * (Ts4 - T04) * ashKeep;
            const burns = charD > 0.0005
                ? 0.0007 * o2 * smooth(620, 950, Ts) * (1 + 2.5 * Math.abs(up) + (moving ? 4 : 0)) * (1 - 0.8 * ash)
                : 0;
            const qChar = (flaming ? 0.25 : 0.6) * burns * CHAR_BURNS;
            const qTorch = torchFor > 0 ? torch : 0;
            const solid = charD < r - 0.0005;
            let qIn = 0, broke = 0;
            if (solid && Ts > BREAKS_AT) {
                qIn = K_CHAR * (Ts - BREAKS_AT) / Math.max(charD + 0.0006, 1e-6);
                broke = qIn / Math.max(GASIFIES + BOILS * wetShare, 1);
            } else {
                qIn = solid ? K_WOOD * (Ts - Tc) / WARMS : 0;
                Tc += h * qIn / (RHO * CP * Math.max(Math.min(r * 0.5, WARMS), 1e-4));
            }
            const heatIn = (flaming ? Math.max(qGas, own) : qGas) + ext + qChar + qTorch - qLoss - qIn;
            Ts = Math.max(T0, Math.min(1750, Ts + h * heatIn / SKIN));
            charD = Math.min(r, charD + broke * h / (RHO * VOLATILE));
            r = Math.max(0, r - burns * h / RHO_CHAR);
            ash = Math.min(1, ash + burns * h * 1.4);
            charD = Math.min(charD, r);
            fuelSum += broke * A / subSteps;
            steamSum += broke * wetShare * A / subSteps;
            if (torchFor > 0) torchFor = Math.max(0, torchFor - h);
        }

        // Re-check flaming after substeps so freshly lit wood ignites cleanly
        const fluxEnd = fuelSum / Math.max(A, 1e-6);
        if (!flaming && fluxEnd > 2.3e-3 && (beside > 0 || piloted || Ts > 840 || Tg > 960)) flaming = true;
        if (flaming && (fluxEnd < 1.8e-3 || (moving && fluxEnd < 6e-3))) flaming = false;

        segOut[oo] = Ts;
        segOut[oo + 1] = Tc;
        segOut[oo + 2] = charD;
        segOut[oo + 3] = ash;
        segOut[oo + 4] = r;
        segOut[oo + 5] = fuelSum;
        segOut[oo + 6] = steamSum;
        segOut[oo + 7] = 0.5 * (Ts + BREAKS_AT);
        segOut[oo + 8] = torchFor;
        segOut[oo + 9] = flaming ? 1 : 0;
    }
}
