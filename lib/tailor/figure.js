// lib/tailor/figure.js — a shop's dummy with a body's measures: a trunk, a neck, two arms held a little
// away and two legs, without hands, feet or a face. It says how far a place is from it, and where the
// points of a piece begin before they are sewn. cm; y up from the floor, z to the front, x to one side.

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t, PI = Math.PI;
// Half axes of an oval of a given girth, `flat` its depth to its width (Ramanujan's girth).
function oval(girth, flat) { const g = PI * (3 * (1 + flat) - Math.sqrt((3 + flat) * (1 + 3 * flat))); return [girth / g, girth / g * flat]; }

export class Figure {
    /** `arms`: how much of them there is, 1 all, 0 none, as a skirt needs none; `lean`: degrees they are held away. */
    constructor(b, { head = false, cell = null, arms = 1, lean = 24 } = {}) {
        const LEAN = lean * PI / 180;
        const kind = { woman: 0, man: 1, child: 2 }[b.kind], pick = (...v) => v[kind], waist = b.outseam, nape = waist + b.back, neck = b.neck / (2 * PI), base = b.neck / 5 - 0.2, side = b.kind === 'child' ? 1.5 : 2;
        this.body = b;
        const reach = base + b.shoulder * Math.cos(20 * PI / 180), tip = nape + side - b.shoulder * Math.sin(20 * PI / 180);
        this.y = { floor: 0, knee: b.kneeHeight, crotch: b.inseam, hip: waist - b.hipDepth, waist, underarm: nape - b.scye, nape, tip, collar: nape + side, brow: nape + 0.085 * b.height };
        const Y = this.y, chest = oval(b.chest, pick(0.72, 0.74, 0.8)), arm = b.upperArm / (2 * PI), row = (y, [a, d], z = 0) => ({ y, a, d, z });
        // From below: ovals of the trunk. Over the shoulders they get narrower along the slope up to the neck.
        this.rows = [
            row(Y.crotch - 2, oval(b.hip * 0.66, 0.8), -0.5), row(mix(Y.crotch, Y.hip, 0.5), oval(b.hip * 0.95, 0.76), -0.5), row(Y.hip, oval(b.hip, pick(0.72, 0.74, 0.78)), -0.5), row(Y.waist, oval(b.waist, pick(0.74, 0.8, 0.9)), 0.2), row(mix(Y.waist, Y.underarm, 0.55), oval(mix(b.waist, b.chest, pick(0.45, 0.6, 0.55)), 0.76), 0.3),
            row(Y.underarm - 2, chest, 0.4), row(mix(Y.underarm, tip, 0.5), [mix(chest[0], reach, 0.35), chest[1] * 0.88], 0.1), row(tip, [reach - 0.6, chest[1] * 0.55], -0.6), row(Y.collar, [base, neck * 1.02], -0.4), row(Y.collar + 1.5, [neck, neck], -0.2), row(Y.collar + 5, [neck * 0.95, neck * 0.95], 0),
        ];
        const thigh = b.thigh / (2 * PI) * 0.97, x = thigh + 1.3;
        // Above the crotch they go on, slimmer, into the hips: no ledge where they begin.
        this.leg = [{ y: Math.max(Y.crotch + 3, mix(Y.crotch, Y.hip, 0.9)), r: thigh * 0.6, x: this.rows[2].a - thigh * 0.6 - 0.6 }, { y: Y.crotch + 1, r: thigh, x }, { y: Y.knee, r: b.knee / (2 * PI), x: x + 0.5 }, { y: Y.knee * 0.68, r: b.knee / (2 * PI) * 0.97, x: x + 0.7 }, { y: Math.min(6, Y.knee * 0.2), r: b.ankle / (2 * PI), x: x + 1 }];
        // The arm goes down from the end of the shoulder: `out` is away from the body, across it.
        this.arm = { way: [Math.sin(LEAN), -Math.cos(LEAN)], out: [Math.cos(LEAN), Math.sin(LEAN)], long: b.arm * arms, r0: arm, r1: arm + (b.wrist / (2 * PI) - arm) * arms };
        this.arm.at = [reach - arm * this.arm.out[0], tip - arm * this.arm.out[1]];
        const r = b.head / (2 * PI);
        this.head = head ? { x: r * 0.93, y: r * 1.12, z: r * 1.07 } : null;
        this.top = head ? Y.brow + r * 1.12 : Y.collar + 5;
        this.grid(cell || (b.height < 125 ? 1 : 1.3));
    }
    section(y) {
        const R = this.rows;
        if (y <= R[0].y) return R[0];
        for (let i = 1; i < R.length; i++) if (y <= R[i].y) { const p = R[i - 1], q = R[i], t = (y - p.y) / (q.y - p.y), s = i < 7 ? t * t * (3 - 2 * t) * 0.5 + t * 0.5 : t; return { y, a: mix(p.a, q.a, s), d: mix(p.d, q.d, s), z: mix(p.z, q.z, s) }; }
        return R[R.length - 1];
    }
    shank(y) { const L = this.leg; if (y >= L[0].y) return L[0]; for (let i = 1; i < L.length; i++) if (y >= L[i].y) { const t = (y - L[i].y) / (L[i - 1].y - L[i].y); return { y, r: mix(L[i].r, L[i - 1].r, t), x: mix(L[i].x, L[i - 1].x, t) }; } return L[L.length - 1]; }

