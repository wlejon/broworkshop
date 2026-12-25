// lib/strength — whether a part holds: how far it bends and how hard it is strained under
// steady loads, for a bro.cad solid of one material that springs back. See README.md.
//
// Lengths are mm, forces N, stresses N/mm2 (MPa), torques N mm.

import { AT, find, finer, gridOf, overFaces, SHARE, weights } from './grid.js';
import { forces, solve, stresses, system } from './solve.js';

/** E and nu, the stress it stretches for good at (or, where `brittle`, breaks at) in N/mm2, kg/m3. */
export const MATERIALS = {
    'S235': { E: 210000, nu: 0.3, yield: 235, density: 7850 },
    'S355': { E: 210000, nu: 0.3, yield: 355, density: 7850 },
    'C45': { E: 210000, nu: 0.3, yield: 340, density: 7850 },
    '42CrMo4': { E: 210000, nu: 0.3, yield: 650, density: 7850 },
    'stainless 304': { E: 200000, nu: 0.3, yield: 210, density: 7900 },
    'aluminium 6061-T6': { E: 69000, nu: 0.33, yield: 240, density: 2700 },
    'aluminium 7075-T6': { E: 71000, nu: 0.33, yield: 430, density: 2810 },
    'titanium Ti-6Al-4V': { E: 114000, nu: 0.34, yield: 830, density: 4430 },
    'ductile iron GJS-400': { E: 169000, nu: 0.275, yield: 250, density: 7100 },
    'grey iron GJL-250': { E: 110000, nu: 0.26, yield: 165, density: 7200, brittle: true },
    'PLA': { E: 3300, nu: 0.36, yield: 45, density: 1240 },
    'PETG': { E: 2100, nu: 0.38, yield: 45, density: 1270 },
    'ABS': { E: 2200, nu: 0.37, yield: 38, density: 1040 },
    'PA12': { E: 1700, nu: 0.39, yield: 45, density: 1010 },
};
function materialOf(m) {
    const k = typeof m === 'string' ? MATERIALS[m] && { name: m, ...MATERIALS[m] } : m;
    if (!k) throw new RangeError(`strength: '${m}' is not one of ${Object.keys(MATERIALS).join(', ')}; or give { E, nu, yield, density }`);
    if (!(k.E > 0) || !(k.nu >= 0 && k.nu <= 0.45)) throw new RangeError('strength: a material has E above nothing and nu from 0 to 0.45');
    return { name: 'material', density: 7850, ...k };
}
const isVec = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
/** The one number that a stress is weighed by against what a material stands (von Mises). */
export const vonMises = (s) => Math.sqrt(Math.max(0, ((s[0] - s[1]) ** 2 + (s[1] - s[2]) ** 2 + (s[2] - s[0]) ** 2) / 2 + 3 * (s[3] ** 2 + s[4] ** 2 + s[5] ** 2)));
/** The three pulls that are square to each other with no shear between them, the greatest first. */
export function principal(s) {
    // Turned about one axis after another until no shear is left (Jacobi): exact where two are alike, too.
    const A = [[s[0], s[3], s[5]], [s[3], s[1], s[4]], [s[5], s[4], s[2]]];
    for (let round = 0; round < 12; round++) {
        const size = Math.abs(A[0][0]) + Math.abs(A[1][1]) + Math.abs(A[2][2]), shear = Math.abs(A[0][1]) + Math.abs(A[0][2]) + Math.abs(A[1][2]);
        if (!(shear > 1e-15 * size)) break;
        for (const [p, q, r] of [[0, 1, 2], [0, 2, 1], [1, 2, 0]]) {
            if (A[p][q] === 0) continue;
            const w = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = (w < 0 ? -1 : 1) / (Math.abs(w) + Math.sqrt(w * w + 1)), c = 1 / Math.sqrt(t * t + 1), k = t * c, x = A[p][r], y = A[q][r];
            A[p][p] -= t * A[p][q];
            A[q][q] += t * A[p][q];
            A[p][q] = A[q][p] = 0;
            A[p][r] = A[r][p] = c * x - k * y;
            A[q][r] = A[r][q] = k * x + c * y;
        }
    }
    return [A[0][0], A[1][1], A[2][2]].sort((p, q) => q - p);
}

