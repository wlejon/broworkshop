/**
 * The pieces of glass between leads, on a grid of cells: found, measured, and cut again where a glazier could not make them.
 * cartoon.js's `leaded()` works with these.
 */
export const CELL = 0.25;
/** Whether the next cell by number is the next in place: the end of a row is not beside the beginning of another. */
const beside = (i, q, W) => Math.abs(i % W - q % W) <= 1;

/** Every cell of a line nearer than `reach` cm is given to `at(cell, distance)`. */
export function along(points, closed, reach, per, W, H, at) {
    const n = points.length, cell = 1 / per;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
        const [ax, ay] = points[i], [bx, by] = points[(i + 1) % n], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1e-9;
        const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach) * per)), x1 = Math.min(W - 1, Math.ceil((Math.max(ax, bx) + reach) * per)), y0 = Math.max(0, Math.floor((Math.min(ay, by) - reach) * per)), y1 = Math.min(H - 1, Math.ceil((Math.max(ay, by) + reach) * per));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const px = (x + 0.5) * cell - ax, py = (y + 0.5) * cell - ay, t = Math.max(0, Math.min(1, (px * dx + py * dy) / l)), d = Math.hypot(px - t * dx, py - t * dy); if (d < reach) at(y * W + x, d); }
    }
}

/** The cells between the leads, gathered into pieces; crumbs under a square centimetre are left to the solder (`crumbs`). */
export function divide(c, leads) {
    const W = Math.ceil(c.wide / CELL), H = Math.ceil(c.high / CELL), wall = new Uint8Array(W * H).fill(2), label = new Int32Array(W * H).fill(-1), pieces = [], crumbs = [];
    for (let y = 0; y < H; y++) { const xs = [], yy = (y + 0.5) * CELL; for (let i = 0, j = c.outline.length - 1; i < c.outline.length; j = i++) { const a = c.outline[i], b = c.outline[j]; if ((a[1] > yy) !== (b[1] > yy)) xs.push((b[0] - a[0]) * (yy - a[1]) / (b[1] - a[1]) + a[0]); } if (xs.length > 1) for (let x = Math.max(0, Math.ceil(Math.min(...xs) / CELL - 0.5)); x < W && (x + 0.5) * CELL < Math.max(...xs); x++) wall[y * W + x] = 0; }
    for (const l of leads) along(l.points, false, CELL * 0.8, 1 / CELL, W, H, (i) => { if (!wall[i]) wall[i] = 1; });
    const queue = new Int32Array(W * H), next = [1, -1, W, -W];
    for (let s = 0; s < W * H; s++) {
        if (wall[s] || label[s] !== -1) continue;
        let head = 0, tail = 0, sx = 0, sy = 0; const id = pieces.length; queue[tail++] = s; label[s] = id;
        while (head < tail) { const i = queue[head++], x = i % W; sx += x; sy += (i - x) / W; for (const d of next) { const q = i + d; if (q < 0 || q >= W * H || (d === 1 && x === W - 1) || (d === -1 && x === 0) || wall[q] || label[q] !== -1) continue; label[q] = id; queue[tail++] = q; } }
        const area = tail * CELL * CELL, at = [(sx / tail + 0.5) * CELL, (sy / tail + 0.5) * CELL], cells = queue.slice(0, tail);
        if (area < 1) { for (const i of cells) label[i] = -2; crumbs.push([at[0], at[1], area]); continue; }
        const votes = new Map(); for (let k = 0; k < 9; k++) { const i = cells[Math.floor((k + 0.5) * tail / 9)], t = c.top((i % W + 0.5) * CELL, (Math.floor(i / W) + 0.5) * CELL); votes.set(t, (votes.get(t) ?? 0) + 1); }
        const shape = Math.max(0, [...votes].sort((a, b) => b[1] - a[1])[0][0]); pieces.push({ id, shape, glass: c.shapes[shape].glass, area, at, cells });
    }
    for (let i = 0; i < W * H; i++) if (label[i] === -2) { label[i] = -1; wall[i] = 1; }
    return { W, H, wall, label, pieces, crumbs };
}

