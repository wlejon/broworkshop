// lib/strength/stress.js — a stress, [xx, yy, zz, xy, yz, zx], as one number.

/** The one number that a stress is weighed by against what a ductile material stands (von Mises). */
export const vonMises = (s) => Math.sqrt(Math.max(0, ((s[0] - s[1]) ** 2 + (s[1] - s[2]) ** 2 + (s[2] - s[0]) ** 2) / 2 + 3 * (s[3] ** 2 + s[4] ** 2 + s[5] ** 2)));

/** The three pulls that are square to each other with no shear between them, the greatest first. */
export function principal(s) {
    // Turned about one axis after another until no shear is left (Jacobi): exact where two are alike, too.
    const A = [[s[0], s[3], s[5]], [s[3], s[1], s[4]], [s[5], s[4], s[2]]];
    for (let round = 0; round < 12; round++) {
        const size = Math.abs(A[0][0]) + Math.abs(A[1][1]) + Math.abs(A[2][2]), shear = Math.abs(A[0][1]) + Math.abs(A[0][2]) + Math.abs(A[1][2]);
        if (!(shear > 1e-15 * size)) break;
        for (const [p, q, r] of [[0, 1, 2], [0, 2, 1], [1, 2, 0]]) {
            if (A[p][q] === 0) continue;
            const w = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = (w < 0 ? -1 : 1) / (Math.abs(w) + Math.sqrt(w * w + 1)), c = 1 / Math.sqrt(t * t + 1), k = t * c, x = A[p][r], y = A[q][r];
            A[p][p] -= t * A[p][q];
            A[q][q] += t * A[p][q];
            A[p][q] = A[q][p] = 0;
            A[p][r] = A[r][p] = c * x - k * y;
            A[q][r] = A[r][q] = k * x + c * y;
        }
    }
    return [A[0][0], A[1][1], A[2][2]].sort((p, q) => q - p);
}

/** What a material is asked to stand: von Mises, or the greatest pull where it is brittle; with `crush` also the greatest push beyond what presses from all sides, as a share of what it stands of that. */
export const asked = (material) => (!material.brittle ? vonMises : material.crush ? (s) => { const p = principal(s); return Math.max(0, p[0], ((Math.min(0, p[0]) - p[2]) * material.yield) / material.crush); } : (s) => Math.max(0, principal(s)[0]));