// ── What holds it and what pulls ────────────────────────────────────────────

const facesOf = (solid, pick, what) => { const f = solid.faces(pick); if (!f.length) throw new RangeError(`strength: ${what}: no face is picked by ${JSON.stringify(pick)}`); return f; };

function readFixes(solid, fix) {
    const list = (Array.isArray(fix) && !fix.some((f) => typeof f === 'number') ? fix : [fix]).filter((f) => f !== undefined && f !== null);
    if (!list.length) throw new RangeError('strength: nothing holds the part; give fix, a pick of faces');
    return list.map((f, i) => {
        const o = f && typeof f === 'object' && f.on !== undefined ? f : { on: f }, faces = facesOf(solid, o.on, `fix ${i + 1}`);
        let mask = [1, 1, 1];
        if (o.along) mask = ['x', 'y', 'z'].map((a) => (o.along.includes(a) ? 1 : 0));
        if (o.slide) {
            // Rests on something smooth: held only square to the face.
            const n = faces[0].normal, a = n.findIndex((v) => Math.abs(v) > 1 - 1e-6);
            if (a < 0 || faces.some((k) => k.type !== 'plane' || Math.abs(k.normal[a]) < 1 - 1e-6)) throw new RangeError(`strength: fix ${i + 1}: a face to slide on is flat and square to x, y or z`);
            mask = [0, 1, 2].map((k) => (k === a ? 1 : 0));
        }
        if (!mask.some(Boolean)) throw new RangeError(`strength: fix ${i + 1}: along is made of 'x', 'y' and 'z'`);
        return { name: o.name || (typeof o.on === 'string' ? o.on : `fix ${i + 1}`), faces: faces.map((k) => k.id), mask };
    });
}
function readLoads(solid, loads) {
    const list = Array.isArray(loads) ? loads : [loads];
    if (!list.length || !list[0]) throw new RangeError('strength: nothing pulls at the part; give loads');
    return list.map((l, i) => {
        const what = `load ${i + 1}`;
        if (l.gravity) { if (!isVec(l.gravity)) throw new TypeError(`strength: ${what}: gravity is [x, y, z] in m/s2`); return { kind: 'gravity', g: l.gravity }; }
        const kinds = ['force', 'pressure', 'torque'].filter((k) => l[k] !== undefined);
        if (kinds.length !== 1 || l.on === undefined) throw new TypeError(`strength: ${what} is { on, force }, { on, pressure }, { on, torque, axis } or { gravity }`);
        const faces = facesOf(solid, l.on, what), ids = faces.map((f) => f.id);
        if (l.force !== undefined && !isVec(l.force)) throw new TypeError(`strength: ${what}: the force is [x, y, z] in N`);
        if (l.torque === undefined) return { kind: kinds[0], faces: ids, force: l.force, pressure: l.pressure, bearing: !!l.bearing };
        const round = faces.find((f) => f.axis), axis = l.axis ? { origin: l.axis.origin || [0, 0, 0], dir: bro.cad.direction(l.axis.axis || l.axis) } : round ? { origin: round.origin, dir: round.axis } : null;
        if (!axis) throw new TypeError(`strength: ${what}: a torque on flat faces needs its axis, { origin, axis }`);
        return { kind: 'torque', faces: ids, torque: l.torque, axis };
    });
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

function loadsOn(grid, loads, density) {
    const f = new Float64Array(3 * grid.nodes), N = new Float64Array(27), sum = [0, 0, 0];
    const push = (e, t, v) => { weights(t, N); for (let a = 0; a < 27; a++) { const n = 3 * grid.conn[27 * e + a]; f[n] += N[a] * v[0]; f[n + 1] += N[a] * v[1]; f[n + 2] += N[a] * v[2]; } for (let i = 0; i < 3; i++) sum[i] += v[i]; };
    for (const l of loads) {
        if (l.kind === 'gravity') {
            for (let e = 0; e < grid.cells; e++) {
                const v = [0, 1, 2].reduce((p, a) => p * (grid.lines[a][grid.ijk[3 * e + a] + 1] - grid.lines[a][grid.ijk[3 * e + a]]), 1);
                for (let q = 0; q < 64; q++) { const w = grid.fill[64 * e + q] * v * SHARE[q & 3] * SHARE[(q >> 2) & 3] * SHARE[q >> 4] * density * 1e-9; if (w) push(e, [AT[q & 3], AT[(q >> 2) & 3], AT[q >> 4]], l.g.map((c) => c * w)); }
            }
            continue;
        }
        // Spread so that the whole of it is what was asked for.
        let whole = 0;
        const F = l.force && Math.hypot(...l.force), way = F ? l.force.map((c) => c / F) : null, arm = (p) => { const r = sub(p, l.axis.origin); return cross(l.axis.dir, r); };
        overFaces(grid, l.faces, (e, t, p, n, area) => { whole += area * (l.kind === 'torque' ? dot(arm(p), arm(p)) : l.bearing ? Math.max(0, -dot(n, way)) ** 2 : 1); });
        if (!(whole > 0)) throw new RangeError(l.bearing ? 'strength: a force that bears on a face pushes into it, and nothing of the picked faces is in its way' : 'strength: the loaded faces have no area');
        overFaces(grid, l.faces, (e, t, p, n, area) => {
            if (l.kind === 'pressure') push(e, t, n.map((c) => -c * l.pressure * area));
            else if (l.kind === 'torque') push(e, t, arm(p).map((c) => c * l.torque / whole * area));
            else if (l.bearing) { const s = Math.max(0, -dot(n, way)); if (s) push(e, t, n.map((c) => -c * F * s / whole * area)); } else push(e, t, l.force.map((c) => c * area / whole));
        });
    }
    return { f, sum };
}

// The faces that are held, as stiff springs all over them; and whether they hold the part at all.
function holdsOn(grid, fixes, E) {
    const holds = new Map(), N = new Float64Array(27), stiff = 100 * E / grid.h, G = new Float64Array(36), { min, max } = grid.solid.bounds, mid = min.map((v, i) => (v + max[i]) / 2), size = Math.hypot(...sub(max, min)) / 2;
    let whole = 0;
    for (const x of fixes) overFaces(grid, x.faces, (e, t, p, n, area) => {
        let M = holds.get(e);
        if (!M) holds.set(e, M = new Float64Array(2187));
        weights(t, N);
        const w = stiff * area, r = sub(p, mid).map((v) => v / size);
        for (let c = 0; c < 3; c++) if (x.mask[c]) {
            for (let a = 0; a < 27; a++) { const k = w * N[a], o = 729 * c + 27 * a; for (let b = 0; b < 27; b++) M[o + b] += k * N[b]; }
            // How the six movements of a stiff body show here along this axis.
            const m = [0, 0, 0, 0, 0, 0];
            m[c] = 1;
            for (let k = 0; k < 3; k++) { const u = [0, 0, 0]; u[k] = 1; m[3 + k] = cross(u, r)[c]; }
            for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) G[6 * i + j] += area * m[i] * m[j];
        }
        whole += area;
    });
    const NAMES = ['slide along x', 'slide along y', 'slide along z', 'turn about x', 'turn about y', 'turn about z'], loose = [];
    for (let i = 0; i < 6; i++) {
        if (G[7 * i] < 1e-7 * whole) { loose.push(NAMES[i]); continue; }
        for (let j = i + 1; j < 6; j++) { const k = G[6 * j + i] / G[7 * i]; for (let m = i; m < 6; m++) G[6 * j + m] -= k * G[6 * i + m]; }
    }
    if (loose.length) throw new Error(`strength: what holds the part lets it ${loose.join(' and ')}`);
    return holds;
}

