// gait.js — feet for a body that walks, runs, stops and jumps. lib/draw/walk.js walks; here a quick one
// leaves the ground between its steps, and a jump takes both feet with it.
//
//   const go = createGait({ where: (t) => ({ x, z, yaw }), until: 8, jumps: [{ at: 3, high: 60 }] });
//   go.at(1.2);     // { x, z, yaw, speed, running, air, feet, hips, chest, arms }
//   go.steps;       // [{ foot, from, to, x, z, hard }]: `to` is when it comes down, to be heard
//
// All is laid out once, before it is asked for. A foot that is down stays where it is. Lengths are the
// figure's: x to the viewer's right, z towards the viewer, y down; yaw 0 faces us, more turns to the right.

import { clamp, nearTurn, smooth } from './motion.js';

const SIDE = { L: 1, R: -1 };

/**
 * `apart` from the middle to each foot; `stride` of a walk, `leap` of a run at its quickest; `runs` the
 * pace from which it runs; `lift` how high a foot goes; `rise`, `sway` how far the body does.
 */
export function createGait({ where, until, jumps = [], apart = 21, stride = 74, leap = 150, runs = 250, lift = 17, rise = 6, sway = 5, lean = 0.06, out = 0.22 }) {
    const pace = (t) => { const a = where(t - 0.05), b = where(t + 0.05); return Math.hypot(b.x - a.x, b.z - a.z) / 0.1; };
    const home = (foot, t) => { const p = where(t), s = SIDE[foot]; return { x: p.x + s * apart * Math.cos(p.yaw), z: p.z - s * apart * Math.sin(p.yaw), yaw: p.yaw + s * out }; };
    const steps = [], down = { L: home('L', 0), R: home('R', 0) }, land = { L: 0, R: 0 };
    let last = 'R', next = 0;
    const aloft = (t) => jumps.some((j) => t > j.at - 0.3 && t < j.at + airOf(j) + 0.05);
    for (let t = 0; t < until; t += 1 / 60) {
        if (t < next || aloft(t)) continue;
        const v = Math.max(pace(t + 0.08), pace(t + 0.22)), quick = smooth((v - runs * 0.8) / (runs * 0.4)), long = stride + (leap - stride) * quick;
        const T = clamp(long / Math.max(v, 1), quick > 0.5 ? 0.2 : 0.28, 0.55);
        // A walker has a foot down always; a runner lifts one before the other has come down.
        const air = T * (0.82 + 0.6 * quick), ahead = air + T * (0.6 - 0.35 * quick);
        const off = (f) => { const h = home(f, t + T * 0.6), d = down[f]; return Math.hypot(h.x - d.x, h.z - d.z) / long + Math.abs(nearTurn(0, h.yaw - d.yaw)) / 0.9; };
        const other = last === 'L' ? 'R' : 'L', a = off(other), b = off(last), foot = a > 0.16 || a >= b ? other : last;
        if (Math.max(a, b) < 0.16 || t < land[foot]) continue;
        const to = home(foot, t + ahead), far = Math.hypot(to.x - down[foot].x, to.z - down[foot].z);
        steps.push({ foot, from: t, to: t + air, a: down[foot], b: to, x: to.x, z: to.z, hard: clamp(far / (2 * stride), 0.15, 1), quick });
        down[foot] = to;
        land[foot] = t + air;
        last = foot;
        next = t + T;
    }
    // Both come down from a jump together, where the body then is.
    for (const j of jumps) for (const foot of ['L', 'R']) {
        const before = [...steps].reverse().find((s) => s.foot === foot && s.from < j.at), to = home(foot, j.at + airOf(j));
        steps.push({ foot, from: j.at, to: j.at + airOf(j), a: before ? before.b : home(foot, 0), b: to, x: to.x, z: to.z, hard: 1, quick: 0, jump: j });
    }
    steps.sort((a, b) => a.from - b.from);
    const own = { L: steps.filter((s) => s.foot === 'L'), R: steps.filter((s) => s.foot === 'R') }, first = { L: home('L', 0), R: home('R', 0) };

    const footAt = (f, t) => {
        let s = null;
        for (const q of own[f]) { if (q.from > t) break; s = q; }
        if (!s) return { ...first[f], y: 0, toe: 0, u: 1, s: null };
        if (t >= s.to) return { ...s.b, y: 0, toe: 0, u: 1, s };
        const u = (t - s.from) / (s.to - s.from), k = s.jump ? u : smooth(u * 1.05), yaw = s.a.yaw + nearTurn(0, s.b.yaw - s.a.yaw) * k, x = s.a.x + (s.b.x - s.a.x) * k, z = s.a.z + (s.b.z - s.a.z) * k;
        if (s.jump) return { x, z, yaw, y: heightOf(s.jump, t), toe: -0.5 * Math.sin(Math.PI * u), u, s };
        // Heel up behind first; a runner's folds up under him.
        const high = Math.sin(Math.PI * u ** (0.85 - 0.25 * s.quick)) * lift * (0.45 + 0.55 * s.hard) * (1 + 2.6 * s.quick);
        return { x, z, yaw, y: high, toe: s.hard * (u < 0.45 ? -(0.55 + 0.5 * s.quick) * Math.sin(Math.PI * u / 0.45) : 0.4 * Math.sin(Math.PI * (u - 0.45) / 0.55)), u, s };
    };

    const at = (t) => {
        const p = where(t), f = { L: footAt('L', t), R: footAt('R', t) }, feet = {}, ahead = {}, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), speed = pace(t);
        let up = 0, side = 0, quick = 0;
        for (const k of ['L', 'R']) {
            const d = [f[k].x - p.x, f[k].z - p.z], { u, s } = f[k];
            feet[k] = { at: [d[0], -f[k].y, d[1]], yaw: f[k].yaw, toe: f[k].toe };
            ahead[k] = d[0] * fx + d[1] * fz;
            if (!s || s.jump) continue;
            const wave = u < 1 ? Math.sin(Math.PI * u) : 0;
            quick = Math.max(quick, u < 1 ? s.quick : 0);
            if (u < 1 && s.quick < 0.5) { up += wave * s.hard; side = -SIDE[k] * wave * (0.5 + 0.5 * s.hard); }
            // It gives as it takes the weight.
            else if (u >= 1 && t - s.to < 0.18) up -= (0.5 + 1.1 * s.quick) * s.hard * Math.sin(Math.PI * (t - s.to) / 0.18);
        }
        // Between a runner's steps neither foot is down, and the body flies.
        const flying = f.L.u < 1 && f.R.u < 1 && !f.L.s.jump && !f.R.s.jump;
        if (flying) { const from = Math.max(f.L.s.from, f.R.s.from), to = Math.min(f.L.s.to, f.R.s.to); up += 1.5 * Math.sin(Math.PI * clamp((t - from) / (to - from || 1), 0, 1)); }
        let air = 0, squat = 0;
        for (const j of jumps) {
            air = Math.max(air, heightOf(j, t));
            squat = Math.max(squat, dip(t, j.at - 0.3, 0.3), 0.8 * dip(t, j.at + airOf(j), 0.36));
        }
        const swings = clamp((ahead.R - ahead.L) / (2 * stride), -1.2, 1.2), go = clamp(speed / runs, 0, 1.3), cx = Math.cos(p.yaw), cz = -Math.sin(p.yaw), s = side * sway;
        return {
            x: p.x, z: p.z, yaw: p.yaw, speed, running: quick, air, squat, feet,
            hips: { move: [s * cx, -rise * up - air + 34 * squat, s * cz], yaw: swings * 0.16, roll: 0.03 * side },
            chest: { yaw: -swings * (0.26 + 0.14 * quick), roll: -0.015 * side, pitch: lean * go * (1 + 1.8 * quick) + 0.3 * squat },
            arms: { L: swings, R: -swings },
        };
    };
    return { at, steps };
}

const GRAVITY = 1500;
const airOf = (j) => 2 * Math.sqrt(2 * (j.high || 50) / GRAVITY);
const heightOf = (j, t) => { const T = airOf(j), s = t - j.at; return s <= 0 || s >= T ? 0 : GRAVITY / 2 * s * (T - s); };
// Down, and quickly up again: before a jump, and after it.
const dip = (t, from, long) => { const u = (t - from) / long; return u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u ** 1.3); };
