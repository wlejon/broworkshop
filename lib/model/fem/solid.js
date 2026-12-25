// lib/model/fem/solid.js — solid bodies cut into tetrahedra of ten nodes, for the
// heat of heat3.js and the elasticity of elastic3.js.
//
//   const bar = solid(extrude(mesh({ outline: rectangle(0, 0, 2, 1) }), 1), { size: 0.3 });
//   bar.names;                       // the outline's edges, and 'front' (z = 1) and 'back' (z = 0)
//
// Any closed surface will do, a bro Mesh too; its faces are then named by
// functions: solid(surface, { faces: { seat: (x, y, z, nx, ny, nz) => ny > 0.9 } }).
//
// Of several materials: layered() stacks a flat mesh, whose own regions and layers
// are met exactly; solid()'s `regions` go by the middle of each element, so there
// a border is stepped, as finely as the elements are.

import { fail, only, show } from "../errors.js";
import { Sparse } from "../num/sparse.js";
import { POINTS, shapes } from "./solve.js";

const EDGE = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];

/** At shares L of the four corners: the ten shapes N, and each one's slope in terms of the corners' (C, by fours). */
function place(L) {
    const N = new Float64Array(10), C = new Float64Array(40);
    for (let c = 0; c < 4; c++) { N[c] = L[c] * (2 * L[c] - 1); C[4 * c + c] = 4 * L[c] - 1; }
    EDGE.forEach(([a, b], k) => { N[4 + k] = 4 * L[a] * L[b]; C[4 * (4 + k) + a] = 4 * L[b]; C[4 * (4 + k) + b] = 4 * L[a]; });
    return { L, N, C };
}
// Four points good to the second degree, a quarter of the volume each.
const G = (5 - Math.sqrt(5)) / 20;
export const INSIDE = [0, 1, 2, 3].map((k) => place([0, 1, 2, 3].map((c) => (c === k ? 1 - 3 * G : G))));
const NODES = [...[0, 1, 2, 3].map((k) => place([0, 1, 2, 3].map((c) => (c === k ? 1 : 0)))), ...EDGE.map(([a, b]) => place([0, 1, 2, 3].map((c) => (c === a || c === b ? 0.5 : 0))))];
const FACE = POINTS.map((p) => ({ ...p, c: 1 - p.a - p.b, N: shapes(p.a, p.b).N }));

/** The products of each two shapes over an element of volume 1, exactly. */
const MASS = (() => {
    // Each shape as terms [factor, power of each share]; the integral of a term is 6 p! q! r! s! / (3 + p + q + r + s)!.
    const one = (...of) => [0, 1, 2, 3].map((c) => of.filter((v) => v === c).length), fact = (n) => (n < 2 ? 1 : n * fact(n - 1));
    const terms = [...[0, 1, 2, 3].map((c) => [[2, one(c, c)], [-1, one(c)]]), ...EDGE.map(([a, b]) => [[4, one(a, b)]])], out = new Float64Array(100);
    for (let a = 0; a < 10; a++) for (let b = 0; b < 10; b++) for (const [f, p] of terms[a]) for (const [g, q] of terms[b]) { const e = p.map((v, k) => v + q[k]); out[10 * a + b] += (f * g * 6 * e.reduce((s, v) => s * fact(v), 1)) / fact(3 + e.reduce((s, v) => s + v, 0)); }
    return out;
})();

/**
 * The body under a flat mesh, `depth` thick from z = `from` up: a closed surface
 * whose sides have the names of the mesh's edges and whose ends are 'front' (the
 * greater z) and 'back'.
 */
export function extrude(m, depth, { from = 0, front = 'front', back = 'back' } = {}) {
    if (!m || !m.triangles || !m.edges) fail('input', 'extrude: a flat mesh is wanted, from mesh()');
    if (!(depth > 0)) fail('input', `extrude: a depth of ${depth}`);
    const n = m.x.length, T = m.triangles, positions = new Float64Array(6 * n), indices = [], names = [];
    for (let i = 0; i < n; i++) { positions.set([m.x[i], m.y[i], from], 3 * i); positions.set([m.x[i], m.y[i], from + depth], 3 * (n + i)); }
    for (let t = 0; t < T.length; t += 3) { indices.push(T[t], T[t + 2], T[t + 1], n + T[t], n + T[t + 1], n + T[t + 2]); names.push(back, front); }
    for (const e of m.edges) if (!e.inner) { indices.push(e.a, e.b, n + e.b, e.a, n + e.b, n + e.a); names.push(e.name, e.name); }
    return { positions, indices: Uint32Array.from(indices), names };
}

