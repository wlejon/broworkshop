/**
 * What a line map is made from: stations joined by lines, laid flat. Where two tracks cross without a station, or a track crosses
 * water, there is a crossing: a node of its own, so that who lies on which side of what can be kept.
 *
 *   network: { stations: { id: { name, x, y } }, lines: [{ id, name, colour, stops: [id, ...] }], water: [{ id, name, wide, points: [[x, y], ...] }] }
 */
const cut = (a, b, c, d) => {
    const rx = b.x - a.x, ry = b.y - a.y, sx = d.x - c.x, sy = d.y - c.y, k = rx * sy - ry * sx; if (Math.abs(k) < 1e-9) return null;
    const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / k, u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / k;
    return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6 ? { t, u } : null;
};
/** Fewer points for the same way: none left out that lies further than `far` from what is kept. */
export function simpler(points, far) {
    if (points.length < 3) return points.slice(); const [ax, ay] = points[0], [bx, by] = points.at(-1), l = Math.hypot(bx - ax, by - ay) || 1; let most = 0, at = 0;
    for (let i = 1; i < points.length - 1; i++) { const d = l > 1e-9 && (ax !== bx || ay !== by) ? Math.abs((points[i][0] - ax) * (by - ay) - (points[i][1] - ay) * (bx - ax)) / l : Math.hypot(points[i][0] - ax, points[i][1] - ay); if (d > most) { most = d; at = i; } }
    return most <= far ? [points[0], points.at(-1)] : [...simpler(points.slice(0, at + 1), far).slice(0, -1), ...simpler(points.slice(at), far)];
}

/** `nodes` by id: x, y, kind 'station' | 'cross' | 'water', links. `links`: a, b, lines (ids), water. */
export function flat({ stations, lines, water = [] }) {
    const nodes = new Map(), links = new Map(), key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    const join = (a, b, line, wet) => { const k = key(a, b); let l = links.get(k); if (!l) links.set(k, l = { a: a < b ? a : b, b: a < b ? b : a, lines: [], water: wet }); if (line && !l.lines.includes(line)) l.lines.push(line); return l; };
    for (const line of lines) {
        if (line.stops.length < 2) throw new Error(`linemap: line '${line.id}' has fewer than two stops`);
        line.stops.forEach((id, i) => {
            const s = stations[id]; if (!s) throw new Error(`linemap: line '${line.id}' stops at '${id}', which is no station`);
            if (!nodes.has(id)) nodes.set(id, { id, x: s.x, y: s.y, kind: 'station', name: s.name ?? id }); if (i && line.stops[i - 1] === id) throw new Error(`linemap: line '${line.id}' stops at '${id}' twice running`); if (i) join(line.stops[i - 1], id, line.id, null);
        });
    }
    for (const w of water) { const box = w.points.flat().filter(Number.isFinite), pts = simpler(w.points, (Math.max(...box) - Math.min(...box)) * 0.012); pts.forEach(([x, y], i) => { nodes.set(`~${w.id}.${i}`, { id: `~${w.id}.${i}`, x, y, kind: 'water' }); if (i) join(`~${w.id}.${i - 1}`, `~${w.id}.${i}`, null, w.id); }); }
    // Crossings: every link is cut at all of its own, in the order they come.
    const all = [...links.values()], cuts = all.map(() => []); let n = 0;
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
        const p = all[i], q = all[j]; if (p.a === q.a || p.a === q.b || p.b === q.a || p.b === q.b) continue; const a = nodes.get(p.a), b = nodes.get(p.b), c = cut(a, b, nodes.get(q.a), nodes.get(q.b)); if (!c) continue;
        const id = `+${[p.a, p.b, q.a, q.b].join('/')}`; nodes.set(id, { id, x: a.x + (b.x - a.x) * c.t, y: a.y + (b.y - a.y) * c.t, kind: 'cross', of: [[p.a, p.b], [q.a, q.b]], wet: !!(p.water || q.water) }); cuts[i].push([c.t, id]); cuts[j].push([c.u, id]); n++;
    }
    const out = []; all.forEach((l, i) => { const way = [l.a, ...cuts[i].sort((p, q) => p[0] - q[0]).map((c) => c[1]), l.b]; for (let k = 1; k < way.length; k++) out.push({ a: way[k - 1], b: way[k], lines: l.lines, water: l.water }); });
    for (const v of nodes.values()) v.links = []; for (const l of out) { nodes.get(l.a).links.push(l); nodes.get(l.b).links.push(l); }
    return { nodes, links: out, crossings: n };
}

/** How much of a gap between stations belongs to an end of a way: half of one at a station, a bank at water, little where tracks cross. */
export const half = (v) => (v.kind === 'station' ? 0.5 : v.wet ? 0.6 : 0.22);

/** The links round a node, as they stand about it (clockwise on a page whose y goes down). */
export const around = (g, id, at = (v) => g.nodes.get(v)) => { const v = at(id); return g.nodes.get(id).links.map((l) => { const o = at(l.a === id ? l.b : l.a); return [Math.atan2(o.y - v.y, o.x - v.x), l]; }).sort((p, q) => p[0] - q[0]).map((p) => p[1]); };
const sameRing = (p, q) => { const n = p.length; if (n < 3) return true; const k = q.indexOf(p[0]); return p.every((x, i) => q[(i + k) % n] === x); };

/**
 * As even as it gets without turning: every stretch between two stations is asked to be 1 long and to point where it points; all of it
 * holds on a little to where it is. What was in the crowded middle gets room, long ways through the suburbs shrink. `hold`: how firmly
 * it stays; nothing changes sides, or it goes only as far as that is so. Returns positions by id.
 */