// ── Stress as it is, from what the bricks have ──────────────────────────────

/** Stress at any place of the part: about each corner of the grid the best curved field through the bricks' places round it, blended. */
class Field {
    constructor(grid, raw) { this.grid = grid; this.raw = raw; this.known = new Map(); }
    corner(I, J, K) {
        const { lines: G, n, at, fill } = this.grid, id = (K * (n[1] + 1) + J) * (n[0] + 1) + I, old = this.known.get(id);
        if (old) return old;
        const c = [I, J, K], x0 = c.map((v, a) => G[a][v]), h = c.map((v, a) => Math.max(v ? G[a][v] - G[a][v - 1] : 0, v < n[a] ? G[a][v + 1] - G[a][v] : 0)), A = new Float64Array(100), B = new Float64Array(60), m = new Float64Array(10);
        let whole = 0;
        for (let k = K - 1; k <= K; k++) for (let j = J - 1; j <= J; j++) for (let i = I - 1; i <= I; i++) {
            if (i < 0 || j < 0 || k < 0 || i >= n[0] || j >= n[1] || k >= n[2]) continue;
            const e = at[(k * n[1] + j) * n[0] + i];
            if (e < 0) continue;
            const d = [G[0][i + 1] - G[0][i], G[1][j + 1] - G[1][j], G[2][k + 1] - G[2][k]], v = d[0] * d[1] * d[2] / (h[0] * h[1] * h[2]);
            for (let q = 0; q < 64; q++) {
                const w = v * fill[64 * e + q] * SHARE[q & 3] * SHARE[(q >> 2) & 3] * SHARE[q >> 4];
                if (!(w > 0)) continue;
                const x = (G[0][i] + d[0] * AT[q & 3] - x0[0]) / h[0], y = (G[1][j] + d[1] * AT[(q >> 2) & 3] - x0[1]) / h[1], z = (G[2][k] + d[2] * AT[q >> 4] - x0[2]) / h[2], o = 6 * (64 * e + q);
                m[0] = 1; m[1] = x; m[2] = y; m[3] = z; m[4] = x * x; m[5] = y * y; m[6] = z * z; m[7] = x * y; m[8] = y * z; m[9] = z * x;
                for (let a = 0; a < 10; a++) { const wa = w * m[a]; for (let b = 0; b <= a; b++) A[10 * a + b] += wa * m[b]; for (let s = 0; s < 6; s++) B[6 * a + s] += wa * this.raw[o + s]; }
                whole += w;
            }
        }
        // Where the places say little of how it bends, it does not.
        for (let a = 0; a < 10; a++) A[11 * a] += whole * (a === 0 ? 0 : a < 4 ? 1e-6 : 1e-4) + 1e-300;
        for (let a = 0; a < 10; a++) {
            for (let b = 0; b <= a; b++) { let s = A[10 * a + b]; for (let k = 0; k < b; k++) s -= A[10 * a + k] * A[10 * b + k]; A[10 * a + b] = a === b ? Math.sqrt(Math.max(s, 1e-300)) : s / A[11 * b]; }
            for (let s = 0; s < 6; s++) { let t = B[6 * a + s]; for (let k = 0; k < a; k++) t -= A[10 * a + k] * B[6 * k + s]; B[6 * a + s] = t / A[11 * a]; }
        }
        for (let a = 9; a >= 0; a--) for (let s = 0; s < 6; s++) { let t = B[6 * a + s]; for (let k = a + 1; k < 10; k++) t -= A[10 * k + a] * B[6 * k + s]; B[6 * a + s] = t / A[11 * a]; }
        const out = whole > 0 ? { B, h, x0 } : { none: true };
        this.known.set(id, out);
        return out;
    }
    at(p, e, t) {
        const { ijk } = this.grid, out = [0, 0, 0, 0, 0, 0], u = t.map((v) => Math.min(1, Math.max(0, v)));
        let whole = 0;
        for (let c = 0; c < 8; c++) {
            const w = (c & 1 ? u[0] : 1 - u[0]) * (c & 2 ? u[1] : 1 - u[1]) * (c & 4 ? u[2] : 1 - u[2]);
            if (w < 1e-9) continue;
            const f = this.corner(ijk[3 * e] + (c & 1), ijk[3 * e + 1] + ((c >> 1) & 1), ijk[3 * e + 2] + (c >> 2));
            if (f.none) continue;
            const x = (p[0] - f.x0[0]) / f.h[0], y = (p[1] - f.x0[1]) / f.h[1], z = (p[2] - f.x0[2]) / f.h[2], m = [1, x, y, z, x * x, y * y, z * z, x * y, y * z, z * x];
            for (let s = 0; s < 6; s++) { let v = 0; for (let a = 0; a < 10; a++) v += m[a] * f.B[6 * a + s]; out[s] += w * v; }
            whole += w;
        }
        return whole ? out.map((v) => v / whole) : out;
    }
}