/** A body cut into ten-node tetrahedra. */
export class Solid {
    constructor(m, nameOf, regionOf = null) {
        const P = m.positions, n = P.length / 3, T = m.tetrahedra, X = Array.from(P), mid = new Map();
        const middle = (a, b) => { const k = a < b ? a * n + b : b * n + a; let i = mid.get(k); if (i === undefined) { i = X.length / 3; mid.set(k, i); X.push((P[3 * a] + P[3 * b]) / 2, (P[3 * a + 1] + P[3 * b + 1]) / 2, (P[3 * a + 2] + P[3 * b + 2]) / 2); } return i; };
        this.count = T.length / 4;
        /** Ten nodes to an element: its corners, then the middles of 01, 02, 03, 12, 13 and 23. */
        this.elements = new Int32Array(10 * this.count);
        for (let t = 0; t < this.count; t++) { const v = [T[4 * t], T[4 * t + 1], T[4 * t + 2], T[4 * t + 3]]; this.elements.set([...v, ...EDGE.map(([a, b]) => middle(v[a], v[b]))], 10 * t); }
        const S = m.triangles, faces = S.length / 3;
        /** The surface: six nodes to a triangle, counterclockwise from outside, then the middles of 01, 12 and 20. */
        this.triangles = new Int32Array(6 * faces);
        for (let f = 0; f < faces; f++) { const [a, b, c] = [S[3 * f], S[3 * f + 1], S[3 * f + 2]]; this.triangles.set([a, b, c, middle(a, b), middle(b, c), middle(c, a)], 6 * f); }
        this.positions = Float64Array.from(X); this.n = X.length / 3;
        this.normal = new Float64Array(3 * faces); this.faceArea = new Float64Array(faces); this.face = new Array(faces);
        for (let f = 0; f < faces; f++) {
            const [a, b, c] = [0, 1, 2].map((k) => 3 * S[3 * f + k]), u = [0, 1, 2].map((k) => P[b + k] - P[a + k]), v = [0, 1, 2].map((k) => P[c + k] - P[a + k]);
            const w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...w);
            this.faceArea[f] = l / 2;
            this.normal.set(w.map((q) => q / l), 3 * f);
            this.face[f] = nameOf(m.source[f], ...[0, 1, 2].map((k) => (P[a + k] + P[b + k] + P[c + k]) / 3), ...this.normal.subarray(3 * f, 3 * f + 3));
        }
        this.names = [...new Set(this.face)];
        // The volume of each element and the slopes of its corners' shares, by x, y and z for each corner.
        this.volume = new Float64Array(this.count); this.slopes = new Float64Array(12 * this.count);
        for (let t = 0; t < this.count; t++) {
            const o = 3 * T[4 * t], e = [1, 2, 3].map((k) => { const i = 3 * T[4 * t + k]; return [P[i] - P[o], P[i + 1] - P[o + 1], P[i + 2] - P[o + 2]]; });
            const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], g = [cross(e[1], e[2]), cross(e[2], e[0]), cross(e[0], e[1])], d = e[0][0] * g[0][0] + e[0][1] * g[0][1] + e[0][2] * g[0][2];
            this.volume[t] = d / 6;
            for (let k = 0; k < 3; k++) { let s = 0; for (let c = 0; c < 3; c++) { this.slopes[12 * t + 3 * (c + 1) + k] = g[c][k] / d; s += g[c][k] / d; } this.slopes[12 * t + k] = -s; }
        }
        /** The name of each element's material. */
        this.region = new Array(this.count).fill('body');
        if (regionOf) for (let t = 0; t < this.count; t++) this.region[t] = regionOf(t, ...this.point(t, [0.25, 0.25, 0.25, 0.25], [0, 0, 0]));
        this.regions = [...new Set(this.region)];
        // What jumps from one material to the next has a value at a node for each: a slot.
        if (this.regions.length === 1) { this.slots = this.elements; this.slotNode = Int32Array.from({ length: this.n }, (_, i) => i); } else {
            const seen = new Map(), node = [];
            this.slots = new Int32Array(10 * this.count);
            for (let t = 0; t < this.count; t++) { const r = this.regions.indexOf(this.region[t]) * this.n; for (let a = 10 * t; a < 10 * t + 10; a++) { const k = r + this.elements[a]; let s = seen.get(k); if (s === undefined) { s = node.length; seen.set(k, s); node.push(this.elements[a]); } this.slots[a] = s; } }
            this.slotNode = Int32Array.from(node);
        }
        this.trust = { tetrahedra: this.count, nodes: this.n, volume: this.volume.reduce((a, b) => a + b, 0), surfaceError: m.error, smallestDihedral: m.smallestDihedral, poor: m.poor };
        this.bins = null; this.places = null;
    }

    checkNames(what, given) { for (const n in given) if (!this.names.includes(n)) fail('input', `${what}: no face is called "${n}"; there are ${this.names.join(', ')}`); }
    area(name) { this.checkNames('area', { [name]: 1 }); let s = 0; this.face.forEach((n, f) => { if (n === name) s += this.faceArea[f]; }); return s; }
    /** The nodes of the faces called `name`. */
    nodes(name) { const out = new Set(); this.face.forEach((n, f) => { if (n === name) for (let k = 0; k < 6; k++) out.add(this.triangles[6 * f + k]); }); return out; }
    /** The corners of the box around it: [least, greatest]. */
    get bounds() { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], X = this.positions; for (let i = 0; i < X.length; i++) { lo[i % 3] = Math.min(lo[i % 3], X[i]); hi[i % 3] = Math.max(hi[i % 3], X[i]); } return [lo, hi]; }

    /** Where shares L of element t's corners lie, into `out`. */
    point(t, L, out) { const { positions: X, elements: E } = this; out[0] = out[1] = out[2] = 0; for (let c = 0; c < 4; c++) { const i = 3 * E[10 * t + c]; for (let k = 0; k < 3; k++) out[k] += L[c] * X[i + k]; } return out; }
    /** The slopes of the ten shapes at a place of element t, by threes. */
    gradients(t, C, out) { const g = this.slopes, o = 12 * t; for (let a = 0; a < 10; a++) for (let k = 0; k < 3; k++) { let s = 0; for (let c = 0; c < 4; c++) s += C[4 * a + c] * g[o + 3 * c + k]; out[3 * a + k] = s; } return out; }

    /** The points of the surface to integrate over, on faces that `wanted` has something for: at(f, name, x, y, z, area, N). */
    over(wanted, at) {
        const { positions: X, triangles: T } = this;
        for (let f = 0; f < this.face.length; f++) {
            if (wanted[this.face[f]] === undefined) continue;
            const [a, b, c] = [0, 1, 2].map((k) => 3 * T[6 * f + k]);
            for (const p of FACE) at(f, this.face[f], p.c * X[a] + p.a * X[b] + p.b * X[c], p.c * X[a + 1] + p.a * X[b + 1] + p.b * X[c + 1], p.c * X[a + 2] + p.a * X[b + 2] + p.b * X[c + 2], 2 * p.w * this.faceArea[f], p.N);
        }
    }

    /** The element at a point and the shares of its corners; null outside. */
    locate(x, y, z) {
        const { positions: X, elements: E, slopes: g } = this;
        if (!this.bins) {
            const [lo, hi] = this.bounds, s = Math.cbrt(((hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2])) / this.count) * 1.5, size = lo.map((l, k) => Math.max(1, Math.min(200, Math.ceil((hi[k] - l) / s)))), step = lo.map((l, k) => (hi[k] - l) / size[k]);
            const at = (v, k) => Math.max(0, Math.min(size[k] - 1, Math.floor((v - lo[k]) / step[k]))), cells = Array.from({ length: size[0] * size[1] * size[2] }, () => []);
            for (let t = 0; t < this.count; t++) {
                const from = [], to = [];
                for (let k = 0; k < 3; k++) { const v = [0, 1, 2, 3].map((c) => X[3 * E[10 * t + c] + k]), e = 1e-6 * step[k]; from[k] = at(Math.min(...v) - e, k); to[k] = at(Math.max(...v) + e, k); }
                for (let c = from[2]; c <= to[2]; c++) for (let b = from[1]; b <= to[1]; b++) for (let a = from[0]; a <= to[0]; a++) cells[(c * size[1] + b) * size[0] + a].push(t);
            }
            this.bins = { cells, size, at };
        }
        const { cells, size, at } = this.bins, L = [0, 0, 0, 0];
        let best = null, off = -1e-6;
        for (const t of cells[(at(z, 2) * size[1] + at(y, 1)) * size[0] + at(x, 0)]) {
            const o = 3 * E[10 * t];
            let least = Infinity;
            for (let c = 0; c < 4; c++) { const q = 12 * t + 3 * c; L[c] = (c ? 0 : 1) + g[q] * (x - X[o]) + g[q + 1] * (y - X[o + 1]) + g[q + 2] * (z - X[o + 2]); least = Math.min(least, L[c]); }
            if (least > off) { off = least; best = { t, L: L.slice() }; if (least >= 0) break; }
        }
        return best;
    }

    /** Which nodes share an element: columns of rows, rising. */
    get pattern() {
        if (this.places) return this.places;
        const { n, elements: E } = this, start = new Int32Array(n + 1), of = new Int32Array(E.length), p = new Int32Array(n + 1), mark = new Int32Array(n).fill(-1), i = [];
        for (const v of E) start[v + 1]++;
        for (let k = 0; k < n; k++) start[k + 1] += start[k];
        const at = start.slice();
        for (let q = 0; q < E.length; q++) of[at[E[q]]++] = (q / 10) | 0;
        for (let j = 0; j < n; j++) {
            const rows = [];
            for (let q = start[j]; q < start[j + 1]; q++) for (let k = 10 * of[q]; k < 10 * of[q] + 10; k++) if (mark[E[k]] !== j) { mark[E[k]] = j; rows.push(E[k]); }
            rows.sort((a, b) => a - b);
            for (const r of rows) i.push(r);
            p[j + 1] = i.length;
        }
        return (this.places = { p, i: Int32Array.from(i) });
    }

    /** The surface in small flat triangles, three nodes each, for drawing: four to each face of an element. */
    get skin() { const T = this.triangles, out = new Uint32Array(2 * T.length); for (let f = 0; f < T.length; f += 6) [0, 3, 5, 3, 1, 4, 5, 4, 2, 3, 4, 5].forEach((k, q) => { out[2 * f + q] = T[f + k]; }); return out; }
}