    // ---- How far a place is from it ----
    raw(x, y, z) {
        const blend = (a, b, k) => { const h = clamp(0.5 + (b - a) / (2 * k)); return mix(b, a, h) - k * h * (1 - h); }, last = this.rows[this.rows.length - 1].y;
        const oval_ = (u, v, a, d) => { const k0 = Math.hypot(u / a, v / d), k1 = Math.hypot(u / (a * a), v / (d * d)); return k1 < 1e-6 ? -Math.min(a, d) : k0 * (k0 - 1) / k1; };
        const s = this.section(y);
        let f = Math.max(oval_(x, z - s.z, s.a, s.d), this.rows[0].y - y, y - last);
        // For the cloth the legs go on below the ankles, so that a hem does not slip under their ends.
        const l = this.shank(y);
        f = blend(f, Math.max(Math.hypot(x - l.x, z + 0.3) - l.r, y - this.leg[0].y - 2), 1.5);
        const A = this.arm;
        if (A.long > 0) { const u = x - A.at[0], v = y - A.at[1], t = clamp(u * A.way[0] + v * A.way[1], 0, A.long), r = mix(A.r0, A.r1, t / A.long); f = blend(f, Math.hypot(u - A.way[0] * t, v - A.way[1] * t, z + 0.5) - r, 1.2); }
        if (this.head) { const h = this.head, p = [x / h.x, (y - this.y.brow) / h.y, z / h.z], k0 = Math.hypot(...p), k1 = Math.hypot(p[0] / h.x, p[1] / h.y, p[2] / h.z); f = Math.min(f, k1 < 1e-6 ? -h.x : k0 * (k0 - 1) / k1); }
        return f;
    }
    // The distance is worked out once, on a grid, for one half: the other is the same.
    grid(cell) {
        const A = this.arm, wide = Math.max(...this.rows.map((r) => r.a), A.at[0] + A.way[0] * A.long + 4) + 8, deep = Math.max(...this.rows.map((r) => r.d)) + 9, lo = [-3 * cell, -2 * cell, -deep], n = [Math.ceil((wide + 3 * cell) / cell) + 1, Math.ceil((this.top + 10) / cell) + 3, Math.ceil(2 * deep / cell) + 1], raw = new Float32Array(n[0] * n[1] * n[2]);
        for (let k = 0, o = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) raw[o++] = this.raw(Math.abs(lo[0] + i * cell), lo[1] + j * cell, lo[2] + k * cell);
        // Where the oval's size changes fast, as over the shoulders, the number is not yet a distance: over its slope it is.
        const out = new Float32Array(raw.length), sx = 1, sy = n[0], sz = n[0] * n[1];
        for (let k = 0, o = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++, o++) {
            const g = (c, m, s) => (raw[o + (c < m - 1 ? s : 0)] - raw[o - (c > 0 ? s : 0)]) / ((c < m - 1 ? 1 : 0) + (c > 0 ? 1 : 0)) / cell;
            out[o] = raw[o] / Math.max(0.8, Math.hypot(g(i, n[0], sx), g(j, n[1], sy), g(k, n[2], sz)));
        }
        Object.assign(this, { cell, lo, n, field: out });
    }
    /** How far a place is from the figure, and the way out, into `out` as [distance, x, y, z]. */
    sample(x, y, z, out) {
        const { cell, lo, n, field: F } = this, u = clamp((x - lo[0]) / cell, 0, n[0] - 1.001), v = clamp((y - lo[1]) / cell, 0, n[1] - 1.001), w = clamp((z - lo[2]) / cell, 0, n[2] - 1.001), i = u | 0, j = v | 0, k = w | 0, a = u - i, b = v - j, c = w - k, sy = n[0], sz = n[0] * n[1], o = i + j * sy + k * sz;
        const p000 = F[o], p100 = F[o + 1], p010 = F[o + sy], p110 = F[o + sy + 1], p001 = F[o + sz], p101 = F[o + sz + 1], p011 = F[o + sz + sy], p111 = F[o + sz + sy + 1];
        const x00 = p000 + (p100 - p000) * a, x10 = p010 + (p110 - p010) * a, x01 = p001 + (p101 - p001) * a, x11 = p011 + (p111 - p011) * a, y0 = x00 + (x10 - x00) * b, y1 = x01 + (x11 - x01) * b;
        const gx = ((p100 - p000) * (1 - b) + (p110 - p010) * b) * (1 - c) + ((p101 - p001) * (1 - b) + (p111 - p011) * b) * c, gy = (x10 - x00) * (1 - c) + (x11 - x01) * c, gz = y1 - y0, l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
        out[0] = y0 + gz * c;
        out[1] = gx / l;
        out[2] = gy / l;
        out[3] = gz / l;
        return out;
    }

