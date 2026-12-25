/**
 * From the city as it is to its map, and from one map to the next: every line, station and shore in both, point for point.
 *
 *   const p = plan(network, map);                 // the lines where they really run, at the map's scale and place
 *   const m = morph(p, laid(map));                // or morph(laid(old), laid(next))
 *   const { lines, stations, water } = m(t);      // 0 to 1
 *
 * A state has `lines` by id: one list of points to each stretch from stop to stop; `stops` by line; `stations` by id: x, y, spots by line; `water` by id.
 */
import { trace } from './draw.js';

/** The points of a drawn way with its corners rounded. */
export function flatten(corners, ring = false) {
    const out = []; let x = 0, y = 0; const to = (a, b) => { if (!out.length || Math.hypot(a - x, b - y) > 0.01) out.push([a, b]); x = a; y = b; };
    trace({ beginPath() {}, moveTo: to, lineTo: to, closePath() { to(out[0][0], out[0][1]); }, arcTo(cx, cy, qx, qy, r) {
        const ul = Math.hypot(x - cx, y - cy), vl = Math.hypot(qx - cx, qy - cy), ux = (x - cx) / ul, uy = (y - cy) / ul, vx = (qx - cx) / vl, vy = (qy - cy) / vl, half = Math.acos(Math.max(-1, Math.min(1, ux * vx + uy * vy))) / 2, d = r / Math.tan(half), mx = ux + vx, my = uy + vy, ml = Math.hypot(mx, my), ox = cx + mx / ml * r / Math.sin(half), oy = cy + my / ml * r / Math.sin(half), a = Math.atan2(cy + uy * d - oy, cx + ux * d - ox); let by = Math.atan2(cy + vy * d - oy, cx + vx * d - ox) - a; if (by > Math.PI) by -= 2 * Math.PI; if (by < -Math.PI) by += 2 * Math.PI;
        const n = Math.max(2, Math.ceil(Math.abs(by) / 0.12)); for (let k = 0; k <= n; k++) to(ox + r * Math.cos(a + by * k / n), oy + r * Math.sin(a + by * k / n));
    } }, corners, ring); return out;
}
const lengths = (p) => { const s = [0]; for (let k = 1; k < p.length; k++) s.push(s[k - 1] + Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1])); return s; };
/** `n` + 1 points from `a` to `b` along a way, evenly. */
function piece(p, s, a, b, n) { const out = []; let k = 1; for (let i = 0; i <= n; i++) { const at = a + (b - a) * i / n; while (k < p.length - 1 && s[k] < at) k++; const t = Math.max(0, Math.min(1, (at - s[k - 1]) / (s[k] - s[k - 1] || 1))); out.push([p[k - 1][0] + (p[k][0] - p[k - 1][0]) * t, p[k - 1][1] + (p[k][1] - p[k - 1][1]) * t]); } return out; }
/** How far along a way it is nearest to a place, from `low` on: the first time it is as near as it gets. */
function meets(p, s, x, y, low) { let far = 1e9; const all = []; for (let k = 1; k < p.length; k++) { if (s[k] < low) continue; const [ax, ay] = p[k - 1], ux = p[k][0] - ax, uy = p[k][1] - ay, l = ux * ux + uy * uy || 1, t = Math.max(Math.max(0, (low - s[k - 1]) / (s[k] - s[k - 1] || 1)), Math.min(1, ((x - ax) * ux + (y - ay) * uy) / l)), d = Math.hypot(ax + ux * t - x, ay + uy * t - y); far = Math.min(far, d); all.push([d, s[k - 1] + (s[k] - s[k - 1]) * t]); } return all.find((q) => q[0] <= far + 0.5)[1]; }

const STEPS = 90, SHORE = 700;
/** A laid map as a state. */
export function laid(map) {
    const lines = {}, stops = {}, stations = {}; for (const s of Object.values(map.stations)) { const by = {}; for (const [x, y, l] of s.spots) by[l] ??= [x, y]; stations[s.id] = { x: s.x, y: s.y, spots: by }; }
    for (const l of map.lines) {
        let p = flatten(l.corners, l.ring), s = lengths(p); const spot = (id) => stations[id].spots[l.id];
        if (l.ring) { const [x, y] = spot(l.stops[0]), a = meets(p, s, x, y, 0), k = s.findIndex((v) => v > a), here = piece(p, s, a, a, 1)[0]; p = [here, ...p.slice(k), ...p.slice(1, k), here]; s = lengths(p); }
        let low = 0; const at = l.stops.map((id, i) => { if (l.ring && i === l.stops.length - 1) return s.at(-1); if (l.ring && !i) return 0; const [x, y] = spot(id); return low = meets(p, s, x, y, low); }); if (!l.ring) { at[0] = 0; at[at.length - 1] = s.at(-1); }
        const own = lines[l.id] = at.slice(1).map((b, i) => piece(p, s, at[i], b, STEPS)); stops[l.id] = l.stops;
        // Where a corner is rounded at a plain stop, the stop is on the line, not on the corner; the mark of a change is wide enough, and stays straight.
        l.stops.forEach((id, i) => { if (!map.stations[id].change) stations[id].spots[l.id] = i ? own[i - 1][STEPS] : own[0][0]; });
    }
    return { lines, stops, stations, water: Object.fromEntries(map.water.filter((w) => w.corners.length > 1).map((w) => { const p = flatten(w.corners), s = lengths(p), over = map.gap * 26; return [w.id, piece(p, s, over, s.at(-1) - over, SHORE)]; })) };
}

