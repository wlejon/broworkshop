// air.js — what a ringing thing does to the air: how loud each of its modes is, towards where, and how soon it has rung out.
//
//   import { radiate } from '/lib/ring/air.js';
//   const r = radiate(modes(bell({ wide: 1.2 })));
//   r.list[0].sixty;            // s until the hum is 60 dB down, by the air it moves and by the metal's own loss
//   r.list[0].to(90);           // [re, im] of the pressure a metre off, 90 degrees from the axis's top
//
// A thin wall pushes the air on one side as it pulls it on the other, and the two meet round the rim: low modes lose most of
// their sound that way, and live long. That is worked out, not assumed: rings of sources inside the metal, simple and
// double, are given the strengths with which the air at the skin moves as the metal does.
export const AIR = { rho: 1.2, c: 343 };
const TAU = 2 * Math.PI, FINE = 5;

/** What stands at the skin: points, the way out of the metal there, and how a mode moves along it. */
function skin(grid, n) {
    // Both faces and the two ends, by the nodes of the bricks and their quadratic curves.
    const at = [], pick = (row, u, back) => {
        const k = Math.min(row.length - 3, 2 * Math.floor(u * (row.length - 1) / 2)), t = u * (row.length - 1) - k, L = [(t - 1) * (t - 2) / 2, t * (2 - t), t * (t - 1) / 2], d = [t - 1.5, 2 - 2 * t, t - 0.5], ids = [row[k], row[k + 1], row[k + 2]];
        const p = [0, 1].map((c) => L.reduce((s, l, i) => s + l * grid.at[ids[i]][c], 0)), q = [0, 1].map((c) => d.reduce((s, l, i) => s + l * grid.at[ids[i]][c], 0)), h = Math.hypot(...q) || 1;
        at.push({ r: p[0], z: p[1], nr: back * q[1] / h, nz: -back * q[0] / h, ids, L });
    };
    for (let i = 0; i < n; i++) { const u = (i + 0.5) / n; pick(grid.outer, u, 1); pick(grid.inner, u, -1); }
    // Which way is out: from the middle of the metal.
    for (let i = 0; i < at.length; i += 2) { const a = at[i], b = at[i + 1]; for (const [p, q] of [[a, b], [b, a]]) if ((p.r - q.r) * p.nr + (p.z - q.z) * p.nz < 0) { p.nr = -p.nr; p.nz = -p.nz; } }
    const ends = []; for (const e of [0, grid.outer.length - 1]) {
        const a = grid.at[grid.outer[e]], b = grid.at[grid.inner[e]]; if (a[0] < 1e-6 && b[0] < 1e-6) continue;
        const f = grid.at[grid.outer[e ? e - 2 : 2]], h = Math.hypot(a[0] - b[0], a[1] - b[1]); let nr = (a[1] - b[1]) / h, nz = -(a[0] - b[0]) / h; if ((f[0] - a[0]) * nr + (f[1] - a[1]) * nz > 0) { nr = -nr; nz = -nz; }
        for (const u of [0.25, 0.75]) ends.push({ r: a[0] + (b[0] - a[0]) * u, z: a[1] + (b[1] - a[1]) * u, nr, nz, ids: [grid.outer[e], grid.inner[e], grid.outer[e]], L: [1 - u, u, 0] });
    }
    return [...at.filter((p) => p.r > 1e-6), ...ends];
}
const push = (p, move) => { let v = 0; for (let i = 0; i < 3; i++) v += p.L[i] * (move[3 * p.ids[i]] * p.nr + move[3 * p.ids[i] + 1] * p.nz); return v; };

const open = (grid, row) => grid.line[row][0] > 1e-6 || grid.line[row][2] > 1e-6;
/** The rings in the middle of the wall: where, how thick the wall is there, and the way through it. */
function rings(grid, n) {
    // From an open edge they keep a third of the wall's thickness away, as they do from the faces.
    const out = [], rows = grid.line.length - 1, inset = grid.line.map((p) => Math.hypot(p[0] - p[2], p[1] - p[3]) * 0.35 / grid.long), a = open(grid, 0) ? inset[0] : 0, b = open(grid, rows) ? inset[rows] : 0;
    for (let i = 0; i < n; i++) {
        const u = (a + (1 - a - b) * (i + 0.5) / n) * rows, k = Math.min(rows - 1, Math.floor(u)), t = u - k, p = [0, 1, 2, 3].map((c) => grid.line[k][c] * (1 - t) + grid.line[k + 1][c] * t), dr = p[0] - p[2], dz = p[1] - p[3], h = Math.hypot(dr, dz);
        out.push({ r: (p[0] + p[2]) / 2, z: (p[1] + p[3]) / 2, thick: h, nr: dr / h, nz: dz / h });
    }
    return out;
}

