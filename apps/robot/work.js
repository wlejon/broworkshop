// apps/robot/work.js: a task done by lib/robot, as plain data that a Worker can send: the motion in small steps, what is
// drawn under it, what was carried where, and what it comes to in sentences. `Take` (take.js) plays it.
//
//   const t = armWork({ arm, things, q, task: { do: 'carry', way: 'stack', things: [2, 3, 4], on: 1 } });
//   t.ok;  t.text;  t.stops;  t.margin;  t.end;          // { q, things, held } after it; `held` is the name of what stays in the hand
//
// Where nothing can be done `q` is null, `text` saying what stops it.

import { approach, borne, can, Cart, compose, down, explore, Follower, GridMap, invert, matchScan, moveStraight, plan, pose, programOf, Room, then, undo } from '/lib/robot/index.js';
import { about, add, placeOf, plural, say, sayTime } from '/lib/robot/common.js';
import { covers, dropped, heldBy, inWay, loadOf, onto, solidOf, spotOn, standing, standsOn, topOf, underOf } from './cell.js';

const GRIP = 0.35, OVER = 0.07;     // s to take hold or let go, m above a thing
const upper = (t) => t[0].toUpperCase() + t.slice(1);
export const plainMap = ({ cell, lo, w, h, odds }) => ({ cell, lo, w, h, odds });
export function mapFrom({ cell, lo, w, h, odds }) { const m = new GridMap({ cell, lo, size: [w * cell, h * cell] }); m.odds.set(odds); return m; }

// ---- Arms ----

/** Where each thing is to go, one after another, by a task's words: [{ thing, at, angle }]. Throws where there is no place. */
export function jobsOf(things, task, foot = [0, 0]) {
    let now = things.slice();
    const jobs = [], far = ([x, y]) => Math.hypot(x - foot[0], y - foot[1]) > 0.25, free = (i) => { const above = onto(now, i)[0]; if (above) throw new Error(`${upper(above.name)} stands on ${now[i].name}; take that first`); };
    const put = (i, { at, angle }) => { free(i); jobs.push({ thing: i, at, angle }); now = now.map((t, k) => (k === i ? { ...t, at, angle } : t)); };
    // The uppermost first, so that nothing is pulled from under another.
    const list = task.things.filter((i) => i !== task.on).sort((a, b) => topOf(things[b]) - topOf(things[a]));
    if (task.way === 'swap') {
        // One stands aside on the table while the other takes its place.
        const [i, k] = task.things, a = now[i], b = now[k], table = now.find((t) => t.name === 'table'), s = table && spotOn(now, table, a, { near: a.at, free: (at) => far(at) && [a, b].every((o) => Math.hypot(at[0] - o.at[0], at[1] - o.at[1]) > 0.24) });
        if (!s) throw new Error(`There is no room on the table to set ${a.name} aside`);
        put(i, s); put(k, { at: a.at, angle: a.angle }); put(i, { at: b.at, angle: b.angle });
        return jobs;
    }
    if (task.way === 'at') {
        const [i] = list, t = now[i], d = dropped(now, t, task.at);
        if (!d) throw new Error('There is no table at that place');
        const hit = inWay(now, { ...t, at: d.at }, { skip: [d.on.name] });
        if (hit) throw new Error(`${hit.loose ? upper(hit.name) : `The ${hit.name}`} is in the way there`);
        put(i, { at: d.at, angle: t.angle + (task.turn || 0) });
        return jobs;
    }
    // What stands on the pallet does not stand on the table; of a pile only what is under its top is where it belongs.
    const on = task.on, pile = task.way === 'stack' || things[on].loose, piled = pile ? list.filter((i) => standsOn(things, i, on)) : [], there = pile ? piled.filter((i) => i === piled[0] || standsOn(things, piled[0], i)) : list.filter((i) => underOf(things, things[i]) === on), rest = list.filter((i) => !there.includes(i));
    if (!rest.length) throw new Error(list.length > 1 ? 'They stand there already' : 'It stands there already');
    if (pile) {
        let base = there.length ? there[0] : on;
        for (const i of rest) {
            const under = now[base];
            if (base === on && !under.loose) { const s = spotOn(now, under, now[i], { free: far }); if (!s) throw new Error(`There is no room for ${now[i].name} on the ${under.name}`); put(i, s); } else { free(base); put(i, { at: [under.at[0], under.at[1], topOf(under)], angle: under.angle }); }
            base = i;
        }
        return jobs;
    }
    for (const i of rest) {
        // On something as large as the table, near where it was.
        const wide = Math.min(...things[on].size.slice(0, 2)) > 0.8, s = spotOn(now, now[on], now[i], { free: far, ...(wide ? { near: now[i].at } : {}) });
        if (!s) throw new Error(`There is no room for ${now[i].name} on the ${now[on].name}`);
        put(i, s);
    }
    return jobs;
}

