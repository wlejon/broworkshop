// demos/scaler/vec.js — the few vector and quaternion helpers the climber needs
// (arrays [x, y, z] and [x, y, z, w]).

export const v3 = (x = 0, y = 0, z = 0) => [x, y, z];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
/** a + b k */
export const madd = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export function norm(a) {
    const l = len(a);
    return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
}

/** Any unit vector at right angles to unit `a`. */
export function perp(a) {
    const o = Math.abs(a[0]) < 0.6 ? [1, 0, 0] : [0, 0, 1];
    return norm(cross(a, o));
}

/** The shortest rotation taking unit `a` to unit `b`. */
export function rotationBetween(a, b) {
    const d = dot(a, b);
    if (d < -0.99999) {
        const ax = perp(a);
        return [ax[0], ax[1], ax[2], 0];
    }
    const c = cross(a, b), w = 1 + d, l = Math.hypot(c[0], c[1], c[2], w);
    return [c[0] / l, c[1] / l, c[2] / l, w / l];
}

export function qMul(a, b) {
    return [
        a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
        a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
        a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
        a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ];
}

export function qRot(q, v) {
    const [x, y, z, w] = q;
    const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

export function qSlerp(a, b, t) {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    const s = d < 0 ? -1 : 1;
    d *= s;
    if (d > 0.9995) {
        const r = [a[0] + (s * b[0] - a[0]) * t, a[1] + (s * b[1] - a[1]) * t, a[2] + (s * b[2] - a[2]) * t, a[3] + (s * b[3] - a[3]) * t];
        const l = Math.hypot(...r);
        return r.map((c) => c / l);
    }
    const th = Math.acos(d), k0 = Math.sin((1 - t) * th) / Math.sin(th), k1 = s * Math.sin(t * th) / Math.sin(th);
    return [a[0] * k0 + b[0] * k1, a[1] * k0 + b[1] * k1, a[2] * k0 + b[2] * k1, a[3] * k0 + b[3] * k1];
}

/** Unit `a` turned toward unit `b` by share `t` of the angle between them. */
export function rotateTowards(a, b, t) {
    const q = rotationBetween(a, b);
    return norm(qRot(qSlerp([0, 0, 0, 1], q, t), a));
}

/** The rotation whose local +y is `up` and local -z is `fwd` (made square to up). */
export function basisQuat(up, fwd) {
    const y = norm(up);
    let z = scale(fwd, -1);
    z = norm(madd(z, y, -dot(z, y)));
    const x = cross(y, z);
    const m00 = x[0], m11 = y[1], m22 = z[2];
    const tr = m00 + m11 + m22;
    let q;
    if (tr > 0) {
        const S = Math.sqrt(tr + 1) * 2;
        q = [(y[2] - z[1]) / S, (z[0] - x[2]) / S, (x[1] - y[0]) / S, 0.25 * S];
    } else if (m00 > m11 && m00 > m22) {
        const S = Math.sqrt(1 + m00 - m11 - m22) * 2;
        q = [0.25 * S, (y[0] + x[1]) / S, (z[0] + x[2]) / S, (y[2] - z[1]) / S];
    } else if (m11 > m22) {
        const S = Math.sqrt(1 + m11 - m00 - m22) * 2;
        q = [(y[0] + x[1]) / S, 0.25 * S, (z[1] + y[2]) / S, (z[0] - x[2]) / S];
    } else {
        const S = Math.sqrt(1 + m22 - m00 - m11) * 2;
        q = [(z[0] + x[2]) / S, (z[1] + y[2]) / S, 0.25 * S, (x[1] - y[0]) / S];
    }
    const l = Math.hypot(...q);
    return q.map((c) => c / l);
}
