// shape.js — the reef's rock and its sand (reef.bk), worked out on the GPU
// over a grid as the page loads: meshed in blocks, and kept as how far any
// place is from them, for what swims to keep off.
import { kernels } from "/lib/nature/build.js";

const CELL = 0.16, CORNER = [-30, -14.2, -36], CELLS = [375, 84, 400];
const BLOCKS = [5, 5];

/**
 * The reef's shape: { blocks (its rock, meshes, each vertex's colour x how
 * open it lies), sandAt(points) (the sand's height at places x, z by twos),
 * openAt(points, normals), clear(x, y, z) (m to the nearest of rock and
 * sand), off(p, keep) (p moved `keep` m clear of them), field (the same for
 * kernels: { buffer, corner, cell, nx, ny, nz }) }.
 */
export async function createShape() {
    const m = await kernels('shape'), [nx, ny, nz] = CELLS, n = nx * ny * nz, grid = { corner: CORNER, cell: CELL, nx, ny, nz };
    const rock = bro.kernel.createBuffer(4 * n), all = bro.kernel.createBuffer(4 * n);
    m.kernel('k_fill').dispatch(n, rock, all, grid);
    const solid = rock.read(new Float32Array(n)), near = all.read(new Float32Array(n));
    rock.destroy();

    const asked = (kernel, out, ...points) => {
        const held = points.map((p) => bro.kernel.createBuffer(p)), got = bro.kernel.createBuffer(4 * out);
        m.kernel(kernel).dispatch(out, ...held, got);
        const told = got.read(new Float32Array(out));
        for (const b of [...held, got]) b.destroy();
        return told;
    };
    const sandAt = (points) => asked('k_sand', points.length / 2, points);
    const openAt = (points, normals) => asked('k_open', points.length / 3, points, normals);

    const blocks = [];
    for (let bz = 0; bz < BLOCKS[1]; bz++) for (let bx = 0; bx < BLOCKS[0]; bx++) {
        // (A block shares its last samples with the next one's first, so they meet.)
        const part = [(nx - 1) / BLOCKS[0], (nz - 1) / BLOCKS[1]], x0 = Math.floor(bx * part[0]), x1 = Math.min(nx - 2, Math.floor((bx + 1) * part[0])), z0 = Math.floor(bz * part[1]), z1 = Math.min(nz - 2, Math.floor((bz + 1) * part[1]));
        const w = x1 - x0 + 2, d = z1 - z0 + 2, values = new Float32Array(w * ny * d);
        for (let k = 0, q = 0; k < d; k++) for (let j = 0; j < ny; j++, q += w) values.set(solid.subarray(((z0 + k) * ny + j) * nx + x0, ((z0 + k) * ny + j) * nx + x0 + w), q);
        const mesh = Mesh.surfaceNets(values, w, ny, d, 0);
        if (!mesh.positions.length) continue;
        const p = new Float32Array(mesh.positions);
        for (let i = 0; i < p.length; i += 3) { p[i] = CORNER[0] + CELL * (p[i] + x0); p[i + 1] = CORNER[1] + CELL * p[i + 1]; p[i + 2] = CORNER[2] + CELL * (p[i + 2] + z0); }
        // (Normals of the shape itself, so that no seam shows between blocks.)
        const normals = new Float32Array(p.length);
        for (let i = 0; i < p.length; i += 3) {
            const e = 0.75 * CELL, g = [0, 1, 2].map((a) => { const q = [p[i], p[i + 1], p[i + 2]], r = [...q]; q[a] += e; r[a] -= e; return trilinear(solid, q) - trilinear(solid, r); }), l = Math.hypot(...g) || 1;
            for (let a = 0; a < 3; a++) normals[i + a] = g[a] / l;
        }
        const open = openAt(p, normals), colors = new Float32Array(4 * open.length);
        open.forEach((o, i) => colors.set([o, 0, 0, 1], 4 * i));
        blocks.push(new Mesh({ positions: p, normals, colors, indices: mesh.indices }));
    }

    function trilinear(held, [x, y, z]) {
        const u = Math.min(nx - 1.001, Math.max(0, (x - CORNER[0]) / CELL)), v = Math.min(ny - 1.001, Math.max(0, (y - CORNER[1]) / CELL)), w = Math.min(nz - 1.001, Math.max(0, (z - CORNER[2]) / CELL));
        const i = Math.floor(u), j = Math.floor(v), k = Math.floor(w), a = u - i, b = v - j, c = w - k, o = (k * ny + j) * nx + i, up = nx, on = nx * ny;
        const row = (q) => (held[q] * (1 - a) + held[q + 1] * a) * (1 - b) + (held[q + up] * (1 - a) + held[q + up + 1] * a) * b;
        return row(o) * (1 - c) + row(o + on) * c;
    }
    const clear = (x, y, z) => trilinear(near, [x, y, z]);
    const off = (p, keep) => {
        const q = [...p];
        for (let pass = 0; pass < 6; pass++) {
            const d = clear(...q);
            if (d >= keep) break;
            const e = 0.2, g = [clear(q[0] + e, q[1], q[2]) - clear(q[0] - e, q[1], q[2]), clear(q[0], q[1] + e, q[2]) - clear(q[0], q[1] - e, q[2]), clear(q[0], q[1], q[2] + e) - clear(q[0], q[1], q[2] - e)], l = Math.hypot(...g) || 1;
            for (let a = 0; a < 3; a++) q[a] += g[a] / l * (keep - d);
        }
        return q;
    };
    return { blocks, sandAt, openAt, clear, off, field: { buffer: all, ...grid }, reach: { x: [CORNER[0], CORNER[0] + CELL * (nx - 1)], z: [CORNER[2], CORNER[2] + CELL * (nz - 1)] } };
}
