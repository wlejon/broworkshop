// lib/model/fem/solve.js — finite elements on a mesh: heat and other potentials,
// and plane elasticity. The elements are quadratic, six nodes to a triangle, and
// follow a round boundary round.
//
//   const t = heat({ mesh: m, k: 45, source: 1e4, value: { left: 20 }, flux: { right: 500 }, convection: { top: { h: 10, T: 20 } } });
//   t.at(1, 0.5); t.gradient(1, 0.5); t.max; t.through.left;     // watts into the body by each edge, a metre deep
//   t.trust;                                                    // { balance, residual, error, condition, digits }
//   const s = elasticity({ mesh: m, E: 210e9, nu: 0.3, fixed: { left: true }, load: { right: [1e6, 0] } });
//   s.at(1, 0.5); s.stress(1, 0.5); s.reaction.left; s.trust;
//   refined((m) => heat({ mesh: m, ... }), { ...outline }, { error: 0.01 });
//
// A material constant is a number, a function of x and y, or { region: either }.
// What acts on an edge goes by the edge's name. SI units, for a metre of depth.
//
// `error` is an estimate of the error's energy against the solution's: the
// computed flux or stress jumps between elements where it is wrong, so it is
// compared with a smoothed one (Zienkiewicz and Zhu).

import { ModelError, fail, only, show } from "../errors.js";
import { Cholesky, Sparse } from "../num/sparse.js";
import { mesh as build } from "./mesh.js";

// Six points good to the fourth degree, and three on an edge to the fifth.
export const POINTS = [];
const G1 = 0.445948490915965, G2 = 0.091576213509771, W1 = 0.223381589678011, W2 = 0.109951743655322;
for (const [g, w] of [[G1, W1], [G2, W2]]) for (const [a, b] of [[g, g], [1 - 2 * g, g], [g, 1 - 2 * g]]) POINTS.push({ a, b, w: w / 2 });
const LINE = [[-Math.sqrt(0.6), 5 / 9], [0, 8 / 9], [Math.sqrt(0.6), 5 / 9]];

/** The six shapes at (a, b), the shares of the second and third corner, and their slopes by a and b. */
export function shapes(a, b) {
    const c = 1 - a - b;
    return { N: [c * (2 * c - 1), a * (2 * a - 1), b * (2 * b - 1), 4 * c * a, 4 * a * b, 4 * b * c], A: [1 - 4 * c, 4 * a - 1, 0, 4 * (c - a), 4 * b, -4 * b], B: [1 - 4 * c, 0, 4 * b - 1, -4 * a, 4 * a, 4 * (c - b)] };
}
const AT = POINTS.map((p) => ({ ...shapes(p.a, p.b), w: p.w }));
const NODES = [[0, 0], [1, 0], [0, 1], [0.5, 0], [0.5, 0.5], [0, 0.5]].map(([a, b]) => shapes(a, b));

