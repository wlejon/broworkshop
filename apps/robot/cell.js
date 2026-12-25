// apps/robot/cell.js: what stands round an arm. A thing is plain data, { name, size, at, angle, mass, loose, color }:
// a box whose foot has its middle `at` [x, y, z], turned by `angle` about the upright; an arm takes only `loose` ones.

import { compose, distance, invert, pose, Room } from '/lib/robot/index.js';
import { about } from '/lib/robot/common.js';

/** The pose of a thing's middle. */
export const standing = (t) => pose([t.at[0], t.at[1], t.at[2] + t.size[2] / 2], about([0, 0, 1], t.angle));
/** A thing as lib/robot's Room takes it. */
export const solidOf = (t) => ({ name: t.name, kind: 'box', half: t.size.map((v) => v / 2), pose: standing(t) });
export const topOf = (t) => t.at[2] + t.size[2];
const local = (t, [x, y]) => { const c = Math.cos(t.angle), s = Math.sin(t.angle), a = x - t.at[0], b = y - t.at[1]; return [c * a + s * b, c * b - s * a]; };
/** Whether a place on the floor plan lies over a thing. */
export const covers = (t, p) => { const [a, b] = local(t, p); return Math.abs(a) <= t.size[0] / 2 && Math.abs(b) <= t.size[1] / 2; };
/** The number of what a thing stands on, or -1. */
export const underOf = (things, t) => things.findIndex((o) => o.name !== t.name && Math.abs(topOf(o) - t.at[2]) < 0.003 && covers(o, t.at));
/** The loose things that stand on thing `i`. */
export const onto = (things, i) => things.filter((t) => t.loose && t.name !== things[i].name && underOf(things, t) === i);
/** Whether thing `k` stands on thing `i`, also with others between them. */
export function standsOn(things, k, i) { for (let u = underOf(things, things[k]), guard = 0; u >= 0 && guard++ < things.length; u = underOf(things, things[u])) if (u === i) return true; return false; }
/** What is nearer to a thing than `gap`, or null; `skip` are names. */
export const inWay = (things, t, { gap = 0, skip = [] } = {}) => things.find((o) => o.name !== t.name && !skip.includes(o.name) && distance(solidOf(t), solidOf(o)) < gap - 1e-6) || null;
/** Where a thing comes to stand when it is let down at [x, y]: { at, on }, or null where nothing is below. */
export function dropped(things, t, [x, y]) {
    const below = things.filter((o) => o.name !== t.name && covers(o, [x, y]));
    if (!below.length) return null;
    const on = below.reduce((a, b) => (topOf(b) > topOf(a) ? b : a));
    return { at: [x, y, topOf(on)], on };
}

/** A place on thing `on` with room for `t`, the nearest to `near` (its middle, else); null where there is none. `free([x, y])` may rule places out. */
export function spotOn(things, on, t, { near = on.at, free = () => true } = {}) {
    const most = [0, 1].map((k) => (on.size[k] - t.size[k]) / 2), [a, b] = local(on, near), c = Math.cos(on.angle), s = Math.sin(on.angle), step = 0.02, list = [];
    if (most[0] < -1e-9 || most[1] < -1e-9) return null;
    const from = [Math.max(-most[0], Math.min(most[0], a)), Math.max(-most[1], Math.min(most[1], b))], n = most.map((m) => Math.ceil((2 * m) / step));
    for (let j = -n[1]; j <= n[1]; j++) for (let i = -n[0]; i <= n[0]; i++) { const u = from[0] + i * step, v = from[1] + j * step; if (Math.abs(u) <= most[0] + 1e-9 && Math.abs(v) <= most[1] + 1e-9) list.push([Math.hypot(i, j), u, v]); }
    list.sort((p, q) => p[0] - q[0]);
    for (const [, u, v] of list) {
        const at = [on.at[0] + c * u - s * v, on.at[1] + s * u + c * v, topOf(on)];
        if (free(at) && !inWay(things, { ...t, at, angle: on.angle }, { gap: 0.02, skip: [on.name] })) return { at, angle: on.angle };
    }
    return null;
}