class Stopped extends Error { constructor(what, text) { super(text); this.what = what; } }

/** Takes things one after another to their places and goes home. With the task { do: 'lift', things: [i] } it only lifts one and keeps it. What is in the hand already (`held`, its name) comes first. */
function carry(arm, things, q0, task, inHand = null) {
    const lift = task.do === 'lift', jobs = lift ? task.things.map((thing) => ({ thing })) : jobsOf(things, task, arm.base.slice(9, 11)), parts = [], marks = [], carries = [], tried = [];
    if (inHand && (lift || jobs[0].thing !== inHand.i)) throw new Error(lift && task.things[0] === inHand.i ? `It holds ${inHand.thing.name} already` : `It holds ${inHand.thing.name}. Say first where to put that: "put ${inHand.thing.name} on the table"`);
    let now = things.slice(), q = q0, t = 0;
    const run = { q, t, parts: [], carries: [], marks: [] };
    const go = (robot, motion, room, ignore, label, toolSpeed) => {
        const b = borne(robot, motion, toolSpeed);
        if (!b.motion) throw new Stopped('the drives', `it is too heavy: even at a quarter of its speed ${b.drives.worst.name} would need ${say(100 * b.drives.worst.share)} % of ${b.drives.worst.limit}`);
        run.parts.push({ from: run.t, motion: b.motion, arm: robot, room, ignore, drives: b.drives }); run.marks.push({ t: run.t, text: label });
        run.t += b.motion.duration; run.q = b.motion.end;
    };
    const free = (robot, others, to, label, seed) => { const room = new Room(robot, others), r = plan(room, run.q, to, { seed }); if (!r.ok) throw new Stopped(r.why === 'reach' ? 'the reach' : 'a clear way', r.text); go(robot, r.motion, room, [], label); };
    const straight = (robot, others, to, ignore, label) => {
        const room = new Room(robot, others);
        let m;
        try { m = moveStraight(robot, run.q, to, { toolSpeed: 0.3 }); } catch (e) { if (e.kind !== 'infeasible') throw e; throw new Stopped('the reach', e.message); }
        const seen = room.along(m, { ignore, margin: 0.001 });
        if (!seen.ok) throw new Stopped('a clear way', seen.text);
        go(robot, m, room, ignore, label, 0.3);
    };
    // What is in the hand is only carried on and set down, the hand standing against it as it does.
    const down_ = ({ thing: i, at, angle }, seed) => {
        const box = now[i], solids = now.map(solidOf), others = solids.filter((_, k) => k !== i), turned = angle - Math.PI * Math.round((angle - box.angle) / Math.PI), after = { ...box, at, angle: turned }, hand = (up) => compose(standing({ ...after, at: [at[0], at[1], at[2] + up] }), invert(inHand.grip)), to = now.find((o) => o.name !== box.name && Math.abs(topOf(o) - at[2]) < 0.003 && covers(o, at));
        free(inHand.arm, others, hand(OVER), `over with ${box.name}`, seed);
        straight(inHand.arm, others, hand(0), to ? [to.name] : [], `sets ${box.name} down`);
        run.carries.push({ thing: i, from: 0, to: run.t, grip: inHand.grip, after });
        run.t += GRIP;
        straight(arm, now.map((o, k) => solidOf(k === i ? after : o)), hand(OVER), [box.name], `clear of ${box.name}`);
        return after;
    };
    // One thing, taken with the hand turned by `quarter` turns against it.
    const one = (job, quarter, seed) => {
        if (inHand && job.thing === inHand.i && !carries.length) return down_(job, seed);
        if (lift) {
            const box = now[job.thing], [x, y, z] = box.at, H = box.size[2], solids = now.map(solidOf), others = solids.filter((_, k) => k !== job.thing), a = box.angle + (quarter * Math.PI) / 2, hand = (up) => down([x, y, z + H + up], a), from = now[underOf(now, box)], held = arm.holding(loadOf(box)), grip = compose(invert(hand(0)), standing(box));
            free(arm, solids, hand(OVER), `to ${box.name}`, seed);
            straight(arm, solids, hand(0), [box.name], `down to ${box.name}`);
            run.t += GRIP;
            const taken = run.t;
            const rise = task.up || 0.15;
            straight(held, others, hand(rise), from ? [from.name] : [], `up with ${box.name}`);
            const after = { ...box, at: [x, y, z + rise] };
            run.carries.push({ thing: job.thing, from: taken, to: run.t, grip, after });
            return after;
        }
        const box = now[job.thing], [x, y, z] = box.at, H = box.size[2], half = box.size.map((v) => v / 2), solids = now.map(solidOf), others = solids.filter((_, k) => k !== job.thing), a = (quarter * Math.PI) / 2, held = arm.holding({ mass: box.mass, com: [0, 0, H / 2], half }), X = job.at;
        const top = down([x, y, z + H], box.angle + a), above = down([x, y, z + H + OVER], box.angle + a), put = down([X[0], X[1], X[2] + H], job.angle + a), ready = down([X[0], X[1], X[2] + H + OVER], job.angle + a), from = now[underOf(now, box)], after = { ...box, at: job.at, angle: job.angle }, to = now.find((o) => o.name !== box.name && Math.abs(topOf(o) - X[2]) < 0.003 && covers(o, X));
        free(arm, solids, above, `to ${box.name}`, seed);
        straight(arm, solids, top, [box.name], `down to ${box.name}`);
        run.t += GRIP;
        const taken = run.t;
        straight(held, others, above, from ? [from.name] : [], `up with ${box.name}`);
        free(held, others, ready, `over with ${box.name}`, seed);
        straight(held, others, put, to ? [to.name] : [], `sets ${box.name} down`);
        run.carries.push({ thing: job.thing, from: taken, to: run.t, grip: compose(invert(top), standing(box)), after });
        run.t += GRIP;
        straight(arm, now.map((o, k) => solidOf(k === job.thing ? after : o)), ready, [box.name], `clear of ${box.name}`);
        return after;
    };
    const attempt = (fn) => { Object.assign(run, { q, t, parts: [], carries: [], marks: [] }); const r = fn(); q = run.q; t = run.t; parts.push(...run.parts); carries.push(...run.carries); marks.push(...run.marks); return r; };
    for (const [n, job] of jobs.entries()) {
        let after = null;
        tried.length = 0;
        for (const quarter of [0, 1, -1, 2]) {
            try { after = attempt(() => one(job, quarter, n + 1)); break; } catch (e) {
                if (!(e instanceof Stopped)) throw e;
                tried.push(e);
                // Turning the hand makes nothing lighter.
                if (e.what === 'the drives') break;
            }
        }
        if (!after) return { ok: false, stops: tried[0].what, text: `${upper(now[job.thing].name)} cannot be taken there: ${tried[0].message.replace(/\.$/, '')}.${n ? ` The ${n > 1 ? `${n} before it` : 'one before it'} could be.` : ''}` };
        now = now.map((o, k) => (k === job.thing ? after : o));
    }
    if (lift) { const { name, mass } = now[jobs[0].thing]; return { ok: true, parts, carries, marks, things: now, held: name, q, duration: t, text: `It holds ${name}, ${say(mass)} kg, after ${sayTime(t)}.` }; }
    let home = true;
    try { attempt(() => free(arm, now.map(solidOf), arm.home, 'home', jobs.length + 1)); } catch (e) { if (!(e instanceof Stopped)) throw e; home = false; }
    const names = jobs.length > 1 ? `${plural(jobs.length, 'thing')} ${task.way === 'stack' ? 'stacked' : 'placed'}` : `${upper(now[jobs[0].thing].name)} placed`;
    if (task.way === 'swap') return { ok: true, parts, carries, marks, things: now, q, duration: t, text: `${upper(now[task.things[0]].name)} and ${now[task.things[1]].name} have changed places in ${sayTime(t)}.` };
    return { ok: true, parts, carries, marks, things: now, q, duration: t, text: `${names} on the ${task.way === 'at' ? things[underOf(now, now[jobs[0].thing])].name : things[task.on].name} in ${sayTime(t)}.${home ? '' : ' It finds no way home from there.'}` };
}

