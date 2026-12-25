// lib/robot/locate.js — where a cart is, from what it did and what it sees: an
// extended Kalman filter where marks with known (or unknown) places are seen, and
// particles where it may be anywhere on a map.
//
//   const f = new PoseFilter({ at: [0, 0, 0], sure: [0.1, 0.1, 0.05] });
//   f.move(step, spread);                                   // from Odometry.step
//   f.see([4, 2], { range: 3.1, bearing: 0.2 });            // a mark of known place
//   const p = new ParticleFilter(map, { count: 2000, seed: 1 });
//   p.move(step, spread);  p.see(scan);  p.at;  p.spread;

import { add, inverse, mul, symmetrize, transpose, zeros } from '/lib/model/num/dense.js';
import { Random } from '/lib/frame/random.js';
import { fail, only, say, sayPlace, wrap } from './common.js';
import { Beam } from './gridmap.js';
import { carried, then } from './plane.js';

export class PoseFilter {
    /** `sure`: standard deviations of x, y (m) and heading (rad) at the start. */
    constructor(options = {}) {
        only('PoseFilter', options, ['at', 'sure']);
        const { at = [0, 0, 0], sure = [0, 0, 0] } = options;
        this.x = Float64Array.from(at); this.P = zeros(3); this.marks = new Map(); sure.forEach((s, i) => { this.P[i][i] = s * s; });
    }
    get at() { return Array.from(this.x.subarray(0, 3)); }
    /** The 3 by 3 covariance of the cart's own place. */
    get spread() { return this.P.slice(0, 3).map((r) => r.slice(0, 3)); }
    move(step, spread) {
        const at = this.at, n = this.x.length, own = carried(this.spread, at, step, spread), c = Math.cos(at[2]), s = Math.sin(at[2]), fx = -s * step[0] - c * step[1], fy = c * step[0] - s * step[1];
        // What it knows of its place is bound up with what it knows of the marks.
        for (let k = 3; k < n; k++) { this.P[0][k] += fx * this.P[2][k]; this.P[1][k] += fy * this.P[2][k]; this.P[k][0] = this.P[0][k]; this.P[k][1] = this.P[1][k]; }
        for (let i = 0; i < 3; i++) this.P[i].set(own[i]);
        this.x.set(then(at, step));
        return this;
    }
    /**
     * A mark seen at { range, bearing } (from the cart's heading), with `sd` = [metres, radians]. `mark` is its place [x, y], or a name:
     * then its place is learnt along (it is added at the first sight). A sight further off than `gate` standard deviations is refused.
     * Gives { taken, off } (off in standard deviations).
     */
    see(mark, { range, bearing }, { sd = [0.1, 0.03], gate = 4 } = {}) {
        const known = Array.isArray(mark), [px, py, th] = this.x, n = this.x.length;
        if (!(range > 0)) fail('input', 'PoseFilter: range is metres, above zero');
        if (!known && !this.marks.has(mark)) return this.learn(mark, range, bearing, sd);
        const at = known ? -1 : this.marks.get(mark), dx = (known ? mark[0] : this.x[at]) - px, dy = (known ? mark[1] : this.x[at + 1]) - py, q = dx * dx + dy * dy, r = Math.sqrt(q), H = zeros(2, n);
        H[0].set([-dx / r, -dy / r, 0]); H[1].set([dy / q, -dx / q, -1]);
        if (!known) { H[0].set([dx / r, dy / r], at); H[1].set([-dy / q, dx / q], at); }
        const PH = mul(this.P, transpose(H)), S = mul(H, PH); S[0][0] += sd[0] ** 2; S[1][1] += sd[1] ** 2;
        const Si = inverse(S, "the sight's covariance"), z = [range - r, wrap(bearing - (Math.atan2(dy, dx) - th))], off = Math.sqrt(z[0] * (Si[0][0] * z[0] + Si[0][1] * z[1]) + z[1] * (Si[1][0] * z[0] + Si[1][1] * z[1]));
        if (off > gate) return { taken: false, off };
        const K = mul(PH, Si);
        for (let i = 0; i < n; i++) this.x[i] += K[i][0] * z[0] + K[i][1] * z[1];
        this.x[2] = wrap(this.x[2]);
        this.P = symmetrize(add(this.P, mul(K, transpose(PH)), -1));
        return { taken: true, off };
    }
    learn(name, range, bearing, sd) {
        const n = this.x.length, a = this.x[2] + bearing, c = Math.cos(a), s = Math.sin(a), x = new Float64Array(n + 2), P = zeros(n + 2), G = [[1, 0, -range * s], [0, 1, range * c]], R = [[c, -range * s], [s, range * c]];
        x.set(this.x); x[n] = this.x[0] + range * c; x[n + 1] = this.x[1] + range * s;
        this.P.forEach((r, i) => P[i].set(r));
        for (let k = 0; k < 2; k++) for (let j = 0; j < n; j++) { let v = 0; for (let i = 0; i < 3; i++) v += G[k][i] * this.P[i][j]; P[n + k][j] = P[j][n + k] = v; }
        for (let k = 0; k < 2; k++) for (let l = 0; l < 2; l++) { let v = R[k][0] * R[l][0] * sd[0] ** 2 + R[k][1] * R[l][1] * sd[1] ** 2; for (let i = 0; i < 3; i++) v += P[n + k][i] * G[l][i]; P[n + k][n + l] = v; }
        this.x = x; this.P = P; this.marks.set(name, n);
        return { taken: true, off: 0 };
    }
    /** A mark's place as learnt. */
    mark(name) { const k = this.marks.get(name); if (k === undefined) fail('input', `PoseFilter: no mark "${name}" was seen`); return [this.x[k], this.x[k + 1]]; }
    get text() { return `It is at ${sayPlace(this.at.slice(0, 2))}, to ${say(Math.sqrt(this.P[0][0] + this.P[1][1]) * 100)} cm, heading ${say((this.at[2] * 180) / Math.PI)} degrees, to ${say((Math.sqrt(this.P[2][2]) * 180) / Math.PI)}.`; }
}

