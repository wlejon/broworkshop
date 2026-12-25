// lib/strength/advice/sites.js — where a part could be cut into: under its flat faces, where
// the material is asked for little, clear of every edge by a wall.
//
// Each flat face is looked at on a grid. Straight in from a cell, the material goes on until
// it ends at some other face; cells that end at the same one belong together. Of those far
// enough from all others, the ones whose stress stays under a share of what is allowed make a
// field, and the largest rectangle or circle in it is a site. ladder() has the ways to cut
// it, the one that takes most first.

import { along, dot, minus } from '../features.js';
import { asked } from '../stress.js';

const LEVELS = [0.35, 0.65], half = (v) => Math.floor(2 * v + 1e-6) / 2;

/** The largest rectangle of cells that `has(i, j)`: { i0, i1, j0, j1 }, ends counted in, or null. */
export function largest(nx, ny, has) {
    const tall = new Int32Array(nx);
    let best = null, most = 0;
    for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) tall[i] = has(i, j) ? tall[i] + 1 : 0;
        for (let i = 0; i < nx; i++) for (let k = i, h = tall[i]; k < nx && (h = Math.min(h, tall[k])) > 0; k++) if (h * (k - i + 1) > most) { most = h * (k - i + 1); best = { i0: i, i1: k, j0: j - h + 1, j1: j }; }
    }
    return best;
}

/** One flat face from above: its cells, and how deep the material is under each. */
function fieldOf(f, F) {
    const { positions: X, indices: T, normal } = f.surface, n = F.normal, p = bro.cad.plane({ origin: n.map((v) => v * dot(n, F.center)), normal: n }), corner = (t, k) => { const i = 3 * T[3 * t + k]; return [X[i], X[i + 1], X[i + 2]]; }, flat = (q) => { const r = minus(q, p.origin); return [dot(r, p.x), dot(r, p.y)]; };
    const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (const t of F.triangles) for (let k = 0; k < 3; k++) flat(corner(t, k)).forEach((v, c) => { lo[c] = Math.min(lo[c], v); hi[c] = Math.max(hi[c], v); });
    const w = hi[0] - lo[0], h = hi[1] - lo[1], cell = Math.max(Math.min(Math.max(w, h) / 32, Math.min(w, h) / 14), Math.sqrt((w * h) / 3000));
    // One cell more all round, which is never in.
    const nx = Math.ceil(w / cell) + 2, ny = Math.ceil(h / cell) + 2, at = (i, j) => [lo[0] + (i - 0.5) * cell, lo[1] + (j - 0.5) * cell], inside = new Uint8Array(nx * ny), depth = new Float64Array(nx * ny).fill(Infinity), out = new Int32Array(nx * ny).fill(-1);
    const under = (t, each) => {
        const [a, b, c] = [0, 1, 2].map((k) => flat(corner(t, k))), turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (Math.abs(turn) < 1e-12) return;
        const from = (k) => Math.max(0, Math.floor((Math.min(a[k], b[k], c[k]) - lo[k]) / cell)), to = (k, m) => Math.min(m - 1, Math.ceil((Math.max(a[k], b[k], c[k]) - lo[k]) / cell) + 1);
        for (let j = from(1); j <= to(1, ny); j++) for (let i = from(0); i <= to(0, nx); i++) {
            const [x, y] = at(i, j), s = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / turn, q = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / turn;
            if (s >= -1e-9 && q >= -1e-9 && s + q <= 1 + 1e-9) each(j * nx + i, x, y);
        }
    };
    for (const t of F.triangles) under(t, (k) => { inside[k] = 1; });
    for (let t = 0; t < normal.length; t++) {
        const steep = dot(normal[t], n);
        if (steep > -1e-6) continue;
        const a = corner(t, 0);
        under(t, (k, x, y) => { if (!inside[k]) return; const o = along(along(p.origin, p.x, x), p.y, y), d = dot(minus(o, a), normal[t]) / steep; if (d > 1e-4 * f.span && d < depth[k]) { depth[k] = d; out[k] = f.of[t]; } });
    }
    return { p, n, nx, ny, cell, at, inside, depth, out };
}

/** How far each cell of a mask is from the nearest that is not in it, middle to middle; 0 outside. */
function clear({ nx, ny, cell }, mask) {
    const rim = [], far = new Float64Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (!mask[j * nx + i] && ((i && mask[j * nx + i - 1]) || (i < nx - 1 && mask[j * nx + i + 1]) || (j && mask[(j - 1) * nx + i]) || (j < ny - 1 && mask[(j + 1) * nx + i]))) rim.push([i, j]);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (mask[j * nx + i]) { let d = Infinity; for (const [a, b] of rim) d = Math.min(d, (a - i) ** 2 + (b - j) ** 2); far[j * nx + i] = cell * Math.sqrt(d); }
    return far;
}

/**
 * The sites of a studied part: [{ on, exit, through, plane, normal, shape, depth, level }].
 * `keep`: numbers of the faces that stay whole. `limit`: the stress allowed, in N/mm2.
 */
