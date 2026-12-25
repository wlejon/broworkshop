// lib/strength/features.js — what a part has that a person would name: flat faces and
// the way they look, holes, bosses, fillets. From a bro.cad solid, whose faces are known
// and tagged, or from any closed mesh, whose triangles are gathered.
//
//   const f = features(part, { up: 'z' });
//   f.list;      // [{ id, kind: 'flat' | 'round' | 'other', triangles, area, center, normal, axis, radius, inward, turn, tags, label }]
//   f.holes; f.bosses; f.edges; f.surface;      // mm from here on, whatever the part was in
//   f.part;      // what the solvers take: the CadSolid, or the mesh made to answer as one
//
// Which way is up: z for bro.cad, y for a mesh, unless `up` says otherwise. The front
// looks along -y where z is up and along z where y is; right is x. A mesh is in metres
// unless `unit` says otherwise.

const fail = (message) => { throw new RangeError(`strength: ${message}`); };

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** a + s b */
export const along = (a, b, s) => [a[0] + s * b[0], a[1] + s * b[1], a[2] + s * b[2]];
export const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };

const UNITS = { mm: 1, cm: 10, m: 1000, in: 25.4 };
const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

/** The six ways a person means, as directions. */
export function frame(up, front) {
    const read = (s, what) => { const m = /^([+-]?)([xyz])$/.exec(s); return m ? AXES[m[2]].map((v) => (m[1] === '-' ? -v : v)) : fail(`${what} is "${s}"; x, y or z is wanted, with a - for the other way`); };
    const u = read(up, 'up'), f = front ? read(front, 'front') : up.endsWith('z') ? [0, -1, 0] : up.endsWith('y') ? [0, 0, 1] : [0, -1, 0];
    if (dot(u, f) !== 0) fail(`up is ${up} and the front ${front || 'the same'}; they must be square to each other`);
    const r = cross(u, f), not = (v) => v.map((q) => (q ? -q : 0));
    return { up: u, down: not(u), front: f, back: not(f), right: r, left: not(r) };
}

/** The axis that a symmetric 3 by 3 matrix's smallest value goes with, and that value. */
function least(M) {
    const A = M.map((r) => r.slice()), V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (let s = 0; s < 40; s++) for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
        if (Math.abs(A[p][q]) < 1e-300) continue;
        const h = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = (h >= 0 ? 1 : -1) / (Math.abs(h) + Math.sqrt(h * h + 1)), c = 1 / Math.sqrt(t * t + 1), n = t * c;
        for (let k = 0; k < 3; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = c * a - n * b; A[k][q] = n * a + c * b; }
        for (let k = 0; k < 3; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = c * a - n * b; A[q][k] = n * a + c * b; }
        for (let k = 0; k < 3; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - n * b; V[k][q] = n * a + c * b; }
    }
    const k = [0, 1, 2].reduce((a, b) => (A[b][b] < A[a][a] ? b : a));
    return { value: A[k][k], axis: [V[0][k], V[1][k], V[2][k]] };
}

/** The circle nearest to points [x, y] about their middle: { x, y, r, off }. */
function circleOf(P) {
    const S = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
    for (const [x, y] of P) { const row = [x, y, 1, x * x + y * y]; for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) S[i][k] += row[i] * row[k]; }
    const size = Math.max(S[0][0], S[1][1]);
    for (let i = 0; i < 3; i++) {
        let p = i;
        for (let k = i + 1; k < 3; k++) if (Math.abs(S[k][i]) > Math.abs(S[p][i])) p = k;
        [S[i], S[p]] = [S[p], S[i]];
        if (!(Math.abs(S[i][i]) > 1e-12 * size)) return null;
        for (let k = 0; k < 3; k++) if (k !== i) { const f = S[k][i] / S[i][i]; for (let q = i; q < 4; q++) S[k][q] -= f * S[i][q]; }
    }
    const x = S[0][3] / S[0][0] / 2, y = S[1][3] / S[1][1] / 2, r = Math.sqrt(S[2][3] / S[2][2] + x * x + y * y);
    return { x, y, r, off: Math.sqrt(P.reduce((s, [a, b]) => s + (Math.hypot(a - x, b - y) - r) ** 2, 0) / P.length) / r };
}

