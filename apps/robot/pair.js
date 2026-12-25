// apps/robot/pair.js: two arms that face each other over one table and share out what is to be carried (lib/robot's
// share()), as plain data that a Worker can send, like those of work.js. Take (take.js) plays it.
//
//   const t = pairWork({ arms: facing(), things: pairThings(), task: { do: 'share', way: 'piles', things: [2, 3, 4, 5], piles: 2 } });
//   t.ok;  t.text;  t.programs;          // one programme for each arm

import { programOf, share } from '/lib/robot/index.js';
import { plural, say, sayTime } from '/lib/robot/common.js';
import { COLORS, inWay, onto, solidOf, topOf } from './cell.js';

/** By how much (s) one arm may be behind the other without their meeting: two controllers do not keep the same time. */
export const LATE = 0.5;
export const SIDES = ['left', 'right'];
const upper = (t) => t[0].toUpperCase() + t.slice(1);

/** The table with a pallet and six boxes, half of them on each arm's side. */
export function pairThings() {
    const box = (i) => { const k = Math.floor(i / 2); return { name: `box ${i + 1}`, size: [0.1, 0.1, 0.08], at: [0.5 + (i % 2 ? 1 : -1) * (0.09 + 0.15 * (k % 2)), -0.22 - 0.17 * Math.floor(k / 2), 0], angle: 0, mass: 1.2, loose: true, color: COLORS[i] }; };
    return [
        { name: 'table', size: [1.9, 1.4, 0.06], at: [0.5, 0, -0.06], angle: 0, mass: 0, loose: false, color: '#9a9fa4' },
        { name: 'pallet', size: [0.46, 0.24, 0.02], at: [0.5, 0.3, 0], angle: 0, mass: 0, loose: false, color: '#b08a5a' },
        ...[0, 1, 2, 3, 4, 5].map(box),
    ];
}

/** Where each thing is to go by a task's words: { at, angle } for each, null for what stays. Throws where there is no place. */
export function goalsOf(things, task) {
    const goals = things.map(() => null);
    if (task.way === 'back') {
        const first = pairThings();
        for (const i of task.things) { const t = first.find((o) => o.name === things[i].name); if (t) goals[i] = { at: t.at, angle: t.angle }; }
        if (!goals.some(Boolean)) throw new Error('These were not there at first');
    } else {
        const on = things.find((t) => t.name === 'pallet'), n = Math.min(task.piles, task.things.length);
        if (!on) throw new Error('There is no pallet to stack them on');
        // Each pile gets those that lie nearest to its side, and is built in their order.
        const list = task.things.slice().sort((a, b) => things[a].at[0] - things[b].at[0]), step = n === 2 ? 0.22 : 0.15;
        const wide = Math.max(...list.map((i) => things[i].size[0])), deep = Math.max(...list.map((i) => things[i].size[1]));
        if ((n > 1 && wide > step - 0.02) || (n - 1) * step + wide > on.size[0] + 1e-9 || deep > on.size[1] + 1e-9) throw new Error(`The pallet has no room for ${plural(n, 'pile')} of these`);
        for (let p = 0; p < n; p++) {
            let z = topOf(on);
            for (const i of list.slice(Math.round((p * list.length) / n), Math.round(((p + 1) * list.length) / n)).sort((a, b) => a - b)) { goals[i] = { at: [on.at[0] + (p - (n - 1) / 2) * step, on.at[1], z], angle: 0 }; z += things[i].size[2]; }
        }
    }
    const under = goals.map((g, i) => (g ? { ...things[i], ...g } : null));
    goals.forEach((g, i) => { if (g && Math.hypot(...g.at.map((v, k) => v - things[i].at[k])) < 1e-6 && Math.abs(g.angle - things[i].angle) < 1e-6) goals[i] = null; });
    if (!goals.some(Boolean)) throw new Error('They stand there already');
    const stay = things.filter((_, i) => !goals[i] && !under[i]);
    goals.forEach((g, i) => {
        if (!g) return;
        const above = onto(things, i).find((t) => !goals[things.indexOf(t)]), hit = inWay(stay, under[i]);
        if (above) throw new Error(`${upper(above.name)} stands on ${things[i].name}; take that first`);
        if (hit) throw new Error(`The ${hit.name} is in the way there`);
    });
    return goals;
}

