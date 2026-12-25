// lib/place/ways.js: streets and paths as short pieces that meet at nodes; the nearest piece
// to a point; and the least time from some points to everywhere.
//
// bro.geo.network finds routes over whole countries, but takes as long uphill as downhill.
// Here each piece has its own time each way, and what is known about it.

import { walkingSpeed } from '/lib/journey/profile.js';

const LONG = 60, CELL = 60;       // metres of a piece at most, and of a square of the index
export const PATHS = /^(footway|path|pedestrian|steps|cycleway|bridleway|track|corridor)$/;
const OF_CARS = /^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|road|busway)(_link)?$/;

// Usual speeds in towns (km/h), vehicles in a day, and lorries among them in percent.
const USUAL = { motorway: [110, 40000, 15], trunk: [80, 18000, 12], primary: [50, 12000, 8], secondary: [50, 6000, 6], tertiary: [50, 2500, 4], unclassified: [50, 800, 3], residential: [30, 400, 2], living_street: [10, 150, 1], service: [15, 100, 2], road: [50, 800, 3], busway: [40, 200, 100] };
const TOLD = { walk: 7, none: 130, urban: 50, rural: 90, trunk: 100, motorway: 120, living_street: 10 };

const number = (v) => { const n = typeof v === 'number' ? v : parseFloat(v); return Number.isFinite(n) ? n : NaN; };
export function speedOf(p) {
    const n = number(p.maxspeed);
    if (n === n) return /mph/.test(String(p.maxspeed)) ? n * 1.609 : n;
    return TOLD[String(p.maxspeed || '').split(':').pop()] || (USUAL[baseOf(p.highway)] || [0])[0];
}
export const baseOf = (highway) => String(highway || '').replace(/_link$/, '');
const trafficOf = (p) => { for (const k of ['traffic', 'aadt', 'AADT', 'dtv']) { const n = number(p[k]); if (n >= 0) return [n, true]; } return [(USUAL[baseOf(p.highway)] || [0, 0])[1], false]; };
const inclineOf = (p) => { const s = String(p.incline ?? ''), n = parseFloat(s); return Number.isFinite(n) ? (/°/.test(s) ? Math.tan(n * Math.PI / 180) : n / 100) : NaN; };

