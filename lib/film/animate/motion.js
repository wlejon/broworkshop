// motion.js — how a drawn thing gets from one place to another: it draws back a little, goes by an
// arc, comes a little too far, and settles.
//
//   const hand = track([[0, [12, 120, 10]], [1.2, [46, -70, 20], { time: 0.45, arc: [0, 0, 1] }]]);
//   hand(1.4);
//
// A track is a sum: each key adds what it changes, in its own time. So a move may be asked for before
// the last one is over, and nothing jumps; and what a track is at a time depends on nothing but the time.

const TAU = 2 * Math.PI;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
/** Up from 0 and down again over `long`, with no corner at either end. */
export const bump = (t, long) => (t <= 0 || t >= long ? 0 : Math.sin(Math.PI * t / long) ** 2);
/** 1 between two times, coming and going over `edge` seconds. */
export const during = (t, from, to, edge = 0.18) => smooth((t - from) / edge) * (1 - smooth((t - to + edge) / edge));

/**
 * How far a move has come, 0 to 1, `t` seconds after it was asked for: `time` until it is there, `wind`
 * how far back it goes first, `over` how far past, both as parts of the whole way.
 */
export function swing(t, { time = 0.45, wind = 0.08, over = 0.07 } = {}) {
    if (t <= 0) return 0;
    if (time <= 0) return 1;
    const s = t - time * Math.min(0.2, wind * 1.6), back = wind ? wind * bump(t, time * 0.42) : 0;
    if (s <= 0) return -back;
    // A weight on a spring, let go: how much it is damped says how far it overshoots.
    if (over < 0.004) { const w = 5.6 / time; return 1 - (1 + w * s) * Math.exp(-w * s) - back; }
    const l = Math.log(over), z = -l / Math.hypot(Math.PI, l), wd = Math.PI / time, w = wd / Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w * s) * (Math.cos(wd * s) + z * w / wd * Math.sin(wd * s)) - back;
}

/**
 * A value through keys, [time, value, how]: `how` is swing()'s, and `arc`, a way that a list of numbers
 * bows out on, in parts of how far it goes. The first key's value is there from the beginning.
 */
export function track(keys, usual = {}) {
    if (!keys.length) throw new Error('animate: a track has no keys');
    const list = keys.map(([t, v, how]) => ({ t, v, how: { ...usual, ...how } })).sort((a, b) => a.t - b.t), many = Array.isArray(list[0].v);
    const moves = list.slice(1).map((k, i) => {
        const a = list[i].v, by = many ? k.v.map((x, e) => x - a[e]) : k.v - a, far = many ? Math.hypot(...by) : 0;
        return { t: k.t, by, how: k.how, bow: many && k.how.arc ? k.how.arc.map((x) => x * far) : null };
    });
    return (t) => {
        const out = many ? [...list[0].v] : null;
        let one = many ? 0 : list[0].v;
        for (const m of moves) {
            if (t <= m.t) break;
            const u = swing(t - m.t, m.how);
            if (!many) { one += m.by * u; continue; }
            const b = m.bow ? bump(t - m.t, (m.how.time === undefined ? 0.45 : m.how.time) * 1.1) : 0;
            for (let e = 0; e < out.length; e++) out[e] += m.by[e] * u + (b ? m.bow[e] * b : 0);
        }
        return many ? out : one;
    };
}

/** Which of some keys, [time, value], holds at a time. */
export const held = (keys, t) => { let v = keys[0][1]; for (const k of keys) { if (k[0] > t) break; v = k[1]; } return v; };

/** The shorter way round from one angle to another, added to the first: 3 to -3 is 3 to 3.28. */
export const nearTurn = (from, to) => from + ((to - from + Math.PI) % TAU + TAU) % TAU - Math.PI;

/** How far something that starts, goes at an even pace and stops has come, 0 to 1; `ramp` is what part of the time each end takes. */
export function travel(u, ramp = 0.25) {
    u = clamp(u, 0, 1);
    const r = clamp(ramp, 0.001, 0.5), v = 1 / (1 - r);
    return u < r ? v * u * u / (2 * r) : u > 1 - r ? 1 - v * (1 - u) ** 2 / (2 * r) : v * (u - r / 2);
}
