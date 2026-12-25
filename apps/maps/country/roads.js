// country/roads.js: the ways between places. Each takes the ground that costs least:
// round hills, over rivers where it must, and along a road that is there already.
// They meet where they share a point, so that they can be travelled on.

import { CELL, DX, DY, H, noises, Queue, W } from './land.js';
import { Gather, relax, round } from './shapes.js';

const RW = W / 2, RH = H / 2, RN = RW * RH, STEP = CELL * 2;
const CLASSES = [null, ['tertiary', 55], ['secondary', 70], ['primary', 80], ['trunk', 90], ['motorway', 110]];

const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Pairs of places with no third one between them: in the circle over them, or nearer to both. */
export function neighbours(places, closer) {
    const out = [];
    for (let i = 0; i < places.length; i++) {
        for (let j = i + 1; j < places.length; j++) {
            const d = apart(places[i], places[j]);
            const between = places.some((p, k) => {
                if (k === i || k === j) return false;
                const a = apart(p, places[i]), b = apart(p, places[j]);
                return closer ? Math.max(a, b) < d : a * a + b * b < d * d;
            });
            if (!between) out.push([places[i], places[j], d]);
        }
    }
    return out.sort((a, b) => a[2] - b[2]);
}

/** The fewest pairs that join all of them. */
export function tree(places) {
    const joined = [places[0]], rest = places.slice(1), out = [];
    while (rest.length) {
        let best = null;
        for (const a of joined) for (const b of rest) if (!best || apart(a, b) < best[2]) best = [a, b, apart(a, b)];
        out.push(best);
        joined.push(best[1]);
        rest.splice(rest.indexOf(best[1]), 1);
    }
    return out;
}

/** Ways over the ground of `land` (from shapeLand) with `flow`, km2 drained through each cell. */
export class Ways {
    constructor({ z, land, depth, flow, place, seed }) {
        this.place = place;  // of fine cells, in degrees
        this.high = new Float32Array(RN);
        this.wet = new Uint8Array(RN);
        this.river = new Float32Array(RN);
        this.wander = new Float32Array(RN);
        const { noise } = noises(seed);
        for (let y = 0; y < RH; y++) {
            for (let x = 0; x < RW; x++) {
                let sum = 0, dry = 0, most = 0;
                for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
                    const i = (y * 2 + dy) * W + x * 2 + dx;
                    if (land[i] && depth[i] <= 0) {
                        sum += z[i];
                        dry++;
                    }
                    most = Math.max(most, flow[i]);
                }
                const c = y * RW + x;
                this.high[c] = dry ? sum / dry : 0;
                this.wet[c] = dry >= 3 ? 0 : 1;
                this.river[c] = most;
                this.wander[c] = 1 + 0.45 * noise(x / 4.3, y / 4.3) + 0.2 * noise(x / 1.7 + 50, y / 1.7);
            }
        }
        this.far = new Float64Array(RN);
        this.stamp = new Int32Array(RN);
        this.from = new Int32Array(RN);
        this.turn = 0;
        this.queue = new Queue(RN * 8);
        this.best = new Uint8Array(RN * 4);
        this.link = new Int16Array(RN * 4);
        this.at = new Map();  // cells with a place in them
    }

    cellOf(p) {
        let best = -1, near = Infinity;
        const cx = p.x / 2 - 0.5, cy = p.y / 2 - 0.5;
        for (let y = Math.max(1, Math.round(cy) - 3); y <= Math.min(RH - 2, Math.round(cy) + 3); y++) {
            for (let x = Math.max(1, Math.round(cx) - 3); x <= Math.min(RW - 2, Math.round(cx) + 3); x++) {
                const c = y * RW + x, d = Math.hypot(x - cx, y - cy);
                if (!this.wet[c] && d < near && (!this.at.has(c) || this.at.get(c) === p)) {
                    near = d;
                    best = c;
                }
            }
        }
        if (best >= 0) this.at.set(best, p);
        return best;
    }

    edge(i, k) { return k < 4 ? i * 4 + k : (i + DX[k] + DY[k] * RW) * 4 + k - 4; }

    /** Lays a way of a class from one place to another. `grade` is how much slopes are shunned. */
    lay(a, b, rank, link, { grade = 1, reuse = 0.4 } = {}) {
        const s = this.cellOf(a), t = this.cellOf(b);
        if (s < 0 || t < 0 || s === t) return false;
        const { far, stamp, from, queue, high, wet, river, wander, best } = this, turn = ++this.turn;
        queue.size = 0;
        far[s] = 0;
        stamp[s] = turn;
        from[s] = -1;
        queue.push(0, s);
        let found = false;
        while (queue.size) {
            const i = queue.pop(), d = queue.key;
            if (i === t) {
                found = true;
                break;
            }
            if (d > far[i]) continue;
            const x = i % RW, y = (i - x) / RW;
            for (let k = 0; k < 8; k++) {
                const cx = x + DX[k], cy = y + DY[k];
                if (cx < 0 || cy < 0 || cx >= RW || cy >= RH) continue;
                const o = cy * RW + cx;
                if (wet[o]) continue;
                const long = k & 1 ? STEP * 1.41421 : STEP, slope = Math.abs(high[o] - high[i]) / (long * 1000) * grade;
                let cost = long * wander[o] * (1 + 9 * slope + 260 * slope * slope);
                if (river[o] > 60 && river[i] <= 60) cost += Math.min(6, river[o] ** 0.5 / 7);
                if (best[this.edge(i, k)]) cost *= reuse;
                const all = d + cost;
                if (stamp[o] === turn && far[o] <= all) continue;
                stamp[o] = turn;
                far[o] = all;
                from[o] = i;
                if (queue.size < RN * 8 - 1) queue.push(all, o);
            }
        }
        if (!found) return false;
        for (let c = t; from[c] >= 0; c = from[c]) {
            const p = from[c], dx = c % RW - p % RW, dy = Math.floor(c / RW) - Math.floor(p / RW);
            const e = this.edge(p, DX.findIndex((v, k) => v === dx && DY[k] === dy));
            if (this.best[e] < rank) {
                this.best[e] = rank;
                this.link[e] = link;
            }
        }
        return true;
    }

    point(c) {
        const p = this.at.get(c);
        return p ? p.at : this.place((c % RW) * 2 + 1, Math.floor(c / RW) * 2 + 1);
    }

    /** What was laid, from junction to junction: calls back with the points, the class and the link. */
    each(take) {
        const { best, link } = this, beside = (i) => {
            const out = [];
            for (let k = 0; k < 8; k++) {
                const o = i + DX[k] + DY[k] * RW, e = o >= 0 && o < RN ? this.edge(i, k) : -1;
                if (e >= 0 && best[e]) out.push([e, o]);
            }
            return out;
        };
        const node = (i, near) => this.at.has(i) || near.length !== 2 || best[near[0][0]] !== best[near[1][0]] || link[near[0][0]] !== link[near[1][0]];
        const seen = new Uint8Array(RN * 4);
        for (let i = RW; i < RN - RW; i++) {
            const near = beside(i);
            if (!near.length || !node(i, near)) continue;
            for (const [first, next] of near) {
                if (seen[first]) continue;
                seen[first] = 1;
                const cells = [i, next];
                for (;;) {
                    const c = cells[cells.length - 1], around = beside(c);
                    if (node(c, around)) break;
                    const on = around.find(([e]) => !seen[e]);
                    if (!on) break;
                    seen[on[0]] = 1;
                    cells.push(on[1]);
                }
                take(round(relax(cells.map((c) => this.point(c)), 4), 1), best[first], link[first]);
            }
        }
    }
}