/**
 * A closed surface filled with elements. `surface` is extrude()'s, a bro Mesh or
 * { positions, indices }; it may have `names`, one for each of its triangles.
 * `faces` names more, or anew: { name: (x, y, z, nx, ny, nz) => boolean }, asked at
 * the middle of each surface triangle, or a list of the given triangles; the
 * first that fits; or it is one function (x, y, z, nx, ny, nz, i) that gives the name
 * itself, i being the given triangle. What has no name is 'rest'. `regions` are of another material:
 * { name: (x, y, z) => boolean }, asked at the middle of each element; the others
 * are 'body'. `size`, `error`, `crease`, `weld` and `most` are bro.mesh.tetrahedra's.
 */
export function solid(surface, { faces = {}, regions = {}, ...options } = {}) {
    only('solid', options, ['size', 'error', 'crease', 'weld', 'most']);
    const rules = typeof faces === 'function' ? null : Object.entries(faces).map(([name, r]) => { if (typeof r === 'function') return [name, (s, ...at) => r(...at)]; const list = new Set(r); return [name, (s) => list.has(s)]; });
    let m;
    try { m = bro.mesh.tetrahedra(surface.names ? { positions: surface.positions, indices: surface.indices } : surface, options); } catch (e) { fail('input', `solid: ${e.message}`); }
    const within = Object.entries(regions);
    const b = new Solid(m, (s, ...at) => { if (!rules) return faces(...at, s) || 'rest'; for (const [name, fits] of rules) if (fits(s, ...at)) return name; return (surface.names && surface.names[s]) || 'rest'; }, within.length ? (t, ...at) => { for (const [name, fits] of within) if (fits(...at)) return name; return 'body'; } : null);
    if (rules) for (const name in faces) if (!b.names.includes(name)) fail('input', `solid: no part of the surface fits the face "${name}"; there are ${b.names.join(', ')}`);
    for (const name in regions) if (!b.regions.includes(name)) fail('input', `solid: no element's middle lies in the region "${name}"; a smaller size may be wanted`);
    return b;
}