/** The mesh with a node in the middle of each edge. */
class Quadratic {
    constructor(m) {
        const n = m.x.length, T = m.triangles, mid = new Map(), X = Array.from(m.x), Y = Array.from(m.y), key = (a, b) => (a < b ? a * n + b : b * n + a);
        const middle = (a, b, curve) => { const k = key(a, b); let i = mid.get(k); if (i === undefined) { let p = [(X[a] + X[b]) / 2, (Y[a] + Y[b]) / 2]; if (curve) p = curve(p); i = X.length; X.push(p[0]); Y.push(p[1]); mid.set(k, i); } return i; };
        this.mesh = m;
        this.edges = m.edges.map((e) => ({ ...e, m: middle(e.a, e.b, e.curve) }));
        this.el = new Int32Array(6 * m.count);
        for (let t = 0; t < m.count; t++) { const [a, b, c] = [T[3 * t], T[3 * t + 1], T[3 * t + 2]]; this.el.set([a, b, c, middle(a, b), middle(b, c), middle(c, a)], 6 * t); }
        this.x = Float64Array.from(X); this.y = Float64Array.from(Y); this.n = X.length;
        for (let t = 0; t < m.count; t++) for (const s of AT) if (!(this.jacobian(t, s).d > 0)) { const i = T[3 * t]; fail('input', `the mesh is too coarse for its round edges near ${show(X[i])}, ${show(Y[i])}: a smaller size is wanted there`); }
    }
    /** At shapes s of element t: position, slopes of the shapes by x and y, and the area's share d. */
    jacobian(t, s) {
        const { el, x, y } = this, k = 6 * t;
        let xa = 0, xb = 0, ya = 0, yb = 0, px = 0, py = 0;
        for (let i = 0; i < 6; i++) { const X = x[el[k + i]], Y = y[el[k + i]]; xa += s.A[i] * X; xb += s.B[i] * X; ya += s.A[i] * Y; yb += s.B[i] * Y; px += s.N[i] * X; py += s.N[i] * Y; }
        const d = xa * yb - xb * ya, dx = new Array(6), dy = new Array(6);
        for (let i = 0; i < 6; i++) { dx[i] = (s.A[i] * yb - s.B[i] * ya) / d; dy[i] = (s.B[i] * xa - s.A[i] * xb) / d; }
        return { d, dx, dy, x: px, y: py };
    }
    /** On edge e at -1..1: position, shapes of a, b and the middle, length's share, and the normal outward. */
    along(e, s) {
        const { x, y } = this, N = [(s * (s - 1)) / 2, (s * (s + 1)) / 2, 1 - s * s], D = [s - 0.5, s + 0.5, -2 * s], I = [e.a, e.b, e.m];
        let px = 0, py = 0, tx = 0, ty = 0;
        for (let i = 0; i < 3; i++) { px += N[i] * x[I[i]]; py += N[i] * y[I[i]]; tx += D[i] * x[I[i]]; ty += D[i] * y[I[i]]; }
        const l = Math.hypot(tx, ty);
        return { N, I, x: px, y: py, l, nx: ty / l, ny: -tx / l };
    }
    /** The element at a point and the shapes there. */
    locate(px, py) {
        const f = this.mesh.find(px, py);
        if (!f) return null;
        let [, a, b] = f.l;
        // An element with a round side: Newton from the straight one's answer.
        for (let k = 0; k < 8; k++) { const s = shapes(a, b), j = this.jacobian(f.t, s), ex = px - j.x, ey = py - j.y; if (Math.abs(ex) + Math.abs(ey) < 1e-13 * (1 + Math.abs(px) + Math.abs(py))) break; const { el, x, y } = this; let xa = 0, xb = 0, ya = 0, yb = 0; for (let i = 0; i < 6; i++) { const n = el[6 * f.t + i]; xa += s.A[i] * x[n]; xb += s.B[i] * x[n]; ya += s.A[i] * y[n]; yb += s.B[i] * y[n]; } a += (ex * yb - ey * xb) / j.d; b += (ey * xa - ex * ya) / j.d; }
        return { t: f.t, s: shapes(a, b) };
    }
    /** The nodes of the edges called `name`. */
    nodes(name) { const out = new Set(); for (const e of this.edges) if (e.name === name) { out.add(e.a); out.add(e.b); out.add(e.m); } return out; }
    checkNames(what, given) { const names = this.mesh.names; for (const n in given) if (!names.includes(n)) fail('input', `${what}: no edge is called "${n}"; there are ${names.join(', ')}`); }
}
const quadratics = new WeakMap();
function quadratic(m) { if (!m || !m.triangles) fail('input', 'a mesh is wanted, from mesh()'); let q = quadratics.get(m); if (!q) { q = new Quadratic(m); quadratics.set(m, q); } return q; }

/** (t, x, y) of a constant given as a number, a function or by region. */
function material(v, m, what) {
    if (typeof v === 'number') { if (!Number.isFinite(v)) fail('input', `${what} is ${v}`); return () => v; }
    if (typeof v === 'function') return (t, x, y) => v(x, y);
    if (v && typeof v === 'object' && !Array.isArray(v)) { for (const r of new Set(m.region)) if (v[r] === undefined) fail('input', `${what} is not given for the region "${r}"`); for (const r in v) if (!m.region.includes(r)) fail('input', `${what} is given for "${r}", which is no region; there are ${[...new Set(m.region)].join(', ')}`); return (t, x, y) => { const u = v[m.region[t]]; return typeof u === 'function' ? u(x, y) : u; }; }
    return fail('input', `${what} is ${v}`);
}
export const value = (v, x, y, ...more) => (typeof v === 'function' ? v(x, y, ...more) : v);