class Heap {
    #v = [];
    #i = [];
    get length() { return this.#v.length; }
    push(value, item) {
        const v = this.#v, ids = this.#i;
        let k = v.length;
        v.push(value);
        ids.push(item);
        while (k) {
            const up = (k - 1) >> 1;
            if (v[up] <= value) break;
            v[k] = v[up];
            ids[k] = ids[up];
            k = up;
        }
        v[k] = value;
        ids[k] = item;
    }
    pop() {
        const v = this.#v, ids = this.#i, out = [v[0], ids[0]], value = v.pop(), item = ids.pop(), n = v.length;
        if (!n) return out;
        let k = 0;
        for (;;) {
            let c = 2 * k + 1;
            if (c >= n) break;
            if (c + 1 < n && v[c + 1] < v[c]) c++;
            if (v[c] >= value) break;
            v[k] = v[c];
            ids[k] = ids[c];
            k = c;
        }
        v[k] = value;
        ids[k] = item;
        return out;
    }
}

export class Ways {
    /** `layer` has lines with `highway`; `surface` is the place's. `fine` is the least metres between known heights. */
    constructor(layer, surface, { fine = 10 } = {}) {
        this.surface = surface;
        this.pieces = [];
        this.nodes = [];       // { i, x, y, pieces }
        this.over = Math.max(20, fine);
        const { xy, parts, features, kinds } = layer.arrays(), used = new Map(), lines = [];
        const keyOf = (v) => `${Math.round(xy[v * 2] * 1e7)},${Math.round(xy[v * 2 + 1] * 1e7)}`;
        for (let f = 0; f < layer.length; f++) {
            const p = layer.properties(f);
            if (!p.highway || !(PATHS.test(p.highway) || OF_CARS.test(p.highway))) continue;
            for (let r = features[f]; r < features[f + 1]; r++) {
                if (kinds[r] !== 1 || parts[r + 1] - parts[r] < 2) continue;
                lines.push([p, parts[r], parts[r + 1]]);
                for (let v = parts[r]; v < parts[r + 1]; v++) {
                    const k = keyOf(v), end = v === parts[r] || v === parts[r + 1] - 1;
                    used.set(k, (used.get(k) || 0) + (end ? 2 : 1));
                }
            }
        }
        const known = new Map();
        const node = (key, x, y) => {
            let n = key === null ? undefined : known.get(key);
            if (n === undefined) {
                n = this.nodes.length;
                this.nodes.push({ i: n, x, y, pieces: [] });
                if (key !== null) known.set(key, n);
            }
            return n;
        };
        for (const [p, from, to] of lines) {
            let run = [], start = -1;
            for (let v = from; v < to; v++) {
                const [x, y] = surface.xy([xy[v * 2], xy[v * 2 + 1]]), key = keyOf(v);
                run.push([x, y]);
                if (used.get(key) < 2) continue;
                const end = node(key, x, y);
                if (run.length > 1 && run.some(([a, b]) => surface.within(a, b))) this.#add(p, run, start, end, node);
                run = [[x, y]];
                start = end;
            }
        }
        this.squares = new Map();
        for (const s of this.pieces) {
            const [x0, y0, x1, y1] = s.box;
            for (let c = Math.floor(x0 / CELL); c <= Math.floor(x1 / CELL); c++) for (let r = Math.floor(y0 / CELL); r <= Math.floor(y1 / CELL); r++) {
                const k = c * 100003 + r, list = this.squares.get(k);
                if (list) list.push(s.i);
                else this.squares.set(k, [s.i]);
            }
        }
        this.reached = this.pieces.reduce((b, s) => [Math.min(b[0], s.box[0]), Math.min(b[1], s.box[1]), Math.max(b[2], s.box[2]), Math.max(b[3], s.box[3])], [Infinity, Infinity, -Infinity, -Infinity]);
    }

