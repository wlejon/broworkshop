// loose.js — which pieces of a thing hang in the air: each kit call's own
// meshes laid in a grid of small cells, those in touching cells held to be
// joined, and what is joined to the ground by any way held up by it.
import { build } from "/app/make/kit.js";

const of1 = (v) => Math.round(v * 10) / 10, of2 = (v) => Math.round(v * 100) / 100;
const WIDE = 4096, HALF = WIDE / 2, key = (i, j, k) => ((i + HALF) * WIDE + j + HALF) * WIDE + k + HALF;
/** Of the 26 cells about one, the 13 that come after it. */
const NEXT = [];
for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) if (i * 9 + j * 3 + k > 0) NEXT.push((i * WIDE + j) * WIDE + k);

/** The cells, `cell` m wide, that the meshes `groups` go through; `low` is told each point's place. */
function cellsOf(groups, cell, low) {
    const all = new Set();
    for (const { at, data: { positions: p, indices } } of groups) for (let t = 0; t < indices.length; t += 3) {
        const a = 3 * indices[t], b = 3 * indices[t + 1], c = 3 * indices[t + 2];
        const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], wx = p[c] - p[a], wy = p[c + 1] - p[a + 1], wz = p[c + 2] - p[a + 2];
        const n = Math.max(1, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(wx, wy, wz), Math.hypot(wx - ux, wy - uy, wz - uz)) / cell));
        for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) {
            const e = i / n, f = j / n, x = at[0] + p[a] + e * ux + f * wx, y = at[1] + p[a + 1] + e * uy + f * wy, z = at[2] + p[a + 2] + e * uz + f * wz;
            const own = key(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell));
            if (!all.has(own)) { all.add(own); low(x, y, z); }
        }
    }
    return all;
}

/**
 * The pieces of `recipe` that neither stand on the ground nor touch, by way of
 * one another, what does: [{ makes: [their places in the recipe], at: the
 * middle of them, gap: m from their lowest down to the ground }]. `ground(x, z)`
 * is the ground's height as the thing has it and `size` how large the thing is.
 */
export function loose(recipe, ground, size) {
    const { makes, parts } = recipe, cell = Math.min(0.06, Math.max(0.02, Math.max(...size) / 100));
    const up = makes.map((_, i) => i), top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, join = (a, b) => { up[top(a)] = top(b); };
    const owner = new Map(), boxes = [], held = makes.map(() => false), gaps = [];
    for (const [i, m] of makes.entries()) {
        const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
        let gap = 1e9;
        const cells = cellsOf(build({ makes: [m], parts }).groups, cell, (x, y, z) => {
            for (const [k, v] of [x, y, z].entries()) { if (v < box[k]) box[k] = v; if (v > box[k + 3]) box[k + 3] = v; }
            gap = Math.min(gap, y - ground(x, z));
        });
        boxes.push(box); gaps.push(gap);
        if (gap < 0.03) held[i] = true;
        for (const c of cells) { const other = owner.get(c); if (other === undefined) owner.set(c, i); else join(i, other); }
    }
    for (const [c, i] of owner) for (const d of NEXT) { const other = owner.get(c + d); if (other !== undefined && other !== i) join(i, other); }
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