/** Roads between the places: `tier` 1 are cities, 2 towns and 3 villages. */
export function buildRoads(ground, places) {
    const ways = new Ways(ground), refs = [''], count = { M: 0, A: 0, B: 0 };
    const cities = places.filter((p) => p.tier === 1), towns = places.filter((p) => p.tier <= 2), large = places.filter((p) => p.people > 2200);
    const lay = (pairs, rank, letter) => {
        for (const [a, b] of pairs) {
            const ref = letter ? `${letter}${letter === 'M' ? ++count.M : letter === 'A' ? ++count.A : 200 + 7 * ++count.B}` : '';
            if (ways.lay(a, b, rank, refs.length)) refs.push(ref);
        }
    };
    const trunk = tree(cities).sort((a, b) => b[0].people + b[1].people - a[0].people - a[1].people);
    lay(trunk.slice(0, 3), 5, 'M');
    lay(trunk.slice(3).concat(neighbours(cities).filter((p) => p[2] * CELL < 110)), 4, 'A');
    lay(neighbours(towns).filter((p) => p[2] * CELL < 60), 3, 'A');
    lay(neighbours(large, true), 2, 'B');
    lay(neighbours(places, true), 1, '');
    const out = new Gather(1);
    ways.each((points, rank, link) => {
        const [highway, speed] = CLASSES[rank];
        out.add(points, { highway, name: refs[link], speed });
    });
    return out;
}

/** A railway past the cities and the larger towns. */
export function buildRail(ground, places) {
    const ways = new Ways({ ...ground, seed: ground.seed + 1 });
    const stops = places.filter((p) => p.tier <= 2).sort((a, b) => b.people - a.people).slice(0, 13);
    tree(stops).forEach(([a, b]) => ways.lay(a, b, 1, 1, { grade: 3.2, reuse: 0.3 }));
    const out = new Gather(1);
    ways.each((points) => out.add(points, { railway: 'rail' }));
    return out;
}
