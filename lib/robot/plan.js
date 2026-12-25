// lib/robot/plan.js — ways round what is in the way, and two arms that do not
// hit each other.
//
//   const r = plan(room, q0, down([0.4, -0.3, 0.2]));    r.ok;  r.motion;  r.text;
//   takeTurns(new Room([left, right], things), motionLeft, motionRight);
//
// Two trees of free stands grow from the start and from every way of standing at the goal until they meet
// (RRT-connect, after Kuffner and LaValle); the way found is then shortened, its
// corners rounded as far as there is room, and timed. A search by chance proves nothing when it finds
// none: `why` says whether an end is blocked or the search gave up.

import { Random } from '/lib/frame/random.js';
import { fail, only, plural, say, sayTime } from './common.js';
import { inTurn, timed } from './motion.js';
import { Path } from './path.js';

class Tree {
    constructor(roots, w) { this.w = w; this.q = roots; this.from = roots.map(() => -1); }
    put(q, from) { this.q.push(q); this.from.push(from); return this.q.length - 1; }
    apart(a, b) { let s = 0; for (let i = 0; i < a.length; i++) { const d = (a[i] - b[i]) * this.w[i]; s += d * d; } return Math.sqrt(s); }
    nearest(q) { let best = 0, least = Infinity; for (let k = 0; k < this.q.length; k++) { const d = this.apart(this.q[k], q); if (d < least) { least = d; best = k; } } return [best, least]; }
    back(k) { const out = []; for (; k >= 0; k = this.from[k]) out.push(this.q[k]); return out; }
}
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/**
 * From joints to joints, or, with one arm in the room, to a pose (or a list of either: whichever is reached). Options: margin (m,
 * the room's), seed, most (stands tried, 4000), shorten (tries, 200), and timed()'s own in `motion`.
 * Gives { ok, points, motion, least (the clearance along it), tried, text }, or { ok: false, why: 'start' | 'goal' | 'reach' | 'search', hit, text }.
 */
export function plan(room, from, to, options = {}) {
    only('plan', options, ['margin', 'seed', 'most', 'shorten', 'motion']);
    const { margin = room.margin, seed = 1, most = 4000, shorten = 200 } = options, random = new Random(seed), start = Array.from(from), one = room.arms.length === 1 ? room.arms[0] : null, no = (why, text, more = {}) => ({ ok: false, why, text, ...more });
    const wanted = Array.isArray(to) && typeof to[0] !== 'number' ? to : [to], goals = [], blocked = [];
    let told = '';
    for (const g of wanted) {
        if (g.length === room.n) { goals.push(Array.from(g)); continue; }
        if (!one) fail('input', 'plan: with several arms the goal is all their joints');
        const r = one.ik(g, { near: start });
        told = r.text; goals.push(...r.solutions.map((s) => s.q));
    }
    if (!goals.length) return no('reach', told);
    const a = room.clearance(start), late = start.findIndex((v, i) => v < room.joints[i].low - 1e-9 || v > room.joints[i].high + 1e-9);
    if (late >= 0) return no('start', `The start is past ${room.joints[late].name}'s limit.`);
    if (a.left < margin) return no('start', `The start is blocked: ${a.between.join(' and ')} are ${a.left <= 0 ? 'in touch' : `${say(a.left * 1000)} mm apart`}.`, { hit: a.between });
    const ends = goals.filter((q) => { if (room.free(q, { margin })) return true; const c = room.clearance(q); blocked.push(c.left < margin ? c : { left: Infinity, between: null }); return false; });
    if (!ends.length) { const c = blocked.reduce((p, q) => (q.left > p.left ? q : p)); return no('goal', c.between ? `The goal is blocked${goals.length > 1 ? `, in all its ${goals.length} ways of standing` : ''}: at best ${c.between.join(' and ')} are ${Math.abs(c.left) < 5e-7 ? 'in touch' : c.left <= 0 ? `${say(-c.left * 1000)} mm into each other` : `${say(c.left * 1000)} mm apart`}.` : 'The goal is past a joint\'s limit.', { hit: c.between }); }

    const w = room.extents.map((e) => Math.max(0.05, e));
    let points = null, tried = 0;
    for (const g of ends) if (!points && room.between(start, g, { margin }).ok) points = [start, g];
    if (!points) {
        let A = new Tree([start], w), B = new Tree(ends.slice(), w), first = true;
        const grow = (T, k, to, far) => {
            const d = T.apart(T.q[k], to), end = d > far ? mix(T.q[k], to, far / d) : to, r = room.between(T.q[k], end, { margin });
            if (r.ok) return [T.put(end, k), end === to];
            return r.reached * Math.min(d, far) > 0.02 ? [T.put(mix(T.q[k], end, r.reached), k), false] : [-1, false];
        };
        while (tried < most && !points) {
            tried++;
            const q = room.arms.flatMap((arm) => arm.random(random)), [k] = A.nearest(q), [mine] = grow(A, k, q, 0.6);
            if (mine >= 0) {
                const goal = A.q[mine], [j] = B.nearest(goal), [other, met] = grow(B, j, goal, Infinity);
                if (met) { const p = A.back(mine).reverse().concat(B.back(B.from[other])); points = first ? p : p.reverse(); }
            }
            [A, B] = [B, A]; first = !first;
        }
        if (!points) return no('search', `No way was found in ${tried} tries, though both ends are free; there may be none, or a narrow one.`, { tried });
        points = shorter(room, points, w, margin, shorten, random);
    }
    const all = one || { joints: room.joints }, weights = room.joints.map((j) => 1 / j.speed);
    let motion = null, seen = null;
    for (const corner of [0.3, 0.15, 0.07, 0.03]) {
        const m = timed(all, points.length > 2 ? Path.rounded(points, corner, weights) : Path.through(points, weights), options.motion);
        seen = room.along(m, { margin: margin * 0.8 });
        if (seen.ok) { motion = m; break; }
    }
    if (!motion) {
        // No room for a rounded corner: it stops at each.
        motion = inTurn(points.slice(1).map((q, i) => timed(all, Path.through([points[i], q], weights), options.motion)));
        seen = room.along(motion, { margin: margin * 0.8 });
    }
    return { ok: true, points, motion, least: seen.least, tried, text: `${tried ? `A way round was found after ${tried} tries, over ${plural(points.length - 2, 'corner')}` : 'The straight way of the joints is free'}. It takes ${sayTime(motion.duration)}. ${seen.text}` };
}

