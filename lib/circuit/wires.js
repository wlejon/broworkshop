// lib/circuit/wires.js — wires of a schematic on its grid: at right angles, round the signs, with few bends,
// crossing each other only straight and at right angles.

const WAYS = [[1, 0], [0, 1], [-1, 0], [0, -1]], BEND = 3, CROSS = 7, LIMIT = 400000;
const ALONG = 1, UP = 2, HELD = 3;          // what a net does in a place: goes through level, upright, or turns, ends, crosses

/** A heap of [cost, state], the least on top. */
export class Heap {
    constructor() { this.k = []; this.v = []; }
    get size() { return this.k.length; }
    push(key, value) {
        const { k, v } = this;
        let i = k.length;
        k.push(key); v.push(value);
        while (i) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
        k[i] = key; v[i] = value;
    }
    pop() {
        const { k, v } = this, out = v[0], key = k.pop(), value = v.pop(), n = k.length;
        if (n) {
            let i = 0;
            for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= key) break; k[i] = k[c]; v[i] = v[c]; i = c; }
            k[i] = key; v[i] = value;
        }
        return out;
    }
}

const touching = (p, pins) => pins.some((q) => q !== p && q.x === p.x && q.y === p.y);

/**
 * Wires between the pins that have the same link, of signs that have their places:
 * { lines: Map link -> [[a, b], ...], dots, crossings, crosses: Map link -> how many it crosses, failed: [links] }.
 */