/**
 * A flat mesh stacked from z = `from` up in layers [{ depth, count, region }], each
 * cut into `count` (1) thinner ones. Its regions are the flat mesh's, or the
 * layer's own where it names one: borders between them are met exactly. Faces are
 * named as extrude() names them. Good elements are about as high as they are wide.
 */
export function layered(m, layers, { from = 0, front = 'front', back = 'back' } = {}) {
    if (!m || !m.triangles || !m.edges) fail('input', 'layered: a flat mesh is wanted, from mesh()');
    const heights = [from], names = [];
    for (const l of layers) {
        only('layered: a layer', l, ['depth', 'count', 'region']);
        const { depth, count = 1, region = null } = l, z = heights[heights.length - 1];
        if (!(depth > 0) || !(Number.isInteger(count) && count > 0)) fail('input', `layered: a layer ${depth} deep in ${count} parts`);
        for (let k = 1; k <= count; k++) { heights.push(z + (depth * k) / count); names.push(region); }
    }
    if (!names.length) fail('input', 'layered: no layers');
    const n = m.x.length, T = m.triangles, positions = new Float64Array(3 * n * heights.length), tetrahedra = [], regions = [], triangles = [], source = [];
    heights.forEach((z, k) => { for (let i = 0; i < n; i++) positions.set([m.x[i], m.y[i], z], 3 * (k * n + i)); });
    // Each prism is three tetrahedra; the diagonals of its sides start below at the lower number, so that neighbours agree.
    names.forEach((region, k) => {
        const lo = k * n, up = lo + n;
        for (let t = 0; t < T.length; t += 3) {
            const given = [T[t], T[t + 1], T[t + 2]], [a, b, c] = given.slice().sort((p, q) => p - q), i = given.indexOf(a), even = given[(i + 1) % 3] === b;
            for (const [p, q, r, s] of [[lo + a, lo + b, lo + c, up + c], [lo + a, up + b, lo + b, up + c], [lo + a, up + a, up + b, up + c]]) { if (even) tetrahedra.push(p, q, r, s); else tetrahedra.push(p, r, q, s); regions.push(region || m.region[t / 3]); }
        }
        for (const e of m.edges) if (!e.inner) {
            const [p, q] = [e.a, e.b];
            if (p < q) triangles.push(lo + p, lo + q, up + q, lo + p, up + q, up + p); else triangles.push(lo + p, lo + q, up + p, lo + q, up + q, up + p);
            source.push(e.name, e.name);
        }
    });
    for (let t = 0; t < T.length; t += 3) { const top = names.length * n; triangles.push(T[t], T[t + 2], T[t + 1], top + T[t], top + T[t + 1], top + T[t + 2]); source.push(back, front); }
    return new Solid({ positions, tetrahedra, triangles, source, error: 0, ...angles(positions, tetrahedra) }, (s) => s, (t) => regions[t]);
}

