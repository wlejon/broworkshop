// dance.js — a whole body that dances: its steps are written down in beats, and its weight goes with them.
//
//   import { createDance, mirror } from '/lib/draw/dance.js';
//   const side = { beats: 4,
//       feet: [[0, 'L', [60, 0]], [1, 'R', [30, 0], { weight: 0 }], [2, 'R', [-30, 0]], [3, 'L', [0, 0], { weight: 0 }]],
//       body: [[0, { hip: 14, level: 0.2 }, 'hit'], [2, { hip: -14 }, 'hit']],
//       arms: { L: [[0, 'hang'], [3, 'up', 'hit']], R: [[0, 'hang']] } };
//   const d = createDance({ beat: (b) => b * 0.5, body: { leg: 190, trunk: 130 }, phrases: [side, mirror(side), side] });
//   const g = d.at(1.2);          // { points, pose, yaw, stands, weight }: as gait.js has them, but in the place danced in
//   d.lands;                      // [{ at, beat, foot, x, z, hard, how }]: each foot that comes down, to be heard
//
// `beat` says when a beat is, in seconds: a band's own time may be handed in, swing and all. A phrase is
// written from where the last one ended: places are [side, ahead] from its spot, side to the dancer's left, and
// yaws from the way it faced. Its `to` { at: [side, ahead], turn } is where that leaves the dancer (nowhere else, if it is
// not said). mirror(phrase) is the same to the other side: an answer. Times are when things ARRIVE: a foot is down, a hand is there, on that beat.
//
// feet: [beat, foot, place, { ... }]. `weight` is how much of the body it takes: 1 (a step), 0 (a touch),
//   0.5 (both). `over` the beats it is in the air (0.5), `lift` how high it goes, `yaw` where its toe points, `up` how high it is
//   held (a kick: it hangs there till its next line), `tip` how it rests, radians, + on its heel, - on its toe; `slide` along the
//   floor; `hard` 0 to 2 how it comes down. No place: it stays, and only turns on its ball, tips, or takes the weight;
//   with `lift` that is a hop. Where neither foot is down the body flies, crouches before that and is caught after.
// body: [beat, { ... }, how]. What is not said stays as it was:
//   level   0 stands, 1 sits nearly on the floor          hip, ahead   the hips pushed to the left and forward; the chest goes the other way
//   face    turned from where the feet point              twist        the shoulders from the hips
//   lean, side   the back forward, and over to the left   shrug        { L, R } shoulders up
//   nod, turn, tilt   the head down, round, and over      groove       how much it goes down with every beat, 1 as made
// arms: { L: [[beat, pose, how]], R }. A pose is a name of POSES, or { at: [out, up, ahead] } from the shoulder in arm's
//   lengths, `elbow` the way that points; or { on: 'pelvis' | 'chest' | 'head' | any point, at: [left, up, ahead] } in the figure's lengths.
//
// how is how a thing gets there: 'hit' (sharp, past it and back), 'move', 'swing' (loose), 'melt' (slow, no
// arrival to be seen), 'hang' (only its weight), or { quick, loose } itself. Nothing in here goes from one pose to
// another by a curve: the hips, the chest after them, the head, elbows and at the last the hands are each drawn there as by a
// spring, set off early enough. The weight is that of an upside down pendulum: a body has to
// be falling toward a foot before it can step on it, and so it does, by as much as balance asks for.
import { waver } from '/lib/draw/line.js';
import { FEET, SIDE, ankleAt, footPoints, frame } from '/lib/draw/gait.js';

const HZ = 120, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); }, mix = (a, b, k) => a + (b - a) * k;
const HOW = { hit: { quick: 25, loose: 0.5 }, move: { quick: 14, loose: 0.3 }, swing: { quick: 8.5, loose: 0.55 }, melt: { quick: 6, loose: 0 }, hang: { quick: 5, loose: 0.75 } };
const howOf = (h = 'move') => { const q = typeof h === 'string' ? HOW[h] : h; if (!q) throw new Error(`dance: no way to move '${h}'; there are ${Object.keys(HOW).join(', ')}`); return { quick: q.quick, damp: 1 - q.loose }; };
/** How long a spring takes to be there for the first time. */
const arrive = ({ quick, damp }) => (damp < 0.95 ? (Math.PI - Math.acos(damp)) / (quick * Math.sqrt(1 - damp * damp)) : 4 / quick);

