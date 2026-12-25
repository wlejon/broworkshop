// objects.js — things that move as if they had weight: a ball, a leaf, a lid, a letter that hops into place.
//
//   const ball = thrown({ from: [0, -200], to: [400, 0], at: 1, high: 160, bounces: 3 });
//   const { x, y, wide, tall, turn } = ball(1.4);
//   settled(ctx, ball(1.4), (ctx) => { ... drawn about 0, 0, its foot ... });
//
// Each gives { x, y, turn, wide, tall } at a time: squashed where it lands, stretched where it is quick, always
// as large as it was. y goes down, as in all of animate/.

import { bump, clamp, smooth, swing, track } from './motion.js';

const still = (x, y) => ({ x, y, turn: 0, wide: 1, tall: 1 });
const squeezed = (o, k) => ({ ...o, tall: k, wide: 1 / k });

/** Thrown from a place to another by way of the air, and bouncing on where it lands: `high` above the higher of the two, `keep` how much of its speed a bounce leaves. */
export function thrown({ from, to, at = 0, high = 120, gravity = 1500, bounces = 2, keep = 0.55, soft = 0.25, spin = 0 }) {
    const top = Math.min(from[1], to[1]) - high, up = Math.sqrt(2 * gravity * (from[1] - top)), air = up / gravity + Math.sqrt(2 * (to[1] - top) / gravity), vx = (to[0] - from[0]) / air, hits = [];
    let t = air, v = Math.sqrt(2 * gravity * (to[1] - top)), x = to[0];
    for (let i = 0; i <= bounces; i++) { const w = i < bounces ? v * keep : 0; hits.push({ t, hard: v, x, up: w, vx: i < bounces ? vx * keep ** (i + 1) : 0 }); if (!w) break; const long = 2 * w / gravity; x += hits[i].vx * long; t += long; v = w; }
    const lands = hits.map((h) => at + h.t);
    const f = (time) => {
        const s = time - at;
        if (s <= 0) return squeezed(still(...from), 1 - 0.16 * bump(s + 0.22, 0.24));
        let o, speed;
        if (s < air) { speed = Math.abs(gravity * s - up); o = still(from[0] + vx * s, from[1] - up * s + gravity / 2 * s * s); } else {
            let h = hits[0];
            for (const q of hits) if (q.t <= s) h = q;
            const u = s - h.t, long = 2 * h.up / gravity;
            speed = u < long ? Math.abs(gravity * u - h.up) : 0;
            o = still(h.x + h.vx * Math.min(u, long), to[1] - Math.max(0, h.up * u - gravity / 2 * u * u));
        }
        let k = 1 + soft * 0.9 * clamp(speed / 1200, 0, 1) ** 2;
        for (const h of hits) k -= soft * 1.5 * clamp(h.hard / 900, 0, 1) * bump(s - h.t + 0.02, 0.13);
        o.turn = spin * (o.x - from[0]) / 100;
        return squeezed(o, clamp(k, 0.5, 1.6));
    };
    f.lands = lands;
    return f;
}

/** Goes through places, [second, [x, y], { time, arc }], drawing back first and settling after; it leans into its way. */
export function carried(keys, { lean = 0.0006, ...how } = {}) {
    const at = track(keys, { time: 0.5, wind: 0.1, over: 0.08, ...how });
    return (t) => { const a = at(t - 0.016), [x, y] = at(t), b = at(t + 0.016), vx = (b[0] - a[0]) / 0.032, v = Math.hypot(vx, (b[1] - a[1]) / 0.032); return { ...squeezed(still(x, y), 1 - 0.1 * clamp(v / 2500, 0, 1)), turn: clamp(vx * lean, -0.5, 0.5) }; };
}

/** Falls as a leaf or a sheet does, from side to side, to `floor`, and lies there. */
export function fluttered({ from, floor = 0, at = 0, speed = 90, swings = 70, every = 1.5, seed = 0 }) {
    const long = (floor - from[1]) / speed;
    return (t) => {
        const s = clamp(t - at, 0, long), w = 2 * Math.PI / every, calm = smooth(s / 0.6) * smooth((long - s) / 0.7), a = s * w + seed;
        // Quickest and lowest in the middle of each swing.
        return { ...still(from[0] + swings * (Math.sin(a) - Math.sin(seed)) * smooth(s / 0.6), from[1] + speed * s - Math.abs(Math.cos(a)) * swings * 0.2 * calm), turn: Math.cos(a) * 0.7 * calm };
    };
}

/** Comes up out of nothing at a place, too large and then right, and goes again at `until`. */
export function popped({ at = 0, until = Infinity, time = 0.4, x = 0, y = 0 }) {
    return (t) => { const u = Math.max(0, swing(t - at, { time, wind: 0, over: 0.16 }) - swing(t - until, { time: time * 0.8, wind: 0.2, over: 0 })), k = 1 + 0.25 * bump(t - at, time * 0.7); return { x, y, turn: 0, wide: u / k, tall: u * k }; };
}

/** Hinged: an angle that opens to `to` and swings shut, as a lid, a door or a sign that is struck. */
export const swung = ({ at = 0, to = 0.5, quick = 1.4, damp = 0.9, rest = 0 }) => (t) => { const s = t - at; return s <= 0 ? rest : rest + to * Math.exp(-damp * s) * Math.sin(2 * Math.PI * quick * s); };

/** Draw something about its foot as one of these has it. */
export function settled(ctx, { x, y, turn, wide, tall }, draw) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.scale(wide, tall);
    draw(ctx);
    ctx.restore();
}