/** Waves: the hand up, to and fro three times, and home. An arm whose hand cannot look up swings its first joint. */
function wave(arm, things, q, inHand) {
    if (inHand) throw new Error(`It holds ${inHand.thing.name}; say first where to put that`);
    const room = new Room(arm, things.map(solidOf)), [bx, by, bz] = placeOf(arm.base), free = (list) => list.find((x) => room.free(x, { margin: 0.01 })), up = (h, x, turn) => pose([bx + x, by, bz + h * arm.span], about([1, 0, 0], turn));
    let stands = null;
    for (const h of [0.95, 0.85, 0.75, 0.65, 0.55]) for (const x of [0.25, 0.35, 0.15]) {
        const middle = stands ? null : free(arm.ik(up(h, x, 0), { near: arm.home }).solutions.map((s) => s.q)), sides = middle && [0.45, -0.45].map((turn) => free(arm.ik(up(h, x, turn), { near: middle }).solutions.map((s) => s.q)));
        if (middle && sides[0] && sides[1] && sides.every((s) => s.every((v, i) => Math.abs(v - middle[i]) < 1.5))) stands = [middle, ...sides];
    }
    if (!stands) { const at = (by_) => arm.home.map((v, i) => (i ? v : Math.max(arm.joints[0].low, Math.min(arm.joints[0].high, v + by_)))); stands = [arm.home, at(0.3), at(-0.3)]; }
    const [middle, a, b] = stands, parts = [], marks = [{ t: 0, text: 'waves' }];
    let t = 0, now = q;
    for (const to of [middle, a, b, a, b, a, middle, arm.home]) {
        if (to.every((v, i) => Math.abs(v - now[i]) < 1e-9)) continue;
        const r = plan(room, now, to), m = r.ok ? borne(arm, r.motion) : null;
        if (!m || !m.motion) return { ok: false, stops: r.ok ? 'the drives' : 'a clear way', text: r.ok ? m.drives.text : `It has no room to wave: ${r.text}` };
        parts.push({ from: t, motion: m.motion, arm, room, ignore: [], drives: m.drives }); t += m.motion.duration; now = m.motion.end;
    }
    return { ok: true, parts, marks, q: now, duration: t, text: `It waved, ${sayTime(t)}.` };
}