export function wire(signs) {
    const out = { lines: new Map(), dots: [], crossings: 0, crosses: new Map(), failed: [] }, nets = new Map();
    for (const s of signs) for (const p of s.sign.pins) { const net = s.link(p.n); if (net === null) continue; if (!nets.has(net)) nets.set(net, []); nets.get(net).push({ x: s.x + p.x, y: s.y + p.y, way: p.way }); }
    if (!nets.size) return out;
    const boxes = signs.flatMap((s) => s.solids.map((b) => [b[0] + s.x, b[1] + s.y, b[2] + s.x, b[3] + s.y])), room = 6;
    const x0 = Math.floor(Math.min(...boxes.map((b) => b[0]))) - room, y0 = Math.floor(Math.min(...boxes.map((b) => b[1]))) - room, W = Math.ceil(Math.max(...boxes.map((b) => b[2]))) + room - x0 + 1, H = Math.ceil(Math.max(...boxes.map((b) => b[3]))) + room - y0 + 1;
    const at = (x, y) => (y - y0) * W + x - x0, solid = new Uint8Array(W * H), own = new Int32Array(W * H), does = new Uint8Array(W * H);
    for (const b of boxes) for (let y = Math.ceil(b[1] - 0.1); y <= b[3] + 0.1; y++) for (let x = Math.ceil(b[0]); x <= b[2]; x++) solid[at(x, y)] = 1;
    // The place before each pin is its net's: no other goes through it.
    const list = [...nets].map(([net, pins], i) => ({ net, pins, id: i + 1 }));
    const stuck = new Set(), called = [null, ...list.map((l) => l.net)];
    for (const { pins, id, net } of list) for (const p of pins) {
        const c = at(p.x + p.way[0], p.y + p.way[1]);
        if (own[c] && own[c] !== id) stuck.add(net);
        if (!own[c]) { own[c] = id; does[c] = HELD; }
        solid[at(p.x, p.y)] = 1;
        // Where two pins touch a wire comes from the side, past the ends of both signs.
        if (touching(p, pins)) for (const s of [-1, 1]) solid[at(p.x + s * p.way[1], p.y + s * p.way[0])] = 0;
    }
    const span = (pins) => Math.max(...pins.map((p) => p.x)) - Math.min(...pins.map((p) => p.x)) + Math.max(...pins.map((p) => p.y)) - Math.min(...pins.map((p) => p.y));
    const cost = new Float64Array(W * H * 4), from = new Int32Array(W * H * 4), round = new Int32Array(W * H * 4);
    let turn = 0;

    /** From a pin to the nearest place of the tree: the places on the way, or null. */
    const seek = (pin, tree, id) => {
        turn++;
        const heap = new Heap(), begin = at(pin.x, pin.y), d0 = WAYS.findIndex((w) => w[0] === pin.way[0] && w[1] === pin.way[1]), targets = [...tree].map((c) => [c % W, Math.floor(c / W)]);
        // A box about the tree is a bound from below that is quick to find.
        const lo = [Math.min(...targets.map((t) => t[0])), Math.min(...targets.map((t) => t[1]))], hi = [Math.max(...targets.map((t) => t[0])), Math.max(...targets.map((t) => t[1]))], left = (c) => { const x = c % W, y = Math.floor(c / W); return Math.max(lo[0] - x, 0, x - hi[0]) + Math.max(lo[1] - y, 0, y - hi[1]); };
        const s0 = begin * 4 + d0;
        cost[s0] = 0; from[s0] = -1; round[s0] = turn; heap.push(left(begin), s0);
        let steps = 0;
        while (heap.size && steps++ < LIMIT) {
            const s = heap.pop(), c = s >> 2, d = s & 3, g = cost[s];
            if (c !== begin && tree.has(c)) { const way = []; for (let k = s; k >= 0; k = from[k]) way.push(k >> 2); return way.reverse(); }
            const over = own[c] && own[c] !== id;
            for (let e = 0; e < 4; e++) {
                // Straight on from a pin and over another's wire; never back.
                if (e === ((d + 2) & 3) || ((c === begin || over) && e !== d)) continue;
                const x = c % W + WAYS[e][0], y = Math.floor(c / W) + WAYS[e][1];
                if (x < 0 || y < 0 || x >= W || y >= H) continue;
                const n = y * W + x, goal = tree.has(n);
                if (solid[n] && !goal) continue;
                let more = 1 + (e === d ? 0 : BEND);
                if (own[n] && own[n] !== id) { if (does[n] !== (e & 1 ? ALONG : UP)) continue; more += CROSS; }
                const k = n * 4 + e, sum = g + more;
                if (round[k] === turn && cost[k] <= sum) continue;
                round[k] = turn; cost[k] = sum; from[k] = s;
                heap.push(sum + left(n), k);
            }
        }
        return null;
    };

    for (const { net, pins, id } of list.sort((a, b) => a.pins.length - b.pins.length || span(a.pins) - span(b.pins))) {
        if (pins.length < 2) { out.lines.set(net, []); continue; }
        if (stuck.has(net)) { out.failed.push(net); continue; }
        // A pin joins the tree that began at the leftmost one, the nearest first.
        // Pins that touch are joined as they stand; with nothing free before them, the tree begins there.
        const rest = [...pins].sort((a, b) => touching(b, pins) - touching(a, pins) || a.x - b.x || a.y - b.y), start = rest.shift(), tree = new Set([at(start.x, start.y)]), edges = new Map(), crossed = [];
        const near = (p) => Math.min(...[...tree].map((c) => Math.abs(c % W + x0 - p.x) + Math.abs(Math.floor(c / W) + y0 - p.y)));
        let good = true;
        while (rest.length && good) {
            const p = rest.reduce((a, b) => (near(b) < near(a) ? b : a)), way = tree.has(at(p.x, p.y)) ? [] : seek(p, tree, id);
            rest.splice(rest.indexOf(p), 1);
            if (!way) { good = false; break; }
            for (let k = 1; k < way.length; k++) { const a = Math.min(way[k - 1], way[k]), b = Math.max(way[k - 1], way[k]); edges.set(`${a} ${b}`, [a, b]); }
            for (const c of way) { if (own[c] && own[c] !== id) crossed.push(c); else tree.add(c); }
        }
        if (!good) { out.failed.push(net); continue; }
        const touch = new Map(), add = (c, e) => { if (!touch.has(c)) touch.set(c, []); touch.get(c).push(e); };
        for (const [a, b] of edges.values()) { const level = b - a === 1; add(a, level ? 0 : 1); add(b, level ? 0 : 1); }
        for (const c of crossed) { does[c] = HELD; out.crossings++; for (const n of [net, called[own[c]]]) out.crosses.set(n, (out.crosses.get(n) || 0) + 1); }
        for (const [c, on] of touch) {
            if (own[c] && own[c] !== id) continue;
            own[c] = id; does[c] = on.length === 2 && on[0] === on[1] ? (on[0] ? UP : ALONG) : HELD;
            // Two pins that touch are two ends more.
            const ends = pins.filter((p) => at(p.x, p.y) === c).length;
            if (on.length + (ends > 1 ? ends : 0) > 2) out.dots.push([c % W + x0, Math.floor(c / W) + y0]);
        }
        for (const p of pins) does[at(p.x + p.way[0], p.y + p.way[1])] = HELD;
        out.lines.set(net, joined([...edges.values()], W, x0, y0));
    }
    return out;
}

/** Steps of the grid as the longest straight lines. */
function joined(edges, W, x0, y0) {
    const out = [], level = edges.filter(([a, b]) => b - a === 1).sort((p, q) => p[0] - q[0]), upright = edges.filter(([a, b]) => b - a !== 1).sort((p, q) => p[0] % W - q[0] % W || p[0] - q[0]), point = (c) => [c % W + x0, Math.floor(c / W) + y0];
    for (const list of [level, upright]) { let run = null; for (const [a, b] of list) { if (run && run[1] === a) run[1] = b; else { if (run) out.push(run.map(point)); run = [a, b]; } } if (run) out.push(run.map(point)); }
    return out;
}