    // A run from node to node, in pieces that are not too long.
    #add(p, run, start, end, node) {
        const along = [0];
        for (let i = 1; i < run.length; i++) along.push(along[i - 1] + Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]));
        const whole = along[along.length - 1], n = Math.max(1, Math.ceil(whole / LONG));
        if (!(whole > 0)) return;
        let a = start;
        for (let k = 0; k < n; k++) {
            const xy = cut(run, along, whole * k / n, whole * (k + 1) / n), last = xy[xy.length - 1], b = k === n - 1 ? end : node(null, last[0], last[1]);
            this.#piece(p, xy, whole / n, a, b);
            a = b;
        }
    }
    #piece(p, xy, metres, a, b) {
        const highway = p.highway, base = baseOf(highway), i = this.pieces.length, [mx, my] = pointOn(xy, metres / 2), first = xy[0], last = xy[xy.length - 1];
        const straight = Math.hypot(last[0] - first[0], last[1] - first[1]) || 1, dx = (last[0] - first[0]) / straight, dy = (last[1] - first[1]) / straight, d = this.over / 2;
        const told = inclineOf(p), bridge = p.bridge && p.bridge !== 'no' || p.tunnel && p.tunnel !== 'no';
        // Over no less than the heights are apart, so that no slope is made up between two of them.
        const slope = told === told ? told : bridge ? 0 : (this.surface.height(mx + dx * d, my + dy * d) - this.surface.height(mx - dx * d, my - dy * d)) / this.over;
        const steps = highway === 'steps', [traffic, counted] = trafficOf(p), flat = steps ? 2.5 : 5, s = steps ? 0 : slope;
        const xs = xy.map((q) => q[0]), ys = xy.map((q) => q[1]);
        this.pieces.push({
            i, a, b, xy, metres, x: mx, y: my, dx, dy, slope, steps, p, highway, base, name: p.name || '', cars: OF_CARS.test(highway), covered: !!(p.tunnel && p.tunnel !== 'no' || p.covered === 'yes'),
            speed: OF_CARS.test(highway) ? speedOf(p) : 0, traffic: OF_CARS.test(highway) ? traffic : 0, counted, lorries: number(p.lorries) >= 0 ? number(p.lorries) : (USUAL[base] || [0, 0, 0])[2],
            there: metres * 3.6 / walkingSpeed(s, flat), back: metres * 3.6 / walkingSpeed(-s, flat),
            box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
        });
        this.nodes[a].pieces.push(i);
        if (a !== b) this.nodes[b].pieces.push(i);
    }

    /** The pieces whose boxes are within so many metres of a point. */
    about(x, y, metres) {
        const out = new Set();
        for (let c = Math.floor((x - metres) / CELL); c <= Math.floor((x + metres) / CELL); c++) {
            for (let r = Math.floor((y - metres) / CELL); r <= Math.floor((y + metres) / CELL); r++) for (const i of this.squares.get(c * 100003 + r) || []) out.add(i);
        }
        return [...out].map((i) => this.pieces[i]).filter((s) => s.box[0] <= x + metres && s.box[2] >= x - metres && s.box[1] <= y + metres && s.box[3] >= y - metres);
    }
    /** The nearest point on a piece that `which` allows: { piece, t (0 to 1 along it), metres, x, y }, or null. */
    near(x, y, { within = 300, which } = {}) {
        for (let r = Math.min(CELL, within); ; r = Math.min(within, r * 2)) {
            let best = null;
            for (const piece of this.about(x, y, r)) {
                if (which && !which(piece)) continue;
                const q = nearestOn(piece, x, y);
                if (!best || q.metres < best.metres) best = { piece, ...q };
            }
            if (best && best.metres <= r) return best;
            if (r >= within) return null;
        }
    }

    /**
     * The least cost from places on the ways (as `near` gives them) to all nodes, or with `back`
     * from all nodes to them. `cost(piece, forward)` is that of a whole piece, Infinity where
     * it is closed. Gives { value, via, root }: by node the cost, the piece it was come by
     * and which of the places it belongs to.
     */
    search(places, cost, { back = false, limit = Infinity } = {}) {
        const { nodes, pieces } = this, n = nodes.length, value = new Float64Array(n).fill(Infinity), via = new Int32Array(n).fill(-1), root = new Int32Array(n).fill(-1), heap = new Heap(), on = new Map();
        const reach = (node, v, piece, k) => {
            if (!(v < value[node]) || v > limit) return;
            value[node] = v;
            via[node] = piece;
            root[node] = k;
            heap.push(v, node);
        };
        places.forEach((s, k) => {
            if (!s) return;
            const { piece, t } = s;
            if (!on.has(piece.i)) on.set(piece.i, []);
            on.get(piece.i).push({ t, k });
            reach(piece.a, part(cost(piece, back), t), -1, k);
            reach(piece.b, part(cost(piece, !back), 1 - t), -1, k);
        });
        while (heap.length) {
            const [v, u] = heap.pop();
            if (v > value[u]) continue;
            for (const i of nodes[u].pieces) {
                const s = pieces[i], out = s.a === u;
                if (s.a !== s.b) reach(out ? s.b : s.a, v + cost(s, back ? !out : out), i, root[u]);
            }
        }
        return { value, via, root, on, cost, back };
    }
    /** The cost at a place on the ways: { value, node, root }; `node` is -1 when both are on one piece. */
    valueAt(found, s) {
        const { piece, t } = s, { value, root, cost, back } = found, out = { value: Infinity, node: -1, root: -1 };
        const take = (v, node, r) => { if (v < out.value) out.value = v, out.node = node, out.root = r; };
        take(value[piece.a] + part(cost(piece, !back), t), piece.a, root[piece.a]);
        take(value[piece.b] + part(cost(piece, back), 1 - t), piece.b, root[piece.b]);
        for (const o of found.on.get(piece.i) || []) take(part(cost(piece, back ? o.t > t : t > o.t), Math.abs(t - o.t)), -1, o.k);
        return out;
    }
    /** The pieces from a place to the one it belongs to, the nearest to it first: [{ piece, from, to }], where `from` and `to` are nodes. */
    trace(found, node) {
        const out = [];
        while (node >= 0 && found.via[node] >= 0) {
            const piece = this.pieces[found.via[node]], next = piece.a === node ? piece.b : piece.a;
            out.push({ piece, from: node, to: next });
            node = next;
        }
        return { pieces: out, end: node };
    }
    /** The way of the least cost between two places on the ways, or null: { value, metres, xy, pieces: [{ piece, forward, share }] }. */
    route(from, to, cost) {
        const found = this.search([from], cost), at = this.valueAt(found, to), xy = [], pieces = [];
        if (at.value === Infinity) return null;
        const go = (piece, t0, t1) => {
            const list = t0 <= t1 ? cutPiece(piece, t0, t1) : cutPiece(piece, t1, t0).reverse();
            for (const q of list) if (!xy.length || Math.hypot(q[0] - xy[xy.length - 1][0], q[1] - xy[xy.length - 1][1]) > 0.01) xy.push(q);
            if (Math.abs(t1 - t0) > 1e-9) pieces.push({ piece, forward: t1 > t0, share: Math.abs(t1 - t0) });
        };
        if (at.node < 0) go(from.piece, from.t, to.t);
        else {
            const { pieces: back, end } = this.trace(found, at.node);
            go(from.piece, from.t, end === from.piece.a && (end !== from.piece.b || from.t < 0.5) ? 0 : 1);
            for (const s of back.reverse()) go(s.piece, s.to === s.piece.a ? 0 : 1, s.to === s.piece.a ? 1 : 0);
            go(to.piece, at.node === to.piece.a ? 0 : 1, to.t);
        }
        return { value: at.value, metres: pieces.reduce((m, s) => m + s.piece.metres * s.share, 0), xy, pieces };
    }
}

