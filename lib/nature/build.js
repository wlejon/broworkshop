// build.js — what a place's parts are built with: grids of vertices, tubes
// and twigs' cards, rows of instances, and a hook set on a node with its scans.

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

export const unit = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Triangles gathered one vertex at a time. */
export class Soup {
    constructor() { this.p = []; this.n = []; this.c = []; this.t = []; this.i = []; }
    vertex(p, n, c, u = 0, v = 0) { this.p.push(...p); this.n.push(...n); this.c.push(...c); this.t.push(u, v); return this.p.length / 3 - 1; }
    mesh() {
        return new Mesh({
            positions: new Float32Array(this.p), normals: new Float32Array(this.n), colors: new Float32Array(this.c),
            uvs: new Float32Array(this.t), indices: new Uint32Array(this.i),
        });
    }
    /**
     * A tube of `sides` along the points of `line`, as thick at each as `radii`
     * says, broken off at its far end. Its uv is round it and along it in widths of
     * `size` m; color(t) is its record t of the way along.
     */
    tube(line, radii, sides, size, color) {
        const last = line.length - 1;
        let e = null, before = -1, run = 0;
        for (let k = 0; k <= last; k++) {
            const a = line[Math.max(0, k - 1)], b = line[Math.min(last, k + 1)], d = unit(b.map((x, j) => x - a[j])), c = color(k / last);
            // (Each ring is turned as the one before it, so the tube does not twist.)
            const e1 = unit(cross(e ?? (Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]), d)), e2 = cross(d, e1);
            e = e2;
            if (k) run += Math.hypot(...line[k].map((x, j) => x - line[k - 1][j]));
            let ring = -1;
            for (let s = 0; s <= sides; s++) {
                const t = s / sides * 2 * Math.PI, co = Math.cos(t), si = Math.sin(t), n = e1.map((x, j) => x * co + e2[j] * si);
                const v = this.vertex(line[k].map((x, j) => x + n[j] * radii[k]), n, c, Math.max(1, Math.round(radii[k] * 6.283 / size)) * s / sides, run / size);
                if (s === 0) ring = v;
            }
            if (k) for (let s = 0; s < sides; s++) this.i.push(before + s, before + s + 1, ring + s, before + s + 1, ring + s + 1, ring + s);
            before = ring;
            if (k === last) {
                // (Drawn out to a splinter, to one side.)
                const tip = this.vertex(line[k].map((x, j) => x + d[j] * radii[k] * 1.8 + e1[j] * radii[k] * 0.6), d, c, 0.5, run / size);
                for (let s = 0; s < sides; s++) this.i.push(ring + s, ring + s + 1, tip);
            }
        }
    }
    /**
     * A twig's card (sprigs.js): from its foot at p, `len` along d, `half` to
     * each side of it, sagging by `sag` of its length and folded down by
     * `fold` along its middle, in `rows` lengths. color(s) is its record s of the way out.
     */
    card(p, d, side, len, half, sag, fold, rows, layer, color) {
        const n0 = cross(side, d), up = n0[1] < 0 ? n0.map((x) => -x) : n0;
        for (let k = 0; k <= rows; k++) {
            const s = k / rows, mid = p.map((x, j) => x + d[j] * len * s - (j === 1 ? sag * len * s * s : 0)), c = color(s), v = 0.995 - 0.99 * s;
            const n = unit([up[0] + d[0] * 2 * sag * s, up[1], up[2] + d[2] * 2 * sag * s]);
            const low = mid.map((x, j) => x - up[j] * fold * half);
            const q = this.vertex(low.map((x, j) => x - side[j] * half), unit(n.map((x, j) => x - side[j] * fold)), c, 2 * layer + 0.005, v);
            this.vertex(mid, n, c, 2 * layer + 0.5, v);
            this.vertex(low.map((x, j) => x + side[j] * half), unit(n.map((x, j) => x + side[j] * fold)), c, 2 * layer + 0.995, v);
            if (k) this.i.push(q - 3, q - 2, q, q, q - 2, q + 1, q - 2, q - 1, q + 1, q + 1, q - 1, q + 2);
        }
    }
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
    /** One that is not seen: its place among them is kept (an InstancedMesh's followInstances). */
    none() { for (let k = 0; k < 16; k++) this.at.push(0); }
}

// The shaders here; any other is the place's own.
const SHARED = new Set(['bear', 'billow','bird', 'breaker', 'breakers', 'broadleaf', 'brush', 'carve', 'chop', 'clad', 'clouds', 'coat', 'courser', 'cow', 'strider', 'deer', 'dome', 'dome_way', 'drift', 'eye', 'feathers', 'flake', 'grain', 'grass', 'hare', 'haze', 'heron', 'iguana', 'heaven', 'horse', 'hewn', 'lace', 'lamps', 'landform', 'laying', 'leaf', 'leopard', 'lip', 'matter', 'mirror', 'mist', 'noise', 'noise_stored', 'rain', 'rings', 'roofs', 'sea', 'shade', 'shoal', 'smoke', 'splash', 'spray', 'sprig', 'standing', 'stone', 'surf', 'swell', 'thrown', 'tile', 'tiles']);
// What the renderer itself gives a hook to import.
const ENGINE = new Set(['mesh', 'scene', 'custom', 'lighting', 'sun_shaft', 'volume']);

const sources = new Map();
/** The text of a shader: shaders/<name>.bk here, or the place's. */
export async function source(name) {
    if (!sources.has(name)) sources.set(name, await (await fetch(`${SHARED.has(name) ? '/lib/nature' : '/app'}/shaders/${name}.bk`)).text());
    return sources.get(name);
}

/** The modules shader `name` imports, and those they do, by name, each before those it imports; `as` has some by other shaders' names. */
export async function modulesOf(name, as = {}) {
    const found = [], visit = async (text) => {
        for (const [, m] of text.matchAll(/^import (\w+);/gm)) {
            if (ENGINE.has(m) || found.some(([n]) => n === m)) continue;
            const own = await source(as[m] ?? m);
            found.push([m, own]);
            await visit(own);
        }
    };
    await visit(await source(name));
    const placed = [];
    while (found.length) {
        const i = found.findIndex(([m]) => !found.some(([, text]) => text.includes(`import ${m};`)));
        if (i < 0) throw new Error(`${name}.bk: ${found.map(([m]) => m).join(', ')} import one another`);
        placed.push(...found.splice(i, 1));
    }
    return Object.fromEntries(placed);
}

/** shaders/<name>.bk compiled, with what it imports. */
export const kernels = async (name, as) => bro.kernel.compileAsync(await source(name), { file: `${name}.bk`, modules: await modulesOf(name, as) });

/** shaders/<name>.bk as setShader and createVolume take it, with what it imports. */
export const program = async (name, uniforms = {}) => ({ module: await source(name), file: `${name}.bk`, modules: await modulesOf(name), uniforms });

/** Set shaders/<name>.bk on a node, with its uniforms and textures. */
export async function hook(node, name, uniforms = {}, textures = {}) {
    node.setShader(await program(name, uniforms));
    for (const [k, t] of Object.entries(textures)) node.setShaderTexture(k, t);
    return node;
}
