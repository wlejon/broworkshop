// lib/model/fem/elastic3.js — elasticity in solid bodies: how they bend and the
// stress in them, how they ring, and when they buckle.
//
//   const s = elasticity3({ mesh: bar, E: 210e9, nu: 0.3, fixed: { left: true }, load: { right: { force: [0, -5000, 0] } } });
//   s.at(2, 0.5, 0.5); s.stress(1, 0.5, 0.5).mises; s.worst; s.reaction.left; s.trust;
//   const m = modes3({ mesh: bar, E: 210e9, density: 7850, fixed: { left: true }, count: 4 });
//   m.frequencies; m.modes[0].at(2, 0.5, 0.5);
//   buckling3({ ... as elasticity3 ... }).factor;      // how many times the load until it buckles
//
// A constant is a number, a function of x, y and z, or { region: either }. SI units.
//
// `error` is estimated as in two dimensions: from how far the stress jumps between
// elements. A sharp inner corner has no greatest stress: what is told there grows
// as the mesh gets finer. Give it its fillet.

import { fail, only, show } from "../errors.js";
import { Blocks, Field3, INSIDE, body, constant, massMatrix, smooth, spot, unheld } from "./solid.js";
import { System, value } from "./solve.js";

export class Elastic3 extends Field3 {
    /** How far a point moves: [x, y, z]. */
    at(x, y, z) { return this.mix(x, y, z, this.u, 3); }
    /** { xx, yy, zz, xy, yz, zx, mises }, smoothed within each region. */
    stress(x, y, z) { return named(this.mix(x, y, z, this.smoothed.nodal, 6, this.mesh.slots)); }
    /** The same at node i of the mesh, for drawing; between two regions, the one with the greater von Mises stress. */
    stressAt(i) {
        if (!this.slotAt) { const { slotNode, n } = this.mesh, most = new Float64Array(n).fill(-1); this.slotAt = new Int32Array(n); for (let s = 0; s < slotNode.length; s++) { const v = this.slot(s).mises; if (v > most[slotNode[s]]) { most[slotNode[s]] = v; this.slotAt[slotNode[s]] = s; } } }
        return this.slot(this.slotAt[i]);
    }
    slot(s) { return named(this.smoothed.nodal.subarray(6 * s, 6 * s + 6)); }
    /** The greatest von Mises stress at a node, and where. */
    get worst() { let best = null; for (let i = 0; i < this.mesh.n; i++) { const s = this.stressAt(i); if (!best || s.mises > best.mises) best = { ...s, node: i }; } const [x, y, z] = this.mesh.positions.subarray(3 * best.node, 3 * best.node + 3); return { ...best, x, y, z }; }
}
function named([xx, yy, zz, xy, yz, zx]) { return { xx, yy, zz, xy, yz, zx, mises: Math.sqrt(0.5 * ((xx - yy) ** 2 + (yy - zz) ** 2 + (zz - xx) ** 2) + 3 * (xy * xy + yz * yz + zx * zx)) }; }

/** The material: (t, x, y, z) gives { e, n, l, m, p }: stress is l tr(strain) + 2 m strain, less p, what heat alone would press. */
export function materialOf(what, b, { E, nu = 0.3, thermal = null }) {
    const EAt = constant(E, b, `${what}: E`), nAt = constant(nu, b, `${what}: nu`), aAt = thermal ? constant(thermal.alpha, b, `${what}: thermal.alpha`) : null, dAt = thermal ? constant(thermal.dT, b, `${what}: thermal.dT`) : null;
    return (t, x, y, z) => {
        const e = EAt(t, x, y, z), n = nAt(t, x, y, z);
        if (!(e > 0) || !(n > -1 && n < 0.5)) fail('input', `${what}: E of ${e} and nu of ${n} at ${show(x)}, ${show(y)}, ${show(z)}: E must be above 0 and nu between -1 and 0.5`);
        return { e, n, l: (e * n) / ((1 + n) * (1 - 2 * n)), m: e / (2 * (1 + n)), p: thermal ? (e / (1 - 2 * n)) * aAt(t, x, y, z) * dAt(t, x, y, z) : 0 };
    };
}