/** The sharpest angle between two faces of a tetrahedron, in degrees, and how many have one under 10. */
function angles(P, T) {
    let smallestDihedral = 180, poor = 0;
    for (let t = 0; t < T.length; t += 4) {
        const v = [0, 1, 2, 3].map((k) => [P[3 * T[t + k]], P[3 * T[t + k] + 1], P[3 * T[t + k] + 2]]), minus = (a, b) => a.map((q, k) => q - b[k]);
        const face = ([a, b, c]) => { const p = minus(v[b], v[a]), q = minus(v[c], v[a]), w = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], l = Math.hypot(...w); return w.map((x) => x / l); };
        const N = [[1, 3, 2], [0, 2, 3], [0, 3, 1], [0, 1, 2]].map(face);
        let least = 180;
        for (let i = 0; i < 4; i++) for (let k = i + 1; k < 4; k++) least = Math.min(least, (Math.acos(Math.max(-1, Math.min(1, -(N[i][0] * N[k][0] + N[i][1] * N[k][1] + N[i][2] * N[k][2])))) * 180) / Math.PI);
        smallestDihedral = Math.min(smallestDihedral, least);
        if (least < 10) poor++;
    }
    return { smallestDihedral, poor };
}

// --- what heat and elasticity share ------------------------------------------------------------------

