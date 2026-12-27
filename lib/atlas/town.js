// town.js — a town's plan: the ways that come in are its first streets, the rest grow off them, houses stand along all.
//
//   import { town } from '/lib/atlas/town.js';
//   const T = whole(town({ x, y, radius: 0.9, seed: 4, ways, free }));   // (lib/kit/steps.js whole, or in steps) km; ways: lines that come in; free(x, y): may be built on
//   T.streets                                  // { line, wide } widest first, wide in metres
//   T.houses                                   // Float32Array, five each: x, y, along, deep (km), the angle they stand at
//   T.church, T.square                         // [x, y, angle]; an outline; null where there is no room
const TAU = 2 * Math.PI;

export function* town({ x: cx, y: cy, radius, seed = 1, ways = [], free: open = () => true }) {
    // Asked at every step of every street, so each square of 10 m is asked about once.
    const G = 0.01, half = Math.ceil(radius * 1.5 / G), across = 2 * half + 1, known = new Uint8Array(across * across);
    const free = (x, y) => { const i = Math.round((x - cx) / G) + half, j = Math.round((y - cy) / G) + half; if (i < 0 || j < 0 || i >= across || j >= across) return false; const k = j * across + i; return (known[k] ||= open(cx + (i - half) * G, cy + (j - half) * G) ? 1 : 2) === 1; };
    let s = seed * 2654435761 >>> 0; const dice = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const lobes = [dice() * TAU, dice() * TAU, dice() * TAU], edge = a => radius * (1 + 0.16 * Math.sin(2 * a + lobes[0]) + 0.11 * Math.sin(3 * a + lobes[1]) + 0.07 * Math.sin(5 * a + lobes[2]));
    const inside = (x, y) => Math.hypot(x - cx, y - cy) < edge(Math.atan2(y - cy, x - cx)) && free(x, y);
    // Streets as points a few metres apart, found again by the square they are in.
    const CELL = 0.05, grid = new Map(), key = (x, y) => Math.floor(x / CELL) * 1048576 + Math.floor(y / CELL), streets = [];
    const near = (x, y, r, but = -1) => { let best = r, hit = null; const m = Math.ceil(r / CELL); for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) for (const p of grid.get(key(x + i * CELL, y + j * CELL)) ?? []) { if (p[2] === but) continue; const d = Math.hypot(p[0] - x, p[1] - y); if (d < best) { best = d; hit = p; } } return hit; };
    const lay = (line, wide) => { const id = streets.length; streets.push({ line, wide }); for (let i = 1; i < line.length; i++) { const [a, b] = line[i - 1], [c, d] = line[i], n = Math.max(1, Math.ceil(Math.hypot(c - a, d - b) / 0.012)); for (let k = 0; k <= n; k++) { const p = [a + (c - a) * k / n, b + (d - b) * k / n, id, Math.atan2(d - b, c - a)], q = key(p[0], p[1]); let g = grid.get(q); if (!g) grid.set(q, g = []); g.push(p); } } return id; };
    for (const w of ways) {
        let run = []; const flush = () => { if (run.length > 1) lay(run, 9); run = []; };
        for (let i = 1; i < w.length; i++) { const [a, b] = w[i - 1], [c, d] = w[i], n = Math.max(1, Math.ceil(Math.hypot(c - a, d - b) / 0.03)); for (let k = 0; k < n; k++) { const x = a + (c - a) * k / n, y = b + (d - b) * k / n; if (Math.hypot(x - cx, y - cy) < edge(Math.atan2(y - cy, x - cx)) * 1.02) run.push([x, y]); else flush(); } }
        flush();
    }
    if (!streets.length) { const a = dice() * TAU, r = radius * 0.8, l = []; for (let t = -1; t <= 1.001; t += 0.1) l.push([cx + Math.cos(a) * r * t, cy + Math.sin(a) * r * t]); lay(l, 8); }
    // Side streets, off to left and right, until they meet another or the town ends. Closer set toward the middle.
    const grow = (px, py, a, wide, most, own) => {
        const line = [[px, py]]; let x = px, y = py, h = a, l = 0, met = false;
        while (l < most) { h += (dice() - 0.5) * 0.10; x += Math.cos(h) * 0.018; y += Math.sin(h) * 0.018; l += 0.018; if (!inside(x, y)) break; const hit = l > 0.03 ? near(x, y, 0.024, own) : null; if (hit) { line.push([hit[0], hit[1]]); met = true; break; } if (l > 0.05 && !met) { const by = near(x, y, 0.034, own); if (by && Math.abs(Math.sin(by[3] - h)) < 0.6) break; } line.push([x, y]); }
        return l > 0.045 ? lay(line, wide) : -1;
    };
    for (let from = 0, round = 0; round < 5 && from < streets.length; round++) {
        const until = streets.length;
        for (let i = from; i < until; i++) {
            yield; const { line } = streets[i]; let run = 0, next = [0.03 + dice() * 0.05, 0.03 + dice() * 0.05];
            for (let j = 1; j < line.length; j++) {
                const [a, b] = line[j - 1], [c, d] = line[j], l = Math.hypot(c - a, d - b), h = Math.atan2(d - b, c - a); run += l; const out = Math.min(1, Math.hypot(c - cx, d - cy) / radius);
                for (const side of [0, 1]) if (run > next[side]) { next[side] = run + (0.065 + 0.075 * out) * (0.75 + 0.6 * dice()); if (dice() < 0.92 - 0.25 * out) grow(c, d, h + (side ? 1 : -1) * (Math.PI / 2 + (dice() - 0.5) * 0.22), round < 1 ? 6.5 : 5, (0.5 - 0.06 * round) * (0.4 + dice()) * Math.min(1, radius * 1.6) + 0.06, i); }
            }
        }
        from = until;
    }
    // Houses side by side along each street, touching in the middle of the town, apart at its edge.
    const houses = [], built = new Map(), clash = (x, y, r) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const p of built.get(key(x + i * CELL, y + j * CELL)) ?? []) if (Math.hypot(p[0] - x, p[1] - y) < (p[2] + r) * 0.86) return true; return false; };
    const put = (x, y, w, d, a) => { const q = key(x, y); let g = built.get(q); if (!g) built.set(q, g = []); g.push([x, y, Math.max(w, d) / 2]); houses.push(x, y, w, d, a); };
    let church = null, square = null;
    {   // On the street nearest the middle that has dry, level room beside it.
        const w = 0.026 + 0.02 * radius, d = 0.02 + 0.012 * radius, spots = streets.flatMap(t => t.line.map((p, i) => [p, t.line[Math.min(t.line.length - 1, i + 1)], t.line[Math.max(0, i - 1)]])).map(([p, b, a]) => [p[0], p[1], Math.atan2(b[1] - a[1], b[0] - a[0]), Math.hypot(p[0] - cx, p[1] - cy)]).sort((a, b) => a[3] - b[3]);
        find: for (const m of spots) for (const side of [0, Math.PI]) {
            const a = m[2] + side, c = Math.cos(a), t = Math.sin(a), x = m[0] - t * (d + 0.004), y = m[1] + c * (d + 0.004), place = (u, v) => [x + u * c - v * t, y + u * t + v * c], all = [[-w, -d], [w, -d], [w, d], [-w, d]].map(q => place(...q)), end = place(0, d + 0.022);
            if (![...all, end, place(0, d + 0.035)].every(q => free(...q))) continue;
            square = all; church = [...end, a]; for (const q of [[0, 0], [-w * 0.6, 0], [w * 0.6, 0], [0, d + 0.02]]) { const [px, py] = place(...q), k = key(px, py); let g = built.get(k); if (!g) built.set(k, g = []); g.push([px, py, Math.max(w, d) * 0.62]); }
            break find;
        }
    }
    for (const [i, { line, wide }] of streets.entries()) for (const side of [-1, 1]) {
        yield; let skip = 0.008;
        for (let j = 1; j < line.length; j++) {
            const [a, b] = line[j - 1], [c, d] = line[j], l = Math.hypot(c - a, d - b), h = Math.atan2(d - b, c - a); let t = skip;
            while (t < l) {
                const u = a + (c - a) * t / l, v = b + (d - b) * t / l, out = Math.min(1.2, Math.hypot(u - cx, v - cy) / radius), w = (0.008 + 0.008 * dice() + (out < 0.35 ? 0.004 : 0)), deep = 0.0085 + 0.005 * dice(), back = wide / 2000 + 0.002 + 0.004 * out + deep / 2;
                const x = u - Math.sin(h) * back * side, y = v + Math.cos(h) * back * side;
                if (dice() < 1.05 - 0.55 * out && inside(x, y) && !near(x, y, deep / 2 + 0.0045, i) && !clash(x, y, Math.max(w, deep) / 2)) put(x, y, w, deep, h);
                t += w * (1.02 + 1.5 * out * out * dice()) + 0.0005;
            }
            skip = t - l;
        }
    }
    return { x: cx, y: cy, radius, streets, houses: new Float32Array(houses), church, square };
}
