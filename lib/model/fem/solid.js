// lib/model/fem/solid.js — finite elements in solid bodies: heat and elasticity.
// The elements are bro.mesh.tetrahedra's, made quadratic: ten nodes each.
//
//   const bar = solid(extrude(mesh({ outline: rectangle(0, 0, 2, 1) }), 1), { size: 0.3 });
//   bar.names;                       // the outline's edges, and 'front' (z = 1) and 'back' (z = 0)
//   const s = elasticity3({ mesh: bar, E: 210e9, nu: 0.3, fixed: { left: true }, load: { right: { force: [0, -5000, 0] } } });
//   s.at(2, 0.5, 0.5); s.stress(1, 0.5, 0.5).mises; s.worst; s.reaction.left; s.trust;
//   const t = heat3({ mesh: bar, k: 45, value: { left: 100 }, convection: { right: { h: 10, T: 20 } } });
//
// Any closed surface will do, a bro Mesh too; its faces are then named by
// functions: solid(surface, { faces: { seat: (x, y, z, nx, ny, nz) => ny > 0.9 } }).
// A material constant is a number or a function of x, y and z. SI units.
//
// `error` is estimated as in two dimensions: from how far the flux or stress
// jumps between elements. A sharp inner corner has no greatest stress: what is
// told there grows as the mesh gets finer. Give it its fillet.

import { fail, only, show } from "../errors.js";
import { Sparse } from "../num/sparse.js";
import { POINTS, System, shapes, value } from "./solve.js";

const EDGE = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];

/** At shares L of the four corners: the ten shapes N, and each one's slope in terms of the corners' (C, by fours). */
function place(L) {
    const N = new Float64Array(10), C = new Float64Array(40);
    for (let c = 0; c < 4; c++) { N[c] = L[c] * (2 * L[c] - 1); C[4 * c + c] = 4 * L[c] - 1; }
    EDGE.forEach(([a, b], k) => { N[4 + k] = 4 * L[a] * L[b]; C[4 * (4 + k) + a] = 4 * L[b]; C[4 * (4 + k) + b] = 4 * L[a]; });
    return { L, N, C };
}
// Four points good to the second degree, a quarter of the volume each.
const G = (5 - Math.sqrt(5)) / 20, INSIDE = [0, 1, 2, 3].map((k) => place([0, 1, 2, 3].map((c) => (c === k ? 1 - 3 * G : G))));
const NODES = [...[0, 1, 2, 3].map((k) => place([0, 1, 2, 3].map((c) => (c === k ? 1 : 0)))), ...EDGE.map(([a, b]) => place([0, 1, 2, 3].map((c) => (c === a || c === b ? 0.5 : 0))))];
const FACE = POINTS.map((p) => ({ ...p, c: 1 - p.a - p.b, N: shapes(p.a, p.b).N }));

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
    constructor(m, nameOf) {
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
        this.trust = { tetrahedra: this.count, nodes: this.n, volume: this.volume.reduce((a, b) => a + b, 0), surfaceError: m.error, smallestDihedral: m.smallestDihedral, poor: m.poor };
        this.bins = null; this.places = null;
    }

    checkNames(what, given) { for (const n in given) if (!this.names.includes(n)) fail('input', `${what}: no face is called "${n}"; there are ${this.names.join(', ')}`); }
    area(name) { this.checkNames('area', { [name]: 1 }); let s = 0; this.face.forEach((n, f) => { if (n === name) s += this.faceArea[f]; }); return s; }
    /** The nodes of the faces called `name`. */
    nodes(name) { const out = new Set(); this.face.forEach((n, f) => { if (n === name) for (let k = 0; k < 6; k++) out.add(this.triangles[6 * f + k]); }); return out; }

    /** Where shares L of element t's corners lie, into `out`. */
    point(t, L, out) { const { positions: X, elements: E } = this; out[0] = out[1] = out[2] = 0; for (let c = 0; c < 4; c++) { const i = 3 * E[10 * t + c]; for (let k = 0; k < 3; k++) out[k] += L[c] * X[i + k]; } return out; }
    /** The slopes of the ten shapes at a place of element t, by threes. */
    gradients(t, C, out) { const g = this.slopes, o = 12 * t; for (let a = 0; a < 10; a++) for (let k = 0; k < 3; k++) { let s = 0; for (let c = 0; c < 4; c++) s += C[4 * a + c] * g[o + 3 * c + k]; out[3 * a + k] = s; } return out; }

    /** The points of the surface to integrate over, on faces that `wanted(name)` gives something for: at(f, name, x, y, z, area, N). */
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
            const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
            for (let i = 0; i < X.length; i++) { lo[i % 3] = Math.min(lo[i % 3], X[i]); hi[i % 3] = Math.max(hi[i % 3], X[i]); }
            const s = Math.cbrt(((hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2])) / this.count) * 1.5, size = lo.map((l, k) => Math.max(1, Math.min(200, Math.ceil((hi[k] - l) / s)))), step = lo.map((l, k) => (hi[k] - l) / size[k]);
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
 * first that fits. What has no name is 'rest'. `size`, `error`, `crease`, `weld`
 * and `most` are bro.mesh.tetrahedra's.
 */