// The strengths of the rings for one mode moving 1 m/s (as `move` has it), or null where they cannot be told.
function strengths(mode, grid, air) {
    const w = TAU * mode.hz, k = w / air.c, thin = Math.min(...grid.line.map((p) => Math.hypot(p[0] - p[2], p[1] - p[3]))), mean = grid.line.reduce((s, p) => s + Math.hypot(p[0] - p[2], p[1] - p[3]), 0) / grid.line.length;
    // The strengths go in straight lines between places a wall's thickness apart, or a fifth of a wave; between those the rings
    // stand close, so that the skin does not feel them one by one. A double layer all but cancels itself along a wall: what
    // is a hundredth wrong of one ring is a tenth of the sum.
    const n = Math.min(90, Math.max(20, Math.ceil(grid.long / Math.min(mean * 0.8, air.c / mode.hz / 5)))), src = rings(grid, n * FINE), pts = skin(grid, Math.ceil(n * 1.4)), R = src.length, P = pts.length, m = mode.m;
    const cols = 4 * (n + 1), b = new Float64Array(2 * P), M = new Float64Array(2 * P * cols);
    for (let i = 0; i < P; i++) {
        const p = pts[i], heavy = Math.sqrt(p.r);
        // Air moved at v: the slope of the pressure is -i w rho v.
        b[2 * i + 1] = -w * air.rho * push(p, mode.move) * heavy;
        for (let j = 0; j < R; j++) {
            const s = src[j], near = Math.max(thin / 2, Math.hypot(p.r - s.r, p.z - s.z)), N = Math.max(12, 2 * m + 8, Math.ceil(Math.PI * Math.max(s.r, 1e-3) / near * 2), Math.ceil(k * s.r * 1.2) + m + 8);
            let qr = 0, qi = 0, dr = 0, di = 0;
            for (let a = 0; a < N; a++) {
                const f = (a + 0.5) * Math.PI / N, c = Math.cos(f), x = p.r - s.r * c, y = -s.r * Math.sin(f), z = p.z - s.z, d2 = x * x + y * y + z * z, d = Math.sqrt(d2), share = Math.cos(m * f) / (4 * Math.PI * d);
                const er = Math.cos(k * d) * share, ei = -Math.sin(k * d) * share, sr = s.nr * c, sy = s.nr * Math.sin(f), on = x * p.nr + z * p.nz, of = x * sr + y * sy + z * s.nz, nn = p.nr * sr + p.nz * s.nz;
                // f' = -(ik + 1/d) f ; f'' = (2/d2 - k2 + 2ik/d) f
                const f1r = -(er / d - k * ei), f1i = -(ei / d + k * er), g = 2 / d2 - k * k, h = 2 * k / d, f2r = g * er - h * ei, f2i = g * ei + h * er, oo = on * of / d2;
                qr += f1r * on / d; qi += f1i * on / d;
                dr -= f2r * oo + f1r * (nn - oo) / d; di -= f2i * oo + f1i * (nn - oo) / d;
            }
            const g = heavy * TAU / N, t = s.thick, u = 2 * i * cols, v = u + cols, o = (j + 0.5) / FINE, k0 = Math.floor(o);
            for (const [e, h] of [[4 * k0, (1 - o + k0) * g], [4 * k0 + 4, (o - k0) * g]]) {
                const ht = h * t; M[u + e] += h * qr; M[u + e + 1] -= h * qi; M[u + e + 2] += ht * dr; M[u + e + 3] -= ht * di;
                M[v + e] += h * qi; M[v + e + 1] += h * qr; M[v + e + 2] += ht * di; M[v + e + 3] += ht * dr;
            }
        }
    }
    // Round an open edge the air passes freely: no difference of pressure there, so no double source.
    for (const e of [0, n]) if (open(grid, e ? grid.line.length - 1 : 0)) for (let i = 0; i < 2 * P; i++) M[i * cols + 4 * e + 2] = M[i * cols + 4 * e + 3] = 0;
    const got = bro.linalg.leastSquares(bro.linalg.matrix(2 * P, cols, M), b, { tolerance: 1e-9 });
    let all = 0; for (const v of b) all += v * v;
    // The strength of each ring, out of those at the places.
    const x = new Float64Array(4 * R);
    for (let j = 0; j < R; j++) { const o = (j + 0.5) / FINE, k0 = Math.floor(o), h = o - k0; for (let q = 0; q < 4; q++) x[4 * j + q] = got.x[4 * k0 + q] * (1 - h) + got.x[4 * k0 + 4 + q] * h; }
    return { src, x, left: got.residuals[0] / Math.sqrt(all || 1), k, m };
}