/** A square matrix with `w` by `w` numbers for each two nodes that share an element. */
export class Blocks {
    constructor(b, w) { this.b = b; this.w = w; this.x = new Float64Array(w * w * b.pattern.i.length); }
    /** Adds an element's matrix, by rows: rows and columns are node after node, w each. */
    add(t, Ke) {
        const { w, x, b } = this, { p, i } = b.pattern, E = b.elements, o = 10 * t, side = 10 * w;
        for (let c = 0; c < 10; c++) {
            const J = E[o + c], from = p[J], tall = w * (p[J + 1] - from);
            for (let a = 0; a < 10; a++) {
                const I = E[o + a];
                let lo = from, hi = p[J + 1] - 1;
                while (lo < hi) { const m = (lo + hi) >> 1; if (i[m] < I) lo = m + 1; else hi = m; }
                const at = w * w * from + w * (lo - from);
                for (let s = 0; s < w; s++) for (let r = 0; r < w; r++) x[at + s * tall + r] += Ke[(w * a + r) * side + w * c + s];
            }
        }
    }
    /** Adds an element's matrix of one number for two nodes, the same in each of the w directions. */
    addAlike(t, Me) {
        const { w } = this, side = 10 * w, K = (this.whole = this.whole || new Float64Array(side * side));
        for (let a = 0; a < 10; a++) for (let c = 0; c < 10; c++) for (let k = 0; k < w; k++) K[(w * a + k) * side + w * c + k] = Me[10 * a + c];
        this.add(t, K);
    }
    /** One number more for nodes I and J that share an element, where w is 1. */
    put(I, J, v) { const { p, i } = this.b.pattern; let lo = p[J], hi = p[J + 1] - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (i[m] < I) lo = m + 1; else hi = m; } this.x[lo] += v; }
    matrix() {
        const { w, b } = this, { p, i } = b.pattern, n = w * b.n, P = new Int32Array(n + 1), R = new Int32Array(this.x.length);
        let k = 0;
        for (let j = 0; j < b.n; j++) for (let s = 0; s < w; s++) { for (let q = p[j]; q < p[j + 1]; q++) for (let r = 0; r < w; r++) R[k++] = w * i[q] + r; P[w * j + s + 1] = k; }
        return new Sparse(n, n, P, R, this.x);
    }
}

/** The mass (or the heat held for each degree) of `density` between nodes, taken at each element's middle. */
export function massMatrix(b, density, w) {
    const M = new Blocks(b, w), Me = new Float64Array(100), x = [0, 0, 0];
    for (let t = 0; t < b.count; t++) {
        const r = density(t, ...b.point(t, [0.25, 0.25, 0.25, 0.25], x));
        if (!(r > 0)) fail('input', `a density or capacity of ${r} at ${x.map(show).join(', ')}; it must be above 0`);
        for (let k = 0; k < 100; k++) Me[k] = r * b.volume[t] * MASS[k];
        M.addAlike(t, Me);
    }
    return M.matrix();
}

/** The rows and columns of K that are not in `held` (a Map or Set): { A, free }. */
export function unheld(K, held) {
    const id = new Int32Array(K.n).fill(-1), free = [];
    for (let i = 0; i < K.n; i++) if (!held.has(i)) { id[i] = free.length; free.push(i); }
    const p = new Int32Array(free.length + 1), rows = new Int32Array(K.nnz), X = new Float64Array(K.nnz);
    let k = 0;
    free.forEach((j, c) => { for (let q = K.p[j]; q < K.p[j + 1]; q++) if (id[K.i[q]] >= 0) { rows[k] = id[K.i[q]]; X[k++] = K.x[q]; } p[c + 1] = k; });
    return { A: new Sparse(free.length, free.length, p, rows.slice(0, k), X.slice(0, k)), free };
}

