// perform.js — a character who does things at their times: goes, turns, looks, feels, speaks, points, laughs.
//
//   const path = createPath({ x: -600 }, acts);
//   const mia = createPerformer(makePerson({ ... }), { path, acts, until: 20, seed: 3 });
//   const now = mia.at(4.2);        // { x, z, yaw, pose, hands, eyes, speaking }
//   person.draw(ctx, now.pose, { x: now.x, y: 0 });
//
// Acts are plain, in seconds and the figure's lengths; stage.js makes them from words:
//   { do: 'go', at, x, z, time }                 { do: 'turn', at, yaw }          yaw 0 faces us, more goes right
//   { do: 'look', at, to, quick }                `to` a function of time giving [x, y, z], or null for straight ahead
//   { do: 'feel', at, mood }                     a name in FEELINGS
//   { do: 'say', at, line }                      a line of speech.js
//   { do: 'gesture', at, long, kind, hand, to }  a name in GESTURES; `to` for one that points
//   { do: 'lean', at, to }                       -1 out to the viewer's left, 1 to the right, 0 upright again
//   { do: 'nod' | 'shake' | 'bow', at }
//   { do: 'laugh', at, long }                    { do: 'sit', at, seat }  { do: 'stand', at }  { do: 'jump', at, high }
//
// The eyes go first, then the head, then the chest. A hand draws back before it goes, comes by an arc, a little
// too far, and settles; hair and hems come after. at() may be asked for any time in any order.

import { MOODS, createMouth } from '/lib/draw/act.js';
import { chance, waver } from '/lib/draw/line.js';
import { RATE, follow, lag } from './follow.js';
import { createGait } from './gait.js';
import { bump, clamp, during, nearTurn, smooth, swing, track, travel } from './motion.js';

export const FEELINGS = {
    ...MOODS,
    cross: { open: 0.8, brow: -5, tilt: -1, smile: -0.55, pitch: 0.07, roll: 0 },
    proud: { open: 0.82, brow: 3, tilt: 0, smile: 0.75, pitch: -0.12, roll: 0 },
    shy: { open: 0.85, brow: 3, tilt: 0.6, smile: 0.5, pitch: 0.17, roll: 0.09 },
    tired: { open: 0.5, brow: -1, tilt: 0.4, smile: -0.2, pitch: 0.13, roll: 0.05 },
    amused: { open: 0.88, brow: 3, tilt: 0, smile: 0.85, pitch: 0, roll: 0.07 },
    doubtful: { open: 0.8, brow: 1, tilt: -0.45, smile: -0.35, pitch: 0.03, roll: -0.1 },
};
const FIELDS = ['open', 'brow', 'tilt', 'smile', 'pitch', 'roll'];

/**
 * Where hands go: [out from the shoulder, down, before the chest]. `one` is the hand that does it, `both` for
 * each, `side` how far to their left both are; `flat` the way the hand points and `bend` the elbow, in the same
 * terms; `stir(t)` moves it while it is there; `long` is how many seconds it takes when that is not said.
 */
