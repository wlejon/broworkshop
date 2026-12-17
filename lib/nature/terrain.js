// terrain.js — the ground, in square tiles of a grid, finer the nearer: a
// tile's vertices are worked out once by a kernel (tiles.bk's k_tiles) as it
// comes into use, and each eases to the coarser tile's surface where that
// takes over (tile.bk), so the ground is as finely shaped wherever it is
// looked at and no seam or step shows.
import { grid, hook } from "/lib/nature/build.js";
import { Slots } from "/lib/nature/around.js";
import { quadsAbout } from "/lib/nature/quads.js";

const LEVELS = 13;
const CAPACITY = 1500;

/** What casts the ground's shadow: a coarse land that stands nowhere over the true one, so it never shades it wrongly. */
function casterMesh({ landOf, land: { REACH } }) {
    const n = 560, k = 6.2, out = (t) => REACH * Math.sinh(k * t) / Math.sinh(k), at = new Float32Array(2 * (n + 1) ** 2);
    for (let j = 0, q = 0; j <= n; j++) for (let i = 0; i <= n; i++) { at[q++] = out(2 * i / n - 1); at[q++] = out(2 * j / n - 1); }
    const y = new Float32Array((n + 1) ** 2);
    // (The lowest about each corner, as wide as the cells there.)
    const rings = [[1.5, 0.06], [6, 0.12], [25, 0.4], [100, 1.5], [400, 6], [1e9, 20]];
    let from = 0;
    for (const [to, r] of rings) {
        const which = [];
        for (let q = 0; q < y.length; q++) { const d = Math.max(Math.abs(at[2 * q]), Math.abs(at[2 * q + 1])); if (d >= from && d < to) which.push(q); }
        if (which.length) {
            const pts = new Float32Array(which.length * 2);
            which.forEach((q, i) => { pts[2 * i] = at[2 * q]; pts[2 * i + 1] = at[2 * q + 1]; });
            const got = landOf(pts, r);
            which.forEach((q, i) => { y[q] = got[4 * i + 1] - 0.02 - 0.03 * r; });
        }
        from = to;
    }
    let q = 0;
    return grid(n, n, (u, v, o) => { o.p[0] = at[2 * q]; o.p[1] = y[q]; o.p[2] = at[2 * q + 1]; q++; });
}

/**
 * The ground of `laying`'s land (around.js), drawn by the place's hook
 * `look` with `uniforms` and `textures`: a shader that has tile.bk's
 * `corners`, `over` and `verts`. `relief` are the scans whose heights the
 * land's `ground` lays on it, in the order landform.bk's `scan` has them.
 * wants(x0, z0, side) is false of a square none of which is ever seen.
 * update(eye) has it laid for an eye there.
 */
export async function createTerrain(scene, laying, { look = 'ground', relief, uniforms, textures, wants }) {
    const { land: { REACH, worn, landAt }, tiles: { knobs: { TILE } } } = laying, LEAST = 2 * REACH / 2 ** (LEVELS - 1);
    const heights = new Float32Array(relief.reduce((n, s) => n + s.height.length, 0));
    relief.reduce((at, s) => { heights.set(s.height, at); return at + s.height.length; }, 0);
    const scans = bro.kernel.createBuffer(heights);
    const corners = (TILE + 1) ** 2, verts = bro.kernel.createBuffer(32 * corners * CAPACITY), list = bro.kernel.createBuffer(16 * CAPACITY);
    const spheres = bro.kernel.createBuffer(16 * CAPACITY), tiles = laying.tiles.kernel('k_tiles');
    const node = scene.createInstancedMesh({ name: 'ground', mesh: grid(TILE, TILE, (u, v, o) => { o.p[0] = u; o.p[2] = v; o.c[0] = 1; }), capacity: CAPACITY, castsShadow: false });
    await hook(node, look, { ...uniforms, corners, over: 1.5 }, textures);
    node.setShaderBuffer('verts', verts);
    node.setCullBounds([-REACH, -50, -REACH], [REACH, 500, REACH]);
    let caster = scene.createMesh({ name: 'ground caster', data: casterMesh(laying), shadowOnly: true });

    const slots = new Slots(CAPACITY), rows = new Float32Array(16 * CAPACITY), balls = new Float32Array(4 * CAPACITY);
    let was = [NaN, NaN, NaN];
    const update = (eye) => {
        if (Math.hypot(eye[0] - was[0], eye[1] - was[1], eye[2] - was[2]) < 0.02) return;
        was = [...eye];
        const over = Math.max(0.1, eye[1] - landAt(eye[0], eye[2])), use = [], keep = new Set();
        node.setShaderUniform('over', over);
        quadsAbout(eye, over, { reach: REACH, levels: LEVELS, wants }, (...tile) => use.push(tile));
        const id = ([level, i, j]) => level * 2 ** 26 + i * 8192 + j;
        for (const t of use) keep.add(id(t));
        for (const k of [...slots.held.keys()]) if (!keep.has(k)) slots.give(k);
        const work = [];
        let n = 0;
        for (const t of use) {
            const [level, i, j, side, x0, z0] = t, k = id(t);
            let tile = slots.held.get(k);
            if (!tile) {
                const mid = landAt(x0 + side / 2, z0 + side / 2);
                let tall = 0;
                for (let c = 0; c < 4; c++) tall = Math.max(tall, Math.abs(landAt(x0 + (c & 1) * side, z0 + (c >> 1) * side) - mid));
                const slot = slots.take(k, { mid, r: side * 0.72 + 1.6 * tall + Math.min(40, 0.3 * side) });
                if (slot < 0) continue;
                tile = slots.held.get(k);
                work.push(i, j, slot, level);
            }
            rows.set([1, 0, 0, x0, 0, 1, 0, 0, 0, 0, 1, z0, tile.slot, side, x0, z0], 16 * n);
            balls.set([x0 + side / 2, tile.mid, z0 + side / 2, tile.r], 4 * n);
            n++;
        }
        if (work.length) {
            list.write(new Int32Array(work));
            tiles.dispatch(work.length / 4 * corners, list, worn, scans, verts, LEAST, REACH);
        }
        node.setInstances(rows.subarray(0, 16 * n));
        spheres.write(balls.subarray(0, 4 * n));
        node.setInstanceCullSpheres(spheres);
        node.tiles = n;
    };
    /**
     * The land under it has changed (its `worn` rewritten): every tile is
     * worked out again at the next update, and the shadow's caster remade.
     */
    const refresh = () => {
        for (const k of [...slots.held.keys()]) slots.give(k);
        was = [NaN, NaN, NaN];
        caster.destroy();
        caster = scene.createMesh({ name: 'ground caster', data: casterMesh(laying), shadowOnly: true });
    };
    /** Takes it out of the scene and frees what it holds on the GPU. */
    const destroy = () => {
        node.destroy();
        caster.destroy();
        for (const b of [scans, verts, list, spheres]) b.destroy();
    };
    return { node, update, refresh, destroy };
}
