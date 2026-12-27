// locks.js — long hair, in locks that each have a weight of their own.
//
//   import { createHair } from '/lib/draw/locks.js';
//   const hair = createHair({ until: 40, wind, head: (t) => ({ at: [x, y, z], yaw, pitch, roll }), size: [36, 42, 38], bodies,
//       locks: mane({ long: 190, many: 13, seed: 2 }) });
//   const all = hair.at(t);
//   drawLocks(ctx, all.filter((l) => l.behind), how);  figure.draw(...);  drawLocks(ctx, all.filter((l) => !l.behind), how);
//
// A lock is { root, out, long, wide, beat, weight, curl }: `root` a place on the head's egg, [lon, lat] in degrees (0, 0 the nose's
// side, lat up); `out` how far it stands off before it falls, 0 to 1; `beat` the seconds of its own swing, `weight` how little the
// wind has to say. A few lead, one for each of `leads` weights: the locks go between them, each a little late in its own way,
// so that the hair arrives one lock after another, and the thin ones last. Drawn, a lock is wide where it lies on the others
// and runs out to a point, and has its shade along one side. `clear` 0 to 1 is how far hair that blows across keeps off the face.
import { lead, reach } from '/lib/draw/drape.js';
import { chance, even, fill, handLine, ink } from '/lib/draw/line.js';

const RAD = Math.PI / 180, unit = (a) => { const l = Math.hypot(...a) || 1e-9; return a.map((v) => v / l); };
const ease = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const turn = ({ yaw = 0, pitch = 0, roll = 0 }, [x, y, z]) => { const [a, b, c, d, e, f] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)]; const u = x * e - y * f, v = x * f + y * e, p = v * c + z * d, q = z * c - v * d; return [u * a + q * b, p, q * a - u * b]; };

/** A head of long hair, parted at `part` degrees: locks down both sides and the back, a few loose thin ones, all by chance and always the same. */
export function mane({ long = 190, many = 13, wide = 26, part = 12, front = 62, thin = 4, curl = 0.25, seed = 1 } = {}) {
    const out = [];
    for (let i = 0; i < many; i++) { const k = (i + 0.5) / many, lon = part + front + k * (360 - 2 * front), r = (n) => chance(seed, i, n); out.push({ root: [lon + (r(1) - 0.5) * 12, 22 + 34 * r(2)], out: 0.55 + 0.4 * r(3), long: long * (0.8 + 0.35 * r(4)), wide: wide * (0.75 + 0.5 * r(5)), beat: 0.75 + 0.35 * r(6), weight: 0.85 + 0.4 * r(7), curl: curl * (r(8) - 0.5) * 2 }); }
    for (let i = 0; i < thin; i++) { const r = (n) => chance(seed + 50, i, n), s = i % 2 ? 1 : -1; out.push({ root: [part + s * (front - 8 + 30 * r(1)), 30 + 25 * r(2)], out: 0.8, long: long * (0.4 + 0.45 * r(3)), wide: 4 + 4 * r(4), beat: 0.45 + 0.2 * r(5), weight: 0.4 + 0.2 * r(6), curl: curl * 3 * (r(7) - 0.5), thin: true }); }
    return out;
}

