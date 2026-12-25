// lib/robot/can.js — whether a robot can do a task: said in sentences, with what
// margin, and what stops it.
//
//   can(arm, { from: q0, to: down([0.5, 0.2, 0.1]), hold: 2, within: 1.5 }).text;
//   can(new Room(arm, things), { to: [pose1, pose2], hold: { mass: 1, half: [0.05, 0.05, 0.04] } });
//   can(cart, { to: [6, 2], within: 30 });
//
// Every condition is looked at, also after one has failed, as far as it can be:
// `checks` has each as { what, ok, share, text }, `share` being how much of what is allowed is used (over 1 where it is
// broken, null where no such number exists). `margin` is what is left of the tightest.

import { Arm } from './arm.js';
import { Cart } from './cart.js';
import { Room } from './collide.js';
import { add, fail, GRAVITY, len, only, placeOf, plural, pose, poseOf, say, sayAngle, sayTime, sub, unit } from './common.js';
import { drives, inverseDynamics } from './dynamics.js';
import { inTurn, moveStraight } from './motion.js';
import { plan } from './plan.js';

/** `robot` is an Arm, a Room with one arm, or a Cart. For the tasks see `arms` and `carts` below. Gives { ok, text, checks, margin, stops, ... }. */
export function can(robot, task) {
    if (robot instanceof Cart) return carts(robot, task);
    if (robot instanceof Arm) return arms(new Room(robot, []), task);
    if (robot instanceof Room) { if (robot.arms.length !== 1) fail('input', 'can: a room with one arm; for two see takeTurns'); return arms(robot, task); }
    return fail('input', 'can: the robot is an Arm, a Room with an arm in it, or a Cart');
}

function verdict(name, checks, more) {
    const broken = checks.filter((c) => !c.ok), known = checks.filter((c) => c.share !== null && Number.isFinite(c.share)), tight = known.length ? known.reduce((a, b) => (b.share > a.share ? b : a)) : null;
    const text = broken.length
        ? `No, ${name} cannot do it. ${broken.map((c) => c.text).join(' ')}`
        : `Yes, ${name} can do it. ${checks.map((c) => c.text).filter(Boolean).join(' ')}${tight ? ` The tightest is ${tight.what}, of which ${Math.round(100 * tight.share)} % is used.` : ''}`;
    return { ok: !broken.length, text, checks, stops: broken.length ? broken[0].what : null, margin: broken.length ? null : tight ? { what: tight.what, left: 1 - tight.share } : null, ...more };
}

/**
 * The task of an arm: to (joints, a pose or a place; or a list of them, gone to in turn), from (joints, else its home), hold (kg, or a load as for Arm.holding),
 * push ({ force, torque } on what it touches at the end), within (s), rest (s of pause, then all over again, for the motors' heat), straight (the tool in a straight line), only ('place' or 'spin', where the turn does not matter).
 */
