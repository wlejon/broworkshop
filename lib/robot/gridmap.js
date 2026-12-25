// lib/robot/gridmap.js — a floor as squares: what a range finder has seen to be
// open or taken, how far it is to what stands there, and ways across.
//
//   const map = new GridMap({ cell: 0.05, lo: [-1, -1], size: [9, 7] });
//   map.see(at, scan);                               // scan: { angles, ranges, most }
//   map.cast([1, 1], 0.3, 8);                        // metres to the first thing in that direction
//   map.way([1, 1], [4, 2], { clear: 0.2 });         // the points of the shortest way, or null
//
// Each square keeps the logarithm of the odds that something stands in it, so
// that what is seen again and again outweighs what was seen once.

import { figure, heatmap, line } from '/lib/figure/index.js';
import { clamp, fail, only } from './common.js';

const HIT = 0.85, MISS = -0.4, SURE = 5, TAKEN = 0.4, OPEN = -0.4, FAR = 1e9;

export class GridMap {
    /** `lo` is the corner of least x and y, `size` the metres each way. */
    constructor(options) {
        only('GridMap', options, ['cell', 'lo', 'size']);
        const { cell = 0.05, lo = [0, 0], size } = options;
        if (!(cell > 0) || !size || !(size[0] > 0 && size[1] > 0)) fail('input', 'GridMap: cell and size are metres, above zero');
        Object.assign(this, { cell, lo: Array.from(lo), w: Math.ceil(size[0] / cell - 1e-9), h: Math.ceil(size[1] / cell - 1e-9) });
        this.odds = new Float32Array(this.w * this.h); this.off = null; this.changed = true;
    }
    /** From something that says of a place whether it is taken: `taken([x, y])`. Nothing in it is unknown. */
    static of(options, taken) { const m = new GridMap(options); for (let c = 0; c < m.odds.length; c++) m.odds[c] = taken(m.place(c)) ? SURE : -SURE; return m; }
    place(c) { return [this.lo[0] + ((c % this.w) + 0.5) * this.cell, this.lo[1] + (Math.floor(c / this.w) + 0.5) * this.cell]; }
    at([x, y]) { const i = Math.floor((x - this.lo[0]) / this.cell), j = Math.floor((y - this.lo[1]) / this.cell); return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i; }
    /** 'open', 'taken' or 'unknown'. */
    kind(p) { const c = this.at(p); return c < 0 ? 'unknown' : this.odds[c] > TAKEN ? 'taken' : this.odds[c] < OPEN ? 'open' : 'unknown'; }
    /** Goes through the squares from a place in a direction, until `each(square, metres to its middle's side)` says true or `most` is reached; gives the metres. */
    walk([x, y], angle, most, each) {
        const { cell, w, h } = this, dx = Math.cos(angle), dy = Math.sin(angle), X = (x - this.lo[0]) / cell, Y = (y - this.lo[1]) / cell, sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1, ex = Math.abs(1 / dx), ey = Math.abs(1 / dy), end = most / cell;
        let i = Math.floor(X), j = Math.floor(Y), tx = (sx > 0 ? i + 1 - X : X - i) * ex, ty = (sy > 0 ? j + 1 - Y : Y - j) * ey, t = 0;
        if (!(tx >= 0)) tx = Infinity;
        if (!(ty >= 0)) ty = Infinity;
        while (t <= end) {
            if (i < 0 || j < 0 || i >= w || j >= h) return most;
            if (each(j * w + i, t * cell)) return t * cell;
            if (tx < ty) { t = tx; tx += ex; i += sx; } else { t = ty; ty += ey; j += sy; }
        }
        return most;
    }
    /** Metres to the first taken square; `most` where none is met. */
    cast(from, angle, most = 10) { const { odds } = this; return this.walk(from, angle, most, (c) => odds[c] > TAKEN); }
    /** Takes in a scan from a place [x, y, heading]: open up to where each beam ended, taken there. */
    see(at, { angles, ranges, most }) {
        const { odds, cell } = this, hits = new Set(), open = new Set();
        for (let k = 0; k < angles.length; k++) {
            const r = ranges[k], hit = r < most, a = at[2] + angles[k];
            if (!(r >= 0)) continue;
            this.walk(at, a, Math.max(0, Math.min(r, most) - cell / 2), (c) => { open.add(c); return false; });
            if (hit) { const c = this.at([at[0] + (r + cell * 0.1) * Math.cos(a), at[1] + (r + cell * 0.1) * Math.sin(a)]); if (c >= 0) hits.add(c); }
        }
        // A square counts once a scan, as taken if any beam ended in it.
        for (const c of open) if (!hits.has(c)) odds[c] = Math.max(-SURE, odds[c] + MISS);
        for (const c of hits) odds[c] = Math.min(SURE, odds[c] + HIT);
        this.changed = true;
        return this;
    }
    /** How far (m) each square's middle is from the nearest taken one's: exact, a line at a time. */
    distances() {
        if (!this.changed && this.off) return this.off;
        const { w, h, odds, cell } = this, f = Float64Array.from(odds, (v) => (v > TAKEN ? 0 : 1e12)), n = Math.max(w, h), row = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
        const pass = (count, start, step) => {
            for (let q = 0; q < count; q++) row[q] = f[start + q * step];
            let k = 0;
            v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
            for (let q = 1; q < count; q++) {
                let s = (row[q] + q * q - row[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
                while (s <= z[k]) { k--; s = (row[q] + q * q - row[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); }
                v[++k] = q; z[k] = s; z[k + 1] = Infinity;
            }
            k = 0;
            for (let q = 0; q < count; q++) { while (z[k + 1] < q) k++; f[start + q * step] = (q - v[k]) ** 2 + row[v[k]]; }
        };
        for (let i = 0; i < w; i++) pass(h, i, w);
        for (let j = 0; j < h; j++) pass(w, j * w, 1);
        this.changed = false;
        return (this.off = Float32Array.from(f, (d) => Math.min(1e3, Math.sqrt(d) * cell)));
    }
    /** The distance at any place, between the squares in proportion, with its slope: [d, by x, by y]; 1 m off the map. */
    offAt(x, y) {
        const D = this.distances(), { w, h, cell } = this, X = (x - this.lo[0]) / cell - 0.5, Y = (y - this.lo[1]) / cell - 0.5, i = Math.floor(X), j = Math.floor(Y);
        if (i < 0 || j < 0 || i + 1 >= w || j + 1 >= h) return [1, 0, 0];
        const u = X - i, v = Y - j, c = j * w + i, a = D[c], b = D[c + 1], d = D[c + w], e = D[c + w + 1];
        return [(1 - v) * (a + u * (b - a)) + v * (d + u * (e - d)), ((1 - v) * (b - a) + v * (e - d)) / cell, ((1 - u) * (d - a) + u * (e - b)) / cell];
    }

    /**
     * The shortest ways from a place over open squares that have `clear` metres about them, as lengths and where each came from. Squares nearer
     * than twice that cost more, so that ways keep to the middle. Unknown squares are closed unless `unknown`.
     */
    ways(from, { clear = 0.2, unknown = false } = {}) {
        const { w, h, odds, cell } = this, D = this.distances(), length = new Float64Array(w * h).fill(FAR), back = new Int32Array(w * h).fill(-1), heap = [], start = this.at(from);
        const free = (c) => D[c] >= clear && (unknown ? odds[c] <= TAKEN : odds[c] < OPEN);
        const push = (k, c) => { let i = heap.length; heap.push(null); while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= k) break; heap[i] = heap[p]; i = p; } heap[i] = [k, c]; };
        const pop = () => { const top = heap[0], l = heap.pop(), n = heap.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= l[0]) break; heap[i] = heap[c]; i = c; } heap[i] = l; } return top; };
        if (start >= 0) { length[start] = 0; push(0, start); }
        while (heap.length) {
            const [d, c] = pop();
            if (d > length[c]) continue;
            const x = c % w, y = (c - x) / w;
            // Where one stands too near to something, one may still go away from it.
            const tight = D[c] < clear;
            for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
                const p = x + i, q = y + j, e = q * w + p;
                if ((!i && !j) || p < 0 || q < 0 || p >= w || q >= h || !(free(e) || (tight && D[e] > D[c] && odds[e] < OPEN))) continue;
                const to = d + (i && j ? Math.SQRT2 : 1) * cell * (1 + 2 * clamp(2 - D[e] / clear, 0, 1));
                if (to < length[e] - 1e-9) { length[e] = to; back[e] = c; push(to, e); }
            }
        }
        return { length, back, reached: (c) => length[c] < FAR / 2 };
    }
    /** The way to a square from what `ways` gave: its middles, thinned to every third. */
    line(ways, c) { const out = []; for (let k = c; k >= 0; k = ways.back[k]) out.push(this.place(k)); out.reverse(); return out.filter((_, i) => i % 3 === 0 || i === out.length - 1); }
    /** The shortest way between two places: its points from one to the other, or null. */
    way(from, to, options) {
        const W = this.ways(from, options), c = this.at(to);
        if (c < 0 || !W.reached(c)) return null;
        const l = this.line(W, c); l[0] = Array.from(from).slice(0, 2); l[l.length - 1] = Array.from(to).slice(0, 2);
        return l.length > 1 ? l : [l[0], l[0]];
    }
    /** Open squares that border on unknown ones, in groups that hang together: [{ size, squares, middle }], the largest first. */
    edges(least = 4) {
        const { w, h, odds } = this, edge = new Uint8Array(w * h), out = [], unseen = (c) => odds[c] >= OPEN && odds[c] <= TAKEN;
        for (let y = 1; y + 1 < h; y++) for (let x = 1; x + 1 < w; x++) { const c = y * w + x; if (odds[c] < OPEN && (unseen(c - 1) || unseen(c + 1) || unseen(c - w) || unseen(c + w))) edge[c] = 1; }
        for (let c = 0; c < edge.length; c++) {
            if (edge[c] !== 1) continue;
            const squares = [c]; edge[c] = 2;
            for (let k = 0; k < squares.length; k++) for (const d of [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1]) { const e = squares[k] + d; if (edge[e] === 1) { edge[e] = 2; squares.push(e); } }
            if (squares.length < least) continue;
            const m = squares.reduce((s, e) => { const p = this.place(e); return [s[0] + p[0] / squares.length, s[1] + p[1] / squares.length]; }, [0, 0]);
            out.push({ size: squares.length, squares, middle: m });
        }
        return out.sort((a, b) => b.size - a.size);
    }
    /** How many square metres are known to be open, and taken. */
    get known() { let open = 0, taken = 0; for (const v of this.odds) if (v < OPEN) open++; else if (v > TAKEN) taken++; return { open: open * this.cell ** 2, taken: taken * this.cell ** 2 }; }
    /** The map drawn, with ways over it: `lines` of { name, points }. */
    figure({ lines = [], ...options } = {}) {
        const { w, h, odds } = this, v = new Float64Array(w * h);
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) v[(h - 1 - j) * w + i] = 1 / (1 + Math.exp(-odds[j * w + i]));
        const x = [this.lo[0], this.lo[0] + w * this.cell], y = [this.lo[1], this.lo[1] + h * this.cell], colours = ['#d1495b', '#00798c', '#edae49', '#66a182'];
        return figure([], { title: 'The map', equal: true, width: 760, height: 560, x: { label: 'x (m)' }, y: { label: 'y (m)' }, color: { label: 'Chance that it is taken', scheme: 'greys', domain: [0, 1] }, marks: [heatmap({ values: v, width: w, height: h, x, y, xLabel: 'x (m)', yLabel: 'y (m)', label: 'Chance that it is taken' }), ...lines.map((l, i) => line(l.points.map((p) => ({ x: p[0], y: p[1] })), { x: 'x', y: 'y', sort: false, color: l.color || colours[i % 4], width: 1.6 }))], ...options });
    }
}

