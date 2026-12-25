// lib/mechanism/mates.js — what holds two parts together, as equations: how far each is
// off, and how that changes when a part moves and turns. A row is a residual and its
// changes with the six motions of each part it is about: along x, y, z, and about them.

import { across, add, conj, cross, dot, mul, place, qmul, sub, turn, twist, unit } from './pose.js';

/** What a mate takes hold of, in a part's own coordinates: { origin, dir?, radius?, flat? }. */
export function gripOf(solid, pick, part) {
    if (Array.isArray(pick) && typeof pick[0] === 'number') return { origin: pick.slice() };
    if (pick && typeof pick === 'object' && pick.origin && (pick.normal || pick.axis)) {
        const flat = !!pick.normal;
        return { origin: pick.origin.slice(), dir: bro.cad.direction(flat ? pick.normal : pick.axis), flat, radius: pick.radius, inward: pick.inward };
    }
    if (typeof pick === 'string' && /^[+-]?[xyz]$/i.test(pick)) return { origin: [0, 0, 0], dir: bro.cad.direction(pick), flat: false };
    if (!solid) throw new TypeError(`mechanism: '${part}' has no solid to pick from; give { origin, axis } or { origin, normal }`);
    if (pick && typeof pick === 'object' && pick.edge !== undefined) {
        const e = solid.edge(pick.edge);
        if (e.center) return { origin: e.center.slice(), dir: e.axis.slice(), flat: false, radius: e.radius };
        if (e.type === 'line') return { origin: e.start.slice(), dir: unit(e.direction), flat: false };
        throw new TypeError(`mechanism: an edge that is a ${e.type} has no axis`);
    }
    const f = solid.face(pick);
    if (f.type === 'plane') return { origin: f.center.slice(), dir: f.normal.slice(), flat: true };
    if (f.axis) return { origin: f.origin.slice(), dir: f.axis.slice(), flat: false, radius: f.radius, inward: f.inward };
    if (f.type === 'sphere') return { origin: f.center.slice(), radius: f.radius };
    throw new TypeError(`mechanism: a ${f.type} face of '${part}' has neither a normal nor an axis`);
}

// A grip where its part is now.
function now(state, g) {
    const m = state.poses[g.part];
    if (g.dir && !g.sides) g.sides = across(g.dir);     // these turn with the part
    return { at: place(m, g.origin), dir: g.dir && turn(m.q, g.dir), sides: g.dir && g.sides.map((s) => turn(m.q, s)), body: g.part };
}

/** Rows gathered for one state of a machine. `index` gives the first column of a part, or -1 for one that is fixed. */
export class Rows {
    constructor(state, index, columns) {
        this.state = state;
        this.index = index;
        this.columns = columns;
        this.r = [];
        this.J = [];
        this.of = [];       // the mate of each row
        this.angular = [];  // whether a row is about directions
        this.mate = -1;
    }
    row(r, angular = false) {
        const j = new Float64Array(this.columns);
        this.r.push(r);
        this.J.push(j);
        this.of.push(this.mate);
        this.angular.push(angular);
        return j;
    }
    // A force `f` at a place, and a moment, as they work on a part: what a row changes by.
    put(j, body, f, at, m = null, k = 1) {
        const c = this.index[body];
        if (c < 0) return;
        const w = at ? cross(sub(at, this.state.poses[body].p), f) : [0, 0, 0];
        for (let i = 0; i < 3; i++) { j[c + i] += k * f[i]; j[c + 3 + i] += k * (w[i] + (m ? m[i] : 0)); }
    }
    /** (B - A) along n is d; n goes with A's part. */
    along(A, B, n, d) {
        const gap = sub(B.at, A.at), j = this.row(dot(gap, n) - d);
        this.put(j, B.body, n, B.at);
        // A's place moves, and n turns with A's part.
        this.put(j, A.body, mul(n, -1), A.at, cross(n, gap));
    }
    /** Two directions, one of each part, keep a cosine. */
    facing(a, ba, b, bb, cosine) {
        const j = this.row(dot(a, b) - cosine, true), w = cross(b, a);
        this.put(j, bb, [0, 0, 0], null, w);
        this.put(j, ba, [0, 0, 0], null, mul(w, -1));
    }
    parallel(A, B) { for (const u of A.sides) this.facing(u, A.body, B.dir, B.body, 0); }
    meet(A, B) { for (const n of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) this.together(A, B, n); }
    // Two places as one, along a direction that belongs to neither.
    together(A, B, n) {
        const j = this.row(dot(sub(B.at, A.at), n));
        this.put(j, B.body, n, B.at);
        this.put(j, A.body, mul(n, -1), A.at);
    }
    /** How a coordinate changes, times k, into a row. */
    rate(j, c, k) {
        const m = this.state.poses, u = turn(m[c.from].q, c.dir);
        if (c.kind === 'turn') {
            this.put(j, c.part, [0, 0, 0], null, u, k);
            this.put(j, c.from, [0, 0, 0], null, u, -k);
        } else {
            const B = place(m[c.part], c.origin), A = place(m[c.from], c.base);
            this.put(j, c.part, u, B, null, k);
            this.put(j, c.from, mul(u, -1), A, cross(u, sub(B, A)), k);
        }
    }
}

/** Where a coordinate is: radians for a turn, counted on past a whole one from `near`, or millimetres. */
export function valueOf(state, c, near = 0) {
    const a = state.poses[c.from], b = state.poses[c.part];
    if (c.kind === 'travel') return dot(sub(place(b, c.origin), place(a, c.base)), turn(a.q, c.dir)) - c.zero;
    const v = twist(qmul(qmul(conj(a.q), b.q), c.rest), c.dir), round = 2 * Math.PI;
    return v + round * Math.round((near - v) / round);
}