/** Rows and columns of one kind, with the values held put to the right-hand side. */
export class System {
    constructor(n, entries = 0) { this.n = n; this.I = new Int32Array(entries); this.J = new Int32Array(entries); this.X = new Float64Array(entries); this.at = 0; this.b = new Float64Array(n); this.held = new Map(); }
    add(i, j, v) { if (this.at === this.I.length) for (const k of ['I', 'J', 'X']) { const a = new this[k].constructor(2 * this.at + 64); a.set(this[k]); this[k] = a; } this.I[this.at] = i; this.J[this.at] = j; this.X[this.at++] = v; }
    /** K, from what was added or as given, reduced to what is free and factored; solve(b) then gives the whole. */
    ready(say, K = Sparse.fromTriplets(this.n, this.n, this.I, this.J, this.X, this.at), { sure = false } = {}) {
        const id = new Int32Array(this.n).fill(-1), free = [];
        this.K = K;
        for (let i = 0; i < this.n; i++) if (!this.held.has(i)) { id[i] = free.length; free.push(i); }
        // Rows rise in each column, and still do without those that are held.
        const p = new Int32Array(free.length + 1), rows = new Int32Array(K.nnz), X = new Float64Array(K.nnz);
        let k = 0;
        free.forEach((j, c) => { for (let q = K.p[j]; q < K.p[j + 1]; q++) if (id[K.i[q]] >= 0) { rows[k] = id[K.i[q]]; X[k++] = K.x[q]; } p[c + 1] = k; });
        if (free.length) try { this.F = new Cholesky(new Sparse(free.length, free.length, p, rows.slice(0, k), X.slice(0, k))); } catch (e) { if (e instanceof ModelError && e.kind === 'singular') say(free[e.detail.column]); throw e; }
        this.free = free;
        // (`sure`: it is known to be held, and its condition is not asked for.)
        const c = this.F && !sure ? this.F.condition() : 1;
        // Rounding may pass as strength where nothing holds the body.
        if (c > 1e15) say(free[0]);
        this.condition = c;
        return this;
    }
    /** The same matrix, factored as it is, for other loads: `b` is empty again. */
    again() { return Object.assign(Object.create(System.prototype), this, { b: new Float64Array(this.n) }); }
    solve(b = this.b) {
        const u = new Float64Array(this.n), { K, free, F } = this;
        for (const [i, v] of this.held) u[i] = v;
        for (let round = 0; round < 2 && F; round++) { const r = K.mul(u), d = F.solve(Float64Array.from(free, (i) => b[i] - r[i])); free.forEach((i, k) => { u[i] += d[k]; }); }
        const r = K.mul(u), size = new Float64Array(this.n);
        for (let i = 0; i < this.n; i++) r[i] -= b[i];
        for (let j = 0; j < this.n; j++) for (let q = K.p[j]; q < K.p[j + 1]; q++) size[K.i[q]] += Math.abs(K.x[q] * u[j]);
        let worst = 0;
        for (const i of free) worst = Math.max(worst, Math.abs(r[i]) / Math.max(size[i] + Math.abs(b[i]), 1e-300));
        return { u, reaction: r, residual: worst };
    }
    digits(residual) { return Math.max(0, Math.min(16, -Math.log10(Math.max(2.3e-16, this.condition * Math.max(residual, 1.1e-16))))); }
}

/**
 * Smooths what is computed at the points of each element (parts numbers each)
 * by averaging at the nodes within a region, and measures the difference:
 * { nodal(t, i), error, whole, each } in the norm of `energy(t, x, y, v)`.
 */
function smooth(q, parts, compute, energy, weight) {
    const { mesh: m, el } = q, sum = new Map(), key = (t, i) => `${m.region[t]}|${el[6 * t + i]}`, whole = new Float64Array(m.count), each = new Float64Array(m.count);
    for (let t = 0; t < m.count; t++) { const A = m.area(t); for (let i = 0; i < 6; i++) { const j = q.jacobian(t, NODES[i]), v = compute(t, NODES[i], j), k = key(t, i); let s = sum.get(k); if (!s) sum.set(k, (s = { w: 0, v: new Float64Array(parts) })); s.w += A; for (let p = 0; p < parts; p++) s.v[p] += A * v[p]; } }
    for (const s of sum.values()) for (let p = 0; p < parts; p++) s.v[p] /= s.w;
    const nodal = (t, i) => sum.get(key(t, i)).v;
    let total = 0, wrong = 0;
    for (let t = 0; t < m.count; t++) {
        const at = [0, 1, 2, 3, 4, 5].map((i) => nodal(t, i));
        for (const s of AT) {
            const j = q.jacobian(t, s), v = compute(t, s, j), d = new Float64Array(parts), w = s.w * j.d * weight(j.x);
            for (let p = 0; p < parts; p++) { let g = 0; for (let i = 0; i < 6; i++) g += s.N[i] * at[i][p]; d[p] = g - v[p]; }
            whole[t] += w * energy(t, j.x, j.y, v); each[t] += w * energy(t, j.x, j.y, d);
        }
        total += whole[t]; wrong += each[t]; each[t] = Math.sqrt(each[t]);
    }
    return { nodal, each, error: total > 0 ? Math.sqrt(wrong / (total + wrong)) : 0, energy: total };
}

/** A solved field, one number at each node (u) or two (u, by twos). */
class Field {
    constructor(q, u, width) { this.q = q; this.mesh = q.mesh; this.u = u; this.width = width; this.x = q.x; this.y = q.y; this.elements = q.el; }
    place(x, y) { return this.q.locate(x, y) || fail('input', `the point ${show(x)}, ${show(y)} is outside the mesh`); }
    get min() { return this.u.reduce((a, b) => Math.min(a, b), Infinity); }
    get max() { return this.u.reduce((a, b) => Math.max(a, b), -Infinity); }
    mix(t, s, nodal, parts) { const out = new Float64Array(parts); for (let i = 0; i < 6; i++) { const v = nodal(t, i); for (let p = 0; p < parts; p++) out[p] += s.N[i] * v[p]; } return out; }
}

