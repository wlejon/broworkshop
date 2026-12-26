// stance.js — a body put in a pose and left there: for a picture, where gait.js and dance.js are for time.
//
//   import { createStance, seen } from '/lib/draw/stance.js';
//   const tam = createStance({ leg: 200, trunk: 135, arm: 150 });
//   const g = tam({ at: [40, 10], yaw: 0.3, sits: 88, stoop: 0.3, looks: [300, -200, 90],
//       hands: { L: { to: [120, -140, 60] }, R: 'lap' }, feet: { L: [20, 120], R: [18, 90, { toe: 0.3 }] } });
//   const v = seen(g, turn);                     // as somebody sees it who stands `turn` radians round from the front
//   figure.draw(ctx, { ...v.pose, limbs: bones(v, SIZE), layers: layersOf(v) }, { x, y, scale });
//
// g is what gait.js gives, { points, pose, yaw }, from the ground under `at`; person.js puts clothes on it.
// Lengths are the figure's, y down; a yaw of 0 faces +z and grows to +x, as everywhere in lib/draw.
//
//   sits     how high the seat is, or null: it stands, as high as its feet let it
//   back     how far the hips are behind `at` (sitting, `at` is where the hips are)
//   lean     the whole back forward, `stoop` its upper half more, `side` over to its left, `twist` the shoulders round, radians
//   shift    which foot it stands on: 1 all on its left, -1 all on its right, 0 on both. The hips go over that foot, the other
//            side of them drops, and the knee there comes loose
//   shrug    how far the shoulders are up, in lengths
//   sink     how much lower it stands than it could, 0 to 1: bent knees
//   looks    a place it looks at, or `turn`, `nod` and `tilt` of the head; the head goes `much` of the way (0.8), the eyes the rest
//   feet     { L, R }: [out to its side, ahead, { yaw, toe, up }], from `at`
//   hands    { L, R }: a name of HANDS, { at: [out, up, ahead] } in arm's lengths from the shoulder, or { to: [x, y, z] }, a
//            place in the world; `elbow` the way that points; `fingers` the way they do, else they go on as the forearm does
import { SIDE, FEET, ankleAt, footPoints, frame } from '/lib/draw/gait.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sub = (a, b) => a.map((v, i) => v - b[i]), len = (v) => Math.hypot(...v);

export const HANDS = {
    hang: { at: [0.1, -0.96, 0.08], elbow: [0.4, 0, -1] }, lap: { at: [-0.16, -0.68, 0.46], elbow: [0.45, -0.6, -1] }, knee: { at: [0.02, -0.6, 0.7], elbow: [0.5, -1, -0.4] },
    chest: { at: [-0.26, -0.3, 0.32], elbow: [1, -0.8, 0] }, pocket: { at: [0.14, -0.72, 0.1], elbow: [1, 0, -0.8] }, up: { at: [0.3, 0.88, 0.2], elbow: [1, 0, -0.2] }, brow: { at: [-0.12, 0.42, 0.42], elbow: [1, -0.4, 0.2] },
    ahead: { at: [0, -0.05, 0.9], elbow: [0.6, -1, 0] }, seat: { at: [0.3, -0.86, -0.1], elbow: [0.6, 0, -1] },
};

/** The joint between two places, `long` in all, on the side `pole` points to. */
export function joint(a, b, pole, long) {
    const d = sub(b, a), r = len(d) || 1, u = d.map((v) => v / r), dot = u.reduce((s, v, i) => s + v * pole[i], 0), off = pole.map((v, i) => v - dot * u[i]), l = len(off) || 1, out = Math.sqrt(Math.max(0, long * long - r * r)) / 2;
    return a.map((v, i) => v + d[i] / 2 + off[i] / l * out);
}

