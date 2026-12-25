// stacker.js — a six-axis arm takes boxes from a row and stacks them, planning its way
// round what already stands.
//
//   const s = stacker({ boxes: 4 });     s.text;     s.at(3.2);     // { q, boxes: [pose, ...], holds }
//   const show = s.show(scene);          show(t);                    // in a bro.scene

import { boxAt, Room } from '../collide.js';
import { compose, down, invert, pose, say, sayTime } from '../common.js';
import { drives } from '../dynamics.js';
import { moveStraight } from '../motion.js';
import { plan } from '../plan.js';
import { sixAxis } from '../robots.js';
import { ArmModel, showBox, showTable, studio, TABLE } from '../show.js';

const GRIP = 0.35;    // seconds to take hold or to let go

export function stacker({ boxes = 4, size = [0.1, 0.1, 0.08], mass = 1.2, pile = [0.38, 0.3], over = 0.07 } = {}) {
    const arm = sixAxis({ gripper: 0.12 }), row = Array.from({ length: boxes }, (_, i) => [0.3 + 0.16 * (i % 3), -0.24 - 0.16 * Math.floor(i / 3)]), half = size.map((v) => v / 2), H = size[2];
    const table = { ...boxAt([0.25, 0, -0.03], [1.5, 1.5, 0.06], 0, 'table') }, lying = row.map(([x, y]) => pose([x, y, H / 2])), held = arm.holding({ mass, com: [0, 0, H / 2], half }), stages = [];
    const solid = (T, i) => ({ name: `box ${i + 1}`, kind: 'box', half, pose: T });
    let t = 0, q = arm.home, worst = null, nearest = { left: Infinity, between: null }, failed = null;
    const done = (motion, load, i) => { stages.push({ from: t, motion, box: load ? i : -1 }); t += motion.duration; q = motion.end; const d = drives(load ? held : arm, motion); if (!worst || d.worst.share > worst.share) worst = d.worst; };
    const wait = () => { t += GRIP; };
    const travel = (robot, others, to, i, load) => {
        const r = plan(new Room(robot, [table, ...others]), q, to, { seed: i + 1 });
        if (!r.ok) { failed = `Box ${i + 1}: ${r.text}`; return false; }
        if (r.least.left < nearest.left) nearest = r.least;
        done(r.motion, load, i);
        return true;
    };
    const along = (robot, others, to, i, load, ignore) => {
        const m = moveStraight(robot, q, to, { toolSpeed: 0.3 }), seen = new Room(robot, [table, ...others]).along(m, { ignore, margin: 0.001 });
        if (!seen.ok) { failed = `Box ${i + 1}: ${seen.text}`; return false; }
        done(m, load, i);
        return true;
    };
    for (let i = 0; i < boxes && !failed; i++) {
        const [x, y] = row[i], here = lying.map(solid), others = here.filter((_, k) => k !== i), top = down([x, y, H]), above = down([x, y, H + over]), put = down([pile[0], pile[1], (i + 1) * H]), ready = down([pile[0], pile[1], (i + 1) * H + over]), under = i ? `box ${i}` : 'table';
        // Down to it, up with it, over to the pile, down, and up again without it.
        if (!travel(arm, here, above, i, false) || !along(arm, here, top, i, false, [`box ${i + 1}`])) break;
        wait();
        if (!along(held, others, above, i, true, ['table']) || !travel(held, others, ready, i, true) || !along(held, others, put, i, true, [under])) break;
        lying[i] = compose(put, pose([0, 0, H / 2], [1, 0, 0, 0, -1, 0, 0, 0, -1]));
        wait();
        if (!along(arm, lying.map(solid), ready, i, false, [`box ${i + 1}`])) break;
    }
    if (!failed) travel(arm, lying.map(solid), arm.home, boxes, false);
    const duration = t, starts = row.map(([x, y]) => pose([x, y, H / 2]));
    const at = (time) => {
        let k = 0;
        while (k + 1 < stages.length && stages[k + 1].from <= time) k++;
        const s = stages[k], now = s.motion.at(Math.max(0, time - s.from)).q, holds = s.box >= 0 && time - s.from < s.motion.duration ? s.box : -1;
        // Where each box is: where it was last put, or in the gripper as it was taken.
        const where = starts.map((T, i) => {
            const mine = stages.filter((g) => g.box === i && g.from <= time);
            if (!mine.length) return T;
            const first = mine[0], grip = compose(invert(arm.fk(first.motion.start)), T), g = mine[mine.length - 1];
            return compose(arm.fk(g.motion.at(Math.min(time - g.from, g.motion.duration)).q), grip);
        });
        return { q: now, boxes: where, holds };
    };
    return {
        ok: !failed, arm, held, stages, duration, size, pile, at, worst, nearest,
        text: failed || `${boxes} ${boxes === 1 ? 'box' : 'boxes'} of ${say(mass)} kg stacked ${say(boxes * H * 100)} cm high in ${sayTime(duration)}, ${sayTime(duration / boxes)} each. ${nearest.between ? `Between the places it comes nearest to something with ${nearest.between.join(' and ')}, ${say(nearest.left * 1000)} mm. ` : ''}The hardest pressed is ${worst.name}, at ${say(100 * worst.share)} % of ${worst.limit}.`,
        /** Puts it into a scene; what it gives sets the scene to a time, and `.close()` clears it away. */
        show(scene) {
            const clear = studio(scene, { middle: [0.25, 0], level: -TABLE }), stand = showTable(scene, { size: [1.5, 1.5, 0.06], at: [0.25, 0, -0.06] }), model = new ArmModel(scene, arm), colours = ['#d6a45c', '#c98b45', '#dcb277', '#b97b3a', '#e2c08d', '#cf9850'], things = starts.map((T, i) => showBox(scene, size, colours[i % 6]).place(T));
            const set = (time) => { const s = at(time); model.set(s.q); s.boxes.forEach((T, i) => things[i].place(T)); return s; };
            set.close = () => { clear(); stand.destroy(); model.destroy(); things.forEach((b) => b.destroy()); };
            return set;
        },
    };
}
