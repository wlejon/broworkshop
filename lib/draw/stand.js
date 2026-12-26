// stand.js — somebody who stays where they are for a while, and is alive there.
//
//   import { createStander } from '/lib/draw/stand.js';
//   const him = createStander({ until: 60, body: { leg: 165, trunk: 150 }, at: [0, 0], yaw: 0, seed: 3,
//       who: { restless: 0.4, breath: 0.25, favours: 'L', sags: 0.5 },
//       arrives: { gait, at: 7 },                                        // walks in as gait.js has it, and stands from 7 s on
//       steps: [[12, 'R', [30, 10], { yaw: 0.4 }]], weight: [[20, 1], [24, -0.8, { over: 0.4 }]], turns: [[12, 0.5]],
//       looks: [[8, 'road'], [14, [0, -300, 900], { head: 0.4 }]], places: { road: () => [2000, -300, 200] },
//       about: ['road', 'shoes'], feels: [[0, 'calm'], [30, 'glad']], gathers: [40], sighs: [22],
//       hands: { places: { under: (t, s, g) => boxAt(t) }, L: [[0, 'under']], R: [[0, 'hang'], [14, 'nose', { over: 0.4 }]] } });
//   const g = him.at(t);                       // as gait.js and stance.js give it, all in the world: { points, pose, yaw, eyes, face, weight }
//   him.steps; him.shifts;                     // when each foot comes down, and when the weight has gone over, to be heard
//   const box = him.carried((g) => [g.points.chest[0], g.points.chest[1] + 30, g.points.chest[2] + 60], { care: 0.9 });
//
// Say only what they mean to do. The rest comes of itself:
//   a foot is not lifted before the weight has gone off it, so `weight` goes over ahead of every step;
//   with nothing asked of it the weight goes from one foot to the other now and then (`restless`: how often), a foot is
//   set down again a little elsewhere, and the eyes go to one of the places `about` and come back;
//   the hips are over the foot stood on, the other side of them drops, that knee comes loose and the shoulders lean the other way;
//   they breathe, and are never quite still, least of all on one foot;
//   the longer they wait the more the back `sags`, until they gather themselves: at `gathers`, or when they step or turn;
//   eyes get there first, then the head, then, if it is far, the shoulders (`nods: [up, down]`, radians: how far the head goes;
//   somebody under a brim looks down with the eyes, or has no face);
//   what is `carried` with care keeps its height and does not tip while all else moves.
//
// `hands` are as limb.js has them, their places told the body as well; `elbows: { L: [out, up, ahead], R }` is the way those point.
// `quiet: [[from, to], ...]` are times when nothing is done unasked. Tracks, each a list as keys() takes, are added to what comes of
// itself: lean, stoop, side, twist, shift, sink, shrug, nod, turn, tilt (as stance.js has them), and heelL, heelR, toeL, toeR, how far
// (radians) a heel or a toe is up from the ground while the foot stays. Lengths are the figure's, y down, z to us.
import { createActor } from './act.js';
import { SIDE, FEET, frame } from './gait.js';
import { chance } from './line.js';
import { createHands } from './limb.js';
import { keys } from './move.js';
import { createStance, joint } from './stance.js';

const HZ = 60, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); }, mix = (a, b, k) => a + (b - a) * k, mix3 = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), sub = (a, b) => a.map((v, i) => v - b[i]), len = (v) => Math.hypot(...v), TRACKS = ['lean', 'stoop', 'side', 'twist', 'shift', 'sink', 'shrug', 'nod', 'turn', 'tilt', 'heelL', 'heelR', 'toeL', 'toeR'];