function arms(room, task) {
    only('can', task, ['to', 'from', 'hold', 'push', 'within', 'rest', 'straight', 'only', 'seed']);
    const bare = room.arms[0], load = typeof task.hold === 'number' ? { mass: task.hold } : task.hold || null, arm = load ? bare.holding(load) : bare, place = load ? new Room(arm, room.things.map((t) => ({ name: t.name, ...t.shape })), { margin: room.margin }) : room;
    if (!task.to) fail('input', 'can: the task needs `to`, where the tool is to go');
    const from = Array.from(task.from || arm.home), wanted = Array.isArray(task.to) && typeof task.to[0] !== 'number' ? task.to : [task.to], checks = [], put = (what, ok, share, text) => { checks.push({ what, ok, share, text }); return ok; };
    const stops = [];
    let near = from, all = true;
    wanted.forEach((w, i) => {
        const called = wanted.length > 1 ? `Goal ${i + 1}` : 'The goal';
        if (w.length === arm.n && arm.n !== 3 && arm.n !== 12) { all = put('the joints\' limits', arm.within(w), null, arm.within(w) ? '' : `${called} is ${sayBy(arm, arm.toLimit(w))} past ${arm.toLimit(w).joint}'s limit.`) && all; stops.push([Array.from(w)]); near = w; return; }
        const T = poseOf(w, called, arm.fk(near)), any = w.length === 3 && !task.only ? { near, only: 'place' } : { near, ...(task.only ? { only: task.only } : {}) }, r = arm.ik(T, any);
        if (!r.solutions.length) { all = false; put('the reach', false, null, `${called === 'The goal' ? '' : `${called} cannot be reached: `}${r.text}`); return; }
        const spare = beyond(arm, T, any, r.solutions[0].q), s = r.solutions[0], span = len(sub(placeOf(T), arm.axes(arm.home)[0].at));
        put('the reach', true, span / (span + spare), `${called} is within reach${spare < 0.5 ? `, with ${say(spare * 100)} cm to spare outwards` : ''}${r.solutions.length > 1 ? `, in ${plural(r.solutions.length, 'way')}` : ''}; ${s.limit} is nearest its limit${s.left < Infinity ? `, ${sayBy(arm, { joint: s.limit, left: s.left })} from it` : ''}.`);
        stops.push(r.solutions.map((x) => x.q)); near = s.q;
    });
    if (!all) return verdict(bare.name, checks, { arm, motion: null, q: null });

    // Holding still at the goals, in the way of standing that costs least of those that are free.
    const heavy = arm.joints.some((j) => j.link.mass > 0), pushed = task.push || null;
    const bears = (q) => { const t = inverseDynamics(arm, q, null, null, { push: pushed }); return arm.joints.map((j, i) => Math.max(Math.abs(t[i]) / j.torque, j.motor && j.motor.peak ? Math.abs(t[i]) / (j.motor.ratio * j.motor.peak) : 0)); };
    if (heavy) {
        const worst = stops.map((list) => list.map((q) => { const s = bears(q), k = s.indexOf(Math.max(...s)); return { k, share: s[k] }; }).reduce((a, b) => (b.share < a.share ? b : a))).reduce((a, b) => (b.share > a.share ? b : a));
        put('the strength to hold still', worst.share <= 1, worst.share, worst.share <= 1 ? `Holding still takes ${say(100 * worst.share)} % of what ${arm.joints[worst.k].name} can give.` : `It cannot hold ${load ? `${say(load.mass || 0)} kg` : 'itself'} there: ${arm.joints[worst.k].name} would have to give ${say(100 * worst.share)} % of what it can.`);
    }
    const stiff = stops.map((l) => arm.singular(l[0])).find((s) => s.near && arm.n >= 6);
    if (stiff) put('freedom to move at the goal', true, null, stiff.text);

    // The way there.
    const parts = [];
    let at = from, way = true, least = Infinity, between = null;
    for (let i = 0; i < stops.length && way; i++) {
        const there = stops[i].find((q) => q.every((v, k) => Math.abs(v - at[k]) < 1e-7));
        if (there) continue;
        try {
            if (task.straight) {
                const m = moveStraight(arm, at, arm.fk(stops[i][0])), seen = place.along(m);
                way = put('a clear way', seen.ok, null, seen.ok ? '' : `In a straight line ${seen.text}`);
                if (way) { parts.push(m); at = m.end; if (seen.least.left < least) { least = seen.least.left; between = seen.least.between; } }
            } else {
                const r = plan(place, at, stops[i], { seed: task.seed || 1 });
                way = put('a clear way', r.ok, null, r.ok ? '' : r.text);
                if (way) { parts.push(r.motion); at = r.motion.end; if (r.least.left < least) { least = r.least.left; between = r.least.between; } }
            }
        } catch (e) { if (e.kind !== 'infeasible') throw e; way = put('a clear way', false, null, `${e.message[0].toUpperCase()}${e.message.slice(1).replace(/\.$/, '')}.`); }
    }
    if (!way) return verdict(bare.name, checks, { arm, motion: null, q: null });
    if (!parts.length) return verdict(bare.name, checks, { arm, motion: null, q: at });
    if (between) checks[checks.length - 1].text = `On the way ${between.join(' and ')} come nearest, ${say(least * 1000)} mm apart.`;
    const motion = parts.length > 1 ? inTurn(parts) : parts[0];
    if (task.within) put('the time', motion.duration <= task.within, motion.duration / task.within, motion.duration <= task.within ? `It takes ${sayTime(motion.duration)} of the ${sayTime(task.within)} allowed.` : `It takes ${sayTime(motion.duration)}, and ${sayTime(task.within)} are allowed.${parts[0].held && parts[0].held[0] ? ` What holds it back is ${parts[0].held[0].why}.` : ''}`);
    else put('the time', true, null, `It takes ${sayTime(motion.duration)}.`);
    let most = null, force = null;
    if (heavy) {
        const rest = task.rest || 0, test = (a) => drives(a, motion, { rest, steps: 200 });
        force = test(arm);
        put('the drives', force.ok, force.worst.share, force.ok ? `Of the drives ${force.worst.name} is pressed hardest: ${say(100 * force.worst.share)} % of ${force.worst.limit}.` : force.text);
        // How much it could carry so.
        const held = (kg) => bare.holding({ ...(load || {}), mass: kg, ...(load && load.inertia && load.mass ? { inertia: load.inertia.map((v) => (v * kg) / load.mass) } : {}) });
        if (test(held(0)).ok) {
            let lo = 0, hi = Math.max(1, 2 * ((load && load.mass) || 0.5));
            while (hi < 1e4 && test(held(hi)).ok) { lo = hi; hi *= 2; }
            for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2; if (test(held(m)).ok) lo = m; else hi = m; }
            most = lo; put('the load', true, null, `${force.ok ? 'On this motion it could carry' : 'On this motion it can carry no more than'} ${say(most, 2)} kg.`);
            // Said even where the rest fails, as it is what to change.
            if (!force.ok) checks[checks.length - 2].text += ` ${checks[checks.length - 1].text}`;
        } else if (!force.ok) checks[checks.length - 1].text += ' Not even empty can it move so fast.';
    }
    return verdict(bare.name, checks, { arm, motion, q: at, most, drives: force });
}
const sayBy = (arm, { joint, left }) => (arm.joints.find((j) => j.name === joint).type === 'revolute' ? sayAngle(Math.abs(left)) : `${say(Math.abs(left))} m`);
/** How much further out from the first axis the tool could still go, up to half a metre. */
function beyond(arm, T, options, q) {
    const o = arm.axes(arm.home)[0], d = sub(placeOf(T), o.at), out = add(d, o.along, -(d[0] * o.along[0] + d[1] * o.along[1] + d[2] * o.along[2]));
    if (len(out) < 1e-6) return 0.5;
    const u = unit(out), able = (s) => arm.ik(pose(add(placeOf(T), u, s), T), { ...options, near: q, starts: 6 }).solutions.length > 0;
    if (able(0.5)) return 0.5;
    let lo = 0, hi = 0.5;
    for (let k = 0; k < 9; k++) { const m = (lo + hi) / 2; if (able(m)) lo = m; else hi = m; }
    return lo;
}