/** go() with what is in the hand, which goes along and has to stay upright. */
function along(arm, things, q, task, inHand) {
    if (!inHand) return go(arm, things, q, task);
    const r = go(arm, inHand.others, q, { ...task, hold: inHand.load });
    if (!r.parts) return { ...r, things, held: inHand.thing.name };
    const after = inHand.at(r.q), low = r.parts.some((p) => Array.from({ length: 21 }, (_, k) => p.motion.at((p.motion.duration * k) / 20).q).some((x) => !inHand.at(x)));
    if (!after || low) return { ok: false, stops: 'what it holds', text: `${upper(inHand.thing.name)} would tilt in its hand; put it down first.` };
    return { ...r, held: inHand.thing.name, things: things.map((t, k) => (k === inHand.i ? after : t)), carries: [{ thing: inHand.i, from: 0, to: r.duration, grip: inHand.grip, after }] };
}

/** One motion to a place, a pose or joints. `task.hold` is kilograms, or a load as Arm.holding takes it. */
function go(arm, things, q, task) {
    const load = typeof task.hold === 'number' ? { mass: task.hold } : task.hold || null, room = new Room(load && load.half ? arm.holding(load) : arm, things.map(solidOf)), limits = { from: q, ...(task.within ? { within: task.within } : {}), ...(load ? { hold: load } : {}) };
    if (task.do === 'joints') {
        const to = task.home ? arm.home : q.map((v, i) => (i === task.joint ? (task.to !== undefined ? task.to : v + task.by) : v)), j = arm.joints[task.joint], over = task.home ? 0 : Math.max(j.low - to[task.joint], to[task.joint] - j.high);
        if (to.every((v, i) => Math.abs(v - q[i]) < 1e-9)) return { ok: true, still: true, text: 'It stands so already.' };
        if (over > 1e-9) return { ok: false, stops: 'the joints\' limits', text: `${upper(j.name)} goes from ${sayJoint(j, j.low)} to ${sayJoint(j, j.high)}; ${sayJoint(j, to[task.joint])} is past that.` };
        const r = plan(room, q, to), robot = load ? arm.holding(load) : arm;
        if (!r.ok) return { ok: false, stops: 'a clear way', text: r.text };
        const b = borne(robot, r.motion);
        if (!b.motion) return { ok: false, stops: 'the drives', text: b.drives.text };
        const late = task.within && b.motion.duration > task.within;
        return { ok: !late, stops: late ? 'the time' : null, parts: [{ from: 0, motion: b.motion, arm: robot, room, ignore: [], drives: b.drives }], q: b.motion.end, duration: b.motion.duration, text: late ? `It takes ${sayTime(b.motion.duration)}, and ${sayTime(task.within)} are allowed.` : `It is there in ${sayTime(b.motion.duration)}.` };
    }
    const T = arm.fk(q), over = task.over !== undefined ? things[task.over] : null, at = over ? [over.at[0], over.at[1], topOf(over) + OVER] : task.to;
    let r, slanted = false;
    if (task.by) r = can(room, { ...limits, to: pose(add(placeOf(T), task.by), T), straight: true });
    else {
        const angle = over ? over.angle : Math.atan2(at[1] - arm.base[10], at[0] - arm.base[9]);
        r = can(room, { ...limits, to: task.pose || down(at, angle), ...(task.straight ? { straight: true } : {}) });
        if (!r.ok && r.stops === 'the reach' && !task.pose) { const any = can(room, { ...limits, to: pose(at, T), only: 'place', ...(task.straight ? { straight: true } : {}) }); if (any.stops !== 'the reach') { r = any; slanted = true; } }
    }
    const text = `${slanted ? 'Not with the hand pointing down, but aslant. ' : ''}${r.text}`;
    if (!r.motion) return { ok: r.ok, still: r.ok, stops: r.stops, text };
    return { ok: r.ok, stops: r.stops, parts: [{ from: 0, motion: r.motion, arm: r.arm, room, ignore: [], drives: r.drives }], q: r.motion.end, duration: r.motion.duration, margin: r.margin, most: r.most, text };
}
export const sayJoint = (j, v) => (j.type === 'revolute' ? `${+((v * 180) / Math.PI).toFixed(1)}°` : `${+(v * 100).toFixed(1)} cm`);

