// cloth.js — a skirt that swings: hung from a waist, pushed by the legs in it, and drawn as a drawing.
//
//   import { createSkirt } from '/lib/draw/cloth.js';
//   const skirt = createSkirt({ until: 60, rings: [[0, 40], [50, 62], [100, 84]],         // [how far down, how wide round]
//       waist: (t) => ({ at: [0, -190, 0], yaw: spin(t), pitch: 0, roll: 0 }),
//       legs: (t) => [[hip, knee, 24], [knee, ankle, 17]] });                              // [from, to, thick], in the same place
//   pose.sheets = skirt.sheets(t, { tilt: 0.12, folds: 14, bands: [{ v: [0.9, 1], fill: '#fff' }], panels: [{ lon: [-50, 50], v: [0, 0.8], fill: '#eee' }] });
//   // and two parts of a figure (figure.js): { name: 'inside', layer: 0, fill: dark }, { name: 'skirt', layer: 4, fill }
//
// It is followed through once, 120 times a second, when it is made; then any time may be asked for, in any order.
// The cloth does not stretch, falls, is held back by the air, and is a little `stiff`: it would rather hang as its rings
// say, as cloth with a petticoat under it does. A turn throws it out, as wide as it is `full` (1.2: a fifth more cloth round
// it than its rings take) and no higher; a stop lets it go on round, and each step kicks it.
//
// sheets(): `inside` is what one sees into from below when the hem goes up; `skirt` the side toward us, `lines` in it at its
// folds, darker the deeper they are; `bands` go all round between two shares of its length; `panels` lie on it, as
// an apron does, `lon` degrees round from the front.
const HZ = 120, RAD = Math.PI / 180;

