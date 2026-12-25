// lib/circuit/route.js — tracks and vias on two layers, on a fine grid, by negotiation: every net first takes the
// way it likes, places that several want grow dearer, and those that meet there are taken up and laid again until
// none is in another's way (PathFinder). What still meets at the end is laid hard round what is there, or left out
// and said.
//
//   route({ size, pads, nets, holes, rules }) -> { tracks: [{ net, layer, a, b, width }], vias: [{ net, x, y }], failed }
//
// pads are { net, x, y, w, h, shape, layers } with `net` a name or null; nets { name, width }; holes { x, y, d }.

import { Heap } from './wires.js';

const WAYS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]], LONG = WAYS.map(([x, y]) => Math.hypot(x, y));
const VIA = 2;                              // the class of a via among the widths: 0 thin, 1 wide

/** How far a place is from a pad's copper. */
function fromPad(p, x, y) {
    if (p.shape === 'round') return Math.hypot(x - p.x, y - p.y) - p.w / 2;
    return Math.hypot(Math.max(0, Math.abs(x - p.x) - p.w / 2), Math.max(0, Math.abs(y - p.y) - p.h / 2));
}

export class Router {
    constructor({ size: [w, h], pads, nets, holes = [], rules }) {
        const s = this.s = rules.grid, W = this.W = Math.floor(w / s + 1e-9) + 1, H = this.H = Math.floor(h / s + 1e-9) + 1, N = this.N = W * H;
        this.pads = pads; this.rules = rules; this.id = new Map(nets.map((n, i) => [n.name, i + 1]));
        this.half = [rules.track / 2, rules.power / 2, rules.via / 2];
        // Who may have a middle of each class in a place: 0 anyone, a net alone, or -1 no one.
        this.who = this.half.map(() => new Int32Array(2 * N));
        this.used = this.half.map(() => new Uint16Array(2 * N));
        this.past = new Float32Array(2 * N);
        // Between two places that are free a line runs a little nearer to a corner than they are.
        const slack = (r) => Math.hypot(r, s / 2) + 1e-4;
        this.reach = this.half.map((a) => this.half.map((b) => slack(a + b + rules.clear)));
        const claim = (k, c, id) => { const at = this.who[k]; at[c] = at[c] === 0 || at[c] === id ? id : -1; };
        this.half.forEach((half, k) => {
            const edge = rules.edge + half;
            for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (i * s < edge || j * s < edge || i * s > w - edge || j * s > h - edge) for (const l of [0, 1]) this.who[k][l * N + j * W + i] = -1;
            const round = (x, y, rx, ry, f) => { for (let j = Math.max(0, Math.ceil((y - ry) / s)); j <= Math.min(H - 1, (y + ry) / s); j++) for (let i = Math.max(0, Math.ceil((x - rx) / s)); i <= Math.min(W - 1, (x + rx) / s); i++) f(j * W + i, i * s, j * s); };
            for (const o of holes) { const r = o.d / 2 + rules.edge + half; round(o.x, o.y, r, r, (c, x, y) => { if (Math.hypot(x - o.x, y - o.y) < r) for (const l of [0, 1]) this.who[k][l * N + c] = -1; }); }
            for (const p of pads) {
                const r = slack(half + rules.clear), id = this.id.get(p.net) || -1;
                round(p.x, p.y, p.w / 2 + r, p.h / 2 + r, (c, x, y) => {
                    const d = fromPad(p, x, y);
                    if (d < r) for (const l of p.layers) claim(k, l * N + c, id);
                    // No via in a pad, not even its own: the solder would run off through it.
                    if (k === VIA && d < half + 0.05) for (const l of [0, 1]) this.who[k][l * N + c] = -1;
                });
            }
        });
        this.stamps = new Map();
        this.nets = nets.map((n) => ({ ...n, id: this.id.get(n.name), pads: pads.filter((p) => p.net === n.name), ways: [], held: null, missed: [] }));
        for (const n of this.nets) n.span = n.pads.length ? Math.max(...n.pads.map((p) => p.x)) - Math.min(...n.pads.map((p) => p.x)) + Math.max(...n.pads.map((p) => p.y)) - Math.min(...n.pads.map((p) => p.y)) : 0;
        this.cost = new Float64Array(2 * N); this.from = new Int32Array(2 * N); this.seen = new Int32Array(2 * N); this.tree = new Int32Array(2 * N); this.goal = new Int32Array(2 * N); this.mark = new Int32Array(2 * N); this.turn = 0; this.stamped = 0;
    }

