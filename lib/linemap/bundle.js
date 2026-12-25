/**
 * Lines that share a way, side by side: in which order, so that they cross as little as can be; how far off the middle, so that a line
 * goes straight on where it could; and the drawn way of each, with corners that run parallel.
 */
import { half } from './graph.js';
import { DX, DY } from './route.js';
const perms = (l) => (l.length < 2 ? [l] : l.flatMap((x, i) => perms([...l.slice(0, i), ...l.slice(i + 1)]).map((p) => [x, ...p])));

/** Every way gets `order`: its lines from left to right for one who goes from its a to its b, and `shift`, how many places the lot is off the middle. */
export function sideBySide(r) {
    const { ways, ring, knots } = r, dry = ways.filter((w) => !w.water), shared = dry.filter((w) => w.lines.length > 1); for (const w of dry) { w.order = w.lines.slice(); w.shift = 0; }
    /** Where a line goes on from way `i` at knot `u`; -1 at its end. */
    const on = (u, i, line) => ring[u].find((j) => j !== i && ways[j].lines.includes(line)) ?? -1, seen = (w, u) => (w.B === u ? w.order : w.order.slice().reverse());
    const crossings = (w, u) => { const o = seen(w, u), rg = ring[u], me = rg.indexOf(w.i), rank = (j) => (rg.indexOf(j) - me + rg.length) % rg.length; let c = 0; for (let a = 0; a < o.length; a++) for (let b = a + 1; b < o.length; b++) { const fa = on(u, w.i, o[a]), fb = on(u, w.i, o[b]); if (fa < 0 || fb < 0) continue; if (fa === fb) { const p = seen(ways[fa], u).slice().reverse(); if (p.indexOf(o[a]) > p.indexOf(o[b])) c += 1; } else if (rank(fa) > rank(fb)) c += 1; } return c; };
    const all = () => shared.reduce((s, w) => s + crossings(w, w.A) + crossings(w, w.B), 0); let best = all();
    for (let k = 0; k < 12 && best; k++) { const was = best; for (const w of shared) { let mine = w.order; for (const p of perms(w.lines)) { w.order = p; const c = all(); if (c < best) { best = c; mine = p; } } w.order = mine; } if (best === was) break; }
    // How far off the middle: a line that goes on in the same direction would like to go on in the same place.
    const place = (w, line, u) => { const n = w.order.length, k = w.order.indexOf(line) - (n - 1) / 2 + w.shift; return w.B === u ? k : -k; }, jogs = () => { let c = 0; for (let u = 0; u < knots.length; u++) for (const i of ring[u]) for (const j of ring[u]) if (i < j && !ways[i].water && !ways[j].water && ((r.dirAt(ways[i], u) + 4) & 7) === r.dirAt(ways[j], u)) for (const l of ways[i].lines) if (ways[j].lines.includes(l)) { const d = Math.abs(place(ways[i], l, u) + place(ways[j], l, u)); c += d ? 1 + d : 0; } for (const w of dry) c += 0.4 * Math.abs(w.shift); return c; };
    let j = jogs(); for (let k = 0; k < 10; k++) { const was = j; for (const w of dry) { const old = w.shift, span = w.lines.length === 1 ? 1 : (w.lines.length - 1) / 2; let mine = old; for (let s = -span; s <= span; s += 0.5) { w.shift = s; const c = jogs(); if (c < j - 1e-9) { j = c; mine = s; } } w.shift = mine; } if (was - j < 1e-9) break; }
    return { crossings: best, jogs: j };
}

/** Where the plain stops of a way are along it, in corners of the grid, even and not on a bend. */
export function stopsOn(r, w) {
    const part = (id) => half(r.net.knots.get(id)), first = part(w.a) + 0.5, units = part(w.a) + part(w.b) + w.stations.length, L = r.long(w), bends = []; let l = 0; w.dirs.forEach((d, k) => { l += d & 1 ? Math.SQRT2 : 1; if (w.dirs[k + 1] !== undefined && w.dirs[k + 1] !== d) bends.push(l); });
    return w.stations.map((id, i) => { let s = (first + i) / units * L; for (const b of bends) if (Math.abs(s - b) < 0.5) s = s < b ? b - 0.5 : b + 0.5; return { id, s: Math.max(0.6, Math.min(L - 0.6, s)) }; });
}
/** A place along a way, and which way it goes there. */
export function along(r, w, s) { for (let k = 0; k < w.dirs.length; k++) { const l = w.dirs[k] & 1 ? Math.SQRT2 : 1; if (s <= l || k === w.dirs.length - 1) { const v = w.path[k], t = s / l; return { x: v % r.W + DX[w.dirs[k]] * t, y: ((v / r.W) | 0) + DY[w.dirs[k]] * t, dir: w.dirs[k] }; } s -= l; } }