export const GESTURES = {
    wave: { long: 1.5, one: [38, -92, 22], flat: [0.15, -1, 0.1], bend: [1, 0.4, -0.2], stir: (t) => [24 * Math.sin(t * 15), 0, 0], lean: { roll: 0.05 } },
    point: { long: 1.2, points: true },
    shrug: { long: 1.1, both: [46, 26, 52], flat: [1, -0.25, 0.5], bend: [0.6, 1, -0.4], shrug: 1, lean: { roll: 0.11 } },
    explain: { long: 1.6, one: [30, 30, 72], flat: [0.55, -0.35, 0.8], bend: [0.5, 1, -0.4], stir: (t) => [7 * Math.sin(t * 6), 9 * Math.sin(t * 6 + 1), 6 * Math.sin(t * 3)] },
    think: { long: 1.6, one: [-40, -16, 48], flat: [-0.35, -1, 0.1], bend: [0.3, 1, 0.1], lean: { roll: -0.07, pitch: 0.03 } },
    heart: { long: 1.4, one: [-40, 44, 42], flat: [-1, -0.15, 0.25], bend: [0.8, 0.7, -0.1] },
    hips: { long: 2, both: [24, 88, 2], flat: [-1, 0.4, 0.3], bend: [1, -0.1, -0.5] },
    arms: { long: 2.4, both: [-50, 62, 44], flat: [-1, -0.3, 0.1], bend: [0.6, 1, 0] },
    give: { long: 1.1, one: [4, 46, 106], flat: [0, -0.15, 1], bend: [0.5, 1, -0.2] },
    reach: { long: 0.8, one: [2, 34, 110], flat: [0, 0.2, 1], bend: [0.5, 0.9, -0.3] },
    clap: { long: 1.4, both: [-34, 34, 74], flat: [-0.2, -1, 0.3], bend: [0.7, 1, -0.2], stir: (t) => [-9 * Math.max(0, Math.sin(t * 19)), 0, 0] },
    cover: { long: 1.3, one: [-42, -42, 54], flat: [-0.8, -0.6, 0.1], bend: [0.6, 1, 0] },
    carry: { long: 1e9, one: [-6, 62, 66], flat: [-0.4, -0.2, 1], bend: [0.5, 1, -0.4], still: true },
    hug: { long: 1e9, both: [-22, 66, 62], flat: [-0.8, 0.1, 0.6], bend: [0.7, 0.9, -0.2], still: true },
    cheer: { long: 1.3, both: [34, -98, 14], flat: [0.25, -1, 0.1], bend: [1, 0.3, 0], stir: (t) => [10 * Math.sin(t * 13), 6 * Math.sin(t * 13 + 1), 0], lean: { pitch: -0.08 } },
    // By the side, as a bag or a shut umbrella is carried; and on the lap, to one side of the face.
    dangle: { long: 1e9, one: [14, 118, 16], flat: [0, 1, 0.1], still: true },
    cradle: { long: 1e9, both: [-16, 70, 62], side: 26, flat: [-0.8, 0.1, 0.6], bend: [0.7, 0.9, -0.2], still: true },
    aloft: { long: 1e9, one: [24, -6, 84], flat: [-0.1, -1, 0.1], bend: [0.5, 1, -0.1], still: true },
    shelter: { long: 1e9, one: [26, -14, 100], flat: [0, -1, 0.15], bend: [0.5, 1, -0.1], still: true },
};

const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const DOWN = { flat: [0, 1, 0.12], bend: [0.55, 0.5, -0.8] };

/**
 * Where someone is over time, by their 'go' and 'turn' acts: { where(t), ends }. `cheat` turns whoever would be
 * seen from the side a little towards us, as an actor does.
 */
export function createPath({ x = 0, z = 0, yaw = 0 } = {}, acts = [], { cheat = 0.5 } = {}) {
    const face = (y) => y - cheat * Math.sin(y), legs = [];
    let now = { x, z }, way = face(yaw);
    const turns = [[0, way]], turnTo = (t, y, time) => { way = nearTurn(way, face(y)); turns.push([Math.max(t, 0.001), way, { time }]); };
    for (const a of acts.filter((q) => q.do === 'go' || q.do === 'turn').sort((p, q) => p.at - q.at)) {
        if (a.do === 'turn') { turnTo(a.at, a.yaw, a.time || 0.5); continue; }
        const to = { x: a.x, z: a.z === undefined ? now.z : a.z }, dx = to.x - now.x, dz = to.z - now.z;
        if (Math.hypot(dx, dz) < 2) continue;
        if (!a.back) turnTo(a.at - 0.12, Math.atan2(dx, dz), 0.42);
        legs.push({ at: a.at, time: a.time, x: now.x, z: now.z, dx, dz, ramp: clamp(0.4 / a.time, 0.05, 0.5) });
        now = to;
    }
    const yawAt = track(turns, { wind: 0, over: 0.015 });
    const where = (t) => {
        const p = { x, z, yaw: yawAt(t) };
        for (const l of legs) { if (t <= l.at) break; const u = travel((t - l.at) / l.time, l.ramp); p.x = l.x + l.dx * u; p.z = l.z + l.dz * u; }
        return p;
    };
    return { where, face, ends: now };
}