/** Does an arm's task: a take. `held` is the name of what is in its hand. */
export function armWork({ arm, things, q, held = null, task }) {
    const inHand = heldBy({ arm, things, q, held }), carries_ = task.do === 'carry' || task.do === 'lift', r = carries_ ? carry(arm, things, q, task, inHand) : task.do === 'wave' ? wave(arm, things, q, inHand) : along(arm, things, q, task, inHand), out = { kind: 'arm', ok: r.ok, text: r.text, stops: r.stops || null, margin: r.margin || null, most: r.most ?? null, still: !!r.still, q: null, duration: 0, marks: r.marks || [], carries: r.carries || [], end: { q: r.q || q, things: r.things || things, held: r.held || null } };
    if (!r.parts) return out;
    if (carries_ && task.within && r.duration > task.within) { out.ok = false; out.stops = 'the time'; out.text = `It takes ${sayTime(r.duration)}, and ${sayTime(task.within)} are allowed. ${r.text}`; }

    // Small even steps through all of it, with what is drawn.
    const T = r.duration, count = Math.min(4000, Math.max(60, Math.ceil(T / 0.01))) + 1, dt = T / (count - 1), n = arm.n, Q = new Float64Array(count * n), speed = arm.joints.map(() => new Float32Array(count)), torque = arm.joints.map(() => new Float32Array(count)), near = new Float32Array(count);
    let k = 0, nearest = { left: Infinity, between: null };
    for (let i = 0; i < count; i++) {
        const t = i * dt;
        while (k + 1 < r.parts.length && r.parts[k + 1].from <= t + 1e-12) k++;
        const p = r.parts[k], s = p.motion.at(Math.min(t - p.from, p.motion.duration)), moves = t - p.from < p.motion.duration, d = p.drives;
        s.q.forEach((v, j) => { Q[i * n + j] = v; speed[j][i] = moves ? (100 * Math.abs(s.v[j])) / arm.joints[j].speed : 0; });
        if (d) { const x = Math.min(d.t.length - 1, Math.round(((t - p.from) / p.motion.duration) * (d.t.length - 1))); torque.forEach((l, j) => { l[i] = (100 * Math.abs(d.torque[j][x])) / arm.joints[j].torque; }); }
        const c = p.room.clearance(s.q, { upTo: 0.15, ignore: p.ignore });
        near[i] = 1000 * c.left;
        if (c.between && c.left < nearest.left) nearest = { ...c, t };
    }
    const known = arm.joints.map((j, i) => i).filter((i) => Number.isFinite(arm.joints[i].torque) && r.parts.some((p) => p.drives)), line = (list) => list.map((i) => ({ name: arm.joints[i].name, color: i }));
    out.q = Q; out.n = n; out.dt = dt; out.count = count; out.duration = T;
    out.strips = [
        { title: 'Speed, % of what each joint may', unit: '%', limit: 100, top: 100, lines: line(arm.joints.map((_, i) => i)), values: speed },
        { title: known.length ? 'Torque, % of what each joint bears' : 'Torque: this robot\'s limits are not known', unit: '%', limit: 100, top: 100, lines: line(known), values: known.map((i) => torque[i]) },
        { title: 'Nearest to anything, mm', unit: 'mm', least: 0, top: 150, lines: [{ name: 'nearest', color: -1 }], values: [near] },
    ];
    if (task.do !== 'go') {
        // A task of can() has its own sentences.
        const peaks = known.map((i) => ({ name: arm.joints[i].name, share: torque[i].reduce((a, b) => Math.max(a, b), 0) / 100 })), w = peaks.length ? peaks.reduce((a, b) => (b.share > a.share ? b : a)) : null;
        out.margin = out.ok && w ? { what: `the torque of ${w.name}`, left: 1 - w.share } : null;
        out.text += `${nearest.between ? ` ${carries_ ? 'Between setting down and taking up' : 'On the way'}, ${nearest.between.join(' and ')} come nearest, ${say(1000 * nearest.left)} mm apart.` : ''}${w ? ` ${upper(w.name)} is pressed hardest, at ${say(100 * w.share)} % of the torque it bears.` : ''}`;
    }
    out.nearest = nearest;
    // A programme begins and ends with an empty hand.
    if (out.ok && !inHand && !r.held) out.program = programme(arm, things, r, task);
    return out;
}
/** The motion as lib/robot's Program has it, as plain data: where nothing moves for a while, the hand opens or closes. */
function programme(arm, things, { parts, carries = [], marks = [] }, task) {
    const steps = [], said = (t) => { const m = marks.filter((k) => Math.abs(k.t - t) < 1e-6).pop(); return m ? m.text : ''; };
    let t = 0;
    for (const p of parts) {
        if (p.from - t > 1e-6) { const taken = carries.find((c) => Math.abs(c.from - p.from) < 1e-6), c = taken || carries.find((k) => Math.abs(k.to - t) < 1e-6), thing = things[c.thing]; steps.push({ grip: taken ? 'close' : 'open', seconds: p.from - t, width: Math.min(thing.size[0], thing.size[1]), text: `${taken ? 'takes' : 'lets go of'} ${thing.name}` }); }
        steps.push({ motion: p.motion, text: said(p.from) }); t = p.from + p.motion.duration;
    }
    const { name, robot, joints, steps: list } = programOf(arm, steps, { name: task.do === 'carry' ? (task.way === 'stack' ? 'stacking' : 'placing') : 'motion' });
    return { name, robot, joints, steps: list };
}