// --- potentials -------------------------------------------------------------------------------------

export class Potential extends Field {
    at(x, y) { const { t, s } = this.place(x, y); let v = 0; for (let i = 0; i < 6; i++) v += s.N[i] * this.u[this.elements[6 * t + i]]; return v; }
    /** [by x, by y], as the element has it. */
    gradient(x, y) { const { t, s } = this.place(x, y), j = this.q.jacobian(t, s); return this.slope(t, j); }
    slope(t, j) { let gx = 0, gy = 0; for (let i = 0; i < 6; i++) { const v = this.u[this.elements[6 * t + i]]; gx += j.dx[i] * v; gy += j.dy[i] * v; } return [gx, gy]; }
    /** The flux -k grad u, smoothed: better than the gradient's own between elements. */
    flux(x, y) { const { t, s } = this.place(x, y); return Array.from(this.mix(t, s, this.smoothed.nodal, 2)); }
}

/**
 * -div(k grad u) + mass u = source + (as the weak form has it) div of `polar`.
 * Shared by heat(), electrostatic() and magnetostatic(). With `axis` the domain
 * is turned about x = 0: x is the radius, and all is for the whole turn.
 */
function potential(what, { mesh: m, k = 1, source = 0, value: fixed = {}, flux = {}, convection = {}, axis = false, polar = null }, mass = null) {
    const q = quadratic(m), kAt = material(k, m, 'k'), fAt = material(source, m, 'the source'), pAt = polar && ((t, x, y) => value(typeof polar === 'object' && !Array.isArray(polar) ? polar[m.region[t]] || [0, 0] : polar, x, y)), S = new System(q.n, 42 * m.count), turn = axis ? (x) => 2 * Math.PI * Math.max(x, 0) : () => 1;
    for (const g of [fixed, flux, convection]) q.checkNames(what, g);
    if (axis && m.x.some((x) => x < -1e-9)) fail('input', `${what}: about an axis x is the radius, and the mesh has it below 0`);
    let given = 0;
    const Ke = new Float64Array(36);
    for (let t = 0; t < m.count; t++) {
        Ke.fill(0);
        for (const s of AT) {
            const j = q.jacobian(t, s), w = s.w * j.d * turn(j.x), kk = kAt(t, j.x, j.y), f = fAt(t, j.x, j.y), p = pAt ? pAt(t, j.x, j.y) : null, c = mass ? mass(t, j.x, j.y) : 0;
            if (!(kk > 0)) fail('input', `${what}: k is ${kk} at ${show(j.x)}, ${show(j.y)}; it must be above 0`);
            given += w * f;
            for (let a = 0; a < 6; a++) {
                S.b[q.el[6 * t + a]] += w * (f * s.N[a] + (p ? p[0] * j.dx[a] + p[1] * j.dy[a] : 0));
                for (let b = 0; b < 6; b++) Ke[6 * a + b] += w * (kk * (j.dx[a] * j.dx[b] + j.dy[a] * j.dy[b]) + c * s.N[a] * s.N[b]);
            }
        }
        for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) S.add(q.el[6 * t + a], q.el[6 * t + b], Ke[6 * a + b]);
    }
    const cool = {};
    for (const e of q.edges) {
        const f = flux[e.name], h = convection[e.name];
        if (f === undefined && h === undefined) continue;
        for (const [z, wz] of LINE) {
            const l = q.along(e, z), w = wz * l.l * turn(l.x);
            if (f !== undefined) { const v = value(f, l.x, l.y); given += w * v; for (let i = 0; i < 3; i++) S.b[l.I[i]] += w * v * l.N[i]; }
            if (h !== undefined) {
                only(`${what}: convection of ${e.name}`, h, ['h', 'T']);
                const hh = value(h.h, l.x, l.y), T = value(h.T, l.x, l.y);
                const c = (cool[e.name] = cool[e.name] || []);
                for (let i = 0; i < 3; i++) { c.push([l.I[i], w * hh * l.N[i], w * hh * T * l.N[i]]); S.b[l.I[i]] += w * hh * T * l.N[i]; for (let n = 0; n < 3; n++) S.add(l.I[i], l.I[n], w * hh * l.N[i] * l.N[n]); }
            }
        }
    }
    for (const name in fixed) for (const i of q.nodes(name)) S.held.set(i, value(fixed[name], q.x[i], q.y[i]));
    S.ready((i) => fail('singular', S.held.size ? `${what}: nothing fixes the value near ${show(q.x[i])}, ${show(q.y[i])}: that part touches no edge with a value or convection` : `${what}: the field is fixed nowhere, so any constant could be added: give a value or convection on some edge (${m.names.join(', ')})`));
    return { q, S, kAt, turn, given, cool, fixed, flux };
}