export function createHair({ until, head, locks, size = [36, 42, 38], wind = () => [0, 0, 0], bodies = () => [], weight = 600, drag = 1.5, speed = 620, flap = 0.32, leads = 3, damp = 0.28, steps = 16, scalp = 0.9, clear = 0.8 }) {
    const beats = locks.map((l) => l.beat), lo = Math.min(...beats), hi = Math.max(...beats), of = (k) => lo + (hi - lo) * k;
    const heavy = (b) => { const near = [...locks].sort((p, q) => Math.abs(p.beat - b) - Math.abs(q.beat - b)).slice(0, 4); return near.reduce((s, l) => s + l.weight, 0) / near.length; };
    const lines = Array.from({ length: leads }, (_, i) => { const b = of(leads > 1 ? i / (leads - 1) : 0.5); return lead((t) => { const h = head(t), o = turn(h, [0, -size[1] * 0.4, -size[2] * 0.5]); return h.at.map((v, e) => v + o[e]); }, { until, weight: weight * heavy(b), wind, drag, beat: b, damp }); });
    const strong = (t) => Math.min(1.5, Math.hypot(...wind(t)) / weight);
    /** Each lock at a time: { points, wide, behind, depth, thin, seed }, places in the figure's space, those furthest off first. */
    function at(t) {
        const h = head(t), r = Math.min(...size) * scalp, tall = Math.max(0, size[1] - r), mid = turn(h, [0, -tall, 0]).map((v, e) => v + h.at[e]), low = turn(h, [0, tall, 0]).map((v, e) => v + h.at[e]), solid = [[mid, low, r], ...bodies(t)], back = turn(h, [0, -0.25, -1]), ahead = turn(h, [0, 0, 1]);
        return locks.map((l, i) => {
            const [a, b] = [l.root[0] * RAD, l.root[1] * RAD], n = [Math.sin(a) * Math.cos(b), -Math.sin(b), Math.cos(a) * Math.cos(b)], root = turn(h, n.map((v, e) => v * size[e])).map((v, e) => v + h.at[e]), away = unit(turn(h, [n[0], n[1] * 0.2 + 0.35, n[2]]));
            const k = (l.beat - lo) / (hi - lo || 1) * (leads - 1), q = Math.min(leads - 2, Math.floor(k)), f = leads > 1 ? k - q : 0, own = chance(i, 7) * 0.07;
            const points = reach(root, (s, p) => {
                const then = t - own - s / speed, A = lines[Math.max(0, q)](then), B = lines[Math.min(leads - 1, Math.max(0, q) + 1)](then), d = unit(A.map((v, e) => v + (B[e] - v) * f)), g = strong(then), far = s / l.long;
                const hold = l.out * (1 - ease(s / (size[0] * 1.5))) * (1 - 0.35 * Math.min(1, g)), u = p.map((v, e) => v - h.at[e]), before = u[0] * ahead[0] + u[1] * ahead[1] + u[2] * ahead[2];
                // Blown across her, it goes behind the head and not over the face, so far as it can.
                const shy = (l.thin ? 0.55 : 1) * clear * ease((before + size[2] * 0.75) / size[2]) * ease((1.9 * size[0] - Math.hypot(...u)) / size[0]) * Math.min(1, g * 1.6), w = unit(d.map((v, e) => v * (1 - hold) + away[e] * hold + back[e] * 1.7 * shy));
                // It snakes, in the plane we see it in and a little out of it, more toward its end; the curl it has stays with it.
                const a2 = flap * Math.min(1, g) * Math.min(1, far * 1.4) * Math.sin(2 * Math.PI * (1.15 * far - t * (0.9 + 0.5 * g) + i * 0.137)) + l.curl * Math.sin(far * 4.2), side = unit([-w[1], w[0], 0.25 * Math.sin(i * 2.1)]);
                return unit(w.map((v, e) => v * Math.cos(a2) + side[e] * Math.sin(a2)));
            }, l.long, steps, solid);
            const depth = points.slice(0, 6).reduce((s, p) => s + p[2] / 6, 0) - h.at[2];
            // One that sets out before her ear and then goes behind her head or under her chin is behind it: painted over her face it would be a beard, or a blindfold.
            const over = points.slice(2).filter((p) => ((p[0] - h.at[0]) / size[0]) ** 2 + ((p[1] - h.at[1]) / size[1]) ** 2 < 1.35), across = !l.thin && over.length > 1 && over.filter((p) => p[2] - h.at[2] < size[2] * 0.5).length * 2 > over.length;
            return { points, wide: l.wide, behind: depth < -2 || across, depth, thin: !!l.thin, seed: i };
        }).sort((a, b) => a.depth - b.depth);
    }
    return { at };
}

/** The locks as they are drawn: a fill, a flat `tone` down the side away from the light, an outline that is left open at the root, and a line or two in it. */
export function drawLocks(ctx, locks, { x = 0, y = 0, scale = 1, tilt = 0, fill: color = '#7a3b2a', tone = null, line = '#2b2a38', width = 3, seed = 1, light = [-0.5, -0.86] } = {}) {
    for (const l of locks) {
        const mid = even(l.points.map((p) => [x + p[0] * scale, y + (p[1] + p[2] * tilt) * scale]), { step: 6 * Math.max(0.5, scale), smooth: 2 }), n = mid.length; if (n < 4) continue;
        const own = seed * 13 + l.seed * 7, w = (k) => l.wide * scale * 0.5 * (k < 0.3 ? 0.55 + 0.45 * ease(k / 0.3) : Math.max(0.02, 1 - ((k - 0.3) / 0.7) ** 1.7)), left = [], right = [], dark = [];
        if (l.thin) { ink(ctx, mid, { width: Math.max(width * 0.6, l.wide * scale * 0.18), taper: [0.05, 0.7], color: line, seed: own, wander: 0.4 }); continue; }
        mid.forEach((p, i) => { const a = mid[Math.max(0, i - 1)], b = mid[Math.min(n - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d, r = w(i / (n - 1)); left.push([p[0] + nx * r, p[1] + ny * r]); right.push([p[0] - nx * r, p[1] - ny * r]); dark.push([p, [nx, ny], r]); });
        const shape = [...left, ...[...right].reverse()]; fill(ctx, shape, color, { seed: own, loose: 0.3 * scale });
        if (tone) { const s = dark.map(([p, [nx, ny], r], i) => { const k = i / (n - 1), under = nx * light[0] + ny * light[1] < 0 ? 1 : -1, cut = 1 - (0.85 - 0.5 * Math.sin(k * 5 + l.seed)) * ease(k / 0.24); return [[p[0] + nx * r * under, p[1] + ny * r * under], [p[0] + nx * r * under * cut, p[1] + ny * r * under * cut]]; }); fill(ctx, [...s.map((q) => q[0]), ...s.map((q) => q[1]).reverse()], tone, { seed: own, loose: 0 }); }
        for (const [q, edge] of [left, right].entries()) handLine(ctx, edge, { width, seed: own + q, wander: 0.6, reach: 400, color: line, taper: [0.12, 0.2] });
        const inner = mid.slice(Math.floor(n * 0.12), Math.floor(n * 0.72)); if (l.wide > 16 && inner.length > 4) ink(ctx, inner.map(([u, v], i) => [u + dark[i][1][0] * w(0.3) * 0.25, v + dark[i][1][1] * w(0.3) * 0.25]), { width: width * 0.6, taper: [0.3, 0.6], color: line, seed: own + 5, wander: 0.5 });
    }
}
