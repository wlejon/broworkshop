// A walker's shape (scenery/pedestrians.js draws it, instanced; shaders/
// pedestrians.bk poses it): one low-poly figure 1.75 m tall standing at the
// origin, facing +z, x to its left, built of rigid parts that the vertex hook
// turns about their joints (hips, knees, shoulders, elbows) on each walker's
// gait phase. Every vertex carries in its uv the part it moves with (uv.x,
// LIMB) and what it is made of (uv.y, MAT); the colours are the walker's own,
// chosen in the shader.

/** The parts that move: 0 the body (pelvis, torso, neck, head), then the limbs. */
export const LIMB = { body: 0, thighL: 1, shinL: 2, thighR: 3, shinR: 4, armL: 5, foreL: 6, armR: 7, foreR: 8 };
/** What a part is made of: skin, the top (its sleeves too), the trousers, shoes, hair, and what a long coat covers (hips, thighs). */
export const MAT = { skin: 0, top: 1, bottom: 2, shoe: 3, hair: 4, upper: 5 };
/** The joints (m, in the figure's frame; shaders/pedestrians.bk has them too). */
export const JOINT = { hipY: 0.93, hipX: 0.095, kneeY: 0.50, ankleY: 0.085, shoulderY: 1.415, shoulderX: 0.19, elbowY: 1.13, wristY: 0.875 };

class Shape {
    constructor() { this.P = []; this.N = []; this.U = []; this.I = []; }
    v(p, n, limb, mat) {
        this.P.push(p[0], p[1], p[2]);
        const l = Math.hypot(n[0], n[1], n[2]) || 1;
        this.N.push(n[0] / l, n[1] / l, n[2] / l);
        this.U.push(limb, mat);
        return this.P.length / 3 - 1;
    }
    mesh() {
        const n = this.P.length / 3;
        return new bro.mesh.Mesh({
            positions: new Float32Array(this.P), normals: new Float32Array(this.N), uvs: new Float32Array(this.U),
            colors: new Float32Array(n * 4).fill(1), indices: new Uint32Array(this.I),
        });
    }
}

/**
 * A tube up the y axis through rings [y, rx, rz, cx, cz] (elliptic, `segs` round), capped at
 * both ends; each ring's material by `mats(k)`.
 */
function stack(sh, rings, segs, limb, mats, caps = [true, true]) {
    const ids = [];
    for (let k = 0; k < rings.length; k++) {
        const [y, rx, rz, cx = 0, cz = 0] = rings[k], row = [];
        // (The slope of the side between the rings about it, for the normals.)
        const a = rings[Math.max(0, k - 1)], b = rings[Math.min(rings.length - 1, k + 1)];
        const dy = b[0] - a[0] || 1e-3;
        for (let j = 0; j < segs; j++) {
            const t = (j / segs) * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t);
            const dr = ((b[1] - a[1]) * Math.abs(c) + (b[2] - a[2]) * Math.abs(s)) / dy;
            row.push(sh.v([cx + rx * c, y, cz + rz * s], [c / rx * Math.max(rx, rz), -dr, s / rz * Math.max(rx, rz)], limb, mats(k)));
        }
        ids.push(row);
    }
    for (let k = 0; k + 1 < rings.length; k++) for (let j = 0; j < segs; j++) {
        const j1 = (j + 1) % segs, A = ids[k], B = ids[k + 1];
        sh.I.push(A[j], B[j1], A[j1], A[j], B[j], B[j1]);
    }
    for (const [end, k, ny] of [[0, 0, -1], [1, rings.length - 1, 1]]) {
        if (!caps[end]) continue;
        const [y, , , cx = 0, cz = 0] = rings[k], c = sh.v([cx, y, cz], [0, ny, 0], limb, mats(k)), R = ids[k];
        const ring = R.map((i) => sh.v(sh.P.slice(i * 3, i * 3 + 3), [0, ny, 0], limb, mats(k)));
        for (let j = 0; j < segs; j++) {
            const j1 = (j + 1) % segs;
            if (ny > 0) sh.I.push(c, ring[j1], ring[j]); else sh.I.push(c, ring[j], ring[j1]);
        }
    }
}

/** An ellipsoid about `c` of radii `r` (rings from the top), from latitude th0 to th1. */
function ellipsoid(sh, c, r, segs, rings, th0, th1, limb, mat) {
    const grid = [];
    for (let i = 0; i <= rings; i++) {
        const th = th0 + (th1 - th0) * (i / rings), row = [];
        for (let j = 0; j < segs; j++) {
            const a = (j / segs) * 2 * Math.PI, u = [Math.sin(th) * Math.cos(a), Math.cos(th), Math.sin(th) * Math.sin(a)];
            row.push(sh.v([c[0] + u[0] * r[0], c[1] + u[1] * r[1], c[2] + u[2] * r[2]], [u[0] / r[0], u[1] / r[1], u[2] / r[2]], limb, mat));
        }
        grid.push(row);
    }
    for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
        const j1 = (j + 1) % segs, A = grid[i], B = grid[i + 1];
        sh.I.push(A[j], A[j1], B[j1], A[j], B[j1], B[j]);
    }
}

