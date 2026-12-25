/**
 * Names beside their stations: clear of every line, mark and other name. Each has a few places it could be, in one row or two; the
 * whole is searched for the choice with nothing touching, then for the one that reads best: beside an upright line to its right, along
 * a level one all on the same side.
 */
const SIDES = { e: [1, 0], w: [-1, 0], n: [0, -1], s: [0, 1], ne: [1, -1], nw: [-1, -1], se: [1, 1], sw: [-1, 1] };
/** One row, or two that are as alike in length as its words allow. */
export function rowsOf(name, measure) { const words = name.split(' '); if (words.length < 2) return [[name]]; let best = null, far = 1e9; for (let i = 1; i < words.length; i++) { const two = [words.slice(0, i).join(' '), words.slice(i).join(' ')], w = Math.max(...two.map(measure)); if (w < far) { far = w; best = two; } } return [[name], best]; }
const over = (a, b, by = 0) => a.x0 < b.x1 + by && a.x1 > b.x0 - by && a.y0 < b.y1 + by && a.y1 > b.y0 - by;
/** How far a straight piece runs through a box. */
function through(b, ax, ay, bx, by, wide) { const x0 = b.x0 - wide, x1 = b.x1 + wide, y0 = b.y0 - wide, y1 = b.y1 + wide, dx = bx - ax, dy = by - ay; let t0 = 0, t1 = 1; for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) { if (Math.abs(p) < 1e-9) { if (q < 0) return 0; } else { const t = q / p; if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t); } } return t1 > t0 ? (t1 - t0) * Math.hypot(dx, dy) + 1 : 0; }

/** A water's own name on it: in the middle of the longest level or slanting stretch that no line crosses and no name lies on. */
export function waterName(map, w, measure, size) {
    if (!w.name) return null; const need = measure(w.name) * 1.25, boxes = Object.values(map.stations).filter((s) => s.label).map((s) => s.label.box), lines = map.lines.flatMap((l) => l.corners.map((b, k) => [l.corners[(k - 1 + l.corners.length) % l.corners.length], b]).slice(l.ring ? 0 : 1)); let best = null;
    for (let k = 1; k < w.corners.length; k++) {
        let a = w.corners[k - 1], b = w.corners[k]; if (a.x > b.x) [a, b] = [b, a]; const l = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / l, uy = (b.y - a.y) / l; if (Math.abs(ux) < 0.5 || l < need) continue;
        for (let s = need / 2; s <= l - need / 2; s += 6) { const x = a.x + ux * s, y = a.y + uy * s; if (x - need / 2 < map.box.x0 || x + need / 2 > map.box.x1) continue; let room = 1e9; for (let t = -need / 2; t <= need / 2; t += 5) { const px = x + ux * t, py = y + uy * t; for (const [p, q] of lines) { const vx = q.x - p.x, vy = q.y - p.y, h = Math.max(0, Math.min(1, ((px - p.x) * vx + (py - p.y) * vy) / (vx * vx + vy * vy || 1))); room = Math.min(room, Math.hypot(p.x + vx * h - px, p.y + vy * h - py)); } for (const o of boxes) room = Math.min(room, Math.hypot(Math.max(o.x0 - px, 0, px - o.x1), Math.max(o.y0 - py, 0, py - o.y1))); } room = Math.min(room, 60) - (uy ? 12 : 0) - Math.abs(x - (map.box.x0 + map.box.x1) / 2) * 0.01; if (room > size && (!best || room > best.room)) best = { text: w.name, x, y, turn: Math.atan2(uy, ux), room }; }
    } return best;
}

