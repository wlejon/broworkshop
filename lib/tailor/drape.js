// lib/tailor/drape.js — a pattern sewn and hung in the round: its flat pieces as triangles, put about
// the figure, drawn together along their seams, and let hang under their weight. One half is worked
// out; the other is its mirror image, as the figure stands evenly. Extended position based dynamics
// (XPBD) with many small steps, on the CPU. Cloth does not see other cloth: layers keep apart by
// their distance from the figure alone.

import { add, along, cm, dist, inside, lengthOf, lerp } from './curve.js';
import { Figure } from './figure.js';

/** The triangles of a ring of points and some within it (Delaunay's); those outside are left out. */
export function triangles(ring, h) {
    const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity], pts = ring.slice();
    for (const p of ring) for (const i of [0, 1]) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); }
    for (let j = 0, y = lo[1] + h * 0.45; y < hi[1]; j++, y += h * 0.866) for (let x = lo[0] + (j % 2 ? h * 0.5 : 0) + h * 0.3; x < hi[0]; x += h) if (inside(ring, [x, y]) && ring.every((p) => dist(p, [x, y]) > h * 0.62)) pts.push([x, y]);
    const n = pts.length, size = Math.max(hi[0] - lo[0], hi[1] - lo[1]) + 1, mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
    // Points of a grid lie on circles together; moved by a hair they do not.
    const P = pts.map(([x, y], i) => [x + Math.sin(i * 12.9898) * h * 1e-5, y + Math.sin(i * 78.233) * h * 1e-5]);
    P.push([mid[0] - 20 * size, mid[1] - 12 * size], [mid[0] + 20 * size, mid[1] - 12 * size], [mid[0], mid[1] + 22 * size]);
    const round = (a, b, c) => { const [ax, ay] = P[a], bx = P[b][0] - ax, by = P[b][1] - ay, cx = P[c][0] - ax, cy = P[c][1] - ay, d = 2 * (bx * cy - by * cx), e = bx * bx + by * by, f = cx * cx + cy * cy, x = (cy * e - by * f) / d, y = (bx * f - cx * e) / d; return { a, b, c, x: ax + x, y: ay + y, r: x * x + y * y }; };
    let T = [round(n, n + 1, n + 2)];
    for (let i = 0; i < n; i++) {
        const [x, y] = P[i], rim = new Map(), keep = [];
        for (const t of T) {
            if ((x - t.x) ** 2 + (y - t.y) ** 2 >= t.r) { keep.push(t); continue; }
            // An edge between two triangles that both go is no edge of the hole.
            for (const [a, b] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]]) { const back = b * 100000 + a; if (rim.has(back)) rim.delete(back); else rim.set(a * 100000 + b, [a, b]); }
        }
        for (const [a, b] of rim.values()) keep.push(round(a, b, i));
        T = keep;
    }
    const list = T.filter((t) => t.a < n && t.b < n && t.c < n).map((t) => [t.a, t.b, t.c]).filter(([a, b, c]) => {
        const [p, q, r] = [pts[a], pts[b], pts[c]], twice = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
        return Math.abs(twice) > h * h * 0.004 && inside(ring, [(p[0] + q[0] + r[0]) / 3, (p[1] + q[1] + r[1]) / 3]);
    });
    return { points: pts, triangles: list };
}

const breaks = (q, edge) => { const all = q.sewn(edge); let gone = 0; return q.takesOf(edge).map((t) => { const f = (t.from - gone) / all; gone += t.width; return f; }); };
function shares(at, length, h) {
    const stops = [0, ...at.slice().sort((a, b) => a - b).filter((f, i, l) => f > 1e-4 && f < 1 - 1e-4 && (!i || f - l[i - 1] > 1e-4)), 1], out = [0];
    for (let i = 1; i < stops.length; i++) { const n = Math.max(1, Math.round((stops[i] - stops[i - 1]) * length / h)); for (let k = 1; k <= n; k++) out.push(stops[i - 1] + (stops[i] - stops[i - 1]) * k / n); }
    return out;
}

const CLOSE = new Set(['waistband', 'neckband', 'collar stand']);

export class Drape {
    /** `cell`: how far the points of the cloth are apart, cm. `steps`: sixtieths of a second at the most. */
    constructor(p, { cell = null, steps = 260, substeps = 12, figure = null } = {}) {
        const b = p.body, h = cell || (!b ? 2.6 : p.block === 'baby hat' ? 1.3 : b.height < 125 ? 2.2 : 3);
        this.pattern = p;
        this.cell = h;
        this.pieces = [...p.pieces.values()].filter((q) => q.drape && q.place).map((q) => q.clipped());
        // Arms only where there are sleeves for them; stumps where there are shoulders. A wide skirt needs them out of its way.
        const has = (n) => this.pieces.some((q) => q.name === n), wide = p.block === 'dress';
        this.figure = p.hang === 'body' ? figure || new Figure(b, { head: p.block === 'baby hat', arms: has('sleeve') ? 1 : p.seams.some((s) => s.name === 'shoulders') ? 0.22 : 0, lean: wide ? 36 : 32 }) : null;
        this.dt = 1 / 60 / substeps;
        this.build(h);
        this.close(substeps);
        this.weld();
        this.settle(steps, substeps);
    }