export function sites(study, { keep, limit, wall, radius }) {
    const f = study.features, measure = asked(study.material), flats = f.list.filter((g) => g.kind === 'flat'), broad = Math.max(...flats.map((g) => g.area)), found = [];
    for (const F of flats) {
        if (keep.has(F.id) || F.area < 0.03 * broad) continue;
        const field = fieldOf(f, F), { p, n, nx, ny, cell, at, inside, depth, out } = field;
        for (const e of new Set(out)) {
            if (e < 0) continue;
            const E = f.list[e], through = !keep.has(E.id) && E.kind === 'flat' && dot(E.normal, n) < -0.9999, mask = Uint8Array.from(inside, (v, k) => (v && out[k] === e ? 1 : 0)), room = clear(field, mask), use = new Float64Array(nx * ny).fill(Infinity);
            let any = false;
            for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
                const k = j * nx + i, deep = through ? depth[k] : depth[k] - wall;
                if (room[k] < wall + 1.5 * cell || !(deep > 1)) continue;
                const [x, y] = at(i, j), top = along(along(p.origin, p.x, x), p.y, y);
                any = true;
                use[k] = 0;
                for (let q = 0; q < 4; q++) { const s = study.solver.at(along(top, n, -((q + 0.5) / 4) * deep)); use[k] = Math.max(use[k], s ? measure(s.stress) / limit : 1); }
            }
            if (!any) continue;
            for (const level of LEVELS) {
                const low = Uint8Array.from(use, (v) => (v < level ? 1 : 0)), r = largest(nx, ny, (i, j) => low[j * nx + i]);
                if (!r) continue;
                const least = (has) => { let d = Infinity; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (low[j * nx + i] && has(i, j)) d = Math.min(d, depth[j * nx + i]); return d; }, add = (shape, d) => { if (shape && Math.min(shape.w, shape.h) >= 2 * radius) found.push({ on: F, exit: E, through, plane: { origin: p.origin, x: p.x, y: p.y, normal: p.normal }, shape, depth: d, level }); };
                // On half millimetres, inward.
                const [a, b] = [at(r.i0, r.j0), at(r.i1, r.j1)], x0 = -half(-(a[0] - cell / 2)), y0 = -half(-(a[1] - cell / 2)), x1 = half(b[0] + cell / 2), y1 = half(b[1] + cell / 2);
                add(x1 > x0 && y1 > y0 ? { kind: 'rect', x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 } : null, least((i, j) => i >= r.i0 && i <= r.i1 && j >= r.j0 && j <= r.j1));
                const far = clear(field, low), c = far.reduce((m, v, k) => (v > far[m] ? k : m), 0), ci = c % nx, cj = (c - ci) / nx, m = at(ci, cj), across = half(2 * far[c] - cell);
                add(across > 0 ? { kind: 'circle', x: Math.round(2 * m[0]) / 2, y: Math.round(2 * m[1]) / 2, w: across, h: across } : null, least((i, j) => Math.hypot(i - ci, j - cj) * cell <= far[c]));
            }
        }
    }
    return found.sort((a, b) => worth(b) - worth(a));
}
const area = (s, radius) => (s.kind === 'circle' ? (Math.PI * s.w * s.w) / 4 : s.w * s.h - (4 - Math.PI) * rounding(s, radius) ** 2), worth = (s) => area(s.shape, 0) * s.depth * (1 - s.level);
export function rounding(s, radius) { const m = Math.min(s.w, s.h); return Math.min(half(m / 2), Math.max(radius, half(0.15 * m))); }

/** A rectangle in `n` along its longer side, ribs of `wall` between. */
function ribbed(s, n, wall) {
    const wide = s.w >= s.h, long = wide ? s.w : s.h, each = half((long - (n - 1) * wall) / n), step = each + wall, start = -((n - 1) * step) / 2;
    return Array.from({ length: n }, (_, k) => ({ ...s, ...(wide ? { x: s.x + start + k * step, w: each } : { y: s.y + start + k * step, h: each }) }));
}

/**
 * The ways to cut at a site: [{ how: 'through' | 'pocket' | 'both', shapes, depth, ribs, cuts:
 * [[from, to]] along the normal, volume }], the one that takes most first. A cutter goes
 * no deeper than four times the narrow side.
 */
export function ladder(site, { wall, radius }) {
    const { shape: s, depth: d, through } = site, small = { ...s, w: half(0.7 * s.w), h: half(0.7 * s.h) }, forms = [[s], [small]], ways = [], one = half(d - wall), two = half((d - wall) / 2);
    if (s.kind === 'rect') for (const n of [2, 3]) forms.push(ribbed(s, n, wall));
    if (through) ways.push({ how: 'through', depth: d, cuts: [[-d - 0.1, 0.1]] });
    if (through && two >= 1) ways.push({ how: 'both', depth: two, cuts: [[-two, 0.1], [-d - 0.1, two - d]] });
    if (one >= 1) ways.push({ how: 'pocket', depth: one, cuts: [[-one, 0.1]] });
    return ways.flatMap((w) => forms.filter((g) => g.every((q) => Math.min(q.w, q.h) >= Math.max(2 * radius, w.depth / 4))).map((shapes) => ({ ...w, shapes, ribs: shapes.length - 1, volume: shapes.reduce((v, q) => v + area(q, radius), 0) * w.depth * w.cuts.length }))).sort((a, b) => b.volume - a.volume);
}