/** (t, x, y, z) of a constant given as a number, a function of place, or { region: either }. */
export function constant(v, b, what) {
    if (typeof v === 'function') return (t, x, y, z) => v(x, y, z);
    if (v && typeof v === 'object' && !Array.isArray(v)) {
        for (const r of b.regions) if (v[r] === undefined) fail('input', `${what} is not given for the region "${r}"`);
        for (const r in v) if (!b.regions.includes(r)) fail('input', `${what} is given for "${r}", which is no region; there are ${b.regions.join(', ')}`);
        return (t, x, y, z) => { const u = v[b.region[t]]; return typeof u === 'function' ? u(x, y, z) : u; };
    }
    if (typeof v !== 'number' || !Number.isFinite(v)) fail('input', `${what} is ${v}; a number, a function of x, y and z, or { region: either } is wanted`);
    return () => v;
}
export function body(m, what) { if (!(m instanceof Solid)) fail('input', `${what}: the mesh must be from solid() or layered()`); return m; }
export const spot = (b, i) => [0, 1, 2].map((k) => show(b.positions[3 * i + k])).join(', ');

/** What is computed in each element (parts numbers), averaged at the nodes within a region, and by how much that differs, in the norm of energy(t, x, y, z, v). `nodal` goes by slots. */
export function smooth(b, parts, compute, energy) {
    const count = b.slotNode.length, nodal = new Float64Array(parts * count), weight = new Float64Array(count), g = new Float64Array(30), x = [0, 0, 0], E = b.slots, d = new Float64Array(parts), each = new Float64Array(b.count);
    for (let t = 0; t < b.count; t++) for (let a = 0; a < 10; a++) {
        const v = compute(t, b.gradients(t, NODES[a].C, g), b.point(t, NODES[a].L, x)), i = E[10 * t + a];
        weight[i] += b.volume[t];
        for (let p = 0; p < parts; p++) nodal[parts * i + p] += b.volume[t] * v[p];
    }
    for (let i = 0; i < count; i++) for (let p = 0; p < parts; p++) nodal[parts * i + p] /= weight[i];
    let total = 0, wrong = 0;
    for (let t = 0; t < b.count; t++) {
        let off = 0;
        for (const P of INSIDE) {
            const v = compute(t, b.gradients(t, P.C, g), b.point(t, P.L, x));
            for (let p = 0; p < parts; p++) { let s = 0; for (let a = 0; a < 10; a++) s += P.N[a] * nodal[parts * E[10 * t + a] + p]; d[p] = s - v[p]; }
            total += (b.volume[t] / 4) * energy(t, x[0], x[1], x[2], v); off += (b.volume[t] / 4) * energy(t, x[0], x[1], x[2], d);
        }
        wrong += off; each[t] = Math.sqrt(off);
    }
    return { nodal, each, energy: total, error: total > 0 ? Math.sqrt(wrong / (total + wrong)) : 0 };
}

/** A solved field: `u` has one number for each node of the mesh, or three. */
export class Field3 {
    constructor(b, u, width) { this.mesh = b; this.u = u; this.width = width; }
    get min() { return this.u.reduce((a, v) => Math.min(a, v), Infinity); }
    get max() { return this.u.reduce((a, v) => Math.max(a, v), -Infinity); }
    /** `parts` numbers a node (or a slot, with `by` the mesh's slots), at a point. */
    mix(x, y, z, values, parts, by = this.mesh.elements) {
        const f = this.mesh.locate(x, y, z) || fail('input', `the point ${show(x)}, ${show(y)}, ${show(z)} is outside the body`), N = place(f.L).N, out = new Array(parts).fill(0);
        for (let a = 0; a < 10; a++) for (let p = 0; p < parts; p++) out[p] += N[a] * values[parts * by[10 * f.t + a] + p];
        return out;
    }
}