    // Every edge gets its points; edges that are sewn to each other get as many.
    build(h) {
        const p = this.pattern, by = new Map(this.pieces.map((q) => [q.name, q])), has = (r) => by.has(r.piece) && by.get(r.piece).edges.has(r.edge), key = (r) => `${r.piece}.${r.edge}`, plan = new Map(), sew = [], plane = new Set(p.clasps);
        const two = [...p.seams.filter((s) => !s.paper), ...p.fastened.map((f) => { const [a, b] = f.map((t) => { const back = t[0] === '-', s = back ? t.slice(1) : t, i = s.lastIndexOf('.'); return { back, piece: s.slice(0, i), edge: s.slice(i + 1) }; }); return { a, b }; })].filter((s) => has(s.a) && has(s.b));
        for (const s of two) {
            if (s.mirror) { plane.add(key(s.a)); continue; }
            const q = [s.a, s.b].map((r) => ({ r, q: by.get(r.piece) })), at = q.flatMap(({ r, q: v }) => breaks(v, r.edge).map((f) => (r.back ? 1 - f : f))), u = shares(at, Math.max(...q.map(({ r, q: v }) => v.sewn(r.edge))), h);
            for (const { r } of q) plan.set(key(r), r.back ? u.map((f) => 1 - f).reverse() : u);
            sew.push([s.a, s.b]);
        }
        const pos = [], uv = [], of = [], tris = [], pairs = [], flat = new Set(), held = new Set(), edges = this.edges = new Map(), links = [], bends = [], mass = [], recipes = this.recipes = [];
        this.pieces.forEach((q, index) => {
            // Each point of the outline is kept as where it is on a piece, to be found again on that piece cut otherwise.
            const ring = [], first = uv.length, list = [...q.edges.values()], tie = [], local = (on) => { recipes.push({ i: first + ring.length, piece: index, on }); ring.push(on(q)); return ring.length - 1; };
            list.forEach((e, i) => {
                const name = `${q.name}.${e.name}`, f = plan.get(name) || shares(breaks(q, e.name), q.sewn(e.name), h), all = q.sewn(e.name), takes = q.takesOf(e.name), ids = [];
                f.forEach((share, k) => {
                    const s = share * all, nth = takes.findIndex((v) => { const before = takes.filter((w) => w.from < v.from).reduce((n, w) => n + w.width, 0); return Math.abs(v.from - before - s) < 1e-3 * all + 1e-6; }), t = takes[nth], T = (z) => z.takesOf(e.name)[nth];
                    if (k === 0 && i) { ids.push([edges.get(`${q.name}.${list[i - 1].name}`).slice(-1)[0].slice(-1)[0]]); return; }
                    if (k === f.length - 1 && i === list.length - 1) { ids.push([0]); return; }
                    if (!t) { ids.push([local((z) => along(z.edge(e.name).line, z.laid(e.name, share * z.sewn(e.name))).p)]); return; }
                    const a = local((z) => T(z).a), n = Math.max(2, Math.round((t.kind === 'dart' ? t.depth : t.width / 2) / h)), one = [], other = [];
                    if (t.kind === 'dart') { for (let m = 1; m < n; m++) one.push(local((z) => lerp(T(z).a, T(z).tip, m / n))); local((z) => T(z).tip); for (let m = n - 1; m > 0; m--) other.push(local((z) => lerp(T(z).b, T(z).tip, m / n))); one.forEach((v, m) => tie.push([v, other[other.length - 1 - m]])); } else for (let m = 1; m < n * 2; m++) local((z) => along(z.edge(e.name).line, T(z).from + T(z).width * m / (n * 2)).p);
                    const z = local((v) => T(v).b);
                    tie.push([a, z]);
                    ids.push([a, z]);
                });
                edges.set(name, ids);
            });
            const m = triangles(ring, h);
            for (const v of m.points) { uv.push(v); of.push(index); pos.push(q.place(v, this.figure)); mass.push(0); }
            const own = m.triangles.map((t) => t.map((v) => v + first));
            for (const t of own) { const [a, b_, c] = t.map((v) => uv[v]), area = Math.abs((b_[0] - a[0]) * (c[1] - a[1]) - (b_[1] - a[1]) * (c[0] - a[0])) / 2; for (const v of t) mass[v] += area / 3; }
            tris.push(...own);
            pairs.push(...tie.map((t) => t.map((v) => v + first)));
            for (const e of list) { const name = `${q.name}.${e.name}`, ids = edges.get(name).map((l) => l.map((v) => v + first)); edges.set(name, ids); if (e.fold || e.centre || plane.has(name)) for (const l of ids) for (const v of l) flat.add(v); }
            for (const w of p.holds) if (w.piece === q.name) m.points.forEach((v, i) => { if (w.test(v)) held.add(i + first); });
            this.constraints(q, own, uv, links, bends);
        });
        for (const [a, b] of sew) { const A = edges.get(key(a)), B = edges.get(key(b)); for (let i = 0; i < A.length; i++) { const v = A[a.back ? A.length - 1 - i : i], w = B[b.back ? B.length - 1 - i : i]; for (const o of w) pairs.push([v[0], o]); } }
        Object.assign(this, { uv, of, tris, pairs, links, bends, flat, held, mass, count: uv.length, x: Float64Array.from(pos.flat()), map: Int32Array.from(uv, (_, i) => i) });
        // How far off the figure each lies. What goes closely round waist or neck lies against it: held off by a layer's
        // room it would have to be some 4 cm longer than it is cut.
        this.thick = this.pieces.map((q) => (CLOSE.has(q.name) ? 0.12 : 0.35 + 0.35 * q.layer));
        this.push();
        this.start = this.x.slice();
        // Which side of each piece looks outwards: one answer for all of it, as it lies about the figure at first.
        const vote = this.pieces.map((_, i) => (this.pattern.hang === 'rail' || i === 0 ? 1 : -1)), sum = this.pieces.map(() => 0), o = [0, 0, 0, 0];
        if (this.figure) for (const t of tris) { const P = t.map((i) => [this.x[3 * i], this.x[3 * i + 1], this.x[3 * i + 2]]), n = normal(...P), c = [0, 1, 2].map((k) => (P[0][k] + P[1][k] + P[2][k]) / 3); this.figure.sample(...c, o); sum[of[t[0]]] += n[0] * o[1] + n[1] * o[2] + n[2] * o[3]; }
        this.ways = vote.map((v, i) => (this.figure ? Math.sign(sum[i]) || 1 : v));
    }
    // What keeps its length, and how firmly: along the threads hardly giving, on the bias much more; what bends.
    constraints(q, tris, uv, links, bends) {
        const f = this.pattern.fabric, seen = new Map(), give = (a, b) => {
            if (q.stiff) return 5e-4;
            const d = [uv[b][0] - uv[a][0], uv[b][1] - uv[a][1]], l = d[0] * d[0] + d[1] * d[1], g = (q.grain % 180 === 0 ? 0 : 1), c = d[g] * d[g] / l, s = 1 - c, skew = 4 * c * s;
            return f.knit ? 0.5 * f.stretch / 35 * c + 0.1 * s + 0.4 * skew : 2e-3 + 0.8 * (1 - 0.7 * f.bend) * skew;
        };
        const rest = (a, b) => { const e = q.elastic, dx = uv[b][0] - uv[a][0], dy = uv[b][1] - uv[a][1], k = e && uv[a][1] > -e.deep - 0.6 && uv[b][1] > -e.deep - 0.6 ? e.ratio : 1; return Math.hypot(dx * k, dy); };
        // A cloth's bending length c (cm) says how far it stands out over an edge; its stiffness is its weight by c^3. For a
        // spring across two triangles, bent by half a radian, that is 114 c^3 / h^4 times the weight of a point.
        const long = q.stiff ? 10 : 1.3 + 3.2 * f.bend, soft = this.cell ** 4 / (114 * long ** 3 * 981 * this.dt ** 2);
        for (const t of tris) for (let i = 0; i < 3; i++) {
            const a = t[i], b = t[(i + 1) % 3], c = t[(i + 2) % 3], k = Math.min(a, b) * 1e6 + Math.max(a, b);
            if (seen.has(k)) bends.push([seen.get(k), c, rest(seen.get(k), c), soft]); else { seen.set(k, c); const g = give(a, b); links.push([a, b, rest(a, b), g, q.stiff ? g : Math.max(g, 1.5)]); }
        }
    }
    push() {
        if (!this.figure) return;
        const o = [0, 0, 0, 0], x = this.x;
        for (let r = 0; r < 4; r++) for (let i = 0; i < this.count; i++) { this.figure.sample(x[3 * i], x[3 * i + 1], x[3 * i + 2], o); const d = this.thick[this.of[i]] + 0.3 - o[0]; if (d > 0) for (const k of [0, 1, 2]) x[3 * i + k] += o[k + 1] * d; }
        for (let i = 0; i < this.count; i++) if (this.flat.has(i) || x[3 * i] < 0) x[3 * i] = 0;
    }

