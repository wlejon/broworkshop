/**
 * Ways on a grid that go in eight directions only: knots stand on its corners, ways run along its sides and diagonals. One place, one
 * way: what may not be (a shared corner, a crossing, an order turned about) is not forbidden but dear, so that the search can go through
 * it and come out; at the end none is left, or `faults` says how many.
 */
export const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1];
const LONG = [1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2], NEVER = 80, WASHED = 10, BANK = 0.8;
/** What a bend costs, by eighths of a turn: straight on, gentle, square, sharp, back. */
const BEND = [0, 2.8, 5.8, 24, 90];
const turn = (a, b) => { const d = Math.abs(a - b) & 7; return d > 4 ? 8 - d : d; };
/** The same way on two maps. */
export const wayKey = (w) => [[w.a, ...w.stations, w.b].join('>'), [w.b, ...w.stations.slice().reverse(), w.a].join('>')].sort()[0] + (w.water ? `~${w.water}` : '');

export class Router {
    /** `net` from ways(); `places` where knots and stops would best be, 1 a gap between stations; `grain` corners to that gap; `before` the router of the map this one goes on from. */
    constructor(net, places, { grain = 2, margin = 4, before = null } = {}) {
        this.net = net; this.grain = grain; this.knots = [...net.knots.keys()]; this.at = new Map(this.knots.map((id, i) => [id, i])); const all = [...places.values()];
        // A map that goes on from another keeps its grid, so that what stands may stand.
        const off = before?.off ?? [margin - Math.floor(Math.min(...all.map((p) => p.x)) * grain), margin - Math.floor(Math.min(...all.map((p) => p.y)) * grain)], lowX = Math.min(0, Math.floor(Math.min(...all.map((p) => p.x * grain + off[0]))) - margin), lowY = Math.min(0, Math.floor(Math.min(...all.map((p) => p.y * grain + off[1]))) - margin);
        this.off = [off[0] - lowX, off[1] - lowY]; const px = (p) => p.x * grain + this.off[0], py = (p) => p.y * grain + this.off[1]; this.W = Math.ceil(Math.max(...all.map(px))) + margin + 1; this.H = Math.ceil(Math.max(...all.map(py))) + margin + 1; const N = this.W * this.H;
        this.want = this.knots.map((id) => [px(places.get(id)), py(places.get(id))]); this.old = this.knots.map((id) => !!before?.at.has(id)); this.station = this.knots.map((id) => net.knots.get(id).kind === 'station');
        // How firmly a knot is to stay about its place: a shore's end is where the map ends.
        this.hold = this.knots.map((id) => { const v = net.knots.get(id); return v.kind === 'water' ? (v.links.length === 1 ? 0.6 : 0.03) : v.kind === 'cross' ? 0.02 : 0.05; });
        this.ways = net.ways.map((w, i) => ({ ...w, i, key: wayKey(w), A: this.at.get(w.a), B: this.at.get(w.b), lean: [w.a, ...w.inner, w.b].map((id) => [px(places.get(id)), py(places.get(id))]), need: w.need * grain, weight: w.water ? 0.45 : 0.8 + 0.2 * w.lines.length, path: null, dirs: null }));
        this.ring = this.knots.map((id) => net.ring.get(id)); this.pos = new Int32Array(this.knots.length).fill(-1); this.usedV = new Uint8Array(N); this.usedD = new Uint8Array(N * 2); this.bank = new Uint8Array(N); this.built = new Uint8Array(N);
        this.cost = new Float64Array(N * 8); this.prev = new Int32Array(N * 8); this.mark = new Int32Array(N * 8); this.tick = 0; this.heapK = new Float64Array(N * 16); this.heapV = new Int32Array(N * 16);
        // How far off its own way a corner is, for each way: it is to run about where it runs.
        this.lie = this.ways.map((w) => { const f = new Float32Array(N); for (let y = 0; y < this.H; y++) for (let x = 0; x < this.W; x++) { let d = 1e9; for (let k = 1; k < w.lean.length; k++) { const [ax, ay] = w.lean[k - 1], [bx, by] = w.lean[k], ux = bx - ax, uy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1))); d = Math.min(d, Math.hypot(x - ax - ux * t, y - ay - uy * t)); } f[y * this.W + x] = 0.1 * d; } return f; });
        // Which lines go on from one way into another at a knot.
        this.through = this.knots.map((id, u) => this.ring[u].map((i) => this.ring[u].map((j) => (i === j ? 0 : this.ways[i].water && this.ways[j].water ? 1 : this.ways[i].lines.filter((l) => this.ways[j].lines.includes(l)).length))));
        // At a crossing nobody turns.
        this.stiff = this.knots.map((id) => (net.knots.get(id).kind === 'cross' ? 2.2 : 1.15));
    }
    dirAt(w, u) { return w.dirs === null ? -1 : w.A === u ? w.dirs[0] : w.B === u ? (w.dirs.at(-1) + 4) & 7 : -1; }
    round(field, v, by) { const x = v % this.W, y = (v / this.W) | 0; for (let b = Math.max(0, y - 1); b <= Math.min(this.H - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(this.W - 1, x + 1); a++) field[b * this.W + a] += by; }
    lay(w, d) { const { path, dirs } = w; for (let k = 1; k < path.length - 1; k++) this.usedV[path[k]] += d; for (let k = 0; k < dirs.length; k++) if (dirs[k] & 1) this.usedD[this.cellOf(path[k], dirs[k])] += d; if (w.water) for (const v of path) this.round(this.bank, v, d); }
    /** A diagonal's cell, and which of its two diagonals it is. */
    cellOf(v, d) { const x = v % this.W, y = (v / this.W) | 0, cx = DX[d] > 0 ? x : x - 1, cy = DY[d] > 0 ? y : y - 1; return (cy * this.W + cx) * 2 + (DX[d] === DY[d] ? 0 : 1); }
    /** What it costs that way `i` leaves knot `u` towards `d`, with the others that lie there now. */
    leave(u, i, d) {
        const ring = this.ring[u], n = ring.length; let c = 0; const me = ring.indexOf(i); let left = -1, right = -1;
        for (let k = 0; k < n; k++) { if (k === me) continue; const f = this.dirAt(this.ways[ring[k]], u); if (f < 0) continue; if (f === d) c += NEVER; const t = this.through[u][me][k]; if (t) c += t * this.stiff[u] * BEND[4 - turn(d, f)]; else if (turn(d, f) === 1) c += 0.8; }
        // Those next to it on either side that are laid: it has to come between them, with room for those that are not.
        if (n > 2) {
            let gapL = 0, gapR = 0; for (let k = 1; k < n && left < 0; k++) { const f = this.dirAt(this.ways[ring[(me - k + n) % n]], u); if (f >= 0) { left = f; gapL = k; } } for (let k = 1; k < n && right < 0; k++) { const f = this.dirAt(this.ways[ring[(me + k) % n]], u); if (f >= 0) { right = f; gapR = k; } }
            if (left >= 0) { const a = (d - left + 8) & 7 || 8, b = (right - d + 8) & 7 || 8, all = left === right ? 8 : (right - left + 8) & 7 || 8; if (a + b !== all) c += NEVER; else if (a < gapL || b < gapR) c += NEVER / 2; }
        }
        return c;
    }
    /** The cheapest way for `w` as all others lie. */
    route(w) {
        const { W, H, usedV, usedD, bank, built, cost, prev, mark, heapK, heapV } = this, from = this.pos[w.A], to = this.pos[w.B], tx = to % W, ty = (to / W) | 0, lie = this.lie[w.i], step = 0.5 * w.weight, t = ++this.tick, wet = !!w.water, start = new Float64Array(8), end = new Float64Array(8); let n = 0; if (from === to) return false;
        const push = (k, v) => { let i = n++; while (i) { const p = (i - 1) >> 1; if (heapK[p] <= k) break; heapK[i] = heapK[p]; heapV[i] = heapV[p]; i = p; } heapK[i] = k; heapV[i] = v; };
        const pop = () => { const v = heapV[0], k = heapK[--n], x = heapV[n]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && heapK[c + 1] < heapK[c]) c++; if (heapK[c] >= k) break; heapK[i] = heapK[c]; heapV[i] = heapV[c]; i = c; } heapK[i] = k; heapV[i] = x; return v; };
        const left = (v) => { const dx = Math.abs(v % W - tx), dy = Math.abs(((v / W) | 0) - ty); return step * (Math.max(dx, dy) + 0.41421 * Math.min(dx, dy)); };
        for (let d = 0; d < 8; d++) { start[d] = this.leave(w.A, w.i, d); end[d] = this.leave(w.B, w.i, (d + 4) & 7); }
        const go = (v, d, c, was) => {
            const x = v % W + DX[d], y = ((v / W) | 0) + DY[d]; if (x < 0 || y < 0 || x >= W || y >= H) return; const q = y * W + x, s = q * 8 + d; let k = c + step * LONG[d];
            if (q === to) k += end[d]; else k += usedV[q] * NEVER + lie[q] + (wet ? built[q] * WASHED : bank[q] ? BANK : 0); if (d & 1) { const e = this.cellOf(v, d); k += usedD[e ^ 1] * NEVER + usedD[e] * NEVER; }
            if (mark[s] === t && cost[s] <= k) return; mark[s] = t; cost[s] = k; prev[s] = was; push(k + (q === to ? 0 : left(q)), s);
        };
        for (let d = 0; d < 8; d++) go(from, d, start[d], -1);
        let last = -1; while (n) { const top = heapK[0], s = pop(), v = s >> 3, d = s & 7; if (v === to) { last = s; break; } if (top > cost[s] + left(v) + 1e-9) continue; for (let b = -2; b <= 2; b++) go(v, (d + b + 8) & 7, cost[s] + BEND[Math.abs(b)] * w.weight, s); }
        if (last < 0) return false; const path = [], dirs = []; for (let s = last; s >= 0; s = prev[s]) { path.push(s >> 3); dirs.push(s & 7); } path.push(from); w.path = path.reverse(); w.dirs = dirs.reverse(); this.lay(w, 1); return true;
    }
    rip(w) { if (w.path) { this.lay(w, -1); w.path = w.dirs = null; } }
    long(w) { let l = 0; for (const d of w.dirs) l += LONG[d]; return l; }
    /** All that is wrong with the map as it lies; `faults` is what may not stay. */
    energy() {
        const { W, usedV, usedD, bank, pos, want } = this; let e = 0, faults = 0;
        for (const w of this.ways) {
            if (!w.path) { e += 500; faults++; continue; } const { path, dirs } = w, l = this.long(w), lie = this.lie[w.i], r = l / w.need; e += 0.5 * w.weight * l; for (let k = 1; k < dirs.length; k++) e += BEND[turn(dirs[k - 1], dirs[k])] * w.weight;
            for (let k = 1; k < path.length - 1; k++) { const v = path[k], o = usedV[v] - 1; e += lie[v] + (!w.water && bank[v] ? BANK : 0); if (o > 0) { e += o * NEVER; faults++; } } for (let k = 0; k < dirs.length; k++) if (dirs[k] & 1) { const c = this.cellOf(path[k], dirs[k]), o = usedD[c ^ 1] + usedD[c] - 1; if (o > 0) { e += o * NEVER; faults++; } }
            // Room for its stations, all alike: too tight is bad, too wide is loose.
            if (!w.water) e += r < 0.95 ? 14 * w.need * (0.95 - r) + 4 : r > 1.35 ? 1.6 * w.need * (r - 1.35) : 0;
            // Its ends as they lie to each other in the city; on a map that goes on from another, as they lay there.
            const a = pos[w.A], b = pos[w.B], dx = b % W - a % W - want[w.B][0] + want[w.A][0], dy = ((b / W) | 0) - ((a / W) | 0) - want[w.B][1] + want[w.A][1]; e += (this.old[w.A] && this.old[w.B] ? (w.water ? 0.5 : 4) : w.water ? 0.1 : 0.45) * Math.hypot(dx, dy);
        }
        for (let u = 0; u < pos.length; u++) { const p = pos[u], x = p % W - want[u][0], y = ((p / W) | 0) - want[u][1]; e += this.hold[u] * (x * x + y * y) / (1 + 0.1 * Math.hypot(x, y)) + this.about(u); faults += this.bad; if (usedV[p] > 1) { e += (usedV[p] - 1) * NEVER; faults++; } if (this.station[u] && bank[p]) e += WASHED; }
        this.faults = faults; return e;
    }
    /** A knot's own: lines that bend in it, ways that leave alike or in the wrong order. */
    about(u) {
        const ring = this.ring[u], n = ring.length; let e = 0, bad = 0, sum = 0;
        for (let i = 0; i < n; i++) { const a = this.dirAt(this.ways[ring[i]], u); for (let j = i + 1; j < n; j++) { const b = this.dirAt(this.ways[ring[j]], u); if (a < 0 || b < 0) continue; const t = this.through[u][i][j], k = turn(a, b); if (!k) { e += NEVER; bad++; } if (t) e += t * this.stiff[u] * BEND[4 - k]; else if (k === 1) e += 0.8; } if (n > 2) sum += (this.dirAt(this.ways[ring[(i + 1) % n]], u) - a + 8) & 7; }
        if (n > 2 && sum !== 8) { e += NEVER; bad++; } this.bad = bad; return e;
    }
    place(u, v) { const s = this.station[u]; if (this.pos[u] >= 0) { this.usedV[this.pos[u]]--; if (s) this.round(this.built, this.pos[u], -1); } this.pos[u] = v; if (v >= 0) { this.usedV[v]++; if (s) this.round(this.built, v, 1); } }
    /** Everything somewhere, then one knot after another tried in the places round it, as long as that helps; then `shakes`: a corner of the map upset and settled again. */
    solve({ before = null, shakes = 60, seed = 1 } = {}) {
        const { W, H } = this, order = this.knots.map((_, u) => u).sort((a, b) => this.ring[b].length - this.ring[a].length || a - b); for (const old of [true, false]) for (const u of order) if (this.old[u] === old) this.place(u, this.free(u));
        const first = this.ways.slice().sort((a, b) => b.lines.length - a.lines.length || a.need - b.need || a.i - b.i); this.rank = new Int32Array(this.ways.length); first.forEach((w, k) => { this.rank[w.i] = k; });
        // What was on the map before begins as it was.
        for (const w of first) { const old = before?.get(w.key); if (old && old.path[0] === this.pos[w.A] && old.path.at(-1) === this.pos[w.B]) { w.path = old.path; w.dirs = old.dirs; this.lay(w, 1); } } for (const w of first) if (!w.path) this.route(w);
        this.next = this.knots.map((_, u) => [...new Set(this.ring[u].flatMap((i) => [this.ways[i].A, this.ways[i].B]))]); this.tried = 0; let e = this.settle(this.energy(), order); e = this.slide(e); e = this.settle(e, order);
        let s = seed * 7919 + 13; const rnd = (n) => { s = (s * 16807) % 2147483647; return s % n; };
        for (let k = 0; k < shakes; k++) {
            const u = rnd(this.knots.length), near = this.next[u], mine = [...new Set(near.flatMap((v) => this.ring[v]))].map((i) => this.ways[i]), was = this.keep(this.ways); for (const w of mine) this.rip(w); const dx = rnd(5) - 2, dy = rnd(5) - 2;
            for (const v of near) if (v === u || rnd(3)) { const p = this.pos[v], x = Math.max(1, Math.min(W - 2, p % W + dx)), y = Math.max(1, Math.min(H - 2, ((p / W) | 0) + dy)); this.place(v, y * W + x); }
            for (const w of mine.sort((a, b) => this.rank[a.i] - this.rank[b.i])) this.route(w); const now = this.settle(this.energy(), near); if (now < e - 1e-6) e = now; else this.back(was);
        }
        e = this.slide(e); e = this.settle(e, order); this.energy(); return e;
    }
    /** The free corner nearest to where a knot would be, not on top of its neighbours. */
    free(u) { const { W, H } = this; let best = 1e9, at = 0; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const v = y * W + x; let d = Math.hypot(x - this.want[u][0], y - this.want[u][1]); if (d > best || this.usedV[v]) continue; for (const i of this.ring[u]) { const w = this.ways[i], o = this.pos[w.A === u ? w.B : w.A]; if (o >= 0 && Math.max(Math.abs(o % W - x), Math.abs(((o / W) | 0) - y)) < Math.min(2, w.need * 0.7)) d += 0.8; } if (d < best) { best = d; at = v; } } return at; }
    /** From these knots on: whatever gets better puts its neighbours back in the queue. */
    settle(e, from) {
        const { W, H } = this, queue = [...from], waits = new Uint8Array(this.knots.length); for (const u of queue) waits[u] = 1; const again = (us) => { for (const u of us) if (!waits[u]) { waits[u] = 1; queue.push(u); } };
        const to = (u, dx, dy) => { const p = this.pos[u], x = p % W + dx, y = ((p / W) | 0) + dy; return x < 1 || y < 1 || x >= W - 1 || y >= H - 1 ? -1 : y * W + x; };
        while (queue.length) {
            const u = queue.shift(), mine = this.ring[u].map((i) => this.ways[i]), was = e; waits[u] = 0;
            for (const w of mine) e = this.attempt(e, [w], null);
            for (const r of [1, 2]) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { if (Math.max(Math.abs(x), Math.abs(y)) !== r) continue; const v = to(u, x, y); if (v >= 0 && !this.usedV[v]) e = this.attempt(e, mine, [[u, v]]); }
            // Two that belong together, together.
            for (const o of this.next[u]) if (o > u) { const both = [...new Set([...this.ring[u], ...this.ring[o]])].map((i) => this.ways[i]); for (let d = 0; d < 8; d++) { const a = to(u, DX[d], DY[d]), b = to(o, DX[d], DY[d]); if (a >= 0 && b >= 0) e = this.attempt(e, both, [[u, a], [o, b]]); } }
            if (was - e > 1e-3) again([u, ...this.next[u]]);
        }
        return e;
    }
    keep(ways) { return [this.pos.slice(), ways.map((w) => [w, w.path, w.dirs])]; }
    back([pos, ways]) { for (const [w, path] of ways) if (w.path !== path) this.rip(w); for (let u = 0; u < pos.length; u++) if (pos[u] !== this.pos[u]) this.place(u, pos[u]); for (const [w, path, dirs] of ways) if (path && w.path !== path) { w.path = path; w.dirs = dirs; this.lay(w, 1); } }
    attempt(e, ways, moves) {
        this.tried++; const was = this.keep(ways); for (const w of ways) this.rip(w); if (moves) for (const [u, v] of moves) this.place(u, v); let whole = true; for (const w of ways.slice().sort((a, b) => this.rank[a.i] - this.rank[b.i])) whole = this.route(w) && whole;
        if (whole) { const now = this.energy(); if (now < e - 1e-6) return now; } this.back(was); return e;
    }
    /** All on one side of a line across the map, one corner further or nearer: rows and columns put in and taken out. */
    slide(e) {
        const { W, H } = this; for (const axis of [0, 1]) for (let c = 2; c < (axis ? H : W) - 2; c++) for (const s of [-1, 1]) {
            const where = (v) => (axis ? (v / W) | 0 : v % W), side = (v) => where(v) >= c, moves = [], by = s * (axis ? W : 1), most = axis ? H : W; let fits = true; for (let u = 0; u < this.pos.length; u++) if (side(this.pos[u])) { const k = where(this.pos[u]) + s; if (k < 1 || k >= most - 1) fits = false; moves.push([u, this.pos[u] + by]); }
            if (!fits || !moves.length || moves.length === this.pos.length) continue; const touched = this.ways.filter((w) => w.path.some(side)), was = this.keep(touched), again = []; for (const w of touched) { const whole = w.path.every((v) => side(v) && where(v) + s >= 0 && where(v) + s < most); again.push([w, whole ? w.path.map((v) => v + by) : null, w.dirs]); this.rip(w); }
            for (const [u, v] of moves) this.place(u, v); let whole = true; for (const [w, path, dirs] of again) if (path) { w.path = path; w.dirs = dirs; this.lay(w, 1); } for (const [w, path] of again.sort((a, b) => this.rank[a[0].i] - this.rank[b[0].i])) if (!path) whole = this.route(w) && whole;
            const now = whole ? this.energy() : 1e9; if (now < e - 1e-6) e = now; else this.back(was);
        } return e;
    }
}