    // ---- What a net's copper takes from the others ----

    /** Steps from a place to all that are nearer than r to the line from it to its neighbour (dx, dy). */
    stamp(r, dx, dy) {
        const key = `${r} ${dx} ${dy}`;
        let list = this.stamps.get(key);
        if (list) return list;
        const n = Math.ceil(r / this.s) + 1, l = dx * dx + dy * dy;
        list = [];
        for (let y = -n; y <= n + 1; y++) for (let x = -n - 1; x <= n + 1; x++) { const t = l ? Math.min(1, Math.max(0, (x * dx + y * dy) / l)) : 0; if (Math.hypot(x - t * dx, y - t * dy) * this.s < r) list.push([x, y]); }
        this.stamps.set(key, list);
        return list;
    }
    /** Counts a net's ways in, or out again. */
    hold(net) {
        const { N, W, H } = this;
        net.held = this.half.map((_, k) => {
            const list = [], gen = ++this.stamped, put = (layer, x, y, r, dx, dy) => { for (const [u, v] of this.stamp(r, dx, dy)) { const i = x + u, j = y + v; if (i < 0 || j < 0 || i >= W || j >= H) continue; const c = layer * N + j * W + i; if (this.mark[c] !== gen) { this.mark[c] = gen; list.push(c); } } };
            for (const { cells, wide } of net.ways) for (let q = 0; q < cells.length; q++) {
                const c = cells[q], l = c >= N ? 1 : 0, at = c - l * N, x = at % W, y = Math.floor(at / W), next = cells[q + 1];
                if (next === undefined) { if (cells.length === 1) put(l, x, y, this.reach[wide][k], 0, 0); continue; }
                const m = next >= N ? 1 : 0, to = next - m * N;
                if (m !== l) { for (const e of [0, 1]) put(e, x, y, this.reach[VIA][k], 0, 0); continue; }
                const dx = to % W - x, dy = Math.floor(to / W) - y;
                // The same line from its lower end, so that few stamps are kept.
                if (dy < 0 || (dy === 0 && dx < 0)) put(l, x + dx, y + dy, this.reach[wide][k], -dx, -dy); else put(l, x, y, this.reach[wide][k], dx, dy);
            }
            for (const c of list) this.used[k][c]++;
            return list;
        });
    }
    drop(net) { if (net.held) net.held.forEach((list, k) => { for (const c of list) this.used[k][c]--; }); net.held = null; net.ways = []; net.missed = []; }

    /** The places of a net where another's copper is too near. */
    clashes(net) {
        const { N, W, used } = this, out = [];
        for (const { cells, wide } of net.ways) for (let q = 0; q < cells.length; q++) {
            const c = cells[q], next = cells[q + 1];
            if (used[wide][c] > 1) out.push(c);
            if (next === undefined) continue;
            if ((next >= N) !== (c >= N)) { for (const e of [c, next]) if (used[VIA][e] > 1) out.push(e); continue; }
            const d = Math.abs(next - c);
            if (d !== 1 && d !== W) { const [a, b] = this.beside(c, next); if (used[wide][a] > 1) out.push(a); if (used[wide][b] > 1) out.push(b); }
        }
        return out;
    }
    /** The two places beside a slanting step. */
    beside(c, next) { const { W, N } = this, l = c >= N ? N : 0, a = c - l, b = next - l, x0 = a % W, x1 = b % W; return [l + (a - x0) + x1, l + (b - x1) + x0]; }

    // ---- The way of a net ----

