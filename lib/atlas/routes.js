// routes.js — where people settle, and the ways between: over the ground as it is, not across it.
//
//   import { sites, routes } from '/lib/atlas/routes.js';
//   const places = whole(sites(L, { count: 60, apart: 9 }));     // (lib/kit/steps.js whole) the best places first: { x, y, worth, why: ['harbour', 'meeting', 'river'] }
//   const roads = routes(L, places, [[0, 1], [0, 4]]);    // each pair joined: { line, uses, kind }, whole between junctions
//   way(L, roads, places, 0, 7)                           // the quickest by road: { line, km, hours, through }
//
// A way is the cheapest there is: length, and what the climb and the rivers in it cost. One that is there already
// (a pair may name its kind, [0, 1, 2]: the least that uses a way is the way's)
// costs less than new ground, so ways run together and part near where they must. `steep` is the grade that
// doubles the cost: 0.05 for a road, 0.012 for a railway.
import { ease } from './lines.js';

// What the ground is like wherever one could settle, looked over once for each land: cell, slope, whether the sea is
// near and how much of it, and the two waters that meet there.
const looked = new WeakMap();
function* survey(L) {
    if (looked.has(L)) return looked.get(L);
    const { nx, ny, cell, sea, area, to } = L, all = [];
    const wet = (c, r) => { const x = c % nx, y = (c / nx) | 0; let k = 0; for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) { const a = x + u, b = y + v; if (a >= 0 && b >= 0 && a < nx && b < ny && sea[b * nx + a]) k++; } return k / (2 * r + 1) ** 2; };
    for (let y = 2; y < ny - 2; y++) for (let x = 2, c = y * nx + 2; x < nx - 2; x++, c++) {
        if (x === 2) yield;
        if (sea[c]) continue; const steep = L.slope(x * cell, y * cell); if (steep > 0.09) continue;
        const near = wet(c, 1), round = near ? wet(c, 5) : 0;
        // On a river's bank, best where two of a size meet, or where one meets the sea.
        let most = 0, second = 0; for (let d = 0; d < 9; d++) { const e = c + (d % 3 - 1) + ((d / 3 | 0) - 1) * nx; if (sea[e]) continue; if (area[e] > most) most = area[e]; }
        for (let d = 0; d < 9; d++) { const e = c + (d % 3 - 1) + ((d / 3 | 0) - 1) * nx; if (sea[e] || to[e] < 0 || area[e] < 20) continue; const r = to[e]; if (area[r] - area[e] > 0.25 * area[e] && area[e] > second && area[e] < 0.8 * area[r]) second = Math.min(area[e], area[r] - area[e]); }
        all.push({ c, x: x * cell, y: y * cell, steep, near, round, most, second });
    }
    looked.set(L, all); return all;
}
export function* sites(L, { count = 40, apart = 8, edge = 6, keep = [], likes = {}, open = 0 } = {}) {
    const { z } = L, like = { harbour: 1, meeting: 0.7, river: 1, low: 1, ...likes }, found = [];
    for (const [i, { c, x, y, steep, near, round, most, second }] of (yield* survey(L)).entries()) {
        if (i % 2000 === 0) yield;
        if (x < edge || y < edge || x > L.wide - edge || y > L.high - edge) continue;
        const why = []; let worth = 0.5 + like.low * Math.exp(-z[c] / 500) - steep * 14;
        if (near) { why.push('harbour'); worth += like.harbour * (0.5 + 1.1 * Math.max(0, 0.5 - round)); }   // sheltered: little sea round it
        if (most > 30) { why.push('river'); worth += like.river * Math.min(1.3, 0.16 * Math.log2(most / 15)); }
        if (second > 25) { why.push('meeting'); worth += like.meeting * Math.min(1.4, 0.2 * Math.log2(second / 8)); }
        if (!why.length && open && steep < 0.05) { why.push('open'); worth += open * L.noise(x / 3, y / 3 + 50, 2); }
        if (why.length) found.push({ x, y, worth, why, height: z[c] });
    }
    found.sort((a, b) => b.worth - a.worth); const out = keep.slice();
    // The best stand further apart than the rest: a city has its own country round it.
    for (const [i, s] of found.entries()) { if (out.length >= count) break; if (i % 200 === 0) yield; const far = apart * (out.length < count / 12 ? 4 : out.length < count / 4 ? 2 : 1); if (out.every(o => Math.hypot(o.x - s.x, o.y - s.y) > far)) { out.push(s); yield s; } }
    return out;
}

