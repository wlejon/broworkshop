// lib/diagram/route.js — ways for edges between things that already stand
// somewhere: round every node, square or taut. For the force, stress and
// packed layouts, for nodes moved by hand, and for edges into groups that run
// another way than what is round them.

import { around, dist, grow, inside, lengthOf, mid, through, tidy } from "./geometry.js";
import { rowAt } from "./shapes.js";
import { sideOf } from "./model.js";

const OUT = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] };

/** A binary heap of [cost, value]. */
class Heap {
    constructor() { this.k = []; this.v = []; }
    get size() { return this.k.length; }
    push(key, val) {
        const { k, v } = this;
        let i = k.length;
        k.push(key); v.push(val);
        while (i) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
        k[i] = key; v[i] = val;
    }
    pop() {
        const { k, v } = this, top = v[0], key = k.pop(), val = v.pop(), n = k.length;
        if (n) {
            let i = 0;
            for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= key) break; k[i] = k[c]; v[i] = v[c]; i = c; }
            k[i] = key; v[i] = val;
        }
        return top;
    }
}

/**
 * Finds ways one after another, each keeping off those before it. `things` are
 * the boxes nothing may run through, `{ id, x, y, w, h }`; `areas` are groups, which
 * an edge that has no end in them goes round when it is not far.
 */
export class Router {
    constructor(things, areas = [], { routing = 'ortho', margin = 14 } = {}) {
        this.things = things; this.areas = areas; this.titles = areas.filter((g) => g.title).map((g) => grow(g.title, 2)); this.routing = routing; this.margin = margin;
        this.laid = []; this.used = new Map();
    }
    /** Counts a way that is already there as taken. */
    keep(pts) { for (let i = 1; i < pts.length; i++) this.laid.push([pts[i - 1], pts[i]]); }

    /** The way of an edge from box a to box b, as points. `inA` says which areas hold an end. */
    way(e, a, b, holds = () => false) {
        const pts = this.routing === 'ortho' ? this.square(e, a, b, holds) : this.taut(e, a, b);
        this.keep(pts);
        return pts;
    }

    // --- square ---------------------------------------------------------------------------------

    /** Where an edge may meet a box: [x, y, side, cost]. */
    ports(box, port, shape) {
        const row = shape && port != null ? rowAt(shape, port) : null, side = port != null ? sideOf(port) : null, out = [];
        if (row != null) return [[box.x, box.y + row, 'left', 0], [box.x + box.w, box.y + row, 'right', 0]];
        for (const s of side ? [side] : ['top', 'right', 'bottom', 'left']) {
            const flat = s === 'top' || s === 'bottom', span = flat ? box.w : box.h, narrow = shape && !['box', 'rect', 'table', 'pill', 'subroutine', 'note'].includes(shape.shape);
            for (const off of [0, -14, 14, -28, 28]) {
                if (off && Math.abs(off) > span * (narrow ? 0.16 : 0.5) - 6) continue;
                const x = flat ? box.x + box.w / 2 + off : s === 'left' ? box.x : box.x + box.w, y = flat ? (s === 'top' ? box.y : box.y + box.h) : box.y + box.h / 2 + off;
                out.push([x, y, s, Math.abs(off) * 0.4 + (this.used.get(`${Math.round(x)},${Math.round(y)}`) || 0) * 260]);
            }
        }
        return out;
    }

    square(e, a, b, holds) {
        const from = this.ports(a, e.fromPort, a.n), to = this.ports(b, e.toPort, b.n);
        // The first step out of a node, which the search does not see, may lead through a title as well.
        for (const p of [...from, ...to]) if (this.titles.some((g) => through([p[0], p[1]], [p[0] + OUT[p[2]][0] * this.margin, p[1] + OUT[p[2]][1] * this.margin], g) > 0.01)) p[3] += 400;
        let pts = null;
        for (const m of [this.margin, 7, 3]) { pts = this.search(from, to, a, b, m, holds); if (pts) break; }
        if (!pts) {
            // Boxed in: across the middle, and check() will say what it runs through.
            const [p, q] = [mid(a), mid(b)];
            pts = tidy([p, [p[0], q[1]], q]);
            return trim(pts, a, b);
        }
        for (const p of [pts[0], pts[pts.length - 1]]) { const k = `${Math.round(p[0])},${Math.round(p[1])}`; this.used.set(k, (this.used.get(k) || 0) + 1); }
        return pts;
    }