// The far pressure times the distance, w from the axis's top, by the rings: about the shape's own zero, so a source above
// it is ahead for a listener above.
function far({ src, x, k, m }, w) {
    const sw = Math.sin(w), cw = Math.cos(w); let re = 0, im = 0;
    for (let j = 0; j < src.length; j++) {
        const s = src[j], N = Math.max(16, 2 * m + 8, Math.ceil(k * s.r * 1.5) + m + 8), t = s.thick; let ar = 0, ai = 0, br = 0, bi = 0;
        for (let a = 0; a < N; a++) {
            const f = (a + 0.5) * Math.PI / N, c = Math.cos(f), g = k * (s.r * c * sw + s.z * cw), q = Math.cos(m * f), er = Math.cos(g) * q, ei = Math.sin(g) * q, on = k * t * (s.nr * c * sw + s.nz * cw);
            ar += er; ai += ei; br -= on * ei; bi += on * er;
        }
        const h = TAU / N / (4 * Math.PI), e = 4 * j;
        re += h * (ar * x[e] - ai * x[e + 1] + br * x[e + 2] - bi * x[e + 3]); im += h * (ar * x[e + 1] + ai * x[e] + br * x[e + 3] + bi * x[e + 2]);
    }
    return [re, im];
}

const STEP = 5;
/**
 * For each mode, over what `modes` gave: `far` ([re, im] for every 5 degrees from the axis's top to straight below: the
 * pressure in Pa a metre off, had it no size, while the mode moves at 1 m/s), `to(degrees)` between them, `watts` it gives off
 * then, `sixty` s to fall by 60 dB, and `share`, how much of what it loses is sound.
 *
 * Above `exact` Hz a mode's sound is taken from how fast its two faces move, as for a wall that is many waves long, and goes
 * evenly to all sides but the axis. `left` is the part of the skin's motion the rings could not give: a fifth to a half beside a sharp
 * rim, where it changes little further off (the watts of a bell stay within 5% however fine the rings).
 */
export function radiate({ shape, grid, list }, { air = AIR, exact = 3000, loss = shape.metal.loss } = {}) {
    const angles = Array.from({ length: 180 / STEP + 1 }, (_, i) => i * STEP * Math.PI / 180), pts = skin(grid, 120), out = [];
    // Metres of skin that each point stands for, all the way round.
    const each = 2 * grid.long / (2 * 120) * TAU; let ratio = 1;
    for (const mode of list) {
        const about = mode.m ? 0.5 : 1; let flat = 0; for (const p of pts) flat += push(p, mode.move) ** 2 * p.r * each * about; flat *= air.rho * air.c / 2;
        let beam, watts, left = 0;
        if (mode.hz <= exact && mode.m <= 24) {
            const s = strengths(mode, grid, air); left = s.left; beam = angles.map((w) => far(s, w)); watts = 0;
            angles.forEach((w, i) => { const e = i === 0 || i === angles.length - 1 ? 0.5 : 1; watts += (beam[i][0] ** 2 + beam[i][1] ** 2) * Math.sin(w) * e; });
            watts *= STEP * Math.PI / 180 * TAU * about / (2 * air.rho * air.c);
            // What the exact ones near the end give, beside the flat reckoning.
            if (mode.hz > exact * 0.6) ratio += (watts / flat - ratio) * 0.15;
        } else {
            watts = flat * Math.min(1, ratio); const k = TAU * mode.hz / air.c, a = Math.max(0.2, mode.m / (k * shape.wide / 2));
            // m waves round leave the axis dark, as far down as the rim runs slower than sound.
            const g = angles.map((w) => { const q = Math.sin(w) / Math.min(0.95, a); return mode.m ? Math.min(1, q) ** Math.min(mode.m, 12) : 1; }); let sum = 0; angles.forEach((w, i) => { sum += g[i] ** 2 * Math.sin(w); });
            const top = Math.sqrt(watts * 2 * air.rho * air.c / (sum * STEP * Math.PI / 180 * TAU * about)); beam = g.map((v, i) => { const q = i * 1.7 + mode.n * 2.1 + mode.m; return [top * v * Math.cos(q), top * v * Math.sin(q)]; });
        }
        // Its mass is 1 kg: at 1 m/s it holds half a joule.
        const air2 = watts, own = Math.PI * mode.hz * loss, dies = air2 + own;
        out.push({ ...mode, far: beam, watts, dies, sixty: Math.log(1000) / dies, share: air2 / dies, left,
            to(degrees) { const w = Math.abs(((degrees + 180) % 360 + 360) % 360 - 180) / STEP, i = Math.min(beam.length - 2, Math.floor(w)), t = w - i; return [beam[i][0] * (1 - t) + beam[i + 1][0] * t, beam[i][1] * (1 - t) + beam[i + 1][1] * t]; } });
    }
    return { shape, grid, list: out, air };
}