/** The hand moved towards a pose from q by hand: { q, stops }: the joints that bring it there, or as near as it goes, and what holds it. */
export function handTo(arm, q, want) {
    const whole = approach(arm, want, q, { tol: 1e-5, most: 40 });
    if (whole.done) return { q: whole.q, stops: null };
    const any = approach(arm, want, q, { part: 'place', tol: 1e-5, most: 40 }), l = arm.toLimit(any.q);
    if (any.done) return { q: any.q, stops: null };
    return { q: any.q, stops: l.left < 1e-6 ? `${upper(l.joint)} is at its limit` : 'It reaches no further' };
}

// ---- Carts ----

/** Does a cart's task: a take. `rooms` are { name, ring }; `frame(state)` is called every second of its time while it maps. */
export function cartWork({ world: w, map: m, cart: options, at, thought, start, rooms, task }, frame = () => {}) {
    const world = mapFrom(w), cart = new Cart({ ...options, world, at, seed: 1 }), rows = [], since = { map: null }, note = (time, there) => { const [l, r] = cart.spin.map((v) => v * cart.wheel); rows.push([time, ...cart.at, ...there, (l + r) / 2, (r - l) / cart.track, world.offAt(cart.at[0], cart.at[1])[0] - cart.radius]); };
    const finish = (r) => {
        const count = rows.length, put = (f) => Float32Array.from(rows, f);
        return { kind: 'cart', still: !count, stops: null, margin: null, marks: [], ...r, count, dt: count > 1 ? rows[count - 1][0] / (count - 1) : 0, duration: count ? rows[count - 1][0] : 0, at: Float64Array.from(rows.flatMap((x) => x.slice(1, 4))), thought: Float64Array.from(rows.flatMap((x) => x.slice(4, 7))), since: since.map,
            end: { at: count ? cart.at : at, thought: count ? r.thought : thought, map: r.map || m },
            strips: [
                { title: 'Speed, % of what it may', unit: '%', limit: 100, top: 100, lines: [{ name: 'speed', color: 0 }, { name: 'turning', color: 1 }], values: [put((x) => (100 * Math.abs(x[7])) / cart.speed), put((x) => (100 * Math.abs(x[8])) / cart.turning)] },
                { title: 'Off from where it thinks it is, cm', unit: 'cm', top: 10, lines: [{ name: 'off', color: 3 }], values: [put((x) => 100 * Math.hypot(x[1] - x[4], x[2] - x[5]))] },
                { title: 'Nearest to anything, cm', unit: 'cm', least: 0, top: 60, lines: [{ name: 'nearest', color: -1 }], values: [put((x) => 100 * x[9])] },
            ] };
    };
    if (task.do === 'map') {
        let n = 0;
        note(0, at);
        const r = explore(cart, { most: task.within || 1500, each: ({ slam, time }) => {
            note(time, slam.at);
            if (n++ % 10) return;
            const { odds } = slam.map;
            if (!since.map) since.map = new Float32Array(odds.length).fill(Infinity);
            for (let c = 0; c < odds.length; c++) if (since.map[c] === Infinity && (odds[c] > 0.4 || odds[c] < -0.4)) since.map[c] = time;
            frame({ time, at: cart.at.slice(), map: plainMap({ ...slam.map, odds: odds.slice() }), known: slam.map.known.open });
        } });
        const seen = rooms.map((room) => ({ name: room.name, share: shareOf(world, r.map, room.ring) })), missed = seen.filter((s) => s.share < 0.9);
        // A map that is right as far as it goes is kept, one of a cart that lost its place is not.
        return finish({ ok: r.done, keep: !r.lost, stops: r.done ? null : r.lost ? 'the loss of its place' : 'the time', text: `${r.text}${r.lost ? '' : missed.length ? ` Seen of the floor of ${missed.map((s) => `${s.name} ${Math.round(100 * s.share)} %`).join(', ')}.` : rooms.length ? ' It has seen every room.' : ''}`, map: plainMap(r.map), thought: r.slam.at, rooms: seen });
    }
    if (!m) throw new Error('It knows no floor yet. Say: map this floor');
    const map = mapFrom(m), to = task.back ? start.slice(0, 2) : task.room ? middleOf(map, rooms.find((r) => r.name === task.room)) : task.to;
    if (!to) return finish({ ok: false, stops: 'the goal', text: `Of ${task.room} no floor is known that it could stand on.`, thought });
    const r = can(cart, { from: thought, to, map, ...(task.within ? { within: task.within } : {}) }), told = { ok: r.ok, stops: r.stops, margin: r.margin, thought };
    if (!r.points || !(r.ok || r.stops === 'the time')) return finish({ ...told, text: r.text });
    if (Math.hypot(to[0] - thought[0], to[1] - thought[1]) < 0.05) return finish({ ...told, text: 'It is there already.' });
    const along = (points) => new Follower(points, { speed: cart.speed, turning: cart.turning, radius: cart.radius, margin: 0.02, near: 0.05 }), most = 3 * r.time + 30, sure = (fit) => fit.known >= 20 && fit.agrees > 0.45;
    let follow = along(r.points), here = thought.slice(), from = cart.odometry.at, there = false, doubt = 0, knocks = 0;
    // Drives a tenth of a second and holds what it sees against its map; a scan that does not fit moves nothing.
    const go = (speed, turning) => {
        cart.drive(speed, turning, 0.1);
        const guess = then(here, undo(from, cart.odometry.at)), scan = cart.scan();
        let fit = matchScan(map, scan, guess, { hold: [0.06, 0.06] });
        if (!sure(fit)) fit = matchScan(map, scan, guess, { far: 0.4, turn: 0.4, hold: [0.3, 0.3] });
        from = cart.odometry.at;
        if (sure(fit)) { here = fit.at; doubt = 0; } else { doubt++; if (!cart.touching) here = guess; }
        note(cart.time, here);
    };
    note(0, here);
    while (cart.time < most && follow.stuck < 3 && doubt < 20 && knocks < 3) {
        const s = follow.step(here, map, 0.1);
        if (s.done) { there = true; break; }
        go(s.speed, s.turning);
        if (!cart.touching) continue;
        // After a knock it stops, backs off and looks for a way anew.
        knocks++;
        go(0, 0);
        for (let k = 0; k < 5; k++) { go(-0.12, 0); if (cart.touching) break; }
        follow = along(map.way(here, to, { clear: cart.radius + 0.02 }) || r.points);
    }
    const off = Math.hypot(cart.at[0] - to[0], cart.at[1] - to[1]), astray = Math.hypot(cart.at[0] - here[0], cart.at[1] - here[1]);
    if (doubt >= 20 || astray > 0.5) return finish({ ...told, thought: here, ok: false, stops: 'the loss of its place', text: `It lost its place on the way: it is ${say(100 * astray)} cm from where it takes itself to be, and ${say(off)} m from where it was to go.` });
    return finish({ ...told, thought: here, ok: r.ok && there, stops: there ? r.stops : 'the way', text: there ? `${r.text} Driven, it stood ${say(100 * off)} cm from the place after ${sayTime(cart.time)}${cart.bumps ? `, with ${plural(cart.bumps, 'knock')}` : ''}.` : `It did not get there: ${say(off)} m from it something not on its map is in the way.` });
}
function inside([x, y], ring) { let odd = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [c, d] = ring[j]; if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) odd = !odd; } return odd; }
function shareOf(world, map, ring) { let all = 0, seen = 0; for (let c = 0; c < world.odds.length; c += 3) { if (world.odds[c] > 0) continue; const p = world.place(c); if (!inside(p, ring)) continue; all++; if (map.kind(p) === 'open') seen++; } return all ? seen / all : 1; }
/** The place in a room, by what is known of it, with the most open floor about it. */
function middleOf(map, room) { let best = null, most = 0.05; for (let c = 0; c < map.odds.length; c++) { if (!(map.odds[c] < -0.4)) continue; const p = map.place(c); if (!inside(p, room.ring)) continue; const [d] = map.offAt(p[0], p[1]); if (d > most) { most = d; best = p; } } return best; }