/** `map` from drawn(); `measure(text)` its width at `size` px. Gives every station `label`: `{ rows, x, y, align, side, box }`, and the names that touch something. */
export function names(map, { measure, size = 13, lead = 1.12, clear = 3, wide = 6, keep = null } = {}) {
    const all = Object.values(map.stations), pieces = []; for (const l of map.lines) { const c = l.corners; for (let k = l.ring ? 0 : 1; k < c.length; k++) { const a = c[(k - 1 + c.length) % c.length], b = c[k]; pieces.push([a.x, a.y, b.x, b.y]); } }
    const marks = all.map((s) => { const xs = s.spots.map((p) => p[0]), ys = s.spots.map((p) => p[1]), m = s.change ? wide * 1.15 : s.end ? wide * 0.9 : wide * 0.6; return { x0: Math.min(...xs) - m, x1: Math.max(...xs) + m, y0: Math.min(...ys) - m, y1: Math.max(...ys) + m }; });
    const cap = size * 0.72, places = all.map((s, i) => {
        const m = marks[i], out = [], level = s.dirs.length === 1 && s.dirs[0] === 0, steep = s.dirs.length === 1 && s.dirs[0] === 2; for (const rows of rowsOf(s.name, measure)) for (const side in SIDES) for (const nudge of [0, -1, 1, 2]) {
            // Beside its place, a little up or down (left or right) of it, or a little further off.
            const [dx, dy] = SIDES[side], slant = dx && dy, off = nudge === 2 ? 0 : nudge; if (nudge && slant) continue; const w = Math.max(...rows.map(measure)), h = cap + (rows.length - 1) * size * lead, g = clear + (slant ? -wide * 0.25 : 1.5) + (nudge === 2 ? size * 0.55 : 0), x = dx > 0 ? m.x1 + g : dx < 0 ? m.x0 - g - w : (m.x0 + m.x1) / 2 - w / 2 + off * w * 0.3, y = dy > 0 ? m.y1 + g + 1 : dy < 0 ? m.y0 - g - h - 1 : (m.y0 + m.y1) / 2 - h / 2 + off * size * 0.65, box = { x0: x, y0: y, x1: x + w, y1: y + h + size * 0.12 };
            let c = { e: 0, w: 0.8, n: 1.1, s: 1, ne: 1.3, se: 1.4, nw: 1.9, sw: 2 }[side] + (rows.length - 1) * (dx && !dy ? 0.7 : 0.35); if (level) c = { n: 0.2, s: 0, e: 6, w: 6, ne: 2, se: 2, nw: 2.4, sw: 2.4 }[side] + (rows.length - 1) * 0.25; if (steep && slant) c += 1;
            if (nudge) c += 1.2; if (keep?.get(s.id) === side) c -= 1.2;
            let hit = 0; for (const [ax, ay, bx, by] of pieces) hit += through(box, ax, ay, bx, by, wide / 2 + clear * 0.6); marks.forEach((o, j) => { if (j !== i && over(box, o, clear * 0.5)) hit += 20; });
            // Whose name it is has to be plain: no other station as near to its middle as its own.
            const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2, far = (b) => Math.hypot(Math.max(b.x0 - cx, 0, cx - b.x1), Math.max(b.y0 - cy, 0, cy - b.y1)), own = far(m); marks.forEach((o, j) => { if (j !== i && far(o) < own * 1.25 + 4) c += 9; }); out.push({ rows, side, box, x: dx > 0 ? box.x0 : dx < 0 ? box.x1 : (box.x0 + box.x1) / 2, y: y + cap, align: dx > 0 ? 'left' : dx < 0 ? 'right' : 'center', c: c + (hit ? 40 + hit : 0), hit });
        } return out.sort((a, b) => a.c - b.c);
    });
    // Which places of two names touch; who stands next to whom on a line, and would like to be on the same side.
    const reach = places.map((p) => p.reduce((b, q) => ({ x0: Math.min(b.x0, q.box.x0), x1: Math.max(b.x1, q.box.x1), y0: Math.min(b.y0, q.box.y0), y1: Math.max(b.y1, q.box.y1) }), { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 })), near = all.map((_, i) => all.map((_, j) => j).filter((j) => j !== i && over(reach[i], reach[j], clear))), beside = all.map(() => []), index = new Map(all.map((s, i) => [s.id, i]));
    for (const l of map.lines) for (let k = 1; k < l.stops.length; k++) { const a = index.get(l.stops[k - 1]), b = index.get(l.stops[k]); if (all[a].dirs.length === 1 && all[b].dirs.length === 1 && all[a].dirs[0] === all[b].dirs[0]) { beside[a].push(b); beside[b].push(a); } }
    const pick = new Int32Array(all.length), cost = (i, k) => { const p = places[i][k]; let c = p.c; for (const j of near[i]) if (over(p.box, places[j][pick[j]].box, clear)) c += 60; for (const j of beside[i]) if (places[j][pick[j]].side !== p.side) c += 0.7; return c; };
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, total = () => all.reduce((s, _, i) => { let c = places[i][pick[i]].c; for (const j of near[i]) if (j > i && over(places[i][pick[i]].box, places[j][pick[j]].box, clear)) c += 60; for (const j of beside[i]) if (j > i && places[j][pick[j]].side !== places[i][pick[i]].side) c += 0.7; return s + c; }, 0);
    const settle = () => { for (let k = 0; k < 30; k++) { let moved = false; for (let i = 0; i < all.length; i++) { let best = cost(i, pick[i]), at = pick[i]; for (let q = 0; q < places[i].length; q++) { const c = cost(i, q); if (c < best - 1e-9) { best = c; at = q; } } if (at !== pick[i]) { pick[i] = at; moved = true; } } if (!moved) break; } }; settle(); let best = total(), kept = pick.slice();
    // Shaken where it stands badly, and settled again.
    for (let k = 0; k < 260; k++) { const i = Math.floor(rnd() * all.length); pick[i] = Math.floor(rnd() * Math.min(8, places[i].length)); for (const j of near[i]) if (rnd() < 0.5) pick[j] = Math.floor(rnd() * Math.min(6, places[j].length)); settle(); const t = total(); if (t < best - 1e-9) { best = t; kept = pick.slice(); } else pick.set(kept); }
    pick.set(kept); const bad = []; all.forEach((s, i) => { const p = places[i][pick[i]]; s.label = p; const touch = near[i].filter((j) => over(p.box, places[j][pick[j]].box, clear)); if (p.hit || touch.length) bad.push({ id: s.id, hit: p.hit, names: touch.map((j) => all[j].id) }); }); return bad;
}
