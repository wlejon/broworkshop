/**
 * A leaded window from a drawing: shapes laid one over another, each of one glass, and the cuts within them. `leaded()` finds what
 * is seen of every outline, which is where the lead goes, and the pieces between; it knows what a glazier can cut and carry, and
 * adds the leads without which a piece could not be made.
 *
 *   const c = cartoon({ wide: 60, high: 240, arch: 'pointed' });     // cm, y down from the top
 *   c.shape(curve([[0, 120], [30, 110], [60, 125], [60, 240, 1], [0, 240, 1]], true), 'river');
 *   c.cut(curve([[0, 160], [60, 150]]));                             // within the shape before it
 *   const w = c.leaded();                                            // { pieces, leads, joints, added, faults }
 */
import { CELL, across, along, divide, measure, parting } from './pieces.js';

/** A smooth line through points; one with a third number that is not 0 is a corner. Closed: it comes back to its first. */
export function curve(points, closed = false, step = 0.6) {
    const n = points.length, out = [], at = (i) => closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))];
    for (let i = 0; i < (closed ? n : n - 1); i++) {
        const a = at(i), b = at(i + 1), p = a[2] ? a : at(i - 1), q = b[2] ? b : at(i + 2), long = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(long / step));
        // Tangents by how far apart the points are, so that a short step beside a long one makes no loop.
        const da = Math.hypot(a[0] - p[0], a[1] - p[1]), db = Math.hypot(q[0] - b[0], q[1] - b[1]), m = [0, 1].map((c) => {
            const s = (b[c] - a[c]) / (long || 1), l = da ? (a[c] - p[c]) / da : s, r = db ? (q[c] - b[c]) / db : s;
            return [da ? (l * long + s * da) / (long + da) : s, db ? (r * long + s * db) / (long + db) : s];
        });
        for (let j = 0; j < k; j++) { const t = j / k, t2 = t * t, t3 = t2 * t; out.push([0, 1].map((c) => (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * m[c][0] * long + (3 * t2 - 2 * t3) * b[c] + (t3 - t2) * m[c][1] * long)); }
    }
    if (!closed) out.push(at(n - 1).slice(0, 2));
    return out;
}
export const circle = (x, y, r, step = 0.6) => { const n = Math.max(12, Math.ceil(2 * Math.PI * r / step)); return Array.from({ length: n }, (_, i) => [x + r * Math.cos(2 * Math.PI * i / n), y + r * Math.sin(2 * Math.PI * i / n)]); };
/**
 * A band along a line, as `wide` as said at its beginning, on its way and at its end: a stem, a neck, a bough. `from` and `to`, in halves
 * of its width from its middle, take a strip of it: 0 to 1 is what lies right of the line as one goes along it (y down).
 */
export function band(points, wide, { step = 0.6, from = -1, to = 1 } = {}) {
    const mid = curve(points, false, step), n = mid.length, w = (t) => { const u = t * (wide.length - 1), i = Math.min(wide.length - 2, Math.floor(u)), f = u - i, s = f * f * (3 - 2 * f); return wide[i] + (wide[i + 1] - wide[i]) * s; }, l = [], r = [];
    mid.forEach((p, i) => { const a = mid[Math.max(0, i - 1)], b = mid[Math.min(n - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, h = w(i / (n - 1)) / 2, x = -(b[1] - a[1]) / d * h, y = (b[0] - a[0]) / d * h; l.push([p[0] + x * to, p[1] + y * to]); r.push([p[0] + x * from, p[1] + y * from]); });
    return [...l, ...r.reverse()];
}
export const inside = (poly, x, y) => { let hit = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit; } return hit; };

/** The outline of a light: 'square', 'round' or 'pointed' (two arcs, each about the other's foot). */
export function light(wide, high, arch = 'pointed') {
    const h = wide / 2, top = [], n = Math.ceil(wide / 0.8); if (arch === 'square') return [[0, 0], [wide, 0], [wide, high], [0, high]];
    if (arch === 'round') for (let i = 0; i <= 2 * n; i++) { const a = Math.PI * (1 - i / (2 * n)); top.push([h + h * Math.cos(a), h - h * Math.sin(a)]); }
    else if (arch === 'pointed') { const s = wide * Math.sqrt(3) / 2; for (let i = 0; i <= n; i++) { const a = Math.PI / 3 * i / n; top.push([wide - wide * Math.cos(a), s - wide * Math.sin(a)]); } for (let i = n - 1; i >= 0; i--) { const a = Math.PI / 3 * i / n; top.push([wide * Math.cos(a), s - wide * Math.sin(a)]); } }
    else throw new Error(`light: no arch '${arch}': square, round, pointed`);
    return [...top, [wide, high], [0, high]];
}

const boxOf = (p) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, y] of p) { a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); } return [a, b, c, d]; };
const fine = (p, closed) => { const out = [], n = p.length; for (let i = 0; i < (closed ? n : n - 1); i++) { const a = p[i], b = p[(i + 1) % n], k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5)); for (let j = 0; j < k; j++) out.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k]); } if (!closed) out.push(p[n - 1]); return out; };

