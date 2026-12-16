// footing.js — the land as what walks on it feels it: a bro.creature.Ground
// laid in square tiles of heights from the app's own landAt, as they are
// first needed about the creatures, and dropped when none is near.

/**
 * `landAt(x, z)` gives the height; `tile` is a tile's side (m) and `cell` the
 * step between heights. cover(x, z, r) lays every tile within r of (x, z) not
 * yet laid; tiles farther than `keep` from all that was covered lately go.
 */
export function footing(landAt, { tile = 16, cell = 0.25, keep = 120 } = {}) {
    const ground = new bro.creature.Ground(), n = Math.round(tile / cell) + 1, laid = new Map();
    let stamp = 0;
    const lay = (i, j) => {
        const key = `${i},${j}`;
        if (laid.has(key)) { laid.get(key).stamp = stamp; return; }
        const x0 = i * tile, z0 = j * tile, heights = new Float32Array(n * n);
        for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) heights[b * n + a] = landAt(x0 + a * cell, z0 + b * cell);
        ground.set(key, x0, z0, cell, n, n, heights);
        laid.set(key, { i, j, stamp });
    };
    return {
        ground,
        /** Lay what is missing within r m of (x, z). */
        cover(x, z, r = 4) {
            for (let i = Math.floor((x - r) / tile); i <= Math.floor((x + r) / tile); i++)
                for (let j = Math.floor((z - r) / tile); j <= Math.floor((z + r) / tile); j++) lay(i, j);
        },
        /** After a round of cover(): drop the tiles none of it came near for a while. */
        tidy() {
            stamp++;
            if (laid.size < 4 * Math.ceil(keep / tile) ** 2) return;
            for (const [key, t] of laid) if (stamp - t.stamp > 600) { ground.remove(key); laid.delete(key); }
        },
    };
}
