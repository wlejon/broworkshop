// band.js — one band of the same width from end to end: bent, looped, laid over itself, and never broken or pinched.
//
//   import { band, disc, bar, poly } from '/lib/series/band.js';
//   const b = band([[0, 640], [300, 640, 80], [300, 200, 200], [700, 200, 200], [700, 640, 80], [1000, 640]], { width: 110 });
//   b.contours;       // to be filled (nonzero): [[[x, y], ...], ...]
//   b.crossings;      // where it lies over itself: [{ x, y, s, t }], s and t how far along each pass is
//   b.pinches         // [] or what is wrong with it, in sentences
//
// A place is [x, y, r]: the band goes straight towards it and turns there in an arc of radius r, measured at its middle. A radius there is no room for is an
// error that says how much there is; one smaller than half the width folds the inner edge over and is given in `pinches`, as is a stretch nearer to another
// than `gap`. `ring(cx, cy, r, from, turn)` in the list goes round there: from an angle (degrees, 0 right, 90 down) by so many degrees.
const RAD = Math.PI / 180, sub = (a, b) => [a[0] - b[0], a[1] - b[1]], len = (v) => Math.hypot(v[0], v[1]);
export const ring = (cx, cy, r, from, turn, r2 = r) => ({ cx, cy, r, from, turn, r2 });

/** The line down the middle, as dense points. */
export function line(places) {
    const flat = places.flatMap((p) => { if (Array.isArray(p)) return [p]; const n = Math.max(4, Math.ceil(Math.abs(p.turn) / 2)); return Array.from({ length: n + 1 }, (_, i) => { const a = (p.from + p.turn * i / n) * RAD, r = p.r + (p.r2 - p.r) * i / n; return [p.cx + r * Math.cos(a), p.cy + r * Math.sin(a), 0]; }); }), out = [flat[0].slice(0, 2)]; let used = 0;
    for (let i = 1; i < flat.length - 1; i++) {
        const [x, y, r = 0] = flat[i], a = sub(flat[i - 1], flat[i]), b = sub(flat[i + 1], flat[i]), la = len(a), lb = len(b); if (!(la > 0 && lb > 0)) throw new Error(`the band stands still at ${x}, ${y}`); const u = [a[0] / la, a[1] / la], v = [b[0] / lb, b[1] / lb], between = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1])));
        if (!r || Math.PI - between < 1e-6) { out.push([x, y]); used = 0; continue; }
        const tan = r / Math.tan(between / 2); if (tan > la - used + 1e-6 || tan > lb + 1e-6) throw new Error(`no room to turn with ${r} at ${x}, ${y}: ${Math.floor(Math.min(la - used, lb) * Math.tan(between / 2) + 1e-6)} at most`);
        const p = [x + u[0] * tan, y + u[1] * tan], mid = [u[0] + v[0], u[1] + v[1]], m = len(mid), far = r / Math.sin(between / 2), c = [x + mid[0] / m * far, y + mid[1] / m * far], a0 = Math.atan2(p[1] - c[1], p[0] - c[0]); let sweep = Math.atan2(y + v[1] * tan - c[1], x + v[0] * tan - c[0]) - a0; if (sweep > Math.PI) sweep -= 2 * Math.PI; if (sweep < -Math.PI) sweep += 2 * Math.PI; const n = Math.max(3, Math.ceil(Math.abs(sweep) / RAD / 2)); for (let k = 0; k <= n; k++) { const q = a0 + sweep * k / n; out.push([c[0] + r * Math.cos(q), c[1] + r * Math.sin(q)]); } used = tan;
    }
    out.push(flat.at(-1).slice(0, 2)); return out.filter((p, i) => !i || len(sub(p, out[i - 1])) > 1e-6);
}
/** What a pen of that width leaves along a line, its ends cut square: closed contours, all turned the same way. */
export function stroke(points, width, closed = false) {
    const h = width / 2, n = points.length, side = (s) => points.map((p, i) => { const a = i || closed ? points[(i - 1 + n) % n] : null, b = i < n - 1 || closed ? points[(i + 1) % n] : null, u = a && sub(p, a), v = b && sub(b, p), d = [(u ? u[0] / len(u) : 0) + (v ? v[0] / len(v) : 0), (u ? u[1] / len(u) : 0) + (v ? v[1] / len(v) : 0)], l = len(d) || 1, more = u && v ? Math.min(2.5, 2 / l) : 1; return [p[0] - s * h * more * d[1] / l, p[1] + s * h * more * d[0] / l]; });
    if (closed) { const a = side(1), b = side(-1), turn = (c) => c.reduce((s, [x, y], i) => { const [u, v] = c[(i + 1) % n]; return s + x * v - u * y; }, 0) > 0, big = turn(a) === (Math.abs(area(a)) > Math.abs(area(b))) ? a : b; const [o, q] = big === a ? [a, b] : [b, a]; return [turn(o) ? o : [...o].reverse(), turn(q) ? [...q].reverse() : q]; }
    const c = [...side(1), ...side(-1).reverse()]; return [c];
}
const area = (c) => c.reduce((s, [x, y], i) => { const [u, v] = c[(i + 1) % c.length]; return s + x * v - u * y; }, 0) / 2;

