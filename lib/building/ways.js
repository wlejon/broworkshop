// ways.js: where one can go: a floor as small squares, how far each is from what stands in the way, and
// the shortest ways for someone of a width. Escape ways, wheelchairs and the walk through all use it.

import { add, boxOf, chords, dist, sub, unit } from './plane.js';
import { placeOf } from './furnish.js';

const FAR = 1e9;

export class Ground {
    /** A storey in squares of `cell` metres. Walls, stairs and, unless told otherwise, furniture are in the way; doors stand open. */
    constructor(building, n, { cell = 0.1, furniture = true } = {}) {
        const plan = building.plan(n), { lo, size } = boxOf(plan.outline || [[0, 0], [1, 1]]);
        Object.assign(this, { building, plan, n, cell, lo: [lo[0] - cell, lo[1] - cell], w: Math.ceil(size[0] / cell) + 2, h: Math.ceil(size[1] / cell) + 2 });
        this.free = new Uint8Array(this.w * this.h);
        this.room = new Int16Array(this.w * this.h).fill(-1);
        plan.rooms.forEach((r, i) => this.fill([r.ring, ...r.holes], (c) => { this.free[c] = 1; this.room[c] = i; }));
        for (const o of plan.openings) if (o.way) this.fill([this.passage(o)], (c) => { this.free[c] = 1; });
        for (const ring of [...plan.stairs.flatMap((s) => s.stands), ...plan.voids.map((v) => v.ring)]) this.fill([ring], (c) => { this.free[c] = 0; });
        if (furniture) for (const f of plan.storey.furniture) this.fill([placeOf(f)], (c) => { this.free[c] = 0; });
        this.off = clearance(this.free, this.w, this.h);
        for (let c = 0; c < this.off.length; c++) this.off[c] = Math.max(0, (this.off[c] - 0.5) * cell);
    }
    // The gap in the wall, and a little of both sides.
    passage(o) {
        const { edge } = o, a = add(edge.wall.a, edge.dir, o.s0), b = add(edge.wall.a, edge.dir, o.s1), h = edge.half + this.cell * 0.6, n = edge.normal;
        return [add(a, n, -h), add(b, n, -h), add(b, n, h), add(a, n, h)];
    }
    fill(rings, each) {
        for (let j = 0; j < this.h; j++) for (const [a, b] of chords(rings, [this.lo[0], this.lo[1] + (j + 0.5) * this.cell], [1, 0])) for (let i = Math.max(0, Math.ceil(a / this.cell - 0.5)); i < this.w && (i + 0.5) * this.cell < b; i++) each(j * this.w + i);
    }
    place(c) { return [this.lo[0] + (c % this.w + 0.5) * this.cell, this.lo[1] + (Math.floor(c / this.w) + 0.5) * this.cell]; }
    at([x, y]) { const i = Math.floor((x - this.lo[0]) / this.cell), j = Math.floor((y - this.lo[1]) / this.cell); return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i; }
    /** The nearest square to a point that has `clear` metres about it, or -1; `room` (its number) keeps it in one room. */
    near(p, clear = 0, most = 1.5, room = -1) {
        let best = -1, d = most;
        const r = Math.ceil(most / this.cell), i0 = Math.floor((p[0] - this.lo[0]) / this.cell), j0 = Math.floor((p[1] - this.lo[1]) / this.cell);
        for (let j = Math.max(0, j0 - r); j <= Math.min(this.h - 1, j0 + r); j++) for (let i = Math.max(0, i0 - r); i <= Math.min(this.w - 1, i0 + r); i++) {
            const c = j * this.w + i;
            if (!this.free[c] || this.off[c] < clear || (room >= 0 && this.room[c] !== room)) continue;
            const e = dist(this.place(c), p);
            if (e < d) { d = e; best = c; }
        }
        return best;
    }
    /** Ways from squares, each { c, cost }, for who needs `clear` metres to each side: { length, from }, FAR where none leads. */
    ways(sources, clear = 0.25) {
        const { w, h, cell, off, free } = this, length = new Float64Array(w * h).fill(FAR), from = new Int32Array(w * h).fill(-1), heap = new Heap();
        for (const { c, cost = 0 } of sources) if (c >= 0 && cost < length[c]) { length[c] = cost; heap.push(cost, c); }
        while (heap.size) {
            const [d, c] = heap.pop();
            if (d > length[c]) continue;
            const x = c % w, y = (c - x) / w;
            for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
                if (!i && !j) continue;
                const p = x + i, q = y + j, e = q * w + p;
                if (p < 0 || q < 0 || p >= w || q >= h || !free[e] || off[e] < clear) continue;
                if (i && j && (!free[y * w + p] || !free[q * w + x])) continue;
                const to = d + (i && j ? Math.SQRT2 : 1) * cell;
                if (to < length[e] - 1e-9) { length[e] = to; from[e] = c; heap.push(to, e); }
            }
        }
        return { length, from };
    }
    /** The way back from a square to where it began, as points, corners only. */
    line(ways, c) {
        const points = [];
        for (let k = c, guard = this.free.length; k >= 0 && guard-- > 0; k = ways.from[k]) points.push(this.place(k));
        return points.reverse().filter((p, i, l) => { if (i === 0 || i === l.length - 1) return true; const a = unit(sub(p, l[i - 1])), b = unit(sub(l[i + 1], p)); return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) > 1e-6; });
    }
}
export const reached = (length) => length < FAR / 2;