/** `came` is the width of the lead (cm); `ground` the glass where nothing is drawn. */
export function cartoon({ wide, high, arch = 'pointed', came = 0.9, ground = 'clear' }) {
    const outline = light(wide, high, arch), shapes = [{ points: outline, glass: ground, box: boxOf(outline), came }], cuts = [], rims = []; let clip = null;
    const has = (s, x, y) => { const b = s.box; return x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && inside(s.points, x, y) && (!s.clip || inside(s.clip, x, y)); };
    const self = {
        wide, high, arch, outline, shapes, cuts, rims, came, has,
        /** What is drawn from now on is seen only within this closed line (a border's inner edge); null for all of the light. */
        within(points) { clip = points; if (points) rims.push({ points, from: shapes.length }); return self; },
        /** A closed line of one glass, over what was drawn before. `came`: its lead's width. */
        shape(points, glass, o = {}) { if (points.length < 3) throw new Error('shape: a closed line has three points or more'); shapes.push({ points, glass, box: boxOf(points), came: o.came ?? came, name: o.name, clip }); return self; },
        /** A lead across the shape drawn last (or `of`, by its name), seen only where that is. */
        cut(points, o = {}) { const i = o.of === undefined ? shapes.length - 1 : shapes.findIndex((s) => s.name === o.of); if (i < 0) throw new Error(`cut: no shape named '${o.of}'`); cuts.push({ points, shape: i, came: o.came ?? came }); return self; },
        /** What is uppermost at a place: the shape's number, or -1 outside. */
        top(x, y) { if (!inside(outline, x, y)) return -1; for (let i = shapes.length - 1; i > 0; i--) if (has(shapes[i], x, y)) return i; return 0; },
        leaded: (o = {}) => leaded(self, o),
    };
    return self;
}