/** Arms by name: { at: [out, up, ahead] of its length from the shoulder } or { on, at }, for the left one and the right one alike. */
export const POSES = {
    hang: { at: [0.1, -0.97, 0.08], elbow: [0.5, 0, -1] },
    low: { at: [0.42, -0.8, 0.2], elbow: [0.8, 0, -1] },
    wide: { at: [0.92, 0.02, 0.2], elbow: [0, -1, -0.5] },
    up: { at: [0.42, 0.86, 0.12], elbow: [1, 0, -0.2] },
    ahead: { at: [0.05, 0.02, 0.9], elbow: [0.6, -1, 0] },
    ready: { at: [0.16, -0.24, 0.52], elbow: [0.6, -0.6, -0.8] },
    across: { at: [-0.5, -0.16, 0.42], elbow: [0.8, 0, 0.3] },
    back: { at: [0.34, -0.72, -0.5], elbow: [0.4, 0, -1] },
    hips: { on: 'pelvis', at: [46, 16, 6], elbow: [1, 0, -0.5] },
    clap: { on: 'chest', at: [4, 12, 62], elbow: [1, -0.5, 0] },
};

/** A phrase to the other side. */
export function mirror(p) {
    const other = { L: 'R', R: 'L' }, flip = ([s, a]) => [-s, a], SIDED = ['hip', 'face', 'twist', 'side', 'turn', 'tilt'];
    return {
        ...p, to: p.to && { ...p.to, at: p.to.at && flip(p.to.at), turn: -(p.to.turn ?? 0) },
        feet: (p.feet ?? []).map(([b, f, at, how]) => [b, other[f], at ? flip(at) : at, how && { ...how, ...(how.yaw !== undefined ? { yaw: -how.yaw } : {}) }]),
        body: (p.body ?? []).map(([b, v, how]) => [b, Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'shrug' ? { L: x.R ?? 0, R: x.L ?? 0 } : SIDED.includes(k) ? -x : x])), how]),
        arms: Object.fromEntries(Object.keys(other).map((f) => [f, (p.arms?.[other[f]] ?? []).map(([b, pose, how]) => [b, pose.on ? { ...pose, on: pose.on.replace(/[LR]$/, (c) => other[c]) } : pose, how])])),
    };
}

const CHANNELS = { level: 0, hip: 0, ahead: 0, face: 0, twist: 0, lean: 0, side: 0, shrugL: 0, shrugR: 0, nod: 0, turn: 0, tilt: 0, groove: 1 };
// How long after the hips a thing gets there, s.
const AFTER = { twist: 0.03, lean: 0.03, side: 0.04, shrugL: 0.05, shrugR: 0.05, nod: 0.08, tilt: 0.09, turn: 0 };

/**
 * `start` { x, z, yaw } the spot and the way the first phrase faces; `front` the yaw the audience is at, that the head goes back to
 * in a turn; `apart` from the middle to each foot; `groove` how far (lengths) the body goes down with each beat;
 * `knee` how much of the leg is kept bent; `list` how the free side's hip drops; `weight` how hard it is pulled down;
 * `alive` how much it sways where it stands.
 */
