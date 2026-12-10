// build.js — what the creek's parts are built with: grids of vertices, rows
// of instances, and a hook set on a node with its scans.

/** A (nu x nv)-cell grid: fn(u, v, out) writes out.p (xyz), out.uv and out.c (rgba). */
export function grid(nu, nv, fn) {
    const n = (nu + 1) * (nv + 1);
    const positions = new Float32Array(n * 3), uvs = new Float32Array(n * 2), colors = new Float32Array(n * 4), indices = new Uint32Array(nu * nv * 6);
    const out = { p: [0, 0, 0], uv: [0, 0], c: [1, 1, 1, 1] };
    for (let j = 0, q = 0; j <= nv; j++) {
        for (let i = 0; i <= nu; i++, q++) {
            fn(i / nu, j / nv, out);
            const { p, uv, c } = out;
            positions[3 * q] = p[0]; positions[3 * q + 1] = p[1]; positions[3 * q + 2] = p[2];
            uvs[2 * q] = uv[0]; uvs[2 * q + 1] = uv[1];
            colors[4 * q] = c[0]; colors[4 * q + 1] = c[1]; colors[4 * q + 2] = c[2]; colors[4 * q + 3] = c[3];
        }
    }
    for (let j = 0, o = 0; j < nv; j++) {
        for (let i = 0; i < nu; i++) {
            const a = j * (nu + 1) + i, c = a + nu + 1;
            indices[o++] = a; indices[o++] = c; indices[o++] = a + 1;
            indices[o++] = a + 1; indices[o++] = c; indices[o++] = c + 1;
        }
    }
    const mesh = new Mesh({ positions, uvs, colors, indices });
    mesh.computeNormals();
    return mesh;
}

/** Instance rows as they are added, 16 floats each. */
export class Rows {
    constructor() { this.at = []; }
    get count() { return this.at.length / 16; }
    get data() { return new Float32Array(this.at); }
    /** A turn (yaw, tilt, roll), a scale, a place, and the row's colour record. */
    add(yaw, tilt, roll, s, x, y, z, r, g, b, a) {
        const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(tilt), sx = Math.sin(tilt), cz = Math.cos(roll), sz = Math.sin(roll);
        this.at.push(s * (cy * cz + sy * sx * sz), s * (sy * sx * cz - cy * sz), s * sy * cx, x,
            s * cx * sz, s * cx * cz, -s * sx, y,
            s * (cy * sx * sz - sy * cz), s * (sy * sz + cy * sx * cz), s * cy * cx, z, r, g, b, a);
    }
}

const sources = new Map();
export async function source(name) {
    if (!sources.has(name)) sources.set(name, await (await fetch(`/app/shaders/${name}.bk`)).text());
    return sources.get(name);
}

// The creek's own modules, which its hooks import.
const SHARED = ['sprig', 'matter', 'heaven', 'flame'];

/** shaders/<name>.bk as setShader and createVolume take it, with what it imports. */
export async function program(name, uniforms = {}) {
    const module = await source(name), modules = {};
    // (Each before those it imports.)
    const uses = (m) => [module, ...Object.values(modules)].some((text) => text.includes(`import ${m};`));
    for (const m of SHARED) if (uses(m)) modules[m] = await source(m);
    return { module, file: `${name}.bk`, modules, uniforms };
}

/** Set shaders/<name>.bk on a node, with its uniforms and textures. */
export async function hook(node, name, uniforms = {}, textures = {}) {
    node.setShader(await program(name, uniforms));
    for (const [k, t] of Object.entries(textures)) node.setShaderTexture(k, t);
    return node;
}
