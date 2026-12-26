// woven.js — cloth with a weight, moved by the air: what it is made of and how it is held are seen in how it goes.
//
//   import { createWoven, CLOTHS } from '/lib/draw/woven.js';
//   const flag = createWoven({ ...CLOTHS.bunting, wide: 1.5, high: 1, until: 60, air, lies: (u, v) => [0.02 + 1.5 * u, -5 + v, 0], hold: (u, v) => u === 0 });
//   const coat = createWoven({ ...CLOTHS.coat, closed: true, wide: 1.1, high: 1, until: 60, air, lies: (u, v) => [...], hold: (u, v) => v === 0, hook: [4, -2, 0] });
//   drawSurface(ctx, flag.at(t), { x, y, ... });                              // fold.js
//
// It is worked out once, when it is made, and then any time may be asked for, in any order. Metres and seconds; y down, z toward us.
// `lies(u, v)` is where it is at the start, u along `wide` and v along `high`, 0 to 1; cloth does not stretch, so if that is nearer together than
// it is wide, the rest goes into folds. `hold(u, v)` says which places are held: true (where it lies), or a function of time giving a place.
// With a `hook`, what is held is one stiff thing (a hanger, a boom) that swings and turns about that place, `hanger` kg of its own; `twist` (N m a radian,
// 0.5 for a coat) is how it is turned back to face as it did, 0 if it turns round freely.
// `broad(v)`: how much of `wide` there is at v. `closed` goes round, as a coat or a sleeve does.
//
// `weight` kg to a square metre, `stiff` how it resists a bend (N m, a voile 2e-6, canvas 1e-3), `damp` how soon a bend in it dies (0 to 1),
// `air` a breeze (breeze.js), `leak` 0 to 1 how much of the wind goes through it. `rest` seconds are let go by before 0, so that it hangs.
// at(t): { cols, rows, closed, p }, `per` units to a metre (300, as fold.js likes). place(u, v, t) in metres. `stretched` the most it ever was, 1 is not at all.
const AIR = 1.2, G = 9.81;

/** What things are made of. */
export const CLOTHS = {
    voile:   { weight: 0.07, stiff: 3e-6, damp: 0.25, leak: 0.35 },
    bunting: { weight: 0.13, stiff: 1e-5, damp: 0.12, leak: 0.05 },
    cotton:  { weight: 0.16, stiff: 1.5e-5, damp: 0.3, leak: 0.1 },
    linen:   { weight: 0.28, stiff: 5e-5, damp: 0.4, leak: 0.15 },
    canvas:  { weight: 0.45, stiff: 6e-4, damp: 0.35, leak: 0 },
    coat:    { weight: 1.1, stiff: 8e-4, damp: 0.7, leak: 0.05 },      // wool with its lining
};

