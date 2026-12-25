// lib/strength/elements.js — a part cut into tetrahedra (lib/model) and solved with one
// factored matrix, in 64 bits. For parts that few elements will do for, for machines without
// a GPU, and for what wants the matrix itself: buckling and vibration.
//
// It takes and gives what bricks.js does: mm, N, N/mm2.

import { buckling3, elasticity3, modes3 } from '/lib/model/fem/elastic3.js';
import { solid } from '/lib/model/fem/solid.js';
import { prism } from './prism.js';

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** The part in elements, its surface named by which of the `regions` ({ faces, where }) each triangle is in. */
export function cut(part, regions, { size, error }) {
    const { min, max } = part.bounds, fine = error || Math.min(Math.max(...sub(max, min)) / 500, ...part.faces((f) => f.type === 'cylinder' && f.inward).map((f) => f.radius / 30)), face = [];
    const called = (id, p) => { face.push(id); return regions.flatMap((r, i) => (r.faces.includes(id) && (!r.where || r.where(p, id)) ? [i] : [])).join('+') || 'rest'; }, long = prism(part, size, fine / 6);
    let mesh;
    if (long) {
        ({ mesh } = long);
        const { positions: P, triangles: T } = mesh;
        mesh.face = long.ids.map((id, f) => called(id, [0, 1, 2].map((k) => (P[3 * T[6 * f] + k] + P[3 * T[6 * f + 1] + k] + P[3 * T[6 * f + 2] + k]) / 3)));
        mesh.names = [...new Set(mesh.face)];
    } else {
        const m = part.mesh({ chord: fine });
        mesh = solid({ positions: Float64Array.from(m.positions), indices: Uint32Array.from(m.indices) }, { size, error: fine, faces: (x, y, z, nx, ny, nz, s) => called(m.faces[s], [x, y, z]) });
    }
    // (A load that has moved is still on the faces that it was cut out for.)
    const cutFor = regions.map((r) => r.was || r), of = (r) => { const i = String(cutFor.indexOf(r.was || r)), names = mesh.names.filter((n) => n.split('+').includes(i)); if (!names.length) throw new Error(`strength: the elements are too large to tell ${r.name || 'a loaded place'} apart; take a smaller size than ${+size.toPrecision(3)}`); return names; };
    return { mesh, face, of };
}

/** What `fixes` hold, as elasticity3 takes it. */
export function fixedBy(fixes, of) {
    const fixed = {};
    for (const x of fixes) for (const n of of(x)) { fixed[n] = fixed[n] || {}; x.mask.forEach((m, k) => { if (m) fixed[n]['xyz'[k]] = 0; }); }
    return fixed;
}

/** The pull per mm2 that a load is on its faces: (place, way out) => [x, y, z]. */
function pullOf(l, mesh, names) {
    const wanted = Object.fromEntries(names.map((n) => [n, 1]));
    if (l.kind === 'pressure') return (p, n) => n.map((c) => -c * l.pressure);
    const F = l.force && Math.hypot(...l.force), way = F ? l.force.map((c) => c / F) : null, arm = (p) => cross(l.axis.dir, sub(p, l.axis.origin));
    let whole = 0;
    mesh.over(wanted, (f, name, x, y, z, area) => { whole += area * (l.kind === 'torque' ? dot(arm([x, y, z]), arm([x, y, z])) : l.bearing ? Math.max(0, -dot(mesh.normal.subarray(3 * f, 3 * f + 3), way)) ** 2 : l.spread ? l.spread([x, y, z]) : 1); });
    if (!(whole > 0)) throw new RangeError(l.bearing ? 'strength: a force that bears on a face pushes into it, and nothing of the picked faces is in its way' : 'strength: the loaded faces have no area');
    if (l.kind === 'torque') return (p) => arm(p).map((c) => (c * l.torque) / whole);
    if (l.bearing) return (p, n) => { const s = Math.max(0, -dot(n, way)); return n.map((c) => (-c * F * s) / whole); };
    if (l.spread) return (p) => { const s = l.spread(p); return l.force.map((c) => (c * s) / whole); };
    return () => l.force.map((c) => c / whole);
}

/** The loads as elasticity3 takes them: { load (by the surface's names), weight (N/mm3), applied (their sum, in N) }. */
export function loading({ mesh, of }, material, loads) {
    const act = {}, load = {}, weight = [0, 0, 0];
    for (const l of loads) if (l.kind === 'gravity') l.g.forEach((g, k) => { weight[k] += g * material.density * 1e-9; }); else { const names = of(l), pull = pullOf(l, mesh, names); for (const n of names) (act[n] = act[n] || []).push(pull); }
    for (const n in act) load[n] = (x, y, z, ...out) => act[n].reduce((s, f) => f([x, y, z], out).map((v, k) => v + s[k]), [0, 0, 0]);
    const applied = weight.map((w) => w * mesh.trust.volume);
    mesh.over(load, (f, name, x, y, z, area) => { load[name](x, y, z, ...mesh.normal.subarray(3 * f, 3 * f + 3)).forEach((v, k) => { applied[k] += v * area; }); });
    return { load, weight, applied };
}