export function even(g, { hold = 0.02, before = null, holdBefore = 50 } = {}) {
    const ids = [...g.nodes.keys()], at = new Map(ids.map((id, i) => [id, i])), n = ids.length, dry = g.links.filter((l) => !l.water), long = (l) => { const a = g.nodes.get(l.a), b = g.nodes.get(l.b); return Math.hypot(b.x - a.x, b.y - a.y); };
    const real = dry.filter((l) => g.nodes.get(l.a).kind === 'station' && g.nodes.get(l.b).kind === 'station').map(long).sort((a, b) => a - b), unit = real[real.length >> 1] || 1;
    const X0 = ids.map((id) => g.nodes.get(id).x / unit), Y0 = ids.map((id) => g.nodes.get(id).y / unit), part = (id) => half(g.nodes.get(id));
    const pull = g.links.map((l) => { const a = at.get(l.a), b = at.get(l.b), dx = X0[b] - X0[a], dy = Y0[b] - Y0[a], d = Math.hypot(dx, dy) || 1e-6, want = l.water ? d * 0.8 : part(l.a) + part(l.b), w = l.water ? 0.08 : 1; return [a, b, dx / d * want, dy / d * want, w]; });
    const X = X0.slice(), Y = Y0.slice(), W = ids.map((id) => (before?.has(id) ? holdBefore : hold)), wantX = X0.slice(), wantY = Y0.slice();
    // What was on the map before stays by its place there; the rest finds its own beside it.
    if (before) ids.forEach((id, i) => { if (before.has(id)) { const p = before.get(id); wantX[i] = X[i] = p.x; wantY[i] = Y[i] = p.y; } });
    const known = before ? ids.map((id) => before.has(id)) : null; if (before) ids.forEach((id, i) => { if (known[i]) return; W[i] = 0; const near = ids.map((_, k) => k).filter((k) => known[k]).map((k) => [Math.hypot(X0[k] - X0[i], Y0[k] - Y0[i]), k]).sort((p, q) => p[0] - q[0]).slice(0, 4); let sx = 0, sy = 0, s = 0; for (const [d, k] of near) { const w = 1 / (d + 0.05); sx += w * (X[k] + X0[i] - X0[k]); sy += w * (Y[k] + Y0[i] - Y0[k]); s += w; } if (s) { X[i] = sx / s; Y[i] = sy / s; } });
    const links = Array.from({ length: n }, () => []); pull.forEach(([a, b, dx, dy, w]) => { links[a].push([b, -dx, -dy, w]); links[b].push([a, dx, dy, w]); });
    for (let k = 0; k < 900; k++) for (let i = 0; i < n; i++) { let sx = W[i] * wantX[i], sy = W[i] * wantY[i], s = W[i]; for (const [j, dx, dy, w] of links[i]) { sx += w * (X[j] + dx); sy += w * (Y[j] + dy); s += w; } if (s) { X[i] += (sx / s - X[i]) * 1.3; Y[i] += (sy / s - Y[i]) * 1.3; } }
    const rings = ids.map((id) => around(g, id)), place = (f) => new Map(ids.map((id, i) => [id, { x: X0[i] + (X[i] - X0[i]) * f, y: Y0[i] + (Y[i] - Y0[i]) * f }]));
    const good = (p) => ids.every((id, i) => sameRing(rings[i], around(g, id, (v) => p.get(v)))) && !crossed(g, p);
    if (before) return { places: place(1), unit, far: 1 };
    let f = 1; while (f > 0.02 && !good(place(f))) f *= 0.88; return { places: place(f > 0.02 ? f : 0), unit, far: f };
}
/** Whether any two links cross that do not meet. */
export function crossed(g, places) { const L = g.links; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const p = L[i], q = L[j]; if (p.a === q.a || p.a === q.b || p.b === q.a || p.b === q.b) continue; if (cut(places.get(p.a), places.get(p.b), places.get(q.a), places.get(q.b))) return true; } return false; }

/**
 * The same with every plain stop taken out: ways between knots (ends, changes, crossings), each with its `inner` stations in order and
 * `need`, how many gaps between stations it has to have room for.
 */
export function ways(g) {
    const same = (p, q) => p.water === q.water && p.lines.length === q.lines.length && p.lines.every((l) => q.lines.includes(l)), isKnot = (v) => v.kind === 'cross' || v.links.length !== 2 || !same(v.links[0], v.links[1]), knots = new Map(), out = [], done = new Set();
    for (const v of g.nodes.values()) if (isKnot(v)) knots.set(v.id, v);
    // A ring with no knot on it gets one.
    const walk = (from, link) => { const inner = []; let at = from, l = link; for (;;) { done.add(l); at = l.a === at ? l.b : l.a; if (knots.has(at)) break; inner.push(at); const v = g.nodes.get(at); l = v.links[0] === l ? v.links[1] : v.links[0]; } const stations = inner.filter((id) => g.nodes.get(id).kind === 'station'), end = (id) => half(g.nodes.get(id)); out.push({ a: from, b: at, first: link, last: l, inner, stations, lines: link.lines, water: link.water, need: link.water ? 0.4 : stations.length + end(from) + end(at) }); };
    for (const v of knots.values()) for (const l of v.links) if (!done.has(l)) walk(v.id, l);
    for (const l of g.links) if (!done.has(l)) { knots.set(l.a, g.nodes.get(l.a)); walk(l.a, l); }
    // Round each knot, its ways as they stand there.
    const ring = new Map([...knots.keys()].map((id) => [id, around(g, id).map((l) => out.findIndex((w) => (w.a === id && w.first === l) || (w.b === id && w.last === l)))]));
    return { knots, ways: out, ring };
}