/** The part as triangles in mm: { positions, indices, groups (a face for each triangle, or null), tags (by face) }. */
function read(part, unitName) {
    if (part && part.solid && typeof part.solid.faces === 'function') part = part.solid;
    const cad = part && typeof part.faces === 'function' && typeof part.mesh === 'function' ? part : null;
    if (cad) {
        const c = cad.check();
        if (!c.closed || c.lumps !== 1) throw new Error(`strength: the part must be closed and in one piece: ${c.problems.join('; ') || `it has ${c.lumps} pieces`}`);
        const m = cad.mesh();
        return { cad, positions: Float64Array.from(m.positions), indices: Uint32Array.from(m.indices), groups: Array.from(m.faces), tags: new Map(cad.faces().map((f) => [f.id, f.tags || []])) };
    }
    const name = unitName || 'm', scale = UNITS[name] || fail(`there is no unit "${name}"; there are ${Object.keys(UNITS).join(', ')}`);
    if (!part || !part.positions || !part.indices || !part.indices.length) fail('the part must be a bro.cad solid, a bro Mesh or { positions, indices }');
    return { cad: null, positions: Float64Array.from(part.positions, (v) => v * scale), indices: Uint32Array.from(part.indices), groups: null, names: Array.isArray(part.names) ? part.names : null };
}

/** A mesh that answers as a CadSolid does, as far as the solvers ask: bounds, volume, faces(pick), mesh(). */
function standIn(list, positions, indices, normal, area, id, min, max) {
    const faces = list.map((f) => ({ id: f.id, type: f.kind === 'flat' ? 'plane' : f.kind === 'round' ? 'cylinder' : 'other', tags: f.tags, area: f.area, center: f.center, normal: f.normal, ...(f.kind === 'round' ? { axis: f.axis, origin: f.origin, radius: f.radius, inward: f.inward } : {}) }));
    // Corners are shared within a face, and parted between faces.
    const P = [], N = [], I = new Uint32Array(indices.length), F = new Uint32Array(indices.length / 3);
    for (const f of list) {
        const seen = new Map();
        for (const t of f.triangles) { F[t] = f.id; for (let k = 0; k < 3; k++) { const v = indices[3 * t + k]; let o = seen.get(id[v]); if (o === undefined) { seen.set(id[v], (o = P.length / 3)); P.push(positions[3 * v], positions[3 * v + 1], positions[3 * v + 2]); N.push(0, 0, 0); } I[3 * t + k] = o; for (let c = 0; c < 3; c++) N[3 * o + c] += area[t] * normal[t][c]; } }
    }
    for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; for (let c = 0; c < 3; c++) N[i + c] /= l; }
    const mesh = { positions: Float32Array.from(P), normals: Float32Array.from(N), indices: I, faces: F };
    let volume = 0;
    for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => P.slice(3 * I[t + k], 3 * I[t + k] + 3)); volume += dot(a, cross(b, c)) / 6; }
    const pick = (p) => {
        if (p === undefined) return faces;
        if (typeof p === 'function') return faces.filter(p);
        if (typeof p === 'number') return faces.filter((f) => f.id === p);
        if (Array.isArray(p)) return faces.filter((f) => p.some((q) => pick(q).includes(f)));
        const way = typeof p === 'string' && /^([<>])([xyz])$/.exec(p);
        if (way) { const k = 'xyz'.indexOf(way[2]), s = way[1] === '>' ? 1 : -1, look = faces.filter((f) => f.type === 'plane' && s * f.normal[k] > 0.999), far = look.reduce((m, f) => Math.max(m, s * f.center[k]), -Infinity); return look.filter((f) => s * f.center[k] > far - 1e-4 * (max[k] - min[k])); }
        if (typeof p === 'string') return faces.filter((f) => f.tags.includes(p));
        if (p && p.id !== undefined) return faces.filter((f) => f.id === p.id);
        return fail(`a face of a mesh is picked by its number, its name, '>x' and the like, or a function, not by ${JSON.stringify(p)}`);
    };
    return { bounds: { min, max, size: minus(max, min) }, volume, faces: pick, mesh: () => mesh };
}

