// lib/mech/geo.js — Procedural mechanical geometry builder for combat mechs.
//
// Collects triangles with per-vertex:
//   positions (xyz), normals (xyz), colors (linR, linG, linB, ao), uvs (matId, edgeWeight).
// shaders/mech.bk reads matId and edgeWeight (1 on chamfered convex edges, 0 on flat faces)
// to generate crisp machined grain, edge-worn armor paint, carbon weave, rubber, and glow.

import { M, srgbToLin } from "./materials.js";

const TAU = Math.PI * 2;
const DEFAULT_COL = srgbToLin([0.5, 0.52, 0.55]);

function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function scale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function norm(a) {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
}
function perp(t) { return norm(Math.abs(t[1]) < 0.9 ? cross(t, [0, 1, 0]) : cross(t, [1, 0, 0])); }
function faceNormal(a, b, c) { return norm(cross(sub(b, a), sub(c, a))); }

// Local (u, v, w) with w along `axis` -> world/part coordinates.
function framer(f) {
    const at = (f && f.at) || [0, 0, 0];
    const ax = (f && f.axis) || 'z';
    const map = {
        z: (u, v, w) => [u, v, w],
        '-z': (u, v, w) => [-u, v, -w],
        x: (u, v, w) => [w, v, -u],
        '-x': (u, v, w) => [-w, v, u],
        y: (u, v, w) => [u, w, -v],
        '-y': (u, v, w) => [u, -w, v],
    }[ax];
    if (!map) throw new Error('MechGeo: invalid axis ' + ax);
    return {
        p: (u, v, w) => { const r = map(u, v, w); return [r[0] + at[0], r[1] + at[1], r[2] + at[2]]; },
        n: (u, v, w) => map(u, v, w),
    };
}

export class MechGeo {
    constructor() {
        this.p = [];
        this.n = [];
        this.c = [];
        this.u = [];
        this.i = [];
        this.fineTris = [];
    }

    get count() { return this.p.length / 3; }

    vert(pos, nrm, col, mat = M.PAINT, edge = 0) {
        const k = this.count;
        const c = col || DEFAULT_COL;
        this.p.push(pos[0], pos[1], pos[2]);
        const l = Math.hypot(nrm[0], nrm[1], nrm[2]) || 1;
        this.n.push(nrm[0] / l, nrm[1] / l, nrm[2] / l);
        this.c.push(c[0], c[1], c[2], 1);
        this.u.push(mat, edge);
        return k;
    }

    tri(a, b, c) { this.i.push(a, b, c); }

    /** Flat CCW quad seen from outside. */
    quad(a, b, c, d, col, mat = M.PAINT, edge = 0) {
        const n = faceNormal(a, b, c);
        const i0 = this.vert(a, n, col, mat, edge);
        const i1 = this.vert(b, n, col, mat, edge);
        const i2 = this.vert(c, n, col, mat, edge);
        const i3 = this.vert(d, n, col, mat, edge);
        this.i.push(i0, i1, i2, i0, i2, i3);
    }

    /** Flat CCW triangle. */
    ftri(a, b, c, col, mat = M.PAINT, edge = 0) {
        const n = faceNormal(a, b, c);
        const i0 = this.vert(a, n, col, mat, edge);
        const i1 = this.vert(b, n, col, mat, edge);
        const i2 = this.vert(c, n, col, mat, edge);
        this.i.push(i0, i1, i2);
    }

    /** Mark geometry created inside `fn` as fine detail (omitted from AO occluders). */
    fine(fn) {
        const i0 = this.i.length;
        fn();
        this.fineTris.push([i0, this.i.length]);
        return this;
    }