/**
 * All as it is to be drawn. `gap` px between stations, `pitch` px between lines side by side, `bend` px the least radius. Gives `lines`:
 * `{ id, colour, corners: [{ x, y, r }] }`, `stations` by id: `{ x, y, spots: [[x, y, line]], change, end, dir }`, `water`.
 */
export function drawn(r, network, { gap = 64, pitch = 7, bend = 12 } = {}) {
    const K = gap / r.grain, { ways, ring } = r, unit = (d) => { const l = d & 1 ? Math.SQRT1_2 : 1; return [DX[d] * l, DY[d] * l]; }, P = (v) => [(v % r.W) * K, ((v / r.W) | 0) * K], stations = {}, byEnds = (a, b, line) => ways.find((w) => !w.water && w.lines.includes(line) && ((w.a === a && (w.stations[0] ?? w.b) === b) || (w.b === a && (w.stations.at(-1) ?? w.a) === b)));
    const spot = (id, x, y, line, dir) => { const s = stations[id] ??= { id, name: network.stations[id].name ?? id, spots: [], dirs: [], lines: [] }; if (!s.spots.some((p) => p[2] === line && Math.hypot(p[0] - x, p[1] - y) < 0.5)) s.spots.push([x, y, line]); if (!s.lines.includes(line)) s.lines.push(line); if (dir !== undefined && !s.dirs.includes(dir)) s.dirs.push(dir); };
    const lines = network.lines.map((line) => {
        // Its ways one after another, found by walking its stops from knot to knot.
        const steps = [], stops = line.stops; let i = 0; const cross = (id) => r.at.has(id);
        let here = stops[0], from = null, back = null; if (!cross(here)) { const at = stops.findIndex(cross); if (at < 0) throw new Error(`linemap: line '${line.id}' touches no knot`); stops.push(...stops.slice(1, at + 1)); stops.splice(0, at); here = stops[0]; }
        const want = stops.slice(1); while (want.length) {
            const w = ways.find((q) => q !== from && !q.water && q.lines.includes(line.id) && (q.a === here || q.b === here) && leads(r, q, here, want, line.id, q)) ?? null; if (!w) throw new Error(`linemap: lost line '${line.id}' after '${here}'`); const fwd = w.a === here && !(w.b === here && w.stations.at(-1) === want[0] && w.stations[0] !== want[0]); steps.push([w, fwd]);
            for (const s of fwd ? w.stations : w.stations.slice().reverse()) if (want[0] === s) want.shift(); here = fwd ? w.b : w.a; if (want[0] === here) want.shift(); from = w; back = fwd; if (++i > 400) break;
        }
        // Straight runs, each off the middle by its place.
        const runs = []; for (const [w, fwd] of steps) { const n = w.order.length, off = (w.order.indexOf(line.id) - (n - 1) / 2 + w.shift) * pitch * (fwd ? 1 : -1), path = fwd ? w.path : w.path.slice().reverse(), dirs = fwd ? w.dirs : w.dirs.slice().reverse().map((d) => (d + 4) & 7); dirs.forEach((d, k) => { const last = runs.at(-1); if (last && last.d === d && last.off === off) last.to = path[k + 1]; else runs.push({ d, off, from: path[k], to: path[k + 1] }); }); }
        // A corner at one of its own stations is no rounder than lets it still pass through the mark.
        const called = new Set(line.stops.filter(cross).map((id) => r.pos[r.at.get(id)])), side = (run) => { const [ux, uy] = unit(run.d); return [-uy * run.off, ux * run.off]; }, corners = [], first = runs[0], [ax, ay] = P(first.from), [sx, sy] = side(first), ringed = runs[0].from === runs.at(-1).to && runs.length > 2; const meet = (p, q) => {
            const [cx, cy] = P(q.from), t = ((q.d - p.d + 12) & 7) - 4, a = side(p), b = side(q); if (t === 0) { const [ux, uy] = unit(p.d), k = Math.max(5, Math.abs(p.off - q.off) * 1.1); return [{ x: cx + a[0] - ux * k, y: cy + a[1] - uy * k, r: bend }, { x: cx + b[0] + ux * k, y: cy + b[1] + uy * k, r: bend }]; }
            // Where both offset lines meet; the outer one of a bend has the wider corner.
            const [px, py] = unit(p.d), [qx, qy] = unit(q.d), k = px * qy - py * qx, dx = b[0] - a[0], dy = b[1] - a[1], s = Math.abs(k) < 1e-6 ? 0 : (dx * qy - dy * qx) / k; return [{ x: cx + a[0] + px * s, y: cy + a[1] + py * s, r: Math.max(4, Math.min(called.has(q.from) ? pitch * 0.7 / (1 / Math.cos(Math.abs(t) * Math.PI / 8) - 1) : 1e9, bend + 2.5 * pitch - Math.sign(t) * (p.off + q.off) / 2)) }];
        };
        if (!ringed) corners.push({ x: ax + sx, y: ay + sy, r: 0 }); for (let k = 1; k < runs.length; k++) corners.push(...meet(runs[k - 1], runs[k])); if (ringed) corners.push(...meet(runs.at(-1), { ...runs[0] })); else { const l = runs.at(-1), [bx, by] = P(l.to), [tx, ty] = side(l); corners.push({ x: bx + tx, y: by + ty, r: 0 }); }
        // Its stops, on the line itself.
        const foot = (x, y) => nearest(corners, ringed, x, y); steps.forEach(([w, fwd]) => { for (const { id, s } of stopsOn(r, w)) { const p = along(r, w, s), n = w.order.length, off = (w.order.indexOf(line.id) - (n - 1) / 2 + w.shift) * pitch, [ux, uy] = unit(p.dir); spot(id, p.x * K - uy * off, p.y * K + ux * off, line.id, p.dir & 3); } for (const [id, d] of [[w.a, w.dirs[0]], [w.b, w.dirs.at(-1)]]) if (r.net.knots.get(id).kind === 'station' && line.stops.includes(id)) { const [x, y] = P(r.pos[r.at.get(id)]), f = foot(x, y); spot(id, f[0], f[1], line.id, d & 3); } void fwd; });
        return { id: line.id, name: line.name, colour: line.colour, corners, ring: ringed };
    });
    for (const s of Object.values(stations)) { const xs = s.spots.map((p) => p[0]), ys = s.spots.map((p) => p[1]); s.x = (Math.min(...xs) + Math.max(...xs)) / 2; s.y = (Math.min(...ys) + Math.max(...ys)) / 2; s.change = s.lines.length > 1; s.end = r.at.has(s.id) && ring[r.at.get(s.id)].filter((i) => !ways[i].water).length === 1; }
    const water = (network.water ?? []).map((w) => { const own = ways.filter((q) => q.water === w.id), pts = []; let at = own.find((q) => q.a === `~${w.id}.0` || q.b === `~${w.id}.0`), id = `~${w.id}.0`, last = null; while (at) { const fwd = at.a === id, path = fwd ? at.path : at.path.slice().reverse(); for (const v of path) { const p = P(v); if (!pts.length || pts.at(-1)[0] !== p[0] || pts.at(-1)[1] !== p[1]) pts.push(p); } id = fwd ? at.b : at.a; last = at; at = own.find((q) => q !== last && (q.a === id || q.b === id)); } return { id: w.id, name: w.name, corners: pts.filter((p, i) => !i || i === pts.length - 1 || Math.abs((p[0] - pts[i - 1][0]) * (pts[i + 1][1] - p[1]) - (p[1] - pts[i - 1][1]) * (pts[i + 1][0] - p[0])) > 1e-6).map(([x, y]) => ({ x, y, r: gap * 0.5 })) }; });
    // It comes from beyond the page and goes on beyond it.
    for (const w of water) for (const [a, b] of w.corners.length > 1 ? [[w.corners[0], w.corners[1]], [w.corners.at(-1), w.corners.at(-2)]] : []) { const l = Math.hypot(a.x - b.x, a.y - b.y), ux = (a.x - b.x) / l, uy = (a.y - b.y) / l; a.x += ux * gap * 30; a.y += uy * gap * 30; }
    const xs = Object.values(stations).map((s) => s.x), ys = Object.values(stations).map((s) => s.y); return { lines, stations, water, gap, pitch, box: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) } };
}
/** Whether way `q`, left from `here`, goes by the stops the line wants next. */
function leads(r, q, here, want, line, was) {
    const go = (w, id, k, deep) => { for (const fwd of w.a === w.b ? [true, false] : [w.a === id]) { let i = k, ok = true; for (const s of fwd ? w.stations : w.stations.slice().reverse()) if (want[i++] !== s) ok = false; if (!ok) continue; const end = fwd ? w.b : w.a; if (r.net.knots.get(end).kind === 'station') { if (want[i] === end) return true; continue; } if (deep < 12 && r.ways.some((n) => n !== w && !n.water && n.lines.includes(line) && (n.a === end || n.b === end) && go(n, end, i, deep + 1))) return true; } return false; };
    return go(was, here, 0, 0);
}
/** The place on a drawn way that is nearest. */
export function nearest(corners, ringed, x, y) { let best = null, far = 1e9; const n = corners.length; for (let k = ringed ? 0 : 1; k < n; k++) { const a = corners[(k - 1 + n) % n], b = corners[k], ux = b.x - a.x, uy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * ux + (y - a.y) * uy) / (ux * ux + uy * uy || 1))), px = a.x + ux * t, py = a.y + uy * t, d = Math.hypot(px - x, py - y); if (d < far - 1e-9) { far = d; best = [px, py]; } } return best; }
