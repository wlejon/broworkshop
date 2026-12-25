// lib/robot/share.js — two arms at one table that share out what is to be carried,
// and work at the same time without meeting.
//
//   const r = share([left, right], [boxAt([0.5, 0, -0.03], [1.9, 1.4, 0.06], 0, 'table')], boxes, goals);
//   r.text;   r.jobs;   r.at(3.2);                     // { q: [left's, right's], boxes: [pose, ...], holds: [-1, 2] }
//
// A box is { name, size, at (the middle of its foot), angle, mass }, its goal { at, angle }. The arm that is
// free first takes the box that lies most on its side, goes from its home and back to it, and waits before it begins
// as long as it must: the whole job is held against what the other arm does in that time. That gives a sound plan, not the shortest there is.

import { distance, Room } from './collide.js';
import { about, compose, down, fail, invert, only, plural, pose, say, sayTime } from './common.js';
import { borne, moveStraight } from './motion.js';
import { plan } from './plan.js';

const GRIP = 0.35, TOUCH = 0.002, WAIT = 0.2, PIECE = 4;     // s to take hold or let go, m, s between two tries, s looked at in one go
class Cannot extends Error {}

const standing = (box, { at, angle = 0 }) => pose([at[0], at[1], at[2] + box.size[2] / 2], about([0, 0, 1], angle));
const solid = (box, where, name = box.name) => ({ name, kind: 'box', half: box.size.map((v) => v / 2), pose: standing(box, where) });
const held = (arm, box) => arm.holding({ mass: box.mass, com: [0, 0, box.size[2] / 2], half: box.size.map((v) => v / 2) });

/** One box from where it lies to its goal, from the arm's home and back: { stages, duration, taken, put, lowers, grip }; the times are since its start. */
function carry(arm, box, goal, things, over, seed) {
    const H = box.size[2], here = solid(box, box), there = solid(box, goal), near = (s) => things.filter((t) => distance(s, t) < TOUCH).map((t) => t.name), loaded = held(arm, box), after = [...things, there];
    let told = null;
    for (const quarter of [0, 1, -1, 2]) {
        const stages = [], a = (quarter * Math.PI) / 2, top = (w, up = 0) => down([w.at[0], w.at[1], w.at[2] + H + up], (w.angle || 0) + a);
        let t = 0, q = arm.home;
        const go = (robot, motion, toolSpeed) => { const b = borne(robot, motion, toolSpeed); if (!b.motion) throw new Cannot(b.drives.text); stages.push({ from: t, motion: b.motion }); t += b.motion.duration; q = b.motion.end; };
        const free = (robot, others, to) => { const r = plan(new Room(robot, others), q, to, { seed }); if (!r.ok) throw new Cannot(r.text); go(robot, r.motion); };
        const straight = (robot, others, to, ignore) => { const m = moveStraight(robot, q, to, { toolSpeed: 0.3 }), seen = new Room(robot, others).along(m, { ignore, margin: 0.001 }); if (!seen.ok) throw new Cannot(seen.text); go(robot, m, 0.3); };
        try {
            free(arm, [...things, here], top(box, over));
            straight(arm, [...things, here], top(box), [box.name]);
            const taken = t += GRIP;
            straight(loaded, things, top(box, over), near(here));
            free(loaded, things, top(goal, over));
            const lowers = t;
            straight(loaded, things, top(goal), near(there));
            const put = t;
            t += GRIP;
            straight(arm, after, top(goal, over), [box.name]);
            free(arm, after, arm.home);
            return { stages, duration: t, taken, put, lowers, grip: compose(invert(top(box)), standing(box, box)) };
        } catch (e) { if (!(e instanceof Cannot) && e.kind !== 'infeasible') throw e; told = told || e.message; }
    }
    throw new Cannot(told);
}
const during = (job, t) => { let k = 0; while (k + 1 < job.stages.length && job.stages[k + 1].from <= t) k++; return job.stages[k].motion.at(t - job.stages[k].from); };

/**
 * Two arms (each with its base, its home clear of the other's) and `things` that stand still. `goals` has one for each box, null for one that stays. Options:
 * apart (m that the arms keep between them), over (m above a box from which it is taken straight down). Gives { ok, duration, alone (s, one job after
 * another), jobs: [{ arm, box, start, taken, put, end, waits }], least (m between the arms), at(t), text }.
 */
