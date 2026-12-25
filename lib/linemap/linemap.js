/**
 * A line map that lays itself out: from where the stations are and which lines call at them to a map one can read.
 *
 *   const map = linemap(network, { measure: (text) => width });       // lines, stations with their names' places, water; in px
 *   const next = linemap(more, { measure, before: map });             // the same map with a change: what stood stays where it can
 *   paint(g, map);                                                    // draw.js
 *
 * network: see graph.js. Pure: no canvas is needed but for `measure`.
 */
import { even, flat, ways } from './graph.js';
import { Router } from './route.js';
import { along, drawn, sideBySide, stopsOn } from './bundle.js';
import { names, waterName } from './names.js';

/** Water runs in from beyond the map and out again. */
function shores(g, places) {
    const dry = [...g.nodes.values()].filter((v) => v.kind === 'station'), box = (at) => { const x = dry.map((v) => at(v).x), y = dry.map((v) => at(v).y); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; }, was = box((v) => v), now = box((v) => places.get(v.id));
    for (const v of g.nodes.values()) if (v.kind === 'water' && v.links.length === 1) { const p = { ...places.get(v.id) }; if (v.x < was[0]) p.x = now[0] - 1.5; if (v.x > was[2]) p.x = now[2] + 1.5; if (v.y < was[1]) p.y = now[1] - 1.5; if (v.y > was[3]) p.y = now[3] + 1.5; places.set(v.id, p); }
}

/**
 * `gap` px from station to station, `pitch` px between lines side by side, `size` px the names are high, `measure(text)` how wide at
 * that size. Where names touch, the whole map is drawn larger, by up to `grow`. `shakes`: how long it looks for a better one.
 */
export function linemap(network, { gap = 64, pitch = 8, size = 13, measure = (t) => t.length * size * 0.55, wide = 6, before = null, grow = 1.5, shakes = before ? 12 : 60 } = {}) {
    const net = { ...network, lines: network.lines.map((l) => ({ ...l, stops: l.stops.slice() })) }, g = flat(net), graph = ways(g), old = before?.grid ?? null, was = old && new Map([...before.at].filter(([id]) => g.nodes.has(id)).map(([id, [x, y]]) => [id, { x: (x - old.off[0]) / old.grain, y: (y - old.off[1]) / old.grain }]));
    const { places } = even(g, { before: was }); if (!before) shores(g, places);
    const r = new Router(graph, places, { before: old }), energy = r.solve({ before: old && moved(old, r), shakes }), { crossings } = sideBySide(r), sides = before && new Map(Object.values(before.stations).map((s) => [s.id, s.label.side])), at = new Map([...r.at].map(([id, u]) => [id, [r.pos[u] % r.W, (r.pos[u] / r.W) | 0]])); for (const w of r.ways) if (!w.water) for (const { id, s } of stopsOn(r, w)) { const p = along(r, w, s); at.set(id, [p.x, p.y]); }
    let best = null; for (let k = Math.max(gap, before?.gap ?? 0); k <= gap * grow + 1e-6; k *= 1.05) { const map = drawn(r, net, { gap: k, pitch }); map.lines.forEach((l, i) => { l.stops = network.lines[i].stops; }); const touching = names(map, { measure, size, wide, keep: sides }); if (!best || touching.length < best.touching.length) best = { ...map, touching }; if (!touching.length) break; }
    for (const s of Object.values(best.stations)) { const b = s.label.box; best.box.x0 = Math.min(best.box.x0, b.x0); best.box.y0 = Math.min(best.box.y0, b.y0); best.box.x1 = Math.max(best.box.x1, b.x1); best.box.y1 = Math.max(best.box.y1, b.y1); } for (const w of best.water) w.label = waterName(best, w, measure, size);
    return { ...best, faults: r.faults, energy, crossings, grid: r, at, size, wide };
}
/** The ways of the last map on this one's grid. */
function moved(from, r) { const dx = r.off[0] - from.off[0], dy = r.off[1] - from.off[1], out = new Map(), now = new Map(r.ways.map((w) => [w.key, w])); for (const w of from.ways) { const same = now.get(w.key), path = w.path.map((v) => { const x = v % from.W + dx, y = ((v / from.W) | 0) + dy; return x < 0 || y < 0 || x >= r.W || y >= r.H ? -1 : y * r.W + x; }); if (same && !path.includes(-1)) out.set(w.key, same.a === w.a ? { path, dirs: w.dirs.slice() } : { path: path.reverse(), dirs: w.dirs.slice().reverse().map((d) => (d + 4) & 7) }); } return out; }