/** What is seen of the lines: runs of points, each with its lead's width. */
function seen(c) {
    const leads = [], run = (points, closed, came, shows) => {
        let now = null; const n = points.length, runs = [];
        for (let i = 0; i < (closed ? n : n - 1); i++) { const a = points[i], b = points[(i + 1) % n]; if (shows((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) { if (!now) runs.push(now = { points: [a], came }); now.points.push(b); } else now = null; }
        if (closed && runs.length > 1 && runs[0].points[0] === points[0] && runs.at(-1).points.at(-1) === points[0]) { const l = runs.pop(); runs[0].points = [...l.points, ...runs[0].points.slice(1)]; }
        leads.push(...runs.filter((r) => { let s = 0; for (let i = 1; i < r.points.length; i++) s += Math.hypot(r.points[i][0] - r.points[i - 1][0], r.points[i][1] - r.points[i - 1][1]); return s > 0.3; }));
    };
    const over = (i, x, y) => { for (let k = c.shapes.length - 1; k > i; k--) if (c.has(c.shapes[k], x, y)) return true; return false; };
    c.shapes.forEach((s, i) => { if (i) run(fine(s.points, true), true, s.came, (x, y) => inside(c.outline, x, y) && (!s.clip || inside(s.clip, x, y)) && !over(i, x, y) && !c.rims.some((r) => r.points === s.points)); });
    for (const r of c.rims) run(fine(r.points, true), true, c.came, (x, y) => inside(c.outline, x, y) && !c.shapes.some((s, i) => i >= r.from && s.clip !== r.points && c.has(s, x, y)));
    for (const k of c.cuts) run(fine(k.points, false), false, k.came, (x, y) => c.top(x, y) === k.shape);
    return leads;
}

/**
 * `most`: the largest piece (cm²) and `length` (cm) a hand can set; `thin` the narrowest (cm); `hollow` how deep a hollow may be for its mouth.
 * `mend: false` adds nothing and only says.
 */
export function leaded(c, { most = 600, length = 42, thin = 0.9, hollow = 0.4, mend = true, rounds = 24 } = {}) {
    const drawn = seen(c), added = [], faults = [], stuck = new Set(), known = new Map(), key = (p) => `${p.area}|${p.at}`; let g, leads;
    for (let round = 0; ; round++) {
        leads = [...drawn, ...added]; g = divide(c, leads);
        for (const p of g.pieces) { const k = key(p); if (!known.has(k)) known.set(k, measure(p, g)); Object.assign(p, known.get(k)); }
        if (!mend || round >= rounds) break;
        const before = added.length;
        for (const p of g.pieces) {
            if (stuck.has(key(p))) continue; let how = null, why = '';
            if (p.hollow?.bad > hollow && p.hollow.deep > 1) { why = 'hollow'; how = p.hollow.hole ? across(p, g, p.hollow.at, p.hollow.into, Math.PI).sort((a, b) => a.cost - b.cost)[0] : parting(p, g, across(p, g, p.hollow.at, p.hollow.into, 1.3), Math.min(6, p.area * 0.1)); }
            if (!how && (p.area > most || p.long > length)) {
                // Across its waist: the shortest way over it near the middle of its length.
                why = p.area > most ? 'large' : 'long'; const [a, b] = p.ends, ux = (b[0] - a[0]) / p.long, uy = (b[1] - a[1]) / p.long, ways = [];
                p.rim.forEach((q, i) => { const t = ((q[0] - a[0]) * ux + (q[1] - a[1]) * uy) / p.long; if (i % 3 || t < 0.3 || t > 0.7) return; for (const side of [1, -1]) { const w = across(p, g, [q[0] + uy * side * 0.3, q[1] - ux * side * 0.3], [-uy * side, ux * side], 0.5).sort((x, y) => x.cost - y.cost)[0]; if (w) ways.push({ ...w, cost: w.cost * (1 + 1.5 * Math.abs(t - 0.5)) }); } });
                how = parting(p, g, ways, p.area * 0.25) ?? parting(p, g, ways, p.area * 0.1);
            }
            if (!why) continue; if (how) added.push({ points: fine(how.points, false), came: c.came * 0.85, why, at: p.at }); else stuck.add(key(p));
        }
        if (added.length === before) break;
    }
    for (const p of g.pieces) {
        const where = `at ${p.at.map((v) => v.toFixed(0)).join(', ')} cm (${p.glass})`;
        if (p.thick < thin) faults.push(`a sliver ${where}: ${p.area.toFixed(1)} cm², ${p.thick.toFixed(1)} wide`);
        else if (p.hollow?.bad > hollow && p.hollow.deep > 1) faults.push(p.hollow.hole ? `cannot be cut ${where}: a hole in it` : `cannot be cut ${where}: a hollow ${p.hollow.deep.toFixed(1)} deep behind a mouth of ${p.hollow.mouth.toFixed(1)}`);
        else if (p.area > most || p.long > length) faults.push(`too large ${where}: ${p.area.toFixed(0)} cm², ${p.long.toFixed(0)} long`);
    }
    // Solder where leads meet, at the ends of every run, and where they leave no room for glass.
    const joints = []; for (const l of leads) for (const e of [l.points[0], l.points.at(-1)]) if (!joints.some((j) => Math.hypot(j[0] - e[0], j[1] - e[1]) < 0.6)) joints.push([e[0], e[1], l.came * 0.62]);
    for (const [x, y, area] of g.crumbs) joints.push([x, y, Math.min(0.7, Math.sqrt(area / Math.PI) + 0.2)]);
    // The cells under the lead go to the piece beside them.
    const { W, H, label } = g; let edge = []; for (let i = 0; i < W * H; i++) if (label[i] >= 0) edge.push(i); while (edge.length) { const n = []; for (const i of edge) { const x = i % W; for (const d of [1, -1, W, -W]) { const q = i + d; if (q < 0 || q >= W * H || (d === 1 && x === W - 1) || (d === -1 && x === 0) || label[q] >= 0) continue; label[q] = label[i]; n.push(q); } } edge = n; }
    return { cartoon: c, pieces: g.pieces.map(({ cells, rim, ...p }) => p), leads, joints, added, faults, label, W, H, cell: CELL };
}
export { along };