export function solid(surface, { faces = {}, ...options } = {}) {
    only('solid', options, ['size', 'error', 'crease', 'weld', 'most']);
    const rules = Object.entries(faces).map(([name, r]) => { if (typeof r === 'function') return [name, (s, ...at) => r(...at)]; const list = new Set(r); return [name, (s) => list.has(s)]; });
    let m;
    try { m = bro.mesh.tetrahedra(surface.names ? { positions: surface.positions, indices: surface.indices } : surface, options); } catch (e) { fail('input', `solid: ${e.message}`); }
    const b = new Solid(m, (s, ...at) => { for (const [name, fits] of rules) if (fits(s, ...at)) return name; return (surface.names && surface.names[s]) || 'rest'; });
    for (const name in faces) if (!b.names.includes(name)) fail('input', `solid: no part of the surface fits the face "${name}"; there are ${b.names.join(', ')}`);
    return b;
}

// --- what heat and elasticity share ------------------------------------------------------------------

/** A square matrix with `w` by `w` numbers for each two nodes that share an element. */
class Blocks {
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
    /** One number more for nodes I and J that share an element. */
    put(I, J, v) { const { p, i } = this.b.pattern; let lo = p[J], hi = p[J + 1] - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (i[m] < I) lo = m + 1; else hi = m; } this.x[lo] += v; }
    matrix() {
        const { w, b } = this, { p, i } = b.pattern, n = w * b.n, P = new Int32Array(n + 1), R = new Int32Array(this.x.length);
        let k = 0;
        for (let j = 0; j < b.n; j++) for (let s = 0; s < w; s++) { for (let q = p[j]; q < p[j + 1]; q++) for (let r = 0; r < w; r++) R[k++] = w * i[q] + r; P[w * j + s + 1] = k; }
        return new Sparse(n, n, P, R, this.x);
    }
}

function constant(v, what) {
    if (typeof v === 'function') return v;
    if (typeof v !== 'number' || !Number.isFinite(v)) fail('input', `${what} is ${v}; a number or a function of x, y and z is wanted`);
    return () => v;
}
function body(m, what) { if (!(m instanceof Solid)) fail('input', `${what}: the mesh must be from solid()`); return m; }
const spot = (b, i) => [0, 1, 2].map((k) => show(b.positions[3 * i + k])).join(', ');