/** A box about `c` of half extents `h`. */
function box(sh, c, h, limb, mat) {
    const F = [[[1, 0, 0], [0, 1, 0], [0, 0, 1], 0, 1, 2], [[-1, 0, 0], [0, 0, 1], [0, 1, 0], 0, 2, 1], [[0, 1, 0], [0, 0, 1], [1, 0, 0], 1, 2, 0],
               [[0, -1, 0], [1, 0, 0], [0, 0, 1], 1, 0, 2], [[0, 0, 1], [1, 0, 0], [0, 1, 0], 2, 0, 1], [[0, 0, -1], [0, 1, 0], [1, 0, 0], 2, 1, 0]];
    for (const [n, a, b, in_, ia, ib] of F) {
        const o = [c[0] + n[0] * h[in_], c[1] + n[1] * h[in_], c[2] + n[2] * h[in_]];
        const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => sh.v(
            [o[0] + a[0] * s * h[ia] + b[0] * t * h[ib], o[1] + a[1] * s * h[ia] + b[1] * t * h[ib], o[2] + a[2] * s * h[ia] + b[2] * t * h[ib]], n, limb, mat));
        sh.I.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
}

/** The figure: about 430 triangles. */
export function walkerMesh() {
    const sh = new Shape(), J = JOINT;
    const always = (m) => () => m;
    // The body: hips (what a coat covers) up through the waist, chest and shoulders (the top).
    stack(sh, [
        [J.hipY - 0.09, 0.155, 0.105, 0, -0.005],
        [J.hipY + 0.03, 0.17, 0.11, 0, -0.01],
        [1.02, 0.155, 0.1, 0, 0],
        [1.17, 0.165, 0.105, 0, 0.005],
        [1.33, 0.185, 0.115, 0, 0.01],
        [J.shoulderY + 0.025, 0.175, 0.095, 0, 0],
        [J.shoulderY + 0.06, 0.07, 0.055, 0, 0],
    ], 8, LIMB.body, (k) => (k < 2 ? MAT.upper : MAT.top));
    // The neck and head, the hair over its crown and back.
    stack(sh, [[1.47, 0.05, 0.05], [1.56, 0.048, 0.05, 0, 0.005]], 6, LIMB.body, always(MAT.skin), [false, false]);
    ellipsoid(sh, [0, 1.635, 0.01], [0.083, 0.11, 0.098], 8, 5, 0.55, Math.PI, LIMB.body, MAT.skin);
    ellipsoid(sh, [0, 1.648, -0.018], [0.09, 0.112, 0.106], 8, 3, 0, 1.5, LIMB.body, MAT.hair);
    for (const [side, thigh, shin, arm, fore] of [[1, LIMB.thighL, LIMB.shinL, LIMB.armL, LIMB.foreL], [-1, LIMB.thighR, LIMB.shinR, LIMB.armR, LIMB.foreR]]) {
        const hx = side * J.hipX, sx = side * J.shoulderX;
        // The leg: the thigh from the hip to the knee, the shin to the ankle, the shoe.
        stack(sh, [[J.kneeY - 0.02, 0.06, 0.062, hx], [J.hipY - 0.12, 0.08, 0.085, hx * 0.95, 0.005], [J.hipY, 0.075, 0.08, hx * 0.8]], 6, thigh, always(MAT.upper), [false, true]);
        stack(sh, [[J.ankleY, 0.042, 0.045, hx], [0.33, 0.055, 0.058, hx, -0.005], [J.kneeY + 0.01, 0.06, 0.062, hx]], 6, shin, always(MAT.bottom), [true, false]);
        box(sh, [hx, 0.045, 0.045], [0.048, 0.045, 0.13], shin, MAT.shoe);
        // The arm: the sleeve from the shoulder to the elbow and on to the wrist, the hand.
        stack(sh, [[J.elbowY, 0.042, 0.044, sx + side * 0.012], [J.shoulderY - 0.02, 0.05, 0.055, sx]], 6, arm, always(MAT.top), [false, true]);
        stack(sh, [[J.wristY + 0.01, 0.033, 0.036, sx + side * 0.016], [J.elbowY + 0.01, 0.041, 0.043, sx + side * 0.012]], 6, fore, always(MAT.top), [false, false]);
        box(sh, [sx + side * 0.017, J.wristY - 0.06, 0.005], [0.022, 0.065, 0.04], fore, MAT.skin);
    }
    return sh.mesh();
}