/** Takes detours out: two places on the way are joined straight wherever that is free and shorter. */
function shorter(room, points, w, margin, tries, random) {
    const apart = (a, b) => Math.sqrt(a.reduce((s, v, i) => s + ((v - b[i]) * w[i]) ** 2, 0));
    let p = points;
    for (let k = 0; k < tries && p.length > 2; k++) {
        const l = p.slice(1).map((q, i) => apart(p[i], q)), whole = l.reduce((a, b) => a + b, 0), place = (s) => { let i = 0; while (i < l.length - 1 && s > l[i]) s -= l[i++]; return [i, l[i] > 0 ? Math.min(1, s / l[i]) : 0]; };
        const [s, t] = [random.uniform() * whole, random.uniform() * whole].sort((a, b) => a - b), [i, u] = place(s), [j, v] = place(t);
        if (i === j) continue;
        const a = mix(p[i], p[i + 1], u), b = mix(p[j], p[j + 1], v);
        if (room.between(a, b, { margin }).ok) p = [...p.slice(0, i + 1), a, b, ...p.slice(j + 1)].filter((q, m, all) => m === 0 || apart(q, all[m - 1]) > 1e-6);
    }
    for (let i = 1; i + 1 < p.length;) { if (room.between(p[i - 1], p[i + 1], { margin }).ok) p.splice(i, 1); else i++; }
    return p;
}

/** Two motions at one time, the second (or the first, with a negative `wait`) starting later. */
export function together(a, b, wait = 0) {
    const da = Math.max(0, -wait), db = Math.max(0, wait), duration = Math.max(da + a.duration, db + b.duration);
    const at = (t) => { const p = a.at(t - da), q = b.at(t - db); return { q: [...p.q, ...q.q], v: [...p.v, ...q.v], a: [...p.a, ...q.a], parts: [p, q] }; };
    return { duration, at, get start() { return at(0).q; }, get end() { return at(duration).q; } };
}
/**
 * Two arms, each with its motion, in a room that holds both: which one waits, and for how long, so that nothing touches and both
 * are done the soonest. Each keeps its own motion. { ok, wait, motion, least, text }; where no waiting helps, `ok` is false and `text` says what is in the way.
 */
export function takeTurns(room, a, b, options = {}) {
    only('takeTurns', options, ['margin', 'step']);
    if (room.arms.length !== 2) fail('input', 'takeTurns: a room with two arms');
    const { margin = room.margin, step = Math.max(a.duration, b.duration) / 40 } = options, [A, B] = room.arms.map((r) => r.name), tries = [0];
    for (let k = 1; (k - 1) * step < Math.max(a.duration, b.duration); k++) tries.push(k * step, -k * step);
    tries.sort((p, q) => together(a, b, p).duration - together(a, b, q).duration || Math.abs(p) - Math.abs(q));
    let last = null;
    for (const wait of tries) {
        const motion = together(a, b, wait), seen = room.along(motion, { margin });
        if (!seen.ok) { last = last || seen; continue; }
        return { ok: true, wait, motion, least: seen.least, text: `${wait === 0 ? 'Both can start at once' : `${wait > 0 ? B : A} waits ${sayTime(Math.abs(wait))}`}; both are done after ${sayTime(motion.duration)}. ${seen.text}` };
    }
    return { ok: false, wait: NaN, motion: null, text: `However long one waits, they touch: started together, ${last.text} One of them needs another way, or another place to end in.` };
}