/** A name that no thing has yet: 'box 4'. */
export function named(things, word) { for (let k = 1; ; k++) { const n = `${word} ${k}`; if (!things.some((t) => t.name === n)) return n; } }
export const COLORS = ['#d6a45c', '#5f9ea0', '#c9705a', '#8fae6b', '#a68bbf', '#d9bf77'];
/** What people call each of COLORS. */
export const CALLED = [['orange', 'yellow', 'beige', 'brown', 'tan'], ['blue', 'green', 'teal', 'turquoise'], ['red', 'pink'], ['green'], ['purple', 'violet'], ['yellow', 'beige']];

/**
 * What an arm has in its hand between two tasks: `state.held` is the thing's name, the thing itself is in `things` where the hand
 * has it. { i, thing, load, arm, others, at(q) }: the arm with its load, all else that stands there, and the thing with the
 * joints at q, or null where it would tilt. Null where the hand is empty.
 */
export function heldBy({ arm, things, q, held }) {
    const i = held && arm ? things.findIndex((t) => t.name === held) : -1;
    if (i < 0) return null;
    const thing = things[i], load = loadOf(thing), grip = compose(invert(arm.fk(q)), standing(thing));
    return { i, thing, load, grip, arm: arm.holding(load), others: things.filter((_, k) => k !== i), at: (to) => upright(thing, compose(arm.fk(to), grip)) };
}
/** A thing as what a hand holds by the middle of its top. */
export const loadOf = (t) => ({ mass: t.mass, com: [0, 0, t.size[2] / 2], half: t.size.map((v) => v / 2) });
/** A thing with its middle at a pose, or null where that is not upright. */
const upright = (t, T) => (T[8] < 0.9995 ? null : { ...t, at: [T[9], T[10], T[11] - t.size[2] / 2], angle: Math.atan2(T[3], T[0]) });
/** The room that an arm moves in, with what it holds in its hand. */
export function roomOf(state) { const h = heldBy(state); return h ? new Room(h.arm, h.others.map(solidOf)) : new Room(state.arm, state.things.map(solidOf)); }

/** Whether a thing would stand in the arm or the arms of a state. */
export const touching = ({ arm, arms, q }, t) => new Room(arms || arm, [solidOf(t)], { own: !arms }).clearance(q, { upTo: 0.05 }).left <= 0;
/** A free place on the table for `t`, near the middle and clear of the arm: { at, angle }; throws where there is none. */
export function spare(state, t) {
    const { things } = state, on = things.find((o) => o.name === 'table');
    const spot = on && spotOn(things, on, t, { near: [0.4, 0, 0], free: (at) => !touching(state, { ...t, at }) && !inWay(things, { ...t, at }, { gap: 0.03, skip: ['table'] }) });
    if (!spot) throw new Error('There is no room on the table');
    return spot;
}

/** A table with a pallet and three boxes, `k` times as far out as an arm of about a metre wants them. */
export function table(k = 1) {
    const box = (i, x, y, angle = 0) => ({ name: `box ${i}`, size: [0.1, 0.1, 0.08], at: [k * x, k * y, 0], angle, mass: 1.2, loose: true, color: COLORS[i - 1] });
    return [
        { name: 'table', size: [1.6 * k, 1.6 * k, 0.06], at: [0.25 * k, 0, -0.06], angle: 0, mass: 0, loose: false, color: '#9a9fa4' },
        { name: 'pallet', size: [0.36, 0.36, 0.04], at: [k * 0.38, k * 0.3, 0], angle: 0, mass: 0, loose: false, color: '#b08a5a' },
        box(1, 0.3, -0.24), box(2, 0.46, -0.24), box(3, 0.32, -0.42, 0.35),
    ];
}