export function createSkirt({ until, waist, legs = () => [], rings, around = 32, rows = 7, stiff = 0.5, full = 1.2, drag = 2.2, air = 0.01, weight = 2000 }) {
    const n = Math.ceil(until * HZ) + 2, N = around * rows, store = new Float32Array(n * N * 3), long = rings.at(-1)[0];
    const ringAt = (v) => { const d = v * long; let i = 0; while (i < rings.length - 2 && d > rings[i + 1][0]) i++; const [a, b] = [rings[i], rings[i + 1]], k = (d - a[0]) / (b[0] - a[0]); return [a[1] + (b[1] - a[1]) * k, (a[2] ?? a[1]) + ((b[2] ?? b[1]) - (a[2] ?? a[1])) * k]; };
    // As it would hang on somebody who stands: across, down, ahead.
    const rest = new Float64Array(N * 3); for (let r = 0; r < rows; r++) { const [w, d] = ringAt(r / (rows - 1)); for (let i = 0; i < around; i++) { const a = i / around * 2 * Math.PI, k = (r * around + i) * 3; rest[k] = Math.sin(a) * w; rest[k + 1] = r / (rows - 1) * long; rest[k + 2] = Math.cos(a) * d; } }
    const apart = (a, b) => Math.hypot(rest[a * 3] - rest[b * 3], rest[a * 3 + 1] - rest[b * 3 + 1], rest[a * 3 + 2] - rest[b * 3 + 2]);
    // Which two are tied, and how far and how near they may be. Round it there is cloth to spare, in its gathers: that is how
    // far a turn can throw it out, and no further. Down its length it does not fold up, over two rows and over four. Both
    // ways across it gives only a little: else it would wind itself round the body in a turn, and climb.
    const ties = [], tie = (a, b, most, least) => ties.push([a, b, apart(a, b) * most, apart(a, b) * least]);
    for (let r = 1; r < rows; r++) for (let i = 0; i < around; i++) { const a = r * around + i, side = r * around + (i + 1) % around, up = a - around; tie(up, a, 1, 0.92); tie(a, side, full, 0.55); tie(up, side, 1.02 + (full - 1) / 2, 0.55); tie(side - around, a, 1.02 + (full - 1) / 2, 0.55); for (const f of [2, 4]) if (r >= f) tie(a - f * around, a, 1.01, 0.93); }
    const reach = Array.from({ length: rows }, (_, r) => Math.max(...ringAt(r / (rows - 1))) * full);
    const p = new Float64Array(N * 3), was = new Float64Array(N * 3), home = new Float64Array(N * 3), before = new Float64Array(N * 3), dt = 1 / HZ, still = Math.exp(-drag * dt);
    const hang = (t) => { const { at, yaw = 0, pitch = 0, roll = 0 } = waist(t), [sy, cy, sp, cp, sr, cr] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch), Math.sin(roll), Math.cos(roll)]; for (let k = 0; k < N * 3; k += 3) { const x0 = rest[k], y0 = rest[k + 1], z0 = rest[k + 2], x1 = x0 * cr - y0 * sr, y1 = x0 * sr + y0 * cr, y2 = y1 * cp + z0 * sp, z2 = z0 * cp - y1 * sp; home[k] = at[0] + x1 * cy + z2 * sy; home[k + 1] = at[1] + y2; home[k + 2] = at[2] - x1 * sy + z2 * cy; } };
    hang(0); p.set(home); was.set(home);
    // (It has hung there for a second and a half when it begins.)
    for (let s = -1.5 * HZ; s < n; s++) {
        const t = Math.max(0, s) * dt, bones = legs(t); before.set(home); hang(t);
        for (let k = 0; k < N * 3; k += 3) {
            const r = Math.floor(k / 3 / around); if (!r) { for (let e = 0; e < 3; e++) { was[k + e] = p[k + e]; p[k + e] = home[k + e]; } continue; }
            // Nearer the waist it is more the body's, further down its own.
            const hold = stiff * 90 / r;
            // The air in a skirt goes round with it, and holds back what is quick against that far more than what is slow.
            const go = [0, 1, 2].map((e) => home[k + e] - before[k + e]), slow = still / (1 + air * Math.hypot(...go.map((g, e) => p[k + e] - was[k + e] - g)));
            for (let e = 0; e < 3; e++) { const v = go[e] + (p[k + e] - was[k + e] - go[e]) * slow, a = hold * (home[k + e] - p[k + e]) + (e === 1 ? weight : 0); was[k + e] = p[k + e]; p[k + e] += v + a * dt * dt; }
        }
        for (let q = 0; q < 6; q++) {
            for (const [a, b, far, near] of ties) { const i = a * 3, j = b * 3, x = p[j] - p[i], y = p[j + 1] - p[i + 1], z = p[j + 2] - p[i + 2], d = Math.hypot(x, y, z) || 1e-6; if (d <= far && d >= near) continue; const goal = d > far ? far : near, m = (d - goal) / d, fixed = a < around, u = fixed ? 0 : 0.5, w = fixed ? 1 : 0.5; p[i] += x * m * u; p[i + 1] += y * m * u; p[i + 2] += z * m * u; p[j] -= x * m * w; p[j + 1] -= y * m * w; p[j + 2] -= z * m * w; }
            // Ties between neighbours do not hold a ring that widens evenly (each pulls against the next), so the whole of one is
            // held too: no wider about its own middle than its cloth reaches. Where that middle swings to is free.
            for (let r = 1; r < rows; r++) { const k0 = r * around * 3, k1 = k0 + around * 3, m = [0, 0, 0]; for (let k = k0; k < k1; k += 3) for (let e = 0; e < 3; e++) m[e] += p[k + e] / around; for (let k = k0; k < k1; k += 3) { const x = p[k] - m[0], y = p[k + 1] - m[1], z = p[k + 2] - m[2], d = Math.hypot(x, y, z); if (d > reach[r]) { const g = reach[r] / d; p[k] = m[0] + x * g; p[k + 1] = m[1] + y * g; p[k + 2] = m[2] + z * g; } } }
            for (const [a, b, thick] of bones) { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], l2 = bx * bx + by * by + bz * bz || 1; for (let k = around * 3; k < N * 3; k += 3) { const u = Math.min(1, Math.max(0, ((p[k] - a[0]) * bx + (p[k + 1] - a[1]) * by + (p[k + 2] - a[2]) * bz) / l2)), x = p[k] - a[0] - bx * u, y = p[k + 1] - a[1] - by * u, z = p[k + 2] - a[2] - bz * u, d = Math.hypot(x, y, z) || 1e-6; if (d < thick) { const m = (thick - d) / d; p[k] += x * m; p[k + 1] += y * m; p[k + 2] += z * m; } } }
        }
        if (s >= 0) store.set(p, s * N * 3);
    }

    /** Where the cloth is at a time: at(lon, v), lon degrees round from the front, v 0 at the waist to 1 at the hem. */
    function cloth(t) {
        const x = Math.min(n - 1.001, Math.max(0, t * HZ)), s = Math.floor(x), f = x - s, get = (r, i, e) => { const k = (r * around + ((i % around) + around) % around) * 3 + e; return store[s * N * 3 + k] * (1 - f) + store[(s + 1) * N * 3 + k] * f; };
        return (lon, v) => { const u = lon / 360 * around, i = Math.floor(u), g = u - i, w = Math.min(rows - 1.0001, Math.max(0, v * (rows - 1))), r = Math.floor(w), h = w - r; return [0, 1, 2].map((e) => { const across = (row) => { const [a, b, c, d] = [get(row, i - 1, e), get(row, i, e), get(row, i + 1, e), get(row, i + 2, e)]; return 0.5 * (2 * b + (c - a) * g + (2 * a - 5 * b + 4 * c - d) * g * g + (3 * b - a - 3 * c + d) * g * g * g); }; return across(r) * (1 - h) + across(r + 1) * h; }); };
    }

    function sheets(t, { folds = 12, bands = [], panels = [], color = null } = {}) {
        const at = cloth(t), ring = (v) => Array.from({ length: 120 }, (_, i) => at(i * 3, v));
        // The side toward us goes from where a ring is furthest left to where it is furthest right, by the nearer way.
        const facing = (v) => { const r = ring(v); let lo = 0, hi = 0; r.forEach((q, i) => { if (q[0] < r[lo][0]) lo = i; if (q[0] > r[hi][0]) hi = i; }); const way = (s) => { const out = [lo]; while (out.at(-1) !== hi) out.push((out.at(-1) + s + 120) % 120); return out; }, mean = (l) => l.reduce((m, i) => m + r[i][2], 0) / l.length, [a, b] = [way(1), way(-1)], list = mean(a) > mean(b) ? a : b; return { list, r, points: list.map((i) => r[i]) }; };
        const levels = Array.from({ length: 13 }, (_, k) => facing(k / 12)), hem = levels[12];
        const strip = (v0, v1, lon = null) => {   // what is seen of the cloth between two heights, or none
            const rows = Array.from({ length: 7 }, (_, k) => facing(v0 + (v1 - v0) * k / 6)).map(({ list, r }) => (lon ? list.filter((i) => { const l = ((i * 3 - lon[0]) % 360 + 360) % 360; return l <= lon[1] - lon[0]; }) : list).map((i) => r[i])); if (rows.some((r) => r.length < 2)) return null;
            return [...rows[0], ...rows.slice(1, -1).map((r) => r.at(-1)), ...[...rows[6]].reverse(), ...rows.slice(1, -1).reverse().map((r) => r[0])];
        };
        const lines = [];
        for (let k = 0; k < folds; k++) {
            const lon = (k + 0.5) * 360 / folds, runs = [[]]; let deep = 0;
            for (let v = 0.3; v <= 1.0001; v += 0.07) { const q = at(lon, Math.min(1, v)), a = at(lon - 14, Math.min(1, v)), b = at(lon + 14, Math.min(1, v)), seen = b[0] - a[0] , i = Math.round(lon / 3) % 120; if (seen > 1.5 && levels[Math.min(12, Math.round(v * 12))].list.includes(i)) { runs.at(-1).push(q); deep = Math.max(deep, (a[2] + b[2]) / 2 - q[2] + 2); } else if (runs.at(-1).length) runs.push([]); }
            for (const run of runs) if (run.length > 3) lines.push({ line: run, width: Math.min(2.6, 1.1 + 0.16 * Math.max(0, deep)), taper: [0.6, 0.05], ...(color ? { color } : {}) });
        }
        const areas = [...bands.map((b) => ({ ...b, edge: strip(...b.v) })), ...panels.map((b) => ({ ...b, edge: strip(...b.v, b.lon) }))].filter((b) => b.edge);
        return { inside: { outline: hem.r }, skirt: { outline: [...levels[0].points, ...levels.slice(1, -1).map((l) => l.points.at(-1)), ...[...hem.points].reverse(), ...levels.slice(1, -1).reverse().map((l) => l.points[0])], marks: [...areas, ...lines] } };
    }
    return { cloth, sheets };
}