    // ---- Time ----
    /** One sixtieth of a second. `sew`: how much of the seams' first gap is left; `pull`: whether it weighs anything. */
    step(substeps, { sew = null, pull = 1, drag = 0.96 }) {
        const { x, v, w, n, L, B, flat, thick, figure } = this.sim, dt = 1 / 60 / substeps, old = this.sim.old, o = [0, 0, 0, 0], g = -981 * dt * dt * pull, swell = this.pattern.hang === 'stuffed' && !sew ? this.swell() : null;
        // Pushed together, cloth gives way in folds finer than its points: there it is softer.
        // `by`: how much softer it is for a step this fine, where it is given for the usual one.
        const finer = (this.dt / dt) ** 2, solve = ({ a, b, rest, soft, press }, by = 1) => {
            for (let c = 0; c < a.length; c++) {
                const i = 3 * a[c], j = 3 * b[c], wi = w[a[c]], wj = w[b[c]], dx = x[i] - x[j], dy = x[i + 1] - x[j + 1], dz = x[i + 2] - x[j + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz), sum = wi + wj + (l < rest[c] ? press : soft)[c] * by;
                if (l < 1e-9 || wi + wj === 0) continue;
                const k = (l - rest[c]) / (l * sum);
                x[i] -= dx * k * wi; x[i + 1] -= dy * k * wi; x[i + 2] -= dz * k * wi;
                x[j] += dx * k * wj; x[j + 1] += dy * k * wj; x[j + 2] += dz * k * wj;
            }
        };
        // A waistband holds by its length all round, which does not give. Thread by thread that would take hundreds of
        // rounds to be felt, and what hangs on it would pull it wide: here it is one condition on all its points.
        const girdle = ({ ids, long }) => {
            const m = ids.length, G = new Float64Array(3 * m);
            let now = 0, sum = 0;
            for (let c = 1; c < m; c++) {
                const i = 3 * ids[c - 1], j = 3 * ids[c], dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
                now += l;
                G[3 * c] += dx / l; G[3 * c + 1] += dy / l; G[3 * c + 2] += dz / l;
                G[3 * c - 3] -= dx / l; G[3 * c - 2] -= dy / l; G[3 * c - 1] -= dz / l;
            }
            if (now <= long) return;
            for (let c = 0; c < m; c++) { if (flat[ids[c]]) G[3 * c] = 0; sum += w[ids[c]] * (G[3 * c] ** 2 + G[3 * c + 1] ** 2 + G[3 * c + 2] ** 2); }
            const by = (now - long) / Math.max(sum, 1e-9);
            for (let c = 0; c < m; c++) for (let k = 0; k < 3; k++) x[3 * ids[c] + k] -= G[3 * c + k] * by * w[ids[c]];
        };
        for (let s = 0; s < substeps; s++) {
            for (let i = 0; i < n; i++) {
                const k = 3 * i;
                old[k] = x[k]; old[k + 1] = x[k + 1]; old[k + 2] = x[k + 2];
                if (!w[i]) continue;
                x[k] += v[k] * dt; x[k + 1] += v[k + 1] * dt + g; x[k + 2] += v[k + 2] * dt;
                if (swell) { x[k] += swell[k] * dt * dt; x[k + 1] += swell[k + 1] * dt * dt; x[k + 2] += swell[k + 2] * dt * dt; }
            }
            if (this.sim.rounds) for (const r of this.sim.rounds) girdle(r);
            solve(L);
            solve(B, finer);
            if (sew) { for (let c = 0; c < sew.a.length; c++) sew.rest[c] = sew.first[c] * sew.left; solve(sew); }
            for (let i = 0; i < n; i++) {
                const k = 3 * i;
                if (!w[i]) { x[k] = old[k]; x[k + 1] = old[k + 1]; x[k + 2] = old[k + 2]; continue; }
                if (figure) {
                    figure.sample(x[k], x[k + 1], x[k + 2], o);
                    const d = thick[i] - o[0];
                    if (d > 0) {
                        x[k] += o[1] * d; x[k + 1] += o[2] * d; x[k + 2] += o[3] * d;
                        // Friction holds back what slides, by as much as it is pressed.
                        const mx = x[k] - old[k], my = x[k + 1] - old[k + 1], mz = x[k + 2] - old[k + 2], out = mx * o[1] + my * o[2] + mz * o[3], tx = mx - out * o[1], ty = my - out * o[2], tz = mz - out * o[3], t = Math.sqrt(tx * tx + ty * ty + tz * tz), f = t > 1e-12 ? Math.min(1, 0.35 * d / t) : 0;
                        x[k] -= tx * f; x[k + 1] -= ty * f; x[k + 2] -= tz * f;
                    }
                }
                if (flat[i] || x[k] < 0) x[k] = 0;
                if (x[k + 1] < 0.4) x[k + 1] = 0.4;
            }
            for (let k = 0; k < 3 * n; k++) v[k] = (x[k] - old[k]) / dt * (1 - (1 - drag) / substeps);
        }
        let speed = 0;
        for (let k = 0; k < 3 * n; k += 3) speed += Math.hypot(v[k], v[k + 1], v[k + 2]);
        return speed / n;
    }
    // Constraints as rows of numbers, in an order that does not run along the cloth.
    rows(list, map = null) {
        const own = list.map((c) => (map ? [map[c[0]], map[c[1]], c[2], c[3], c[4]] : c)).filter((c) => c[0] !== c[1]), n = own.length, order = Uint32Array.from({ length: n }, (_, i) => i);
        for (let i = n - 1, s = 7; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1), t = order[i]; order[i] = order[j]; order[j] = t; }
        const get = (k) => Float64Array.from(order, (i) => own[i][k]);
        return { a: Int32Array.from(order, (i) => own[i][0]), b: Int32Array.from(order, (i) => own[i][1]), rest: get(2), soft: get(3), press: Float64Array.from(order, (i) => own[i][4] ?? own[i][3]) };
    }
    /** A waistband's two edges, each `{ ids, long }`: its points in order over the half that is worked out, and how long it is cut. */
    rounds(map) {
        const chain = (names) => names.flatMap((n) => (this.edges.get(`waistband.${n}`) || []).map((l) => l[0])).filter((v, i, a) => !i || map[v] !== map[a[i - 1]]);
        return [['join first', 'join last'], ['top']].map(chain).filter((l) => l.length > 2).map((l) => ({ ids: Int32Array.from(l, (v) => map[v]), long: l.slice(1).reduce((n, v, i) => n + Math.hypot(this.uv[v][0] - this.uv[l[i]][0], this.uv[v][1] - this.uv[l[i]][1]), 0) }));
    }
    /** Seams are drawn together over a second, without weight. */
    close(substeps) {
        const n = this.count, sew = this.rows(this.pairs.map(([a, b]) => [a, b, Math.hypot(...[0, 1, 2].map((k) => this.x[3 * a + k] - this.x[3 * b + k])), 0]));
        sew.first = sew.rest.slice();
        this.sim = { n, x: this.x, old: new Float64Array(3 * n), v: new Float64Array(3 * n), w: Float64Array.from({ length: n }, (_, i) => (this.held.has(i) ? 0 : 1)), flat: Uint8Array.from({ length: n }, (_, i) => (this.flat.has(i) ? 1 : 0)), thick: Float64Array.from(this.of, (i) => this.thick[i]), figure: this.figure, L: this.rows(this.links), B: this.rows(this.bends) };
        for (let t = 1; t <= 60; t++) { sew.left = Math.max(0, 1 - t / 45) ** 2; this.step(substeps, { sew, pull: 0, drag: 0.8 }); }
        // How far apart the seams still are: more than a little says that something is in their way.
        this.gap = sew.a.length ? Math.max(...Array.from(sew.a, (a, c) => Math.hypot(...[0, 1, 2].map((k) => this.x[3 * a + k] - this.x[3 * sew.b[c] + k])))) : 0;
    }
    /** What is sewn together becomes one point. */
    weld() {
        const parent = Int32Array.from({ length: this.count }, (_, i) => i), find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
        for (const [a, b] of this.pairs) parent[find(a)] = find(b);
        const roots = new Map(), map = this.map = Int32Array.from(parent, (_, i) => { const r = find(i); if (!roots.has(r)) roots.set(r, roots.size); return roots.get(r); }), n = roots.size, x = new Float64Array(3 * n), many = new Float64Array(n), w = new Float64Array(n), flat = new Uint8Array(n), thick = new Float64Array(n), weight = new Float64Array(n), still = new Map();
        for (let i = 0; i < this.count; i++) { const r = map[i]; many[r]++; weight[r] += this.mass[i]; for (const k of [0, 1, 2]) x[3 * r + k] += this.x[3 * i + k]; if (this.flat.has(i)) flat[r] = 1; if (this.held.has(i)) still.set(r, i); thick[r] = Math.max(thick[r], this.thick[this.of[i]]); }
        for (let i = 0; i < this.count; i++) if (CLOSE.has(this.pieces[this.of[i]].name)) thick[map[i]] = this.thick[this.of[i]];
        const mean = weight.reduce((a, b) => a + b, 0) / n;
        for (let r = 0; r < n; r++) { for (const k of [0, 1, 2]) x[3 * r + k] = still.has(r) ? this.x[3 * still.get(r) + k] : x[3 * r + k] / many[r]; if (flat[r]) x[3 * r] = 0; w[r] = still.has(r) ? 0 : Math.min(3, mean / Math.max(weight[r], 1e-6)); }
        this.sim = { n, x, old: new Float64Array(3 * n), v: new Float64Array(3 * n), w, flat, thick, figure: this.figure, L: this.rows(this.links, map), B: this.rows(this.bends, map), rounds: this.rounds(map) };
        this.faces = Int32Array.from(this.tris.flat(), (i) => map[i]);
    }
    // What a pad presses outwards with, on each point.
    swell() {
        const { x, n } = this.sim, F = this.faces, out = new Float64Array(3 * n);
        for (let t = 0; t < F.length; t += 3) {
            const [a, b, c] = [3 * F[t], 3 * F[t + 1], 3 * F[t + 2]], u = [0, 1, 2].map((k) => x[b + k] - x[a + k]), v = [0, 1, 2].map((k) => x[c + k] - x[a + k]), m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
            // Front faces look to +z as they are made, back faces are turned round.
            const s = (this.of[this.tris[t / 3][0]] === 0 ? 1 : -1) * Math.sign(this.turns(t / 3)) * 260 / (this.cell * this.cell);
            for (const q of [a, b, c]) for (const k of [0, 1, 2]) out[q + k] += m[k] * s;
        }
        return out;
    }
    // Twice the area of a flat triangle, below 0 when it goes with the clock.
    turns(t) { const [a, b, c] = this.tris[t].map((i) => this.uv[i]); return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); }
    settle(steps, substeps) {
        const pull = this.pattern.hang === 'stuffed' ? 0 : 1;
        for (this.steps = 0; this.steps < steps; this.steps++) { this.speed = this.step(substeps, { pull, drag: this.steps < 40 ? 0.85 : 0.94 }); if (this.steps > 60 && this.speed < 0.6) break; }
        // At rest once more in finer steps: in coarse ones what hangs low draws all above it longer than the cloth gives.
        if (steps >= 40) for (let i = 0; i < 18; i++) this.step(3 * substeps, { pull, drag: 0.94 });
    }

    /**
     * The same garment cut otherwise, from where it hangs: its edges longer, its darts deeper, or in another cloth. Much
     * quicker than hanging it anew. False when that is another garment (other pieces, edges or darts, another
     * body) or too much of a change; it is as it was then.
     */
    recut(p, { steps = 60, substeps = 12 } = {}) {
        const now = [...p.pieces.values()].filter((q) => q.drape && q.place).map((q) => q.clipped()), was = this.pattern, sewn = (v) => v.seams.map((s) => `${s.a.back}${s.a.piece}.${s.a.edge} ${s.b.back}${s.b.piece}.${s.b.edge} ${s.gather}`).join(), kind = (q) => `${q.name} ${q.grain} ${q.stiff} ${q.layer} ${[...q.edges.values()].map((e) => `${e.name}${e.fold}${q.takesOf(e.name).map((t) => t.kind)}`)}`;
        const size = (b) => b && JSON.stringify([b.kind, b.given]);
        if (p.block !== was.block || p.hang !== was.hang || size(p.body) !== size(was.body) || (p.options.shape || p.options.skirt) !== (was.options.shape || was.options.skirt) || now.map(kind).join() !== this.pieces.map(kind).join() || sewn(p) !== sewn(was)) return false;
        // The outline is where it is on the new pieces; what lies within goes along, the more the nearer.
        const uv = this.uv.map((v) => v.slice()), fixed = new Uint8Array(this.count), near = Array.from({ length: this.count }, () => new Set()), off = this.uv.map(() => [0, 0]);
        for (const r of this.recipes) { uv[r.i] = r.on(now[r.piece]); fixed[r.i] = 1; off[r.i] = [uv[r.i][0] - this.uv[r.i][0], uv[r.i][1] - this.uv[r.i][1]]; }
        for (const [a, b, c] of this.tris) { near[a].add(b).add(c); near[b].add(a).add(c); near[c].add(a).add(b); }
        const free = [...uv.keys()].filter((i) => !fixed[i]), about = near.map((s) => [...s]);
        for (let r = 0; r < 160; r++) for (const i of r % 2 ? free : free.slice().reverse()) { let x = 0, y = 0; for (const j of about[i]) { x += off[j][0]; y += off[j][1]; } off[i][0] = x / about[i].length; off[i][1] = y / about[i].length; }
        for (const i of free) { uv[i][0] += off[i][0]; uv[i][1] += off[i][1]; }
        const twice = (at, [a, b, c]) => (at[b][0] - at[a][0]) * (at[c][1] - at[a][1]) - (at[b][1] - at[a][1]) * (at[c][0] - at[a][0]);
        for (const t of this.tris) { const k = twice(uv, t) / twice(this.uv, t); if (!(k > 0.2 && k < 4)) return false; }
        const cloth = (f) => [f.bend, f.weight, f.stretch, f.knit].join(), still = off.every((d) => Math.hypot(...d) < 0.01) && cloth(p.fabric) === cloth(was.fabric);
        Object.assign(this, { pattern: p, pieces: now, uv, _strain: null, _report: null });
        // Left half settled the last time, it goes on.
        if (still && !this.rough) return true;
        this.rough = steps < 40;
        this.links = [];
        this.bends = [];
        now.forEach((q, i) => this.constraints(q, this.tris.filter((t) => this.of[t[0]] === i), uv, this.links, this.bends));
        this.sim.v.fill(0);
        this.sim.L = this.rows(this.links, this.map);
        this.sim.B = this.rows(this.bends, this.map);
        this.sim.rounds = this.rounds(this.map);
        this.settle(steps, substeps);
        return true;
    }

    // ---- What came of it ----
    /** A point of the cloth as it hangs. */
    at(i) { const k = 3 * this.map[i], { x } = this.sim; return [x[k], x[k + 1], x[k + 2]]; }
    /** One half as a mesh: { positions, uvs, indices, piece } with a point for each point of the flat pieces. */
    get mesh() {
        const positions = new Float32Array(3 * this.count), uvs = new Float32Array(2 * this.count);
        for (let i = 0; i < this.count; i++) { positions.set(this.at(i), 3 * i); uvs.set(this.uv[i], 2 * i); }
        return { positions, uvs, indices: Uint32Array.from(this.tris.flat()), piece: Uint8Array.from(this.of) };
    }
    /** Of each triangle how much longer the cloth is than flat, across and along its grain: 0.03 is 3 %. */
    get strain() {
        return this._strain || (this._strain = this.tris.map((t) => {
            const [a, b, c] = t.map((i) => this.uv[i]), [p, q, r] = t.map((i) => this.at(i)), u1 = b[0] - a[0], v1 = b[1] - a[1], u2 = c[0] - a[0], v2 = c[1] - a[1], d = u1 * v2 - u2 * v1;
            const along_ = (k1, k2) => Math.hypot(...[0, 1, 2].map((k) => ((q[k] - p[k]) * k1 + (r[k] - p[k]) * k2) / d)) - 1, x = along_(v2, -v1), y = along_(-u2, u1);
            return this.pieces[this.of[t[0]]].grain % 180 === 0 ? [x, y] : [y, x];
        }));
    }
    /** Where a place on a flat piece has come to; null when it is on none of its triangles. */
    find(name, [u, v]) {
        for (const t of this.tris) {
            if (this.pieces[this.of[t[0]]].name !== name) continue;
            const [a, b, c] = t.map((i) => this.uv[i]), d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]), l = ((b[1] - c[1]) * (u - c[0]) + (c[0] - b[0]) * (v - c[1])) / d, m = ((c[1] - a[1]) * (u - c[0]) + (a[0] - c[0]) * (v - c[1])) / d, k = 1 - l - m;
            if (l < -1e-6 || m < -1e-6 || k < -1e-6) continue;
            const P = t.map((i) => this.at(i));
            return [0, 1, 2].map((i) => P[0][i] * l + P[1][i] * m + P[2][i] * k);
        }
        return null;
    }
    /** What is sewn, hemmed or drawn on it, as lines in the round: [{ kind, points }]. */
    get lines() {
        const p = this.pattern, out = [], ids = (n) => (this.edges.get(n) || []).map((l) => this.at(l[0]));
        for (const s of p.seams) if (!s.paper) out.push({ kind: 'seam', points: ids(`${s.a.piece}.${s.a.edge}`) });
        for (const q of this.pieces) {
            for (const e of q.edges.values()) if (e.hem) { const l = [], n = Math.max(2, Math.round(lengthOf(e.line) / 1.5)); for (let i = 0; i <= n; i++) { const { p: v, d } = along(e.line, lengthOf(e.line) * i / n), at = this.find(q.name, add(v, [-d[1] * q.sign * e.allow, d[0] * q.sign * e.allow])); if (at) l.push(at); } out.push({ kind: 'hem', points: l }); }
            for (const ring of q.prints) { const l = [], all = lengthOf(ring), n = Math.round(all / 0.8); for (let i = 0; i <= n; i++) { const at = this.find(q.name, along(ring, all * i / n).p); if (at) l.push(at); } out.push({ kind: 'pocket', points: l }); }
            for (const b of q.buttons) { const at = this.find(q.name, [b[0] + 0.05, b[1]]); if (at) out.push({ kind: 'button', points: [at] }); }
        }
        return out.filter((l) => l.points.length);
    }

    /** Where it pulls, stands off and sags: { levels: [{ name, across, along, off }], hem, words }. */
    get report() {
        if (this._report) return this._report;
        const p = this.pattern, f = p.fabric, words = [], levels = [], o = [0, 0, 0, 0], S = this.strain, high = (l, q = 0.85) => l.slice().sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * q))], limit = f.knit ? 0.45 * f.stretch / 100 : 0.03;
        // What is sewn to a waistband is held by it, not by how wide it is itself.
        const bound = new Set((this.sim.rounds || []).flatMap((r) => [...r.ids]));
        const look = (name, girth, test) => {
            const found = this.tris.map((t, i) => [t, i]).filter(([t]) => !t.some((i) => bound.has(this.map[i])) && test(t.reduce((s, i) => add3(s, this.at(i), 1 / 3), [0, 0, 0]), this.pieces[this.of[t[0]]]));
            if (found.length < 4) return;
            const across = high(found.map(([, i]) => S[i][0])), along_ = high(found.map(([, i]) => S[i][1])), off = this.figure ? found.reduce((n, [t]) => n + this.figure.sample(...this.at(t[0]), o)[0], 0) / found.length : 0;
            levels.push({ name, across, along: along_, off });
            if (across > limit) words.push(`It pulls at the ${name}: the cloth is stretched by ${cm(across * 100)} % across. Give it some ${cm(Math.max(1, (across - limit * 0.5) * girth))} cm more round there`);
            if (along_ > Math.max(limit, 0.03) * 1.3) words.push(`It pulls lengthwise at the ${name}, by ${cm(along_ * 100)} %: it is too short above or below`);
        };
        if (this.figure && p.block !== 'baby hat') {
            const Y = this.figure.y, b = p.body, trunk = (q) => !/sleeve|cuff|collar|band/.test(q.name), near = (y) => (c, q) => trunk(q) && Math.abs(c[1] - y) < 4;
            look('chest', b.chest, near(Y.underarm - 3));
            look('waist', b.waist, near(Y.waist));
            look('hip', b.hip, near(Y.hip));
            look('thigh', b.thigh, near(Y.crotch - 6));
            look('knee', b.knee, near(Y.knee));
            look('shoulders', b.across, (c, q) => trunk(q) && c[1] > Y.tip - 4);
            look('upper arm', b.upperArm, (c, q) => q.name === 'sleeve' && c[1] > Y.underarm - 8);
            const band = this.edges.get('waistband.join first');
            if (band) { const drop = Y.waist - band.reduce((n, l) => n + this.at(l[0])[1], 0) / band.length; this.drop = drop; const room = this.sim.rounds[0].long * 2 - b.waist; if (drop > 3 && room > 4) words.push(`It has slid ${cm(drop)} cm below the waist and hangs on the hips: the waistband is too wide`); }
        }
        if (this.gap > 1.5) words.push(`A seam did not close by ${cm(this.gap)} cm when it was put together on the figure`);
        // The lower edge, from the floor.
        const hem = [...this.edges].filter(([n]) => /\.hem$/.test(n) && !/sleeve/.test(n)).flatMap(([n, l]) => l.map((v) => ({ side: n.replace(/\.hem$/, ''), y: this.at(v[0])[1] })));
        let edge = null;
        if (hem.length) {
            const low = hem.reduce((a, b) => (b.y < a.y ? b : a)), up = hem.reduce((a, b) => (b.y > a.y ? b : a));
            edge = { low: low.y, high: up.y };
            if (up.y - low.y > Math.max(3, 0.05 * (p.options.length || 0)) && !/gathered|circle/.test(p.options.shape || '')) words.push(`The hem is uneven by ${cm(up.y - low.y)} cm: highest at the ${up.side}, lowest at the ${low.side}`);
        }
        // Cloth that lies across instead of hanging down is in folds: too long above what holds it up.
        if (this.figure && !['apron', 'baby hat'].includes(p.block)) {
            const Y = this.figure.y, at = new Map();
            this.tris.forEach((t) => { const q = this.pieces[this.of[t[0]]]; if (!/front|back/.test(q.name)) return; const c = this.at(t[0]); if (c[1] > Y.underarm) return; const n = normal(...t.map((i) => this.at(i))), k = Math.round(c[1] / 8), g = at.get(k) || at.set(k, [0, 0]).get(k); g[0]++; if (Math.abs(n[1]) > 0.75) g[1]++; });
            for (const [k, [all, lying]] of at) if (all > 12 && lying / all > 0.45) { const y = k * 8, name = ['underarm', 'waist', 'hip', 'crotch', 'knee'].reduce((a, b) => (Math.abs(Y[b] - y) < Math.abs(Y[a] - y) ? b : a)); if (!/circle|gathered/.test(p.options.shape || p.options.skirt || '')) words.push(`It sags near the ${name}: the cloth lies in folds across there, and is longer than the way it hangs`); }
        }
        return (this._report = { levels, hem: edge, words: [...new Set(words)] });
    }
}
const add3 = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export function normal(p, q, r) {
    const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    return n.map((k) => k / l);
}
