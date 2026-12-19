// loose.js — which pieces of a thing hang in the air: each kit call's own
// meshes laid in a grid of small cells, those in touching cells held to be
// joined, and what is joined to the ground by any way held up by it.
import { across } from "/app/world/solid.js";

const of1 = (v) => Math.round(v * 10) / 10, of2 = (v) => Math.round(v * 100) / 100;
const WIDE = 4096, HALF = WIDE / 2, key = (i, j, k) => ((i + HALF) * WIDE + j + HALF) * WIDE + k + HALF;
/** Of the 26 cells about one, the 13 that come after it. */
const NEXT = [];
for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) if (i * 9 + j * 3 + k > 0) NEXT.push((i * WIDE + j) * WIDE + k);

/** The cells, `cell` m wide, that a piece goes through: what it has of `groups`, [[group, its corners from, to, its triangles' from, to]]; `low` is told a place in each. */
function cellsOf(groups, spans, cell, low) {
    const all = new Set(), far = cell * cell;
    const mark = (x, y, z) => { const own = key(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell)); if (!all.has(own)) { all.add(own); low(x, y, z); } };
    for (const [k, v0, v1, i0, i1] of spans) {
        const { at: [ox, oy, oz], data: { positions: p, indices } } = groups[k];
        for (let v = 3 * v0; v < 3 * v1; v += 3) mark(ox + p[v], oy + p[v + 1], oz + p[v + 2]);
        // (What is larger than a cell, between its corners too.)
        for (let t = i0; t < i1; t += 3) {
            const a = 3 * indices[t], b = 3 * indices[t + 1], c = 3 * indices[t + 2];
            const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], wx = p[c] - p[a], wy = p[c + 1] - p[a + 1], wz = p[c + 2] - p[a + 2];
            const l = Math.max(ux * ux + uy * uy + uz * uz, wx * wx + wy * wy + wz * wz, (wx - ux) ** 2 + (wy - uy) ** 2 + (wz - uz) ** 2);
            if (l <= far) continue;
            across(...[a, b, c].map((v) => [ox + p[v], oy + p[v + 1], oz + p[v + 2]]), cell, mark);
        }
    }
    return all;
}

/**
 * The pieces of `recipe` that neither stand on the ground nor touch, by way of
 * one another, what does: [{ makes: [their places in the recipe], at: the
 * middle of them, gap: m from their lowest down to the ground }]. `ground(x, z)`
 * is the ground's height as the thing has it, `size` how large the thing is, and
 * `groups` and `spans` what build() made of the recipe.
 */
export function loose({ makes }, ground, size, { groups, spans }) {
    // (A thing as large as a castle is gone over in larger ones, or it takes many seconds.)
    const long = Math.max(...size), cell = Math.max(Math.min(0.06, Math.max(0.02, long / 100)), long / 220);
    const up = makes.map((_, i) => i), top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    let apart = makes.length;
    const join = (a, b) => { a = top(a); b = top(b); if (a !== b) { up[a] = b; apart--; } };
    // (The ground is looked up once for each 10 cm of it.)
    const known = new Map(), under = (x, z) => {
        const i = Math.floor(x * 10), k = Math.floor(z * 10), own = (i + HALF) * WIDE + k + HALF;
        let y = known.get(own);
        if (y === undefined) known.set(own, y = ground((i + 0.5) / 10, (k + 0.5) / 10));
        return y;
    };
    const owner = new Map(), boxes = [], held = makes.map(() => false), gaps = [];
    for (let i = 0; i < makes.length; i++) {
        const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
        let gap = 1e9;
        const cells = cellsOf(groups, spans[i], cell, (x, y, z) => {
            if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y; if (z < box[2]) box[2] = z;
            if (x > box[3]) box[3] = x; if (y > box[4]) box[4] = y; if (z > box[5]) box[5] = z;
            if (y - under(x, z) < gap) gap = y - under(x, z);
        });
        boxes.push(box); gaps.push(gap);
        // (And what flies is held up by its wings.)
        if (gap < 0.03 || makes[i].make === 'swarm') held[i] = true;
        for (const c of cells) { const other = owner.get(c); if (other === undefined) owner.set(c, i); else join(i, other); }
    }
    for (const [c, i] of owner) {
        if (apart < 2) break;
        for (const d of NEXT) { const other = owner.get(c + d); if (other !== undefined && other !== i) join(i, other); }
    }
    const stands = new Set(makes.map((_, i) => i).filter((i) => held[i]).map(top)), found = new Map();
    for (let i = 0; i < makes.length; i++) if (!stands.has(top(i))) { const t = top(i); if (!found.has(t)) found.set(t, []); found.get(t).push(i); }
    return [...found.values()].map((all) => {
        const b = [0, 1, 2, 3, 4, 5].map((k) => (k < 3 ? Math.min : Math.max)(...all.map((i) => boxes[i][k])));
        return { makes: all, at: [0, 1, 2].map((k) => (b[k] + b[k + 3]) / 2), gap: Math.min(...all.map((i) => gaps[i])) };
    });
}

/** Those in words, or null if there are none. */
export function tellLoose(found, { makes }) {
    if (!found.length) return null;
    const called = (i) => { const m = makes[i], n = makes.slice(0, i + 1).filter((o) => o.make === m.make).length; return `${m.make} ${n}${m.part ? ` (of part ${m.part})` : ''}`; };
    const one = ({ makes: all, at, gap }) => `${all.slice(0, 3).map(called).join(' and ')}${all.length > 3 ? ` and ${all.length - 3} more with them` : ''}, about own ${at.map(of1).join(', ')}, ${of2(gap)} m above the ground`;
    return `${found.length === 1 ? 'some of it hangs' : `${found.length} pieces of it hang`} in the air, touching nothing that stands (a maker's calls are counted from 1 in the order they are made): ${found.slice(0, 6).map(one).join('; ')}${found.length > 6 ? `; and ${found.length - 6} more` : ''}. Unless that is wanted, bring each down to kit.ground, or on to what should hold it`;
}