/** Calls each(t, P, g, x, D, w) at every point of the body, for loads that go by volume. */
export function throughout(b, stiff, each) {
    const g = new Float64Array(30), x = [0, 0, 0];
    for (let t = 0; t < b.count; t++) for (const P of INSIDE) { b.gradients(t, P.C, g); b.point(t, P.L, x); each(t, P, g, x, stiff(t, x[0], x[1], x[2]), b.volume[t] / 4); }
}
/** The stiffness of the body; `each` as in throughout(). */
export function stiffness(b, stiff, each = null) {
    const K = new Blocks(b, 3), Ke = new Float64Array(900), g = new Float64Array(30), x = [0, 0, 0];
    for (let t = 0; t < b.count; t++) {
        Ke.fill(0);
        const w = b.volume[t] / 4;
        for (const P of INSIDE) {
            b.gradients(t, P.C, g); b.point(t, P.L, x);
            const D = stiff(t, x[0], x[1], x[2]), l = w * D.l, m = w * D.m;
            if (each) each(t, P, g, x, D, w);
            for (let a = 0; a < 10; a++) {
                const ax = g[3 * a], ay = g[3 * a + 1], az = g[3 * a + 2];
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
    return K.matrix();
}

/** What is held: unknown to its value, and to the face that holds it. */
function supports(what, b, fixed) {
    const held = new Map(), owner = new Map(), X = b.positions;
    b.checkNames(what, fixed);
    for (const name in fixed) {
        const h = fixed[name] === true ? { x: 0, y: 0, z: 0 } : fixed[name];
        only(`${what}: fixed ${name}`, h, ['x', 'y', 'z']);
        for (const n of b.nodes(name)) ['x', 'y', 'z'].forEach((k, d) => { if (h[k] === undefined) return; const i = 3 * n + d; held.set(i, value(h[k], X[3 * n], X[3 * n + 1], X[3 * n + 2])); if (!owner.has(i)) owner.set(i, name); });
    }
    return { held, owner };
}
const loose = (what, b, fixed) => (i) => fail('singular', `${what}: the body, or a part of it near ${spot(b, (i / 3) | 0)}, can still move or turn as a whole: hold it by \`fixed\` in x, y and z (faces ${b.names.join(', ')}; now held: ${Object.keys(fixed).join(', ') || 'none'})`);
const LOADED = ['mesh', 'E', 'nu', 'fixed', 'load', 'gravity', 'thermal'];

/**
 * Small deformations of a solid. E in Pa; fixed { face: true | { x, y, z } } holds a
 * face at a place moved by so much, a number or a function (a direction left out
 * is free); load { face: [x, y, z] or a function, in Pa, or { pressure }, or
 * { force: [x, y, z] }, newtons spread evenly over the face }; gravity [x, y, z]
 * in N/m3, or a function of place; thermal { alpha, dT }. `like`, an answer for the same
 * mesh, E, nu and fixed under other loads, saves factoring the matrix again.
 * With `balanced`, a direction along which no face is held is one in which the loads
 * must come to nothing; the body's middle then stays where it is that way.
 */
export function elasticity3(o) {
    only('elasticity3', o, [...LOADED, 'like', 'balanced']);
    const { fixed = {}, load = {}, gravity = null, like = null } = o, b = body(o.mesh, 'elasticity3'), X = b.positions, el = b.elements, stiff = materialOf('elasticity3', b, o);
    b.checkNames('elasticity3', load);
    if (like && like.mesh !== b) fail('input', 'elasticity3: `like` is an answer for another mesh');
    const S = like ? like.system.again() : new System(3 * b.n), { held, owner } = supports('elasticity3', b, fixed), afloat = o.balanced ? [0, 1, 2].filter((k) => ![...held.keys()].some((i) => i % 3 === k)) : [];
    if (afloat.length) {
        const [lo, hi] = b.bounds;
        let node = 0, least = Infinity;
        for (let n = 0; n < b.n; n++) { const d = [0, 1, 2].reduce((s, k) => s + (X[3 * n + k] - (lo[k] + hi[k]) / 2) ** 2, 0); if (d < least) { least = d; node = n; } }
        for (const k of afloat) held.set(3 * node + k, 0);
    }
    if (like && (held.size !== S.held.size || [...held].some(([i, v]) => S.held.get(i) !== v))) fail('input', 'elasticity3: `like` was held otherwise');
    S.held = held;
    // All that pushes, its turning about the first node, and its size; the balance is what is left.
    const total = [0, 0, 0], turn = [0, 0, 0];
    let size = 0, reach = 0;
    for (let i = 0; i < X.length; i += 3) reach = Math.max(reach, Math.hypot(X[i] - X[0], X[i + 1] - X[1], X[i + 2] - X[2]));
    const count = (f, px, py, pz) => { const r = [px - X[0], py - X[1], pz - X[2]]; for (let k = 0; k < 3; k++) { total[k] += f[k]; turn[k] += r[(k + 1) % 3] * f[(k + 2) % 3] - r[(k + 2) % 3] * f[(k + 1) % 3]; } size += Math.hypot(f[0], f[1], f[2]); };
    const inside = (t, P, g, x, D, w) => {
        const f = gravity ? value(gravity, x[0], x[1], x[2]).map((v) => w * v) : null;
        if (f) count(f, x[0], x[1], x[2]);
        for (let a = 0; a < 10; a++) { const i = 3 * el[10 * t + a]; for (let k = 0; k < 3; k++) S.b[i + k] += w * D.p * g[3 * a + k] + (f ? f[k] * P.N[a] : 0); }
    }, K = like ? S.K : stiffness(b, stiff, inside);
    if (like && (gravity || o.thermal)) throughout(b, stiff, inside);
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
    for (const k of afloat) if (Math.abs(total[k]) > 1e-6 * size) fail('singular', `elasticity3: nothing holds the body in ${'xyz'[k]}, and the loads push it that way`);
    if (!like) S.ready(loose('elasticity3', b, fixed), K);
    const { u, reaction: r, residual } = S.solve(), F = strained(b, stiff, u);
    F.reaction = {}; F.stiffness = K; F.held = held; F.system = S;
    for (const name in fixed) F.reaction[name] = [0, 0, 0];
    for (const [i, name] of owner) { const k = i % 3, n = i - k, f = [0, 0, 0]; f[k] = r[i]; F.reaction[name][k] += r[i]; count(f, X[n], X[n + 1], X[n + 2]); }
    F.trust = { balance: size > 0 ? Math.max(Math.hypot(...total), Math.hypot(...turn) / reach) / size : 0, residual, error: F.smoothed.error, condition: S.condition, digits: S.digits(residual) };
    return F;
}

/** The field of a body whose nodes move by u: its stress within elements and smoothed, and the energy in it. */
export function strained(b, stiff, u) {
    const F = new Elastic3(b, u, 3), el = b.elements;
    /** The stress in element t from the shapes' slopes s at the point p, not smoothed. */
    F.within = (t, s, p) => {
        let xx = 0, yy = 0, zz = 0, xy = 0, yz = 0, zx = 0;
        for (let a = 0; a < 10; a++) { const i = 3 * el[10 * t + a], ux = u[i], uy = u[i + 1], uz = u[i + 2], gx = s[3 * a], gy = s[3 * a + 1], gz = s[3 * a + 2]; xx += gx * ux; yy += gy * uy; zz += gz * uz; xy += gy * ux + gx * uy; yz += gz * uy + gy * uz; zx += gx * uz + gz * ux; }
        const D = stiff(t, p[0], p[1], p[2]), c = D.l * (xx + yy + zz) - D.p;
        return [c + 2 * D.m * xx, c + 2 * D.m * yy, c + 2 * D.m * zz, D.m * xy, D.m * yz, D.m * zx];
    };
    F.smoothed = smooth(b, 6, F.within, (t, px, py, pz, v) => { const D = stiff(t, px, py, pz); return ((1 + D.n) * (v[0] * v[0] + v[1] * v[1] + v[2] * v[2] + 2 * (v[3] * v[3] + v[4] * v[4] + v[5] * v[5])) - D.n * (v[0] + v[1] + v[2]) ** 2) / D.e; });
    F.energy = F.smoothed.energy / 2;
    return F;
}

// --- how it rings, and when it buckles ------------------------------------------------------------------

/** A shape the body takes, its greatest move 1. */
export class Shape3 extends Field3 {
    constructor(b, free, v, more) {
        const u = new Float64Array(3 * b.n);
        free.forEach((i, k) => { u[i] = v[k]; });
        let most = 0;
        for (let i = 0; i < u.length; i += 3) most = Math.max(most, Math.hypot(u[i], u[i + 1], u[i + 2]));
        super(b, u.map((q) => q / (most || 1)), 3);
        Object.assign(this, more);
    }
    at(x, y, z) { return this.mix(x, y, z, this.u, 3); }
}
function solver() { const L = globalThis.bro && globalThis.bro.linalg; return L || fail('input', 'modes and buckling want bro.linalg, which this runtime has not'); }
const plain = (A) => ({ rows: A.m, cols: A.n, p: A.p, i: A.i, x: A.x });

/**
 * The `count` lowest natural frequencies and their shapes: density in kg/m3, E in
 * Pa, `fixed` as in elasticity3, with nothing moved. A body held nowhere has six
 * shapes in which it only moves or turns, with `rigid` set and a frequency of about 0.
 * Each mode is a Shape3 with `frequency` in Hz and `share`, the part of the mass
 * that shaking along x, y and z would move in it. Damping is not in it.
 */
export function modes3(o) {
    only('modes3', o, ['mesh', 'E', 'nu', 'density', 'fixed', 'count', 'tolerance']);
    const { fixed = {}, count = 6, tolerance = 1e-9 } = o, b = body(o.mesh, 'modes3'), stiff = materialOf('modes3', b, o), rho = constant(o.density, b, 'modes3: the density'), { held } = supports('modes3', b, fixed), L = solver();
    for (const v of held.values()) if (v !== 0) fail('input', 'modes3: what is held must be held at 0');
    const { A, free } = unheld(stiffness(b, stiff), held), mass = massMatrix(b, rho, 3), { A: M } = unheld(mass, held);
    if (free.length < count) fail('input', `modes3: ${count} modes of ${free.length} unknowns`);
    // Looked for from a little below 0, where the matrix can be factored though nothing holds the body.
    const [lo, hi] = b.bounds, x = b.point(0, [0.25, 0.25, 0.25, 0.25], [0, 0, 0]), unit = stiff(0, ...x).e / (rho(0, ...x) * Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) ** 2);
    const r = L.eigs(plain(A), { b: plain(M), count, near: -0.01 * unit, tolerance });
    const along = [0, 1, 2].map((k) => mass.mul(Float64Array.from({ length: 3 * b.n }, (_, i) => (i % 3 === k ? 1 : 0)))), whole = along[0].reduce((s, v, i) => s + (i % 3 === 0 ? v : 0), 0);
    const modes = Array.from(r.values, (w, k) => { const v = r.vectors.col(k), rigid = Math.abs(w) < 1e-7 * unit; return new Shape3(b, free, v, { frequency: Math.sqrt(Math.max(0, w)) / (2 * Math.PI), rigid, share: along.map((m) => { let s = 0; free.forEach((i, q) => { s += m[i] * v[q]; }); return (s * s) / whole; }) }); });
    return { mesh: b, modes, frequencies: modes.map((m) => m.frequency), mass: whole, trust: { converged: r.converged, residuals: r.residuals, iterations: r.iterations } };
}

/**
 * How many times the load a body bears before it buckles: `factor`, and `factors`
 * with their `shapes` for the first `count` ways. It takes what elasticity3 takes, or what that gave, as `under`.
 * All loads grow together, thermal ones and moved supports too. Null where nothing
 * makes it buckle. It is the bound for a perfect body that stays elastic; real ones,
 * thin shells above all, give way before. With `beyond`, a factor above that is not
 * looked for and null is given: one factored matrix tells that, where the search
 * takes very long in a body that is pulled more than pressed.
 */
export function buckling3({ count = 1, tolerance = 1e-8, under = null, beyond = null, ...o }) {
    const s = under || elasticity3(o), b = s.mesh, B = new Blocks(b, 3), Ge = new Float64Array(100), g = new Float64Array(30), x = [0, 0, 0], L = solver();
    for (let t = 0; t < b.count; t++) {
        Ge.fill(0);
        for (const P of INSIDE) {
            b.gradients(t, P.C, g); b.point(t, P.L, x);
            const [xx, yy, zz, xy, yz, zx] = s.within(t, g, x), w = b.volume[t] / 4;
            // What the stress adds as the body turns, with its sign turned: pressure is above 0.
            for (let a = 0; a < 10; a++) { const px = g[3 * a], py = g[3 * a + 1], pz = g[3 * a + 2], fx = xx * px + xy * py + zx * pz, fy = xy * px + yy * py + yz * pz, fz = zx * px + yz * py + zz * pz; for (let c = 0; c < 10; c++) Ge[10 * a + c] -= w * (fx * g[3 * c] + fy * g[3 * c + 1] + fz * g[3 * c + 2]); }
        }
        B.addAlike(t, Ge);
    }
    const { A, free } = unheld(B.matrix(), s.held), { A: K } = unheld(s.stiffness, s.held);
    if (beyond && A.nnz === K.nnz) {
        // Under `beyond` times the load it still pushes back whichever way it is bent: nothing buckles before.
        try { L.factor({ ...plain(K), x: K.x.map((v, k) => v - beyond * A.x[k]) }, { method: 'cholesky' }); return { factor: null, factors: [], shapes: [], under: s, trust: { ...s.trust, converged: true, residuals: [] } }; } catch (e) { if (e.kind !== 'indefinite' && e.kind !== 'singular') throw e; }
    }
    const r = L.eigs(plain(A), { b: plain(K), count: Math.min(count, free.length), which: 'largest', tolerance }), most = r.values.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
    const found = Array.from(r.values, (v, k) => ({ v, k })).filter(({ v }) => v > 1e-9 * most && v > 0).sort((p, q) => q.v - p.v);
    return { factor: found.length ? 1 / found[0].v : null, factors: found.map(({ v }) => 1 / v), shapes: found.map(({ v, k }) => new Shape3(b, free, r.vectors.col(k), { factor: 1 / v })), under: s, trust: { ...s.trust, converged: r.converged, residuals: r.residuals } };
}