export function band(places, { width = 100, gap = width * 0.12, over = null, joins = false } = {}) {
    const points = line(places), at = [0]; for (let i = 1; i < points.length; i++) at.push(at[i - 1] + len(sub(points[i], points[i - 1]))); const length = at.at(-1), crossings = [], pinches = [];
    const place = (s) => { let i = 1; while (i < at.length - 1 && at[i] < s) i++; const k = (s - at[i - 1]) / (at[i] - at[i - 1] || 1), a = points[i - 1], b = points[i]; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
    const piece = (s, t) => [place(Math.max(0, s)), ...points.filter((_, i) => at[i] > s + 1e-6 && at[i] < t - 1e-6), place(Math.min(length, t))];
    if (!joins) for (let i = 1; i < points.length; i++) for (let j = i + 2; j < points.length; j++) { const a = points[i - 1], b = points[i], c = points[j - 1], d = points[j], r = sub(b, a), s = sub(d, c), x = r[0] * s[1] - r[1] * s[0]; if (Math.abs(x) < 1e-9) continue; const q = sub(c, a), t = (q[0] * s[1] - q[1] * s[0]) / x, u = (q[0] * r[1] - q[1] * r[0]) / x; if (t >= 0 && t < 1 && u >= 0 && u < 1) crossings.push({ x: a[0] + r[0] * t, y: a[1] + r[1] * t, s: at[i - 1] + t * (at[i] - at[i - 1]), t: at[j - 1] + u * (at[j] - at[j - 1]) }); }
    // Every so far along: does it bend more sharply than its own width allows, and does it come too near to itself?
    const step = width / 5, n = Math.floor(length / step), spots = Array.from({ length: n + 1 }, (_, i) => place(i * step)); let worst = null; for (let i = 1; i < n; i++) { const a = sub(spots[i], spots[i - 1]), b = sub(spots[i + 1], spots[i]), bend = Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1])); const r = bend > 1e-4 ? step / bend : Infinity; if (r < width * 0.47 && (!worst || r < worst.r)) worst = { r, at: spots[i] }; } if (worst) pinches.push(`it turns with ${Math.round(worst.r)} at ${worst.at.map(Math.round).join(', ')}, less than half its width`);
    if (!joins) { let near = null; for (let i = 0; i <= n; i++) for (let j = i + 9; j <= n; j++) { const d = len(sub(spots[i], spots[j])); if (d >= width + gap || (j - i) * step < d * 1.35 + width) continue; if (crossings.some((c) => Math.hypot(c.x - spots[i][0], c.y - spots[i][1]) < width * 2.2)) continue; if (!near || d < near.d) near = { d, at: spots[i] }; } if (near) pinches.push(`it is ${Math.round(near.d - width)} from itself at ${near.at.map(Math.round).join(', ')}`); }
    /** The passes that lie on top, each with a little to either side: by turns, or as `over` says (true: the later). */
    const upper = crossings.map((c, i) => { const s = (over ? over[i] : i % 2 === 0) ? c.t : c.s; return { s, points: piece(s - width * 0.95, s + width * 0.95) }; });
    return { points, width, gap, length, contours: stroke(points, width), crossings, upper: upper.map((u) => ({ gap: stroke(u.points, width + 2 * gap)[0], band: stroke([place(Math.max(0, u.s - width * 1.02)), ...u.points, place(Math.min(length, u.s + width * 1.02))].filter((p, i, a) => !i || len(sub(p, a[i - 1])) > 1e-6), width)[0] })), pinches, place, piece, ends: [points[0], points.at(-1)] };
}

export const disc = (cx, cy, rx, ry = rx, turn = 0) => Array.from({ length: 120 }, (_, i) => { const a = i / 60 * Math.PI, x = rx * Math.cos(a), y = ry * Math.sin(a), c = Math.cos(turn * RAD), s = Math.sin(turn * RAD); return [cx + x * c - y * s, cy + x * s + y * c]; });
/** A straight bar from one place to another. */
export const bar = (x0, y0, x1, y1, width) => stroke([[x0, y0], [x1, y1]], width)[0];
/** A shape with rounded corners, places as for a band. */
export function poly(places) { const [x, y] = places[0], [u, v] = places.at(-1), m = [(x + u) / 2, (y + v) / 2]; return line([m, ...places, m]); }
/** Contours as the `d` of an SVG path. */
export const path = (contours) => contours.map((c) => 'M' + c.map(([x, y]) => `${+x.toFixed(2)} ${+y.toFixed(2)}`).join('L') + 'Z').join('');