/** Does the arms' task: a take. */
export function pairWork({ arms, things, task }) {
    const goals = goalsOf(things, task), loose = things.flatMap((t, i) => (t.loose ? [i] : [])), home = arms.flatMap((a) => a.home);
    const r = share(arms, things.filter((t) => !t.loose).map(solidOf), loose.map((i) => { const { name, size, at, angle, mass } = things[i]; return { name, size, at, angle, mass }; }), loose.map((i) => goals[i]), { late: LATE });
    const late = r.ok && task.within && r.duration > task.within, after = (j) => ({ ...things[loose[j.i]], ...goals[loose[j.i]] });
    const out = { kind: 'pair', ok: r.ok && !late, text: `${late ? `It takes ${sayTime(r.duration)}, and ${sayTime(task.within)} are allowed. ` : ''}${upper(r.text)}`, stops: late ? 'the time' : r.ok ? null : 'a clear way', margin: null, most: null, still: false, q: null, duration: 0, end: { q: home, things } };
    if (!r.jobs.length) return out;

    const T = r.duration, count = Math.min(6000, Math.max(60, Math.ceil(T / 0.01))) + 1, dt = T / (count - 1), n = home.length, Q = new Float64Array(count * n), strip = () => arms.map(() => new Float32Array(count)), speed = strip(), load = strip(), apart = new Float32Array(count);
    for (let i = 0; i < count; i++) {
        const s = r.at(i * dt);
        Q.set(s.q.flatMap((q) => Array.from(q)), i * n);
        arms.forEach((a, k) => { speed[k][i] = 100 * a.joints.reduce((m, j, x) => Math.max(m, Math.abs(s.v[k][x]) / j.speed), 0); load[k][i] = 100 * s.load[k]; });
        apart[i] = 100 * r.gap(i * dt).left;
    }
    const lines = SIDES.map((name, color) => ({ name, color })), most = load.map((l) => l.reduce((a, b) => Math.max(a, b), 0)), hard = most[1] > most[0] ? 1 : 0;
    Object.assign(out, {
        q: Q, n, dt, count, duration: T,
        marks: r.steps.flatMap((list, arm) => list.map(({ at, text }) => ({ t: at, text, arm }))),
        carries: r.jobs.map((j) => ({ thing: loose[j.i], arm: j.k, from: j.taken, to: j.put, grip: j.grip, after: after(j) })),
        strips: [
            { title: 'Speed, % of what the fastest joint may', unit: '%', limit: 100, top: 100, lines, values: speed },
            { title: 'Torque, % of what the hardest pressed joint bears', unit: '%', limit: 100, top: 100, lines, values: load },
            { title: 'Between the arms, cm', unit: 'cm', least: 0, top: 50, lines: [{ name: 'between', color: -1 }], values: [apart] },
        ],
        nearest: { left: r.least, between: arms.map((a) => a.name) },
        end: { q: home, things: things.map((t, i) => { const j = r.jobs.find((x) => loose[x.i] === i); return j ? after(j) : t; }) },
    });
    if (out.ok) out.margin = { what: `the torque of ${arms[hard].name}`, left: 1 - most[hard] / 100 };
    out.text += ` ${upper(arms[hard].name)} is pressed hardest, at ${say(most[hard])} % of the torque a joint bears.`;
    if (out.ok) out.programs = arms.map((arm, k) => { const { name, robot, joints, steps } = programOf(arm, r.steps[k], { name: `${task.way === 'back' ? 'putting back' : 'stacking'} ${SIDES[k]}` }); return { name, robot, joints, steps }; });
    return out;
}
