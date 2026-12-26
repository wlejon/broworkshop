// gait.js — a whole body that walks, carried by its legs: so that somebody can be known by how they go.
//
//   import { createGait } from '/lib/draw/gait.js';
//   const old = createGait({ where: (t) => ({ x: 60 * t, z: 0, yaw: 1.5 }), until: 9,
//       body: { leg: 190, trunk: 130, arm: 140 }, stride: 60, stoop: 0.6, knee: 0.06, lift: 5, stick: { hand: 'L', long: 200 } });
//   const g = old.at(1.2);
//   g.points.kneeL;                                  // [x, y, z]: from the ground under the body, y down, as figure.js has it
//   g.pose.hips;                                     // { move, yaw, pitch, roll } for joints at [0, 0, 0]: hips, chest and head
//   old.steps;                                       // as walk.js: when each foot comes down, and how hard; old.taps, the stick's
//   const belly = old.loose({ hz: 2.6, damp: 0.25 }); belly(1.2);   // [x, y, z]: how far a thing that hangs loose is behind the hips
//
// The feet are walk.js's and so are the words for them (stride, quick, apart, lift, swing, uneven, reach,
// skip). A foot lands on its heel, lies flat, and leaves over its ball. The hips are as high as the leg
// under them lets them be: that is what makes a body rise over each step and come down on the next,
// and off the ground it falls as things do. Knees and elbows follow. Lengths are the figure's own.
//
// What makes one walk another (radians unless said):
//   strike, push   how far the toe is up as it lands, the heel as it leaves: 0 shuffles
//   knee, give     how much of the leg's length is kept bent, and how much more it gives as the weight comes on
//   surge          0 to 1: 0 glides on evenly; more goes from foot to foot and all but stops between
//   sway, list     how far over the standing foot the hips go (1 quite), and how the other side drops
//   rock, twist    how the trunk leans over the standing foot, and the shoulders turn against the hips
//   lean, stoop    how the back slopes, and how much more its upper half does; `poke` the neck, `look` the face down
//   arms           { swing, bend, wide, rest, late }: how far they go, the elbow, out from the side, where they hang, s behind
//   hands          { L: (points, t) => [x, y, z] }: a hand that is somewhere: in a pocket, round a strap
//   stick          { hand, long, out, ahead }: a stick that goes with the other side's foot
//   weight         how hard it is pulled down when off the ground, in lengths per s²
import { bend } from '/lib/draw/figure.js';
import { createWalk } from '/lib/draw/walk.js';

const HZ = 120, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); }, mix = (a, b, k) => a + (b - a) * k;
const blur = (list, s) => { const r = Math.ceil(s * HZ * 2.5), w = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-0.5 * ((i - r) / (s * HZ)) ** 2)), sum = w.reduce((a, b) => a + b, 0); return Float64Array.from(list, (_, i) => { let v = 0; for (let k = -r; k <= r; k++) v += w[k + r] * list[clamp(i + k, 0, list.length - 1)]; return v / sum; }); };
export const SIDE = { L: 1, R: -1 }, FEET = ['L', 'R'];
/** Forward and to the left, each [x, z], for somebody who faces `yaw`. */
export const frame = (yaw) => [[Math.sin(yaw), Math.cos(yaw)], [Math.cos(yaw), -Math.sin(yaw)]];
/** The ankle of a foot of body `B` that stands at x, z with its toe `a` up: it turns about its heel or its ball. */
export const ankleAt = (B, x, z, yaw, a) => { const c = Math.cos(a), s = Math.sin(a), [f] = frame(yaw), [along, up] = a > 0 ? [-B.heel + B.heel * c - B.ankle * s, B.heel * s + B.ankle * c] : [B.ball - B.ball * c - B.ankle * s, -B.ball * s + B.ankle * c]; return [x + f[0] * along, -up, z + f[1] * along]; };
/** A leg from its hip to a foot { ankle, x, z, yaw, toe, stands }: { ankle, knee, heel, ball, toe }. `out` [x, z] is a little to its side. */
export function footPoints(B, hip, q, out) {
    let { ankle, toe } = q; const most = B.leg * 0.997, far = () => Math.hypot(...ankle.map((v, e) => v - hip[e])), d = far();
    // Too far to reach: a foot in the air comes nearer, one on the ground goes up on its ball.
    if (d > most && q.stands) while (far() > most && toe > -1.1) { toe -= 0.04; ankle = ankleAt(B, q.x, q.z, q.yaw, toe); }
    else if (d > most) ankle = hip.map((v, e) => v + (ankle[e] - v) * most / d);
    const [f] = frame(q.yaw), c = Math.cos(toe), s = Math.sin(toe), of = (a, b) => [ankle[0] + f[0] * (a * c - b * s), ankle[1] - (a * s + b * c), ankle[2] + f[1] * (a * c - b * s)], ball = of(B.ball, -B.ankle);
    // (The toes stay down as the heel comes up.)
    const k = toe < 0 ? toe * (q.stands ? 0.12 : 0.6) : toe, long = B.toe - B.ball;
    return { ankle, knee: bend(hip, ankle, [f[0] + 0.1 * out[0], 0, f[1] + 0.1 * out[1]], B.leg), heel: of(-B.heel, -B.ankle), ball, toe: [ball[0] + f[0] * long * Math.cos(k), ball[1] - long * Math.sin(k), ball[2] + f[1] * long * Math.cos(k)] };
}