/**
 * The task of a cart: to [x, y], from [x, y, heading] (else where it is), map (else its world), within (s), clear (m to be left at each side, 0.03),
 * slope (radians) and load (kg) with `mass`, `grip` and `force` (N, of both wheels together) where it goes uphill.
 */
function carts(cart, task) {
    only('can', task, ['to', 'from', 'map', 'within', 'clear', 'slope', 'load', 'mass', 'grip', 'force']);
    const { to, from = cart.at, map = cart.world, clear = 0.03 } = task, checks = [], put = (what, ok, share, text) => { checks.push({ what, ok, share, text }); return ok; }, wide = 2 * cart.radius, name = 'the cart';
    if (!to || !map) fail('input', 'can: a cart needs `to` and a map');
    const room = map.offAt(to[0], to[1])[0], kind = map.kind(to);
    if (kind !== 'open') put('the goal', false, null, kind === 'taken' ? 'Something stands at the goal.' : 'It is not known what is at the goal.');
    else put('the goal', room >= cart.radius + clear, (cart.radius + clear) / Math.max(1e-6, room), room >= cart.radius + clear ? '' : `At the goal the nearest thing is ${say(room * 100)} cm from its middle, and it needs ${say((cart.radius + clear) * 100)}.`);
    // The widest that could still go there.
    const goes = (c) => map.way(from, to, { clear: c });
    let lo = 0, hi = 1.5, points = goes(cart.radius + clear);
    if (kind === 'open' && goes(map.cell)) { lo = map.cell; for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2; if (goes(m)) lo = m; else hi = m; } }
    if (points) put('the width of the way', true, wide / (2 * lo), `At the narrowest place there are ${say(200 * lo)} cm for its ${say(100 * wide)}.`);
    else if (kind === 'open') put('the width of the way', false, lo ? wide / (2 * lo) : null, lo ? `At the narrowest place there are ${say(200 * lo)} cm, and it needs ${say(100 * (wide + 2 * clear))}.` : 'No way leads there.');
    let long = 0, time = 0;
    if (points) {
        let turned = 0;
        for (let i = 1; i < points.length; i++) { long += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]); if (i > 1) { const a = Math.atan2(points[i][1] - points[i - 1][1], points[i][0] - points[i - 1][0]), b = Math.atan2(points[i - 1][1] - points[i - 2][1], points[i - 1][0] - points[i - 2][0]); turned += Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))); } }
        time = long / cart.speed + turned / cart.turning + 1;
        put('the time', !task.within || time <= task.within, task.within ? time / task.within : null, `It is ${say(long)} m, about ${sayTime(time)}${task.within ? `, and ${sayTime(task.within)} are allowed` : ''}.`);
        put('its place by the wheels alone', true, null, `By its wheels alone it would be some ${say(100 * cart.slip * Math.sqrt(long / 2) * Math.hypot(1, (2 * long) / cart.track / Math.sqrt(3)))} cm unsure of its place there.`);
    }
    if (task.slope) {
        const mass = (task.mass || 0) + (task.load || 0), pull = mass * GRAVITY * Math.sin(task.slope), hold = (task.grip ?? 0.6) * mass * GRAVITY * Math.cos(task.slope);
        if (!(mass > 0)) fail('input', 'can: a slope needs the cart\'s mass (kg)');
        put('the grip of the wheels', pull <= hold, pull / hold, pull <= hold ? '' : `On ${sayAngle(task.slope)} its wheels slip.`);
        if (task.force) put('the pull uphill', pull <= task.force, pull / task.force, `Uphill it takes ${say(pull)} N of the ${say(task.force)} its wheels can give.`);
    }
    return verdict(name, checks, { points, length: long, time });
}