export function share(arms, things, boxes, goals, options = {}) {
    only('share', options, ['apart', 'over']);
    const { apart = 0.02, over = 0.07 } = options;
    if (!Array.isArray(arms) || arms.length !== 2) fail('input', 'share: two arms');
    if (arms[0].name === arms[1].name) fail('input', 'share: the two arms need names of their own');
    if (goals.length !== boxes.length) fail('input', `share: ${plural(goals.length, 'goal')} for ${boxes.length} boxes; each needs one, or null`);
    for (const b of boxes) only('a box', b, ['name', 'size', 'at', 'angle', 'mass', 'color']);
    const now = boxes.map((b) => solid(b, b)), then_ = boxes.map((b, i) => goals[i] && solid(b, goals[i])), still = arms.map((a) => a.home.map(() => 0));

    // What has to be done before box j: what it is to stand on lies there already ('on'), what stands on it or in its place is gone ('off').
    const needs = boxes.map((_, j) => (goals[j] ? boxes.flatMap((b, i) => {
        if (i === j || !goals[i]) return [];
        if ((distance(now[j], now[i]) < TOUCH && b.at[2] > boxes[j].at[2] + 1e-6) || distance(then_[j], now[i]) < -1e-6) return [{ i, how: 'off' }];
        return distance(then_[j], then_[i]) < TOUCH && goals[i].at[2] < goals[j].at[2] - 1e-6 ? [{ i, how: 'on' }] : [];
    }) : []));

    const lines = [[], []], done = new Map(), rooms = new Map();
    const free = (k) => (lines[k].length ? lines[k][lines[k].length - 1].end : 0);
    const laden = (k, i) => (i < 0 ? arms[k] : held(arms[k], boxes[i]));
    const kept = (key, make) => { if (!rooms.has(key)) rooms.set(key, make()); return rooms.get(key); };
    /** Where arm k is at a time, and which box it holds; at home between its jobs. `more` is a job that is only thought of. */
    const look = (k, t, more = null) => {
        const l = more && more.k === k && t >= more.start && t <= more.end ? more : lines[k].find((x) => t >= x.start && t <= x.end);
        if (!l) return { q: arms[k].home, v: still[k], box: -1 };
        const u = t - l.start, s = during(l.job, u);
        return { q: s.q, v: s.v, box: u >= l.job.taken && u <= l.job.put ? l.i : -1 };
    };
    /** Goes through a time in pieces in which nothing is taken or put down: `room(middle)` and `state(t)` for each. The least distance, or what touches. */
    const through = (from, to, more, room, state, margin) => {
        const cuts = [from, to], least = { left: Infinity, between: null };
        for (const l of [...lines[0], ...lines[1], ...(more ? [more] : [])]) for (const c of [l.start, l.start + l.job.taken, l.start + l.job.put, l.end]) if (c > from && c < to) cuts.push(c);
        for (let t = from + PIECE; t < to; t += PIECE) cuts.push(t);
        cuts.sort((a, b) => a - b);
        for (let n = 0; n + 1 < cuts.length; n++) {
            const [a, b] = [cuts[n], cuts[n + 1]];
            if (b - a < 1e-6) continue;
            const seen = room((a + b) / 2).along({ duration: b - a, at: (t) => state(a + t) }, { margin });
            if (seen.least.left < least.left) Object.assign(least, seen.least, { at: a + seen.least.at });
            if (!seen.ok) return { ok: false, least };
        }
        return { ok: true, least };
    };
    const both = (from, to, more, margin) => through(from, to, more, (t) => { const [x, y] = [look(0, t, more).box, look(1, t, more).box]; return kept(`${x} ${y}`, () => new Room([laden(0, x), laden(1, y)], [], { own: false })); }, (t) => { const a = look(0, t, more), b = look(1, t, more); return { q: [...a.q, ...b.q], v: [...a.v, ...b.v] }; }, margin);
    /** The other arm keeps clear of the box where it now comes to stand. */
    const clearOf = (more) => { const o = 1 - more.k, from = more.start + more.job.put; return through(from, Math.max(free(o), from + 0.01), null, (t) => { const x = look(o, t).box; return kept(`${o} ${x} by ${more.i}`, () => new Room(laden(o, x), [then_[more.i]], { own: false })); }, (t) => look(o, t), 0.003).ok; };

    const open = new Set(goals.flatMap((g, i) => (g ? [i] : [])));
    let why = 'each of the boxes left waits for another to be moved first';
    const place = (k) => {
        const o = 1 - k, off = (j, n) => Math.hypot(boxes[j].at[0] - arms[n].base[9], boxes[j].at[1] - arms[n].base[10]), ready = [...open].filter((j) => needs[j].every((n) => done.has(n.i))).sort((a, b) => off(a, k) - off(a, o) - off(b, k) + off(b, o));
        for (const j of ready) {
            const first = Math.max(free(k), ...needs[j].filter((n) => n.how === 'off').map((n) => done.get(n.i).end));
            for (const from of new Set([first, Math.max(first, free(o))])) {
                // What the other arm is at stands, for this one, both where it was and where it goes.
                const others = [...things, ...boxes.flatMap((b, i) => { const d = done.get(i); return i === j ? [] : !d ? [now[i]] : d.end <= from + 1e-9 ? [then_[i]] : [then_[i], { ...now[i], name: `${b.name}, before` }]; })];
                let job;
                try { job = carry(arms[k], boxes[j], goals[j], others, over, j + 1); } catch (e) { if (!(e instanceof Cannot)) throw e; why = `${boxes[j].name}: ${e.message}`; continue; }
                const begin = Math.max(from, ...needs[j].filter((n) => n.how === 'on').map((n) => { const d = done.get(n.i); return d.start + d.job.put + GRIP - job.lowers; })), last = Math.max(begin, free(o));
                for (let s = begin; ; s = Math.min(last, s + WAIT)) {
                    const more = { k, i: j, job, start: s, end: s + job.duration, waits: s - free(k) };
                    if (both(s, more.end, more, apart).ok && clearOf(more)) return more;
                    if (s >= last) break;
                }
                why = `${boxes[j].name}: ${arms[o].name} is in the way, also while it stands at home`;
            }
        }
        return null;
    };
    while (open.size) {
        const [a, b] = free(0) <= free(1) ? [0, 1] : [1, 0], l = place(a) || place(b);
        if (!l) break;
        lines[l.k].push(l); done.set(l.i, l); open.delete(l.i);
    }

    const duration = Math.max(free(0), free(1)), jobs = [...done.values()].sort((a, b) => a.start - b.start), alone = jobs.reduce((s, l) => s + l.job.duration, 0), seen = jobs.length ? both(0, duration, null, 0) : { ok: true, least: { left: Infinity } }, ok = !open.size && seen.ok;
    const names = (k) => jobs.filter((l) => l.k === k).map((l) => boxes[l.i].name).join(', '), waits = jobs.reduce((s, l) => s + l.waits, 0), { least } = seen;
    return {
        ok, duration, alone, least: least.left, left: [...open].map((i) => boxes[i].name), arms, boxes,
        jobs: jobs.map((l) => ({ arm: arms[l.k].name, box: boxes[l.i].name, start: l.start, taken: l.start + l.job.taken, put: l.start + l.job.put, end: l.end, waits: l.waits })),
        /** The joints of both, the poses of all boxes, and which one each arm holds (or -1). */
        at(t) {
            const s = [look(0, t), look(1, t)];
            return { q: s.map((x) => x.q), holds: s.map((x) => x.box), boxes: boxes.map((b, i) => { const l = done.get(i), u = l ? t - l.start : -1; return !l || u < l.job.taken ? now[i].pose : u <= l.job.put ? compose(arms[l.k].fk(during(l.job, u).q), l.job.grip) : then_[i].pose; }) };
        },
        text: `${open.size ? `Not all can be done: ${why.replace(/\.$/, '')}. ` : ''}${[0, 1].filter((k) => names(k)).map((k) => `${arms[k].name} carries ${names(k)}`).join('; ')}${jobs.length ? `. All is done after ${sayTime(duration)}, where one job after another would take ${sayTime(alone)}; ${waits > 1e-6 ? `they wait ${sayTime(waits)} for each other` : 'neither waits'}. ${least.between ? `The arms come no nearer to each other than ${say(100 * least.left)} cm, at ${sayTime(least.at)}.` : 'The arms are never within 30 cm of each other.'}` : ''}`,
    };
}
