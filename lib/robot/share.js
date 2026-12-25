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
        const go = (robot, motion, text, toolSpeed) => { const b = borne(robot, motion, toolSpeed); if (!b.motion) throw new Cannot(b.drives.text); stages.push({ from: t, motion: b.motion, drives: b.drives, text }); t += b.motion.duration; q = b.motion.end; };
        const free = (robot, others, to, text) => { const r = plan(new Room(robot, others), q, to, { seed }); if (!r.ok) throw new Cannot(r.text); go(robot, r.motion, text); };
        const straight = (robot, others, to, ignore, text) => { const m = moveStraight(robot, q, to, { toolSpeed: 0.3 }), seen = new Room(robot, others).along(m, { ignore, margin: 0.001 }); if (!seen.ok) throw new Cannot(seen.text); go(robot, m, text, 0.3); };
        try {
            free(arm, [...things, here], top(box, over), `to ${box.name}`);
            straight(arm, [...things, here], top(box), [box.name], `down to ${box.name}`);
            const taken = t += GRIP;
            straight(loaded, things, top(box, over), near(here), `up with ${box.name}`);
            free(loaded, things, top(goal, over), `over with ${box.name}`);
            const lowers = t;
            straight(loaded, things, top(goal), near(there), `sets ${box.name} down`);
            const put = t;
            t += GRIP;
            straight(arm, after, top(goal, over), [box.name], `clear of ${box.name}`);
            free(arm, after, arm.home, 'home');
            return { stages, duration: t, taken, put, lowers, grip: compose(invert(top(box)), standing(box, box)) };
        } catch (e) { if (!(e instanceof Cannot) && e.kind !== 'infeasible') throw e; told = told || e.message; }
    }
    throw new Cannot(told);
}
const stageOf = (job, t) => { let k = 0; while (k + 1 < job.stages.length && job.stages[k + 1].from <= t) k++; return job.stages[k]; };
const during = (job, t) => { const s = stageOf(job, t); return s.motion.at(t - s.from); };

/**
 * Two arms (each with its base, its home clear of the other's) and `things` that stand still. `goals` has one for each box, null for one that stays. Options:
 * apart (m that the arms keep between them), over (m above a box from which it is taken straight down), late (s that either arm may be behind the
 * other without their meeting). Gives { ok, duration, alone (s, one job after another), jobs: [{ arm, box, k, i, start, taken, put, end, waits, grip }], least (m
 * between the arms), at(t), gap(t), steps (for each arm what programOf() takes, waiting included, with `at`, the time of each), text }.
 */