    // ---- Where pieces begin. Angles go from the front (0) over the side to the back (PI). ----
    /** Round the trunk; below it, round the hips. */
    round(y, angle, gap = 2) { const s = this.section(Math.max(y, this.y.hip)); return [(s.a + gap) * Math.sin(angle), y, s.z + (s.d + gap) * Math.cos(angle)]; }
    /** A front or back, x cm from its middle, `wide` from the middle to the side: round the chest, and flat over the shoulders. */
    trunk(side, x, wide, y, gap = 2) {
        const back = side === 'back', q = Math.min(1.4, x / wide) * PI / 2, a = this.round(y, back ? PI - q : q, gap), s = this.section(Math.max(y, this.y.hip)), X = Math.min(x, s.a + gap), z = (s.d + gap) * Math.sqrt(Math.max(0, 1 - (X / (s.a + gap)) ** 2)), b = [X, y, s.z + (back ? -z : z)], w = clamp((y - this.y.underarm) / (this.body.scye * 0.45));
        return a.map((v, i) => mix(v, b[i], w));
    }
    /** Round the base of the neck, `up` cm above where a neckline lies. */
    collar(angle, up, gap = 1) { const k = this.body.neck / 36, c = Math.cos(angle), r = this.body.neck / 5; return [(r + gap) * Math.sin(angle), this.y.nape + k * (-0.5 - 3 * c - 2.5 * Math.cos(2 * angle)) + up, -0.3 + (r * 0.9 + gap) * c]; }
    /** Round the arm, `down` cm from the end of the shoulder; the angle goes from the outer side to the front. */
    sleeve(down, angle, gap = 1.5) { const A = this.arm, r = mix(A.r0, A.r1, clamp(down / (A.long || 1))) + gap + 0.8, o = r * Math.cos(angle); return [A.at[0] + A.way[0] * down + A.out[0] * o, A.at[1] + A.way[1] * down + A.out[1] * o, -0.5 + r * Math.sin(angle)]; }
    /** Trousers: `u` goes from the middle (or the inside of the leg) to the side. */
    hips(side, u, y, gap = 1.6) {
        const s = side === 'back' ? -1 : 1, q = u * PI / 2, a = this.round(y, s > 0 ? q : PI - q, gap), l = this.shank(y), t = PI * (1 - u), b = [l.x + (l.r + gap) * Math.cos(t), y, -0.3 + s * (l.r + gap) * Math.sin(t)], w = clamp((y - this.y.crotch) / (this.body.rise * 0.42));
        return b.map((v, i) => mix(v, a[i], w));
    }
    /** Over the head: `up` of `total` cm from the edge at the brow to the crown. */
    cap(angle, up, total, gap = 1) { const h = this.head, t = Math.min(1, up / total) * PI / 2; return [(h.x + gap) * Math.cos(t) * Math.sin(angle), this.y.brow + (h.y + gap) * Math.sin(t), (h.z + gap) * Math.cos(t) * Math.cos(angle)]; }