class Heap {
    constructor() { this.keys = []; this.values = []; }
    get size() { return this.keys.length; }
    push(k, v) {
        const { keys, values } = this;
        let i = keys.length;
        keys.push(k); values.push(v);
        while (i) { const p = (i - 1) >> 1; if (keys[p] <= k) break; keys[i] = keys[p]; values[i] = values[p]; i = p; }
        keys[i] = k; values[i] = v;
    }
    pop() {
        const { keys, values } = this, out = [keys[0], values[0]], k = keys.pop(), v = values.pop(), n = keys.length;
        if (!n) return out;
        let i = 0;
        for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && keys[c + 1] < keys[c]) c++; if (keys[c] >= k) break; keys[i] = keys[c]; values[i] = values[c]; i = c; }
        keys[i] = k; values[i] = v;
        return out;
    }
}

// How far each free square is from the nearest that is not, in squares: exact, a line at a time, first down and then across.
function clearance(free, w, h) {
    const f = new Float64Array(free.length), n = Math.max(w, h), line = new Float64Array(n), out = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    const pass = (count, start, step) => {
        for (let q = 0; q < count; q++) line[q] = f[start + q * step];
        let k = 0;
        v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
        for (let q = 1; q < count; q++) {
            let s = (line[q] + q * q - line[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
            while (s <= z[k]) { k--; s = (line[q] + q * q - line[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); }
            v[++k] = q; z[k] = s; z[k + 1] = Infinity;
        }
        k = 0;
        for (let q = 0; q < count; q++) { while (z[k + 1] < q) k++; out[q] = (q - v[k]) ** 2 + line[v[k]]; }
        for (let q = 0; q < count; q++) f[start + q * step] = out[q];
    };
    for (let c = 0; c < f.length; c++) f[c] = free[c] ? 1e12 : 0;
    for (let i = 0; i < w; i++) pass(h, i, w);
    for (let j = 0; j < h; j++) pass(w, j * w, 1);
    for (let c = 0; c < f.length; c++) f[c] = Math.sqrt(f[c]);
    return f;
}

/** The doors that lead out of the ground floor. */
export const exitsOf = (building) => building.plan(0).openings.filter((o) => o.way && o.exterior && o.kind !== 'garage door');

/**
 * How far every place is from a way out, on every floor: [{ ground, ways }], for who needs `clear` metres
 * to each side. The way down a stair counts along its steps; without `stairs` it is the ground floor alone.
 */
export function escape(building, { clear = 0.25, furniture = true, exits = exitsOf(building), cell = 0.1, stairs = true } = {}) {
    const out = [];
    building.storeys.forEach((_, n) => {
        if (n && !stairs) return;
        const ground = new Ground(building, n, { cell, furniture }), sources = [];
        if (!n) for (const o of exits) sources.push({ c: ground.near(o.middle, clear, 0.6), cost: 0 });
        else for (const v of ground.plan.voids) {
            const under = out[n - 1], foot = under.ground.near(add(v.stair.foot, v.stair.out, -0.4), clear, 0.8), top = ground.near(add(v.stair.top, v.stair.head, 0.4), clear, 0.8);
            if (foot >= 0 && top >= 0 && reached(under.ways.length[foot])) sources.push({ c: top, cost: under.ways.length[foot] + v.stair.length + 0.8 });
        }
        out.push({ ground, ways: ground.ways(sources, clear) });
    });
    return out;
}

/** The furthest one has to go from anywhere in each room to a way out: Map of room to metres, Infinity where there is no way. */
export function escapeLengths(building, options) {
    const out = new Map();
    escape(building, options).forEach(({ ground, ways }) => {
        const far = ground.plan.rooms.map(() => 0), some = ground.plan.rooms.map(() => false);
        for (let c = 0; c < ground.room.length; c++) { const r = ground.room[c]; if (r >= 0 && reached(ways.length[c])) { some[r] = true; far[r] = Math.max(far[r], ways.length[c]); } }
        ground.plan.rooms.forEach((r, i) => out.set(r, some[i] ? far[i] : Infinity));
    });
    return out;
}

/** The widest that fits past everything from door to door of a room, to 5 cm: for halls. */
export function passageOf(building, room, widths = [1.5, 1.4, 1.3, 1.2, 1.1, 1, 0.95, 0.9, 0.85, 0.8, 0.7, 0.6]) {
    const ground = new Ground(building, room.storey, { cell: 0.05, furniture: true }), index = ground.plan.rooms.indexOf(room), doors = room.openings.filter((o) => o.way).map((o) => o.middle);
    for (const v of ground.plan.voids) doors.push(add(v.stair.top, v.stair.head, 0.2));
    for (const s of ground.plan.stairs) doors.push(add(s.foot, s.out, -0.2));
    // Those of another room's stair are not its own.
    for (let i = doors.length - 1; i >= 0; i--) if (ground.near(doors[i], 0, 0.6, index) < 0) doors.splice(i, 1);
    if (doors.length < 2) return null;
    for (const w of widths) {
        const clear = w / 2 - 0.026, spots = doors.map((p) => ground.near(p, clear, w / 2 + 0.5, index));
        if (spots.some((c) => c < 0)) continue;
        const { length } = ground.ways([{ c: spots[0] }], clear);
        if (spots.every((c) => reached(length[c]))) return w;
    }
    return widths[widths.length - 1] - 0.1;
}
