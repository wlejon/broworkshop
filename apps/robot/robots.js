// apps/robot/robots.js: the robots of the list, arms from URDF files, and floors for the cart. An arm goes to the
// Worker as plain data (`plainArm`) and is made again there (`new Arm(data)`).

import { Arm, down, fromDH, fromURDF, puma560, Room, sixAxis } from '/lib/robot/index.js';
import { len, placeOf, times, unit } from '/lib/robot/common.js';
import { Random } from '/lib/frame/random.js';
import { solidOf, table } from './cell.js';

export const plainArm = ({ name, joints, tool, base, foot, home, notes }) => ({ name, joints, tool, base, foot, home, notes });

/** Rods from each joint to the next for an arm of which no shapes are known, thinner outwards. */
export function withRods(arm, thick) {
    return arm.with({ joints: arm.joints.map((j, i) => {
        const end = placeOf(i + 1 < arm.n ? arm.joints[i + 1].before : arm.tool), r = Math.max(0.012, thick * (1 - 0.14 * i)), long = len(end);
        // The hand's rod ends where the tool is, its round end counted in.
        const b = i + 1 < arm.n ? end : long > r ? times(unit(end), long - r) : [0, 0, 0];
        return { ...j, link: { ...j.link, shapes: [{ a: [0, 0, 0], b, r }] } };
    }) });
}

/** An arm of two turning joints side by side, a slide and a turning hand, as they place parts on a table. Its numbers are plausible ones, not a maker's. */
function scara() {
    const arm = fromDH([
        { d: 0.62, a: 0.32, low: -140, high: 140, speed: 250, acceleration: 1200, torque: 120, viscous: 1, coulomb: 1 },
        { a: 0.28, alpha: 180, low: -150, high: 150, speed: 300, acceleration: 1500, torque: 60, viscous: 0.5, coulomb: 0.5 },
        { type: 'prismatic', d: 0.07, low: 0, high: 0.38, speed: 0.8, acceleration: 6, torque: 200, coulomb: 5 },
        { low: -360, high: 360, speed: 800, acceleration: 6000, torque: 6 },
    ], { degrees: true, name: 'the SCARA arm', tool: [0, 0, 0.14], foot: [{ a: [0, 0, 0.06], b: [0, 0, 0.52], r: 0.06 }, { half: [0.1, 0.1, 0.02], at: [0, 0, 0.02] }] });
    const links = [
        { mass: 6, shapes: [{ a: [0, 0, 0.62], b: [0.32, 0, 0.62], r: 0.045 }] },
        { mass: 4, shapes: [{ a: [0, 0, 0], b: [0.28, 0, 0], r: 0.045 }] },
        { mass: 1.2, shapes: [{ a: [0, 0, -0.38], b: [0, 0, 0.05], r: 0.014 }] },
        { mass: 0.5, shapes: [{ a: [0, 0, 0.02], b: [0, 0, 0.128], r: 0.012 }] },
    ];
    return arm.with({ joints: arm.joints.map((j, i) => ({ ...j, link: links[i] })), home: [-0.5, 1, 0.05, 0] });
}

function puma() {
    const arm = withRods(puma560().with({ base: [0, 0, 0.66], tool: [0, 0, 0.2], foot: [{ a: [0, 0, -0.6], b: [0, 0, -0.12], r: 0.05 }, { half: [0.11, 0.11, 0.02], at: [0, 0, -0.64] }] }), 0.045), stand = arm.ik(down([0.45, 0, 0.3])).solutions[0];
    return stand ? arm.with({ home: stand.q }) : arm;
}

/** The list one chooses from; the two arms (pair.js) and the cart have no `make`. */
export const ROBOTS = {
    'six-axis arm': { make: () => sixAxis({ gripper: 0.12 }) },
    'SCARA arm': { make: scara },
    'PUMA 560': { make: puma },
    'two arms': { pair: true },
    'cart': { cart: true },
};

/** An arm and what it stands among: { arm, things }. Where its home is not free, it gets another. */
export function placed(arm, things) {
    const room = new Room(arm, things.map(solidOf));
    if (room.free(arm.home)) return { arm, things };
    const random = new Random(1), middle = arm.joints.map((j) => (Number.isFinite(j.low + j.high) ? (j.low + j.high) / 2 : 0));
    for (let k = 0, q = middle; k < 400; k++, q = arm.random(random)) if (room.free(q, { margin: 0.03 })) return { arm: arm.with({ home: q }), things };
    throw new Error(`${arm.name} finds no place to stand in that is free of ${room.clearance(arm.home).between.join(' and ')}`);
}
export const choose = (name) => placed(ROBOTS[name].make(), table());

/** An arm from a URDF's text, among a table and boxes set out as far as it reaches. */
export function armOf(text) {
    let arm = fromURDF(text);
    if (!arm.joints.some((j) => j.link.shapes.length)) arm = withRods(arm, 0.035 * arm.span).with({ notes: [...arm.notes, 'Rods stand for its links here.'] });
    const k = Math.max(0.4, Math.min(4, arm.span / 1.3));
    return placed(arm, table(Math.abs(k - 1) < 0.25 ? 1 : k));
}
