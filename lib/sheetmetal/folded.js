// lib/sheetmetal/folded.js — a part of sheet as solids, and as a mesh at any stage of its folding.

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sum = (o, u, i, v, j, w, k) => [0, 1, 2].map((n) => o[n] + u[n] * i + v[n] * j + w[n] * k);
const NONE = [0, 0, 0];

// The pieces where a flat part and a bend go on into each other, by names that cad.foldSheet
// knows; for a part by itself they are borders like the others.
const joining = (rings, name, alone) => new bro.cad.CadOutline(rings.map((r) => r.map((s) => {
    const to = s.bend ? s.bend.name : s.root ? name : '';
    return { ...s, name: !to ? s.name || '' : alone ? 'bend' : `|${to}` };
})));
const flatOf = (name, rings, f, alone) => ({ name, outline: joining(rings, name, alone), plane: { origin: f.o, x: f.u, normal: f.w } });
const bendOf = (p, rings, { at, u, w }, alone) => ({
    name: `${p.name}:bend`, outline: joining(rings, p.name, alone), plane: { origin: at, x: u, normal: w },
    radius: p.bend.radius, angle: p.bend.down ? -p.bend.angle : p.bend.angle, length: p.bend.allowance,
});

/** All of it as one solid. */
export function wholeOf(part) {
    const { panels } = part.plan, { flats, bent } = part.regions, at = part.places();
    return bro.cad.foldSheet(part.thickness,
        [...flats].filter(([, r]) => r.length).map(([name, r]) => flatOf(name, r, at.get(name))),
        [...bent].filter(([, r]) => r.length).map(([name, r]) => bendOf(panels.get(name), r, at.get(name).bend)));
}

/** The flat parts and the bends, each as a solid by itself: { flats, bent }, by name. */
export function piecesOf(part) {
    const { panels } = part.plan, { flats, bent } = part.regions, at = part.places(), t = part.thickness;
    const each = (list, make) => new Map([...list].filter(([, r]) => r.length).map(([name, r]) => [name, make(name, r)]));
    return {
        flats: each(flats, (name, r) => bro.cad.foldSheet(t, [flatOf(name, r, at.get(name), true)])),
        bent: each(bent, (name, r) => bro.cad.foldSheet(t, [], [bendOf(panels.get(name), r, at.get(name).bend, true)])),
    };
}

// A mesh in its own terms, that hold however far it is folded: on a flat part along u, v and
// w; in a bend the share of its angle, how far in from the outer face, and the place along it.
function ownMesh(solid, turn) {
    const { positions: P, normals: N, indices } = solid.mesh(), p = [], n = [];
    for (let i = 0; i < P.length; i += 3) { const [a, b] = turn([P[i], P[i + 1], P[i + 2]], [N[i], N[i + 1], N[i + 2]]); p.push(a); n.push(b); }
    return { p, n, indices };
}
function flatMesh(solid, { o, u, v, w }) {
    const own = (q) => [dot(q, u), dot(q, v), dot(q, w)];
    return ownMesh(solid, (p, n) => [own(sum(p, o, -1, NONE, 0, NONE, 0)), own(n)]);
}
function bentMesh(solid, { at, u, v, w, a, r }, down, t) {
    const R = r + t;
    return ownMesh(solid, (p, n) => {
        // As if it were bent up: the middle is at R over the outer face.
        const d = sum(p, at, -1, NONE, 0, NONE, 0), x = dot(d, v), y = down ? t - dot(d, w) : dot(d, w), ny = down ? -dot(n, w) : dot(n, w), nx = dot(n, v);
        let f = Math.atan2(x, R - y);
        if (f < -1) f += 2 * Math.PI;
        const [s, c] = [Math.sin(f), Math.cos(f)];
        return [[f / a, R - Math.hypot(x, R - y), dot(d, u)], [nx * s - ny * c, nx * c + ny * s, dot(n, u)]];
    });
}

/** The part folded by a share of its bends, the bends in a colour of their own. */
export function meshOf(part, share, color, tint) {
    const { plan, thickness: t } = part, at = part.places(share), pos = [], nor = [], col = [], idx = [];
    if (!plan.meshes) {
        const home = part.places(), { flats, bent } = part.pieces;
        plan.meshes = [...[...flats].map(([name, s]) => ({ name, ...flatMesh(s, home.get(name)) })), ...[...bent].map(([name, s]) => ({ name, bend: plan.panels.get(name).bend, ...bentMesh(s, home.get(name).bend, plan.panels.get(name).bend.down, t) }))];
    }
    for (const m of plan.meshes) {
        const base = pos.length / 3, f = at.get(m.name);
        m.p.forEach((p, i) => {
            const n = m.n[i];
            if (!m.bend) { pos.push(...sum(f.o, f.u, p[0], f.v, p[1], f.w, p[2])); nor.push(...sum(NONE, f.u, n[0], f.v, n[1], f.w, n[2])); col.push(...color, 1); return; }
            const b = f.bend, e = p[0] * b.a, [s, c] = [Math.sin(e), Math.cos(e)], q = b.r + t - p[1], y = p[1] + 2 * q * Math.sin(e / 2) ** 2, ny = n[1] * s - n[0] * c, { down } = m.bend;
            pos.push(...sum(b.at, b.v, q * s, b.w, down ? t - y : y, b.u, p[2]));
            nor.push(...sum(NONE, b.v, n[0] * s + n[1] * c, b.w, down ? -ny : ny, b.u, n[2]));
            col.push(...tint, 1);
        });
        for (const i of m.indices) idx.push(base + i);
    }
    return { positions: new Float32Array(pos), normals: new Float32Array(nor), colors: new Float32Array(col), indices: new Uint32Array(idx) };
}