// ── The study ───────────────────────────────────────────────────────────────

const RAMP = [[0.17, 0.24, 0.55], [0.13, 0.5, 0.65], [0.3, 0.7, 0.5], [0.85, 0.8, 0.35], [0.9, 0.5, 0.2], [0.75, 0.15, 0.15]];
/** The colour of 0 to 1, from calm blue to red. */
export function colour(v) { const x = Math.max(0, Math.min(1, v)) * (RAMP.length - 1), i = Math.min(RAMP.length - 2, Math.floor(x)); return RAMP[i].map((c, k) => c + (RAMP[i + 1][k] - c) * (x - i)); }

/** What `strength` gives. */
export class Study {
    constructor(solid, grid, sys, material, fixes, loads, applied, answer) {
        Object.assign(this, { solid, grid, material, fixes, loads, applied, steps: answer.steps, residual: answer.residual, u: answer.u, size: grid.h, bricks: grid.cells, nodes: grid.nodes });
        this.system = sys;
        this.field = new Field(grid, stresses(sys, answer.u));
        const s = this.surface = finer(grid.mesh, 0.7 * grid.h), count = s.positions.length / 3, N = new Float64Array(27);
        s.move = new Float32Array(3 * count);
        s.stress = new Float32Array(count);
        const held = new Set(fixes.flatMap((f) => f.faces)), on = new Uint8Array(count);
        for (let t = 0; t < s.faces.length; t++) if (held.has(s.faces[t])) for (let k = 0; k < 3; k++) on[s.indices[3 * t + k]] = 1;
        const near = [], place = (i) => [s.positions[3 * i], s.positions[3 * i + 1], s.positions[3 * i + 2]];
        for (let i = 0; i < count; i++) if (on[i]) near.push(place(i));
        const top = { max: -1 }, clear = { max: -1 }, far = { max: -1 };
        for (let i = 0; i < count; i++) {
            const p = place(i), at = find(grid, p, [-s.normals[3 * i], -s.normals[3 * i + 1], -s.normals[3 * i + 2]]);
            if (!at) continue;
            weights(at.t, N);
            const u = this.moveIn(at.e, N), v = vonMises(this.field.at(p, at.e, at.t)), d = Math.hypot(...u);
            s.move.set(u, 3 * i);
            s.stress[i] = v;
            if (d > far.max) Object.assign(far, { max: d, at: p, vector: u });
            if (v > top.max) Object.assign(top, { max: v, at: p });
            if (v > clear.max && !near.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 1.5 * grid.h)) Object.assign(clear, { max: v, at: p });
        }
        /** The furthest that a place goes: { max (mm), at, vector }. */
        this.displacement = far;
        /** The greatest von Mises stress: { max (N/mm2), at, away: { max, at } }, `away` the greatest that is not beside a held face. */
        this.stress = { ...top, away: clear.max < 0 ? { ...top } : clear };
        /** How many times over it holds, by the greatest stress; under 1 it does not. */
        this.safety = material.yield ? material.yield / top.max : null;
        /** What two sizes of brick say of it: set by `strength`. */
        this.settled = null;
    }
    moveIn(e, N) {
        const { conn } = this.grid, o = [0, 0, 0];
        for (let a = 0; a < 27; a++) { const n = 3 * conn[27 * e + a]; o[0] += N[a] * this.u[n]; o[1] += N[a] * this.u[n + 1]; o[2] += N[a] * this.u[n + 2]; }
        return o;
    }
    /** At a place in or on the part: { move, stress: [xx, yy, zz, xy, yz, zx], vonMises, principal }. */
    at(p) {
        const at = find(this.grid, p);
        if (!at) throw new RangeError(`strength: ${p.map((v) => +v.toFixed(3)).join(', ')} is not in the part`);
        const stress = this.field.at(p, at.e, at.t);
        return { move: this.moveIn(at.e, weights(at.t)), stress, vonMises: vonMises(stress), principal: principal(stress) };
    }
    /** What each fix gives back, in N: [{ name, force }]. With the loads they come to nothing. */
    get reactions() {
        const N = new Float64Array(27), k = 100 * this.material.E / this.grid.h;
        return (this._back ||= this.fixes.map((x) => { const force = [0, 0, 0]; overFaces(this.grid, x.faces, (e, t, p, n, area) => { const u = this.moveIn(e, weights(t, N)); for (let c = 0; c < 3; c++) if (x.mask[c]) force[c] -= k * area * u[c]; }); return { name: x.name, force }; }));
    }
    /** What the loads put into it by bending it, in N mm. */
    get energy() { const f = forces(this.system, this.u); return f.reduce((s, v, i) => s + v * this.u[i], 0) / 2; }
    /**
     * The part bent, with colours, for scene.createMesh: { positions, normals, colors, indices,
     * exaggerated, most }. `of` 'stress' (against `most`, the greatest unless given), 'safety'
     * (red where the material gives way) or 'movement'. `exaggerate` is how many times the
     * movement is drawn; so that it is seen, unless given.
     */
    mesh({ of = 'stress', exaggerate, most } = {}) {
        const s = this.surface, { size } = this.solid.bounds, by = exaggerate === undefined ? Math.min(1e6, 0.04 * Math.hypot(...size) / (this.displacement.max || 1)) : exaggerate, count = s.stress.length;
        if (!['stress', 'safety', 'movement'].includes(of)) throw new RangeError("strength.mesh: of is 'stress', 'safety' or 'movement'");
        const top = most || (of === 'safety' ? this.material.yield : of === 'movement' ? this.displacement.max : this.stress.max) || 1, positions = new Float32Array(3 * count), colors = new Float32Array(4 * count);
        for (let i = 0; i < count; i++) {
            for (let k = 0; k < 3; k++) positions[3 * i + k] = s.positions[3 * i + k] + by * s.move[3 * i + k];
            colors.set([...colour((of === 'movement' ? Math.hypot(s.move[3 * i], s.move[3 * i + 1], s.move[3 * i + 2]) : s.stress[i]) / top), 1], 4 * i);
        }
        return { positions, normals: s.normals, colors, indices: s.indices, exaggerated: by, most: top };
    }
    /** In a few sentences. */
    describe() {
        const p = (v) => `(${v.map((c) => +c.toFixed(1)).join(', ')})`, n = (v) => +v.toPrecision(3), { stress: s, displacement: d, settled: k } = this;
        const out = [`It moves ${n(d.max)} mm at most, at ${p(d.at)}, and is strained to ${n(s.max)} N/mm2 at ${p(s.at)}.`];
        if (this.safety !== null) out.push(this.safety >= 1 ? `${this.material.name} ${this.material.brittle ? 'breaks' : 'gives way'} at ${this.material.yield} N/mm2: it holds ${n(this.safety)} times over.` : `That is more than the ${this.material.yield} N/mm2 that ${this.material.name} stands: it does not hold.`);
        if (k) out.push(k.why);
        return out.join(' ');
    }
}