    /** The places within a pad where a track of a class may end, or the nearest one to its middle that is free. */
    inside(p, k, id) {
        const { s, W, H, N } = this, out = [], x0 = Math.max(0, Math.ceil((p.x - p.w / 2) / s - 1e-9)), x1 = Math.min(W - 1, Math.floor((p.x + p.w / 2) / s + 1e-9)), y0 = Math.max(0, Math.ceil((p.y - p.h / 2) / s - 1e-9)), y1 = Math.min(H - 1, Math.floor((p.y + p.h / 2) / s + 1e-9));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (fromPad(p, x * s, y * s) <= 1e-9) for (const l of p.layers) { const c = l * N + y * W + x; if (this.who[k][c] === id || this.who[k][c] === 0) out.push(c); }
        return out;
    }

    /**
     * The cheapest way from the places of the tree to a pad that is not joined yet. `press` is what it costs to be
     * where others are; `hard` forbids it.
     */
    seek(net, k, rest, sources, press, hard) {
        const { N, W, H, s, cost, from, seen, goal, past } = this, who = this.who[k], used = this.used[k], whoVia = this.who[VIA], usedVia = this.used[VIA], id = net.id, turn = ++this.turn, heap = new Heap();
        let any = false;
        rest.forEach((p) => { for (const c of this.inside(p, k, id)) { goal[c] = turn; any = true; } });
        if (!any) return null;
        const boxes = rest.length <= 6 ? rest.map((p) => [(p.x - p.w / 2) / s, (p.y - p.h / 2) / s, (p.x + p.w / 2) / s, (p.y + p.h / 2) / s]) : null;
        const left = (x, y) => { if (!boxes) return 0; let least = Infinity; for (const b of boxes) { const dx = Math.max(b[0] - x, 0, x - b[2]), dy = Math.max(b[1] - y, 0, y - b[3]), d = Math.max(dx, dy) + 0.414 * Math.min(dx, dy); if (d < least) least = d; } return least; };
        for (const c of sources) { const at = c % N; seen[c] = turn; cost[c] = 0; from[c] = -1; heap.push(left(at % W, Math.floor(at / W)), c); }
        const price = this.rules.viaCost / s;
        while (heap.size) {
            const least = heap.k[0], c = heap.pop(), g = cost[c], l = c >= N ? 1 : 0, at = c - l * N, x = at % W, y = Math.floor(at / W);
            if (least > g + left(x, y) + 1e-6) continue;
            if (goal[c] === turn) { const cells = []; for (let q = c; q >= 0; q = from[q]) cells.push(q); return cells.reverse(); }
            const before = from[c], dir = before >= 0 && (before >= N) === (c >= N) ? c - before : 0;
            for (let e = 0; e < 8; e++) {
                const [dx, dy] = WAYS[e], u = x + dx, v = y + dy;
                if (u < 0 || v < 0 || u >= W || v >= H) continue;
                const n = l * N + v * W + u, w = who[n];
                if (w !== 0 && w !== id) continue;
                let crowd = used[n];
                if (dx && dy) {
                    const a = l * N + y * W + u, b = l * N + v * W + x;
                    if ((who[a] !== 0 && who[a] !== id) || (who[b] !== 0 && who[b] !== id)) continue;
                    crowd = Math.max(crowd, used[a], used[b]);
                }
                if (hard && crowd) continue;
                // Level on top and upright below are a little cheaper, and a bend costs something.
                const lean = dx && dy ? 1.02 : (dx !== 0) === (l === 0) ? 1 : 1.12, sum = g + LONG[e] * lean * (1 + past[n]) * (1 + press * crowd) + (dir && dir !== n - c ? 0.4 : 0);
                if (seen[n] === turn && cost[n] <= sum) continue;
                seen[n] = turn; cost[n] = sum; from[n] = c;
                heap.push(sum + left(u, v), n);
            }
            const o = (1 - l) * N + at, free = (q) => whoVia[q] === 0 || whoVia[q] === id;
            if (!free(c) || !free(o) || (who[o] !== 0 && who[o] !== id)) continue;
            const crowd = usedVia[c] + usedVia[o];
            if (hard && crowd) continue;
            const sum = g + price * (1 + press * crowd) + past[c] + past[o];
            if (seen[o] === turn && cost[o] <= sum) continue;
            seen[o] = turn; cost[o] = sum; from[o] = c;
            heap.push(sum + left(x, y), o);
        }
        return null;
    }

