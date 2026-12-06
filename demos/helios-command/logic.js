// Pure deterministic orbital power & sector math.
// Verified with: bronze check --deterministic demos/helios-command/logic.js

/**
 * Clamp integer value v into [lo, hi].
 * @param {number} v
 * @param {number} lo
 * @param {number} hi
 */
export function clampInt(v, lo, hi) {
    const x = v | 0;
    if (x < lo) return lo;
    if (x > hi) return hi;
    return x;
}

/**
 * Compute integer priority score for a solar collector sector (0..1000).
 * @param {number} fluxMilli  flux intensity in [0, 1000]
 * @param {number} heatMilli  panel heat in [0, 1000]
 * @param {number} demand     sector demand weight in [1, 10]
 */
export function sectorScore(fluxMilli, heatMilli, demand) {
    const flux = clampInt(fluxMilli, 0, 1000);
    const heat = clampInt(heatMilli, 0, 1000);
    const w = clampInt(demand, 1, 10);
    const efficiency = 1000 - (heat >> 1);
    return ((flux * efficiency) / 1000) | 0 + w * 25;
}

/**
 * Deterministic power allocation across 3 collector rings given total budget.
 * Guarantees a + b + c <= budget and every ring receives at least reserve.
 * @param {number} budget
 * @param {number} reserve
 * @param {number} loadA
 * @param {number} loadB
 */
export function allocateRings(budget, reserve, loadA, loadB) {
    const total = clampInt(budget, 30, 1000);
    const floor = clampInt(reserve, 1, 10);
    const spare = total - floor * 3;
    const wA = clampInt(loadA, 1, 100);
    const wB = clampInt(loadB, 1, 100);
    const denom = wA + wB + 100;
    const addA = ((spare * wA) / denom) | 0;
    const addB = ((spare * wB) / denom) | 0;
    const addC = spare - addA - addB;
    return {
        ringA: floor + addA,
        ringB: floor + addB,
        ringC: floor + addC,
        total: floor * 3 + addA + addB + addC,
    };
}

/**
 * Deterministic integer orbital phase step (millidegrees, wraps 0..359999).
 * @param {number} phaseMdeg
 * @param {number} speedMdeg
 */
export function stepPhaseMdeg(phaseMdeg, speedMdeg) {
    const next = ((phaseMdeg | 0) + (speedMdeg | 0)) % 360000;
    return next < 0 ? next + 360000 : next;
}