const part = (whole, t) => (t <= 1e-9 ? 0 : whole * t);

export function pointOn(xy, metres) {
    let left = metres;
    for (let i = 1; i < xy.length; i++) {
        const [ax, ay] = xy[i - 1], [bx, by] = xy[i], d = Math.hypot(bx - ax, by - ay);
        if (left <= d || i === xy.length - 1) { const f = d ? Math.min(1, left / d) : 0; return [ax + (bx - ax) * f, ay + (by - ay) * f]; }
        left -= d;
    }
    return xy[0];
}
function cut(xy, along, from, to) {
    const out = [pointOn(xy, from)];
    for (let i = 0; i < xy.length; i++) if (along[i] > from + 1e-6 && along[i] < to - 1e-6) out.push(xy[i]);
    out.push(pointOn(xy, to));
    return out;
}
export function cutPiece({ xy, metres }, t0, t1) {
    const along = [0];
    for (let i = 1; i < xy.length; i++) along.push(along[i - 1] + Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]));
    return cut(xy, along, metres * t0, metres * t1);
}
export function nearestOn({ xy, metres }, x, y) {
    let best = null, before = 0;
    for (let i = 1; i < xy.length; i++) {
        const [ax, ay] = xy[i - 1], dx = xy[i][0] - ax, dy = xy[i][1] - ay, d2 = dx * dx + dy * dy, f = d2 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / d2)) : 0;
        const px = ax + dx * f, py = ay + dy * f, m = Math.hypot(px - x, py - y), d = Math.sqrt(d2);
        if (!best || m < best.metres) best = { metres: m, x: px, y: py, t: metres ? Math.min(1, (before + d * f) / metres) : 0 };
        before += d;
    }
    return best;
}