const DX = [1, 1, 0, -1, -1, -1, 0, 1, 2, 1, -1, -2, -2, -1, 1, 2], DY = [0, 1, 1, 1, 0, -1, -1, -1, 1, 2, 2, 1, -1, -2, -2, -1];

/** Which places to join: neighbours with none between them nearer to both (the relative neighbourhood, a little freer). */
export function neighbours(places, { free = 1.0 } = {}) {
    const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), out = [];
    for (let i = 0; i < places.length; i++) for (let j = i + 1; j < places.length; j++) { const l = d(places[i], places[j]) * free; if (places.every((p, k) => k === i || k === j || Math.max(d(p, places[i]), d(p, places[j])) >= l)) out.push([i, j]); }
    return out;
}

export function routes(L, places, pairs, { steep = 0.05, ford = 3, old = 0.4, along = null, line: how = {} } = {}) {
    const { nx, ny, cell, z, sea, area } = L, n = nx * ny, cost = new Float32Array(n), from = new Int32Array(n), seen = new Uint32Array(n), shut = new Uint32Array(n), used = new Map(), kinds = new Map(), missed = []; let turn = 0;
    const key = (a, b) => a < b ? a * n + b : b * n + a, cellOf = p => Math.round(p.y / cell) * nx + Math.round(p.x / cell);
    for (const l of along ?? []) for (let i = 1; i < l.cells.length; i++) used.set(key(l.cells[i - 1], l.cells[i]), 0);
    const heap = [], ks = []; const push = (c, k) => { let i = heap.length; heap.push(c); ks.push(k); while (i) { const p = (i - 1) >> 1; if (ks[p] <= k) break; heap[i] = heap[p]; ks[i] = ks[p]; i = p; } heap[i] = c; ks[i] = k; };
    const pop = () => { const top = heap[0], c = heap.pop(), k = ks.pop(), m = heap.length; if (m) { let i = 0; for (;;) { let s = 2 * i + 1; if (s >= m) break; if (s + 1 < m && ks[s + 1] < ks[s]) s++; if (ks[s] >= k) break; heap[i] = heap[s]; ks[i] = ks[s]; i = s; } heap[i] = c; ks[i] = k; } return top; };
    for (const [i, j, kind = 0] of pairs) {
        const a = cellOf(places[i]), b = cellOf(places[j]), bx = b % nx, by = (b / nx) | 0; turn++; heap.length = ks.length = 0; cost[a] = 0; seen[a] = turn; push(a, 0); let there = false;
        while (heap.length) {
            const c = pop(); if (c === b) { there = true; break; } if (shut[c] === turn) continue; shut[c] = turn; const x = c % nx, y = (c / nx) | 0;
            for (let d = 0; d < 16; d++) {
                const u = x + DX[d], v = y + DY[d]; if (u < 0 || v < 0 || u >= nx || v >= ny) continue; const e = v * nx + u; if (sea[e] || shut[e] === turn) continue;
                if (d > 7) { const m = (y + (DY[d] / 2 | 0)) * nx + x + (DX[d] / 2 | 0); if (sea[m]) continue; }
                const far = Math.hypot(DX[d], DY[d]) * cell, grade = Math.abs(z[e] - z[c]) / (1000 * far); let s = far * (1 + (grade / steep) ** 2);
                if (area[e] > 15 && area[c] <= 15) s += ford * 0.12 * Math.sqrt(area[e] / 15);   // over a river
                else if (area[e] > 15) s *= 1.6;                                                // down its bed
                if (used.has(key(c, e))) s *= old;
                const k = cost[c] + s; if (seen[e] !== turn || k < cost[e]) { seen[e] = turn; cost[e] = k; from[e] = c; push(e, k + old * Math.hypot(u - bx, v - by) * cell); }
            }
        }
        if (!there) { missed.push([i, j]); continue; }
        for (let c = b; c !== a; c = from[c]) { const k = key(c, from[c]); used.set(k, (used.get(k) ?? 0) + 1); kinds.set(k, Math.min(kind, kinds.get(k) ?? kind)); }
    }
    // The ways as lines, whole between places where they part.
    const joins = new Map(), link = (a, b) => { if (!joins.has(a)) joins.set(a, []); joins.get(a).push(b); };
    for (const [k, uses] of used) if (uses) { const a = Math.floor(k / n), b = k % n; link(a, b); link(b, a); }
    const stops = new Set(places.map(cellOf)), node = c => { const l = joins.get(c); return l.length !== 2 || stops.has(c) || kinds.get(key(c, l[0])) !== kinds.get(key(c, l[1])); }, done = new Set(), out = [];
    const walk = (a, b) => { const cells = [a, b]; let uses = used.get(key(a, b)); done.add(key(a, b)); while (!node(cells.at(-1))) { const c = cells.at(-1), e = joins.get(c).find(q => q !== cells.at(-2)); if (e === undefined || done.has(key(c, e))) break; uses = Math.max(uses, used.get(key(c, e))); done.add(key(c, e)); cells.push(e); } out.push({ cells, uses, kind: kinds.get(key(a, b)), line: ease(cells.map(c => [(c % nx) * cell, ((c / nx) | 0) * cell]), { passes: 3, fine: 6, ...how }) }); };
    for (const [c, list] of joins) if (node(c)) for (const e of list) if (!done.has(key(c, e))) walk(c, e);
    for (const [c, list] of joins) for (const e of list) if (!done.has(key(c, e))) walk(c, e);
    out.missed = missed; return out;
}

