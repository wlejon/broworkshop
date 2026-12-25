// place.js — a place built once and drawn from wherever one likes, by the same hand as who is in it.
//
//   import { block, card, createPlace, pole } from '/lib/draw/place.js';
//   const stop = createPlace([
//       { name: 'road', ground: true, faces: [{ p: [[-900, 0, 80], [900, 0, 80], [900, 0, 400], [-900, 0, 400]], fill: '#556' }] },
//       block('bench', [-120, -88, -30], [120, -76, 20], '#a9764f'),
//       pole('lamp', [300, 0, 0], [300, -560, 0], 7, '#445'),
//   ]);
//   const view = stop.look({ from: [200, -300, 900], to: [0, -160, 0], wide: 0.7 }, { x: 40, y: 40, width: 900, height: 600 });
//   stop.draw(ctx, view, { with: [{ name: 'tam', at: [40, 10], tall: 380, draw: (g, { x, y, scale, turn, tilt }) => { ... } }] });
//
// Lengths are the figures', x to the right, y down (up is less than 0, the ground is 0), z toward us. `from` is where the
// eye is, `to` what it looks at, `wide` the angle it takes in from side to side (0.35 far off and flat, 1.2 near and
// steep), `roll` the picture tipped. What is behind the eye, or out of the picture, is cut off.
//
// A thing is { name, faces, box, ground, layered }: `layered`, its faces are drawn as they are listed, what lies on a side after it. A face: { p: [places], fill, edge (false: no line round it), width, lines: [{ p, width,
// color, close }], both (seen from its back too), back (its colour there), marks(ctx, view) }. Faces go round clockwise as they are seen from
// outside. `ground` things come first, in their order. Of all others, which hides which is worked out from their boxes, so
// somebody sits before a wall and behind a post, from any side; what overlaps in all three ways is ordered by distance.
//
// Somebody is { name, at: [x, z] or [x, y, z], tall, round, on, draw }: `on` the name of what they sit on or in; told where on the page their feet are, at what scale, `turn` for stance.js's
// seen(), and `tilt` for figure.js: how far the eye looks down on them.
import { fill as flat, handLine } from '/lib/draw/line.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((q) => q / l); }, mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const NEAR = 12;

/** A colour, lighter (k over 1) or darker. */
export const tint = (color, k) => '#' + [1, 3, 5].map((i) => { const v = parseInt(color.slice(i, i + 2), 16); return Math.round(Math.max(0, Math.min(255, k > 1 ? v + (255 - v) * (k - 1) : v * k))).toString(16).padStart(2, '0'); }).join('');

