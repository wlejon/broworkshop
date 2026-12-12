// The land past the city's ground: the streamed tiles (world/terrain_stream.js)
// end at the world's square, 11.3 km across, and past it the country goes on
// to the horizon as one fixed mesh, its rows and columns spaced finer by the
// square's edge and wider outward (a metre or so of its height a pixel from
// any eye over the city), the land's own relief at each vertex
// (terrain_field.js) less the planet's curve, so the horizon's haze
// (the atmosphere's) takes it where a round world's ground would be. Its
// surface is the ground's open country (shaders/far_land.bk, country.bk).
// Its innermost ring runs a cell under the tiles, sunk, so no gap shows
// between them whatever the tiles' detail.
//
//   const far = await createFarLand(scene);   // far.node

import { WORLD_HALF, terrainHeight } from "/app/world/terrain_field.js";

const fs = require('fs');
const readApp = (p) => fs.readFileSync(bro.resolvePath('/app/' + p), 'utf-8');

/** The planet's radius (m): the curve taken off the land past the square. */
const EARTH_R = 6.36e6;

/** The grid's lines along one axis: every `inner` m inside the square, then
 *  wider by `grow` each step out to `reach`. */
function axis(inner, grow, reach) {
    const xs = [];
    for (let x = -WORLD_HALF; x <= WORLD_HALF + 1e-6; x += inner) xs.push(x);
    let step = inner, x = WORLD_HALF;
    const out = [];
    while (x < reach) { step *= grow; x += step; out.push(Math.min(x, reach)); }
    return [...out.map((v) => -v).reverse(), ...xs, ...out];
}

export async function createFarLand(scene, { reach = 60000, inner = 128, grow = 1.09 } = {}) {
    const xs = axis(inner, grow, reach), n = xs.length;
    const H = WORLD_HALF, edge = H - inner + 1e-3;
    // A cell is wanted outside the square, and in its last ring inside (the
    // cells whose far side is on the square's edge).
    const reachOf = (i) => Math.max(Math.abs(xs[i]), Math.abs(xs[i + 1]));
    const cellOut = (i, j) => Math.max(reachOf(i), reachOf(j)) > edge;
    const index = new Int32Array(n * n).fill(-1);
    const pos = [], hgt = [], cells = [];
    for (let j = 0; j + 1 < n; j++) for (let i = 0; i + 1 < n; i++) {
        if (!cellOut(i, j)) continue;
        cells.push(i, j);
        for (const [a, b] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) {
            const k = b * n + a;
            if (index[k] >= 0) continue;
            index[k] = pos.length / 3;
            const x = xs[a], z = xs[b];
            const h = terrainHeight(x, z);
            // Inside the square it is under the tiles; out past it, the curve.
            const c = Math.max(Math.abs(x), Math.abs(z));
            const y = c < H - 1e-3 ? h - 4 : h - (c * c - H * H) / (2 * EARTH_R);
            pos.push(x, y, z);
            hgt.push(h);
        }
    }
    const vc = pos.length / 3;
    const P = new Float32Array(pos), N = new Float32Array(vc * 3), UV = new Float32Array(vc * 2);
    for (let v = 0; v < vc; v++) UV[v * 2] = hgt[v];
    const idx = new Uint32Array((cells.length / 2) * 6);
    let q = 0;
    for (let c = 0; c < cells.length; c += 2) {
        const i = cells[c], j = cells[c + 1];
        const a = index[j * n + i], b = index[j * n + i + 1], d = index[(j + 1) * n + i], e = index[(j + 1) * n + i + 1];
        idx[q++] = a; idx[q++] = d; idx[q++] = e;
        idx[q++] = a; idx[q++] = e; idx[q++] = b;
    }
    // Normals from the faces about each vertex, by their area.
    for (let t = 0; t < idx.length; t += 3) {
        const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
        const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
        for (const o of [a, b, c]) { N[o] += nx; N[o + 1] += ny; N[o + 2] += nz; }
    }
    for (let o = 0; o < N.length; o += 3) {
        const l = Math.hypot(N[o], N[o + 1], N[o + 2]) || 1;
        N[o] /= l; N[o + 1] /= l; N[o + 2] /= l;
    }
    const mesh = new bro.mesh.Mesh({ positions: P, normals: N, uvs: UV, indices: idx });
    const node = scene.createMesh({ name: 'metropolis_far_land', mesh, castsShadow: false, receivesShadow: true });
    node.drawOrder = 21;
    await node.setShaderAsync({
        module: readApp('shaders/far_land.bk'), file: 'shaders/far_land.bk',
        modules: { country: readApp('shaders/country.bk') },
        uniforms: { night: 0, pad0: 0, pad1: 0, pad2: 0 },
    });
    return {
        node,
        vertices: vc,
        setNight(v) { node.setShaderUniform('night', v); },
        destroy() { node.destroy?.(); },
    };
}