export function share(arms, things, boxes, goals, options = {}) {
    only('share', options, ['apart', 'over', 'late']);
    const { apart = 0.02, over = 0.07, late = 0 } = options, shifts = late > 0 ? [0, late, -late] : [0];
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
    const through = (from, to, more, room, state, margin, shift = 0) => {
        const cuts = [from, to], least = { left: Infinity, between: null };
        for (const l of [...lines[0], ...lines[1], ...(more ? [more] : [])]) for (const s of [l.start, l.start + l.job.taken, l.start + l.job.put, l.end]) { const c = s - (l.k === 1 ? shift : 0); if (c > from && c < to) cuts.push(c); }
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
    const roomOf = (x, y) => kept(`${x} ${y}`, () => new Room([laden(0, x), laden(1, y)], [], { own: false }));
    /** Both arms over a time, the second `shift` seconds ahead of the first. */
    const shifted = (from, to, more, margin, shift) => through(from - Math.abs(shift), to + Math.abs(shift), more, (t) => roomOf(look(0, t, more).box, look(1, t + shift, more).box), (t) => { const a = look(0, t, more), b = look(1, t + shift, more); return { q: [...a.q, ...b.q], v: [...a.v, ...b.v] }; }, margin, shift);
    const both = (from, to, more, margin) => { let first = null; for (const s of shifts) { const r = shifted(from, to, more, margin, s); first = first || r; if (!r.ok) return r; } return first; };
    /** The other arm keeps clear of the box where it now comes to stand. */
    const clearOf = (more) => { const o = 1 - more.k, from = more.start + more.job.put - late; return through(from, Math.max(free(o), from + 0.01), null, (t) => { const x = look(o, t).box; return kept(`${o} ${x} by ${more.i}`, () => new Room(laden(o, x), [then_[more.i]], { own: false })); }, (t) => look(o, t), 0.003).ok; };

    const open = new Set(goals.flatMap((g, i) => (g ? [i] : [])));
    let why = 'each of the boxes left waits for another to be moved first';
    const place = (k) => {
        const o = 1 - k, off = (j, n) => Math.hypot(boxes[j].at[0] - arms[n].base[9], boxes[j].at[1] - arms[n].base[10]), ready = [...open].filter((j) => needs[j].every((n) => done.has(n.i))).sort((a, b) => off(a, k) - off(a, o) - off(b, k) + off(b, o));
        for (const j of ready) {
            const first = Math.max(free(k), ...needs[j].filter((n) => n.how === 'off').map((n) => { const d = done.get(n.i); return d.end + (d.k === k ? 0 : late); }));
            for (const from of new Set([first, Math.max(first, free(o) + late)])) {
                // What the other arm is at stands, for this one, both where it was and where it goes.
                const others = [...things, ...boxes.flatMap((b, i) => { const d = done.get(i); return i === j ? [] : !d ? [now[i]] : d.k === k || d.end + late <= from + 1e-9 ? [then_[i]] : [then_[i], { ...now[i], name: `${b.name}, before` }]; })];
                let job;
                try { job = carry(arms[k], boxes[j], goals[j], others, over, j + 1); } catch (e) { if (!(e instanceof Cannot)) throw e; why = `${boxes[j].name}: ${e.message}`; continue; }
                const begin = Math.max(from, ...needs[j].filter((n) => n.how === 'on').map((n) => { const d = done.get(n.i); return d.start + d.job.put + GRIP + late - job.lowers; })), last = Math.max(begin, free(o) + late);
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
    /** The greatest share of its torque that any joint of arm k bears at a time. */
    const load = (k, t) => { const l = lines[k].find((x) => t >= x.start && t <= x.end); if (!l) return 0; const s = stageOf(l.job, t - l.start), d = s.drives, x = Math.min(d.t.length - 1, Math.round(((t - l.start - s.from) / s.motion.duration) * (d.t.length - 1))); return arms[k].joints.reduce((m, j, i) => Math.max(m, Math.abs(d.torque[i][x]) / j.torque), 0); };
    const steps = lines.map((list, k) => {
        const out = [], home = arms[k].home, rest = (at, until) => { if (until - at > 1e-6) out.push({ at, wait: until - at, q: home, text: 'waits' }); };
        let t = 0;
        for (const { start, end, i, job } of list) {
            const width = Math.min(boxes[i].size[0], boxes[i].size[1]);
            rest(t, start);
            for (const s of job.stages) { if (Math.abs(s.from - job.taken) < 1e-9) out.push({ at: start + s.from - GRIP, grip: 'close', seconds: GRIP, width, text: `takes ${boxes[i].name}` }); if (Math.abs(s.from - job.put - GRIP) < 1e-9) out.push({ at: start + job.put, grip: 'open', seconds: GRIP, width, text: `lets go of ${boxes[i].name}` }); out.push({ at: start + s.from, motion: s.motion, text: s.text }); }
            t = end;
        }
        rest(t, duration);
        return out;
    });
    return {
        steps, gap: (t) => { const [a, b] = [look(0, t), look(1, t)]; return roomOf(a.box, b.box).clearance([...a.q, ...b.q]); },
        ok, duration, alone, least: least.left, left: [...open].map((i) => boxes[i].name), arms, boxes,
        jobs: jobs.map((l) => ({ arm: arms[l.k].name, box: boxes[l.i].name, k: l.k, i: l.i, start: l.start, taken: l.start + l.job.taken, put: l.start + l.job.put, end: l.end, waits: l.waits, grip: l.job.grip })),
        /** The joints of both with their speeds, the share of its torque (`load`) that each is pressed to, the poses of all boxes, and which one each arm holds (or -1). */
        at(t) {
            const s = [look(0, t), look(1, t)];
            return { q: s.map((x) => x.q), v: s.map((x) => x.v), load: [load(0, t), load(1, t)], holds: s.map((x) => x.box), boxes: boxes.map((b, i) => { const l = done.get(i), u = l ? t - l.start : -1; return !l || u < l.job.taken ? now[i].pose : u <= l.job.put ? compose(arms[l.k].fk(during(l.job, u).q), l.job.grip) : then_[i].pose; }) };
        },
        text: `${open.size ? `Not all can be done: ${why.replace(/\.$/, '')}. ` : ''}${[0, 1].filter((k) => names(k)).map((k) => `${arms[k].name} carries ${names(k)}`).join('; ')}${jobs.length ? `. All is done after ${sayTime(duration)}, where one job after another would take ${sayTime(alone)}; ${waits > 1e-6 ? `they wait ${sayTime(waits)} for each other` : 'neither waits'}. ${least.between ? `The arms come no nearer to each other than ${say(100 * least.left)} cm, at ${sayTime(least.at)}.` : 'The arms are never within 30 cm of each other.'}${late > 0 ? ` They keep apart also if one is up to ${sayTime(late)} behind.` : ''}` : ''}`,
    };
}
