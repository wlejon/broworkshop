// walk.js — feet for a figure that goes somewhere.
//
//   import { createWalk } from '/lib/draw/walk.js';
//   const x = keys([[0, -300], [3, 200, 'out']]);
//   const walk = createWalk({ where: (t) => ({ x: x(t), z: 0, yaw: 1.3 }), until: 4, apart: 30, stride: 70 });
//   const w = walk.at(1.2);       // { x, z, yaw, feet, hips, chest, arms, speed }
//   walk.steps;                   // [{ foot, from, to, x, z, hard }]: `to` is when it comes down, to be heard
//
// Say only where the body is at a time. A foot is put down where it will be
// needed and stays there until the body has gone on past it, so nothing slides: it
// starts off, slows, turns on the spot and brings its feet together to stand, as `where` does.
//
// Lengths are the figure's; x to the viewer's right, z toward the viewer, yaw as a joint's
// (0 faces us, and +90° goes right). `feet.L.at` is from the ground under the body, in the figure's space, as a
// pose wants it; `toe` how far (radians) its toe is above its heel. `hips` and `chest` are
// { move, yaw, roll, pitch } to add to the pose: up over the standing leg, down as the other lands, leaning into it.
// `arms.L` is -1 back to 1 forward, against the leg on its side.

const TAU = 2 * Math.PI, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (t) => t * t * (3 - 2 * t);
const turn = (a) => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;

/**
 * `apart` from the middle to each foot; `stride` from one footfall to the next; `quick` the least and
 * most seconds between them; `lift` how high a foot goes; `rise`, `sway` how far the body does; `roll`
 * (radians) how it rocks from side to side: much of it is a waddle. `out` turns the toes out.
 * `swing` is the share of a step its foot is off the ground (1 and more leaves the ground: a run). A limp is `uneven`
 * { L, R }, how long each foot's step takes, and `reach` { L, R }, how far past the body it goes.
 * `skip` hops once on each foot before the other's turn.
 */
export function createWalk({ where, until, apart = 30, stride = 70, quick = [0.3, 0.56], lift = 18, rise = 6, sway = 5, roll = 0.03, lean = 0.05, out = 0.2, swing: air = 0.82, uneven = {}, reach = {}, skip = false }) {
    const pace = (t) => { const a = where(t - 0.06), b = where(t + 0.06); return Math.hypot(b.x - a.x, b.z - a.z) / 0.12; };
    const home = (side, t) => { const p = where(t); return { x: p.x + side * apart * Math.cos(p.yaw), z: p.z - side * apart * Math.sin(p.yaw), yaw: p.yaw + side * out }; };
    const SIDE = { L: 1, R: -1 }, steps = [], down = { L: home(1, 0), R: home(-1, 0) };
    // Walked through once, ahead of time: which foot goes, when, and to where.
    let last = 'R', next = 0;
    for (let t = 0; t < until; t += 1 / 60) {
        if (t < next) continue;
        const v = Math.max(pace(t + 0.1), pace(t + 0.25)), even = clamp(stride / Math.max(v, 1), ...quick);
        const off = (f) => { const h = home(SIDE[f], t + even * 0.6), d = down[f]; return Math.hypot(h.x - d.x, h.z - d.z) / stride + Math.abs(turn(h.yaw - d.yaw)) / 0.9; };
        const other = last === 'L' ? 'R' : 'L', a = off(other), b = off(last), foot = a > 0.16 || a >= b ? other : last;
        if (Math.max(a, b) < 0.16) continue;
        // It will stand from when it lands until the body is as far past it as it is now short.
        const T = even * (uneven[foot] ?? 1), hops = skip && v > stride * 0.8, put = (foot, from, swing, past) => {
            const to = home(SIDE[foot], from + swing + past), far = Math.hypot(to.x - down[foot].x, to.z - down[foot].z);
            steps.push({ foot, from, to: from + swing, a: down[foot], b: to, x: to.x, z: to.z, hard: clamp(far / (2 * stride), 0.15, 1), hop: hops && foot === last });
            down[foot] = to;
        };
        if (hops) put(last, t + T * 0.28, T * 0.42, T * 0.14);
        // (Who skips comes down nearly under themselves.)
        put(foot, t, T * (hops ? 1.02 : air), T * (hops ? 0.2 : 0.6) * (reach[foot] ?? 1));
        last = foot; next = t + T;
    }
    const first = { L: home(1, 0), R: home(-1, 0) };
    const footAt = (f, t) => {
        let s = null;
        for (const q of steps) { if (q.foot !== f) continue; if (q.from > t) break; s = q; }
        if (!s) return { ...first[f], y: 0, toe: 0, u: 1, s: null };
        if (t >= s.to) return { ...s.b, y: 0, toe: 0, u: 1, s };
        const u = (t - s.from) / (s.to - s.from), k = ease(clamp(u * 1.06, 0, 1)), high = Math.sin(Math.PI * u ** 0.85);
        return { x: s.a.x + (s.b.x - s.a.x) * k, z: s.a.z + (s.b.z - s.a.z) * k, yaw: s.a.yaw + turn(s.b.yaw - s.a.yaw) * k, y: lift * high * (0.45 + 0.55 * s.hard), toe: s.hard * (u < 0.45 ? -0.55 * Math.sin(Math.PI * u / 0.45) : 0.4 * Math.sin(Math.PI * (u - 0.45) / 0.55)), u, s };
    };
    const at = (t) => {
        const p = where(t), feet = {}, f = { L: footAt('L', t), R: footAt('R', t) }, ahead = {};
        const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
        let up = 0, side = 0, hard = 0;
        for (const k of ['L', 'R']) {
            const d = [f[k].x - p.x, f[k].z - p.z];
            feet[k] = { at: [d[0], -f[k].y, d[1]], yaw: f[k].yaw, toe: f[k].toe };
            ahead[k] = d[0] * fx + d[1] * fz;
            if (f[k].u < 1) { up = Math.sin(Math.PI * f[k].u) * f[k].s.hard; side = -SIDE[k] * Math.sin(Math.PI * f[k].u) * (0.5 + 0.5 * f[k].s.hard); hard = f[k].s.hard; }
            // It gives a little as it takes the weight.
            else if (f[k].s && t - f[k].s.to < 0.16) up -= 0.5 * f[k].s.hard * Math.sin(Math.PI * (t - f[k].s.to) / 0.16);
        }
        const swing = clamp((ahead.R - ahead.L) / (2 * stride), -1, 1), speed = pace(t), go = clamp(speed * quick[0] / stride, 0, 1);
        const [cx, cz] = [Math.cos(p.yaw), -Math.sin(p.yaw)], s = side * sway;
        return {
            x: p.x, z: p.z, yaw: p.yaw, speed, feet,
            hips: { move: [s * cx, -rise * up + rise * 0.35 * hard, s * cz], yaw: swing * 0.14, roll: roll * side, pitch: 0 },
            chest: { yaw: -swing * 0.26, roll: -roll * 0.5 * side, pitch: lean * go },
            arms: { L: swing, R: -swing },
        };
    };
    return { at, steps };
}