    search(from, to, a, b, m, holds) {
        const zone = grow(around([a, b]), 260), near = this.things.filter((t) => t.x < zone.x + zone.w && t.y < zone.y + zone.h && t.x + t.w > zone.x && t.y + t.h > zone.y), walls = near.map((t) => grow(t, m - 1)), foreign = this.areas.filter((g) => !holds(g));
        for (const own of [a, b]) if (!near.some((t) => t.id === own.id)) walls.push(grow(own, m - 1));
        const xs = [], ys = [], stub = ([x, y, s]) => [x + OUT[s][0] * m, y + OUT[s][1] * m];
        for (const t of [...near, a, b, ...foreign]) { xs.push(t.x - m, t.x + t.w + m, t.x - m - 10, t.x + t.w + m + 10); ys.push(t.y - m, t.y + t.h + m, t.y - m - 10, t.y + t.h + m + 10); }
        for (const p of [...from, ...to]) { const [x, y] = stub(p); xs.push(x); ys.push(y); }
        for (const t of this.titles) if (t.x < zone.x + zone.w && t.y < zone.y + zone.h && t.x + t.w > zone.x && t.y + t.h > zone.y) { xs.push(t.x - 5, t.x + t.w + 5); ys.push(t.y - 5, t.y + t.h + 5); }
        const X = unique(xs), Y = unique(ys), nx = X.length, ny = Y.length, find = (v, q) => { let lo = 0, hi = v.length - 1; while (lo < hi) { const c = (lo + hi) >> 1; if (v[c] < q - 0.03) lo = c + 1; else hi = c; } return lo; };
        const cost = new Float64Array(nx * ny * 4).fill(Infinity), prev = new Int32Array(nx * ny * 4).fill(-1), done = new Uint8Array(nx * ny * 4), steps = new Map(), heap = new Heap();
        const goals = to.map((p) => { const [x, y] = stub(p); return { x, y, ix: find(X, x), iy: find(Y, y), p, dir: { top: 2, bottom: 0, left: 1, right: 3 }[p[2]] }; }).filter((g) => !walls.some((w) => strictly(w, g.x, g.y)));
        const starts = from.map((p) => { const [x, y] = stub(p); return { x, y, ix: find(X, x), iy: find(Y, y), p, dir: { top: 0, right: 1, bottom: 2, left: 3 }[p[2]] }; }).filter((g) => !walls.some((w) => strictly(w, g.x, g.y)));
        if (!goals.length || !starts.length) return null;
        const guess = (x, y) => { let least = Infinity; for (const g of goals) least = Math.min(least, Math.abs(g.x - x) + Math.abs(g.y - y) + g.p[3]); return least; };
        const atGoal = new Map(), began = new Map();
        for (const g of goals) { const k = g.iy * nx + g.ix; if (!atGoal.has(k)) atGoal.set(k, []); atGoal.get(k).push(g); }
        for (const s of starts) { const k = (s.iy * nx + s.ix) * 4 + s.dir; if (s.p[3] < cost[k]) { cost[k] = s.p[3]; began.set(k, s); heap.push(cost[k] + guess(s.x, s.y), k); } }
        const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
        // What a step from one crossing of the grid to the next costs beyond its bends.
        const step = (ix, iy, d) => {
            const jx = ix + DX[d], jy = iy + DY[d];
            if (jx < 0 || jy < 0 || jx >= nx || jy >= ny) return Infinity;
            const key = (Math.min(iy, jy) * nx + Math.min(ix, jx)) * 2 + (d & 1);
            let c = steps.get(key);
            if (c !== undefined) return c;
            const p = [X[ix], Y[iy]], q = [X[jx], Y[jy]], l = dist(p, q);
            c = l;
            if (walls.some((w) => through(p, q, w) > 0.01)) c = Infinity;
            else {
                for (const g of foreign) c += through(p, q, g) * 1.5;
                // Through a group's title only where there is no other way.
                for (const g of this.titles) if (through(p, q, g) > 0.01) c += 400;
                for (const [u, v] of this.laid) c += met(p, q, u, v);
            }
            steps.set(key, c);
            return c;
        };
        let last = null, bestEnd = Infinity;
        while (heap.size) {
            const k = heap.pop();
            if (done[k]) continue;
            done[k] = 1;
            const d = k & 3, at = k >> 2, ix = at % nx, iy = (at - ix) / nx;
            if (cost[k] >= bestEnd) break;
            for (const g of atGoal.get(at) || []) { if (g.dir === ((d + 2) & 3)) continue; const c = cost[k] + (g.dir === d ? 0 : 45) + g.p[3]; if (c < bestEnd) { bestEnd = c; last = [k, g]; } }
            for (let t = 0; t < 4; t++) {
                if (t === ((d + 2) & 3)) continue;
                const s = step(ix, iy, t);
                if (s === Infinity) continue;
                const n = ((iy + DY[t]) * nx + ix + DX[t]) * 4 + t, c = cost[k] + s + (t === d ? 0 : 45);
                if (c < cost[n] - 1e-9 && !done[n]) { cost[n] = c; prev[n] = k; heap.push(c + guess(X[ix + DX[t]], Y[iy + DY[t]]), n); }
            }
        }
        if (!last) return null;
        const pts = [[last[1].p[0], last[1].p[1]]];
        let k = last[0];
        for (;;) { const at = k >> 2, ix = at % nx; pts.push([X[ix], Y[(at - ix) / nx]]); if (prev[k] < 0) break; k = prev[k]; }
        const s = began.get(k);
        pts.push([s.p[0], s.p[1]]);
        return tidy(pts.reverse());
    }