/** What passes in by each named edge, and whether all adds up. */
function account({ q, turn, given, cool, fixed, flux }, u, reaction) {
    const through = {}, owner = new Map();
    let sum = given, size = Math.abs(given);
    for (const name in fixed) { through[name] = 0; for (const i of q.nodes(name)) if (!owner.has(i)) owner.set(i, name); }
    for (const [i, name] of owner) { through[name] += reaction[i]; size += Math.abs(reaction[i]); }
    for (const name in fixed) sum += through[name];
    for (const name in cool) { let s = 0; for (const [i, a, b] of cool[name]) s += b - a * u[i]; through[name] = (through[name] || 0) + s; sum += s; size += Math.abs(s); }
    for (const e of q.edges) if (flux[e.name] !== undefined) for (const [z, wz] of LINE) { const l = q.along(e, z); through[e.name] = (through[e.name] || 0) + wz * l.l * turn(l.x) * value(flux[e.name], l.x, l.y); }
    return { through, balance: size > 0 ? Math.abs(sum) / size : 0 };
}

function finish(P, u, reaction, residual) {
    const { q, S, kAt, turn } = P, F = new Potential(q, u, 1);
    F.smoothed = smooth(q, 2, (t, s, j) => { const g = F.slope(t, j), k = -kAt(t, j.x, j.y); return [k * g[0], k * g[1]]; }, (t, x, y, v) => (v[0] * v[0] + v[1] * v[1]) / kAt(t, x, y), turn);
    const { through, balance } = account(P, u, reaction);
    F.through = through; F.energy = F.smoothed.energy / 2;
    F.trust = { balance, residual, error: F.smoothed.error, condition: S.condition, digits: S.digits(residual) };
    return F;
}

const POTENTIAL = ['mesh', 'k', 'source', 'value', 'flux', 'convection', 'axis'];

/** Steady heat: k in W/mK, source in W/m3, value in degrees, flux in W/m2 into the body, convection { h, T } in W/m2K. */
export function heat(o) { only('heat', o, POTENTIAL); const P = potential('heat', o), { u, reaction, residual } = P.S.solve(); return finish(P, u, reaction, residual); }

/**
 * Heat in time from `start` to `end`: capacity is density times specific heat, in
 * J/m3K. Two implicit stages a step, of second order. The run is done a second
 * time at twice the step, and `trust.time` is the error that shows. The loads
 * do not change in time; `keep` is how many states to keep.
 */
export function heating({ start = 0, end, steps = 100, capacity, keep = 50, ...o }) {
    only('heating', o, POTENTIAL);
    if (!(end > 0) || capacity === undefined) fail('input', 'heating: an end above 0 and a capacity are wanted');
    if (steps % 2) steps++;
    const g = 1 - Math.SQRT1_2, m = o.mesh, cAt = material(capacity, m, 'the capacity');
    const run = (n, times) => {
        const dt = end / n, r = 1 / (g * dt), P = potential('heating', o, (t, x, y) => cAt(t, x, y) * r), { q, S } = P, M = new System(q.n, 36 * m.count);
        const Me = new Float64Array(36);
        for (let t = 0; t < m.count; t++) {
            Me.fill(0);
            for (const s of AT) { const j = q.jacobian(t, s), w = s.w * j.d * P.turn(j.x) * cAt(t, j.x, j.y); for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) Me[6 * a + b] += w * s.N[a] * s.N[b]; }
            for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) M.add(q.el[6 * t + a], q.el[6 * t + b], Me[6 * a + b]);
        }
        const C = Sparse.fromTriplets(q.n, q.n, M.I, M.J, M.X, M.at), steady = S.b.slice(), b = new Float64Array(q.n);
        let u = Float64Array.from(q.x, (x, i) => value(start, x, q.y[i])), last = null;
        for (const [i, v] of S.held) u[i] = v;
        const out = [{ t: 0, u }], every = Math.max(1, Math.ceil(n / keep));
        for (let k = 1; k <= n; k++) {
            // Both stages solve (C / g dt + K) y = b + C (known) / g dt.
            const mix = (v) => { const w = C.mul(v); for (let i = 0; i < b.length; i++) b[i] = steady[i] + r * w[i]; return S.solve(b); }, one = mix(u).u, base = new Float64Array(q.n), a = (1 - g) / g;
            for (let i = 0; i < b.length; i++) base[i] = u[i] + a * (one[i] - u[i]);
            last = mix(base);
            u = last.u;
            if (times && (k % every === 0 || k === n)) out.push({ t: k * dt, u });
        }
        return { P, u, last, out, C, base: S };
    };
    const fine = run(steps, true), coarse = run(steps / 2, false);
    let span = 0, off = 0, low = Infinity, high = -Infinity;
    for (const v of [fine.out[0].u, fine.u]) for (const x of v) { low = Math.min(low, x); high = Math.max(high, x); }
    span = high - low;
    fine.u.forEach((v, i) => { off = Math.max(off, Math.abs(v - coarse.u[i]) / 3); });
    const F = new Potential(fine.P.q, fine.u, 1), kAt = fine.P.kAt;
    F.smoothed = smooth(fine.P.q, 2, (t, s, j) => { const d = F.slope(t, j), k = -kAt(t, j.x, j.y); return [k * d[0], k * d[1]]; }, (t, x, y, v) => (v[0] * v[0] + v[1] * v[1]) / kAt(t, x, y), fine.P.turn);
    F.states = fine.out;
    F.trust = { time: span > 0 ? off / span : 0, error: F.smoothed.error, residual: fine.last.residual, condition: fine.base.condition, digits: fine.base.digits(fine.last.residual) };
    return F;
}