/**
 * The quickest way by `roads` (from routes()) between two places, `a` and `b`: { line, km, hours, through } with the
 * places passed, or null where no road goes. `speed` is km an hour for each kind of road.
 */
export function way(L, roads, places, a, b, { speed = [80, 60, 35] } = {}) {
    const cellOf = p => Math.round(p.y / L.cell) * L.nx + Math.round(p.x / L.cell), goal = cellOf(places[b]), at = new Map(), best = new Map([[cellOf(places[a]), { t: 0 }]]), open = new Set(best.keys()), done = new Set();
    for (const r of roads) { let km = 0; for (let i = 1; i < r.line.length; i++) km += Math.hypot(r.line[i][0] - r.line[i - 1][0], r.line[i][1] - r.line[i - 1][1]); const p = r.cells[0], q = r.cells.at(-1); for (const [u, v] of [[p, q], [q, p]]) { if (!at.has(u)) at.set(u, []); at.get(u).push({ r, to: v, km, back: u !== p }); } }
    while (open.size) {
        let c = -1; for (const o of open) if (c < 0 || best.get(o).t < best.get(c).t) c = o; open.delete(c); done.add(c);
        if (c === goal) {
            const legs = []; for (let n = best.get(c); n.leg; n = best.get(n.from)) legs.unshift(n); const line = [], name = new Map(places.map((p, i) => [cellOf(p), i])), through = [];
            for (const { leg, from } of legs) { line.push(...(leg.back ? leg.r.line.slice().reverse() : leg.r.line)); if (from !== cellOf(places[a]) && name.has(from)) through.push(name.get(from)); }
            return { line, km: legs.reduce((s, l) => s + l.leg.km, 0), hours: best.get(c).t, through };
        }
        for (const leg of at.get(c) ?? []) { if (done.has(leg.to)) continue; const t = best.get(c).t + leg.km / speed[leg.r.kind]; if (!(best.get(leg.to)?.t <= t)) { best.set(leg.to, { t, leg, from: c }); open.add(leg.to); } }
    }
    return null;
}