export function createGait({ where, until, body = {}, apart = 16, stride = 90, strike = 0.35, push = 0.7, knee = 0.015, give = 0.02, surge = 0.15, sway = 0.5, list = 0.05, rock = 0.02, twist = 0.2, lean = 0.04, stoop = 0.05, poke = 0.15, look = 0, arms = {}, hands = {}, stick = null, weight = null, lift = 14, ...how }) {
    const B = { leg: 200, trunk: 135, neck: 44, hips: 18, shoulders: 34, arm: 150, ankle: 14, heel: 14, ball: 28, toe: 42, drop: 0.13, ...body }, A = { swing: 0.4, bend: 0.25, wide: 0.08, rest: 0, late: 0.04, ...arms };
    const walk = createWalk({ where, until, apart, stride, lift, ...how }), steps = walk.steps, own = { L: steps.filter((s) => s.foot === 'L'), R: steps.filter((s) => s.foot === 'R') };
    const pull = weight ?? 5.4 * (B.leg + B.trunk + B.neck);
    const ankleOf = (p, a) => ankleAt(B, p.x, p.z, p.yaw, a);
    /** Where a foot is: its ankle in the place walked in, its yaw and toe, whether it stands, and since when. */
    const footAt = (f, t) => {
        const mine = own[f]; let i = -1; while (i + 1 < mine.length && mine[i + 1].from <= t) i++;
        const s = mine[i], next = mine[i + 1];
        if (s && t < s.to) {
            const u = (t - s.from) / (s.to - s.from), k = ease(u), a = -push * s.hard, b = strike * s.hard, from = ankleOf(s.a, a), to = ankleOf(s.b, b), yaw = s.a.yaw + Math.atan2(Math.sin(s.b.yaw - s.a.yaw), Math.cos(s.b.yaw - s.a.yaw)) * k;
            return { ankle: [mix(from[0], to[0], k), mix(from[1], to[1], k) - lift * (0.4 + 0.6 * s.hard) * Math.sin(Math.PI * u ** 0.8), mix(from[2], to[2], k)], flat: [mix(s.a.x, s.b.x, k), mix(s.a.z, s.b.z, k)], yaw, toe: mix(a, b, ease((u - 0.05) / 0.8)), stands: false };
        }
        const p = s ? s.b : next ? next.a : walk.at(0) && home0(f), land = s ? s.to : -9, off = next ? next.from : 1e9, rise = Math.min((off - land) * 0.42, 0.28);
        const a = (s ? strike * s.hard * (1 - ease((t - land) / 0.11)) : 0) - (next ? push * next.hard * ease((t - off + rise) / rise) : 0);
        return { ankle: ankleOf(p, a), flat: [p.x, p.z], yaw: p.yaw, toe: a, stands: true, land, off, hard: s ? s.hard : 0 };
    };
    const home0 = (f) => { const p = where(0), [, s] = frame(p.yaw); return { x: p.x + SIDE[f] * apart * s[0], z: p.z + SIDE[f] * apart * s[1], yaw: p.yaw }; };

    // Walked through once: where the hips are over the feet, before anything is asked.
    const n = Math.ceil(until * HZ) + 2, on = new Float64Array(n), over = new Float64Array(n), lag = new Float64Array(n), high = new Float64Array(n), feet = [];
    let stood = 0;
    for (let i = 0; i < n; i++) {
        const t = i / HZ, p = where(t), [f, s] = frame(p.yaw), both = { L: footAt('L', t), R: footAt('R', t) }, rel = FEET.map((k) => { const d = [both[k].flat[0] - p.x, both[k].flat[1] - p.z]; return [d[0] * f[0] + d[1] * f[1], d[0] * s[0] + d[1] * s[1]]; });
        feet.push(both); on[i] = surge * (rel[0][0] + rel[1][0]) / 2; lag[i] = clamp((rel[1][0] - rel[0][0]) / (2 * stride), -1, 1);
        const [l, r] = FEET.map((k) => both[k]);
        // The weight goes over to the foot that came down last.
        if (l.stands && r.stands) { const [a, b, sign] = l.land > r.land ? [r, l, 1] : [l, r, -1]; stood = b.land < 0 ? 0 : sign * mix(-1, 1, ease((t - b.land) / Math.max(0.08, Math.min(0.4, a.off - b.land)))); if (a.off - t > 0.5) stood *= Math.max(0, 1 - (t - b.land - 0.3) * 2) * (t - b.land > 0.3 ? 1 : 1); } else if (l.stands !== r.stands) stood = l.stands ? 1 : -1;
        over[i] = stood;
    }
    const along = blur(on, 0.035), side = blur(over, 0.065), turn = blur(lag, 0.02);
    const hipOf = (i, f, h) => { const p = where(i / HZ), [fw, sd] = frame(p.yaw + 0.14 * turn[i] * 1.2), [f0, s0] = frame(p.yaw), k = SIDE[f] * B.hips, m = sway * side[i] * apart; return [p.x + f0[0] * along[i] + s0[0] * m + sd[0] * k, h, p.z + f0[1] * along[i] + s0[1] * m + sd[1] * k, fw]; };
    let gone = -1;
    for (let i = 0; i < n; i++) {
        const t = i / HZ; let h = Infinity;
        for (const f of FEET) { const q = feet[i][f]; if (!q.stands) continue; const [x, , z] = hipOf(i, f, 0), u = clamp((t - q.land) / Math.min(0.3, 0.75 * (q.off - q.land))), L = B.leg * (1 - knee - give * (0.4 + 0.6 * q.hard) * (q.land < 0 ? 0 : Math.sin(Math.PI * u ** 0.7) ** 2)), flat = Math.hypot(q.ankle[0] - x, q.ankle[2] - z); h = Math.min(h, -q.ankle[1] + Math.sqrt(Math.max((L * 0.6) ** 2, L * L - flat * flat))); }
        if (h < Infinity) { if (gone >= 0) { const T = (i - gone) / HZ; for (let k = gone + 1; k < i; k++) { const a = (k - gone) / HZ; high[k] = mix(high[gone], h, a / T) + 0.5 * pull * a * (T - a); } } gone = -1; high[i] = h; } else { if (gone < 0) gone = i - 1; high[i] = high[Math.max(0, gone)]; }
    }
    // Smoothed, and then no higher than a leg that stands is long.
    const up = blur(blur(high, 0.022).map((h, i) => { for (const f of FEET) { const q = feet[i][f]; if (!q.stands) continue; const [x, , z] = hipOf(i, f, 0), flat = Math.hypot(q.ankle[0] - x, q.ankle[2] - z); h = Math.min(h, -q.ankle[1] + Math.sqrt(Math.max((B.leg * 0.6) ** 2, B.leg * B.leg - flat * flat))); } return h; }), 0.018);
    const read = (list, t) => { const x = clamp(t * HZ, 0, n - 1.001), i = Math.floor(x); return mix(list[i], list[i + 1], x - i); };

    // A stick: its tip is set down with the foot of the other side, and stays there.
    const taps = [], tipOff = stick && { out: 20, ahead: 30, long: 0.95 * B.leg, hand: 'L', ...stick };
    if (stick) {
        const S = SIDE[tipOff.hand], spot = (t) => { const p = where(t), [f, s] = frame(p.yaw); return [p.x + f[0] * tipOff.ahead + S * s[0] * (apart + tipOff.out), 0, p.z + f[1] * tipOff.ahead + S * s[1] * (apart + tipOff.out)]; };
        let a = spot(0); for (const s of own[tipOff.hand === 'L' ? 'R' : 'L']) { const b = spot(s.to + 0.12); taps.push({ from: s.from, to: s.to - 0.04, a, b, hard: s.hard }); a = b; }
        taps.first = spot(0);
    }
    const tipAt = (t) => { let q = null; for (const s of taps) if (s.from <= t) q = s; if (!q) return taps.first; const u = clamp((t - q.from) / (q.to - q.from)), k = ease(u); return [mix(q.a[0], q.b[0], k), -0.09 * tipOff.long * Math.sin(Math.PI * u) * q.hard, mix(q.a[2], q.b[2], k)]; };

    function at(t) {
        const p = where(t), i = clamp(t * HZ, 0, n - 1.001), [F, S] = frame(p.yaw), swing = read(turn, t), over = read(side, t), h = read(up, t), points = {}, hipYaw = p.yaw + 0.168 * swing;
        const from = (base, a, b, c) => [base[0] + F[0] * a + S[0] * c, base[1] - b, base[2] + F[1] * a + S[1] * c], way = (pitch, roll, long) => [Math.sin(pitch) * long, Math.cos(pitch) * Math.cos(roll) * long, Math.sin(roll) * long];
        const pelvis = from([0, 0, 0], read(along, t), h, sway * over * apart), roll = -list * over, tip = rock * over, slope = [lean + 0.1 * stoop, lean + stoop];
        const [, hs] = frame(hipYaw); points.pelvis = pelvis;
        points.chest = from(pelvis, ...way(slope[0], tip, B.trunk * 0.52)); points.neck = from(points.chest, ...way(slope[1], tip, B.trunk * 0.48)); points.head = from(points.neck, ...way(slope[1] + poke, tip * 0.4, B.neck));
        const chestYaw = p.yaw - twist * swing, [, cs] = frame(chestYaw), low = from(points.neck, ...way(slope[1], tip, -B.drop * B.trunk)), late = read(turn, t - A.late);
        const tipNow = stick ? tipAt(t) : null;
        for (const f of FEET) {
            const s = SIDE[f], q = footAt(f, t), hip = [pelvis[0] + s * hs[0] * B.hips, pelvis[1] + s * roll * B.hips, pelvis[2] + s * hs[1] * B.hips];
            points['hip' + f] = hip;
            for (const [k, v] of Object.entries(footPoints(B, hip, { ...q, ankle: [q.ankle[0] - p.x, q.ankle[1], q.ankle[2] - p.z], x: q.flat[0] - p.x, z: q.flat[1] - p.z }, [s * S[0], s * S[1]]))) points[k + f] = v;
            const shoulder = [low[0] + s * cs[0] * B.shoulders, low[1] + s * tip * B.shoulders, low[2] + s * cs[1] * B.shoulders], a = A.rest + s * A.swing * late, b = a + A.bend + 0.8 * Math.max(0, s * A.swing * late), half = B.arm / 2; points['shoulder' + f] = shoulder;
            points['elbow' + f] = from(shoulder, half * Math.sin(a), -half * Math.cos(a), s * half * A.wide); points['hand' + f] = from(points['elbow' + f], half * Math.sin(b), -half * Math.cos(b), s * half * A.wide * 0.3);
        }
        const reach = (f, to) => { const a = points['shoulder' + f], d = Math.hypot(...to.map((v, e) => v - a[e])), most = B.arm * 0.99, hand = d > most ? a.map((v, e) => v + (to[e] - v) * most / d) : to; points['elbow' + f] = bend(a, hand, [-F[0] + SIDE[f] * S[0] * 0.5, 0.15, -F[1] + SIDE[f] * S[1] * 0.5], B.arm); points['hand' + f] = hand; };
        if (stick) {
            const f = tipOff.hand, end = [tipNow[0] - p.x, tipNow[1], tipNow[2] - p.z], hold = from(points['shoulder' + f], tipOff.ahead * 0.75, 0, SIDE[f] * 6), flat = Math.hypot(hold[0] - end[0], hold[2] - end[2]);
            points.tip = end; reach(f, [hold[0], end[1] - Math.sqrt(Math.max(0, tipOff.long ** 2 - flat ** 2)), hold[2]]);
        }
        for (const f of FEET) if (hands[f]) { const to = hands[f](points, t); if (to) reach(f, to); }
        return {
            x: p.x, z: p.z, yaw: p.yaw, points, swing, over, stands: { L: footAt('L', t).stands, R: footAt('R', t).stands },
            pose: { hips: { move: pelvis, yaw: hipYaw, pitch: slope[0] * 0.6, roll }, chest: { move: points.chest, yaw: chestYaw, pitch: slope[1], roll: tip }, head: { move: points.head, yaw: p.yaw, pitch: look, roll: tip * 0.4 } },
        };
    }

    /** A thing on a spring that the hips carry along: `hz` how quick it swings, `damp` 1 not at all. Gives [x, y, z] it is off by at a time. */
    function loose({ hz = 3, damp = 0.25 } = {}) {
        const w = 2 * Math.PI * hz, out = [0, 1, 2].map(() => new Float64Array(n)), put = (i) => { const p = where(i / HZ), [F, S] = frame(p.yaw), m = sway * side[i] * apart; return [p.x + F[0] * along[i] + S[0] * m, -up[i], p.z + F[1] * along[i] + S[1] * m]; };
        const x = [0, 0, 0], v = [0, 0, 0]; let a = put(0), b = put(0);
        for (let i = 0; i < n; i++) { const c = put(Math.min(n - 1, i + 1)); for (let e = 0; e < 3; e++) { const push = (c[e] - 2 * b[e] + a[e]) * HZ * HZ; v[e] += (-w * w * x[e] - 2 * damp * w * v[e] - push) / HZ; x[e] += v[e] / HZ; out[e][i] = x[e]; } a = b; b = c; }
        return (t) => out.map((list) => read(list, t));
    }
    return { at, steps, taps, loose, body: B };
}