export class ParticleFilter {
    /** Particles over all of the map's open floor, or about `at` with standard deviations `sure`. `beam` are a Beam's options. */
    constructor(map, options = {}) {
        only('ParticleFilter', options, ['count', 'seed', 'at', 'sure', 'beam', 'clear']);
        const { count = 2000, seed = 1, at = null, sure = [0.2, 0.2, 0.2], beam = {}, clear = 0.1 } = options, random = this.random = new Random(seed), D = map.distances(), open = [];
        this.map = map; this.beam = new Beam(map, beam); this.count = count; this.clear = clear;
        for (let c = 0; c < D.length; c++) if (map.odds[c] < 0 && D[c] >= clear) open.push(c);
        if (!open.length) fail('input', 'ParticleFilter: the map has no open floor');
        this.open = open;
        this.q = Array.from({ length: count }, () => (at ? at.map((v, i) => v + sure[i] * random.normal()) : this.anywhere())); this.w = new Float64Array(count).fill(1 / count);
        this.slow = 0; this.fast = 0;
    }
    anywhere() { const p = this.map.place(this.open[this.random.int(this.open.length)]), h = this.map.cell; return [p[0] + h * (this.random.uniform() - 0.5), p[1] + h * (this.random.uniform() - 0.5), 2 * Math.PI * this.random.uniform() - Math.PI]; }
    move(step, spread) {
        // Each goes its own way, by chance drawn from the step's covariance.
        const r = this.random, L = zeros(3);
        for (let i = 0; i < 3; i++) for (let j = 0; j <= i; j++) { let s = spread[i][j] + (i === j ? 1e-10 : 0); for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = i === j ? Math.sqrt(Math.max(1e-12, s)) : s / L[j][j]; }
        this.q = this.q.map((q) => { const n = [r.normal(), r.normal(), r.normal()]; return then(q, step.map((v, i) => { let s = v; for (let j = 0; j <= i; j++) s += L[i][j] * n[j]; return s; })); });
        return this;
    }
    /** Weighs every particle by a scan, and where the weights have run together draws them anew. */
    see(scan) {
        const log = this.q.map((q) => (this.map.kind(q) === 'open' ? this.beam.log(q, scan) : -1e3)), top = Math.max(...log), used = Math.ceil(scan.angles.length / this.beam.every);
        let sum = 0;
        // Beams of one scan are not independent: their word is softened.
        for (let i = 0; i < this.count; i++) { this.w[i] *= Math.exp((log[i] - top) * 0.3); sum += this.w[i]; }
        for (let i = 0; i < this.count; i++) this.w[i] /= sum;
        // How well the scan fits at all, now and over the last while: where it gets worse, some start again elsewhere.
        const fit = Math.exp(top / used); this.slow += 0.02 * (fit - this.slow); this.fast += 0.3 * (fit - this.fast);
        const lost = this.slow > 0 ? Math.max(0, 0.5 * (1 - this.fast / this.slow)) : 0;
        if (this.effective < this.count / 2) this.renew(lost);
        return this;
    }
    /** How many particles still count. */
    get effective() { let s = 0; for (const w of this.w) s += w * w; return 1 / s; }
    renew(lost = 0) {
        const n = this.count, out = [], u = this.random.uniform() / n;
        let c = this.w[0], i = 0;
        for (let k = 0; k < n; k++) { const t = u + k / n; while (t > c && i < n - 1) c += this.w[++i]; out.push(lost && this.random.uniform() < lost ? this.anywhere() : this.q[i].slice()); }
        this.q = out; this.w.fill(1 / n);
    }
    /** The weighted mean about the heaviest place: [x, y, heading]. */
    get at() { return this.mean().at; }
    /** { at, sd (m), share }: the group about the best place, and how much of the weight is in it. */
    mean(within = 0.5) {
        // The heaviest square of half a metre and eighth of a turn, then what lies about it.
        const bins = new Map(), key = (q) => `${Math.round(q[0] / within)},${Math.round(q[1] / within)},${Math.round(q[2] / (Math.PI / 4)) & 7}`;
        this.q.forEach((q, i) => { const k = key(q), b = bins.get(k) || { w: 0, i, most: 0 }; b.w += this.w[i]; if (this.w[i] > b.most) { b.most = this.w[i]; b.i = i; } bins.set(k, b); });
        const best = [...bins.values()].reduce((a, b) => (b.w > a.w ? b : a));
        let c = this.q[best.i], share = 0, sd = 0;
        for (let round = 0; round < 3; round++) {
            let w = 0, x = 0, y = 0, u = 0, v = 0;
            this.q.forEach((q, i) => { if (Math.hypot(q[0] - c[0], q[1] - c[1]) < within * 1.5 && Math.abs(wrap(q[2] - c[2])) < 0.8) { const m = this.w[i]; w += m; x += m * q[0]; y += m * q[1]; u += m * Math.cos(q[2]); v += m * Math.sin(q[2]); } });
            if (!(w > 0)) break;
            c = [x / w, y / w, Math.atan2(v, u)]; share = w;
        }
        this.q.forEach((q, i) => { const d = Math.hypot(q[0] - c[0], q[1] - c[1]); if (d < within * 1.5) sd += this.w[i] * d * d; });
        return { at: c, sd: Math.sqrt(sd / Math.max(1e-300, share)), share };
    }
    get text() { const m = this.mean(); return m.share > 0.9 ? `It is at ${sayPlace(m.at.slice(0, 2))}, to ${say(m.sd * 100)} cm.` : `It is not settled where it is: ${Math.round(m.share * 100)} % speaks for ${sayPlace(m.at.slice(0, 2))}.`; }
}