    // --- taut -----------------------------------------------------------------------------------

    /** Straight, or as a string pulled tight round what is between. */
    taut(e, a, b) {
        const end = (box, port, other) => { if (port == null) return null; const ps = this.ports(box, port, box.n); return ps.sort((p, q) => dist(p, other) - dist(q, other))[0]; };
        const pa = end(a, e.fromPort, mid(b)), pb = end(b, e.toPort, mid(a)), m = this.margin - 4, p = pa ? [pa[0] + OUT[pa[2]][0] * m, pa[1] + OUT[pa[2]][1] * m] : mid(a), q = pb ? [pb[0] + OUT[pb[2]][0] * m, pb[1] + OUT[pb[2]][1] * m] : mid(b);
        const others = [...this.things, ...this.titles].filter((t) => t.id !== a.id && t.id !== b.id && !(inside(t, ...p) || inside(t, ...q)) && !(a.group && inside(a, ...mid(t))) && !(b.group && inside(b, ...mid(t))));
        let path = [p, q];
        const near = new Set();
        for (let round = 0; round < 10; round++) {
            const hit = others.filter((t) => !near.has(t) && path.some((v, i) => i && through(path[i - 1], v, grow(t, 4)) > 0));
            if (!hit.length) break;
            hit.forEach((t) => near.add(t));
            path = shortest(p, q, [...near], m) || [p, q];
        }
        if (pa) path.unshift([pa[0], pa[1]]);
        if (pb) path.push([pb[0], pb[1]]);
        return trim(path, pa ? null : a, pb ? null : b);
    }
}

const strictly = (b, x, y) => x > b.x + 0.01 && y > b.y + 0.01 && x < b.x + b.w - 0.01 && y < b.y + b.h - 0.01;

/** What meeting a way already laid costs: little for crossing it, much for lying on it. */
function met(p, q, u, v) {
    const flat = Math.abs(p[1] - q[1]) < 0.01, alongX = Math.abs(u[1] - v[1]) < 0.01, alongY = Math.abs(u[0] - v[0]) < 0.01;
    const [a, b] = flat ? [0, 1] : [1, 0], lo = Math.min(p[a], q[a]), hi = Math.max(p[a], q[a]);
    if (flat ? alongX : alongY) {
        if (Math.abs(u[b] - p[b]) >= 7) return 0;
        const over = Math.min(hi, Math.max(u[a], v[a])) - Math.max(lo, Math.min(u[a], v[a]));
        return over > 0.5 ? 60 + over * 6 : 0;
    }
    // Only the step's far end counts, so that a line crossed on a grid point is not counted twice.
    const t = (p[b] - u[b]) / (v[b] - u[b] || 1e-9), at = u[a] + (v[a] - u[a]) * t;
    return t >= 0 && t <= 1 && at > lo && at <= hi ? 30 : 0;
}

function unique(v) {
    v.sort((a, b) => a - b);
    return v.filter((x, i) => !i || x - v[i - 1] > 0.02);
}

/** The shortest way from p to q past the corners of boxes. */
function shortest(p, q, boxes, m) {
    const walls = boxes.map((b) => grow(b, m - 1)), pts = [p, q];
    for (const b of boxes) { const g = grow(b, m); for (const c of [[g.x, g.y], [g.x + g.w, g.y], [g.x + g.w, g.y + g.h], [g.x, g.y + g.h]]) if (!walls.some((w) => strictly(w, ...c))) pts.push(c); }
    const n = pts.length, d = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    d[0] = 0;
    for (;;) {
        let u = -1;
        for (let i = 0; i < n; i++) if (!done[i] && d[i] < Infinity && (u < 0 || d[i] < d[u])) u = i;
        if (u < 0) return null;
        if (u === 1) break;
        done[u] = 1;
        for (let v = 0; v < n; v++) {
            if (done[v] || v === u) continue;
            const c = d[u] + dist(pts[u], pts[v]) + 8;
            if (c < d[v] && !walls.some((w) => through(pts[u], pts[v], w) > 0.01)) { d[v] = c; prev[v] = u; }
        }
    }
    const out = [];
    for (let v = 1; v >= 0; v = prev[v]) out.push(pts[v]);
    return out.reverse();
}

/** A way between two middles without what lies inside the two boxes; null for an end already at its border. */
function trim(pts, a, b) {
    const cut = (list, box) => {
        if (!box) return list;
        let i = 0;
        while (i + 2 < list.length && inside(box, ...list[i + 1])) i++;
        const [p, q] = [list[i], list[i + 1]], l = dist(p, q), t = l ? Math.min(0.98, through(p, q, box) / l) : 0;
        return [[p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], ...list.slice(i + 1)];
    };
    const one = cut(pts, a), two = cut(one.slice().reverse(), b).reverse();
    return lengthOf(two) > 0.5 ? two : [pts[0], pts[pts.length - 1]];
}
