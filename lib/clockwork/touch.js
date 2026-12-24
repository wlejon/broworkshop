// touch.js — whether two outlines touch, and how far a thing can turn until they do.
//
//   import { crosses, placed } from '/lib/clockwork/touch.js';
//   crosses(placed(wheel, angle, [0, 0]), placed(pinion, other, [4.3, 0]));   // true if one is in the other
const side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
/** An outline turned by `a` about its own origin, that then put at `at`. */
export const placed = (line, a, [x, y] = [0, 0]) => { const c = Math.cos(a), s = Math.sin(a); return line.map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]); };
const box = (l) => l.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [1e9, 1e9, -1e9, -1e9]);
/** Whether [x, y] is within the outline. */
export function within([x, y], line) { let odd = false; for (let i = 0, j = line.length - 1; i < line.length; j = i++) { const [a, b] = line[i], [c, d] = line[j]; if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) odd = !odd; } return odd; }
/** Whether two outlines have any of the plane in common. */
export function crosses(a, b) {
    const A = box(a), B = box(b), x0 = Math.max(A[0], B[0]), y0 = Math.max(A[1], B[1]), x1 = Math.min(A[2], B[2]), y1 = Math.min(A[3], B[3]); if (x0 > x1 || y0 > y1) return false;
    const near = (l) => { const out = []; for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const p = l[j], q = l[i]; if (Math.max(p[0], q[0]) >= x0 && Math.min(p[0], q[0]) <= x1 && Math.max(p[1], q[1]) >= y0 && Math.min(p[1], q[1]) <= y1) out.push([p, q]); } return out; }, some = near(b);
    for (const [p, q] of near(a)) for (const [r, s] of some) if (side(p, q, r) * side(p, q, s) < 0 && side(r, s, p) * side(r, s, q) < 0) return true;
    return within(a[0], b) || within(b[0], a);
}