function once(solid, material, fixes, loads, size, o) {
    const grid = gridOf(solid, size), holds = holdsOn(grid, fixes, material.E), sys = system(grid, material, holds), { f, sum } = loadsOn(grid, loads, material.density), answer = solve(sys, f, o);
    if (!(answer.residual < 1e-4)) throw new Error(`strength: no answer came out (${answer.residual.toExponential(1)} of the loads is left over after ${answer.steps} steps); take other bricks with size`);
    return new Study(solid, grid, sys, material, fixes, loads, sum, answer);
}

/**
 * A part under steady loads.
 *
 *   material   a name in MATERIALS, or { E, nu, yield, density }
 *   fix        faces that are held: a pick, a list of them, { on, along: 'xy' } to hold only
 *              those ways, or { on, slide: true } for a flat face that rests on something smooth
 *   loads      [{ on, force: [x, y, z] }]           spread evenly over the faces
 *              [{ on, force, bearing: true }]       as a pin pushes in its hole
 *              [{ on, pressure }]                   N/mm2, into the faces
 *              [{ on, torque, axis }]               N mm about the round face's axis, or { origin, axis }
 *              [{ gravity: [0, 0, -9.81] }]         its own weight, m/s2
 *   size       of a brick in mm; some five thousand to the part unless given
 *   check      false to leave out the second, coarser run that `settled` comes from
 *
 * @returns {Study}
 */
