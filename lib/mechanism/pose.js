// lib/mechanism/pose.js — places of parts, { p: [x, y, z], q: [x, y, z, w] }, and the
// small dense systems that hold them together.

export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.sqrt(dot(a, a));
export const unit = (a) => { const l = len(a); if (!(l > 1e-12)) throw new RangeError('mechanism: a direction has no length'); return mul(a, 1 / l); };
/** Two directions square to one and to each other: [u, v] with u x v = n. */
export function across(n) {
    const u = unit(cross(Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], n));
    return [u, cross(n, u)];
}

export const STILL = { p: [0, 0, 0], q: [0, 0, 0, 1] };
export const qmul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const conj = (q) => [-q[0], -q[1], -q[2], q[3]];
export const qunit = (q) => { const l = Math.hypot(...q); return q.map((v) => v / l); };
/** The turn by a vector: its direction the axis, its length the angle in radians. */
export function spin(w) {
    const a = len(w), k = a < 1e-9 ? 0.5 : Math.sin(a / 2) / a;
    return qunit([w[0] * k, w[1] * k, w[2] * k, Math.cos(a / 2)]);
}
export const about = (axis, degrees) => spin(mul(unit(axis), degrees * Math.PI / 180));
/** A direction turned. */
export function turn(q, v) {
    const t = mul(cross(q, v), 2);
    return add(add(v, t, q[3]), cross(q, t));
}
export const place = (m, v) => add(turn(m.q, v), m.p);
/** b within a. */
export const within = (a, b) => ({ p: place(a, b.p), q: qunit(qmul(a.q, b.q)) });
export const inverse = (m) => { const q = conj(m.q); return { p: mul(turn(q, m.p), -1), q }; };
/** The shortest turn that takes one direction to another. */
export function between(a, b) {
    const d = dot(a, b);
    if (d < -1 + 1e-9) return about(across(a)[0], 180);
    return qunit([...cross(a, b), 1 + d]);
}
/** The axis and the angle in degrees of a turn. */
export function axisOf(q) {
    const s = len(q);
    return s < 1e-12 ? { axis: [0, 0, 1], degrees: 0 } : { axis: mul(q, 1 / s), degrees: 2 * Math.atan2(s, q[3]) * 180 / Math.PI };
}
/** How far a turn goes about an axis, from -pi to pi. */
export const twist = (q, axis) => { const a = 2 * Math.atan2(dot(q, axis), q[3]); return a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a; };
/** A place between two, for pictures. */
export function blend(a, b, k) {
    const d = qmul(b.q, conj(a.q)), { axis, degrees } = axisOf(d[3] < 0 ? d.map((v) => -v) : d);
    return { p: add(a.p, sub(b.p, a.p), k), q: qunit(qmul(about(axis, degrees * k), a.q)) };
}

// ── Small systems ───────────────────────────────────────────────────────────

/** A symmetric system solved in place by Cholesky (row by row, n x n); null when it is not positive. */
export function solveSpd(A, b, n) {
    const L = Float64Array.from(A), x = Float64Array.from(b);
    for (let i = 0; i < n; i++) {
        for (let j = 0; j <= i; j++) {
            let s = L[i * n + j];
            for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
            if (i === j) { if (!(s > 0)) return null; L[i * n + i] = Math.sqrt(s); } else L[i * n + j] = s / L[j * n + j];
        }
    }
    for (let i = 0; i < n; i++) { let s = x[i]; for (let k = 0; k < i; k++) s -= L[i * n + k] * x[k]; x[i] = s / L[i * n + i]; }
    for (let i = n - 1; i >= 0; i--) { let s = x[i]; for (let k = i + 1; k < n; k++) s -= L[k * n + i] * x[k]; x[i] = s / L[i * n + i]; }
    return x;
}

/** How many of some rows say something that the others do not. */
export function rankOf(rows, n, tol = 1e-7) {
    const left = rows.map((r) => Float64Array.from(r)), size = left.map((r) => Math.sqrt(r.reduce((s, v) => s + v * v, 0)));
    const most = Math.max(...size, 0);
    let rank = 0;
    while (rank < n && left.length) {
        let best = 0, far = -1;
        for (let i = 0; i < left.length; i++) { let s = 0; for (const v of left[i]) s += v * v; if (s > far) { far = s; best = i; } }
        if (!(Math.sqrt(far) > tol * most)) break;
        const u = left.splice(best, 1)[0], l = Math.sqrt(far);
        for (let k = 0; k < n; k++) u[k] /= l;
        // Twice, so that what is left is square to it for certain.
        for (const r of left) for (let twice = 0; twice < 2; twice++) { let d = 0; for (let k = 0; k < n; k++) d += r[k] * u[k]; for (let k = 0; k < n; k++) r[k] -= d * u[k]; }
        rank++;
    }
    return rank;
}