    /** Chamfered box from `min` to `max` with bevel size `opts.bevel`. */
    cbox(min, max, opts = {}) {
        const col = opts.color || DEFAULT_COL;
        const mat = opts.mat ?? M.PAINT;
        const ext = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
        const minExt = Math.min(ext[0], ext[1], ext[2]);
        if (minExt <= 1e-6) return this;
        const b = Math.min(opts.bevel ?? minExt * 0.08, minExt * 0.42);
        const c = [(min[0] + max[0]) * 0.5, (min[1] + max[1]) * 0.5, (min[2] + max[2]) * 0.5];
        const h = [ext[0] * 0.5, ext[1] * 0.5, ext[2] * 0.5];
        const P = (sx, sy, sz, ax) => {
            const p = [c[0] + sx * h[0], c[1] + sy * h[1], c[2] + sz * h[2]];
            const s = [sx, sy, sz];
            for (let a = 0; a < 3; a++) if (a !== ax) p[a] -= s[a] * b;
            return p;
        };
        const faces = [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]];
        for (const [ax, s] of faces) {
            const u = (ax + 1) % 3, v = (ax + 2) % 3;
            const corner = (su, sv) => {
                const sg = [0, 0, 0]; sg[ax] = s; sg[u] = su; sg[v] = sv;
                return P(sg[0], sg[1], sg[2], ax);
            };
            const q = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
            if (s > 0) this.quad(q[0], q[1], q[2], q[3], col, mat, 0);
            else this.quad(q[0], q[3], q[2], q[1], col, mat, 0);
        }
        if (b <= 1e-5) return this;
        for (let a1 = 0; a1 < 3; a1++) for (let a2 = a1 + 1; a2 < 3; a2++) {
            const along = 3 - a1 - a2;
            for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {
                const pt = (sa, onFace) => {
                    const sg = [0, 0, 0]; sg[a1] = s1; sg[a2] = s2; sg[along] = sa;
                    return P(sg[0], sg[1], sg[2], onFace);
                };
                const q = [pt(-1, a1), pt(1, a1), pt(1, a2), pt(-1, a2)];
                const n = faceNormal(q[0], q[1], q[2]);
                const out = [0, 0, 0]; out[a1] = s1; out[a2] = s2;
                if (dot(n, out) > 0) this.quad(q[0], q[1], q[2], q[3], col, mat, 1);
                else this.quad(q[0], q[3], q[2], q[1], col, mat, 1);
            }
        }
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
            const t = [P(sx, sy, sz, 0), P(sx, sy, sz, 1), P(sx, sy, sz, 2)];
            let n = faceNormal(t[0], t[1], t[2]);
            const outward = n[0] * sx + n[1] * sy + n[2] * sz > 0;
            if (!outward) n = [-n[0], -n[1], -n[2]];
            const k = [this.vert(t[0], n, col, mat, 1), this.vert(t[1], n, col, mat, 1), this.vert(t[2], n, col, mat, 1)];
            if (outward) this.i.push(k[0], k[1], k[2]);
            else this.i.push(k[0], k[2], k[1]);
        }
        return this;
    }

    /**
     * Sloped / tapered frustum prism between bottom y0 and top y1.
     * Great for chiseled armor, glacis wedges, tapered torsos, and faceted canopies.
     */
    taperBox(opts = {}) {
        const col = opts.color || DEFAULT_COL;
        const mat = opts.mat ?? M.PAINT;
        const at = opts.at || [0, 0, 0];
        const y0 = opts.y0 ?? -0.5, y1 = opts.y1 ?? 0.5;
        const bx = opts.bx ?? 0.5, bz = opts.bz ?? 0.5;
        const tx = opts.tx ?? bx, tz = opts.tz ?? bz;
        const ox = opts.topOffsetX ?? 0, oz = opts.topOffsetZ ?? 0;
        const edge = opts.edge ?? 0.35;

        // Optional 3-band beveled top/bottom via inset rings when bevel > 0.
        const bev = Math.min(opts.bevel ?? 0, Math.min(bx, bz, tx, tz, Math.abs(y1 - y0)) * 0.28);
        const ring = (cx, y, cz, hx, hz) => [
            [at[0] + cx - hx, at[1] + y, at[2] + cz + hz],
            [at[0] + cx + hx, at[1] + y, at[2] + cz + hz],
            [at[0] + cx + hx, at[1] + y, at[2] + cz - hz],
            [at[0] + cx - hx, at[1] + y, at[2] + cz - hz],
        ];

        const bands = bev > 1e-4
            ? [
                { pts: ring(0, y0, 0, bx - bev, bz - bev), e: 1 },
                { pts: ring(0, y0 + bev, 0, bx, bz), e: 0 },
                { pts: ring(ox, y1 - bev, oz, tx, tz), e: 1 },
                { pts: ring(ox, y1, oz, Math.max(0.005, tx - bev), Math.max(0.005, tz - bev)), e: 0 },
            ]
            : [
                { pts: ring(0, y0, 0, bx, bz), e: edge },
                { pts: ring(ox, y1, oz, tx, tz), e: edge },
            ];

        for (let b = 0; b + 1 < bands.length; b++) {
            const A = bands[b].pts, B = bands[b + 1].pts;
            const e = (bev > 1e-4 && (b === 0 || b === bands.length - 2)) ? 0.95 : 0;
            for (let k = 0; k < 4; k++) {
                const kn = (k + 1) % 4;
                this.quad(A[k], A[kn], B[kn], B[k], col, mat, e);
            }
        }
        const bot = bands[0].pts;
        const top = bands[bands.length - 1].pts;
        this.quad(bot[0], bot[3], bot[2], bot[1], col, mat, 0);
        this.quad(top[0], top[1], top[2], top[3], col, mat, 0);
        return this;
    }

    /**
     * Loft an array of 3D closed rings (all equal length) with flat or chamfered side quads and end caps.
     */
    loft(rings, opts = {}) {
        const col = opts.color || DEFAULT_COL;
        const mat = opts.mat ?? M.PAINT;
        const capStart = opts.capStart !== false;
        const capEnd = opts.capEnd !== false;
        const n = rings[0].length;
        for (let r = 0; r + 1 < rings.length; r++) {
            const A = rings[r], B = rings[r + 1];
            const e = (opts.edgeRings && opts.edgeRings.has(r)) ? 0.9 : 0;
            for (let k = 0; k < n; k++) {
                const kn = (k + 1) % n;
                this.quad(A[k], A[kn], B[kn], B[k], col, mat, e);
            }
        }
        const cap = (pts, flip) => {
            const c = [0, 0, 0];
            for (const p of pts) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }
            c[0] /= n; c[1] /= n; c[2] /= n;
            for (let k = 0; k < n; k++) {
                const a = pts[k], b = pts[(k + 1) % n];
                if (flip) this.ftri(c, b, a, col, mat, 0);
                else this.ftri(c, a, b, col, mat, 0);
            }
        };
        if (capStart) cap(rings[0], true);
        if (capEnd) cap(rings[rings.length - 1], false);
        return this;
    }

    /**
     * Swept aerodynamic wing extending along +X (or -X if side < 0) with diamond/airfoil cross-section.
     * Local -Z is leading edge forward, +Z is trailing edge.
     */
    wing(opts = {}) {
        const col = opts.color || DEFAULT_COL;
        const mat = opts.mat ?? M.PAINT;
        const at = opts.at || [0, 0, 0];
        const span = opts.span ?? 2.0;
        const rootC = opts.rootChord ?? 1.2;
        const tipC = opts.tipChord ?? 0.45;
        const thick = opts.thickness ?? 0.14;
        const sweepRad = ((opts.sweepDeg ?? 22) * Math.PI) / 180;
        const dihRad = ((opts.dihedralDeg ?? 4) * Math.PI) / 180;
        const side = opts.side ?? 1;
        const dzTip = Math.tan(sweepRad) * span;
        const dyTip = Math.tan(dihRad) * span;

        const section = (x, y, z0, chord, t) => {
            const ht = t * 0.5;
            // 6-point hexagonal airfoil profile (sharp LE, thick 30% chord, tapered TE).
            const pts = [
                [x, y, z0 - chord * 0.45],
                [x, y + ht, z0 - chord * 0.15],
                [x, y + ht * 0.72, z0 + chord * 0.25],
                [x, y, z0 + chord * 0.55],
                [x, y - ht * 0.72, z0 + chord * 0.25],
                [x, y - ht, z0 - chord * 0.15],
            ];
            return side >= 0 ? pts : pts.reverse();
        };

        const r0 = section(at[0], at[1], at[2], rootC, thick);
        const r1 = section(at[0] + side * span, at[1] + dyTip, at[2] + dzTip, tipC, thick * 0.55);
        return this.loft([r0, r1], { color: col, mat, capStart: true, capEnd: true });
    }

    /**
     * Curved armor cowling / shoulder pauldron / wheel arch shell along local Z (or frame axis).
     */
    cowlArc(opts = {}) {
        const col = opts.color || DEFAULT_COL;
        const mat = opts.mat ?? M.PAINT;
        const F = framer(opts);
        const r0 = opts.radius ?? 0.6;
        const thick = opts.thickness ?? 0.12;
        const len = opts.length ?? 1.0;
        const flare = opts.flare ?? 0;
        const arcRad = ((opts.arcDeg ?? 140) * Math.PI) / 180;
        const segs = Math.max(4, Math.round(opts.segs ?? 14));
        const aStart = (opts.startRad ?? Math.PI * 0.5) - arcRad * 0.5;
        const w0 = -len * 0.5, w1 = len * 0.5;

        const pt = (r, a, w) => F.p(Math.cos(a) * r, Math.sin(a) * r, w);
        for (let k = 0; k < segs; k++) {
            const a0 = aStart + (k / segs) * arcRad;
            const a1 = aStart + ((k + 1) / segs) * arcRad;
            const ro0 = r0, ro1 = r0 + flare;
            const ri0 = Math.max(0.02, r0 - thick), ri1 = Math.max(0.02, ro1 - thick);
            const o00 = pt(ro0, a0, w0), o10 = pt(ro0, a1, w0);
            const o01 = pt(ro1, a0, w1), o11 = pt(ro1, a1, w1);
            const i00 = pt(ri0, a0, w0), i10 = pt(ri0, a1, w0);
            const i01 = pt(ri1, a0, w1), i11 = pt(ri1, a1, w1);
            // Outer (outward CCW), inner (inward CCW), front/rear rim caps & side end caps
            this.quad(o00, o10, o11, o01, col, mat, 0.22);
            this.quad(i00, i01, i11, i10, col, mat, 0);
            this.quad(o00, i00, i10, o10, col, mat, 0.85);
            this.quad(i01, o01, o11, i11, col, mat, 0.85);
            if (k === 0) this.quad(i00, o00, o01, i01, col, mat, 0.85);
            if (k === segs - 1) this.quad(o10, i10, i11, o11, col, mat, 0.85);
        }
        return this;
    }

    /** Surface of revolution along frame axis. profile: [[r, w], ...]. */
    lathe(profile, opts = {}) {
        const segs = opts.segs || 24;
        const F = framer(opts);
        const col = opts.color || DEFAULT_COL;
        const mat = opts.mat ?? M.STEEL;
        const a0 = opts.phase || 0;
        let area = 0;
        for (let s = 0; s < profile.length; s++) {
            const [r0, w0] = profile[s], [r1, w1] = profile[(s + 1) % profile.length];
            area += r0 * w1 - r1 * w0;
        }
        const flip = !!opts.inside !== (area < 0);
        const chRef = opts.chamfer || 0.015;
        for (let s = 0; s + 1 < profile.length; s++) {
            const [r0, w0] = profile[s], [r1, w1] = profile[s + 1];
            if (r0 === r1 && w0 === w1) continue;
            const dr = r1 - r0, dw = w1 - w0;
            const segLen = Math.hypot(dr, dw);
            let nr = dw, nw = -dr;
            const nl = Math.hypot(nr, nw) || 1;
            nr /= nl; nw /= nl;
            if (flip) { nr = -nr; nw = -nw; }
            const edge = opts.edges === false ? 0 : (segLen < chRef * 1.8 ? 0.85 : 0);
            const ring = [];
            for (let k = 0; k <= segs; k++) {
                const a = a0 + (k / segs) * TAU, ca = Math.cos(a), sa = Math.sin(a);
                const n = F.n(ca * nr, sa * nr, nw);
                ring.push([
                    this.vert(F.p(ca * r0, sa * r0, w0), n, col, mat, edge),
                    this.vert(F.p(ca * r1, sa * r1, w1), n, col, mat, edge),
                ]);
            }
            for (let k = 0; k < segs; k++) {
                const [a, b] = ring[k], [c, d] = ring[k + 1];
                if (flip) this.i.push(a, b, d, a, d, c);
                else this.i.push(a, c, d, a, d, b);
            }
        }
        return this;
    }

    /** Chamfered cylinder along frame axis from w0 to w1. */
    cyl(r, w0, w1, opts = {}) {
        const ch = Math.min(opts.chamfer ?? r * 0.09, Math.abs(w1 - w0) * 0.25);
        return this.lathe(
            [[0, w0], [Math.max(0, r - ch), w0], [r, w0 + ch], [r, w1 - ch], [Math.max(0, r - ch), w1], [0, w1]],
            { ...opts, chamfer: ch },
        );
    }

    /** Extrude a closed 2D outline along frame axis from w0 to w1, with optional bore & chamfer. */
    ring(outline, w0, w1, opts = {}) {
        const F = framer(opts);
        const col = opts.color || DEFAULT_COL;
        const mat = opts.mat ?? M.STEEL;
        const ch = Math.min(opts.chamfer ?? 0, Math.abs(w1 - w0) * 0.3);
        const n = outline.length;
        const shrink = (pt, d) => {
            const r = Math.hypot(pt[0], pt[1]) || 1;
            const s = Math.max(0, r - d) / r;
            return [pt[0] * s, pt[1] * s];
        };
        const inner = ch > 0 ? outline.map((pt) => shrink(pt, ch)) : outline;
        for (let k = 0; k < n; k++) {
            const a = outline[k], b = outline[(k + 1) % n];
            this.quad(F.p(a[0], a[1], w0 + ch), F.p(b[0], b[1], w0 + ch), F.p(b[0], b[1], w1 - ch), F.p(a[0], a[1], w1 - ch), col, mat, 0);
        }
        for (const [w, wIn, dir] of [[w1 - ch, w1, 1], [w0 + ch, w0, -1]]) {
            for (let k = 0; k < n; k++) {
                const a = outline[k], b = outline[(k + 1) % n], ai = inner[k], bi = inner[(k + 1) % n];
                if (ch > 0) {
                    const q = [F.p(a[0], a[1], w), F.p(b[0], b[1], w), F.p(bi[0], bi[1], wIn), F.p(ai[0], ai[1], wIn)];
                    if (dir > 0) this.quad(q[0], q[1], q[2], q[3], col, mat, 0.9);
                    else this.quad(q[1], q[0], q[3], q[2], col, mat, 0.9);
                }
                const nrm = F.n(0, 0, dir);
                if (opts.bore) {
                    const aa = Math.atan2(ai[1], ai[0]), ab = Math.atan2(bi[1], bi[0]);
                    const ia = [Math.cos(aa) * opts.bore, Math.sin(aa) * opts.bore];
                    const ib = [Math.cos(ab) * opts.bore, Math.sin(ab) * opts.bore];
                    const v = [
                        this.vert(F.p(ai[0], ai[1], wIn), nrm, col, mat),
                        this.vert(F.p(bi[0], bi[1], wIn), nrm, col, mat),
                        this.vert(F.p(ib[0], ib[1], wIn), nrm, col, mat),
                        this.vert(F.p(ia[0], ia[1], wIn), nrm, col, mat),
                    ];
                    if (dir > 0) this.i.push(v[0], v[1], v[2], v[0], v[2], v[3]);
                    else this.i.push(v[1], v[0], v[3], v[1], v[3], v[2]);
                } else {
                    const c = this.vert(F.p(0, 0, wIn), nrm, col, mat);
                    const va = this.vert(F.p(ai[0], ai[1], wIn), nrm, col, mat);
                    const vb = this.vert(F.p(bi[0], bi[1], wIn), nrm, col, mat);
                    if (dir > 0) this.i.push(c, va, vb);
                    else this.i.push(c, vb, va);
                }
            }
        }
        if (opts.bore) {
            this.lathe([[opts.bore, w1], [opts.bore, w0]], {
                ...opts, segs: Math.max(12, Math.min(36, n)), edges: false, inside: false, color: opts.boreColor || col,
            });
        }
        return this;
    }

    /** Heavy off-road / artillery tire with deep tread lugs and recessed armored wheel hub. */
    luggedTire(radius, width, lugs, lugDepth, opts = {}) {
        const hw = width * 0.5;
        const rimR = radius * 0.54;
        const tireCol = opts.tireColor || srgbToLin([0.11, 0.115, 0.125]);
        const rimCol = opts.rimColor || srgbToLin([0.36, 0.39, 0.43]);
        const hubCol = opts.hubColor || srgbToLin([0.22, 0.24, 0.27]);
        const axis = opts.axis || 'x';
        const at = opts.at || [0, 0, 0];

        // Main rubber carcass (chamfered shoulder profile)
        const rBase = radius - lugDepth * 0.65;
        this.lathe([
            [rimR, -hw * 0.85], [rBase * 0.94, -hw], [rBase, -hw * 0.84],
            [rBase, hw * 0.84], [rBase * 0.94, hw], [rimR, hw * 0.85],
            [rimR, -hw * 0.85],
        ], { at, axis, segs: Math.max(18, lugs * 2), color: tireCol, mat: M.RUBBER, chamfer: lugDepth * 0.3 });

        // Tread lugs around circumference
        const lugCount = Math.max(8, Math.round(lugs));
        const outline = [];
        for (let t = 0; t < lugCount; t++) {
            const b = (t / lugCount) * TAU, s = TAU / lugCount;
            const pts = [
                [0.0, rBase * 0.99], [0.2, rBase * 0.99],
                [0.32, radius], [0.68, radius],
                [0.8, rBase * 0.99],
            ];
            for (const [f, r] of pts) outline.push([Math.cos(b + f * s) * r, Math.sin(b + f * s) * r]);
        }
        this.ring(outline, -hw * 0.78, hw * 0.78, { at, axis, color: tireCol, mat: M.RUBBER, chamfer: lugDepth * 0.25, bore: rBase * 0.92 });

        // Armored recessed wheel rim + hub + lug bolts
        this.lathe([
            [0, -hw * 0.55], [rimR * 0.42, -hw * 0.55], [rimR * 0.45, -hw * 0.35],
            [rimR * 0.88, -hw * 0.35], [rimR * 0.96, -hw * 0.72], [rimR * 1.02, -hw * 0.72],
            [rimR * 1.02, hw * 0.72], [rimR * 0.96, hw * 0.72], [rimR * 0.88, hw * 0.35],
            [rimR * 0.45, hw * 0.35], [rimR * 0.42, hw * 0.55], [0, hw * 0.55],
        ], { at, axis, segs: 20, color: rimCol, mat: M.PAINT, chamfer: radius * 0.025 });
        this.cyl(rimR * 0.32, -hw * 0.78, hw * 0.78, { at, axis, segs: 12, color: hubCol, mat: M.CAST });
        this.boltCircle(rimR * 0.65, 6, hw * 0.35, radius * 0.055, { at, axis }, { color: hubCol, mat: M.STEEL });
        this.boltCircle(rimR * 0.65, 6, -hw * 0.35, radius * 0.055, { at, axis: axis === 'x' ? '-x' : axis }, { color: hubCol, mat: M.STEEL });
        return this;
    }

    /** Straight circular strut between 3D points `a` and `b`. */
    strut(a, b, r, opts = {}) {
        const d = sub(b, a);
        const len = Math.hypot(d[0], d[1], d[2]);
        if (len < 1e-5) return this;
        const segs = opts.segs || 8;
        const col = opts.color || DEFAULT_COL;
        const mat = opts.mat ?? M.CAST;
        const t = scale(d, 1 / len);
        const u = perp(t);
        const v = cross(t, u);
        const ringA = [], ringB = [];
        for (let k = 0; k <= segs; k++) {
            const ang = (k / segs) * TAU, ca = Math.cos(ang), sa = Math.sin(ang);
            const n = [u[0] * ca + v[0] * sa, u[1] * ca + v[1] * sa, u[2] * ca + v[2] * sa];
            ringA.push(this.vert(add(a, scale(n, r)), n, col, mat, 0.25));
            ringB.push(this.vert(add(b, scale(n, r)), n, col, mat, 0.25));
        }
        for (let k = 0; k < segs; k++) {
            this.i.push(ringA[k], ringA[k + 1], ringB[k + 1], ringA[k], ringB[k + 1], ringB[k]);
        }
        return this;
    }

    /** Sweep a circular tube along polyline `points`. */
    tube(points, r, opts = {}) {
        const segs = opts.segs || 10;
        const col = opts.color || DEFAULT_COL;
        const mat = opts.mat ?? M.RUBBER;
        let prevN = null;
        const rings = [];
        for (let k = 0; k < points.length; k++) {
            const a = points[Math.max(0, k - 1)], b = points[Math.min(points.length - 1, k + 1)];
            const t = norm(sub(b, a));
            let nrm = prevN ? norm(sub(prevN, scale(t, dot(prevN, t)))) : perp(t);
            if (!Number.isFinite(nrm[0])) nrm = perp(t);
            const bin = cross(t, nrm);
            prevN = nrm;
            const ring = [];
            for (let s = 0; s <= segs; s++) {
                const ang = (s / segs) * TAU, ca = Math.cos(ang), sa = Math.sin(ang);
                const d = [nrm[0] * ca + bin[0] * sa, nrm[1] * ca + bin[1] * sa, nrm[2] * ca + bin[2] * sa];
                ring.push(this.vert(add(points[k], scale(d, r)), d, col, mat, 0));
            }
            rings.push(ring);
        }
        for (let k = 0; k + 1 < rings.length; k++) {
            for (let s = 0; s < segs; s++) {
                const a = rings[k][s], b = rings[k][s + 1], c = rings[k + 1][s], d = rings[k + 1][s + 1];
                this.i.push(a, b, c, b, d, c);
            }
        }
        return this;
    }

    /** Spaceframe truss girder box between `min` and `max` with `bays` cross-braced bays along Z. */
    trussBox(min, max, r, bays = 3, opts = {}) {
        const col = opts.color || DEFAULT_COL;
        const mat = opts.mat ?? M.CAST;
        const x0 = min[0], x1 = max[0], y0 = min[1], y1 = max[1], z0 = min[2], z1 = max[2];
        const corners = (z) => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]];
        // 4 longitudinal chords
        const c0 = corners(z0), c1 = corners(z1);
        for (let k = 0; k < 4; k++) this.strut(c0[k], c1[k], r, { color: col, mat, segs: 8 });
        // Bay bulkheads & diagonal bracing
        const nb = Math.max(1, Math.round(bays));
        for (let b = 0; b <= nb; b++) {
            const z = z0 + (z1 - z0) * (b / nb);
            const cs = corners(z);
            for (let k = 0; k < 4; k++) this.strut(cs[k], cs[(k + 1) % 4], r * 0.85, { color: col, mat, segs: 6 });
            if (b < nb) {
                const zn = z0 + (z1 - z0) * ((b + 1) / nb);
                const cn = corners(zn);
                for (let k = 0; k < 4; k++) {
                    const kn = (k + 1) % 4;
                    this.strut(b % 2 === 0 ? cs[k] : cs[kn], b % 2 === 0 ? cn[kn] : cn[k], r * 0.65, { color: col, mat, segs: 6 });
                }
            }
        }
        return this;
    }

    /** Hex bolt head seated at `at` facing `axis`. */
    bolt(at, axis, size, opts = {}) {
        const s = size;
        return this.fine(() => this.lathe(
            [[0, 0], [s * 1.2, 0], [s * 1.2, s * 0.14], [s * 0.92, s * 0.14], [s * 0.92, s * 0.6], [s * 0.78, s * 0.72], [0, s * 0.72]],
            { at, axis, segs: 6, phase: Math.PI / 6, color: opts.color || srgbToLin([0.48, 0.5, 0.54]), mat: opts.mat ?? M.STEEL, chamfer: s * 0.2 },
        ));
    }

    boltCircle(R, n, w, size, frame, opts = {}) {
        const F = framer(frame);
        const axis = (frame && frame.axis) || 'z';
        for (let k = 0; k < n; k++) {
            const a = (k / n) * TAU + (opts.phase || 0);
            this.bolt(F.p(Math.cos(a) * R, Math.sin(a) * R, w), axis, size, opts);
        }
        return this;
    }

    /**
     * Smooth superellipsoid shell standing on y = 0: half extents (hx, hz) at its
     * widest, height h. `round` 0 is a softened box, 1 an ellipsoid; `bottom` 0
     * keeps the round underside, 1 cuts it flat at the waist (a dome); `taper`
     * scales the top's section, `lean` shifts the top along z; `bands` cuts
     * that many shallow panel grooves round it. Smooth normals: the light runs
     * over it as over cast or pressed armour.
     */
    shell(opts = {}) {
        const col = opts.color || DEFAULT_COL;
        const mat = opts.mat ?? M.PAINT;
        const hx = opts.hx ?? 0.5, hz = opts.hz ?? 0.5, h = opts.h ?? 1.0;
        const round = Math.max(0, Math.min(1, opts.round ?? 0.6));
        const bottom = Math.max(0, Math.min(1, opts.bottom ?? 0));
        const taper = opts.taper ?? 1, lean = opts.lean ?? 0;
        const at = opts.at || [0, 0, 0];
        const ex = 8 - 6 * round, ev = 8 - 6 * round;
        const nu = opts.segs ?? 28, nv = opts.rings ?? 18;
        const vmin = -1 + bottom;
        const sp = (c, e) => Math.sign(c) * Math.pow(Math.abs(c), 2 / e);
        const bands = Math.max(0, Math.round(opts.bands ?? 0));
        const point = (a, v) => {
            const s = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(v), ev)), 1 / ev);
            const t = (v - vmin) / (1 - vmin);
            const k = 1 + (taper - 1) * t;
            let groove = 1;
            if (bands > 0) {
                const f = t * (bands + 1);
                const d = Math.abs(f - Math.round(f));
                if (Math.round(f) > 0 && Math.round(f) <= bands) groove = 1 - 0.012 * Math.max(0, 1 - d * 40);
            }
            return [
                at[0] + sp(Math.cos(a), ex) * hx * s * k * groove,
                at[1] + t * h,
                at[2] + sp(Math.sin(a), ex) * hz * s * k * groove + lean * t,
            ];
        };
        const grid = [];
        for (let j = 0; j <= nv; j++) {
            // Rings crowd toward the ends, where the curvature is.
            const q = j / nv;
            const v = vmin + (1 - vmin) * (bottom > 0 ? Math.sin(q * Math.PI / 2) : 0.5 - 0.5 * Math.cos(q * Math.PI));
            const row = [];
            for (let i = 0; i <= nu; i++) row.push({ a: (i / nu) * TAU, v });
            grid.push(row);
        }
        const idx = [];
        for (let j = 0; j <= nv; j++) {
            const row = [];
            for (let i = 0; i <= nu; i++) {
                const { a, v } = grid[j][i];
                const p = point(a, v);
                const da = 1e-3, dv = 1e-3;
                const pa = sub(point(a + da, v), point(a - da, v));
                const v0 = Math.max(vmin, v - dv), v1 = Math.min(1, v + dv);
                let pv = sub(point(a, v1), point(a, v0));
                if (Math.hypot(pv[0], pv[1], pv[2]) < 1e-9) pv = [0, 1, 0];
                let n = norm(cross(pv, pa));
                if (j === nv) n = [0, 1, 0];
                if (j === 0 && bottom === 0) n = [0, -1, 0];
                row.push(this.vert(p, n, col, mat, 0));
            }
            idx.push(row);
        }
        for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
            const a = idx[j][i], b = idx[j][i + 1], c = idx[j + 1][i + 1], d = idx[j + 1][i];
            this.i.push(a, c, b, a, d, c);
        }
        if (bottom > 0) {
            // The flat underside.
            const ring = [];
            for (let i = 0; i < nu; i++) ring.push(point(grid[0][i].a, vmin));
            const cIdx = this.vert([at[0], at[1], at[2]], [0, -1, 0], col, mat, 0);
            const rIdx = ring.map((p) => this.vert(p, [0, -1, 0], col, mat, 0.6));
            for (let i = 0; i < nu; i++) this.i.push(cIdx, rIdx[i], rIdx[(i + 1) % nu]);
        }
        return this;
    }

    /**
     * A convex polygon (x, z pairs, counter-clockwise seen from +y) extruded
     * from y0 to y1, its top edge (and its bottom, with `bevelBottom`) bevelled.
     */
    prism(outline, y0, y1, opts = {}) {
        const col = opts.color || DEFAULT_COL;
        const mat = opts.mat ?? M.PAINT;
        const n = outline.length;
        // Inward offset of a convex polygon by d: intersect the offset edges.
        const offset = (d) => {
            const lines = [];
            for (let k = 0; k < n; k++) {
                const a = outline[k], b = outline[(k + 1) % n];
                const ex = b[0] - a[0], ez = b[1] - a[1];
                const l = Math.hypot(ex, ez) || 1;
                const nx = -ez / l, nz = ex / l;   // inward for CCW
                lines.push({ p: [a[0] + nx * d, a[1] + nz * d], d: [ex / l, ez / l] });
            }
            const out = [];
            for (let k = 0; k < n; k++) {
                const L0 = lines[(k + n - 1) % n], L1 = lines[k];
                const den = L0.d[0] * L1.d[1] - L0.d[1] * L1.d[0];
                if (Math.abs(den) < 1e-9) { out.push(L1.p.slice()); continue; }
                const t = ((L1.p[0] - L0.p[0]) * L1.d[1] - (L1.p[1] - L0.p[1]) * L1.d[0]) / den;
                out.push([L0.p[0] + L0.d[0] * t, L0.p[1] + L0.d[1] * t]);
            }
            return out;
        };
        const h = y1 - y0;
        const bt = Math.min(opts.bevel ?? 0, h * 0.45);
        const bb = Math.min(opts.bevelBottom ?? 0, h * 0.45);
        const rings = [];
        const P = (pts, y) => pts.map(([x, z]) => [x, y, z]);
        if (bb > 1e-5) rings.push({ pts: P(offset(bb), y0), e: 0 }, { pts: P(outline, y0 + bb), e: 1 });
        else rings.push({ pts: P(outline, y0), e: 0 });
        if (bt > 1e-5) rings.push({ pts: P(outline, y1 - bt), e: 1 }, { pts: P(offset(bt), y1), e: 0 });
        else rings.push({ pts: P(outline, y1), e: 0 });
        for (let r = 0; r + 1 < rings.length; r++) {
            const A = rings[r].pts, B = rings[r + 1].pts;
            const e = rings[r].e || rings[r + 1].e ? 0.95 : 0;
            for (let k = 0; k < n; k++) {
                const kn = (k + 1) % n;
                this.quad(A[k], B[k], B[kn], A[kn], col, mat, e);
            }
        }
        const top = rings[rings.length - 1].pts, bot = rings[0].pts;
        for (let k = 1; k + 1 < n; k++) {
            this.ftri(top[0], top[k + 1], top[k], col, mat, 0);
            this.ftri(bot[0], bot[k], bot[k + 1], col, mat, 0);
        }
        return this;
    }

    /** Map every vertex added inside `build` through `fn(p) -> p` (a rotation: normals mapped alike). */
    xform(fn, build) {
        const v0 = this.count;
        build();
        for (let k = v0; k < this.count; k++) {
            const p = fn([this.p[3 * k], this.p[3 * k + 1], this.p[3 * k + 2]]);
            const o = fn([0, 0, 0]);
            const nn = fn([this.n[3 * k], this.n[3 * k + 1], this.n[3 * k + 2]]);
            this.p[3 * k] = p[0]; this.p[3 * k + 1] = p[1]; this.p[3 * k + 2] = p[2];
            this.n[3 * k] = nn[0] - o[0]; this.n[3 * k + 1] = nn[1] - o[1]; this.n[3 * k + 2] = nn[2] - o[2];
        }
        return this;
    }

    /** Append another MechGeo into this one. */
    append(g) {
        const base = this.count, i0 = this.i.length;
        for (let k = 0; k < g.p.length; k++) this.p.push(g.p[k]);
        for (let k = 0; k < g.n.length; k++) this.n.push(g.n[k]);
        for (let k = 0; k < g.c.length; k++) this.c.push(g.c[k]);
        for (let k = 0; k < g.u.length; k++) this.u.push(g.u[k]);
        for (let k = 0; k < g.i.length; k++) this.i.push(g.i[k] + base);
        for (const [a, b] of g.fineTris) this.fineTris.push([a + i0, b + i0]);
        return this;
    }

    /** Translate every vertex in place. */
    translate(dx, dy, dz) {
        for (let k = 0; k < this.p.length; k += 3) {
            this.p[k] += dx; this.p[k + 1] += dy; this.p[k + 2] += dz;
        }
        return this;
    }

    /** Build a bro.mesh.Mesh with optional baked vertex AO in color alpha. */
    finish(opts = {}) {
        const MeshCtor = (globalThis.bro && bro.mesh && bro.mesh.Mesh) || globalThis.Mesh;
        if (this.count === 0 || this.i.length === 0) {
            return MeshCtor.box(0.05, 0.05, 0.05);
        }
        const mesh = new MeshCtor({
            positions: new Float32Array(this.p),
            normals: new Float32Array(this.n),
            uvs: new Float32Array(this.u),
            colors: new Float32Array(this.c),
            indices: new Uint32Array(this.i),
        });
        const aoRays = opts.ao ?? 24;
        if (aoRays > 0 && typeof mesh.bakeAmbientOcclusion === 'function') {
            let probe = mesh.clone();
            if (this.fineTris.length) {
                const keep = [];
                let at = 0;
                for (const [a, b] of this.fineTris) {
                    for (let k = at; k < a; k++) keep.push(this.i[k]);
                    at = b;
                }
                for (let k = at; k < this.i.length; k++) keep.push(this.i[k]);
                if (keep.length >= 3) {
                    probe = new MeshCtor({
                        positions: mesh.positions,
                        normals: mesh.normals,
                        colors: mesh.colors,
                        indices: new Uint32Array(keep),
                    });
                }
            }
            const rays = Math.max(8, Math.min(aoRays, Math.round((aoRays * 16000) / Math.max(1, this.count))));
            probe.bakeAmbientOcclusion(rays, opts.aoDist || 0);
            const ao = probe.colors;
            const cols = mesh.colors;
            for (let k = 0; k < this.count; k++) {
                cols[k * 4 + 3] = Math.min(1, ao[k * 4] * 1.12);
            }
            mesh.colors = cols;
        }
        return mesh;
    }
}