export function strength(solid, { material = 'S235', fix, loads, size, check = true, gpu, tolerance } = {}) {
    const s = solid && solid.solid ? solid.solid : solid;
    if (!s || typeof s.faces !== 'function') throw new TypeError('strength: a CadSolid is needed');
    const c = s.check();
    if (!c.closed || c.lumps !== 1) throw new Error(`strength: the part must be closed and in one piece: ${c.problems.join('; ') || `it has ${c.lumps} pieces`}`);
    const m = materialOf(material), fixes = readFixes(s, fix), pulls = readLoads(s, loads), h = size || Math.cbrt(s.volume / 5000), o = { ...(gpu !== undefined ? { gpu } : {}), ...(tolerance ? { tolerance } : {}) };
    const study = once(s, m, fixes, pulls, h, o);
    if (check) {
        const rough = once(s, m, fixes, pulls, 1.6 * h, o), change = (a, b) => (a > 0 ? Math.abs(a - b) / a : 0), move = change(study.displacement.max, rough.displacement.max), pull = change(study.stress.max, rough.stress.max), away = change(study.stress.away.max, rough.stress.away.max);
        const ok = move < 0.03 && pull < 0.1, pc = (v) => `${(100 * v).toFixed(v < 0.01 ? 1 : 0)} %`;
        study.settled = {
            ok, displacement: move, stress: pull, away, sizes: [1.6 * h, h],
            why: ok ? `Larger bricks give the same to ${pc(move)} and ${pc(pull)}.`
                : move >= 0.03 ? `Larger bricks move it otherwise by ${pc(move)}: take smaller ones.`
                    : `The greatest stress is still changing, by ${pc(pull)} with the size of the bricks: at a sharp inner corner or the rim of a held face it has no end. Away from what is held it is ${+study.stress.away.max.toPrecision(3)} N/mm2 (${pc(away)}).`,
        };
    }
    return study;
}