/** A piece's hull, length, the widest circle in it (`thick`), and its worst hollow or hole, at which it would break. */
export function measure(p, g) {
    const { W, H, label } = g, rim = [], of = (i) => [(i % W + 0.5) * CELL, (Math.floor(i / W) + 0.5) * CELL]; let ring = [];
    for (const i of p.cells) { const x = i % W; if (x === 0 || x === W - 1 || i < W || i >= W * (H - 1) || label[i - 1] !== p.id || label[i + 1] !== p.id || label[i - W] !== p.id || label[i + W] !== p.id) { rim.push(of(i)); ring.push(i); } }
    const s = rim.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (list) => { const h = []; for (const q of list) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (q[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (q[0] - h.at(-2)[0]) <= 0) h.pop(); h.push(q); } h.pop(); return h; }, hull = [...half(s), ...half(s.reverse())];
    let long = 0, ends = null; for (const a of hull) for (const b of hull) { const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d > long) { long = d; ends = [a, b]; } }
    const deep = new Set(ring); let d = 0; while (ring.length) { d++; const n = []; for (const i of ring) for (const k of [1, -1, W, -W]) if (beside(i, i + k, W) && label[i + k] === p.id && !deep.has(i + k)) { deep.add(i + k); n.push(i + k); } ring = n; }
    // What lies within the hull and is not the piece: behind one side of the hull each, or a hole.
    let x0 = W, x1 = 0, y0 = H, y1 = 0; for (const [x, y] of hull) { x0 = Math.min(x0, Math.floor(x / CELL)); x1 = Math.max(x1, Math.floor(x / CELL)); y0 = Math.min(y0, Math.floor(y / CELL)); y1 = Math.max(y1, Math.floor(y / CELL)); }
    const w = x1 - x0 + 1, h = y1 - y0 + 1, side = new Int16Array(w * h).fill(-1), n = hull.length, edge = hull.map((a, i) => { const b = hull[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { a, b, l, nx: -(b[1] - a[1]) / l, ny: (b[0] - a[0]) / l }; });
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y + y0) * W + x + x0; if (label[i] === p.id) continue; const px = (x + x0 + 0.5) * CELL, py = (y + y0 + 0.5) * CELL; let out = false; for (const e of edge) if ((px - e.a[0]) * e.nx + (py - e.a[1]) * e.ny < 0) { out = true; break; } if (!out) side[y * w + x] = -2; }
    let hollow = null; const stack = [];
    for (let k = 0; k < w * h; k++) {
        if (side[k] !== -2) continue;
        const cells = []; stack.push(k); side[k] = 0; let open = null, near = 0.6;
        while (stack.length) { const q = stack.pop(), x = q % w, y = (q - x) / w, px = (x + x0 + 0.5) * CELL, py = (y + y0 + 0.5) * CELL; cells.push([px, py]); for (const e of edge) if (e.l > 1) { const v = (px - e.a[0]) * e.nx + (py - e.a[1]) * e.ny; if (v < near) { near = v; open = e; } } if (x > 0 && side[q - 1] === -2) { side[q - 1] = 0; stack.push(q - 1); } if (x < w - 1 && side[q + 1] === -2) { side[q + 1] = 0; stack.push(q + 1); } if (y > 0 && side[q - w] === -2) { side[q - w] = 0; stack.push(q - w); } if (y < h - 1 && side[q + w] === -2) { side[q + w] = 0; stack.push(q + w); } }
        if (cells.length * CELL * CELL < 0.8) continue;
        let most = 0, at = null, into = null, bad;
        if (open) { for (const q of cells) { const v = (q[0] - open.a[0]) * open.nx + (q[1] - open.a[1]) * open.ny; if (v > most) { most = v; at = q; } } into = [open.nx, open.ny]; bad = most / open.l * Math.min(1, most / 2.5); }
        else { for (const q of cells) if (!at || q[1] > at[1]) at = q; into = [0, 1]; most = Math.sqrt(cells.length) * CELL; bad = 9; }
        if (!hollow || bad > hollow.bad) hollow = { bad, deep: most, mouth: open?.l ?? 0, hole: !open, at, into };
    }
    return { rim, hull, long, ends, thick: 2 * d * CELL, hollow };
}

/** The first of some cuts (the cheapest first) that leaves at least `least` cm² of the piece on its smaller side; null when none does. */
export function parting(p, g, cuts, least) {
    const { W, H, label } = g;
    for (const cut of cuts.sort((a, b) => a.cost - b.cost).slice(0, 40)) {
        const wall = new Set(); along(cut.points, false, CELL * 0.8, 1 / CELL, W, H, (i) => { wall.add(i); });
        const start = p.cells.find((i) => !wall.has(i)); if (start === undefined) continue; const seen = new Set([start]), stack = [start]; while (stack.length) { const i = stack.pop(); for (const k of [1, -1, W, -W]) { const q = i + k; if (beside(i, q, W) && label[q] === p.id && !wall.has(q) && !seen.has(q)) { seen.add(q); stack.push(q); } } }
        if (Math.min(seen.size, p.cells.length - wall.size - seen.size) * CELL * CELL >= least) return cut;
    }
    return null;
}

/** The ways straight over a piece from `from`, near the direction `into`, each with its `cost`: its length, more when it turns aside. */
export function across(p, g, from, into, spread) {
    const ways = [], a0 = Math.atan2(into[1], into[0]), on = (x, y) => { const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL); return cx >= 0 && cy >= 0 && cx < g.W && cy < g.H && g.label[cy * g.W + cx] === p.id; };
    for (let k = -10; k <= 10; k++) {
        const a = a0 + spread * k / 10, dx = Math.cos(a), dy = Math.sin(a); let r = 0; while (r < 1.5 && !on(from[0] + dx * r, from[1] + dy * r)) r += 0.1; if (r >= 1.5) continue;
        const r0 = r; while (on(from[0] + dx * r, from[1] + dy * r)) r += 0.1; if (r - r0 < 0.8) continue;
        ways.push({ cost: r * (1 + 0.6 * Math.abs(k / 10)), points: [[from[0] + dx * (r0 - 0.5), from[1] + dy * (r0 - 0.5)], [from[0] + dx * (r + 0.45), from[1] + dy * (r + 0.45)]] });
    }
    return ways;
}