/** What is computed in each element (parts numbers), averaged at the nodes, and by how much that differs, in the norm of energy(x, y, z, v). */
function smooth(b, parts, compute, energy) {
    const nodal = new Float64Array(parts * b.n), weight = new Float64Array(b.n), g = new Float64Array(30), x = [0, 0, 0], E = b.elements, d = new Float64Array(parts), each = new Float64Array(b.count);
    for (let t = 0; t < b.count; t++) for (let a = 0; a < 10; a++) {
        const v = compute(t, b.gradients(t, NODES[a].C, g), b.point(t, NODES[a].L, x)), i = E[10 * t + a];
        weight[i] += b.volume[t];
        for (let p = 0; p < parts; p++) nodal[parts * i + p] += b.volume[t] * v[p];
    }
    for (let i = 0; i < b.n; i++) for (let p = 0; p < parts; p++) nodal[parts * i + p] /= weight[i];
    let total = 0, wrong = 0;
    for (let t = 0; t < b.count; t++) {
        let off = 0;
        for (const P of INSIDE) {
            const v = compute(t, b.gradients(t, P.C, g), b.point(t, P.L, x));
            for (let p = 0; p < parts; p++) { let s = 0; for (let a = 0; a < 10; a++) s += P.N[a] * nodal[parts * E[10 * t + a] + p]; d[p] = s - v[p]; }
            total += (b.volume[t] / 4) * energy(x[0], x[1], x[2], v); off += (b.volume[t] / 4) * energy(x[0], x[1], x[2], d);
        }
        wrong += off; each[t] = Math.sqrt(off);
    }
    return { nodal, each, energy: total, error: total > 0 ? Math.sqrt(wrong / (total + wrong)) : 0 };
}

/** A solved field: `u` has one number for each node of the mesh, or three. */
class Field3 {
    constructor(b, u, width) { this.mesh = b; this.u = u; this.width = width; }
    get min() { return this.u.reduce((a, v) => Math.min(a, v), Infinity); }
    get max() { return this.u.reduce((a, v) => Math.max(a, v), -Infinity); }
    /** `parts` numbers a node, at a point. */
    mix(x, y, z, values, parts) {
        const f = this.mesh.locate(x, y, z) || fail('input', `the point ${show(x)}, ${show(y)}, ${show(z)} is outside the body`), N = place(f.L).N, out = new Array(parts).fill(0);
        for (let a = 0; a < 10; a++) for (let p = 0; p < parts; p++) out[p] += N[a] * values[parts * this.mesh.elements[10 * f.t + a] + p];
        return out;
    }
}

// --- heat ----------------------------------------------------------------------------------------------

export class Heat3 extends Field3 {
    at(x, y, z) { return this.mix(x, y, z, this.u, 1)[0]; }
    /** -k grad T, smoothed. */
    flux(x, y, z) { return this.mix(x, y, z, this.smoothed.nodal, 3); }
}

/**
 * Steady heat: k in W/mK, source in W/m3, and by face: value in degrees, flux in
 * W/m2 into the body, convection { h, T } in W/m2K. `through` is what goes in by
 * each face, in watts. It is as well any -div(k grad u) = source.
 */