    /** Lays a net: from its first pad to the others, each joined to the nearest that is laid. */
    lay(net, press, hard = false) {
        this.drop(net);
        if (net.pads.length < 2) return;
        const first = net.pads.reduce((a, b) => (b.x < a.x ? b : a)), classes = net.width > this.rules.track + 1e-9 ? [1, 0] : [0], laid = new Set();
        let rest = net.pads.filter((p) => p !== first), joined = [first];
        while (rest.length) {
            let cells = null, wide = 0;
            for (const k of classes) {
                // A wide track cannot leave from where only a thin one fits.
                const from = [...laid].filter((c) => this.who[k][c] === 0 || this.who[k][c] === net.id);
                for (const p of joined) from.push(...this.inside(p, k, net.id));
                cells = from.length ? this.seek(net, k, rest, from, press, hard) : null;
                wide = k;
                if (cells) break;
            }
            if (!cells) { net.missed = rest; break; }
            net.ways.push({ cells, wide });
            for (const c of cells) laid.add(c);
            const end = cells[cells.length - 1], l = end >= this.N ? 1 : 0, at = end - l * this.N, x = at % this.W * this.s, y = Math.floor(at / this.W) * this.s;
            const now = rest.filter((p) => p.layers.includes(l) && fromPad(p, x, y) <= 1e-9);
            joined = joined.concat(now); rest = rest.filter((p) => !now.includes(p));
        }
        this.hold(net);
    }

    run() {
        const order = [...this.nets].sort((a, b) => a.pads.length - b.pads.length || a.span - b.span), clashing = () => order.filter((n) => { const list = this.clashes(n); for (const c of list) this.past[c] = Math.min(20, this.past[c] + 0.6); return list.length; });
        let press = 0.5, busy;
        for (const n of order) this.lay(n, press);
        this.rounds = 0;
        while ((busy = clashing()).length && this.rounds < this.rules.rounds) { this.rounds++; press = Math.min(60, press * 1.5); for (const n of busy) this.lay(n, press); }
        // What cannot agree goes round what is there: the ones with the most trouble last.
        if (busy.length) {
            busy.forEach((n) => this.drop(n));
            for (const n of busy) this.lay(n, 0, true);
        }
        for (const n of order) if (n.missed.length) { this.lay(n, 0, true); if (n.missed.length) for (const o of order) if (o !== n && o.missed.length) this.lay(o, 0, true); }
        return this.result();
    }

    result() {
        const { N, W, s, rules } = this, tracks = [], vias = [], at = (c) => { const p = c % N; return [Number((p % W * s).toFixed(6)), Number((Math.floor(p / W) * s).toFixed(6))]; };
        for (const n of this.nets) {
            const holes = new Set();
            for (const { cells, wide } of n.ways) {
                const width = wide ? rules.power : rules.track;
                let from = cells[0];
                for (let q = 1; q < cells.length; q++) {
                    const c = cells[q], was = cells[q - 1], next = cells[q + 1];
                    if ((c >= N) !== (was >= N)) { const [x, y] = at(c); if (!holes.has(c % N)) { holes.add(c % N); vias.push({ net: n.name, x, y }); } from = c; continue; }
                    if (next === undefined || next - c !== c - was) { tracks.push({ net: n.name, layer: c >= N ? 1 : 0, a: at(from), b: at(c), width }); from = c; }
                }
            }
        }
        const failed = this.nets.filter((n) => n.missed.length).map((n) => ({ net: n.name, pads: n.missed }));
        return { tracks, vias, failed, rounds: this.rounds };
    }
}

export const route = (options) => new Router(options).run();