/** A box from its least corner to its greatest: one colour, lighter above and darker at its sides, or { top, front, back, left, right, under }. `lines` { front: [{ p: [[u, v], ...] }] } in shares of a side, from its top left as it is seen. */
export function block(name, [x0, y0, z0], [x1, y1, z1], color, { lines = {}, turn = 0, width, more = {}, ...rest } = {}) {
    const c = typeof color === 'string' ? { top: tint(color, 1.16), front: color, back: tint(color, 0.9), left: tint(color, 0.78), right: tint(color, 0.78), under: tint(color, 0.6) } : color, m = [(x0 + x1) / 2, (z0 + z1) / 2], cs = Math.cos(turn), sn = Math.sin(turn);
    const at = ([x, y, z]) => { const [a, b] = [x - m[0], z - m[1]]; return [m[0] + a * cs + b * sn, y, m[1] - a * sn + b * cs]; };
    const sides = { top: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], front: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], back: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], left: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], right: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], under: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]] };
    return thing({ name, ...rest, faces: Object.entries(sides).filter(([k]) => c[k]).map(([k, p]) => { const q = p.map(at), on = ([u, v]) => mix(mix(q[0], q[1], u), mix(q[3], q[2], u), v); return { p: q, fill: c[k], width, lines: (lines[k] ?? []).map((l) => ({ ...l, p: l.p.map(on) })), on, ...(more[k] ?? {}) }; }) });
}
/** A flat sheet through four places, clockwise from its top left as seen from its front. `lines` in shares of it. */
export function card(name, p, fill, { lines = [], ...rest } = {}) {
    const on = ([u, v]) => mix(mix(p[0], p[1], u), mix(p[3], p[2], u), v), { edge, width, back, marks, ...more } = rest;
    return thing({ name, ...more, faces: [{ p, fill, both: true, back, edge, width, on, marks, lines: lines.map((l) => ({ ...l, p: l.p.map(on) })) }] });
}
/** A round bar from a to b: always as thick as it is, from any side. */
export const pole = (name, a, b, r, fill, more = {}) => ({ name, bar: { a, b, r, fill, ...more }, box: [a.map((v, i) => Math.min(v, b[i]) - r), a.map((v, i) => Math.max(v, b[i]) + r)] });
/** Several that are one, as a bench and its legs: among other things it goes by one box, and its own are ordered within it. */
export const group = (name, parts, more = {}) => ({ name, parts, box: [0, 1].map((e) => [0, 1, 2].map((i) => (e ? Math.max : Math.min)(...parts.map((p) => p.box[e][i])))), ...more });
/** A thing of faces, with its box. */
export function thing(t) { const all = t.faces.flatMap((f) => f.p); return { ...t, box: t.box ?? [0, 1].map((e) => [0, 1, 2].map((i) => (e ? Math.max : Math.min)(...all.map((p) => p[i])))) }; }