export function createStander({ until, body = {}, at: [X, Z] = [0, 0], yaw = 0, seed = 1, who = {}, arrives = null, apart = 16, steps = [], weight = [], turns = [], looks = [], places = {}, about = [], feels, says, blinks, gathers = [], sighs = [], hands = null, quiet = [], ...given }) {
    const { restless = 0.4, breath = 0.24, favours = 'L', sags = 0.4, sways = 1, nods = [0.8, 0.75] } = who, stance = createStance(body), B = { leg: 200, trunk: 135, arm: 150, neck: 44, ...body }, start = arrives?.at ?? 0;
    for (const k of Object.keys(given)) if (!TRACKS.includes(k)) throw new Error(`stand: no '${k}'; tracks are ${TRACKS.join(', ')}`);
    const track = Object.fromEntries(TRACKS.map((k) => [k, given[k] ? keys(given[k]) : () => 0])), rnd = (...n) => chance(seed, ...n);
    // Which way the body faces: over its feet it goes round slowly.
    const faces = (t) => { let y = yaw; for (const [from, to, { over = 0.7 } = {}] of turns) { if (t <= from) break; y += wrap(to - y) * ease((t - from) / over); } return y; };

    // The feet: where they are first, and each step from there.
    const came = arrives?.gait.at(start), [, S0] = frame(came?.yaw ?? yaw);
    const first = Object.fromEntries(FEET.map((f) => { if (!came) return [f, { x: X + SIDE[f] * apart * S0[0], z: Z + SIDE[f] * apart * S0[1], yaw: yaw + SIDE[f] * 0.16 }]; const h = came.points['heel' + f], b = came.points['ball' + f], F = stanceFoot(h, b); return [f, { x: came.x + F.x, z: came.z + F.z, yaw: F.yaw }]; }));
    function stanceFoot(h, b) { const y = Math.atan2(b[0] - h[0], b[2] - h[2]), k = (body.heel ?? 14) / ((body.heel ?? 14) + (body.ball ?? 28)); return { x: h[0] + (b[0] - h[0]) * k, z: h[2] + (b[2] - h[2]) * k, yaw: y }; }
    const asked = steps.map(([t, foot, [x, z], { yaw: y = null, over = 0.36, lift = 16, hard = 0.6 } = {}]) => ({ from: t, to: t + over, foot, x, z, yaw: y, lift, hard }));

    // The weight: what is asked, what the steps need, and what they do because they stand there.
    const loads = [...weight.map(([t, v, { over = 0.55 } = {}]) => ({ t, v, over })), ...asked.flatMap((s) => [{ t: s.from - 0.34, v: -SIDE[s.foot] * 0.95, over: 0.34, step: s }, { t: s.to - 0.04, v: SIDE[s.foot] * 0.15, over: 0.5, soft: true }])];
    const busy = [...loads.map((l) => [l.t - 1.2, l.t + l.over + 2.2]), ...turns.map(([t]) => [t - 1, t + 2]), ...quiet, [-9, start + 1.4]], free = (a, b) => !busy.some(([p, q]) => a < q && b > p), own = [];
    // (Now and then: most waits are short, some are long.)
    if (restless > 0) for (let t = start + 2, i = 0, on = SIDE[favours]; t < until - 1; i++) {
        t += (2.2 + 9 * -Math.log(1 - 0.93 * rnd(i, 1)) * 0.6) / (0.4 + 1.5 * restless); if (!free(t, t + 1)) continue;
        const much = 0.55 + 0.42 * rnd(i, 2); loads.push({ t, v: on * much * (on === SIDE[favours] ? 1 : 0.85), over: 0.6 + 0.4 * rnd(i, 3), own: true });
        // The foot that is let go is put down again a little further out or in, not every time.
        if (rnd(i, 4) < 0.25 + 0.4 * restless && free(t, t + 2)) own.push({ from: t + 0.8, to: t + 1.08, foot: on > 0 ? 'R' : 'L', nudge: [(rnd(i, 5) - 0.35) * 16, (rnd(i, 6) - 0.35) * 18, (rnd(i, 7) - 0.3) * 0.35], lift: 6, hard: 0.25 });
        on = -on;
    }
    loads.sort((a, b) => a.t - b.t);
    // What is asked last counts; but while a foot is up, or on its way to be, nothing else moves the weight.
    const held = loads.filter((l) => l.step), n = Math.ceil(until * HZ) + 2, stood = new Float32Array(n), shifts = [];
    { const goes = loads.filter((l) => l.step || !held.some((h) => h !== l && l.t > h.t - 0.02 && l.t < h.step.to - 0.05)), on = []; let k = 0, v = 0;
        for (let i = 0; i < n; i++) { const t = i / HZ; while (k < goes.length && goes[k].t <= t) { const l = goes[k++]; if (l.soft && goes[k] && goes[k].t < l.t + 0.3) continue; on.push({ ...l, was: v }); if (Math.abs(l.v - v) > 0.5) shifts.push({ at: l.t + l.over, to: l.v > 0 ? 'L' : 'R', much: Math.abs(l.v - v) / 2 }); } const l = on.at(-1); if (l) v = mix(l.was, l.v, ease((t - l.t) / l.over)); stood[i] = v; } }
    const read = (list, t) => { const x = clamp(t * HZ, 0, n - 1.001), i = Math.floor(x); return mix(list[i], list[i + 1], x - i); };
    const walked = [...asked, ...own].sort((a, b) => a.from - b.from), feet = { L: [], R: [] };
    { const now = { L: { ...first.L }, R: { ...first.R } }; for (const s of walked) { const a = now[s.foot], [F, S] = frame(faces(s.to)), b = s.nudge ? { x: a.x + S[0] * SIDE[s.foot] * s.nudge[0] + F[0] * s.nudge[1], z: a.z + S[1] * SIDE[s.foot] * s.nudge[0] + F[1] * s.nudge[1], yaw: a.yaw + SIDE[s.foot] * s.nudge[2] } : { x: s.x, z: s.z, yaw: s.yaw ?? faces(s.to) + SIDE[s.foot] * 0.16 };
        // (A foot nudged about does not stray from the one that stands.)
        if (s.nudge) { const o = now[s.foot === 'L' ? 'R' : 'L'], d = [b.x - o.x, b.z - o.z], out = (d[0] * S[0] + d[1] * S[1]) * SIDE[s.foot], on = d[0] * F[0] + d[1] * F[1], w = clamp(out, apart * 1.7, apart * 3), l = clamp(on, -14, 20); b.x = o.x + S[0] * SIDE[s.foot] * w + F[0] * l; b.z = o.z + S[1] * SIDE[s.foot] * w + F[1] * l; b.yaw = faces(s.to) + SIDE[s.foot] * clamp(SIDE[s.foot] * wrap(b.yaw - faces(s.to)), 0.05, 0.55); }
        s.a = a; s.b = b; s.x = b.x; s.z = b.z; now[s.foot] = b; feet[s.foot].push(s); } }
    const footAt = (f, t) => { let p = first[f], up = 0, toe = 0; for (const s of feet[f]) { if (t <= s.from) break; const u = clamp((t - s.from) / (s.to - s.from)), k = ease(u); p = { x: mix(s.a.x, s.b.x, k), z: mix(s.a.z, s.b.z, k), yaw: s.a.yaw + wrap(s.b.yaw - s.a.yaw) * k }; up = u < 1 ? s.lift * Math.sin(Math.PI * u ** 0.85) : 0; toe = u < 1 ? mix(-0.3, 0.18, ease(u * 1.2)) * Math.sin(Math.PI * u) * (0.4 + s.hard) : 0; } return { ...p, up, toe: toe + track['toe' + f](t) - track['heel' + f](t) }; };

    // Breath: each a little unlike the last; a sigh is a deep one, let go of slowly, after which the shoulders are lower than before.
    const puffs = []; for (let t = 0, i = 0; t < until + 9; i++) { const d = (1 / breath) * (0.85 + 0.3 * rnd(i, 11)); puffs.push({ from: t, long: d, deep: 0.75 + 0.5 * rnd(i, 12) }); t += d; }
    const breathes = (t) => { const s = sighs.find((q) => t >= q && t < q + 3.6); if (s !== undefined) { const u = t - s; return u < 1.1 ? 3.4 * ease(u / 1.1) : 3.4 * (1 - ease((u - 1.1) / 1.5)); } const p = puffs.find((q) => t < q.from + q.long) ?? puffs.at(-1), u = (t - p.from) / p.long; return p.deep * (u < 0.4 ? ease(u / 0.4) : 1 - ease((u - 0.4) / 0.5)); };
    const roused = [start, ...gathers, ...turns.map(([t]) => t), ...asked.map((s) => s.from)].sort((a, b) => a - b);
    const grown = (d) => 1 - Math.exp(-Math.max(0, d) / 14);
    const sag = (t) => { const [before, since] = [undefined, ...roused.filter((r) => r <= t)].slice(-2); return since === undefined ? 0 : Math.max(grown(t - since), before === undefined ? 0 : grown(since - before) * (1 - ease((t - since) / 0.6))); };
    const gather = (t) => gathers.reduce((s, q) => s + (t > q && t < q + 1.3 ? Math.sin(Math.PI * ((t - q) / 1.3) ** 0.7) : 0), 0);
    const drift = (t, k) => (Math.sin(t * 0.61 + 9 * rnd(21, k)) + 0.7 * Math.sin(t * 1.37 + 9 * rnd(22, k)) + 0.4 * Math.sin(t * 2.9 + 9 * rnd(23, k))) / 2.1;

    // The body without its head and hands turned to anything.
    const upright = (t) => {
        const y = faces(t), [F, S] = frame(y), w = clamp(read(stood, t) + track.shift(t), -1, 1), b = breathes(t), low = sags * sag(t), up = gather(t), loose = 0.5 + 0.8 * Math.abs(w);
        const f = Object.fromEntries(FEET.map((k) => { const q = footAt(k, t), d = [q.x - X, q.z - Z]; return [k, [(d[0] * S[0] + d[1] * S[1]) * SIDE[k], d[0] * F[0] + d[1] * F[1], { yaw: SIDE[k] * wrap(q.yaw - y), toe: q.toe, up: q.up }]]; }));
        const settle = shifts.reduce((s, q) => { const u = t - q.at + 0.12; return s + (u > 0 && u < 0.5 ? q.much * Math.sin(Math.PI * u / 0.5) : 0); }, 0);
        const g = stance({ at: [X, Z], yaw: y, feet: f, shift: w, sink: clamp(track.sink(t) + 0.02 + 0.03 * low + 0.035 * settle, 0, 1), lean: 0.03 + track.lean(t) + 0.02 * low - 0.012 * b - 0.03 * up + 0.006 * sways * loose * drift(t, 1), stoop: 0.05 + track.stoop(t) + 0.16 * low - 0.012 * b - 0.05 * up,
            side: track.side(t) - 0.055 * w + 0.007 * sways * loose * drift(t, 2), twist: track.twist(t) - 0.05 * w, shrug: track.shrug(t) + 1.5 * b + 5 * up - 3 * low, back: 3 * sways * loose * drift(t, 3) * 0.4 + 5 * low });
        g.points = Object.fromEntries(Object.entries(g.points).map(([k, p]) => [k, [p[0] + X, p[1], p[2] + Z]])); g.weight = w; return g;
    };
    const walks = (t) => { const g = arrives.gait.at(t), to = ([x, y_, z]) => [x + g.x, y_, z + g.z]; return { ...g, weight: g.over ?? 0, points: Object.fromEntries(Object.entries(g.points).map(([k, p]) => [k, to(p)])), pose: Object.fromEntries(Object.entries(g.pose).map(([k, j]) => [k, { ...j, move: to(j.move) }])) }; };
    /** The body with nothing held or looked at. The way in runs over into standing where the feet are the same in both. */
    const base = (t) => {
        if (!arrives || t >= start + 0.7) return upright(t); if (t <= start) return walks(t);
        const k = ease((t - start) / 0.7), a = walks(start), b = upright(t); if (!a.points.pelvis) return b;
        return { ...b, points: Object.fromEntries(Object.keys(b.points).filter((n_) => a.points[n_]).map((n_) => [n_, mix3(a.points[n_], b.points[n_], k)])), pose: Object.fromEntries(Object.entries(b.pose).map(([n_, j]) => [n_, { move: mix3(a.pose[n_].move, j.move, k), yaw: a.pose[n_].yaw + wrap(j.yaw - a.pose[n_].yaw) * k, pitch: mix(a.pose[n_].pitch, j.pitch, k), roll: mix(a.pose[n_].roll, j.roll, k) }])) };
    };

    // Where they look. A name is one of `places`; null is straight ahead.
    const ahead = (t, g) => { const [F] = frame(g.yaw), h = g.points.head; return [h[0] + F[0] * 900, h[1] + 60, h[2] + F[1] * 900]; };
    const spot = (w) => { if (w === null) return ahead; if (Array.isArray(w)) return () => w; if (typeof w === 'function') return w; if (!places[w]) throw new Error(`stand: no place '${w}' to look at: ${Object.keys(places).join(', ')}`); return places[w]; };
    const list = looks.map(([t, w, { head = 0.8, quick = 1, slow = 0 } = {}]) => ({ t, to: spot(w), head, quick, slow }));
    if (about.length) for (let t = start + 3, i = 0; t < until - 2; i++) { t += 2.5 + 6 * rnd(i, 31); const next = list.filter((q) => !q.own && q.t > t)[0]?.t ?? until, long = 0.7 + 1.6 * rnd(i, 32); if (quiet.some(([a, b]) => t + long > a && t < b) || next < t + long + 0.8 || list.some((q) => !q.own && q.t <= t && q.t > t - 1.6)) continue;
        const was = list.filter((q) => !q.own && q.t <= t).at(-1); list.push({ t, to: spot(about[Math.floor(rnd(i, 33) * about.length * 0.999)]), head: rnd(i, 34) < 0.4 ? 0.12 : 0.6, quick: 0.8, own: true }, { t: t + long, to: was?.to ?? ahead, head: was?.head ?? 0.8, quick: 0.8, own: true }); t += long; }
    list.sort((a, b) => a.t - b.t); if (!list.length || list[0].t > 0) list.unshift({ t: -9, to: ahead, head: 0.8, quick: 1 });
    const angles = (p, g) => { const h = g.points.head, d = sub(p, h); return [wrap(Math.atan2(d[0], d[2]) - g.yaw), Math.atan2(d[1], Math.hypot(d[0], d[2]))]; };
    // (How far each look goes is found when it is first asked for: a place may be in their own hands, and they are not made yet.)
    list.forEach((q, i) => { let far = null; Object.defineProperty(q, 'far', { get() { if (far === null) { const t = Math.max(0, q.t), g = base(t), a = angles(q.to(t, g), g), p = i ? angles(list[i - 1].to(t, g), g) : a; far = Math.hypot(a[0] - p[0], a[1] - p[1]); } return far; } }); });
    const gaze = (t, g, late, slow, part) => { let v = [0, 0]; for (const [i, q] of list.entries()) { const u = (t - q.t - late) / ((0.1 + slow * (q.slow ? 2.4 : 1) * q.far ** 0.6) / q.quick); if (u <= 0 && i) break; if (i + 1 < list.length && t - list[i + 1].t > 2.5) continue; const a = angles(q.to(t, g), g), k = i ? ease(u) : 1; v = [mix(v[0], a[0] * part(q), k), mix(v[1], a[1] * part(q), k)]; } return v; };
    let actor = null; const acts = (t) => (actor ??= createActor({ feels, says, until, seed, blinks: [...(blinks ?? []), ...list.filter((q, i) => i && q.far * q.head > 0.5).map((q) => q.t + 0.05)] })).at(t);

    const now = { t: 0, g: null }, grips = hands && createHands({ ...(hands.L && { L: hands.L }), ...(hands.R && { R: hands.R }), places: { hang: (t, s) => { const g = now.g, f = s > 0 ? 'L' : 'R', p = g.points['shoulder' + f], [F, S] = frame(g.pose.chest.yaw); return [p[0] + s * S[0] * B.arm * 0.12 + F[0] * B.arm * 0.12, p[1] + B.arm * 0.95, p[2] + s * S[1] * B.arm * 0.12 + F[1] * B.arm * 0.12]; }, ...Object.fromEntries(Object.entries(hands.places ?? {}).map(([k, f]) => [k, (t, s) => f(t, s, now.g)])) } });
    const cache = new Map();
    function at(t) {
        const key = Math.round(t * 960), had = cache.get(key); if (had) return had; t = key / 960;
        const g = base(t), a = acts(t), limit = (v, m) => clamp(v, -m, m);
        // The shoulders take a share of what the neck would find far.
        const far = gaze(t, g, 0.2, 0.5, (q) => q.head), share = limit(far[0] * 0.28, 0.4), yaw_ = g.yaw, c = g.points.neck;
        if (Math.abs(share) > 1e-4) { const co = Math.cos(share), si = Math.sin(share); for (const f of FEET) for (const k of ['shoulder', 'elbow', 'hand']) { const p = g.points[k + f], d = [p[0] - c[0], p[2] - c[2]]; g.points[k + f] = [c[0] + d[0] * co + d[1] * si, p[1], c[2] - d[0] * si + d[1] * co]; } g.pose = { ...g.pose, chest: { ...g.pose.chest, yaw: g.pose.chest.yaw + share } }; }
        const head = gaze(t, g, 0.08, 0.32, (q) => q.head), eyes = gaze(t, g, 0, 0.03, () => 1), turn = limit(head[0], 1.45) + track.turn(t), nod = clamp(head[1] + track.nod(t) + a.head.pitch, -nods[0], nods[1]), tilt = track.tilt(t) + a.head.roll;
        g.pose = { ...g.pose, head: { move: g.points.head, yaw: yaw_ + turn, pitch: nod, roll: tilt + (g.pose.head.roll ?? 0) * 0.5 } };
        g.eyes = [limit((eyes[0] - turn) / 0.5, 1), limit((eyes[1] - nod) / 0.5, 1)]; g.face = { ...a.face, look: g.eyes }; g.speaking = a.speaking;
        if (hands) {
            now.t = t; now.g = g; const h = grips.at(t), [F, S] = frame(g.pose.chest.yaw); g.holds = {};
            for (const f of FEET) { if (!hands[f]) continue; const s = SIDE[f], sh = g.points['shoulder' + f], d = len(sub(h[f].at, sh)) || 1, r = clamp(d, B.arm * 0.22, B.arm * 0.985), to = sh.map((v, i) => v + (h[f].at[i] - v) * r / d), [o, u, q] = hands.elbows?.[f] ?? [0.55, -0.6, -0.8]; g.points['hand' + f] = to; g.points['elbow' + f] = joint(sh, to, [S[0] * s * o + F[0] * q, -u, S[1] * s * o + F[1] * q], B.arm); g.holds[f] = h[f].hold; delete g.points['fingers' + f]; }
        }
        if (cache.size > 600) cache.clear(); cache.set(key, g); return g;
    }

    /**
     * A thing that is carried: `of(g)` where it would be if it were fixed to the body, `care` 0 to 1 how much is done so that
     * it stays level: what shakes and bobs is taken out of its way, and only where they mean to have it is left. It is asked of
     * the body without its hands, so that hands may hold on to it.
     */
    function carried(of, { care = 0.8, over = 0.5 } = {}) { const soft = new Map(), one = (k) => { if (!soft.has(k)) soft.set(k, of(base(clamp(k / 24, 0, until)))); return soft.get(k); }; return (t) => { const plain = of(base(t)); let s = 0, v = [0, 0, 0]; const c = t * 24, r = Math.ceil(over * 24 * 2); for (let k = Math.floor(c) - r; k <= Math.floor(c) + r + 1; k++) { const w = Math.exp(-0.5 * ((k - c) / (over * 24)) ** 2), p = one(k); s += w; v = v.map((x, i) => x + p[i] * w); } return plain.map((p, i) => mix(p, v[i] / s, care)); }; }
    return { at, base, carried, faces, breath: breathes, steps: walked, shifts, looks: list.map(({ t, own: o }) => ({ t, own: !!o })), lands: grips?.lands ?? [], body: B };
}