export function createWoven({ wide, high, until, lies, hold = (u, v) => v === 0, hook = null, hanger = 0.15, twist = 0, broad = () => 1, closed = false, air = null, weight = 0.15, stiff = 1e-5, damp = 0.3, leak = 0.1, cell = 0.07, rest = 3, hz = 60, steps = 12, per = 300, seed = 1 }) {
    if (!(wide > 0 && high > 0 && until >= 0 && weight > 0)) throw new RangeError('cloth is wide, high and has a weight, and is followed until some time');
    const cols = Math.max(4, Math.round(wide / cell) + (closed ? 0 : 1)), rows = Math.max(3, Math.round(high / cell) + 1), N = cols * rows, dt = 1 / hz / steps, P = new Float64Array(N * 3), Q = new Float64Array(N * 3), V = new Float64Array(N * 3), F = new Float64Array(N * 3), W = new Float64Array(N * 3), M = new Float64Array(N), A = new Float64Array(N), I = new Float64Array(N);
    const across = closed ? cols : cols - 1, uOf = (c) => c / across, vOf = (r) => r / (rows - 1), dx = (r) => wide * broad(vOf(r)) / across, dy = high / (rows - 1), id = (c, r) => r * cols + (closed ? (c + cols) % cols : c), held = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const i = id(c, r), p = lies(uOf(c), vOf(r)), h = hold(uOf(c), vOf(r)), wobble = 1e-3 * Math.sin(c * 12.9 + r * 4.1 + seed); P.set([p[0], p[1], p[2] + (h ? 0 : wobble)], i * 3); A[i] = dx(r) * dy * (closed || (c && c < cols - 1) ? 1 : 0.5) * (r && r < rows - 1 ? 1 : 0.5);
        if (h) held.push({ i, at: typeof h === 'function' ? h : null, from: [p[0], p[1], p[2]] });
    }
    if (!held.length) throw new Error('nothing holds this cloth: hold() said yes nowhere');
    // Air goes with a cloth that moves, and weighs something: a hand's breadth of it. It makes light cloth slow, and does not make it fall.
    const with_ = AIR * 0.12 * (1 - leak); for (let i = 0; i < N; i++) { M[i] = A[i] * (weight + with_); I[i] = 1 / M[i]; } if (!hook) for (const h of held) I[h.i] = 0;
    const links = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const last = !closed && c === cols - 1; if (!last) links.push([id(c, r), id(c + 1, r), dx(r), 0]); if (r < rows - 1) { const slant = (dx(r + 1) - dx(r)) * (c - across / 2); links.push([id(c, r), id(c, r + 1), Math.hypot(dy, closed ? 0 : slant), 0]); if (!last) { const d = Math.hypot(dy, (dx(r) + dx(r + 1)) / 2); links.push([id(c, r), id(c + 1, r + 1), d, 1], [id(c + 1, r), id(c, r + 1), d, 1]); } } }
    // Between two places that are held there is nothing for the cloth to say.
    { const is = new Set(held.map((h) => h.i)); links.splice(0, links.length, ...links.filter(([a, b]) => !is.has(a) || !is.has(b))); }
    const n = links.length, La = Int32Array.from(links, (l) => l[0]), Lb = Int32Array.from(links, (l) => l[1]), Ll = Float64Array.from(links, (l) => l[2]), give = 2e-3 / dt / dt, Lg = Float64Array.from(links, (l) => (l[3] ? give : 0));
    const bends = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { if (closed || (c > 0 && c < cols - 1)) bends.push([id(c - 1, r), id(c, r), id(c + 1, r), dy / dx(r) ** 3]); if (r > 0 && r < rows - 1) bends.push([id(c, r - 1), id(c, r), id(c, r + 1), dx(r) / dy ** 3]); }
    const tris = []; for (let r = 0; r < rows - 1; r++) for (let c = 0; c < across; c++) { const a = id(c, r), b = id(c + 1, r), d = id(c, r + 1), e = id(c + 1, r + 1); if ((r + c) % 2) tris.push([a, b, d], [b, e, d]); else tris.push([a, b, e], [a, e, d]); } const T = Int32Array.from(tris.flat()), Bi = Int32Array.from(bends.flatMap((b) => b.slice(0, 3))), Bk = Float64Array.from(bends, (b) => b[3]);
    // How far each place can be from where it is held, along the cloth: a hem is never further off than that, however hard it is pulled.
    const far = new Float64Array(N).fill(Infinity), hung = new Int32Array(N).fill(-1); for (const h of held) { far[h.i] = 0; hung[h.i] = h.i; }
    for (let more = true; more;) { more = false; for (const [a, b, l] of links) for (const [i, j] of [[a, b], [b, a]]) if (far[i] + l < far[j] - 1e-9) { far[j] = far[i] + l; hung[j] = hung[i]; more = true; } }

    // The hanger: how it is turned about its hook, as three axes; what the cloth pulls at it turns it.
    let R = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; const arms = hook && held.map((h) => [0, 1, 2].map((e) => h.from[e] - hook[e])), own = hook ? hanger / held.length : 0; if (hook) for (const h of held) { M[h.i] += own; I[h.i] = 1 / M[h.i]; }
    const turned = (a) => R.map((row) => row[0] * a[0] + row[1] * a[1] + row[2] * a[2]);
    const swing = () => {
        for (let turn = 0; turn < 2; turn++) {
            let tx = 0, ty = 0, tz = 0, xx = 1e-9, yy = 1e-9, zz = 1e-9, xy = 0, xz = 0, yz = 0; held.forEach(({ i }, k) => { const [x, y, z] = turned(arms[k]), m = M[i], a = P[i * 3] - hook[0] - x, b = P[i * 3 + 1] - hook[1] - y, c = P[i * 3 + 2] - hook[2] - z; tx += m * (y * c - z * b); ty += m * (z * a - x * c); tz += m * (x * b - y * a); xx += m * (y * y + z * z); yy += m * (x * x + z * z); zz += m * (x * x + y * y); xy -= m * x * y; xz -= m * x * z; yz -= m * y * z; });
            const c0 = yy * zz - yz * yz, c1 = xz * yz - xy * zz, c2 = xy * yz - xz * yy, det = xx * c0 + xy * c1 + xz * c2; if (Math.abs(det) < 1e-30) return; const o = [(c0 * tx + c1 * ty + c2 * tz) / det, (c1 * tx + (xx * zz - xz * xz) * ty + (xy * xz - xx * yz) * tz) / det, (c2 * tx + (xy * xz - xx * yz) * ty + (xx * yy - xy * xy) * tz) / det], a = Math.hypot(...o);
            if (a > 1e-12) { const [x, y, z] = o.map((v) => v / a), c = Math.cos(a), s = Math.sin(a), k = 1 - c, S = [[c + x * x * k, x * y * k - z * s, x * z * k + y * s], [y * x * k + z * s, c + y * y * k, y * z * k - x * s], [z * x * k - y * s, z * y * k + x * s, c + z * z * k]]; R = S.map((row) => [0, 1, 2].map((e) => row[0] * R[0][e] + row[1] * R[1][e] + row[2] * R[2][e])); }
        }
        held.forEach(({ i }, k) => { const q = turned(arms[k]); P[i * 3] = hook[0] + q[0]; P[i * 3 + 1] = hook[1] + q[1]; P[i * 3 + 2] = hook[2] + q[2]; });
    };
    const keepIn = Math.exp(-dt * (0.4 + 3 * damp)), blow = 0.5 * AIR * 1.3 * (1 - leak) * (closed ? 0.55 : 1),      // of what is closed, one side is out of the wind
 rub = 0.5 * AIR * 0.03, thick = AIR * 0.09 * (1 - leak);
    function step(t) {
        for (let i = 0; i < N; i++) { F[i * 3] = 0; F[i * 3 + 1] = A[i] * weight * G + (hook && I[i] && M[i] > A[i] * (weight + with_) + 1e-12 ? own * G : 0); F[i * 3 + 2] = 0; }
        for (let k = 0; k < T.length; k += 3) {
            const a = T[k] * 3, b = T[k + 1] * 3, c = T[k + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.sqrt(nx * nx + ny * ny + nz * nz); if (l < 1e-12) continue; nx /= l; ny /= l; nz /= l;
            const rx = (W[a] + W[b] + W[c] - V[a] - V[b] - V[c]) / 3, ry = (W[a + 1] + W[b + 1] + W[c + 1] - V[a + 1] - V[b + 1] - V[c + 1]) / 3, rz = (W[a + 2] + W[b + 2] + W[c + 2] - V[a + 2] - V[b + 2] - V[c + 2]) / 3, on = rx * nx + ry * ny + rz * nz, fast = Math.sqrt(rx * rx + ry * ry + rz * rz), s = l / 6, f = blow * on * Math.min(30, 0.5 * (Math.abs(on) + 0.6 * fast)) * s, g = rub * fast * s;
            const px = f * nx + g * (rx - on * nx), py = f * ny + g * (ry - on * ny), pz = f * nz + g * (rz - on * nz);
            F[a] += px; F[a + 1] += py; F[a + 2] += pz; F[b] += px; F[b + 1] += py; F[b + 2] += pz; F[c] += px; F[c + 1] += py; F[c + 2] += pz;
        }
        for (let m = 0; m < Bk.length; m++) {
            // It would be flat; and a bend dies in it; and wind that goes along a bend is turned by it, and throws it further out. That is why a flag flaps in a steady wind; and still air, however the cloth goes through it, gives it nothing.
            const b = Bi[m * 3 + 1], i = Bi[m * 3] * 3, j = b * 3, l = Bi[m * 3 + 2] * 3, s = stiff * Bk[m], d = damp * Math.min(0.04 * M[b] / dt, 4 * s * 0.004 + 0.02 * M[b] * 60), ex = P[l] - P[i], ey = P[l + 1] - P[i + 1], ez = P[l + 2] - P[i + 2], e = ex * ex + ey * ey + ez * ez + 1e-12, wind = W[j] * ex + W[j + 1] * ey + W[j + 2] * ez, along = wind * (wind - V[j] * ex - V[j + 1] * ey - V[j + 2] * ez), out = Math.min(4 * thick * A[b] * Math.max(0, along) / e / e,0.2 * M[b] / dt / dt * 0.01) * 0.5;
            for (let q = 0; q < 3; q++) { const bend = P[i + q] + P[l + q] - 2 * P[j + q], going = V[i + q] + V[l + q] - 2 * V[j + q], f = s * bend + d * going; F[i + q] -= f; F[l + q] -= f; F[j + q] += 2 * f - out * bend * 2; }
        }
        // A hook lets a thing swing sooner than turn round.
        if (hook && twist) { let rr = 1e-9, going = 0; for (const { i } of held) { const x = P[i * 3] - hook[0], z = P[i * 3 + 2] - hook[2]; rr += x * x + z * z; going += z * V[i * 3] - x * V[i * 3 + 2]; } const back = -(twist * Math.atan2(-R[2][0], R[0][0]) + 0.22 * twist * going / rr) / rr; for (const { i } of held) { F[i * 3] += back * (P[i * 3 + 2] - hook[2]); F[i * 3 + 2] -= back * (P[i * 3] - hook[0]); } }
        for (let i = 0; i < N; i++) { const q = i * 3; Q[q] = P[q]; Q[q + 1] = P[q + 1]; Q[q + 2] = P[q + 2]; if (!I[i]) continue; const k = I[i] * dt; V[q] += F[q] * k; V[q + 1] += F[q + 1] * k; V[q + 2] += F[q + 2] * k; P[q] += V[q] * dt; P[q + 1] += V[q + 1] * dt; P[q + 2] += V[q + 2] * dt; }
        if (!hook) for (const h of held) if (h.at) { const p = h.at(Math.max(0, t)); P.set(p, h.i * 3); }
        for (let pass = 0; pass < 2; pass++) for (let m = 0; m < n; m++) { const k = pass ? n - 1 - m : m, i = La[k], j = Lb[k], w = I[i] + I[j]; if (!w) continue; const a = i * 3, b = j * 3, x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-9, f = (l - Ll[k]) / (w + Lg[k]) / l, p = f * I[i], q = f * I[j]; P[a] += x * p; P[a + 1] += y * p; P[a + 2] += z * p; P[b] -= x * q; P[b + 1] -= y * q; P[b + 2] -= z * q; }
        for (let i = 0; i < N; i++) { const h = hung[i] * 3, a = i * 3; if (h === a || !I[i]) continue; const x = P[a] - P[h], y = P[a + 1] - P[h + 1], z = P[a + 2] - P[h + 2], l = Math.sqrt(x * x + y * y + z * z); if (l <= far[i]) continue; const w = I[hung[i]], k = (l - far[i]) / l / (I[i] + w), p = k * I[i], q = k * w; P[a] -= x * p; P[a + 1] -= y * p; P[a + 2] -= z * p; P[h] += x * q; P[h + 1] += y * q; P[h + 2] += z * q; }
        if (hook) swing();
        for (let q = 0; q < N * 3; q++) V[q] = (P[q] - Q[q]) / dt;
    }
    const frames = Math.ceil(until * hz) + 1, store = new Float32Array(frames * N * 3); let stretched = 0;
    for (let f = -Math.round(rest * hz); f < frames; f++) {
        if (f >= 0) { store.set(P, f * N * 3); if (f % 10 === 0) for (let k = 0; k < n; k++) if (!Lg[k]) { const a = La[k] * 3, b = Lb[k] * 3; stretched = Math.max(stretched, Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]) / Ll[k]); } }
        const t = f / hz; if (air) for (let i = 0; i < N; i++) air.into(W, i * 3, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], Math.max(0, t)); for (let s = 0; s < steps; s++) step(t + s * dt);
        if (f < 0) for (let q = 0; q < N * 3; q++) V[q] *= keepIn ** steps * 0.97; else if (keepIn < 1) for (let i = 0; i < N; i++) { const q = i * 3, still = Math.exp(-(0.02 + 0.25 * damp) / hz); V[q] *= still; V[q + 1] *= still; V[q + 2] *= still; }
    }
    if (!Number.isFinite(P[0] + P[N * 3 - 1])) throw new Error('this cloth flew apart: give it more steps');
    const when = (t) => { const x = clamp(t * hz, 0, frames - 1), f = Math.min(frames - 1, Math.floor(x)); return [f * N * 3, Math.min(frames - 1, f + 1) * N * 3, x - f]; };
    return {
        cols, rows, closed, hz, per, stretched,
        at(t) { const [a, b, k] = when(t), p = new Float32Array(N * 3); for (let q = 0; q < p.length; q++) p[q] = (store[a + q] + (store[b + q] - store[a + q]) * k) * per; return { cols, rows, closed, p }; },
        place(u, v, t) { const [a, b, k] = when(t), x = clamp(u) * across, y = clamp(v) * (rows - 1), c = Math.min(across - 1, Math.floor(x)), r = Math.min(rows - 2, Math.floor(y)), i = x - c, j = y - r, one = (s, q) => { const g = (cc, rr) => store[s + id(cc, rr) * 3 + q]; return (g(c, r) * (1 - i) + g(c + 1, r) * i) * (1 - j) + (g(c, r + 1) * (1 - i) + g(c + 1, r + 1) * i) * j; }; return [0, 1, 2].map((q) => one(a, q) * (1 - k) + one(b, q) * k); },
    };
}
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