export function heat3(o) {
    only('heat3', o, ['mesh', 'k', 'source', 'value', 'flux', 'convection']);
    const { k = 1, source = 0, value: fixed = {}, flux = {}, convection = {} } = o, b = body(o.mesh, 'heat3'), E = b.elements, kAt = constant(k, 'heat3: k'), fAt = constant(source, 'heat3: the source'), S = new System(b.n), K = new Blocks(b, 1), Ke = new Float64Array(100), g = new Float64Array(30), x = [0, 0, 0], through = {}, cool = {};
    for (const by of [fixed, flux, convection]) b.checkNames('heat3', by);
    let given = 0;
    for (let t = 0; t < b.count; t++) {
        Ke.fill(0);
        for (const P of INSIDE) {
            b.gradients(t, P.C, g); b.point(t, P.L, x);
            const kk = kAt(...x), w = b.volume[t] / 4, f = w * fAt(...x);
            if (!(kk > 0)) fail('input', `heat3: k is ${kk} at ${x.map(show).join(', ')}; it must be above 0`);
            given += f;
            for (let a = 0; a < 10; a++) {
                S.b[E[10 * t + a]] += f * P.N[a];
                for (let c = 0; c < 10; c++) Ke[10 * a + c] += w * kk * (g[3 * a] * g[3 * c] + g[3 * a + 1] * g[3 * c + 1] + g[3 * a + 2] * g[3 * c + 2]);
            }
        }
        K.add(t, Ke);
    }
    for (const name in convection) { only(`heat3: convection of ${name}`, convection[name], ['h', 'T']); cool[name] = []; }
    for (const name of [...Object.keys(fixed), ...Object.keys(flux), ...Object.keys(convection)]) through[name] = 0;
    b.over(flux, (f, name, px, py, pz, w, N) => { const v = w * value(flux[name], px, py, pz); given += v; through[name] += v; for (let a = 0; a < 6; a++) S.b[b.triangles[6 * f + a]] += v * N[a]; });
    b.over(convection, (f, name, px, py, pz, w, N) => {
        const c = convection[name], h = w * value(c.h, px, py, pz), T = value(c.T, px, py, pz);
        for (let a = 0; a < 6; a++) {
            const i = b.triangles[6 * f + a];
            S.b[i] += h * T * N[a];
            cool[name].push([i, h * N[a], h * N[a] * T]);
            for (let q = 0; q < 6; q++) K.put(i, b.triangles[6 * f + q], h * N[a] * N[q]);
        }
    });
    const owner = new Map();
    for (const name in fixed) for (const i of b.nodes(name)) { S.held.set(i, value(fixed[name], ...b.positions.subarray(3 * i, 3 * i + 3))); if (!owner.has(i)) owner.set(i, name); }
    S.ready((i) => fail('singular', S.held.size || Object.keys(cool).length ? `heat3: nothing fixes the value near ${spot(b, i)}` : `heat3: the field is fixed nowhere, so any constant could be added: give a value or convection on some face (${b.names.join(', ')})`), K.matrix());
    const { u, reaction, residual } = S.solve(), F = new Heat3(b, u, 1);
    F.smoothed = smooth(b, 3, (t, s, p) => { const q = -kAt(...p), out = [0, 0, 0]; for (let a = 0; a < 10; a++) for (let d = 0; d < 3; d++) out[d] += q * s[3 * a + d] * u[E[10 * t + a]]; return out; }, (px, py, pz, v) => (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) / kAt(px, py, pz));
    let sum = given, size = Math.abs(given);
    for (const [i, name] of owner) { through[name] += reaction[i]; sum += reaction[i]; size += Math.abs(reaction[i]); }
    for (const name in cool) { let s = 0; for (const [i, h, T] of cool[name]) s += T - h * u[i]; through[name] += s; sum += s; size += Math.abs(s); }
    F.through = through;
    F.trust = { balance: size > 0 ? Math.abs(sum) / size : 0, residual, error: F.smoothed.error, condition: S.condition, digits: S.digits(residual) };
    return F;
}

// --- elasticity ------------------------------------------------------------------------------------------

export class Elastic3 extends Field3 {
    /** How far a point moves: [x, y, z]. */
    at(x, y, z) { return this.mix(x, y, z, this.u, 3); }
    /** { xx, yy, zz, xy, yz, zx, mises }, smoothed. */
    stress(x, y, z) { return named(this.mix(x, y, z, this.smoothed.nodal, 6)); }
    /** The same at node i of the mesh, for drawing. */
    stressAt(i) { return named(this.smoothed.nodal.subarray(6 * i, 6 * i + 6)); }
    /** The greatest von Mises stress at a node, and where. */
    get worst() { let best = null; for (let i = 0; i < this.mesh.n; i++) { const s = this.stressAt(i); if (!best || s.mises > best.mises) best = { ...s, node: i }; } const [x, y, z] = this.mesh.positions.subarray(3 * best.node, 3 * best.node + 3); return { ...best, x, y, z }; }
}
function named([xx, yy, zz, xy, yz, zx]) { return { xx, yy, zz, xy, yz, zx, mises: Math.sqrt(0.5 * ((xx - yy) ** 2 + (yy - zz) ** 2 + (zz - xx) ** 2) + 3 * (xy * xy + yz * yz + zx * zx)) }; }