/** What the tetrahedra say of a part under loads. `like` is an answer for the same part held the same: its elements and its factored matrix serve again. */
export class Elements {
    constructor(part, material, fixes, loads, { like = null, ...o }) {
        const pulls = loads.filter((l) => l.kind !== 'gravity'), pieces = like ? like.pieces : cut(part, [...fixes, ...pulls], o), { mesh, face, of } = pieces, { load, weight, applied } = loading(pieces, material, loads);
        const given = { mesh, E: material.E, nu: material.nu, fixed: fixedBy(fixes, of), balanced: true, load, ...(weight.some(Boolean) ? { gravity: weight } : {}) };
        let s;
        try { s = elasticity3({ ...given, ...(like ? { like: like.field } : {}) }); } catch (e) { if (e.kind === 'singular') throw new Error('strength: what holds the part lets it slide or turn as a whole'); throw e; }
        Object.assign(this, { kind: 'tetrahedra', field: s, fixes, of, pieces, size: Math.cbrt((8.5 * mesh.trust.volume) / mesh.count), count: mesh.count, nodes: mesh.n, residual: s.trust.residual, steps: 0, applied, error: s.trust.error, energy: s.energy });
        this.surface = skin(mesh, face, s);
    }
    /** { move, stress } at a place, or null outside. */
    at(p) {
        // A round face is met by flat elements, so a place on it may lie just outside them.
        const near = this.field.mesh.locate(...p);
        if (near) { const s = this.field.stress(...p); return { move: this.field.at(...p), stress: [s.xx, s.yy, s.zz, s.xy, s.yz, s.zx] }; }
        const { positions: P, move, stress } = this.surface;
        let best = 0.25 * this.size * this.size, at = -1;
        for (let i = 0; i < P.length / 3; i++) { const d = (P[3 * i] - p[0]) ** 2 + (P[3 * i + 1] - p[1]) ** 2 + (P[3 * i + 2] - p[2]) ** 2; if (d < best) { best = d; at = i; } }
        return at < 0 ? null : { move: Array.from(move.subarray(3 * at, 3 * at + 3)), stress: Array.from(stress.subarray(6 * at, 6 * at + 6)) };
    }
    get reactions() { return this.fixes.map((x) => ({ name: x.name, force: this.of(x).reduce((s, n) => s.map((v, k) => v + this.field.reaction[n][k]), [0, 0, 0]) })); }
    /** How many times the load it bears before it buckles (Infinity where it does not at a hundred times), and the shape it takes. */
    buckling() { const k = buckling3({ under: this.field, beyond: 100, tolerance: 1e-5 }); return { factor: k.factor === null ? Infinity : k.factor, shape: k.shapes[0] || null }; }
}

/** The outside for drawing and for looking the stress over; corners are parted between faces. */
export function skin(mesh, face, s) {
    const T = mesh.skin, id = new Map(), node = [], indices = new Uint32Array(T.length), faces = new Uint32Array(T.length / 3);
    for (let t = 0; t < faces.length; t++) {
        faces[t] = face[t >> 2];
        for (let k = 0; k < 3; k++) { const key = faces[t] * mesh.n + T[3 * t + k]; let v = id.get(key); if (v === undefined) { id.set(key, (v = node.length)); node.push(T[3 * t + k]); } indices[3 * t + k] = v; }
    }
    const count = node.length, positions = new Float32Array(3 * count), normals = new Float32Array(3 * count), move = new Float32Array(3 * count), stress = new Float32Array(6 * count);
    node.forEach((i, v) => { const q = s.stressAt(i); for (let k = 0; k < 3; k++) { positions[3 * v + k] = mesh.positions[3 * i + k]; move[3 * v + k] = s.u[3 * i + k]; } stress.set([q.xx, q.yy, q.zz, q.xy, q.yz, q.zx], 6 * v); });
    for (let t = 0; t < faces.length; t++) for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) normals[3 * indices[3 * t + k] + c] += mesh.normal[3 * (t >> 2) + c];
    for (let v = 0; v < count; v++) { const l = Math.hypot(normals[3 * v], normals[3 * v + 1], normals[3 * v + 2]) || 1; for (let c = 0; c < 3; c++) normals[3 * v + c] /= l; }
    return { positions, normals, indices, faces, move, stress };
}

/** The lowest natural frequencies of a part, in Hz, and how it moves in each. A part held nowhere has six more, of about 0. */
export function vibrations(part, material, fixes, { size, error, count = 6 }) {
    const { mesh, of } = cut(part, fixes, { size, error });
    // Tonnes go with mm, N and seconds.
    const r = modes3({ mesh, E: material.E, nu: material.nu, density: material.density * 1e-12, fixed: fixedBy(fixes, of), count });
    return { frequencies: r.frequencies, mass: r.mass * 1000, modes: r.modes.map((m) => ({ frequency: m.frequency, rigid: m.rigid, share: m.share, at: (p) => m.at(...p) })), trust: { ...r.trust, elements: mesh.count, size } };
}