/** See the head of this file. `wind(t)` pushes hair and scarf. */
export function createPerformer(person, { path = createPath(), acts = [], until = 60, seed = 1, wind = () => [0, 0, 0], start = {}, every = 1 / 12 } = {}) {
    const B = person.body, of = (kind) => acts.filter((a) => a.do === kind).sort((a, b) => a.at - b.at), { where, face } = path;
    const gait = createGait({ where, until, jumps: of('jump').map((a) => ({ at: a.at, high: a.high || 55 })) });

    // ── What is felt, looked at and said ──
    const feeling = (name) => { if (!FEELINGS[name]) throw new Error(`animate: no feeling "${name}": ${Object.keys(FEELINGS).join(', ')}`); return FIELDS.map((f) => FEELINGS[name][f]); };
    const felt = track([[-1, feeling(start.mood || 'calm')], ...of('feel').map((a) => [a.at, feeling(a.mood), { time: a.quick ? 0.16 : 0.3 }])], { wind: 0, over: 0.06 });
    const looks = [{ at: -1, to: start.look || null, quick: 1 }, ...of('look').map((a) => ({ quick: 1, ...a }))], eyesUp = B.leg + 8 + B.torso + B.head * 0.9;
    const angles = (look, t, low) => {
        const p = where(t);
        if (!look.to) return [p.yaw, 0];
        const [x, y, z] = look.to(t), far = Math.max(60, Math.hypot(x - p.x, z - p.z));
        return [face(Math.atan2(x - p.x, z - p.z)), clamp(Math.atan2(y + eyesUp - low, far), -0.8, 0.8)];
    };
    // What is looked at may move, so each look is worked out for now, and the ones before it leave their share.
    const gaze = (t, low, late, time) => {
        // Those before the last one that is long over have nothing left to say.
        let first = 0;
        while (first + 1 < looks.length && t - looks[first + 1].at - late > 3) first++;
        let [yaw, pitch] = angles(looks[first], t, low), before = [yaw, pitch];
        for (let i = first + 1; i < looks.length && t > looks[i].at + late; i++) {
            const q = looks[i], a = angles(q, t, low), s = t - q.at - late, u = swing(s, { time: time / q.quick, wind: 0, over: 0.012 });
            a[0] = nearTurn(before[0], a[0]);
            const far = Math.abs(a[0] - before[0]);
            yaw += (a[0] - before[0]) * u;
            // A head dips as it goes round.
            pitch += (a[1] - before[1]) * u + 0.14 * Math.min(1, far) * bump(s, time * 1.1);
            before = a;
        }
        return [yaw, pitch];
    };
    const says = of('say').map((a) => ({ at: a.at, line: a.line, mouth: createMouth(a.line, { every }) })), laughs = of('laugh').map((a) => ({ long: 1.5, ...a }));
    const nods = of('nod'), shakes = of('shake'), blinks = [];
    for (let t = 1 + 2 * chance(seed, 1), i = 0; t < until; i++, t += 1.7 + 3.2 * chance(seed, i, 5)) { blinks.push(t); if (chance(seed, i, 9) > 0.8) blinks.push(t + 0.27); }
    // Eyes shut for a moment on the way to somewhere else.
    for (const a of of('look').slice(0, 200)) if (a.quick !== 0 && chance(seed, a.at, 3) > 0.4) blinks.push(a.at + 0.06);

    // ── What the hands do, and sitting ──
    const gestures = of('gesture').map((a) => {
        const g = GESTURES[a.kind];
        if (!g) throw new Error(`animate: no gesture "${a.kind}": ${Object.keys(GESTURES).join(', ')}`);
        return { ...a, g, long: a.long || g.long };
    });
    const sits = [...(start.seat ? [{ at: -10, to: start.seat }] : []), ...of('sit').map((a) => ({ at: a.at, to: a.seat || 88 })), ...of('stand').map((a) => ({ at: a.at, to: 0 }))].sort((a, b) => a.at - b.at);
    const lowered = track([[-20, 0], ...sits.map((s) => [s.at, s.to ? B.leg - s.to : 0, { time: 0.62, wind: s.to ? 0.02 : 0.06, over: 0.04 }])]);
    const leans = track([[-20, 0], ...of('lean').map((a) => [a.at, a.to, { time: 0.5, wind: 0.05, over: 0.05 }])]), LEAN = 0.42, bows = of('bow');
    const aside = (t) => leans(t) * (10 + (B.torso + B.head) * Math.sin(LEAN));
    const stress = (t) => {
        let push = 0;
        for (const s of says) if (t > s.at - 1 && t < s.at + s.line.end + 1) for (const w of s.line.words) if (w.stress >= 1) push += bump(t - s.at - w.from + 0.07, 0.36) * (w.stress > 1 ? 1.4 : 0.5);
        return push;
    };

    /** All but what trails: controls for the person's pose(). */
    function controls(t) {
        const g = gait.at(t), low = lowered(t), sit = clamp(low / Math.max(20, B.leg - 88), 0, 1), push = stress(t), mood = Object.fromEntries(felt(t).map((v, i) => [FIELDS[i], v]));
        let joy = 0, shake = 0, back = 0;
        for (const l of laughs) { const k = during(t, l.at, l.at + l.long, 0.22); joy = Math.max(joy, k); shake += k * Math.sin((t - l.at) * 31) * (1 - 0.5 * (t - l.at) / l.long); back += 0.17 * k; }
        const [ey, ep] = gaze(t, low, 0, 0.13), [hy, hp] = gaze(t, low, 0.07, 0.42), [cy] = gaze(t, low, 0.15, 0.62), turned = (y) => nearTurn(0, y - g.yaw);
        // Of a head that looks to the side we still see three quarters, and the eyes go the rest of the way.
        const wanted = clamp(turned(hy) * 0.82, -1.25, 1.25), headYaw = wanted - 0.28 * Math.sin(g.yaw + wanted), headPitch = Math.max(hp * 0.75, -0.3), out = leans(t), chestYaw = clamp(turned(cy) * 0.24, -0.4, 0.4), breath = Math.sin(t * 1.9 + seed);
        const stand = smooth(1 - g.speed / 60) * (1 - sit), shift = waver(t * 0.33, seed) * 7 * stand, sx = Math.sin(g.yaw), cz = Math.cos(g.yaw);
        const c = {
            x: g.x, z: g.z, yaw: g.yaw, sit, speed: g.speed, feet: g.feet,
            hips: { move: [g.hips.move[0] + shift * cz - 52 * sit * sx + 10 * out, g.hips.move[1] + low, g.hips.move[2] - shift * sx - 52 * sit * cz], yaw: g.hips.yaw, roll: g.hips.roll + shift * 0.004 },
            chest: { yaw: g.chest.yaw + chestYaw, pitch: g.chest.pitch + 0.012 * breath + 0.03 * push - 0.35 * back + 0.04 * sit, roll: g.chest.roll - shift * 0.005 + LEAN * out },
            head: { yaw: headYaw - chestYaw - g.chest.yaw - g.hips.yaw, pitch: headPitch + mood.pitch + 0.08 * push - back - g.chest.pitch * 0.7, roll: mood.roll - 0.26 * out + 0.02 * waver(t * 0.5, seed + 4) + 0.03 * shake },
            shrug: 0.05 * breath + 0.22 * Math.max(0, shake), hands: {},
        };
        const shut = blinks.some((b) => t >= b && t < b + 0.13), on = says.find((s) => t > s.at - 0.15 && t < s.at + s.line.end + 0.12);
        let mouth = on ? on.mouth(t - on.at) : null;
        if (joy > 0.25 && !mouth) mouth = { open: 0.35 + 0.35 * joy + 0.12 * shake, wide: 1.15, round: 0, teeth: 1 };
        c.speaking = !!(on && mouth);
        c.face = { open: shut ? 0 : mood.open, look: [clamp((turned(ey) - headYaw) / 0.5, -1, 1), clamp((ep - headPitch) / 0.4, -1, 1)], brow: mood.brow + 4 * push + 3 * joy, tilt: mood.tilt, smile: Math.max(mood.smile, joy), mouth, joy };

        for (const [k, s] of [['L', 1], ['R', -1]]) {
            const sw = g.arms[k], run = g.running, up = Math.min(1, g.air / 50);
            // By the side, swinging; or on the lap.
            let at = mix([14 + 7 * run, 122 - 50 * run - 7 * Math.abs(sw) - 62 * up, 10 + 12 * run + sw * (44 + 20 * run)], [-8, 100, 46], sit), flat = DOWN.flat, bend = DOWN.bend, point = false;
            // A word that is meant lifts the hand a little.
            at = [at[0], at[1] - (k === (seed % 2 ? 'L' : 'R') ? 20 : 6) * push, at[2] + 8 * push];
            flat = mix(flat, [0, 0.35, 1], sit);
            for (const a of gestures) {
                const { g: how } = a, own = t - a.at - (how.both && k === 'L' ? 0.04 : 0);
                if (own <= 0 || own > a.long + 1.2) continue;
                const aim = how.points ? aimed(a, t, low) : null, hand = how.both ? k : a.hand || (aim ? aim.hand : 'R');
                if (hand !== k) continue;
                const w = swing(own, { time: 0.4, wind: how.still ? 0.03 : 0.13, over: 0.08 }) - swing(own - a.long + 0.35, { time: 0.55, wind: 0, over: 0.03 }), stay = clamp(w, 0, 1), base = aim ? aim.at : how.both || how.one, place = how.side ? [base[0] + s * how.side, base[1], base[2]] : base;
                const stir = how.stir ? how.stir(own).map((v) => v * smooth((own - 0.25) / 0.2) * stay) : [0, 0, 0], arc = 26 * bump(own, 0.45);
                at = mix(at, place, w).map((v, e) => v + stir[e] + (e === 0 ? arc * 0.5 : e === 2 ? arc : 0));
                // The hand itself comes after the wrist.
                const late = clamp(swing(own - 0.05, { time: 0.45, wind: 0, over: 0.12 }) - swing(own - a.long + 0.3, { time: 0.55, wind: 0, over: 0 }), 0, 1.15);
                flat = mix(flat, aim ? aim.at : how.flat, late);
                bend = mix(bend, how.bend || DOWN.bend, stay);
                point = point || (!!aim && stay > 0.5);
                if (how.shrug) c.shrug += how.shrug * w * 0.5;
                if (how.lean) { c.head.roll += (how.lean.roll || 0) * w; c.head.pitch += (how.lean.pitch || 0) * w; }
                if (aim) { c.chest.yaw += s * 0.1 * w; }
            }
            c.hands[k] = { at, bend, flat, point };
        }
        for (const a of nods) c.head.pitch += 0.17 * Math.sin((t - a.at) * 12.5) * during(t, a.at, a.at + 0.95, 0.2);
        for (const a of bows) { const k = during(t, a.at, a.at + 1.25, 0.4); c.chest.pitch += 0.75 * k; c.head.pitch += 0.25 * k; }
        for (const a of shakes) c.head.yaw += 0.26 * Math.sin((t - a.at) * 13) * during(t, a.at, a.at + 1.05, 0.2);
        return c;
    }

    // An arm held out at something, in the chest's own terms, and which arm that is.
    function aimed(a, t, low) {
        if (!a.to) return { hand: 'R', at: [30, 0, 128] };
        const p = where(t), [x, y, z] = a.to(t), rel = nearTurn(0, face(Math.atan2(x - p.x, z - p.z)) - p.yaw), side = Math.sin(rel), hand = a.hand || (side >= 0 ? 'L' : 'R'), s = hand === 'L' ? 1 : -1;
        const drop = clamp((y + B.leg + 8 + B.torso - 25 - low) / Math.max(80, Math.hypot(x - p.x, z - p.z)), -1.2, 1.2), n = 134 / Math.hypot(1, drop);
        return { hand, at: [s * side * n, drop * n, Math.max(0.12, Math.cos(rel)) * n] };
    }

    // ── What trails after ──
    // All of it goes in the same even steps (follow.js), so the body is worked out once for each step and kept.
    const hung = {}, bodies = [];
    const fixed = (t) => {
        const c = controls(t), p = person.stand(c), out = { behind: person.behind(p) };
        for (const [name, tie] of Object.entries(person.ties)) { const q = tie(p); out[name] = [q[0] + c.x, q[1], q[2] + c.z]; }
        return out;
    };
    const bodyAt = (t) => { const i = Math.round(t * RATE); return Math.abs(t * RATE - i) < 1e-6 ? (bodies[i] ||= fixed(i / RATE)) : fixed(t); };
    for (const name of Object.keys(person.ties)) {
        const anchor = (t) => bodyAt(t)[name];
        if (name === 'hem' || name === 'mane') hung[name] = lag({ anchor, quick: name === 'hem' ? 1.7 : 2.3, damp: 0.3 });
        else if (name === 'tail') hung[name] = follow({ anchor, lengths: [26, 30, 30, 24], way: (t) => bodyAt(t).behind.map((v, e) => v + (e === 1 ? 0.7 : 0)), stiff: 0.24, drag: 0.09, wind });
        else hung[name] = follow({ anchor, lengths: [24, 26, 24], way: () => [0.15, 1, 0.35], stiff: 0.12, drag: 0.08, wind });
    }

    function at(t) {
        const c = controls(t), hang = {};
        for (const [name, get] of Object.entries(hung)) { const v = get(t); hang[name] = name === 'hem' || name === 'mane' ? v : v.map((q) => [q[0] - c.x, q[1], q[2] - c.z]); }
        const pose = person.pose({ ...c, hang }), out = ([x, y, z]) => [x + c.x, y, z + c.z];
        return { x: c.x, z: c.z, yaw: c.yaw, sit: c.sit, speaking: c.speaking, pose, hands: { L: out(pose.limbs.handL[1]), R: out(pose.limbs.handR[1]) }, eyes: seenAt(t) };
    }
    /** Where others look to look at them: by where they stand alone, so that two may look at one another. */
    const seenAt = (t) => { const p = where(t); return [p.x + aside(t), lowered(t) - eyesUp, p.z]; };
    return { person, at, controls, seenAt, sits: (t) => lowered(t) > 30, steps: gait.steps };
}