const EPS0 = 8.8541878128e-12, MU0 = 1.25663706212e-6;
const scaled = (v, f) => (typeof v === 'number' ? f(v) : typeof v === 'function' ? (x, y) => f(v(x, y)) : Object.fromEntries(Object.entries(v).map(([k, w]) => [k, scaled(w, f)])));

/**
 * The potential between conductors: `volts` by edge, `permittivity` relative,
 * `charge` in C/m3. field(x, y) is E in V/m, `through` each conductor's charge
 * (a metre deep, or the whole turn with `axis`), `energy` in joules.
 */
export function electrostatic({ mesh: m, permittivity = 1, charge = 0, volts, axis = false }) {
    const F = finishOf('electrostatic', { mesh: m, k: scaled(permittivity, (e) => e * EPS0), source: charge, value: volts || {}, axis });
    F.field = (x, y) => F.gradient(x, y).map((v) => -v);
    return F;
}
/**
 * Fields in the plane of currents through it: `current` in A/m2 by region,
 * `permeability` relative, `remanence` [Bx, By] of a magnet in teslas by region,
 * `zero` the edges no field crosses. The field is the vector potential, in
 * Wb/m; b(x, y) is B in teslas.
 */
export function magnetostatic({ mesh: m, permeability = 1, current = 0, remanence = null, zero }) {
    if (!zero || !zero.length) fail('input', 'magnetostatic: { zero } wants the edges, usually far off, that no field crosses');
    const mu = material(permeability, m, 'the permeability'), regionOf = (v, t) => (Array.isArray(v) ? v : v[m.region[t]] || [0, 0]);
    let polar = null;
    if (remanence) { polar = {}; for (const r of new Set(m.region)) { const t = m.region.indexOf(r); polar[r] = (x, y) => { const [bx, by] = regionOf(remanence, t), n = 1 / (mu(t, x, y) * MU0); return [-by * n, bx * n]; }; } }
    const F = finishOf('magnetostatic', { mesh: m, k: scaled(permeability, (u) => 1 / (u * MU0)), source: current, value: Object.fromEntries(zero.map((n) => [n, 0])), polar });
    F.b = (x, y) => { const [gx, gy] = F.gradient(x, y); return [gy, -gx]; };
    return F;
}
function finishOf(what, o) { const P = potential(what, o), { u, reaction, residual } = P.S.solve(); return finish(P, u, reaction, residual); }

// --- elasticity -----------------------------------------------------------------------------------------

export class Elastic extends Field {
    /** How far a point moves: [x, y]. */
    at(x, y) { const { t, s } = this.place(x, y), v = [0, 0]; for (let i = 0; i < 6; i++) { const n = this.elements[6 * t + i]; v[0] += s.N[i] * this.u[2 * n]; v[1] += s.N[i] * this.u[2 * n + 1]; } return v; }
    /** { xx, yy, xy, zz, mises }, smoothed. */
    stress(x, y) { const { t, s } = this.place(x, y); return this.named(t, x, y, this.mix(t, s, this.smoothed.nodal, 3)); }
    /** The same at node i of element t, for drawing. */
    stressAt(t, i) { const n = this.elements[6 * t + i]; return this.named(t, this.x[n], this.y[n], this.smoothed.nodal(t, i)); }
    named(t, x, y, [xx, yy, xy]) { const zz = this.out(t, x, y, xx, yy); return { xx, yy, xy, zz, mises: Math.sqrt(0.5 * ((xx - yy) ** 2 + (yy - zz) ** 2 + (zz - xx) ** 2) + 3 * xy * xy) }; }
    /** The greatest von Mises stress and where. */
    get worst() { let best = { mises: -1 }; for (let t = 0; t < this.mesh.count; t++) for (let i = 0; i < 6; i++) { const s = this.stressAt(t, i); if (s.mises > best.mises) { const n = this.elements[6 * t + i]; best = { ...s, x: this.x[n], y: this.y[n] }; } } return best; }
}