export function createDance({ beat, phrases, body = {}, start = {}, front = 0, apart = 16, groove = 7, knee = 0.03, list = 0.07, lift = 12, weight = null, alive = 1, tail = 1.5 }) {
    const B = { leg: 200, trunk: 135, neck: 44, hips: 18, shoulders: 34, arm: 150, hand: 16, ankle: 14, heel: 14, ball: 28, toe: 42, ...body };
    const pull = weight ?? 5.4 * (B.leg + B.trunk + B.neck), home = { x: 0, z: 0, yaw: 0, ...start };

    // The phrases one after another, in one place and one time.
    const steps = { L: [], R: [] }, keyed = Object.fromEntries(Object.keys(CHANNELS).map((k) => [k, []])), arms = { L: [], R: [] }, spots = [];
    let spot = { ...home }, b0 = 0;
    for (const p of phrases) {
        const [F, S] = frame(spot.yaw), place = ([s, a]) => ({ x: spot.x + S[0] * s + F[0] * a, z: spot.z + S[1] * s + F[1] * a });
        spots.push({ beat: b0, ...spot });
        for (const [b, foot, at, o = {}] of p.feet ?? []) {
            if (!steps[foot]) throw new Error(`dance: a foot is L or R, not '${foot}'`);
            steps[foot].push({ beat: b0 + b, foot, ...(at ? place(at) : { stays: true }), yaw: o.yaw === undefined ? null : spot.yaw + o.yaw, facing: spot.yaw, weight: o.weight ?? (o.up ? 0 : at || o.lift ? 1 : null), up: o.up ?? 0, tip: o.tip ?? 0, over: o.over ?? 0.5, lift: o.lift, slide: !!o.slide, hard: o.hard ?? 1, out: o.out ?? 0.18 });
        }
        for (const [b, values, how] of p.body ?? []) for (const [k, v] of Object.entries(k2(values))) { if (!keyed[k]) throw new Error(`dance: a body has no '${k}'; there are ${Object.keys(CHANNELS).join(', ')}`); keyed[k].push({ beat: b0 + b, to: v, how: howOf(how) }); }
        for (const f of FEET) for (const [b, pose, how] of p.arms?.[f] ?? []) { const to = typeof pose === 'string' ? POSES[pose] : pose; if (!to) throw new Error(`dance: no pose '${pose}' for an arm; there are ${Object.keys(POSES).join(', ')}`); arms[f].push({ beat: b0 + b, to, how: howOf(how) }); }
        if (p.to?.at) spot = { ...spot, ...place(p.to.at) };
        spot = { ...spot, yaw: spot.yaw + (p.to?.turn ?? 0) }; b0 += p.beats;
    }
    const beats = b0, until = beat(beats) + tail, n = Math.ceil(until * HZ) + 2, grid = () => new Float64Array(n);

    // Where each foot goes: from one place to the next, down on its beat.
    const [, S0] = frame(home.yaw), track = {}, lands = [];
    for (const f of FEET) {
        let was = { x: home.x + SIDE[f] * apart * S0[0], z: home.z + SIDE[f] * apart * S0[1], yaw: home.yaw + SIDE[f] * 0.18, up: 0, tip: 0 };
        track[f] = [{ off: -9, land: -9, a: was, b: was, weight: null, hard: 0, slide: false, turns: true, lift: 0 }];
        for (const s of steps[f].sort((p, q) => p.beat - q.beat)) {
            const land = beat(s.beat), last = track[f].at(-1), off = Math.max(last.land + 0.02, beat(s.beat - s.over)), b = { x: s.stays ? was.x : s.x, z: s.stays ? was.z : s.z, yaw: s.yaw ?? (s.stays ? was.yaw : s.facing + SIDE[f] * s.out), up: s.up, tip: s.tip };
            const turns = s.stays && !s.lift && !s.up && !was.up;
            track[f].push({ off, land, a: was, b, weight: s.weight, hard: s.hard, slide: s.slide, turns, lift: s.lift ?? lift });
            if (!s.up) lands.push({ at: land, beat: s.beat, foot: f, x: b.x, z: b.z, yaw: b.yaw, hard: s.hard * (s.weight === null ? 0.3 : 0.4 + 0.6 * s.weight), how: turns ? 'turn' : s.slide ? 'slide' : s.weight === 0 ? 'touch' : s.stays ? 'hop' : 'step', from: [was.x, was.z] });
            was = b;
        }
    }
    lands.sort((a, b) => a.at - b.at);

    /** A foot at a time: its ankle, yaw, how far its toe is up, and whether the floor has it. */
    const footAt = (f, t) => {
        const own = track[f]; let i = 0; while (i + 1 < own.length && own[i + 1].off <= t) i++;
        const s = own[i], next = own[i + 1], { a, b } = s;
        if (t < s.land) {
            const u = (t - s.off) / (s.land - s.off), k = ease(u), yaw = mix(a.yaw, b.yaw, k);
            if (s.turns) { const tip = mix(a.tip, b.tip, k) - (Math.abs(b.yaw - a.yaw) > 0.1 ? 0.3 * Math.sin(Math.PI * u) : 0); return { ankle: ankleAt(B, a.x, a.z, yaw, tip), x: a.x, z: a.z, yaw, toe: tip, stands: true, s }; }
            // It leaves by its toe and is let down on its ball.
            const push = a.up ? a.tip : s.slide ? 0 : -0.55 * clamp(s.hard, 0.3, 1), down = b.up ? b.tip : s.slide ? b.tip : b.tip || -0.2, from = ankleAt(B, a.x, a.z, a.yaw, push), to = ankleAt(B, b.x, b.z, b.yaw, down), high = s.slide ? 0 : s.lift * Math.sin(Math.PI * u ** (b.up ? 0.7 : 1.15)) * (b.up || a.up ? 0.4 : 1);
            const out = b.up ? 1 - (1 - u) ** 2.4 : k;   // (A kick is quick at once, and slows as it gets there.)
            return { ankle: [mix(from[0], to[0], out), mix(from[1] - a.up, to[1] - b.up, out) - high, mix(from[2], to[2], out)], x: mix(a.x, b.x, out), z: mix(a.z, b.z, out), yaw, toe: mix(push, down, ease(u * 1.2 - 0.1)), stands: s.slide, s };
        }
        if (b.up) return { ankle: ((p) => [p[0], p[1] - b.up - 3 * Math.sin((t - s.land) * 5) * Math.exp(-(t - s.land) * 3), p[2]])(ankleAt(B, b.x, b.z, b.yaw, b.tip)), x: b.x, z: b.z, yaw: b.yaw, toe: b.tip, stands: false, s };
        const rolls = !s.slide && !s.turns && !b.tip ? -0.2 * (1 - ease((t - s.land) / 0.07)) : 0, leaves = next && !next.turns && !next.slide ? -0.55 * clamp(next.hard, 0.3, 1) * ease((t - next.off + 0.14) / 0.14) : 0, toe = leaves ? mix(b.tip, -0.55 * clamp(next.hard, 0.3, 1), ease((t - next.off + 0.14) / 0.14)) : b.tip + rolls;
        return { ankle: ankleAt(B, b.x, b.z, b.yaw, toe), x: b.x, z: b.z, yaw: b.yaw, toe, stands: true, s };
    };
    const feet = { L: [], R: [] };
    for (let i = 0; i < n; i++) for (const f of FEET) feet[f].push(footAt(f, i / HZ));

    // Whose the weight is: all the left foot's is 1. It is taken in a tenth of a second from when a foot is down, and is off a foot by when it leaves.
    const shift = [];
    for (const f of FEET) for (const s of track[f].slice(1)) {
        const mine = (w) => (f === 'L' ? w : 1 - w), g = f === 'L' ? 'R' : 'L', leaves = !s.turns && !s.slide;
        if (leaves && track[g].every((q) => q.turns || q.slide || q.off > s.off + 0.04 || q.land < s.off)) shift.push({ at: s.off - 0.13, long: 0.13, to: mine(0) });
        if (s.weight !== null && !s.b.up) shift.push({ at: s.land, long: s.weight === 0 ? 0.05 : 0.1, to: s.weight === 0 && !leaves ? mine(0) : mine(s.weight), touch: s.weight === 0 });
    }
    shift.sort((a, b) => a.at - b.at || a.to - b.to);
    const share = grid().fill(0.5);
    { let v = 0.5, from = 0.5, k = -1; for (let i = 0; i < n; i++) { const t = i / HZ; while (k + 1 < shift.length && shift[k + 1].at <= t) { k++; from = v; } if (k >= 0) v = mix(from, shift[k].to, ease((t - shift[k].at) / shift[k].long)); share[i] = v; } }

    // Balance: over what holds it up a body is an upside down pendulum, and the one way to go that never falls over is
    // to be where its feet are, were and will be, each counted less the further off in time.
    const fall = Math.sqrt(pull / (B.leg + 0.5 * B.trunk)), keepOn = Math.exp(-fall / HZ);
    const balance = (of) => { const p = Float64Array.from({ length: n }, (_, i) => of(i)), out = grid(); let v = p[0]; for (let i = 0; i < n; i++) { v = v * keepOn + p[i] * (1 - keepOn); out[i] = v / 2; } v = p[n - 1]; for (let i = n - 1; i >= 0; i--) { v = v * keepOn + p[i] * (1 - keepOn); out[i] += v / 2; } return out; };
    const mid = (f, i, e) => { const q = feet[f][i], [F] = frame(q.yaw); return (e ? q.z : q.x) + F[e] * B.ball * 0.4; };
    const comX = balance((i) => mix(mid('R', i, 0), mid('L', i, 0), share[i])), comZ = balance((i) => mix(mid('R', i, 1), mid('L', i, 1), share[i]));

    // Springs, one to each thing the body does. Each is set off so early that it is there on its beat, but what went before is kept for a third of the time at least: then it has to hurry.
    const planned = (list, later) => [...list].sort((a, b) => a.beat - b.beat).map((k, i, all) => { const there = beat(k.beat) + later, long = arrive(k.how), room = i ? (there - beat(all[i - 1].beat) - later) * 0.66 : Infinity; return { ...k, from: there - Math.max(0.04, Math.min(long, room)), how: room < long ? { ...k.how, quick: Math.min(32, k.how.quick * long / Math.max(room, 0.04)) } : k.how }; });
    const at = {}, spring = (list, first, later = 0) => {
        const keys = planned(list, later), out = grid(); let x = keys[0] && keys[0].beat <= 0 ? keys[0].to : first, v = 0, to = x, how = HOW.move, k = -1;
        how = howOf('move'); for (let i = 0; i < n; i++) { while (k + 1 < keys.length && keys[k + 1].from <= i / HZ) { k++; to = keys[k].to; how = keys[k].how; } v += (how.quick ** 2 * (to - x) - 2 * how.damp * how.quick * v) / HZ; x += v / HZ; out[i] = x; }
        return out;
    };
    for (const [k, first] of Object.entries(CHANNELS)) at[k] = spring(keyed[k], first, AFTER[k] ?? 0);
    const smooth = (list, s) => { const r = Math.ceil(s * HZ * 2.5), w = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-0.5 * ((i - r) / (s * HZ)) ** 2)), sum = w.reduce((a, b) => a + b, 0); return Float64Array.from(list, (_, i) => { let v = 0; for (let k = -r; k <= r; k++) v += w[k + r] * list[clamp(i + k, 0, n - 1)]; return v / sum; }); };
    // Nobody stands like a post: they sway a little, and on one leg more the longer it lasts, with the arms the other way.
    const unsteady = grid(); { let k = 0; for (let i = 0; i < n; i++) { const one = feet.L[i].stands !== feet.R[i].stands; k = one ? k + 1 / HZ : Math.max(0, k - 5 / HZ); unsteady[i] = alive * (1 + 3.2 * ease((k - 0.5) / 1.6)); at.hip[i] += unsteady[i] * waver(i / HZ * 1.7, 3); at.ahead[i] += unsteady[i] * 0.7 * waver(i / HZ * 1.4, 8); at.side[i] -= unsteady[i] * 0.006 * waver(i / HZ * 1.7 - 0.2, 3); } }
    // It faces where its feet do, less the way each of them turns out.
    const yaws = smooth(Float64Array.from({ length: n }, (_, i) => mix(feet.R[i].yaw + 0.18, feet.L[i].yaw - 0.18, 0.5)), 0.05), side = smooth(share.map((v) => 2 * v - 1), 0.035);

    // How high the hips are: down with the beat, down as a foot is caught, no higher than a leg reaches; in the air as things fall.
    const high = grid(), hips = [grid(), grid()], beatTimes = Array.from({ length: Math.ceil(beats) + 2 }, (_, i) => beat(i - 1));
    for (let i = 0, k = 0, c = 0; i < n; i++) {
        const t = i / HZ, [F, S] = frame(yaws[i] + at.face[i]); while (k + 2 < beatTimes.length && beatTimes[k + 1] <= t) k++;
        const T = beatTimes[k + 1] - beatTimes[k], u = clamp((t - beatTimes[k]) / T), pulse = 0.5 + 0.5 * Math.cos(2 * Math.PI * (u - 0.13));
        let caught = 0; while (c < lands.length && lands[c].at < t - 0.6) c++; for (let q = c; q < lands.length && lands[q].at <= t; q++) { const w = (t - lands[q].at) / 0.075; caught += lands[q].how === 'turn' ? 0 : 5 * lands[q].hard * w * Math.exp(1 - w); }
        hips[0][i] = comX[i] + S[0] * at.hip[i] + F[0] * at.ahead[i]; hips[1][i] = comZ[i] + S[1] * at.hip[i] + F[1] * at.ahead[i];
        let h = B.ankle + B.leg * (1 - knee - 0.42 * at.level[i]) - groove * at.groove[i] * pulse - caught;
        for (const f of FEET) { const q = feet[f][i], w = f === 'L' ? share[i] : 1 - share[i]; if (!q.stands || w < 0.15) continue; const flat = Math.hypot(q.ankle[0] - hips[0][i] - SIDE[f] * S[0] * B.hips, q.ankle[2] - hips[1][i] - SIDE[f] * S[1] * B.hips), L = B.leg * (1 - knee * 0.6); h = Math.min(h, mix(h, -q.ankle[1] + Math.sqrt(Math.max((B.leg * 0.4) ** 2, L * L - flat * flat)), clamp((w - 0.15) / 0.35))); }
        high[i] = h;
    }
    const up = smooth(high, 0.028);
    const bow = (i0, h0, v0, i1, h1, v1) => { const T = (i1 - i0) / HZ; for (let i = Math.max(0, i0); i <= Math.min(n - 1, i1); i++) { const u = (i - i0) / (i1 - i0), a = u * u, b = a * u; up[i] = (2 * b - 3 * a + 1) * h0 + (b - 2 * a + u) * T * v0 + (3 * a - 2 * b) * h1 + (b - a) * T * v1; } };
    const flights = [];
    for (let i = 1; i < n; i++) if (!feet.L[i].stands && !feet.R[i].stands) {
        const i0 = i - 1; while (i < n && !feet.L[i].stands && !feet.R[i].stands) i++; if (i >= n - 1) break;
        const T = (i - i0) / HZ, tall = B.ankle + B.leg * 0.985, h0 = Math.max(up[i0], tall), h1 = Math.max(Math.min(up[i], tall), tall - 6), v = (h1 - h0) / T + pull * T / 2, d = Math.round(clamp(0.2 + 0.35 * T, 0.2, 0.36) * HZ), a = Math.max(0, i0 - d), z = Math.min(n - 1, i + d);
        const ha = up[a], hz = up[z]; for (let k = i0; k <= i; k++) { const s = (k - i0) / HZ; up[k] = h0 + v * s - pull * s * s / 2; } bow(a, ha, 0, i0, h0, v); bow(i, h1, v - pull * T, z, hz, 0); flights.push({ from: i0 / HZ, to: i / HZ, high: v * v / (2 * pull) });
    }

    // The body over that, and the arms last of all, that hang from it and have to come after.
    const names = ['pelvis', 'chest', 'neck', 'head', ...['hip', 'knee', 'ankle', 'heel', 'ball', 'toe', 'shoulder', 'elbow', 'hand', 'fingers'].flatMap((q) => FEET.map((f) => q + f))], store = Object.fromEntries(names.map((q) => [q, [grid(), grid(), grid()]])), put = (q, i, p) => { const s = store[q]; s[0][i] = p[0]; s[1][i] = p[1]; s[2][i] = p[2]; };
    const angles = Object.fromEntries(['hipYaw', 'chestYaw', 'headYaw', 'hipRoll', 'chestRoll', 'headRoll', 'hipPitch', 'chestPitch', 'headPitch'].map((q) => [q, grid()]));
    const cues = Object.fromEntries(FEET.map((f) => [f, planned(arms[f], 0.012)])), state = {};
    // In a turn the face stays with the audience as long as a neck allows, and is there again before the body.
    const spotted = (a) => { const T = 2 * Math.PI, u = Math.abs(a) / T, whole = Math.floor(u); return Math.sign(a) * T * (whole + ease((u - whole - 0.2) / 0.52)); };
    const headGoes = smooth(Float64Array.from({ length: n }, (_, i) => { const a = yaws[i] + at.face[i] - front; return spotted(a) - a; }), 0.03);
    for (let i = 0; i < n; i++) {
        const yaw = yaws[i] + at.face[i], [F, S] = frame(yaw), sway = side[i], h = up[i], roll = -list * sway - at.hip[i] * 0.006, pelvis = [hips[0][i], -h, hips[1][i]], chestYaw = yaw + at.twist[i], [cF, cS] = frame(chestYaw);
        // (The hips out one way take the chest the other: the weight between them stays where it was.)
        const lean = at.lean[i] + 0.04 - at.ahead[i] * 0.004, over = at.side[i] - at.hip[i] * 0.0085, go = (base, pitch, tip, long) => [base[0] + F[0] * Math.sin(pitch) * long + S[0] * Math.sin(tip) * long, base[1] - Math.cos(pitch) * Math.cos(tip) * long, base[2] + F[1] * Math.sin(pitch) * long + S[1] * Math.sin(tip) * long];
        const chest = go(pelvis, lean, over, B.trunk * 0.52), neck = go(chest, lean * 1.25, over * 0.55, B.trunk * 0.48), head = go(neck, lean * 0.9 + 0.1 + at.nod[i] * 0.4, over * 0.3 + at.tilt[i] * 0.5, B.neck);
        put('pelvis', i, pelvis); put('chest', i, chest); put('neck', i, neck); put('head', i, head);
        angles.hipYaw[i] = yaw; angles.chestYaw[i] = chestYaw; angles.headYaw[i] = yaw + headGoes[i] + at.turn[i]; angles.hipRoll[i] = roll; angles.chestRoll[i] = over * 0.8; angles.headRoll[i] = over * 0.25 + at.tilt[i]; angles.hipPitch[i] = lean * 0.4; angles.chestPitch[i] = lean; angles.headPitch[i] = at.nod[i];
        const low = go(neck, lean * 1.25 + Math.PI, over * 0.55, 0.13 * B.trunk), spots = { pelvis, chest, neck, head };
        for (const f of FEET) {
            const s = SIDE[f], q = feet[f][i], hip = [pelvis[0] + s * S[0] * B.hips, pelvis[1] + s * roll * B.hips, pelvis[2] + s * S[1] * B.hips], leg = footPoints(B, hip, q, [S[0] * s, S[1] * s]);
            put('hip' + f, i, hip); for (const [k, p] of Object.entries(leg)) { put(k + f, i, p); spots[k + f] = p; }
            const raise = s * over * 0.55 * B.shoulders + at['shrug' + f][i], shoulder = [low[0] + s * cS[0] * B.shoulders, low[1] - raise, low[2] + s * cS[1] * B.shoulders]; put('shoulder' + f, i, shoulder); spots['shoulder' + f] = shoulder;
        }
        for (const f of FEET) {
            const s = SIDE[f], shoulder = spots['shoulder' + f], list = cues[f], A = B.arm;
            const st = state[f] ??= { k: list[0] && list[0].beat <= 0 ? 0 : -1, pose: list[0] && list[0].beat <= 0 ? list[0].to : POSES.hang, how: howOf('hang') };
            while (st.k + 1 < list.length && list[st.k + 1].from <= i / HZ) { st.k++; st.pose = list[st.k].to; st.how = list[st.k].how; }
            const p = st.pose, base = p.on ? spots[p.on] : shoulder, scale = p.on ? 1 : A, [bF, bS] = p.on === 'pelvis' ? [F, S] : [cF, cS], to = [0, 1, 2].map((e) => base[e] + scale * (e === 1 ? -p.at[1] : (bS[e / 2] * s * p.at[0] + bF[e / 2] * p.at[2]))), el = p.elbow ?? [0.6, -0.5, -0.8], pole = [0, 1, 2].map((e) => (e === 1 ? -el[1] : bS[e / 2] * s * el[0] + bF[e / 2] * el[2]));
            if (!st.hand) Object.assign(st, { hand: [...to], v: [0, 0, 0], pole: [...pole], from: shoulder, fingers: [0, 1, 0], w: [0, 0, 0] });
            if (!p.on) { to[1] += s * unsteady[i] * 2.4 * waver(i / HZ * 1.7 - 0.35, 3); to[0] += unsteady[i] * 1.2 * waver(i / HZ * 1.3, 14 + s); }
            const along = shoulder.map((v, e) => (v - st.from[e]) * HZ), { quick, damp } = st.how; st.from = shoulder;
            for (let q = 0; q < 2; q++) for (let e = 0; e < 3; e++) { st.v[e] += (quick * quick * (to[e] - st.hand[e]) - 2 * damp * quick * (st.v[e] - along[e] * 0.75)) / (2 * HZ); st.hand[e] += st.v[e] / (2 * HZ); }
            // No further than the arm is long, and not into the shoulder.
            const d = Math.hypot(...st.hand.map((v, e) => v - shoulder[e])) || 1, r = clamp(d, A * 0.22, A * 0.985); if (r !== d) st.hand = st.hand.map((v, e) => shoulder[e] + (v - shoulder[e]) * r / d);
            st.pole = st.pole.map((v, e) => v + (pole[e] - v) * 0.13);
            const way = st.hand.map((v, e) => (v - shoulder[e]) / r), dot = way.reduce((m, v, e) => m + v * st.pole[e], 0), off = st.pole.map((v, e) => v - dot * way[e]), l = Math.hypot(...off) || 1, out = Math.sqrt(Math.max(0, A * A - r * r)) / 2, elbow = way.map((v, e) => shoulder[e] + v * r / 2 + off[e] / l * out);
            // The hand goes on the way its forearm does, a little late.
            const arm = st.hand.map((v, e) => v - elbow[e]), al = Math.hypot(...arm) || 1; for (let e = 0; e < 3; e++) { st.w[e] += (19 * 19 * (arm[e] / al - st.fingers[e]) - 2 * 0.42 * 19 * st.w[e]) / HZ; st.fingers[e] += st.w[e] / HZ; } const fl = Math.hypot(...st.fingers) || 1;
            put('elbow' + f, i, elbow); put('hand' + f, i, st.hand); put('fingers' + f, i, st.hand.map((v, e) => v + st.fingers[e] / fl * B.hand));
        }
    }
    const read = (list, t) => { const x = clamp(t * HZ, 0, n - 1.001), i = Math.floor(x); return mix(list[i], list[i + 1], x - i); };
    function where(t) {
        const points = {}; for (const q of names) points[q] = store[q].map((l) => read(l, t)); const a = {}; for (const q in angles) a[q] = read(angles[q], t); const i = Math.round(clamp(t * HZ, 0, n - 1));
        return { points, yaw: a.hipYaw, weight: read(share, t), stands: { L: feet.L[i].stands, R: feet.R[i].stands }, pose: { hips: { move: points.pelvis, yaw: a.hipYaw, pitch: a.hipPitch, roll: a.hipRoll }, chest: { move: points.chest, yaw: a.chestYaw, pitch: a.chestPitch, roll: a.chestRoll }, head: { move: points.head, yaw: a.headYaw, pitch: a.headPitch, roll: a.headRoll } } };
    }
    return { at: where, lands, flights, spots, beats, until, body: B };
}
const k2 = ({ shrug, ...v }) => (shrug ? { ...v, shrugL: shrug.L ?? 0, shrugR: shrug.R ?? 0 } : v);