/**
 * Small deformations of a solid. E in Pa; fixed { face: true | { x, y, z } } holds a
 * face at a place moved by so much, a number or a function (a direction left out
 * is free); load { face: [x, y, z] or a function, in Pa, or { pressure }, or
 * { force: [x, y, z] }, newtons spread evenly over the face }; gravity [x, y, z]
 * in N/m3; thermal { alpha, dT }.
 */
export function elasticity3(o) {
    only('elasticity3', o, ['mesh', 'E', 'nu', 'fixed', 'load', 'gravity', 'thermal']);
    const { fixed = {}, load = {}, gravity = null, thermal = null } = o, b = body(o.mesh, 'elasticity3'), el = b.elements, X = b.positions, EAt = constant(o.E, 'elasticity3: E'), nAt = constant(o.nu ?? 0.3, 'elasticity3: nu'), aAt = thermal ? constant(thermal.alpha, 'elasticity3: thermal.alpha') : null, dAt = thermal ? constant(thermal.dT, 'elasticity3: thermal.dT') : null;
    b.checkNames('elasticity3', fixed); b.checkNames('elasticity3', load);
    // Stress of a strain: l tr(e) + 2 m e, less p, what the heat alone would press.
    const stiff = (x, y, z) => {
        const e = EAt(x, y, z), n = nAt(x, y, z);
        if (!(e > 0) || !(n > -1 && n < 0.5)) fail('input', `elasticity3: E of ${e} and nu of ${n} at ${show(x)}, ${show(y)}, ${show(z)}: E must be above 0 and nu between -1 and 0.5`);
        return { e, n, l: (e * n) / ((1 + n) * (1 - 2 * n)), m: e / (2 * (1 + n)), p: thermal ? (e / (1 - 2 * n)) * aAt(x, y, z) * dAt(x, y, z) : 0 };
    };
    const S = new System(3 * b.n), K = new Blocks(b, 3), Ke = new Float64Array(900), g = new Float64Array(30), x = [0, 0, 0];
    // All that pushes, its turning about the first node, and its size; the balance is what is left.
    const total = [0, 0, 0], turn = [0, 0, 0];
    let size = 0, reach = 0;
    for (let i = 0; i < X.length; i += 3) reach = Math.max(reach, Math.hypot(X[i] - X[0], X[i + 1] - X[1], X[i + 2] - X[2]));
    const count = (f, px, py, pz) => { const r = [px - X[0], py - X[1], pz - X[2]]; for (let k = 0; k < 3; k++) { total[k] += f[k]; turn[k] += r[(k + 1) % 3] * f[(k + 2) % 3] - r[(k + 2) % 3] * f[(k + 1) % 3]; } size += Math.hypot(f[0], f[1], f[2]); };
    for (let t = 0; t < b.count; t++) {
        Ke.fill(0);
        const w = b.volume[t] / 4;
        for (const P of INSIDE) {
            b.gradients(t, P.C, g); b.point(t, P.L, x);
            const D = stiff(x[0], x[1], x[2]), l = w * D.l, m = w * D.m, f = gravity ? value(gravity, x[0], x[1], x[2]).map((v) => w * v) : null;
            if (f) count(f, x[0], x[1], x[2]);
            for (let a = 0; a < 10; a++) {
                const ax = g[3 * a], ay = g[3 * a + 1], az = g[3 * a + 2], i = 3 * el[10 * t + a];
                for (let k = 0; k < 3; k++) S.b[i + k] += w * D.p * g[3 * a + k] + (f ? f[k] * P.N[a] : 0);
                for (let c = 0; c < 10; c++) {
                    const bx = g[3 * c], by = g[3 * c + 1], bz = g[3 * c + 2], s = m * (ax * bx + ay * by + az * bz), q = 90 * a + 3 * c;
                    Ke[q] += (l + m) * ax * bx + s; Ke[q + 1] += l * ax * by + m * ay * bx; Ke[q + 2] += l * ax * bz + m * az * bx;
                    Ke[q + 30] += l * ay * bx + m * ax * by; Ke[q + 31] += (l + m) * ay * by + s; Ke[q + 32] += l * ay * bz + m * az * by;
                    Ke[q + 60] += l * az * bx + m * ax * bz; Ke[q + 61] += l * az * by + m * ay * bz; Ke[q + 62] += (l + m) * az * bz + s;
                }
            }
        }
        K.add(t, Ke);
    }
    const spread = {};
    for (const name in load) if (load[name].force) { only(`elasticity3: load on ${name}`, load[name], ['force']); const A = b.area(name); spread[name] = load[name].force.map((v) => v / A); }
    b.over(load, (face, name, px, py, pz, w, N) => {
        const L = load[name], n = b.normal.subarray(3 * face, 3 * face + 3);
        let f = spread[name];
        if (!f) if (L.pressure !== undefined) { const v = value(L.pressure, px, py, pz); f = [-v * n[0], -v * n[1], -v * n[2]]; } else f = value(L, px, py, pz, ...n);
        if (!f || f.length !== 3) fail('input', `elasticity3: the load on ${name} must be [x, y, z], { pressure } or { force: [x, y, z] }`);
        const F = [w * f[0], w * f[1], w * f[2]];
        count(F, px, py, pz);
        for (let a = 0; a < 6; a++) for (let k = 0; k < 3; k++) S.b[3 * b.triangles[6 * face + a] + k] += N[a] * F[k];
    });
    const owner = new Map();
    for (const name in fixed) {
        const h = fixed[name] === true ? { x: 0, y: 0, z: 0 } : fixed[name];
        only(`elasticity3: fixed ${name}`, h, ['x', 'y', 'z']);
        for (const n of b.nodes(name)) ['x', 'y', 'z'].forEach((k, d) => { if (h[k] === undefined) return; const i = 3 * n + d; S.held.set(i, value(h[k], X[3 * n], X[3 * n + 1], X[3 * n + 2])); if (!owner.has(i)) owner.set(i, name); });
    }
    S.ready((i) => fail('singular', `elasticity3: the body, or a part of it near ${spot(b, (i / 3) | 0)}, can still move or turn as a whole: hold it by \`fixed\` in x, y and z (faces ${b.names.join(', ')}; now held: ${Object.keys(fixed).join(', ') || 'none'})`), K.matrix());
    const { u, reaction: r, residual } = S.solve(), F = new Elastic3(b, u, 3);
    F.smoothed = smooth(b, 6, (t, s, p) => {
        let xx = 0, yy = 0, zz = 0, xy = 0, yz = 0, zx = 0;
        for (let a = 0; a < 10; a++) { const i = 3 * el[10 * t + a], ux = u[i], uy = u[i + 1], uz = u[i + 2], gx = s[3 * a], gy = s[3 * a + 1], gz = s[3 * a + 2]; xx += gx * ux; yy += gy * uy; zz += gz * uz; xy += gy * ux + gx * uy; yz += gz * uy + gy * uz; zx += gx * uz + gz * ux; }
        const D = stiff(p[0], p[1], p[2]), c = D.l * (xx + yy + zz) - D.p;
        return [c + 2 * D.m * xx, c + 2 * D.m * yy, c + 2 * D.m * zz, D.m * xy, D.m * yz, D.m * zx];
    }, (px, py, pz, v) => { const D = stiff(px, py, pz); return ((1 + D.n) * (v[0] * v[0] + v[1] * v[1] + v[2] * v[2] + 2 * (v[3] * v[3] + v[4] * v[4] + v[5] * v[5])) - D.n * (v[0] + v[1] + v[2]) ** 2) / D.e; });
    F.energy = F.smoothed.energy / 2;
    F.reaction = {};
    for (const name in fixed) F.reaction[name] = [0, 0, 0];
    for (const [i, name] of owner) { const k = i % 3, n = i - k, f = [0, 0, 0]; f[k] = r[i]; F.reaction[name][k] += r[i]; count(f, X[n], X[n + 1], X[n + 2]); }
    F.trust = { balance: size > 0 ? Math.max(Math.hypot(...total), Math.hypot(...turn) / reach) / size : 0, residual, error: F.smoothed.error, condition: S.condition, digits: S.digits(residual) };
    return F;
}
