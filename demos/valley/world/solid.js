// solid.js — where a thing is solid: for each cell of a grid laid through it,
// the heights of what faces up there (what can be stood on) and which quarters
// of a metre, going up, have anything in them (what is in the way).
// All heights are the world's.

export const CELL = 0.2;
export const RISE = 0.25;
const LAYERS = 250;
/** m one steps up without thinking of it, and how high one stands. */
export const STEP = 0.5, TALL = 1.5;

/** mark(x, y, z) at places all over the triangle a b d, none farther than `step` from the next along its sides: a splinter takes few. */
export function across(a, b, d, step, mark) {
    const long = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), sides = [[a, b, d, long(a, b)], [b, d, a, long(b, d)], [d, a, b, long(d, a)]];
    // (From the corner that its longest side and its shortest have in common.)
    const least = sides.reduce((m, s) => (s[3] < m[3] ? s : m)), [p, q, r] = least, lr = long(p, r), lq = long(q, r), [o, u] = lr >= lq ? [p, q] : [q, p];
    const n = Math.max(1, Math.ceil(Math.max(lr, lq) / step)), m = Math.max(1, Math.ceil(least[3] / step));
    for (let i = 0; i <= n; i++) for (let j = 0; i / n + j / m <= 1 + 1e-9; j++) { const e = i / n, f = j / m; mark(o[0] + e * (r[0] - o[0]) + f * (u[0] - o[0]), o[1] + e * (r[1] - o[1]) + f * (u[1] - o[1]), o[2] + e * (r[2] - o[2]) + f * (u[2] - o[2])); }
}

/** Solids of the meshes `groups` (make/kit.js's build), standing at { x, y, z, yaw }. What moves of itself is in nobody's way. */
export function solidOf(groups, { x, y, z, yaw }) {
    const c = Math.cos(yaw), s = Math.sin(yaw), cells = new Map(), box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (const { part, data: { positions: p, indices } } of groups) {
        if (part) continue;
        for (let t = 0; t < indices.length; t += 3) {
            const v = [0, 1, 2].map((k) => { const q = 3 * indices[t + k]; return [x + p[q] * c + p[q + 2] * s, y + p[q + 1], z + p[q + 2] * c - p[q] * s]; });
            for (const a of v) for (let k = 0; k < 3; k++) { if (a[k] < box[k]) box[k] = a[k]; if (a[k] > box[k + 3]) box[k + 3] = a[k]; }
            const [a, b, d] = v, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = d[0] - a[0], wy = d[1] - a[1], wz = d[2] - a[2];
            const ny = uz * wx - ux * wz, l = Math.hypot(uy * wz - uz * wy, ny, ux * wy - uy * wx);
            if (l < 1e-9) continue;
            // (Nobody walks up what is steeper than 30 degrees: a roof.)
            const up = ny / l > 0.86;
            across(a, b, d, CELL * 0.7, (px, py, pz) => {
                const key = `${Math.floor(px / CELL)},${Math.floor(pz / CELL)}`;
                let cell = cells.get(key);
                if (!cell) cells.set(key, cell = { tops: [], full: new Uint8Array(LAYERS) });
                const layer = Math.floor((py - (y - 3)) / RISE);
                if (layer >= 0 && layer < LAYERS) cell.full[layer] = 1;
                if (!up) return;
                const near = cell.tops.findIndex((h) => Math.abs(h - py) < 0.12);
                if (near < 0) cell.tops.push(py); else if (py > cell.tops[near]) cell.tops[near] = py;
            });
        }
    }
    return { cells, box, base: y - 3 };
}

/** The lowest place, [x, y, z], of each part that moves, as it stands at { x, y, z, yaw }: what has wheels or legs of its own stands on them. */
export function feetOf(groups, { x, y, z, yaw }) {
    const c = Math.cos(yaw), s = Math.sin(yaw), feet = new Map();
    for (const { part, at, data: { positions: p } } of groups) {
        if (!part) continue;
        for (let i = 0; i < p.length; i += 3) {
            const h = y + at[1] + p[i + 1], was = feet.get(part);
            if (!was || h < was[1]) feet.set(part, [x + (at[0] + p[i]) * c + (at[2] + p[i + 2]) * s, h, z + (at[2] + p[i + 2]) * c - (at[0] + p[i]) * s]);
        }
    }
    return [...feet.values()];
}

/** How wide, high and deep the meshes are, moving parts and all, as they were made. */
export function sizeOf(groups) {
    const least = [1e9, 1e9, 1e9], most = [-1e9, -1e9, -1e9];
    for (const { at, data: { positions: p } } of groups) for (let i = 0; i < p.length; i++) {
        const k = i % 3, v = p[i] + at[k];
        if (v < least[k]) least[k] = v;
        if (v > most[k]) most[k] = v;
    }
    return least.map((v, k) => Math.max(0, most[k] - v));
}

const cellAt = (solid, x, z) => (x < solid.box[0] - CELL || x > solid.box[3] + CELL || z < solid.box[2] - CELL || z > solid.box[5] + CELL ? null : solid.cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? null);

/** Whether there is anything of `solids` within (x, z) between heights `from` and `to`. */
export const fullAt = (solids, x, z, from, to) => solids.some((solid) => {
    const cell = cellAt(solid, x, z);
    if (!cell) return false;
    for (let k = Math.max(0, Math.floor((from - solid.base) / RISE)); k < LAYERS && solid.base + k * RISE < to; k++) if (cell.full[k]) return true;
    return false;
});

/** Whether there is anything built at (x, z), at any height. */
export const builtAt = (solids, x, z) => { for (const solid of solids) if (cellAt(solid, x, z)) return true; return false; };

/**
 * Where one whose feet are at height `y` would stand at (x, z), among `solids`
 * on ground of height `ground`: { y, blocked }. No more than a step up;
 * blocked where something is in the way of one `tall` m high.
 */
export function standing(solids, x, z, y, ground, tall = TALL) {
    let to = ground;
    const here = [];
    for (const solid of solids) {
        const cell = cellAt(solid, x, z);
        if (!cell) continue;
        here.push([solid, cell]);
        for (const h of cell.tops) if (h <= y + STEP && h > to) to = h;
    }
    const from = to + 0.35, until = to + tall;
    for (const [solid, cell] of here) for (let k = Math.max(0, Math.ceil((from - solid.base) / RISE)); k < LAYERS && solid.base + (k + 1) * RISE <= until; k++) if (cell.full[k]) return { y: to, blocked: true };
    return { y: to, blocked: false };
}
/** The highest thing to stand on at (x, z), or the ground. */
export const topAt = (solids, x, z, ground) => solids.reduce((y, solid) => Math.max(y, ...(cellAt(solid, x, z)?.tops ?? [])), ground);
/** Whether there is a roof over (x, z) above height `y`. */
export const coveredAt = (solids, x, z, y) => solids.some((solid) => { const cell = cellAt(solid, x, z); if (!cell) return false; for (let k = Math.max(0, Math.ceil((y + 0.8 - solid.base) / RISE)); k < LAYERS; k++) if (cell.full[k]) return true; return false; });