export function createPlace(things) {
    const made = things.map((t) => (t.box ? t : t.faces ? thing(t) : t));

    /** What an eye sees, in a frame of the page. */
    function look({ from, to, wide = 0.8, roll = 0 }, { x = 0, y = 0, width, height }) {
        const f = unit(sub(to, from)); let r = unit(cross([0, -1, 0], f)), d = cross(r, f); if (roll) { const c = Math.cos(roll), s = Math.sin(roll); [r, d] = [r.map((v, i) => v * c + d[i] * s), d.map((v, i) => v * c - r[i] * s)]; }
        const focal = width / 2 / Math.tan(wide / 2), cx = x + width / 2, cy = y + height / 2, into = (p) => { const q = sub(p, from); return [dot(q, r), dot(q, d), dot(q, f)]; }, page = ([a, b, c]) => [cx + a * focal / c, cy + b * focal / c];
        const cut = (list, shut) => { const q = list.map(into), out = [], n = q.length; for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n]; if (a[2] >= NEAR) out.push(a); if ((shut || i + 1 < n) && (a[2] < NEAR) !== (b[2] < NEAR)) out.push(mix(a, b, (NEAR - a[2]) / (b[2] - a[2]))); } return out; };
        return {
            from, frame: { x, y, width, height }, focal,
            /** Where a place is on the page, with how far off it is and how large a length is there; null behind the eye. */
            at(p) { const q = into(p); if (q[2] < NEAR) return null; const [u, v] = page(q); return { x: u, y: v, far: q[2], scale: focal / q[2] }; },
            area: (list) => within(cut(list, true).map(page), { x, y, width, height }),
            line(a, b) { const q = cut([a, b], false); return q.length === 2 ? along(...q.map(page), { x, y, width, height }) : null; },
            far: (p) => into(p)[2], scale: (p) => focal / Math.max(NEAR, into(p)[2]),
        };
    }

    /** Which comes first, the furthest behind: A is before B where some plane between them has the eye on B's side. */
    function sorted(list, view) {
        const n = list.length, after = list.map(() => []), waits = new Int32Array(n), far = list.map((t) => view.far([0, 1, 2].map((i) => (t.box[0][i] + t.box[1][i]) / 2)));
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
            let first = 0; const [a, b] = [list[i].box, list[j].box];
            for (let e = 0; e < 3 && first !== null; e++) for (const [p, q, s] of [[a, b, 1], [b, a, -1]]) if (p[1][e] <= q[0][e] + 0.01) { const eye = view.from[e], w = eye >= q[0][e] ? s : eye <= p[1][e] ? -s : 0; first = !w || first === null || (first && first !== w) ? null : w; }   // (with the eye between them neither hides the other)
            // (What rests on a thing comes after it, seen from above; and before it from below.)
            for (const [p, q, s] of [[i, j, 1], [j, i, -1]]) if (list[q].on === list[p].name) first = view.from[1] <= list[p].box[0][1] ? s : -s;
            if (first === 0) first = far[i] >= far[j] ? 0.5 : -0.5;
            if (first) { const [p, q] = first > 0 ? [i, j] : [j, i]; after[p].push(q); waits[q]++; }
        }
        const out = [], left = new Set(list.keys());
        while (left.size) { let pick = -1; for (const i of left) if (waits[i] <= 0 && (pick < 0 || far[i] > far[pick])) pick = i; if (pick < 0) for (const i of left) if (pick < 0 || waits[i] < waits[pick] || waits[i] === waits[pick] && far[i] > far[pick]) pick = i; left.delete(pick); out.push(list[pick]); for (const j of after[pick]) waits[j]--; }
        return out;
    }

    /**
     * Draws it. `with`: who is in it; `things`: what else is there this once. `pen` the line's width on the page, for things about as far off as `usual`; further ones get a finer
     * one. `paint(color, [x, y], seed)` another fill for a colour. `only(name)`: which things. Returns { by name: what a draw gave back }.
     */
    function draw(ctx, view, { with: who = [], things = [], ink = '#2b2430', pen = 4, usual = 700, paint = (c) => c, only = () => true, seed = 1, wander = 1 } = {}) {
        const people = who.map((p) => { const [x, y, z] = p.at.length === 2 ? [p.at[0], 0, p.at[1]] : p.at, r = p.round ?? 40; return { ...p, spot: [x, y, z], box: p.box ?? [[x - r, y - p.tall, z - r], [x + r, y, z + r]] }; }), given = {};
        const inOrder = (list) => sorted(list, view).flatMap((t) => (t.parts ? inOrder(t.parts) : [t]));
        const all = [...made.filter((t) => only(t.name)), ...things, ...people], order = [...all.filter((t) => t.ground), ...inOrder(all.filter((t) => !t.ground))];
        for (const t of order) {
            const own = seed * 31 + [...t.name].reduce((s, c) => (s * 33 + c.charCodeAt(0)) % 9973, 7), penAt = (p, w = 1) => w * pen * Math.max(0.32, Math.min(1.5, (usual * view.focal / 1000 / Math.max(NEAR, view.far(p))) ** 0.6 / (view.focal / 1000) ** 0.6));
            const stroke = (a, b, w, color, k) => { const l = view.line(a, b); if (l && Math.hypot(l[0][0] - l[1][0], l[0][1] - l[1][1]) > 1.5) handLine(ctx, l, { width: w, color, seed: own + k, wander: wander * Math.min(1, w / 3), heavy: 0.2, reach: 420 }); };
            if (t.spot) {
                // Where they stand, from their middle, so that they are right also when their feet are out of the picture.
                const m = [t.spot[0], t.spot[1] - (t.middle ?? t.tall * 0.6), t.spot[2]], q = view.at(m); if (!q) continue;
                const d = sub(view.from, m), flatly = Math.hypot(d[0], d[2]); given[t.name] = t.draw(ctx, { x: q.x, y: q.y + (m[1] < t.spot[1] ? (t.spot[1] - m[1]) * q.scale : 0), scale: q.scale, turn: Math.atan2(d[0], d[2]), tilt: Math.max(-0.7, Math.min(0.7, -d[1] / flatly)), far: q.far, view, penAt: penAt(m) });
                continue;
            }
            if (t.bar) {
                const { a, b, r, fill: color, width = 1 } = t.bar, steps = 6, list = Array.from({ length: steps + 1 }, (_, i) => view.at(mix(a, b, i / steps))).filter(Boolean); if (list.length < 2) continue;
                const p = list[0], q = list.at(-1), l = Math.hypot(q.x - p.x, q.y - p.y) || 1, nx = -(q.y - p.y) / l, ny = (q.x - p.x) / l, shape = within([...list.map((s) => [s.x + nx * r * s.scale, s.y + ny * r * s.scale]), ...[...list].reverse().map((s) => [s.x - nx * r * s.scale, s.y - ny * r * s.scale])], view.frame); if (shape.length < 3) continue;
                flat(ctx, shape, paint(color, shape[0], own), { seed: own, loose: 0.6 }); handLine(ctx, shape, { closed: true, width: penAt(mix(a, b, 0.5), width), color: ink, seed: own, wander: wander * 0.7, heavy: 0.3 }); given[t.name] = { area: shape }; continue;
            }
            // Its own faces: those that look away are not seen, the others the furthest first.
            const faces = t.faces.map((f, i) => { const n = cross(sub(f.p[1], f.p[0]), sub(f.p[f.p.length - 1], f.p[0])), m = f.p.reduce((s, p) => s.map((v, e) => v + p[e] / f.p.length), [0, 0, 0]); return { f, i, away: dot(n, sub(view.from, m)) < 0, far: view.far(m), m }; }).filter((q) => q.f.both || !q.away); if (!t.ground && !t.layered) faces.sort((a, b) => b.far - a.far);
            for (const { f, i, away, m } of faces) {
                const area = view.area(f.p); if (area.length < 3) continue; const color = away && f.back ? f.back : f.fill;
                if (color) flat(ctx, area, paint(color, area[0], own + i), { seed: own + i, loose: 0.6 });
                if (f.marks) { ctx.save(); f.marks(ctx, view, f, away); ctx.restore(); }
                if (!away || !f.back) for (const [k, l] of (f.lines ?? []).entries()) for (let j = 0; j + 1 < l.p.length + (l.close ? 1 : 0); j++) stroke(l.p[j], l.p[(j + 1) % l.p.length], penAt(l.p[j], (l.width ?? 0.6)), l.color ?? ink, i * 40 + k * 7 + j);
                if (f.edge !== false) for (let j = 0; j < f.p.length; j++) stroke(f.p[j], f.p[(j + 1) % f.p.length], penAt(mix(f.p[j], f.p[(j + 1) % f.p.length], 0.5), f.width ?? 1), ink, i * 9 + j);
                given[t.name] ??= { area, middle: m };
            }
        }
        return given;
    }
    return { look, draw, things: made };
}

/** An area cut to a frame, and a good way round it. */
function within(list, { x, y, width, height }) {
    const m = Math.max(width, height) * 0.25, sides = [[0, x - m, 1], [0, x + width + m, -1], [1, y - m, 1], [1, y + height + m, -1]]; let p = list;
    for (const [e, at, s] of sides) { const out = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], ia = (a[e] - at) * s >= 0, ib = (b[e] - at) * s >= 0; if (ia) out.push(a); if (ia !== ib) out.push(mix(a, b, (at - a[e]) / (b[e] - a[e]))); } p = out; }
    return p;
}
function along(a, b, { x, y, width, height }) {
    const m = Math.max(width, height) * 0.25; let t0 = 0, t1 = 1; const d = [b[0] - a[0], b[1] - a[1]];
    for (const [p, q] of [[-d[0], a[0] - x + m], [d[0], x + width + m - a[0]], [-d[1], a[1] - y + m], [d[1], y + height + m - a[1]]]) { if (p === 0) { if (q < 0) return null; } else { const r = q / p; if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r); } }
    return t0 < t1 ? [mix(a, b, t0), mix(a, b, t1)] : null;
}