/**
 * Small deformations of a flat body. E in Pa and nu by region or place;
 * `strain` true where it is long and held along its depth (plane strain), else
 * a thin plate. fixed { edge: true | { x, y } } holds an edge at a place moved
 * by so much (a direction left out is free); load { edge: [x, y] or a function,
 * or { pressure } } in Pa; body [x, y] in N/m3; thermal { alpha, dT }.
 */
export function elasticity(o) {
    only('elasticity', o, ['mesh', 'E', 'nu', 'strain', 'fixed', 'load', 'body', 'thermal']);
    const { mesh: m, E, nu = 0.3, strain = false, fixed = {}, load = {}, body = null, thermal = null } = o, q = quadratic(m), EAt = material(E, m, 'E'), nAt = material(nu, m, 'nu'), aAt = thermal ? material(thermal.alpha, m, 'thermal.alpha') : null, dAt = thermal ? material(thermal.dT, m, 'thermal.dT') : null;
    q.checkNames('elasticity', fixed); q.checkNames('elasticity', load);
    // Stress of a strain: [xx, yy, xy] = D ([exx, eyy, gxy] - e0 [1, 1, 0]).
    const stiff = (t, x, y) => {
        const e = EAt(t, x, y), n = nAt(t, x, y), free = thermal ? aAt(t, x, y) * dAt(t, x, y) : 0;
        if (!(e > 0) || !(n > -1 && n < 0.5)) fail('input', `elasticity: E of ${e} and nu of ${n} at ${show(x)}, ${show(y)}: E must be above 0 and nu between -1 and 0.5`);
        const c = strain ? e / ((1 + n) * (1 - 2 * n)) : e / (1 - n * n);
        return { a: strain ? c * (1 - n) : c, b: c * n, g: e / (2 * (1 + n)), e0: strain ? (1 + n) * free : free, e, n, free };
    };
    const S = new System(2 * q.n, 156 * m.count), total = [0, 0], Ke = new Float64Array(144);
    let size = 0;
    const push = (n, k, v) => { S.b[2 * n + k] += v; };
    for (let t = 0; t < m.count; t++) {
        Ke.fill(0);
        for (const s of AT) {
            const j = q.jacobian(t, s), w = s.w * j.d, D = stiff(t, j.x, j.y), f = body ? value(body, j.x, j.y) : null, p = D.e0 * (D.a + D.b);
            if (f) { total[0] += w * f[0]; total[1] += w * f[1]; size += w * Math.hypot(f[0], f[1]); }
            for (let a = 0; a < 6; a++) {
                const A = q.el[6 * t + a], ax = j.dx[a], ay = j.dy[a], r = 24 * a;
                push(A, 0, w * (p * ax + (f ? f[0] * s.N[a] : 0))); push(A, 1, w * (p * ay + (f ? f[1] * s.N[a] : 0)));
                for (let b = 0; b < 6; b++) { const bx = j.dx[b], by = j.dy[b], c = r + 2 * b; Ke[c] += w * (D.a * ax * bx + D.g * ay * by); Ke[c + 1] += w * (D.b * ax * by + D.g * ay * bx); Ke[c + 12] += w * (D.b * ay * bx + D.g * ax * by); Ke[c + 13] += w * (D.a * ay * by + D.g * ax * bx); }
            }
        }
        for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) S.add(2 * q.el[6 * t + (a >> 1)] + (a & 1), 2 * q.el[6 * t + (b >> 1)] + (b & 1), Ke[12 * a + b]);
    }
    for (const e of q.edges) {
        const l = load[e.name];
        if (l === undefined) continue;
        for (const [z, wz] of LINE) { const p = q.along(e, z), w = wz * p.l; let f; if (l.pressure !== undefined) { const v = value(l.pressure, p.x, p.y); f = [-v * p.nx, -v * p.ny]; } else f = value(l, p.x, p.y, p.nx, p.ny); if (!f || f.length !== 2) fail('input', `elasticity: the load on ${e.name} must be [x, y] or { pressure }`); total[0] += w * f[0]; total[1] += w * f[1]; size += w * Math.hypot(f[0], f[1]); for (let i = 0; i < 3; i++) { push(p.I[i], 0, w * f[0] * p.N[i]); push(p.I[i], 1, w * f[1] * p.N[i]); } }
    }
    const owner = new Map();
    for (const name in fixed) {
        const h = fixed[name] === true ? { x: 0, y: 0 } : fixed[name];
        only(`elasticity: fixed ${name}`, h, ['x', 'y']);
        for (const n of q.nodes(name)) ['x', 'y'].forEach((k, d) => { if (h[k] === undefined) return; const i = 2 * n + d; S.held.set(i, value(h[k], q.x[n], q.y[n])); if (!owner.has(i)) owner.set(i, name); });
    }
    S.ready((i) => fail('singular', `elasticity: the body, or a part of it near ${show(q.x[i >> 1])}, ${show(q.y[i >> 1])}, can still move or turn as a whole: hold it by \`fixed\` in x and in y (edges ${m.names.join(', ')}; now held: ${Object.keys(fixed).join(', ') || 'none'})`));
    const { u, reaction: r, residual } = S.solve(), F = new Elastic(q, u, 2);
    F.out = (t, x, y, xx, yy) => { if (!strain) return 0; const D = stiff(t, x, y); return D.n * (xx + yy) - D.e * D.free; };
    const stressOf = (t, s, j) => { let ex = 0, ey = 0, g = 0; for (let i = 0; i < 6; i++) { const n = q.el[6 * t + i]; ex += j.dx[i] * u[2 * n]; ey += j.dy[i] * u[2 * n + 1]; g += j.dy[i] * u[2 * n] + j.dx[i] * u[2 * n + 1]; } const D = stiff(t, j.x, j.y); ex -= D.e0; ey -= D.e0; return [D.a * ex + D.b * ey, D.b * ex + D.a * ey, D.g * g]; };
    F.smoothed = smooth(q, 3, stressOf, (t, x, y, v) => { const D = stiff(t, x, y), d = D.a * D.a - D.b * D.b; return (D.a * (v[0] * v[0] + v[1] * v[1]) - 2 * D.b * v[0] * v[1]) / d + (v[2] * v[2]) / D.g; }, () => 1);
    F.energy = F.smoothed.energy / 2;
    F.reaction = {};
    for (const name in fixed) F.reaction[name] = [0, 0];
    for (const [i, name] of owner) { F.reaction[name][i % 2] += r[i]; total[i % 2] += r[i]; size += Math.abs(r[i]); }
    F.trust = { balance: size > 0 ? Math.hypot(total[0], total[1]) / size : 0, residual, error: F.smoothed.error, condition: S.condition, digits: S.digits(residual) };
    return F;
}