    /** Its surface as one half, for pictures: { positions, indices }. */
    get mesh() {
        const P = [], I = [], M = 28;
        const tube = (rings, half) => rings.forEach((ring, i) => { const at = P.length / 3, m = half ? M / 2 + 1 : M; for (let k = 0; k < m; k++) P.push(...ring(2 * PI * k / M)); if (i) for (let k = 0; k < M / (half ? 2 : 1); k++) { const n = (k + 1) % m, a = at - m, b = at; I.push(a + k, b + k, a + n, a + n, b + k, b + n); } });
        const lo = this.rows[0].y, hi = this.rows[this.rows.length - 1].y, trunk = [];
        for (let i = 0; i <= 64; i++) { const y = mix(lo, hi, i / 64), s = this.section(y), k = i === 0 || i === 64 ? 0.001 : 1; trunk.push((t) => [s.a * k * Math.sin(t), y, s.z + s.d * k * Math.cos(t)]); }
        tube(trunk, true);
        const L = this.leg, legs = [];
        for (let i = 0; i <= 30; i++) { const y = mix(L[0].y, L[L.length - 1].y, i / 30), l = this.shank(y), k = i === 30 ? 0.001 : 1; legs.push((t) => [l.x + l.r * k * Math.sin(t), y, -0.3 + l.r * k * Math.cos(t)]); if (i === 29) { const e = this.shank(L[L.length - 1].y); legs.push((t) => [e.x + e.r * Math.sin(t), e.y, -0.3 + e.r * Math.cos(t)]); } }
        tube(legs);
        const A = this.arm, arms = [];
        if (A.long > 0) for (let i = -4; i <= 27; i++) { const q = clamp(i / 24), end = i < 0 ? Math.sqrt(1 - (i / 4) ** 2) : i > 24 ? Math.sqrt(1 - ((i - 24) / 3) ** 2) : 1, r = mix(A.r0, A.r1, q), t0 = i < 0 ? i / 4 * A.r0 : i > 24 ? A.long + (i - 24) / 3 * A.r1 : q * A.long; arms.push((t) => { const o = r * end * Math.sin(t); return [A.at[0] + A.way[0] * t0 + A.out[0] * o, A.at[1] + A.way[1] * t0 + A.out[1] * o, -0.5 + r * end * Math.cos(t)]; }); }
        tube(arms);
        if (this.head) { const h = this.head, ball = []; for (let i = 0; i <= 20; i++) { const v = PI * (i / 20 - 0.5); ball.push((t) => [h.x * Math.cos(v) * Math.sin(t), this.y.brow + h.y * Math.sin(v), h.z * Math.cos(v) * Math.cos(t)]); } tube(ball, true); }
        return { positions: new Float32Array(P), indices: new Uint32Array(I) };
    }
}