/** How a place in the city comes to the map's paper: turned nowhere, only as large and where it lies on the whole nearest to its place on the map. */
export function fit(network, map) { const ids = Object.keys(map.stations), n = ids.length, mean = (f) => ids.reduce((s, id) => s + f(id), 0) / n, S = network.stations, M = map.stations, ax = mean((i) => S[i].x), ay = mean((i) => S[i].y), bx = mean((i) => M[i].x), by = mean((i) => M[i].y), k = ids.reduce((s, i) => s + (S[i].x - ax) * (M[i].x - bx) + (S[i].y - ay) * (M[i].y - by), 0) / ids.reduce((s, i) => s + (S[i].x - ax) ** 2 + (S[i].y - ay) ** 2, 0); return { scale: k, to: (x, y) => [bx + (x - ax) * k, by + (y - ay) * k] }; }

/** The lines as they really run: soft curves from station to station, those that share a track side by side in the order the map has them. */
export function plan(network, map, { pitch = map.pitch, on = fit(network, map) } = {}) {
    const at = Object.fromEntries(Object.keys(map.stations).map((id) => [id, on.to(network.stations[id].x, network.stations[id].y)])), links = new Map(), key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`), order = new Map();
    // Side by side as on the map: from left to right for one who goes from the first name to the second.
    for (const w of map.grid.ways) if (!w.water) { // (A way that ends where it crosses something goes on to the station beyond.)
        const knot = (id) => map.grid.net.knots.get(id), on2 = (id, from) => { const pair = knot(id).of?.find((p) => p.includes(from)); return pair ? pair.find((o) => o !== from) : id; }, way = [on2(w.a, w.stations[0] ?? w.b), ...w.stations, on2(w.b, w.stations.at(-1) ?? w.a)]; for (let k = 1; k < way.length; k++) order.set(key(way[k - 1], way[k]), way[k - 1] < way[k] ? w.order : w.order.slice().reverse()); }
    for (const l of map.lines) for (let k = 1; k < l.stops.length; k++) { const id = key(l.stops[k - 1], l.stops[k]), e = links.get(id) ?? { lines: [], ends: {} }; links.set(id, e); e.lines.push(l.id); for (const [i, o] of [[k - 1, k - 2], [k, k + 1]]) { const n = l.stops.length, far = o >= 0 && o < n ? l.stops[o] : l.ring ? l.stops[o < 0 ? n - 2 : 1] : null; if (far) (e.ends[l.stops[i]] ??= []).push(far); } }
    const curve = (a, b) => { const e = links.get(key(a, b)), p = at[a], q = at[b], l = Math.hypot(q[0] - p[0], q[1] - p[1]), lean = (id, from, s) => { let x = 0, y = 0; for (const o of e.ends[id] ?? []) { const dx = s * (from[0] - at[o][0]), dy = s * (from[1] - at[o][1]), d = Math.hypot(dx, dy) || 1; x += dx / d; y += dy / d; } const d = Math.hypot(x, y); return d > 1e-6 ? [x / d, y / d] : [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; }, u = lean(a, q, 1), v = lean(b, p, -1);
        return Array.from({ length: STEPS + 1 }, (_, i) => { const t = i / STEPS, h = t * t * (3 - 2 * t), f = t * (1 - t) * (1 - t) * l, g = t * t * (t - 1) * l; return [p[0] + (q[0] - p[0]) * h + u[0] * f + v[0] * g, p[1] + (q[1] - p[1]) * h + u[1] * f + v[1] * g]; }); };
    const lines = {}, stations = Object.fromEntries(Object.entries(at).map(([id, [x, y]]) => [id, { x, y, spots: {} }]));
    for (const l of map.lines) {
        const all = []; for (let k = 1; k < l.stops.length; k++) { const a = l.stops[k - 1], b = l.stops[k], id = key(a, b), o = order.get(id) ?? links.get(id).lines, off = (o.indexOf(l.id) - (o.length - 1) / 2) * pitch * (a < b ? 1 : -1), p = a < b ? curve(a, b) : curve(b, a).reverse(); all.push([p, off]); }
        // From one place beside the others to the next within a third of the way, half of it before the station.
        lines[l.id] = all.map(([p, off], i) => { const ring = l.ring, a = all[i - 1] ?? (ring ? all.at(-1) : null), b = all[i + 1] ?? (ring ? all[0] : null), ease = (t) => t * t * (3 - 2 * t); return p.map(([x, y], k) => { const q = p[Math.min(k + 1, STEPS)], r = p[Math.max(k - 1, 0)], d = Math.hypot(q[0] - r[0], q[1] - r[1]) || 1, t = k / STEPS; let o = off; if (a && t < 0.3) o += ((a[1] - off) / 2) * (1 - ease(t / 0.3)); if (b && t > 0.7) o += ((b[1] - off) / 2) * ease((t - 0.7) / 0.3); return [x - (q[1] - r[1]) / d * o, y + (q[0] - r[0]) / d * o]; }); });
        // Where two stretches meet they meet: each gives half of what is between them.
        const own = lines[l.id]; own.forEach((p, i) => { const q = own[i + 1] ?? (l.ring ? own[0] : null); if (!q) return; const dx = (q[0][0] - p[STEPS][0]) / 2, dy = (q[0][1] - p[STEPS][1]) / 2, n = STEPS / 3; for (let k = 0; k < n; k++) { const f = 1 - k / n; p[STEPS - k] = [p[STEPS - k][0] + dx * f, p[STEPS - k][1] + dy * f]; q[k] = [q[k][0] - dx * f, q[k][1] - dy * f]; } });
        own.forEach((p, i) => { stations[l.stops[i]].spots[l.id] ??= p[0]; if (i === all.length - 1) stations[l.stops[i + 1]].spots[l.id] ??= p.at(-1); });
    }
    const water = Object.fromEntries((network.water ?? []).map((w) => { const p = w.points.map(([x, y]) => on.to(x, y)), soft = []; for (let k = 1; k < p.length; k++) { const a = p[k - 2] ?? p[k - 1], b = p[k - 1], c = p[k], d = p[k + 1] ?? c; for (let i = 0; i < 12; i++) { const t = i / 12, f = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t); soft.push([f(0), f(1)]); } } soft.push(p.at(-1)); return [w.id, piece(soft, lengths(soft), 0, lengths(soft).at(-1), SHORE)]; }));
    return { lines, stops: Object.fromEntries(map.lines.map((l) => [l.id, l.stops])), stations, water };
}

/** What is in both states goes from one to the other; what is only in the second goes along with the stations it is joined to, a new station with the nearest old one. */
export function morph(from, to) {
    const old = Object.keys(to.stations).filter((id) => from.stations[id]), off = {}; for (const id in to.stations) { const s = to.stations[id]; let k = from.stations[id] ? id : null, far = 1e18; if (!k) for (const o of old) { const p = to.stations[o], d = (p.x - s.x) ** 2 + (p.y - s.y) ** 2; if (d < far) { far = d; k = o; } } off[id] = k ? [from.stations[k].x - to.stations[k].x, from.stations[k].y - to.stations[k].y] : [0, 0]; }
    const along = (id, l, t) => l.map((p, i) => { const a = off[to.stops[id][i]], b = off[to.stops[id][i + 1]], n = p.length - 1; return p.map(([x, y], k) => [x + (a[0] + (b[0] - a[0]) * k / n) * (1 - t), y + (a[1] + (b[1] - a[1]) * k / n) * (1 - t)]); });
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], way = (a, b, t) => (a && a.length === b.length ? b.map((p, k) => mix(a[k], p, t)) : b);
    return (t) => ({
        lines: Object.fromEntries(Object.entries(to.lines).map(([id, l]) => { const o = from.lines[id]; return [id, o && o.length === l.length ? l.map((p, i) => way(o[i], p, t)) : along(id, l, t)]; })),
        stations: Object.fromEntries(Object.entries(to.stations).map(([id, s]) => { const [ox, oy] = off[id], shift = ([a, b]) => [a + ox, b + oy], o = from.stations[id]?.spots, [x, y] = mix(shift([s.x, s.y]), [s.x, s.y], t); return [id, { x, y, spots: Object.fromEntries(Object.entries(s.spots).map(([l, p]) => [l, mix(o?.[l] ?? shift(p), p, t)])) }]; })),
        water: Object.fromEntries(Object.entries(to.water).map(([id, w]) => [id, way(from.water[id], w, t)])),
    });
}