export function features(part, options = {}) {
    const given = read(part, options.unit), { positions: X, indices: T } = given, count = T.length / 3, up = options.up || (given.cad ? 'z' : 'y'), way = frame(up, options.front);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < X.length; i++) { lo[i % 3] = Math.min(lo[i % 3], X[i]); hi[i % 3] = Math.max(hi[i % 3], X[i]); }
    const sides = minus(hi, lo), span = Math.max(...sides), at = (v) => [X[3 * v], X[3 * v + 1], X[3 * v + 2]];

    // One number to a place, whatever the mesh's corners are shared by.
    const places = new Map(), id = new Int32Array(X.length / 3);
    for (let v = 0; v < id.length; v++) { const k = at(v).map((q) => Math.round(q / (1e-6 * span))).join(); if (!places.has(k)) places.set(k, places.size); id[v] = places.get(k); }
    const area = new Float64Array(count), normal = [], middle = [];
    for (let t = 0; t < count; t++) { const [a, b, c] = [0, 1, 2].map((k) => at(T[3 * t + k])), w = cross(minus(b, a), minus(c, a)); area[t] = Math.hypot(...w) / 2; normal.push(unit(w)); middle.push([0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3)); }
    const edges = new Map();
    for (let t = 0; t < count; t++) for (let k = 0; k < 3; k++) { const a = id[T[3 * t + k]], b = id[T[3 * t + ((k + 1) % 3)]], key = a < b ? a * places.size + b : b * places.size + a, e = edges.get(key); if (e) e.of.push(t); else edges.set(key, { of: [t], a: at(T[3 * t + k]), b: at(T[3 * t + ((k + 1) % 3)]), length: Math.hypot(...minus(at(T[3 * t + k]), at(T[3 * t + ((k + 1) % 3)]))) }); }

    if (!given.cad) { const open = [...edges.values()].filter((e) => e.of.length !== 2).length; if (open) throw new Error(`strength: the part must be closed: ${open} of its edges have not two triangles`); }
    const parent = Int32Array.from({ length: count }, (_, t) => t), root = (t) => { while (parent[t] !== t) t = parent[t] = parent[parent[t]]; return t; }, join = (a, b) => { parent[root(a)] = root(b); };
    if (given.groups) { const first = new Map(); given.groups.forEach((g, t) => { if (first.has(g)) join(t, first.get(g)); else first.set(g, t); }); } else {
        const same = (a, b) => !given.names || given.names[a] === given.names[b];
        for (const e of edges.values()) if (e.of.length === 2 && same(...e.of) && dot(normal[e.of[0]], normal[e.of[1]]) > Math.cos(Math.PI / 180)) join(...e.of);
        // Strips of a round face are about as wide as their neighbours; a flat face beside a fillet is much wider than its first strip.
        const size = new Map(), pairs = new Map();
        for (let t = 0; t < count; t++) size.set(root(t), (size.get(root(t)) || 0) + area[t]);
        for (const e of edges.values()) if (e.of.length === 2 && same(...e.of)) {
            const [a, b] = e.of.map(root).sort((p, q) => p - q);
            if (a === b || dot(normal[e.of[0]], normal[e.of[1]]) < Math.cos((46 * Math.PI) / 180)) continue;
            const k = `${a},${b}`, p = pairs.get(k);
            if (p) p.length += e.length; else pairs.set(k, { a, b, length: e.length });
        }
        for (const { a, b } of [...pairs.values()].filter((p) => { const r = size.get(p.a) / size.get(p.b); return r < 3 && r > 1 / 3; })) join(a, b);
    }

    const gathered = new Map();
    for (let t = 0; t < count; t++) { const r = root(t); if (!gathered.has(r)) gathered.set(r, []); gathered.get(r).push(t); }
    const list = [...gathered.values()].map((triangles) => {
        const f = { id: 0, kind: 'other', triangles, area: 0, center: [0, 0, 0], normal: [0, 0, 0], tags: [], beside: new Set() }, M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
        for (const t of triangles) { f.area += area[t]; for (let i = 0; i < 3; i++) { f.center[i] += area[t] * middle[t][i]; f.normal[i] += area[t] * normal[t][i]; for (let k = 0; k < 3; k++) M[i][k] += area[t] * normal[t][i] * normal[t][k]; } }
        f.center = f.center.map((v) => v / f.area);
        const straight = Math.hypot(...f.normal) / f.area;
        f.normal = unit(f.normal);
        f.tags = given.groups ? given.tags.get(given.groups[triangles[0]]) || [] : given.names ? [given.names[triangles[0]]] : [];
        if (straight > 0.99995) { f.kind = 'flat'; return f; }
        const l = least(M);
        if (l.value > 0.003 * f.area) return f;
        const e1 = unit(cross(l.axis, Math.abs(l.axis[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0])), e2 = cross(l.axis, e1), P = [];
        let from = Infinity, to = -Infinity;
        for (const t of triangles) for (let k = 0; k < 3; k++) { const p = minus(at(T[3 * t + k]), f.center), s = dot(p, l.axis); from = Math.min(from, s); to = Math.max(to, s); P.push([dot(p, e1), dot(p, e2)]); }
        const c = circleOf(P);
        if (!c || !(c.off < 0.03) || !(c.r < 20 * span)) return f;
        const origin = along(along(along(f.center, e1, c.x), e2, c.y), l.axis, (from + to) / 2);
        let out = 0;
        for (const t of triangles) out += area[t] * dot(normal[t], minus(middle[t], origin));
        return Object.assign(f, { kind: 'round', axis: l.axis, origin, radius: c.r, length: to - from, inward: out < 0, turn: f.area / (c.r * (to - from)) });
    });
    list.forEach((f, i) => { f.id = given.groups ? given.groups[f.triangles[0]] : i + 1; });
    const of = new Int32Array(count), between = [];
    list.forEach((f, i) => { for (const t of f.triangles) of[t] = i; });
    for (const e of edges.values()) if (e.of.length === 2 && of[e.of[0]] !== of[e.of[1]]) {
        const [t, u] = e.of, one = list[of[t]], two = list[of[u]];
        one.beside.add(two); two.beside.add(one);
        // An inner corner: the other face rises out of this one, by more than 30 degrees.
        between.push({ a: e.a, b: e.b, one, two, inner: dot(normal[t], normal[u]) < Math.cos(Math.PI / 6) && dot(normal[t], minus(middle[u], middle[t])) > 0 });
    }

    // Round faces about one axis, end to end, that go nearly all the way round: holes, and what stands out round.
    const full = [], used = new Set();
    for (const f of list) if (f.kind === 'round' && !used.has(f)) {
        const own = [f];
        used.add(f);
        for (let k = 0; k < own.length; k++) for (const g of list) if (!used.has(g) && g.kind === 'round' && g.inward === f.inward && Math.abs(g.radius / f.radius - 1) < 0.03 && Math.abs(dot(g.axis, f.axis)) > 0.999) {
            const d = minus(g.origin, own[k].origin), s = dot(d, f.axis);
            if (Math.hypot(...along(d, f.axis, -s)) < 0.1 * f.radius && Math.abs(s) < 0.51 * (g.length + own[k].length)) { own.push(g); used.add(g); }
        }
        const s = own.flatMap((g) => { const m = dot(minus(g.origin, f.origin), f.axis); return [m - g.length / 2, m + g.length / 2]; }), a = Math.min(...s), b = Math.max(...s), whole = own.reduce((q, g) => q + g.area, 0);
        if (whole / (f.radius * (b - a)) > 1.5 * Math.PI) full.push({ faces: own, radius: f.radius, axis: f.axis, center: along(f.origin, f.axis, (a + b) / 2), length: b - a, area: whole, inward: f.inward, tags: [...new Set(own.flatMap((g) => g.tags))] });
    }

    // What to call them.
    const len = (v) => `${+v.toPrecision(3)} mm`, place = (p) => `(${p.map((v) => +v.toFixed(1) || 0).join(', ')}) mm`;
    const holes = full.filter((h) => h.inward), bosses = full.filter((h) => !h.inward), names = { up: 'top', down: 'bottom', front: 'front', back: 'back', right: 'right side', left: 'left side' };
    const reach = (f, d) => Math.abs(dot(f.center, d) - (d[0] + d[1] + d[2] > 0 ? dot(hi, d) : dot(lo, d))) < 0.01 * span;
    holes.forEach((h, i) => { h.label = `the ${len(2 * h.radius)} hole${holes.length > 1 ? ` at ${place(h.center)}` : ''}`; h.id = i + 1; });
    bosses.forEach((h) => { h.label = `the round of ${len(2 * h.radius)} at ${place(h.center)}`; });
    for (const f of list) {
        const whole = full.find((h) => h.faces.includes(f)), tag = f.tags.length && !['edge', 'top', 'bottom', 'left', 'right', 'front', 'back'].includes(f.tags[0]) ?` "${f.tags[0]}"` : '';
        if (whole) f.label = whole.label;
        else if (f.kind === 'flat') { const w = Object.keys(names).find((k) => dot(f.normal, way[k]) > 0.99); f.label = !w ? `the slanted face${tag || ` at ${place(f.center)}`}` : reach(f, way[w]) ? `the ${names[w]}${tag}` : `the face${tag} looking ${w === 'front' || w === 'back' ? `to the ${w}` : w} at ${place(f.center)}`; }
        else if (f.kind === 'round') f.label = `the ${f.inward ? 'inner' : 'outer'} rounding of radius ${len(f.radius)}${tag}`;
        else f.label = `the curved face${tag || ` at ${place(f.center)}`}`;
    }
    const whole = area.reduce((a, b) => a + b, 0), answers = given.cad || standIn(list, X, T, normal, area, id, lo, hi);
    return { list, holes, bosses, edges: between, of, way, span, sides, len, place, up, part: answers, thin: (2 * answers.volume) / whole, surface: { positions: X, indices: T, normal }, get listing() { return listing(this); } };
}

/** What there is, a line each, for a message: the largest first. */
export function listing(f, most = 14) {
    const rest = f.list.filter((g) => ![...f.holes, ...f.bosses].some((h) => h.faces.includes(g))).sort((a, b) => b.area - a.area), lines = [...f.holes.map((h) => h.label), ...f.bosses.map((h) => h.label), ...rest.map((g) => `${g.label} [face ${g.id}]`)];
    return lines.slice(0, most).join('; ') + (lines.length > most ? `; and ${lines.length - most} more` : '');
}
