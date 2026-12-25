// pair.js — two six-axis arms face each other over a table and build two piles in its middle,
// each taking what lies on its side.
//
//   const p = pair();     p.text;     p.at(3.2);     // { q: [left's, right's], boxes, holds }
//   const show = p.show(scene);          show(t);     // in a bro.scene

import { boxAt } from '../collide.js';
import { pose, rpy } from '../common.js';
import { sixAxis } from '../robots.js';
import { share } from '../share.js';
import { ArmModel, showBox, showTable, studio, TABLE } from '../show.js';

const COLORS = ['#d6a45c', '#5f9ea0', '#c98b45', '#7fb3b5', '#e2c08d', '#4a7f86'];

/** Two arms face to face, `apart` metres from foot to foot, leaning back at home, where they are out of each other's way. */
export const facing = (apart = 1) => [['the left arm', pose()], ['the right arm', pose([apart, 0, 0], rpy(0, 0, Math.PI))]].map(([name, base]) => sixAxis({ gripper: 0.12, name, base }).with({ home: [0, -0.9, 0, 0, Math.PI / 2, 0] }));

export function pair({ apart = 1, high = 3 } = {}) {
    const arms = facing(apart);
    // Two rows before the piles, the boxes of each pile on its side.
    const size = [0.1, 0.1, 0.08], middle = apart / 2, boxes = [], goals = [];
    for (let k = 0; k < high; k++) for (const side of [-1, 1]) {
        boxes.push({ name: `box ${boxes.length + 1}`, size, at: [middle + side * (0.09 + 0.15 * (k % 2)), -0.22 - 0.17 * Math.floor(k / 2), 0], angle: 0, mass: 1.2 });
        goals.push({ at: [middle + side * 0.11, 0.3, k * size[2]], angle: 0 });
    }
    const table = [apart + 0.9, 1.4, 0.06], done = share(arms, [boxAt([middle, 0, -0.03], table, 0, 'table')], boxes, goals);
    return {
        ...done,
        /** Puts it into a scene; what it gives sets the scene to a time, and `.close()` clears it away. */
        show(scene) {
            const clear = studio(scene, { middle: [middle, 0], level: -TABLE }), stand = showTable(scene, { size: table, at: [middle, 0, -0.06] }), models = arms.map((a) => new ArmModel(scene, a)), things = boxes.map((b, i) => showBox(scene, b.size, COLORS[i % 6]));
            const set = (time) => { const s = done.at(time); models.forEach((m, k) => m.set(s.q[k])); s.boxes.forEach((T, i) => things[i].place(T)); return s; };
            set.close = () => { clear(); stand.destroy(); models.forEach((m) => m.destroy()); things.forEach((b) => b.destroy()); };
            return set;
        },
    };
}
