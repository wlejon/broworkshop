// around.js — what is laid about the eye as it goes: instances by the cell,
// each cell laid by a kernel (lay.bk) when it comes within reach and its
// place in the buffers given up when it leaves, so the stream has its stones
// and its grass wherever it is looked at and costs what is in reach.
import { source } from "/app/build.js";
import { REACH, worn, landAt, middle } from "/app/land.js";

export const lay = await bro.kernel.compileAsync(await source('lay'), { file: 'lay.bk', modules: { land: await source('land') } });

const ask = (kernel, points, r) => {
    const n = points.length / 2, at = bro.kernel.createBuffer(points), out = bro.kernel.createBuffer(16 * n);
    lay.kernel(kernel).dispatch(n, at, worn, out, r);
    const got = out.read(new Float32Array(4 * n));
    at.destroy();
    out.destroy();
    return got;
};

/** The land at each of `points` (x, z by twos): { y, low (the lowest within r m), soil, grass }, by fours. */
export const landOf = (points, r = 0) => ask('k_land', points, r);

/**
 * `count` places by place(i) -> [x, z], the land of them all asked of the GPU
 * at once: each(i, x, z, y, slope, soil), the slope over d m each way.
 */
export function eachSite(count, d, place, each) {
    const points = new Float32Array(2 * count);
    for (let i = 0; i < count; i++) points.set(place(i), 2 * i);
    const land = ask('k_sites', points, d);
    for (let i = 0; i < count; i++) each(i, points[2 * i], points[2 * i + 1], land[4 * i], land[4 * i + 1], land[4 * i + 2]);
}

/** Slots for what comes and goes: cells by key, the free ones used again. */
export class Slots {
    constructor(capacity) { this.held = new Map(); this.free = Array.from({ length: capacity }, (_, i) => capacity - 1 - i); this.capacity = capacity; }
    take(key, value) {
        if (!this.free.length) return -1;
        const slot = this.free.pop();
        this.held.set(key, { slot, ...value });
        return slot;
    }
    give(key) { const { slot } = this.held.get(key); this.held.delete(key); this.free.push(slot); return slot; }
}

const NOTHING = [1, 1, 1, 0, 0, 0];   // an empty box
const key = (cx, cz) => (cx + 40000) * 100000 + cz + 40000;

/**
 * Keep `node`'s instances laid within `reach` m of the eye: `per` of them a
 * cell of `cell` m, by lay.bk's `kernel` with `settings` (its struct, less
 * per and cell). wants(x0, z0, side) says whether a cell may hold any;
 * `band`, that those lie along the stream and how wide (m); `along`, that a
 * cell is a length of the stream and has no x.
 */
export function layAbout(node, { kernel, settings, cell, per, reach, wants, band = 0, along = false }) {
    const k = lay.kernel(kernel), R = Math.ceil(reach / cell) + 1, disc = Math.ceil(Math.PI * (R + 1) ** 2);
    const capacity = along ? 2 * R + 2 : band ? Math.min(disc, Math.ceil((2 * R + 2) * (band / cell + 2) * 1.25)) : disc;
    const slots = new Slots(capacity), count = capacity * per;
    const rows = bro.kernel.createBuffer(64 * count), spheres = bro.kernel.createBuffer(16 * count);
    spheres.write(new Float32Array(4 * count).fill(-1));
    const list = bro.kernel.createBuffer(16 * 2 * capacity), wanted = new Map();
    const want = (cx, cz) => {
        const id = key(cx, cz);
        if (!wanted.has(id)) wanted.set(id, wants(along ? 0 : cx * cell, cz * cell, cell));
        return wanted.get(id);
    };
    // Where each slot's lie, for the views to skip what they do not reach.
    const blocks = new Float32Array(6 * capacity);
    for (let s = 0; s < capacity; s++) blocks.set(NOTHING, 6 * s);
    const boxOf = (cx, cz) => {
        const z = cz * cell, x0 = along ? middle(z) - 4 : cx * cell, wide = along ? 8 : cell;
        let least = Infinity, most = -Infinity;
        for (let i = 0; i < 9; i++) {
            const y = landAt(x0 + wide * (i % 3) / 2, z + cell * Math.floor(i / 3) / 2);
            least = Math.min(least, y);
            most = Math.max(most, y);
        }
        const more = 0.8 + 0.1 * cell;
        return [x0 - 0.8, least - more, z - 0.8, x0 + wide + 0.8, most + more, z + cell + 0.8];
    };
    const bind = () => { node.setInstanceRows(rows, count); node.setInstanceCullSpheres(spheres); };
    // (Anywhere in the glen: a change of it would redraw every shadow they cast.)
    node.setCullBounds([-REACH, -50, -REACH], [REACH, 500, REACH]);
    let last = null;
    bind();
    return (eye) => {
        const ex = eye[0] / cell, ez = eye[2] / cell, here = along ? `${Math.floor(ez)}` : `${Math.floor(ex * 2)},${Math.floor(ez * 2)}`;
        if (here === last) return;
        last = here;
        const far = (cx, cz) => Math.hypot(along ? 0 : Math.max(0, cx - ex, ex - cx - 1), Math.max(0, cz - ez, ez - cz - 1)) * cell;
        const work = [], boxes = [];
        for (const [id, c] of slots.held) {
            if (far(c.cx, c.cz) <= reach + cell) continue;
            const slot = slots.give(id);
            work.push(c.cx, c.cz, slot, 0);
            blocks.set(NOTHING, 6 * slot);
        }
        const fresh = [], i0 = Math.floor(ex), j0 = Math.floor(ez);
        for (let cz = j0 - R; cz <= j0 + R; cz++) for (let cx = along ? 0 : i0 - R; cx <= (along ? 0 : i0 + R); cx++) {
            const d = far(cx, cz);
            if (d <= reach && !slots.held.has(key(cx, cz)) && want(cx, cz)) fresh.push([d, cx, cz]);
        }
        fresh.sort((a, b) => a[0] - b[0]);
        for (const [d, cx, cz] of fresh) {
            const slot = slots.take(key(cx, cz), { cx, cz });
            if (slot < 0) break;
            // (A slot given up and taken in the same breath is laid once.)
            const given = work.findIndex((v, i) => i % 4 === 2 && v === slot);
            if (given >= 0) work.splice(given - 2, 4, cx, cz, slot, 1);
            else work.push(cx, cz, slot, 1);
            const box = boxOf(cx, cz);
            blocks.set(box, 6 * slot);
            // What comes in at its reach is too small there for its shadow to
            // be missed: it has one when the pages nearer the eye are drawn.
            if (d < 0.6 * reach) boxes.push(...box);
        }
        if (!work.length) return;
        list.write(new Int32Array(work));
        k.dispatch(work.length / 4 * per, list, worn, rows, spheres, { per, cell, ...settings });
        bind();
        node.setInstanceBlocks(per, blocks);
        node.editBoxes(new Float32Array(boxes));
    };
}
