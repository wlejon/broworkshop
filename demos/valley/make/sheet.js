// sheet.js — a skin over a grid of points, seen from both its sides: a sail, a
// flag, an awning, a plank bent round a hull.
import { random } from "/lib/nature/noise.js";

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v, or) => { const l = Math.hypot(...v); return l > 1e-9 ? v.map((c) => c / l) : or; };

/** `line` eased through its points, `each` steps from one to the next. */
function eased(line, each) {
    if (each < 2) return line;
    const of = (k) => line[Math.max(0, Math.min(line.length - 1, k))], out = [];
    for (let k = 0; k + 1 < line.length; k++) for (let j = 0; j < each; j++) {
        const t = j / each, [a, b, c, d] = [of(k - 1), of(k), of(k + 1), of(k + 2)];
        out.push(b.map((_, i) => 0.5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t * t * t)));
    }
    out.push(line.at(-1));
    return out;
}
const across = (rows) => rows[0].map((_, j) => rows.map((r) => r[j]));

/**
 * The shape of a sheet over `rows`, lists of points all as long as each other,
 * `thick` through. `torn` 0 to 1 is how much of it is gone, most at its last
 * row. Its grain runs along the rows.
 */
export function sheetOf({ rows, thick, smooth, torn, seed }) {
    const least = torn ? 26 : 12, fine = (n) => (smooth || torn ? Math.ceil(least / (n - 1)) : 1);
    const at = across(across(rows.map((r) => eased(r, fine(r.length)))).map((c) => eased(c, fine(rows.length))));
    const R = at.length, C = at[0].length, s = { p: [], n: [], q: [], i: [] };
    const normal = at.map((r, i) => r.map((p, j) => unit(cross(minus(r[Math.min(C - 1, j + 1)], r[Math.max(0, j - 1)]), minus(at[Math.min(R - 1, i + 1)][j], at[Math.max(0, i - 1)][j])), null)));
    // (Where it comes to a point it faces as what is next to it does.)
    for (const [i, r] of normal.entries()) for (const [j, n] of r.entries()) if (!n) r[j] = r[j - 1] ?? r.slice(j + 1).find(Boolean) ?? normal[i - 1]?.[j] ?? normal.slice(i + 1).find((o) => o[j])?.[j] ?? [0, 1, 0];
    const run = at.map((r) => { let l = 0; return r.map((p, j) => (l += j ? Math.hypot(...minus(p, r[j - 1])) : 0)); }), down = at.map(() => 0);
    for (let i = 1; i < R; i++) down[i] = down[i - 1] + Math.hypot(...minus(at[i][C >> 1], at[i - 1][C >> 1]));
    const rnd = random(seed * 7 + 3), hem = [0, 1, 2, 3, 4].map(() => [6.283 * rnd(), 0.4 + 0.6 * rnd()]), holes = Array.from({ length: Math.round(5 * torn) }, () => [rnd(), 0.25 + 0.6 * rnd(), 0.03 + 0.07 * torn * rnd()]);
    const gone = (i, j) => {
        if (!torn) return false;
        const u = (j + 0.5) / (C - 1), v = (i + 0.5) / (R - 1), ragged = hem.reduce((a, [turn, w], k) => a + w * Math.abs(Math.sin(u * (4 + 5 * k) + turn)) / (1 + 0.6 * k), 0) / 2.4;
        return v > 1 - 0.75 * torn * ragged || holes.some(([a, b, w]) => Math.hypot(u - a, (v - b) * 0.7) < w * (0.75 + 0.5 * Math.abs(Math.sin(9 * u + 7 * v))));
    };
    const corner = (p, n, q) => { s.p.push(...p); s.n.push(...n); s.q.push(...q); return s.p.length / 3 - 1; };
    const faces = [1, -1].map((side) => at.map((r, i) => r.map((p, j) => { const n = normal[i][j].map((c) => c * side); return corner(p.map((c, k) => c + n[k] * thick / 2), n, [run[i][j], down[i], side * thick / 2]); })));
    for (let i = 0; i + 1 < R; i++) for (let j = 0; j + 1 < C; j++) if (!gone(i, j)) for (const f of faces) s.i.push(f[i][j], f[i][j + 1], f[i + 1][j], f[i][j + 1], f[i + 1][j + 1], f[i + 1][j]);
    if (torn) return s;
    // Its edges, all the way round it.
    const round = [...at[0].map((_, j) => [0, j, 1, j]), ...at.map((_, i) => [i, C - 1, i, C - 2]), ...at[0].map((_, j) => [R - 1, j, R - 2, j]), ...at.map((_, i) => [i, 0, i, 1])];
    let last = null;
    for (const [k, [i, j, a, b]] of round.entries()) {
        const p = at[i][j], n = unit(minus(p, at[a][b]), [0, 1, 0]), two = [1, -1].map((side) => corner(p.map((c, m) => c + side * normal[i][j][m] * thick / 2), n, [run[i][j], down[i], side * thick / 2]));
        if (last && k !== C && k !== C + R && k !== 2 * C + R) s.i.push(last[0], two[0], last[1], two[0], two[1], last[1]);
        last = two;
    }
    return s;
}