/**
 * Copper of one net over all that is left free of a layer, as strokes side by side of a round brush: what the brush
 * cannot reach stays bare, and so does what would hang on nothing. Pads of the net are joined by four spokes.
 */
export function pour({ size: [w, h], layer, net, pads, tracks, vias, holes, rules }) {
    const s = rules.grid, brush = s * 1.25, half = brush / 2, W = Math.floor(w / s + 1e-9) + 1, H = Math.floor(h / s + 1e-9) + 1, shut = new Uint8Array(W * H), own = new Uint8Array(W * H), spoke = Math.max(0.2, s);
    const about = (x0, y0, x1, y1, r, f) => { for (let j = Math.max(0, Math.ceil((y0 - r) / s)); j <= Math.min(H - 1, (y1 + r) / s); j++) for (let i = Math.max(0, Math.ceil((x0 - r) / s)); i <= Math.min(W - 1, (x1 + r) / s); i++) f(j * W + i, i * s, j * s); };
    const clear = Math.hypot(rules.pourClear + half, s / 2);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (i * s < rules.edge + half || j * s < rules.edge + half || i * s > w - rules.edge - half || j * s > h - rules.edge - half) shut[j * W + i] = 1;
    for (const o of holes) { const r = o.d / 2 + rules.edge + half; about(o.x, o.y, o.x, o.y, r, (c, x, y) => { if (Math.hypot(x - o.x, y - o.y) < r) shut[c] = 1; }); }
    for (const p of pads) if (p.layers.includes(layer)) about(p.x - p.w / 2, p.y - p.h / 2, p.x + p.w / 2, p.y + p.h / 2, clear, (c, x, y) => {
        const d = fromPad(p, x, y);
        if (p.net !== net) { if (d < clear) shut[c] = 1; return; }
        if (d <= 1e-9) own[c] = 1; else if (d < rules.pourClear + half && Math.abs(x - p.x) > spoke && Math.abs(y - p.y) > spoke) shut[c] = 1;
    });
    const strokes = [...tracks.filter((t) => t.layer === layer).map((t) => ({ net: t.net, a: t.a, b: t.b, r: t.width / 2 })), ...vias.map((v) => ({ net: v.net, a: [v.x, v.y], b: [v.x, v.y], r: rules.via / 2 }))];
    for (const t of strokes) { const mine = t.net === net, r = mine ? t.r : clear + t.r, dx = t.b[0] - t.a[0], dy = t.b[1] - t.a[1], l = dx * dx + dy * dy; about(Math.min(t.a[0], t.b[0]), Math.min(t.a[1], t.b[1]), Math.max(t.a[0], t.b[0]), Math.max(t.a[1], t.b[1]), r, (c, x, y) => { const q = l ? Math.min(1, Math.max(0, ((x - t.a[0]) * dx + (y - t.a[1]) * dy) / l)) : 0; if (Math.hypot(x - t.a[0] - q * dx, y - t.a[1] - q * dy) < r) { if (mine) own[c] = 1; else shut[c] = 1; } }); }
    // Only what is joined to the net stays.
    const kept = new Uint8Array(W * H), stack = [];
    for (let c = 0; c < W * H; c++) if (own[c] && !shut[c]) { kept[c] = 1; stack.push(c); }
    while (stack.length) { const c = stack.pop(), x = c % W; for (const n of [x ? c - 1 : -1, x < W - 1 ? c + 1 : -1, c - W, c + W]) if (n >= 0 && n < W * H && !kept[n] && !shut[n]) { kept[n] = 1; stack.push(n); } }
    const out = [];
    let count = 0;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { if (!kept[j * W + i]) continue; const from = i; while (i + 1 < W && kept[j * W + i + 1]) i++; count += i - from + 1; out.push({ net, layer, a: [Number((from * s).toFixed(6)), Number((j * s).toFixed(6))], b: [Number((i * s).toFixed(6)), Number((j * s).toFixed(6))], width: brush }); }
    return { strokes: out, share: count * s * s / (w * h) };
}