export function createStance(body = {}) {
    const B = { leg: 200, trunk: 135, neck: 44, hips: 18, shoulders: 34, arm: 150, ankle: 14, heel: 14, ball: 28, toe: 42, hand: 12, thigh: 20, drop: 0.13, ...body };   // `thigh` how far the hips are over the seat, `drop` the shoulders below the neck, in trunks
    return ({ at: [X, Z] = [0, 0], yaw = 0, sits = null, back = 0, lean = 0.04, stoop = 0.06, side = 0, twist = 0, shift = 0, shrug = 0, sink = 0, looks = null, turn = 0, nod = 0, tilt = 0, much = 0.8, poke = 0.12, feet = {}, hands = {} } = {}) => {
        const [F, S] = frame(yaw), from = (p, ahead, up, out) => [p[0] + F[0] * ahead + S[0] * out, p[1] - up, p[2] + F[1] * ahead + S[1] * out], points = {};
        const put = Object.fromEntries(FEET.map((f) => { const [out, ahead, { yaw: y = 0.16, toe = 0, up = 0 } = {}] = feet[f] ?? [sits === null ? 16 : 20, sits === null ? 0 : B.leg * 0.47], p = from([0, 0, 0], ahead, 0, SIDE[f] * out), q = { x: p[0], z: p[2], yaw: yaw + SIDE[f] * y, toe, stands: up === 0 }, ankle = ankleAt(B, q.x, q.z, q.yaw, toe); ankle[1] -= up; return [f, { ...q, ankle }]; }));
        // Standing, the hips are over the feet and no higher than the shorter leg lets them be; in the air, neither leg is stretched past its foot.
        const on = sits === null ? clamp(shift, -1, 1) : 0, over = 0.5 + 0.4 * on, drop = 0.13 * on;
        const mid = sits === null ? [put.L.x * over + put.R.x * (1 - over), 0, put.L.z * over + put.R.z * (1 - over)] : [0, 0, 0], hipAt = (h) => from([mid[0], 0, mid[2]], -back, h, 0);
        let high = sits === null ? Infinity : sits + B.thigh; const base = hipAt(0);
        if (sits === null) for (const f of FEET) { const q = put[f]; if (!q.stands && (put.L.stands || put.R.stands)) continue; const hx = base[0] + SIDE[f] * S[0] * B.hips, hz = base[2] + SIDE[f] * S[1] * B.hips, flat = Math.hypot(q.ankle[0] - hx, q.ankle[2] - hz), L = B.leg * (0.99 - 0.42 * sink); high = Math.min(high, -q.ankle[1] - SIDE[f] * Math.sin(drop) * B.hips + Math.sqrt(Math.max((B.leg * 0.4) ** 2, L * L - flat * flat))); }
        const pelvis = hipAt(high), go = (p, pitch, over, long) => from(p, Math.sin(pitch) * long, Math.cos(pitch) * Math.cos(over) * long, Math.sin(over) * long);
        points.pelvis = pelvis; points.chest = go(pelvis, lean, side, B.trunk * 0.52); points.neck = go(points.chest, lean + stoop, side * 1.1, B.trunk * 0.48);
        const chestYaw = yaw + twist, [cF, cS] = frame(chestYaw), low = go(points.neck, lean + stoop + Math.PI, side, B.trunk * B.drop);
        points.head = go(points.neck, lean + stoop + poke, side * 0.5 + tilt * 0.4, B.neck);
        for (const f of FEET) {
            const s = SIDE[f], hip = [pelvis[0] + s * S[0] * B.hips, pelvis[1] - s * Math.sin(drop) * B.hips, pelvis[2] + s * S[1] * B.hips]; points['hip' + f] = hip;
            for (const [k, v] of Object.entries(footPoints(B, hip, put[f], [s * S[0], s * S[1]]))) points[k + f] = v;
            // (A knee that is sat with points up as well as ahead.)
            const a = points['ankle' + f]; points['knee' + f] = joint(hip, a, [F[0] + S[0] * s * 0.12, sits === null ? 0 : -1, F[1] + S[1] * s * 0.12], B.leg);
            const shoulder = [low[0] + s * cS[0] * B.shoulders, low[1] - shrug + s * side * B.shoulders * 0.8, low[2] + s * cS[1] * B.shoulders]; points['shoulder' + f] = shoulder;
            const h = typeof (hands[f] ?? 'hang') === 'string' ? HANDS[hands[f] ?? 'hang'] : hands[f]; if (!h) throw new Error(`stance: no hands '${hands[f]}'; there are ${Object.keys(HANDS).join(', ')}`);
            const way = ([out, up, ahead]) => [cS[0] * s * out + cF[0] * ahead, -up, cS[1] * s * out + cF[1] * ahead], A = B.arm;
            let to = h.to ? [h.to[0] - X, h.to[1], h.to[2] - Z] : way(h.at).map((v, i) => shoulder[i] + v * A); const d = len(sub(to, shoulder)) || 1, r = clamp(d, A * 0.2, A * 0.985); to = shoulder.map((v, i) => v + (to[i] - v) * r / d);
            const elbow = joint(shoulder, to, way(h.elbow ?? [0.6, -0.5, -0.8]), A); points['elbow' + f] = elbow; points['hand' + f] = to;
            if (h.fingers) { const q = way(h.fingers), l = len(q) || 1; points['fingers' + f] = to.map((v, i) => v + q[i] / l * B.hand); }
        }
        // The head goes most of the way to what is looked at, and the eyes the rest.
        let eyes = [0, 0];
        if (looks) { const d = [looks[0] - X - points.head[0], looks[1] - points.head[1], looks[2] - Z - points.head[2]], a = Math.atan2(d[0], d[2]) - yaw, w = Math.atan2(Math.sin(a), Math.cos(a)), p = Math.atan2(d[1], Math.hypot(d[0], d[2])), most = 1.35 + Math.abs(twist); turn = clamp(w * much, -most, most); nod = clamp(p * much, -0.95, 0.7); eyes = [clamp((w - turn) / 0.5, -1, 1), clamp((p - nod) / 0.5, -1, 1)]; }
        const roll = side * 0.8;
        return { x: X, z: Z, yaw, eyes, points, pose: { hips: { move: pelvis, yaw, pitch: lean * 0.5, roll: -drop }, chest: { move: points.chest, yaw: chestYaw, pitch: lean + stoop * 0.7, roll }, head: { move: points.head, yaw: yaw + turn, pitch: nod, roll: roll * 0.4 + tilt } } };
    };
}

/** The same body from `turn` radians round: whoever looks stands at that yaw from it. */
export function seen(g, turn) {
    const c = Math.cos(turn), s = Math.sin(turn), by = ([x, y, z]) => [x * c - z * s, y, x * s + z * c];
    return { ...g, yaw: g.yaw - turn, points: Object.fromEntries(Object.entries(g.points).map(([k, p]) => [k, by(p)])), pose: Object.fromEntries(Object.entries(g.pose).map(([k, j]) => [k, { ...j, move: by(j.move), yaw: j.yaw - turn }])) };
}
