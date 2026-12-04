// explore.js — endless land made like a place: terrain.bk at its fitted
// knobs, which runs on past the tile it was fitted on, streamed about a
// camera flying over it. A world unit is a metre (the atmosphere's), the
// relief true.
//
// The plane is cut into square chunks, each rendered on the GPU by
// terrain.bk's window kernel (with a sample of border either side, so
// neighbouring chunks' normals agree along their edge) and meshed with
// heightmapGrid. Chunks within `radius` of the camera are kept; those it
// leaves behind are destroyed.
import { landColor, slopeAt, isWater } from "/app/view.js";
import { landHook } from "/lib/match/terrain_hook.js";

/**
 * terrain: compileTerrain's; tileKm: the tile's width the knobs were fitted
 * to; chunkKm, res: a chunk's width and samples a side; radius: chunks kept
 * either way of the camera's.
 */
export function createExplorer(scene, terrain, { tileKm = 100, chunkKm = 6, res = 97, radius = 7, perPixel = true, pixelAngle = 0.0008 } = {}) {
    const chunks = new Map();
    let hook = null;
    const n = res + 2;   // with the border
    const out = bro.kernel.createBuffer(n * n * 4);
    const cellKm = chunkKm / (res - 1);
    let knobs = null;

    function build(cx, cz) {
        // Sample (i, j) of the chunk sits at plane (cx * chunkKm + (i - 1) * cellKm, ...) km.
        const step = cellKm / tileKm;
        terrain.window.setKnobs(knobs);
        terrain.window.dispatch(n * n, n, (cx * chunkKm - cellKm) / tileKm, (cz * chunkKm - cellKm) / tileKm, step, 3, out);
        const km = out.read(new Float32Array(n * n));
        const hs = new Float32Array(n * n);
        for (let i = 0; i < n * n; i++) hs[i] = km[i] * 1000;
        const mesh = bro.mesh.Mesh.heightmapGrid(hs, res, res, cellKm * 1000, 1);
        const colors = new Float32Array(res * res * 4);
        for (let y = 0; y < res; y++) {
            for (let x = 0; x < res; x++) {
                const [gx, gy] = slopeAt(km, n, cellKm, x + 1, y + 1);
                const c = landColor(km[(y + 1) * n + x + 1], Math.hypot(gx, gy), isWater(km, n, x + 1, y + 1));
                colors.set([c[0] * c[0], c[1] * c[1], c[2] * c[2], 1], 4 * (y * res + x));
            }
        }
        mesh.colors = colors;
        // heightmapGrid centres the grid on its origin.
        const half = (chunkKm * 1000) / 2;
        const centre = [cx * chunkKm * 1000 + half, cz * chunkKm * 1000 + half];
        const node = scene.createMesh({ mesh, position: [centre[0], 0, centre[1]], roughness: 0.95, castsShadow: true, receivesShadow: true });
        if (hook) node.setShader({ module: hook, file: 'land.bk', uniforms: { place: [centre[0], centre[1], tileKm * 1000, 0], view: [pixelAngle, 0, 0, 0] } });
        return node;
    }

    const ex = {
        chunks,
        /** New knobs, and the width of the tile they were fitted to: every chunk is built again. */
        setKnobs(k, tile = tileKm) {
            knobs = { ...k };
            tileKm = tile;
            hook = perPixel ? landHook(terrain.src, knobs) : null;
            for (const node of chunks.values()) node.destroy();
            chunks.clear();
        },
        /** Keeps the chunks about (x, z) metres; builds at most `budget` this call. Returns how many are missing. */
        update(x, z, budget = 6) {
            const ccx = Math.floor(x / (chunkKm * 1000)), ccz = Math.floor(z / (chunkKm * 1000));
            const want = [];
            for (let dz = -radius; dz <= radius; dz++) {
                for (let dx = -radius; dx <= radius; dx++) {
                    if (dx * dx + dz * dz > radius * radius) continue;
                    want.push([ccx + dx, ccz + dz, dx * dx + dz * dz]);
                }
            }
            const keys = new Set(want.map(([a, b]) => a + ',' + b));
            for (const [key, node] of chunks) {
                if (!keys.has(key)) { node.destroy(); chunks.delete(key); }
            }
            want.sort((p, q) => p[2] - q[2]);
            let missing = 0;
            for (const [a, b] of want) {
                const key = a + ',' + b;
                if (chunks.has(key)) continue;
                if (budget-- > 0) chunks.set(key, build(a, b));
                else missing++;
            }
            return missing;
        },
        /** The land's height, metres, at (x, z) metres. */
        heightAt(x, z) {
            terrain.window.setKnobs(knobs);
            terrain.window.dispatch(1, 1, x / 1000 / tileKm, z / 1000 / tileKm, 0, 3, out);
            return out.read(new Float32Array(1))[0] * 1000;
        },
        clear() {
            for (const node of chunks.values()) node.destroy();
            chunks.clear();
        },
    };
    return ex;
}
