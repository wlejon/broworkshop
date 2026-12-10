// walk.js — where a walker's eye goes: level over the stones, and round the trees.
import { landAt } from "/app/land.js";

/** The height a walker's eye keeps its own over: the land's about a stride, so it does not jolt at each stone. */
export function treadAt(x, z) {
    let sum = 0;
    for (let i = 0; i < 16; i++) {
        const r = 0.45 * Math.sqrt((i + 0.5) / 16), a = i * 2.39996;
        sum += Math.max(-0.25, landAt(x + r * Math.cos(a), z + r * Math.sin(a)));
    }
    return sum / 16;
}

const CELL = 6;

/**
 * The woods as a walker goes round them: `spruces` by the boughs they have to
 * the ground, the `others` by their stems (each x, y, z, height). Gives
 * round(x, z): that place, or the nearest clear of them.
 */
export function createWoods(spruces, others) {
    const cells = new Map(), at = (i, j) => i * 100003 + j;
    for (const [trees, wide] of [[spruces, (h) => 0.5 + 0.21 * h * Math.max(0, 1 - 1.7 / h) ** 0.82], [others, () => 0.4]]) for (const [x, , z, h] of trees) {
        const k = at(Math.floor(x / CELL), Math.floor(z / CELL));
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push([x, z, wide(h)]);
    }
    return (x, z) => {
        // (Out of one may be into the next: a few times over.)
        for (let pass = 0; pass < 4; pass++) {
            let met = false;
            const i0 = Math.floor(x / CELL), j0 = Math.floor(z / CELL);
            for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const [tx, tz, r] of cells.get(at(i, j)) ?? []) {
                const dx = x - tx, dz = z - tz, d = Math.hypot(dx, dz);
                if (d >= r - 1e-6) continue;
                met = true;
                x = tx + (d > 1e-6 ? dx / d : 1) * r;
                z = tz + (d > 1e-6 ? dz / d : 0) * r;
            }
            if (!met) break;
        }
        return [x, z];
    };
}
