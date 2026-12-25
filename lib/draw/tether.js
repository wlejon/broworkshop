// tether.js — something lighter than air on a string: a balloon that is tied, pulled down, let up, and lost.
//
//   import { createTether } from '/lib/draw/tether.js';
//   const kite = createTether({ root: [1300, -60], length: 520, size: 85, until: 60,
//       hold: (t) => (t > 20 && t < 30 ? { at: [1600, 0], out: 305 } : null),      // something stands on it there: the first 305 px lie on the floor
//       bodies: (t) => [{ x, y, r }],                                             // what it cannot go through; it is pushed, and gives way (`passes`: its string goes by behind)
//       slips: 40 });                                                             // the first hard tug after this pulls the knot open
//   kite.at(t);                                                                   // { x, y, angle, string: [[x, y], ...], free }
//   kite.tugs;                                                                    // [{ at, hard }]: each time the string comes tight
//   kite.freed;                                                                   // when the knot went, or null
//
// The floor is y = 0 and up is negative. It hangs upward: what goes under it is pulled, what is slack hangs in a bow, and it
// comes late to everything. Up it goes at the speed at which the air holds it.

const STEP = 1 / 480, KEEP = 4;

/**
 * `length` of the string, `size` the balloon's radius, `lift` what carries it (px/s²), `air` how much holds it back (1/s: it rises at lift / air),
 * `wind(t, x, y)` gives [px/s, px/s] of moving air. Every `slack` px of string is a joint.
 */
export function createTether({ root, length, size = 85, until, lift = 1100, air = 2.4, weight = 700, hold = () => null, bodies = () => [], wind = () => [0, 0], slips = Infinity, slack = 20 }) {
    const n = Math.max(4, Math.round(length / slack)), link = length / n, neck = size * 1.16, p = [], was = [], log = [], tugs = [], rest = [...Array(n).fill(link), neck], mass = (i) => (i === n + 1 ? 0.02 : 1);
    // It begins at rest: straight up from the block, or from what stands on it.
    const h0 = hold(0), foot = h0?.at ?? root, gone = h0?.out ?? 0; for (let i = 0; i <= n; i++) p.push([foot[0], foot[1] - Math.max(0, i * link - gone)]); p.push([foot[0], foot[1] - length + gone - neck]); for (const q of p) was.push([...q]);
    let freed = null, tight = true, count = 0;
    for (let t = 0; t <= until + STEP; t += STEP) {
        const held = freed == null ? hold(t) : null, stuck = freed != null ? -1 : held ? Math.min(n - 1, Math.floor(held.out / link)) : 0, over = bodies(t), fix = (i) => { if (!held) { p[i][0] = root[0]; p[i][1] = root[1]; return; } const k = i === stuck ? 1 : i / stuck; p[i][0] = root[0] + (held.at[0] - root[0]) * k; p[i][1] = root[1] + (held.at[1] - root[1]) * (1 - Math.max(0, 1 - 3 * k) ** 1.7); };
        for (let i = 0; i <= n + 1; i++) {
            if (i <= stuck) { fix(i); was[i][0] = p[i][0]; was[i][1] = p[i][1]; continue; }
            const q = p[i], o = was[i], top = i === n + 1, w = wind(t, q[0], q[1]), a = top ? air : 7; let vx = (q[0] - o[0]) / STEP, vy = (q[1] - o[1]) / STEP; vx += (w[0] - vx) * a * STEP; vy += ((w[1] - vy) * a + (top ? -lift : weight)) * STEP; o[0] = q[0]; o[1] = q[1]; q[0] += vx * STEP; q[1] += vy * STEP;
        }
        // What lies under the foot is not a whole number of joints: the first free one is as long as what is left of it.
        const first = Math.max(0, stuck), out = held ? Math.min(held.out, (n - 1) * link) : 0, left = length - out + neck; rest.fill(link, 0, n); rest[first] = Math.max(0.5, (first + 1) * link - out);
        const body = p[n + 1], before = (body[1] - was[n + 1][1]) / STEP, bx = (body[0] - was[n + 1][0]) / STEP;
        for (let k = 0; k < 26; k++) for (let j = 0; j <= n; j++) {
            const i = k % 2 ? n - j : j, a = p[i], b = p[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1e-6, far = d - rest[i]; if (far < 0 && i < n) continue;
            const ma = i <= stuck ? 0 : mass(i), mb = i + 1 <= stuck ? 0 : mass(i + 1), m = ma + mb; if (!m) continue; const e = far / d / m; a[0] += dx * e * ma; a[1] += dy * e * ma; b[0] -= dx * e * mb; b[1] -= dy * e * mb;
        }
        // However light the string, it is no longer than it is.
        if (stuck >= 0) { const a = p[stuck], dx = body[0] - a[0], dy = body[1] - a[1], d = Math.hypot(dx, dy), most = left; if (d > most) { body[0] = a[0] + dx / d * most; body[1] = a[1] + dy / d * most; } }
        for (const o of over) {
            const dx = body[0] - o.x, dy = body[1] - o.y, d = Math.hypot(dx, dy) || 1, in_ = o.r + size * 0.97 - d; if (in_ > 0) { body[0] += dx / d * in_ * 0.5; body[1] += dy / d * in_ * 0.5; }
            if (!o.passes) for (let i = stuck + 1; i <= n; i++) { const x = p[i][0] - o.x, y = p[i][1] - o.y, l = Math.hypot(x, y) || 1; if (l < o.r) { p[i][0] = o.x + x / l * o.r; p[i][1] = o.y + y / l * o.r; } }
        }
        for (let i = stuck + 1; i <= n; i++) if (p[i][1] > 0) { p[i][1] = 0; was[i][0] += (p[i][0] - was[i][0]) * 0.3; } if (body[1] > -size) body[1] = -size;
        // Tight when nothing is left of the slack: how hard is how fast it was going away.
        if (freed == null) { const a = p[Math.max(0, stuck)], now = Math.hypot(body[0] - a[0], body[1] - a[1]) > left * 0.985, d = Math.hypot(body[0] - a[0], body[1] - a[1]) || 1, hard = (bx * (body[0] - a[0]) + before * (body[1] - a[1])) / d; if (now && !tight && hard > 60) { tugs.push({ at: t, hard }); if (t > slips) freed = t; } tight = now || (tight && Math.hypot(body[0] - a[0], body[1] - a[1]) > left * 0.93); }
        if (count++ % KEEP === 0) log.push(p.map((q) => [q[0], q[1]]));
    }
    return {
        tugs, freed, size,
        at(t) { const f = Math.min(log.length - 1, Math.max(0, t / STEP / KEEP)), i = Math.floor(f), k = f - i, a = log[i], b = log[Math.min(log.length - 1, i + 1)], q = a.map(([x, y], j) => [x + (b[j][0] - x) * k, y + (b[j][1] - y) * k]), [x, y] = q[n + 1], [u, v] = q[n]; return { x, y, angle: Math.atan2(x - u, v - y), string: q.slice(0, n + 1), free: freed != null && t >= freed }; },
    };
}