/** What a range finder with `count` beams all round reads in a map from [x, y, heading]: { angles, ranges, most }. `noise` metres, with a lib/frame Random. */
export function scanOf(map, at, { count = 180, most = 6, noise = 0, random = null, span = 2 * Math.PI } = {}) {
    const angles = new Float64Array(count), ranges = new Float64Array(count);
    for (let k = 0; k < count; k++) { angles[k] = -span / 2 + (span * k) / count; const r = map.cast(at, at[2] + angles[k], most); ranges[k] = r >= most ? most : clamp(r + (noise && random ? noise * random.normal() : 0), 0, most * 0.999); }
    return { angles, ranges, most };
}

/** How likely a scan is from a place: every beam's end is held against the distance to what is there. `log(at, scan)` is up to a constant. */
export class Beam {
    /** `sigma` (m) is how far an end may be off; `wild` the share of beams that end anywhere; `every` uses each so-manieth beam. */
    constructor(map, { sigma = 0.1, wild = 0.05, every = 4 } = {}) { Object.assign(this, { map, sigma, wild, every }); }
    log(at, scan) {
        const { map, sigma, wild, every } = this, k = 1 / (2 * sigma * sigma);
        let s = 0;
        for (let i = 0; i < scan.angles.length; i += every) {
            const r = scan.ranges[i], a = at[2] + scan.angles[i];
            if (r >= scan.most) continue;
            const [d] = map.offAt(at[0] + r * Math.cos(a), at[1] + r * Math.sin(a));
            s += Math.log((1 - wild) * Math.exp(-d * d * k) + wild);
        }
        return s;
    }
}