const planes = (m) => { if (!m.a.flat || !m.b.flat) throw new TypeError(`mechanism: '${m.name}' (${m.kind}) is between two flat faces`); };
const axes = (m) => { if (!m.a.dir || !m.b.dir || m.a.flat || m.b.flat) throw new TypeError(`mechanism: '${m.name}' (${m.kind}) is between two axes: round faces, round edges, or { origin, axis }`); };
const dirs = (m) => { if (!m.a.dir || !m.b.dir) throw new TypeError(`mechanism: '${m.name}' (${m.kind}) is between two faces or axes that have a direction`); };

/** The kinds: `check` is asked once, `rows` puts the equations of a state. */
export const KINDS = {
    /** Two flat faces in one plane `d` apart: looking at each other, or the same way. */
    coincident: { check: planes, rows(m, R, A, B) { R.parallel(A, B); R.along(A, B, A.dir, m.d); } },
    /** Two axes in one line. */
    concentric: { check: axes, rows(m, R, A, B) { R.parallel(A, B); for (const u of A.sides) R.along(A, B, u, 0); } },
    parallel: { check: dirs, rows(m, R, A, B) { R.parallel(A, B); } },
    /** Two directions at an angle. */
    angle: { check: dirs, rows(m, R, A, B) { R.facing(A.dir, A.body, B.dir, B.body, m.cosine); } },
    /** Two places as one: a ball and its socket. */
    ball: { rows(m, R, A, B) { R.meet(A, B); } },
    /** A place of b on a's flat face, `d` before it. */
    onPlane: { check: (m) => { if (!m.a.flat) throw new TypeError(`mechanism: '${m.name}': the first of onPlane is a flat face`); }, rows(m, R, A, B) { R.along(A, B, A.dir, m.d); } },
    /** A place of b on a's axis. */
    onAxis: { check: (m) => { if (!m.a.dir) throw new TypeError(`mechanism: '${m.name}': the first of onAxis has an axis`); }, rows(m, R, A, B) { for (const u of A.sides) R.along(A, B, u, 0); } },
    /** Two axes in one line, and `d` from one's origin to the other's along it. */
    hinge: { check: axes, rows(m, R, A, B) { R.parallel(A, B); for (const u of A.sides) R.along(A, B, u, 0); R.along(A, B, A.dir, m.d); } },
    /** Slides along a direction without turning. */
    slider: { check: dirs, rows(m, R, A, B) { R.parallel(A, B); const [u, v] = A.sides; R.along(A, B, u, m.u); R.along(A, B, v, m.v); R.facing(u, A.body, turn(R.state.poses[m.b.part].q, m.side), B.body, 0); } },
    /** Held as the two are when it is made. */
    lock: {
        rows(m, R, A, B) {
            R.meet(A, B);
            const a = R.state.poses[m.a.part].q, b = R.state.poses[m.b.part].q;
            const X = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
            for (const [i, k] of [[0, 1], [1, 2], [2, 0]]) R.facing(turn(a, X[i]), A.body, turn(b, m.held[k]), B.body, 0);
        },
    },
    /** A round face rests on a flat one, or two round ones with parallel axes on each other. */
    tangent: {
        check(m) {
            const round = [m.a, m.b].filter((g) => !g.flat);
            if (!round.length || round.some((g) => !(g.radius > 0))) throw new TypeError(`mechanism: '${m.name}': tangent is between a round face and a flat one, or two round ones`);
        },
        rows(m, R, A, B) {
            if (m.a.flat || m.b.flat) {
                const [P, C, r] = m.a.flat ? [A, B, m.b.radius] : [B, A, m.a.radius];
                if (C.dir) R.facing(P.dir, P.body, C.dir, C.body, 0);
                R.along(P, C, P.dir, r);
                return;
            }
            // From axis to axis, square to them.
            const gap = sub(B.at, A.at), n = unit(A.dir ? add(gap, A.dir, -dot(gap, A.dir)) : gap), j = R.row(dot(gap, n) - (m.inside ? Math.abs(m.a.radius - m.b.radius) : m.a.radius + m.b.radius));
            R.put(j, B.body, n, B.at);
            R.put(j, A.body, mul(n, -1), A.at, cross(n, gap));
        },
    },
    /** Two places a length apart: a link that is thought and not drawn. */
    link: {
        rows(m, R, A, B) {
            const gap = sub(B.at, A.at), n = unit(gap), j = R.row(dot(gap, n) - m.d);
            R.put(j, B.body, n, B.at);
            R.put(j, A.body, mul(n, -1), A.at);
        },
    },
    /** One coordinate a function of another: gears, belts, screws, racks and cams. */
    couple: {
        rows(m, R) {
            const { out, by } = m, x = R.state.values[by.name], y = R.state.values[out.name];
            const j = R.row(y - m.f(x), out.kind === 'turn');
            R.rate(j, out, 1);
            R.rate(j, by, -m.slope(x));
        },
    },
    /** A coordinate at a value of its own: what drives the machine. */
    drive: {
        rows(m, R) {
            const j = R.row(R.state.values[m.out.name] - m.want, m.out.kind === 'turn');
            R.rate(j, m.out, 1);
        },
    },
};

/** Puts a mate's equations into the rows. */
export function rowsOf(m, R) {
    if (m.a) KINDS[m.kind].rows(m, R, now(R.state, m.a), now(R.state, m.b));
    else KINDS[m.kind].rows(m, R);
}