// --- finer where it is wrong ---------------------------------------------------------------------------------

/**
 * Solves, looks where the error is, meshes finer there and solves again, until
 * the estimate is below `error` or `rounds` are done. run(mesh) gives the field;
 * `spec` is mesh()'s. The field's trust gains `rounds`: the estimate at each.
 */
export function refined(run, spec, { error = 0.01, rounds = 6, most = 60000 } = {}) {
    let m = build(spec), F = run(m);
    const history = [{ triangles: m.count, error: F.trust.error }];
    while (F.trust.error > error && history.length <= rounds) {
        const { each, energy } = F.smoothed, want = error * 0.7 * Math.sqrt(energy / m.count), old = m, sizes = new Float64Array(m.count);
        // The error in energy of a quadratic element goes as the square of its size, and in number of elements one more.
        for (let t = 0; t < m.count; t++) { const h = Math.sqrt((old.area(t) * 4) / Math.sqrt(3)); sizes[t] = h * Math.max(0.2, Math.min(2, (want / Math.max(each[t], 1e-300)) ** (1 / 3))); }
        const near = nodeSizes(old, sizes), limit = typeof spec.size === 'number' ? spec.size * 2 : Infinity;
        const size = (x, y) => { const f = old.find(x, y); if (!f) return near.usual; const T = old.triangles, l = f.l.map((v) => Math.max(0, v)), s = l[0] + l[1] + l[2]; return Math.min(limit, (l[0] * near.at[T[3 * f.t]] + l[1] * near.at[T[3 * f.t + 1]] + l[2] * near.at[T[3 * f.t + 2]]) / s); };
        const next = build({ ...spec, size, most });
        m = next; F = run(m);
        history.push({ triangles: m.count, error: F.trust.error });
    }
    F.trust.rounds = history;
    return F;
}
function nodeSizes(m, sizes) {
    const at = new Float64Array(m.x.length).fill(Infinity);
    for (let t = 0; t < m.count; t++) for (let k = 0; k < 3; k++) { const i = m.triangles[3 * t + k]; at[i] = Math.min(at[i], sizes[t]); }
    // Neighbours do not differ by more than a fifth of the way between them.
    for (let round = 0; round < 20; round++) for (let t = 0; t < m.count; t++) for (let k = 0; k < 3; k++) { const a = m.triangles[3 * t + k], b = m.triangles[3 * t + ((k + 1) % 3)], d = 0.3 * Math.hypot(m.x[a] - m.x[b], m.y[a] - m.y[b]); if (at[a] > at[b] + d) at[a] = at[b] + d; if (at[b] > at[a] + d) at[b] = at[a] + d; }
    return { at, usual: sizes.reduce((a, b) => a + b, 0) / m.count };
}
