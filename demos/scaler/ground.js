// demos/scaler/ground.js — the street, which a hard enough impact craters.
//
// Over the city (a square `half` m about the origin) the ground is tiles, each a height field in
// the world and a mesh in the scene; outside it, flat ground to the horizon. A tile is drawn as
// one quad while it is flat and as its grid once it has been cratered. An impact (crater: where,
// how fast, how heavy) digs a bowl as deep as the blow carries and throws up a low rim about it,
// in every tile it reaches; the tiles it touched are rebuilt, body and mesh, at once.

const COLOR = [0.075, 0.08, 0.088];

// A value in [0, 1) for a grid point.
function hash(i, j) {
    let h = Math.imul(i, 374761393) + Math.imul(j, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function createGround(scene, world, { layers, half = 96, tile = 24, cell = 0.5, far = 600 } = {}) {
    const per = Math.round(tile / cell);          // cells along a tile's side
    const n = per + 1;                             // heights along it
    const count = Math.round((2 * half) / tile);   // tiles along the city's side
    const tiles = [];
    for (let j = 0; j < count; j++) {
        for (let i = 0; i < count; i++) {
            const x0 = -half + i * tile, z0 = -half + j * tile;
            const t = { i, j, x0, z0, heights: null, body: -1, node: null };
            build(t);
            tiles.push(t);
        }
    }
    // Flat beyond the tiles: a ring of four slabs, drawn and solid.
    const outer = (far - half) / 2;
    for (const [cx, cz, hx, hz] of [
        [0, half + outer, far, outer], [0, -half - outer, far, outer],
        [half + outer, 0, outer, half], [-half - outer, 0, outer, half],
    ]) {
        world.addBox({ position: [cx, -1, cz], half: [hx, 1, hz], mass: 0, friction: 0.9, layers });
        scene.createMesh({ mesh: Mesh.plane(hx, hz, 1, 1), position: [cx, 0, cz], color: COLOR, roughness: 0.92, castsShadow: false, receivesShadow: true });
    }

    // The height at a point of the city's ground (0 off it).
    function heightAt(x, z) {
        const i = Math.floor((x + half) / tile), j = Math.floor((z + half) / tile);
        if (i < 0 || j < 0 || i >= count || j >= count) return 0;
        const t = tiles[j * count + i];
        if (!t.heights) return 0;
        const u = (x - t.x0) / cell, v = (z - t.z0) / cell;
        const a = Math.min(per - 1, Math.floor(u)), b = Math.min(per - 1, Math.floor(v));
        const fu = u - a, fv = v - b, H = t.heights;
        const h00 = H[b * n + a], h10 = H[b * n + a + 1], h01 = H[(b + 1) * n + a], h11 = H[(b + 1) * n + a + 1];
        return (h00 * (1 - fu) + h10 * fu) * (1 - fv) + (h01 * (1 - fu) + h11 * fu) * fv;
    }

    function build(t) {
        if (t.body >= 0) world.removeBody(t.body);
        const H = t.heights ?? new Float32Array(n * n);
        t.body = world.addHeightField({ position: [t.x0, 0, t.z0], heights: H, countX: n, countZ: n, scale: [cell, 1, cell], minHeight: -8, maxHeight: 4, friction: 0.9, layers });
        if (t.node) t.node.destroy();
        if (!t.heights) {
            t.node = scene.createMesh({ mesh: Mesh.plane(tile / 2, tile / 2, 1, 1), position: [t.x0 + tile / 2, 0, t.z0 + tile / 2], color: COLOR, roughness: 0.92, castsShadow: false, receivesShadow: true });
            return;
        }
        // The grid, its normals from the heights about each point (across the tile's edges too).
        // Tinted by what a blow did there: the bowl darker the deeper, broken and lighter where it
        // was thrown up, grained.
        const pos = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3), col = new Float32Array(n * n * 4), idx = new Uint32Array(per * per * 6);
        for (let b = 0; b < n; b++) {
            for (let a = 0; a < n; a++) {
                const k = b * n + a, x = t.x0 + a * cell, z = t.z0 + b * cell;
                pos[k * 3] = a * cell; pos[k * 3 + 1] = H[k]; pos[k * 3 + 2] = b * cell;
                const h = H[k], grain = 0.85 + 0.3 * hash(Math.round(x / cell), Math.round(z / cell));
                const dark = h < 0 ? 1 - 0.6 * Math.min(1, -h / 0.7) : 1, light = h > 0 ? 1 + Math.min(3, 14 * h) : 1;
                const g = h === 0 ? 1 : grain;
                col[k * 4] = dark * light * g * (h > 0 ? 1.15 : 1);
                col[k * 4 + 1] = dark * light * g;
                col[k * 4 + 2] = dark * light * g * (h > 0 ? 0.85 : 1);
                col[k * 4 + 3] = 1;
                const dx = heightAt(x + cell, z) - heightAt(x - cell, z), dz = heightAt(x, z + cell) - heightAt(x, z - cell);
                const l = Math.hypot(dx, 2 * cell, dz);
                nor[k * 3] = -dx / l; nor[k * 3 + 1] = 2 * cell / l; nor[k * 3 + 2] = -dz / l;
            }
        }
        let q = 0;
        for (let b = 0; b < per; b++) {
            for (let a = 0; a < per; a++) {
                const k = b * n + a;
                idx[q++] = k; idx[q++] = k + n; idx[q++] = k + 1;
                idx[q++] = k + 1; idx[q++] = k + n; idx[q++] = k + n + 1;
            }
        }
        t.node = scene.createMesh({ positions: pos, normals: nor, colors: col, vertexColorTint: true, indices: idx, position: [t.x0, 0, t.z0], color: COLOR, roughness: 0.95, castsShadow: false, receivesShadow: true });
    }

    /**
     * An impact on the ground at `p` (x, z), `speed` m/s into it, `mass` kg: a bowl as deep as it
     * carries (none below a hard landing's speed) and a rim about it. Returns its depth (m).
     */
    function crater(p, speed, mass) {
        const depth = Math.min(1.6, 0.04 * Math.max(0, speed - 8) * Math.cbrt(mass / 12000));
        if (depth <= 0.01) return 0;
        const R = 1.3 + 2.2 * depth, rim = 1.45 * R;
        const touched = new Set();
        for (let j = 0; j < count; j++) {
            for (let i = 0; i < count; i++) {
                const t = tiles[j * count + i];
                if (p[0] + rim < t.x0 || p[0] - rim > t.x0 + tile || p[2] + rim < t.z0 || p[2] - rim > t.z0 + tile) continue;
                const H = t.heights ?? (t.heights = new Float32Array(n * n));
                for (let b = 0; b < n; b++) {
                    for (let a = 0; a < n; a++) {
                        const r = Math.hypot(t.x0 + a * cell - p[0], t.z0 + b * cell - p[2]);
                        if (r >= rim) continue;
                        const k = b * n + a;
                        if (r < R) {
                            const f = 1 - (r / R) * (r / R);
                            H[k] = Math.max(-6, H[k] - depth * f * f);
                        } else {
                            // The rim: what was thrown up, highest just outside the bowl.
                            const f = (r - R) / (rim - R);
                            H[k] = Math.min(2, H[k] + 0.22 * depth * Math.sin(Math.PI * Math.min(1, f + 0.15)) * (1 - f));
                        }
                    }
                }
                touched.add(t);
            }
        }
        // Rebuilt once all are dug (a tile's normals read its neighbours' heights).
        for (const t of touched) build(t);
        return depth;
    }

    return { heightAt, crater, tiles };
}
