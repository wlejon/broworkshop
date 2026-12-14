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
let hotIdx = new Int32Array(0);
let hotEmit = new Float32Array(0);

function ensureScratch(n) {
    if (n <= scratchCapacity) return;
    scratchCapacity = Math.max(n, 256);
    emberFlux = new Float32Array(scratchCapacity);
    emberSeen = new Float32Array(scratchCapacity);
    flameIdx = new Int32Array(scratchCapacity);
    flameTall = new Float32Array(scratchCapacity);
    hotIdx = new Int32Array(scratchCapacity);
    hotEmit = new Float32Array(scratchCapacity);
}

/**
 * Step `segCount` segments by `dt` seconds.
 * Writes updated thermal/combustion states into `segOut` (length >= segCount * SEG_OUT_STRIDE).
 */
export function stepWoodBatch(dt, segCount, segIn, segGas, fireCount, fireIn, segOut) {
    ensureScratch(segCount);

    // 1. Collect hot segments (for radiative ember exchange) & flaming segments (for lapping)
    let hotCount = 0;
    let flameCount = 0;
    for (let i = 0; i < segCount; i++) {
        emberFlux[i] = 0;
        emberSeen[i] = 0;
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
            // Approximate segment flame height from current surface heat/pyrolysis
            const charDepth = segIn[o + 5];
            const solid = charDepth < r - 0.0005;
            const qIn = (solid && Ts > BREAKS_AT) ? K_CHAR * (Ts - BREAKS_AT) / Math.max(charDepth + 0.0006, 1e-6) : 0;
            const fuel = (qIn / Math.max(GASIFIES + BOILS * segIn[o + 8], 1)) * segIn[o + 9];
            flameTall[flameCount] = Math.max(0.15, 0.22 * Math.pow(Math.max(fuel * 15e3, 0.01), 0.4));
            flameCount++;
        }
    }

    // 2. Radiative ember exchange with spatial cutoff (max 1.2 m distance -> negligible beyond)
    const MAX_RAD_D2 = 1.44;
    for (let h = 0; h < hotCount; h++) {
        const a = hotIdx[h];
        const oa = a * SEG_IN_STRIDE;
        const ax = segIn[oa], ay = segIn[oa + 1], az = segIn[oa + 2];
        const aPiece = segIn[oa + 13];
        const eArea = hotEmit[h];
        const invArea = 1 / Math.max(segIn[oa + 9], 1e-6);
        const eSurf = eArea * invArea;
        for (let b = 0; b < segCount; b++) {
            if (b === a) continue;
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
    for (let b = 0; b < segCount; b++) {
        const sb = emberSeen[b];
        if (sb > 0.7) emberFlux[b] *= 0.7 / sb;
    }

    // 3. Merged plume envelopes per active fire (for flame lapping across big piles!)
    const mergedCX = new Float32Array(fireCount);
    const mergedCZ = new Float32Array(fireCount);
    const mergedBase = new Float32Array(fireCount);
    const mergedD = new Float32Array(fireCount);
    const mergedTall = new Float32Array(fireCount);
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
            const kW = fPower / 1000;
            const D = Math.max(2 * Math.sqrt(r2Sum / cnt) + 0.08, 0.09 * Math.pow(Math.max(kW, 0.1), 0.4));
            const tall = Math.max(0.25 * Math.pow(Math.max(kW, 0.1), 0.4) - 0.85 * D, 0.25);
            mergedCX[fi] = cx;
            mergedCZ[fi] = cz;
            mergedBase[fi] = base;
            mergedD[fi] = D;
            mergedTall[fi] = tall;
            mergedOk[fi] = 1;
        }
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
        for (let fi = 0; fi < fireCount; fi++) {
            if (!mergedOk[fi]) continue;
            const mTall = Math.max(mergedTall[fi], 1e-4);
            const up = py - mergedBase[fi];
            if (up >= -0.05 && up <= mTall) {
                const across = Math.hypot(px - mergedCX[fi], pz - mergedCZ[fi]);
                const wide = 0.55 * mergedD[fi] * (1 - 0.35 * Math.max(up, 0) / mTall) + 0.05;
                if (across < wide) {
                    const v = 1 - 0.55 * Math.max(up, 0) / mTall;
                    if (v > lap) lap = v;
                }
            }
        }
        for (let k = 0; k < flameCount; k++) {
            const fIdx = flameIdx[k];
            if (fIdx === i) continue;
            const fo = fIdx * SEG_IN_STRIDE;
            const dx = px - segIn[fo], dy = py - segIn[fo + 1], dz = pz - segIn[fo + 2];
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < 0.0049) nearFlame = true; // within 7 cm
            const fr = segIn[fo + 7];
            const up = dy + fr;
            const ft = Math.max(flameTall[k], 1e-4);
            if (up >= 0 && up <= ft) {
                const across2 = dx * dx + dz * dz;
                const wide = fr + 0.03 + 0.22 * up;
                if (across2 < wide * wide) {
                    const v = 1 - 0.6 * up / ft;
                    if (v > lap) lap = v;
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
                const dx = px - fireIn[fo], dy = py - (fireIn[fo + 1] + tall / 3), dz = pz - fireIn[fo + 2];
                const d2 = dx * dx + dy * dy + dz * dz;
                outsideQ += 0.22 * fPower / (4 * Math.PI * Math.max(d2, 0.09));
            }
        }
        outsideQ = Math.min(outsideQ, 65e3);

        const ext = EMITS * (1 - ASH_KEEPS * ash) * outsideQ + 14e3 * beside;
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
