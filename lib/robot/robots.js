// lib/robot/robots.js — arms to begin with: an industrial one of six axes, the
// PUMA 560 with its published numbers, and arms that move in a plane.
//
//   const arm = sixAxis({ gripper: 0.12 });      // 0.9 m of reach, 3 kg, motors and all
//   const two = planar([1, 0.8]);                // about y, in the plane of x and z

import { Arm, fromDH } from './arm.js';
import { about, only, pose } from './common.js';

const motor = (rated, ratio, more = {}) => ({ ratio, efficiency: 0.8, inertia: rated * 4e-5, rated, peak: 3 * rated, fastest: 520, constant: 0.45, resistance: 1.4 / rated, warms: 80, tau: 1500, ...more });

/**
 * A six-axis arm of a usual kind, for 3 kg: its figures are plausible ones, not a maker's. `gripper` is how far
 * the tool reaches past the flange (m), with a rod of that length to be reckoned with.
 */
export function sixAxis({ gripper = 0, name = 'the six-axis arm', base = pose() } = {}) {
    const rows = [
        { d: 0.4, a: 0.05, alpha: -90, low: -170, high: 170, speed: 150, acceleration: 500, jerk: 5000, torque: 220 },
        { a: 0.42, theta: -90, low: -100, high: 120, speed: 130, acceleration: 450, jerk: 4500, torque: 280 },
        { a: 0.035, alpha: -90, low: -130, high: 80, speed: 170, acceleration: 600, jerk: 6000, torque: 130 },
        { d: 0.4, alpha: 90, low: -180, high: 180, speed: 300, acceleration: 1200, jerk: 12000, torque: 26 },
        { alpha: -90, low: -120, high: 120, speed: 300, acceleration: 1200, jerk: 12000, torque: 26 },
        { d: 0.08, low: -350, high: 350, speed: 400, acceleration: 1500, jerk: 15000, torque: 14 },
    ];
    const arm = fromDH(rows, { degrees: true, name, base, foot: [{ half: [0.11, 0.11, 0.05], at: [0, 0, 0.05] }], tool: [0, 0, gripper], home: [0, 0, 0, 0, 90, 0] });
    // Each link in its joint's own frame.
    const links = [
        { mass: 9, shapes: [{ a: [0, 0, 0.19], b: [0, 0, 0.36], r: 0.08 }, { a: [0.03, 0, 0.4], b: [0.05, 0, 0.4], r: 0.075 }] },
        { mass: 8, shapes: [{ a: [0, 0, 0], b: [0.42, 0, 0], r: 0.055 }] },
        { mass: 5, shapes: [{ a: [0.035, 0, 0], b: [0.035, 0.24, 0], r: 0.05 }] },
        { mass: 2.5, shapes: [{ a: [0, 0, 0.27], b: [0, 0, 0.32], r: 0.037 }] },
        { mass: 1.5, shapes: [{ at: [0, 0, 0], r: 0.042 }] },
        { mass: 0.5 + 2 * gripper, shapes: [{ a: [0, 0, 0.045], b: [0, 0, 0.055], r: 0.025 }, ...(gripper > 0.03 ? [{ a: [0, 0, 0.08], b: [0, 0, 0.08 + gripper - 0.012], r: 0.012 }] : [])] },
    ];
    const motors = [motor(2, 110), motor(2.4, 120), motor(1.1, 100), motor(0.32, 80), motor(0.32, 80), motor(0.2, 60)];
    return arm.with({ joints: arm.joints.map((j, i) => ({ ...j, link: links[i], motor: motors[i], viscous: [8, 8, 4, 1, 1, 0.5][i], coulomb: [4, 5, 2.5, 0.8, 0.8, 0.4][i] })) });
}

/** The PUMA 560 by Armstrong, Khatib and Burdick's measurements (1986): lengths, masses and inertias, without friction and motors. */
export function puma560() {
    const R = Math.PI / 180, q = Math.PI / 2;
    return fromDH([
        { alpha: q, low: -160 * R, high: 160 * R, link: { mass: 0, inertia: [0, 0.35, 0] } },
        { a: 0.4318, low: -110 * R, high: 110 * R, link: { mass: 17.4, com: [-0.3638, 0.006, 0.2275], inertia: [0.13, 0.524, 0.539] } },
        { d: 0.15005, a: 0.0203, alpha: -q, low: -225 * R, high: 225 * R, link: { mass: 4.8, com: [-0.0203, -0.0141, 0.07], inertia: [0.066, 0.086, 0.0125] } },
        { d: 0.4318, alpha: q, low: -266 * R, high: 266 * R, link: { mass: 0.82, com: [0, 0.019, 0], inertia: [0.0018, 0.0013, 0.0018] } },
        { alpha: -q, low: -100 * R, high: 100 * R, link: { mass: 0.34, com: [0, 0, 0], inertia: [0.0003, 0.0004, 0.0003] } },
        { low: -266 * R, high: 266 * R, link: { mass: 0.09, com: [0, 0, 0.032], inertia: [0.00015, 0.00015, 0.00004] } },
    ], { name: 'the PUMA 560' });
}

/**
 * An arm of rods that turn in one plane: about y, so that it hangs in the plane of x and z and falls by its weight (q = 0
 * points along x, a rising angle lifts), or with `flat` about z. `masses` sit at the rods' ends (`ends`), or are spread along them.
 */
export function planar(lengths, options = {}) {
    only('planar', options, ['masses', 'ends', 'flat', 'r', 'name', 'low', 'high', 'speed', 'acceleration', 'jerk', 'torque', 'base']);
    const { masses = lengths.map(() => 0), ends = false, flat = false, r = 0.02, name = 'the arm in a plane', base = pose(), ...each } = options;
    const joints = lengths.map((l, i) => ({
        ...each, name: `joint ${i + 1}`, axis: flat ? [0, 0, 1] : [0, -1, 0], before: i ? pose([lengths[i - 1], 0, 0]) : pose(),
        link: { mass: masses[i], shapes: [{ a: [0, 0, 0], b: [l, 0, 0], r }], ...(ends ? { com: [l, 0, 0], inertia: [0, 0, 0] } : { com: [l / 2, 0, 0], inertia: [0, (masses[i] * l * l) / 12, (masses[i] * l * l) / 12] }) },
    }));
    return new Arm({ name, joints, base, tool: pose([lengths[lengths.length - 1], 0, 0], about([0, 1, 0], Math.PI / 2)) });
}
