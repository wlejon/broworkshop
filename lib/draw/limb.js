// limb.js — arms and legs for a figure: a paw goes to a place, holds what is there, and the elbow follows.
//
//   import { arm, leg, createHands } from '/lib/draw/limb.js';
//   const hands = createHands({
//       places: { hang: (t, s) => at('chest', [s * 70, 80, 10]), knob: () => [120, -210, 0], book: (t, s) => pageEdge(t, s) },
//       L: [[0, 'hang'], [2.1, 'knob', { over: 0.35 }], [3, 'hang']],            // from then on, there; `over` s to get there
//       R: [[0, 'hang'], [1.5, 'book', { hold: 1 }]],
//   });
//   const h = hands.at(t);                                     // { L: { at: [x, y, z], hold: 0..1, moving }, R }
//   pose.limbs = { ...arm({ shoulder, to: h.L.at, long: 104, toward: [1, 1, -0.4], hold: h.L.hold, names: ['armL', 'handL'] }) };
//   hands.lands;                                               // [{ hand: 'L', to: 'knob', at: 2.45 }]: to be heard
//
// All places are in the figure's own space, as figure.where() gives them. A place is a function
// of the time, so a hand that has hold of a thing goes with it: nothing is typed twice.
import { bend } from '/lib/draw/figure.js';

const ease = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), away = (a, b, r) => { const d = b.map((v, i) => v - a[i]), l = Math.hypot(...d) || 1; return d.map((v) => v / l * r); };

/**
 * A sleeve and its paw. `shoulder` and `to` are places; `long` the arm's length: what is further than
 * that is reached for and not got. `toward` is the way the elbow points; `thick` the radii at shoulder,
 * elbow and cuff. The paw is `size`, its thumb on the side `thumb` points to; `hold` 0 open to 1 shut round something.
 */
export function arm({ shoulder, to, long, toward = [0, 1, 0], thick = [19, 20, 19], size = 14, thumb = [0, -1, 0.4], hold = 0, names }) {
    const far = Math.hypot(...to.map((v, i) => v - shoulder[i])), reach = long * 0.985, hand = far > reach ? shoulder.map((v, i) => v + (to[i] - v) * reach / far) : to;
    const elbow = bend(shoulder, hand, toward, long), cuff = hand.map((v, i) => v - away(elbow, hand, size * 1.25)[i]), on = away(elbow, hand, 1), up = away([0, 0, 0], thumb, 1), open = 1 - hold;
    const tip = hand.map((v, i) => v + on[i] * size * (0.15 + 0.6 * open)), root = hand.map((v, i) => v - on[i] * size * 0.35 + up[i] * size * 0.55);
    return {
        [names[0]]: [[...shoulder, thick[0]], [...elbow, thick[1]], [...cuff, thick[2]]],
        [names[1]]: [[...cuff, size * 0.72], [...hand, size], [...tip, size * (0.8 + 0.14 * hold)], [...hand, size * 0.9], [...root, size * 0.5], [...root.map((v, i) => v + on[i] * size * (0.5 + 0.35 * open) + up[i] * size * (0.15 + 0.5 * open)), size * 0.36]],
    };
}

/** A leg and its foot, for a foot as walk.js gives it (`at` from the ground under the figure, `yaw`, `toe`). */
export function leg({ hip, foot, thick = [19, 16], shoe = 17, long = 26, high = 40, names }) {
    const [x, y, z] = foot.at, fx = Math.sin(foot.yaw), fz = Math.cos(foot.yaw), t = Math.sin(foot.toe ?? 0);
    return {
        [names[0]]: [[...hip, thick[0]], [x - fx * 6 * t, y - high, z - fz * 6 * t, thick[1]]],
        [names[1]]: [[x - fx * 12 * t, y - high - 2, z - fz * 12 * t, shoe * 1.06], [x - fx * 3, y - shoe + 10 * Math.min(0, t), z - fz * 3, shoe], [x + fx * long, y - shoe * 0.9 - long * t, z + fz * long, shoe * 0.92]],
    };
}

/** Which place each hand is at over time; see the head of this file. */
export function createHands({ places, ...moves }) {
    const list = Object.fromEntries(Object.entries(moves).map(([s, m]) => [s, m.map(([t, to, { over = 0.32, hold = 0, arc = 0 } = {}]) => {
        if (!places[to]) throw new Error(`no place '${to}' for a hand: ${Object.keys(places).join(', ')}`);
        return { t, to, over, hold, arc };
    })]));
    const side = { L: 1, R: -1 };
    const at = (t) => Object.fromEntries(Object.entries(list).map(([s, m]) => {
        let where = places[m[0].to](t, side[s]), hold = m[0].hold, moving = 0;
        for (let i = 1; i < m.length && m[i].t <= t; i++) {
            const q = m[i], u = (t - q.t) / q.over, k = u >= 1 ? 1 : ease(u);
            where = mix(where, places[q.to](t, side[s]), k);
            // (Lifted on its way, as a hand goes over things and not through them.)
            if (u < 1) { where = [where[0], where[1] - q.arc * Math.sin(Math.PI * k), where[2]]; moving = 1 - Math.abs(2 * u - 1); }
            hold += (q.hold - hold) * ease((u - 0.7) / 0.3);
        }
        return [s, { at: where, hold, moving }];
    }));
    const lands = Object.entries(list).flatMap(([hand, m]) => m.slice(1).map((q) => ({ hand, to: q.to, at: q.t + q.over }))).sort((a, b) => a.at - b.at);
    return { at, lands };
}
