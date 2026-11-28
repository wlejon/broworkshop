// targets.js — random light paintings for training and testing the solvers: what the atelier's
// tools make (motifs, brush strokes of three sizes, erasing, six-fold mandala strokes, blank
// canvases painted from scratch), transformed so no two are alike.

import { GRID_N, CELL_COUNT, generateMotif, paintGaussian, normalizeTargetMeanOne } from "./optics_kernel.js";

export const MOTIFS = ['lotus', 'constellation', 'wave', 'spiral', 'rings'];
const RADII = [0.036, 0.064, 0.105];

export function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    return () => {
        s = (Math.imul(1664525, s) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

// A motif rotated, scaled and shifted (bilinear resample of the 64² motif, edges faded as the motif's own).
function transformedMotif(name, rng, out) {
    const src = generateMotif(name, new Float32Array(CELL_COUNT));
    const ang = rng() * Math.PI * 2, sc = 0.75 + rng() * 0.5;
    const ox = (rng() - 0.5) * 0.25, oy = (rng() - 0.5) * 0.25;
    const c = Math.cos(ang) / sc, s = Math.sin(ang) / sc;
    for (let y = 0; y < GRID_N; y++) for (let x = 0; x < GRID_N; x++) {
        const px = (x / 63) * 2 - 1 - ox, py = (y / 63) * 2 - 1 - oy;
        const qx = (c * px - s * py + 1) * 31.5, qy = (s * px + c * py + 1) * 31.5;
        let v = 0.06;
        if (qx >= 0 && qy >= 0 && qx < 63 && qy < 63) {
            const x0 = qx | 0, y0 = qy | 0, tx = qx - x0, ty = qy - y0, i = y0 * GRID_N + x0;
            v = (src[i] * (1 - tx) + src[i + 1] * tx) * (1 - ty) + (src[i + GRID_N] * (1 - tx) + src[i + GRID_N + 1] * tx) * ty;
        }
        const ex = Math.min(x, 63 - x) / 63, ey = Math.min(y, 63 - y) / 63;
        out[y * GRID_N + x] = 0.06 + (v - 0.06) * Math.min(1, Math.min(ex, ey) / 0.07);
    }
}

// One brush stroke: a wandering path of dabs, as a drag across the bench paints it.
function stroke(buf, rng, erase, mandala) {
    const rad = RADII[(rng() * 3) | 0];
    let u = 0.12 + rng() * 0.76, v = 0.12 + rng() * 0.76;
    let dir = rng() * Math.PI * 2;
    const dabs = 3 + ((rng() * 28) | 0);
    const step = rad * (0.35 + rng() * 0.5);
    const strength = erase ? 0.42 : 0.34;
    for (let d = 0; d < dabs; d++) {
        dir += (rng() - 0.5) * 0.9;
        u = Math.min(0.92, Math.max(0.08, u + Math.cos(dir) * step));
        v = Math.min(0.92, Math.max(0.08, v + Math.sin(dir) * step));
        if (mandala) {
            const dx = u - 0.5, dy = v - 0.5, r = Math.hypot(dx, dy), a0 = Math.atan2(dy, dx);
            for (let f = 0; f < 6; f++) {
                const a = a0 + (f * Math.PI * 2) / 6;
                const mu = 0.5 + r * Math.cos(a), mv = 0.5 + r * Math.sin(a);
                if (mu >= 0.05 && mu <= 0.95 && mv >= 0.05 && mv <= 0.95) paintGaussian(buf, mu, mv, rad, strength, erase);
            }
        } else {
            paintGaussian(buf, u, v, rad, strength, erase);
        }
    }
}

// A random light painting, normalised to mean one (the solvers' input convention).
export function randomTarget(seed, out = new Float32Array(CELL_COUNT)) {
    const rng = makeRng(seed * 7919 + 17);
    const kind = rng();
    if (kind < 0.45) {
        transformedMotif(MOTIFS[(rng() * MOTIFS.length) | 0], rng, out);
    } else {
        out.fill(0.12);
    }
    const strokes = kind < 0.45 ? (rng() * 6) | 0 : 1 + ((rng() * 14) | 0);
    const mandala = rng() < 0.25;
    for (let k = 0; k < strokes; k++) stroke(out, rng, kind < 0.45 && rng() < 0.35, mandala && rng() < 0.7);
    return normalizeTargetMeanOne(out);
}
